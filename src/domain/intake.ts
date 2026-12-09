/**
 * Intake: from candidate to trainee. Screening scores, the recommendation they
 * lead to, and how many candidates a cohort can take (its seats plus the
 * recruitment buffer).
 *
 * Pure: callers pass the program's intake settings in.
 */
import type { Candidate, CandidateStage, Cohort } from "@/domain/records"
import type { Intake, ScreeningId } from "@/domain/types"

export const STAGE_ORDER: CandidateStage[] = ["applied", "screened", "selected", "onboarded", "rejected"]

export const STAGE_LABEL: Record<CandidateStage, string> = {
  applied: "Applied",
  screened: "Screened",
  selected: "Selected",
  onboarded: "Onboarded",
  rejected: "Not selected",
}

export function screeningComplete(c: Pick<Candidate, "screening">, intake: Intake): boolean {
  return intake.screening.every((d) => c.screening[d.id] !== null && c.screening[d.id] !== undefined)
}

/**
 * The weighted screening score, 0–100, over the dimensions evaluated so far;
 * null before any is. Check `screeningComplete` before deciding on it.
 */
export function screeningScore(c: Pick<Candidate, "screening">, intake: Intake): number | null {
  const scored = intake.screening.filter((d) => typeof c.screening[d.id] === "number")
  const weight = scored.reduce((s, d) => s + d.weight, 0)
  if (!weight) return null
  return Math.round(scored.reduce((s, d) => s + (c.screening[d.id] as number) * d.weight, 0) / weight)
}

export type Recommendation = "pending" | "recommend" | "borderline" | "below"

/** Borderline: within this many points under the screening mark. */
export const BORDERLINE_BAND = 5

export function recommendation(c: Pick<Candidate, "screening">, intake: Intake): Recommendation {
  if (!screeningComplete(c, intake)) return "pending"
  const score = screeningScore(c, intake) as number
  if (score >= intake.screeningPassMark) return "recommend"
  if (score >= intake.screeningPassMark - BORDERLINE_BAND) return "borderline"
  return "below"
}

export const RECOMMENDATION_LABEL: Record<Recommendation, string> = {
  pending: "Screening incomplete",
  recommend: "Recommended",
  borderline: "Borderline",
  below: "Below the bar",
}

/** Candidates to recruit for a cohort: its seats plus the buffer, rounded up. */
export function recruitmentTarget(seats: number, intake: Intake): number {
  return Math.ceil(seats * (1 + intake.recruitmentBufferPercent / 100))
}

export interface CohortFill {
  seats: number
  /** Seats plus the recruitment buffer. */
  target: number
  /** Already trainees in the cohort. */
  onboarded: number
  /** Selected and allocated to the cohort, not yet onboarded. */
  allocated: number
  /** How many more can be allocated before the target is reached. */
  open: number
}

export function cohortFill(cohort: Cohort, traineeCount: number, candidates: Candidate[], intake: Intake): CohortFill {
  const target = recruitmentTarget(cohort.seats, intake)
  const allocated = candidates.filter((c) => c.cohortId === cohort.id && c.stage === "selected").length
  return {
    seats: cohort.seats,
    target,
    onboarded: traineeCount,
    allocated,
    open: Math.max(0, target - traineeCount - allocated),
  }
}

/** Why a seat count is not allowed, or null when it is. */
export function seatsProblem(seats: number, intake: Intake): string | null {
  if (!Number.isInteger(seats)) return "Seats must be a whole number."
  if (seats < intake.cohortSize.min || seats > intake.cohortSize.max) {
    return `A cohort has ${intake.cohortSize.min}–${intake.cohortSize.max} seats.`
  }
  return null
}

/** A screening score must be a whole number from 0 to 100, or left empty. */
export function parseScreening(raw: string): number | null | "invalid" {
  const t = raw.trim()
  if (t === "") return null
  const n = Number(t)
  return Number.isInteger(n) && n >= 0 && n <= 100 ? n : "invalid"
}

export function emptyScreening(): Record<ScreeningId, number | null> {
  return { aptitude: null, javascript: null, communication: null }
}
