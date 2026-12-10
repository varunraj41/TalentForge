import type { Cohort, Session } from "@/domain/records"
import { cohortPhase } from "@/domain/scoring"
import { cohortsForTrainer, getCohorts, getCurriculum } from "@/lib/workbench"

/** The cohort whose dates and sessions a staff preview shows: a running cohort of theirs, else their first. */
export function previewCohort(session: Session | null, now: number): Cohort | undefined {
  const list = session?.role === "trainer" ? cohortsForTrainer(session.name) : getCohorts()
  return list.find((c) => cohortPhase(c, getCurriculum().weeks.length, now).kind === "running") ?? list[0]
}
