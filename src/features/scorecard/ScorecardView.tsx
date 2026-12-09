import { Link } from "react-router-dom"
import { AlertTriangle, Award, CheckCircle2, Lock } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ProgressRing } from "@/components/ProgressRing"
import { EmptyNote, LabStatusBadge, Panel, PanelTitle, ReadinessBadge, ScoreBar, Stat } from "@/components/wb"
import { cn } from "@/lib/utils"
import { currentWeekNumber } from "@/domain/scoring"
import { getProgram, type Scorecard } from "@/lib/workbench"

export type Audience = "trainee" | "trainer" | "client"

/**
 * One scorecard, three audiences. The figures are the same for everyone;
 * what differs is detail: a client sees readiness and areas, a trainer also
 * sees integrity notes and links into each sitting.
 */
export function ScorecardView({ sc, audience, now }: { sc: Scorecard; audience: Audience; now: number }) {
  const PROGRAM = getProgram()
  const r = sc.readiness
  const weekNo = currentWeekNumber(sc.cohort, sc.weeks.length, now)
  const labs = sc.weeks.flatMap((w) => w.week.labs.map((lab) => ({ lab, week: w.week, o: sc.evidence.labs[lab.id] })))
  const assessed = sc.weeks.filter((w) => w.assessment)

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <Panel className="flex flex-col gap-4">
          <div className="flex items-center gap-5">
            <ProgressRing value={r.composite ?? 0} label="Readiness" size={96} stroke={8} className="text-primary" />
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <ReadinessBadge status={r.status} />
                {r.certified && (
                  <Badge variant="success" className="gap-1">
                    <Award className="size-3" /> Hyreo certified
                  </Badge>
                )}
              </div>
              <p className="text-sm">
                Readiness <span className="num font-semibold">{r.composite ?? "—"}</span>
                <span className="text-muted-foreground"> / 100 · mark {PROGRAM.certification.passMark}</span>
              </p>
              <p className="text-xs text-muted-foreground">
                Evidence covers {r.coverage}% of the framework
                {weekNo > 0 && weekNo <= sc.weeks.length && !r.certified ? ` · cohort in week ${weekNo}` : ""}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Weeks complete" value={`${sc.weeks.filter((w) => w.complete).length}/${sc.weeks.length}`} />
            <Stat label="Labs done" value={`${labs.filter((l) => l.o.status === "passed" || l.o.status === "verified").length}/${labs.length}`} />
            <Stat label="Weeks behind" value={r.weeksBehind} hint={r.weeksBehind >= PROGRAM.behindWeeksAtRisk ? "at risk" : undefined} />
            {audience !== "client" && (
              <>
                <Stat
                  label="Attendance"
                  value={sc.attendance.rate === null ? "—" : `${sc.attendance.rate}%`}
                  hint={`target ${PROGRAM.attendanceTarget}% · not scored`}
                  className={cn(sc.attendance.rate !== null && sc.attendance.rate < PROGRAM.attendanceTarget && "text-warning")}
                />
                <Stat
                  label="Client stories"
                  value={`${sc.stories.accepted}/${sc.stories.assigned}`}
                  hint={sc.stories.averageScore !== null ? `accepted · avg ${sc.stories.averageScore}` : "accepted"}
                />
                <Stat label="Daily practice" value={`${sc.evidence.practicalsDone.size}`} hint="tasks done" />
              </>
            )}
          </div>
          {r.certified && audience !== "client" && (
            <Button asChild size="sm" variant="outline" className="self-start">
              <Link to={`/certificate/${sc.profile.id}`}>
                <Award className="size-3.5" /> View certificate
              </Link>
            </Button>
          )}
          {!r.certified && r.gaps.length > 0 && (
            <div>
              <h3 className="mb-1.5 text-xs font-semibold text-muted-foreground uppercase">Before certification</h3>
              <ul className="space-y-1">
                {r.gaps.map((g) => (
                  <li key={g} className="flex items-start gap-2 text-xs">
                    <Lock className="mt-0.5 size-3 shrink-0 text-muted-foreground" />
                    {g}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>

        <Panel>
          <PanelTitle hint="Hyreo's weighted certification framework. Areas without evidence yet are left out of the figure, not counted as zero.">
            Certification areas
          </PanelTitle>
          <ul className="space-y-3.5">
            {r.areas.map((a) => (
              <li key={a.area.id}>
                <div className="mb-1 flex items-baseline gap-2 text-sm">
                  <span className="font-medium">{a.area.label}</span>
                  <span className="num text-xs text-muted-foreground">{a.area.weight}%</span>
                  <span className="num ml-auto font-semibold">{a.score ?? "—"}</span>
                </div>
                <ScoreBar value={a.score} mark={PROGRAM.certification.passMark} label={a.area.label} />
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {a.items.length
                    ? a.items.map((i) => `${i.label} ${i.score}`).join(" · ")
                    : `No evidence yet. ${a.area.evidence}`}
                </p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel>
        <PanelTitle>Week by week</PanelTitle>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="py-2 pr-3 font-medium">Week</th>
                <th className="py-2 pr-3 font-medium">Lessons</th>
                <th className="py-2 pr-3 font-medium">Labs</th>
                <th className="py-2 pr-3 font-medium">Assessment</th>
                {audience === "trainer" && <th className="py-2 pr-3 font-medium">Integrity</th>}
                <th className="py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {sc.weeks.map((w) => (
                <tr key={w.week.id} className={cn(!w.open && "text-muted-foreground")}>
                  <td className="py-2 pr-3">
                    <span className="num text-xs text-muted-foreground">{w.week.number}</span> {w.week.title}
                  </td>
                  <td className="num py-2 pr-3">{w.open ? `${w.lessonsDone}/${w.lessonsTotal}` : "—"}</td>
                  <td className="num py-2 pr-3">{w.open ? `${w.labsDone}/${w.labsTotal}` : "—"}</td>
                  <td className="num py-2 pr-3">
                    {!w.assessment ? (
                      <span className="text-muted-foreground">n/a</span>
                    ) : w.assessment.best ? (
                      <span className={cn(w.assessment.passed ? "" : "text-danger")}>
                        {w.assessment.best.percent}%{" "}
                        <span className="text-xs text-muted-foreground">({w.assessment.attempts}×)</span>
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  {audience === "trainer" && (
                    <td className="py-2 pr-3 text-xs">
                      {w.assessment && w.assessment.integrity.hidden + w.assessment.integrity.blur > 0 ? (
                        <span className="text-warning">
                          left window {w.assessment.integrity.hidden + w.assessment.integrity.blur}×
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                  )}
                  <td className="py-2">
                    {!w.open ? (
                      <span className="text-xs">Not open</span>
                    ) : w.complete ? (
                      <span className="flex items-center gap-1 text-xs text-success">
                        <CheckCircle2 className="size-3.5" /> Complete
                      </span>
                    ) : (
                      <span className="num text-xs">{w.percent}%</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className={cn("grid gap-4", audience !== "client" && "lg:grid-cols-[1.4fr_1fr]")}>
        <Panel>
          <PanelTitle hint="Automated labs: best passing run, 75% functional and 25% quality. Reviewed labs: the trainer's score.">
            Labs
          </PanelTitle>
          <ul className="divide-y">
            {labs
              .filter((l) => sc.weeks.find((w) => w.week.id === l.week.id)?.open)
              .map(({ lab, week, o }) => (
                <li key={lab.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <span className="num w-8 text-xs text-muted-foreground">W{week.number}</span>
                  {audience === "trainee" ? (
                    <Link to={`/labs/${lab.id}`} className="min-w-0 flex-1 truncate hover:underline">
                      {lab.title}
                    </Link>
                  ) : (
                    <span className="min-w-0 flex-1 truncate">{lab.title}</span>
                  )}
                  {o.kind === "api" && o.functional !== null && (
                    <span className="num text-xs text-muted-foreground">
                      F {o.functional} · Q {o.quality ?? "—"}
                    </span>
                  )}
                  <span className="num w-8 text-right font-semibold">{o.score ?? "—"}</span>
                  <LabStatusBadge status={o.status} />
                </li>
              ))}
          </ul>
        </Panel>

        {audience !== "client" && (
          <Panel>
            <PanelTitle hint="Criteria not met in the latest counted run of each lab">Skill gaps</PanelTitle>
            {sc.gaps.length === 0 ? (
              <EmptyNote>No open gaps from validations.</EmptyNote>
            ) : (
              <ul className="space-y-2">
                {sc.gaps.map((g, i) => (
                  <li key={`${g.lab}-${g.requirement}-${i}`} className="flex items-start gap-2 text-sm">
                    <AlertTriangle
                      className={cn("mt-0.5 size-4 shrink-0", g.dimension === "functional" ? "text-danger" : "text-warning")}
                    />
                    <span>
                      {g.requirement}
                      <span className="block text-xs text-muted-foreground">
                        {g.lab} · {g.dimension}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {assessed.some((w) => w.assessment?.best && !w.assessment.passed) && (
              <p className="mt-3 text-xs text-muted-foreground">
                Weak assessment weeks:{" "}
                {assessed
                  .filter((w) => w.assessment?.best && !w.assessment.passed)
                  .map((w) => `week ${w.week.number}`)
                  .join(", ")}
              </p>
            )}
          </Panel>
        )}
      </div>
    </div>
  )
}
