import { Page, PageHeader } from "@/components/wb"
import { useMe } from "@/features/trainee/useMe"
import { ScorecardView } from "./ScorecardView"
import { ProgressTabs } from "@/components/SectionTabs"

export function MyScorecardPage() {
  const { sc, now } = useMe()
  if (!sc) return null
  return (
    <Page>
      <PageHeader
        eyebrow={sc.cohort.name}
        title="Progress"
        description="Where you stand against Hyreo certification. Your trainer and the hiring client see the same figures."
      />
      <ProgressTabs />
      <ScorecardView sc={sc} audience="trainee" now={now} />
    </Page>
  )
}
