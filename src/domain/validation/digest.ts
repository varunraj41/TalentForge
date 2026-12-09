/**
 * A run in a few numbers: what dashboards list and chart, and what scoring
 * needs once a heavy report is no longer kept whole. The same digest is made
 * from a simulated run and a live one.
 *
 * Pure.
 */
import type { Assignment, RunMode } from "@/domain/types"
import type { RunReport, RunState } from "./types"

export interface RunDigest {
  run_id: string
  state: RunState
  assignment: Assignment
  mode: RunMode
  message: string
  /** UTC ISO; finished is empty while active. */
  started: string
  finished: string
  functional_score: number | null
  quality_score: number | null
  checks: { passed: number; failed: number; unevaluated: number; total: number }
  criteria: { passed: number; failed: number; open: number; total: number }
  /** The failed criteria, enough to list skill gaps. */
  failing: { id: string; requirement: string; dimension: "functional" | "quality"; assignment: string }[]
  /** Per assessment, for "all" runs. */
  assignments: { id: string; name: string; functional_score: number | null; quality_score: number | null }[]
  portal_url: string
}

export function checkCounts(rep: Pick<RunReport, "checks">): RunDigest["checks"] {
  const out = { passed: 0, failed: 0, unevaluated: 0, total: rep.checks.length }
  for (const c of rep.checks) out[c.status]++
  return out
}

/** Seconds from start to finish; null while active or when either time is missing. */
export function runSeconds(rep: Pick<RunReport, "started" | "finished">): number | null {
  const a = Date.parse(rep.started)
  const b = Date.parse(rep.finished)
  return Number.isNaN(a) || Number.isNaN(b) || b < a ? null : Math.round((b - a) / 1000)
}

export function digest(rep: RunReport): RunDigest {
  const criteria = rep.assignments.flatMap((a) => a.criteria.map((c) => ({ c, assignment: a.id as string })))
  return {
    run_id: rep.run_id,
    state: rep.state,
    assignment: rep.assignment,
    mode: rep.mode,
    message: rep.message,
    started: rep.started,
    finished: rep.finished,
    functional_score: rep.functional_score,
    quality_score: rep.quality_score,
    checks: checkCounts(rep),
    criteria: {
      passed: criteria.filter((x) => x.c.status === "passed").length,
      failed: criteria.filter((x) => x.c.status === "failed").length,
      open: criteria.filter((x) => x.c.status !== "passed" && x.c.status !== "failed").length,
      total: criteria.length,
    },
    failing: criteria
      .filter((x) => x.c.status === "failed")
      .map((x) => ({ id: x.c.id, requirement: x.c.requirement, dimension: x.c.dimension, assignment: x.assignment })),
    assignments: rep.assignments.map((a) => ({
      id: a.id,
      name: a.name ?? a.id,
      functional_score: a.functional_score,
      quality_score: a.quality_score,
    })),
    portal_url: rep.portal_url,
  }
}

/**
 * A report rebuilt from a digest: right for scoring (state, scores and failed
 * criteria), with no check evidence. Used when the full report was dropped
 * from storage; the run page fetches the full one again.
 */
export function thinReport(d: RunDigest): RunReport {
  return {
    run_id: d.run_id,
    state: d.state,
    message: d.message,
    assignment: d.assignment,
    mode: d.mode,
    functional_score: d.functional_score,
    quality_score: d.quality_score,
    progress: { pending: false, checks: d.checks.total, stages: [], assignments: {} },
    assignments: d.assignments.map((a) => ({
      id: a.id as RunReport["assignments"][number]["id"],
      name: a.name,
      functional_score: a.functional_score,
      quality_score: a.quality_score,
      brief: "",
      artifacts: [],
      criteria: d.failing
        .filter((f) => f.assignment === a.id)
        .map((f) => ({ id: f.id, requirement: f.requirement, dimension: f.dimension, points: 0, status: "failed" as const, missing_checks: [], checks: [] })),
    })),
    checks: [],
    atf: null,
    rubric_version: "",
    started: d.started,
    finished: d.finished,
    portal_url: d.portal_url,
    status_url: "",
  }
}
