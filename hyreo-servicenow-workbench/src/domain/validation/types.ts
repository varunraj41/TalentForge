/**
 * The Validation API contract, as the integration guide (7 Dec 2026) states it.
 *
 *   POST /runs           202  run created or recovered
 *   GET  /runs/{run_id}  200  current report and progress
 *   GET  /runs           200  result.runs: up to 20 recent runs
 *
 * Field names are kept exactly as the API returns them (snake_case) so the
 * simulated client and a real one produce interchangeable reports.
 */
import type { Assignment, RunMode } from "@/domain/types"

export type RunState =
  | "queued"
  | "running"
  | "waiting_atf"
  | "passed"
  | "failed"
  | "error"
  | "incomplete"

export const ACTIVE_STATES: readonly RunState[] = ["queued", "running", "waiting_atf"]
export const TERMINAL_STATES: readonly RunState[] = ["passed", "failed", "error", "incomplete"]

export function isTerminal(state: RunState): boolean {
  return TERMINAL_STATES.includes(state)
}

export interface StartRunRequest {
  assignment: Assignment
  mode: RunMode
  /** 1–100 letters, digits, underscores, periods, colons or hyphens. Unique per intended run. */
  request_key: string
}

export interface RunAccepted {
  run_id: string
  status_url: string
  state: RunState
  /** True when the request key recovered an existing run rather than creating one. */
  recovered: boolean
}

export type CheckStatus = "passed" | "failed" | "unevaluated"

export interface Check {
  id: string
  /** Scenario label. */
  scenario: string
  status: CheckStatus
  /** Scenario inputs; whitespace is significant and must be preserved. */
  inputs: string
  expected: string
  actual: string
  method: "script" | "atf"
  evidence: { label: string; url: string }[]
}

export type CriterionStatus = "passed" | "failed" | "unevaluated" | "pending"

export interface Criterion {
  id: string
  requirement: string
  dimension: "functional" | "quality"
  points: number
  status: CriterionStatus
  missing_checks: string[]
  checks: Check[]
}

export interface AssignmentReport {
  id: Exclude<Assignment, "all">
  functional_score: number | null
  quality_score: number | null
  brief: string
  artifacts: { label: string; url: string }[]
  criteria: Criterion[]
}

export interface StageProgress {
  name: string
  state: "pending" | "running" | "done" | "skipped"
}

export interface RunProgress {
  pending: boolean
  /** Number of recorded checks so far. */
  checks: number
  stages: StageProgress[]
  /** Per-assignment counts of assessed criteria. */
  assignments: Record<string, { assessed: number; total: number }>
}

export interface AtfResult {
  outcome: "pending" | "passed" | "failed" | "not_run"
  tests: { name: string; status: "pending" | "passed" | "failed" | "not_run" }[]
}

export interface RunReport {
  run_id: string
  state: RunState
  message: string
  assignment: Assignment
  mode: RunMode
  /** Independent 0–100 scores; null means evidence is still insufficient to decide the dimension. */
  functional_score: number | null
  quality_score: number | null
  progress: RunProgress
  assignments: AssignmentReport[]
  checks: Check[]
  atf: AtfResult | null
  rubric_version: string
  /** UTC ISO timestamps; finished is empty while the run is active. */
  started: string
  finished: string
  portal_url: string
  status_url: string
}

export interface RunSummary {
  run_id: string
  state: RunState
  assignment: Assignment
  mode: RunMode
  started: string
  finished: string
}

/** A non-2xx answer, normalised. The HTTP status decides the client action (guide, "Handle API errors"). */
export class ValidationApiError extends Error {
  readonly status: 400 | 401 | 403 | 404 | 409 | 500
  readonly code: string
  readonly detail: string

  constructor(status: ValidationApiError["status"], code: string, message: string, detail = "") {
    super(message)
    this.name = "ValidationApiError"
    this.status = status
    this.code = code
    this.detail = detail
  }
}

/**
 * What the Workbench needs from validation. Two implementations:
 *   - `MockValidationClient` (now): simulated runs held in browser storage.
 *   - an HTTP client (later): calls the Hyreo backend, which holds the
 *     ServiceNow credentials. A browser never sends Basic auth to ServiceNow.
 */
export interface ValidationClient {
  readonly simulated: boolean
  /** How often to poll an active run. The guide says about every five seconds. */
  readonly pollMs: number
  startRun(instanceUrl: string, username: string, req: StartRunRequest): Promise<RunAccepted>
  getRun(instanceUrl: string, runId: string): Promise<RunReport>
  listRuns(instanceUrl: string): Promise<RunSummary[]>
}
