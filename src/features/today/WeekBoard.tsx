import { Link } from "react-router-dom"
import { Check, CheckCircle2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { fmtTime as clock } from "@/lib/format"
import type { DayPlan, PlanItem } from "@/domain/schedule"
import type { Week } from "@/domain/types"
import type { Scorecard } from "@/lib/workbench"
import { dayProgress, itemDone, JOIN_EARLY_MS } from "./status"
import { planTasks, taskView, type TaskTarget } from "./tasks"

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "short" })
const WEEKDAY_LONG = new Intl.DateTimeFormat("en-GB", { weekday: "long" })

/**
 * The week day by day: one column per working day with its tasks in
 * timetable order (lesson, exercise, lab, live session, assessment), each
 * opening its material. Today is outlined; a finished or past day is greyed
 * out, with a green tick once its work is done.
 */
export function WeekBoard({
  days,
  week,
  sc,
  now,
  onOpenHere,
}: {
  days: DayPlan[]
  week: Week
  sc: Scorecard | null
  now: number
  /** Open a task on the week page, in place. */
  onOpenHere: (target: TaskTarget) => void
}) {
  const startOfToday = new Date(now).setHours(0, 0, 0, 0)
  return (
    <ol className="grid gap-3 @2xl:grid-cols-3 @5xl:grid-cols-5">
      {days.map((d) => {
        const date = new Date(d.date)
        const isToday = d.date === startOfToday
        const isPast = d.date < startOfToday
        const p = sc ? dayProgress(d, sc) : null
        const complete = !!p && p.total > 0 && p.done === p.total
        const muted = !isToday && (isPast || complete)
        return (
          <li
            key={d.day}
            aria-current={isToday ? "date" : undefined}
            className={cn(
              "flex flex-col rounded-xl p-3 ring-1",
              isToday ? "bg-card shadow-sm ring-2 ring-primary" : muted ? "bg-muted/40 ring-foreground/5" : "bg-card ring-foreground/10",
            )}
          >
            <div className="flex items-center gap-2.5 border-b border-foreground/8 pb-2.5">
              <span
                className={cn(
                  "grid w-11 shrink-0 justify-items-center rounded-md py-1",
                  isToday ? "bg-primary text-primary-foreground" : muted ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary",
                )}
              >
                <span className="text-xs leading-none font-semibold uppercase opacity-80">{WEEKDAY.format(date)}</span>
                <span className="num text-base leading-tight font-semibold">{date.getDate()}</span>
              </span>
              <div className="min-w-0 flex-1">
                <div className={cn("text-sm font-semibold", isToday && "text-primary", muted && "text-muted-foreground")}>
                  {isToday ? "Today" : WEEKDAY_LONG.format(date)}
                </div>
                <div className="truncate text-xs text-muted-foreground">Day {d.day}</div>
              </div>
              {complete ? (
                <CheckCircle2 aria-label="Day complete" className="size-5 shrink-0 text-success" />
              ) : (
                p &&
                p.total > 0 && (
                  <span
                    className={cn(
                      "num shrink-0 rounded-full px-1.5 text-xs font-medium",
                      isPast ? "bg-warning-soft text-warning" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {p.done}/{p.total}
                  </span>
                )
              )}
            </div>
            <ul className="mt-2 space-y-0.5">
              {planTasks(d).map(({ item, at }, i) => (
                <li key={i}>
                  <Task item={item} at={at} week={week} sc={sc} now={now} onOpenHere={onOpenHere} />
                </li>
              ))}
            </ul>
          </li>
        )
      })}
    </ol>
  )
}

function Task({
  item,
  at,
  week,
  sc,
  now,
  onOpenHere,
}: {
  item: PlanItem
  at: number
  week: Week
  sc: Scorecard | null
  now: number
  onOpenHere: (target: TaskTarget) => void
}) {
  const v = taskView(item, week)
  const done = sc ? itemDone(item, sc) === true : false
  const session = item.type === "session" ? item.session : null
  const end = session ? session.startsAt + session.minutes * 60_000 : 0
  const joinable = !!sc && !!session?.joinUrl && now >= session.startsAt - JOIN_EARLY_MS && now < end
  const body = (
    <>
      <span className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-md", done ? "bg-success-soft text-success" : v.tile)}>
        {done ? <Check aria-label="Done" className="size-3.5" /> : <v.icon className="size-3.5" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("line-clamp-2 text-sm leading-snug font-medium", done && "text-muted-foreground")} title={v.title}>
          {v.title}
        </span>
        <span className="num block text-xs text-muted-foreground">
          {session ? `${clock(session.startsAt)}–${clock(end)}` : clock(at)} · {v.label}
        </span>
      </span>
    </>
  )
  const row = "-mx-1.5 flex w-[calc(100%+0.75rem)] items-start gap-2 rounded-md p-1.5 text-left"
  if (v.here)
    return (
      <button type="button" onClick={() => onOpenHere(v.here!)} className={cn(row, "transition-colors hover:bg-muted")}>
        {body}
      </button>
    )
  if (v.href)
    return (
      <Link to={v.href} className={cn(row, "transition-colors hover:bg-muted")}>
        {body}
      </Link>
    )
  return (
    <div className={row}>
      {body}
      {joinable && (
        <Button asChild size="xs" className="mt-0.5 shrink-0">
          <a href={session!.joinUrl} target="_blank" rel="noopener noreferrer">
            Join
          </a>
        </Button>
      )}
    </div>
  )
}
