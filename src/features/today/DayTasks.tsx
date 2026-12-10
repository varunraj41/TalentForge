import { Link } from "react-router-dom"
import { CheckCircle2, Video } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { fmtTime as clock } from "@/lib/format"
import type { DayPlan } from "@/domain/schedule"
import type { Week } from "@/domain/types"
import type { Scorecard } from "@/lib/workbench"
import { itemDone, JOIN_EARLY_MS } from "./status"
import { planTasks, taskView, type TaskTarget } from "./tasks"

/**
 * One day's tasks as a row of cards in timetable order, each with its time and
 * the action that opens it. The first task not yet done is marked Up next.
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
    <ol className="grid grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] gap-3">
      {tasks.map(({ item, at, view: v, done }, i) => {
        const isNext = i === next
        const session = item.type === "session" ? item.session : null
        const end = session ? session.startsAt + session.minutes * 60_000 : 0
        const live = !!session && now >= session.startsAt && now < end
        const joinable = !!sc && !!session?.joinUrl && now >= session.startsAt - JOIN_EARLY_MS && now < end
        return (
          <li
            key={i}
            className={cn(
              "flex flex-col rounded-xl p-4 ring-1",
              isNext ? "bg-card shadow-sm ring-2 ring-primary" : done ? "bg-muted/40 ring-foreground/5" : "bg-card ring-foreground/10",
            )}
          >
            <div className="flex items-center gap-2.5">
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", done ? "bg-success-soft text-success" : v.tile)}>
                {done ? <CheckCircle2 aria-label="Done" className="size-4" /> : <v.icon className="size-4" />}
              </span>
              <div className="min-w-0 flex-1 leading-tight">
                <div className="num text-sm font-semibold">{session ? `${clock(session.startsAt)}–${clock(end)}` : clock(at)}</div>
                <div className="text-xs text-muted-foreground">{v.label}</div>
              </div>
              {isNext && <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">Up next</span>}
              {live && <span className="rounded-full bg-danger px-2 py-0.5 text-xs font-semibold text-white">Live</span>}
              {done && <span className="text-xs font-semibold text-success">Done</span>}
            </div>
            <div className={cn("mt-3 line-clamp-2 leading-snug font-semibold", done && "text-muted-foreground")} title={v.title}>
              {v.title}
            </div>
            {session && <div className="mt-0.5 text-xs text-muted-foreground">{session.host}</div>}
            <div className="mt-auto pt-4">
              {session ? (
                joinable ? (
                  <Button asChild size="sm">
                    <a href={session.joinUrl} target="_blank" rel="noopener noreferrer">
                      <Video className="size-3.5" /> Join session
                    </a>
                  </Button>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {now >= end ? "Ended" : `Join opens ${clock(session.startsAt - JOIN_EARLY_MS)}`}
                  </span>
                )
              ) : v.here ? (
                <Button size="sm" variant={isNext ? "default" : "outline"} onClick={() => onOpenHere(v.here!)}>
                  {done ? "Review" : v.verb}
                </Button>
              ) : (
                <Button asChild size="sm" variant={isNext ? "default" : "outline"}>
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
