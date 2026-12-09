import * as React from "react"
import { RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Page, PageHeader, Panel, PanelTitle } from "@/components/wb"
import { useToast } from "@/components/Toaster"
import { cn } from "@/lib/utils"
import { useStoreVersion } from "@/hooks/use-store"
import { PROGRAM as DECLARED } from "@/domain/content"
import { settingsOf, settingsProblems, type ProgramSettings } from "@/domain/program"
import { getProgram, getProgramSettings, resetProgramSettings, saveProgramSettings } from "@/lib/workbench"

/**
 * The rules an admin may tune without a release: certification weights and
 * mark, lab scoring, at-risk and attendance thresholds, and intake. Saved
 * values apply to every scorecard at once.
 */
export function ProgramPage() {
  const version = useStoreVersion()
  return <ProgramForm key={version} />
}

function ProgramForm() {
  const toast = useToast()
  const program = getProgram()
  const declared = settingsOf(DECLARED)
  const [s, setS] = React.useState<ProgramSettings>(() => settingsOf(program))
  const problems = settingsProblems(s)
  const customised = getProgramSettings() !== null
  const dirty = JSON.stringify(s) !== JSON.stringify(settingsOf(program))
  const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0)

  const num = (v: string) => (v.trim() === "" ? Number.NaN : Number(v))
  const save = (e: React.FormEvent) => {
    e.preventDefault()
    if (problems.length) return
    saveProgramSettings(s)
    toast("Program settings saved. Every scorecard now uses them.", "success")
  }

  return (
    <Page className="max-w-4xl">
      <PageHeader
        eyebrow={program.name}
        title="Program settings"
        description="These rules drive every scorecard, the at-risk flag and intake. Changes apply at once to all cohorts, past and present."
        actions={
          customised && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                resetProgramSettings()
                toast("Back to the declared program", "success")
              }}
            >
              <RotateCcw className="size-3.5" /> Reset to declared
            </Button>
          )
        }
      />

      <form onSubmit={save} className="space-y-4">
        <Panel>
          <PanelTitle hint={`Weights add up to 100 (now ${sum(s.areaWeights)}). A trainee certifies at the mark with every area evidenced, the final passed and every lab done.`}>
            Certification
          </PanelTitle>
          <div className="grid gap-3 sm:grid-cols-3">
            {program.areas.map((a) => (
              <NumberField
                key={a.id}
                id={`w-${a.id}`}
                label={a.label}
                suffix="%"
                value={s.areaWeights[a.id]}
                declared={declared.areaWeights[a.id]}
                onChange={(v) => setS((x) => ({ ...x, areaWeights: { ...x.areaWeights, [a.id]: num(v) } }))}
              />
            ))}
            <NumberField
              id="pass"
              label="Certification mark"
              value={s.passMark}
              declared={declared.passMark}
              onChange={(v) => setS((x) => ({ ...x, passMark: num(v) }))}
            />
          </div>
        </Panel>

        <Panel>
          <PanelTitle hint="How an automated lab's score blends its two checks">Labs</PanelTitle>
          <div className="grid gap-3 sm:grid-cols-3">
            <NumberField
              id="lab-f"
              label="Functional"
              suffix="%"
              value={s.labScoreWeights.functional}
              declared={declared.labScoreWeights.functional}
              onChange={(v) => setS((x) => ({ ...x, labScoreWeights: { ...x.labScoreWeights, functional: num(v) } }))}
            />
            <NumberField
              id="lab-q"
              label="Quality"
              suffix="%"
              value={s.labScoreWeights.quality}
              declared={declared.labScoreWeights.quality}
              onChange={(v) => setS((x) => ({ ...x, labScoreWeights: { ...x.labScoreWeights, quality: num(v) } }))}
            />
          </div>
        </Panel>

        <Panel>
          <PanelTitle hint="Flags only: neither enters the readiness score">Progress</PanelTitle>
          <div className="grid gap-3 sm:grid-cols-3">
            <NumberField
              id="behind"
              label="At risk after weeks behind"
              value={s.behindWeeksAtRisk}
              declared={declared.behindWeeksAtRisk}
              onChange={(v) => setS((x) => ({ ...x, behindWeeksAtRisk: num(v) }))}
            />
            <NumberField
              id="att"
              label="Attendance target"
              suffix="%"
              value={s.attendanceTarget}
              declared={declared.attendanceTarget}
              onChange={(v) => setS((x) => ({ ...x, attendanceTarget: num(v) }))}
            />
          </div>
        </Panel>

        <Panel>
          <PanelTitle hint={`Screening weights add up to 100 (now ${sum(s.screeningWeights)})`}>Intake</PanelTitle>
          <div className="grid gap-3 sm:grid-cols-3">
            {program.intake.screening.map((d) => (
              <NumberField
                key={d.id}
                id={`sw-${d.id}`}
                label={d.label}
                suffix="%"
                value={s.screeningWeights[d.id]}
                declared={declared.screeningWeights[d.id]}
                onChange={(v) => setS((x) => ({ ...x, screeningWeights: { ...x.screeningWeights, [d.id]: num(v) } }))}
              />
            ))}
            <NumberField
              id="smark"
              label="Screening mark"
              value={s.screeningPassMark}
              declared={declared.screeningPassMark}
              onChange={(v) => setS((x) => ({ ...x, screeningPassMark: num(v) }))}
            />
            <NumberField
              id="cmin"
              label="Smallest cohort"
              value={s.cohortSize.min}
              declared={declared.cohortSize.min}
              onChange={(v) => setS((x) => ({ ...x, cohortSize: { ...x.cohortSize, min: num(v) } }))}
            />
            <NumberField
              id="cmax"
              label="Largest cohort"
              value={s.cohortSize.max}
              declared={declared.cohortSize.max}
              onChange={(v) => setS((x) => ({ ...x, cohortSize: { ...x.cohortSize, max: num(v) } }))}
            />
            <NumberField
              id="buf"
              label="Recruitment buffer"
              suffix="%"
              value={s.recruitmentBufferPercent}
              declared={declared.recruitmentBufferPercent}
              onChange={(v) => setS((x) => ({ ...x, recruitmentBufferPercent: num(v) }))}
            />
          </div>
        </Panel>

        <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center gap-3 rounded-xl bg-background/90 p-3 ring-1 ring-foreground/10 backdrop-blur">
          {problems.length > 0 ? (
            <ul role="alert" className="flex-1 space-y-0.5 text-xs text-danger">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          ) : (
            <p className="flex-1 text-xs text-muted-foreground">{dirty ? "Unsaved changes." : customised ? "Using saved settings." : "Using the declared program."}</p>
          )}
          <Button type="button" variant="ghost" size="sm" disabled={!dirty} onClick={() => setS(settingsOf(program))}>
            Discard
          </Button>
          <Button type="submit" size="sm" disabled={!dirty || problems.length > 0}>
            Save settings
          </Button>
        </div>
      </form>
    </Page>
  )
}

function NumberField({
  id,
  label,
  value,
  declared,
  suffix,
  onChange,
}: {
  id: string
  label: string
  value: number
  declared: number
  suffix?: string
  onChange: (v: string) => void
}) {
  const changed = Number.isFinite(value) && value !== declared
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-medium">
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          value={Number.isFinite(value) ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          className={cn(suffix && "pr-6")}
        />
        {suffix && <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-xs text-muted-foreground">{suffix}</span>}
      </div>
      <p className={cn("text-[11px]", changed ? "text-warning" : "text-muted-foreground")}>
        Declared: {declared}
        {suffix}
      </p>
    </div>
  )
}
