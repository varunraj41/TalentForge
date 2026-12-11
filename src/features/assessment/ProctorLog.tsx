import { AppWindow, Camera, CameraOff, Clock, CornerDownLeft, EyeOff, Flag, Maximize, Minimize, Play, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { fmtClock } from "@/lib/format"
import type { ProctorEventKind, Sitting } from "@/domain/assessment"

type Tone = "lapse" | "back" | "info"
type RowKind = ProctorEventKind | "started" | "submitted" | "expired"

const KIND: Record<RowKind, { icon: LucideIcon; label: string; tone: Tone }> = {
  started: { icon: Play, label: "Sitting started", tone: "info" },
  hidden: { icon: EyeOff, label: "Switched tab or minimised", tone: "lapse" },
  blur: { icon: AppWindow, label: "Window lost focus", tone: "lapse" },
  returned: { icon: CornerDownLeft, label: "Back on the sitting", tone: "back" },
  fullscreenExit: { icon: Minimize, label: "Left full screen", tone: "lapse" },
  fullscreenEnter: { icon: Maximize, label: "Back in full screen", tone: "back" },
  cameraOff: { icon: CameraOff, label: "Camera went off", tone: "lapse" },
  cameraOn: { icon: Camera, label: "Camera back on", tone: "back" },
  submitted: { icon: Flag, label: "Submitted", tone: "info" },
  expired: { icon: Clock, label: "Time ran out", tone: "info" },
}

const TONE: Record<Tone, string> = {
  lapse: "bg-warning-soft text-warning",
  back: "bg-success-soft text-success",
  info: "bg-muted text-muted-foreground",
}

const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" })

interface Row {
  key: string
  kind: RowKind
  at: number
  question?: number
}

/** The sitting's start, its logged events, and its end once it has one. */
function rows(s: Sitting): Row[] {
  const out: Row[] = [{ key: "start", kind: "started", at: s.startedAt }]
  ;(s.events ?? []).forEach((e, i) => out.push({ key: `e${i}`, kind: e.kind, at: e.at, question: e.question }))
  if (s.finishedAt !== null && s.endedBy) out.push({ key: "end", kind: s.endedBy, at: s.finishedAt })
  return out
}

/**
 * A sitting's proctoring log: when each lapse happened, on which question,
 * and when it was put right. Live during the sitting (newest first), and on
 * the result for the trainee and trainer (in order).
 */
export function ProctorLog({ sitting, newestFirst = false, className }: { sitting: Sitting; newestFirst?: boolean; className?: string }) {
  const list = rows(sitting)
  if (newestFirst) list.reverse()
  return (
    <ol className={cn("divide-y divide-foreground/8", className)}>
      {list.map((r) => {
        const k = KIND[r.kind]
        const elapsed = Math.max(0, Math.round((r.at - sitting.startedAt) / 1000))
        return (
          <li key={r.key} className="flex items-start gap-2.5 py-2">
            <span className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-md", TONE[k.tone])}>
              <k.icon className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className={cn("text-sm leading-snug", k.tone === "lapse" && "font-medium")}>{k.label}</div>
              <div className="num text-xs text-muted-foreground">
                {TIME.format(new Date(r.at))}
                {r.kind !== "started" && ` · ${fmtClock(elapsed)} in`}
                {r.question !== undefined && r.question < sitting.questionIds.length && ` · Q${r.question + 1}`}
              </div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
