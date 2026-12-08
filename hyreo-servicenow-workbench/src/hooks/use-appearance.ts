/**
 * The React side of appearance. The model -- keys, legal values, read and
 * write functions and the DOM write -- lives in `@/lib/appearance`, which imports
 * nothing; this file is the only place the two meet React.
 *
 * Both the signed-in shell and the login screen call this, which is why it is
 * here rather than exported from `AppShell`: the login route renders outside
 * the shell, and a screen should not have to import from the chrome to get a
 * global setting applied.
 */
import * as React from "react"
import {
  type Accent,
  type Theme,
  applyAppearance,
  readAccent,
  readTheme,
  writeAccent,
  writeTheme,
} from "@/lib/appearance"

export interface Appearance {
  theme: Theme
  accent: Accent
  setTheme: (theme: Theme) => void
  setAccent: (accent: Accent) => void
}

export function useAppearance(): Appearance {
  const [theme, setThemeState] = React.useState<Theme>(readTheme)
  const [accent, setAccentState] = React.useState<Accent>(readAccent)

  // The inline script in index.html has already set both attributes before
  // the first paint. This keeps them in step with state afterwards.
  React.useEffect(() => {
    applyAppearance(theme, accent)
  }, [theme, accent])

  const setTheme = React.useCallback((next: Theme) => {
    setThemeState(next)
    writeTheme(next)
  }, [])

  const setAccent = React.useCallback((next: Accent) => {
    setAccentState(next)
    writeAccent(next)
  }, [])

  return { theme, accent, setTheme, setAccent }
}
