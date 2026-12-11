import * as React from "react"
import { Link, Navigate, useParams } from "react-router-dom"
import { AlertTriangle, ArrowRight, Clock, ExternalLink, Loader2, Play, Radio, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  EmptyNote,
  LabStatusBadge,
  Page,
  PageHeader,
  Panel,
  PanelTitle,
  RunStateBadge,
  Stat,
} from "@/components/wb"
import { useToast } from "@/components/Toaster"
import { cn } from "@/lib/utils"
import { fmtAgo, fmtDateTime } from "@/lib/format"
import { findLab } from "@/domain/content"
import type { Lab } from "@/domain/types"
import type { TraineeProfile } from "@/domain/records"
import type { LabOutcome } from "@/domain/scoring"
import { describeError, type ErrorMeaning } from "@/domain/validation/outcome"
import { isTerminal } from "@/domain/validation/types"
import { isItsmAssignment, type SimOutcome } from "@/domain/validation/mock"
import {
  addLabRun,
  clientForInstance,
  getCurriculum,
  getProgram,
  getReviews,
  getSimOutcome,
  isConnectedInstance,
  labRuns,
  labTasksDone,
  liveConnection,
  nextAttempt,
  reportFor,
  requestKeyFor,
  setSimOutcome,
  sourceForInstance,
  submitForReview,
  toggleLabTask,
} from "@/lib/workbench"
import { useRunReport } from "@/features/validation/useRunReport"
import { useMe } from "@/features/trainee/useMe"
import { InstanceCard } from "./InstanceCard"
import { CoachPanel } from "@/features/coach/CoachPanel"
import { RunReportView } from "./RunReportView"

export function LabPage() {
  const { labId = "" } = useParams()
  const { sc, now } = useMe()
  const found = findLab(getCurriculum(), labId)
  if (!found) return <Navigate to="/curriculum" replace />
  if (!sc) return null
  const { lab, week } = found
  const outcome = sc.evidence.labs[lab.id]
  const wp = sc.weeks.find((w) => w.week.id === week.id)
  if (wp && !wp.open) return <Navigate to={`/weeks/${week.id}`} replace />

  return (
    <Page>
      <PageHeader
        back={{ to: `/weeks/${week.id}?tab=labs`, label: `Week ${week.number}: ${week.title}` }}
        eyebrow={`Week ${week.number} lab`}
        title={lab.title}
        actions={<LabStatusBadge status={outcome.status} />}
      />

      <div className="grid gap-4 lg:grid-cols-[1.7fr_1fr]">
        <div className="space-y-4">
          <Panel>
            <PanelTitle
              action={
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="outline">
                    {lab.validation.type === "api"
                      ? `Validation: ${lab.validation.assignment} · ${lab.validation.mode}`
                      : "Trainer review"}
                  </Badge>
                  {lab.estimatedHours && (
                    <Badge variant="outline" className="gap-1">
                      <Clock className="size-3" />~{lab.estimatedHours} h
                    </Badge>
                  )}
                </div>
              }
            >
              The brief
            </PanelTitle>
            <p className="text-sm leading-relaxed">{lab.brief}</p>
            <TaskList lab={lab} traineeId={sc.profile.id} />
            {lab.validation.type === "api" && isItsmAssignment(lab.validation.assignment) && <WhereToWork profile={sc.profile} />}
          </Panel>

          {lab.validation.type === "api" ? (
            <ValidationPanel lab={lab} profile={sc.profile} outcome={outcome} now={now} />
          ) : (
            <ReviewPanel lab={lab} profile={sc.profile} outcome={outcome} now={now} />
          )}
        </div>

        <div className="space-y-4">
          <InstanceCard profile={sc.profile} />
          <Panel>
            <PanelTitle>Lab result</PanelTitle>
            <div className="grid grid-cols-2 gap-2">
              <Stat
                label="Score"
                value={outcome.score ?? "—"}
                hint={
                  outcome.kind === "api"
                    ? `${getProgram().labScoreWeights.functional}% functional, ${getProgram().labScoreWeights.quality}% quality`
                    : "from your trainer"
                }
              />
              <Stat label={outcome.kind === "api" ? "Counted attempts" : "Reviews"} value={outcome.attempts} hint={outcome.kind === "api" ? `${outcome.runs} runs in total` : undefined} />
            </div>
            {outcome.feedback && (
              <p className="mt-3 rounded-lg bg-muted/60 px-3 py-2 text-sm">
                <span className="block text-xs text-muted-foreground">Trainer feedback</span>
                {outcome.feedback}
              </p>
            )}
          </Panel>
          <CoachPanel topic={lab.title} failing={outcome.failing.map((f) => f.requirement)} />
          {lab.validation.type === "api" && sourceForInstance(sc.profile.instanceUrl) === "simulated" && <SimulationControls />}
        </div>
      </div>
    </Page>
  )
}

function TaskList({ lab, traineeId }: { lab: Lab; traineeId: string }) {
  const done = new Set(labTasksDone(traineeId, lab.id))
  return (
    <div className="mt-4">
      <h3 className="text-xs font-semibold text-muted-foreground uppercase">What to build</h3>
      <ul className="mt-2 space-y-1.5">
        {lab.tasks.map((t, i) => (
          <li key={t}>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-md px-1.5 py-1 text-sm hover:bg-muted/60">
              <Checkbox checked={done.has(i)} onCheckedChange={() => toggleLabTask(traineeId, lab.id, i)} className="mt-0.5" />
              <span className={cn(done.has(i) && "text-muted-foreground line-through")}>{t}</span>
            </label>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">
        This checklist is yours. {lab.validation.type === "api" ? "Validation checks your instance itself." : "Your trainer checks your instance itself."}
      </p>
    </div>
  )
}

/* ----------------------------------------------------------- validation -- */

/**
 * Week 1's ITSM labs are done in ServiceNow as the trainee's own user: the
 * checks grade only the records that user opened, worked on or wrote.
 */
function WhereToWork({ profile }: { profile: TraineeProfile }) {
  const url = profile.instanceUrl
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-muted/60 px-3 py-2.5 text-sm">
      <p className="min-w-56 flex-1">
        {url ? (
          <>
            Do this lab on <span className="num font-medium">{url.replace("https://", "")}</span>, signed in as{" "}
            <span className="num font-medium">{profile.instanceUser}</span>. The checks grade only records this user opened, worked on or
            wrote.
          </>
        ) : (
          "Register your developer instance and ServiceNow user name to start this lab."
        )}
      </p>
      {url && (
        <span className="flex gap-1.5">
          <Button asChild size="sm" variant="outline">
            <a href={url} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-3.5" />
              Open ServiceNow
            </a>
          </Button>
          {isConnectedInstance(url) && (
            <Button asChild size="sm" variant="ghost">
              <a href={`${url}/sp?id=training_validation`} target="_blank" rel="noopener noreferrer">
                Lab console
              </a>
            </Button>
          )}
        </span>
      )}
    </div>
  )
}

function ValidationPanel({ lab, profile, outcome, now }: { lab: Lab; profile: TraineeProfile; outcome: LabOutcome; now: number }) {
  const toast = useToast()
  const records = labRuns(profile.id)
    .filter((r) => r.labId === lab.id)
    .sort((a, b) => b.createdAt - a.createdAt)
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const selected = records.find((r) => r.runId === selectedId) ?? records[0]
  const { report, error: pollError, offline } = useRunReport(selected?.runId, selected?.source, selected?.instanceUrl)
  const [starting, setStarting] = React.useState(false)
  const [startError, setStartError] = React.useState<ErrorMeaning | null>(null)
  if (lab.validation.type !== "api") return null
  const { assignment, mode } = lab.validation
  const source = sourceForInstance(profile.instanceUrl)
  const live = liveConnection()

  const activeRun = records.find((r) => {
    const rep = reportFor(r.runId)
    return rep && !isTerminal(rep.state)
  })
  const blocked = !profile.instanceUrl ? "Register your developer instance first." : activeRun ? "A validation is already running for this lab." : null

  const start = async () => {
    if (!profile.instanceUrl) return
    setStarting(true)
    setStartError(null)
    const attempt = nextAttempt(profile.id, lab.id)
    const requestKey = requestKeyFor(profile.id, lab.id, mode, attempt, source)
    try {
      const accepted = await clientForInstance(profile.instanceUrl).startRun(profile.instanceUrl, profile.instanceUser, {
        assignment,
        mode,
        request_key: requestKey,
      })
      addLabRun({
        traineeId: profile.id,
        labId: lab.id,
        attempt,
        requestKey,
        runId: accepted.run_id,
        instanceUrl: profile.instanceUrl,
        assignment,
        mode,
        createdAt: Date.now(),
        source,
      })
      setSelectedId(accepted.run_id)
      // 202 means accepted, not completed.
      toast(accepted.recovered ? "Recovered your earlier run" : "Validation started", "info")
    } catch (e) {
      setStartError(describeError(e))
    } finally {
      setStarting(false)
    }
  }

  return (
    <Panel>
      <PanelTitle
        hint={
          mode === "full" && (assignment === "catalog" || assignment === "all")
            ? "Full runs include native ATF. Keep a Scheduled Client Test Runner open on your instance."
            : "Runs the assessment's checks against your instance and scores the evidence."
        }
        action={
          <Button onClick={start} disabled={!!blocked || starting || outcome.status === "passed"}>
            {starting ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
            {outcome.status === "passed" ? "Passed" : records.length ? "Validate again" : "Validate my work"}
          </Button>
        }
      >
        Validation
      </PanelTitle>

      <p className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {source === "live" ? (
          <>
            <Radio className="size-3.5 text-success" />
            Live: runs go to <span className="font-medium text-foreground">{live?.instanceUrl.replace("https://", "")}</span>
          </>
        ) : (
          <>Simulated: your instance is not connected to the live Validation API{live ? `, which is set up for ${live.instanceUrl.replace("https://", "")}` : ""}.</>
        )}
      </p>

      {blocked && outcome.status !== "passed" && <p className="mb-3 text-sm text-muted-foreground">{blocked}</p>}
      {startError && (
        <p className="mb-3 flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {startError.message}
        </p>
      )}
      {pollError && (
        <p className="mb-3 flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {pollError.message} Still checking…
        </p>
      )}

      {offline && (
        <p className="mb-3 text-xs text-muted-foreground">This build has no live connection, so this is the saved report.</p>
      )}

      {selected && report ? (
        <>
          <RunReportView report={report} simulated={selected.source !== "live"} />
          <Button asChild size="sm" variant="outline" className="mt-3">
            <Link to={`/validation/runs/${selected.runId}`}>
              Open the full report <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </>
      ) : selected ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading run…
        </p>
      ) : (
        <EmptyNote>No runs yet. Build the lab on your instance, then validate it here.</EmptyNote>
      )}

      {records.length > 0 && (
        <div className="mt-5">
          <h3 className="mb-2 text-xs font-semibold text-muted-foreground uppercase">Run history</h3>
          <ul className="space-y-1">
            {records.map((r) => {
              const rep = reportFor(r.runId)
              return (
                <li key={r.runId}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(r.runId)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted",
                      selected?.runId === r.runId && "bg-muted",
                    )}
                  >
                    <span className="num w-16 text-xs text-muted-foreground">Run {r.attempt}</span>
                    {r.source === "live" && (
                      <Badge variant="outline" className="gap-1">
                        <Radio className="size-3 text-success" /> Live
                      </Badge>
                    )}
                    <span className="flex-1 text-xs text-muted-foreground" title={fmtDateTime(r.createdAt)}>
                      {fmtAgo(r.createdAt, now)}
                    </span>
                    {rep && rep.functional_score !== null && (
                      <span className="num text-xs">
                        F {rep.functional_score} · Q {rep.quality_score ?? "—"}
                      </span>
                    )}
                    {rep && <RunStateBadge state={rep.state} />}
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            Run history is kept by TalentForge; the instance itself lists only its 20 most recent runs.{" "}
            <Link to="/validation" className="text-primary hover:underline">
              All my validations
            </Link>
          </p>
        </div>
      )}
    </Panel>
  )
}

const SIM_OPTIONS: { value: SimOutcome; label: string }[] = [
  { value: "realistic", label: "Realistic (improves with attempts)" },
  { value: "pass", label: "Always pass" },
  { value: "fail", label: "Always fail some criteria" },
  { value: "incomplete", label: "Missing evidence (incomplete)" },
  { value: "error", label: "Runner error" },
  { value: "unauthorized", label: "Credentials rejected (401)" },
]

function SimulationControls() {
  const value = getSimOutcome()
  return (
    <Panel className="border border-dashed bg-transparent ring-0">
      <PanelTitle hint="No backend yet, so runs are simulated. Pick what the next run should do.">Simulation (demo only)</PanelTitle>
      <Label htmlFor="sim-outcome" className="sr-only">
        Next run outcome
      </Label>
      <Select value={value} onValueChange={(v) => setSimOutcome(v as SimOutcome)}>
        <SelectTrigger id="sim-outcome" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {SIM_OPTIONS.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Panel>
  )
}

/* --------------------------------------------------------------- review -- */

function ReviewPanel({ lab, profile, outcome, now }: { lab: Lab; profile: TraineeProfile; outcome: LabOutcome; now: number }) {
  const toast = useToast()
  const [note, setNote] = React.useState("")
  const mine = getReviews()
    .filter((r) => r.traineeId === profile.id && r.labId === lab.id)
    .sort((a, b) => b.submittedAt - a.submittedAt)
  const pending = outcome.status === "pending_review"
  const verified = outcome.status === "verified"

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    submitForReview(profile.id, lab.id, note.trim() || "Ready for review.", Date.now())
    setNote("")
    toast("Submitted for review", "success")
  }

  return (
    <Panel>
      <PanelTitle hint="A trainer checks this lab on your instance and scores it.">Trainer review</PanelTitle>
      {verified ? (
        <p className="rounded-lg bg-success-soft px-3 py-2 text-sm text-success">Verified by your trainer. This lab is complete.</p>
      ) : pending ? (
        <p className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">Submitted. Your trainer will review it on your instance.</p>
      ) : (
        <form onSubmit={submit} className="space-y-2">
          {outcome.status === "rework" && (
            <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">Your trainer asked for changes. Fix them, then resubmit.</p>
          )}
          <Label htmlFor="review-note">Note for your trainer (optional)</Label>
          <textarea
            id="review-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder="Anything they should look at first, or where to find your work."
            className="w-full rounded-md border bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button type="submit" disabled={!profile.instanceUrl}>
            <Send className="size-4" />
            Submit for review
          </Button>
          {!profile.instanceUrl && <p className="text-xs text-muted-foreground">Register your developer instance first.</p>}
        </form>
      )}
      {mine.length > 0 && (
        <ul className="mt-4 space-y-1.5">
          {mine.map((r) => (
            <li key={r.id} className="flex items-center gap-3 text-sm">
              <span className="flex-1 text-xs text-muted-foreground">Submitted {fmtAgo(r.submittedAt, now)}</span>
              {r.score !== null && <span className="num text-xs">{r.score}/100</span>}
              <LabStatusBadge status={r.status === "pending" ? "pending_review" : r.status} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
