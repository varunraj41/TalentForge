import * as React from "react"
import { Link, useSearchParams } from "react-router-dom"
import { Search, UserPlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { EmptyNote, NativeSelect, Page, PageHeader, Panel, Stat } from "@/components/wb"
import { cn } from "@/lib/utils"
import { fmtDateShort } from "@/lib/format"
import { useNow, useStoreVersion } from "@/hooks/use-store"
import { cohortPhase } from "@/domain/scoring"
import { cohortFill, recommendation, screeningScore, STAGE_LABEL, STAGE_ORDER } from "@/domain/intake"
import type { CandidateStage } from "@/domain/records"
import { getCandidates, getCohorts, getCurriculum, getProgram, traineesOf } from "@/lib/workbench"
import { RecommendationBadge, StageBadge } from "./adminBits"

type StageFilter = CandidateStage | "all"

/** Every candidate from application to onboarding, filtered by stage and cohort. */
export function CandidatesPage() {
  useStoreVersion()
  const now = useNow(60_000)
  const [params, setParams] = useSearchParams()
  const [q, setQ] = React.useState("")
  const program = getProgram()
  const all = getCandidates()
  const cohorts = getCohorts()
  const weeks = getCurriculum().weeks.length
  const stage = (STAGE_ORDER as string[]).includes(params.get("stage") ?? "") ? (params.get("stage") as CandidateStage) : "all"
  const cohortId = params.get("cohort") ?? ""
  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    if (v && v !== "all") next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
  }

  const needle = q.trim().toLowerCase()
  const list = all
    .filter((c) => stage === "all" || c.stage === stage)
    .filter((c) => !cohortId || c.cohortId === cohortId || (!c.cohortId && c.stage !== "onboarded" && c.stage !== "rejected"))
    .filter((c) => !needle || `${c.name} ${c.email} ${c.college}`.toLowerCase().includes(needle))
    .sort((a, b) => b.updatedAt - a.updatedAt)
  const count = (s: StageFilter) => (s === "all" ? all.length : all.filter((c) => c.stage === s).length)
  const open = cohorts.filter((c) => cohortPhase(c, weeks, now).kind === "planned")
  const focus = cohorts.find((c) => c.id === cohortId)

  return (
    <Page>
      <PageHeader
        eyebrow="Intake"
        title="Candidates"
        description={`B.E., B.Tech and MCA graduates, screened on ${program.intake.screening
          .map((d) => `${d.label.toLowerCase()} (${d.weight}%)`)
          .join(", ")}. ${program.intake.screeningPassMark} or more is recommended.`}
        actions={
          <Button asChild size="sm">
            <Link to="/admin/candidates/new">
              <UserPlus className="size-3.5" /> Add candidate
            </Link>
          </Button>
        }
      />

      {open.length > 0 && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {open.map((c) => {
            const f = cohortFill(c, traineesOf(c.id).length, all, program.intake)
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setParam("cohort", cohortId === c.id ? "" : c.id)}
                aria-pressed={cohortId === c.id}
                className={cn("rounded-lg text-left ring-1 ring-foreground/10 transition-colors hover:ring-primary/50", cohortId === c.id && "ring-2 ring-primary")}
              >
                <Stat
                  label={c.name}
                  value={`${f.onboarded + f.allocated}/${f.target}`}
                  hint={f.open ? `${f.open} places open · starts ${fmtDateShort(Date.parse(`${c.startDate}T00:00:00`))}` : "Full"}
                  className="bg-card"
                />
              </button>
            )
          })}
        </div>
      )}

      <Panel>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="Stage" className="flex flex-wrap gap-1">
            {(["all", ...STAGE_ORDER] as StageFilter[]).map((s) => (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={stage === s}
                onClick={() => setParam("stage", s)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs transition-colors",
                  stage === s ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
                )}
              >
                {s === "all" ? "All" : STAGE_LABEL[s]} <span className="num opacity-75">{count(s)}</span>
              </button>
            ))}
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            <NativeSelect aria-label="Cohort" value={cohortId} onChange={(e) => setParam("cohort", e.target.value)} className="w-52">
              <option value="">Any cohort</option>
              {cohorts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input aria-label="Search candidates" placeholder="Name, email or college" value={q} onChange={(e) => setQ(e.target.value)} className="w-56 pl-7" />
            </div>
          </div>
        </div>
        {focus && (
          <p className="mb-2 text-xs text-muted-foreground">
            Showing {focus.name}, plus candidates in the pipeline with no cohort yet.
          </p>
        )}

        {list.length === 0 ? (
          <EmptyNote>No candidates match.</EmptyNote>
        ) : (
          <div className="-mx-2 overflow-x-auto">
            <table className="w-full min-w-[44rem] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="px-2 py-1.5 font-medium">Candidate</th>
                  <th className="px-2 py-1.5 font-medium">Education</th>
                  <th className="px-2 py-1.5 font-medium">Screening</th>
                  <th className="px-2 py-1.5 font-medium">Stage</th>
                  <th className="px-2 py-1.5 font-medium">Cohort</th>
                  <th className="px-2 py-1.5 font-medium">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {list.map((c) => {
                  const score = screeningScore(c, program.intake)
                  const rec = recommendation(c, program.intake)
                  return (
                    <tr key={c.id} className="hover:bg-muted/50">
                      <td className="px-2 py-2">
                        <Link to={`/admin/candidates/${c.id}`} className="font-medium hover:underline">
                          {c.name}
                        </Link>
                        <div className="text-xs text-muted-foreground">{c.source}</div>
                      </td>
                      <td className="px-2 py-2 text-xs">
                        {c.degree} {c.specialisation}
                        <div className="text-muted-foreground">
                          {c.college} · {c.graduationYear}
                        </div>
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center gap-2">
                          <span className="num w-7 font-medium">{score ?? "—"}</span>
                          {c.stage !== "onboarded" && <RecommendationBadge rec={rec} />}
                        </div>
                      </td>
                      <td className="px-2 py-2">
                        <StageBadge stage={c.stage} />
                      </td>
                      <td className="px-2 py-2 text-xs">{cohorts.find((x) => x.id === c.cohortId)?.name ?? <span className="text-muted-foreground">—</span>}</td>
                      <td className="num px-2 py-2 text-xs text-muted-foreground">{fmtDateShort(c.updatedAt)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </Page>
  )
}
