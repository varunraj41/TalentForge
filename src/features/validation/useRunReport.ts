import * as React from "react"
import { notify } from "@/lib/storage"
import { describeError, type ErrorMeaning } from "@/domain/validation/outcome"
import { isTerminal, type RunReport } from "@/domain/validation/types"
import { clientForRun, reportFor, type RunSource } from "@/lib/workbench"

export interface RunView {
  report: RunReport | null
  /** The last poll failed; the report shown is the last one received. */
  error: ErrorMeaning | null
  /** A live run, but this build has no live connection: only the saved report can be shown. */
  offline: boolean
}

/**
 * One run's report, kept fresh: shows the saved report at once, fetches the
 * current one, and polls while the run is active (the guide: about every five
 * seconds; a failed poll backs off and resumes on the same run id).
 */
export function useRunReport(runId: string | undefined, source: RunSource | undefined, instanceUrl = ""): RunView {
  const [state, setState] = React.useState<{ runId: string; report: RunReport | null; error: ErrorMeaning | null } | null>(null)
  const client = runId ? clientForRun({ source }) : null

  React.useEffect(() => {
    if (!runId || !client) return
    let cancelled = false
    let timer = 0
    let wasActive = false
    const tick = async () => {
      try {
        const rep = await client.getRun(instanceUrl, runId)
        if (cancelled) return
        setState({ runId, report: rep, error: null })
        if (isTerminal(rep.state)) {
          if (wasActive) notify() // a run just finished: refresh scorecards everywhere
          return
        }
        wasActive = true
        timer = window.setTimeout(tick, client.pollMs)
      } catch (e) {
        if (cancelled) return
        setState((prev) => ({ runId, report: prev?.runId === runId ? prev.report : null, error: describeError(e) }))
        timer = window.setTimeout(tick, client.pollMs * 2)
      }
    }
    void tick()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [runId, client, instanceUrl])

  const current = state && state.runId === runId ? state : null
  return {
    report: current?.report ?? (runId ? (reportFor(runId) ?? null) : null),
    error: current?.error ?? null,
    offline: !!runId && !client,
  }
}
