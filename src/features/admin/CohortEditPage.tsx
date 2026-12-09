import * as React from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { EmptyNote, Field, Page, PageHeader, Panel, PanelTitle } from "@/components/wb"
import { useToast } from "@/components/Toaster"
import { useNow, useStoreVersion } from "@/hooks/use-store"
import { cohortPhase } from "@/domain/scoring"
import { cohortFill, recruitmentTarget, seatsProblem } from "@/domain/intake"
import type { Cohort } from "@/domain/records"
import {
  getCandidates,
  getCohort,
  getCurriculum,
  getProgram,
  getTrainers,
  nextCohortId,
  traineesOf,
  upsertCohort,
} from "@/lib/workbench"
import { PhaseBadge, StageBadge } from "./adminBits"

/** /admin/cohorts/new and /admin/cohorts/:cohortId. Keyed so a new cohort starts from an empty form. */
export function CohortEditPage() {
  const { cohortId = "new" } = useParams()
  return <CohortEditor key={cohortId} cohortId={cohortId} />
}

function CohortEditor({ cohortId }: { cohortId: string }) {
  useStoreVersion()
  const now = useNow(60_000)
  const navigate = useNavigate()
  const toast = useToast()
  const program = getProgram()
  const existing = cohortId === "new" ? undefined : getCohort(cohortId)
  const trainers = getTrainers()
  const [f, setF] = React.useState(() => ({
    name: existing?.name ?? "",
    startDate: existing?.startDate ?? "",
    client: existing?.client ?? "Hyreo",
    location: existing?.location ?? "",
    seats: String(existing?.seats ?? program.intake.cohortSize.max),
    trainers: existing?.trainers ?? ([] as string[]),
  }))
  const [error, setError] = React.useState("")

  if (cohortId !== "new" && !existing) {
    return (
      <Page>
        <PageHeader back={{ to: "/admin", label: "Academy" }} title="Cohort not found" />
      </Page>
    )
  }

  const weeks = getCurriculum().weeks.length
  const phase = existing ? cohortPhase(existing, weeks, now) : null
  const trainees = existing ? traineesOf(existing.id) : []
  const allocated = existing ? getCandidates().filter((c) => c.cohortId === existing.id && c.stage === "selected") : []
  const seats = Number(f.seats)
  const seatsError = f.seats.trim() === "" ? "Enter the number of seats." : seatsProblem(seats, program.intake)
  const fill = existing ? cohortFill({ ...existing, seats }, trainees.length, getCandidates(), program.intake) : null
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => {
    setF((x) => ({ ...x, [k]: v }))
    setError("")
  }
  const toggleTrainer = (name: string) =>
    set("trainers", f.trainers.includes(name) ? f.trainers.filter((t) => t !== name) : [...f.trainers, name])

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    if (!f.name.trim()) return setError("Give the cohort a name.")
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.startDate)) return setError("Pick the date week 1 starts.")
    if (!f.location.trim()) return setError("Add where the cohort is based.")
    if (seatsError) return setError(seatsError)
    if (existing && seats < trainees.length) return setError(`${trainees.length} trainees are already in this cohort; seats cannot be fewer.`)
    const c: Cohort = {
      id: existing?.id ?? nextCohortId(),
      name: f.name.trim(),
      startDate: f.startDate,
      client: f.client.trim() || "Hyreo",
      location: f.location.trim(),
      trainers: f.trainers,
      seats,
    }
    upsertCohort(c)
    toast(existing ? `${c.name} saved` : `${c.name} created. Allocate candidates from Candidates.`, "success")
    navigate("/admin")
  }

  return (
    <Page className="max-w-4xl">
      <PageHeader
        back={{ to: "/admin", label: "Academy" }}
        eyebrow={existing ? existing.id : "New cohort"}
        title={existing ? existing.name : "New cohort"}
        description={
          phase?.kind === "running"
            ? "This cohort is running. Moving its start date moves every week's opening and due dates."
            : `A cohort is ${program.intake.cohortSize.min}–${program.intake.cohortSize.max} associates. Recruitment aims ${program.intake.recruitmentBufferPercent}% above the seats to allow for drop-outs.`
        }
        actions={phase && <PhaseBadge phase={phase} />}
      />

      <Panel>
        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Name" htmlFor="c-name" hint="For example: ServiceNow Academy · Cohort 9">
              <Input id="c-name" value={f.name} onChange={(e) => set("name", e.target.value)} />
            </Field>
            <Field label="Week 1 starts" htmlFor="c-start" hint="Each week opens seven days after the last.">
              <Input id="c-start" type="date" value={f.startDate} onChange={(e) => set("startDate", e.target.value)} />
            </Field>
            <Field label="Location" htmlFor="c-loc">
              <Input id="c-loc" value={f.location} onChange={(e) => set("location", e.target.value)} placeholder="Bengaluru" />
            </Field>
            <Field label="Run for" htmlFor="c-client" hint="The organisation the cohort is trained for.">
              <Input id="c-client" value={f.client} onChange={(e) => set("client", e.target.value)} />
            </Field>
            <Field
              label="Seats"
              htmlFor="c-seats"
              hint={
                seatsError ??
                `Recruit ${recruitmentTarget(seats, program.intake)} candidates (${seats} + ${program.intake.recruitmentBufferPercent}% buffer).`
              }
            >
              <Input
                id="c-seats"
                type="number"
                inputMode="numeric"
                min={program.intake.cohortSize.min}
                max={program.intake.cohortSize.max}
                value={f.seats}
                onChange={(e) => set("seats", e.target.value)}
                aria-invalid={!!seatsError}
              />
            </Field>
          </div>

          <fieldset className="space-y-1.5">
            <legend className="text-xs font-medium">Trainers</legend>
            {trainers.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No trainers yet. <Link to="/admin/trainers" className="underline">Add one</Link>.
              </p>
            ) : (
              <div className="grid gap-1.5 sm:grid-cols-2">
                {trainers.map((t) => (
                  <label key={t.id} className="flex cursor-pointer items-start gap-2 rounded-md p-1.5 text-sm hover:bg-muted">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-primary"
                      checked={f.trainers.includes(t.name)}
                      onChange={() => toggleTrainer(t.name)}
                    />
                    <span>
                      {t.name}
                      <span className="block text-xs text-muted-foreground">{t.specialty}</span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          {error && (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit">{existing ? "Save cohort" : "Create cohort"}</Button>
            <Button type="button" variant="ghost" onClick={() => navigate("/admin")}>
              Cancel
            </Button>
          </div>
        </form>
      </Panel>

      {existing && fill && (
        <Panel>
          <PanelTitle
            hint={`${fill.onboarded} onboarded · ${fill.allocated} selected, not yet onboarded · ${fill.open} of ${fill.target} places open`}
            action={
              <Button asChild size="sm" variant="outline">
                <Link to={`/admin/candidates?cohort=${existing.id}`}>Allocate candidates</Link>
              </Button>
            }
          >
            People
          </PanelTitle>
          {trainees.length + allocated.length === 0 ? (
            <EmptyNote>No one allocated yet.</EmptyNote>
          ) : (
            <ul className="divide-y">
              {allocated.map((c) => (
                <li key={c.id} className="flex items-center gap-2 py-2 text-sm">
                  <Link to={`/admin/candidates/${c.id}`} className="flex-1 hover:underline">
                    {c.name}
                  </Link>
                  <StageBadge stage={c.stage} />
                </li>
              ))}
              {trainees.map((t) => (
                <li key={t.id} className="flex items-center gap-2 py-2 text-sm">
                  <Link to={`/trainer/trainees/${t.id}`} className="flex-1 hover:underline">
                    {t.name}
                  </Link>
                  <StageBadge stage="onboarded" />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </Page>
  )
}
