import * as React from "react"
import { Link, Navigate, useParams } from "react-router-dom"
import { ExternalLink as ExternalIcon, Save } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Page, PageHeader, Panel, PanelTitle } from "@/components/wb"
import { useToast } from "@/components/Toaster"
import { fmtDateTime } from "@/lib/format"
import { useNow, useStoreVersion } from "@/hooks/use-store"
import { ASSESSMENTS } from "@/domain/content"
import { finishedSittings, integrityTotal, scoreSitting } from "@/domain/assessment"
import { pastSessions } from "@/domain/attendance"
import { recommendation, screeningScore } from "@/domain/intake"
import { assignedTo, storyProgress } from "@/domain/stories"
import {
  findStory,
  getCandidates,
  getLiveSessions,
  getProgram,
  getReviews,
  getSession,
  getSittings,
  getStoryAssignments,
  getStorySubmissions,
  openValidationRequests,
  scorecardFor,
  setTrainerInputs,
} from "@/lib/workbench"
import { RecommendationBadge } from "@/features/admin/adminBits"
import { KindIcon, MarkChip, SessionWhen } from "@/features/sessions/sessionBits"
import { StoryReview } from "@/features/stories/StoryReview"
import { DueLabel, StoryStatusBadge } from "@/features/stories/storyBits"
import type { TrainerInputs } from "@/domain/records"
import { ScorecardView } from "@/features/scorecard/ScorecardView"
import { ReviewDecision } from "./ReviewDecision"
import { TraineeLabValidation, ValidationRequestItem } from "./LabValidation"

export function TraineePage() {
  useStoreVersion()
  const now = useNow(30_000)
  const { traineeId = "" } = useParams()
  const sc = scorecardFor(traineeId, now)
  if (!sc) return <Navigate to="/trainer" replace />
  const pending = getReviews().filter((r) => r.traineeId === traineeId && r.status === "pending")
  const toValidate = openValidationRequests(traineeId)
  const submissions = getStorySubmissions()
  const storyPending = submissions.filter((x) => x.traineeId === traineeId && x.status === "pending")
  const stories = assignedTo(traineeId, sc.cohort.id, getStoryAssignments()).map((a) => ({
    a,
    story: findStory(a.storyId),
    p: storyProgress(traineeId, a.storyId, submissions),
  }))
  const held = pastSessions(getLiveSessions(sc.cohort.id), now).slice(0, 6)
  const candidate = getCandidates().find((c) => c.traineeId === traineeId)
  const program = getProgram()
  const isAdmin = getSession()?.role === "admin"
  const sittings = getSittings()

  return (
    <Page>
      <PageHeader
        back={{ to: `/trainer?cohort=${sc.cohort.id}`, label: sc.cohort.name }}
        eyebrow="Trainee"
        title={sc.profile.name}
        description={sc.profile.email}
        actions={
          sc.profile.instanceUrl && (
            <Button asChild size="sm" variant="outline">
              <a href={sc.profile.instanceUrl} target="_blank" rel="noopener noreferrer">
                {sc.profile.instanceUrl.replace("https://", "")} <ExternalIcon className="size-3.5" />
              </a>
            </Button>
          )
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <TrainerInputsPanel key={traineeId} traineeId={traineeId} inputs={sc.evidence.trainer} />
        <Panel>
          <PanelTitle hint="Labs to validate, and labs and client stories submitted for your review">Waiting for you</PanelTitle>
          {toValidate.length + pending.length + storyPending.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing waiting.</p>
          ) : (
            <div className="space-y-3">
              {toValidate.map((r) => (
                <ValidationRequestItem key={r.id} request={r} now={now} showTrainee={false} />
              ))}
              {pending.map((r) => (
                <ReviewDecision key={r.id} review={r} now={now} showTrainee={false} />
              ))}
              {storyPending.map((x) => (
                <StoryReview key={x.id} submission={x} now={now} />
              ))}
            </div>
          )}
        </Panel>
      </div>

      <Panel>
        <PanelTitle hint="You run the validation; the trainee sees the result on the lab page">Lab validation</PanelTitle>
        <TraineeLabValidation sc={sc} now={now} />
      </Panel>

      <ScorecardView sc={sc} audience="trainer" now={now} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel>
          <PanelTitle hint="Practice evidence; not part of readiness">Client stories</PanelTitle>
          {stories.length === 0 ? (
            <p className="text-sm text-muted-foreground">None assigned yet.</p>
          ) : (
            <ul className="divide-y">
              {stories.map(({ a, story, p }) => (
                <li key={a.id} className="space-y-1 py-2">
                  <div className="truncate text-sm">{story?.title ?? a.storyId}</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StoryStatusBadge status={p.status} />
                    {p.score !== null && <span className="num text-xs text-muted-foreground">score {p.score}</span>}
                    <DueLabel dueAt={a.dueAt} now={now} done={p.status === "accepted"} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel>
          <PanelTitle hint={`Target ${program.attendanceTarget}%`}>Recent attendance</PanelTitle>
          {held.length === 0 ? (
            <p className="text-sm text-muted-foreground">No sessions held yet.</p>
          ) : (
            <ul className="space-y-2">
              {held.map((x) => (
                <li key={x.id} className="flex items-center gap-2.5">
                  <KindIcon kind={x.kind} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm">{x.title}</div>
                    <SessionWhen s={x} />
                  </div>
                  <MarkChip mark={x.attendance[traineeId]} />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel>
          <PanelTitle
            action={
              isAdmin &&
              candidate && (
                <Button asChild size="sm" variant="ghost">
                  <Link to={`/admin/candidates/${candidate.id}`}>Candidate record</Link>
                </Button>
              )
            }
          >
            Intake
          </PanelTitle>
          {!candidate ? (
            <p className="text-sm text-muted-foreground">Joined without an intake record.</p>
          ) : (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">Education</dt>
              <dd>
                {candidate.degree} {candidate.specialisation}, {candidate.college} ({candidate.graduationYear})
              </dd>
              <dt className="text-muted-foreground">Screening</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <span className="num font-medium">{screeningScore(candidate, program.intake) ?? "—"}</span>
                <RecommendationBadge rec={recommendation(candidate, program.intake)} />
              </dd>
              {program.intake.screening.map((d) => (
                <React.Fragment key={d.id}>
                  <dt className="pl-2 text-xs text-muted-foreground">{d.label}</dt>
                  <dd className="num text-xs">{candidate.screening[d.id] ?? "—"}</dd>
                </React.Fragment>
              ))}
              {candidate.screeningNotes && (
                <>
                  <dt className="text-muted-foreground">Notes</dt>
                  <dd className="text-xs">{candidate.screeningNotes}</dd>
                </>
              )}
              <dt className="text-muted-foreground">Source</dt>
              <dd>{candidate.source}</dd>
            </dl>
          )}
        </Panel>
      </div>

      <Panel>
        <PanelTitle>Assessment sittings</PanelTitle>
        <ul className="divide-y">
          {ASSESSMENTS.flatMap((a) =>
            finishedSittings(sittings, a.id, traineeId).map((s) => ({ a, s, score: scoreSitting(s, a) })),
          ).map(({ a, s, score }) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <Link to={`/assessments/${a.id}/result/${s.id}`} className="min-w-0 flex-1 truncate hover:underline">
                {a.title} · attempt {s.attempt}
              </Link>
              <span className="text-xs text-muted-foreground">{fmtDateTime(s.finishedAt ?? s.startedAt)}</span>
              {integrityTotal(s.integrity) > 0 && (
                <span className="text-xs text-warning" title="Times the window was left, full screen exited or the camera went off">
                  {integrityTotal(s.integrity)} integrity {integrityTotal(s.integrity) === 1 ? "note" : "notes"}
                </span>
              )}
              <span className={score.passed ? "num font-semibold" : "num font-semibold text-danger"}>{score.percent}%</span>
            </li>
          ))}
        </ul>
      </Panel>
    </Page>
  )
}

function TrainerInputsPanel({ traineeId, inputs }: { traineeId: string; inputs: TrainerInputs }) {
  const toast = useToast()
  const [communication, setCommunication] = React.useState(inputs.communication?.toString() ?? "")
  const [capstone, setCapstone] = React.useState(inputs.capstoneDelivery?.toString() ?? "")
  const [notes, setNotes] = React.useState(inputs.notes)
  const [error, setError] = React.useState("")

  const parse = (s: string): number | null | undefined => {
    if (s.trim() === "") return null
    const n = Number(s)
    return Number.isInteger(n) && n >= 0 && n <= 100 ? n : undefined
  }

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    const c = parse(communication)
    const d = parse(capstone)
    if (c === undefined || d === undefined) {
      setError("Scores are whole numbers from 0 to 100, or blank.")
      return
    }
    setTrainerInputs(traineeId, { communication: c, capstoneDelivery: d, notes }, Date.now())
    toast("Saved", "success")
  }

  return (
    <Panel>
      <PanelTitle hint="These feed the Communication & Agile and Capstone delivery areas.">Trainer scores</PanelTitle>
      <form onSubmit={save} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="ti-comm" className="text-xs">
              Communication & Agile (0–100)
            </Label>
            <Input id="ti-comm" inputMode="numeric" value={communication} onChange={(e) => setCommunication(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ti-cap" className="text-xs">
              Capstone delivery (0–100)
            </Label>
            <Input id="ti-cap" inputMode="numeric" value={capstone} onChange={(e) => setCapstone(e.target.value)} />
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="ti-notes" className="text-xs">
            Notes (trainers only)
          </Label>
          <textarea
            id="ti-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-md border bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        {error && <p className="text-xs text-danger">{error}</p>}
        <Button type="submit" size="sm">
          <Save className="size-3.5" /> Save
        </Button>
      </form>
    </Panel>
  )
}
