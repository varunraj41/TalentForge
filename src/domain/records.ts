/**
 * What the Workbench stores. Frontend-only for now (browser storage); each of
 * these becomes a table when the backend arrives.
 */
import type { Assignment, RunMode, ScreeningId } from "@/domain/types"

export type Role = "admin" | "trainee" | "trainer" | "client"

export interface Session {
  role: Role
  userId: string
  name: string
  email: string
  /** For a client: the organisation they represent. */
  org?: string
}

export interface Cohort {
  id: string
  name: string
  /** ISO date (yyyy-mm-dd) of week 1, day 1. Week N opens 7 × (N − 1) days later. */
  startDate: string
  client: string
  location: string
  trainers: string[]
  /** Seats: the associates this cohort is for (deck: 10–15). Recruitment adds the intake buffer on top. */
  seats: number
}

/** Someone who leads cohorts, classes and reviews. Kept by the academy admin. */
export interface Trainer {
  id: string
  name: string
  email: string
  /** What they teach, e.g. "Scripting, ITSM". */
  specialty: string
}

/* ---------------------------------------------------------------- intake -- */

/**
 * A candidate's path into the academy. Rejected ends it; onboarded hands the
 * candidate over as a trainee (`traineeId`).
 */
export type CandidateStage = "applied" | "screened" | "selected" | "rejected" | "onboarded"

export interface Candidate {
  id: string
  name: string
  email: string
  phone: string
  degree: string
  specialisation: string
  college: string
  graduationYear: number
  /** Where the candidate came from: campus drive, referral, job portal... */
  source: string
  /** 0–100 per screening dimension; null until evaluated. */
  screening: Record<ScreeningId, number | null>
  screenedAt: number | null
  screeningNotes: string
  stage: CandidateStage
  /** The cohort they are allocated to (from selection on). */
  cohortId: string | null
  traineeId: string | null
  createdAt: number
  updatedAt: number
}

/* ------------------------------------------------------- live sessions -- */

export type LiveSessionKind = "class" | "ama" | "workshop" | "ceremony"
export type AttendanceMark = "present" | "late" | "absent" | "excused"

/** A scheduled live session for a cohort: a trainer-led class, an expert AMA, a workshop or an Agile ceremony. */
export interface LiveSession {
  id: string
  cohortId: string
  kind: LiveSessionKind
  title: string
  host: string
  /** The curriculum week it belongs to, if any. */
  weekNumber: number | null
  startsAt: number
  minutes: number
  /** Meeting link (Teams, Meet, Zoom...). Empty when not set. */
  joinUrl: string
  notes: string
  /** traineeId -> mark. A trainee with no mark has not been marked yet. */
  attendance: Record<string, AttendanceMark>
}

/* -------------------------------------------------------------- stories -- */

/** A story handed to a whole cohort (traineeId null) or one trainee. */
export interface StoryAssignment {
  id: string
  storyId: string
  cohortId: string
  traineeId: string | null
  assignedBy: string
  assignedAt: number
  dueAt: number
}

/** A trainee's work on a story: started, then one or more submissions reviewed by a trainer. */
export interface StorySubmission {
  id: string
  traineeId: string
  storyId: string
  submittedAt: number
  /** The update set (or app) the work was captured in. */
  updateSet: string
  note: string
  status: "pending" | "accepted" | "changes"
  score: number | null
  feedback: string
  reviewedAt: number | null
  reviewer: string | null
}

export interface TraineeProfile {
  id: string
  name: string
  email: string
  cohortId: string
  /** The trainee's own developer instance (PDI), e.g. https://dev123456.service-now.com */
  instanceUrl: string | null
  /** The account validation runs are made under. */
  instanceUser: string
  joinedAt: number
  /** Synthetic demo trainee. */
  seeded: boolean
}

/**
 * The Workbench's own record of each validation run. The guide: "Keep run IDs
 * in your application; the recent-run list is not a full history export."
 */
export interface LabRunRecord {
  traineeId: string
  labId: string
  attempt: number
  requestKey: string
  runId: string
  instanceUrl: string
  assignment: Assignment
  mode: RunMode
  createdAt: number
  /** Which API ran it. Absent on older records, which were all simulated. */
  source?: "live" | "simulated"
  /** The trainer or admin who started it. Absent on runs from before validation moved to trainers. */
  startedBy?: string
}

/**
 * A trainee's request that a trainer validate one of their API-validated
 * labs. Trainees don't start validation runs; trainers and admins do. A
 * request is open until a run of that lab starts after it.
 */
export interface ValidationRequest {
  id: string
  traineeId: string
  labId: string
  requestedAt: number
}

/** A trainer-reviewed lab submission. */
export interface ReviewRecord {
  id: string
  traineeId: string
  labId: string
  submittedAt: number
  note: string
  status: "pending" | "verified" | "rework"
  score: number | null
  feedback: string
  reviewedAt: number | null
  reviewer: string | null
}

export interface TrainerInputs {
  communication: number | null
  capstoneDelivery: number | null
  notes: string
  updatedAt: number | null
}

export const EMPTY_TRAINER_INPUTS: TrainerInputs = {
  communication: null,
  capstoneDelivery: null,
  notes: "",
  updatedAt: null,
}
