import * as React from "react"
import { CheckCircle2, ChevronDown, CircleDashed, ExternalLink as ExternalIcon, MinusCircle, Search, XCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { ToneBadge } from "@/components/wb"
import { cn } from "@/lib/utils"
import type { Tone } from "@/domain/validation/outcome"
import type { Check, Criterion, CriterionStatus, RunReport } from "@/domain/validation/types"

/** A JSON value pretty-printed; any other text as given (whitespace in scenario inputs matters). */
function readable(v: string): string {
  const t = v.trim()
  if (!(t.startsWith("{") || t.startsWith("["))) return v
  try {
    return JSON.stringify(JSON.parse(t), null, 2)
  } catch {
    return v
  }
}

function Value({ label, value, tone }: { label: string; value: string; tone?: "danger" }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "num mt-0.5 max-h-48 overflow-auto rounded bg-muted/50 px-2 py-1 text-xs break-words whitespace-pre-wrap",
          tone === "danger" && "text-danger",
        )}
      >
        {value}
      </dd>
    </div>
  )
}

/** One check: what it tried, what was expected, what the instance did, and links to the evidence. */
export function CheckDetail({ k }: { k: Check }) {
  return (
    <div className="space-y-2 rounded-md bg-card p-2.5 text-xs ring-1 ring-foreground/10">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{k.label ?? k.scenario}</span>
        <Badge variant="outline">{k.method === "atf" ? "Native ATF" : "Script check"}</Badge>
        <ToneBadge tone={k.status === "passed" ? "success" : k.status === "failed" ? "danger" : "warning"}>
          {k.status === "unevaluated" ? "not evaluated" : k.status}
        </ToneBadge>
        <span className="num ml-auto text-muted-foreground">{k.id}</span>
      </div>
      {k.label && k.scenario && k.scenario !== k.label && <p className="text-muted-foreground">{k.scenario}</p>}
      <dl className="grid gap-2 sm:grid-cols-2">
        {k.inputs && <Value label="Inputs" value={k.inputs} />}
        <Value label="Expected" value={k.expected ? readable(k.expected) : "—"} />
        <Value label="Actual" value={k.actual ? readable(k.actual) : "not evaluated"} tone={k.status === "failed" ? "danger" : undefined} />
      </dl>
      {(k.method_detail || k.evidence.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
          {k.method_detail && <span>How: {k.method_detail}</span>}
          {k.evidence.map((e) => (
            <a key={e.url} href={e.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
              {e.label} <ExternalIcon className="size-3" />
            </a>
          ))}
        </div>
      )}
    </div>
  )
}

const STATUS_ICON: Record<CriterionStatus, { Icon: typeof CheckCircle2; ink: string; word: string; tone: Tone }> = {
  passed: { Icon: CheckCircle2, ink: "text-success", word: "Passed", tone: "success" },
  failed: { Icon: XCircle, ink: "text-danger", word: "Failed", tone: "danger" },
  unevaluated: { Icon: MinusCircle, ink: "text-warning", word: "Not evaluated", tone: "warning" },
  pending: { Icon: CircleDashed, ink: "text-muted-foreground", word: "Pending", tone: "info" },
}

/** A criterion's result as a badge: Passed or Failed, or Not evaluated or Pending while there is no verdict. */
export function CriterionStatusBadge({ status, className }: { status: CriterionStatus; className?: string }) {
  const s = STATUS_ICON[status]
  return (
    <ToneBadge tone={s.tone} className={cn("shrink-0", className)}>
      {s.word}
    </ToneBadge>
  )
}

/** What meeting a criterion looks like, in the instance's words. */
export function SuccessMeans({ text }: { text?: string }) {
  if (!text) return null
  return (
    <span className="mt-0.5 block text-xs text-muted-foreground">
      <span className="font-medium text-foreground">Success means:</span> {text}
    </span>
  )
}

const DIMENSIONS = [
  { id: "functional", label: "Functional" },
  { id: "quality", label: "Quality" },
] as const

/** The points of the criteria with a verdict (passed or failed), of all their points. */
function pointsAssessed(criteria: Criterion[]): string {
  const total = criteria.reduce((s, c) => s + c.points, 0)
  const assessed = criteria.filter((c) => c.status === "passed" || c.status === "failed").reduce((s, c) => s + c.points, 0)
  return assessed === total ? `${total} points assessed` : `${assessed} of ${total} points assessed`
}

/**
 * One assessment's criteria under two headings, functional then quality, each
 * with the points it has assessed, as the instance's review page lays them
 * out. `show` hides rows (a filter) without changing the points, which are
 * always the whole dimension's.
 */
export function CriteriaByDimension({
  criteria,
  show = () => true,
  children,
}: {
  criteria: Criterion[]
  show?: (c: Criterion) => boolean
  children: (c: Criterion) => React.ReactNode
}) {
  const sections = DIMENSIONS.map((d) => {
    const all = criteria.filter((c) => c.dimension === d.id)
    return { ...d, all, shown: all.filter(show) }
  }).filter((s) => s.shown.length > 0)
  return sections.map((s, i) => (
    <section key={s.id} aria-label={`${s.label} criteria`}>
      <h4
        className={cn(
          "flex items-baseline justify-between gap-2 border-b bg-muted/20 px-3 py-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase",
          i > 0 && "border-t",
        )}
      >
        {s.label}
        <span className="num font-normal tracking-normal normal-case">{pointsAssessed(s.all)}</span>
      </h4>
      <ul className="divide-y">
        {s.shown.map((c) => (
          <React.Fragment key={c.id}>{children(c)}</React.Fragment>
        ))}
      </ul>
    </section>
  ))
}

function CriterionItem({ c, defaultOpen }: { c: Criterion; defaultOpen: boolean }) {
  const [open, setOpen] = React.useState(defaultOpen)
  const s = STATUS_ICON[c.status]
  const failedChecks = c.checks.filter((k) => k.status === "failed").length
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left text-sm hover:bg-muted/60"
      >
        <s.Icon className={cn("mt-0.5 size-4 shrink-0", s.ink)} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block">{c.requirement}</span>
          <SuccessMeans text={c.expected} />
        </span>
        <CriterionStatusBadge status={c.status} />
        <span className="num w-20 shrink-0 text-right text-xs whitespace-nowrap text-muted-foreground">
          {c.earned !== undefined && c.earned !== null ? `${c.earned}/${c.points}` : c.points} pts
        </span>
        <span className="num hidden w-20 shrink-0 text-right text-xs whitespace-nowrap text-muted-foreground md:block">
          {c.checks.length} {c.checks.length === 1 ? "check" : "checks"}
          {failedChecks > 0 && <span className="block text-danger">{failedChecks} failed</span>}
        </span>
        <ChevronDown className={cn("mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-2 bg-muted/30 px-3 py-2.5">
          {c.missing_checks.length > 0 && (
            <p className="text-xs text-warning">
              Evidence missing for: <span className="num">{c.missing_checks.join(", ")}</span>
            </p>
          )}
          {c.checks.length === 0 ? (
            <p className="text-xs text-muted-foreground">No check evidence in this copy of the report.</p>
          ) : (
            [...c.checks]
              .sort((a, b) => (a.status === b.status ? 0 : a.status === "failed" ? -1 : b.status === "failed" ? 1 : 0))
              .map((k) => <CheckDetail key={k.id} k={k} />)
          )}
        </div>
      )}
    </li>
  )
}

type Filter = "all" | "failed" | "open" | "passed"

/**
 * Every criterion of a report, grouped by assessment, with filters for what
 * needs attention. Failed criteria open by default.
 */
export function CriteriaExplorer({ report, focus, onFocus }: { report: RunReport; focus: string | null; onFocus: (id: string | null) => void }) {
  const [filter, setFilter] = React.useState<Filter>("all")
  const [dimension, setDimension] = React.useState<"all" | "functional" | "quality">("all")
  const [q, setQ] = React.useState("")
  const all = report.assignments.flatMap((a) => a.criteria)
  const match = (c: Criterion) =>
    (filter === "all" ||
      (filter === "failed" && c.status === "failed") ||
      (filter === "passed" && c.status === "passed") ||
      (filter === "open" && c.status !== "passed" && c.status !== "failed")) &&
    (dimension === "all" || c.dimension === dimension) &&
    (!q.trim() ||
      `${c.requirement} ${c.expected ?? ""} ${c.checks.map((k) => `${k.label ?? ""} ${k.scenario} ${k.id}`).join(" ")}`
        .toLowerCase()
        .includes(q.trim().toLowerCase()))
  const counts: Record<Filter, number> = {
    all: all.length,
    failed: all.filter((c) => c.status === "failed").length,
    open: all.filter((c) => c.status !== "passed" && c.status !== "failed").length,
    passed: all.filter((c) => c.status === "passed").length,
  }
  const groups = report.assignments
    .filter((a) => !focus || a.id === focus)
    .map((a) => ({ a, items: a.criteria.filter(match) }))
    .filter((g) => g.items.length > 0)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Criteria" className="flex flex-wrap gap-1">
          {(
            [
              ["all", "All"],
              ["failed", "Failed"],
              ["open", "Not evaluated"],
              ["passed", "Passed"],
            ] as [Filter, string][]
          ).map(([f, label]) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs transition-colors",
                filter === f ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {label} <span className="num opacity-75">{counts[f]}</span>
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <select
            aria-label="Dimension"
            value={dimension}
            onChange={(e) => setDimension(e.target.value as typeof dimension)}
            className="h-7 rounded-md border border-input bg-input/20 px-2 text-xs"
          >
            <option value="all">Functional and quality</option>
            <option value="functional">Functional only</option>
            <option value="quality">Quality only</option>
          </select>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Search criteria and checks" placeholder="Search checks" value={q} onChange={(e) => setQ(e.target.value)} className="w-48 pl-7" />
          </div>
        </div>
      </div>
      {focus && (
        <p className="text-xs text-muted-foreground">
          Showing {report.assignments.find((a) => a.id === focus)?.name ?? focus} only.{" "}
          <button type="button" className="text-primary hover:underline" onClick={() => onFocus(null)}>
            Show every assessment
          </button>
        </p>
      )}
      {groups.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">No criteria match.</p>
      ) : (
        groups.map(({ a, items }) => (
          <section key={a.id} className="overflow-hidden rounded-lg ring-1 ring-foreground/10">
            <header className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-3 py-2">
              <h3 className="text-sm font-medium">{a.name ?? a.id}</h3>
              <span className="num ml-auto text-xs text-muted-foreground">
                Functional {a.functional_score ?? "—"} · Quality {a.quality_score ?? "—"}
              </span>
            </header>
            {a.brief && <p className="border-b px-3 py-2 text-xs text-muted-foreground">{a.brief}</p>}
            <CriteriaByDimension criteria={a.criteria} show={(c) => items.includes(c)}>
              {(c) => <CriterionItem key={`${filter}-${c.id}`} c={c} defaultOpen={c.status === "failed" && filter !== "passed"} />}
            </CriteriaByDimension>
          </section>
        ))
      )}
    </div>
  )
}
