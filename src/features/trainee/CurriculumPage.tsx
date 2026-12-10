import { Link } from "react-router-dom"
import { BookOpen, CheckCircle2, ClipboardList, Dumbbell, FlaskConical, Lock, Video } from "lucide-react"
import { Page, PageHeader, ScoreBar } from "@/components/wb"
import { PlanTabs } from "@/components/SectionTabs"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { fmtDateShort, plural } from "@/lib/format"
import { currentWeekNumber } from "@/domain/scoring"
import { weekDates, weekStart } from "@/domain/schedule"
import { getCurriculum, getLiveSessions, getProgram } from "@/lib/workbench"
import { previewCohort } from "@/features/today/previewCohort"
import { useMe } from "./useMe"

const DAY = 24 * 60 * 60 * 1000

/**
 * The learning plan: the twelve weeks with their dates, the current week
 * highlighted. A trainee sees their progress; staff preview it with the dates
 * of their running cohort.
 */
export function CurriculumPage() {
  const program = getProgram()
  const workingDays = program.timetable.workingDays
  const { session, sc, now } = useMe()
  const curriculum = getCurriculum()
  const isTrainer = session?.role === "trainer" || session?.role === "admin"
  const cohort = sc?.cohort ?? previewCohort(session, now)
  const current = cohort ? currentWeekNumber(cohort, curriculum.weeks.length, now) : 0
  const sessions = cohort ? getLiveSessions(cohort.id) : []
  const completed = sc?.weeks.filter((w) => w.complete).length ?? 0

  return (
    <Page>
      <PageHeader
        eyebrow={cohort ? `${cohort.name}${isTrainer ? " · trainer preview" : ""}` : program.tagline}
        title="Learning plan"
        description={
          sc
            ? `${completed} of ${curriculum.weeks.length} weeks completed. Every working day runs on the same timetable: learning, a hands-on lab, and a live session from 14:00.`
            : "Twelve weeks: ten modules, a capstone sprint and certification. Every working day runs on the same timetable: learning, a hands-on lab, and a live session from 14:00."
        }
      />
      {isTrainer && <PlanTabs />}
      <ol className="space-y-2.5">
        {curriculum.weeks.map((week) => {
          const wp = sc?.weeks.find((w) => w.week.id === week.id)
          const locked = wp ? !wp.open : false
          const isCurrent = week.number === current
          const start = cohort ? weekStart(cohort, week.number) : null
          const days = cohort ? weekDates(cohort, week.number, workingDays) : []
          const live = start === null ? 0 : sessions.filter((s) => s.startsAt >= start && s.startsAt < start + 7 * DAY).length
          return (
            <li key={week.id}>
              <Link
                to={`/weeks/${week.id}`}
                className={cn(
                  "grid grid-cols-[4.5rem_1fr] items-center gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10 transition-shadow hover:ring-primary/40 sm:grid-cols-[5.5rem_1fr_12rem]",
                  isCurrent && "ring-2 ring-primary",
                  locked && "opacity-75",
                )}
              >
                <div className={cn("rounded-lg py-2 text-center", isCurrent ? "bg-primary text-primary-foreground" : "bg-muted")}>
                  <div className={cn("text-xs font-semibold tracking-wide uppercase", isCurrent ? "text-primary-foreground/80" : "text-muted-foreground")}>Week</div>
                  <div className="num text-2xl leading-tight font-semibold">{week.number}</div>
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold tracking-tight">{week.title}</h2>
                    {isCurrent && <Badge>This week</Badge>}
                  </div>
                  {days.length > 0 && (
                    <div className="text-sm text-muted-foreground">
                      {fmtDateShort(days[0])} – {fmtDateShort(days[days.length - 1])}
                    </div>
                  )}
                  <div className="mt-1.5 flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <BookOpen className="size-3.5" /> {plural(week.lessons.length, "lesson")}
                    </span>
                    <span className="flex items-center gap-1">
                      <Dumbbell className="size-3.5" /> {plural(week.practicals.length, "exercise")}
                    </span>
                    <span className="flex items-center gap-1">
                      <FlaskConical className="size-3.5" /> {plural(week.labs.length, "lab")}
                    </span>
                    {live > 0 && (
                      <span className="flex items-center gap-1">
                        <Video className="size-3.5" /> {plural(live, "live session")}
                      </span>
                    )}
                    {week.assessmentId && (
                      <span className="flex items-center gap-1">
                        <ClipboardList className="size-3.5" /> Assessment
                      </span>
                    )}
                  </div>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  {wp ? (
                    locked ? (
                      <span className="flex items-center gap-1.5 text-sm text-muted-foreground sm:justify-end">
                        <Lock className="size-3.5" /> Opens {fmtDateShort(wp.opensAt)}
                      </span>
                    ) : wp.complete ? (
                      <span className="flex items-center gap-1.5 text-sm font-medium text-success sm:justify-end">
                        <CheckCircle2 className="size-4" /> Completed
                      </span>
                    ) : (
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>In progress</span>
                          <span className="num">{wp.percent}%</span>
                        </div>
                        <ScoreBar value={wp.percent} label={`Week ${week.number} progress`} />
                      </div>
                    )
                  ) : null}
                </div>
              </Link>
            </li>
          )
        })}
      </ol>
    </Page>
  )
}
