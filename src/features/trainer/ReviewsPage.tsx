import { Page, PageHeader, Panel, PanelTitle, EmptyNote, LabStatusBadge } from "@/components/wb"
import { fmtAgo } from "@/lib/format"
import { useNow, useStoreVersion } from "@/hooks/use-store"
import { findLab } from "@/domain/content"
import { getCurriculum, getReviews, getTrainee, openValidationRequests } from "@/lib/workbench"
import { ReviewDecision } from "./ReviewDecision"
import { RecentValidations, ValidationQueue } from "./LabValidation"
import { ReviewTabs } from "@/components/SectionTabs"

export function ReviewsPage() {
  useStoreVersion()
  const now = useNow(60_000)
  const all = getReviews()
  const toValidate = openValidationRequests().length
  const pending = all.filter((r) => r.status === "pending").sort((a, b) => a.submittedAt - b.submittedAt)
  const recent = all
    .filter((r) => r.status !== "pending" && r.reviewedAt !== null)
    .sort((a, b) => (b.reviewedAt ?? 0) - (a.reviewedAt ?? 0))
    .slice(0, 12)

  return (
    <Page>
      <PageHeader
        eyebrow="Trainer"
        title="Lab reviews"
        description="Trainers and admins run every lab's validation, not the trainee. Labs with automated checks are validated here when a trainee asks; the rest are checked by hand on the trainee's own instance. Oldest first."
      />
      <ReviewTabs />
      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Panel>
          <PanelTitle hint={`${toValidate} waiting`}>Waiting for validation</PanelTitle>
          <ValidationQueue now={now} />
        </Panel>
        <Panel>
          <PanelTitle hint="Runs started by trainers and admins">Recent validations</PanelTitle>
          <RecentValidations now={now} />
        </Panel>
      </div>
      <Panel>
        <PanelTitle hint={`${pending.length} waiting`}>Waiting for review</PanelTitle>
        {pending.length === 0 ? (
          <EmptyNote>The queue is empty.</EmptyNote>
        ) : (
          <div className="space-y-3">
            {pending.map((r) => (
              <ReviewDecision key={r.id} review={r} now={now} />
            ))}
          </div>
        )}
      </Panel>
      <Panel>
        <PanelTitle>Recently decided</PanelTitle>
        <ul className="divide-y">
          {recent.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">
                {getTrainee(r.traineeId)?.name} · {findLab(getCurriculum(), r.labId)?.lab.title}
              </span>
              <span className="text-xs text-muted-foreground">
                {r.reviewer} · {fmtAgo(r.reviewedAt ?? r.submittedAt, now)}
              </span>
              {r.score !== null && <span className="num text-xs">{r.score}/100</span>}
              <LabStatusBadge status={r.status === "verified" ? "verified" : "rework"} />
            </li>
          ))}
        </ul>
      </Panel>
    </Page>
  )
}
