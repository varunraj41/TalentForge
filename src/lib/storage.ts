/**
 * Browser storage under the `snwb.` prefix, with change notification so every
 * screen re-reads after a write. Falls back to memory when storage is blocked
 * (private windows, tests), so nothing throws.
 *
 * This is the frontend-only stand-in for the backend: each key below becomes
 * a table or an endpoint when the server arrives.
 */
import type { KeyValueStore } from "@/domain/validation/mock"

export const KEYS = {
  session: "snwb.session",
  cohorts: "snwb.cohorts",
  trainees: "snwb.trainees",
  lessons: "snwb.lessons",
  labRuns: "snwb.labRuns",
  reviews: "snwb.reviews",
  validationRequests: "snwb.validationRequests",
  sittings: "snwb.sittings",
  trainerInputs: "snwb.trainerInputs",
  content: "snwb.content",
  labTasks: "snwb.labTasks",
  simOutcome: "snwb.sim.outcome",
  meta: "snwb.meta",
  program: "snwb.program",
  trainers: "snwb.trainers",
  candidates: "snwb.candidates",
  liveSessions: "snwb.liveSessions",
  practicals: "snwb.practicals",
  practiceChecks: "snwb.practiceChecks",
  customStories: "snwb.customStories",
  storyAssignments: "snwb.storyAssignments",
  storySubmissions: "snwb.storySubmissions",
  liveReports: "snwb.validation.reports",
  liveSummaries: "snwb.validation.summaries",
  installId: "snwb.validation.install",
} as const

/** Data keys cleared by "Reset demo data". Appearance keys (theme, accent, rail) survive. */
export const DATA_KEY_PREFIXES = ["snwb.session", "snwb.cohorts", "snwb.trainees", "snwb.lessons", "snwb.labRuns",
  "snwb.reviews", "snwb.validationRequests", "snwb.sittings", "snwb.trainerInputs", "snwb.content", "snwb.labTasks", "snwb.sim.", "snwb.meta",
  "snwb.program", "snwb.trainers", "snwb.candidates", "snwb.liveSessions", "snwb.practicals", "snwb.practiceChecks", "snwb.customStories",
  "snwb.storyAssignments", "snwb.storySubmissions", "snwb.validation."]

const memory = new Map<string, string>()

function backend(): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  try {
    if (typeof localStorage !== "undefined") {
      const probe = "snwb.__probe"
      localStorage.setItem(probe, "1")
      localStorage.removeItem(probe)
      return localStorage
    }
  } catch {
    /* blocked: fall through */
  }
  return {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => void memory.set(k, v),
    removeItem: (k) => void memory.delete(k),
  }
}

const store = backend()
const cache = new Map<string, { raw: string; value: unknown }>()

let version = 0
const listeners = new Set<() => void>()

export function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function getVersion(): number {
  return version
}

/** Tell every subscribed screen to re-read. Also used when a simulated run reaches its end. */
export function notify(): void {
  version++
  for (const fn of listeners) fn()
}

if (typeof window !== "undefined") {
  // Another tab wrote: re-read here too (e.g. a trainer verifying a lab in a second tab).
  window.addEventListener("storage", (e) => {
    if (e.key?.startsWith("snwb.")) {
      cache.delete(e.key)
      notify()
    }
  })
}

export function read<T>(key: string, fallback: T): T {
  try {
    const raw = store.getItem(key)
    if (raw === null) return fallback
    const hit = cache.get(key)
    if (hit && hit.raw === raw) return hit.value as T
    const value = JSON.parse(raw) as T
    cache.set(key, { raw, value })
    return value
  } catch {
    return fallback
  }
}

export function write<T>(key: string, value: T): void {
  try {
    store.setItem(key, JSON.stringify(value))
  } catch {
    /* quota or blocked: the in-memory session still works this page-load */
  }
  cache.delete(key)
  notify()
}

export function remove(key: string): void {
  try {
    store.removeItem(key)
  } catch {
    /* ignore */
  }
  cache.delete(key)
}

export function clearData(): void {
  const keys: string[] = []
  try {
    if (typeof localStorage !== "undefined") {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (k && DATA_KEY_PREFIXES.some((p) => k.startsWith(p))) keys.push(k)
      }
    }
  } catch {
    /* ignore */
  }
  for (const k of [...keys, ...memory.keys()]) remove(k)
  memory.clear()
  notify()
}

/** The simulated validation client's storage. */
export const browserStore: KeyValueStore = {
  get: <T,>(key: string) => read<T | undefined>(key, undefined),
  set: <T,>(key: string, value: T) => write(key, value),
}
