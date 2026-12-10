import * as React from "react"
import { Link } from "react-router-dom"
import { Pencil, UserPlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { EmptyNote, Field, Page, PageHeader, Panel, PanelTitle } from "@/components/wb"
import { useToast } from "@/components/Toaster"
import { useNow, useStoreVersion } from "@/hooks/use-store"
import { cohortPhase } from "@/domain/scoring"
import type { Trainer } from "@/domain/records"
import { getCohorts, getCurriculum, getTrainers, upsertCohort, upsertTrainer } from "@/lib/workbench"
import { PhaseBadge } from "./adminBits"
import { AcademyTabs } from "@/components/SectionTabs"

/** The academy's trainers and the cohorts each one leads. */
export function TrainersPage() {
  useStoreVersion()
  const now = useNow(60_000)
  const [editing, setEditing] = React.useState<Trainer | "new" | null>(null)
  const trainers = [...getTrainers()].sort((a, b) => a.name.localeCompare(b.name))
  const cohorts = getCohorts()
  const weeks = getCurriculum().weeks.length

  return (
    <Page className="max-w-5xl">
      <PageHeader
        eyebrow="Academy"
        title="Trainers"
        description="Trainers lead classes, review labs and client stories, and mark attendance. Assign them to cohorts from each cohort's page."
        actions={
          <Button size="sm" onClick={() => setEditing("new")}>
            <UserPlus className="size-3.5" /> Add trainer
          </Button>
        }
      />
      <AcademyTabs />
      {editing && (
        <TrainerForm key={editing === "new" ? "new" : editing.id} initial={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} />
      )}
      <Panel>
        <PanelTitle>Directory</PanelTitle>
        {trainers.length === 0 ? (
          <EmptyNote>No trainers yet.</EmptyNote>
        ) : (
          <ul className="divide-y">
            {trainers.map((t) => {
              const mine = cohorts.filter((c) => c.trainers.includes(t.name))
              return (
                <li key={t.id} className="flex flex-wrap items-start gap-3 py-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary" aria-hidden>
                    {t.name
                      .split(" ")
                      .map((p) => p[0])
                      .slice(0, 2)
                      .join("")}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{t.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {t.specialty} · {t.email}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {mine.length === 0 ? (
                        <span className="text-xs text-muted-foreground">Not on a cohort</span>
                      ) : (
                        mine.map((c) => (
                          <Link key={c.id} to={`/admin/cohorts/${c.id}`} className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 text-xs hover:bg-muted/70">
                            {c.name}
                            <PhaseBadge phase={cohortPhase(c, weeks, now)} />
                          </Link>
                        ))
                      )}
                    </div>
                  </div>
                  <Button size="icon-sm" variant="ghost" aria-label={`Edit ${t.name}`} title="Edit" onClick={() => setEditing(t)}>
                    <Pencil className="size-3.5" />
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </Panel>
    </Page>
  )
}

function TrainerForm({ initial, onDone }: { initial?: Trainer; onDone: () => void }) {
  const toast = useToast()
  const [f, setF] = React.useState({ name: initial?.name ?? "", email: initial?.email ?? "", specialty: initial?.specialty ?? "" })
  const [error, setError] = React.useState("")
  const set = (k: keyof typeof f, v: string) => {
    setF((x) => ({ ...x, [k]: v }))
    setError("")
  }
  const save = (e: React.FormEvent) => {
    e.preventDefault()
    const name = f.name.trim()
    if (!name) return setError("Enter the trainer's name.")
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return setError("Enter a valid email address.")
    if (getTrainers().some((t) => t.name.toLowerCase() === name.toLowerCase() && t.id !== initial?.id)) {
      return setError("A trainer with this name already exists.")
    }
    const t: Trainer = {
      id: initial?.id ?? `tr-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`,
      name,
      email: f.email.trim(),
      specialty: f.specialty.trim(),
    }
    upsertTrainer(t)
    // Cohorts name their trainers; keep them pointing at the renamed trainer.
    if (initial && initial.name !== name) {
      for (const c of getCohorts().filter((c) => c.trainers.includes(initial.name))) {
        upsertCohort({ ...c, trainers: c.trainers.map((n) => (n === initial.name ? name : n)) })
      }
    }
    toast(initial ? `${name} saved` : `${name} added`, "success")
    onDone()
  }
  return (
    <Panel>
      <PanelTitle>{initial ? `Edit ${initial.name}` : "Add a trainer"}</PanelTitle>
      <form onSubmit={save} className="space-y-3">
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Name" htmlFor="tr-name">
            <Input id="tr-name" value={f.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label="Email" htmlFor="tr-email">
            <Input id="tr-email" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} />
          </Field>
          <Field label="Teaches" htmlFor="tr-spec" hint="For example: Scripting, ITSM">
            <Input id="tr-spec" value={f.specialty} onChange={(e) => set("specialty", e.target.value)} />
          </Field>
        </div>
        {error && (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="submit" size="sm">
            {initial ? "Save" : "Add trainer"}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        </div>
      </form>
    </Panel>
  )
}
