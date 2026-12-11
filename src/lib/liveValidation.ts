/**
 * Live validation: the instance's Training Validation API, reached through
 * the Workbench's own server-side proxy at /sn-api (vite.config.ts adds the
 * credentials there; the browser never holds them).
 *
 * The guide says to keep run ids and save reports: the instance lists only
 * its 20 most recent runs. So every live report is saved in browser storage.
 * A full report is heavy (an "all" run carries about 150 checks), so only the
 * most recent few are kept whole; every run keeps a digest, which is all that
 * scoring and the dashboards need. The run page fetches a dropped report again.
 */
import { KEYS, read, write } from "./storage"
import { apiErrorFrom, isRunId, normalizeAccepted, normalizeReport, normalizeSummaries } from "@/domain/validation/live"
import { digest, thinReport, type RunDigest } from "@/domain/validation/digest"
import {
  ValidationApiError,
  type Check,
  type RunAccepted,
  type RunReport,
  type RunSummary,
  type StartRunRequest,
  type ValidationClient,
} from "@/domain/validation/types"

export interface LiveConnection {
  instanceUrl: string
  username: string
}

/** The instance the server proxies to, or null when none is configured. */
export const LIVE: LiveConnection | null = typeof __SN_LIVE__ === "undefined" ? null : __SN_LIVE__

const FULL_REPORTS_KEPT = 8

/* ------------------------------------------------------------- storage -- */

/** A report as stored: criteria point at checks by id instead of repeating them. */
type StoredReport = Omit<RunReport, "assignments"> & {
  assignments: (Omit<RunReport["assignments"][number], "criteria"> & {
    criteria: (Omit<RunReport["assignments"][number]["criteria"][number], "checks"> & { check_ids: string[]; own_checks: Check[] })[]
  })[]
}

function pack(rep: RunReport): StoredReport {
  const top = new Set(rep.checks.map((c) => c.id))
  return {
    ...rep,
    assignments: rep.assignments.map((a) => ({
      ...a,
      criteria: a.criteria.map(({ checks, ...c }) => ({
        ...c,
        check_ids: checks.filter((k) => top.has(k.id)).map((k) => k.id),
        own_checks: checks.filter((k) => !top.has(k.id)),
      })),
    })),
  }
}

function unpack(s: StoredReport): RunReport {
  const byId = new Map(s.checks.map((c) => [c.id, c]))
  return {
    ...s,
    assignments: s.assignments.map((a) => ({
      ...a,
      criteria: a.criteria.map(({ check_ids, own_checks, ...c }) => ({
        ...c,
        checks: [...check_ids.map((id) => byId.get(id)).filter((k): k is Check => !!k), ...own_checks],
      })),
    })),
  }
}

type FullStore = Record<string, { at: number; report: StoredReport }>

export function saveLiveReport(rep: RunReport): void {
  if (!rep.run_id) return
  write(KEYS.liveSummaries, { ...read<Record<string, RunDigest>>(KEYS.liveSummaries, {}), [rep.run_id]: digest(rep) })
  const full: FullStore = { ...read<FullStore>(KEYS.liveReports, {}), [rep.run_id]: { at: Date.now(), report: pack(rep) } }
  const keep = Object.entries(full)
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, FULL_REPORTS_KEPT)
  write(KEYS.liveReports, Object.fromEntries(keep))
}

/** The full report when kept; otherwise one rebuilt from the run's digest (no evidence). */
export function liveReport(runId: string): RunReport | undefined {
  const full = read<FullStore>(KEYS.liveReports, {})[runId]
  if (full) return unpack(full.report)
  const d = read<Record<string, RunDigest>>(KEYS.liveSummaries, {})[runId]
  return d ? thinReport(d) : undefined
}

/** Only a report kept whole, with its evidence. */
export function liveFullReport(runId: string): RunReport | undefined {
  const full = read<FullStore>(KEYS.liveReports, {})[runId]
  return full ? unpack(full.report) : undefined
}

export function liveDigest(runId: string): RunDigest | undefined {
  return read<Record<string, RunDigest>>(KEYS.liveSummaries, {})[runId]
}

/* -------------------------------------------------------------- client -- */

export type PingResult =
  | { ok: true; ms: number; runs: RunSummary[] }
  | { ok: false; ms: number; error: unknown }

export class LiveValidationClient implements ValidationClient {
  readonly simulated = false
  /** The guide: poll about every five seconds. */
  readonly pollMs = 5000
  readonly connection: LiveConnection
  private readonly base: string

  constructor(connection: LiveConnection, base = "/sn-api") {
    this.connection = connection
    this.base = base
  }

  private async call(path: string, body?: unknown): Promise<unknown> {
    let res: Response
    try {
      res = await fetch(this.base + path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          Accept: "application/json",
          "X-Workbench": "1",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(45_000),
      })
    } catch (e) {
      // Not reachable (offline, proxy down, timed out): `describeError` reads this as a connection problem.
      throw new Error(`Could not reach the validation service: ${e instanceof Error ? e.message : String(e)}`)
    }
    const text = await res.text()
    let json: unknown = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = null
    }
    if (!res.ok) throw apiErrorFrom(res.status, json)
    if (json === null) throw new ValidationApiError(500, "BAD_RESPONSE", "The instance answered with something other than JSON.")
    return json
  }

  /**
   * The proxy holds the API account, so the instance argument is ignored. The
   * username goes along as `candidate`: the ServiceNow user whose own records
   * the week 1 ITSM labs grade (the API's other assessments ignore it).
   */
  async startRun(_instanceUrl: string, username: string, req: StartRunRequest): Promise<RunAccepted> {
    return normalizeAccepted(await this.call("/runs", { ...req, candidate: username }))
  }

  async getRun(_instanceUrl: string, runId: string): Promise<RunReport> {
    if (!isRunId(runId)) throw new ValidationApiError(404, "BAD_RUN_ID", "That is not a ServiceNow run id (32 hexadecimal characters).")
    const rep = normalizeReport(await this.call(`/runs/${runId}`), this.connection.instanceUrl)
    saveLiveReport(rep)
    return rep
  }

  async listRuns(): Promise<RunSummary[]> {
    return normalizeSummaries(await this.call("/runs"))
  }

  /** Is the instance reachable with the configured account? Lists its recent runs and times the round trip. */
  async ping(): Promise<PingResult> {
    const t = performance.now()
    try {
      const runs = await this.listRuns()
      return { ok: true, ms: Math.round(performance.now() - t), runs }
    } catch (error) {
      return { ok: false, ms: Math.round(performance.now() - t), error }
    }
  }
}
