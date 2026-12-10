import { Link } from "react-router-dom"
import { useNow } from "@/hooks/use-store"
import { trainingDayAt } from "@/domain/schedule"
import { getProgram, scorecardFor } from "@/lib/workbench"

/**
 * The trainee's place in the twelve weeks, at the foot of the sidebar: the
 * current week, its title, and progress across the whole program (the mean of
 * every week's completion, so the current week's work counts as it happens).
 */
export function SidebarJourney({ traineeId }: { traineeId: string }) {
  const now = useNow(60_000)
  const sc = scorecardFor(traineeId, now)
  if (!sc) return null
  const total = sc.weeks.length
  const today = trainingDayAt(sc.cohort, total, getProgram().timetable, now)
  const current = today ? sc.weeks.find((w) => w.week.number === today.weekNumber) : undefined
  const done = sc.weeks.filter((w) => w.complete).length
  const percent = Math.round(sc.weeks.reduce((sum, w) => sum + w.percent, 0) / Math.max(1, total))

  return (
    <Link
      to="/curriculum"
      className="block rounded-xl bg-sidebar-accent/70 p-3.5 ring-1 ring-sidebar-border transition-colors outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring"
    >
      <div className="text-xs font-semibold tracking-wider text-sidebar-foreground/50 uppercase">My journey</div>
      <div className="mt-1.5 text-sm font-semibold text-sidebar-accent-foreground">
        {today ? `Week ${today.weekNumber} of ${total}` : "Program complete"}
      </div>
      {current && <div className="truncate text-xs text-sidebar-foreground/65">{current.week.title}</div>}
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-sidebar-foreground/10" aria-hidden>
        <div className="h-full rounded-full bg-gradient-to-r from-brand-cyan to-brand-blue" style={{ width: `${Math.max(percent, 2)}%` }} />
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-sidebar-foreground/60">
        <span>
          {done} of {total} weeks done
        </span>
        <span className="num">{percent}%</span>
      </div>
    </Link>
  )
}
