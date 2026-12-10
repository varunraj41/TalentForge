import type { ReactNode } from "react"
import { Link } from "react-router-dom"
import {
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Coffee,
  Dumbbell,
  FileText,
  FlaskConical,
  Library,
  Lightbulb,
  PlayCircle,
  Radio,
  Video,
  type LucideIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { LabStatusBadge } from "@/components/wb"
import { cn } from "@/lib/utils"
import { fmtTime as clock, plural } from "@/lib/format"
import { findAssessment, findReading, lessonHref, practiceHref, readingMinutes } from "@/domain/content"
import { SESSION_KIND_LABEL } from "@/domain/attendance"
import type { DayPlan, PlanBlock, PlanItem } from "@/domain/schedule"
import type { BlockKind, Lab, Lesson, Practical, Week } from "@/domain/types"
import type { LiveSession } from "@/domain/records"
import { latestPracticeCheck, type Scorecard } from "@/lib/workbench"
import { MarkChip } from "@/features/sessions/sessionBits"
import { blockStatus, itemDone, JOIN_EARLY_MS, type BlockStatus } from "./status"

const KIND: Record<BlockKind, { icon: LucideIcon; tile: string; hint: string }> = {
  learning: { icon: BookOpen, tile: "bg-sky-500/12 text-sky-700 dark:text-sky-300", hint: "Lessons, reading and worked examples" },
  lab: { icon: FlaskConical, tile: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300", hint: "Build and validate on your developer instance" },
  live: { icon: Video, tile: "bg-violet-500/12 text-violet-700 dark:text-violet-300", hint: "Instructor-led, online" },
  assessment: { icon: ClipboardCheck, tile: "bg-amber-500/15 text-amber-800 dark:text-amber-300", hint: "Timed, one question at a time" },
  break: { icon: Coffee, tile: "bg-muted text-muted-foreground", hint: "" },
}

const STATUS: Record<Exclude<BlockStatus, "free">, { label: string; className: string }> = {
  completed: { label: "Completed", className: "bg-success-soft text-success" },
  now: { label: "Now", className: "bg-primary text-primary-foreground" },
  unfinished: { label: "Not finished", className: "bg-warning-soft text-warning" },
  ended: { label: "Ended", className: "bg-muted text-muted-foreground" },
  later: { label: "Scheduled", className: "bg-muted text-muted-foreground" },
}

function duration(ms: number): string {
  const m = Math.round(ms / 60_000)
  if (m < 60) return `${m} min`
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`
}

/**
 * One training day as a timetable: each block at its time, what it holds, and
 * (for a trainee) how far they have got. The block in progress is marked Now.
 * Without a scorecard it is a preview: the plan without progress or actions.
 */
export function DaySchedule({ plan, week, sc, now }: { plan: DayPlan; week: Week; sc: Scorecard | null; now: number }) {
  return (
    <ol className="space-y-3">
      {plan.blocks.map((b) => {
        const status = blockStatus(b, sc, now)
        return (
          <li key={`${b.kind}-${b.startsAt}`} className="grid grid-cols-[3.75rem_1fr] gap-3 sm:grid-cols-[4.5rem_1fr] sm:gap-4">
            <div className={cn("pt-3.5 text-right", status === "now" && "text-primary")}>
              <div className="num text-sm font-semibold">{clock(b.startsAt)}</div>
              <div className="num text-xs text-muted-foreground">{clock(b.endsAt)}</div>
            </div>
            {b.kind === "break" ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground">
                <Coffee className="size-4" /> {b.title} · {duration(b.endsAt - b.startsAt)}
              </div>
            ) : (
              <Block block={b} status={status} week={week} sc={sc} now={now} />
            )}
          </li>
        )
      })}
    </ol>
  )
}

function Block({ block, status, week, sc, now }: { block: PlanBlock; status: BlockStatus; week: Week; sc: Scorecard | null; now: number }) {
  const k = KIND[block.kind]
  const s = status === "free" ? null : STATUS[status]
  return (
    <section
      className={cn(
        "overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10",
        status === "now" && "shadow-md ring-2 ring-primary",
        status === "completed" && "ring-success/30",
      )}
    >
      <header className={cn("flex items-center gap-3 px-4 py-3", block.items.length > 0 && "border-b border-foreground/8")}>
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", k.tile)}>
          <k.icon className="size-4.5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-base leading-tight font-semibold">{block.title}</h3>
          <p className="text-xs text-muted-foreground">
            {duration(block.endsAt - block.startsAt)} · {k.hint}
          </p>
        </div>
        {sc && s && (
          <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", s.className)}>
            {status === "completed" && <CheckCircle2 className="size-3.5" />}
            {status === "now" && <span className="size-1.5 animate-pulse rounded-full bg-primary-foreground" />}
            {s.label}
          </span>
        )}
      </header>
      {block.kind === "live" && block.items.length === 0 ? (
        <p className="px-4 pb-3.5 text-sm text-muted-foreground">No live session is scheduled. Use this time for your lab.</p>
      ) : (
        <ul className="divide-y divide-foreground/8">
          {block.items.map((item) => (
            <li key={itemKey(item)} className="px-4 py-3.5">
              <Item item={item} week={week} sc={sc} now={now} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function itemKey(i: PlanItem): string {
  switch (i.type) {
    case "lesson":
      return i.lesson.id
    case "practical":
      return i.practical.id
    case "lab":
      return i.lab.id
    case "session":
      return i.session.id
    case "assessment":
      return i.assessmentId
    case "revision":
      return "revision"
  }
}

function Item({ item, week, sc, now }: { item: PlanItem; week: Week; sc: Scorecard | null; now: number }) {
  const done = sc ? itemDone(item, sc) === true : false
  switch (item.type) {
    case "lesson":
      return <LessonRow lesson={item.lesson} week={week} done={done} tracked={!!sc} />
    case "practical":
      return <PracticeRow practical={item.practical} week={week} sc={sc} done={done} />
    case "lab":
      return <LabRow lab={item.lab} sc={sc} />
    case "session":
      return <SessionRow session={item.session} sc={sc} now={now} />
    case "assessment":
      return <AssessmentRow assessmentId={item.assessmentId} week={week} sc={sc} />
    case "revision":
      return (
        <Row
          icon={Library}
          tile="bg-sky-500/10 text-sky-700 dark:text-sky-300"
          title="Revision and additional resources"
          meta="Revise this week's lessons, then go deeper with the recommended videos and documentation."
          action={
            <Button asChild size="sm" variant="outline">
              <Link to={`/weeks/${week.id}?tab=explore`}>Open resources</Link>
            </Button>
          }
        />
      )
  }
}

function Row({
  icon: Icon,
  tile,
  title,
  meta,
  detail,
  done,
  action,
}: {
  icon: LucideIcon
  tile: string
  title: ReactNode
  meta: ReactNode
  detail?: ReactNode
  done?: boolean
  action?: ReactNode
}) {
  return (
    <div className="flex items-start gap-3">
      <span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg", done ? "bg-success-soft text-success" : tile)}>
        {done ? <CheckCircle2 className="size-4" /> : <Icon className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="font-medium">{title}</div>
            <div className="text-xs text-muted-foreground">{meta}</div>
          </div>
          {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </div>
        {detail && <p className="mt-1.5 text-sm text-muted-foreground">{detail}</p>}
      </div>
    </div>
  )
}

/** A day's exercise: done and validated on the week's Practice section, which this opens at the exercise. */
function PracticeRow({ practical, week, sc, done }: { practical: Practical; week: Week; sc: Scorecard | null; done: boolean }) {
  const latest = sc ? latestPracticeCheck(sc.profile.id, practical.id) : undefined
  return (
    <Row
      icon={Dumbbell}
      tile="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
      title={practical.title}
      meta={`Practice exercise · ${practical.minutes} min${sc && done ? " · validated" : ""}`}
      detail={practical.task}
      done={!!sc && done}
      action={
        sc ? (
          <Button asChild size="sm" variant={done ? "ghost" : "default"}>
            <Link to={practiceHref(week.id, practical.id)}>{done ? "Review" : latest && !latest.passed ? "Fix and revalidate" : "Start"}</Link>
          </Button>
        ) : undefined
      }
    />
  )
}

const LESSON_KIND = {
  video: { icon: PlayCircle, label: "Video lesson", verb: "Watch" },
  reading: { icon: FileText, label: "Reading", verb: "Read" },
  example: { icon: Lightbulb, label: "Worked example", verb: "Read" },
}

function LessonRow({ lesson, week, done, tracked }: { lesson: Lesson; week: Week; done: boolean; tracked: boolean }) {
  const k = LESSON_KIND[lesson.kind]
  const reading = lesson.kind !== "video" ? findReading(lesson.id) : undefined
  const minutes = reading ? readingMinutes(reading) : lesson.minutes
  const href = lessonHref(week.id, lesson)
  return (
    <Row
      icon={k.icon}
      tile="bg-sky-500/10 text-sky-700 dark:text-sky-300"
      title={lesson.title}
      meta={`${k.label}${minutes ? ` · ${minutes} min` : ""}${tracked && done ? " · completed" : ""}`}
      done={tracked && done}
      action={
        <Button asChild size="sm" variant={tracked && done ? "ghost" : "outline"}>
          <Link to={href}>{tracked && done ? "Review" : k.verb}</Link>
        </Button>
      }
    />
  )
}

function LabRow({ lab, sc }: { lab: Lab; sc: Scorecard | null }) {
  const o = sc?.evidence.labs[lab.id]
  return (
    <Row
      icon={FlaskConical}
      tile="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
      title={lab.title}
      meta={`Lab${lab.estimatedHours ? ` · about ${lab.estimatedHours} h across the week` : ""} · ${lab.validation.type === "api" ? "automated validation" : "trainer review"}`}
      action={
        sc ? (
          <>
            {o && <LabStatusBadge status={o.status} />}
            <Button asChild size="sm" variant="outline">
              <Link to={`/labs/${lab.id}`}>Open lab</Link>
            </Button>
          </>
        ) : undefined
      }
    />
  )
}

function SessionRow({ session, sc, now }: { session: LiveSession; sc: Scorecard | null; now: number }) {
  const end = session.startsAt + session.minutes * 60_000
  const joinable = now >= session.startsAt - JOIN_EARLY_MS && now < end && !!session.joinUrl
  const live = now >= session.startsAt && now < end
  const mark = sc ? session.attendance[sc.profile.id] : undefined
  return (
    <Row
      icon={Video}
      tile="bg-violet-500/10 text-violet-700 dark:text-violet-300"
      title={
        <span className="flex flex-wrap items-center gap-2">
          {session.title}
          {live && (
            <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">
              <Radio className="size-3" /> Live
            </span>
          )}
        </span>
      }
      meta={`${SESSION_KIND_LABEL[session.kind]} · ${session.host}`}
      action={
        sc && now >= end ? (
          <MarkChip mark={mark} />
        ) : joinable ? (
          <Button asChild size="sm">
            <a href={session.joinUrl} target="_blank" rel="noopener noreferrer">
              <Video className="size-3.5" /> Join session
            </a>
          </Button>
        ) : sc ? (
          <span className="text-right text-xs text-muted-foreground">
            Join opens
            <br />
            <span className="num">{clock(session.startsAt - JOIN_EARLY_MS)}</span>
          </span>
        ) : undefined
      }
    />
  )
}

function AssessmentRow({ assessmentId, week, sc }: { assessmentId: string; week: Week; sc: Scorecard | null }) {
  const a = findAssessment(assessmentId)
  if (!a) return null
  const o = sc?.weeks.find((w) => w.week.id === week.id)?.assessment
  return (
    <Row
      icon={ClipboardCheck}
      tile="bg-amber-500/12 text-amber-800 dark:text-amber-300"
      title={a.title}
      meta={`${plural(a.questions.length, "question")} · pass mark ${a.passMark}%${o?.best ? ` · best ${o.best.percent}%` : ""}`}
      done={!!o?.passed}
      action={
        sc ? (
          <Button asChild size="sm" variant={o?.passed ? "ghost" : "outline"}>
            <Link to={`/weeks/${week.id}?tab=assessment`}>{o?.passed ? "View result" : "Go to assessment"}</Link>
          </Button>
        ) : undefined
      }
    />
  )
}
