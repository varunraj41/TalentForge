import { Link } from "react-router-dom"
import { Check, Video } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { fmtTime as clock } from "@/lib/format"
import type { DayPlan } from "@/domain/schedule"
import type { Week } from "@/domain/types"
import type { Scorecard } from "@/lib/workbench"
import { itemDone, JOIN_EARLY_MS } from "./status"
import { planTasks, taskView, type TaskTarget } from "./tasks"

/**
 * One day's tasks as a timetable list: each row its time, what it is and the
 * action that opens it, in the order the day runs. The first task not yet done
 * is marked Up next and stands out; finished ones step back with a tick.
 */
export function DayTasks({
  plan,
  week,
  sc,
  now,
  onOpenHere,
}: {
  plan: DayPlan
  week: Week
  sc: Scorecard | null
  now: number
  /** Open a task on the week page, in place. */
  onOpenHere: (target: TaskTarget) => void
}) {
  const tasks = planTasks(plan).map((t) => ({ ...t, view: taskView(t.item, week), done: sc ? itemDone(t.item, sc) === true : false }))
  const next = sc ? tasks.findIndex((t) => !t.done && t.item.type !== "session" && t.item.type !== "revision") : -1

  return (
    <ol className="divide-y divide-foreground/8 overflow-hidden rounded-xl bg-card shadow-xs ring-1 ring-foreground/10">
      {tasks.map(({ item, at, view: v, done }, i) => {
        const isNext = i === next
        const session = item.type === "session" ? item.session : null
        const end = session ? session.startsAt + session.minutes * 60_000 : 0
        const live = !!session && now >= session.startsAt && now < end
        const joinable = !!sc && !!session?.joinUrl && now >= session.startsAt - JOIN_EARLY_MS && now < end
        return (
          <li
            key={i}
            aria-current={isNext ? "step" : undefined}
            className={cn("relative flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 sm:flex-nowrap", isNext && "bg-primary/6")}
          >
            {isNext && <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-primary" />}

            <div className={cn("num w-24 shrink-0 text-sm font-semibold", isNext ? "text-primary" : done ? "text-muted-foreground" : "text-foreground")}>
              {session ? `${clock(session.startsAt)}–${clock(end)}` : clock(at)}
            </div>

            <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", done ? "bg-success-soft text-success" : v.tile)}>
              {done ? <Check aria-label="Done" className="size-4.5" /> : <v.icon className="size-4.5" />}
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className={cn("leading-snug font-semibold", done && "text-muted-foreground")}>{v.title}</span>
                {isNext && <span className="rounded-full bg-primary px-2 py-px text-xs font-semibold text-primary-foreground">Up next</span>}
                {live && <span className="rounded-full bg-danger px-2 py-px text-xs font-semibold text-white">Live now</span>}
                {done && <span className="rounded-full bg-success-soft px-2 py-px text-xs font-semibold text-success">Done</span>}
              </div>
              <div className="text-xs text-muted-foreground">
                {v.label}
                {v.detail && ` · ${v.detail}`}
              </div>
            </div>

            <div className="ml-auto flex shrink-0 justify-end sm:w-40">
              {session ? (
                joinable ? (
                  <Button asChild size="sm">
                    <a href={session.joinUrl} target="_blank" rel="noopener noreferrer">
                      <Video className="size-3.5" /> Join session
                    </a>
                  </Button>
                ) : (
                  <span className="text-xs text-muted-foreground">{now >= end ? "Ended" : `Join opens ${clock(session.startsAt - JOIN_EARLY_MS)}`}</span>
                )
              ) : v.here ? (
                <Button size="sm" variant={isNext ? "default" : done ? "ghost" : "outline"} onClick={() => onOpenHere(v.here!)}>
                  {done ? "Review" : v.verb}
                </Button>
              ) : (
                <Button asChild size="sm" variant={isNext ? "default" : done ? "ghost" : "outline"}>
                  <Link to={v.href!}>{done ? "Review" : v.verb}</Link>
                </Button>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
