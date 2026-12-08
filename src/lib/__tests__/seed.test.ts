import { describe, expect, it } from "vitest"
import { CURRENT_COHORT_ID, ensureSeeded, seedSampleHistory } from "@/lib/seed"
import { getCohorts, getTrainees, scorecardFor, traineesOf, upsertTrainee } from "@/lib/workbench"
import { clearData } from "@/lib/storage"

/** Runs against the in-memory fallback storage (no localStorage in node). */
describe("demo seed", () => {
  const now = Date.parse("2026-12-08T10:00:00")
  clearData()
  ensureSeeded(now)

  it("creates two cohorts for the demo client", () => {
    expect(getCohorts().map((c) => c.id)).toEqual(["sn-06", "sn-07"])
    expect(traineesOf("sn-06")).toHaveLength(8)
    expect(traineesOf("sn-07")).toHaveLength(11)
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
  })
})
