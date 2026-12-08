import * as React from "react"
import { getVersion, subscribe } from "@/lib/storage"

/** Re-render whenever stored data changes. Read through `@/lib/workbench` after calling it. */
export function useStoreVersion(): number {
  return React.useSyncExternalStore(subscribe, getVersion, getVersion)
}

/** The current time, refreshed every `ms` milliseconds. */
export function useNow(ms = 30_000): number {
  const [now, setNow] = React.useState(() => Date.now())
  React.useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms)
    return () => window.clearInterval(id)
  }, [ms])
  return now
}
