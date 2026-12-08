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
import { finishedSittings, scoreSitting } from "@/domain/assessment"
import { getReviews, getSittings, scorecardFor, setTrainerInputs } from "@/lib/workbench"
import type { TrainerInputs } from "@/domain/records"
import { ScorecardView } from "@/features/scorecard/ScorecardView"
import { ReviewDecision } from "./ReviewDecision"

export function TraineePage() {
  useStoreVersion()
  const now = useNow(30_000)
  const { traineeId = "" } = useParams()
  const sc = scorecardFor(traineeId, now)
  if (!sc) return <Navigate to="/trainer" replace />
  const pending = getReviews().filter((r) => r.traineeId === traineeId && r.status === "pending")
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
          <PanelTitle hint="Labs this trainee submitted for your review">Waiting for review</PanelTitle>
          {pending.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing waiting.</p>
          ) : (
            <div className="space-y-3">
              {pending.map((r) => (
                <ReviewDecision key={r.id} review={r} now={now} showTrainee={false} />
              ))}
            </div>
          )}
        </Panel>
      </div>

      <ScorecardView sc={sc} audience="trainer" now={now} />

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
              {s.integrity.hidden + s.integrity.blur > 0 && (
                <span className="text-xs text-warning">left window {s.integrity.hidden + s.integrity.blur}×</span>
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
