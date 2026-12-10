const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" })
const DATE_SHORT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" })
const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" })

export function fmtDate(ms: number): string {
  return DATE.format(new Date(ms))
}
export function fmtDateShort(ms: number): string {
  return DATE_SHORT.format(new Date(ms))
}
/** A time of day, 24-hour: "14:00". */
export function fmtTime(ms: number): string {
  return TIME.format(new Date(ms))
}
export function fmtDateTime(ms: number): string {
  const d = new Date(ms)
  return `${DATE_SHORT.format(d)}, ${TIME.format(d)}`
}

export function fmtAgo(ms: number, now: number): string {
  const s = Math.round((now - ms) / 1000)
  if (s < 45) return "just now"
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  return d === 1 ? "yesterday" : `${d} days ago`
}

export function fmtClock(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, "0")}`
}

export function fmtScore(n: number | null): string {
  return n === null ? "—" : String(n)
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`
}

/** A date input value (yyyy-mm-dd, local time) for a timestamp, and back. */
export function toDateInput(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
export function fromDateInput(v: string, hour = 0, minute = 0): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null
  const t = Date.parse(`${v}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`)
  return Number.isNaN(t) ? null : t
}

/** A duration in seconds, e.g. "45 s" or "1 min 56 s"; a dash when unknown. */
export function fmtDuration(seconds: number | null): string {
  if (seconds === null) return "—"
  if (seconds < 60) return `${seconds} s`
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return s ? `${m} min ${s} s` : `${m} min`
}
