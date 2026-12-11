import { describe, expect, it } from "vitest"
import { ASSESSMENTS } from "@/domain/content"
import { isCodeQuestion, type ChoiceQuestion, type CodeQuestion } from "@/domain/types"
import { codePoints } from "@/domain/codeGrading"
import {
  budgetSeconds,
  canStart,
  currentQuestion,
  expire,
  integrityTotal,
  isLapse,
  recordEvent,
  remainingSeconds,
  respond,
  respondCode,
  reviewSitting,
  scoreSitting,
  settle,
  startSitting,
  type Sitting,
} from "@/domain/assessment"

// A multiple-choice-only assessment; coding questions have their own block below.
const a = ASSESSMENTS.find((x) => x.id === "assess-01")!
const T0 = 10_000_000

function answerAll(s: Sitting, pick: (qid: string) => string | null, step = 10_000): Sitting {
  let cur = s
  s.questionIds.forEach((qid, i) => {
    cur = respond(cur, qid, pick(qid), s.startedAt + (i + 1) * step)
  })
  return cur
}
function choice(qid: string, from = a): ChoiceQuestion {
  const q = from.questions.find((x) => x.id === qid)!
  if (isCodeQuestion(q)) throw new Error(`${qid} is a coding question`)
  return q
}
const correct = (qid: string) => choice(qid).answer
const wrong = (qid: string) => choice(qid).options.find((o) => o.id !== correct(qid))!.id

describe("a sitting", () => {
  it("derives one budget from the per-question allowance", () => {
    expect(budgetSeconds(a)).toBe(a.questions.length * a.secondsPerQuestion)
    expect(startSitting(a, "t1", 1, T0, "s").budgetSeconds).toBe(budgetSeconds(a))
  })

  it("shuffles options stably per trainee and attempt, keeping every option", () => {
    const s1 = startSitting(a, "t1", 1, T0, "s1")
    const s2 = startSitting(a, "t1", 1, T0 + 5, "s2")
    expect(s1.optionOrder).toEqual(s2.optionOrder)
    for (const q of a.questions) expect([...s1.optionOrder[q.id]].sort()).toEqual(choice(q.id).options.map((o) => o.id).sort())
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
    const s = respond(startSitting(a, "t1", 1, T0, "s"), a.questions[0].id, correct(a.questions[0].id), T0 + 1000)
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

describe("coding questions", () => {
  const c = ASSESSMENTS.find((x) => x.id === "assess-03")!
  const code = c.questions.find(isCodeQuestion) as CodeQuestion
  const others = c.questions.filter((q) => q.id !== code.id)

  /** Answer every question in order: choices right, the coding one with `passed` of its tests. */
  function sitWith(passed: number): Sitting {
    let s = startSitting(c, "t1", 1, T0, "c")
    for (const qid of s.questionIds) {
      s =
        qid === code.id
          ? respondCode(s, qid, { code: "function x() {}", passed, total: code.tests.length }, T0 + 1000)
          : respond(s, qid, choice(qid, c).answer, T0 + 1000)
    }
    return s
  }

  it("gets its own time allowance in the budget and no option order", () => {
    expect(budgetSeconds(c)).toBe(others.length * c.secondsPerQuestion + (code.seconds ?? c.secondsPerQuestion))
    expect(startSitting(c, "t1", 1, T0, "s").optionOrder[code.id]).toBeUndefined()
  })

  it("earns points in proportion to the tests passed, and counts as correct only when all pass", () => {
    const max = others.reduce((n, q) => n + q.points, 0) + code.points
    const full = scoreSitting(sitWith(code.tests.length), c)
    expect(full).toMatchObject({ earned: max, max, percent: 100, correct: c.questions.length, wrong: 0 })

    const half = Math.floor(code.tests.length / 2)
    const part = scoreSitting(sitWith(half), c)
    expect(part.earned).toBeCloseTo(max - code.points + codePoints(half, code.tests.length, code.points), 5)
    expect(part).toMatchObject({ correct: others.length, wrong: 1 })

    const none = scoreSitting(sitWith(0), c)
    expect(none.earned).toBe(max - code.points)
  })

  it("reviews a coding answer as correct, partial or wrong", () => {
    const row = (passed: number) => reviewSitting(sitWith(passed), c).find((r) => r.question.id === code.id)!
    expect(row(code.tests.length).outcome).toBe("correct")
    expect(row(1).outcome).toBe("partial")
    expect(row(0).outcome).toBe("wrong")
    expect(row(1).code).toMatchObject({ passed: 1, total: code.tests.length })
    expect(row(1).options).toEqual([])
  })

  it("refuses a choice answer for a coding question", () => {
    let s = startSitting(c, "t1", 1, T0, "c")
    while (s.questionIds[s.cursor] !== code.id) s = respond(s, s.questionIds[s.cursor], null, T0 + 1)
    expect(() => respond(s, code.id, "a", T0 + 2)).toThrow()
  })
})

describe("the proctoring log", () => {
  it("logs each lapse with its time and question, and counts it", () => {
    let s = startSitting(a, "t1", 1, T0, "s")
    s = recordEvent(s, "hidden", T0 + 1_000)
    s = respond(s, s.questionIds[0], correct(s.questionIds[0]), T0 + 2_000)
    s = recordEvent(s, "fullscreenExit", T0 + 3_000)
    s = recordEvent(s, "cameraOff", T0 + 4_000)
    expect(s.events).toEqual([
      { at: T0 + 1_000, kind: "hidden", question: 0 },
      { at: T0 + 3_000, kind: "fullscreenExit", question: 1 },
      { at: T0 + 4_000, kind: "cameraOff", question: 1 },
    ])
    expect(s.integrity).toEqual({ hidden: 1, blur: 0, fullscreenExits: 1, cameraOff: 1 })
    expect(integrityTotal(s.integrity)).toBe(3)
  })

  it("logs a return only when it puts right an open lapse, and never counts it", () => {
    let s = startSitting(a, "t1", 1, T0, "s")
    // Entering full screen to begin, or the camera coming on, is not a return.
    expect(recordEvent(s, "fullscreenEnter", T0 + 1)).toBe(s)
    expect(recordEvent(s, "cameraOn", T0 + 1)).toBe(s)
    s = recordEvent(s, "blur", T0 + 1_000)
    s = recordEvent(s, "returned", T0 + 2_000)
    expect(recordEvent(s, "returned", T0 + 2_500)).toBe(s)
    s = recordEvent(s, "fullscreenExit", T0 + 3_000)
    s = recordEvent(s, "fullscreenEnter", T0 + 4_000)
    expect(s.events?.map((e) => e.kind)).toEqual(["blur", "returned", "fullscreenExit", "fullscreenEnter"])
    expect(s.events?.filter((e) => isLapse(e.kind))).toHaveLength(2)
    expect(integrityTotal(s.integrity)).toBe(2)
  })

  it("logs nothing once the sitting is finished", () => {
    const done = answerAll(startSitting(a, "t1", 1, T0, "s"), correct)
    expect(recordEvent(done, "hidden", T0 + 999_999)).toBe(done)
  })
})
