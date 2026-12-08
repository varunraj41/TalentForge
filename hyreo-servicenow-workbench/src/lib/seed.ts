/**
 * Demo data. The Workbench has no backend yet, so a first visit seeds two
 * cohorts of synthetic trainees for the trainer and client views to show:
 *
 *   Cohort 06: finished all twelve weeks; most associates certified.
 *   Cohort 07: in week 4 of twelve.
 *
 * Every record is produced through the real engines (simulated validation
 * runs, assessment sittings, trainer reviews), so the scorecards are computed,
 * never hard-coded. All names and instances are synthetic.
 */
import { ASSESSMENTS, BASE_CURRICULUM } from "@/domain/content"
import { respond, startSitting, type Sitting } from "@/domain/assessment"
import type { Cohort, LabRunRecord, ReviewRecord, TraineeProfile, TrainerInputs } from "@/domain/records"
import type { Assessment, Lab } from "@/domain/types"
import { buildRequestKey } from "@/domain/validation/requestKey"
import { weekOpensAt } from "@/domain/scoring"
import { createSeededRng, type SeededRng } from "@/lib/seededRng"
import { KEYS, read, write } from "@/lib/storage"
import { mockValidation } from "@/lib/workbench"

export const SEED_VERSION = 5
const DAY = 24 * 60 * 60 * 1000
const HOUR = 60 * 60 * 1000

export const CLIENT_ORG = "Northwind IT Services"
export const TRAINERS = ["Neha Kapoor", "Imran Sheikh"]
/** Where a new trainee's sample history ran, before they register their own instance. */
export const SAMPLE_INSTANCE = "https://sample-history.service-now.com"

function isoDate(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/** Collects every record, then writes each key once. */
interface Batch {
  trainees: TraineeProfile[]
  lessons: Record<string, string[]>
  labRuns: LabRunRecord[]
  reviews: ReviewRecord[]
  sittings: Sitting[]
  trainerInputs: Record<string, TrainerInputs>
}

function emptyBatch(): Batch {
  return { trainees: [], lessons: {}, labRuns: [], reviews: [], sittings: [], trainerInputs: {} }
}

function flush(b: Batch, merge: boolean): void {
  const prev = <T,>(key: string, fallback: T): T => (merge ? read<T>(key, fallback) : fallback)
  const ids = new Set(b.trainees.map((t) => t.id))
  write(KEYS.trainees, [...prev<TraineeProfile[]>(KEYS.trainees, []).filter((t) => !ids.has(t.id)), ...b.trainees])
  write(KEYS.lessons, { ...prev(KEYS.lessons, {}), ...b.lessons })
  write(KEYS.labRuns, [...prev<LabRunRecord[]>(KEYS.labRuns, []), ...b.labRuns])
  write(KEYS.reviews, [...prev<ReviewRecord[]>(KEYS.reviews, []), ...b.reviews])
  write(KEYS.sittings, [...prev<Sitting[]>(KEYS.sittings, []), ...b.sittings])
  write(KEYS.trainerInputs, { ...prev(KEYS.trainerInputs, {}), ...b.trainerInputs })
}

/* -------------------------------------------------------------- events -- */

function sit(b: Batch, a: Assessment, t: TraineeProfile, attempt: number, at: number, accuracy: number, rng: SeededRng) {
  let s = startSitting(a, t.id, attempt, at, `sit-${t.id}-${a.id}-${attempt}`)
  a.questions.forEach((q, i) => {
    const roll = rng.next()
    const wrong = q.options.filter((o) => o.id !== q.answer)
    const pick = roll < accuracy ? q.answer : roll < accuracy + 0.06 ? null : wrong[rng.int(wrong.length)].id
    s = respond(s, q.id, pick, at + (i + 1) * 40_000)
  })
  s = { ...s, integrity: { hidden: rng.next() < 0.15 ? 1 + rng.int(3) : 0, blur: rng.next() < 0.2 ? 1 + rng.int(4) : 0 } }
  b.sittings.push(s)
  const correct = a.questions.filter((q) => {
    const r = s.responses[q.id]
    return r?.kind === "answered" && r.optionId === q.answer
  }).length
  return Math.round((correct / a.questions.length) * 100) >= a.passMark
}

/** A sitting with exactly `correct` right answers (the rest wrong), for predictable sample history. */
function sitScripted(b: Batch, a: Assessment, t: TraineeProfile, attempt: number, at: number, correct: number) {
  let s = startSitting(a, t.id, attempt, at, `sit-${t.id}-${a.id}-${attempt}`)
  a.questions.forEach((q, i) => {
    const pick = i < correct ? q.answer : q.options.find((o) => o.id !== q.answer)!.id
    s = respond(s, q.id, pick, at + (i + 1) * 40_000)
  })
  b.sittings.push(s)
}

function run(b: Batch, t: TraineeProfile, lab: Lab, attempt: number, at: number, outcome: "pass" | "fail") {
  if (lab.validation.type !== "api") return
  const instanceUrl = t.instanceUrl ?? SAMPLE_INSTANCE
  const requestKey = buildRequestKey(t.id, lab.id, lab.validation.mode, attempt)
  const runId = mockValidation.seedFinishedRun({
    instanceUrl,
    username: t.instanceUser,
    request_key: requestKey,
    assignment: lab.validation.assignment,
    mode: lab.validation.mode,
    createdAt: at,
    outcome,
  })
  b.labRuns.push({
    traineeId: t.id,
    labId: lab.id,
    attempt,
    requestKey,
    runId,
    instanceUrl,
    assignment: lab.validation.assignment,
    mode: lab.validation.mode,
    createdAt: at,
  })
}

const FEEDBACK = {
  good: "Clean configuration and clear notes. Well done.",
  ok: "Works as required. Tidy the naming and add a short note on your design choices next time.",
  rework: "Two requirements are not met yet; see the comments on your instance and resubmit.",
}

function review(b: Batch, t: TraineeProfile, lab: Lab, at: number, decision: "pending" | "verified" | "rework", score: number | null) {
  b.reviews.push({
    id: `rv-${t.id}-${lab.id}-${at}`,
    traineeId: t.id,
    labId: lab.id,
    submittedAt: at,
    note: "Ready for review.",
    status: decision,
    score: decision === "pending" ? null : score,
    feedback:
      decision === "pending" ? "" : decision === "rework" ? FEEDBACK.rework : (score ?? 0) >= 80 ? FEEDBACK.good : FEEDBACK.ok,
    reviewedAt: decision === "pending" ? null : at + 20 * HOUR,
    reviewer: decision === "pending" ? null : TRAINERS[0],
  })
}

/* ------------------------------------------------------------- history -- */

interface Persona {
  name: string
  ability: number
  /** Weeks behind the cohort's current week. */
  behind: number
}

function generateHistory(b: Batch, t: TraineeProfile, cohort: Cohort, p: Persona, currentWeek: number, now: number) {
  const rng = createSeededRng(`history:${t.id}`)
  const reached = currentWeek - p.behind
  const doneLessons: string[] = []
  const before = (ms: number) => Math.min(ms, now - 2 * HOUR)

  for (const week of BASE_CURRICULUM.weeks.filter((w) => w.number <= Math.min(reached, 12))) {
    const past = week.number < reached
    const base = weekOpensAt(cohort, week)

    const lessonCount = past ? week.lessons.length : Math.round(week.lessons.length * (0.3 + 0.5 * rng.next()))
    doneLessons.push(...week.lessons.slice(0, lessonCount).map((l) => l.id))

    week.labs.forEach((lab, li) => {
      const at = before(base + (2 + li) * DAY + (9 + rng.int(9)) * HOUR + rng.int(60) * 60_000)
      if (lab.validation.type === "api") {
        if (past) {
          if (rng.next() < p.ability - 0.05) run(b, t, lab, 1, at, "pass")
          else {
            run(b, t, lab, 1, at, "fail")
            run(b, t, lab, 2, before(at + DAY), rng.next() < 0.6 + p.ability * 0.35 ? "pass" : "fail")
          }
        } else if (rng.next() < 0.5) {
          run(b, t, lab, 1, at, rng.next() < p.ability - 0.35 ? "pass" : "fail")
        }
      } else {
        const score = clamp(Math.round(48 + 48 * p.ability + (rng.next() - 0.5) * 14), 40, 99)
        if (past) {
          const lastPast = week.number === reached - 1
          if (lastPast && rng.next() < 0.35) review(b, t, lab, at, "pending", null)
          else if (score < 60) {
            review(b, t, lab, at, "rework", score)
            review(b, t, lab, before(at + 2 * DAY), "verified", Math.min(99, score + 15))
          } else review(b, t, lab, at, "verified", score)
        } else if (rng.next() < 0.3) review(b, t, lab, at, "pending", null)
      }
    })

    const a = week.assessmentId ? ASSESSMENTS.find((x) => x.id === week.assessmentId) : undefined
    if (a && (past || rng.next() < 0.25) && lessonCount === week.lessons.length) {
      const at = before(base + 5 * DAY + (10 + rng.int(6)) * HOUR + rng.int(60) * 60_000)
      const passed = sit(b, a, t, 1, at, p.ability, rng)
      if (!passed && a.maxAttempts > 1 && rng.next() < 0.85) {
        sit(b, a, t, 2, before(at + DAY), Math.min(0.98, p.ability + 0.2), rng)
      }
    }
  }

  b.lessons[t.id] = doneLessons
  const communication = reached >= 2 ? clamp(Math.round(52 + 42 * p.ability + (rng.next() - 0.5) * 12), 40, 98) : null
  const capstoneDelivery = reached > 11 ? clamp(Math.round(50 + 45 * p.ability + (rng.next() - 0.5) * 10), 40, 98) : null
  b.trainerInputs[t.id] = {
    communication,
    capstoneDelivery,
    notes: p.behind >= 2 ? "Falling behind on labs; pairing with a buddy this week." : "",
    updatedAt: now - DAY,
  }
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")

function syntheticProfile(name: string, cohortId: string, index: number, now: number): TraineeProfile {
  return {
    id: `t-${slug(name)}`,
    name,
    email: `${slug(name).replace("-", ".")}@trainee.example`,
    cohortId,
    instanceUrl: `https://devdemo${cohortId.replace(/\D/g, "")}${String(index + 1).padStart(2, "0")}.service-now.com`,
    instanceUser: "admin",
    joinedAt: now,
    seeded: true,
  }
}

const COHORT_06: Persona[] = [
  { name: "Kavya Sharma", ability: 0.93, behind: 0 },
  { name: "Nikhil Joshi", ability: 0.84, behind: 0 },
  { name: "Farah Khan", ability: 0.88, behind: 0 },
  { name: "Siddharth Rao", ability: 0.79, behind: 0 },
  { name: "Ishita Bose", ability: 0.9, behind: 0 },
  { name: "Manoj Patil", ability: 0.58, behind: 0 },
  { name: "Lakshmi Narayan", ability: 0.86, behind: 0 },
  { name: "Tarun Mehta", ability: 0.75, behind: 0 },
]

const COHORT_07: Persona[] = [
  { name: "Aditi Rao", ability: 0.92, behind: 0 },
  { name: "Rahul Verma", ability: 0.78, behind: 0 },
  { name: "Sneha Iyer", ability: 0.85, behind: 0 },
  { name: "Karthik Nair", ability: 0.62, behind: 1 },
  { name: "Priya Menon", ability: 0.88, behind: 0 },
  { name: "Arjun Das", ability: 0.55, behind: 2 },
  { name: "Meera Pillai", ability: 0.81, behind: 0 },
  { name: "Vikram Singh", ability: 0.7, behind: 1 },
  { name: "Ananya Gupta", ability: 0.95, behind: 0 },
  { name: "Rohan Kulkarni", ability: 0.66, behind: 0 },
  { name: "Divya Reddy", ability: 0.74, behind: 1 },
]

export const CURRENT_COHORT_ID = "sn-07"

/** Seed the demo cohorts once per seed version. */
export function ensureSeeded(now: number): void {
  const meta = read<{ seedVersion?: number }>(KEYS.meta, {})
  if (meta.seedVersion === SEED_VERSION && read<Cohort[]>(KEYS.cohorts, []).length) return

  const midnight = (ms: number) => Date.parse(`${isoDate(ms)}T00:00:00`)
  const cohorts: Cohort[] = [
    {
      id: "sn-06",
      name: "ServiceNow Cohort 06",
      startDate: isoDate(midnight(now) - (12 * 7 + 9) * DAY),
      client: CLIENT_ORG,
      location: "Hyderabad",
      trainers: TRAINERS,
    },
    {
      id: CURRENT_COHORT_ID,
      name: "ServiceNow Cohort 07",
      startDate: isoDate(midnight(now) - (3 * 7 + 2) * DAY),
      client: CLIENT_ORG,
      location: "Bangalore",
      trainers: TRAINERS,
    },
  ]
  write(KEYS.cohorts, cohorts)

  const b = emptyBatch()
  const plan: [Cohort, Persona[], number][] = [
    [cohorts[0], COHORT_06, 13],
    [cohorts[1], COHORT_07, 4],
  ]
  for (const [cohort, personas, currentWeek] of plan) {
    personas.forEach((p, i) => {
      const t = syntheticProfile(p.name, cohort.id, i, now)
      b.trainees.push(t)
      generateHistory(b, t, cohort, p, currentWeek, now)
    })
  }
  flush(b, false)
  write(KEYS.meta, { seedVersion: SEED_VERSION })
}

/**
 * A newly signed-in trainee's sample history: weeks 1–2 complete, week 3
 * under way with one failed catalog validation to learn from.
 */
export function seedSampleHistory(t: TraineeProfile, now: number): void {
  const cohort = read<Cohort[]>(KEYS.cohorts, []).find((c) => c.id === t.cohortId)
  if (!cohort) return
  const b = emptyBatch()
  const [w1, w2, w3] = BASE_CURRICULUM.weeks
  const at = (week: typeof w1, days: number) => Math.min(weekOpensAt(cohort, week) + days * DAY + 10 * HOUR + 23 * 60_000, now - 2 * HOUR)
  const lab = (id: string) => BASE_CURRICULUM.weeks.flatMap((w) => w.labs).find((l) => l.id === id)!
  const sample = { ...t, instanceUrl: null }

  b.lessons[t.id] = [...w1.lessons, ...w2.lessons, ...w3.lessons.slice(0, 2)].map((l) => l.id)

  run(b, sample, lab("lab-w01-incident"), 1, at(w1, 2), "fail")
  run(b, sample, lab("lab-w01-incident"), 2, at(w1, 3), "pass")
  review(b, t, lab("lab-w02-config"), at(w2, 3), "verified", 82)
  run(b, sample, lab("lab-w03-catalog"), 1, at(w3, 2), "fail")

  const a1 = ASSESSMENTS.find((a) => a.id === w1.assessmentId)!
  const a2 = ASSESSMENTS.find((a) => a.id === w2.assessmentId)!
  sitScripted(b, a1, t, 1, at(w1, 5), a1.questions.length - 1)
  sitScripted(b, a2, t, 1, at(w2, 5), a2.questions.length)

  b.trainerInputs[t.id] = { communication: 76, capstoneDelivery: null, notes: "", updatedAt: now - DAY }
  flush(b, true)
}
