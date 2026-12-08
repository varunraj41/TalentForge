/**
 * The Workbench's services: what screens call to read and change state.
 * Today they read and write browser storage; when the backend arrives these
 * signatures become API calls and the screens do not change.
 */
import {
  ASSESSMENTS,
  BASE_CURRICULUM,
  EMPTY_OVERRIDES,
  PROGRAM,
  applyOverrides,
  type ContentOverrides,
} from "@/domain/content"
import type { Curriculum } from "@/domain/types"
import {
  EMPTY_TRAINER_INPUTS,
  type Cohort,
  type LabRunRecord,
  type ReviewRecord,
  type Session,
  type TraineeProfile,
  type TrainerInputs,
} from "@/domain/records"
import type { Sitting } from "@/domain/assessment"
import {
  apiLabOutcome,
  readiness,
  skillGaps,
  trainerLabOutcome,
  weekProgress,
  type Evidence,
  type LabOutcome,
  type Readiness,
  type WeekProgress,
} from "@/domain/scoring"
import { MockValidationClient, type SimOutcome } from "@/domain/validation/mock"
import type { ValidationClient } from "@/domain/validation/types"
import { KEYS, browserStore, read, write } from "@/lib/storage"

/* ------------------------------------------------------------ validation -- */

export function getSimOutcome(): SimOutcome {
  return read<SimOutcome>(KEYS.simOutcome, "realistic")
}
export function setSimOutcome(o: SimOutcome): void {
  write(KEYS.simOutcome, o)
}

/**
 * The validation client. Simulated until the backend exists; the backend will
 * hold each instance's credentials and proxy the guide's endpoints.
 */
export const mockValidation = new MockValidationClient(browserStore, { outcome: getSimOutcome })
export const validation: ValidationClient = mockValidation

/* --------------------------------------------------------------- session -- */

export function getSession(): Session | null {
  return read<Session | null>(KEYS.session, null)
}
export function setSession(s: Session): void {
  write(KEYS.session, s)
}
export function signOut(): void {
  write(KEYS.session, null)
}

/* ------------------------------------------------------- cohort & people -- */

export function getCohorts(): Cohort[] {
  return read<Cohort[]>(KEYS.cohorts, [])
}
export function getCohort(id: string): Cohort | undefined {
  return getCohorts().find((c) => c.id === id)
}
export function traineesOf(cohortId: string): TraineeProfile[] {
  return getTrainees().filter((t) => t.cohortId === cohortId)
}
export function getTrainees(): TraineeProfile[] {
  return read<TraineeProfile[]>(KEYS.trainees, [])
}
export function getTrainee(id: string): TraineeProfile | undefined {
  return getTrainees().find((t) => t.id === id)
}
export function upsertTrainee(p: TraineeProfile): void {
  const all = getTrainees().filter((t) => t.id !== p.id)
  write(KEYS.trainees, [...all, p])
}

/** https://<name>.service-now.com, normalised; null if it is not a ServiceNow instance address. */
export function normalizeInstanceUrl(raw: string): string | null {
  let u: URL
  try {
    u = new URL(raw.trim().includes("://") ? raw.trim() : `https://${raw.trim()}`)
  } catch {
    return null
  }
  if (u.protocol !== "https:") return null
  if (!/^[a-z0-9-]+\.service-now\.com$/i.test(u.hostname)) return null
  return `https://${u.hostname.toLowerCase()}`
}

export function setInstance(traineeId: string, url: string | null): void {
  const t = getTrainee(traineeId)
  if (t) upsertTrainee({ ...t, instanceUrl: url })
}

/* --------------------------------------------------------------- content -- */

export function getOverrides(): ContentOverrides {
  return read<ContentOverrides>(KEYS.content, EMPTY_OVERRIDES)
}
export function setOverrides(o: ContentOverrides): void {
  write(KEYS.content, o)
}

let curriculumMemo: { overrides: ContentOverrides; value: Curriculum } | null = null
export function getCurriculum(): Curriculum {
  const o = getOverrides()
  if (!curriculumMemo || curriculumMemo.overrides !== o) {
    curriculumMemo = { overrides: o, value: applyOverrides(BASE_CURRICULUM, o) }
  }
  return curriculumMemo.value
}

/* -------------------------------------------------------------- progress -- */

export function lessonsDone(traineeId: string): Set<string> {
  return new Set(read<Record<string, string[]>>(KEYS.lessons, {})[traineeId] ?? [])
}
export function setLessonDone(traineeId: string, lessonId: string, done: boolean): void {
  const all = read<Record<string, string[]>>(KEYS.lessons, {})
  const mine = new Set(all[traineeId] ?? [])
  if (done) mine.add(lessonId)
  else mine.delete(lessonId)
  write(KEYS.lessons, { ...all, [traineeId]: [...mine] })
}

export function labTasksDone(traineeId: string, labId: string): number[] {
  return read<Record<string, Record<string, number[]>>>(KEYS.labTasks, {})[traineeId]?.[labId] ?? []
}
export function toggleLabTask(traineeId: string, labId: string, index: number): void {
  const all = read<Record<string, Record<string, number[]>>>(KEYS.labTasks, {})
  const mine = all[traineeId] ?? {}
  const set = new Set(mine[labId] ?? [])
  if (set.has(index)) set.delete(index)
  else set.add(index)
  write(KEYS.labTasks, { ...all, [traineeId]: { ...mine, [labId]: [...set] } })
}

/* ------------------------------------------------------------------ runs -- */

export function labRuns(traineeId?: string): LabRunRecord[] {
  const all = read<LabRunRecord[]>(KEYS.labRuns, [])
  return traineeId ? all.filter((r) => r.traineeId === traineeId) : all
}
export function addLabRun(rec: LabRunRecord): void {
  const all = read<LabRunRecord[]>(KEYS.labRuns, [])
  if (all.some((r) => r.runId === rec.runId)) return
  write(KEYS.labRuns, [...all, rec])
}
/** The attempt number for the next intended run: one more than every run already started. */
export function nextAttempt(traineeId: string, labId: string): number {
  return labRuns(traineeId).filter((r) => r.labId === labId).length + 1
}

/* --------------------------------------------------------------- reviews -- */

export function getReviews(): ReviewRecord[] {
  return read<ReviewRecord[]>(KEYS.reviews, [])
}
export function submitForReview(traineeId: string, labId: string, note: string, now: number): void {
  const rec: ReviewRecord = {
    id: `rv-${traineeId}-${labId}-${now}`,
    traineeId,
    labId,
    submittedAt: now,
    note,
    status: "pending",
    score: null,
    feedback: "",
    reviewedAt: null,
    reviewer: null,
  }
  write(KEYS.reviews, [...getReviews(), rec])
}
export function decideReview(
  reviewId: string,
  decision: { status: "verified" | "rework"; score: number | null; feedback: string; reviewer: string },
  now: number,
): void {
  write(
    KEYS.reviews,
    getReviews().map((r) => (r.id === reviewId ? { ...r, ...decision, reviewedAt: now } : r)),
  )
}

/* -------------------------------------------------------------- sittings -- */

export function getSittings(): Sitting[] {
  return read<Sitting[]>(KEYS.sittings, [])
}
export function saveSitting(s: Sitting): void {
  write(KEYS.sittings, [...getSittings().filter((x) => x.id !== s.id), s])
}

/* --------------------------------------------------------- trainer input -- */

export function getTrainerInputs(traineeId: string): TrainerInputs {
  return read<Record<string, TrainerInputs>>(KEYS.trainerInputs, {})[traineeId] ?? EMPTY_TRAINER_INPUTS
}
export function setTrainerInputs(traineeId: string, patch: Partial<TrainerInputs>, now: number): void {
  const all = read<Record<string, TrainerInputs>>(KEYS.trainerInputs, {})
  write(KEYS.trainerInputs, {
    ...all,
    [traineeId]: { ...(all[traineeId] ?? EMPTY_TRAINER_INPUTS), ...patch, updatedAt: now },
  })
}

/* --------------------------------------------------------------- derived -- */

export function evidenceFor(traineeId: string, c: Curriculum): Evidence {
  const runs = labRuns(traineeId)
  const reviews = getReviews().filter((r) => r.traineeId === traineeId)
  const labs: Record<string, LabOutcome> = {}
  for (const lab of c.weeks.flatMap((w) => w.labs)) {
    labs[lab.id] =
      lab.validation.type === "api"
        ? apiLabOutcome(lab, runs, (id) => mockValidation.reportSync(id), PROGRAM)
        : trainerLabOutcome(lab, reviews)
  }
  return {
    lessonsDone: lessonsDone(traineeId),
    labs,
    sittings: getSittings().filter((s) => s.traineeId === traineeId),
    trainer: getTrainerInputs(traineeId),
  }
}

export interface Scorecard {
  profile: TraineeProfile
  cohort: Cohort
  evidence: Evidence
  readiness: Readiness
  weeks: WeekProgress[]
  gaps: ReturnType<typeof skillGaps>
}

export function scorecardFor(traineeId: string, now: number): Scorecard | null {
  const profile = getTrainee(traineeId)
  const cohort = profile ? getCohort(profile.cohortId) : undefined
  if (!profile || !cohort) return null
  const c = getCurriculum()
  const evidence = evidenceFor(traineeId, c)
  return {
    profile,
    cohort,
    evidence,
    readiness: readiness(c, PROGRAM, ASSESSMENTS, evidence, traineeId, cohort, now),
    weeks: c.weeks.map((w) => weekProgress(w, evidence, cohort, traineeId, ASSESSMENTS, now)),
    gaps: skillGaps(evidence, c),
  }
}
