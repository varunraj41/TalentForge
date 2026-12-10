import * as React from "react"
import { Copy, Plus, Save, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Page, PageHeader, Panel, PanelTitle } from "@/components/wb"
import { useToast } from "@/components/Toaster"
import { cn } from "@/lib/utils"
import { useStoreVersion } from "@/hooks/use-store"
import { BASE_CURRICULUM, isAcceptableUrl } from "@/domain/content"
import { PLAYABLE_SOURCES, checkLink, resolveMedia } from "@/domain/media"
import { MediaPlayer, MediaThumb } from "@/components/media"
import type { Resource, ResourceSource } from "@/domain/types"
import { getCurriculum, getOverrides, setOverrides } from "@/lib/workbench"
import { PlanTabs } from "@/components/SectionTabs"

const SOURCES: ResourceSource[] = [
  "YouTube",
  "ServiceNow Docs",
  "ServiceNow Developer",
  "ServiceNow Community",
  "ServiceNow University",
  "Reddit",
  "Stack Overflow",
  "Other",
]
const KINDS: Resource["kind"][] = ["video", "article", "forum", "course"]

/**
 * Where the content team attaches the online material: a link per lesson
 * (YouTube and Google Drive links play inside the Workbench) and extra public
 * links per week. Changes are kept apart from the declared curriculum and can
 * be copied out as JSON to make them permanent.
 */
export function ContentPage() {
  useStoreVersion()
  const toast = useToast()
  const curriculum = getCurriculum()
  const [weekId, setWeekId] = React.useState(curriculum.weeks[0].id)
  const week = curriculum.weeks.find((w) => w.id === weekId) ?? curriculum.weeks[0]
  const overrides = getOverrides()
  const linked = curriculum.weeks.flatMap((w) => w.lessons).filter((l) => l.url.trim()).length
  const total = curriculum.weeks.flatMap((w) => w.lessons).length

  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(overrides, null, 2))
      toast("Copied. Send it to the developer to make the links permanent.", "success")
    } catch {
      toast("Could not reach the clipboard in this browser.", "error")
    }
  }

  return (
    <Page>
      <PageHeader
        eyebrow="Trainer"
        title="Content links"
        description="Attach your theory notes and video tutorials to each lesson, and add public links for further learning. YouTube and Google Drive links play inside TalentForge; anything else opens in a new tab."
        actions={
          <Button variant="outline" size="sm" onClick={copyJson}>
            <Copy className="size-3.5" /> Copy changes as JSON
          </Button>
        }
      />
      <PlanTabs />

      <div className="flex flex-wrap items-center gap-3">
        <Label htmlFor="content-week" className="text-sm">
          Week
        </Label>
        <select
          id="content-week"
          value={week.id}
          onChange={(e) => setWeekId(e.target.value)}
          className="rounded-md border bg-card px-3 py-1.5 text-sm"
        >
          {curriculum.weeks.map((w) => (
            <option key={w.id} value={w.id}>
              Week {w.number}: {w.title}
            </option>
          ))}
        </select>
        <span className="text-xs text-muted-foreground">
          {linked} of {total} lessons have a link
        </span>
      </div>

      <LessonLinks key={`lessons-${week.id}`} weekId={week.id} />
      <ExtraResources key={`res-${week.id}`} weekId={week.id} />
    </Page>
  )
}

function LessonLinks({ weekId }: { weekId: string }) {
  const toast = useToast()
  const week = getCurriculum().weeks.find((w) => w.id === weekId)!
  const [drafts, setDrafts] = React.useState<Record<string, { url: string; thumb: string }>>(() =>
    Object.fromEntries(week.lessons.map((l) => [l.id, { url: l.url, thumb: l.thumbnail ?? "" }])),
  )
  const [preview, setPreview] = React.useState<string | null>(null)
  const draft = (id: string) => drafts[id] ?? { url: "", thumb: "" }
  const checks = Object.fromEntries(week.lessons.map((l) => [l.id, checkLink(l.kind, draft(l.id).url)]))
  const badThumb = (id: string) => !isAcceptableUrl(draft(id).thumb)
  const blocked = week.lessons.some((l) => !checks[l.id].ok || badThumb(l.id))
  const dirty = week.lessons.some((l) => draft(l.id).url !== l.url || draft(l.id).thumb !== (l.thumbnail ?? ""))

  const save = () => {
    if (blocked) return
    const o = getOverrides()
    const lessonUrls = { ...o.lessonUrls }
    const lessonThumbs = { ...(o.lessonThumbs ?? {}) }
    for (const l of week.lessons) {
      const declared = BASE_CURRICULUM.weeks.flatMap((w) => w.lessons).find((x) => x.id === l.id)
      const url = draft(l.id).url.trim()
      const thumb = draft(l.id).thumb.trim()
      if (url === (declared?.url ?? "")) delete lessonUrls[l.id]
      else lessonUrls[l.id] = url
      if (thumb === (declared?.thumbnail ?? "")) delete lessonThumbs[l.id]
      else lessonThumbs[l.id] = thumb
    }
    setOverrides({ ...o, lessonUrls, lessonThumbs })
    toast("Lesson links saved", "success")
  }

  const set = (id: string, patch: Partial<{ url: string; thumb: string }>) =>
    setDrafts((d) => ({ ...d, [id]: { ...draft(id), ...patch } }))

  return (
    <Panel>
      <PanelTitle
        hint={`Video lessons must play inside TalentForge: ${PLAYABLE_SOURCES}. Readings can also be a Google Doc, Slides or any web page.`}
        action={
          <Button size="sm" onClick={save} disabled={!dirty || blocked}>
            <Save className="size-3.5" /> Save lesson links
          </Button>
        }
      >
        Lessons
      </PanelTitle>
      <ul className="space-y-4">
        {week.lessons.map((l) => {
          const d = draft(l.id)
          const c = checks[l.id]
          return (
            <li key={l.id} className="grid gap-3 sm:grid-cols-[9rem_1fr]">
              <MediaThumb url={c.ok ? d.url : ""} thumbnail={isAcceptableUrl(d.thumb) ? d.thumb : undefined} kind={l.kind} compact />
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Label htmlFor={`url-${l.id}`} className="text-sm">
                    {l.title}
                  </Label>
                  <span className="text-xs text-muted-foreground capitalize">{l.kind}</span>
                  <Badge variant={!d.url.trim() ? "outline" : !c.ok ? "destructive" : c.inApp ? "success" : "secondary"} className="ml-auto">
                    {c.label}
                  </Badge>
                </div>
                <Input
                  id={`url-${l.id}`}
                  value={d.url}
                  placeholder={l.kind === "video" ? "https://www.youtube.com/watch?v=…" : "https://docs.google.com/document/d/…"}
                  aria-invalid={!c.ok}
                  aria-describedby={c.problem ? `url-${l.id}-problem` : undefined}
                  onChange={(e) => set(l.id, { url: e.target.value })}
                />
                {c.problem && (
                  <p id={`url-${l.id}-problem`} className="text-xs text-danger">
                    {c.problem}
                  </p>
                )}
                {c.ok && c.inApp && (
                  <Button type="button" variant="ghost" size="xs" onClick={() => setPreview(preview === l.id ? null : l.id)}>
                    {preview === l.id ? "Hide preview" : "Preview in the player"}
                  </Button>
                )}
                {preview === l.id && c.ok && resolveMedia(d.url) && (
                  <div className="max-w-xl space-y-1">
                    <MediaPlayer media={resolveMedia(d.url)!} title={l.title} />
                    <p className="text-xs text-muted-foreground">
                      If the player says the video is unavailable, its owner does not allow it to be played on other sites; pick another video.
                    </p>
                  </div>
                )}
                <Input
                  aria-label={`Custom thumbnail for ${l.title} (optional)`}
                  value={d.thumb}
                  placeholder="Custom thumbnail image URL (optional; YouTube and Drive links get one automatically)"
                  className="h-7 text-xs"
                  aria-invalid={badThumb(l.id)}
                  onChange={(e) => set(l.id, { thumb: e.target.value })}
                />
              </div>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

function ExtraResources({ weekId }: { weekId: string }) {
  const toast = useToast()
  const week = getCurriculum().weeks.find((w) => w.id === weekId)!
  const declared = BASE_CURRICULUM.weeks.find((w) => w.id === weekId)?.resources ?? []
  const added = getOverrides().extraResources[weekId] ?? []
  const [title, setTitle] = React.useState("")
  const [url, setUrl] = React.useState("")
  const [source, setSource] = React.useState<ResourceSource>("YouTube")
  const [kind, setKind] = React.useState<Resource["kind"]>("video")
  const [description, setDescription] = React.useState("")
  const [error, setError] = React.useState("")

  const linkCheck = checkLink(kind, url)
  const add = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !url.trim()) {
      setError("Give the link a title and a web address.")
      return
    }
    if (!linkCheck.ok) {
      setError(linkCheck.problem ?? "That link cannot be used.")
      return
    }
    const o = getOverrides()
    const list = o.extraResources[weekId] ?? []
    const res: Resource = {
      id: `${weekId}-x${Date.now()}`,
      title: title.trim(),
      url: url.trim(),
      source,
      kind,
      ...(description.trim() && kind !== "video" ? { description: description.trim() } : {}),
    }
    setOverrides({ ...o, extraResources: { ...o.extraResources, [weekId]: [...list, res] } })
    setTitle("")
    setUrl("")
    setDescription("")
    setError("")
    toast("Link added", "success")
  }

  const remove = (id: string) => {
    const o = getOverrides()
    setOverrides({
      ...o,
      extraResources: { ...o.extraResources, [weekId]: (o.extraResources[weekId] ?? []).filter((r) => r.id !== id) },
    })
  }

  return (
    <Panel>
      <PanelTitle hint={`${week.resources.length} links this week. Videos play inside TalentForge; docs and forum threads open in a new tab.`}>
        Further learning
      </PanelTitle>
      <ul className="divide-y">
        {[...declared.map((r) => ({ r, mine: false })), ...added.map((r) => ({ r, mine: true }))].map(({ r, mine }) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <a href={r.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 hover:underline">
              <span className="block truncate">{r.title}</span>
              {r.description && <span className="block truncate text-xs text-muted-foreground">{r.description}</span>}
            </a>
            <Badge variant="outline">{r.source}</Badge>
            {mine ? (
              <Button size="icon-sm" variant="ghost" aria-label={`Remove ${r.title}`} onClick={() => remove(r.id)}>
                <Trash2 className="size-3.5" />
              </Button>
            ) : (
              <span className="w-7 text-center text-xs text-muted-foreground" title="Declared in the curriculum file">
                file
              </span>
            )}
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="mt-4 grid gap-2 rounded-lg bg-muted/50 p-3 md:grid-cols-[1.2fr_1.5fr_auto_auto_auto] md:items-end">
        <div className="space-y-1">
          <Label htmlFor="res-title" className="text-xs">
            Title
          </Label>
          <Input id="res-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="res-url" className="text-xs">
            Link
          </Label>
          <Input
            id="res-url"
            value={url}
            placeholder={kind === "video" ? "https://www.youtube.com/watch?v=…" : "https://"}
            aria-invalid={!!url.trim() && !linkCheck.ok}
            onChange={(e) => {
              setUrl(e.target.value)
              setError("")
            }}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="res-source" className="text-xs">
            Source
          </Label>
          <select
            id="res-source"
            value={source}
            onChange={(e) => setSource(e.target.value as ResourceSource)}
            className="h-8 rounded-md border bg-card px-2 text-sm"
          >
            {SOURCES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="res-kind" className="text-xs">
            Kind
          </Label>
          <select
            id="res-kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as Resource["kind"])}
            className={cn("h-8 rounded-md border bg-card px-2 text-sm capitalize")}
          >
            {KINDS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </div>
        <Button type="submit" size="sm">
          <Plus className="size-3.5" /> Add
        </Button>
        {kind !== "video" && (
          <div className="space-y-1 md:col-span-5">
            <Label htmlFor="res-desc" className="text-xs">
              What will the trainee learn there? (one sentence, shown on the card)
            </Label>
            <Input id="res-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        )}
        {error && <p className="text-xs text-danger md:col-span-5">{error}</p>}
      </form>
    </Panel>
  )
}
