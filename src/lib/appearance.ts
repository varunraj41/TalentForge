/**
 * Appearance: theme, accent and the navigation rail's collapsed state.
 *
 * Three localStorage keys. Theme and accent are attributes on <html> (the
 * values live in `src/index.css`, selected by attribute); the rail state is
 * read by React. They belong to the person at this screen, so they survive
 * signing out and "Reset demo data".
 *
 *   snwb.theme     "system" | "light" | "dark"
 *   snwb.accent    "blue" | "violet" | "emerald" | "amber"
 *   snwb.sidebar   "collapsed" | "expanded"
 *
 * `index.html` applies theme and accent before the first paint with a small
 * inline script that duplicates these key names and legal values; change both
 * together. This module imports nothing.
 */

export const THEME_KEY = "snwb.theme"
export const ACCENT_KEY = "snwb.accent"
export const SIDEBAR_KEY = "snwb.sidebar"
export const THEMES = ["system", "light", "dark"] as const
export const ACCENTS = ["blue", "violet", "emerald", "amber"] as const
export const SIDEBAR_STATES = ["collapsed", "expanded"] as const

export type Theme = (typeof THEMES)[number]
export type Accent = (typeof ACCENTS)[number]
export type SidebarState = (typeof SIDEBAR_STATES)[number]

export const DEFAULT_THEME: Theme = "system"
export const DEFAULT_ACCENT: Accent = "blue"
/** Expanded by default: the menu is short, and its labels read better than icons alone. Collapsing is opt-in. */
export const DEFAULT_SIDEBAR: SidebarState = "expanded"

function isTheme(v: unknown): v is Theme {
  return typeof v === "string" && (THEMES as readonly string[]).includes(v)
}

function isAccent(v: unknown): v is Accent {
  return typeof v === "string" && (ACCENTS as readonly string[]).includes(v)
}

function isSidebarState(v: unknown): v is SidebarState {
  return (
    typeof v === "string" && (SIDEBAR_STATES as readonly string[]).includes(v)
  )
}

/**
 * Every read and write is wrapped: localStorage throws in a private window
 * with site data blocked. A failed read returns the default and the app
 * carries on, the same contract `src/lib/storage.ts` holds for its data.
 */
export function readTheme(): Theme {
  try {
    const v = localStorage.getItem(THEME_KEY)
    return isTheme(v) ? v : DEFAULT_THEME
  } catch {
    return DEFAULT_THEME
  }
}

export function readAccent(): Accent {
  try {
    const v = localStorage.getItem(ACCENT_KEY)
    return isAccent(v) ? v : DEFAULT_ACCENT
  } catch {
    return DEFAULT_ACCENT
  }
}

export function readSidebarState(): SidebarState {
  try {
    const v = localStorage.getItem(SIDEBAR_KEY)
    return isSidebarState(v) ? v : DEFAULT_SIDEBAR
  } catch {
    return DEFAULT_SIDEBAR
  }
}

/**
 * A failed write is deliberately silent. The setting still applies for the
 * rest of the session, because `applyAppearance` has already run against the
 * document; only its persistence is lost.
 */
export function writeTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    /* Private window or blocked site data. */
  }
}

export function writeAccent(accent: Accent): void {
  try {
    localStorage.setItem(ACCENT_KEY, accent)
  } catch {
    /* Private window or blocked site data. */
  }
}

export function writeSidebarState(state: SidebarState): void {
  try {
    localStorage.setItem(SIDEBAR_KEY, state)
  } catch {
    /* Private window or blocked site data. */
  }
}

/**
 * Put both settings on <html>.
 *
 * `system` removes `data-theme` rather than setting it to anything: the
 * stylesheet's `@media (prefers-color-scheme: dark) :root:not([data-theme="light"])`
 * block is what renders dark then, so the absence of the attribute IS the
 * system state. `data-accent` is always set; an unrecognised value matches no
 * rule and falls through to the blue values written into the base blocks, so
 * nothing here needs to validate it a second time.
 */
export function applyAppearance(theme: Theme, accent: Accent): void {
  const root = document.documentElement
  if (theme === "system") root.removeAttribute("data-theme")
  else root.setAttribute("data-theme", theme)
  root.setAttribute("data-accent", accent)
}
