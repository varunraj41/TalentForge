import * as React from "react"
import { CheckCircle2, ExternalLink as ExternalIcon, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/wb"
import { useToast } from "@/components/Toaster"
import { fmtAgo } from "@/lib/format"
import type { StorySubmission } from "@/domain/records"
import { decideStory, findStory, getSession, getTrainee } from "@/lib/workbench"

/** One story submission waiting for a trainer: accept it with a score, or ask for changes. */
export function StoryReview({ submission, now }: { submission: StorySubmission; now: number }) {
  const toast = useToast()
  const [score, setScore] = React.useState("")
  const [feedback, setFeedback] = React.useState("")
  const [error, setError] = React.useState("")
  const trainee = getTrainee(submission.traineeId)
  const story = findStory(submission.storyId)
  const id = `sr-${submission.id}`

  const decide = (status: "accepted" | "changes") => {
    const n = score.trim() === "" ? null : Number(score)
    if (status === "accepted" && (n === null || !Number.isInteger(n) || n < 0 || n > 100)) {
      setError("Enter a score from 0 to 100 to accept.")
      return
    }
    if (status === "changes" && !feedback.trim()) {
      setError("Say what needs to change.")
      return
    }
    decideStory(submission.id, { status, score: n, feedback: feedback.trim(), reviewer: getSession()?.name ?? "Trainer" }, Date.now())
    toast(status === "accepted" ? "Story accepted" : "Changes requested", "success")
  }

  return (
    <div className="space-y-3 rounded-lg p-3 ring-1 ring-foreground/10">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium">
            {trainee?.name ?? submission.traineeId} · {story?.title ?? submission.storyId}
          </div>
          <div className="text-xs text-muted-foreground">
            {story ? `${story.client} · ` : ""}update set “{submission.updateSet}” · submitted {fmtAgo(submission.submittedAt, now)}
          </div>
          {submission.note && <p className="mt-1 text-xs text-muted-foreground">“{submission.note}”</p>}
        </div>
        {trainee?.instanceUrl && (
          <Button asChild size="sm" variant="outline">
            <a href={trainee.instanceUrl} target="_blank" rel="noopener noreferrer">
              Open their instance <ExternalIcon className="size-3.5" />
            </a>
          </Button>
        )}
      </div>
      {story && (
        <ol className="list-decimal space-y-0.5 pl-5 text-xs text-muted-foreground">
          {story.acceptance.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ol>
      )}
      <div className="grid gap-2 sm:grid-cols-[7rem_1fr]">
        <Field label="Score (0–100)" htmlFor={`${id}-score`}>
          <Input id={`${id}-score`} inputMode="numeric" value={score} onChange={(e) => (setScore(e.target.value), setError(""))} />
        </Field>
        <Field label="Feedback, as the client would hear it" htmlFor={`${id}-fb`}>
          <Input id={`${id}-fb`} value={feedback} onChange={(e) => (setFeedback(e.target.value), setError(""))} />
        </Field>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => decide("accepted")}>
          <CheckCircle2 className="size-3.5" /> Accept
        </Button>
        <Button size="sm" variant="outline" onClick={() => decide("changes")}>
          <RotateCcw className="size-3.5" /> Request changes
        </Button>
      </div>
    </div>
  )
}
