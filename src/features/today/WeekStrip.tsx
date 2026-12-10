import * as React from "react"
import { CheckCircle2 } from "lucide-react"
import { cn } from "@/lib/utils"
import type { DayPlan } from "@/domain/schedule"
import type { DayProgress } from "./status"

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "short" })
const MONTH = new Intl.DateTimeFormat("en-GB", { month: "short" })

/**
 * The working days of a week as dated tabs. Today is outlined and labelled;
 * the selected day is filled. A day shows how much of its work is done; a
 * finished or past day is greyed out, with a green tick once its work is done.
 */
export function WeekStrip({
  days,
  selected,
  today,
  onSelect,
  progress,
  now,
}: {
  days: DayPlan[]
  selected: number
  /** Local midnight of today, to highlight it when it is in this week. */
  today: number | null
  onSelect: (day: number) => void
  progress?: (d: DayPlan) => DayProgress | null
  now: number
}) {
  const startOfToday = new Date(now).setHours(0, 0, 0, 0)
  const refs = React.useRef<(HTMLButtonElement | null)[]>([])
  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    const delta = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0
    if (!delta) return
    e.preventDefault()
    const to = (i + delta + days.length) % days.length
    onSelect(days[to].day)
    refs.current[to]?.focus()
  }

  return (
    <div role="tablist" aria-label="Days of the week" className="grid grid-cols-5 gap-2">
      {days.map((d, i) => {
        const isToday = today === d.date
        const isSelected = selected === d.day
        const p = progress?.(d)
        const complete = !!p && p.total > 0 && p.done === p.total
        const isPast = d.date < startOfToday
        const muted = !isSelected && !isToday && (isPast || complete)
        const date = new Date(d.date)
        return (
          <button
            key={d.day}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="tab"
            aria-selected={isSelected}
            aria-label={`${date.toDateString()}${isToday ? ", today" : ""}`}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => onSelect(d.day)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              "relative flex flex-col items-center rounded-xl px-1 py-2.5 transition-colors",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              isSelected
                ? "bg-primary text-primary-foreground shadow-sm"
                : muted
                  ? "bg-muted/50 text-muted-foreground ring-1 ring-foreground/5 hover:bg-muted"
                  : "bg-card ring-1 ring-foreground/10 hover:bg-muted",
              isToday && !isSelected && "ring-2 ring-primary",
            )}
          >
            <span className={cn("text-xs font-semibold tracking-wide uppercase", isSelected ? "text-primary-foreground/80" : "text-muted-foreground")}>
              {WEEKDAY.format(date)}
            </span>
            <span className="num text-2xl leading-tight font-semibold">{date.getDate()}</span>
            <span className={cn("text-xs", isSelected ? "text-primary-foreground/80" : "text-muted-foreground")}>
              {isToday ? "Today" : MONTH.format(date)}
            </span>
            {complete ? (
              <span className={cn("mt-1.5 inline-flex items-center gap-1 text-xs font-semibold", isSelected ? "text-primary-foreground" : "text-success")}>
                <CheckCircle2 className="size-4" /> Done
              </span>
            ) : (
              p &&
              p.total > 0 && (
                <span
                  className={cn(
                    "num mt-1.5 inline-flex items-center rounded-full px-1.5 text-xs font-medium",
                    isSelected ? "bg-primary-foreground/15" : isPast ? "bg-warning-soft text-warning" : "bg-muted text-muted-foreground",
                  )}
                >
                  {p.done}/{p.total}
                </span>
              )
            )}
          </button>
        )
      })}
    </div>
  )
}
