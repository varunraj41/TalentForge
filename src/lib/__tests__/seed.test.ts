import { describe, expect, it } from "vitest"
import {
  CURRENT_COHORT_ID,
  PLANNED_COHORT_ID,
  STARTING_COHORT_ID,
  ensureSeeded,
  keepStartingCohortCurrent,
  sampleInstanceFor,
  seedSampleHistory,
  startingCohortStart,
} from "@/lib/seed"
import {
  getCandidates,
  getCohort,
  getCohorts,
  getCurriculum,
  getLiveSessions,
  getSittings,
  getProgram,
  getStoryAssignments,
  getTrainees,
  getTrainers,
  practiceChecks,
  lessonsDone,
  scorecardFor,
  setLessonDone,
  traineesOf,
  upsertTrainee,
} from "@/lib/workbench"
import { cohortFill, seatsProblem } from "@/domain/intake"
import { needsMarking, pastSessions } from "@/domain/attendance"
import { clearData } from "@/lib/storage"
import { trainingDayAt } from "@/domain/schedule"
import { integrityTotal, isLapse } from "@/domain/assessment"

/** Runs against the in-memory fallback storage (no localStorage in node). */
describe("demo seed", () => {
  const now = Date.parse("2026-12-08T10:00:00")
  clearData()
  ensureSeeded(now)

  it("creates a finished, a running, a starting and a planned cohort, each with valid seats and a trainer", () => {
    expect(getCohorts().map((c) => c.id)).toEqual(["sn-06", "sn-07", STARTING_COHORT_ID, PLANNED_COHORT_ID])
    expect(traineesOf("sn-06")).toHaveLength(8)
    expect(traineesOf("sn-07")).toHaveLength(11)
    expect(traineesOf(STARTING_COHORT_ID)).toHaveLength(9)
    expect(traineesOf(PLANNED_COHORT_ID)).toHaveLength(0)
    const trainers = new Set(getTrainers().map((t) => t.name))
    for (const c of getCohorts()) {
      expect(seatsProblem(c.seats, getProgram().intake), c.id).toBeNull()
      expect(c.trainers.length, c.id).toBeGreaterThan(0)
      for (const t of c.trainers) expect(trainers.has(t), `${c.id}: ${t}`).toBe(true)
    }
  })

  it("keeps a candidate record behind every trainee, and a pipeline for the planned cohort", () => {
    const cands = getCandidates()
    for (const t of getTrainees()) {
      expect(cands.some((c) => c.traineeId === t.id && c.stage === "onboarded"), t.id).toBe(true)
    }
    const planned = getCohorts().find((c) => c.id === PLANNED_COHORT_ID)!
    const fill = cohortFill(planned, 0, cands, getProgram().intake)
    expect(fill.allocated).toBeGreaterThan(0)
    expect(fill.allocated).toBeLessThanOrEqual(fill.target)
    for (const stage of ["applied", "screened", "rejected"] as const) expect(cands.some((c) => c.stage === stage), stage).toBe(true)
  })

  it("schedules live sessions and marks attendance for those already held", () => {
    const sessions = getLiveSessions(CURRENT_COHORT_ID)
    const ids = traineesOf(CURRENT_COHORT_ID).map((t) => t.id)
    const held = pastSessions(sessions, now)
    expect(held.length).toBeGreaterThan(0)
    expect(sessions.length).toBeGreaterThan(held.length)
    for (const k of ["class", "workshop", "ama"]) expect(sessions.some((s) => s.kind === k), k).toBe(true)
    expect(held.filter((s) => needsMarking(s, ids, now)).length).toBeLessThanOrEqual(1)
    for (const s of sessions) expect(s.joinUrl.startsWith("https://"), s.id).toBe(true)
  })

  it("assigns the client stories of the weeks that have opened", () => {
    const a = getStoryAssignments().filter((x) => x.cohortId === CURRENT_COHORT_ID)
    expect(a.length).toBeGreaterThan(0)
    const cards = traineesOf(CURRENT_COHORT_ID).map((t) => scorecardFor(t.id, now)!)
    expect(cards.every((c) => c.stories.assigned === a.length)).toBe(true)
    expect(cards.some((c) => c.stories.accepted > 0)).toBe(true)
    expect(cards.some((c) => c.attendance.rate !== null)).toBe(true)
  })

  it("leaves the finished cohort mostly certified, through the real engines", () => {
    const cards = traineesOf("sn-06").map((t) => scorecardFor(t.id, now)!)
    const certified = cards.filter((c) => c.readiness.certified)
    expect(certified.length).toBeGreaterThanOrEqual(4)
    expect(certified.length).toBeLessThan(cards.length)
    for (const c of certified) {
      expect(c.readiness.coverage).toBe(100)
      expect(c.readiness.composite!).toBeGreaterThanOrEqual(70)
    }
  })

  it("puts the current cohort in week 4, with a spread of statuses", () => {
    const cards = traineesOf("sn-07").map((t) => scorecardFor(t.id, now)!)
    const statuses = new Set(cards.map((c) => c.readiness.status))
    expect(statuses.has("on_track")).toBe(true)
    expect(statuses.has("at_risk")).toBe(true)
    expect(cards.every((c) => !c.readiness.certified)).toBe(true)
    expect(cards.every((c) => c.weeks[3].open && !c.weeks[4].open)).toBe(true)
  })

  it("gives every sample sitting a proctoring log that matches its counts, inside the sitting", () => {
    const sittings = getSittings().filter((s) => s.finishedAt !== null)
    expect(sittings.some((s) => integrityTotal(s.integrity) > 0)).toBe(true)
    for (const s of sittings) {
      const events = s.events ?? []
      expect(events.filter((e) => isLapse(e.kind)), s.id).toHaveLength(integrityTotal(s.integrity))
      for (const e of events) {
        expect(e.at, s.id).toBeGreaterThan(s.startedAt)
        expect(e.at, s.id).toBeLessThanOrEqual(s.finishedAt!)
        expect(e.question, s.id).toBeLessThan(s.questionIds.length)
      }
      expect(events.map((e) => e.at), s.id).toEqual([...events.map((e) => e.at)].sort((x, y) => x - y))
    }
  })

  it("is idempotent", () => {
    const before = getTrainees().length
    ensureSeeded(now)
    expect(getTrainees()).toHaveLength(before)
  })

  it("brings a new trainee up to yesterday, so today's plan is ready to work through", () => {
    const t = {
      id: "t-u-test",
      name: "Test Trainee",
      email: "test@trainee.example",
      cohortId: CURRENT_COHORT_ID,
      instanceUrl: null,
      instanceUser: "admin",
      joinedAt: now,
      seeded: false,
    }
    upsertTrainee(t)
    seedSampleHistory(t, now)
    const sc = scorecardFor(t.id, now)!
    // Tuesday of week 4: weeks 1-3 complete, Monday's lesson and exercise done, Tuesday's not.
    expect(sc.weeks.slice(0, 3).every((w) => w.complete)).toBe(true)
    expect(sc.weeks[3]).toMatchObject({ lessonsDone: 1, practicalsDone: 1, complete: false })
    expect(sc.evidence.practicalsDone.has("w04-p2")).toBe(false)
    expect(practiceChecks(t.id)).toHaveLength(16)
    expect(practiceChecks(t.id).every((c) => c.passed)).toBe(true)
    // Two labs failed once before passing: failures to learn from.
    expect(sc.evidence.labs["lab-w01-incident"]).toMatchObject({ status: "passed", attempts: 2 })
    expect(sc.evidence.labs["lab-w03-catalog"]).toMatchObject({ status: "passed", attempts: 2 })
    expect(sc.readiness.status).toBe("on_track")
    expect(sc.stories.accepted).toBe(1)
    expect(sc.stories.inReview).toBe(1)
    expect(sc.attendance.absent).toBeGreaterThanOrEqual(1)
  })

  it("holds one two-hour live session every working day, in the timetable's live slot", () => {
    const sessions = getLiveSessions(CURRENT_COHORT_ID)
    const byDay = new Map<string, number>()
    for (const s of sessions) {
      const d = new Date(s.startsAt)
      expect([1, 2, 3, 4, 5], s.id).toContain(d.getDay())
      expect([d.getHours(), d.getMinutes(), s.minutes], s.id).toEqual([14, 0, 120])
      const key = d.toDateString()
      byDay.set(key, (byDay.get(key) ?? 0) + 1)
    }
    expect([...byDay.values()].every((n) => n === 1)).toBe(true)
  })

  it("starts Cohort 08 two working days before the day of the demo, so the demo opens on day 3", () => {
    expect(startingCohortStart(Date.parse("2026-12-11T10:00:00"))).toBe("2026-12-09") // Friday: from Wednesday
    expect(startingCohortStart(Date.parse("2026-12-14T10:00:00"))).toBe("2026-12-10") // Monday: from the Thursday before
    expect(startingCohortStart(Date.parse("2026-12-12T10:00:00"))).toBe("2026-12-10") // Saturday: Monday is day 3
  })

  it("puts Cohort 08 on week 1, day 3, with its first two days' sessions held and work under way", () => {
    // 8 December 2026 is a Tuesday: week 1 runs Friday the 4th, Monday, Tuesday (day 3), Wednesday, Thursday.
    const cohort = getCohort(STARTING_COHORT_ID)!
    expect(cohort.startDate).toBe("2026-12-04")
    const T = getProgram().timetable
    expect(trainingDayAt(cohort, 12, T, now)).toMatchObject({ weekNumber: 1, day: 3, upcoming: false })
    const sessions = getLiveSessions(STARTING_COHORT_ID)
    expect(sessions).toHaveLength(60)
    expect(sessions[0]).toMatchObject({ startsAt: Date.parse("2026-12-04T14:00:00"), title: "Week 1 kickoff: Platform, ITIL & ITSM" })
    for (const s of sessions) expect([1, 2, 3, 4, 5], s.id).toContain(new Date(s.startsAt).getDay())
    const peers = traineesOf(STARTING_COHORT_ID)
    const held = sessions.filter((s) => s.startsAt < now)
    expect(held).toHaveLength(2)
    for (const s of held) expect(Object.keys(s.attendance), s.id).toHaveLength(peers.length)
    for (const t of peers) {
      const sc = scorecardFor(t.id, now)!
      expect(sc.weeks[0], t.id).toMatchObject({ open: true, complete: false })
      expect(sc.weeks[0].lessonsDone, t.id).toBeGreaterThan(0)
      expect(sc.weeks[1].open, t.id).toBe(false)
    }
  })

  it("moves Cohort 08 along each day, so a new joiner always opens on day 3 with days 1 and 2 done", () => {
    const joiner = {
      id: "t-u-new-joiner",
      name: "New Joiner",
      email: "new.joiner@trainee.example",
      cohortId: STARTING_COHORT_ID,
      instanceUrl: null,
      instanceUser: "admin",
      joinedAt: now,
      seeded: false,
    }
    upsertTrainee(joiner)
    seedSampleHistory(joiner, now)
    const week1 = getCurriculum().weeks[0]
    const firstTwo = new Set([week1.lessons[0].id, week1.lessons[1].id])
    // Days 1 and 2: their lessons, and their exercises validated. Day 3's are today's to do.
    expect(lessonsDone(joiner.id)).toEqual(firstTwo)
    expect(practiceChecks(joiner.id).map((c) => c.practicalId).sort()).toEqual(["w01-p1", "w01-p2"])
    expect(practiceChecks(joiner.id).every((c) => c.passed && c.at < now)).toBe(true)
    setLessonDone(joiner.id, week1.lessons[2].id, true)

    // The same day: nothing moves, today's work stays.
    keepStartingCohortCurrent(now + 3 * 60 * 60 * 1000)
    expect(getCohort(STARTING_COHORT_ID)!.startDate).toBe("2026-12-04")
    expect(lessonsDone(joiner.id).size).toBe(3)

    // Two days later (Thursday): week 1 began on Tuesday, so Thursday is day 3 again, with days 1 and 2 done as of the new dates.
    const thursday = Date.parse("2026-12-10T09:30:00")
    keepStartingCohortCurrent(thursday)
    const cohort = getCohort(STARTING_COHORT_ID)!
    expect(cohort.startDate).toBe("2026-12-08")
    expect(trainingDayAt(cohort, 12, getProgram().timetable, thursday)).toMatchObject({ weekNumber: 1, day: 3, upcoming: false })
    expect(lessonsDone(joiner.id)).toEqual(firstTwo)
    expect(practiceChecks(joiner.id).map((c) => c.practicalId).sort()).toEqual(["w01-p1", "w01-p2"])
    expect(practiceChecks(joiner.id).every((c) => c.at >= Date.parse("2026-12-08T00:00:00") && c.at < thursday)).toBe(true)
    // The instance a new joiner registers on day 1.
    expect(getTrainees().find((t) => t.id === joiner.id)?.instanceUrl).toBe(sampleInstanceFor(joiner))
    const sessions = getLiveSessions(STARTING_COHORT_ID)
    expect(sessions).toHaveLength(60)
    expect(Math.min(...sessions.map((s) => s.startsAt))).toBe(Date.parse("2026-12-08T14:00:00"))
    for (const s of sessions.filter((x) => x.startsAt < thursday)) expect(s.attendance[joiner.id], s.id).toBeDefined()
    // The other cohorts are untouched.
    expect(getCohort(CURRENT_COHORT_ID)!.startDate).toBe("2026-11-16")
  })
})
