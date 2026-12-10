import { describe, expect, it } from "vitest"
import { BASE_CURRICULUM } from "@/domain/content"
import { answerProblem, checkPractical, needsInstance } from "@/domain/practice"
import type { Practical } from "@/domain/types"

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
