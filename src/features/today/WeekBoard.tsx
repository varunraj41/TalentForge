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

type ChipKind = "learning" | "lab" | "live" | "assessment"

/** Each kind of task as a calendar event: a coloured edge on a light tint, deeper on hover when it opens something. */
const CHIP: Record<ChipKind, { base: string; hover: string; dot: string; label: string }> = {
  learning: { base: "border-sky-500 bg-sky-500/7", hover: "hover:bg-sky-500/14", dot: "bg-sky-500", label: "Lessons" },
  lab: { base: "border-emerald-500 bg-emerald-500/7", hover: "hover:bg-emerald-500/14", dot: "bg-emerald-500", label: "Practice and labs" },
  live: { base: "border-violet-500 bg-violet-500/7", hover: "hover:bg-violet-500/14", dot: "bg-violet-500", label: "Live sessions" },
  assessment: { base: "border-amber-500 bg-amber-500/10", hover: "hover:bg-amber-500/18", dot: "bg-amber-500", label: "Assessment" },
}

/** A short name for each row of the timetable. */
const ROW_LABEL: Record<BlockKind, string> = {
  learning: "Learning",
  lab: "Lab",
  live: "Live",
  assessment: "Assessment",
  break: "Lunch",
}

interface Row {
  key: string
  kind: BlockKind
  title: string
  /** Into the day, to order the rows. */
  offset: number
  from: string
}

const rowKey = (b: PlanBlock) => `${b.kind}@${clock(b.startsAt)}`

/** The timetable's rows: each block kind at its time of day, in the order the day runs. */
function rowsOf(days: DayPlan[]): Row[] {
  const rows = new Map<string, Row>()
  for (const d of days)
    for (const b of d.blocks) {
      const key = rowKey(b)
      if (!rows.has(key)) rows.set(key, { key, kind: b.kind, title: b.title, offset: b.startsAt - d.date, from: clock(b.startsAt) })
    }
  return [...rows.values()].sort((a, b) => a.offset - b.offset)
}

/**
 * The week as a calendar: the timetable's times down the side, the working
 * days across, each task a small event in its slot so the same hour lines up
 * from day to day. Today's column is tinted; finished work is greyed out with
 * a green tick, so what is left stands out.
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
  const cols = { gridTemplateColumns: `6.25rem repeat(${days.length}, minmax(0, 1fr))` }

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-xl ring-1 ring-foreground/10">
        <div className="grid min-w-[46rem] bg-card" style={cols}>
          <div className="border-b border-foreground/10 bg-muted/40" />
          {days.map((d) => {
            const date = new Date(d.date)
            const isToday = d.date === startOfToday
            const p = sc ? dayProgress(d, sc) : null
            const complete = !!p && p.total > 0 && p.done === p.total
            const muted = !isToday && (d.date < startOfToday || complete)
            return (
              <div
                key={d.day}
                aria-current={isToday ? "date" : undefined}
                className={cn(
                  "flex items-center gap-2 border-b border-l border-foreground/10 px-3 py-2",
                  isToday ? "border-b-2 border-b-primary bg-primary/8" : "bg-muted/40",
                )}
              >
                <span className={cn("text-xs font-medium uppercase", isToday ? "text-primary" : "text-muted-foreground")}>{WEEKDAY.format(date)}</span>
                <span className={cn("num text-sm font-semibold", isToday ? "text-primary" : muted && "text-muted-foreground")}>{date.getDate()}</span>
                {isToday && <span className="rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">Today</span>}
                {complete && <CheckCircle2 aria-label="Day complete" className="ml-auto size-4 text-success" />}
              </div>
            )
          })}

          {rows.map((r) =>
            r.kind === "break" ? (
              <React.Fragment key={r.key}>
                <RowHead row={r} />
                <div
                  className="flex items-center justify-center gap-1.5 border-b border-l border-foreground/8 bg-muted/30 py-1 text-xs text-muted-foreground"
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
                    <div key={d.day} className={cn("space-y-1 border-b border-l border-foreground/8 p-1.5", d.date === startOfToday && "bg-primary/4")}>
                      {block?.items.map((item, i) => (
                        <Chip key={i} item={item} block={block} week={week} sc={sc} now={now} onOpenHere={onOpenHere} />
                      ))}
                    </div>
                  )
                })}
              </React.Fragment>
            ),
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {(Object.keys(CHIP) as ChipKind[]).map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5">
            <span className={cn("size-2 rounded-full", CHIP[k].dot)} /> {CHIP[k].label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <Check className="size-3.5 text-success" /> Done
        </span>
      </div>
    </div>
  )
}

function RowHead({ row }: { row: Row }) {
  const isBreak = row.kind === "break"
  return (
    <div className={cn("border-b border-foreground/8 px-3", isBreak ? "py-1" : "py-2")}>
      <div className={cn("num text-xs font-semibold", isBreak && "text-muted-foreground")}>{row.from}</div>
      {!isBreak && <div className="text-xs text-muted-foreground">{ROW_LABEL[row.kind]}</div>}
    </div>
  )
}

function chipKind(item: PlanItem, block: PlanBlock): ChipKind {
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
  const look = CHIP[chipKind(item, block)]
  const opens = !!(v.here || v.href)
  const cls = cn(
    "flex w-full items-start gap-1.5 rounded-md border-l-[3px] px-2 py-1.5 text-left text-xs leading-snug font-medium transition-colors",
    done ? cn("border-foreground/15 bg-muted/60 text-muted-foreground", opens && "hover:bg-muted") : cn(look.base, opens && look.hover),
  )
  const label = `${v.label}: ${v.title}${done ? " (done)" : ""}`
  const body = (
    <>
      {done && <Check aria-hidden className="mt-px size-3.5 shrink-0 text-success" />}
      <span className="line-clamp-2 min-w-0">{v.title}</span>
    </>
  )
  if (v.here)
    return (
      <button type="button" title={label} aria-label={label} onClick={() => onOpenHere(v.here!)} className={cls}>
        {body}
      </button>
    )
  if (v.href)
    return (
      <Link to={v.href} title={label} aria-label={label} className={cls}>
        {body}
      </Link>
    )
  return (
    <div title={label} className={cls}>
      {done && <Check aria-hidden className="mt-px size-3.5 shrink-0 text-success" />}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2">{v.title}</span>
        {joinable && (
          <Button asChild size="xs" className="mt-1 w-full">
            <a href={session!.joinUrl} target="_blank" rel="noopener noreferrer">
              Join
            </a>
          </Button>
        )}
      </span>
    </div>
  )
}
