/**
 * Validating a daily exercise. An exercise counts only once it passes.
 *
 *   Instance checks   what the exercise should have left on the trainee's
 *                     developer instance. Simulated until the Validation API
 *                     offers exercise checks, with the same demo outcome
 *                     setting as lab runs: "realistic" misses one check on
 *                     some first attempts, "pass" and "fail" force the result.
 *   Written answer    for exercises that ask a question, checked here for a
 *                     substantive answer.
 *
 * Pure and deterministic: the same trainee, exercise and attempt give the
 * same result.
 */
import type { Practical } from "@/domain/types"
import type { SimOutcome } from "@/domain/validation/mock"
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
