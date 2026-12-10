import * as React from "react"
import { Link } from "react-router-dom"
import { Clock, ExternalLink as ExternalIcon, FileText, Maximize2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { Panel } from "@/components/wb"
import { MediaPlayer } from "@/components/media"
import type { WatchItem } from "@/domain/content"
import type { Resource } from "@/domain/types"
import { PROVIDER_LABEL, resolveMedia } from "@/domain/media"

/**
 * The player at the top of a week's Learn / Further learning tab. A thumbnail
 * click loads the video here, in an iframe on this page, and starts it.
 */
export function InlinePlayer({
  item,
  watchHref,
  done,
  onDone,
  onClose,
  isTrainer,
  standIn,
}: {
  item: WatchItem
  /** A recommended video playing in place of a lesson that has no recording yet. */
  standIn?: Resource
  watchHref: string
  done?: boolean
  onDone?: (done: boolean) => void
  onClose: () => void
  isTrainer: boolean
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  const playUrl = item.url || standIn?.url || ""
  const media = playUrl ? resolveMedia(playUrl) : null

  // Bring the player into view when a thumbnail further down the page is clicked.
  React.useEffect(() => {
    ref.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [item.id])

  return (
    <div ref={ref} className="scroll-mt-4">
      <Panel className="space-y-3 p-3 md:p-4">
        {media ? (
          <MediaPlayer media={media} title={item.title} autoplay />
        ) : item.url ? (
          <div className="flex flex-col items-center gap-3 rounded-xl bg-muted py-12 text-center">
            <FileText className="size-8 text-muted-foreground" />
            <p className="text-sm">This reading is hosted on {new URL(item.url).hostname}.</p>
            <Button asChild variant="outline" size="sm">
              <a href={item.url} target="_blank" rel="noopener noreferrer">
                Open the reading <ExternalIcon className="size-3.5" />
              </a>
            </Button>
          </div>
        ) : (
          <div className="grid aspect-video place-items-center rounded-xl bg-muted px-6 text-center text-sm text-muted-foreground">
            {isTrainer ? (
              <span>
                No link yet.{" "}
                <Link to="/trainer/content" className="text-primary hover:underline">
                  Add it in Content links
                </Link>
                .
              </span>
            ) : (
              "Your trainer has not added this lesson's video yet."
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 flex-1 text-base font-semibold tracking-tight">{item.title}</h2>
          {media && <Badge variant="secondary">{PROVIDER_LABEL[media.provider]}</Badge>}
          {item.resource?.channel && <span className="text-xs text-muted-foreground">{item.resource.channel}</span>}
          {item.minutes && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="size-3" /> {item.minutes} min
            </span>
          )}
        </div>
        {standIn && (
          <p className="text-xs text-muted-foreground">
            Hyreo's recording is not uploaded yet. Playing the recommended video: {standIn.title}
            {standIn.channel && ` (${standIn.channel})`}.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {onDone && item.lesson && (
            <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-muted">
              <Checkbox checked={done} onCheckedChange={(v) => onDone(v === true)} />
              Mark as done
            </label>
          )}
          <div className="ml-auto flex gap-1">
            <Button asChild variant="ghost" size="sm">
              <Link to={watchHref}>
                <Maximize2 className="size-3.5" /> Full page
              </Link>
            </Button>
            <Button variant="ghost" size="sm" onClick={onClose}>
              <X className="size-3.5" /> Close
            </Button>
          </div>
        </div>
      </Panel>
    </div>
  )
}
