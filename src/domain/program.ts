/**
 * The program settings an academy admin may change from the Workbench: the
 * certification weights and mark, how lab scores blend, the at-risk and
 * attendance thresholds, and the intake rules. Everything else about the
 * program stays as declared in `src/content/program.json`.
 *
 * Pure: the declared program and the saved settings are passed in.
 */
import type { AreaId, Program, ScreeningId } from "@/domain/types"

export interface ProgramSettings {
  areaWeights: Record<AreaId, number>
  passMark: number
  labScoreWeights: { functional: number; quality: number }
  behindWeeksAtRisk: number
  attendanceTarget: number
  screeningWeights: Record<ScreeningId, number>
  screeningPassMark: number
  cohortSize: { min: number; max: number }
  recruitmentBufferPercent: number
}

export function settingsOf(p: Program): ProgramSettings {
  return {
    areaWeights: Object.fromEntries(p.areas.map((a) => [a.id, a.weight])) as Record<AreaId, number>,
    passMark: p.certification.passMark,
    labScoreWeights: { ...p.labScoreWeights },
    behindWeeksAtRisk: p.behindWeeksAtRisk,
    attendanceTarget: p.attendanceTarget,
    screeningWeights: Object.fromEntries(p.intake.screening.map((d) => [d.id, d.weight])) as Record<ScreeningId, number>,
    screeningPassMark: p.intake.screeningPassMark,
    cohortSize: { ...p.intake.cohortSize },
    recruitmentBufferPercent: p.intake.recruitmentBufferPercent,
  }
}

/** The declared program with saved settings laid over it. Unknown or missing values keep the declaration. */
export function applySettings(base: Program, s: Partial<ProgramSettings> | null): Program {
  if (!s) return base
  return {
    ...base,
    areas: base.areas.map((a) => ({ ...a, weight: s.areaWeights?.[a.id] ?? a.weight })),
    labScoreWeights: s.labScoreWeights ?? base.labScoreWeights,
    certification: { ...base.certification, passMark: s.passMark ?? base.certification.passMark },
    behindWeeksAtRisk: s.behindWeeksAtRisk ?? base.behindWeeksAtRisk,
    attendanceTarget: s.attendanceTarget ?? base.attendanceTarget,
    intake: {
      ...base.intake,
      screening: base.intake.screening.map((d) => ({ ...d, weight: s.screeningWeights?.[d.id] ?? d.weight })),
      screeningPassMark: s.screeningPassMark ?? base.intake.screeningPassMark,
      cohortSize: s.cohortSize ?? base.intake.cohortSize,
      recruitmentBufferPercent: s.recruitmentBufferPercent ?? base.intake.recruitmentBufferPercent,
    },
  }
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const whole = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi

/** Everything wrong with a set of settings, in words an admin can act on. Empty when they can be saved. */
export function settingsProblems(s: ProgramSettings): string[] {
  const out: string[] = []
  const area = Object.values(s.areaWeights)
  if (!area.every((w) => whole(w, 0, 100))) out.push("Area weights are whole numbers from 0 to 100.")
  else if (sum(area) !== 100) out.push(`Area weights add up to ${sum(area)}; they must add up to 100.`)
  if (!whole(s.passMark, 1, 100)) out.push("The certification mark is a whole number from 1 to 100.")
  const lab = [s.labScoreWeights.functional, s.labScoreWeights.quality]
  if (!lab.every((w) => whole(w, 0, 100)) || sum(lab) !== 100) out.push("Functional and quality weights must add up to 100.")
  if (!whole(s.behindWeeksAtRisk, 1, 12)) out.push("Weeks behind before at risk is from 1 to 12.")
  if (!whole(s.attendanceTarget, 0, 100)) out.push("The attendance target is from 0 to 100.")
  const scr = Object.values(s.screeningWeights)
  if (!scr.every((w) => whole(w, 0, 100)) || sum(scr) !== 100) out.push("Screening weights must add up to 100.")
  if (!whole(s.screeningPassMark, 1, 100)) out.push("The screening mark is a whole number from 1 to 100.")
  if (!whole(s.cohortSize.min, 1, 100) || !whole(s.cohortSize.max, 1, 100) || s.cohortSize.min > s.cohortSize.max) {
    out.push("Cohort size needs a minimum no larger than its maximum.")
  }
  if (!whole(s.recruitmentBufferPercent, 0, 100)) out.push("The recruitment buffer is from 0 to 100 percent.")
  return out
}
