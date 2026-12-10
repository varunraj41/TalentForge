import * as React from "react"
import { Link, useSearchParams } from "react-router-dom"
import { AlertTriangle, ArrowRight, Award, CircleCheck, Gauge, Users } from "lucide-react"
import { Page, PageHeader, Panel, PanelTitle, ReadinessBadge, ScoreBar, Stat } from "@/components/wb"
import { cn } from "@/lib/utils"
import { fmtDate } from "@/lib/format"
import { currentWeekNumber } from "@/domain/scoring"
import { useNow, useStoreVersion } from "@/hooks/use-store"
import { cohortsForTrainer, getCohorts, getProgram, getReviews, getSession, scorecardFor, traineesOf, type Scorecard } from "@/lib/workbench"
import { CohortTabs } from "@/components/SectionTabs"

export function CohortPage() {
  const PROGRAM = getProgram()
  useStoreVersion()
  const now = useNow(60_000)
  const [params, setParams] = useSearchParams()
  const session = getSession()
  const all = session?.role === "trainer" ? cohortsForTrainer(session.name) : getCohorts()
  const started = (c: { startDate: string }) => Date.parse(`${c.startDate}T00:00:00`) <= now
  // Running and finished cohorts first, then planned ones; a planned cohort has nobody to track yet.
  const cohorts = [...all.filter(started), ...all.filter((c) => !started(c))]
  const latestStarted = [...cohorts].filter(started).pop()
  const cohortId = params.get("cohort") ?? latestStarted?.id ?? cohorts[0]?.id
  const cohort = cohorts.find((c) => c.id === cohortId) ?? cohorts[0]
  const [sort, setSort] = React.useState<"readiness" | "name" | "status">("readiness")
  if (!cohort) return null

  const cards = traineesOf(cohort.id)
    .map((t) => scorecardFor(t.id, now))
    .filter((x): x is Scorecard => x !== null)
  const pending = getReviews().filter((r) => r.status === "pending")
  const pendingFor = (id: string) => pending.filter((r) => r.traineeId === id).length
  const weekNo = currentWeekNumber(cohort, 12, now)
  const finished = Date.parse(`${cohort.startDate}T00:00:00`) + 12 * 7 * 86_400_000 < now

  const statusOrder = { at_risk: 0, not_started: 1, on_track: 2, certified: 3 }
  const sorted = [...cards].sort((a, b) =>
    sort === "name"
      ? a.profile.name.localeCompare(b.profile.name)
      : sort === "status"
        ? statusOrder[a.readiness.status] - statusOrder[b.readiness.status]
        : (b.readiness.composite ?? -1) - (a.readiness.composite ?? -1),
  )
  const withScore = cards.filter((c) => c.readiness.composite !== null)
  const avg = withScore.length
    ? Math.round(withScore.reduce((s, c) => s + (c.readiness.composite ?? 0), 0) / withScore.length)
    : null

  return (
    <Page>
      <PageHeader
        eyebrow={`${cohort.location} · for ${cohort.client}`}
        title={cohort.name}
        description={
          !started(cohort)
            ? `Starts ${fmtDate(Date.parse(cohort.startDate))}. ${cohort.seats} seats.`
            : finished
              ? `Started ${fmtDate(Date.parse(cohort.startDate))}. All twelve weeks are complete.`
              : `Started ${fmtDate(Date.parse(cohort.startDate))}. Now in week ${weekNo} of 12.`
        }
        actions={
          <div role="tablist" aria-label="Cohort" className="flex gap-1 rounded-lg bg-card p-1 ring-1 ring-foreground/10">
            {cohorts.map((c) => (
              <button
                key={c.id}
                role="tab"
                aria-selected={c.id === cohort.id}
                onClick={() => setParams({ cohort: c.id }, { replace: true })}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm",
                  c.id === cohort.id ? "bg-primary/12 font-medium text-primary" : "text-muted-foreground hover:bg-muted",
                )}
              >
                {c.name.split("·")[1]?.trim() ?? c.name}
              </button>
            ))}
          </div>
        }
      />
      <CohortTabs />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat icon={Users} tone="blue" label="Trainees" value={cards.length} />
        <Stat icon={Gauge} tone="violet" label="Average readiness" value={avg ?? "—"} />
        <Stat icon={CircleCheck} tone="emerald" label="On track" value={cards.filter((c) => c.readiness.status === "on_track").length} />
        <Stat icon={AlertTriangle} tone="amber" label="At risk" value={cards.filter((c) => c.readiness.status === "at_risk").length} />
        <Stat icon={Award} tone="sky" label="Certified" value={cards.filter((c) => c.readiness.certified).length} />
      </div>

      <Panel>
        <PanelTitle
          hint={`Readiness is weighted across ${PROGRAM.areas.length} areas; the line marks the certification mark of ${PROGRAM.certification.passMark}.`}
          action={
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              Sort by
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as typeof sort)}
                className="rounded-md border bg-card px-2 py-1 text-xs text-foreground"
              >
                <option value="readiness">Readiness</option>
                <option value="status">Status</option>
                <option value="name">Name</option>
              </select>
            </label>
          }
        >
          Trainees
        </PanelTitle>
        {cards.length === 0 && (
          <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
            Nobody is in this cohort yet. Candidates join it when the academy admin onboards them.
          </p>
        )}
        <div className={cards.length === 0 ? "hidden" : "overflow-x-auto"}>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="py-2 pr-3 font-medium">Trainee</th>
                <th className="py-2 pr-3 font-medium">Weeks done</th>
                <th className="py-2 pr-3 font-medium">Labs</th>
                <th className="py-2 pr-3 font-medium">Assessments</th>
                <th className="py-2 pr-3 font-medium">Attendance</th>
                <th className="w-48 py-2 pr-3 font-medium">Readiness</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {sorted.map((c) => {
                const labs = Object.values(c.evidence.labs)
                const done = labs.filter((o) => o.status === "passed" || o.status === "verified").length
                const knowledge = c.readiness.areas.find((a) => a.area.id === "knowledge")?.score ?? null
                const p = pendingFor(c.profile.id)
                return (
                  <tr key={c.profile.id} className="hover:bg-muted/40">
                    <td className="py-2.5 pr-3">
                      <Link to={`/trainer/trainees/${c.profile.id}`} className="font-medium hover:underline">
                        {c.profile.name}
                      </Link>
                      {!c.profile.seeded && <span className="ml-1.5 text-xs text-primary">signed-in trainee</span>}
                      <div className="text-xs text-muted-foreground">{c.profile.email}</div>
                    </td>
                    <td className="num py-2.5 pr-3">
                      {c.weeks.filter((w) => w.complete).length}
                      {c.readiness.weeksBehind > 0 && (
                        <span className="ml-1 text-xs text-warning">({c.readiness.weeksBehind} behind)</span>
                      )}
                    </td>
                    <td className="num py-2.5 pr-3">
                      {done}/{labs.length}
                      {p > 0 && <span className="ml-1 text-xs text-warning">· {p} to review</span>}
                    </td>
                    <td className="num py-2.5 pr-3">{knowledge === null ? "—" : `${knowledge}%`}</td>
                    <td className="num py-2.5 pr-3">
                      {c.attendance.rate === null ? (
                        "—"
                      ) : (
                        <span className={c.attendance.rate < PROGRAM.attendanceTarget ? "text-warning" : undefined}>{c.attendance.rate}%</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2">
                        <ScoreBar value={c.readiness.composite} mark={PROGRAM.certification.passMark} label={`${c.profile.name} readiness`} />
                        <span className="num w-7 text-right font-semibold">{c.readiness.composite ?? "—"}</span>
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <ReadinessBadge status={c.readiness.status} />
                    </td>
                    <td className="py-2.5 text-right">
                      <Link
                        to={`/trainer/trainees/${c.profile.id}`}
                        aria-label={`Open ${c.profile.name}`}
                        className="inline-grid size-7 place-items-center rounded-md hover:bg-muted"
                      >
                        <ArrowRight className="size-4" />
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </Page>
  )
}
