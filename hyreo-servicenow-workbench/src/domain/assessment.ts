/**
 * The weekly assessment sitting: a pure state machine. Every function takes
 * `now` as an argument, so a whole sitting is driven in tests without a timer.
 *
 * Rules:
 *   - One continuous clock, derived: questions × secondsPerQuestion.
 *   - Forward only: a question is answered or skipped, never revisited.
 *   - A skip is recorded as a skip and reported apart from a wrong answer.
 *   - Options are shuffled once per attempt, seeded, and stored on the sitting.
 *   - At zero the sitting ends; unanswered questions count as skipped.
 */
import { createSeededRng, shuffleSeeded } from "@/lib/seededRng"
import type { Assessment, Question } from "@/domain/types"

export type Response = { kind: "answered"; optionId: string } | { kind: "skipped" }

export interface Sitting {
  id: string
  assessmentId: string
  traineeId: string
  attempt: number
  startedAt: number
  budgetSeconds: number
  questionIds: string[]
  optionOrder: Record<string, string[]>
  responses: Record<string, Response>
  cursor: number
  finishedAt: number | null
  endedBy: "submitted" | "expired" | null
  /** Light integrity signals: times the page was hidden or lost focus during the sitting. */
  integrity: { hidden: number; blur: number }
}

export function budgetSeconds(a: Assessment): number {
  return a.questions.length * a.secondsPerQuestion
}

export function startSitting(a: Assessment, traineeId: string, attempt: number, now: number, id: string): Sitting {
  const optionOrder: Record<string, string[]> = {}
  for (const q of a.questions) {
    const rng = createSeededRng(`${traineeId}:${a.id}:${attempt}:${q.id}`)
    optionOrder[q.id] = shuffleSeeded(
      q.options.map((o) => o.id),
      rng,
    )
  }
  return {
    id,
    assessmentId: a.id,
    traineeId,
    attempt,
    startedAt: now,
    budgetSeconds: budgetSeconds(a),
    questionIds: a.questions.map((q) => q.id),
    optionOrder,
    responses: {},
    cursor: 0,
    finishedAt: null,
    endedBy: null,
    integrity: { hidden: 0, blur: 0 },
  }
}

export function remainingSeconds(s: Sitting, now: number): number {
  return Math.max(0, s.budgetSeconds - Math.floor((now - s.startedAt) / 1000))
}

export function isFinished(s: Sitting): boolean {
  return s.finishedAt !== null
}

/** End the sitting on time: every unanswered question becomes a skip. */
export function expire(s: Sitting): Sitting {
  if (isFinished(s)) return s
  const responses = { ...s.responses }
  for (const id of s.questionIds) if (!responses[id]) responses[id] = { kind: "skipped" }
  return {
    ...s,
    responses,
    cursor: s.questionIds.length,
    finishedAt: s.startedAt + s.budgetSeconds * 1000,
    endedBy: "expired",
  }
}

/** Expire the sitting if its clock has run out; otherwise return it unchanged. */
export function settle(s: Sitting, now: number): Sitting {
  return !isFinished(s) && remainingSeconds(s, now) === 0 ? expire(s) : s
}

/**
 * Answer (optionId) or skip (null) the current question, and move on.
 * Answering the last question submits the sitting.
 */
export function respond(s: Sitting, questionId: string, optionId: string | null, now: number): Sitting {
  const settled = settle(s, now)
  if (isFinished(settled)) return settled
  if (settled.questionIds[settled.cursor] !== questionId) {
    throw new Error(`Question ${questionId} is not the current question`)
  }
  if (optionId !== null && !settled.optionOrder[questionId]?.includes(optionId)) {
    throw new Error(`Option ${optionId} does not belong to question ${questionId}`)
  }
  const responses: Record<string, Response> = {
    ...settled.responses,
    [questionId]: optionId === null ? { kind: "skipped" } : { kind: "answered", optionId },
  }
  const cursor = settled.cursor + 1
  const last = cursor >= settled.questionIds.length
  return {
    ...settled,
    responses,
    cursor,
    finishedAt: last ? now : null,
    endedBy: last ? "submitted" : null,
  }
}

export function currentQuestion(s: Sitting, a: Assessment): Question | undefined {
  if (isFinished(s)) return undefined
  return a.questions.find((q) => q.id === s.questionIds[s.cursor])
}

export interface SittingScore {
  earned: number
  max: number
  percent: number
  passed: boolean
  correct: number
  wrong: number
  skipped: number
}

/** Scored against the current declaration; a question since removed from it scores nothing either way. */
export function scoreSitting(s: Sitting, a: Assessment): SittingScore {
  let earned = 0
  let max = 0
  let correct = 0
  let wrong = 0
  let skipped = 0
  for (const id of s.questionIds) {
    const q = a.questions.find((x) => x.id === id)
    if (!q) continue
    max += q.points
    const r = s.responses[id]
    if (!r || r.kind === "skipped") skipped++
    else if (r.optionId === q.answer) {
      correct++
      earned += q.points
    } else wrong++
  }
  const percent = max > 0 ? Math.round((earned / max) * 100) : 0
  return { earned, max, percent, passed: percent >= a.passMark, correct, wrong, skipped }
}

export interface ReviewRow {
  question: Question
  /** Options in the order this sitting showed them, lettered A–D. */
  options: { id: string; text: string; letter: string }[]
  picked: string | null
  outcome: "correct" | "wrong" | "skipped"
}

export function reviewSitting(s: Sitting, a: Assessment): ReviewRow[] {
  const rows: ReviewRow[] = []
  for (const id of s.questionIds) {
    const q = a.questions.find((x) => x.id === id)
    if (!q) continue
    const order = s.optionOrder[id] ?? q.options.map((o) => o.id)
    const options = order
      .map((oid, i) => {
        const o = q.options.find((x) => x.id === oid)
        return o ? { id: o.id, text: o.text, letter: String.fromCharCode(65 + i) } : null
      })
      .filter((o): o is { id: string; text: string; letter: string } => o !== null)
    const r = s.responses[id]
    const picked = r && r.kind === "answered" ? r.optionId : null
    rows.push({
      question: q,
      options,
      picked,
      outcome: picked === null ? "skipped" : picked === q.answer ? "correct" : "wrong",
    })
  }
  return rows
}

export function finishedSittings(all: Sitting[], assessmentId: string, traineeId: string): Sitting[] {
  return all
    .filter((s) => s.assessmentId === assessmentId && s.traineeId === traineeId && isFinished(s))
    .sort((a, b) => (a.finishedAt ?? 0) - (b.finishedAt ?? 0))
}

export function activeSitting(all: Sitting[], assessmentId: string, traineeId: string): Sitting | undefined {
  return all.find((s) => s.assessmentId === assessmentId && s.traineeId === traineeId && !isFinished(s))
}

export function bestScore(all: Sitting[], a: Assessment, traineeId: string): SittingScore | null {
  const done = finishedSittings(all, a.id, traineeId)
  if (!done.length) return null
  return done.map((s) => scoreSitting(s, a)).reduce((best, x) => (x.percent > best.percent ? x : best))
}

export type StartCheck = { ok: true; attempt: number } | { ok: false; reason: string }

export function canStart(
  all: Sitting[],
  a: Assessment,
  traineeId: string,
  gate: { open: boolean; reason?: string },
): StartCheck {
  if (!gate.open) return { ok: false, reason: gate.reason ?? "This assessment is not open yet." }
  const done = finishedSittings(all, a.id, traineeId)
  if (done.some((s) => scoreSitting(s, a).passed)) {
    return { ok: false, reason: "You have already passed this assessment." }
  }
  if (done.length >= a.maxAttempts) {
    return { ok: false, reason: `All ${a.maxAttempts} attempts have been used.` }
  }
  return { ok: true, attempt: done.length + 1 }
}
