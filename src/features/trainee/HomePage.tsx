import type { ReactNode } from "react"
import { Link, useSearchParams } from "react-router-dom"
import {
  ArrowRight,
  Award,
  BadgeCheck,
  CheckCircle2,
  Flag,
  MessagesSquare,
  PlayCircle,
  Target,
  UserCheck,
  Users,
  Video,
  type LucideIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { IconChip, Page, Panel, PanelTitle, ReadinessBadge, ScoreBar, type ChipTone } from "@/components/wb"
import { ProgressRing } from "@/components/ProgressRing"
import { cn } from "@/lib/utils"
import { fmtTime as clock, plural } from "@/lib/format"
import { planWeek, trainingDayAt, type DayPlan, type PlanBlock, type PlanItem } from "@/domain/schedule"
import type { Week } from "@/domain/types"
import { lessonHref, practiceHref } from "@/domain/content"
import { getCurriculum, getLiveSessions, getProgram, type Scorecard } from "@/lib/workbench"
import { InstanceCard } from "@/features/lab/InstanceCard"
import { DaySchedule } from "@/features/today/DaySchedule"
import { WeekStrip } from "@/features/today/WeekStrip"
import { dayProgress, itemDone } from "@/features/today/status"
import { useMe } from "./useMe"

const LONG_DATE = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "long" })
const WEEKDAY_SHORT = new Intl.DateTimeFormat("en-GB", { weekday: "short" })

function greeting(now: number): string {
  const h = new Date(now).getHours()
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"
}

/**
 * Today: what the trainee does today, hour by hour, and where they stand
 * overall. The landing page after sign-in.
 */
export function HomePage() {
  const program = getProgram()
  const { sc, now } = useMe()
  const [params, setParams] = useSearchParams()
  if (!sc) return null
  const { profile, cohort, weeks } = sc
  const first = profile.name.split(" ")[0]
  const today = trainingDayAt(cohort, weeks.length, program.timetable, now)

  if (!today) return <ProgramComplete sc={sc} first={first} now={now} />

  const week = getCurriculum().weeks.find((w) => w.number === today.weekNumber)!
  const wp = weeks.find((w) => w.week.number === today.weekNumber)!
  const days = planWeek(week, cohort, program.timetable, getLiveSessions(cohort.id))
  const asked = Number(params.get("day"))
  const selected = asked >= 1 && asked <= days.length ? asked : today.day
  const plan = days[selected - 1]
  const isToday = !today.upcoming && selected === today.day
  const completedWeeks = weeks.filter((w) => w.complete).length

  const next = nextUp(plan, sc)
  const progress = dayProgress(plan, sc)

  return (
    <Page>
      <Hero
        first={first}
        cohortName={cohort.name}
        now={now}
        week={week}
        weekPercent={wp.percent}
        next={next}
        progress={progress}
        isToday={isToday}
        line={
          today.upcoming ? (
            <>No training today. Your next training day is {WEEKDAY.format(new Date(today.date))}, week {week.number}.</>
          ) : (
            <>
              Week {week.number} of {weeks.length} · {week.title} · day {today.day} of {program.timetable.workingDays}
            </>
          )
        }
        dayLabel={today.upcoming ? `Starts ${WEEKDAY.format(new Date(today.date))}` : `Day ${today.day} of ${program.timetable.workingDays}`}
      />

      <Overview sc={sc} completedWeeks={completedWeeks} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] 2xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Panel className="space-y-4">
          <PanelTitle hint={LONG_DATE.format(new Date(plan.date))}>
            {isToday ? "Today's plan" : `${WEEKDAY.format(new Date(plan.date))}'s plan`}
          </PanelTitle>
          <WeekStrip
            days={days}
            selected={selected}
            today={today.upcoming ? null : today.date}
            onSelect={(d) => setParams(d === today.day ? {} : { day: String(d) }, { replace: true })}
            progress={(d) => dayProgress(d, sc)}
            now={now}
          />
          <DaySchedule plan={plan} week={week} sc={sc} now={now} />
        </Panel>

        <aside className="space-y-4">
          <UpcomingSessions cohortId={cohort.id} now={now} />
          <InstanceCard profile={profile} compact />
          <StoriesCard sc={sc} />
        </aside>
      </div>
    </Page>
  )
}

const NEXT_LABEL: Record<PlanItem["type"], string> = {
  lesson: "Lesson",
  practical: "Practice exercise",
  lab: "Lab",
  assessment: "Assessment",
  session: "Live session",
  revision: "Revision",
}

interface Next {
  item: PlanItem
  block: PlanBlock
}

/** The first piece of the day's work that is not done yet, in timetable order. */
function nextUp(plan: DayPlan, sc: Scorecard): Next | undefined {
  return plan.blocks
    .flatMap((b) => b.items.map((item) => ({ item, block: b })))
    .find(({ item }) => item.type !== "session" && item.type !== "revision" && itemDone(item, sc) === false)
}

function nextTitle(item: PlanItem): string {
  return item.type === "lesson" ? item.lesson.title : item.type === "practical" ? item.practical.title : item.type === "lab" ? item.lab.title : "Weekly assessment"
}

/** Where the next piece of work is done. */
function nextHref(item: PlanItem, week: Week): string {
  switch (item.type) {
    case "lesson":
      return lessonHref(week.id, item.lesson)
    case "practical":
      return practiceHref(week.id, item.practical.id)
    case "lab":
      return `/labs/${item.lab.id}`
    case "assessment":
      return `/weeks/${week.id}?tab=assessment`
    default:
      return `/weeks/${week.id}`
  }
}

/**
 * The welcome banner, in brand navy: who and where, the next piece of work as
 * the main action, and the week's progress as a ring.
 */
function Hero({
  first,
  cohortName,
  now,
  week,
  weekPercent,
  next,
  progress,
  isToday,
  line,
  dayLabel,
}: {
  first: string
  cohortName: string
  now: number
  week: Week
  weekPercent: number
  next: Next | undefined
  progress: { done: number; total: number }
  isToday: boolean
  line: ReactNode
  dayLabel: string
}) {
  return (
    <section className="relative overflow-hidden rounded-2xl bg-brand-navy text-white shadow-sm">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_88%_8%,rgb(19_185_243/0.38),transparent_42%),radial-gradient(circle_at_62%_120%,rgb(79_29_232/0.45),transparent_48%)]"
      />
      <div className="relative grid gap-6 p-6 md:p-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div className="min-w-0 space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm font-medium ring-1 ring-white/15">
            <Users className="size-4 text-brand-cyan" />
            {cohortName}
          </div>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">
            {greeting(now)}, {first}
          </h1>
          <p className="text-white/75 md:text-lg">{line}</p>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {next ? (
              <Button asChild size="lg" className="bg-white text-brand-navy shadow-sm hover:bg-white/90">
                <Link to={nextHref(next.item, week)}>
                  <PlayCircle className="size-4" />
                  Continue: {nextTitle(next.item)}
                </Link>
              </Button>
            ) : (
              <span className="inline-flex h-10 items-center gap-2 rounded-lg bg-success/20 px-3.5 text-sm font-medium text-white ring-1 ring-success/40">
                <CheckCircle2 className="size-4" />
                {isToday ? "Today's work is done" : "This day's work is done"}
              </span>
            )}
            <Button asChild size="lg" variant="ghost" className="text-white hover:bg-white/10 hover:text-white">
              <Link to={`/weeks/${week.id}`}>
                Open week {week.number} <ArrowRight className="size-4" />
              </Link>
            </Button>
          </div>
          {next && (
            <p className="text-sm text-white/60">
              Up next at {clock(next.block.startsAt)} · {NEXT_LABEL[next.item.type]} · {next.block.title}
            </p>
          )}
        </div>

        <div className="flex items-center gap-5 rounded-xl bg-white/[0.07] p-4 pr-6 ring-1 ring-white/10">
          <ProgressRing
            value={weekPercent}
            label={`Week ${week.number} progress`}
            size={104}
            stroke={9}
            className="text-brand-cyan"
            figureClassName="text-2xl text-white"
          />
          <div className="space-y-1">
            <div className="text-sm text-white/65">Week {week.number} progress</div>
            <div className="num text-lg font-semibold">
              {progress.done} of {progress.total} done {isToday ? "today" : "that day"}
            </div>
            <div className="text-sm text-white/65">{dayLabel}</div>
          </div>
        </div>
      </div>
    </section>
  )
}

function Overview({ sc, completedWeeks }: { sc: Scorecard; completedWeeks: number }) {
  const program = getProgram()
  const r = sc.readiness
  const rate = sc.attendance.rate
  // Daily exercises and labs only count once their checks pass.
  const validated = sc.weeks.reduce((n, w) => n + w.practicalsDone + w.labsDone, 0)
  const validatable = sc.weeks.reduce((n, w) => n + w.practicalsTotal + w.labsTotal, 0)
  return (
    <section aria-label="Overall status" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile icon={Flag} tone="blue" label="Weeks completed" value={`${completedWeeks}`} unit={`of ${sc.weeks.length}`}>
        <ScoreBar value={Math.round((completedWeeks / sc.weeks.length) * 100)} label="Weeks completed" />
      </Tile>
      <Tile icon={BadgeCheck} tone="sky" label="Labs and exercises" value={`${validated}`} unit={`of ${validatable} validated`}>
        <ScoreBar value={validatable ? Math.round((validated / validatable) * 100) : 0} label="Labs and exercises validated" />
      </Tile>
      <Tile icon={Target} tone="violet" label="Readiness" value={r.composite === null ? "—" : `${r.composite}`} unit="/ 100" to="/scorecard">
        <ReadinessBadge status={r.status} />
      </Tile>
      <Tile icon={UserCheck} tone="emerald" label="Attendance" value={rate === null ? "—" : `${rate}%`} to="/scorecard">
        <span className={cn("text-xs", rate !== null && rate < program.attendanceTarget ? "text-warning" : "text-muted-foreground")}>
          Target {program.attendanceTarget}% · {plural(sc.attendance.marked, "session")} so far
        </span>
      </Tile>
    </section>
  )
}

function Tile({
  icon: Icon,
  tone,
  label,
  value,
  unit,
  to,
  children,
}: {
  icon: LucideIcon
  tone: ChipTone
  label: string
  value: string
  unit?: string
  to?: string
  children?: ReactNode
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="text-sm text-muted-foreground">{label}</div>
        <IconChip icon={Icon} tone={tone} />
      </div>
      <div className="-mt-1 flex items-baseline gap-1.5">
        <span className="num text-3xl leading-none font-semibold">{value}</span>
        {unit && <span className="text-sm text-muted-foreground">{unit}</span>}
      </div>
      {children && <div className="mt-3">{children}</div>}
    </>
  )
  const cls = "block rounded-xl bg-card p-4 shadow-xs ring-1 ring-foreground/10"
  return to ? (
    <Link to={to} className={cn(cls, "transition-shadow hover:ring-primary/40")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

/** The cohort's next live sessions, as a small agenda. */
function UpcomingSessions({ cohortId, now }: { cohortId: string; now: number }) {
  const list = getLiveSessions(cohortId)
    .filter((x) => x.startsAt + x.minutes * 60_000 > now)
    .sort((a, b) => a.startsAt - b.startsAt)
    .slice(0, 3)
  if (!list.length) return null
  return (
    <Panel>
      <PanelTitle
        action={
          <Button asChild size="sm" variant="ghost">
            <Link to="/schedule">
              All <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        }
      >
        Upcoming live sessions
      </PanelTitle>
      <ul className="space-y-3">
        {list.map((x) => {
          const d = new Date(x.startsAt)
          const live = x.startsAt <= now
          return (
            <li key={x.id} className="flex items-center gap-3">
              <div className="grid w-12 shrink-0 justify-items-center rounded-lg bg-violet-500/10 py-1.5 text-violet-700 dark:text-violet-300">
                <span className="text-xs font-semibold uppercase">{WEEKDAY_SHORT.format(d)}</span>
                <span className="num text-lg leading-tight font-semibold">{d.getDate()}</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium" title={x.title}>
                  {x.title}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Video className="size-3.5 shrink-0" />
                  <span className="truncate" title={x.host}>
                    {clock(x.startsAt)}–{clock(x.startsAt + x.minutes * 60_000)} · {x.host}
                  </span>
                </div>
              </div>
              {live && <span className="rounded-full bg-danger px-2 py-0.5 text-xs font-semibold text-white">Live</span>}
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

function StoriesCard({ sc }: { sc: Scorecard }) {
  const s = sc.stories
  if (!s.assigned) return null
  const open = s.assigned - s.accepted - s.inReview
  return (
    <Panel>
      <PanelTitle
        action={
          <Button asChild size="sm" variant="ghost">
            <Link to="/stories">
              Open <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        }
      >
        Client stories
      </PanelTitle>
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <MessagesSquare className="size-4" />
        </span>
        <p className="text-sm text-muted-foreground">
          {plural(open, "story", "stories")} to work on, {s.inReview} in review, {s.accepted} accepted.
        </p>
      </div>
    </Panel>
  )
}

function ProgramComplete({ sc, first, now }: { sc: Scorecard; first: string; now: number }) {
  return (
    <Page>
      <h1 className="text-3xl font-semibold tracking-tight">
        {greeting(now)}, {first}
      </h1>
      <Panel className="flex flex-wrap items-center gap-4">
        <Award className="size-8 text-primary" />
        <div className="min-w-0 flex-1">
          <div className="text-lg font-semibold">The twelve weeks are complete</div>
          <p className="text-sm text-muted-foreground">
            {sc.readiness.certified ? "You are certified. Your certificate is ready." : "Your scorecard shows where you stand against certification."}
          </p>
        </div>
        <Button asChild>
          <Link to={sc.readiness.certified ? `/certificate/${sc.profile.id}` : "/scorecard"}>
            {sc.readiness.certified ? "View certificate" : "Open scorecard"} <ArrowRight className="size-4" />
          </Link>
        </Button>
      </Panel>
    </Page>
  )
}
