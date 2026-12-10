import { Link } from "react-router-dom"
import { ArrowRight } from "lucide-react"
import { EmptyNote, Page, PageHeader, Panel, PanelTitle, Stat } from "@/components/wb"
import { assignedTo, isOverdue, storyProgress, type StoryStatus } from "@/domain/stories"
import { findStory, getStoryAssignments, getStorySubmissions } from "@/lib/workbench"
import { useMe } from "@/features/trainee/useMe"
import { DueLabel, StoryMeta, StoryStatusBadge } from "./storyBits"
import { ProgressTabs } from "@/components/SectionTabs"

const GROUPS: { title: string; hint: string; statuses: StoryStatus[] }[] = [
  { title: "To work on", hint: "Build these on your instance, then submit them for review", statuses: ["changes", "todo"] },
  { title: "With your trainer", hint: "Submitted and waiting for review", statuses: ["in_review"] },
  { title: "Accepted", hint: "Signed off by your trainer", statuses: ["accepted"] },
]

/**
 * The trainee's client stories: requests written the way a customer raises
 * them, handed out by trainers. Practice for project work; they are shown on
 * the scorecard but do not count towards readiness.
 */
export function MyStoriesPage() {
  const { sc, now } = useMe()
  if (!sc) return null
  const subs = getStorySubmissions()
  const items = assignedTo(sc.profile.id, sc.cohort.id, getStoryAssignments())
    .map((a) => ({ a, story: findStory(a.storyId), progress: storyProgress(sc.profile.id, a.storyId, subs) }))
    .filter((x): x is typeof x & { story: NonNullable<typeof x.story> } => !!x.story)

  return (
    <Page>
      <PageHeader
        eyebrow="Real-world practice"
        title="Client stories"
        description="Requests written the way a customer would raise them. Build each one on your own instance, then submit it; your trainer reviews it like a client sign-off."
      />
      <ProgressTabs />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Assigned" value={sc.stories.assigned} className="bg-card ring-1 ring-foreground/10" />
        <Stat label="Accepted" value={sc.stories.accepted} className="bg-card ring-1 ring-foreground/10" />
        <Stat label="In review" value={sc.stories.inReview} className="bg-card ring-1 ring-foreground/10" />
        <Stat label="Average score" value={sc.stories.averageScore ?? "—"} hint="from trainer reviews" className="bg-card ring-1 ring-foreground/10" />
      </div>
      {items.length === 0 ? (
        <EmptyNote>No stories have been assigned to you yet. Your trainer hands them out as the weeks go on.</EmptyNote>
      ) : (
        GROUPS.map((g) => {
          const rows = items.filter((x) => g.statuses.includes(x.progress.status))
          if (!rows.length) return null
          return (
            <Panel key={g.title}>
              <PanelTitle hint={g.hint}>{g.title}</PanelTitle>
              <ul className="grid gap-3 md:grid-cols-2">
                {rows.map(({ a, story, progress }) => (
                  <li key={a.id}>
                    <Link
                      to={`/stories/${story.id}`}
                      className="flex h-full flex-col gap-2 rounded-xl p-4 ring-1 ring-foreground/10 transition-colors hover:bg-muted/50 hover:ring-primary/30"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs text-muted-foreground">{story.client}</span>
                        <StoryStatusBadge status={progress.status} />
                      </div>
                      <span className="text-sm leading-snug font-semibold">{story.title}</span>
                      <StoryMeta story={story} />
                      <div className="mt-auto flex items-center justify-between pt-1">
                        <DueLabel dueAt={a.dueAt} now={now} done={progress.status === "accepted"} />
                        {isOverdue(progress, a, now) ? null : progress.score !== null ? (
                          <span className="num text-xs text-muted-foreground">Score {progress.score}</span>
                        ) : (
                          <ArrowRight className="size-4 text-muted-foreground" />
                        )}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )
        })
      )}
    </Page>
  )
}
