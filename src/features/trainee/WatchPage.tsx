import { Link, Navigate, useParams } from "react-router-dom"
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, ExternalLink as ExternalIcon, FileText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { Page, PageHeader, Panel } from "@/components/wb"
import { MediaPlayer, MediaThumb } from "@/components/media"
import { cn } from "@/lib/utils"
import { findWeek, lessonHref, standInFor, watchItems, type WatchItem } from "@/domain/content"
import { PROVIDER_LABEL, resolveMedia } from "@/domain/media"
import { getCurriculum, setLessonDone } from "@/lib/workbench"
import { useMe } from "./useMe"

const KIND_LABEL = { video: "Video", reading: "Reading", example: "Worked example" }

/**
 * Watch (or read) one item of a week inside the Workbench: the week's lessons,
 * then its further-learning videos, with a playlist beside the player.
 */
export function WatchPage() {
  const { weekId = "", itemId = "" } = useParams()
  const { session, sc } = useMe()
  const week = findWeek(getCurriculum(), weekId)
  if (!week) return <Navigate to="/curriculum" replace />
  const wp = sc?.weeks.find((w) => w.week.id === week.id)
  if (wp && !wp.open) return <Navigate to={`/weeks/${week.id}`} replace />

  const items = watchItems(week)
  const index = items.findIndex((i) => i.id === itemId)
  if (index < 0) return <Navigate to={`/weeks/${week.id}`} replace />
  const item = items[index]
  if (item.lesson && item.lesson.kind !== "video") return <Navigate to={lessonHref(week.id, item.lesson)} replace />
  const prev = items[index - 1]
  const next = items[index + 1]
  const standIn = item.lesson ? standInFor(week, item.lesson) : undefined
  const playUrl = item.url || standIn?.url || ""
  const media = playUrl ? resolveMedia(playUrl) : null
  const isTrainee = session?.role === "trainee"
  const done = (i: WatchItem) => (i.lesson ? (sc?.evidence.lessonsDone.has(i.lesson.id) ?? false) : false)
  const to = (i: WatchItem) => (i.lesson && i.lesson.kind !== "video" ? lessonHref(week.id, i.lesson) : `/weeks/${week.id}/watch/${i.id}`)

  return (
    <Page>
      <PageHeader
        back={{ to: `/weeks/${week.id}?tab=${item.resource ? "explore" : "learn"}`, label: `Week ${week.number}: ${week.title}` }}
        eyebrow={item.lesson ? `Week ${week.number} · lesson` : `Week ${week.number} · further learning`}
        title={item.title}
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-4">
          {media ? (
            <MediaPlayer media={media} title={item.title} />
          ) : item.url ? (
            // Only readings get here: a video link that cannot play in-app is refused at the Content screen.
            <Panel className="flex flex-col items-center gap-3 py-12 text-center">
              <FileText className="size-8 text-muted-foreground" />
              <p className="text-sm">This reading is hosted on {new URL(item.url).hostname}.</p>
              <Button asChild variant="outline">
                <a href={item.url} target="_blank" rel="noopener noreferrer">
                  Open the reading <ExternalIcon className="size-3.5" />
                </a>
              </Button>
            </Panel>
          ) : (
            <div className="grid aspect-video place-items-center rounded-xl bg-muted text-center">
              <p className="max-w-sm text-sm text-muted-foreground">
                {session?.role === "trainer" || session?.role === "admin" ? (
                  <>
                    No link yet.{" "}
                    <Link to="/trainer/content" className="text-primary hover:underline">
                      Add it in Content links
                    </Link>
                    .
                  </>
                ) : (
                  "Your trainer has not added this lesson's video yet."
                )}
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {item.lesson && <Badge variant="outline">{KIND_LABEL[item.lesson.kind]}</Badge>}
            {item.resource && <Badge variant="outline">Further learning</Badge>}
            {media && <Badge variant="secondary">{PROVIDER_LABEL[media.provider]}</Badge>}
            {item.resource?.channel && <span className="text-xs text-muted-foreground">{item.resource.channel}</span>}
            {item.minutes && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="size-3" /> {item.minutes} min
              </span>
            )}
            {isTrainee && item.lesson && (
              <label className="ml-auto flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-muted">
                <Checkbox
                  checked={done(item)}
                  onCheckedChange={(v) => session && setLessonDone(session.userId, item.lesson!.id, v === true)}
                />
                Mark as done
              </label>
            )}
          </div>
          {standIn && (
            <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
              Hyreo's recording of this lesson is not uploaded yet. Playing the recommended video for this topic:{" "}
              <span className="font-medium text-foreground">{standIn.title}</span>
              {standIn.channel && ` (${standIn.channel})`}.
            </p>
          )}
          {item.summary && <p className="text-sm text-muted-foreground">{item.summary}</p>}

          <div className="flex flex-wrap justify-between gap-2">
            {prev ? (
              <Button asChild variant="outline" size="sm">
                <Link to={to(prev)}>
                  <ArrowLeft className="size-3.5" /> Previous
                </Link>
              </Button>
            ) : (
              <span />
            )}
            {next && (
              <Button asChild size="sm">
                <Link to={to(next)}>
                  Next: {next.title.length > 40 ? `${next.title.slice(0, 40)}…` : next.title} <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            )}
          </div>
        </div>

        <aside className="space-y-2">
          <h2 className="text-xs font-semibold text-muted-foreground uppercase">In this week</h2>
          <ol className="space-y-1.5">
            {items.map((i, n) => {
              const first = n === 0 || (i.resource && !items[n - 1].resource)
              return (
                <li key={i.id}>
                  {first && (
                    <div className="mt-3 mb-1 text-xs font-medium text-muted-foreground">
                      {i.resource ? "Further learning" : "Lessons"}
                    </div>
                  )}
                  <Link
                    to={to(i)}
                    aria-current={i.id === item.id ? "page" : undefined}
                    className={cn(
                      "flex gap-2.5 rounded-lg p-1.5 transition-colors hover:bg-card",
                      i.id === item.id && "bg-card ring-1 ring-primary/40",
                    )}
                  >
                    <MediaThumb
                      url={i.url || (i.lesson ? standInFor(week, i.lesson)?.url : "") || ""}
                      thumbnail={i.thumbnail}
                      kind={i.lesson?.kind ?? "video"}
                      className="w-28 shrink-0"
                      compact
                    />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-xs font-medium">{i.title}</span>
                      <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                        {done(i) && <CheckCircle2 className="size-3 text-success" />}
                        {i.minutes ? `${i.minutes} min` : i.resource?.channel ?? ""}
                      </span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ol>
        </aside>
      </div>
    </Page>
  )
}
