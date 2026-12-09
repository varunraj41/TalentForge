import { describe, expect, it } from "vitest"
import { CURRENT_COHORT_ID, PLANNED_COHORT_ID, ensureSeeded, seedSampleHistory } from "@/lib/seed"
import {
  getCandidates,
  getCohorts,
  getLiveSessions,
  getProgram,
  getStoryAssignments,
  getTrainees,
  getTrainers,
  scorecardFor,
  traineesOf,
  upsertTrainee,
} from "@/lib/workbench"
import { cohortFill, seatsProblem } from "@/domain/intake"
import { needsMarking, pastSessions } from "@/domain/attendance"
import { clearData } from "@/lib/storage"

/** Runs against the in-memory fallback storage (no localStorage in node). */
describe("demo seed", () => {
  const now = Date.parse("2026-12-08T10:00:00")
  clearData()
  ensureSeeded(now)

  it("creates a finished, a running and a planned cohort, each with valid seats and a trainer", () => {
    expect(getCohorts().map((c) => c.id)).toEqual(["sn-06", "sn-07", PLANNED_COHORT_ID])
    expect(traineesOf("sn-06")).toHaveLength(8)
    expect(traineesOf("sn-07")).toHaveLength(11)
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

  it("gives a new trainee weeks 1–2 done and one failed catalog run to learn from", () => {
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
    expect(sc.weeks[0].complete).toBe(true)
    expect(sc.weeks[1].complete).toBe(true)
    expect(sc.evidence.labs["lab-w03-catalog"].status).toBe("failed")
    expect(sc.evidence.labs["lab-w03-catalog"].failing.length).toBeGreaterThan(0)
    expect(sc.evidence.labs["lab-w01-incident"]).toMatchObject({ status: "passed", attempts: 2 })
    expect(sc.readiness.status).toBe("on_track")
    expect(sc.stories.accepted).toBe(1)
    expect(sc.stories.inReview).toBe(1)
    expect(sc.attendance.absent).toBeGreaterThanOrEqual(1)
  })
})
