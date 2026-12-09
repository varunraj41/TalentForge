import * as React from "react"
import { Navigate, useParams } from "react-router-dom"
import { AlertTriangle, CheckCircle2, Circle, ExternalLink as ExternalIcon, Loader2, MinusCircle, Radio, XCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { EmptyNote, Page, PageHeader, Panel, PanelTitle, RunStateBadge, ScoreBar } from "@/components/wb"
import { cn } from "@/lib/utils"
import { fmtDateTime, fmtDuration } from "@/lib/format"
import { useStoreVersion } from "@/hooks/use-store"
import { findLab } from "@/domain/content"
import { STATE_MEANING } from "@/domain/validation/outcome"
import { isRunId } from "@/domain/validation/live"
import { checkCounts, runSeconds } from "@/domain/validation/digest"
import { isTerminal, type RunReport, type StageProgress } from "@/domain/validation/types"
import { getCurriculum, getSession, getTrainee, labRuns, liveConnection, type RunSource } from "@/lib/workbench"
import { useRunReport } from "./useRunReport"
import { CheckOutcomeBar } from "./charts"
import { CriteriaExplorer } from "./reportBits"

/**
 * One validation run in full: outcome, the two independent scores, how the
 * checks came out, each assessment, and every criterion with its evidence.
 * Live runs refresh from the instance; active runs are polled.
 */
export function RunPage() {
  useStoreVersion()
  const { runId = "" } = useParams()
  const session = getSession()
  const rec = labRuns().find((r) => r.runId === runId)
  const staff = session?.role === "trainer" || session?.role === "admin"
  const live = liveConnection()
  // A run the Workbench did not start (e.g. from the instance's own dashboard) is opened by staff, live only.
  const source: RunSource | undefined = rec ? (rec.source ?? "simulated") : staff && live && isRunId(runId) ? "live" : undefined
  const { report, error, offline } = useRunReport(source ? runId : undefined, source, rec?.instanceUrl ?? live?.instanceUrl)
  const [focus, setFocus] = React.useState<string | null>(null)

  if (!session) return <Navigate to="/login" replace />
  if (!staff && (!rec || rec.traineeId !== session.userId)) return <Navigate to="/validation" replace />

  const back = staff ? { to: "/trainer/validation", label: "Validation" } : { to: "/validation", label: "My validations" }
  const lab = rec ? findLab(getCurriculum(), rec.labId)?.lab : undefined
  const trainee = rec ? getTrainee(rec.traineeId) : undefined

  if (!source) {
    return (
      <Page>
        <PageHeader back={back} title="Run not found" description="This run is not in the Workbench, and there is no live connection to look it up." />
      </Page>
    )
  }

  const eyebrow = [lab?.title ?? "Run on the instance", staff && trainee ? trainee.name : null, rec ? `attempt ${rec.attempt}` : null]
    .filter(Boolean)
    .join(" · ")

  return (
    <Page>
      <PageHeader
        back={back}
        eyebrow={eyebrow}
        title={report ? `${report.assignment === "all" ? "All five assessments" : (report.assignments[0]?.name ?? report.assignment)} · ${report.mode}` : "Validation run"}
        description={<span className="num">{runId}</span>}
        actions={
          <>
            <Badge variant="outline" className="gap-1">
              {source === "live" ? (
                <>
                  <Radio className="size-3 text-success" /> Live · {(rec?.instanceUrl ?? live?.instanceUrl ?? "").replace("https://", "")}
                </>
              ) : (
                "Simulated"
              )}
            </Badge>
            {report?.portal_url && (
              <Button asChild size="sm" variant="outline">
                <a href={report.portal_url} target="_blank" rel="noopener noreferrer">
                  Open in ServiceNow <ExternalIcon className="size-3.5" />
                </a>
              </Button>
            )}
          </>
        }
      />

      {error && (
        <p className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {error.message} {report ? "Showing the last report received." : ""}
        </p>
      )}
      {offline && <p className="text-xs text-muted-foreground">This build has no live connection, so this is the saved report.</p>}

      {!report ? (
        <Panel>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading the report…
          </p>
        </Panel>
      ) : (
        <RunBody report={report} focus={focus} setFocus={setFocus} />
      )}
    </Page>
  )
}

function RunBody({ report, focus, setFocus }: { report: RunReport; focus: string | null; setFocus: (f: string | null) => void }) {
  const done = isTerminal(report.state)
  const meaning = STATE_MEANING[report.state]
  const counts = checkCounts(report)
  const criteria = report.assignments.flatMap((a) => a.criteria)
  const thin = report.checks.length === 0 && criteria.every((c) => c.checks.length === 0)

  return (
    <>
      <Panel className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <RunStateBadge state={report.state} />
          <span className="text-sm font-medium">{report.message || meaning.label}</span>
        </div>
        {done ? (
          <p
            className={cn(
              "rounded-lg px-3 py-2.5 text-sm",
              meaning.tone === "success" && "bg-success-soft text-success",
              meaning.tone === "danger" && "bg-danger-soft text-danger",
              meaning.tone === "warning" && "bg-warning-soft text-warning",
              meaning.tone === "info" && "bg-muted",
            )}
          >
            {meaning.explanation}
          </p>
        ) : (
          <Stages stages={report.progress.stages} checks={report.progress.checks} />
        )}

        <div className="grid gap-4 md:grid-cols-[1fr_1fr_1.4fr]">
          <ScoreTile label="Functional" value={report.functional_score} hint="Does it do what the requirement says?" />
          <ScoreTile label="Quality" value={report.quality_score} hint="Independent; does not offset functional gaps" />
          <div className="space-y-2 rounded-lg bg-muted/50 p-3">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-muted-foreground">Checks</span>
              <span className="num text-xs text-muted-foreground">{counts.total || report.progress.checks} recorded</span>
            </div>
            <CheckOutcomeBar counts={counts} />
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-5">
          <Meta label="Started" value={report.started ? fmtDateTime(Date.parse(report.started)) : "—"} />
          <Meta label="Finished" value={report.finished ? fmtDateTime(Date.parse(report.finished)) : done ? "—" : "running"} />
          <Meta label="Took" value={fmtDuration(runSeconds(report))} />
          <Meta
            label="Native ATF"
            value={
              !report.atf
                ? `not in ${report.mode} mode`
                : `${report.atf.outcome.replace("_", " ")}${report.atf.tests.length ? ` · ${report.atf.tests.filter((t) => t.status === "passed").length}/${report.atf.tests.length} checks` : ""}`
            }
          />
          <Meta label="Rubric" value={report.rubric_version || "—"} />
        </dl>
      </Panel>

      {report.assignments.length > 1 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {report.assignments.map((a) => {
            const passed = a.criteria.filter((c) => c.status === "passed").length
            const failed = a.criteria.filter((c) => c.status === "failed").length
            const on = focus === a.id
            return (
              <button
                key={a.id}
                type="button"
                aria-pressed={on}
                onClick={() => setFocus(on ? null : a.id)}
                className={cn(
                  "space-y-2 rounded-xl bg-card p-3 text-left ring-1 ring-foreground/10 transition-shadow hover:ring-primary/50",
                  on && "ring-2 ring-primary",
                )}
              >
                <div className="flex items-start gap-2">
                  {failed ? (
                    <XCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-label="Has failed criteria" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-label="All criteria passed" />
                  )}
                  <span className="text-sm leading-tight font-medium">{a.name ?? a.id}</span>
                </div>
                <div className="grid grid-cols-2 gap-1 text-xs">
                  <span className="text-muted-foreground">Functional</span>
                  <span className="num text-right font-semibold">{a.functional_score ?? "—"}</span>
                  <span className="text-muted-foreground">Quality</span>
                  <span className="num text-right font-semibold">{a.quality_score ?? "—"}</span>
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {passed}/{a.criteria.length} criteria passed{failed ? ` · ${failed} failed` : ""}
                </div>
              </button>
            )
          })}
        </div>
      )}

      <Panel>
        <PanelTitle hint="Each criterion with the checks behind it: what was expected, what the instance did, and links to the records.">
          Criteria and evidence
        </PanelTitle>
        {thin ? (
          <EmptyNote>Only a summary of this run is saved here. Reconnect to the instance to load its evidence.</EmptyNote>
        ) : criteria.length === 0 ? (
          <EmptyNote>{done ? "This run recorded no criteria." : "Criteria appear as the runner assesses them."}</EmptyNote>
        ) : (
          <CriteriaExplorer report={report} focus={focus} onFocus={setFocus} />
        )}
      </Panel>
    </>
  )
}

function ScoreTile({ label, value, hint }: { label: string; value: number | null; hint: string }) {
  return (
    <div className="space-y-2 rounded-lg bg-muted/50 p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="flex items-baseline gap-1">
        <span className="num text-3xl leading-none font-semibold">{value ?? "—"}</span>
        <span className="text-xs text-muted-foreground">{value === null ? "not yet determined" : "/ 100"}</span>
      </div>
      <ScoreBar value={value} label={`${label} score`} />
      <div className="text-[11px] text-muted-foreground">{hint}</div>
    </div>
  )
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-medium">{value}</dd>
    </div>
  )
}

function Stages({ stages, checks }: { stages: StageProgress[]; checks: number }) {
  return (
    <div className="space-y-3">
      {/* Indeterminate: the API reports activity, not an elapsed-time percentage. */}
      <div className="relative h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Validation in progress">
        <div className="absolute inset-y-0 w-1/3 animate-[wb-slide_1.2s_ease-in-out_infinite] rounded-full bg-primary" />
      </div>
      <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {stages.map((s) => (
          <li key={s.name} className="flex items-start gap-2 text-sm">
            {s.state === "done" ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
            ) : s.state === "findings" ? (
              <XCircle className="mt-0.5 size-4 shrink-0 text-danger" />
            ) : s.state === "running" ? (
              <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
            ) : s.state === "skipped" ? (
              <MinusCircle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            ) : (
              <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            )}
            <span>
              <span className={cn(s.state === "pending" && "text-muted-foreground")}>{s.name}</span>
              {s.detail && <span className="block text-xs text-muted-foreground">{s.detail}</span>}
            </span>
          </li>
        ))}
      </ol>
      <p className="num text-xs text-muted-foreground">{checks} checks recorded so far</p>
    </div>
  )
}
