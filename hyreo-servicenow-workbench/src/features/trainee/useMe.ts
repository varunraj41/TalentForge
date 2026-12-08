import { useNow, useStoreVersion } from "@/hooks/use-store"
import { getSession, scorecardFor, type Scorecard } from "@/lib/workbench"
import type { Session } from "@/domain/records"

/** The signed-in trainee and their live scorecard; re-renders on any stored change. */
export function useMe(): { session: Session | null; sc: Scorecard | null; now: number } {
  useStoreVersion()
  const now = useNow(30_000)
  const session = getSession()
  const sc = session?.role === "trainee" ? scorecardFor(session.userId, now) : null
  return { session, sc, now }
}
