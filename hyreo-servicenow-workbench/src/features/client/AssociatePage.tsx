import { Navigate, useParams } from "react-router-dom"
import { Page, PageHeader } from "@/components/wb"
import { useNow, useStoreVersion } from "@/hooks/use-store"
import { getSession, scorecardFor } from "@/lib/workbench"
import { ScorecardView } from "@/features/scorecard/ScorecardView"

export function AssociatePage() {
  useStoreVersion()
  const now = useNow(60_000)
  const { traineeId = "" } = useParams()
  const sc = scorecardFor(traineeId, now)
  // A client sees only associates trained for their own organisation.
  if (!sc || sc.cohort.client !== getSession()?.org) return <Navigate to="/client" replace />
  return (
    <Page>
      <PageHeader
        back={{ to: "/client", label: "Your associates" }}
        eyebrow={sc.cohort.name}
        title={sc.profile.name}
        description="Readiness scorecard. Lab scores come from automated validation on the associate's own instance or from trainer review."
      />
      <ScorecardView sc={sc} audience="client" now={now} />
    </Page>
  )
}
