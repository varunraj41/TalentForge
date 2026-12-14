/**
 * A simulated Validation API, so the Workbench can run end to end without a
 * backend. It follows the integration guide's rules, not just its shapes:
 *
 *   - POST returns 202 with a run id; a reused request key with the same
 *     scope recovers that run, and with another scope returns 409.
 *   - Only one full run is active per instance at a time (409 otherwise).
 *   - A run moves queued -> running -> waiting_atf (full mode) -> terminal,
 *     computed from its creation time, so a reload resumes it correctly.
 *   - Scores are null until evidence is sufficient; quality never offsets a
 *     functional failure; `passed` means every functional criterion passed.
 *
 * Outcomes are deterministic for a given request key, and a trainee's chance
 * of passing rises with each attempt at the same assignment.
 *
 * Nothing here talks to ServiceNow. Every report it returns is marked as
 * simulated by the client's `simulated` flag, which the UI shows.
 */
import criteriaJson from "@/content/simulated-criteria.json"
import { createSeededRng, type SeededRng } from "@/lib/seededRng"
import type { Assignment, ItsmAssignment, RunMode } from "@/domain/types"
import { isValidRequestKey } from "./requestKey"
import {
  ValidationApiError,
  isTerminal,
  type AssignmentReport,
  type AtfResult,
  type Check,
  type Criterion,
  type RunAccepted,
  type RunReport,
  type RunState,
  type RunSummary,
  type StageProgress,
  type StartRunRequest,
  type ValidationClient,
} from "./types"

export interface KeyValueStore {
  get<T>(key: string): T | undefined
  set<T>(key: string, value: T): void
}

export type SimAssignment = Exclude<Assignment, "all">
/** The API's own five assessments: what `all` runs, on the instance and here. */
export const CORE_ASSIGNMENTS: readonly SimAssignment[] = ["catalog", "incident", "scripting", "policy", "rbac"]
/** TalentForge's week 1 ITSM labs (servicenow/deploy-itsm-labs.mjs installs the same criteria). Not part of `all`. */
export const ITSM_ASSIGNMENTS: readonly SimAssignment[] = ["itsm-log", "itsm-resolve", "itsm-problem", "itsm-change", "itsm-knowledge"]
export const SIM_ASSIGNMENTS: readonly SimAssignment[] = [...CORE_ASSIGNMENTS, ...ITSM_ASSIGNMENTS]
export const isItsmAssignment = (a: Assignment): a is ItsmAssignment => (ITSM_ASSIGNMENTS as readonly Assignment[]).includes(a)
const ALL_ASSIGNMENTS: readonly Assignment[] = [...SIM_ASSIGNMENTS, "all"]

interface SimCheckDef {
  id: string
  scenario: string
  inputs: string
  expected: string
  actualFail: string
  method: "script" | "atf"
}
interface SimCriterionDef {
  id: string
  requirement: string
  /** What meeting it looks like, where the criteria file words it (the laptop lab, as the instance's rubric does). */
  expected?: string
  dimension: "functional" | "quality"
  points: number
  checks: SimCheckDef[]
}

/**
 * A criterion's success text, as a run reports it: its own when the criteria
 * file has one, otherwise its checks' expectations joined, which is what
 * servicenow/deploy-itsm-labs.mjs installs on the instance for the ITSM labs.
 */
function successText(c: SimCriterionDef): string {
  return c.expected ?? c.checks.map((k) => k.expected).join("; ")
}
interface SimAssignmentDef {
  brief: string
  criteria: SimCriterionDef[]
}
const SIM = criteriaJson as unknown as {
  rubric_version: string
  assignments: Record<SimAssignment, SimAssignmentDef>
}

/** What the simulation should produce. "realistic" is the default; the others exist for demos and tests. */
export type SimOutcome = "realistic" | "pass" | "fail" | "incomplete" | "error" | "unauthorized"

type Verdict = "passed" | "failed" | "unevaluated"

export interface Plan {
  terminal: "passed" | "failed" | "incomplete" | "error"
  verdicts: Record<string, Verdict>
  failedChecks: string[]
  timeline: { queued: number; running: number; atf: number }
}

interface SimRun {
  run_id: string
  request_key: string
  user: string
  instance: string
  assignment: Assignment
  mode: RunMode
  createdAt: number
  plan: Plan
}

interface KeyRecord {
  run_id: string
  user: string
  instance: string
  assignment: Assignment
  mode: RunMode
}

export const SIM_RUNS_KEY = "snwb.sim.runs"
export const SIM_KEYS_KEY = "snwb.sim.keys"

type TaggedCriterion = SimCriterionDef & { assignment: SimAssignment }

function assignmentsOf(a: Assignment): readonly SimAssignment[] {
  return a === "all" ? CORE_ASSIGNMENTS : [a]
}

function criteriaOf(a: Assignment): TaggedCriterion[] {
  return assignmentsOf(a).flatMap((id) => SIM.assignments[id].criteria.map((c) => ({ ...c, assignment: id })))
}

const usesAtf = (c: SimCriterionDef) => c.checks.some((k) => k.method === "atf")

export function timelineFor(assignment: Assignment, mode: RunMode): Plan["timeline"] {
  const n = criteriaOf(assignment).length
  return { queued: 1500, running: 2500 + 350 * n, atf: mode === "full" ? 2500 : 0 }
}

export function totalDuration(t: Plan["timeline"]): number {
  return t.queued + t.running + t.atf
}

/** Probability that ALL functional criteria pass, by attempt. Per-criterion odds are derived from it. */
const ALL_PASS_TARGET = [0.35, 0.65, 0.9]
const QUALITY_PASS = [0.6, 0.75, 0.88]

function pick<T>(rng: SeededRng, items: readonly T[], count: number): T[] {
  const pool = [...items]
  const out: T[] = []
  while (out.length < count && pool.length) out.push(pool.splice(rng.int(pool.length), 1)[0])
  return out
}

/** Decide, once, how a run will end. Pure: the same inputs give the same plan. */
export function planRun(
  assignment: Assignment,
  mode: RunMode,
  seed: string,
  attempt: number,
  outcome: SimOutcome,
): Plan {
  const rng = createSeededRng(seed)
  const defs = criteriaOf(assignment)
  const timeline = timelineFor(assignment, mode)
  const verdicts: Record<string, Verdict> = {}
  const failedChecks: string[] = []
  const idx = Math.min(Math.max(attempt, 1), 3) - 1
  const functional = defs.filter((c) => c.dimension === "functional")
  const quality = defs.filter((c) => c.dimension === "quality")

  if (outcome === "error" || (outcome === "realistic" && rng.next() < 0.02)) {
    for (const c of defs) verdicts[c.id] = "unevaluated"
    return { terminal: "error", verdicts, failedChecks, timeline }
  }

  const fail = (c: SimCriterionDef) => {
    verdicts[c.id] = "failed"
    failedChecks.push(c.checks[rng.int(c.checks.length)].id)
  }

  // Functional criteria.
  if (outcome === "pass") {
    for (const c of functional) verdicts[c.id] = "passed"
  } else if (outcome === "fail") {
    const failing = pick(rng, functional, 1 + rng.int(2))
    for (const c of functional) {
      if (failing.includes(c)) fail(c)
      else verdicts[c.id] = "passed"
    }
  } else {
    const p = Math.pow(ALL_PASS_TARGET[idx], 1 / Math.max(functional.length, 1))
    for (const c of functional) {
      if (rng.next() < p) verdicts[c.id] = "passed"
      else fail(c)
    }
  }

  // Quality criteria: independent of the functional outcome.
  for (const c of quality) {
    if (rng.next() < QUALITY_PASS[idx]) verdicts[c.id] = "passed"
    else fail(c)
  }

  // Missing evidence: forced, browser-only checks in scripts mode, or (realistically)
  // a full catalog run on a first attempt with no client test runner open.
  const runnerMissing =
    outcome === "incomplete" ||
    (outcome === "realistic" &&
      mode === "full" &&
      (assignment === "catalog" || assignment === "all") &&
      attempt === 1 &&
      rng.next() < 0.15)
  if (runnerMissing || mode === "scripts") {
    for (const c of defs) {
      if (usesAtf(c)) {
        verdicts[c.id] = "unevaluated"
        for (const k of c.checks) {
          const i = failedChecks.indexOf(k.id)
          if (i >= 0) failedChecks.splice(i, 1)
        }
      }
    }
  }

  const fv = functional.map((c) => verdicts[c.id])
  const terminal = fv.includes("unevaluated") ? "incomplete" : fv.includes("failed") ? "failed" : "passed"
  return { terminal, verdicts, failedChecks, timeline }
}

function pct(earned: number, max: number): number | null {
  return max > 0 ? Math.round((earned / max) * 100) : null
}

function scoreOf(defs: TaggedCriterion[], status: Record<string, Criterion["status"]>, dim: "functional" | "quality") {
  const scoped = defs.filter((c) => c.dimension === dim)
  if (scoped.some((c) => status[c.id] !== "passed" && status[c.id] !== "failed")) return null
  const max = scoped.reduce((s, c) => s + c.points, 0)
  const earned = scoped.filter((c) => status[c.id] === "passed").reduce((s, c) => s + c.points, 0)
  return pct(earned, max)
}

/** The report for a run at a moment. Pure. */
export function reportAt(run: SimRun, now: number): RunReport {
  const { plan } = run
  const { queued, running, atf } = plan.timeline
  const t = Math.max(0, now - run.createdAt)
  const defs = criteriaOf(run.assignment)

  let state: RunState
  if (t < queued) state = "queued"
  else if (t < queued + running) state = "running"
  else if (atf > 0 && t < queued + running + atf) state = "waiting_atf"
  else state = plan.terminal
  const done = isTerminal(state)

  // Script-only criteria are assessed progressively while running; ATF-backed ones at the end.
  const scriptOnly = defs.filter((c) => !usesAtf(c))
  const fraction = state === "queued" ? 0 : state === "running" ? (t - queued) / running : 1
  const assessedScript = new Set(scriptOnly.slice(0, Math.floor(fraction * scriptOnly.length)).map((c) => c.id))

  const status: Record<string, Criterion["status"]> = {}
  for (const c of defs) {
    const verdict = plan.verdicts[c.id]
    if (done) status[c.id] = plan.terminal === "error" ? "unevaluated" : verdict
    else if (assessedScript.has(c.id) && verdict !== "unevaluated") status[c.id] = verdict
    else status[c.id] = "pending"
  }

  const toCriterion = (c: TaggedCriterion): Criterion => {
    const s = status[c.id]
    const checks: Check[] = c.checks.map((k) => {
      const failed = s === "failed" && plan.failedChecks.includes(k.id)
      const evaluated = s === "passed" || s === "failed"
      return {
        id: k.id,
        scenario: k.scenario,
        status: !evaluated ? "unevaluated" : failed ? "failed" : "passed",
        inputs: k.inputs,
        expected: k.expected,
        actual: !evaluated ? "" : failed ? k.actualFail : k.expected,
        method: k.method,
        evidence: [],
      }
    })
    const missing =
      s === "failed"
        ? checks.filter((k) => k.status === "failed").map((k) => k.id)
        : s === "unevaluated"
          ? checks.map((k) => k.id)
          : []
    return {
      id: c.id,
      requirement: c.requirement,
      dimension: c.dimension,
      points: c.points,
      status: s,
      missing_checks: missing,
      checks,
      expected: successText(c),
    }
  }

  const assignments: AssignmentReport[] = assignmentsOf(run.assignment).map((id) => {
    const scoped = defs.filter((c) => c.assignment === id)
    return {
      id,
      functional_score: done && plan.terminal !== "error" ? scoreOf(scoped, status, "functional") : null,
      quality_score: done && plan.terminal !== "error" ? scoreOf(scoped, status, "quality") : null,
      brief: SIM.assignments[id].brief,
      artifacts: [],
      criteria: scoped.map(toCriterion),
    }
  })
  const criteria = assignments.flatMap((a) => a.criteria)
  const checks = criteria.flatMap((c) => c.checks)

  const functional_score = done && plan.terminal !== "error" ? scoreOf(defs, status, "functional") : null
  const quality_score = done && plan.terminal !== "error" ? scoreOf(defs, status, "quality") : null

  const stages: StageProgress[] = [
    { name: "Queued", state: state === "queued" ? "running" : "done" },
    {
      name: "Script checks",
      state: state === "queued" ? "pending" : state === "running" ? "running" : "done",
    },
    ...(run.mode === "full"
      ? [
          {
            name: "Native ATF",
            state: (state === "queued" || state === "running"
              ? "pending"
              : state === "waiting_atf"
                ? "running"
                : plan.terminal === "error"
                  ? "skipped"
                  : "done") as StageProgress["state"],
          },
        ]
      : []),
    { name: "Scoring", state: done ? "done" : "pending" },
  ]

  // One native ATF test per ATF-backed check, so the test list can never disagree with the criteria.
  const atfChecks = criteria.flatMap((c) => c.checks).filter((k) => k.method === "atf")
  const testName = (k: Check) => `${k.scenario} (${k.id})`
  let atfResult: AtfResult | null = null
  if (run.mode === "full") {
    if (!done) {
      atfResult = { outcome: "pending", tests: atfChecks.map((k) => ({ name: testName(k), status: "pending" })) }
    } else if (plan.terminal === "error" || atfChecks.length === 0 || atfChecks.some((k) => k.status === "unevaluated")) {
      atfResult = { outcome: "not_run", tests: atfChecks.map((k) => ({ name: testName(k), status: "not_run" })) }
    } else {
      atfResult = {
        outcome: atfChecks.some((k) => k.status === "failed") ? "failed" : "passed",
        tests: atfChecks.map((k) => ({ name: testName(k), status: k.status === "failed" ? "failed" : "passed" })),
      }
    }
  }

  const failedCount = criteria.filter((c) => c.status === "failed").length
  const assessed = criteria.filter((c) => c.status !== "pending").length
  const message: Record<RunState, string> = {
    queued: "Queued: waiting for the validation runner",
    running: `Running script checks (${assessed} of ${criteria.length} criteria assessed)`,
    waiting_atf: "Waiting for native ATF results",
    passed: "Validation passed",
    failed: `${failedCount} ${failedCount === 1 ? "criterion" : "criteria"} not met`,
    incomplete:
      run.mode === "scripts"
        ? "Browser-only evidence is not evaluated in scripts mode"
        : "Browser evidence missing: no Scheduled Client Test Runner was open on the instance",
    error: "Runner error: a script check timed out on the instance",
  }

  return {
    run_id: run.run_id,
    state,
    message: message[state],
    assignment: run.assignment,
    mode: run.mode,
    functional_score,
    quality_score,
    progress: {
      pending: !done,
      checks: checks.filter((k) => k.status !== "unevaluated").length,
      stages,
      assignments: Object.fromEntries(
        assignments.map((a) => [
          a.id,
          { assessed: a.criteria.filter((c) => c.status !== "pending").length, total: a.criteria.length },
        ]),
      ),
    },
    assignments,
    checks,
    atf: atfResult,
    rubric_version: SIM.rubric_version,
    started: new Date(run.createdAt).toISOString(),
    finished: done ? new Date(run.createdAt + totalDuration(plan.timeline)).toISOString() : "",
    portal_url: "",
    status_url: `/api/now/training_validation/runs/${run.run_id}`,
  }
}

function runId(rng: SeededRng): string {
  let s = ""
  for (let i = 0; i < 32; i++) s += rng.int(16).toString(16)
  return s
}

export interface MockOptions {
  now?: () => number
  /** Read at each start, so a demo control can change it between runs. */
  outcome?: () => SimOutcome
  pollMs?: number
}

export class MockValidationClient implements ValidationClient {
  readonly simulated = true
  readonly pollMs: number
  private readonly store: KeyValueStore
  private readonly opts: MockOptions

  constructor(store: KeyValueStore, opts: MockOptions = {}) {
    this.store = store
    this.opts = opts
    this.pollMs = opts.pollMs ?? 1500
  }

  private now(): number {
    return this.opts.now?.() ?? Date.now()
  }
  private runs(): Record<string, SimRun> {
    return this.store.get<Record<string, SimRun>>(SIM_RUNS_KEY) ?? {}
  }
  private keys(): Record<string, KeyRecord> {
    return this.store.get<Record<string, KeyRecord>>(SIM_KEYS_KEY) ?? {}
  }

  private priorAttempts(user: string, instance: string, assignment: Assignment): number {
    return Object.values(this.runs()).filter(
      (r) =>
        r.user === user &&
        r.instance === instance &&
        r.assignment === assignment &&
        (r.plan.terminal === "passed" || r.plan.terminal === "failed"),
    ).length
  }

  private save(run: SimRun): void {
    this.store.set(SIM_RUNS_KEY, { ...this.runs(), [run.run_id]: run })
    this.store.set(SIM_KEYS_KEY, {
      ...this.keys(),
      [run.request_key]: {
        run_id: run.run_id,
        user: run.user,
        instance: run.instance,
        assignment: run.assignment,
        mode: run.mode,
      },
    })
  }

  async startRun(instanceUrl: string, username: string, req: StartRunRequest): Promise<RunAccepted> {
    const outcome = this.opts.outcome?.() ?? "realistic"
    if (outcome === "unauthorized") {
      throw new ValidationApiError(401, "UNAUTHORIZED", "User Not Authenticated", "Basic authentication failed")
    }
    if (!instanceUrl) throw new ValidationApiError(400, "NO_INSTANCE", "No instance URL was given")
    if (!ALL_ASSIGNMENTS.includes(req.assignment)) {
      throw new ValidationApiError(400, "INVALID_ASSIGNMENT", `Unknown assignment: ${req.assignment}`)
    }
    if (req.mode !== "full" && req.mode !== "scripts") {
      throw new ValidationApiError(400, "INVALID_MODE", `Unknown mode: ${req.mode}`)
    }
    if (!isValidRequestKey(req.request_key)) {
      throw new ValidationApiError(400, "INVALID_REQUEST_KEY", "Request key must be 1-100 letters, digits, _ . : or -")
    }

    const existing = this.keys()[req.request_key]
    if (existing) {
      const sameScope =
        existing.user === username &&
        existing.instance === instanceUrl &&
        existing.assignment === req.assignment &&
        existing.mode === req.mode
      if (!sameScope) {
        throw new ValidationApiError(409, "KEY_SCOPE_CONFLICT", "Request key already used for a different scope")
      }
      const run = this.runs()[existing.run_id]
      return {
        run_id: existing.run_id,
        status_url: `/api/now/training_validation/runs/${existing.run_id}`,
        state: reportAt(run, this.now()).state,
        recovered: true,
      }
    }

    const now = this.now()
    if (req.mode === "full") {
      const active = Object.values(this.runs()).find(
        (r) => r.instance === instanceUrl && r.mode === "full" && !isTerminal(reportAt(r, now).state),
      )
      if (active) {
        throw new ValidationApiError(409, "FULL_RUN_ACTIVE", "Another full validation is running on this instance")
      }
    }

    const attempt = this.priorAttempts(username, instanceUrl, req.assignment) + 1
    const seed = `${instanceUrl}|${req.request_key}`
    const run: SimRun = {
      run_id: runId(createSeededRng(`${seed}|id|${Object.keys(this.runs()).length}`)),
      request_key: req.request_key,
      user: username,
      instance: instanceUrl,
      assignment: req.assignment,
      mode: req.mode,
      createdAt: now,
      plan: planRun(req.assignment, req.mode, seed, attempt, outcome),
    }
    this.save(run)
    return { run_id: run.run_id, status_url: `/api/now/training_validation/runs/${run.run_id}`, state: "queued", recovered: false }
  }

  async getRun(instanceUrl: string, runId: string): Promise<RunReport> {
    const run = this.runs()[runId]
    if (!run || run.instance !== instanceUrl) {
      throw new ValidationApiError(404, "NOT_FOUND", "No run with that id on this instance")
    }
    return reportAt(run, this.now())
  }

  async listRuns(instanceUrl: string): Promise<RunSummary[]> {
    const now = this.now()
    return Object.values(this.runs())
      .filter((r) => r.instance === instanceUrl)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 20)
      .map((r) => {
        const rep = reportAt(r, now)
        return {
          run_id: r.run_id,
          state: rep.state,
          assignment: r.assignment,
          mode: r.mode,
          started: rep.started,
          finished: rep.finished,
        }
      })
  }

  /** Demo history: a run that finished in the past with a chosen outcome. Bypasses the concurrency rule. */
  seedFinishedRun(args: {
    instanceUrl: string
    username: string
    request_key: string
    assignment: Assignment
    mode: RunMode
    createdAt: number
    outcome: "pass" | "fail"
  }): string {
    const seed = `${args.instanceUrl}|${args.request_key}`
    const attempt = this.priorAttempts(args.username, args.instanceUrl, args.assignment) + 1
    const run: SimRun = {
      run_id: runId(createSeededRng(`${seed}|id|seed`)),
      request_key: args.request_key,
      user: args.username,
      instance: args.instanceUrl,
      assignment: args.assignment,
      mode: args.mode,
      createdAt: args.createdAt,
      plan: planRun(args.assignment, args.mode, seed, attempt, args.outcome),
    }
    this.save(run)
    return run.run_id
  }

  /** Synchronous read for derived views (scorecards). */
  reportSync(runId: string): RunReport | undefined {
    const run = this.runs()[runId]
    return run ? reportAt(run, this.now()) : undefined
  }
}
