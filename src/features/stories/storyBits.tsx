import { CalendarClock, Clock, Quote } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { ToneBadge } from "@/components/wb"
import { cn } from "@/lib/utils"
import { fmtDate } from "@/lib/format"
import type { Tone } from "@/domain/validation/outcome"
import type { Story } from "@/domain/types"
import { DIFFICULTY_LABEL, STORY_KIND_LABEL, STORY_STATUS_LABEL, type StoryStatus } from "@/domain/stories"
import { getProgram } from "@/lib/workbench"

const STATUS_TONE: Record<StoryStatus, Tone> = {
  todo: "info",
  in_review: "warning",
  changes: "danger",
  accepted: "success",
}

export function StoryStatusBadge({ status }: { status: StoryStatus }) {
  return <ToneBadge tone={STATUS_TONE[status]}>{STORY_STATUS_LABEL[status]}</ToneBadge>
}

/** Kind, difficulty, area, week and estimate as a row of badges. */
export function StoryMeta({ story, className }: { story: Story; className?: string }) {
  const area = getProgram().areas.find((a) => a.id === story.area)?.label ?? story.area
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      <Badge variant="outline">{STORY_KIND_LABEL[story.kind]}</Badge>
      <Badge variant="outline">{DIFFICULTY_LABEL[story.difficulty]}</Badge>
      <Badge variant="outline">{area}</Badge>
      <Badge variant="outline">From week {story.week}</Badge>
      <Badge variant="outline" className="gap-1">
        <Clock className="size-3" />~{story.estimatedHours} h
      </Badge>
      {story.custom && <Badge variant="secondary">Written by a trainer</Badge>}
    </div>
  )
}

/** The request as the client tells it, then what "done" means. */
export function StoryBody({ story, showHints = true }: { story: Story; showHints?: boolean }) {
  return (
    <div className="space-y-4">
      <figure className="rounded-lg border-l-4 border-primary/50 bg-muted/50 p-4">
        <Quote className="mb-1 size-4 text-primary/60" aria-hidden />
        <blockquote className="text-sm leading-relaxed">{story.narrative}</blockquote>
        <figcaption className="mt-2 text-xs text-muted-foreground">
          {story.requester}, {story.client}
        </figcaption>
      </figure>
      <div>
        <h3 className="mb-1.5 text-xs font-semibold text-muted-foreground uppercase">Acceptance criteria</h3>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          {story.acceptance.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ol>
      </div>
      {showHints && story.hints.length > 0 && (
        <details className="rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer font-medium">Hints from your trainer</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            {story.hints.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

export function DueLabel({ dueAt, now, done }: { dueAt: number; now: number; done: boolean }) {
  const overdue = !done && dueAt < now
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs", overdue ? "font-medium text-danger" : "text-muted-foreground")}>
      <CalendarClock className="size-3.5" />
      {overdue ? "Overdue since" : "Due"} {fmtDate(dueAt)}
    </span>
  )
}
