import { describe, expect, it } from "vitest"
import { ASSESSMENTS, BASE_CURRICULUM, PROGRAM, allLabs, findLab } from "@/domain/content"
import {
  apiLabOutcome,
  assessmentGate,
  blendLabScore,
  currentWeekNumber,
  readiness,
  trainerLabOutcome,
  weekProgress,
  type Evidence,
  type LabOutcome,
} from "@/domain/scoring"
import { respond, respondCode, startSitting, type Sitting } from "@/domain/assessment"
import { isCodeQuestion } from "@/domain/types"
import { EMPTY_TRAINER_INPUTS, type Cohort, type LabRunRecord, type ReviewRecord } from "@/domain/records"
import { MockValidationClient, type KeyValueStore } from "@/domain/validation/mock"

const DAY = 86_400_000
const START = Date.parse("2026-09-01T00:00:00")
const cohort: Cohort = { id: "c", name: "C", startDate: "2026-09-01", client: "X", location: "Y", trainers: [], seats: 12 }

function memoryStore(): KeyValueStore {
  const m = new Map<string, unknown>()
  return { get: <T,>(k: string) => m.get(k) as T | undefined, set: (k, v) => void m.set(k, v) }
}

function sat(assessmentId: string, traineeId: string, allCorrect: boolean): Sitting {
  const a = ASSESSMENTS.find((x) => x.id === assessmentId)!
  let s = startSitting(a, traineeId, 1, START, `s-${assessmentId}`)
  for (const q of a.questions) {
    s = isCodeQuestion(q)
      ? respondCode(s, q.id, { code: "", passed: allCorrect ? q.tests.length : 0, total: q.tests.length }, START + 1000)
      : respond(s, q.id, allCorrect ? q.answer : q.options.find((o) => o.id !== q.answer)!.id, START + 1000)
  }
  return s
}

const outcome = (labId: string, score: number | null, status: LabOutcome["status"] = "passed"): LabOutcome => ({
  labId,
  kind: "api",
  status,
  functional: score,
  quality: score,
  score,
  attempts: 1,
  runs: 1,
  lastAt: START,
  failing: [],
  latestRunId: null,
  feedback: "",
})

const evidence = (labs: Record<string, LabOutcome>, sittings: Sitting[] = [], trainer = EMPTY_TRAINER_INPUTS): Evidence => ({
  lessonsDone: new Set(),
  practicalsDone: new Set(),
  labs,
  sittings,
  trainer,
})

describe("lab scores", () => {
  it("blend 75% functional and 25% quality, falling back to functional alone", () => {
    expect(blendLabScore(100, 60, PROGRAM.labScoreWeights)).toBe(90)
    expect(blendLabScore(80, null, PROGRAM.labScoreWeights)).toBe(80)
    expect(blendLabScore(null, 90, PROGRAM.labScoreWeights)).toBeNull()
  })

  it("an automated lab is passed once any run passed; incomplete and error runs are not attempts", () => {
    const store = memoryStore()
    const mock = new MockValidationClient(store, { now: () => START + 10 * DAY })
    const lab = findLab(BASE_CURRICULUM, "lab-w03-catalog")!.lab
    const rec = (attempt: number, outcome: "pass" | "fail", at: number): LabRunRecord => {
      const runId = mock.seedFinishedRun({
        instanceUrl: "https://i.service-now.com",
        username: "admin",
        request_key: `k${attempt}`,
        assignment: "catalog",
        mode: "full",
        createdAt: at,
        outcome,
      })
      return { traineeId: "t", labId: lab.id, attempt, requestKey: `k${attempt}`, runId, instanceUrl: "https://i.service-now.com", assignment: "catalog", mode: "full", createdAt: at }
    }
    const failedOnly = [rec(1, "fail", START)]
    const o1 = apiLabOutcome(lab, failedOnly, (id) => mock.reportSync(id), PROGRAM)
    expect(o1.status).toBe("failed")
    expect(o1.failing.some((f) => f.dimension === "functional")).toBe(true)

    const both = [...failedOnly, rec(2, "pass", START + DAY)]
    const o2 = apiLabOutcome(lab, both, (id) => mock.reportSync(id), PROGRAM)
    expect(o2.status).toBe("passed")
    expect(o2.attempts).toBe(2)
    expect(o2.functional).toBe(100)
    expect(o2.failing.every((f) => f.dimension === "quality")).toBe(true)

    expect(apiLabOutcome(lab, [], () => undefined, PROGRAM).status).toBe("not_started")
  })

  it("a reviewed lab follows the latest review", () => {
    const lab = findLab(BASE_CURRICULUM, "lab-w02-config")!.lab
    const r = (status: ReviewRecord["status"], at: number, score: number | null): ReviewRecord => ({
      id: `r${at}`, traineeId: "t", labId: lab.id, submittedAt: at, note: "", status, score, feedback: "f", reviewedAt: status === "pending" ? null : at + 1, reviewer: "x",
    })
    expect(trainerLabOutcome(lab, []).status).toBe("not_started")
    expect(trainerLabOutcome(lab, [r("pending", 1, null)]).status).toBe("pending_review")
    expect(trainerLabOutcome(lab, [r("rework", 1, 50), r("pending", 2, null)])).toMatchObject({ status: "pending_review", score: 50 })
    expect(trainerLabOutcome(lab, [r("rework", 1, 50), r("verified", 2, 80)])).toMatchObject({ status: "verified", score: 80 })
  })
})

describe("schedule", () => {
  it("opens week N seven days after week N-1 and caps at twelve", () => {
    expect(currentWeekNumber(cohort, 12, START - 1)).toBe(0)
    expect(currentWeekNumber(cohort, 12, START)).toBe(1)
    expect(currentWeekNumber(cohort, 12, START + 7 * DAY)).toBe(2)
    expect(currentWeekNumber(cohort, 12, START + 400 * DAY)).toBe(12)
  })
  it("gates the weekly assessment behind the week's lessons", () => {
    const w = BASE_CURRICULUM.weeks[0]
    const ev = evidence({})
    const wp = weekProgress(w, ev, cohort, "t", ASSESSMENTS, START + DAY)
    expect(assessmentGate(wp).open).toBe(false)
    const all = { ...ev, lessonsDone: new Set(w.lessons.map((l) => l.id)) }
    expect(assessmentGate(weekProgress(w, all, cohort, "t", ASSESSMENTS, START + DAY)).open).toBe(true)
    expect(weekProgress(BASE_CURRICULUM.weeks[5], all, cohort, "t", ASSESSMENTS, START + DAY).open).toBe(false)
  })
})

describe("readiness", () => {
  const now = START + 30 * DAY

  it("weights only the areas with evidence and reports how much of the framework that covers", () => {
    const ev = evidence(
      {
        "lab-w03-catalog": outcome("lab-w03-catalog", 80),
        "lab-w03-scripting": outcome("lab-w03-scripting", 90),
        "lab-w01-incident": outcome("lab-w01-incident", 70),
      },
      [],
      { ...EMPTY_TRAINER_INPUTS, communication: 60 },
    )
    const r = readiness(BASE_CURRICULUM, PROGRAM, ASSESSMENTS, ev, "t", cohort, now)
    const byId = Object.fromEntries(r.areas.map((a) => [a.area.id, a.score]))
    expect(byId).toEqual({ scripting: 85, knowledge: null, admin: 70, capstone: null, communication: 60 })
    expect(r.coverage).toBe(60)
    expect(r.composite).toBe(Math.round((85 * 30 + 70 * 20 + 60 * 10) / 60))
    expect(r.certified).toBe(false)
    expect(r.gaps.some((g) => g.includes("No evidence yet"))).toBe(true)
  })

  it("is null and not started with no evidence at all", () => {
    const r = readiness(BASE_CURRICULUM, PROGRAM, ASSESSMENTS, evidence({}), "t", cohort, START)
    expect(r.composite).toBeNull()
    expect(r.coverage).toBe(0)
    expect(r.status).toBe("not_started")
  })

  it("certifies only with every lab done, every area evidenced, the final passed and the mark reached", () => {
    const labs = Object.fromEntries(allLabs(BASE_CURRICULUM).map((l) => [l.id, outcome(l.id, 90, l.validation.type === "api" ? "passed" : "verified")]))
    const sittings = ASSESSMENTS.map((a) => sat(a.id, "t", true))
    const trainer = { ...EMPTY_TRAINER_INPUTS, communication: 85, capstoneDelivery: 88 }
    const r = readiness(BASE_CURRICULUM, PROGRAM, ASSESSMENTS, evidence(labs, sittings, trainer), "t", cohort, now)
    expect(r.coverage).toBe(100)
    expect(r.certified).toBe(true)
    expect(r.status).toBe("certified")
    expect(r.gaps).toEqual([])

    const noFinal = sittings.filter((s) => s.assessmentId !== PROGRAM.certification.finalAssessmentId)
    const r2 = readiness(BASE_CURRICULUM, PROGRAM, ASSESSMENTS, evidence(labs, noFinal, trainer), "t", cohort, now)
    expect(r2.certified).toBe(false)
    expect(r2.gaps).toContain("Final assessment not passed")

    const oneOpen = { ...labs, "lab-w07-portal": outcome("lab-w07-portal", null, "pending_review") }
    expect(readiness(BASE_CURRICULUM, PROGRAM, ASSESSMENTS, evidence(oneOpen, sittings, trainer), "t", cohort, now).certified).toBe(false)
  })

  it("flags a trainee at risk below the certification mark", () => {
    const ev = evidence({ "lab-w03-catalog": outcome("lab-w03-catalog", 40, "failed") })
    expect(readiness(BASE_CURRICULUM, PROGRAM, ASSESSMENTS, ev, "t", cohort, START + DAY).status).toBe("at_risk")
  })

  it("flags a trainee at risk when they fall the configured number of weeks behind", () => {
    const ev = evidence({ "lab-w03-catalog": outcome("lab-w03-catalog", 95) }, [], { ...EMPTY_TRAINER_INPUTS, communication: 90 })
    const early = readiness(BASE_CURRICULUM, PROGRAM, ASSESSMENTS, ev, "t", cohort, START + DAY)
    expect(early.status).toBe("on_track")
    const later = readiness(BASE_CURRICULUM, PROGRAM, ASSESSMENTS, ev, "t", cohort, START + (7 * PROGRAM.behindWeeksAtRisk + 1) * DAY)
    expect(later.weeksBehind).toBeGreaterThanOrEqual(PROGRAM.behindWeeksAtRisk)
    expect(later.status).toBe("at_risk")
  })
})
