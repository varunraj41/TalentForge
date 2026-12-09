import * as React from "react"
import { Link, Navigate, useNavigate, useParams } from "react-router-dom"
import { Pencil, Save, Send, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { EmptyNote, Field, NativeSelect, Page, PageHeader, Panel, PanelTitle, TextArea } from "@/components/wb"
import { useToast } from "@/components/Toaster"
import { fmtDate, fromDateInput, toDateInput } from "@/lib/format"
import { useNow, useStoreVersion } from "@/hooks/use-store"
import { DIFFICULTY_LABEL, STORY_KIND_LABEL, storyProblems } from "@/domain/stories"
import type { Lab, Story, StoryDifficulty, StoryKind } from "@/domain/types"
import {
  assignStory,
  cohortsForTrainer,
  findStory,
  getCohorts,
  getProgram,
  getSession,
  getStoryAssignments,
  getTrainee,
  traineesOf,
  unassignStory,
  upsertCustomStory,
} from "@/lib/workbench"
import { StoryBody, StoryMeta } from "./storyBits"

const DAY = 86_400_000

/**
 * A story in the library: read it and hand it out. Stories a trainer wrote can
 * also be edited here; `/trainer/stories/new` starts a fresh one.
 */
export function StoryEditorPage() {
  const { storyId = "new" } = useParams()
  // Keyed, so saving a new story (which moves to its own address) starts a fresh view.
  return <StoryEditor key={storyId} storyId={storyId} />
}

function StoryEditor({ storyId }: { storyId: string }) {
  useStoreVersion()
  const isNew = storyId === "new"
  const story = isNew ? undefined : findStory(storyId)
  const [editing, setEditing] = React.useState(isNew)
  if (!isNew && !story) return <Navigate to="/trainer/stories?view=library" replace />

  return (
    <Page>
      <PageHeader
        back={{ to: "/trainer/stories?view=library", label: "Story library" }}
        eyebrow={story ? story.client : "Real Story Engine"}
        title={story ? story.title : "New client story"}
        actions={
          story?.custom && !editing ? (
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              <Pencil className="size-3.5" /> Edit
            </Button>
          ) : undefined
        }
      />
      {editing ? (
        <StoryForm initial={story} onDone={() => setEditing(false)} />
      ) : (
        story && (
          <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
            <Panel>
              <PanelTitle>The request</PanelTitle>
              <StoryMeta story={story} className="mb-4" />
              <StoryBody story={story} />
            </Panel>
            <AssignPanel story={story} />
          </div>
        )
      )}
    </Page>
  )
}

const lines = (s: string) =>
  s
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean)

function StoryForm({ initial, onDone }: { initial?: Story; onDone: () => void }) {
  const toast = useToast()
  const navigate = useNavigate()
  const areas = getProgram().areas.filter((a) => a.id !== "knowledge" && a.id !== "communication")
  const [f, setF] = React.useState({
    title: initial?.title ?? "",
    client: initial?.client ?? "",
    requester: initial?.requester ?? "",
    kind: initial?.kind ?? ("feature" as StoryKind),
    area: initial?.area ?? ("admin" as Lab["area"]),
    week: String(initial?.week ?? 1),
    difficulty: initial?.difficulty ?? ("starter" as StoryDifficulty),
    hours: String(initial?.estimatedHours ?? 2),
    narrative: initial?.narrative ?? "",
    acceptance: initial?.acceptance.join("\n") ?? "",
    hints: initial?.hints.join("\n") ?? "",
  })
  const [problems, setProblems] = React.useState<string[]>([])
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    const story: Story = {
      id: initial?.id ?? `story-c-${f.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30)}-${Date.now().toString(36)}`,
      title: f.title.trim(),
      client: f.client.trim(),
      requester: f.requester.trim(),
      kind: f.kind,
      area: f.area,
      week: Number(f.week),
      difficulty: f.difficulty,
      narrative: f.narrative.trim(),
      acceptance: lines(f.acceptance),
      hints: lines(f.hints),
      estimatedHours: Number(f.hours),
      custom: true,
    }
    const p = storyProblems(story)
    setProblems(p)
    if (p.length) return
    upsertCustomStory(story)
    toast(initial ? "Story saved" : "Story added to the library", "success")
    if (initial) onDone()
    else navigate(`/trainer/stories/${story.id}`, { replace: true })
  }

  return (
    <Panel>
      <PanelTitle hint="Write it the way the client would say it. Trainees see everything except who wrote it.">
        {initial ? "Edit story" : "Write a story"}
      </PanelTitle>
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Title" htmlFor="st-title" className="md:col-span-2">
            <Input id="st-title" value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="What the client wants, in their words" />
          </Field>
          <Field label="Client" htmlFor="st-client" hint="A fictional customer, e.g. Contoso Retail">
            <Input id="st-client" value={f.client} onChange={(e) => set("client", e.target.value)} />
          </Field>
          <Field label="Who is asking" htmlFor="st-req" hint="Name and role">
            <Input id="st-req" value={f.requester} onChange={(e) => set("requester", e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Field label="Kind" htmlFor="st-kind">
            <NativeSelect id="st-kind" value={f.kind} onChange={(e) => set("kind", e.target.value as StoryKind)}>
              {Object.entries(STORY_KIND_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Area" htmlFor="st-area">
            <NativeSelect id="st-area" value={f.area} onChange={(e) => set("area", e.target.value as Lab["area"])}>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="From week" htmlFor="st-week">
            <NativeSelect id="st-week" value={f.week} onChange={(e) => set("week", e.target.value)}>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  Week {i + 1}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Difficulty" htmlFor="st-diff">
            <NativeSelect id="st-diff" value={f.difficulty} onChange={(e) => set("difficulty", e.target.value as StoryDifficulty)}>
              {Object.entries(DIFFICULTY_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Hours" htmlFor="st-hours">
            <Input id="st-hours" inputMode="decimal" value={f.hours} onChange={(e) => set("hours", e.target.value)} />
          </Field>
        </div>
        <Field label="The request" htmlFor="st-narr" hint="Two to five sentences, in the client's voice: the problem, who it hurts, what they want.">
          <TextArea id="st-narr" rows={4} value={f.narrative} onChange={(e) => set("narrative", e.target.value)} />
        </Field>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Acceptance criteria" htmlFor="st-acc" hint="One per line. Each should be checkable on the instance.">
            <TextArea id="st-acc" rows={5} value={f.acceptance} onChange={(e) => set("acceptance", e.target.value)} />
          </Field>
          <Field label="Hints (optional)" htmlFor="st-hints" hint="One per line. Trainees can open these if they are stuck.">
            <TextArea id="st-hints" rows={5} value={f.hints} onChange={(e) => set("hints", e.target.value)} />
          </Field>
        </div>
        {problems.length > 0 && (
          <ul className="list-disc space-y-0.5 rounded-lg bg-danger-soft py-2 pr-3 pl-7 text-xs text-danger">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <Button type="submit" size="sm">
            <Save className="size-3.5" /> {initial ? "Save changes" : "Add to library"}
          </Button>
          {initial ? (
            <Button type="button" size="sm" variant="ghost" onClick={onDone}>
              Cancel
            </Button>
          ) : (
            <Button asChild size="sm" variant="ghost">
              <Link to="/trainer/stories?view=library">Cancel</Link>
            </Button>
          )}
        </div>
      </form>
    </Panel>
  )
}

function AssignPanel({ story }: { story: Story }) {
  const toast = useToast()
  const now = useNow(60_000)
  const session = getSession()
  const cohorts = (session?.role === "trainer" ? cohortsForTrainer(session.name) : getCohorts()).filter((c) => traineesOf(c.id).length > 0)
  const [cohortId, setCohortId] = React.useState(cohorts[cohorts.length - 1]?.id ?? "")
  const [who, setWho] = React.useState("all")
  const [due, setDue] = React.useState(() => toDateInput(now + 7 * DAY))
  const [error, setError] = React.useState("")
  const trainees = traineesOf(cohortId)
  const existing = getStoryAssignments().filter((a) => a.storyId === story.id && cohorts.some((c) => c.id === a.cohortId))

  const assign = (e: React.FormEvent) => {
    e.preventDefault()
    const dueAt = fromDateInput(due, 18)
    if (!cohortId) return setError("Pick a cohort.")
    if (dueAt === null) return setError("Pick a due date.")
    const traineeId = who === "all" ? null : who
    if (existing.some((a) => a.cohortId === cohortId && a.traineeId === traineeId)) return setError("Already assigned to them.")
    const at = new Date().getTime()
    assignStory({
      id: `sa-${cohortId}-${story.id}-${traineeId ?? "all"}-${at.toString(36)}`,
      storyId: story.id,
      cohortId,
      traineeId,
      assignedBy: session?.name ?? "Trainer",
      assignedAt: at,
      dueAt,
    })
    setError("")
    toast(traineeId ? `Assigned to ${getTrainee(traineeId)?.name}` : "Assigned to the whole cohort", "success")
  }

  return (
    <Panel>
      <PanelTitle hint="Trainees see it under Client stories, with the due date.">Assign</PanelTitle>
      {cohorts.length === 0 ? (
        <EmptyNote>None of your cohorts has trainees yet.</EmptyNote>
      ) : (
        <form onSubmit={assign} className="space-y-3">
          <Field label="Cohort" htmlFor="as-cohort">
            <NativeSelect id="as-cohort" value={cohortId} onChange={(e) => (setCohortId(e.target.value), setWho("all"))}>
              {cohorts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Who" htmlFor="as-who">
            <NativeSelect id="as-who" value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="all">Whole cohort ({trainees.length})</option>
              {trainees.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Due" htmlFor="as-due">
            <Input id="as-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
          {error && <p className="text-xs text-danger">{error}</p>}
          <Button type="submit" size="sm">
            <Send className="size-3.5" /> Assign story
          </Button>
        </form>
      )}
      {existing.length > 0 && (
        <div className="mt-4 border-t pt-3">
          <h3 className="mb-1.5 text-xs font-semibold text-muted-foreground uppercase">Already assigned</h3>
          <ul className="space-y-1.5">
            {existing.map((a) => (
              <li key={a.id} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  {getCohorts().find((c) => c.id === a.cohortId)?.name} · {a.traineeId ? getTrainee(a.traineeId)?.name : "whole cohort"}
                  <span className="block text-xs text-muted-foreground">due {fmtDate(a.dueAt)}</span>
                </span>
                <Button size="icon-sm" variant="ghost" aria-label="Unassign" title="Unassign" onClick={() => unassignStory(a.id)}>
                  <Trash2 className="size-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  )
}
