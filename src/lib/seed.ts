/**
 * Demo data. The Workbench has no backend yet, so a first visit seeds three
 * cohorts for the admin, trainer and client views to show:
 *
 *   Cohort 06: finished all twelve weeks; most associates certified.
 *   Cohort 07: in week 4 of twelve.
 *   Cohort 08: planned; candidates being screened and allocated.
 *
 * Around them: the academy's trainers, the candidate pipeline (every trainee
 * came through it), live sessions with attendance, daily practicals, and
 * client stories with trainer reviews.
 *
 * Every record is produced through the real engines (simulated validation
 * runs, assessment sittings, trainer reviews), so the scorecards are computed,
 * never hard-coded. All names and instances are synthetic.
 */
import { ASSESSMENTS, BASE_CURRICULUM, PROGRAM, STORIES } from "@/domain/content"
import { respond, respondCode, scoreSitting, startSitting, type Sitting } from "@/domain/assessment"
import type {
  AttendanceMark,
  Candidate,
  CandidateStage,
  Cohort,
  LabRunRecord,
  LiveSession,
  LiveSessionKind,
  ReviewRecord,
  StoryAssignment,
  StorySubmission,
  TraineeProfile,
  Trainer,
  TrainerInputs,
} from "@/domain/records"
import { isCodeQuestion, type Assessment, type Lab, type Question, type ScreeningId } from "@/domain/types"
import { buildRequestKey } from "@/domain/validation/requestKey"
import { weekOpensAt } from "@/domain/scoring"
import { createSeededRng, type SeededRng } from "@/lib/seededRng"
import { KEYS, read, write } from "@/lib/storage"
import { mockValidation } from "@/lib/workbench"

export const SEED_VERSION = 6
const DAY = 24 * 60 * 60 * 1000
const HOUR = 60 * 60 * 1000

export const CLIENT_ORG = "Northwind IT Services"
export const TRAINERS = ["Neha Kapoor", "Imran Sheikh"]
/** The academy's trainer directory. The first two lead the demo cohorts. */
export const TRAINER_DIRECTORY: Trainer[] = [
  { id: "tr-neha-kapoor", name: "Neha Kapoor", email: "neha.kapoor@hyreo.example", specialty: "Scripting, ITSM, Service Portal" },
  { id: "tr-imran-sheikh", name: "Imran Sheikh", email: "imran.sheikh@hyreo.example", specialty: "Platform administration, CMDB, security" },
  { id: "tr-rachel-dsouza", name: "Rachel D'Souza", email: "rachel.dsouza@hyreo.example", specialty: "Communication and Agile coaching" },
  { id: "tr-vivek-anand", name: "Vivek Anand", email: "vivek.anand@hyreo.example", specialty: "ITOM, HRSD" },
]
const COACH = TRAINER_DIRECTORY[2].name
export const ADMIN_NAME = "Sana Qureshi"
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
  practicals: Record<string, string[]>
  labRuns: LabRunRecord[]
  reviews: ReviewRecord[]
  sittings: Sitting[]
  trainerInputs: Record<string, TrainerInputs>
  storySubmissions: StorySubmission[]
}

function emptyBatch(): Batch {
  return { trainees: [], lessons: {}, practicals: {}, labRuns: [], reviews: [], sittings: [], trainerInputs: {}, storySubmissions: [] }
}

function flush(b: Batch, merge: boolean): void {
  const prev = <T,>(key: string, fallback: T): T => (merge ? read<T>(key, fallback) : fallback)
  const ids = new Set(b.trainees.map((t) => t.id))
  write(KEYS.trainees, [...prev<TraineeProfile[]>(KEYS.trainees, []).filter((t) => !ids.has(t.id)), ...b.trainees])
  write(KEYS.lessons, { ...prev(KEYS.lessons, {}), ...b.lessons })
  write(KEYS.practicals, { ...prev(KEYS.practicals, {}), ...b.practicals })
  write(KEYS.storySubmissions, [...prev<StorySubmission[]>(KEYS.storySubmissions, []), ...b.storySubmissions])
  write(KEYS.labRuns, [...prev<LabRunRecord[]>(KEYS.labRuns, []), ...b.labRuns])
  write(KEYS.reviews, [...prev<ReviewRecord[]>(KEYS.reviews, []), ...b.reviews])
  write(KEYS.sittings, [...prev<Sitting[]>(KEYS.sittings, []), ...b.sittings])
  write(KEYS.trainerInputs, { ...prev(KEYS.trainerInputs, {}), ...b.trainerInputs })
}

/* -------------------------------------------------------------- events -- */

/** Demo history keeps no code, only how a coding answer did. */
const SEEDED_CODE = "// Demo history: the answer's code is not kept in the sample data."

function answerCode(s: Sitting, q: Question, passed: number, at: number): Sitting {
  const total = isCodeQuestion(q) ? q.tests.length : 0
  return respondCode(s, q.id, { code: SEEDED_CODE, passed: Math.max(0, Math.min(total, passed)), total }, at)
}

function sit(b: Batch, a: Assessment, t: TraineeProfile, attempt: number, at: number, accuracy: number, rng: SeededRng) {
  let s = startSitting(a, t.id, attempt, at, `sit-${t.id}-${a.id}-${attempt}`)
  a.questions.forEach((q, i) => {
    const when = at + (i + 1) * 40_000
    if (isCodeQuestion(q)) {
      s = answerCode(s, q, Math.round(q.tests.length * Math.min(1, accuracy + (rng.next() - 0.4) * 0.3)), when)
      return
    }
    const roll = rng.next()
    const wrong = q.options.filter((o) => o.id !== q.answer)
    const pick = roll < accuracy ? q.answer : roll < accuracy + 0.06 ? null : wrong[rng.int(wrong.length)].id
    s = respond(s, q.id, pick, when)
  })
  s = {
    ...s,
    integrity: {
      hidden: rng.next() < 0.15 ? 1 + rng.int(3) : 0,
      blur: rng.next() < 0.2 ? 1 + rng.int(4) : 0,
      ...(a.proctoring ? { fullscreenExits: rng.next() < 0.2 ? 1 : 0, cameraOff: rng.next() < 0.1 ? 1 : 0 } : {}),
    },
  }
  b.sittings.push(s)
  return scoreSitting(s, a).passed
}

/** A sitting with exactly `correct` right answers (the rest wrong), for predictable sample history. */
function sitScripted(b: Batch, a: Assessment, t: TraineeProfile, attempt: number, at: number, correct: number) {
  let s = startSitting(a, t.id, attempt, at, `sit-${t.id}-${a.id}-${attempt}`)
  a.questions.forEach((q, i) => {
    const when = at + (i + 1) * 40_000
    if (isCodeQuestion(q)) {
      s = answerCode(s, q, i < correct ? q.tests.length : 0, when)
      return
    }
    const pick = i < correct ? q.answer : q.options.find((o) => o.id !== q.answer)!.id
    s = respond(s, q.id, pick, when)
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
  const donePracticals: string[] = []
  const before = (ms: number) => Math.min(ms, now - 2 * HOUR)

  for (const week of BASE_CURRICULUM.weeks.filter((w) => w.number <= Math.min(reached, 12))) {
    const past = week.number < reached
    const base = weekOpensAt(cohort, week)

    const lessonCount = past ? week.lessons.length : Math.round(week.lessons.length * (0.3 + 0.5 * rng.next()))
    doneLessons.push(...week.lessons.slice(0, lessonCount).map((l) => l.id))
    const practicalCount = past ? week.practicals.length : Math.min(week.practicals.length, 1 + rng.int(3))
    donePracticals.push(...week.practicals.slice(0, practicalCount).map((p) => p.id))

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
  b.practicals[t.id] = donePracticals
  storyWork(b, t, cohort, p, reached, now, rng)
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
export const PLANNED_COHORT_ID = "sn-08"

/* -------------------------------------------------------------- stories -- */

/** Stories handed to a cohort: every library story whose week the cohort has reached, due at the end of that week. */
function storyAssignmentsFor(cohort: Cohort, currentWeek: number): StoryAssignment[] {
  const week = (n: number) => BASE_CURRICULUM.weeks.find((w) => w.number === n)!
  return STORIES.filter((st) => st.week <= Math.min(currentWeek, 12)).map((st) => {
    const opens = weekOpensAt(cohort, week(st.week))
    return {
      id: `sa-${cohort.id}-${st.id}`,
      storyId: st.id,
      cohortId: cohort.id,
      traineeId: null,
      assignedBy: cohort.trainers[0] ?? TRAINERS[0],
      assignedAt: opens + 9 * HOUR,
      dueAt: opens + 6 * DAY + 18 * HOUR,
    }
  })
}

const STORY_FEEDBACK = {
  accepted: "Meets every acceptance criterion and the update set is tidy. The client would sign this off.",
  acceptedOk: "Accepted. It works; next time explain your design choice in the update set description.",
  changes: "Close, but two acceptance criteria are not met yet. See the notes on your instance and resubmit.",
}

function storySubmission(
  b: Batch,
  t: TraineeProfile,
  storyId: string,
  at: number,
  status: "pending" | "accepted" | "changes",
  score: number | null,
  reviewer: string,
) {
  b.storySubmissions.push({
    id: `ss-${t.id}-${storyId}-${at}`,
    traineeId: t.id,
    storyId,
    submittedAt: at,
    updateSet: `${t.name.split(" ")[0]} - ${storyId.replace(/^story-/, "")}`,
    note: status === "pending" ? "Ready for review. Tested as an agent and as the caller." : "Submitted for review.",
    status,
    score: status === "pending" ? null : score,
    feedback:
      status === "pending" ? "" : status === "changes" ? STORY_FEEDBACK.changes : (score ?? 0) >= 80 ? STORY_FEEDBACK.accepted : STORY_FEEDBACK.acceptedOk,
    reviewedAt: status === "pending" ? null : at + 22 * HOUR,
    reviewer: status === "pending" ? null : reviewer,
  })
}

function storyWork(b: Batch, t: TraineeProfile, cohort: Cohort, p: Persona, reached: number, now: number, rng: SeededRng) {
  const reviewer = cohort.trainers[0] ?? TRAINERS[0]
  for (const st of STORIES.filter((x) => x.week <= Math.min(reached, 12))) {
    const week = BASE_CURRICULUM.weeks.find((w) => w.number === st.week)!
    const at = Math.min(weekOpensAt(cohort, week) + (3 + rng.int(3)) * DAY + (10 + rng.int(7)) * HOUR, now - 3 * HOUR)
    const past = st.week < reached
    const score = clamp(Math.round(55 + 40 * p.ability + (rng.next() - 0.5) * 14), 45, 98)
    if (!past) {
      if (rng.next() < 0.4) storySubmission(b, t, st.id, at, "pending", null, reviewer)
      continue
    }
    if (score < 62) {
      storySubmission(b, t, st.id, at, "changes", score, reviewer)
      storySubmission(b, t, st.id, Math.min(at + 2 * DAY, now - 2 * HOUR), "accepted", Math.min(95, score + 14), reviewer)
    } else storySubmission(b, t, st.id, at, "accepted", score, reviewer)
  }
}

/* ------------------------------------------------------- live sessions -- */

const WORKSHOPS = [
  "Writing clear work notes and customer comments",
  "Speaking up in a stand-up",
  "Explaining a technical fix to a non-technical user",
  "Email etiquette with clients",
  "Running a requirements conversation",
  "Giving and receiving review feedback",
  "Demoing your work",
  "Estimating, and pushing back politely",
  "Escalating: when and how",
  "Writing a handover note",
  "Sprint ceremonies in practice",
  "Presenting your work to a client",
]

const AMAS: Record<number, { title: string; host: string }> = {
  2: { title: "Life as a ServiceNow consultant", host: "Arvind Menon, ServiceNow architect (guest)" },
  4: { title: "What clients expect in your first 90 days", host: "Laura Chen, delivery manager (guest)" },
  6: { title: "Upgrades without tears", host: "Tomás Ruiz, platform owner (guest)" },
  8: { title: "The CMDB in the real world", host: "Kiran Bhat, ITOM lead (guest)" },
  10: { title: "From fresher to senior developer", host: "Divya Krishnan, senior developer (guest)" },
}

/** One cohort's live sessions for weeks 1..lastWeek, without attendance. */
function sessionPlan(cohort: Cohort, lastWeek: number): LiveSession[] {
  const out: LiveSession[] = []
  const [lead, second] = [cohort.trainers[0] ?? TRAINERS[0], cohort.trainers[1] ?? cohort.trainers[0] ?? TRAINERS[1]]
  const add = (n: number, day: number, hour: number, kind: LiveSessionKind, title: string, host: string, minutes: number) => {
    const week = BASE_CURRICULUM.weeks.find((w) => w.number === n)!
    const startsAt = weekOpensAt(cohort, week) + day * DAY + hour * HOUR
    const id = `ls-${cohort.id}-w${n}-${day}-${kind}`
    out.push({ id, cohortId: cohort.id, kind, title, host, weekNumber: n, startsAt, minutes, joinUrl: `https://meet.example.com/${id}`, notes: "", attendance: {} })
  }
  for (let n = 1; n <= Math.min(lastWeek, 12); n++) {
    const week = BASE_CURRICULUM.weeks.find((w) => w.number === n)!
    if (n === 11) {
      add(n, 0, 10, "ceremony", "Sprint planning", lead, 60)
      add(n, 2, 10, "ceremony", "Mid-sprint check-in", second, 30)
      add(n, 4, 14, "ceremony", "Sprint review and retrospective", lead, 90)
    } else if (n === 12) {
      add(n, 0, 10, "class", "Certification briefing", lead, 60)
    } else {
      add(n, 0, 10, "class", `Week ${n}: ${week.title}`, lead, 90)
      add(n, 2, 10, "class", `Week ${n} lab clinic`, second, 60)
    }
    add(n, 3, 16, "workshop", WORKSHOPS[n - 1], COACH, 60)
    if (AMAS[n]) add(n, 4, 15, "ama", AMAS[n].title, AMAS[n].host, 45)
  }
  return out
}

function markPastSessions(sessions: LiveSession[], people: { t: TraineeProfile; p: Persona }[], now: number): void {
  for (const s of sessions) {
    if (s.startsAt >= now) continue
    for (const { t, p } of people) {
      const rng = createSeededRng(`attendance:${s.id}:${t.id}`)
      const roll = rng.next()
      const present = 0.78 + 0.18 * p.ability - 0.08 * p.behind
      const mark: AttendanceMark = roll < present ? (rng.next() < 0.1 ? "late" : "present") : roll < present + 0.04 ? "excused" : "absent"
      s.attendance[t.id] = mark
    }
  }
}

/* ----------------------------------------------------------- candidates -- */

const COLLEGES = [
  "Riverside Institute of Technology",
  "Lakeview Engineering College",
  "Northgate University",
  "Hillcrest College of Engineering",
  "Eastfield Institute of Technology",
  "Westbrook University",
]
const SOURCES = ["Campus drive", "Referral", "Job portal", "Hyreo talent pool"]

function candidateFrom(
  name: string,
  email: string,
  rng: SeededRng,
  ability: number | null,
  stage: CandidateStage,
  cohortId: string | null,
  traineeId: string | null,
  at: number,
): Candidate {
  const degree = PROGRAM.intake.degrees[rng.int(PROGRAM.intake.degrees.length)]
  const specialisation =
    degree === "MCA"
      ? "Computer Applications"
      : ["Computer Science", "Information Technology", "Electronics and Communication"][rng.int(3)]
  const score = (bias: number) => (ability === null ? null : clamp(Math.round(40 + 55 * ability + bias + (rng.next() - 0.5) * 16), 25, 98))
  const screening: Record<ScreeningId, number | null> = { aptitude: score(2), javascript: score(-2), communication: score(4) }
  return {
    id: `c-${slug(name)}`,
    name,
    email,
    phone: `+91 9${String(100000000 + rng.int(899999999)).slice(0, 9)}`,
    degree,
    specialisation,
    college: COLLEGES[rng.int(COLLEGES.length)],
    graduationYear: 2025 + rng.int(2),
    source: SOURCES[rng.int(SOURCES.length)],
    screening,
    screenedAt: ability === null ? null : at + 7 * DAY,
    screeningNotes:
      ability === null ? "" : ability > 0.8 ? "Strong problem solving; explains code clearly." : ability > 0.6 ? "Solid basics; communication could be more structured." : "Struggled with the JavaScript exercise.",
    stage,
    cohortId,
    traineeId,
    createdAt: at,
    updatedAt: at + 14 * DAY,
  }
}

/** The planned cohort's pipeline: name, ability (null before screening) and where they are. */
const PIPELINE_08: [string, number | null, CandidateStage][] = [
  ["Aarav Shah", 0.86, "selected"],
  ["Bhavna Rao", 0.8, "selected"],
  ["Chetan Kumar", 0.74, "selected"],
  ["Deepa Nair", 0.9, "selected"],
  ["Eshan Gupta", 0.69, "selected"],
  ["Fatima Sheikh", 0.83, "selected"],
  ["Gaurav Jain", 0.72, "selected"],
  ["Harini Subramanian", 0.88, "selected"],
  ["Irfan Ali", 0.7, "selected"],
  ["Jyoti Patel", 0.78, "screened"],
  ["Kunal Bhatia", 0.81, "screened"],
  ["Lavanya Reddy", 0.5, "screened"],
  ["Mohit Arora", 0.3, "rejected"],
  ["Nandini Iyer", 0.36, "rejected"],
  ["Omkar Deshpande", null, "applied"],
  ["Pooja Saxena", null, "applied"],
  ["Ravi Teja", null, "applied"],
]

/* ---------------------------------------------------------------- seed -- */

/** Seed the demo academy once per seed version. */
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
      seats: 10,
    },
    {
      id: CURRENT_COHORT_ID,
      name: "ServiceNow Cohort 07",
      startDate: isoDate(midnight(now) - (3 * 7 + 2) * DAY),
      client: CLIENT_ORG,
      location: "Bangalore",
      trainers: TRAINERS,
      seats: 12,
    },
    {
      id: PLANNED_COHORT_ID,
      name: "ServiceNow Cohort 08",
      startDate: isoDate(midnight(now) + 5 * 7 * DAY),
      client: CLIENT_ORG,
      location: "Pune",
      trainers: [TRAINERS[0], TRAINER_DIRECTORY[3].name],
      seats: 12,
    },
  ]
  write(KEYS.cohorts, cohorts)
  write(KEYS.trainers, TRAINER_DIRECTORY)
  write(KEYS.program, null)

  const b = emptyBatch()
  const candidates: Candidate[] = []
  const sessions: LiveSession[] = []
  const assignments: StoryAssignment[] = []
  const plan: [Cohort, Persona[], number][] = [
    [cohorts[0], COHORT_06, 13],
    [cohorts[1], COHORT_07, 4],
  ]
  for (const [cohort, personas, currentWeek] of plan) {
    const people: { t: TraineeProfile; p: Persona }[] = []
    personas.forEach((p, i) => {
      const t = syntheticProfile(p.name, cohort.id, i, now)
      b.trainees.push(t)
      people.push({ t, p })
      generateHistory(b, t, cohort, p, currentWeek, now)
      const applied = Date.parse(`${cohort.startDate}T00:00:00`) - 40 * DAY
      candidates.push(candidateFrom(p.name, t.email, createSeededRng(`candidate:${t.id}`), p.ability, "onboarded", cohort.id, t.id, applied))
    })
    const cohortSessions = sessionPlan(cohort, Math.min(currentWeek + 1, 12))
    markPastSessions(cohortSessions, people, now)
    sessions.push(...cohortSessions)
    assignments.push(...storyAssignmentsFor(cohort, Math.min(currentWeek, 12)))
  }

  const planned = cohorts[2]
  PIPELINE_08.forEach(([name, ability, stage], i) => {
    const rng = createSeededRng(`candidate:08:${name}`)
    const email = `${slug(name).replace("-", ".")}@candidate.example`
    const at = now - (40 - i) * DAY
    candidates.push(candidateFrom(name, email, rng, ability, stage, stage === "selected" ? planned.id : null, null, at))
  })
  sessions.push(...sessionPlan(planned, 1))

  flush(b, false)
  write(KEYS.candidates, candidates)
  write(KEYS.liveSessions, sessions)
  write(KEYS.storyAssignments, assignments)
  write(KEYS.customStories, [])
  write(KEYS.meta, { seedVersion: SEED_VERSION })
}

/**
 * A newly signed-in trainee's sample history: weeks 1–2 complete, week 3
 * under way with one failed catalog validation to learn from, a client story
 * accepted and another waiting for review, and attendance at past sessions.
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
  b.practicals[t.id] = [...w1.practicals, ...w2.practicals, ...w3.practicals.slice(0, 2)].map((p) => p.id)

  run(b, sample, lab("lab-w01-incident"), 1, at(w1, 2), "fail")
  run(b, sample, lab("lab-w01-incident"), 2, at(w1, 3), "pass")
  review(b, t, lab("lab-w02-config"), at(w2, 3), "verified", 82)
  run(b, sample, lab("lab-w03-catalog"), 1, at(w3, 2), "fail")

  const a1 = ASSESSMENTS.find((a) => a.id === w1.assessmentId)!
  const a2 = ASSESSMENTS.find((a) => a.id === w2.assessmentId)!
  sitScripted(b, a1, t, 1, at(w1, 5), a1.questions.length - 1)
  sitScripted(b, a2, t, 1, at(w2, 5), a2.questions.length)

  const reviewer = cohort.trainers[0] ?? TRAINERS[0]
  const [firstStory, secondStory] = STORIES.filter((s) => s.week <= 3)
  if (firstStory) storySubmission(b, t, firstStory.id, at(w1, 4), "accepted", 84, reviewer)
  if (secondStory) storySubmission(b, t, secondStory.id, at(w3, 1), "pending", null, reviewer)

  b.trainerInputs[t.id] = { communication: 76, capstoneDelivery: null, notes: "", updatedAt: now - DAY }
  flush(b, true)

  // Attendance at the sessions already held: present at most, late once, absent once.
  const sessions = read<LiveSession[]>(KEYS.liveSessions, [])
  let held = 0
  write(
    KEYS.liveSessions,
    sessions.map((s) => {
      if (s.cohortId !== cohort.id || s.startsAt >= now) return s
      held++
      const mark: AttendanceMark = held === 3 ? "late" : held === 6 ? "absent" : "present"
      return { ...s, attendance: { ...s.attendance, [t.id]: mark } }
    }),
  )
}
