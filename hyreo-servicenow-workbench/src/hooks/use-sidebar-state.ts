/**
 * The React side of the navigation rail's collapsed/expanded state. The model
 * -- the key, its legal values, the read and write functions -- lives in
 * `@/lib/appearance` alongside theme and accent, which imports nothing.
 *
 * Unlike theme and accent there is no DOM write and no effect: the rail is a
 * React element, so the state only has to reach the component that renders it.
 * Nothing in `src/index.css` matches on it.
 */
import * as React from "react"
import {
  type SidebarState,
  readSidebarState,
  writeSidebarState,
} from "@/lib/appearance"

export interface Sidebar {
  sidebar: SidebarState
  expanded: boolean
  setSidebar: (state: SidebarState) => void
  toggleSidebar: () => void
}

export function useSidebarState(): Sidebar {
  const [sidebar, setSidebarState] = React.useState<SidebarState>(
    readSidebarState,
  )

  const setSidebar = React.useCallback((next: SidebarState) => {
    setSidebarState(next)
    writeSidebarState(next)
  }, [])

  const toggleSidebar = React.useCallback(() => {
    setSidebarState((current) => {
      const next = current === "expanded" ? "collapsed" : "expanded"
      writeSidebarState(next)
      return next
    })
  }, [])

  return { sidebar, expanded: sidebar === "expanded", setSidebar, toggleSidebar }
}
