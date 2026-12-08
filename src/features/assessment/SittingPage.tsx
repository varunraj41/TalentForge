import * as React from "react"
import { Link, Navigate, useNavigate, useParams } from "react-router-dom"
import { ArrowLeft, ArrowRight, Clock, Eye, SkipForward } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Logo } from "@/components/Logo"
import { Eyebrow } from "@/components/Eyebrow"
import { Stat } from "@/components/wb"
import { cn } from "@/lib/utils"
import { fmtClock } from "@/lib/format"
import { useAppearance } from "@/hooks/use-appearance"
import { useNow, useStoreVersion } from "@/hooks/use-store"
import { findAssessment, weekOfAssessment } from "@/domain/content"
import {
  activeSitting,
  budgetSeconds,
  canStart,
  currentQuestion,
  remainingSeconds,
  respond,
  settle,
  startSitting,
  type Sitting,
} from "@/domain/assessment"
import { assessmentGate } from "@/domain/scoring"
import { getCurriculum, getSession, getSittings, saveSitting, scorecardFor } from "@/lib/workbench"

/**
 * One weekly assessment sitting. Outside the shell: no rail, nowhere to
 * wander off to. A reload resumes the real remaining time.
 */
export function SittingPage() {
  useAppearance()
  useStoreVersion()
  const { assessmentId = "" } = useParams()
  const navigate = useNavigate()
  const now = useNow(1000)
  const session = getSession()
  const a = findAssessment(assessmentId)
  const week = a ? weekOfAssessment(getCurriculum(), a.id) : undefined
  const traineeId = session?.userId ?? ""
  const active = a ? activeSitting(getSittings(), a.id, traineeId) : undefined

  // The clock ran out (possibly while the page was closed): grade and show the result.
  React.useEffect(() => {
    if (!active) return
    const settled = settle(active, now)
    if (settled !== active) {
      saveSitting(settled)
      navigate(`/assessments/${settled.assessmentId}/result/${settled.id}`, { replace: true })
    }
  }, [active, now, navigate])

  useIntegrity(active?.id)

  if (!a || !week) return <Navigate to="/curriculum" replace />
  const back = `/weeks/${week.id}?tab=assessment`

  if (!active) {
    const sc = scorecardFor(traineeId, now)
    const wp = sc?.weeks.find((w) => w.week.id === week.id)
    const check = canStart(getSittings(), a, traineeId, wp ? assessmentGate(wp) : { open: false })
    const begin = () => {
      if (!check.ok) return
      const t = Date.now()
      saveSitting(startSitting(a, traineeId, check.attempt, t, `sit-${traineeId}-${a.id}-${check.attempt}-${t}`))
    }
    return (
      <Frame title={a.title}>
        <div className="mx-auto max-w-xl space-y-5 rounded-xl bg-card p-6 ring-1 ring-foreground/10">
          <div className="space-y-1">
            <Eyebrow>Week {week.number} assessment</Eyebrow>
            <h1 className="text-xl font-semibold tracking-tight">{a.title}</h1>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Questions" value={a.questions.length} />
            <Stat label="Time" value={fmtClock(budgetSeconds(a))} />
            <Stat label="Pass mark" value={`${a.passMark}%`} />
          </div>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>One clock for the whole sitting ({a.secondsPerQuestion} seconds per question). It does not pause.</li>
            <li>Answer or skip each question. You cannot go back.</li>
            <li>Switching tabs or windows is recorded on your result.</li>
            <li>
              Attempts allowed: {a.maxAttempts}. {check.ok ? `This is attempt ${check.attempt}.` : ""}
            </li>
          </ul>
          {check.ok ? (
            <div className="flex gap-2">
              <Button onClick={begin}>
                Begin <ArrowRight className="size-4" />
              </Button>
              <Button asChild variant="ghost">
                <Link to={back}>Not now</Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="rounded-lg bg-muted px-3 py-2 text-sm">{check.reason}</p>
              <Button asChild variant="outline">
                <Link to={back}>
                  <ArrowLeft className="size-4" /> Back to the week
                </Link>
              </Button>
            </div>
          )}
        </div>
      </Frame>
    )
  }

  return <QuestionView key={active.cursor} sitting={active} now={now} />
}

function QuestionView({ sitting, now }: { sitting: Sitting; now: number }) {
  const navigate = useNavigate()
  const a = findAssessment(sitting.assessmentId)!
  const q = currentQuestion(sitting, a)
  const [picked, setPicked] = React.useState<string | null>(null)
  const remaining = remainingSeconds(sitting, now)
  if (!q) return null
  const order = sitting.optionOrder[q.id]

  const answer = (optionId: string | null) => {
    const next = respond(sitting, q.id, optionId, Date.now())
    saveSitting(next)
    if (next.finishedAt !== null) navigate(`/assessments/${a.id}/result/${next.id}`, { replace: true })
  }

  return (
    <Frame
      title={a.title}
      right={
        <span
          className={cn(
            "num flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold",
            remaining <= 30 ? "bg-danger-soft text-danger" : "bg-muted",
          )}
          aria-live="polite"
        >
          <Clock className="size-4" />
          {fmtClock(remaining)}
        </span>
      }
    >
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Question {sitting.cursor + 1} of {sitting.questionIds.length}
          </span>
          {(sitting.integrity.hidden > 0 || sitting.integrity.blur > 0) && (
            <span className="flex items-center gap-1 text-xs">
              <Eye className="size-3.5" /> Left the window {sitting.integrity.hidden + sitting.integrity.blur}×
            </span>
          )}
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-primary" style={{ width: `${(sitting.cursor / sitting.questionIds.length) * 100}%` }} />
        </div>
        <div className="rounded-xl bg-card p-6 ring-1 ring-foreground/10">
          <h1 className="text-lg leading-snug font-medium">{q.text}</h1>
          <div role="radiogroup" aria-label="Options" className="mt-5 space-y-2">
            {order.map((oid, i) => {
              const o = q.options.find((x) => x.id === oid)!
              const on = picked === oid
              return (
                <button
                  key={oid}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setPicked(oid)}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-lg border p-3 text-left text-sm transition-colors",
                    on ? "border-primary bg-primary/8" : "hover:bg-muted",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-full border text-xs font-semibold",
                      on && "border-primary bg-primary text-primary-foreground",
                    )}
                  >
                    {String.fromCharCode(65 + i)}
                  </span>
                  <span className="pt-0.5">{o.text}</span>
                </button>
              )
            })}
          </div>
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="ghost" onClick={() => answer(null)}>
            <SkipForward className="size-4" /> Skip
          </Button>
          <Button disabled={!picked} onClick={() => answer(picked)}>
            {sitting.cursor + 1 === sitting.questionIds.length ? "Submit and finish" : "Submit answer"}
            <ArrowRight className="size-4" />
          </Button>
        </div>
        <p className="text-center text-xs text-muted-foreground">Answered and skipped questions cannot be revisited.</p>
      </div>
    </Frame>
  )
}

/** Count tab switches and focus loss while a sitting is active. Recorded, never scored. */
function useIntegrity(sittingId: string | undefined) {
  React.useEffect(() => {
    if (!sittingId) return
    const bump = (field: "hidden" | "blur") => {
      const s = getSittings().find((x) => x.id === sittingId)
      if (!s || s.finishedAt !== null) return
      saveSitting({ ...s, integrity: { ...s.integrity, [field]: s.integrity[field] + 1 } })
    }
    const onVisibility = () => {
      if (document.visibilityState === "hidden") bump("hidden")
    }
    const onBlur = () => {
      if (document.visibilityState === "visible") bump("blur")
    }
    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("blur", onBlur)
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("blur", onBlur)
    }
  }, [sittingId])
}

function Frame({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-muted">
      <header className="flex h-14 items-center gap-3 border-b bg-card px-4">
        <Logo className="size-7" />
        <span className="truncate text-sm font-medium">{title}</span>
        <div className="ml-auto">{right}</div>
      </header>
      <main className="p-4 md:p-10">{children}</main>
    </div>
  )
}
