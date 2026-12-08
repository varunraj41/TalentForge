import { describe, expect, it } from "vitest"
import { ASSESSMENTS } from "@/domain/content"
import {
  budgetSeconds,
  canStart,
  currentQuestion,
  expire,
  remainingSeconds,
  respond,
  reviewSitting,
  scoreSitting,
  settle,
  startSitting,
  type Sitting,
} from "@/domain/assessment"

const a = ASSESSMENTS.find((x) => x.id === "assess-03")!
const T0 = 10_000_000

function answerAll(s: Sitting, pick: (qid: string) => string | null, step = 10_000): Sitting {
  let cur = s
  s.questionIds.forEach((qid, i) => {
    cur = respond(cur, qid, pick(qid), s.startedAt + (i + 1) * step)
  })
  return cur
}
const correct = (qid: string) => a.questions.find((q) => q.id === qid)!.answer
const wrong = (qid: string) => a.questions.find((q) => q.id === qid)!.options.find((o) => o.id !== correct(qid))!.id

describe("a sitting", () => {
  it("derives one budget from the per-question allowance", () => {
    expect(budgetSeconds(a)).toBe(a.questions.length * a.secondsPerQuestion)
    expect(startSitting(a, "t1", 1, T0, "s").budgetSeconds).toBe(budgetSeconds(a))
  })

  it("shuffles options stably per trainee and attempt, keeping every option", () => {
    const s1 = startSitting(a, "t1", 1, T0, "s1")
    const s2 = startSitting(a, "t1", 1, T0 + 5, "s2")
    expect(s1.optionOrder).toEqual(s2.optionOrder)
    for (const q of a.questions) expect([...s1.optionOrder[q.id]].sort()).toEqual(q.options.map((o) => o.id).sort())
    const other = startSitting(a, "t1", 2, T0, "s3")
    expect(a.questions.some((q) => other.optionOrder[q.id].join() !== s1.optionOrder[q.id].join())).toBe(true)
  })

  it("goes forward only, and refuses an answer to any question but the current one", () => {
    const s = startSitting(a, "t1", 1, T0, "s")
    expect(() => respond(s, s.questionIds[1], null, T0 + 1)).toThrow()
    const next = respond(s, s.questionIds[0], null, T0 + 1)
    expect(next.cursor).toBe(1)
    expect(() => respond(next, s.questionIds[0], correct(s.questionIds[0]), T0 + 2)).toThrow()
    expect(currentQuestion(next, a)?.id).toBe(s.questionIds[1])
  })

  it("submits on the last answer and scores correct, wrong and skipped apart", () => {
    const s = startSitting(a, "t1", 1, T0, "s")
    const ids = s.questionIds
    const done = answerAll(s, (qid) => (qid === ids[0] ? null : qid === ids[1] ? wrong(qid) : correct(qid)))
    expect(done.endedBy).toBe("submitted")
    const sc = scoreSitting(done, a)
    expect(sc).toMatchObject({ correct: ids.length - 2, wrong: 1, skipped: 1, max: ids.length })
    expect(sc.percent).toBe(Math.round(((ids.length - 2) / ids.length) * 100))
    expect(sc.passed).toBe(sc.percent >= a.passMark)
  })

  it("ends at zero: unanswered questions become skips and it is graded, not discarded", () => {
    const s = respond(startSitting(a, "t1", 1, T0, "s"), a.questions[0].id, a.questions[0].answer, T0 + 1000)
    expect(remainingSeconds(s, T0 + budgetSeconds(a) * 1000 + 5)).toBe(0)
    const settled = settle(s, T0 + budgetSeconds(a) * 1000 + 5)
    expect(settled.endedBy).toBe("expired")
    expect(settled.finishedAt).toBe(T0 + budgetSeconds(a) * 1000)
    expect(scoreSitting(settled, a)).toMatchObject({ correct: 1, skipped: a.questions.length - 1 })
    expect(settle(s, T0 + 1500)).toBe(s)
  })

  it("an answer arriving after time is up does not count", () => {
    const s = startSitting(a, "t1", 1, T0, "s")
    const late = respond(s, s.questionIds[0], correct(s.questionIds[0]), T0 + budgetSeconds(a) * 1000 + 1)
    expect(late.endedBy).toBe("expired")
    expect(scoreSitting(late, a).correct).toBe(0)
  })

  it("reviews each question with the letters the sitting showed", () => {
    const s = startSitting(a, "t1", 1, T0, "s")
    const done = answerAll(s, correct)
    const rows = reviewSitting(done, a)
    expect(rows.every((r) => r.outcome === "correct")).toBe(true)
    for (const r of rows) expect(r.options.map((o) => o.id)).toEqual(s.optionOrder[r.question.id])
    expect(rows[0].options.map((o) => o.letter)).toEqual(["A", "B", "C", "D"])
  })
})

describe("starting", () => {
  const open = { open: true }
  it("respects the gate", () => {
    expect(canStart([], a, "t1", { open: false, reason: "Finish the lessons" })).toEqual({ ok: false, reason: "Finish the lessons" })
    expect(canStart([], a, "t1", open)).toEqual({ ok: true, attempt: 1 })
  })
  it("stops after a pass, and after the last attempt", () => {
    const pass = answerAll(startSitting(a, "t1", 1, T0, "p"), correct)
    expect(canStart([pass], a, "t1", open).ok).toBe(false)
    const fails = Array.from({ length: a.maxAttempts }, (_, i) => answerAll(startSitting(a, "t1", i + 1, T0, `f${i}`), wrong))
    const r = canStart(fails, a, "t1", open)
    expect(r.ok).toBe(false)
    expect(canStart(fails.slice(0, a.maxAttempts - 1), a, "t1", open)).toEqual({ ok: true, attempt: a.maxAttempts })
  })
  it("treats each trainee separately", () => {
    const pass = answerAll(startSitting(a, "t1", 1, T0, "p"), correct)
    expect(canStart([pass], a, "t2", open).ok).toBe(true)
  })
  it("expire() is idempotent", () => {
    const s = expire(startSitting(a, "t1", 1, T0, "s"))
    expect(expire(s)).toBe(s)
  })
})
