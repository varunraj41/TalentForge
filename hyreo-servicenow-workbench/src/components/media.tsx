import * as React from "react"
import { FileText, Lightbulb, Play, Video } from "lucide-react"
import { cn } from "@/lib/utils"
import { PROVIDER_LABEL, resolveMedia, thumbnailFor, withAutoplay, type Media } from "@/domain/media"

/**
 * A 16:9 thumbnail tile: the video's own image where one exists (YouTube,
 * Drive, or a custom thumbnail), otherwise a placeholder. A play badge marks
 * anything that plays inside the Workbench.
 */
export function MediaThumb({
  url,
  thumbnail,
  kind = "video",
  minutes,
  done,
  className,
  compact = false,
}: {
  url: string
  thumbnail?: string
  kind?: "video" | "reading" | "example"
  minutes?: number
  done?: boolean
  className?: string
  compact?: boolean
}) {
  const media = url ? resolveMedia(url) : null
  const src = thumbnailFor(url, thumbnail)
  // Keyed by address, so editing a link (Content screen preview) retries the new image.
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null)
  const failed = failedSrc !== null && failedSrc === src
  const Icon = kind === "reading" ? FileText : kind === "example" ? Lightbulb : Video

  return (
    <div className={cn("relative aspect-video overflow-hidden rounded-lg bg-muted", className)}>
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(src)}
          className="size-full object-cover"
        />
      ) : (
        <div className="grid size-full place-items-center bg-linear-to-br from-primary/20 via-primary/10 to-primary/5">
          <div className="flex flex-col items-center gap-1 text-primary/70">
            <Icon className={compact ? "size-5" : "size-8"} />
            {!compact && media && <span className="text-[11px] font-medium">{PROVIDER_LABEL[media.provider]}</span>}
          </div>
        </div>
      )}
      {media?.video && (
        <span className="absolute inset-0 grid place-items-center" aria-hidden>
          <span
            className={cn(
              "grid place-items-center rounded-full bg-black/65 text-white shadow-lg ring-1 ring-white/20",
              compact ? "size-7" : "size-12",
            )}
          >
            <Play className={cn("fill-current", compact ? "size-3" : "size-5")} />
          </span>
        </span>
      )}
      {minutes && !compact && (
        <span className="num absolute right-2 bottom-2 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-medium text-white">
          {minutes} min
        </span>
      )}
      {done && (
        <span className="absolute top-2 left-2 rounded bg-success px-1.5 py-0.5 text-[10px] font-semibold text-white">Done</span>
      )}
      {!url && !compact && (
        <span className="absolute inset-x-0 bottom-0 bg-black/60 px-2 py-1 text-[11px] text-white">Link not added yet</span>
      )}
    </div>
  )
}

/** Plays a resolved link inside the Workbench: the provider's player in a frame, or an HTML5 video for files. */
export function MediaPlayer({ media: base, title, autoplay = false }: { media: Media; title: string; autoplay?: boolean }) {
  const media = autoplay ? withAutoplay(base) : base
  return (
    <div className={cn("overflow-hidden rounded-xl bg-black", media.video ? "aspect-video" : "h-[75vh]")}>
      {media.render === "video" ? (
        <video src={media.src} controls playsInline autoPlay={autoplay} preload="metadata" className="size-full" aria-label={title} />
      ) : (
        <iframe
          key={media.src}
          src={media.src}
          title={title}
          className="size-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      )}
    </div>
  )
}
