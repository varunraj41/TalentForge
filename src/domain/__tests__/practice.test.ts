import { describe, expect, it } from "vitest"
import { BASE_CURRICULUM } from "@/domain/content"
import { answerProblem, checkPractical, describeActual, needsInstance, practiceCheckFromReport } from "@/domain/practice"
import type { Practical } from "@/domain/types"
import type { Check, Criterion, RunReport } from "@/domain/validation/types"
import { normalizeReport } from "@/domain/validation/live"
/** A real report from dev329361 (11 Dec 2026): aryan.malhotra's day 1 exercise, before he had added any favourites. */
import day1Live from "./fixtures/live-practice-w01-p1.json"

const all = BASE_CURRICULUM.weeks.flatMap((w) => w.practicals)
const find = (id: string) => all.find((p) => p.id === id)!
const ANSWER = "Personalising changes only my own view of the form, while configuring changes it for every user of the instance."
const base = { traineeId: "t1", attempt: 1, instanceUrl: "https://dev1.service-now.com", answer: "", at: 0 }

describe("exercise content", () => {
  it("gives every exercise something to validate: instance checks, a written answer, or both", () => {
    for (const p of all) {
      expect(p.checks.length + (p.answer ? 1 : 0), p.id).toBeGreaterThan(0)
      for (const c of p.checks) expect(c.trim().length, p.id).toBeGreaterThan(10)
    }
  })
})

describe("validating an exercise", () => {
  it("passes every instance check when the demo outcome is pass", () => {
    const r = checkPractical(find("w01-p5"), { ...base, outcome: "pass" })
    expect(r.passed).toBe(true)
    expect(r.lines.map((l) => l.label)).toEqual(find("w01-p5").checks)
    expect(r.lines.every((l) => l.passed)).toBe(true)
  })

  it("misses a check, with a reason, when the demo outcome is fail", () => {
    const r = checkPractical(find("w01-p5"), { ...base, outcome: "fail" })
    expect(r.passed).toBe(false)
    const missed = r.lines.filter((l) => !l.passed)
    expect(missed).toHaveLength(1)
    expect(missed[0].detail).toMatch(/validate again/)
  })

  it("is deterministic, sometimes misses on a first attempt, and passes from the second", () => {
    const first = all.filter((p) => p.checks.length).map((p) => checkPractical(p, { ...base, answer: ANSWER, outcome: "realistic" }))
    expect(first.some((r) => !r.passed)).toBe(true)
    expect(first.some((r) => r.passed)).toBe(true)
    expect(checkPractical(find("w02-p3"), { ...base, outcome: "realistic" })).toEqual(checkPractical(find("w02-p3"), { ...base, outcome: "realistic" }))
    for (const p of all.filter((x) => x.checks.length)) {
      expect(checkPractical(p, { ...base, attempt: 2, answer: ANSWER, outcome: "realistic" }).passed, p.id).toBe(true)
    }
  })

  it("cannot check an instance that is not registered", () => {
    const p = find("w02-p1")
    expect(needsInstance(p)).toBe(true)
    const r = checkPractical(p, { ...base, instanceUrl: null, outcome: "pass" })
    expect(r.passed).toBe(false)
    expect(r.lines.every((l) => l.detail === "Register your developer instance first.")).toBe(true)
  })

  it("requires a substantive written answer when the exercise asks a question", () => {
    const p = find("w01-p3")
    expect(p.answer).toBeTruthy()
    const short = checkPractical(p, { ...base, answer: "It is different.", outcome: "pass" })
    expect(short.passed).toBe(false)
    expect(short.lines.at(-1)).toMatchObject({ label: "Written answer", passed: false })
    const full = checkPractical(p, { ...base, answer: `  ${ANSWER}  `, outcome: "pass" })
    expect(full.passed).toBe(true)
    expect(full.answer).toBe(ANSWER)
  })

  it("validates an answer-only exercise without an instance", () => {
    const p = all.find((x) => !x.checks.length && x.answer) as Practical
    expect(needsInstance(p)).toBe(false)
    expect(checkPractical(p, { ...base, instanceUrl: null, answer: ANSWER, outcome: "fail" }).passed).toBe(true)
  })

  it("explains what is wrong with an answer", () => {
    expect(answerProblem("   ")).toMatch(/Write your answer/)
    expect(answerProblem("Too short to count.")).toMatch(/at least 8 words/)
    expect(answerProblem(ANSWER)).toBeNull()
  })
})

describe("exercises the instance grades", () => {
  const graded = all.filter((p) => p.validation)

  it("are week 1's days 1, 2 and 5, each graded as practice-<exercise id>", () => {
    expect(graded.map((p) => p.id)).toEqual(["w01-p1", "w01-p2", "w01-p5"])
    for (const p of graded) {
      expect(p.validation?.assignment).toBe(`practice-${p.id}`)
      expect(p.checks.length, p.id).toBeGreaterThan(0)
    }
  })

  /** A finished live run of `p` in which the checks at `fail` failed with `actual`. */
  function liveReport(p: Practical, fail: Record<number, string> = {}, state: RunReport["state"] = "passed"): RunReport {
    const a = p.validation!.assignment
    const criteria: Criterion[] = p.checks.map((text, i) => {
      const failed = i in fail
      const check: Check = { id: `${a}-${i + 1}`, scenario: text, status: failed ? "failed" : "passed", inputs: "", expected: text, actual: failed ? fail[i] : "{}", method: "script", evidence: [] }
      return { id: `${a}-c${i + 1}`, requirement: text, dimension: "functional", points: 50, status: failed ? "failed" : "passed", missing_checks: [], checks: [check] }
    })
    return {
      run_id: "0".repeat(32), state, message: "", assignment: a, mode: "scripts", functional_score: null, quality_score: null,
      progress: { pending: false, checks: criteria.length, stages: [], assignments: {} },
      assignments: [{ id: a, functional_score: null, quality_score: null, brief: p.task, artifacts: [], criteria }],
      checks: criteria.flatMap((c) => c.checks), atf: null, rubric_version: "", started: "", finished: "", portal_url: "", status_url: "",
    }
  }
  const run = { id: "pc-t1-x-1", traineeId: "t1", attempt: 1, instanceUrl: "https://dev1.service-now.com", at: 5, runId: "0".repeat(32) }

  it("passes when every criterion passed, one line per listed check in order", () => {
    const p = find("w01-p2")
    const r = practiceCheckFromReport(p, liveReport(p), run)
    expect(r.passed).toBe(true)
    expect(r.lines.map((l) => l.label)).toEqual(p.checks)
    expect(r).toMatchObject({ practicalId: "w01-p2", runId: run.runId, at: 5 })
    expect(r).not.toHaveProperty("pending")
  })

  it("says in words what the instance found for a failed check", () => {
    const p = find("w01-p1")
    const r = practiceCheckFromReport(p, liveReport(p, { 1: JSON.stringify({ incident_favourites: ["Incident - All"] }) }, "failed"), run)
    expect(r.passed).toBe(false)
    expect(r.lines[0].passed).toBe(true)
    expect(r.lines[1]).toEqual({ label: p.checks[1], passed: false, detail: "Your instance shows incident favourites: Incident - All." })
  })

  it("passes the instance's own sentence through, and fails checks the run never graded", () => {
    const p = find("w01-p5")
    const none = "No incident with aryan.malhotra as the caller yet."
    expect(practiceCheckFromReport(p, liveReport(p, { 0: none, 1: none, 2: none }, "failed"), run).lines.map((l) => l.detail)).toEqual([none, none, none])
    const empty = { ...liveReport(p, {}, "error"), message: "Check failed to run", assignments: [] }
    const r = practiceCheckFromReport(p, empty, run)
    expect(r.passed).toBe(false)
    expect(r.lines.every((l) => !l.passed && l.detail === "Check failed to run")).toBe(true)
  })

  it("reads a real report from the instance", () => {
    const rep = normalizeReport(day1Live, "https://dev329361.service-now.com")
    expect(rep).toMatchObject({ assignment: "practice-w01-p1", state: "failed", mode: "scripts" })
    const r = practiceCheckFromReport(find("w01-p1"), rep, run)
    expect(r.passed).toBe(false)
    expect(r.lines).toEqual([
      { label: find("w01-p1").checks[0], passed: false, detail: "Your instance shows missing from favourites: Incident, Problem, Change; your favourites: Home." },
      { label: find("w01-p1").checks[1], passed: false, detail: "Your instance shows incident favourites: none." },
    ])
  })

  it("writes what the instance read as plain words", () => {
    expect(describeActual(JSON.stringify({ missing_from_favourites: ["Problem", "Change"], your_favourites: [] }))).toBe(
      "Your instance shows missing from favourites: Problem, Change; your favourites: none.",
    )
    expect(describeActual(JSON.stringify({ filter: "P1/P2", active: true, assignment_group_set: false }))).toBe(
      "Your instance shows filter: P1/P2; active: yes; assignment group set: no.",
    )
    expect(describeActual("")).toMatch(/Not found on your instance/)
  })
})
