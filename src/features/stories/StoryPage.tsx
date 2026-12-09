import * as React from "react"
import { Navigate, useParams } from "react-router-dom"
import { Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { EmptyNote, Field, Page, PageHeader, Panel, PanelTitle, TextArea } from "@/components/wb"
import { useToast } from "@/components/Toaster"
import { fmtAgo, fmtDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import { assignedTo, storyProgress, STORY_STATUS_LABEL } from "@/domain/stories"
import { findStory, getStoryAssignments, getStorySubmissions, submitStory } from "@/lib/workbench"
import { useMe } from "@/features/trainee/useMe"
import { InstanceCard } from "@/features/lab/InstanceCard"
import { CoachPanel } from "@/features/coach/CoachPanel"
import { DueLabel, StoryBody, StoryMeta, StoryStatusBadge } from "./storyBits"

/** One client story: the request, the submission form, the review history, and the coach. */
export function StoryPage() {
  const { storyId = "" } = useParams()
  const { sc, now } = useMe()
  if (!sc) return null
  const story = findStory(storyId)
  const assignment = assignedTo(sc.profile.id, sc.cohort.id, getStoryAssignments()).find((a) => a.storyId === storyId)
  if (!story || !assignment) return <Navigate to="/stories" replace />
  const progress = storyProgress(sc.profile.id, story.id, getStorySubmissions())
  const canSubmit = progress.status === "todo" || progress.status === "changes"

  return (
    <Page>
      <PageHeader
        back={{ to: "/stories", label: "Client stories" }}
        eyebrow={story.client}
        title={story.title}
        actions={<StoryStatusBadge status={progress.status} />}
      />
      <div className="grid gap-4 lg:grid-cols-[1.7fr_1fr]">
        <div className="space-y-4">
          <Panel>
            <PanelTitle action={<DueLabel dueAt={assignment.dueAt} now={now} done={progress.status === "accepted"} />}>The request</PanelTitle>
            <StoryMeta story={story} className="mb-4" />
            <StoryBody story={story} />
          </Panel>

          {canSubmit ? (
            <SubmitPanel key={progress.submissions.length} traineeId={sc.profile.id} storyId={story.id} again={progress.status === "changes"} />
          ) : (
            <Panel>
              <PanelTitle>{progress.status === "accepted" ? "Accepted" : "Waiting for review"}</PanelTitle>
              <p className="text-sm text-muted-foreground">
                {progress.status === "accepted"
                  ? "Your trainer signed this story off. Nice work."
                  : "Your trainer has it. You will see their decision and feedback here."}
              </p>
            </Panel>
          )}

          <Panel>
            <PanelTitle>Submissions</PanelTitle>
            {progress.submissions.length === 0 ? (
              <EmptyNote>Nothing submitted yet.</EmptyNote>
            ) : (
              <ol className="space-y-3">
                {[...progress.submissions].reverse().map((s) => (
                  <li key={s.id} className="rounded-lg p-3 ring-1 ring-foreground/10">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">{s.updateSet}</span>
                      <span className="text-xs text-muted-foreground">submitted {fmtDateTime(s.submittedAt)}</span>
                      <span
                        className={cn(
                          "ml-auto text-xs font-medium",
                          s.status === "accepted" ? "text-success" : s.status === "changes" ? "text-danger" : "text-warning",
                        )}
                      >
                        {s.status === "pending" ? STORY_STATUS_LABEL.in_review : s.status === "accepted" ? "Accepted" : "Changes requested"}
                        {s.score !== null && ` · ${s.score}`}
                      </span>
                    </div>
                    {s.note && <p className="mt-1 text-xs text-muted-foreground">“{s.note}”</p>}
                    {s.feedback && (
                      <p className="mt-2 rounded-md bg-muted/60 px-2.5 py-1.5 text-sm">
                        <span className="block text-[11px] text-muted-foreground">
                          {s.reviewer} · {s.reviewedAt ? fmtAgo(s.reviewedAt, now) : ""}
                        </span>
                        {s.feedback}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>

        <div className="space-y-4">
          <InstanceCard profile={sc.profile} />
          <CoachPanel topic={story.title} />
        </div>
      </div>
    </Page>
  )
}

function SubmitPanel({ traineeId, storyId, again }: { traineeId: string; storyId: string; again: boolean }) {
  const toast = useToast()
  const [updateSet, setUpdateSet] = React.useState("")
  const [note, setNote] = React.useState("")
  const [error, setError] = React.useState("")

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!updateSet.trim()) {
      setError("Name the update set your work is in, so your trainer can find it.")
      return
    }
    submitStory(traineeId, storyId, updateSet.trim(), note.trim(), Date.now())
    toast("Submitted for review", "success")
  }

  return (
    <Panel>
      <PanelTitle hint="Your trainer reviews it on your instance against the acceptance criteria.">
        {again ? "Resubmit after changes" : "Submit for review"}
      </PanelTitle>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Update set" htmlFor="story-us" hint="The update set (or scoped app) holding this work.">
          <Input id="story-us" value={updateSet} onChange={(e) => (setUpdateSet(e.target.value), setError(""))} placeholder="e.g. Riya - till routing" />
        </Field>
        <Field label="Note to your trainer" htmlFor="story-note" hint="What you built, how you tested it, and anything you were unsure about.">
          <TextArea id="story-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && <p className="text-xs text-danger">{error}</p>}
        <Button type="submit" size="sm">
          <Send className="size-3.5" /> {again ? "Resubmit" : "Submit for review"}
        </Button>
      </form>
    </Panel>
  )
}
