import { Link } from "react-router-dom"
import { BookOpen, CheckCircle2, ClipboardList, FlaskConical, Lock } from "lucide-react"
import { Page, PageHeader, ScoreBar } from "@/components/wb"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { fmtDate } from "@/lib/format"
import { getCurriculum, getProgram } from "@/lib/workbench"
import { useMe } from "./useMe"

export function CurriculumPage() {
  const PROGRAM = getProgram()
  const { session, sc } = useMe()
  const curriculum = getCurriculum()
  const isTrainer = session?.role === "trainer" || session?.role === "admin"

  return (
    <Page>
      <PageHeader
        eyebrow={PROGRAM.tagline}
        title="Curriculum"
        description={
          isTrainer
            ? "Twelve weeks: ten modules, a capstone sprint and certification. This is what trainees see; open a week to preview it."
            : "Twelve weeks: ten modules, a capstone sprint and certification. Each week has lessons, further learning, a lab on your own instance and an assessment."
        }
      />
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {curriculum.weeks.map((week) => {
          const wp = sc?.weeks.find((w) => w.week.id === week.id)
          const locked = wp ? !wp.open : false
          return (
            <li key={week.id}>
              <Link
                to={`/weeks/${week.id}`}
                className={cn(
                  "flex h-full flex-col rounded-xl bg-card p-4 ring-1 ring-foreground/10 transition-shadow hover:ring-primary/40",
                  locked && "opacity-70",
                )}
              >
                <div className="flex items-center justify-between">
                  <Badge variant="secondary" className="num">
                    Week {week.number}
                  </Badge>
                  {wp &&
                    (locked ? (
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Lock className="size-3" /> Opens {fmtDate(wp.opensAt)}
                      </span>
                    ) : wp.complete ? (
                      <span className="flex items-center gap-1 text-xs text-success">
                        <CheckCircle2 className="size-3.5" /> Complete
                      </span>
                    ) : (
                      <span className="num text-xs text-muted-foreground">{wp.percent}%</span>
                    ))}
                </div>
                <h2 className="mt-2.5 text-[0.9375rem] font-semibold tracking-tight">{week.title}</h2>
                <p className="mt-1 line-clamp-3 text-xs text-muted-foreground">{week.summary}</p>
                <div className="mt-auto pt-3">
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <BookOpen className="size-3.5" /> {week.lessons.length} lessons
                    </span>
                    <span className="flex items-center gap-1">
                      <FlaskConical className="size-3.5" /> {week.labs.length} {week.labs.length === 1 ? "lab" : "labs"}
                    </span>
                    {week.assessmentId && (
                      <span className="flex items-center gap-1">
                        <ClipboardList className="size-3.5" /> Assessment
                      </span>
                    )}
                  </div>
                  {wp && !locked && <ScoreBar className="mt-2.5" value={wp.percent} label={`Week ${week.number} progress`} />}
                </div>
              </Link>
            </li>
          )
        })}
      </ol>
    </Page>
  )
}
