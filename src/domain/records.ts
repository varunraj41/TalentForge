/**
 * What the Workbench stores. Frontend-only for now (browser storage); each of
 * these becomes a table when the backend arrives.
 */
import type { Assignment, RunMode } from "@/domain/types"

export type Role = "trainee" | "trainer" | "client"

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
