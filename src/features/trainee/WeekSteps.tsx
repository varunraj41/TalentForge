import * as React from "react"
import { ArrowRight, Check, ChevronRight, Lock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/**
 * A week's sections as an ordered path rather than a row of look-alike tabs.
 *
 * Each step carries its number, what it holds and how far the trainee has got,
 * so a section with work left in it is visible without opening it. The first
 * required step with work left is marked "Up next"; optional steps are marked
 * as optional and never claim that place.
 */

export type StepState = "done" | "todo" | "locked" | "optional"

export interface WeekStep<Id extends string = string> {
  id: Id
  label: string
  /** One line: "2 of 4 done", "Locked: finish the lessons first", "8 resources". */
  status: string
  state: StepState
  /** 0-100. Left out when the step has nothing to count (optional, trainer preview). */
  progress?: number
}

export function WeekSteps<Id extends string>({
  steps,
  current,
  onSelect,
  showNext,
}: {
  steps: WeekStep<Id>[]
  current: Id
  onSelect: (id: Id) => void
  /** Mark the first unfinished required step. Off in trainer preview. */
  showNext: boolean
}) {
  const refs = React.useRef<Record<string, HTMLButtonElement | null>>({})
  const nextId = showNext ? steps.find((s) => s.state === "todo")?.id : undefined

  // Arrow keys move between steps, as in any tablist.
  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    const delta = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0
    const to = e.key === "Home" ? 0 : e.key === "End" ? steps.length - 1 : delta ? (i + delta + steps.length) % steps.length : -1
    if (to < 0) return
    e.preventDefault()
    const s = steps[to]
    onSelect(s.id)
    refs.current[s.id]?.focus()
  }

  return (
    <div role="tablist" aria-label="Week sections" className="grid grid-cols-2 gap-2 @2xl:grid-cols-3 @4xl:flex @4xl:items-stretch @4xl:gap-0">
      {steps.map((s, i) => {
        const selected = s.id === current
        const isNext = s.id === nextId
        return (
          <React.Fragment key={s.id}>
            {i > 0 && (
              <span aria-hidden className="hidden shrink-0 items-center px-1 text-muted-foreground/50 @4xl:flex">
                <ChevronRight className="size-4" />
              </span>
            )}
            <button
              ref={(el) => {
                refs.current[s.id] = el
              }}
              type="button"
              role="tab"
              id={`step-${s.id}`}
              aria-selected={selected}
              aria-controls={`panel-${s.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onSelect(s.id)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={cn(
                "group flex min-w-0 flex-1 items-start gap-3 rounded-xl bg-card p-3 text-left ring-1 transition-[box-shadow,background-color]",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                selected ? "bg-primary/6 ring-2 ring-primary" : "ring-foreground/10 hover:bg-muted/60 hover:ring-primary/30",
              )}
            >
              <StepMarker n={i + 1} state={s.state} selected={selected} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className={cn("text-sm font-semibold", selected ? "text-primary" : "text-foreground")}>{s.label}</span>
                  {s.state === "optional" && (
                    <span className="rounded-full bg-muted px-1.5 py-px text-xs font-medium text-muted-foreground">Optional</span>
                  )}
                  {isNext && (
                    <span className="rounded-full bg-primary px-1.5 py-px text-xs font-semibold text-primary-foreground">Up next</span>
                  )}
                </span>
                <span
                  className={cn(
                    "line-clamp-2 text-xs leading-snug",
                    s.state === "done" ? "text-success" : "text-muted-foreground",
                  )}
                >
                  {s.status}
                </span>
                {s.progress !== undefined && (
                  <span aria-hidden className="mt-1.5 block h-1 overflow-hidden rounded-full bg-muted">
                    <span
                      className={cn("block h-full rounded-full transition-[width]", s.state === "done" ? "bg-success" : "bg-primary")}
                      style={{ width: `${Math.max(0, Math.min(100, s.progress))}%` }}
                    />
                  </span>
                )}
              </span>
            </button>
          </React.Fragment>
        )
      })}
    </div>
  )
}

function StepMarker({ n, state, selected }: { n: number; state: StepState; selected: boolean }) {
  const base = "grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold"
  if (state === "done") {
    return (
      <span className={cn(base, "bg-success-soft text-success")}>
        <Check className="size-4" aria-label="Complete" />
      </span>
    )
  }
  if (state === "locked") {
    return (
      <span className={cn(base, "bg-muted text-muted-foreground")}>
        <Lock className="size-3.5" aria-label="Locked" />
      </span>
    )
  }
  return (
    <span
      className={cn(
        base,
        "num",
        selected ? "bg-primary text-primary-foreground" : state === "optional" ? "bg-muted text-muted-foreground" : "bg-primary/12 text-primary",
      )}
    >
      {n}
    </span>
  )
}

/**
 * The hand-off at the foot of a section: where to go after this one. A trainee
 * who scrolls to the end of the lessons meets the labs here instead of having
 * to notice them in the strip above.
 */
export function NextStep({
  label,
  detail,
  onGo,
  secondary,
}: {
  label: string
  detail?: string
  onGo: () => void
  secondary?: { label: string; onGo: () => void }
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-primary/30 bg-primary/4 p-4">
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Next step</div>
        <div className="text-sm font-semibold">{label}</div>
        {detail && <div className="text-xs text-muted-foreground">{detail}</div>}
      </div>
      {secondary && (
        <Button variant="ghost" onClick={secondary.onGo}>
          {secondary.label}
        </Button>
      )}
      <Button onClick={onGo}>
        Continue to {label} <ArrowRight className="size-4" />
      </Button>
    </div>
  )
}
