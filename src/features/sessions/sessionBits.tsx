import { CalendarDays, Mic, Presentation, Users, Video } from "lucide-react"
import { cn } from "@/lib/utils"
import { fmtDateShort } from "@/lib/format"
import type { AttendanceMark, LiveSession, LiveSessionKind } from "@/domain/records"
import { SESSION_KIND_LABEL } from "@/domain/attendance"

const KIND_ICON: Record<LiveSessionKind, typeof Users> = {
  class: Presentation,
  ama: Mic,
  workshop: Users,
  ceremony: CalendarDays,
}

const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" })
const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "short" })

export function SessionWhen({ s, className }: { s: LiveSession; className?: string }) {
  const start = new Date(s.startsAt)
  return (
    <span className={cn("text-xs text-muted-foreground", className)}>
      {WEEKDAY.format(start)} {fmtDateShort(s.startsAt)} · {TIME.format(start)}–{TIME.format(new Date(s.startsAt + s.minutes * 60_000))}
    </span>
  )
}

/** The kind icon in a tinted square, with the kind's name for assistive technology. */
export function KindIcon({ kind }: { kind: LiveSessionKind }) {
  const Icon = KIND_ICON[kind]
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary" title={SESSION_KIND_LABEL[kind]}>
      <Icon className="size-4" aria-label={SESSION_KIND_LABEL[kind]} />
    </span>
  )
}

export function JoinLink({ url }: { url: string }) {
  if (!url) return null
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90"
    >
      <Video className="size-3.5" /> Join
    </a>
  )
}

const MARK_TONE: Record<AttendanceMark, string> = {
  present: "bg-success-soft text-success",
  late: "bg-warning-soft text-warning",
  absent: "bg-danger-soft text-danger",
  excused: "bg-muted text-muted-foreground",
}

export function MarkChip({ mark }: { mark: AttendanceMark | undefined }) {
  if (!mark) return <span className="text-xs text-muted-foreground">Not marked</span>
  return <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium capitalize", MARK_TONE[mark])}>{mark}</span>
}
