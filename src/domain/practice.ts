/**
 * Validating a daily exercise. An exercise counts only once it passes.
 *
 *   Instance checks   what the exercise should have left on the trainee's
 *                     developer instance. Graded for real by the instance
 *                     when the exercise has a `validation` and the trainee
 *                     works on the connected instance: a Validation API run
 *                     whose report `practiceCheckFromReport` reads. Otherwise
 *                     simulated by `checkPractical`, with the same demo
 *                     outcome setting as lab runs: "realistic" misses one
 *                     check on some first attempts, "pass" and "fail" force
 *                     the result.
 *   Written answer    for exercises that ask a question, checked here for a
 *                     substantive answer.
 *
 * Pure and deterministic: the same trainee, exercise and attempt (or report)
 * give the same result.
 */
import type { Practical } from "@/domain/types"
import type { SimOutcome } from "@/domain/validation/mock"
import type { RunReport } from "@/domain/validation/types"
import { createSeededRng } from "@/lib/seededRng"

export interface PracticeCheckLine {
  label: string
  passed: boolean
  /** Why it failed, and what to do. */
  detail?: string
}

export interface PracticeCheck {
  id: string
  traineeId: string
  practicalId: string
  attempt: number
  instanceUrl: string | null
  at: number
  passed: boolean
  lines: PracticeCheckLine[]
  /** The written answer, when the exercise asks for one. */
  answer?: string
  /** Live only: the instance's run that graded (or is grading) the instance checks. */
  runId?: string
  /** Live only: the run has not finished; `passed` is false and `lines` empty until it does. */
  pending?: boolean
}

/** Shortest written answer that counts, in characters, and in words. */
export const ANSWER_MIN_CHARS = 40
export const ANSWER_MIN_WORDS = 8

export function answerProblem(answer: string): string | null {
  const text = answer.trim()
  const words = text.split(/\s+/).filter(Boolean).length
  if (!text) return "Write your answer before validating."
  if (text.length < ANSWER_MIN_CHARS || words < ANSWER_MIN_WORDS) return `Write a fuller answer: at least ${ANSWER_MIN_WORDS} words.`
  return null
}

/** True when validating this exercise needs the trainee's developer instance. */
export function needsInstance(p: Practical): boolean {
  return p.checks.length > 0
}

export interface CheckInput {
  traineeId: string
  attempt: number
  instanceUrl: string | null
  answer: string
  at: number
  outcome: SimOutcome
}

const NOT_FOUND = "Not found on your instance yet. Finish this step, then validate again."

export function checkPractical(p: Practical, input: CheckInput): PracticeCheck {
  const rng = createSeededRng(`practice:${input.traineeId}:${p.id}:${input.attempt}`)
  const miss =
    !p.checks.length
      ? -1
      : input.outcome === "fail"
        ? p.checks.length - 1
        : input.outcome === "pass"
          ? -1
          : input.attempt === 1 && rng.next() < 0.4
            ? rng.int(p.checks.length)
            : -1

  const lines: PracticeCheckLine[] = p.checks.map((label, i) =>
    !input.instanceUrl
      ? { label, passed: false, detail: "Register your developer instance first." }
      : i === miss
        ? { label, passed: false, detail: NOT_FOUND }
        : { label, passed: true },
  )
  if (p.answer) {
    const problem = answerProblem(input.answer)
    lines.push(problem ? { label: "Written answer", passed: false, detail: problem } : { label: "Written answer", passed: true })
  }

  return {
    id: `pc-${input.traineeId}-${p.id}-${input.attempt}`,
    traineeId: input.traineeId,
    practicalId: p.id,
    attempt: input.attempt,
    instanceUrl: input.instanceUrl,
    at: input.at,
    passed: lines.length > 0 && lines.every((l) => l.passed),
    lines,
    ...(p.answer ? { answer: input.answer.trim() } : {}),
  }
}

/* ------------------------------------------------------------ live runs -- */

const words = (key: string) => key.replace(/_/g, " ")
const shown = (v: unknown): string =>
  typeof v === "boolean" ? (v ? "yes" : "no") : Array.isArray(v) ? (v.length ? v.map(shown).join(", ") : "none") : v === null || v === undefined || v === "" ? "(empty)" : typeof v === "object" ? JSON.stringify(v) : String(v)

/**
 * What a failed live check found, in words. The instance sends either a
 * sentence ("No incident with aryan.malhotra as the caller yet.") or a JSON
 * object of what it read ({"incident_favourites":[]}).
 */
export function describeActual(actual: string): string {
  const text = actual.trim()
  if (!text) return NOT_FOUND
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return text
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return typeof parsed === "string" ? parsed : text
  const parts = Object.entries(parsed as Record<string, unknown>).map(([k, v]) => `${words(k)}: ${shown(v)}`)
  return parts.length ? `Your instance shows ${parts.join("; ")}.` : NOT_FOUND
}

/**
 * A finished live run of an exercise as its validation result: one line per
 * listed check, in the exercise's order (criterion `<assignment>-c<n>`), then
 * the written answer when the exercise asks for one.
 */
export function practiceCheckFromReport(
  p: Practical,
  report: RunReport,
  base: Pick<PracticeCheck, "id" | "traineeId" | "attempt" | "instanceUrl" | "at" | "runId" | "answer">,
): PracticeCheck {
  const assignment = p.validation?.assignment
  const criteria = report.assignments.find((a) => a.id === assignment)?.criteria ?? report.assignments[0]?.criteria ?? []
  const byId = new Map(criteria.map((c) => [c.id, c]))
  const lines: PracticeCheckLine[] = p.checks.map((label, i) => {
    const c = byId.get(`${assignment}-c${i + 1}`) ?? criteria[i]
    if (!c) return { label, passed: false, detail: report.message || "The instance did not grade this check. Validate again." }
    if (c.status === "passed") return { label, passed: true }
    const failed = c.checks.find((k) => k.status !== "passed") ?? c.checks[0]
    if (!failed || failed.status === "unevaluated") {
      return { label, passed: false, detail: `The check could not run${failed?.actual ? `: ${failed.actual}` : "."} Validate again.` }
    }
    return { label, passed: false, detail: describeActual(failed.actual) }
  })
  if (p.answer) {
    const problem = answerProblem(base.answer ?? "")
    lines.push(problem ? { label: "Written answer", passed: false, detail: problem } : { label: "Written answer", passed: true })
  }
  return {
    id: base.id,
    traineeId: base.traineeId,
    practicalId: p.id,
    attempt: base.attempt,
    instanceUrl: base.instanceUrl,
    at: base.at,
    passed: lines.length > 0 && lines.every((l) => l.passed),
    lines,
    ...(base.runId ? { runId: base.runId } : {}),
    ...(p.answer ? { answer: (base.answer ?? "").trim() } : {}),
  }
}
