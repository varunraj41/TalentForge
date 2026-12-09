import * as React from "react"
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom"
import {
  ArrowRight,
  BookOpen,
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
import { EmptyNote, LabStatusBadge, Page, PageHeader, Panel, PanelTitle, Stat } from "@/components/wb"
import { cn } from "@/lib/utils"
import { fmtClock, fmtDate, fmtDateTime, plural } from "@/lib/format"
import { findAssessment, findReading, findWeek, lessonHasContent, lessonHref, readingMinutes, watchItems } from "@/domain/content"
import { DocCover } from "@/components/reading"
import { InlinePlayer } from "./InlinePlayer"
import { MediaThumb } from "@/components/media"
import { assessmentGate, type WeekProgress } from "@/domain/scoring"
import { budgetSeconds, canStart, finishedSittings, scoreSitting } from "@/domain/assessment"
import { isCodeQuestion, type Assessment, type Lab, type Resource, type Week } from "@/domain/types"
import { getCurriculum, getSittings, setLessonDone, setPracticalDone } from "@/lib/workbench"
import type { Scorecard } from "@/lib/workbench"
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
          label: "Learn",
          status: wp.lessonsDone === lessons ? "All lessons done" : `${wp.lessonsDone} of ${plural(lessons, "lesson")} done`,
          state: wp.lessonsDone === lessons ? "done" : "todo",
          progress: pct(wp.lessonsDone, lessons),
        }
      : { id: "learn", label: "Learn", status: plural(lessons, "lesson"), state: "todo" },
    {
      id: "explore",
      label: "Further learning",
      status: week.resources.length ? `${plural(week.resources.length, "resource")} to go deeper` : "Nothing extra this week",
      state: "optional",
    },
    wp
      ? {
          id: "practice",
          label: "Daily practice",
          status:
            wp.practicalsDone === wp.practicalsTotal
              ? "All practicals done"
              : `${wp.practicalsDone} of ${plural(wp.practicalsTotal, "practical")} done`,
          state: wp.practicalsDone === wp.practicalsTotal ? "done" : "todo",
          progress: pct(wp.practicalsDone, wp.practicalsTotal),
        }
      : { id: "practice", label: "Daily practice", status: plural(week.practicals.length, "practical"), state: "todo" },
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
  if (!wp) return `${plural(total, "short task")}, one for each working day.`
  const left = total - wp.practicalsDone
  return left === 0 ? "All of this week's practicals are done." : `${plural(left, "short task")} left, one for each working day.`
}

function labsDetail(week: Week, wp: WeekProgress | undefined): string {
  const total = week.labs.length
  if (!wp) return `${plural(total, "hands-on lab")} on a ServiceNow developer instance.`
  const left = total - wp.labsDone
  return left === 0 ? "All labs complete. Review your runs any time." : `${plural(left, "lab")} left to complete on your developer instance.`
}

export function WeekPage() {
  const { weekId = "" } = useParams()
  const [params, setParams] = useSearchParams()
  const { session, sc } = useMe()
  const stepsRef = React.useRef<HTMLDivElement>(null)
  const week = findWeek(getCurriculum(), weekId)
  if (!week) return <Navigate to="/curriculum" replace />

  const isTrainer = session?.role === "trainer" || session?.role === "admin"
  const wp = sc?.weeks.find((w) => w.week.id === week.id)
  const assessment = week.assessmentId ? findAssessment(week.assessmentId) : undefined
  const steps = weekSteps(week, wp, assessment)
  const tab = (steps.some((t) => t.id === params.get("tab")) ? params.get("tab") : "learn") as TabId
  const playId = params.get("play")
  const setPlay = (id: string | null) => setParams(id ? { tab, play: id } : { tab }, { replace: true })
  const playing = playId ? watchItems(week).find((i) => i.id === playId) : undefined

  // From the foot of a section: switch, then bring the path back into view so
  // the new section starts at its top rather than wherever the old one ended.
  const goTo = (id: TabId) => {
    setParams({ tab: id }, { replace: true })
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    stepsRef.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" })
  }

  if (wp && !wp.open) {
    return (
      <Page>
        <PageHeader back={{ to: "/curriculum", label: "Curriculum" }} eyebrow={`Week ${week.number}`} title={week.title} />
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
        back={{ to: "/curriculum", label: "Curriculum" }}
        eyebrow={`Week ${week.number}${isTrainer ? " · trainer preview" : ""}`}
        title={week.title}
        description={week.summary}
        actions={wp && <Badge variant={wp.complete ? "success" : "secondary"}>{wp.complete ? "Week complete" : `${wp.percent}% done`}</Badge>}
      />

      <Panel>
        <PanelTitle>By the end of this week you can</PanelTitle>
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {week.objectives.map((o) => (
            <li key={o} className="flex items-start gap-2 text-sm">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
              {o}
            </li>
          ))}
        </ul>
      </Panel>

      <div ref={stepsRef} className="scroll-mt-4">
        <WeekSteps steps={steps} current={tab} onSelect={(id) => setParams({ tab: id }, { replace: true })} showNext={!!wp && !isTrainer} />
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`step-${tab}`} className="space-y-5">
        {(tab === "learn" || tab === "explore") && playing && (tab === "learn") === !!playing.lesson && (
          <InlinePlayer
            item={playing}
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
        {tab === "practice" && <PracticeTab week={week} sc={sc} traineeId={session?.userId} isTrainer={isTrainer} />}
        {tab === "labs" && <LabsTab labs={week.labs} sc={sc} isTrainer={isTrainer} />}
        {tab === "assessment" && week.assessmentId && <AssessmentTab week={week} wp={wp} traineeId={session?.userId} isTrainer={isTrainer} />}

        {tab === "learn" && (
          <NextStep
            label="Daily practice"
            detail={practiceDetail(week, wp)}
            onGo={() => goTo("practice")}
            secondary={week.resources.length ? { label: "Browse further learning", onGo: () => goTo("explore") } : undefined}
          />
        )}
        {tab === "explore" && <NextStep label="Daily practice" detail={practiceDetail(week, wp)} onGo={() => goTo("practice")} />}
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
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
                    url={l.url}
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
                {reading && <span className="text-[11px] text-muted-foreground">{reading.sections.length} sections</span>}
                {!lessonHasContent(l) && !reading && isTrainer && (
                  <Link to="/trainer/content" className="text-[11px] text-primary hover:underline">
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
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
                <span className="mt-auto flex items-center gap-1.5 pt-2 text-[11px] text-muted-foreground">
                  <Badge variant="outline" className="text-[10px]">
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
        <span className="absolute top-2 right-2 rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
          Now playing
        </span>
      )}
    </div>
  )
}

/* ------------------------------------------------------------- practice -- */

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]

/** One short task per working day, done on the trainee's own instance and ticked off here. */
function PracticeTab({ week, sc, traineeId, isTrainer }: { week: Week; sc: Scorecard | null; traineeId?: string; isTrainer: boolean }) {
  if (!week.practicals.length) return <EmptyNote>No daily practicals this week.</EmptyNote>
  return (
    <ol className="grid gap-3 md:grid-cols-2">
      {week.practicals.map((p) => {
        const done = sc?.evidence.practicalsDone.has(p.id) ?? false
        return (
          <li key={p.id} className={cn("flex flex-col rounded-xl bg-card p-4 ring-1 ring-foreground/10", done && "bg-success-soft/40")}>
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="font-medium tracking-wide uppercase">
                Day {p.day} · {DAY_NAMES[p.day - 1] ?? ""}
              </span>
              <span className="num">~{p.minutes} min</span>
            </div>
            <h3 className="mt-1.5 text-sm font-semibold">{p.title}</h3>
            <p className="mt-1 flex-1 text-sm leading-relaxed text-muted-foreground">{p.task}</p>
            {traineeId && !isTrainer && (
              <label className="mt-3 flex cursor-pointer items-center gap-2 self-start text-xs">
                <Checkbox checked={done} onCheckedChange={(v) => setPracticalDone(traineeId, p.id, v === true)} />
                {done ? "Done" : "Mark as done"}
              </label>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/* ----------------------------------------------------------------- labs -- */

function LabsTab({ labs, sc, isTrainer }: { labs: Lab[]; sc: Scorecard | null; isTrainer: boolean }) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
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
    <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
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
