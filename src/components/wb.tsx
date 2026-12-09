/**
 * Workbench building blocks shared by every role's screens.
 */
import * as React from "react"
import { Link } from "react-router-dom"
import { ArrowLeft } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Eyebrow } from "@/components/Eyebrow"
import { cn } from "@/lib/utils"
import type { LabStatus, ReadinessStatus } from "@/domain/scoring"
import type { RunState } from "@/domain/validation/types"
import { STATE_MEANING, type Tone } from "@/domain/validation/outcome"

export function Page({ className, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("mx-auto w-full max-w-6xl space-y-5 p-4 md:p-8", className)} {...rest} />
}

export function PageHeader({
  eyebrow,
  title,
  description,
  back,
  actions,
}: {
  eyebrow?: React.ReactNode
  title: React.ReactNode
  description?: React.ReactNode
  back?: { to: string; label: string }
  actions?: React.ReactNode
}) {
  return (
    <div className="space-y-2">
      {back && (
        <Link
          to={back.to}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="max-w-3xl text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  )
}

export function Panel({ className, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <section className={cn("rounded-xl bg-card p-5 ring-1 ring-foreground/10", className)} {...rest} />
}

export function PanelTitle({
  children,
  hint,
  action,
}: {
  children: React.ReactNode
  hint?: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
      <div>
        <h2 className="text-[0.9375rem] font-semibold tracking-tight">{children}</h2>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </div>
      {action}
    </div>
  )
}

export function Stat({ label, value, hint, className }: { label: string; value: React.ReactNode; hint?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-lg bg-muted/60 px-3 py-2.5", className)}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="num mt-0.5 text-lg leading-tight font-semibold">{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  )
}

const TONE_VARIANT: Record<Tone, "secondary" | "success" | "warning" | "destructive"> = {
  info: "secondary",
  success: "success",
  warning: "warning",
  danger: "destructive",
}

export function ToneBadge({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return (
    <Badge variant={TONE_VARIANT[tone]} className={className}>
      {children}
    </Badge>
  )
}

export function RunStateBadge({ state }: { state: RunState }) {
  const m = STATE_MEANING[state]
  return <ToneBadge tone={m.tone}>{m.label}</ToneBadge>
}

export const LAB_STATUS: Record<LabStatus, { label: string; tone: Tone }> = {
  not_started: { label: "Not started", tone: "info" },
  running: { label: "Validating", tone: "info" },
  passed: { label: "Passed", tone: "success" },
  failed: { label: "Not yet", tone: "danger" },
  inconclusive: { label: "Inconclusive", tone: "warning" },
  pending_review: { label: "Awaiting review", tone: "warning" },
  verified: { label: "Verified", tone: "success" },
  rework: { label: "Rework", tone: "danger" },
}

export function LabStatusBadge({ status }: { status: LabStatus }) {
  const s = LAB_STATUS[status]
  return <ToneBadge tone={s.tone}>{s.label}</ToneBadge>
}

export const READINESS_STATUS: Record<ReadinessStatus, { label: string; tone: Tone }> = {
  not_started: { label: "Not started", tone: "info" },
  on_track: { label: "On track", tone: "success" },
  at_risk: { label: "At risk", tone: "danger" },
  certified: { label: "Certified", tone: "success" },
}

export function ReadinessBadge({ status }: { status: ReadinessStatus }) {
  const s = READINESS_STATUS[status]
  return <ToneBadge tone={s.tone}>{s.label}</ToneBadge>
}

/** A horizontal 0–100 bar with an optional mark (e.g. the pass mark). */
export function ScoreBar({
  value,
  mark,
  className,
  label,
}: {
  value: number | null
  mark?: number
  className?: string
  label: string
}) {
  const v = value === null ? 0 : Math.max(0, Math.min(100, value))
  const tone =
    value === null ? "bg-muted-foreground/30" : mark !== undefined && value < mark ? "bg-danger" : "bg-primary"
  return (
    <div
      className={cn("relative h-2 w-full overflow-hidden rounded-full bg-muted", className)}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value ?? undefined}
    >
      <div className={cn("h-full rounded-full transition-[width]", tone)} style={{ width: `${v}%` }} />
      {mark !== undefined && (
        <div className="absolute inset-y-0 w-px bg-foreground/50" style={{ left: `${mark}%` }} aria-hidden />
      )}
    </div>
  )
}

export function EmptyNote({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">{children}</p>
}

export function ExternalLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  )
}

const FIELD =
  "w-full min-w-0 rounded-md border border-input bg-input/20 px-2 text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 md:text-xs/relaxed dark:bg-input/30"

/** A multi-line text field styled like `Input`. */
export function TextArea({ className, ...rest }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(FIELD, "py-1.5 leading-relaxed", className)} {...rest} />
}

/** A native select styled like `Input`: reliable with forms, keyboards and screen readers. */
export function NativeSelect({ className, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(FIELD, "h-7 py-0.5", className)} {...rest} />
}

/** A label above its control, with an optional hint under it. */
export function Field({
  label,
  htmlFor,
  hint,
  className,
  children,
}: {
  label: React.ReactNode
  htmlFor: string
  hint?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn("space-y-1", className)}>
      <label htmlFor={htmlFor} className="block text-xs font-medium">
        {label}
      </label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  )
}
