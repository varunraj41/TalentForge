import { Link } from "react-router-dom"
import { AlertTriangle, ArrowRight, Award, GraduationCap, Pencil, Plus, UserPlus, UsersRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EmptyNote, Page, PageHeader, Panel, PanelTitle, Stat } from "@/components/wb"
import { cn } from "@/lib/utils"
import { fmtDate, plural } from "@/lib/format"
import { useNow, useStoreVersion } from "@/hooks/use-store"
import { cohortPhase } from "@/domain/scoring"
import { cohortAttendanceRate, needsMarking } from "@/domain/attendance"
import { cohortFill, recommendation, STAGE_LABEL, STAGE_ORDER } from "@/domain/intake"
import {
  getCandidates,
  getCohorts,
  getCurriculum,
  getLiveSessions,
  getProgram,
  getStorySubmissions,
  scorecardFor,
  traineesOf,
} from "@/lib/workbench"
import { PhaseBadge } from "./adminBits"
import { AcademyTabs } from "@/components/SectionTabs"

/** The academy at a glance: every cohort, the intake pipeline, and what needs an admin's attention. */
export function AcademyPage() {
  useStoreVersion()
  const now = useNow(60_000)
  const program = getProgram()
  const weeks = getCurriculum().weeks.length
  const candidates = getCandidates()
  const cohorts = getCohorts()
    .map((c) => {
      const trainees = traineesOf(c.id)
      const cards = trainees.map((t) => scorecardFor(t.id, now)).filter((x) => x !== null)
      const scored = cards.map((s) => s.readiness.composite).filter((x): x is number => x !== null)
      const sessions = getLiveSessions(c.id)
      const ids = trainees.map((t) => t.id)
      return {
        c,
        phase: cohortPhase(c, weeks, now),
        trainees,
        fill: cohortFill(c, trainees.length, candidates, program.intake),
        readiness: scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null,
        atRisk: cards.filter((s) => s.readiness.status === "at_risk").length,
        certified: cards.filter((s) => s.readiness.certified).length,
        attendance: cohortAttendanceRate(ids, sessions),
        unmarked: sessions.filter((s) => needsMarking(s, ids, now)).length,
      }
    })
    .sort((a, b) => b.c.startDate.localeCompare(a.c.startDate))

  const running = cohorts.filter((x) => x.phase.kind === "running")
  const inTraining = running.reduce((n, x) => n + x.trainees.length, 0)
  const atRisk = running.reduce((n, x) => n + x.atRisk, 0)
  const certified = cohorts.reduce((n, x) => n + x.certified, 0)
  const pipeline = candidates.filter((c) => c.stage === "applied" || c.stage === "screened" || c.stage === "selected")
  const stageCount = (s: (typeof STAGE_ORDER)[number]) => candidates.filter((c) => c.stage === s).length

  const toScreen = candidates.filter((c) => c.stage === "applied").length
  const toDecide = candidates.filter((c) => c.stage === "screened" && recommendation(c, program.intake) !== "pending").length
  const reviewsWaiting = getStorySubmissions().filter((s) => s.status === "pending").length
  const attention: { text: string; to: string }[] = [
    ...(toScreen ? [{ text: `${plural(toScreen, "candidate")} waiting for screening`, to: "/admin/candidates?stage=applied" }] : []),
    ...(toDecide ? [{ text: `${plural(toDecide, "screened candidate")} to decide on`, to: "/admin/candidates?stage=screened" }] : []),
    ...cohorts
      .filter((x) => x.phase.kind === "planned" && x.fill.open > 0)
      .map((x) => ({
        text: `${x.c.name} starts ${fmtDate(Date.parse(`${x.c.startDate}T00:00:00`))}: ${x.fill.open} of ${x.fill.target} places still open`,
        to: `/admin/candidates?cohort=${x.c.id}`,
      })),
    ...cohorts
      .filter((x) => x.phase.kind === "running" && x.unmarked > 0)
      .map((x) => ({ text: `${x.c.name}: ${plural(x.unmarked, "session")} without full attendance`, to: `/trainer/sessions?cohort=${x.c.id}` })),
    ...cohorts
      .filter((x) => x.phase.kind === "running" && x.c.trainers.length === 0)
      .map((x) => ({ text: `${x.c.name} has no trainer`, to: `/admin/cohorts/${x.c.id}` })),
    ...(reviewsWaiting ? [{ text: `${plural(reviewsWaiting, "client-story submission")} waiting for a trainer`, to: "/trainer/stories" }] : []),
  ]

  return (
    <Page>
      <PageHeader
        eyebrow={program.name}
        title="Academy"
        description="Cohorts, intake and the program's rules. Trainers run the weeks; this is where cohorts are planned, filled and kept on course."
        actions={
          <>
            <Button asChild size="sm" variant="outline">
              <Link to="/admin/candidates/new">
                <UserPlus className="size-3.5" /> Add candidate
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link to="/admin/cohorts/new">
                <Plus className="size-3.5" /> New cohort
              </Link>
            </Button>
          </>
        }
      />
      <AcademyTabs />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat icon={GraduationCap} tone="blue" label="In training" value={inTraining} hint={`${plural(running.length, "running cohort")}`} />
        <Stat icon={AlertTriangle} tone="amber" label="At risk" value={atRisk} hint="in running cohorts" className={cn(atRisk > 0 && "text-warning")} />
        <Stat icon={Award} tone="emerald" label="Certified" value={certified} hint="all cohorts" />
        <Stat icon={UsersRound} tone="violet" label="In the pipeline" value={pipeline.length} hint="applied, screened or selected" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.9fr_1fr]">
        <Panel>
          <PanelTitle hint={`Seats plus a ${program.intake.recruitmentBufferPercent}% recruitment buffer`}>Cohorts</PanelTitle>
          {cohorts.length === 0 ? (
            <EmptyNote>No cohorts yet. Create one to start recruiting.</EmptyNote>
          ) : (
            <div className="-mx-2 overflow-x-auto">
              <table className="w-full min-w-[40rem] text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-2 py-1.5 font-medium">Cohort</th>
                    <th className="px-2 py-1.5 font-medium">Status</th>
                    <th className="px-2 py-1.5 font-medium">Filled</th>
                    <th className="px-2 py-1.5 font-medium">Readiness</th>
                    <th className="px-2 py-1.5 font-medium">Attendance</th>
                    <th className="px-2 py-1.5" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {cohorts.map(({ c, phase, trainees, fill, readiness, atRisk, attendance }) => (
                    <tr key={c.id} className="align-top">
                      <td className="px-2 py-2">
                        <div className="font-medium">{c.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {c.location} · {c.trainers.length ? c.trainers.join(", ") : "no trainer yet"}
                        </div>
                      </td>
                      <td className="px-2 py-2">
                        <PhaseBadge phase={phase} />
                        <div className="mt-1 text-xs text-muted-foreground">from {fmtDate(Date.parse(`${c.startDate}T00:00:00`))}</div>
                      </td>
                      <td className="num px-2 py-2">
                        {phase.kind === "planned" ? (
                          <span title="Onboarded + allocated, over the recruitment target">
                            {fill.onboarded + fill.allocated}/{fill.target}
                          </span>
                        ) : (
                          <span>
                            {trainees.length}/{c.seats}
                          </span>
                        )}
                        <div className="text-xs text-muted-foreground">{c.seats} seats</div>
                      </td>
                      <td className="num px-2 py-2">
                        {readiness ?? "—"}
                        {atRisk > 0 && <div className="text-xs text-warning">{atRisk} at risk</div>}
                      </td>
                      <td className={cn("num px-2 py-2", attendance !== null && attendance < program.attendanceTarget && "text-warning")}>
                        {attendance === null ? "—" : `${attendance}%`}
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex justify-end gap-1">
                          {phase.kind !== "planned" && (
                            <Button asChild size="sm" variant="ghost">
                              <Link to={`/trainer?cohort=${c.id}`}>
                                Progress <ArrowRight className="size-3.5" />
                              </Link>
                            </Button>
                          )}
                          <Button asChild size="icon-sm" variant="ghost">
                            <Link to={`/admin/cohorts/${c.id}`} aria-label={`Edit ${c.name}`} title="Edit cohort">
                              <Pencil className="size-3.5" />
                            </Link>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <div className="space-y-4">
          <Panel>
            <PanelTitle>Needs attention</PanelTitle>
            {attention.length === 0 ? (
              <EmptyNote>Nothing waiting on you.</EmptyNote>
            ) : (
              <ul className="space-y-1.5">
                {attention.map((a) => (
                  <li key={a.text}>
                    <Link to={a.to} className="flex items-start gap-2 rounded-md p-1.5 text-sm hover:bg-muted">
                      <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-warning" />
                      <span className="flex-1">{a.text}</span>
                      <ArrowRight className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel>
            <PanelTitle
              action={
                <Button asChild size="sm" variant="ghost">
                  <Link to="/admin/candidates">
                    Candidates <ArrowRight className="size-3.5" />
                  </Link>
                </Button>
              }
            >
              Intake
            </PanelTitle>
            <ul className="space-y-1.5">
              {STAGE_ORDER.map((s) => (
                <li key={s}>
                  <Link to={`/admin/candidates?stage=${s}`} className="flex items-center justify-between rounded-md px-1.5 py-1 text-sm hover:bg-muted">
                    <span>{STAGE_LABEL[s]}</span>
                    <span className="num text-muted-foreground">{stageCount(s)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </Page>
  )
}
