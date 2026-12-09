/**
 * Scorecards: from raw evidence (runs, reviews, sittings, lessons, trainer
 * inputs) to lab outcomes, week progress and certification readiness.
 *
 * Pure. The same functions serve the trainee's own scorecard, the trainer's
 * cohort view and the client's readiness view, so the three cannot disagree.
 */
import type { Area, AreaId, Assessment, Curriculum, Lab, Program, Week } from "@/domain/types"
import type { Cohort, LabRunRecord, ReviewRecord, TrainerInputs } from "@/domain/records"
import type { RunReport } from "@/domain/validation/types"
import { isTerminal } from "@/domain/validation/types"
import { STATE_MEANING } from "@/domain/validation/outcome"
import {
  bestScore,
  finishedSittings,
  scoreSitting,
  type Sitting,
  type SittingScore,
} from "@/domain/assessment"

const DAY = 24 * 60 * 60 * 1000

/* ------------------------------------------------------------------ labs -- */

export type LabStatus =
  | "not_started"
  | "running"
  | "passed"
  | "failed"
  | "inconclusive"
  | "pending_review"
  | "verified"
  | "rework"

export interface FailingCriterion {
  id: string
  requirement: string
  dimension: "functional" | "quality"
}

export interface LabOutcome {
  labId: string
  kind: "api" | "trainer"
  status: LabStatus
  functional: number | null
  quality: number | null
  /** Blended 0–100 used in the scorecard; null with no decided evidence. */
  score: number | null
  /** Runs that produced the trainee's result (passed or failed). Incomplete and error runs do not count. */
  attempts: number
  runs: number
  lastAt: number | null
  failing: FailingCriterion[]
  latestRunId: string | null
  feedback: string
}

export function isLabDone(o: LabOutcome): boolean {
  return o.status === "passed" || o.status === "verified"
}

export function blendLabScore(
  functional: number | null,
  quality: number | null,
  w: Program["labScoreWeights"],
): number | null {
  if (functional === null) return null
  if (quality === null) return functional
  return Math.round((functional * w.functional + quality * w.quality) / (w.functional + w.quality))
}

export function apiLabOutcome(
  lab: Lab,
  records: LabRunRecord[],
  report: (runId: string) => RunReport | undefined,
  program: Program,
): LabOutcome {
  const mine = records.filter((r) => r.labId === lab.id).sort((a, b) => a.createdAt - b.createdAt)
  const reports = mine.map((r) => ({ rec: r, rep: report(r.runId) })).filter((x) => x.rep) as {
    rec: LabRunRecord
    rep: RunReport
  }[]
  const counted = reports.filter((x) => STATE_MEANING[x.rep.state].countsAsAttempt)
  const blended = (rep: RunReport) => blendLabScore(rep.functional_score, rep.quality_score, program.labScoreWeights)
  const latest = reports[reports.length - 1]
  const base = {
    labId: lab.id,
    kind: "api" as const,
    attempts: counted.length,
    runs: reports.length,
    lastAt: latest ? latest.rec.createdAt : null,
    latestRunId: latest ? latest.rec.runId : null,
    feedback: "",
  }

  const passed = counted.filter((x) => x.rep.state === "passed")
  if (passed.length) {
    const best = passed.reduce((b, x) => ((blended(x.rep) ?? 0) > (blended(b.rep) ?? 0) ? x : b))
    return {
      ...base,
      status: "passed",
      functional: best.rep.functional_score,
      quality: best.rep.quality_score,
      score: blended(best.rep),
      failing: failingOf(best.rep).filter((f) => f.dimension === "quality"),
    }
  }
  if (latest && !isTerminal(latest.rep.state)) {
    const prior = counted[counted.length - 1]
    return {
      ...base,
      status: "running",
      functional: prior?.rep.functional_score ?? null,
      quality: prior?.rep.quality_score ?? null,
      score: prior ? blended(prior.rep) : null,
      failing: prior ? failingOf(prior.rep) : [],
    }
  }
  const lastCounted = counted[counted.length - 1]
  if (lastCounted) {
    return {
      ...base,
      status: "failed",
      functional: lastCounted.rep.functional_score,
      quality: lastCounted.rep.quality_score,
      score: blended(lastCounted.rep),
      failing: failingOf(lastCounted.rep),
    }
  }
  return {
    ...base,
    status: reports.length ? "inconclusive" : "not_started",
    functional: null,
    quality: null,
    score: null,
    failing: [],
  }
}

function failingOf(rep: RunReport): FailingCriterion[] {
  return rep.assignments
    .flatMap((a) => a.criteria)
    .filter((c) => c.status === "failed")
    .map((c) => ({ id: c.id, requirement: c.requirement, dimension: c.dimension }))
}

export function trainerLabOutcome(lab: Lab, reviews: ReviewRecord[]): LabOutcome {
  const mine = reviews.filter((r) => r.labId === lab.id).sort((a, b) => a.submittedAt - b.submittedAt)
  const latest = mine[mine.length - 1]
  const status: LabStatus = !latest
    ? "not_started"
    : latest.status === "pending"
      ? "pending_review"
      : latest.status === "verified"
        ? "verified"
        : "rework"
  const scored = [...mine].reverse().find((r) => r.status !== "pending" && r.score !== null)
  return {
    labId: lab.id,
    kind: "trainer",
    status,
    functional: null,
    quality: null,
    score: status === "pending_review" && !scored ? null : (scored?.score ?? null),
    attempts: mine.filter((r) => r.status !== "pending").length,
    runs: mine.length,
    lastAt: latest ? (latest.reviewedAt ?? latest.submittedAt) : null,
    failing: [],
    latestRunId: null,
    feedback: latest?.feedback ?? "",
  }
}

/* ------------------------------------------------------------- schedule -- */

export function weekOpensAt(cohort: Cohort, week: Week): number {
  return Date.parse(`${cohort.startDate}T00:00:00`) + (week.number - 1) * 7 * DAY
}

export function currentWeekNumber(cohort: Cohort, totalWeeks: number, now: number): number {
  const start = Date.parse(`${cohort.startDate}T00:00:00`)
  if (now < start) return 0
  return Math.min(totalWeeks, Math.floor((now - start) / (7 * DAY)) + 1)
}

export interface CohortPhase {
  kind: "planned" | "running" | "finished"
  label: string
  /** The current week, 0 before the start. */
  week: number
}

/** Where a cohort is in its weeks: not started, running (week N), or finished. */
export function cohortPhase(cohort: Cohort, totalWeeks: number, now: number): CohortPhase {
  const start = Date.parse(`${cohort.startDate}T00:00:00`)
  if (now < start) return { kind: "planned", label: "Planned", week: 0 }
  if (now >= start + totalWeeks * 7 * DAY) return { kind: "finished", label: "Finished", week: totalWeeks }
  const week = currentWeekNumber(cohort, totalWeeks, now)
  return { kind: "running", label: `Week ${week} of ${totalWeeks}`, week }
}

/* ------------------------------------------------------------- evidence -- */

export interface Evidence {
  lessonsDone: ReadonlySet<string>
  /** Daily practicals the trainee has marked done. */
  practicalsDone: ReadonlySet<string>
  labs: Record<string, LabOutcome>
  sittings: Sitting[]
  trainer: TrainerInputs
}

export interface AssessmentOutcome {
  assessment: Assessment
  best: SittingScore | null
  attempts: number
  attemptsLeft: number
  passed: boolean
  lastAt: number | null
  integrity: { hidden: number; blur: number }
}

export function assessmentOutcome(a: Assessment, traineeId: string, sittings: Sitting[]): AssessmentOutcome {
  const done = finishedSittings(sittings, a.id, traineeId)
  const best = bestScore(sittings, a, traineeId)
  return {
    assessment: a,
    best,
    attempts: done.length,
    attemptsLeft: Math.max(0, a.maxAttempts - done.length),
    passed: done.some((s) => scoreSitting(s, a).passed),
    lastAt: done.length ? (done[done.length - 1].finishedAt ?? null) : null,
    integrity: done.reduce(
      (acc, s) => ({ hidden: acc.hidden + s.integrity.hidden, blur: acc.blur + s.integrity.blur }),
      { hidden: 0, blur: 0 },
    ),
  }
}

export interface WeekProgress {
  week: Week
  open: boolean
  opensAt: number
  lessonsDone: number
  lessonsTotal: number
  practicalsDone: number
  practicalsTotal: number
  labsDone: number
  labsTotal: number
  assessment: AssessmentOutcome | null
  /** Done items over all items: lessons, daily practicals, labs and the assessment. */
  percent: number
  complete: boolean
}

export function weekProgress(
  week: Week,
  ev: Evidence,
  cohort: Cohort,
  traineeId: string,
  assessments: Assessment[],
  now: number,
): WeekProgress {
  const opensAt = weekOpensAt(cohort, week)
  const lessonsDone = week.lessons.filter((l) => ev.lessonsDone.has(l.id)).length
  const practicals = week.practicals ?? []
  const practicalsDone = practicals.filter((p) => ev.practicalsDone.has(p.id)).length
  const labsDone = week.labs.filter((l) => ev.labs[l.id] && isLabDone(ev.labs[l.id])).length
  const a = week.assessmentId ? assessments.find((x) => x.id === week.assessmentId) : undefined
  const assessment = a ? assessmentOutcome(a, traineeId, ev.sittings) : null
  const total = week.lessons.length + practicals.length + week.labs.length + (assessment ? 1 : 0)
  const done = lessonsDone + practicalsDone + labsDone + (assessment?.passed ? 1 : 0)
  return {
    week,
    open: now >= opensAt,
    opensAt,
    lessonsDone,
    lessonsTotal: week.lessons.length,
    practicalsDone,
    practicalsTotal: practicals.length,
    labsDone,
    labsTotal: week.labs.length,
    assessment,
    percent: total ? Math.round((done / total) * 100) : 0,
    complete: total > 0 && done === total,
  }
}

/** The weekly assessment opens once the week is open and its lessons are all marked done. */
export function assessmentGate(wp: WeekProgress): { open: boolean; reason?: string } {
  if (!wp.open) return { open: false, reason: "This week has not started yet." }
  if (wp.lessonsDone < wp.lessonsTotal) {
    const left = wp.lessonsTotal - wp.lessonsDone
    return { open: false, reason: `Finish this week's lessons first (${left} left).` }
  }
  return { open: true }
}

/* ------------------------------------------------------------ readiness -- */

export interface AreaScore {
  area: Area
  score: number | null
  items: { label: string; score: number }[]
}

export type ReadinessStatus = "not_started" | "on_track" | "at_risk" | "certified"

export interface Readiness {
  /** Weighted over the areas that have evidence; null when none do. */
  composite: number | null
  /** Sum of the weights of areas with evidence, 0–100. */
  coverage: number
  areas: AreaScore[]
  status: ReadinessStatus
  certified: boolean
  /** Why the trainee is not (yet) certified. Empty once certified. */
  gaps: string[]
  weeksBehind: number
}

const mean = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null)

export function readiness(
  c: Curriculum,
  program: Program,
  assessments: Assessment[],
  ev: Evidence,
  traineeId: string,
  cohort: Cohort,
  now: number,
): Readiness {
  const labsByArea = (area: AreaId) =>
    c.weeks
      .flatMap((w) => w.labs)
      .filter((l) => l.area === area)
      .map((l) => ({ lab: l, o: ev.labs[l.id] }))
      .filter((x): x is { lab: Lab; o: LabOutcome } => !!x.o && x.o.score !== null)
      .map((x) => ({ label: x.lab.title, score: x.o.score as number }))

  const assessmentItems = assessments
    .map((a) => ({ a, o: assessmentOutcome(a, traineeId, ev.sittings) }))
    .filter((x) => x.o.best)
    .map((x) => ({ label: x.a.title, score: x.o.best!.percent }))

  const itemsFor = (id: AreaId): { label: string; score: number }[] => {
    switch (id) {
      case "knowledge":
        return assessmentItems
      case "communication":
        return ev.trainer.communication !== null ? [{ label: "Trainer assessment", score: ev.trainer.communication }] : []
      case "capstone":
        return [
          ...labsByArea("capstone"),
          ...(ev.trainer.capstoneDelivery !== null
            ? [{ label: "Trainer delivery score", score: ev.trainer.capstoneDelivery }]
            : []),
        ]
      default:
        return labsByArea(id)
    }
  }

  const areas: AreaScore[] = program.areas.map((area) => {
    const items = itemsFor(area.id)
    return { area, items, score: mean(items.map((i) => i.score)) }
  })

  const withEvidence = areas.filter((a) => a.score !== null)
  const coverage = withEvidence.reduce((s, a) => s + a.area.weight, 0)
  const composite = coverage
    ? Math.round(withEvidence.reduce((s, a) => s + (a.score as number) * a.area.weight, 0) / coverage)
    : null

  const nowWeek = currentWeekNumber(cohort, c.weeks.length, now)
  const weeksBehind = c.weeks
    .filter((w) => w.number < nowWeek)
    .filter((w) => !weekProgress(w, ev, cohort, traineeId, assessments, now).complete).length

  const gaps: string[] = []
  if (coverage < 100) {
    const missing = areas.filter((a) => a.score === null).map((a) => a.area.label)
    gaps.push(`No evidence yet for: ${missing.join(", ")}`)
  }
  if (composite !== null && composite < program.certification.passMark) {
    gaps.push(`Readiness ${composite} is below the certification mark of ${program.certification.passMark}`)
  }
  const final = assessments.find((a) => a.id === program.certification.finalAssessmentId)
  if (final && !assessmentOutcome(final, traineeId, ev.sittings).passed) gaps.push("Final assessment not passed")
  const openLabs = c.weeks.flatMap((w) => w.labs).filter((l) => !ev.labs[l.id] || !isLabDone(ev.labs[l.id]))
  if (openLabs.length) gaps.push(`${openLabs.length} lab${openLabs.length === 1 ? "" : "s"} not yet passed or verified`)

  const certified = gaps.length === 0
  const exhausted = assessments.some((a) => {
    const o = assessmentOutcome(a, traineeId, ev.sittings)
    return !o.passed && o.attempts > 0 && o.attemptsLeft === 0
  })
  const status: ReadinessStatus = certified
    ? "certified"
    : composite === null
      ? "not_started"
      : composite < program.certification.passMark || exhausted || weeksBehind >= program.behindWeeksAtRisk
        ? "at_risk"
        : "on_track"

  return { composite, coverage, areas, status, certified, gaps, weeksBehind }
}

/** Criteria a trainee keeps failing: the scorecard's skill-gap list, most frequent first. */
export function skillGaps(ev: Evidence, c: Curriculum): { requirement: string; lab: string; dimension: string }[] {
  const out: { requirement: string; lab: string; dimension: string }[] = []
  for (const lab of c.weeks.flatMap((w) => w.labs)) {
    const o = ev.labs[lab.id]
    if (!o) continue
    for (const f of o.failing) out.push({ requirement: f.requirement, lab: lab.title, dimension: f.dimension })
  }
  return out.sort((a, b) => (a.dimension === b.dimension ? 0 : a.dimension === "functional" ? -1 : 1))
}
