import * as React from "react"
import { Link } from "react-router-dom"
import { Check, CheckCircle2, Coffee } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { fmtTime as clock } from "@/lib/format"
import type { DayPlan, PlanBlock, PlanItem } from "@/domain/schedule"
import type { BlockKind, Week } from "@/domain/types"
import type { Scorecard } from "@/lib/workbench"
import { dayProgress, itemDone, JOIN_EARLY_MS } from "./status"
import { taskView, type TaskTarget } from "./tasks"

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "short" })

/** Each kind of task as a calendar event: a coloured edge on a tint, deeper on hover when it opens something. */
const CHIP: Record<"learning" | "lab" | "live" | "assessment", { base: string; hover: string }> = {
  learning: { base: "border-sky-500 bg-sky-500/8", hover: "hover:bg-sky-500/15" },
  lab: { base: "border-emerald-500 bg-emerald-500/8", hover: "hover:bg-emerald-500/15" },
  live: { base: "border-violet-500 bg-violet-500/8", hover: "hover:bg-violet-500/15" },
  assessment: { base: "border-amber-500 bg-amber-500/10", hover: "hover:bg-amber-500/18" },
}

const DOT: Record<keyof typeof CHIP, string> = {
  learning: "bg-sky-500",
  lab: "bg-emerald-500",
  live: "bg-violet-500",
  assessment: "bg-amber-500",
}

const LEGEND: { kind: keyof typeof CHIP; label: string }[] = [
  { kind: "learning", label: "Lessons" },
  { kind: "lab", label: "Practice and labs" },
  { kind: "live", label: "Live sessions" },
  { kind: "assessment", label: "Assessment" },
]

interface Row {
  key: string
  kind: BlockKind
  title: string
  /** Into the day, to order the rows. */
  offset: number
  from: string
  to: string
}

/** The timetable's rows: each block kind at its time of day, in the order the day runs. */
function rowsOf(days: DayPlan[]): Row[] {
  const rows = new Map<string, Row>()
  for (const d of days)
    for (const b of d.blocks) {
      const key = rowKey(b)
      if (!rows.has(key)) rows.set(key, { key, kind: b.kind, title: b.title, offset: b.startsAt - d.date, from: clock(b.startsAt), to: clock(b.endsAt) })
    }
  return [...rows.values()].sort((a, b) => a.offset - b.offset)
}

const rowKey = (b: PlanBlock) => `${b.kind}@${clock(b.startsAt)}`

/**
 * The week as a calendar: the timetable's blocks down the side, the working
 * days across, each task an event in its slot so the same hour lines up from
 * day to day. Today's column is tinted; a finished day carries a green tick.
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
  const rows = rowsOf(days)
  const cols = { gridTemplateColumns: `7.5rem repeat(${days.length}, minmax(0, 1fr))` }

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-xl ring-1 ring-foreground/10">
        <div className="grid min-w-[52rem] bg-card" style={cols}>
          {/* Header: the days */}
          <div className="sticky left-0 z-10 border-b border-foreground/10 bg-muted/50" />
          {days.map((d) => {
            const date = new Date(d.date)
            const isToday = d.date === startOfToday
            const p = sc ? dayProgress(d, sc) : null
            const complete = !!p && p.total > 0 && p.done === p.total
            const isPast = d.date < startOfToday
            const muted = !isToday && (isPast || complete)
            const status = isToday
              ? "Today"
              : complete
                ? "Complete"
                : isPast
                  ? p && p.total > p.done
                    ? "Work left"
                    : "Past"
                  : "Upcoming"
            return (
              <div
                key={d.day}
                aria-current={isToday ? "date" : undefined}
                className={cn(
                  "flex items-center gap-2.5 border-b border-l border-foreground/10 px-3 py-2.5",
                  isToday ? "border-b-2 border-b-primary bg-primary/8" : "bg-muted/50",
                )}
              >
                <span
                  className={cn(
                    "grid w-10 shrink-0 justify-items-center rounded-md py-0.5",
                    isToday ? "bg-primary text-primary-foreground" : muted ? "bg-background/70 text-muted-foreground" : "bg-background text-foreground ring-1 ring-foreground/10",
                  )}
                >
                  <span className="text-xs leading-tight font-semibold uppercase opacity-80">{WEEKDAY.format(date)}</span>
                  <span className="num text-base leading-tight font-semibold">{date.getDate()}</span>
                </span>
                <div className="min-w-0 flex-1 leading-tight">
                  <div className={cn("text-sm font-semibold", muted && "text-muted-foreground")}>Day {d.day}</div>
                  <div
                    className={cn(
                      "text-xs",
                      isToday ? "font-semibold text-primary" : complete ? "text-success" : status === "Work left" ? "text-warning" : "text-muted-foreground",
                    )}
                  >
                    {status}
                  </div>
                </div>
                {complete ? (
                  <CheckCircle2 aria-label="Day complete" className="size-5 shrink-0 text-success" />
                ) : (
                  p &&
                  p.total > 0 && (
                    <span
                      className={cn(
                        "num shrink-0 rounded-full px-1.5 text-xs font-medium",
                        isPast ? "bg-warning-soft text-warning" : "bg-background text-muted-foreground ring-1 ring-foreground/10",
                      )}
                    >
                      {p.done}/{p.total}
                    </span>
                  )
                )}
              </div>
            )
          })}

          {/* Body: one row per block of the timetable */}
          {rows.map((r) =>
            r.kind === "break" ? (
              <React.Fragment key={r.key}>
                <RowHead row={r} />
                <div
                  className="flex items-center justify-center gap-1.5 border-b border-l border-foreground/8 bg-muted/30 py-1.5 text-xs text-muted-foreground"
                  style={{ gridColumn: `span ${days.length}` }}
                >
                  <Coffee className="size-3.5" /> {r.title}
                </div>
              </React.Fragment>
            ) : (
              <React.Fragment key={r.key}>
                <RowHead row={r} />
                {days.map((d) => {
                  const block = d.blocks.find((b) => rowKey(b) === r.key)
                  return (
                    <div
                      key={d.day}
                      className={cn("space-y-1.5 border-b border-l border-foreground/8 p-2", d.date === startOfToday && "bg-primary/4")}
                    >
                      {block?.items.map((item, i) => (
                        <Chip key={i} item={item} block={block} week={week} sc={sc} now={now} onOpenHere={onOpenHere} />
                      ))}
                      {block && block.kind === "live" && block.items.length === 0 && <p className="px-1 text-xs text-muted-foreground">No session</p>}
                    </div>
                  )
                })}
              </React.Fragment>
            ),
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
        {LEGEND.map((l) => (
          <span key={l.kind} className="inline-flex items-center gap-1.5">
            <span className={cn("size-2.5 rounded-sm", DOT[l.kind])} /> {l.label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="grid size-3.5 place-items-center rounded-sm bg-success text-white">
            <Check className="size-2.5" />
          </span>
          Done
        </span>
      </div>
    </div>
  )
}

function RowHead({ row }: { row: Row }) {
  if (row.kind === "break")
    return <div className="num sticky left-0 z-10 border-b border-foreground/8 bg-card px-3 py-1.5 text-xs font-semibold text-muted-foreground">{row.from}</div>
  return (
    <div className="sticky left-0 z-10 border-b border-foreground/8 bg-card px-3 py-2.5">
      <div className="num text-sm font-semibold">
        {row.from}–{row.to}
      </div>
      <div className="text-xs leading-snug text-muted-foreground">{row.title}</div>
    </div>
  )
}

function chipKind(item: PlanItem, block: PlanBlock): keyof typeof CHIP {
  if (item.type === "assessment") return "assessment"
  if (item.type === "session") return "live"
  if (item.type === "practical" || item.type === "lab") return "lab"
  return block.kind === "lab" ? "lab" : "learning"
}

function Chip({
  item,
  block,
  week,
  sc,
  now,
  onOpenHere,
}: {
  item: PlanItem
  block: PlanBlock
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
  // A session at its own time, not the block's, says so.
  const ownTime = session && session.startsAt !== block.startsAt ? `${clock(session.startsAt)} · ` : ""
  const look = CHIP[chipKind(item, block)]
  const opens = !!(v.here || v.href)
  const cls = cn(
    "block w-full rounded-md border-l-[3px] px-2 py-1.5 text-left transition-colors",
    done ? cn("border-success bg-success-soft/50", opens && "hover:bg-success-soft") : cn(look.base, opens && look.hover),
  )
  const body = (
    <>
      <span className={cn("line-clamp-2 text-sm leading-snug font-medium", done && "text-muted-foreground")} title={v.title}>
        {v.title}
      </span>
      <span className={cn("mt-0.5 flex items-center gap-1 text-xs", done ? "font-medium text-success" : "text-muted-foreground")}>
        {done && <Check className="size-3" />}
        {done ? "Done" : `${ownTime}${v.label}`}
      </span>
    </>
  )
  if (v.here)
    return (
      <button type="button" onClick={() => onOpenHere(v.here!)} className={cls}>
        {body}
      </button>
    )
  if (v.href)
    return (
      <Link to={v.href} className={cls}>
        {body}
      </Link>
    )
  return (
    <div className={cls}>
      {body}
      {joinable && (
        <Button asChild size="xs" className="mt-1.5">
          <a href={session!.joinUrl} target="_blank" rel="noopener noreferrer">
            Join
          </a>
        </Button>
      )}
    </div>
  )
}
