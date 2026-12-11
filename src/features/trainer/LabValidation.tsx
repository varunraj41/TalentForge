import * as React from "react"
import { Link } from "react-router-dom"
import { AlertTriangle, ArrowRight, ExternalLink as ExternalIcon, Loader2, Play, Radio } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { EmptyNote, LabStatusBadge, RunStateBadge } from "@/components/wb"
import { useToast } from "@/components/Toaster"
import { fmtAgo, fmtDateTime } from "@/lib/format"
import { findLab } from "@/domain/content"
import type { LabRunRecord, ValidationRequest } from "@/domain/records"
import type { Scorecard } from "@/lib/workbench"
import { describeError } from "@/domain/validation/outcome"
import { isTerminal } from "@/domain/validation/types"
import { useRunReport } from "@/features/validation/useRunReport"
import {
  getCurriculum,
  getSession,
  getTrainee,
  labRuns,
  openValidationRequests,
  reportFor,
  sourceForInstance,
  startLabValidation,
} from "@/lib/workbench"

/**
 * Validation of API-checked labs is run by trainers and admins, not by the
 * trainee: the trainee asks for it from the lab page, and the request waits
 * here until someone starts a run.
 */

/** Start a validation run of one trainee's lab. */
export function ValidateLabButton({
  traineeId,
  labId,
  label = "Run validation",
  disabled,
}: {
  traineeId: string
  labId: string
  label?: string
  disabled?: string | null
}) {
  const toast = useToast()
  const [starting, setStarting] = React.useState(false)
  const [error, setError] = React.useState("")
  const trainee = getTrainee(traineeId)
  const blocked = disabled ?? (!trainee?.instanceUrl ? "No developer instance registered yet." : null)

  const start = async () => {
    setStarting(true)
    setError("")
    try {
      const { recovered } = await startLabValidation(traineeId, labId, getSession()?.name ?? "Trainer")
      toast(recovered ? "Recovered the earlier run" : `Validation started for ${trainee?.name ?? "the trainee"}`, "info")
    } catch (e) {
      setError(describeError(e).message)
    } finally {
      setStarting(false)
    }
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button size="sm" onClick={start} disabled={starting || !!blocked} title={blocked ?? undefined}>
        {starting ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
        {label}
      </Button>
      {error && (
        <span className="flex max-w-72 items-start gap-1 text-right text-xs text-warning">
          <AlertTriangle className="mt-0.5 size-3 shrink-0" />
          {error}
        </span>
      )}
    </span>
  )
}

/** A run's state and scores, polled while it is still running. */
export function RunSummary({ rec, now }: { rec: LabRunRecord; now: number }) {
  const saved = reportFor(rec.runId)
  const active = !saved || !isTerminal(saved.state)
  const { report } = useRunReport(active ? rec.runId : undefined, rec.source, rec.instanceUrl)
  const rep = report ?? saved
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span title={fmtDateTime(rec.createdAt)}>
        Run {rec.attempt} · {fmtAgo(rec.createdAt, now)}
        {rec.startedBy ? ` · by ${rec.startedBy}` : ""}
      </span>
      {rec.source === "live" && (
        <Badge variant="outline" className="gap-1">
          <Radio className="size-3 text-success" /> Live
        </Badge>
      )}
      {rep && rep.functional_score !== null && (
        <span className="num text-foreground">
          F {rep.functional_score} · Q {rep.quality_score ?? "—"}
        </span>
      )}
      {rep ? <RunStateBadge state={rep.state} /> : <Loader2 className="size-3 animate-spin" />}
      <Link to={`/validation/runs/${rec.runId}`} className="inline-flex items-center gap-0.5 text-primary hover:underline">
        Report <ArrowRight className="size-3" />
      </Link>
    </span>
  )
}

/** One trainee's request to validate a lab, with the button that runs it. */
export function ValidationRequestItem({ request, now, showTrainee = true }: { request: ValidationRequest; now: number; showTrainee?: boolean }) {
  const trainee = getTrainee(request.traineeId)
  const found = findLab(getCurriculum(), request.labId)
  return (
    <div className="flex flex-wrap items-start gap-3 rounded-lg p-3 ring-1 ring-foreground/10">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium">
          {showTrainee && trainee ? `${trainee.name} · ` : ""}
          {found ? `Week ${found.week.number}: ${found.lab.title}` : request.labId}
        </div>
        <div className="text-xs text-muted-foreground">
          Asked for validation {fmtAgo(request.requestedAt, now)}
          {trainee?.instanceUrl && (
            <>
              {" "}
              · graded as <span className="num">{trainee.instanceUser}</span> on {trainee.instanceUrl.replace("https://", "")}
            </>
          )}
        </div>
      </div>
      <span className="flex flex-wrap items-start gap-2">
        {trainee?.instanceUrl && (
          <Button asChild size="sm" variant="outline">
            <a href={trainee.instanceUrl} target="_blank" rel="noopener noreferrer">
              Their instance <ExternalIcon className="size-3.5" />
            </a>
          </Button>
        )}
        <ValidateLabButton traineeId={request.traineeId} labId={request.labId} />
      </span>
    </div>
  )
}

/** Every validation request no run has answered yet, oldest first. */
export function ValidationQueue({ now, traineeId }: { now: number; traineeId?: string }) {
  const open = openValidationRequests(traineeId)
  if (open.length === 0) return <EmptyNote>No labs are waiting for validation.</EmptyNote>
  return (
    <div className="space-y-3">
      {open.map((r) => (
        <ValidationRequestItem key={r.id} request={r} now={now} showTrainee={!traineeId} />
      ))}
    </div>
  )
}

/** The most recent runs trainers and admins started, newest first. */
export function RecentValidations({ now, limit = 8 }: { now: number; limit?: number }) {
  const runs = labRuns()
    .filter((r) => r.startedBy)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, limit)
  if (runs.length === 0) return <EmptyNote>No validations run yet.</EmptyNote>
  return (
    <ul className="divide-y">
      {runs.map((r) => (
        <li key={r.runId} className="space-y-1 py-2">
          <div className="truncate text-sm">
            {getTrainee(r.traineeId)?.name ?? r.traineeId} · {findLab(getCurriculum(), r.labId)?.lab.title ?? r.labId}
          </div>
          <RunSummary rec={r} now={now} />
        </li>
      ))}
    </ul>
  )
}

/** A trainee's API-validated labs in the weeks open to them: status, latest run and a button to validate. */
export function TraineeLabValidation({ sc, now }: { sc: Scorecard; now: number }) {
  const open = new Set(openValidationRequests(sc.profile.id).map((r) => r.labId))
  const runs = labRuns(sc.profile.id).sort((a, b) => b.createdAt - a.createdAt)
  const labs = sc.weeks.filter((w) => w.open).flatMap((w) => w.week.labs.filter((l) => l.validation.type === "api").map((lab) => ({ lab, week: w.week })))
  const source = sourceForInstance(sc.profile.instanceUrl)
  if (labs.length === 0) return <EmptyNote>No automatically validated labs are open yet.</EmptyNote>
  return (
    <>
      <p className="mb-2 text-xs text-muted-foreground">
        {source === "live" ? "Live: runs grade" : "Simulated runs for"} <span className="num">{sc.profile.instanceUser}</span>
        {sc.profile.instanceUrl ? ` on ${sc.profile.instanceUrl.replace("https://", "")}` : ""}.
      </p>
      <ul className="divide-y">
        {labs.map(({ lab, week }) => {
          const latest = runs.find((r) => r.labId === lab.id)
          const outcome = sc.evidence.labs[lab.id]
          const running = latest && !isTerminal(reportFor(latest.runId)?.state ?? "queued")
          return (
            <li key={lab.id} className="flex flex-wrap items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="truncate">
                    Week {week.number}: {lab.title}
                  </span>
                  {outcome && <LabStatusBadge status={outcome.status} />}
                  {open.has(lab.id) && (
                    <Badge variant="outline" className="border-warning/40 text-warning">
                      Asked for validation
                    </Badge>
                  )}
                </div>
                {latest ? <RunSummary rec={latest} now={now} /> : <span className="text-xs text-muted-foreground">Not validated yet.</span>}
              </div>
              <ValidateLabButton
                traineeId={sc.profile.id}
                labId={lab.id}
                label={latest ? "Validate again" : "Validate"}
                disabled={running ? "A validation is already running for this lab." : null}
              />
            </li>
          )
        })}
      </ul>
    </>
  )
}
