import * as React from "react"
import { CheckCircle2, ChevronDown, Circle, CircleDashed, ExternalLink as ExternalIcon, Loader2, MinusCircle, XCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { RunStateBadge, Stat, ToneBadge } from "@/components/wb"
import { cn } from "@/lib/utils"
import { fmtDateTime } from "@/lib/format"
import { STATE_MEANING } from "@/domain/validation/outcome"
import { isTerminal, type Criterion, type RunReport } from "@/domain/validation/types"

/**
 * One validation report, read as the guide says a client should read it:
 * state first, then two independent scores (null = not yet determined), then
 * per-criterion evidence with expected and actual values.
 */
export function RunReportView({ report, simulated }: { report: RunReport; simulated: boolean }) {
  const done = isTerminal(report.state)
  const meaning = STATE_MEANING[report.state]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <RunStateBadge state={report.state} />
        <span className="text-sm">{report.message}</span>
        {simulated && <Badge variant="outline">Simulated</Badge>}
      </div>

      {!done ? (
        <ActiveProgress report={report} />
      ) : (
        <>
          <p
            className={cn(
              "rounded-lg px-3 py-2.5 text-sm",
              meaning.tone === "success" && "bg-success-soft text-success",
              meaning.tone === "danger" && "bg-danger-soft text-danger",
              meaning.tone === "warning" && "bg-warning-soft text-warning",
            )}
          >
            {meaning.explanation}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Functional" value={report.functional_score ?? "—"} hint={report.functional_score === null ? "Not yet determined" : "out of 100"} />
            <Stat label="Quality" value={report.quality_score ?? "—"} hint={report.quality_score === null ? "Not yet determined" : "does not offset functional"} />
            <Stat
              label="Native ATF"
              value={!report.atf ? "not in mode" : report.atf.tests.length ? report.atf.outcome.replace("_", " ") : "no tests"}
              hint={report.atf ? `${report.atf.tests.length} tests` : `mode = ${report.mode}`}
            />
            <Stat label="Counts as attempt" value={meaning.countsAsAttempt ? "Yes" : "No"} hint={meaning.countsAsPass ? "Lab complete" : undefined} />
          </div>
        </>
      )}

      <div className="space-y-3">
        {report.assignments.map((a) => (
          <div key={a.id} className="rounded-lg ring-1 ring-foreground/10">
            <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
              <span className="text-sm font-medium capitalize">{a.id}</span>
              <span className="text-xs text-muted-foreground">{a.brief}</span>
              {done && (
                <span className="num ml-auto text-xs text-muted-foreground">
                  F {a.functional_score ?? "—"} · Q {a.quality_score ?? "—"}
                </span>
              )}
            </div>
            <ul className="divide-y">
              {a.criteria.map((c) => (
                <CriterionRow key={c.id} c={c} />
              ))}
            </ul>
          </div>
        ))}
      </div>

      {report.atf && report.atf.tests.length > 0 && (
        <div>
          <h4 className="mb-1.5 text-xs font-semibold text-muted-foreground uppercase">Native ATF tests</h4>
          <ul className="flex flex-wrap gap-2">
            {report.atf.tests.map((t) => (
              <li key={t.name}>
                <ToneBadge tone={t.status === "passed" ? "success" : t.status === "failed" ? "danger" : "info"}>
                  {t.name}: {t.status.replace("_", " ")}
                </ToneBadge>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>Started {fmtDateTime(Date.parse(report.started))}</span>
        {report.finished && <span>Finished {fmtDateTime(Date.parse(report.finished))}</span>}
        <span className="num">Run {report.run_id.slice(0, 8)}…</span>
        <span>Rubric {report.rubric_version}</span>
        {report.portal_url ? (
          <a href={report.portal_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
            Review page <ExternalIcon className="size-3" />
          </a>
        ) : (
          simulated && <span>Simulated runs have no review page</span>
        )}
      </div>
    </div>
  )
}

function ActiveProgress({ report }: { report: RunReport }) {
  return (
    <div className="space-y-3">
      {/* Indeterminate: the API reports activity, not an elapsed-time percentage. */}
      <div className="relative h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Validation in progress">
        <div className="absolute inset-y-0 w-1/3 animate-[wb-slide_1.2s_ease-in-out_infinite] rounded-full bg-primary" />
      </div>
      <ol className="flex flex-wrap gap-x-5 gap-y-2">
        {report.progress.stages.map((s) => (
          <li key={s.name} className="flex items-center gap-1.5 text-sm">
            {s.state === "done" ? (
              <CheckCircle2 className="size-4 text-success" />
            ) : s.state === "running" ? (
              <Loader2 className="size-4 animate-spin text-primary" />
            ) : s.state === "skipped" ? (
              <MinusCircle className="size-4 text-muted-foreground" />
            ) : (
              <Circle className="size-4 text-muted-foreground" />
            )}
            <span className={cn(s.state === "pending" && "text-muted-foreground")}>{s.name}</span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">
        {report.progress.checks} checks recorded ·{" "}
        {Object.entries(report.progress.assignments)
          .map(([k, v]) => `${k} ${v.assessed}/${v.total}`)
          .join(" · ")}
      </p>
    </div>
  )
}

function CriterionRow({ c }: { c: Criterion }) {
  const [open, setOpen] = React.useState(c.status === "failed" || c.status === "unevaluated")
  const expandable = c.status !== "pending"
  const Icon =
    c.status === "passed" ? CheckCircle2 : c.status === "failed" ? XCircle : c.status === "unevaluated" ? MinusCircle : CircleDashed
  const color =
    c.status === "passed" ? "text-success" : c.status === "failed" ? "text-danger" : c.status === "unevaluated" ? "text-warning" : "text-muted-foreground"

  return (
    <li>
      <button
        type="button"
        disabled={!expandable}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={expandable ? open : undefined}
        className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm enabled:hover:bg-muted/60"
      >
        <Icon className={cn("size-4 shrink-0", color)} />
        <span className="min-w-0 flex-1">{c.requirement}</span>
        <Badge variant="outline" className="hidden sm:inline-flex">
          {c.dimension}
        </Badge>
        <span className="num w-10 text-right text-xs text-muted-foreground">{c.points} pts</span>
        {expandable && <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />}
      </button>
      {expandable && open && (
        <div className="space-y-2 bg-muted/40 px-3 py-2.5">
          {c.missing_checks.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Missing checks: <span className="num">{c.missing_checks.join(", ")}</span>
            </p>
          )}
          {c.checks.map((k) => (
            <div key={k.id} className="rounded-md bg-card p-2.5 text-xs ring-1 ring-foreground/10">
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <span className="font-medium">{k.scenario}</span>
                <Badge variant="outline">{k.method === "atf" ? "ATF" : "script"}</Badge>
                <ToneBadge tone={k.status === "passed" ? "success" : k.status === "failed" ? "danger" : "warning"}>{k.status}</ToneBadge>
                <span className="num ml-auto text-muted-foreground">{k.id}</span>
              </div>
              <dl className="grid gap-1.5 sm:grid-cols-3">
                <Field label="Inputs" value={k.inputs} />
                <Field label="Expected" value={k.expected} />
                <Field label="Actual" value={k.actual || "not evaluated"} tone={k.status === "failed" ? "danger" : undefined} />
              </dl>
            </div>
          ))}
        </div>
      )}
    </li>
  )
}

function Field({ label, value, tone }: { label: string; value: string; tone?: "danger" }) {
  return (
    <div>
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      {/* Whitespace in scenario inputs is significant (guide): keep it. */}
      <dd className={cn("num mt-0.5 break-words whitespace-pre-wrap", tone === "danger" && "text-danger")}>{value}</dd>
    </div>
  )
}
