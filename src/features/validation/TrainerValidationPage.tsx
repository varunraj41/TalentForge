import * as React from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { ArrowRight, CheckCircle2, CircleDashed, ExternalLink as ExternalIcon, Loader2, Radio, RefreshCw, Unplug, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { EmptyNote, NativeSelect, Page, PageHeader, Panel, PanelTitle, RunStateBadge, Stat } from "@/components/wb"
import { cn } from "@/lib/utils"
import { fmtAgo, fmtDateTime } from "@/lib/format"
import { useNow, useStoreVersion } from "@/hooks/use-store"
import { describeError } from "@/domain/validation/outcome"
import { isRunId } from "@/domain/validation/live"
import { STATE_MEANING } from "@/domain/validation/outcome"
import { isTerminal, ValidationApiError } from "@/domain/validation/types"
import type { LabStatus } from "@/domain/scoring"
import { findLab } from "@/domain/content"
import type { PingResult } from "@/lib/liveValidation"
import {
  cohortsForTrainer,
  digestFor,
  getCohorts,
  getCurriculum,
  getSession,
  getTrainee,
  labRuns,
  liveConnection,
  liveValidation,
  scorecardFor,
  traineesOf,
} from "@/lib/workbench"
import { RankedBars } from "./charts"
import { RunTable } from "./MyValidationPage"
import { CohortTabs } from "@/components/SectionTabs"

const DAY = 86_400_000

/** Validation across a cohort, and the health of the live connection. For trainers and admins. */
export function TrainerValidationPage() {
  useStoreVersion()
  const now = useNow(30_000)
  const [params, setParams] = useSearchParams()
  const session = getSession()
  const cohorts = session?.role === "trainer" ? cohortsForTrainer(session.name) : getCohorts()
  const started = cohorts.filter((c) => Date.parse(`${c.startDate}T00:00:00`) <= now)
  const cohort = cohorts.find((c) => c.id === params.get("cohort")) ?? started[started.length - 1] ?? cohorts[0]
  const curriculum = getCurriculum()
  const apiLabs = curriculum.weeks.flatMap((w) => w.labs.filter((l) => l.validation.type === "api").map((lab) => ({ lab, week: w })))
  if (!cohort) return null

  const trainees = traineesOf(cohort.id)
  const ids = new Set(trainees.map((t) => t.id))
  const cards = trainees.map((t) => scorecardFor(t.id, now)).filter((x) => x !== null)
  const rows = labRuns()
    .filter((r) => ids.has(r.traineeId))
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((rec) => ({ rec, d: digestFor(rec.runId), lab: findLab(curriculum, rec.labId)?.lab, trainee: getTrainee(rec.traineeId)?.name ?? rec.traineeId }))
  const week = rows.filter((r) => r.rec.createdAt >= now - 7 * DAY)
  const counted = rows.filter((r) => r.d && STATE_MEANING[r.d.state].countsAsAttempt)
  const passRate = counted.length ? Math.round((counted.filter((r) => r.d!.state === "passed").length / counted.length) * 100) : null
  const running = rows.filter((r) => r.d && !isTerminal(r.d.state))
  const openLabs = apiLabs.filter(({ week: w }) => cards[0]?.weeks.find((x) => x.week.id === w.id)?.open)
  const passedCells = cards.reduce((n, c) => n + openLabs.filter(({ lab }) => c.evidence.labs[lab.id]?.status === "passed").length, 0)

  // Skill gaps: criteria failed in each trainee's latest counted run of each lab.
  const latestPer = new Map<string, (typeof rows)[number]>()
  for (const r of rows) {
    if (!r.d || !STATE_MEANING[r.d.state].countsAsAttempt) continue
    const k = `${r.rec.traineeId}|${r.rec.labId}`
    if (!latestPer.has(k)) latestPer.set(k, r)
  }
  const gaps = new Map<string, { label: string; sub: string; trainees: Set<string> }>()
  for (const r of latestPer.values()) {
    for (const f of r.d!.failing) {
      const k = `${f.assignment}|${f.id}`
      const g = gaps.get(k) ?? { label: f.requirement, sub: `${f.id} · ${f.assignment} · ${f.dimension}`, trainees: new Set<string>() }
      g.trainees.add(r.rec.traineeId)
      gaps.set(k, g)
    }
  }
  const topGaps = [...gaps.entries()]
    .map(([key, g]) => ({ key, label: g.label, sub: g.sub, value: g.trainees.size, detail: [...g.trainees].map((t) => getTrainee(t)?.name).join(", ") }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8)

  return (
    <Page>
      <PageHeader
        eyebrow={cohort.name}
        title="Validation"
        description="Every validated lab across the cohort: what passed, what keeps failing, and runs in progress. Open any run for its criteria and evidence."
        actions={
          <NativeSelect aria-label="Cohort" value={cohort.id} onChange={(e) => setParams({ cohort: e.target.value }, { replace: true })} className="w-56">
            {cohorts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        }
      />
      <CohortTabs />

      <ConnectionPanel />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Runs, last 7 days" value={week.length} hint={`${rows.length} in total`} className="bg-card ring-1 ring-foreground/10" />
        <Stat label="Pass rate" value={passRate === null ? "—" : `${passRate}%`} hint={`of ${counted.length} counted runs`} className="bg-card ring-1 ring-foreground/10" />
        <Stat label="Running now" value={running.length} className="bg-card ring-1 ring-foreground/10" />
        <Stat
          label="Labs passed"
          value={`${passedCells}/${openLabs.length * cards.length}`}
          hint="validated labs open so far, all trainees"
          className="bg-card ring-1 ring-foreground/10"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel>
          <PanelTitle hint="Each trainee's standing per validated lab: best passing score, or the latest attempt.">By trainee</PanelTitle>
          {cards.length === 0 ? (
            <EmptyNote>No trainees in this cohort yet.</EmptyNote>
          ) : (
            <div className="-mx-2 overflow-x-auto">
              <table className="w-full min-w-160 text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-2 py-1.5 font-medium">Trainee</th>
                    {apiLabs.map(({ lab, week: w }) => (
                      <th key={lab.id} className="px-1 py-1.5 text-center font-medium" title={lab.title}>
                        W{w.number}
                        <span className="block font-normal">{lab.validation.type === "api" ? lab.validation.assignment : ""}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {cards.map((c) => (
                    <tr key={c.profile.id}>
                      <td className="px-2 py-1.5">
                        <Link to={`/trainer/trainees/${c.profile.id}`} className="hover:underline">
                          {c.profile.name}
                        </Link>
                      </td>
                      {apiLabs.map(({ lab, week: w }) => {
                        const o = c.evidence.labs[lab.id]
                        const open = c.weeks.find((x) => x.week.id === w.id)?.open
                        return (
                          <td key={lab.id} className="px-1 py-1.5 text-center">
                            <Cell status={o?.status ?? "not_started"} score={o?.score ?? null} open={!!open} runId={o?.latestRunId ?? null} title={`${c.profile.name} · ${lab.title}`} />
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <li className="flex items-center gap-1">
              <CheckCircle2 className="size-3.5 text-success" /> Passed (score)
            </li>
            <li className="flex items-center gap-1">
              <XCircle className="size-3.5 text-danger" /> Not yet (latest score)
            </li>
            <li className="flex items-center gap-1">
              <Loader2 className="size-3.5 text-primary" /> Running
            </li>
            <li className="flex items-center gap-1">
              <CircleDashed className="size-3.5" /> Not started
            </li>
          </ul>
        </Panel>

        <Panel>
          <PanelTitle hint="Criteria failed in trainees' latest counted run of each lab. Teach these first.">What keeps failing</PanelTitle>
          {topGaps.length === 0 ? (
            <EmptyNote>No failed criteria in the latest runs.</EmptyNote>
          ) : (
            <RankedBars items={topGaps} unit={(n) => `${n} ${n === 1 ? "trainee" : "trainees"}`} />
          )}
        </Panel>
      </div>

      <Panel>
        <PanelTitle hint="Newest first, across the cohort">Recent runs</PanelTitle>
        {rows.length === 0 ? <EmptyNote>No validation runs in this cohort yet.</EmptyNote> : <RunTable rows={rows.slice(0, 15)} now={now} showTrainee />}
      </Panel>

      {liveValidation && <InstanceRuns now={now} />}
    </Page>
  )
}

function Cell({ status, score, open, runId, title }: { status: LabStatus; score: number | null; open: boolean; runId: string | null; title: string }) {
  if (!open) return <span className="text-xs text-muted-foreground/50" title={`${title}: not open yet`}>·</span>
  const body =
    status === "passed" ? (
      <span className="inline-flex items-center gap-1">
        <CheckCircle2 className="size-3.5 text-success" aria-label="Passed" />
        <span className="num text-xs">{score ?? ""}</span>
      </span>
    ) : status === "running" ? (
      <Loader2 className="mx-auto size-3.5 animate-spin text-primary" aria-label="Running" />
    ) : status === "failed" ? (
      <span className="inline-flex items-center gap-1">
        <XCircle className="size-3.5 text-danger" aria-label="Not yet passed" />
        <span className="num text-xs text-muted-foreground">{score ?? ""}</span>
      </span>
    ) : (
      <CircleDashed className="mx-auto size-3.5 text-muted-foreground" aria-label="Not started" />
    )
  return runId ? (
    <Link to={`/validation/runs/${runId}`} title={title} className="inline-flex rounded px-1 py-0.5 hover:bg-muted">
      {body}
    </Link>
  ) : (
    <span title={title}>{body}</span>
  )
}

/* ------------------------------------------------------------ connection -- */

function ConnectionPanel() {
  const live = liveConnection()
  const [ping, setPing] = React.useState<PingResult | null>(null)
  // Checked once on open, and again on demand: each press bumps `round`.
  const [round, setRound] = React.useState(0)
  const [checking, setChecking] = React.useState(!!liveValidation)
  const [checkedAt, setCheckedAt] = React.useState<number | null>(null)

  React.useEffect(() => {
    if (!liveValidation) return
    let current = true
    void liveValidation.ping().then((r) => {
      if (!current) return
      setPing(r)
      setCheckedAt(Date.now())
      setChecking(false)
    })
    return () => {
      current = false
    }
  }, [round])

  const check = () => {
    setChecking(true)
    setRound((n) => n + 1)
  }

  if (!live) {
    return (
      <Panel className="border border-dashed bg-transparent ring-0">
        <PanelTitle>
          <span className="inline-flex items-center gap-2">
            <Unplug className="size-4 text-muted-foreground" /> No live connection: runs are simulated
          </span>
        </PanelTitle>
        <p className="text-sm text-muted-foreground">
          To validate on a real instance, put its address and API account in <code className="num">.env.local</code> (SN_INSTANCE_URL,
          SN_USERNAME, SN_PASSWORD) and restart <code className="num">npm run dev</code>. The dev server holds the credentials; the
          browser never sees them.
        </p>
      </Panel>
    )
  }

  const err = ping && !ping.ok ? ping.error : null
  const meaning = err ? describeError(err) : null
  return (
    <Panel>
      <PanelTitle
        hint="The Training Validation API on the connected instance, through TalentForge's server-side proxy"
        action={
          <div className="flex gap-2">
            <Button asChild size="sm" variant="outline">
              <a href={`${live.instanceUrl}/sp?id=training_validation`} target="_blank" rel="noopener noreferrer">
                Instance dashboard <ExternalIcon className="size-3.5" />
              </a>
            </Button>
            <Button size="sm" variant="outline" onClick={check} disabled={checking}>
              <RefreshCw className={cn("size-3.5", checking && "animate-spin")} /> Check
            </Button>
          </div>
        }
      >
        Live connection
      </PanelTitle>
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="flex items-center gap-2.5 sm:col-span-2">
          {checking && !ping ? (
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          ) : ping?.ok ? (
            <Radio className="size-5 text-success" aria-hidden />
          ) : (
            <XCircle className="size-5 text-danger" aria-hidden />
          )}
          <div className="min-w-0">
            <div className="text-sm font-medium">
              {checking && !ping ? "Checking…" : ping?.ok ? "Connected" : "Not reachable"}{" "}
              <span className="num font-normal text-muted-foreground">{live.instanceUrl.replace("https://", "")}</span>
            </div>
            <div className="text-xs text-muted-foreground">
              {meaning
                ? `${meaning.message}${err instanceof ValidationApiError ? ` (HTTP ${err.status}${err.detail ? `: ${err.detail}` : ""})` : ""}`
                : `Basic auth as ${live.username} · checked ${checkedAt ? fmtDateTime(checkedAt) : "…"}`}
            </div>
          </div>
        </div>
        <Stat label="Response time" value={ping ? `${(ping.ms / 1000).toFixed(1)} s` : "—"} hint="to list the recent runs, about 2 MB" />
        <Stat label="Runs on the instance" value={ping?.ok ? ping.runs.length : "—"} hint="the API keeps the 20 most recent" />
      </div>
    </Panel>
  )
}

function InstanceRuns({ now }: { now: number }) {
  const navigate = useNavigate()
  const [runs, setRuns] = React.useState<Awaited<ReturnType<NonNullable<typeof liveValidation>["listRuns"]>> | null>(null)
  const [error, setError] = React.useState("")
  const [loading, setLoading] = React.useState(false)
  const [id, setId] = React.useState("")
  const known = new Map(labRuns().map((r) => [r.runId, r]))

  const load = async () => {
    if (!liveValidation) return
    setLoading(true)
    setError("")
    try {
      setRuns(await liveValidation.listRuns())
    } catch (e) {
      setError(describeError(e).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <Panel>
      <PanelTitle
        hint="Every recent run on the connected instance, including runs started outside TalentForge (for example from its own dashboard)."
        action={
          <Button size="sm" variant="outline" onClick={load} disabled={loading}>
            {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} {runs ? "Refresh" : "Load runs"}
          </Button>
        }
      >
        On the instance
      </PanelTitle>
      <form
        className="mb-3 flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const v = id.trim().replace(/^.*run_id=/, "")
          if (isRunId(v)) navigate(`/validation/runs/${v}`)
          else setError("Paste a run id (32 characters) or the run's review-page link.")
        }}
      >
        <Input
          aria-label="Run id or review link"
          placeholder="Open a run: paste its id or review-page link"
          value={id}
          onChange={(e) => {
            setId(e.target.value)
            setError("")
          }}
          className="max-w-md flex-1"
        />
        <Button type="submit" size="sm">
          Open run
        </Button>
      </form>
      {error && <p className="mb-3 text-xs text-danger">{error}</p>}
      {!runs ? (
        <EmptyNote>Load the instance's recent runs to see and open them here.</EmptyNote>
      ) : runs.length === 0 ? (
        <EmptyNote>The instance has no runs yet.</EmptyNote>
      ) : (
        <div className="-mx-2 overflow-x-auto">
          <table className="w-full min-w-176 text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="px-2 py-1.5 font-medium">Run</th>
                <th className="px-2 py-1.5 font-medium">Started</th>
                <th className="px-2 py-1.5 font-medium">Assessment</th>
                <th className="px-2 py-1.5 font-medium">Outcome</th>
                <th className="px-2 py-1.5 text-right font-medium">Functional</th>
                <th className="px-2 py-1.5 text-right font-medium">Quality</th>
                <th className="px-2 py-1.5 font-medium">In TalentForge</th>
                <th className="px-2 py-1.5" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {runs.map((r) => {
                const rec = known.get(r.run_id)
                return (
                  <tr key={r.run_id} className="hover:bg-muted/40">
                    <td className="num px-2 py-2 text-xs" title={r.run_id}>
                      {r.run_id.slice(0, 8)}…
                    </td>
                    <td className="px-2 py-2 text-xs text-muted-foreground" title={r.started ? fmtDateTime(Date.parse(r.started)) : ""}>
                      {r.started ? fmtAgo(Date.parse(r.started), now) : "—"}
                    </td>
                    <td className="px-2 py-2 text-xs">
                      {r.assignment} · {r.mode}
                    </td>
                    <td className="px-2 py-2">
                      <RunStateBadge state={r.state} />
                    </td>
                    <td className="num px-2 py-2 text-right">{r.functional_score ?? "—"}</td>
                    <td className="num px-2 py-2 text-right">{r.quality_score ?? "—"}</td>
                    <td className="px-2 py-2 text-xs text-muted-foreground">{rec ? (getTrainee(rec.traineeId)?.name ?? rec.traineeId) : "—"}</td>
                    <td className="px-2 py-2 text-right">
                      <Button asChild size="sm" variant="ghost">
                        <Link to={`/validation/runs/${r.run_id}`} aria-label={`Open run ${r.run_id}`}>
                          Open <ArrowRight className="size-3.5" />
                        </Link>
                      </Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  )
}
