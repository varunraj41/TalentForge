/**
 * How a link plays inside the Workbench, and where its thumbnail comes from.
 *
 * Videos never send a trainee outside the application: every video link must
 * resolve to an in-app player here, or the Content screen refuses it and a
 * test fails on the curriculum file.
 *
 *   YouTube      watch / youtu.be / shorts / live / embed / playlist
 *                -> youtube-nocookie.com/embed (privacy-enhanced), thumbnail from i.ytimg.com
 *   Vimeo        vimeo.com/ID[/hash], player.vimeo.com/video/ID
 *   Loom         loom.com/share/ID
 *   Google Drive drive.google.com/file/d/ID  -> /preview, thumbnail from Drive
 *   Microsoft    Stream / SharePoint / OneDrive *embed* links
 *   Files        direct .mp4 .webm .ogv .m4v .mov  -> HTML5 <video>
 *   Google Docs  documents, slides and sheets (readings, not videos)
 *
 * Pure: no DOM, no network.
 */

export type Provider = "youtube" | "vimeo" | "loom" | "drive" | "microsoft" | "file" | "google-docs"

export interface Media {
  provider: Provider
  /** `iframe`: the provider's own player page; `video`: an HTML5 <video> element. */
  render: "iframe" | "video"
  src: string
  /** False for documents (Google Docs/Slides/Sheets), which open in-app but are not videos. */
  video: boolean
  thumbnail: string | null
}

export const PROVIDER_LABEL: Record<Provider, string> = {
  youtube: "YouTube",
  vimeo: "Vimeo",
  loom: "Loom",
  drive: "Google Drive",
  microsoft: "Microsoft Stream",
  file: "Video file",
  "google-docs": "Google Docs",
}

/** For the Content screen's error message. */
export const PLAYABLE_SOURCES =
  "a YouTube, Vimeo, Loom or Google Drive link, a Microsoft Stream/SharePoint embed link, or a direct .mp4/.webm file"

const YT_ID = /^[A-Za-z0-9_-]{11}$/
const YT_LIST = /^[A-Za-z0-9_-]+$/
const PLAYER_PARAMS = "rel=0&modestbranding=1&playsinline=1"

/** `t=90`, `t=90s`, `t=1m30s`, `start=90` -> seconds. */
function startSeconds(u: URL): number {
  const raw = u.searchParams.get("t") ?? u.searchParams.get("start") ?? ""
  if (/^\d+s?$/.test(raw)) return parseInt(raw, 10)
  const m = raw.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/)
  if (!m || !raw) return 0
  return (Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0)) * 60 + Number(m[3] ?? 0)
}

function youtube(u: URL, host: string): Media | null {
  let id: string | null = null
  if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0]
  else if (u.pathname === "/watch") id = u.searchParams.get("v")
  else {
    const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/)
    if (m) id = m[1]
  }
  const list = u.searchParams.get("list")
  if (id && YT_ID.test(id)) {
    const start = startSeconds(u)
    const extra = `${start ? `&start=${start}` : ""}${list && YT_LIST.test(list) ? `&list=${list}` : ""}`
    return {
      provider: "youtube",
      render: "iframe",
      src: `https://www.youtube-nocookie.com/embed/${id}?${PLAYER_PARAMS}${extra}`,
      video: true,
      thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    }
  }
  if (u.pathname === "/playlist" && list && YT_LIST.test(list)) {
    return {
      provider: "youtube",
      render: "iframe",
      src: `https://www.youtube-nocookie.com/embed/videoseries?list=${list}&${PLAYER_PARAMS}`,
      video: true,
      thumbnail: null,
    }
  }
  // Searches, channels, @handles: not a video, never playable.
  return null
}

export function resolveMedia(raw: string): Media | null {
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    return null
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null
  const host = u.hostname.toLowerCase().replace(/^(?:www|m)\./, "")

  if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "youtu.be") return youtube(u, host)

  if (host === "vimeo.com") {
    const m = u.pathname.match(/^\/(\d+)(?:\/([0-9a-f]+))?\/?$/)
    return m
      ? { provider: "vimeo", render: "iframe", src: `https://player.vimeo.com/video/${m[1]}${m[2] ? `?h=${m[2]}` : ""}`, video: true, thumbnail: null }
      : null
  }
  if (host === "player.vimeo.com") {
    const m = u.pathname.match(/^\/video\/(\d+)/)
    return m ? { provider: "vimeo", render: "iframe", src: `https://player.vimeo.com/video/${m[1]}${u.search}`, video: true, thumbnail: null } : null
  }

  if (host === "loom.com") {
    const m = u.pathname.match(/^\/(?:share|embed)\/([0-9a-f]{16,})/)
    return m ? { provider: "loom", render: "iframe", src: `https://www.loom.com/embed/${m[1]}`, video: true, thumbnail: null } : null
  }

  if (host === "drive.google.com") {
    const id = u.pathname.match(/^\/file\/d\/([^/]+)/)?.[1] ?? (u.pathname === "/open" ? u.searchParams.get("id") : null)
    return id
      ? {
          provider: "drive",
          render: "iframe",
          src: `https://drive.google.com/file/d/${id}/preview`,
          video: true,
          thumbnail: `https://drive.google.com/thumbnail?id=${id}&sz=w640`,
        }
      : null
  }

  if (host === "docs.google.com") {
    const m = u.pathname.match(/^\/(document|presentation|spreadsheets)\/d\/([^/]+)/)
    return m
      ? {
          provider: "google-docs",
          render: "iframe",
          src: `https://docs.google.com/${m[1]}/d/${m[2]}/${m[1] === "presentation" ? "embed" : "preview"}`,
          video: false,
          thumbnail: null,
        }
      : null
  }

  const microsoftEmbed =
    (host.endsWith(".sharepoint.com") && (u.pathname.includes("/_layouts/15/embed.aspx") || u.searchParams.has("embed"))) ||
    (host === "onedrive.live.com" && u.pathname.startsWith("/embed")) ||
    (host === "web.microsoftstream.com" && u.pathname.startsWith("/embed/"))
  if (microsoftEmbed) return { provider: "microsoft", render: "iframe", src: u.toString(), video: true, thumbnail: null }

  if (/\.(mp4|webm|ogv|ogg|m4v|mov)$/i.test(u.pathname)) {
    return { provider: "file", render: "video", src: u.toString(), video: true, thumbnail: null }
  }
  return null
}

/** True when the link plays as a video inside the Workbench. */
export function isPlayableVideo(raw: string): boolean {
  return resolveMedia(raw)?.video === true
}

/** The thumbnail to show: an explicit one wins, then the provider's, else none (the UI draws a placeholder). */
export function thumbnailFor(url: string, explicit?: string): string | null {
  if (explicit && explicit.trim()) return explicit.trim()
  return url ? (resolveMedia(url)?.thumbnail ?? null) : null
}

export interface LinkCheck {
  /** False blocks saving. */
  ok: boolean
  /** True when it plays or opens inside the Workbench. */
  inApp: boolean
  label: string
  /** Why it was refused, for the form. */
  problem?: string
}

/**
 * The rule the Content screen applies to a lesson or further-learning link.
 * Videos must play inside the Workbench; readings may open outside it when the
 * site cannot be shown in-app.
 */
export function checkLink(kind: "video" | "reading" | "example" | "article" | "forum" | "course", raw: string): LinkCheck {
  const url = raw.trim()
  if (!url) return { ok: true, inApp: false, label: "No link" }
  let parsed: URL | null = null
  try {
    parsed = new URL(url)
  } catch {
    parsed = null
  }
  if (!parsed || (parsed.protocol !== "https:" && parsed.protocol !== "http:")) {
    return { ok: false, inApp: false, label: "Not a web link", problem: "Use a full web address starting with https://" }
  }
  const media = resolveMedia(url)
  if (kind === "video") {
    return media?.video
      ? { ok: true, inApp: true, label: "Plays in the Workbench" }
      : {
          ok: false,
          inApp: false,
          label: "Won't play inside",
          problem: `Videos must play inside the Workbench. Use ${PLAYABLE_SOURCES}. A YouTube search or channel page is not a video.`,
        }
  }
  return media ? { ok: true, inApp: true, label: "Opens in the Workbench" } : { ok: true, inApp: false, label: "Opens in a new tab" }
}

/** The same player, asked to start playing as soon as it loads (used after a click, so browsers allow it). */
export function withAutoplay(m: Media): Media {
  if (m.render === "video") return m
  if (m.provider === "youtube" || m.provider === "vimeo" || m.provider === "loom") {
    return { ...m, src: `${m.src}${m.src.includes("?") ? "&" : "?"}autoplay=1` }
  }
  return m
}
