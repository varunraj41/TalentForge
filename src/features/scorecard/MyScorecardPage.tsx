import { Page, PageHeader } from "@/components/wb"
import { useMe } from "@/features/trainee/useMe"
import { ScorecardView } from "./ScorecardView"

export function MyScorecardPage() {
  const { sc, now } = useMe()
  if (!sc) return null
  return (
    <Page>
      <PageHeader
        eyebrow={sc.cohort.name}
        title="My scorecard"
        description="Where you stand against Hyreo certification. Your trainer and the hiring client see the same figures."
      />
      <ScorecardView sc={sc} audience="trainee" now={now} />
    </Page>
  )
}
