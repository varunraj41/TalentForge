/**
 * The Real Story Engine's rules: which stories a trainee has been handed, and
 * where each one stands. Pure.
 */
import type { StoryAssignment, StorySubmission } from "@/domain/records"
import type { Story, StoryDifficulty, StoryKind } from "@/domain/types"

export const STORY_KIND_LABEL: Record<StoryKind, string> = {
  feature: "New feature",
  defect: "Defect",
  enhancement: "Enhancement",
}

export const DIFFICULTY_LABEL: Record<StoryDifficulty, string> = {
  starter: "Starter",
  intermediate: "Intermediate",
  advanced: "Advanced",
}

export type StoryStatus = "todo" | "in_review" | "changes" | "accepted"

export const STORY_STATUS_LABEL: Record<StoryStatus, string> = {
  todo: "To do",
  in_review: "In review",
  changes: "Changes requested",
  accepted: "Accepted",
}

/**
 * The stories handed to a trainee, through their cohort or to them directly.
 * When one story was assigned twice, the earlier due date wins.
 */
export function assignedTo(traineeId: string, cohortId: string, assignments: StoryAssignment[]): StoryAssignment[] {
  const mine = assignments.filter((a) => a.cohortId === cohortId && (a.traineeId === null || a.traineeId === traineeId))
  const byStory = new Map<string, StoryAssignment>()
  for (const a of mine) {
    const prev = byStory.get(a.storyId)
    if (!prev || a.dueAt < prev.dueAt) byStory.set(a.storyId, a)
  }
  return [...byStory.values()].sort((a, b) => a.dueAt - b.dueAt)
}

export interface StoryProgress {
  status: StoryStatus
  submissions: StorySubmission[]
  latest: StorySubmission | null
  /** The latest reviewed score, if any. */
  score: number | null
}

export function storyProgress(traineeId: string, storyId: string, submissions: StorySubmission[]): StoryProgress {
  const mine = submissions
    .filter((s) => s.traineeId === traineeId && s.storyId === storyId)
    .sort((a, b) => a.submittedAt - b.submittedAt)
  const latest = mine[mine.length - 1] ?? null
  const status: StoryStatus = !latest
    ? "todo"
    : latest.status === "pending"
      ? "in_review"
      : latest.status === "accepted"
        ? "accepted"
        : "changes"
  const scored = [...mine].reverse().find((s) => s.status !== "pending" && s.score !== null)
  return { status, submissions: mine, latest, score: scored?.score ?? null }
}

/** Open (not accepted) and past its due date. */
export function isOverdue(progress: StoryProgress, a: StoryAssignment, now: number): boolean {
  return progress.status !== "accepted" && progress.status !== "in_review" && a.dueAt < now
}

/** What is missing from a trainer's story before it can be saved. Empty when it is complete. */
export function storyProblems(s: Pick<Story, "title" | "client" | "requester" | "narrative" | "acceptance" | "estimatedHours" | "week">): string[] {
  const out: string[] = []
  if (!s.title.trim()) out.push("Give the story a title.")
  if (!s.client.trim()) out.push("Name the client.")
  if (!s.requester.trim()) out.push("Say who is asking.")
  if (s.narrative.trim().length < 40) out.push("Tell the story in at least a couple of sentences.")
  if (s.acceptance.filter((x) => x.trim()).length < 2) out.push("Add at least two acceptance criteria.")
  if (!(s.estimatedHours > 0)) out.push("Estimate the hours.")
  if (!(s.week >= 1 && s.week <= 12)) out.push("Pick the week it fits.")
  return out
}
