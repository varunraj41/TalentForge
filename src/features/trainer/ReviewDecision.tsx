import * as React from "react"
import { CheckCircle2, ExternalLink as ExternalIcon, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useToast } from "@/components/Toaster"
import { fmtAgo } from "@/lib/format"
import { findLab } from "@/domain/content"
import type { ReviewRecord } from "@/domain/records"
import { decideReview, getCurriculum, getSession, getTrainee } from "@/lib/workbench"

/** One pending lab submission and the trainer's decision on it. */
export function ReviewDecision({ review, now, showTrainee = true }: { review: ReviewRecord; now: number; showTrainee?: boolean }) {
  const toast = useToast()
  const [score, setScore] = React.useState("")
  const [feedback, setFeedback] = React.useState("")
  const [error, setError] = React.useState("")
  const trainee = getTrainee(review.traineeId)
  const found = findLab(getCurriculum(), review.labId)
  const id = `rv-${review.id}`

  const decide = (status: "verified" | "rework") => {
    const n = score.trim() === "" ? null : Number(score)
    if (status === "verified" && (n === null || !Number.isInteger(n) || n < 0 || n > 100)) {
      setError("Enter a score from 0 to 100 to verify.")
      return
    }
    if (status === "rework" && !feedback.trim()) {
      setError("Say what needs to change.")
      return
    }
    decideReview(review.id, { status, score: n, feedback: feedback.trim(), reviewer: getSession()?.name ?? "Trainer" }, Date.now())
    toast(status === "verified" ? "Lab verified" : "Sent back for rework", "success")
  }

  return (
    <div className="space-y-3 rounded-lg p-3 ring-1 ring-foreground/10">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium">
            {showTrainee && trainee ? `${trainee.name} · ` : ""}
            {found ? `Week ${found.week.number}: ${found.lab.title}` : review.labId}
          </div>
          <div className="text-xs text-muted-foreground">
            Submitted {fmtAgo(review.submittedAt, now)} · “{review.note}”
          </div>
        </div>
        {trainee?.instanceUrl && (
          <Button asChild size="sm" variant="outline">
            <a href={trainee.instanceUrl} target="_blank" rel="noopener noreferrer">
              Open their instance <ExternalIcon className="size-3.5" />
            </a>
          </Button>
        )}
      </div>
      {found && (
        <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
          {found.lab.tasks.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      <div className="grid gap-2 sm:grid-cols-[7rem_1fr]">
        <div className="space-y-1">
          <Label htmlFor={`${id}-score`} className="text-xs">
            Score (0–100)
          </Label>
          <Input
            id={`${id}-score`}
            inputMode="numeric"
            value={score}
            onChange={(e) => {
              setScore(e.target.value)
              setError("")
            }}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${id}-fb`} className="text-xs">
            Feedback to the trainee
          </Label>
          <Input
            id={`${id}-fb`}
            value={feedback}
            onChange={(e) => {
              setFeedback(e.target.value)
              setError("")
            }}
          />
        </div>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => decide("verified")}>
          <CheckCircle2 className="size-3.5" /> Verify
        </Button>
        <Button size="sm" variant="outline" onClick={() => decide("rework")}>
          <RotateCcw className="size-3.5" /> Request rework
        </Button>
      </div>
    </div>
  )
}
