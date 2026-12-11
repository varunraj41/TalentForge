import * as React from "react"
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom"
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Code2,
  GraduationCap,
  CheckCircle2,
  ExternalLink as ExternalIcon,
  FileText,
  FlaskConical,
  Lightbulb,
  Lock,
  MessagesSquare,
  Video,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { EmptyNote, LabStatusBadge, Page, PageHeader, Panel, PanelTitle, Stat } from "@/components/wb"
import { cn } from "@/lib/utils"
import { fmtClock, fmtDate, fmtDateShort, fmtDateTime, plural } from "@/lib/format"
import { findAssessment, findReading, findWeek, lessonHasContent, lessonHref, readingMinutes, standInFor, watchItems } from "@/domain/content"
import { DocCover } from "@/components/reading"
import { InlinePlayer } from "./InlinePlayer"
import { MediaThumb } from "@/components/media"
import { assessmentGate, type WeekProgress } from "@/domain/scoring"
import { budgetSeconds, canStart, finishedSittings, scoreSitting } from "@/domain/assessment"
import { isCodeQuestion, type Assessment, type Lab, type Resource, type Week } from "@/domain/types"
import { getCurriculum, getLiveSessions, getProgram, getSittings, setLessonDone } from "@/lib/workbench"
import type { Scorecard } from "@/lib/workbench"
import { planWeek, trainingDayAt, type DayPlan } from "@/domain/schedule"
import { DayTasks } from "@/features/today/DayTasks"
import type { TaskTarget } from "@/features/today/tasks"
import { WeekBoard } from "@/features/today/WeekBoard"
import { dayProgress } from "@/features/today/status"
import { PracticeItem } from "@/features/today/PracticeItem"
import { previewCohort } from "@/features/today/previewCohort"
import { useMe } from "./useMe"
import { NextStep, WeekSteps, type WeekStep } from "./WeekSteps"

type TabId = "learn" | "explore" | "practice" | "labs" | "assessment"

const pct = (done: number, total: number) => (total ? Math.round((done / total) * 100) : 0)

/**
 * The week's sections in the order a trainee works them, each with what it
 * holds and how far they have got. Without progress (trainer preview) a step
 * states only what it holds.
 */
function weekSteps(week: Week, wp: WeekProgress | undefined, assessment: Assessment | undefined): WeekStep<TabId>[] {
  const lessons = week.lessons.length
  const labs = week.labs.length
  const steps: WeekStep<TabId>[] = [
    wp
      ? {
          id: "learn",
          label: "Lessons",
          status: wp.lessonsDone === lessons ? "All lessons done" : `${wp.lessonsDone} of ${plural(lessons, "lesson")} done`,
          state: wp.lessonsDone === lessons ? "done" : "todo",
          progress: pct(wp.lessonsDone, lessons),
        }
      : { id: "learn", label: "Lessons", status: plural(lessons, "lesson"), state: "todo" },
    {
      id: "explore",
      label: "Additional resources",
      status: week.resources.length ? `${plural(week.resources.length, "resource")} to go deeper` : "Nothing extra this week",
      state: "optional",
    },
    wp
      ? {
          id: "practice",
          label: "Practice exercises",
          status:
            wp.practicalsDone === wp.practicalsTotal
              ? "All exercises validated"
              : `${wp.practicalsDone} of ${plural(wp.practicalsTotal, "exercise")} validated`,
          state: wp.practicalsDone === wp.practicalsTotal ? "done" : "todo",
          progress: pct(wp.practicalsDone, wp.practicalsTotal),
        }
      : { id: "practice", label: "Practice exercises", status: plural(week.practicals.length, "exercise"), state: "todo" },
    wp
      ? {
          id: "labs",
          label: "Labs",
          status: wp.labsDone === labs ? "All labs complete" : `${wp.labsDone} of ${plural(labs, "lab")} complete`,
          state: wp.labsDone === labs ? "done" : "todo",
          progress: pct(wp.labsDone, labs),
        }
      : { id: "labs", label: "Labs", status: plural(labs, "lab"), state: "todo" },
  ]
  if (assessment) steps.push(assessmentStep(assessment, wp))
  return steps
}

function assessmentStep(a: Assessment, wp: WeekProgress | undefined): WeekStep<TabId> {
  const base = { id: "assessment", label: "Assessment" } as const
  const brief = `${plural(a.questions.length, "question")} · pass ${a.passMark}%${a.proctoring ? " · proctored" : ""}`
  if (!wp) return { ...base, status: brief, state: "todo" }
  const o = wp.assessment
  if (o?.passed) return { ...base, status: `Passed · best ${o.best?.percent ?? 0}%`, state: "done" }
  const gate = assessmentGate(wp)
  if (!gate.open) return { ...base, status: "Locked · finish the lessons first", state: "locked" }
  if (o && o.attempts > 0) {
    return o.attemptsLeft > 0
      ? { ...base, status: `Best ${o.best?.percent ?? 0}% · ${plural(o.attemptsLeft, "attempt")} left`, state: "todo" }
      : { ...base, status: "Not passed · no attempts left", state: "locked" }
  }
  return { ...base, status: `Ready · ${brief}`, state: "todo" }
}

function practiceDetail(week: Week, wp: WeekProgress | undefined): string {
  const total = week.practicals.length
  if (!wp) return `${plural(total, "short exercise")}, one for each working day, each validated on the instance.`
  const left = total - wp.practicalsDone
  return left === 0 ? "All of this week's exercises are validated." : `${plural(left, "exercise")} left to validate, one for each working day.`
}

function labsDetail(week: Week, wp: WeekProgress | undefined): string {
  const total = week.labs.length
  if (!wp) return `${plural(total, "hands-on lab")} on a ServiceNow developer instance.`
  const left = total - wp.labsDone
  return left === 0 ? "All labs complete. Review your runs any time." : `${plural(left, "lab")} left to complete on your developer instance.`
}

const RANGE_END = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" })
const DAY_LONG = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" })

export function WeekPage() {
  const { weekId = "" } = useParams()
  const [params, setParams] = useSearchParams()
  const { session, sc, now } = useMe()
  const stepsRef = React.useRef<HTMLDivElement>(null)
  const [weekOpen, setWeekOpen] = React.useState(false)
  const weekDialog = React.useRef<HTMLDivElement>(null)
  // Set when the week dialog closes because a task was picked from it.
  const pickedTask = React.useRef(false)
  // Arriving with a section named (from Home's plan, or back from a lesson or
  // lab): show that section, and the exercise asked for, not the page's top.
  const arrival = React.useRef(params.has("tab") ? (params.get("item") ?? "") : null)
  React.useEffect(() => {
    const target = arrival.current
    if (target === null) return
    // A frame later: the shell scrolls to the top on navigation, after this effect.
    const raf = requestAnimationFrame(() => {
      const el = (target && document.getElementById(`practical-${target}`)) || stepsRef.current
      el?.scrollIntoView({ block: "start" })
    })
    return () => cancelAnimationFrame(raf)
  }, [])
  const week = findWeek(getCurriculum(), weekId)
  if (!week) return <Navigate to="/curriculum" replace />

  const program = getProgram()
  const isTrainer = session?.role === "trainer" || session?.role === "admin"
  const wp = sc?.weeks.find((w) => w.week.id === week.id)
  const assessment = week.assessmentId ? findAssessment(week.assessmentId) : undefined
  const steps = weekSteps(week, wp, assessment)
  const tab = (steps.some((t) => t.id === params.get("tab")) ? params.get("tab") : "learn") as TabId
  const playId = params.get("play")
  // Merge into the query rather than replace it, so the chosen day survives a change of section.
  const update = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params)
    for (const [k, v] of Object.entries(next)) {
      if (v === null) p.delete(k)
      else p.set(k, v)
    }
    setParams(p, { replace: true })
  }
  const setPlay = (id: string | null) => update({ tab, play: id })
  const playing = playId ? watchItems(week).find((i) => i.id === playId) : undefined

  const cohort = sc?.cohort ?? previewCohort(session, now)
  const days = cohort ? planWeek(week, cohort, program.timetable, getLiveSessions(cohort.id)) : []
  // The day the page leads with: today when it falls in this week; otherwise
  // the first day with work left, else the first day.
  const today = cohort ? trainingDayAt(cohort, getCurriculum().weeks.length, program.timetable, now) : null
  const todayHere = today && !today.upcoming && today.weekNumber === week.number ? today.day : null
  const unfinished = sc ? days.find((d) => dayProgress(d, sc).done < dayProgress(d, sc).total)?.day : undefined
  const focus = days.length ? days[(todayHere ?? unfinished ?? 1) - 1] : undefined
  const focusProgress = focus && sc ? dayProgress(focus, sc) : null
  const weekTasks = sc ? days.map((d) => dayProgress(d, sc)).reduce((a, p) => ({ done: a.done + p.done, total: a.total + p.total }), { done: 0, total: 0 }) : null
  const dates = days.length ? `${fmtDateShort(days[0].date)} – ${RANGE_END.format(new Date(days[days.length - 1].date))}` : ""

  // From the foot of a section: switch, then bring the path back into view so
  // the new section starts at its top rather than wherever the old one ended.
  const goTo = (id: TabId) => {
    update({ tab: id, play: null, item: null })
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    stepsRef.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" })
  }
  // A task from the day row or the week schedule: its section, with the
  // exercise opened or the video playing, scrolled into view once it renders.
  const openHere = (t: TaskTarget) => {
    update({ tab: t.tab, play: t.play ?? null, item: t.item ?? null })
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    requestAnimationFrame(() => {
      const el = (t.item && document.getElementById(`practical-${t.item}`)) || stepsRef.current
      el?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" })
    })
  }

  if (wp && !wp.open) {
    return (
      <Page>
        <PageHeader back={{ to: "/curriculum", label: "Learning plan" }} eyebrow={`Week ${week.number}${dates ? ` · ${dates}` : ""}`} title={week.title} />
        <Panel className="flex items-center gap-3">
          <Lock className="size-5 text-muted-foreground" />
          <p className="text-sm">This week opens on {fmtDate(wp.opensAt)}. Finish the current week in the meantime.</p>
        </Panel>
      </Page>
    )
  }

  return (
    <Page>
      <PageHeader
        back={{ to: "/curriculum", label: "Learning plan" }}
        eyebrow={`Week ${week.number}${dates ? ` · ${dates}` : ""}${isTrainer ? " · trainer preview" : ""}`}
        title={week.title}
        description={week.summary}
        actions={wp && <Badge variant={wp.complete ? "success" : "secondary"}>{wp.complete ? "Week complete" : `${wp.percent}% done`}</Badge>}
      />

      {focus && (
        <section aria-labelledby="day-tasks" className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="day-tasks" className="text-lg font-semibold tracking-tight">
                {focus.day === todayHere ? "Today's tasks" : `Day ${focus.day} tasks`}
              </h2>
              <p className="text-sm text-muted-foreground">
                {DAY_LONG.format(new Date(focus.date))} · day {focus.day} of {days.length}
                {focusProgress && focusProgress.total > 0 && ` · ${focusProgress.done} of ${focusProgress.total} done`}
              </p>
            </div>
            <Dialog open={weekOpen} onOpenChange={setWeekOpen}>
              <DialogTrigger asChild>
                <Button variant="outline">
                  <CalendarDays className="size-4" /> Full week schedule
                </Button>
              </DialogTrigger>
              <DialogContent
                ref={weekDialog}
                // Open on the dialog itself, not its first task, so nothing starts out ringed.
                onOpenAutoFocus={(e) => {
                  e.preventDefault()
                  weekDialog.current?.focus()
                }}
                // Closed by picking a task: stay where that task scrolled to, rather than
                // jumping back to the button. Closed any other way: focus returns as usual.
                onCloseAutoFocus={(e) => {
                  if (pickedTask.current) e.preventDefault()
                  pickedTask.current = false
                }}
                className="max-h-[90dvh] gap-4 overflow-y-auto p-6 sm:max-w-5xl"
              >
                <DialogHeader className="flex-row flex-wrap items-end justify-between gap-x-6 gap-y-1 pr-8">
                  <div className="space-y-1">
                    <DialogTitle className="text-lg font-semibold tracking-tight">
                      Week {week.number} · {week.title}
                    </DialogTitle>
                    <DialogDescription>{isTrainer && cohort ? `${dates} · as scheduled for ${cohort.name}` : dates}</DialogDescription>
                  </div>
                  {weekTasks && weekTasks.total > 0 && (
                    <div className="flex items-center gap-3 text-sm">
                      <span className="text-muted-foreground">
                        <span className="num font-semibold text-foreground">{weekTasks.done}</span> of {weekTasks.total} tasks done
                      </span>
                      <span className="h-2 w-32 overflow-hidden rounded-full bg-muted">
                        <span className="block h-full rounded-full bg-success" style={{ width: `${Math.round((weekTasks.done / weekTasks.total) * 100)}%` }} />
                      </span>
                    </div>
                  )}
                </DialogHeader>
                <div className="@container">
                  <WeekBoard
                    days={days}
                    week={week}
                    sc={sc}
                    now={now}
                    onOpenHere={(t) => {
                      pickedTask.current = true
                      setWeekOpen(false)
                      openHere(t)
                    }}
                  />
                </div>
              </DialogContent>
            </Dialog>
          </div>
          <DayTasks plan={focus} week={week} sc={sc} now={now} onOpenHere={openHere} />
        </section>
      )}

      <details className="group rounded-xl bg-card ring-1 ring-foreground/10 [&_summary::-webkit-details-marker]:hidden">
        <summary className="flex cursor-pointer items-center gap-2 px-5 py-3 text-sm font-semibold">
          <CheckCircle2 className="size-4 text-primary" />
          Learning outcomes
          <span className="font-normal text-muted-foreground">· {plural(week.objectives.length, "outcome")}</span>
          <ArrowRight className="ml-auto size-4 text-muted-foreground transition-transform group-open:rotate-90" />
        </summary>
        <ul className="grid gap-1.5 px-5 pb-4 sm:grid-cols-2">
          {week.objectives.map((o) => (
            <li key={o} className="flex items-start gap-2 text-sm">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
              {o}
            </li>
          ))}
        </ul>
      </details>

      {/* A container, so the materials lay out by the room they have, not the screen. */}
      <div className="@container space-y-5">
        <div ref={stepsRef} className="scroll-mt-4 space-y-3">
          <h2 className="text-lg font-semibold tracking-tight">Course materials</h2>
          <WeekSteps steps={steps} current={tab} onSelect={(id) => update({ tab: id, play: null, item: null })} showNext={!!wp && !isTrainer} />
        </div>

        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`step-${tab}`} className="space-y-5">
          {(tab === "learn" || tab === "explore") && playing && (tab === "learn") === !!playing.lesson && (
            <InlinePlayer
              item={playing}
              standIn={playing.lesson ? standInFor(week, playing.lesson) : undefined}
              watchHref={`/weeks/${week.id}/watch/${playing.id}`}
              done={playing.lesson ? (sc?.evidence.lessonsDone.has(playing.lesson.id) ?? false) : false}
              onDone={
                session && !isTrainer && playing.lesson
                  ? (d) => setLessonDone(session.userId, playing.lesson!.id, d)
                  : undefined
              }
              onClose={() => setPlay(null)}
              isTrainer={isTrainer}
            />
          )}
          {tab === "learn" && <LearnTab week={week} sc={sc} traineeId={session?.userId} isTrainer={isTrainer} playId={playId} onPlay={setPlay} />}
          {tab === "explore" && <ResourcesTab week={week} playId={playId} onPlay={setPlay} />}
          {tab === "practice" && <PracticeTab week={week} sc={sc} days={days} focusId={params.get("item")} />}
          {tab === "labs" && <LabsTab labs={week.labs} sc={sc} isTrainer={isTrainer} />}
          {tab === "assessment" && week.assessmentId && <AssessmentTab week={week} wp={wp} traineeId={session?.userId} isTrainer={isTrainer} />}

          {tab === "learn" && (
            <NextStep
              label="Practice exercises"
              detail={practiceDetail(week, wp)}
              onGo={() => goTo("practice")}
              secondary={week.resources.length ? { label: "Additional resources", onGo: () => goTo("explore") } : undefined}
            />
          )}
          {tab === "explore" && <NextStep label="Practice exercises" detail={practiceDetail(week, wp)} onGo={() => goTo("practice")} />}
          {tab === "practice" && <NextStep label="Labs" detail={labsDetail(week, wp)} onGo={() => goTo("labs")} />}
          {tab === "labs" && assessment && (
            <NextStep
              label="Assessment"
              detail={
                wp && !assessmentGate(wp).open
                  ? assessmentGate(wp).reason
                  : `${assessment.questions.length} questions, timed. Pass mark ${assessment.passMark}%.`
              }
              onGo={() => goTo("assessment")}
            />
          )}
        </div>
      </div>
    </Page>
  )
}

/* ----------------------------------------------------------------- learn -- */

const KIND = {
  video: { icon: Video, label: "Video" },
  reading: { icon: FileText, label: "Reading" },
  example: { icon: Lightbulb, label: "Worked example" },
}

/**
 * The week's lessons as cards. Videos show their thumbnail and play in the
 * player above, on this page; readings and worked examples open the reader.
 */
function LearnTab({
  week,
  sc,
  traineeId,
  isTrainer,
  playId,
  onPlay,
}: {
  week: Week
  sc: Scorecard | null
  traineeId?: string
  isTrainer: boolean
  playId: string | null
  onPlay: (id: string) => void
}) {
  return (
    <ul className="grid gap-4 @lg:grid-cols-2 @4xl:grid-cols-3 @6xl:grid-cols-4">
      {week.lessons.map((l) => {
        const done = sc?.evidence.lessonsDone.has(l.id) ?? false
        const k = KIND[l.kind]
        const reading = l.kind !== "video" ? findReading(l.id) : undefined
        const minutes = reading ? readingMinutes(reading) : l.minutes
        const playing = playId === l.id
        return (
          <li
            key={l.id}
            className={cn("flex flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10", playing && "ring-2 ring-primary")}
          >
            {l.kind === "video" ? (
              <button type="button" onClick={() => onPlay(l.id)} className="group block p-2 pb-0 text-left" aria-label={`Play ${l.title}`}>
                <PlayingOverlay on={playing}>
                  <MediaThumb
                    url={l.url || standInFor(week, l)?.url || ""}
                    thumbnail={l.thumbnail}
                    kind={l.kind}
                    minutes={l.minutes}
                    done={done}
                    className="transition-opacity group-hover:opacity-90"
                  />
                </PlayingOverlay>
              </button>
            ) : (
              <Link to={lessonHref(week.id, l)} className="group block p-2 pb-0" aria-label={`Read ${l.title}`}>
                <DocCover
                  kind={l.kind}
                  excerpt={reading?.intro}
                  minutes={minutes}
                  done={done}
                  className="transition-colors group-hover:from-primary/20"
                />
              </Link>
            )}
            <div className="flex flex-1 flex-col gap-2 p-3">
              {l.kind === "video" ? (
                <button type="button" onClick={() => onPlay(l.id)} className="text-left text-sm leading-snug font-medium hover:underline">
                  {l.title}
                </button>
              ) : (
                <Link to={lessonHref(week.id, l)} className="text-sm leading-snug font-medium hover:underline">
                  {l.title}
                </Link>
              )}
              <div className="mt-auto flex items-center gap-2">
                <Badge variant="outline" className="gap-1">
                  <k.icon className="size-3" />
                  {k.label}
                </Badge>
                {reading && <span className="text-xs text-muted-foreground">{reading.sections.length} sections</span>}
                {!lessonHasContent(l) && !reading && isTrainer && (
                  <Link to="/trainer/content" className="text-xs text-primary hover:underline">
                    Add link
                  </Link>
                )}
                {traineeId && !isTrainer && (
                  <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                    <Checkbox checked={done} onCheckedChange={(v) => setLessonDone(traineeId, l.id, v === true)} />
                    Done
                  </label>
                )}
              </div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/* -------------------------------------------------------------- explore -- */

function ResourcesTab({ week, playId, onPlay }: { week: Week; playId: string | null; onPlay: (id: string) => void }) {
  const videos = week.resources.filter((r) => r.kind === "video")
  const others = week.resources.filter((r) => r.kind !== "video")
  const docs = others.filter((r) => r.kind === "article" || r.kind === "course")
  const forums = others.filter((r) => r.kind === "forum")
  if (!week.resources.length) return <EmptyNote>No further learning for this week yet.</EmptyNote>
  return (
    <div className="space-y-4">
      {videos.length > 0 && (
        <Panel>
          <PanelTitle hint="Hand-picked public videos. Click one to play it here.">Videos</PanelTitle>
          <ul className="grid gap-4 @lg:grid-cols-2 @4xl:grid-cols-3 @6xl:grid-cols-4">
            {videos.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onPlay(r.id)} className="group block w-full text-left" aria-label={`Play ${r.title}`}>
                  <PlayingOverlay on={playId === r.id}>
                    <MediaThumb
                      url={r.url}
                      thumbnail={r.thumbnail}
                      minutes={r.minutes}
                      className={cn("transition-opacity group-hover:opacity-90", playId === r.id && "ring-2 ring-primary")}
                    />
                  </PlayingOverlay>
                  <div className="mt-2 line-clamp-2 text-sm leading-snug font-medium group-hover:underline">{r.title}</div>
                  {r.channel && <div className="mt-0.5 text-xs text-muted-foreground">{r.channel}</div>}
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {docs.length > 0 && (
        <Panel>
          <PanelTitle hint="Official documentation and guides picked for this week. They open in a new tab.">Documentation and guides</PanelTitle>
          <ResourceCards items={docs} />
        </Panel>
      )}
      {forums.length > 0 && (
        <Panel>
          <PanelTitle hint="Where practitioners ask and answer questions. They open in a new tab.">Community and forums</PanelTitle>
          <ResourceCards items={forums} />
        </Panel>
      )}
    </div>
  )
}

const SOURCE_ICON: Partial<Record<Resource["source"], typeof BookOpen>> = {
  "ServiceNow Docs": BookOpen,
  "ServiceNow Developer": Code2,
  "ServiceNow Community": MessagesSquare,
  "ServiceNow University": GraduationCap,
  Reddit: MessagesSquare,
  "Stack Overflow": MessagesSquare,
}

function ResourceCards({ items }: { items: Resource[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {items.map((r) => {
        const Icon = SOURCE_ICON[r.source] ?? (r.kind === "course" ? GraduationCap : FileText)
        let host = ""
        try {
          host = new URL(r.url).hostname.replace(/^www\./, "")
        } catch {
          host = ""
        }
        return (
          <li key={r.id}>
            <a
              href={r.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex h-full gap-3 rounded-xl p-3.5 ring-1 ring-foreground/10 transition-colors hover:bg-muted/60 hover:ring-primary/30"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <Icon className="size-5" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm leading-snug font-medium group-hover:underline">{r.title}</span>
                {r.description && <span className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">{r.description}</span>}
                <span className="mt-auto flex items-center gap-1.5 pt-2 text-xs text-muted-foreground">
                  <Badge variant="outline" className="text-xs">
                    {r.source}
                  </Badge>
                  <span className="truncate">{host}</span>
                  <ExternalIcon className="ml-auto size-3.5 shrink-0" aria-label="Opens in a new tab" />
                </span>
              </span>
            </a>
          </li>
        )
      })}
    </ul>
  )
}

/** Marks the thumbnail whose video is in the player above. */
function PlayingOverlay({ on, children }: { on: boolean; children: React.ReactNode }) {
  return (
    <div className="relative">
      {children}
      {on && (
        <span className="absolute top-2 right-2 rounded bg-primary px-1.5 py-0.5 text-xs font-semibold text-primary-foreground">
          Now playing
        </span>
      )}
    </div>
  )
}

/* ------------------------------------------------------------- practice -- */

/**
 * One exercise per working day, done on the trainee's own instance and
 * validated here. The exercise named in the link (`focusId`) starts open.
 */
function PracticeTab({ week, sc, days, focusId }: { week: Week; sc: Scorecard | null; days: DayPlan[]; focusId: string | null }) {
  if (!week.practicals.length) return <EmptyNote>No practice exercises this week.</EmptyNote>
  return (
    <ol className="space-y-3">
      {week.practicals.map((p) => (
        <li
          key={p.id}
          id={`practical-${p.id}`}
          className={cn("scroll-mt-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10", p.id === focusId && "ring-2 ring-primary")}
        >
          <div className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Day {p.day}
            {days[p.day - 1] && ` · ${DAY_LABEL.format(new Date(days[p.day - 1].date))}`}
          </div>
          <PracticeItem
            practical={p}
            profile={sc?.profile ?? null}
            done={sc?.evidence.practicalsDone.has(p.id) ?? false}
            defaultOpen={p.id === focusId}
          />
        </li>
      ))}
    </ol>
  )
}

const DAY_LABEL = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short" })

/* ----------------------------------------------------------------- labs -- */

function LabsTab({ labs, sc, isTrainer }: { labs: Lab[]; sc: Scorecard | null; isTrainer: boolean }) {
  return (
    <div className="grid gap-3 @xl:grid-cols-2">
      {labs.map((lab) => {
        const o = sc?.evidence.labs[lab.id]
        const body = (
          <>
            <div className="flex items-start justify-between gap-2">
              <span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary">
                <FlaskConical className="size-4" />
              </span>
              {o && <LabStatusBadge status={o.status} />}
            </div>
            <h3 className="mt-2.5 text-sm font-semibold">{lab.title}</h3>
            <p className="mt-1 line-clamp-3 text-xs text-muted-foreground">{lab.brief}</p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <Badge variant="outline">
                {lab.validation.type === "api"
                  ? `Automated validation · ${lab.validation.assignment}`
                  : "Trainer review"}
              </Badge>
              {lab.estimatedHours && <Badge variant="outline">~{lab.estimatedHours} h</Badge>}
            </div>
          </>
        )
        return isTrainer ? (
          <Panel key={lab.id} className="p-4">
            {body}
            <ol className="mt-3 list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
              {lab.tasks.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ol>
          </Panel>
        ) : (
          <Link
            key={lab.id}
            to={`/labs/${lab.id}`}
            className="block rounded-xl bg-card p-4 ring-1 ring-foreground/10 transition-shadow hover:ring-primary/40"
          >
            {body}
            <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary">
              Open lab <ArrowRight className="size-3.5" />
            </span>
          </Link>
        )
      })}
    </div>
  )
}

/* ----------------------------------------------------------- assessment -- */

function AssessmentTab({
  week,
  wp,
  traineeId,
  isTrainer,
}: {
  week: Week
  wp?: WeekProgress
  traineeId?: string
  isTrainer: boolean
}) {
  const a = week.assessmentId ? findAssessment(week.assessmentId) : undefined
  if (!a) return null
  const all = getSittings()
  const done = traineeId && !isTrainer ? finishedSittings(all, a.id, traineeId) : []
  const gate = wp ? assessmentGate(wp) : { open: false, reason: "Trainer preview" }
  const check = traineeId && !isTrainer ? canStart(all, a, traineeId, gate) : null
  const active = traineeId ? all.find((s) => s.assessmentId === a.id && s.traineeId === traineeId && s.finishedAt === null) : undefined

  return (
    <div className="grid gap-4 @3xl:grid-cols-[1.5fr_1fr]">
      <Panel>
        <PanelTitle hint="Timed, one question at a time, no going back.">{a.title}</PanelTitle>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Questions" value={a.questions.length} />
          <Stat
            label="Time"
            value={fmtClock(budgetSeconds(a))}
            hint={a.questions.some((q) => q.seconds) ? "includes coding time" : `${a.secondsPerQuestion}s per question`}
          />
          <Stat label="Pass mark" value={`${a.passMark}%`} />
          <Stat label="Attempts" value={isTrainer ? a.maxAttempts : `${done.length}/${a.maxAttempts}`} />
        </div>
        <ul className="mt-4 space-y-1.5 text-xs text-muted-foreground">
          <li>The clock runs for the whole sitting and does not pause, even if you leave the page.</li>
          <li>Each question is answered or skipped; you cannot return to it.</li>
          <li>Leaving the tab or window is noted on your result for your trainer.</li>
          {a.questions.some(isCodeQuestion) && (
            <li>Includes {plural(a.questions.filter(isCodeQuestion).length, "coding question")}: write one JavaScript function, marked on its tests.</li>
          )}
          {a.proctoring && (
            <li>Proctored: {[a.proctoring.camera && "camera on with a live self-view (never recorded)", a.proctoring.fullscreen && "full screen"].filter(Boolean).join(" and ")}.</li>
          )}
        </ul>
        {!isTrainer && (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {active ? (
              <Button asChild>
                <Link to={`/assessments/${a.id}`}>
                  Resume sitting <ArrowRight className="size-4" />
                </Link>
              </Button>
            ) : check?.ok ? (
              <Button asChild>
                <Link to={`/assessments/${a.id}`}>
                  {check.attempt === 1 ? "Start assessment" : `Start attempt ${check.attempt}`} <ArrowRight className="size-4" />
                </Link>
              </Button>
            ) : (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Lock className="size-4" />
                {check && !check.ok ? check.reason : gate.reason}
              </p>
            )}
          </div>
        )}
      </Panel>
      {!isTrainer && (
        <Panel>
          <PanelTitle>Your sittings</PanelTitle>
          {done.length === 0 ? (
            <EmptyNote>Not taken yet.</EmptyNote>
          ) : (
            <ul className="space-y-2">
              {done.map((s) => {
                const score = scoreSitting(s, a)
                return (
                  <li key={s.id}>
                    <Link
                      to={`/assessments/${a.id}/result/${s.id}`}
                      className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
                    >
                      <span className="flex-1">
                        Attempt {s.attempt}
                        <span className="block text-xs text-muted-foreground">{fmtDateTime(s.finishedAt ?? s.startedAt)}</span>
                      </span>
                      <span className="num font-semibold">{score.percent}%</span>
                      <Badge variant={score.passed ? "success" : "destructive"}>{score.passed ? "Passed" : "Not passed"}</Badge>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      )}
    </div>
  )
}
