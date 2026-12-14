/**
 * The Validation API contract, as the integration guide (7 Dec 2026) states it.
 *
 *   POST /runs           202  run created or recovered
 *   GET  /runs/{run_id}  200  current report and progress
 *   GET  /runs           200  result.runs: up to 20 recent runs
 *
 * Field names follow the API (snake_case). The simulated client produces this
 * shape directly; the live client maps the instance's answer onto it
 * (`live.ts`), filling the optional fields that only a live run carries.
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
  /** Scenario inputs; whitespace is significant and must be preserved. Empty when the API gives none. */
  inputs: string
  expected: string
  actual: string
  /** Native ATF, or a server-side script check. */
  method: "script" | "atf"
  /** Absolute links into the instance. */
  evidence: { label: string; url: string }[]
  /** Live only: what the check verifies, in a few words. */
  label?: string
  /** Live only: how the runner gathered the evidence, as the API words it. */
  method_detail?: string
  criterion_id?: string
  assignment_id?: string
  dimension?: "functional" | "quality"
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
  /** What meeting the criterion looks like ("Success means"), in the instance's words; simulated runs carry the same text. */
  expected?: string
  /** Live only: points earned of `points`. */
  earned?: number | null
}

export interface AssignmentReport {
  id: Exclude<Assignment, "all">
  functional_score: number | null
  quality_score: number | null
  brief: string
  artifacts: { label: string; url: string }[]
  criteria: Criterion[]
  /** Live only: the assessment's display name. */
  name?: string
}

export interface StageProgress {
  name: string
  /** `findings`: the stage finished and found problems (live runs). */
  state: "pending" | "running" | "done" | "skipped" | "findings"
  /** Live only: what the stage is doing or found. */
  detail?: string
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
  /** Live only: the runner's ATF summary, e.g. "ATF: Failure". */
  message?: string
  /** Live only: how many native tests the suite should run. */
  expected_tests?: number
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
  /** Live only: the list carries scores and the message too. */
  functional_score?: number | null
  quality_score?: number | null
  message?: string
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
 *   - `MockValidationClient`: simulated runs held in browser storage.
 *   - `LiveValidationClient` (`lib/liveValidation.ts`): calls the instance
 *     through a server-side proxy that holds the credentials (today the Vite
 *     dev server; later the Hyreo backend). A browser never sends Basic auth
 *     to ServiceNow.
 */
export interface ValidationClient {
  readonly simulated: boolean
  /** How often to poll an active run. The guide says about every five seconds. */
  readonly pollMs: number
  startRun(instanceUrl: string, username: string, req: StartRunRequest): Promise<RunAccepted>
  getRun(instanceUrl: string, runId: string): Promise<RunReport>
  listRuns(instanceUrl: string): Promise<RunSummary[]>
}
