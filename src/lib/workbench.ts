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
  STORIES,
  applyOverrides,
  findLab,
  type ContentOverrides,
} from "@/domain/content"
import type { Curriculum, Practical, Program, Story } from "@/domain/types"
import { checkPractical, practiceCheckFromReport, type PracticeCheck } from "@/domain/practice"
import {
  EMPTY_TRAINER_INPUTS,
  type AttendanceMark,
  type Candidate,
  type Cohort,
  type LabRunRecord,
  type LiveSession,
  type ReviewRecord,
  type Session,
  type StoryAssignment,
  type StorySubmission,
  type TraineeProfile,
  type Trainer,
  type TrainerInputs,
  type ValidationRequest,
} from "@/domain/records"
import { applySettings, type ProgramSettings } from "@/domain/program"
import { attendanceFor, type AttendanceSummary } from "@/domain/attendance"
import { assignedTo, storyProgress } from "@/domain/stories"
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
import { isTerminal, type RunReport, type ValidationClient } from "@/domain/validation/types"
import { digest, type RunDigest } from "@/domain/validation/digest"
import { buildRequestKey } from "@/domain/validation/requestKey"
import type { RunMode } from "@/domain/types"
import { LIVE, LiveValidationClient, liveDigest, liveReport, type LiveConnection } from "./liveValidation"
import { KEYS, browserStore, read, write } from "@/lib/storage"

/* ------------------------------------------------------------ validation -- */

export function getSimOutcome(): SimOutcome {
  return read<SimOutcome>(KEYS.simOutcome, "realistic")
}
export function setSimOutcome(o: SimOutcome): void {
  write(KEYS.simOutcome, o)
}

/** Simulated runs: for every instance the Workbench is not connected to. */
export const mockValidation = new MockValidationClient(browserStore, { outcome: getSimOutcome })

/** Live runs: the instance named in `.env.local`, through the server-side proxy. Null when none is configured. */
export const liveValidation: LiveValidationClient | null = LIVE ? new LiveValidationClient(LIVE) : null

export function liveConnection(): LiveConnection | null {
  return LIVE
}

const sameInstance = (a: string, b: string) => a.trim().replace(/\/+$/, "").toLowerCase() === b.trim().replace(/\/+$/, "").toLowerCase()

/** True when runs on this instance go to the live API. */
export function isConnectedInstance(instanceUrl: string | null | undefined): boolean {
  return !!LIVE && !!instanceUrl && sameInstance(instanceUrl, LIVE.instanceUrl)
}

export type RunSource = "live" | "simulated"

/** Where a new run on this instance goes. */
export function sourceForInstance(instanceUrl: string | null | undefined): RunSource {
  return isConnectedInstance(instanceUrl) ? "live" : "simulated"
}

/** The client that owns a run: null for a live run when this build has no live connection (its saved report still shows). */
export function clientForRun(rec: Pick<LabRunRecord, "source">): ValidationClient | null {
  return rec.source === "live" ? liveValidation : mockValidation
}

export function clientForInstance(instanceUrl: string | null | undefined): ValidationClient {
  return isConnectedInstance(instanceUrl) && liveValidation ? liveValidation : mockValidation
}

/** The last known report of any run, live or simulated, without a network call. */
export function reportFor(runId: string): RunReport | undefined {
  return liveReport(runId) ?? mockValidation.reportSync(runId)
}

/** The last known digest of any run. */
export function digestFor(runId: string): RunDigest | undefined {
  const live = liveDigest(runId)
  if (live) return live
  const rep = mockValidation.reportSync(runId)
  return rep ? digest(rep) : undefined
}

/**
 * The request key for a new run. Live keys also carry this browser's install
 * id, so after "Reset demo data" attempt 1 never recovers an old run on the
 * shared instance; a retry of the same attempt still reuses its key.
 */
export function requestKeyFor(traineeId: string, labId: string, mode: RunMode, attempt: number, source: RunSource): string {
  const key = buildRequestKey(traineeId, labId, mode, attempt)
  if (source === "simulated") return key
  let install = read<string>(KEYS.installId, "")
  if (!install) {
    install = Math.random().toString(36).slice(2, 8)
    write(KEYS.installId, install)
  }
  return `${key}:${install}`
}

/* --------------------------------------------------------------- program -- */

export function getProgramSettings(): Partial<ProgramSettings> | null {
  return read<Partial<ProgramSettings> | null>(KEYS.program, null)
}

let programMemo: { settings: Partial<ProgramSettings> | null; value: Program } | null = null
/** The program as declared, with any settings the academy admin saved laid over it. */
export function getProgram(): Program {
  const settings = getProgramSettings()
  if (!programMemo || programMemo.settings !== settings) programMemo = { settings, value: applySettings(PROGRAM, settings) }
  return programMemo.value
}
export function saveProgramSettings(s: ProgramSettings): void {
  write(KEYS.program, s)
}
export function resetProgramSettings(): void {
  write(KEYS.program, null)
}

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
export function upsertCohort(c: Cohort): void {
  const all = getCohorts()
  write(KEYS.cohorts, all.some((x) => x.id === c.id) ? all.map((x) => (x.id === c.id ? c : x)) : [...all, c])
}
/** The next free cohort id, following the sn-NN pattern. */
export function nextCohortId(): string {
  const n = getCohorts().reduce((m, c) => Math.max(m, Number(c.id.replace(/\D/g, "")) || 0), 0) + 1
  return `sn-${String(n).padStart(2, "0")}`
}
/** Cohorts a trainer is assigned to; every cohort when they are on none (e.g. a new trainer previewing). */
export function cohortsForTrainer(name: string): Cohort[] {
  const all = getCohorts()
  const mine = all.filter((c) => c.trainers.includes(name))
  return mine.length ? mine : all
}

export function getTrainers(): Trainer[] {
  return read<Trainer[]>(KEYS.trainers, [])
}
export function upsertTrainer(t: Trainer): void {
  write(KEYS.trainers, [...getTrainers().filter((x) => x.id !== t.id), t])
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

/** Register the trainee's instance and, when given, the ServiceNow user they work as there. */
export function setInstance(traineeId: string, url: string | null, user?: string): void {
  const t = getTrainee(traineeId)
  if (t) upsertTrainee({ ...t, instanceUrl: url, instanceUser: user?.trim() || t.instanceUser })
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

/**
 * Start a validation run of a trainee's API-validated lab, graded on their
 * instance and ServiceNow user. Trainers and admins call this; trainees ask
 * for it with `requestValidation`. `startedBy` is the trainer's name.
 */
export async function startLabValidation(
  traineeId: string,
  labId: string,
  startedBy: string,
): Promise<{ record: LabRunRecord; recovered: boolean }> {
  const profile = getTrainee(traineeId)
  const lab = findLab(getCurriculum(), labId)?.lab
  if (!profile || !lab || lab.validation.type !== "api") throw new Error("This lab is not validated automatically.")
  if (!profile.instanceUrl) throw new Error(`${profile.name} has not registered a developer instance yet.`)
  const { assignment, mode } = lab.validation
  const source = sourceForInstance(profile.instanceUrl)
  const attempt = nextAttempt(traineeId, labId)
  const requestKey = requestKeyFor(traineeId, labId, mode, attempt, source)
  const accepted = await clientForInstance(profile.instanceUrl).startRun(profile.instanceUrl, profile.instanceUser, {
    assignment,
    mode,
    request_key: requestKey,
  })
  const record: LabRunRecord = {
    traineeId,
    labId,
    attempt,
    requestKey,
    runId: accepted.run_id,
    instanceUrl: profile.instanceUrl,
    assignment,
    mode,
    createdAt: Date.now(),
    source,
    startedBy,
  }
  addLabRun(record)
  return { record, recovered: !!accepted.recovered }
}

/* --------------------------------------------------- validation requests -- */

export function validationRequests(traineeId?: string): ValidationRequest[] {
  const all = read<ValidationRequest[]>(KEYS.validationRequests, [])
  return traineeId ? all.filter((r) => r.traineeId === traineeId) : all
}
/** A trainee's request to validate a lab, if no run of that lab has started since: oldest first. */
export function openValidationRequests(traineeId?: string): ValidationRequest[] {
  const runs = labRuns(traineeId)
  const latest = new Map<string, ValidationRequest>()
  for (const r of validationRequests(traineeId)) {
    const k = `${r.traineeId}|${r.labId}`
    if ((latest.get(k)?.requestedAt ?? -1) < r.requestedAt) latest.set(k, r)
  }
  return [...latest.values()]
    .filter((q) => !runs.some((r) => r.traineeId === q.traineeId && r.labId === q.labId && r.createdAt >= q.requestedAt))
    .sort((a, b) => a.requestedAt - b.requestedAt)
}
export function requestValidation(traineeId: string, labId: string, now: number): void {
  if (openValidationRequests(traineeId).some((r) => r.labId === labId)) return
  const rec: ValidationRequest = { id: `vr-${traineeId}-${labId}-${now}`, traineeId, labId, requestedAt: now }
  write(KEYS.validationRequests, [...validationRequests(), rec])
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

/* ---------------------------------------------------------- practicals -- */

export function practicalsDone(traineeId: string): Set<string> {
  return new Set(read<Record<string, string[]>>(KEYS.practicals, {})[traineeId] ?? [])
}
function setPracticalDone(traineeId: string, practicalId: string, done: boolean): void {
  const all = read<Record<string, string[]>>(KEYS.practicals, {})
  const mine = new Set(all[traineeId] ?? [])
  if (done) mine.add(practicalId)
  else mine.delete(practicalId)
  write(KEYS.practicals, { ...all, [traineeId]: [...mine] })
}

/** Every validation of a trainee's daily exercises, oldest first. */
export function practiceChecks(traineeId: string): PracticeCheck[] {
  return read<PracticeCheck[]>(KEYS.practiceChecks, []).filter((c) => c.traineeId === traineeId)
}
export function latestPracticeCheck(traineeId: string, practicalId: string): PracticeCheck | undefined {
  return practiceChecks(traineeId)
    .filter((c) => c.practicalId === practicalId)
    .sort((a, b) => b.attempt - a.attempt)[0]
}

/**
 * Validate a daily exercise against the trainee's instance (and their written
 * answer, when it asks for one). A pass marks the exercise done.
 */
export function validatePractical(traineeId: string, practical: Practical, answer: string, now: number): PracticeCheck {
  const attempt = practiceChecks(traineeId).filter((c) => c.practicalId === practical.id).length + 1
  const check = checkPractical(practical, {
    traineeId,
    attempt,
    instanceUrl: getTrainee(traineeId)?.instanceUrl ?? null,
    answer,
    at: now,
    outcome: getSimOutcome(),
  })
  write(KEYS.practiceChecks, [...read<PracticeCheck[]>(KEYS.practiceChecks, []), check])
  if (check.passed) setPracticalDone(traineeId, practical.id, true)
  return check
}

/**
 * Where an exercise's instance checks run: live when the instance grades this
 * exercise and the trainee works on the connected instance; otherwise
 * simulated (`validatePractical`).
 */
export function practiceSource(profile: Pick<TraineeProfile, "instanceUrl"> | null | undefined, practical: Practical): RunSource {
  return !!practical.validation && !!liveValidation && isConnectedInstance(profile?.instanceUrl) ? "live" : "simulated"
}

/**
 * Validate a daily exercise live: start a run of its checks on the trainee's
 * instance, graded on their own records, and save it as a pending
 * validation. `settlePracticeRun` follows it to the result.
 */
export async function startPracticeRun(traineeId: string, practical: Practical, answer: string, now: number): Promise<PracticeCheck> {
  const profile = getTrainee(traineeId)
  if (!profile || practiceSource(profile, practical) !== "live" || !liveValidation || !practical.validation || !profile.instanceUrl) {
    throw new Error("This exercise is not graded live on this trainee's instance.")
  }
  const attempt = practiceChecks(traineeId).filter((c) => c.practicalId === practical.id).length + 1
  const accepted = await liveValidation.startRun(profile.instanceUrl, profile.instanceUser, {
    assignment: practical.validation.assignment,
    mode: "scripts",
    request_key: requestKeyFor(traineeId, practical.id, "scripts", attempt, "live"),
  })
  const pending: PracticeCheck = {
    id: `pc-${traineeId}-${practical.id}-${attempt}`,
    traineeId,
    practicalId: practical.id,
    attempt,
    instanceUrl: profile.instanceUrl,
    at: now,
    passed: false,
    lines: [],
    runId: accepted.run_id,
    pending: true,
    ...(practical.answer ? { answer: answer.trim() } : {}),
  }
  write(KEYS.practiceChecks, [...read<PracticeCheck[]>(KEYS.practiceChecks, []), pending])
  return pending
}

/** A pending live validation's run, polled until it ends; then its result replaces the pending entry. */
export async function settlePracticeRun(
  pending: PracticeCheck,
  practical: Practical,
  { timeoutMs = 180_000, signal }: { timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<PracticeCheck> {
  if (!pending.pending || !pending.runId || !liveValidation) return pending
  const client = liveValidation
  const runId = pending.runId
  const deadline = Date.now() + timeoutMs
  let report: RunReport | null = null
  while (!signal?.aborted && Date.now() < deadline) {
    report = await client.getRun(pending.instanceUrl ?? "", runId)
    if (isTerminal(report.state)) break
    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, client.pollMs)
      signal?.addEventListener("abort", () => (clearTimeout(t), resolve()), { once: true })
    })
  }
  if (!report || !isTerminal(report.state)) return pending

  const done = practiceCheckFromReport(practical, report, { ...pending, at: Date.now() })
  const all = read<PracticeCheck[]>(KEYS.practiceChecks, [])
  // Another tab, or a reset, may have settled or removed it already.
  if (!all.some((c) => c.id === pending.id && c.pending)) return all.find((c) => c.id === pending.id) ?? done
  write(
    KEYS.practiceChecks,
    all.map((c) => (c.id === pending.id ? done : c)),
  )
  if (done.passed) setPracticalDone(pending.traineeId, practical.id, true)
  return done
}

/* ----------------------------------------------------------- candidates -- */

export function getCandidates(): Candidate[] {
  return read<Candidate[]>(KEYS.candidates, [])
}
export function getCandidate(id: string): Candidate | undefined {
  return getCandidates().find((c) => c.id === id)
}
export function upsertCandidate(c: Candidate): void {
  const all = getCandidates()
  write(KEYS.candidates, all.some((x) => x.id === c.id) ? all.map((x) => (x.id === c.id ? c : x)) : [...all, c])
}

const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")

/**
 * Hand a selected candidate over to their cohort as a trainee. Returns the new
 * trainee's id, or null when the candidate is not selected for a cohort.
 */
export function onboardCandidate(candidateId: string, now: number): string | null {
  const c = getCandidate(candidateId)
  if (!c || c.stage !== "selected" || !c.cohortId) return null
  let id = `t-c-${slugOf(c.email || c.name)}`.slice(0, 40)
  if (getTrainee(id)) id = `${id.slice(0, 34)}-${now.toString(36).slice(-5)}`
  upsertTrainee({
    id,
    name: c.name,
    email: c.email,
    cohortId: c.cohortId,
    instanceUrl: null,
    instanceUser: "admin",
    joinedAt: now,
    seeded: false,
  })
  upsertCandidate({ ...c, stage: "onboarded", traineeId: id, updatedAt: now })
  return id
}

/* -------------------------------------------------------- live sessions -- */

export function getLiveSessions(cohortId?: string): LiveSession[] {
  const all = read<LiveSession[]>(KEYS.liveSessions, [])
  return cohortId ? all.filter((s) => s.cohortId === cohortId) : all
}
export function upsertLiveSession(s: LiveSession): void {
  const all = getLiveSessions()
  write(KEYS.liveSessions, all.some((x) => x.id === s.id) ? all.map((x) => (x.id === s.id ? s : x)) : [...all, s])
}
export function deleteLiveSession(id: string): void {
  write(KEYS.liveSessions, getLiveSessions().filter((s) => s.id !== id))
}
/** Set (or clear, with null) the marks for some trainees on one session. */
export function markAttendance(sessionId: string, traineeIds: string[], mark: AttendanceMark | null): void {
  write(
    KEYS.liveSessions,
    getLiveSessions().map((s) => {
      if (s.id !== sessionId) return s
      const attendance = { ...s.attendance }
      for (const id of traineeIds) {
        if (mark) attendance[id] = mark
        else delete attendance[id]
      }
      return { ...s, attendance }
    }),
  )
}

/* -------------------------------------------------------------- stories -- */

export function getCustomStories(): Story[] {
  return read<Story[]>(KEYS.customStories, [])
}
/** The declared library plus the stories trainers wrote. */
export function getStoryLibrary(): Story[] {
  return [...STORIES, ...getCustomStories()]
}
export function findStory(id: string): Story | undefined {
  return getStoryLibrary().find((s) => s.id === id)
}
export function upsertCustomStory(s: Story): void {
  write(KEYS.customStories, [...getCustomStories().filter((x) => x.id !== s.id), { ...s, custom: true }])
}

export function getStoryAssignments(): StoryAssignment[] {
  return read<StoryAssignment[]>(KEYS.storyAssignments, [])
}
export function assignStory(a: StoryAssignment): void {
  write(KEYS.storyAssignments, [...getStoryAssignments().filter((x) => x.id !== a.id), a])
}
export function unassignStory(id: string): void {
  write(KEYS.storyAssignments, getStoryAssignments().filter((x) => x.id !== id))
}

export function getStorySubmissions(): StorySubmission[] {
  return read<StorySubmission[]>(KEYS.storySubmissions, [])
}
export function submitStory(traineeId: string, storyId: string, updateSet: string, note: string, now: number): void {
  const rec: StorySubmission = {
    id: `ss-${traineeId}-${storyId}-${now}`,
    traineeId,
    storyId,
    submittedAt: now,
    updateSet,
    note,
    status: "pending",
    score: null,
    feedback: "",
    reviewedAt: null,
    reviewer: null,
  }
  write(KEYS.storySubmissions, [...getStorySubmissions(), rec])
}
export function decideStory(
  submissionId: string,
  decision: { status: "accepted" | "changes"; score: number | null; feedback: string; reviewer: string },
  now: number,
): void {
  write(
    KEYS.storySubmissions,
    getStorySubmissions().map((r) => (r.id === submissionId ? { ...r, ...decision, reviewedAt: now } : r)),
  )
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
        ? apiLabOutcome(lab, runs, reportFor, getProgram())
        : trainerLabOutcome(lab, reviews)
  }
  return {
    lessonsDone: lessonsDone(traineeId),
    practicalsDone: practicalsDone(traineeId),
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
  attendance: AttendanceSummary
  stories: StorySummary
}

/** Client-story work: practice evidence, shown on the scorecard but not part of readiness. */
export interface StorySummary {
  assigned: number
  accepted: number
  inReview: number
  changes: number
  /** Mean of the latest reviewed scores; null before any review. */
  averageScore: number | null
}

export function storySummary(traineeId: string, cohortId: string): StorySummary {
  const subs = getStorySubmissions()
  const progress = assignedTo(traineeId, cohortId, getStoryAssignments()).map((a) => storyProgress(traineeId, a.storyId, subs))
  const scores = progress.map((p) => p.score).filter((x): x is number => x !== null)
  return {
    assigned: progress.length,
    accepted: progress.filter((p) => p.status === "accepted").length,
    inReview: progress.filter((p) => p.status === "in_review").length,
    changes: progress.filter((p) => p.status === "changes").length,
    averageScore: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
  }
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
    readiness: readiness(c, getProgram(), ASSESSMENTS, evidence, traineeId, cohort, now),
    weeks: c.weeks.map((w) => weekProgress(w, evidence, cohort, traineeId, ASSESSMENTS, now)),
    gaps: skillGaps(evidence, c),
    attendance: attendanceFor(traineeId, getLiveSessions(cohort.id)),
    stories: storySummary(traineeId, cohort.id),
  }
}
