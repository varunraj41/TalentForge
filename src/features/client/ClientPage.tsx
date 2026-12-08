import { Link } from "react-router-dom"
import { Award } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { EmptyNote, Page, PageHeader, Panel, PanelTitle, ReadinessBadge, ScoreBar, Stat } from "@/components/wb"
import { PROGRAM } from "@/domain/content"
import { currentWeekNumber } from "@/domain/scoring"
import { useNow, useStoreVersion } from "@/hooks/use-store"
import { getCohorts, getSession, scorecardFor, traineesOf, type Scorecard } from "@/lib/workbench"

export function ClientPage() {
  useStoreVersion()
  const now = useNow(60_000)
  const org = getSession()?.org ?? ""
  const cohorts = getCohorts().filter((c) => c.client === org)
  const cards = cohorts.flatMap((c) =>
    traineesOf(c.id)
      .map((t) => scorecardFor(t.id, now))
      .filter((x): x is Scorecard => x !== null),
  )
  const ready = cards.filter((c) => c.readiness.certified).sort((a, b) => (b.readiness.composite ?? 0) - (a.readiness.composite ?? 0))
  const training = cards.filter((c) => !c.readiness.certified)

  return (
    <Page>
      <PageHeader
        eyebrow={org}
        title="Your associates"
        description="ServiceNow associates trained and validated for you. Readiness combines lab validations on each associate's own instance, weekly assessments and trainer scores."
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Associates" value={cards.length} className="bg-card ring-1 ring-foreground/10" />
        <Stat label="Ready to deploy" value={ready.length} hint="Hyreo certified" className="bg-card ring-1 ring-foreground/10" />
        <Stat label="In training" value={training.length} className="bg-card ring-1 ring-foreground/10" />
        <Stat label="Certification mark" value={PROGRAM.certification.passMark} hint="readiness out of 100" className="bg-card ring-1 ring-foreground/10" />
      </div>

      <Panel>
        <PanelTitle hint="Passed every lab, the final assessment, and the certification mark">Ready to deploy</PanelTitle>
        {ready.length === 0 ? (
          <EmptyNote>No certified associates yet.</EmptyNote>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ready.map((c) => (
              <li key={c.profile.id}>
                <Link
                  to={`/client/associates/${c.profile.id}`}
                  className="block rounded-xl p-4 ring-1 ring-foreground/10 transition-shadow hover:ring-primary/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold">{c.profile.name}</div>
                      <div className="text-xs text-muted-foreground">{c.cohort.name}</div>
                    </div>
                    <Badge variant="success" className="gap-1">
                      <Award className="size-3" /> Certified
                    </Badge>
                  </div>
                  <div className="mt-3 flex items-end gap-1.5">
                    <span className="num text-3xl leading-none font-semibold">{c.readiness.composite}</span>
                    <span className="pb-0.5 text-xs text-muted-foreground">readiness</span>
                  </div>
                  <ul className="mt-3 space-y-1.5">
                    {c.readiness.areas.map((a) => (
                      <li key={a.area.id} className="grid grid-cols-[1fr_5rem_1.5rem] items-center gap-2 text-[11px]">
                        <span className="truncate text-muted-foreground">{a.area.label}</span>
                        <ScoreBar value={a.score} label={a.area.label} />
                        <span className="num text-right">{a.score ?? "—"}</span>
                      </li>
                    ))}
                  </ul>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {cohorts.map((cohort) => {
        const inCohort = training.filter((c) => c.cohort.id === cohort.id)
        if (!inCohort.length) return null
        const week = currentWeekNumber(cohort, 12, now)
        const finished = Date.parse(`${cohort.startDate}T00:00:00`) + 12 * 7 * 86_400_000 < now
        return (
          <Panel key={cohort.id}>
            <PanelTitle hint={finished ? `${cohort.location} · all twelve weeks complete` : `${cohort.location} · week ${week} of 12`}>
              {cohort.name}: {finished ? "not yet certified" : "in training"}
            </PanelTitle>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 pr-3 font-medium">Associate</th>
                  <th className="py-2 pr-3 font-medium">Weeks done</th>
                  <th className="w-48 py-2 pr-3 font-medium">Readiness so far</th>
                  <th className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {inCohort
                  .sort((a, b) => (b.readiness.composite ?? -1) - (a.readiness.composite ?? -1))
                  .map((c) => (
                    <tr key={c.profile.id}>
                      <td className="py-2.5 pr-3">
                        <Link to={`/client/associates/${c.profile.id}`} className="font-medium hover:underline">
                          {c.profile.name}
                        </Link>
                      </td>
                      <td className="num py-2.5 pr-3">
                        {c.weeks.filter((w) => w.complete).length}/12
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <ScoreBar value={c.readiness.composite} mark={PROGRAM.certification.passMark} label={`${c.profile.name} readiness`} />
                          <span className="num w-7 text-right font-semibold">{c.readiness.composite ?? "—"}</span>
                        </div>
                        <div className="text-[11px] text-muted-foreground">evidence for {c.readiness.coverage}% of the framework</div>
                      </td>
                      <td className="py-2.5">
                        <ReadinessBadge status={c.readiness.status} />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </Panel>
        )
      })}
    </Page>
  )
}
