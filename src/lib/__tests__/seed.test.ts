import { describe, expect, it } from "vitest"
import {
  CURRENT_COHORT_ID,
  PLANNED_COHORT_ID,
  STARTING_COHORT_ID,
  ensureSeeded,
  keepStartingCohortCurrent,
  seedSampleHistory,
} from "@/lib/seed"
import {
  getCandidates,
  getCohort,
  getCohorts,
  getCurriculum,
  getLiveSessions,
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
  validatePractical,
} from "@/lib/workbench"
import { cohortFill, seatsProblem } from "@/domain/intake"
import { needsMarking, pastSessions } from "@/domain/attendance"
import { clearData } from "@/lib/storage"
import { trainingDayAt } from "@/domain/schedule"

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

  it("starts Cohort 08 on the day of the demo, with nobody past day 1", () => {
    // 8 December 2026 is a Tuesday: week 1 runs Tuesday to the next Monday.
    const cohort = getCohort(STARTING_COHORT_ID)!
    expect(cohort.startDate).toBe("2026-12-08")
    const T = getProgram().timetable
    expect(trainingDayAt(cohort, 12, T, now)).toMatchObject({ weekNumber: 1, day: 1, upcoming: false })
    const sessions = getLiveSessions(STARTING_COHORT_ID)
    expect(sessions).toHaveLength(60)
    expect(sessions[0]).toMatchObject({ startsAt: Date.parse("2026-12-08T14:00:00"), title: "Week 1 kickoff: Platform, ITIL & ITSM" })
    for (const s of sessions) expect([1, 2, 3, 4, 5], s.id).toContain(new Date(s.startsAt).getDay())
    for (const t of traineesOf(STARTING_COHORT_ID)) {
      const sc = scorecardFor(t.id, now)!
      expect(sc.weeks[0], t.id).toMatchObject({ lessonsDone: 0, practicalsDone: 0, open: true })
      expect(sc.weeks[1].open, t.id).toBe(false)
    }
  })

  it("moves Cohort 08 to the current day and clears its work, so a new joiner always starts fresh", () => {
    const joiner = {
      id: "t-u-new-joiner",
      name: "New Joiner",
      email: "new.joiner@trainee.example",
      cohortId: STARTING_COHORT_ID,
      instanceUrl: "https://dev-new-joiner.service-now.com",
      instanceUser: "admin",
      joinedAt: now,
      seeded: false,
    }
    upsertTrainee(joiner)
    const week1 = getCurriculum().weeks[0]
    setLessonDone(joiner.id, week1.lessons[0].id, true)
    validatePractical(joiner.id, week1.practicals[0], "", now)

    // The same day: nothing moves, the work stays.
    keepStartingCohortCurrent(now + 3 * 60 * 60 * 1000)
    expect(getCohort(STARTING_COHORT_ID)!.startDate).toBe("2026-12-08")
    expect(lessonsDone(joiner.id).size).toBe(1)

    // Two days later (Thursday): week 1 starts that day, the work is gone, the sessions follow.
    const thursday = Date.parse("2026-12-10T09:30:00")
    keepStartingCohortCurrent(thursday)
    const cohort = getCohort(STARTING_COHORT_ID)!
    expect(cohort.startDate).toBe("2026-12-10")
    expect(trainingDayAt(cohort, 12, getProgram().timetable, thursday)).toMatchObject({ weekNumber: 1, day: 1, upcoming: false })
    expect(lessonsDone(joiner.id).size).toBe(0)
    expect(practiceChecks(joiner.id)).toHaveLength(0)
    expect(getTrainees().find((t) => t.id === joiner.id)?.instanceUrl).toBe(joiner.instanceUrl)
    const sessions = getLiveSessions(STARTING_COHORT_ID)
    expect(sessions).toHaveLength(60)
    expect(Math.min(...sessions.map((s) => s.startsAt))).toBe(Date.parse("2026-12-10T14:00:00"))
    // The other cohorts are untouched.
    expect(getCohort(CURRENT_COHORT_ID)!.startDate).toBe("2026-11-16")
  })
})
