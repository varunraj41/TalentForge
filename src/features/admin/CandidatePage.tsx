import * as React from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { ArrowRight, Check, RotateCcw, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, NativeSelect, Page, PageHeader, Panel, PanelTitle, ScoreBar, TextArea } from "@/components/wb"
import { useToast } from "@/components/Toaster"
import { fmtDate } from "@/lib/format"
import { useNow, useStoreVersion } from "@/hooks/use-store"
import { cohortPhase } from "@/domain/scoring"
import {
  cohortFill,
  emptyScreening,
  parseScreening,
  recommendation,
  screeningComplete,
  screeningScore,
} from "@/domain/intake"
import type { Candidate } from "@/domain/records"
import type { ScreeningId } from "@/domain/types"
import {
  getCandidate,
  getCandidates,
  getCohorts,
  getCurriculum,
  getProgram,
  onboardCandidate,
  traineesOf,
  upsertCandidate,
} from "@/lib/workbench"
import { RecommendationBadge, StageBadge } from "./adminBits"

const SOURCES = ["Campus drive", "Referral", "Job portal", "Walk-in", "Hyreo talent pool"]

/** /admin/candidates/new and /admin/candidates/:candidateId. */
export function CandidatePage() {
  const { candidateId = "new" } = useParams()
  return <CandidateView key={candidateId} candidateId={candidateId} />
}

function CandidateView({ candidateId }: { candidateId: string }) {
  useStoreVersion()
  const c = candidateId === "new" ? undefined : getCandidate(candidateId)
  if (candidateId !== "new" && !c) {
    return (
      <Page>
        <PageHeader back={{ to: "/admin/candidates", label: "Candidates" }} title="Candidate not found" />
      </Page>
    )
  }
  return (
    <Page className="max-w-5xl">
      <PageHeader
        back={{ to: "/admin/candidates", label: "Candidates" }}
        eyebrow={c ? `Applied ${fmtDate(c.createdAt)}` : "Intake"}
        title={c ? c.name : "Add a candidate"}
        actions={c && <StageBadge stage={c.stage} />}
      />
      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-4">
          <ProfileForm c={c} />
          {c && <ScreeningForm c={c} />}
        </div>
        {c && <DecisionPanel c={c} />}
      </div>
    </Page>
  )
}

function ProfileForm({ c }: { c?: Candidate }) {
  const navigate = useNavigate()
  const toast = useToast()
  const program = getProgram()
  const locked = c?.stage === "onboarded"
  const [f, setF] = React.useState(() => ({
    name: c?.name ?? "",
    email: c?.email ?? "",
    phone: c?.phone ?? "",
    degree: c?.degree ?? program.intake.degrees[0],
    specialisation: c?.specialisation ?? "",
    college: c?.college ?? "",
    graduationYear: String(c?.graduationYear ?? new Date().getFullYear()),
    source: c?.source ?? SOURCES[0],
  }))
  const [error, setError] = React.useState("")
  const set = <K extends keyof typeof f>(k: K, v: string) => {
    setF((x) => ({ ...x, [k]: v }))
    setError("")
  }

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    const year = Number(f.graduationYear)
    if (!f.name.trim()) return setError("Enter the candidate's name.")
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return setError("Enter a valid email address.")
    if (!f.college.trim()) return setError("Enter the college.")
    if (!Number.isInteger(year) || year < 2000 || year > new Date().getFullYear() + 2) return setError("Enter a graduation year.")
    const dup = getCandidates().find((x) => x.email.toLowerCase() === f.email.trim().toLowerCase() && x.id !== c?.id)
    if (dup) return setError(`${dup.name} already applied with this email.`)
    const now = Date.now()
    const next: Candidate = {
      id: c?.id ?? `cand-${now.toString(36)}`,
      name: f.name.trim(),
      email: f.email.trim(),
      phone: f.phone.trim(),
      degree: f.degree,
      specialisation: f.specialisation.trim(),
      college: f.college.trim(),
      graduationYear: year,
      source: f.source.trim(),
      screening: c?.screening ?? emptyScreening(),
      screenedAt: c?.screenedAt ?? null,
      screeningNotes: c?.screeningNotes ?? "",
      stage: c?.stage ?? "applied",
      cohortId: c?.cohortId ?? null,
      traineeId: c?.traineeId ?? null,
      createdAt: c?.createdAt ?? now,
      updatedAt: now,
    }
    upsertCandidate(next)
    toast(c ? "Profile saved" : `${next.name} added. Enter screening scores next.`, "success")
    if (!c) navigate(`/admin/candidates/${next.id}`, { replace: true })
  }

  return (
    <Panel>
      <PanelTitle hint={locked ? "Onboarded: the trainee record now holds these details." : undefined}>Profile</PanelTitle>
      <form onSubmit={save} className="space-y-3">
        <fieldset disabled={locked} className="grid gap-3 sm:grid-cols-2">
          <Field label="Full name" htmlFor="cd-name">
            <Input id="cd-name" value={f.name} onChange={(e) => set("name", e.target.value)} autoComplete="off" />
          </Field>
          <Field label="Email" htmlFor="cd-email">
            <Input id="cd-email" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} autoComplete="off" />
          </Field>
          <Field label="Phone" htmlFor="cd-phone">
            <Input id="cd-phone" type="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} autoComplete="off" />
          </Field>
          <Field label="Source" htmlFor="cd-source">
            <Input id="cd-source" list="cd-sources" value={f.source} onChange={(e) => set("source", e.target.value)} />
            <datalist id="cd-sources">
              {SOURCES.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </Field>
          <Field label="Degree" htmlFor="cd-degree" hint="The academy recruits B.E., B.Tech and MCA graduates.">
            <NativeSelect id="cd-degree" value={f.degree} onChange={(e) => set("degree", e.target.value)}>
              {program.intake.degrees.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Specialisation" htmlFor="cd-spec">
            <Input id="cd-spec" value={f.specialisation} onChange={(e) => set("specialisation", e.target.value)} placeholder="Computer Science" />
          </Field>
          <Field label="College" htmlFor="cd-college">
            <Input id="cd-college" value={f.college} onChange={(e) => set("college", e.target.value)} />
          </Field>
          <Field label="Graduation year" htmlFor="cd-year">
            <Input id="cd-year" type="number" inputMode="numeric" value={f.graduationYear} onChange={(e) => set("graduationYear", e.target.value)} />
          </Field>
        </fieldset>
        {error && (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        )}
        {!locked && (
          <Button type="submit" size="sm">
            {c ? "Save profile" : "Add candidate"}
          </Button>
        )}
      </form>
    </Panel>
  )
}

function ScreeningForm({ c }: { c: Candidate }) {
  const toast = useToast()
  const program = getProgram()
  const locked = c.stage === "onboarded" || c.stage === "selected"
  const [raw, setRaw] = React.useState<Record<ScreeningId, string>>(
    () =>
      Object.fromEntries(program.intake.screening.map((d) => [d.id, c.screening[d.id] === null ? "" : String(c.screening[d.id])])) as Record<
        ScreeningId,
        string
      >,
  )
  const [notes, setNotes] = React.useState(c.screeningNotes)
  const parsed = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, parseScreening(v)])) as Record<ScreeningId, number | null | "invalid">
  const invalid = Object.values(parsed).includes("invalid")
  const draft = { screening: { ...emptyScreening(), ...(invalid ? {} : (parsed as Record<ScreeningId, number | null>)) } }
  const score = invalid ? null : screeningScore(draft, program.intake)
  const rec = invalid ? "pending" : recommendation(draft, program.intake)

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    if (invalid) return
    const complete = screeningComplete(draft, program.intake)
    const now = Date.now()
    upsertCandidate({
      ...c,
      screening: draft.screening,
      screeningNotes: notes.trim(),
      screenedAt: complete ? (c.screenedAt ?? now) : null,
      stage: c.stage === "applied" && complete ? "screened" : c.stage === "screened" && !complete ? "applied" : c.stage,
      updatedAt: now,
    })
    toast(complete ? "Screening saved" : "Saved. Screening is incomplete until every score is in.", complete ? "success" : "info")
  }

  return (
    <Panel>
      <PanelTitle
        hint={`AI-led evaluation, 0–100 per dimension. ${program.intake.screeningPassMark} or more overall is recommended.`}
        action={<RecommendationBadge rec={rec} />}
      >
        Screening
      </PanelTitle>
      <form onSubmit={save} className="space-y-3">
        <fieldset disabled={locked} className="grid gap-3 sm:grid-cols-3">
          {program.intake.screening.map((d) => (
            <Field key={d.id} label={`${d.label} · ${d.weight}%`} htmlFor={`sc-${d.id}`} hint={parsed[d.id] === "invalid" ? "0 to 100" : undefined}>
              <Input
                id={`sc-${d.id}`}
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                value={raw[d.id]}
                aria-invalid={parsed[d.id] === "invalid"}
                onChange={(e) => setRaw((r) => ({ ...r, [d.id]: e.target.value }))}
              />
            </Field>
          ))}
        </fieldset>
        <div className="flex items-center gap-3">
          <span className="num w-16 text-2xl font-semibold">{score ?? "—"}</span>
          <ScoreBar value={score} mark={program.intake.screeningPassMark} label="Screening score" className="flex-1" />
        </div>
        <Field label="Evaluator notes" htmlFor="sc-notes">
          <TextArea id="sc-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} disabled={locked} />
        </Field>
        {!locked && (
          <Button type="submit" size="sm" disabled={invalid}>
            Save screening
          </Button>
        )}
      </form>
    </Panel>
  )
}

function DecisionPanel({ c }: { c: Candidate }) {
  const toast = useToast()
  const now = useNow(60_000)
  const program = getProgram()
  const weeks = getCurriculum().weeks.length
  const rec = recommendation(c, program.intake)
  const all = getCandidates()
  const options = getCohorts()
    .filter((x) => cohortPhase(x, weeks, now).kind !== "finished")
    .map((x) => ({ cohort: x, fill: cohortFill(x, traineesOf(x.id).length, all, program.intake), phase: cohortPhase(x, weeks, now) }))
  const [cohortId, setCohortId] = React.useState(c.cohortId ?? options.find((o) => o.fill.open > 0 && o.phase.kind === "planned")?.cohort.id ?? "")
  const chosen = options.find((o) => o.cohort.id === cohortId)
  const hasRoom = !!chosen && (chosen.fill.open > 0 || c.cohortId === chosen.cohort.id)
  const update = (patch: Partial<Candidate>, msg: string) => {
    upsertCandidate({ ...c, ...patch, updatedAt: Date.now() })
    toast(msg, "success")
  }

  return (
    <Panel className="self-start">
      <PanelTitle>Decision</PanelTitle>
      {c.stage === "applied" && <p className="text-sm text-muted-foreground">Enter every screening score to decide on {c.name.split(" ")[0]}.</p>}

      {(c.stage === "screened" || c.stage === "selected") && (
        <div className="space-y-3">
          {c.stage === "screened" && rec !== "recommend" && (
            <p className="rounded-md bg-warning-soft px-2.5 py-2 text-xs text-warning">
              Screening is {rec === "borderline" ? "just under" : "below"} the {program.intake.screeningPassMark} mark. Selecting is still allowed; add a note saying why.
            </p>
          )}
          <Field label="Cohort" htmlFor="dc-cohort" hint={chosen ? `${chosen.fill.open} of ${chosen.fill.target} places open` : "Choose the cohort they join."}>
            <NativeSelect id="dc-cohort" value={cohortId} onChange={(e) => setCohortId(e.target.value)}>
              <option value="">Choose a cohort</option>
              {options.map(({ cohort, fill, phase }) => (
                <option key={cohort.id} value={cohort.id} disabled={fill.open === 0 && c.cohortId !== cohort.id}>
                  {cohort.name} · {phase.label}
                  {fill.open === 0 && c.cohortId !== cohort.id ? " · full" : ` · ${fill.open} open`}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {c.stage === "screened" ? (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={!hasRoom}
                onClick={() => update({ stage: "selected", cohortId }, `${c.name} selected for ${chosen?.cohort.name}`)}
              >
                <Check className="size-3.5" /> Select
              </Button>
              <Button size="sm" variant="outline" onClick={() => update({ stage: "rejected", cohortId: null }, `${c.name} marked not selected`)}>
                <X className="size-3.5" /> Not selected
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              {cohortId !== c.cohortId && (
                <Button size="sm" variant="outline" disabled={!hasRoom} onClick={() => update({ cohortId }, `Moved to ${chosen?.cohort.name}`)}>
                  Move to this cohort
                </Button>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={!c.cohortId || cohortId !== c.cohortId}
                  onClick={() => {
                    const id = onboardCandidate(c.id, Date.now())
                    if (id) toast(`${c.name} is now a trainee in ${chosen?.cohort.name}`, "success")
                  }}
                >
                  Onboard as trainee <ArrowRight className="size-3.5" />
                </Button>
                <Button size="sm" variant="ghost" onClick={() => update({ stage: "screened", cohortId: null }, "Selection withdrawn")}>
                  <RotateCcw className="size-3.5" /> Withdraw selection
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Onboarding creates their trainee sign-in, scorecard and lab instance slot.</p>
            </div>
          )}
        </div>
      )}

      {c.stage === "rejected" && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">Not selected.</p>
          <Button size="sm" variant="outline" onClick={() => update({ stage: screeningComplete(c, program.intake) ? "screened" : "applied" }, "Reopened")}>
            <RotateCcw className="size-3.5" /> Reconsider
          </Button>
        </div>
      )}

      {c.stage === "onboarded" && (
        <div className="space-y-2 text-sm">
          <p>
            Onboarded to <strong>{getCohorts().find((x) => x.id === c.cohortId)?.name}</strong>.
          </p>
          {c.traineeId && (
            <Button asChild size="sm" variant="outline">
              <Link to={`/trainer/trainees/${c.traineeId}`}>
                Open trainee record <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          )}
        </div>
      )}
    </Panel>
  )
}
