import * as React from "react"
import { Link, useSearchParams } from "react-router-dom"
import { Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EmptyNote, NativeSelect, Page, PageHeader, Panel, PanelTitle } from "@/components/wb"
import { useToast } from "@/components/Toaster"
import { cn } from "@/lib/utils"
import { fmtAgo, fmtDate } from "@/lib/format"
import { useNow, useStoreVersion } from "@/hooks/use-store"
import { storyProgress, STORY_KIND_LABEL } from "@/domain/stories"
import type { Cohort } from "@/domain/records"
import {
  cohortsForTrainer,
  findStory,
  getCohorts,
  getSession,
  getStoryAssignments,
  getStoryLibrary,
  getStorySubmissions,
  getTrainee,
  traineesOf,
  unassignStory,
} from "@/lib/workbench"
import { StoryReview } from "./StoryReview"
import { StoryMeta } from "./storyBits"
import { ReviewTabs } from "@/components/SectionTabs"

const VIEWS = [
  { id: "review", label: "To review" },
  { id: "assigned", label: "Assigned" },
  { id: "library", label: "Library" },
] as const
type View = (typeof VIEWS)[number]["id"]

/** Trainer's view of the Real Story Engine: review submissions, follow assignments, browse and write stories. */
export function TrainerStoriesPage() {
  useStoreVersion()
  const now = useNow(60_000)
  const [params, setParams] = useSearchParams()
  const view = (VIEWS.some((v) => v.id === params.get("view")) ? params.get("view") : "review") as View
  const session = getSession()
  const cohorts = session?.role === "trainer" ? cohortsForTrainer(session.name) : getCohorts()
  const mine = new Set(cohorts.flatMap((c) => traineesOf(c.id).map((t) => t.id)))
  const subs = getStorySubmissions().filter((s) => mine.has(s.traineeId))
  const pending = subs.filter((s) => s.status === "pending").sort((a, b) => a.submittedAt - b.submittedAt)

  return (
    <Page>
      <PageHeader
        eyebrow="Real Story Engine"
        title="Client stories"
        description="Client-style requests trainees build on their own instances. Hand them out by cohort or to one trainee, then review the work as the client would."
        actions={
          <Button asChild size="sm">
            <Link to="/trainer/stories/new">
              <Plus className="size-3.5" /> New story
            </Link>
          </Button>
        }
      />
      <ReviewTabs />
      <div role="tablist" aria-label="Stories" className="flex w-fit gap-1 rounded-lg bg-card p-1 ring-1 ring-foreground/10">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            role="tab"
            aria-selected={view === v.id}
            onClick={() => setParams({ view: v.id }, { replace: true })}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm",
              view === v.id ? "bg-primary/12 font-medium text-primary" : "text-muted-foreground hover:bg-muted",
            )}
          >
            {v.label}
            {v.id === "review" && pending.length > 0 && <span className="num ml-1.5 rounded-full bg-warning-soft px-1.5 text-xs text-warning">{pending.length}</span>}
          </button>
        ))}
      </div>

      {view === "review" && (
        <>
          <Panel>
            <PanelTitle hint="Oldest first">Waiting for review</PanelTitle>
            {pending.length === 0 ? (
              <EmptyNote>Nothing waiting.</EmptyNote>
            ) : (
              <div className="space-y-3">
                {pending.map((s) => (
                  <StoryReview key={s.id} submission={s} now={now} />
                ))}
              </div>
            )}
          </Panel>
          <Panel>
            <PanelTitle>Recently decided</PanelTitle>
            <ul className="divide-y">
              {subs
                .filter((s) => s.reviewedAt !== null)
                .sort((a, b) => (b.reviewedAt ?? 0) - (a.reviewedAt ?? 0))
                .slice(0, 10)
                .map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">
                      {getTrainee(s.traineeId)?.name} · {findStory(s.storyId)?.title ?? s.storyId}
                    </span>
                    <span className="text-xs text-muted-foreground">{s.reviewedAt ? fmtAgo(s.reviewedAt, now) : ""}</span>
                    <span className={cn("text-xs font-medium", s.status === "accepted" ? "text-success" : "text-danger")}>
                      {s.status === "accepted" ? `Accepted · ${s.score}` : "Changes requested"}
                    </span>
                  </li>
                ))}
            </ul>
          </Panel>
        </>
      )}

      {view === "assigned" && <AssignedView cohorts={cohorts} now={now} />}
      {view === "library" && <LibraryView />}
    </Page>
  )
}

function AssignedView({ cohorts, now }: { cohorts: Cohort[]; now: number }) {
  const toast = useToast()
  const [cohortId, setCohortId] = React.useState(() => cohorts.find((c) => traineesOf(c.id).length > 0 && Date.parse(c.startDate) <= now)?.id ?? cohorts[0]?.id ?? "")
  const cohort = cohorts.find((c) => c.id === cohortId)
  const trainees = cohort ? traineesOf(cohort.id) : []
  const subs = getStorySubmissions()
  const rows = getStoryAssignments()
    .filter((a) => a.cohortId === cohortId)
    .sort((a, b) => a.dueAt - b.dueAt)

  return (
    <Panel>
      <PanelTitle
        hint="Each story's progress across the trainees it was handed to"
        action={
          <NativeSelect aria-label="Cohort" value={cohortId} onChange={(e) => setCohortId(e.target.value)} className="w-56">
            {cohorts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        }
      >
        Assigned stories
      </PanelTitle>
      {rows.length === 0 ? (
        <EmptyNote>No stories assigned to this cohort yet. Open one in the library to assign it.</EmptyNote>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="py-2 pr-3 font-medium">Story</th>
                <th className="py-2 pr-3 font-medium">For</th>
                <th className="py-2 pr-3 font-medium">Due</th>
                <th className="py-2 pr-3 font-medium">Accepted</th>
                <th className="py-2 pr-3 font-medium">In review</th>
                <th className="py-2 pr-3 font-medium">Changes</th>
                <th className="py-2 pr-3 font-medium">Not submitted</th>
                <th className="py-2 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((a) => {
                const story = findStory(a.storyId)
                const who = a.traineeId ? trainees.filter((t) => t.id === a.traineeId) : trainees
                const statuses = who.map((t) => storyProgress(t.id, a.storyId, subs).status)
                const count = (s: string) => statuses.filter((x) => x === s).length
                return (
                  <tr key={a.id}>
                    <td className="py-2.5 pr-3">
                      <Link to={`/trainer/stories/${a.storyId}`} className="font-medium hover:underline">
                        {story?.title ?? a.storyId}
                      </Link>
                      {story && <div className="text-xs text-muted-foreground">{story.client} · {STORY_KIND_LABEL[story.kind]}</div>}
                    </td>
                    <td className="py-2.5 pr-3 text-xs">{a.traineeId ? (getTrainee(a.traineeId)?.name ?? "One trainee") : "Whole cohort"}</td>
                    <td className={cn("py-2.5 pr-3 text-xs", a.dueAt < now && count("todo") + count("changes") > 0 && "text-danger")}>{fmtDate(a.dueAt)}</td>
                    <td className="num py-2.5 pr-3">{count("accepted")}</td>
                    <td className="num py-2.5 pr-3">{count("in_review")}</td>
                    <td className="num py-2.5 pr-3">{count("changes")}</td>
                    <td className="num py-2.5 pr-3">{count("todo")}</td>
                    <td className="py-2.5 text-right">
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Unassign ${story?.title ?? a.storyId}`}
                        title="Unassign"
                        onClick={() => {
                          unassignStory(a.id)
                          toast("Story unassigned", "success")
                        }}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  )
}

function LibraryView() {
  const [week, setWeek] = React.useState("all")
  const stories = getStoryLibrary()
    .filter((s) => week === "all" || s.week === Number(week))
    .sort((a, b) => a.week - b.week || a.title.localeCompare(b.title))
  return (
    <Panel>
      <PanelTitle
        hint={`${getStoryLibrary().length} stories, including the ones trainers wrote`}
        action={
          <NativeSelect aria-label="Week" value={week} onChange={(e) => setWeek(e.target.value)} className="w-40">
            <option value="all">All weeks</option>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                From week {i + 1}
              </option>
            ))}
          </NativeSelect>
        }
      >
        Story library
      </PanelTitle>
      {stories.length === 0 ? (
        <EmptyNote>No stories start in that week.</EmptyNote>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {stories.map((s) => (
            <li key={s.id}>
              <Link
                to={`/trainer/stories/${s.id}`}
                className="flex h-full flex-col gap-2 rounded-xl p-4 ring-1 ring-foreground/10 transition-colors hover:bg-muted/50 hover:ring-primary/30"
              >
                <span className="text-xs text-muted-foreground">{s.client}</span>
                <span className="text-sm leading-snug font-semibold">{s.title}</span>
                <p className="line-clamp-2 text-xs text-muted-foreground">{s.narrative}</p>
                <StoryMeta story={s} className="mt-auto pt-1" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
