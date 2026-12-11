import * as React from "react"
import { Link, Navigate, useNavigate, useParams } from "react-router-dom"
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  Code2,
  Loader2,
  Maximize,
  Play,
  ShieldCheck,
  SkipForward,
  XCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Logo } from "@/components/Logo"
import { Eyebrow } from "@/components/Eyebrow"
import { Stat } from "@/components/wb"
import { cn } from "@/lib/utils"
import { fmtClock, plural } from "@/lib/format"
import { useAppearance } from "@/hooks/use-appearance"
import { useNow, useStoreVersion } from "@/hooks/use-store"
import { findAssessment, weekOfAssessment } from "@/domain/content"
import {
  activeSitting,
  budgetSeconds,
  canStart,
  currentQuestion,
  integrityTotal,
  recordEvent,
  remainingSeconds,
  respond,
  respondCode,
  settle,
  startSitting,
  type ProctorEventKind,
  type Sitting,
} from "@/domain/assessment"
import { isCodeQuestion, type Assessment, type ChoiceQuestion, type CodeQuestion, type Proctoring } from "@/domain/types"
import type { CodeRun } from "@/domain/codeGrading"
import { assessmentGate } from "@/domain/scoring"
import { runInWorker } from "@/lib/codeRunner"
import { getCurriculum, getSession, getSittings, saveSitting, scorecardFor } from "@/lib/workbench"
import { ProctorLog } from "./ProctorLog"

/**
 * One assessment sitting. Outside the shell: no rail, nowhere to wander off
 * to. A reload resumes the real remaining time.
 *
 * A proctored sitting (declared on the assessment) also keeps the camera on
 * with a live self-view and runs full screen. The camera picture is shown to
 * the trainee only: it is never recorded, stored or sent. What is kept is a
 * log of when the window or full screen was left or the camera went off, and
 * when each was put right, listed beside the questions as it happens.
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
  const proctor = useProctor(active, a?.proctoring)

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
    const codeCount = a.questions.filter(isCodeQuestion).length
    const ready = !a.proctoring?.camera || proctor.stream !== null
    const begin = async () => {
      if (!check.ok || !ready) return
      if (a.proctoring?.fullscreen) await proctor.enterFullscreen()
      const t = new Date().getTime()
      saveSitting(startSitting(a, traineeId, check.attempt, t, `sit-${traineeId}-${a.id}-${check.attempt}-${t}`))
    }
    return (
      <Frame title={a.title}>
        <div className="mx-auto max-w-xl space-y-5 rounded-xl bg-card p-6 ring-1 ring-foreground/10">
          <div className="space-y-1">
            <Eyebrow>
              Week {week.number} assessment{a.proctoring ? " · proctored" : ""}
            </Eyebrow>
            <h1 className="text-xl font-semibold tracking-tight">{a.title}</h1>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Questions" value={a.questions.length} hint={codeCount ? `${plural(codeCount, "coding question")}` : undefined} />
            <Stat label="Time" value={fmtClock(budgetSeconds(a))} />
            <Stat label="Pass mark" value={`${a.passMark}%`} />
          </div>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>One clock for the whole sitting. It does not pause.</li>
            <li>Answer or skip each question. You cannot go back.</li>
            {codeCount > 0 && (
              <li>A coding question asks for one JavaScript function. Run the examples as often as you like; it is marked on all its tests when you submit.</li>
            )}
            <li>Switching tabs or windows is recorded on your result.</li>
            {a.proctoring?.fullscreen && <li>The sitting runs full screen. Leaving full screen is recorded.</li>}
            {a.proctoring && <li>Each proctoring event is listed with its time beside the questions, and on your result for your trainer.</li>}
            <li>
              Attempts allowed: {a.maxAttempts}. {check.ok ? `This is attempt ${check.attempt}.` : ""}
            </li>
          </ul>
          {a.proctoring?.camera && check.ok && <DeviceCheck proctor={proctor} />}
          {check.ok ? (
            <div className="flex gap-2">
              <Button onClick={begin} disabled={!ready}>
                {a.proctoring?.fullscreen && <Maximize className="size-4" />}
                {a.proctoring?.fullscreen ? "Begin in full screen" : "Begin"} <ArrowRight className="size-4" />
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

  const q = currentQuestion(active, a)
  return (
    <>
      <QuestionFrame sitting={active} assessment={a} now={now} aside={<ProctorPanel sitting={active} policy={a.proctoring} proctor={proctor} />}>
        {q && isCodeQuestion(q) ? (
          <CodeView key={active.cursor} sitting={active} assessment={a} question={q} />
        ) : q ? (
          <ChoiceView key={active.cursor} sitting={active} assessment={a} question={q} />
        ) : null}
      </QuestionFrame>
      {a.proctoring && <ProctorLayer proctor={proctor} policy={a.proctoring} />}
    </>
  )
}

/* ------------------------------------------------------------ questions -- */

/**
 * Answer the current question and save, then go to the result once the
 * sitting is finished. The answer is applied to the sitting as stored, not as
 * this screen last drew it, so an event logged meanwhile (while code was being
 * graded, say) is kept. A second click on an answered question does nothing.
 */
function useAnswer(a: Assessment, sittingId: string, questionId: string) {
  const navigate = useNavigate()
  return (step: (s: Sitting) => Sitting) => {
    const latest = getSittings().find((x) => x.id === sittingId)
    if (!latest || latest.finishedAt !== null || latest.questionIds[latest.cursor] !== questionId) return
    const next = step(latest)
    saveSitting(next)
    if (next.finishedAt !== null) navigate(`/assessments/${a.id}/result/${next.id}`, { replace: true })
  }
}

/** The sitting's frame: clock and progress, the question, and the proctoring panel on the right. */
function QuestionFrame({
  sitting,
  assessment: a,
  now,
  aside,
  children,
}: {
  sitting: Sitting
  assessment: Assessment
  now: number
  aside: React.ReactNode
  children: React.ReactNode
}) {
  const remaining = remainingSeconds(sitting, now)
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
      <div className="mx-auto grid max-w-6xl gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-5">
          <div className="text-sm text-muted-foreground">
            Question {sitting.cursor + 1} of {sitting.questionIds.length}
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-primary" style={{ width: `${(sitting.cursor / sitting.questionIds.length) * 100}%` }} />
          </div>
          {children}
          <p className="text-center text-xs text-muted-foreground">Answered and skipped questions cannot be revisited.</p>
        </div>
        <aside className="lg:sticky lg:top-4 lg:self-start">{aside}</aside>
      </div>
    </Frame>
  )
}

function ChoiceView({ sitting, assessment: a, question: q }: { sitting: Sitting; assessment: Assessment; question: ChoiceQuestion }) {
  const submit = useAnswer(a, sitting.id, q.id)
  const [picked, setPicked] = React.useState<string | null>(null)
  const order = sitting.optionOrder[q.id] ?? q.options.map((o) => o.id)
  const answer = (optionId: string | null) => submit((s) => respond(s, q.id, optionId, Date.now()))

  return (
    <>
      <div className="rounded-xl bg-card p-6 ring-1 ring-foreground/10">
        <h1 className="text-lg leading-snug font-medium">{q.text}</h1>
        <div role="radiogroup" aria-label="Options" className="mt-5 space-y-2">
          {order.map((oid, i) => {
            const o = q.options.find((x) => x.id === oid)
            if (!o) return null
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
    </>
  )
}

/** Code is kept per sitting and question in this tab only, so a reload does not lose it. */
function draftKey(sittingId: string, questionId: string) {
  return `snwb.draft.${sittingId}.${questionId}`
}
function readDraft(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key)
  } catch {
    return null
  }
}
function writeDraft(key: string, value: string | null) {
  try {
    if (value === null) window.sessionStorage.removeItem(key)
    else window.sessionStorage.setItem(key, value)
  } catch {
    /* storage blocked: the draft lives in memory only */
  }
}

function CodeView({ sitting, assessment: a, question: q }: { sitting: Sitting; assessment: Assessment; question: CodeQuestion }) {
  const submit = useAnswer(a, sitting.id, q.id)
  const key = draftKey(sitting.id, q.id)
  const [code, setCode] = React.useState(() => readDraft(key) ?? q.starter)
  const [run, setRun] = React.useState<CodeRun | null>(null)
  const [busy, setBusy] = React.useState<"examples" | "submit" | null>(null)
  const examples = q.tests.slice(0, Math.max(0, Math.min(q.examples, q.tests.length)))

  const edit = (v: string) => {
    setCode(v)
    writeDraft(key, v)
  }

  const runExamples = async () => {
    setBusy("examples")
    setRun(await runInWorker(code, { functionName: q.functionName, tests: examples }))
    setBusy(null)
  }

  const finish = async (skip: boolean) => {
    if (skip) {
      writeDraft(key, null)
      submit((s) => respond(s, q.id, null, Date.now()))
      return
    }
    setBusy("submit")
    const graded = await runInWorker(code, q)
    writeDraft(key, null)
    submit((s) => respondCode(s, q.id, { code, passed: graded.passed, total: graded.total }, Date.now()))
  }

  // Tab inserts two spaces instead of leaving the editor.
  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Tab" || e.shiftKey) return
    e.preventDefault()
    const el = e.currentTarget
    const { selectionStart: s, selectionEnd: t } = el
    const next = `${code.slice(0, s)}  ${code.slice(t)}`
    edit(next)
    requestAnimationFrame(() => el.setSelectionRange(s + 2, s + 2))
  }

  const call = (args: unknown[]) => `${q.functionName}(${args.map((x) => JSON.stringify(x)).join(", ")})`

  return (
    <>
      <div className="space-y-4 rounded-xl bg-card p-6 ring-1 ring-foreground/10">
        <div className="flex items-center gap-2 text-xs font-medium text-primary">
          <Code2 className="size-4" /> Coding question · {plural(q.points, "point")} · marked on {plural(q.tests.length, "test")}
        </div>
        <h1 className="text-base leading-relaxed font-medium">{q.text}</h1>
        {examples.length > 0 && (
          <div>
            <h2 className="mb-1.5 text-xs font-semibold text-muted-foreground uppercase">Examples</h2>
            <ul className="space-y-1 rounded-lg bg-muted/60 p-3 font-mono text-xs">
              {examples.map((t, i) => (
                <li key={i} className="break-all">
                  {call(t.args)} <span className="text-muted-foreground">→</span> {JSON.stringify(t.expected)}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div>
          <label htmlFor="code-answer" className="mb-1.5 block text-xs font-semibold text-muted-foreground uppercase">
            Your function
          </label>
          <textarea
            id="code-answer"
            value={code}
            onChange={(e) => edit(e.target.value)}
            onKeyDown={onKeyDown}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            rows={14}
            className="w-full resize-y rounded-lg border bg-background p-3 font-mono text-[13px] leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          />
        </div>
        {run && <RunResult run={run} examples={examples.map((t) => call(t.args))} />}
      </div>
      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="ghost" onClick={() => finish(true)} disabled={busy !== null}>
          <SkipForward className="size-4" /> Skip
        </Button>
        <div className="flex gap-2">
          <Button variant="outline" onClick={runExamples} disabled={busy !== null}>
            {busy === "examples" ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Run examples
          </Button>
          <Button onClick={() => finish(false)} disabled={busy !== null || !code.trim()}>
            {busy === "submit" && <Loader2 className="size-4 animate-spin" />}
            {sitting.cursor + 1 === sitting.questionIds.length ? "Submit and finish" : "Submit answer"}
            <ArrowRight className="size-4" />
          </Button>
        </div>
      </div>
    </>
  )
}

function RunResult({ run, examples }: { run: CodeRun; examples: string[] }) {
  if (run.error) {
    return <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{run.error}</p>
  }
  return (
    <div className="space-y-1.5" aria-live="polite">
      <p className="text-sm font-medium">
        {run.passed} of {run.total} examples pass
      </p>
      <ul className="space-y-1 font-mono text-xs">
        {run.results.map((r) => (
          <li key={r.index} className={cn("flex items-start gap-2 rounded-md px-2 py-1", r.passed ? "bg-success-soft text-success" : "bg-danger-soft text-danger")}>
            {r.passed ? <CheckCircle2 className="mt-px size-3.5 shrink-0" /> : <XCircle className="mt-px size-3.5 shrink-0" />}
            <span className="break-all">
              {examples[r.index]} {r.error ? `threw: ${r.error}` : `returned ${r.actual}`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ----------------------------------------------------------- integrity -- */

function record(sittingId: string, kind: ProctorEventKind) {
  const s = getSittings().find((x) => x.id === sittingId)
  if (!s) return
  const next = recordEvent(s, kind, Date.now())
  if (next !== s) saveSitting(next)
}

/**
 * Log tab switches and focus loss while a sitting is active, and each return.
 * Recorded, never scored. One trip away is one lapse, however the browser
 * reports it (a tab switch can raise both blur and hidden).
 */
function useIntegrity(sittingId: string | undefined) {
  React.useEffect(() => {
    if (!sittingId) return
    let away = false
    const leave = (kind: "hidden" | "blur") => {
      if (away) return
      away = true
      record(sittingId, kind)
    }
    const back = () => {
      if (!away) return
      away = false
      record(sittingId, "returned")
    }
    const onVisibility = () => {
      if (document.visibilityState === "hidden") leave("hidden")
      else if (document.hasFocus()) back()
    }
    const onBlur = () => {
      if (document.visibilityState === "visible") leave("blur")
    }
    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("blur", onBlur)
    window.addEventListener("focus", back)
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("blur", onBlur)
      window.removeEventListener("focus", back)
    }
  }, [sittingId])
}

/* ----------------------------------------------------------- proctoring -- */

interface Proctor {
  stream: MediaStream | null
  error: string | null
  requesting: boolean
  fullscreen: boolean
  startCamera: () => Promise<void>
  enterFullscreen: () => Promise<void>
}

/**
 * The camera and full-screen state for a proctored sitting. The camera feed
 * goes to a <video> element and nowhere else. When the sitting ends (or the
 * page is left) the camera is released and full screen is exited.
 */
function useProctor(active: Sitting | undefined, policy: Proctoring | undefined): Proctor {
  const [stream, setStream] = React.useState<MediaStream | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [requesting, setRequesting] = React.useState(false)
  const [fullscreen, setFullscreen] = React.useState(() => typeof document !== "undefined" && !!document.fullscreenElement)
  const sittingId = active?.id
  const streamRef = React.useRef<MediaStream | null>(null)
  // The camera can be turned back on mid-sitting; startCamera reads the sitting from here.
  const sittingRef = React.useRef(sittingId)
  React.useEffect(() => {
    sittingRef.current = sittingId
  }, [sittingId])

  const startCamera = React.useCallback(async () => {
    setError(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser cannot use a camera here. Use a recent Chrome, Edge or Firefox, on https or localhost.")
      return
    }
    setRequesting(true)
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240 }, audio: false })
      streamRef.current = s
      setStream(s)
      if (sittingRef.current) record(sittingRef.current, "cameraOn")
    } catch (e) {
      const name = e instanceof DOMException ? e.name : ""
      setError(
        name === "NotAllowedError"
          ? "Camera permission was refused. Allow the camera for this site in the browser's address bar, then try again."
          : name === "NotFoundError"
            ? "No camera was found. Connect one and try again."
            : "The camera could not be started. Close other apps that use it and try again.",
      )
    } finally {
      setRequesting(false)
    }
  }, [])

  const enterFullscreen = React.useCallback(async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen()
    } catch {
      /* refused or unsupported: the layer keeps asking */
    }
  }, [])

  // A camera that stops (unplugged, permission revoked) is recorded once and must be turned back on.
  React.useEffect(() => {
    if (!stream) return
    const tracks = stream.getVideoTracks()
    const onEnded = () => {
      if (sittingId && policy?.camera) record(sittingId, "cameraOff")
      streamRef.current = null
      setStream(null)
    }
    tracks.forEach((t) => t.addEventListener("ended", onEnded))
    return () => tracks.forEach((t) => t.removeEventListener("ended", onEnded))
  }, [stream, sittingId, policy?.camera])

  // Resuming a camera sitting without a camera (a reload) counts once.
  const resumedWithout = React.useRef(false)
  React.useEffect(() => {
    if (sittingId && policy?.camera && !streamRef.current && !resumedWithout.current) {
      resumedWithout.current = true
      record(sittingId, "cameraOff")
    }
  }, [sittingId, policy?.camera])

  React.useEffect(() => {
    const onChange = () => {
      const on = !!document.fullscreenElement
      setFullscreen(on)
      if (sittingId && policy?.fullscreen) record(sittingId, on ? "fullscreenEnter" : "fullscreenExit")
    }
    document.addEventListener("fullscreenchange", onChange)
    return () => document.removeEventListener("fullscreenchange", onChange)
  }, [sittingId, policy?.fullscreen])

  // Release everything when the page goes away (the sitting finished or was left).
  React.useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    },
    [],
  )

  return { stream, error, requesting, fullscreen, startCamera, enterFullscreen }
}

function SelfView({ stream, className }: { stream: MediaStream; className?: string }) {
  const ref = React.useRef<HTMLVideoElement>(null)
  React.useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])
  return <video ref={ref} autoPlay muted playsInline aria-label="Your camera (live, not recorded)" className={cn("rounded-lg bg-black object-cover", className)} />
}

function DeviceCheck({ proctor }: { proctor: Proctor }) {
  return (
    <div className="space-y-3 rounded-lg border p-4">
      <div className="flex items-start gap-3">
        <Camera className="mt-0.5 size-5 shrink-0 text-primary" />
        <div className="text-sm">
          <p className="font-medium">Camera check</p>
          <p className="text-muted-foreground">
            This sitting is proctored: your camera stays on with a small live view of yourself. The picture is never recorded,
            saved or sent anywhere. Only when the camera went off is noted for your trainer.
          </p>
        </div>
      </div>
      {proctor.stream ? (
        <div className="flex items-center gap-3">
          <SelfView stream={proctor.stream} className="h-24 w-32" />
          <p className="flex items-center gap-1.5 text-sm text-success">
            <CheckCircle2 className="size-4" /> Camera is on. You can begin.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <Button variant="outline" onClick={proctor.startCamera} disabled={proctor.requesting}>
            {proctor.requesting ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />} Turn on camera
          </Button>
          {proctor.error && <p className="text-sm text-danger">{proctor.error}</p>}
        </div>
      )}
    </div>
  )
}

/**
 * Beside the questions: the camera self-view, what is being watched, and the
 * proctoring events so far, newest first. Without proctoring it still lists
 * tab and window switches, which every sitting records.
 */
function ProctorPanel({ sitting, policy, proctor }: { sitting: Sitting; policy: Proctoring | undefined; proctor: Proctor }) {
  const flagged = integrityTotal(sitting.integrity)
  return (
    <section aria-labelledby="proctor-panel-title" className="space-y-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <div className="flex items-center gap-2">
        <ShieldCheck className="size-4 text-primary" />
        <h2 id="proctor-panel-title" className="text-sm font-semibold">
          {policy ? "Proctoring" : "Sitting log"}
        </h2>
        {policy && (
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">
            <span className="size-1.5 animate-pulse rounded-full bg-danger" /> Live
          </span>
        )}
      </div>

      {policy?.camera && (
        <div className="relative overflow-hidden rounded-lg bg-black">
          {proctor.stream ? (
            <>
              <SelfView stream={proctor.stream} className="aspect-4/3 w-full rounded-none" />
              <span className="absolute top-1.5 left-1.5 rounded bg-black/60 px-1.5 py-0.5 text-xs text-white">Live · not recorded</span>
            </>
          ) : (
            <div className="grid aspect-4/3 place-items-center text-white/70">
              <span className="flex flex-col items-center gap-1.5 text-xs">
                <CameraOff className="size-5" /> Camera off
              </span>
            </div>
          )}
        </div>
      )}

      {policy && (
        <dl className="grid grid-cols-2 gap-2">
          {policy.camera && <Watch label="Camera" ok={!!proctor.stream} />}
          {policy.fullscreen && <Watch label="Full screen" ok={proctor.fullscreen} />}
        </dl>
      )}

      <div>
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Events</h3>
          <span className={cn("text-xs", flagged ? "font-medium text-warning" : "text-muted-foreground")}>
            {flagged ? `${flagged} flagged` : "Nothing flagged"}
          </span>
        </div>
        <ProctorLog sitting={sitting} newestFirst className="mt-1 max-h-80 overflow-y-auto pr-1" />
      </div>

      <p className="text-xs text-muted-foreground">Each event is saved with its time and question, and shown to your trainer with your result.</p>
    </section>
  )
}

function Watch({ label, ok }: { label: string; ok: boolean }) {
  return (
    <div className="rounded-lg bg-muted/60 px-2.5 py-1.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("flex items-center gap-1.5 text-sm font-medium", ok ? "text-success" : "text-warning")}>
        <span className={cn("size-2 rounded-full", ok ? "bg-success" : "bg-warning")} />
        {ok ? "On" : "Off"}
      </dd>
    </div>
  )
}

/**
 * During a proctored sitting, whenever the camera is off or full screen was
 * left: a screen asking to put it right. The clock keeps running behind it.
 */
function ProctorLayer({ proctor, policy }: { proctor: Proctor; policy: Proctoring }) {
  const needCamera = policy.camera && !proctor.stream
  const needFullscreen = policy.fullscreen && !proctor.fullscreen
  return (
    <>
      {(needCamera || needFullscreen) && (
        <div role="alertdialog" aria-modal="true" aria-labelledby="proctor-title" className="fixed inset-0 z-50 grid place-items-center bg-background/95 p-4">
          <div className="w-full max-w-md space-y-4 rounded-xl bg-card p-6 text-center ring-1 ring-foreground/10">
            <h2 id="proctor-title" className="text-lg font-semibold">
              {needCamera ? "Turn your camera back on" : "Return to full screen"}
            </h2>
            <p className="text-sm text-muted-foreground">
              This sitting is proctored. The clock is still running; this has been noted for your trainer.
            </p>
            <div className="flex flex-col items-center gap-2">
              {needCamera && (
                <Button onClick={proctor.startCamera} disabled={proctor.requesting}>
                  {proctor.requesting ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />} Turn on camera
                </Button>
              )}
              {!needCamera && needFullscreen && (
                <Button onClick={proctor.enterFullscreen}>
                  <Maximize className="size-4" /> Return to full screen
                </Button>
              )}
              {proctor.error && <p className="text-sm text-danger">{proctor.error}</p>}
            </div>
          </div>
        </div>
      )}
    </>
  )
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
