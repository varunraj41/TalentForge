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
import { isCodeQuestion, type Assessment, type CodeQuestion, type Question } from "@/domain/types"
import { codePoints } from "@/domain/codeGrading"

export type Response =
  | { kind: "answered"; optionId: string }
  | { kind: "skipped" }
  /** A coding answer: the code as submitted and how many of the tests it passed. */
  | { kind: "code"; code: string; passed: number; total: number }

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
  /**
   * Integrity signals: times the page was hidden or lost focus, and, in a
   * proctored sitting, times full screen was left or the camera went off.
   * Counted, never scored, and nothing else is kept.
   */
  integrity: Integrity
  /**
   * The proctoring log: each of those lapses, and each return from one, with
   * its time and the question on screen. Missing on sittings saved before the
   * log was kept, which have the counts only.
   */
  events?: ProctorEvent[]
}

export interface Integrity {
  hidden: number
  blur: number
  fullscreenExits?: number
  cameraOff?: number
}

export function integrityTotal(i: Integrity): number {
  return i.hidden + i.blur + (i.fullscreenExits ?? 0) + (i.cameraOff ?? 0)
}

/** Lapses (counted in `Integrity`) and the returns that put them right. */
export type ProctorEventKind = "hidden" | "blur" | "returned" | "fullscreenExit" | "fullscreenEnter" | "cameraOff" | "cameraOn"

export interface ProctorEvent {
  at: number
  kind: ProctorEventKind
  /** Index of the question on screen when it happened. */
  question: number
}

const LAPSE_COUNT: Partial<Record<ProctorEventKind, keyof Integrity>> = {
  hidden: "hidden",
  blur: "blur",
  fullscreenExit: "fullscreenExits",
  cameraOff: "cameraOff",
}

/** Each return, and the lapses it puts right. */
const RETURN_FROM: Partial<Record<ProctorEventKind, ProctorEventKind[]>> = {
  returned: ["hidden", "blur"],
  fullscreenEnter: ["fullscreenExit"],
  cameraOn: ["cameraOff"],
}

/** A lapse is noted for the trainer; the other kinds are returns from one. */
export function isLapse(kind: ProctorEventKind): boolean {
  return kind in LAPSE_COUNT
}

/**
 * Log a proctoring event on an unfinished sitting, counting it when it is a
 * lapse. A return is logged only when it puts right a lapse still open, so
 * entering full screen to begin, say, is not a "back in full screen".
 */
export function recordEvent(s: Sitting, kind: ProctorEventKind, at: number): Sitting {
  if (isFinished(s)) return s
  const from = RETURN_FROM[kind]
  if (from) {
    const last = (s.events ?? []).findLast((e) => e.kind === kind || from.includes(e.kind))
    if (!last || last.kind === kind) return s
  }
  const field = LAPSE_COUNT[kind]
  return {
    ...s,
    integrity: field ? { ...s.integrity, [field]: (s.integrity[field] ?? 0) + 1 } : s.integrity,
    events: [...(s.events ?? []), { at, kind, question: s.cursor }],
  }
}

/** A question's time allowance: its own, or the assessment's default. */
export function questionSeconds(a: Assessment, q: Question): number {
  return q.seconds ?? a.secondsPerQuestion
}

/** The sitting's one clock, derived from the per-question allowances. */
export function budgetSeconds(a: Assessment): number {
  return a.questions.reduce((s, q) => s + questionSeconds(a, q), 0)
}

export function startSitting(a: Assessment, traineeId: string, attempt: number, now: number, id: string): Sitting {
  const optionOrder: Record<string, string[]> = {}
  for (const q of a.questions) {
    if (isCodeQuestion(q)) continue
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
    events: [],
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
  if (optionId !== null && !s.optionOrder[questionId]?.includes(optionId) && !isFinished(settle(s, now))) {
    throw new Error(`Option ${optionId} does not belong to question ${questionId}`)
  }
  return advance(s, questionId, optionId === null ? { kind: "skipped" } : { kind: "answered", optionId }, now)
}

/** Submit a coding answer with the test result it earned (graded by `runCode`). */
export function respondCode(
  s: Sitting,
  questionId: string,
  answer: { code: string; passed: number; total: number },
  now: number,
): Sitting {
  return advance(s, questionId, { kind: "code", ...answer }, now)
}

function advance(s: Sitting, questionId: string, response: Response, now: number): Sitting {
  const settled = settle(s, now)
  if (isFinished(settled)) return settled
  if (settled.questionIds[settled.cursor] !== questionId) {
    throw new Error(`Question ${questionId} is not the current question`)
  }
  const responses: Record<string, Response> = { ...settled.responses, [questionId]: response }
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
    else if (r.kind === "code") {
      earned += isCodeQuestion(q) ? codePoints(r.passed, r.total, q.points) : 0
      if (r.total > 0 && r.passed === r.total) correct++
      else wrong++
    } else if (!isCodeQuestion(q) && r.optionId === q.answer) {
      correct++
      earned += q.points
    } else wrong++
  }
  const percent = max > 0 ? Math.round((earned / max) * 100) : 0
  return { earned, max, percent, passed: percent >= a.passMark, correct, wrong, skipped }
}

export interface ReviewRow {
  question: Question
  /** Options in the order this sitting showed them, lettered A–D. Empty for a coding question. */
  options: { id: string; text: string; letter: string }[]
  picked: string | null
  /** For a coding question: what was submitted and how it did. */
  code?: { code: string; passed: number; total: number; question: CodeQuestion }
  outcome: "correct" | "wrong" | "skipped" | "partial"
}

export function reviewSitting(s: Sitting, a: Assessment): ReviewRow[] {
  const rows: ReviewRow[] = []
  for (const id of s.questionIds) {
    const q = a.questions.find((x) => x.id === id)
    if (!q) continue
    const r = s.responses[id]
    if (isCodeQuestion(q)) {
      const code = r?.kind === "code" ? { code: r.code, passed: r.passed, total: r.total, question: q } : undefined
      rows.push({
        question: q,
        options: [],
        picked: null,
        code,
        outcome: !code ? "skipped" : code.passed === code.total ? "correct" : code.passed > 0 ? "partial" : "wrong",
      })
      continue
    }
    const order = s.optionOrder[id] ?? q.options.map((o) => o.id)
    const options = order
      .map((oid, i) => {
        const o = q.options.find((x) => x.id === oid)
        return o ? { id: o.id, text: o.text, letter: String.fromCharCode(65 + i) } : null
      })
      .filter((o): o is { id: string; text: string; letter: string } => o !== null)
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
