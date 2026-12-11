/**
 * The live Training Validation API's answers, mapped onto the Workbench's
 * report model (`types.ts`), so a live run and a simulated one render and
 * score the same way.
 *
 * The instance answers in its own shape (checked against dev329361 on
 * 9 Dec 2026): every body is wrapped in `result`; times are UTC as
 * "yyyy-mm-dd hh:mm:ss"; links are relative to the instance; criteria carry
 * `title` and `earned`; checks carry a `label` and a descriptive `method`; ATF
 * is a summary, with the native tests among the checks; stages report
 * `complete` or `findings`. Everything is read defensively: a missing or
 * unexpected field degrades to an empty value instead of breaking the page.
 *
 * Pure: no network, no storage.
 */
import type { Assignment, RunMode } from "@/domain/types"
import {
  ValidationApiError,
  type AssignmentReport,
  type AtfResult,
  type Check,
  type CheckStatus,
  type Criterion,
  type CriterionStatus,
  type RunAccepted,
  type RunProgress,
  type RunReport,
  type RunState,
  type RunSummary,
  type StageProgress,
} from "./types"

type Raw = Record<string, unknown>

const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v))
function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v)
  return null
}
/** The body's `result`, or the body itself when it is not wrapped. */
const unwrap = (body: unknown): Raw => {
  const b = obj(body)
  return "result" in b ? obj(b.result) : b
}

/** A ServiceNow sys_id: 32 hexadecimal characters. */
export const RUN_ID_PATTERN = /^[0-9a-f]{32}$/i
export const isRunId = (v: string) => RUN_ID_PATTERN.test(v)

const STATES: readonly RunState[] = ["queued", "running", "waiting_atf", "passed", "failed", "error", "incomplete"]
/** An unknown state is read as `error`, so the Workbench never polls forever on something it cannot interpret. */
export function runState(v: unknown, fallback: RunState = "error"): RunState {
  const s = str(v).toLowerCase()
  return (STATES as readonly string[]).includes(s) ? (s as RunState) : fallback
}

const ASSIGNMENTS: readonly Assignment[] = [
  "catalog",
  "incident",
  "scripting",
  "policy",
  "rbac",
  "itsm-log",
  "itsm-resolve",
  "itsm-problem",
  "itsm-change",
  "itsm-knowledge",
  "all",
]
/** A practice exercise's assignment: `practice-` and the exercise id (see PracticeAssignment). */
export const PRACTICE_ASSIGNMENT = /^practice-[a-z0-9]+(?:-[a-z0-9]+)*$/
const assignmentOf = (v: unknown): Assignment => {
  const s = str(v).toLowerCase()
  return (ASSIGNMENTS as readonly string[]).includes(s) || PRACTICE_ASSIGNMENT.test(s) ? (s as Assignment) : "all"
}
const modeOf = (v: unknown): RunMode => (str(v).toLowerCase() === "scripts" ? "scripts" : "full")

/** "2026-12-07 16:53:47" (UTC, as the API sends it) as ISO 8601. Empty stays empty; nonsense becomes empty. */
export function snTime(v: unknown): string {
  const s = str(v).trim()
  if (!s) return ""
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.exec(s)
  if (m) return `${m[1]}T${m[2]}${m[3] ?? ""}${m[4] ?? "Z"}`
  const t = Date.parse(s)
  return Number.isNaN(t) ? "" : new Date(t).toISOString()
}

/** A link the API gives relative to the instance, made absolute. Only https links into the instance survive. */
export function instanceLink(instanceUrl: string, url: unknown): string {
  const u = str(url).trim()
  if (!u) return ""
  if (u.startsWith("/") && !u.startsWith("//")) return instanceUrl.replace(/\/+$/, "") + u
  return /^https:\/\//i.test(u) ? u : ""
}

function checkStatus(v: unknown): CheckStatus {
  const s = str(v).toLowerCase()
  return s === "passed" || s === "failed" ? s : "unevaluated"
}
function criterionStatus(v: unknown): CriterionStatus {
  const s = str(v).toLowerCase()
  return s === "passed" || s === "failed" || s === "pending" ? s : "unevaluated"
}
function stageState(v: unknown): StageProgress["state"] {
  const s = str(v).toLowerCase()
  if (["complete", "completed", "done", "passed", "validated"].includes(s)) return "done"
  if (["running", "active", "in_progress", "started", "waiting"].includes(s)) return "running"
  if (["skipped", "not_applicable", "not_required", "not_run"].includes(s)) return "skipped"
  if (["findings", "failed", "failure", "error"].includes(s)) return "findings"
  return "pending"
}
const dimensionOf = (v: unknown): "functional" | "quality" | undefined => {
  const s = str(v).toLowerCase()
  return s === "functional" || s === "quality" ? s : undefined
}

function check(raw: unknown, instanceUrl: string): Check {
  const c = obj(raw)
  const method = str(c.method)
  return {
    id: str(c.id),
    scenario: str(c.scenario) || str(c.label),
    status: checkStatus(c.status),
    inputs: str(c.inputs),
    expected: str(c.expected),
    actual: str(c.actual),
    method: /\batf\b/i.test(method) ? "atf" : "script",
    method_detail: method || undefined,
    evidence: arr(c.evidence)
      .map((e) => ({ label: str(obj(e).label) || "Evidence", url: instanceLink(instanceUrl, obj(e).url) }))
      .filter((e) => e.url),
    label: str(c.label) || undefined,
    criterion_id: str(c.criterion_id) || undefined,
    assignment_id: str(c.assignment_id) || undefined,
    dimension: dimensionOf(c.dimension),
  }
}

function criterion(raw: unknown, byId: Map<string, Check>, instanceUrl: string): Criterion {
  const c = obj(raw)
  const id = str(c.id)
  return {
    id,
    requirement: str(c.title) || str(c.requirement) || id,
    dimension: dimensionOf(c.dimension) ?? "functional",
    points: num(c.points) ?? 0,
    status: criterionStatus(c.status),
    missing_checks: arr(c.missing_checks).map(str).filter(Boolean),
    checks: arr(c.checks)
      .map((k) => (typeof k === "string" ? byId.get(k) : check(k, instanceUrl)))
      .filter((k): k is Check => !!k && !!k.id),
    expected: str(c.expected) || undefined,
    earned: num(c.earned),
  }
}

function assignmentReport(raw: unknown, byId: Map<string, Check>, instanceUrl: string): AssignmentReport | null {
  const a = obj(raw)
  const id = str(a.id).toLowerCase()
  if (!id) return null
  return {
    // A new assessment the Workbench does not know yet is still shown, under its own id.
    id: id as AssignmentReport["id"],
    name: str(a.name) || undefined,
    functional_score: num(obj(a.functional).score) ?? num(a.functional_score),
    quality_score: num(obj(a.quality).score) ?? num(a.quality_score),
    brief: str(a.brief),
    artifacts: arr(a.artifacts)
      .map((x) => ({ label: str(obj(x).label) || "Artifact", url: instanceLink(instanceUrl, obj(x).url) }))
      .filter((x) => x.url),
    criteria: arr(a.criteria).map((c) => criterion(c, byId, instanceUrl)),
  }
}

function atf(raw: unknown, checks: Check[]): AtfResult | null {
  if (raw === null || raw === undefined || raw === "") return null
  const a = obj(raw)
  const s = (str(a.state) || str(a.status)).toLowerCase()
  const outcome: AtfResult["outcome"] =
    s === "passed" || s === "success"
      ? "passed"
      : s === "failed" || s === "failure"
        ? "failed"
        : ["pending", "running", "waiting", "queued"].includes(s)
          ? "pending"
          : "not_run"
  return {
    outcome,
    tests: checks
      .filter((k) => k.method === "atf")
      .map((k) => ({
        name: k.label || k.scenario || k.id,
        status: k.status === "passed" ? "passed" : k.status === "failed" ? "failed" : outcome === "pending" ? "pending" : "not_run",
      })),
    message: str(a.message) || undefined,
    expected_tests: num(a.expected_tests) ?? undefined,
  }
}

function progress(raw: unknown, state: RunState, checkCount: number): RunProgress {
  const p = obj(raw)
  return {
    pending: typeof p.pending === "boolean" ? p.pending : ["queued", "running", "waiting_atf"].includes(state),
    checks: num(p.checks) ?? checkCount,
    stages: arr(p.stages).map((s) => ({
      name: str(obj(s).label) || str(obj(s).id),
      state: stageState(obj(s).state),
      detail: str(obj(s).detail) || undefined,
    })),
    assignments: Object.fromEntries(
      arr(p.labs).map((l) => [str(obj(l).id), { assessed: num(obj(l).assessed) ?? 0, total: num(obj(l).total) ?? 0 }]),
    ),
  }
}

/** One live report (`GET /runs/{id}`, or an entry of `GET /runs`) as the Workbench's model. */
export function normalizeReport(body: unknown, instanceUrl: string): RunReport {
  const r = unwrap(body)
  const state = runState(r.state)
  const checks = arr(r.checks).map((c) => check(c, instanceUrl)).filter((c) => c.id)
  const byId = new Map(checks.map((c) => [c.id, c]))
  return {
    run_id: str(r.run_id),
    state,
    message: str(r.message),
    assignment: assignmentOf(r.assignment),
    mode: modeOf(r.mode),
    functional_score: num(r.functional_score),
    quality_score: num(r.quality_score),
    progress: progress(r.progress, state, checks.length),
    assignments: arr(r.assignments)
      .map((a) => assignmentReport(a, byId, instanceUrl))
      .filter((a): a is AssignmentReport => a !== null),
    checks,
    atf: atf(r.atf, checks),
    rubric_version: str(r.rubric_version),
    started: snTime(r.started),
    finished: snTime(r.finished),
    portal_url: instanceLink(instanceUrl, r.portal_url),
    status_url: str(r.status_url),
  }
}

/** `POST /runs` (202). A body without a run id is a server fault, not a run. */
export function normalizeAccepted(body: unknown): RunAccepted {
  const r = unwrap(body)
  const run_id = str(r.run_id)
  if (!isRunId(run_id)) throw new ValidationApiError(500, "BAD_RESPONSE", "The instance accepted the run but returned no run id.")
  return {
    run_id,
    status_url: str(r.status_url),
    state: runState(r.state, "queued"),
    recovered: r.recovered === true || str(r.recovered).toLowerCase() === "true",
  }
}

/** `GET /runs`: the instance's 20 most recent runs, newest first. */
export function normalizeSummaries(body: unknown): RunSummary[] {
  return arr(unwrap(body).runs)
    .map((x) => {
      const r = obj(x)
      return {
        run_id: str(r.run_id),
        state: runState(r.state),
        assignment: assignmentOf(r.assignment),
        mode: modeOf(r.mode),
        started: snTime(r.started),
        finished: snTime(r.finished),
        functional_score: num(r.functional_score),
        quality_score: num(r.quality_score),
        message: str(r.message),
      }
    })
    .filter((r) => isRunId(r.run_id))
    .sort((a, b) => b.started.localeCompare(a.started))
}

/** A non-2xx answer ({"error": {"message", "detail"}, "status": "failure"}) as the client's error type. */
export function apiErrorFrom(status: number, body: unknown): ValidationApiError {
  const e = obj(obj(body).error)
  const message = str(e.message) || `The instance answered HTTP ${status}.`
  const detail = str(e.detail)
  const known = [400, 401, 403, 404, 409].includes(status) ? (status as 400 | 401 | 403 | 404 | 409) : 500
  const code =
    str(e.code) ||
    (known === 409 && /full|already running|in progress|active/i.test(`${message} ${detail}`)
      ? "FULL_RUN_ACTIVE"
      : known === 409
        ? "REQUEST_KEY_SCOPE"
        : `HTTP_${status}`)
  return new ValidationApiError(known, code, message, detail)
}
