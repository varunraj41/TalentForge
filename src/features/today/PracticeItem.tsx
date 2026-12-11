import * as React from "react"
import { CheckCircle2, ChevronDown, Circle, Dumbbell, Loader2, ShieldCheck, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { TextArea } from "@/components/wb"
import { useToast } from "@/components/Toaster"
import { cn } from "@/lib/utils"
import { fmtDateTime, plural } from "@/lib/format"
import { answerProblem, needsInstance, type PracticeCheck } from "@/domain/practice"
import { describeError } from "@/domain/validation/outcome"
import type { Practical } from "@/domain/types"
import type { TraineeProfile } from "@/domain/records"
import { latestPracticeCheck, practiceSource, settlePracticeRun, startPracticeRun, validatePractical } from "@/lib/workbench"
import { InstanceDialog } from "@/features/lab/InstanceCard"

/** How long a simulated check appears to take: long enough to read as work being done, short enough for a demo. */
const CHECK_MS = 1400

/**
 * One daily exercise, validated in place. The trainee does the work on their
 * developer instance, then validates here: the checks run against the
 * instance (and their written answer, when the exercise asks a question), and
 * only a pass marks the exercise done.
 *
 * Exercises the instance grades run live on the connected instance (a
 * Validation API run, about 15 seconds); a run still going when the page
 * closes is picked up again on the next visit. Everything else is simulated.
 *
 * Without a trainee (trainer preview) it shows the task and what is checked.
 */
export function PracticeItem({
  practical,
  profile,
  done,
  defaultOpen = false,
}: {
  practical: Practical
  profile: TraineeProfile | null
  done: boolean
  defaultOpen?: boolean
}) {
  const toast = useToast()
  const latest = profile ? latestPracticeCheck(profile.id, practical.id) : undefined
  const [open, setOpen] = React.useState(defaultOpen && !done)
  const [answer, setAnswer] = React.useState(latest?.answer ?? "")
  const [checking, setChecking] = React.useState(false)
  const [instanceOpen, setInstanceOpen] = React.useState(false)
  const [answerError, setAnswerError] = React.useState("")

  const missingInstance = !!profile && needsInstance(practical) && !profile.instanceUrl
  const failed = latest && !latest.passed && !latest.pending ? latest : undefined
  const source = practiceSource(profile, practical)

  const report = React.useCallback(
    (r: PracticeCheck) => {
      if (r.pending) toast("Your instance is still checking. The result appears here when it finishes.", "info")
      else if (r.passed) {
        toast(`${practical.title}: validated`, "success")
        setOpen(false)
      } else toast(`${plural(r.lines.filter((l) => !l.passed).length, "check")} to fix before this exercise counts`, "warning")
    },
    [practical.title, toast],
  )

  // A live run not finished yet (started here, or on an earlier visit): follow it to its result.
  // The effect is keyed on the run's id alone; it reads everything else through
  // `follow`, so the re-renders the run itself causes never restart the polling.
  const pendingRun = latest?.pending ? latest : undefined
  const pendingId = pendingRun?.id
  const follow = React.useRef({ pendingRun, practical, report, toast })
  React.useEffect(() => {
    follow.current = { pendingRun, practical, report, toast }
  })
  /** A pending run whose follow-up failed or timed out: Validate is offered again. */
  const [stalledId, setStalledId] = React.useState<string | null>(null)
  React.useEffect(() => {
    const f = follow.current
    if (!pendingId || !f.pendingRun) return
    const stop = new AbortController()
    settlePracticeRun(f.pendingRun, f.practical, { signal: stop.signal })
      .then((r) => {
        if (stop.signal.aborted) return
        if (r.pending) setStalledId(r.id)
        follow.current.report(r)
      })
      .catch((e) => {
        if (stop.signal.aborted) return
        setStalledId(pendingId)
        follow.current.toast(`Could not get the result: ${describeError(e).message}`, "error")
      })
    return () => stop.abort()
  }, [pendingId])
  const busy = checking || (!!pendingId && pendingId !== stalledId)

  const validate = async () => {
    if (!profile) return
    if (practical.answer) {
      const problem = answerProblem(answer)
      if (problem) {
        setAnswerError(problem)
        return
      }
    }
    setChecking(true)
    if (source === "simulated") {
      window.setTimeout(() => {
        const r = validatePractical(profile.id, practical, answer, Date.now())
        setChecking(false)
        report(r)
      }, CHECK_MS)
      return
    }
    try {
      // Saved as pending: the effect above follows it to the result, here or on a later visit.
      await startPracticeRun(profile.id, practical, answer, Date.now())
    } catch (e) {
      toast(describeError(e).message, "error")
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="flex items-start gap-3">
      <span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg", done ? "bg-success-soft text-success" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300")}>
        {done ? <CheckCircle2 className="size-4" /> : <Dumbbell className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
          <div className="min-w-0 flex-1">
            <div className="font-medium">{practical.title}</div>
            <div className="text-xs text-muted-foreground">
              Practice exercise · {practical.minutes} min
              {done && latest?.passed && ` · validated ${fmtDateTime(latest.at)}`}
              {done && !latest && " · validated"}
            </div>
          </div>
          {done ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-medium text-success">
              <ShieldCheck className="size-3.5" /> Validated
            </span>
          ) : profile ? (
            <Button size="sm" variant={open ? "ghost" : "default"} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
              {open ? "Hide" : failed ? "Fix and revalidate" : "Start"}
              <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
            </Button>
          ) : null}
        </div>

        <p className="mt-1.5 text-sm text-muted-foreground">{practical.task}</p>

        {(open || !profile) && (
          <div className="mt-3 space-y-3 rounded-lg bg-muted/60 p-3.5">
            {practical.checks.length > 0 && (
              <div>
                <div className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Validation checks on your instance</div>
                <ul className="mt-1.5 space-y-1">
                  {practical.checks.map((c, i) => {
                    const line = failed?.lines[i]
                    return (
                      <li key={c} className="flex items-start gap-2 text-sm">
                        {line ? (
                          line.passed ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-danger" />
                        ) : (
                          <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground/60" />
                        )}
                        <span>
                          {c}
                          {line && !line.passed && line.detail && <span className="block text-xs text-danger">{line.detail}</span>}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}

            {practical.answer && (
              <div className="space-y-1.5">
                <label htmlFor={`answer-${practical.id}`} className="block text-sm font-medium">
                  {practical.answer}
                </label>
                {profile ? (
                  <>
                    <TextArea
                      id={`answer-${practical.id}`}
                      rows={3}
                      value={answer}
                      onChange={(e) => {
                        setAnswer(e.target.value)
                        setAnswerError("")
                      }}
                      placeholder="Your answer, in your own words"
                      aria-invalid={!!answerError}
                      className="bg-card"
                    />
                    {answerError && <p className="text-xs text-danger">{answerError}</p>}
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">Trainees answer in writing; the answer is part of validation.</p>
                )}
              </div>
            )}

            {profile && (
              <div className="flex flex-wrap items-center gap-3">
                {missingInstance ? (
                  <>
                    <Button size="sm" onClick={() => setInstanceOpen(true)}>
                      Register your developer instance
                    </Button>
                    <span className="text-xs text-muted-foreground">Validation runs against your own instance.</span>
                  </>
                ) : (
                  <>
                    <Button size="sm" onClick={validate} disabled={busy}>
                      {busy ? <Loader2 className="size-3.5 animate-spin" /> : <ShieldCheck className="size-3.5" />}
                      {busy ? "Checking your instance…" : "Validate"}
                    </Button>
                    {profile.instanceUrl && needsInstance(practical) && (
                      <span className="num truncate text-xs text-muted-foreground">
                        {profile.instanceUrl.replace("https://", "")} ·{" "}
                        {source === "live" ? `live check of ${profile.instanceUser}'s work` : "simulated check"}
                      </span>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {profile && <InstanceDialog key={instanceOpen ? "open" : "closed"} open={instanceOpen} onOpenChange={setInstanceOpen} profile={profile} />}
    </div>
  )
}
