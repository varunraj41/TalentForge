import { Link } from "react-router-dom"
import { ArrowRight, BookOpen, CheckCircle2, ClipboardList, Dumbbell, FlaskConical, Lock, PlayCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ProgressRing } from "@/components/ProgressRing"
import { Eyebrow } from "@/components/Eyebrow"
import {
  EmptyNote,
  LabStatusBadge,
  Page,
  Panel,
  PanelTitle,
  ReadinessBadge,
  RunStateBadge,
  ScoreBar,
} from "@/components/wb"
import { cn } from "@/lib/utils"
import { fmtAgo, fmtDateShort, plural } from "@/lib/format"
import { currentWeekNumber } from "@/domain/scoring"
import { getLiveSessions, getProgram, labRuns, reportFor } from "@/lib/workbench"
import { upcomingSessions } from "@/domain/attendance"
import { KindIcon, SessionWhen } from "@/features/sessions/sessionBits"
import { InstanceCard } from "@/features/lab/InstanceCard"
import { useMe } from "./useMe"
import { nextUp } from "./nextUp"

const KIND_ICON = { lesson: PlayCircle, practice: Dumbbell, lab: FlaskConical, assessment: ClipboardList }

export function HomePage() {
  const PROGRAM = getProgram()
  const { sc, now } = useMe()
  if (!sc) return null
  const { profile, cohort, readiness: r, weeks } = sc
  const weekNo = Math.max(1, currentWeekNumber(cohort, weeks.length, now))
  const thisWeek = weeks.find((w) => w.week.number === weekNo) ?? weeks[0]
  const next = nextUp(sc)
  const NextIcon = next ? KIND_ICON[next.kind] : CheckCircle2

  const recent = labRuns(profile.id)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 4)
    .map((rec) => ({ rec, rep: reportFor(rec.runId) }))
  const soon = upcomingSessions(getLiveSessions(cohort.id), now).slice(0, 3)
  const labTitle = (id: string) => weeks.flatMap((w) => w.week.labs).find((l) => l.id === id)?.title ?? id

  return (
    <Page>
      <div className="grid gap-4 lg:grid-cols-[1.9fr_1fr]">
        <section className="relative overflow-hidden rounded-xl bg-primary p-6 text-primary-foreground">
          <div aria-hidden className="absolute -top-20 -right-16 size-72 rounded-full bg-primary-foreground/10 blur-3xl" />
          <div className="relative flex flex-wrap items-start justify-between gap-6">
            <div className="min-w-0 space-y-1.5">
              <Eyebrow className="text-primary-foreground/70">
                Week {weekNo} of {weeks.length} · {cohort.name}
              </Eyebrow>
              <h1 className="text-2xl font-semibold tracking-tight">Hi {profile.name.split(" ")[0]}, this week: {thisWeek.week.title}</h1>
              <p className="max-w-xl text-sm text-primary-foreground/85">{thisWeek.week.summary}</p>
            </div>
            <ProgressRing value={thisWeek.percent} label={`Week ${weekNo} progress`} className="text-primary-foreground" />
          </div>
          <div className="relative mt-5 flex flex-wrap items-center gap-3 rounded-xl bg-primary-foreground/12 p-3.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-foreground/15">
              <NextIcon className="size-4.5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs text-primary-foreground/75">
                {next ? `Up next · week ${next.weekNumber} ${next.kind}` : "All caught up"}
              </div>
              <div className="truncate text-sm font-medium">
                {next ? next.title : "Nothing open right now. Next week opens soon."}
              </div>
            </div>
            {next && (
              <Button asChild variant="secondary" size="sm">
                <Link to={next.to}>
                  Continue
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            )}
          </div>
        </section>

        <Panel className="flex flex-col">
          <PanelTitle hint="Weighted across the five certification areas" action={<ReadinessBadge status={r.status} />}>
            Readiness
          </PanelTitle>
          <div className="flex items-end gap-2">
            <span className="num text-4xl leading-none font-semibold">{r.composite ?? "—"}</span>
            <span className="pb-1 text-sm text-muted-foreground">/ 100</span>
          </div>
          <ScoreBar className="mt-3" value={r.composite} mark={PROGRAM.certification.passMark} label="Readiness" />
          <p className="mt-2 text-xs text-muted-foreground">
            Based on {r.coverage}% of the framework so far · certification mark {PROGRAM.certification.passMark}
          </p>
          <Button asChild variant="outline" size="sm" className="mt-auto self-start">
            <Link to="/scorecard">
              Open my scorecard
              <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.9fr_1fr]">
        <Panel>
          <PanelTitle
            hint={`${plural(thisWeek.lessonsDone, "lesson")} of ${thisWeek.lessonsTotal} done · ${thisWeek.labsDone} of ${thisWeek.labsTotal} labs complete`}
            action={
              <Button asChild size="sm" variant="ghost">
                <Link to={`/weeks/${thisWeek.week.id}`}>
                  Open week
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            }
          >
            This week
          </PanelTitle>
          <ul className="divide-y">
            <li className="flex items-center gap-3 py-2.5">
              <BookOpen className="size-4 text-muted-foreground" />
              <span className="flex-1 text-sm">Lessons</span>
              <span className="num text-sm text-muted-foreground">
                {thisWeek.lessonsDone}/{thisWeek.lessonsTotal}
              </span>
            </li>
            {thisWeek.practicalsTotal > 0 && (
              <li className="flex items-center gap-3 py-2.5">
                <Dumbbell className="size-4 text-muted-foreground" />
                <Link to={`/weeks/${thisWeek.week.id}?tab=practice`} className="flex-1 text-sm hover:underline">
                  Daily practice
                </Link>
                <span className="num text-sm text-muted-foreground">
                  {thisWeek.practicalsDone}/{thisWeek.practicalsTotal}
                </span>
              </li>
            )}
            {thisWeek.week.labs.map((lab) => (
              <li key={lab.id} className="flex items-center gap-3 py-2.5">
                <FlaskConical className="size-4 text-muted-foreground" />
                <Link to={`/labs/${lab.id}`} className="flex-1 text-sm hover:underline">
                  {lab.title}
                </Link>
                <LabStatusBadge status={sc.evidence.labs[lab.id].status} />
              </li>
            ))}
            {thisWeek.assessment && (
              <li className="flex items-center gap-3 py-2.5">
                <ClipboardList className="size-4 text-muted-foreground" />
                <Link to={`/weeks/${thisWeek.week.id}?tab=assessment`} className="flex-1 text-sm hover:underline">
                  Weekly assessment
                </Link>
                <span className="num text-sm text-muted-foreground">
                  {thisWeek.assessment.best ? `${thisWeek.assessment.best.percent}%` : "Not taken"}
                </span>
              </li>
            )}
          </ul>
        </Panel>

        <div className="space-y-4">
          <InstanceCard profile={profile} compact />
          <Panel>
            <PanelTitle
              action={
                <Button asChild size="sm" variant="ghost">
                  <Link to="/schedule">
                    Schedule
                    <ArrowRight className="size-3.5" />
                  </Link>
                </Button>
              }
            >
              Live sessions
            </PanelTitle>
            {soon.length === 0 ? (
              <EmptyNote>Nothing scheduled yet.</EmptyNote>
            ) : (
              <ul className="space-y-2.5">
                {soon.map((s) => (
                  <li key={s.id} className="flex items-center gap-2.5">
                    <KindIcon kind={s.kind} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm">{s.title}</div>
                      <SessionWhen s={s} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel>
            <PanelTitle>Recent validations</PanelTitle>
            {recent.length === 0 ? (
              <EmptyNote>No validation runs yet.</EmptyNote>
            ) : (
              <ul className="space-y-2.5">
                {recent.map(({ rec, rep }) => (
                  <li key={rec.runId} className="flex items-center gap-2 text-sm">
                    <Link to={`/labs/${rec.labId}`} className="min-w-0 flex-1 truncate hover:underline">
                      {labTitle(rec.labId)}
                    </Link>
                    <span className="text-xs text-muted-foreground">{fmtAgo(rec.createdAt, now)}</span>
                    {rep && <RunStateBadge state={rep.state} />}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <Panel>
        <PanelTitle hint="A new week opens every seven days">Your 12 weeks</PanelTitle>
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {weeks.map((wp) => (
            <li key={wp.week.id}>
              <Link
                to={`/weeks/${wp.week.id}`}
                className={cn(
                  "block h-full rounded-lg border p-2.5 transition-colors hover:bg-muted",
                  wp.week.number === weekNo && "border-primary",
                  !wp.open && "opacity-60",
                )}
              >
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>Week {wp.week.number}</span>
                  {!wp.open ? (
                    <Lock className="size-3" />
                  ) : wp.complete ? (
                    <CheckCircle2 className="size-3.5 text-success" />
                  ) : (
                    <span className="num">{wp.percent}%</span>
                  )}
                </div>
                <div className="mt-1 line-clamp-2 text-xs font-medium">{wp.week.title}</div>
                {!wp.open && <div className="mt-1 text-[11px] text-muted-foreground">Opens {fmtDateShort(wp.opensAt)}</div>}
              </Link>
            </li>
          ))}
        </ol>
      </Panel>
    </Page>
  )
}
