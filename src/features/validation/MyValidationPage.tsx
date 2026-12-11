import { Link, useNavigate } from "react-router-dom"
import { ArrowRight, CheckCircle2, FlaskConical, Radio, Server, ShieldCheck, Wrench } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { EmptyNote, LabStatusBadge, Page, PageHeader, Panel, PanelTitle, RunStateBadge, Stat } from "@/components/wb"
import { cn } from "@/lib/utils"
import { fmtAgo, fmtDateTime, fmtDuration } from "@/lib/format"
import { isTerminal } from "@/domain/validation/types"
import { STATE_MEANING } from "@/domain/validation/outcome"
import { runSeconds, type RunDigest } from "@/domain/validation/digest"
import type { Lab } from "@/domain/types"
import type { LabRunRecord } from "@/domain/records"
import { digestFor, isConnectedInstance, labRuns, liveConnection } from "@/lib/workbench"
import { useMe } from "@/features/trainee/useMe"
import { CheckOutcomeBar, ScoreTrend, type TrendPoint } from "./charts"
import { ProgressTabs } from "@/components/SectionTabs"

interface Row {
  rec: LabRunRecord
  d: RunDigest | undefined
  lab: Lab | undefined
}

/** A trainee's validations: where each assessment stands, how scores moved, and every run. */
export function MyValidationPage() {
  const { sc, now } = useMe()
  const navigate = useNavigate()
  if (!sc) return null
  const { profile } = sc
  const labs = sc.weeks.flatMap((w) => w.week.labs.filter((l) => l.validation.type === "api").map((lab) => ({ lab, week: w.week, open: w.open })))
  const labById = new Map(labs.map((x) => [x.lab.id, x.lab]))
  const rows: Row[] = labRuns(profile.id)
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((rec) => ({ rec, d: digestFor(rec.runId), lab: labById.get(rec.labId) }))
  const finished = rows.filter((r) => r.d && isTerminal(r.d.state))
  const counted = finished.filter((r) => STATE_MEANING[r.d!.state].countsAsAttempt)
  const latest = finished[finished.length - 1]
  const passedLabs = labs.filter((x) => sc.evidence.labs[x.lab.id]?.status === "passed").length
  const live = liveConnection()
  const connected = isConnectedInstance(profile.instanceUrl)

  const trend: TrendPoint[] = finished.map((r, i) => ({
    key: r.rec.runId,
    label: `Run ${i + 1}`,
    detail: `${r.lab?.title ?? r.rec.labId} · ${fmtDateTime(r.rec.createdAt)} · ${STATE_MEANING[r.d!.state].label}`,
    functional: r.d!.functional_score,
    quality: r.d!.quality_score,
  }))

  const steps = [
    { icon: Server, title: "Register your instance", text: "Your own developer instance, on the dashboard.", done: !!profile.instanceUrl || rows.length > 0 },
    { icon: Wrench, title: "Build the lab there", text: "Follow the brief and tick off the tasks.", done: rows.length > 0 },
    { icon: FlaskConical, title: "Ask for validation", text: "Your trainer runs the checks on your instance: scripts, then native ATF.", done: rows.length > 0 },
    { icon: ShieldCheck, title: "Read the report", text: "Two scores, every criterion, expected against actual.", done: finished.length > 0 },
    { icon: CheckCircle2, title: "Pass: lab complete", text: "Your best passing run counts on your scorecard.", done: passedLabs > 0 },
  ]
  const current = steps.findIndex((s) => !s.done)

  return (
    <Page>
      <PageHeader
        eyebrow={sc.cohort.name}
        title="My validations"
        description="Every lab marked “Validation” is checked on your own instance by the Training Validation API. This is everything it has found so far."
        actions={
          <Badge variant="outline" className="gap-1.5">
            {connected ? (
              <>
                <Radio className="size-3 text-success" /> Live · {live?.instanceUrl.replace("https://", "")}
              </>
            ) : (
              "Simulated runs"
            )}
          </Badge>
        }
      />
      <ProgressTabs />

      <ol className="grid gap-2 sm:grid-cols-5" aria-label="How validation works">
        {steps.map((s, i) => (
          <li
            key={s.title}
            aria-current={i === current ? "step" : undefined}
            className={cn("flex gap-2.5 rounded-xl bg-card p-3 ring-1 ring-foreground/10", i === current && "ring-2 ring-primary")}
          >
            <span
              className={cn(
                "grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold",
                s.done ? "bg-success-soft text-success" : i === current ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
              )}
            >
              {s.done ? <CheckCircle2 className="size-4" aria-label="Done" /> : i + 1}
            </span>
            <span className="min-w-0">
              <span className="block text-sm leading-tight font-medium">{s.title}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{s.text}</span>
            </span>
          </li>
        ))}
      </ol>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Labs passed" value={`${passedLabs}/${labs.length}`} hint="validated labs" className="bg-card ring-1 ring-foreground/10" />
        <Stat
          label="Runs"
          value={rows.length}
          hint={`${counted.filter((r) => r.d!.state === "passed").length} passed of ${counted.length} counted`}
          className="bg-card ring-1 ring-foreground/10"
        />
        <Stat
          label="Latest functional"
          value={latest?.d?.functional_score ?? "—"}
          hint={latest ? latest.lab?.title : "no finished run yet"}
          className="bg-card ring-1 ring-foreground/10"
        />
        <Stat label="Latest quality" value={latest?.d?.quality_score ?? "—"} hint="independent of functional" className="bg-card ring-1 ring-foreground/10" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel>
          <PanelTitle hint="Every finished run, oldest to newest. Select a point to open that run.">Scores over time</PanelTitle>
          {trend.length === 0 ? (
            <EmptyNote>Your scores appear here after your first validation finishes.</EmptyNote>
          ) : (
            <ScoreTrend points={trend} onPick={(id) => navigate(`/validation/runs/${id}`)} />
          )}
        </Panel>
        <Panel>
          <PanelTitle
            hint={latest ? `${latest.lab?.title ?? latest.rec.labId} · ${fmtAgo(latest.rec.createdAt, now)}` : undefined}
            action={
              latest && (
                <Button asChild size="sm" variant="ghost">
                  <Link to={`/validation/runs/${latest.rec.runId}`}>
                    Open <ArrowRight className="size-3.5" />
                  </Link>
                </Button>
              )
            }
          >
            Latest run
          </PanelTitle>
          {!latest?.d ? (
            <EmptyNote>No finished run yet.</EmptyNote>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <RunStateBadge state={latest.d.state} />
                <span className="text-xs text-muted-foreground">{latest.d.message}</span>
              </div>
              <CheckOutcomeBar counts={latest.d.checks} />
              {latest.d.failing.length > 0 && (
                <div>
                  <h3 className="mb-1 text-xs font-semibold text-muted-foreground">To fix</h3>
                  <ul className="space-y-1 text-sm">
                    {latest.d.failing.slice(0, 5).map((f) => (
                      <li key={`${f.assignment}-${f.id}`} className="flex gap-2">
                        <span className="num shrink-0 text-xs text-muted-foreground">{f.id}</span>
                        <span>{f.requirement}</span>
                      </li>
                    ))}
                    {latest.d.failing.length > 5 && <li className="text-xs text-muted-foreground">and {latest.d.failing.length - 5} more</li>}
                  </ul>
                </div>
              )}
            </div>
          )}
        </Panel>
      </div>

      <Panel>
        <PanelTitle hint="Best passing run counts; error and incomplete runs never count against you.">Assessments</PanelTitle>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {labs.map(({ lab, week, open }) => {
            const o = sc.evidence.labs[lab.id]
            if (lab.validation.type !== "api") return null
            return (
              <Link
                key={lab.id}
                to={open ? `/labs/${lab.id}` : `/weeks/${week.id}`}
                className={cn("block space-y-2 rounded-lg p-3 ring-1 ring-foreground/10 transition-colors hover:bg-muted/50", !open && "opacity-60")}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm leading-tight font-medium">{lab.title}</span>
                  <LabStatusBadge status={o.status} />
                </div>
                <div className="text-xs text-muted-foreground">
                  Week {week.number} · {lab.validation.assignment} · {lab.validation.mode}
                </div>
                <div className="grid grid-cols-3 gap-1 text-xs">
                  <span>
                    <span className="block text-muted-foreground">Functional</span>
                    <span className="num font-semibold">{o.functional ?? "—"}</span>
                  </span>
                  <span>
                    <span className="block text-muted-foreground">Quality</span>
                    <span className="num font-semibold">{o.quality ?? "—"}</span>
                  </span>
                  <span>
                    <span className="block text-muted-foreground">Runs</span>
                    <span className="num font-semibold">{o.runs}</span>
                  </span>
                </div>
              </Link>
            )
          })}
        </div>
      </Panel>

      <Panel>
        <PanelTitle hint="Newest first. The same numbers as the chart above.">Run history</PanelTitle>
        {rows.length === 0 ? (
          <EmptyNote>No runs yet. Open a lab, build it on your instance, then select “Ask for validation”. Your trainer runs it.</EmptyNote>
        ) : (
          <RunTable rows={[...rows].reverse()} now={now} />
        )}
      </Panel>
    </Page>
  )
}

export function RunTable({ rows, now, showTrainee }: { rows: (Row & { trainee?: string })[]; now: number; showTrainee?: boolean }) {
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full min-w-184 text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr className="border-b">
            {showTrainee && <th className="px-2 py-1.5 font-medium">Trainee</th>}
            <th className="px-2 py-1.5 font-medium">Lab</th>
            <th className="px-2 py-1.5 font-medium">Started</th>
            <th className="px-2 py-1.5 font-medium">Took</th>
            <th className="px-2 py-1.5 font-medium">Outcome</th>
            <th className="px-2 py-1.5 text-right font-medium">Functional</th>
            <th className="px-2 py-1.5 text-right font-medium">Quality</th>
            <th className="px-2 py-1.5 text-right font-medium">Checks passed</th>
            <th className="px-2 py-1.5" />
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map(({ rec, d, lab, trainee }) => (
            <tr key={rec.runId} className="hover:bg-muted/40">
              {showTrainee && <td className="px-2 py-2">{trainee}</td>}
              <td className="px-2 py-2">
                <div className="flex items-center gap-1.5">
                  <span className="truncate">{lab?.title ?? rec.labId}</span>
                  {rec.source === "live" && <Radio className="size-3 shrink-0 text-success" aria-label="Live run" />}
                </div>
                <div className="text-xs text-muted-foreground">
                  Attempt {rec.attempt} · {rec.assignment} · {rec.mode}
                </div>
              </td>
              <td className="px-2 py-2 text-xs text-muted-foreground" title={fmtDateTime(rec.createdAt)}>
                {fmtAgo(rec.createdAt, now)}
              </td>
              <td className="num px-2 py-2 text-xs">{d ? fmtDuration(runSeconds(d)) : "—"}</td>
              <td className="px-2 py-2">{d ? <RunStateBadge state={d.state} /> : <span className="text-xs text-muted-foreground">unknown</span>}</td>
              <td className="num px-2 py-2 text-right">{d?.functional_score ?? "—"}</td>
              <td className="num px-2 py-2 text-right">{d?.quality_score ?? "—"}</td>
              <td className="num px-2 py-2 text-right text-xs">{d && d.checks.total ? `${d.checks.passed}/${d.checks.total}` : "—"}</td>
              <td className="px-2 py-2 text-right">
                <Button asChild size="sm" variant="ghost">
                  <Link to={`/validation/runs/${rec.runId}`} aria-label={`Open run ${rec.attempt} of ${lab?.title ?? rec.labId}`}>
                    Open <ArrowRight className="size-3.5" />
                  </Link>
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
