import { Link, Navigate, useParams } from "react-router-dom"
import { ArrowLeft, CheckCircle2, CircleDot, MinusCircle, ShieldCheck, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Logo } from "@/components/Logo"
import { Eyebrow } from "@/components/Eyebrow"
import { Stat } from "@/components/wb"
import { cn } from "@/lib/utils"
import { fmtClock, fmtDateTime } from "@/lib/format"
import { useAppearance } from "@/hooks/use-appearance"
import { useStoreVersion } from "@/hooks/use-store"
import { findAssessment, weekOfAssessment } from "@/domain/content"
import { integrityTotal, reviewSitting, scoreSitting } from "@/domain/assessment"
import { codePoints } from "@/domain/codeGrading"
import { getCurriculum, getSession, getSittings, getTrainee } from "@/lib/workbench"
import { ProctorLog } from "./ProctorLog"

export function SittingResultPage() {
  useAppearance()
  useStoreVersion()
  const { assessmentId = "", sittingId = "" } = useParams()
  const session = getSession()
  const a = findAssessment(assessmentId)
  const s = getSittings().find((x) => x.id === sittingId && x.assessmentId === assessmentId)
  const week = a ? weekOfAssessment(getCurriculum(), a.id) : undefined
  const isTrainer = session?.role === "trainer" || session?.role === "admin"
  if (!a || !s || !week || s.finishedAt === null) return <Navigate to={isTrainer ? "/trainer" : "/curriculum"} replace />
  if (!isTrainer && s.traineeId !== session?.userId) return <Navigate to="/home" replace />

  const score = scoreSitting(s, a)
  const rows = reviewSitting(s, a)
  const back = isTrainer
    ? { to: `/trainer/trainees/${s.traineeId}`, label: `Back to ${getTrainee(s.traineeId)?.name ?? "trainee"}` }
    : { to: `/weeks/${week.id}?tab=assessment`, label: `Back to week ${week.number}` }
  const used = Math.round(((s.finishedAt ?? s.startedAt) - s.startedAt) / 1000)
  const notes = integrityTotal(s.integrity)
  const breakdown = [
    s.integrity.hidden + s.integrity.blur > 0 && `left the window ${s.integrity.hidden + s.integrity.blur}×`,
    (s.integrity.fullscreenExits ?? 0) > 0 && `left full screen ${s.integrity.fullscreenExits}×`,
    (s.integrity.cameraOff ?? 0) > 0 && `camera off ${s.integrity.cameraOff}×`,
  ].filter(Boolean)

  return (
    <div className="min-h-dvh bg-muted">
      <header className="flex h-14 items-center gap-3 border-b bg-card px-4">
        <Logo className="size-7" />
        <span className="truncate text-sm font-medium">{a.title}</span>
      </header>
      <main className="mx-auto max-w-6xl space-y-5 p-4 md:p-10">
        <Button asChild variant="ghost" size="sm">
          <Link to={back.to}>
            <ArrowLeft className="size-4" /> {back.label}
          </Link>
        </Button>
        <section className="space-y-4 rounded-xl bg-card p-6 ring-1 ring-foreground/10">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <Eyebrow>
                Attempt {s.attempt} · {fmtDateTime(s.finishedAt)}
              </Eyebrow>
              <h1 className="text-2xl font-semibold tracking-tight">
                {score.passed ? "Passed" : "Not passed"} · <span className="num">{score.percent}%</span>
              </h1>
              <p className="text-sm text-muted-foreground">
                {s.endedBy === "expired" ? "The clock ran out; unanswered questions count as skipped." : "Submitted before the clock ran out."}{" "}
                Pass mark {a.passMark}%.
              </p>
            </div>
            <Badge variant={score.passed ? "success" : "destructive"} className="text-sm">
              {score.passed ? "Passed" : "Not passed"}
            </Badge>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <Stat label="Correct" value={score.correct} />
            <Stat label="Wrong" value={score.wrong} />
            <Stat label="Skipped" value={score.skipped} />
            <Stat label="Time used" value={fmtClock(Math.min(used, s.budgetSeconds))} hint={`of ${fmtClock(s.budgetSeconds)}`} />
            <Stat
              label={a.proctoring ? "Proctoring notes" : "Left the window"}
              value={notes}
              hint={notes ? breakdown.join(", ") : "none"}
            />
          </div>
        </section>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <section className="min-w-0 space-y-3">
            <h2 className="text-base font-semibold tracking-tight">Review</h2>
            {rows.map((r, i) => (
              <div key={r.question.id} className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                <div className="flex items-start gap-2.5">
                  {r.outcome === "correct" ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
                  ) : r.outcome === "wrong" ? (
                    <XCircle className="mt-0.5 size-4 shrink-0 text-danger" />
                  ) : r.outcome === "partial" ? (
                    <CircleDot className="mt-0.5 size-4 shrink-0 text-warning" />
                  ) : (
                    <MinusCircle className="mt-0.5 size-4 shrink-0 text-warning" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      {i + 1}. {r.question.text}
                    </p>
                    {r.code && (
                      <div className="mt-2 space-y-1.5">
                        <p className="text-sm">
                          Passed <span className="num font-semibold">{r.code.passed}</span> of {r.code.total} tests ·{" "}
                          <span className="num">{codePoints(r.code.passed, r.code.total, r.code.question.points)}</span> of{" "}
                          {r.code.question.points} points
                        </p>
                        <pre className="max-h-64 overflow-auto rounded-lg bg-muted/70 p-3 font-mono text-xs leading-5">{r.code.code}</pre>
                      </div>
                    )}
                    <ul className="mt-2 space-y-1">
                      {r.options.map((o) => (
                        <li
                          key={o.id}
                          className={cn(
                            "flex gap-2 rounded-md px-2 py-1 text-sm",
                            "answer" in r.question && o.id === r.question.answer && "bg-success-soft text-success",
                            o.id === r.picked && "answer" in r.question && o.id !== r.question.answer && "bg-danger-soft text-danger",
                          )}
                        >
                          <span className="num w-4 font-semibold">{o.letter}</span>
                          <span className="flex-1">{o.text}</span>
                          {o.id === r.picked && <span className="text-xs">your answer</span>}
                        </li>
                      ))}
                    </ul>
                    {r.outcome === "skipped" && <p className="mt-1.5 text-xs text-muted-foreground">Skipped.</p>}
                    {r.question.explanation && <p className="mt-2 text-xs text-muted-foreground">{r.question.explanation}</p>}
                  </div>
                </div>
              </div>
            ))}
          </section>
  
          <aside className="lg:sticky lg:top-4 lg:self-start">
            <section aria-labelledby="proctor-log-title" className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-primary" />
                <h2 id="proctor-log-title" className="text-sm font-semibold">
                  {a.proctoring ? "Proctoring log" : "Sitting log"}
                </h2>
                <span className={cn("ml-auto text-xs", notes ? "font-medium text-warning" : "text-muted-foreground")}>
                  {notes ? `${notes} flagged` : "Nothing flagged"}
                </span>
              </div>
              {!s.events && notes > 0 && (
                <p className="mt-2 text-xs text-muted-foreground">Times were not kept for this sitting, only the counts: {breakdown.join(", ")}.</p>
              )}
              <ProctorLog sitting={s} className="mt-2" />
            </section>
          </aside>
        </div>
      </main>
    </div>
  )
}
