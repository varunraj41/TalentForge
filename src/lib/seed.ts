/**
 * Demo data. The Workbench has no backend yet, so a first visit seeds four
 * cohorts for the admin, trainer and client views to show:
 *
 *   Cohort 06: finished all twelve weeks; most associates certified.
 *   Cohort 07: in week 4 of twelve.
 *   Cohort 08: started two working days before the day of the demo, so
 *              everyone is on week 1, day 3 (ITSM), with days 1 and 2 done.
 *              It moves along on every new day (see keepStartingCohortCurrent),
 *              so the demo always opens on that day.
 *   Cohort 09: planned; candidates being screened and allocated.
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
import { respond, respondCode, scoreSitting, startSitting, type ProctorEvent, type ProctorEventKind, type Sitting } from "@/domain/assessment"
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
import { atTime, isWorkingDate, labSpan, lessonDay, trainingDayAt, weekDates } from "@/domain/schedule"
import { checkPractical, type PracticeCheck } from "@/domain/practice"
import { createSeededRng, shuffleSeeded, type SeededRng } from "@/lib/seededRng"
import { KEYS, read, remove, write } from "@/lib/storage"
import { SIM_KEYS_KEY } from "@/domain/validation/mock"
import { mockValidation } from "@/lib/workbench"

export const SEED_VERSION = 11
const DAY = 24 * 60 * 60 * 1000
const HOUR = 60 * 60 * 1000
/** Sample sittings answer one question every 40 seconds. */
const ANSWER_EVERY = 40_000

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
  practiceChecks: PracticeCheck[]
}

function emptyBatch(): Batch {
  return { trainees: [], lessons: {}, practicals: {}, labRuns: [], reviews: [], sittings: [], trainerInputs: {}, storySubmissions: [], practiceChecks: [] }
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
  write(KEYS.practiceChecks, [...prev<PracticeCheck[]>(KEYS.practiceChecks, []), ...b.practiceChecks])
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
    const when = at + (i + 1) * ANSWER_EVERY
    if (isCodeQuestion(q)) {
      s = answerCode(s, q, Math.round(q.tests.length * Math.min(1, accuracy + (rng.next() - 0.4) * 0.3)), when)
      return
    }
    const roll = rng.next()
    const wrong = q.options.filter((o) => o.id !== q.answer)
    const pick = roll < accuracy ? q.answer : roll < accuracy + 0.06 ? null : wrong[rng.int(wrong.length)].id
    s = respond(s, q.id, pick, when)
  })
  // Proctoring draws from its own generator, so which assessments are proctored does not reshuffle the rest of the demo.
  const proctorRng = createSeededRng(`proctor:${s.id}`)
  s = withSampleEvents({
    ...s,
    integrity: {
      hidden: rng.next() < 0.15 ? 1 + rng.int(3) : 0,
      blur: rng.next() < 0.2 ? 1 + rng.int(4) : 0,
      ...(a.proctoring ? { fullscreenExits: proctorRng.next() < 0.2 ? 1 : 0, cameraOff: proctorRng.next() < 0.1 ? 1 : 0 } : {}),
    },
  })
  b.sittings.push(s)
  return scoreSitting(s, a).passed
}

const BACK_FROM: Record<ProctorEventKind, ProctorEventKind> = {
  hidden: "returned",
  blur: "returned",
  fullscreenExit: "fullscreenEnter",
  cameraOff: "cameraOn",
  returned: "returned",
  fullscreenEnter: "fullscreenEnter",
  cameraOn: "cameraOn",
}

/**
 * The proctoring log behind a sample sitting's counts: each lapse at its own
 * point in the sitting, on the question then on screen, put right a few
 * seconds later.
 */
function withSampleEvents(s: Sitting): Sitting {
  const i = s.integrity
  const lapses = [
    ...Array<ProctorEventKind>(i.hidden).fill("hidden"),
    ...Array<ProctorEventKind>(i.blur).fill("blur"),
    ...Array<ProctorEventKind>(i.fullscreenExits ?? 0).fill("fullscreenExit"),
    ...Array<ProctorEventKind>(i.cameraOff ?? 0).fill("cameraOff"),
  ]
  if (!lapses.length || s.finishedAt === null) return s
  const rng = createSeededRng(`events:${s.id}`)
  const slot = (s.finishedAt - s.startedAt) / lapses.length
  const question = (t: number) => Math.min(s.questionIds.length - 1, Math.floor((t - s.startedAt) / ANSWER_EVERY))
  const events: ProctorEvent[] = shuffleSeeded(lapses, rng).flatMap((kind, n) => {
    const at = Math.round(s.startedAt + slot * (n + 0.2 + rng.next() * 0.4))
    const back = at + 2_000 + Math.round(rng.next() * Math.min(20_000, slot * 0.3))
    return [
      { at, kind, question: question(at) },
      { at: back, kind: BACK_FROM[kind], question: question(back) },
    ]
  })
  return { ...s, events }
}

/** A sitting with exactly `correct` right answers (the rest wrong), for predictable sample history. */
function sitScripted(b: Batch, a: Assessment, t: TraineeProfile, attempt: number, at: number, correct: number) {
  let s = startSitting(a, t.id, attempt, at, `sit-${t.id}-${a.id}-${attempt}`)
  a.questions.forEach((q, i) => {
    const when = at + (i + 1) * ANSWER_EVERY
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
      // Each lab draws from its own stream, so adding or moving a lab leaves the rest of the history unchanged.
      const lr = createSeededRng(`history:${t.id}:${lab.id}`)
      const at = before(base + (2 + li) * DAY + (9 + lr.int(9)) * HOUR + lr.int(60) * 60_000)
      if (lab.validation.type === "api") {
        if (past) {
          if (lr.next() < p.ability - 0.05) run(b, t, lab, 1, at, "pass")
          else {
            run(b, t, lab, 1, at, "fail")
            run(b, t, lab, 2, before(at + DAY), lr.next() < 0.6 + p.ability * 0.35 ? "pass" : "fail")
          }
        } else if (lr.next() < 0.5) {
          run(b, t, lab, 1, at, lr.next() < p.ability - 0.35 ? "pass" : "fail")
        }
      } else {
        const score = clamp(Math.round(48 + 48 * p.ability + (lr.next() - 0.5) * 14), 40, 99)
        if (past) {
          const lastPast = week.number === reached - 1
          if (lastPast && lr.next() < 0.35) review(b, t, lab, at, "pending", null)
          else if (score < 60) {
            review(b, t, lab, at, "rework", score)
            review(b, t, lab, before(at + 2 * DAY), "verified", Math.min(99, score + 15))
          } else review(b, t, lab, at, "verified", score)
        } else if (lr.next() < 0.3) review(b, t, lab, at, "pending", null)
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

/** Cohort 08 starts on the day of the demo. Its other trainees are on day 1 with nothing done yet. */
const COHORT_08: Persona[] = [
  { name: "Simran Kaur", ability: 0.86, behind: 0 },
  { name: "Yash Agarwal", ability: 0.74, behind: 0 },
  { name: "Zoya Mirza", ability: 0.9, behind: 0 },
  { name: "Pranav Hegde", ability: 0.68, behind: 0 },
  { name: "Sahil Chopra", ability: 0.8, behind: 0 },
  { name: "Anjali Varma", ability: 0.83, behind: 0 },
  { name: "Dev Malik", ability: 0.71, behind: 0 },
  { name: "Tanya Bhatt", ability: 0.88, behind: 0 },
  { name: "Harsh Vardhan", ability: 0.77, behind: 0 },
]

export const CURRENT_COHORT_ID = "sn-07"
export const STARTING_COHORT_ID = "sn-08"
export const PLANNED_COHORT_ID = "sn-09"

/** The day of week 1 the demo opens on for Cohort 08: day 3, in the middle of ITSM. */
const DEMO_DAY = 3

/**
 * Cohort 08's start date: DEMO_DAY - 1 working days before the day of the
 * demo, so the demo always opens on week 1, day DEMO_DAY. On a weekend the
 * coming working day stands in for the day of the demo.
 */
export function startingCohortStart(now: number): string {
  const working = (ms: number) => isWorkingDate(ms, PROGRAM.timetable.workingDays)
  let d = midnightOf(now)
  while (!working(d)) d = shiftDays(d, 1)
  for (let n = 1; n < DEMO_DAY; ) {
    d = shiftDays(d, -1)
    if (working(d)) n++
  }
  return isoDate(d)
}

/** The new joiner the sign-in page offers. Their profile is made at first sign-in, in Cohort 08. */
export const NEW_JOINER = { name: "Aryan Malhotra", email: "aryan.malhotra@trainee.example" }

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

/** The timetable's live slot: every working day's session starts here and runs this long. */
const LIVE_SLOT = PROGRAM.timetable.blocks.find((b) => b.kind === "live") ?? { start: "14:00", minutes: 120 }

/** A date `n` calendar days after `ms`, at the same local time. */
function shiftDays(ms: number, n: number): number {
  const d = new Date(ms)
  d.setDate(d.getDate() + n)
  return d.getTime()
}

/** Local midnight of the cohort's week N, working day d (1 first). */
function dayOf(cohort: Cohort, weekNumber: number, day: number): number {
  const dates = weekDates(cohort, weekNumber, PROGRAM.timetable.workingDays)
  return dates[day - 1] ?? shiftDays(weekOpensAt(cohort, BASE_CURRICULUM.weeks[weekNumber - 1]), day - 1)
}

/** Local midnight at the start of the day holding `ms`. */
function midnightOf(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Local midnight on the Monday of the week holding `ms`. */
function mondayOf(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}

/**
 * One cohort's live sessions for weeks 1..lastWeek, without attendance: one
 * session every working day in the timetable's live slot. Day 1 opens the
 * week, day 2 is a guided build of the week's lab, day 3 a lab clinic, day 4
 * a communication workshop, day 5 an expert AMA or the weekly review. The
 * capstone sprint runs on its ceremonies.
 */
function sessionPlan(cohort: Cohort, lastWeek: number): LiveSession[] {
  const out: LiveSession[] = []
  const [lead, second] = [cohort.trainers[0] ?? TRAINERS[0], cohort.trainers[1] ?? cohort.trainers[0] ?? TRAINERS[1]]
  const add = (n: number, day: number, kind: LiveSessionKind, title: string, host: string) => {
    const startsAt = atTime(dayOf(cohort, n, day + 1), LIVE_SLOT.start)
    const id = `ls-${cohort.id}-w${n}-${day}-${kind}`
    out.push({ id, cohortId: cohort.id, kind, title, host, weekNumber: n, startsAt, minutes: LIVE_SLOT.minutes, joinUrl: `https://meet.example.com/${id}`, notes: "", attendance: {} })
  }
  for (let n = 1; n <= Math.min(lastWeek, 12); n++) {
    const week = BASE_CURRICULUM.weeks.find((w) => w.number === n)!
    if (n === 11) {
      add(n, 0, "ceremony", "Sprint planning", lead)
      add(n, 1, "class", "Capstone build clinic", second)
      add(n, 2, "ceremony", "Mid-sprint review", second)
    } else if (n === 12) {
      add(n, 0, "class", "Certification briefing", lead)
      add(n, 1, "class", "Revision: scripting and flows", lead)
      add(n, 2, "class", "Revision: configuration and security", second)
    } else {
      add(n, 0, "class", `Week ${n} kickoff: ${week.title}`, lead)
      add(n, 1, "class", `Guided build: ${week.labs[0]?.title ?? week.title}`, lead)
      add(n, 2, "class", `Lab clinic and Q&A`, second)
    }
    add(n, 3, "workshop", WORKSHOPS[n - 1], COACH)
    if (n === 11) add(n, 4, "ceremony", "Sprint review and retrospective", lead)
    else if (AMAS[n]) add(n, 4, "ama", AMAS[n].title, AMAS[n].host)
    else add(n, 4, "class", n === 12 ? "Certification debrief" : `Week ${n} review`, lead)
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
const PIPELINE_09: [string, number | null, CandidateStage][] = [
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
  if (meta.seedVersion === SEED_VERSION && read<Cohort[]>(KEYS.cohorts, []).length) {
    keepStartingCohortCurrent(now)
    return
  }

  // Cohorts 06, 07 and 09 start on a Monday; Cohort 08 is on its day 3 today.
  const monday = mondayOf(now)
  const cohorts: Cohort[] = [
    {
      id: "sn-06",
      name: "ServiceNow Cohort 06",
      startDate: isoDate(shiftDays(monday, -13 * 7)),
      client: CLIENT_ORG,
      location: "Hyderabad",
      trainers: TRAINERS,
      seats: 10,
    },
    {
      id: CURRENT_COHORT_ID,
      name: "ServiceNow Cohort 07",
      startDate: isoDate(shiftDays(monday, -3 * 7)),
      client: CLIENT_ORG,
      location: "Bangalore",
      trainers: TRAINERS,
      seats: 12,
    },
    {
      id: STARTING_COHORT_ID,
      name: "ServiceNow Cohort 08",
      // Whatever the weekday, the demo opens on week 1, day 3.
      startDate: startingCohortStart(now),
      client: CLIENT_ORG,
      location: "Chennai",
      trainers: TRAINERS,
      seats: 10,
    },
    {
      id: PLANNED_COHORT_ID,
      name: "ServiceNow Cohort 09",
      startDate: isoDate(shiftDays(monday, 5 * 7)),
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
    // The whole program is scheduled up front, so every week of the plan carries its live sessions.
    const cohortSessions = sessionPlan(cohort, 12)
    markPastSessions(cohortSessions, people, now)
    sessions.push(...cohortSessions)
    assignments.push(...storyAssignmentsFor(cohort, Math.min(currentWeek, 12)))
  }

  // Cohort 08: profiles and onboarded candidates, their first days' work, the whole program's sessions.
  const starting = cohorts[2]
  const peers = COHORT_08.map((p, i) => ({ t: syntheticProfile(p.name, starting.id, i, now), p }))
  for (const { t, p } of peers) {
    b.trainees.push(t)
    generateHistory(b, t, starting, p, 1, now)
    const applied = Date.parse(`${starting.startDate}T00:00:00`) - 40 * DAY
    candidates.push(candidateFrom(p.name, t.email, createSeededRng(`candidate:${t.id}`), p.ability, "onboarded", starting.id, t.id, applied))
  }
  const startingSessions = sessionPlan(starting, 12)
  markPastSessions(startingSessions, peers, now)
  sessions.push(...startingSessions)
  assignments.push(...storyAssignmentsFor(starting, 1))

  const planned = cohorts[3]
  PIPELINE_09.forEach(([name, ability, stage], i) => {
    const rng = createSeededRng(`candidate:08:${name}`)
    const email = `${slug(name).replace("-", ".")}@candidate.example`
    const at = now - (40 - i) * DAY
    candidates.push(candidateFrom(name, email, rng, ability, stage, stage === "selected" ? planned.id : null, null, at))
  })
  sessions.push(...sessionPlan(planned, 12))

  flush(b, false)
  write(KEYS.candidates, candidates)
  write(KEYS.liveSessions, sessions)
  write(KEYS.storyAssignments, assignments)
  write(KEYS.customStories, [])
  // A trainee signed in before this seed no longer has a profile: sign them out, so they sign in afresh.
  const session = read<{ role?: string; userId?: string } | null>(KEYS.session, null)
  if (session?.role === "trainee" && !b.trainees.some((t) => t.id === session.userId)) write(KEYS.session, null)
  write(KEYS.meta, { seedVersion: SEED_VERSION })
}

/**
 * Cohort 08 is on week 1, day 3 on the day of the demo. On the first visit of
 * a later day it moves along so that day is day 3 again: its live sessions and
 * stories are planned again from the new start, its trainees' work is cleared
 * (lessons, exercises, labs, reviews, assessments, stories, trainer inputs),
 * and their first two days are done again as of the new dates. Profiles stay;
 * a signed-in demo trainee without an instance gets the sample one, which a
 * new joiner registers on day 1.
 */
export function keepStartingCohortCurrent(now: number): void {
  const cohorts = read<Cohort[]>(KEYS.cohorts, [])
  const old = cohorts.find((c) => c.id === STARTING_COHORT_ID)
  const start = startingCohortStart(now)
  if (!old || old.startDate === start) return
  const cohort: Cohort = { ...old, startDate: start }
  const trainees = read<TraineeProfile[]>(KEYS.trainees, []).filter((t) => t.cohortId === cohort.id)
  const ids = new Set(trainees.map((t) => t.id))
  const others = <T extends { traineeId: string }>(key: string) => write(key, read<T[]>(key, []).filter((x) => !ids.has(x.traineeId)))
  const otherEntries = <T,>(key: string) => write(key, Object.fromEntries(Object.entries(read<Record<string, T>>(key, {})).filter(([k]) => !ids.has(k))))

  write(KEYS.cohorts, cohorts.map((c) => (c.id === cohort.id ? cohort : c)))
  otherEntries<string[]>(KEYS.lessons)
  otherEntries<string[]>(KEYS.practicals)
  otherEntries<TrainerInputs>(KEYS.trainerInputs)
  others<LabRunRecord>(KEYS.labRuns)
  others<ReviewRecord>(KEYS.reviews)
  others<Sitting>(KEYS.sittings)
  others<PracticeCheck>(KEYS.practiceChecks)
  others<StorySubmission>(KEYS.storySubmissions)
  // A new attempt 1 must start a new run, not pick up yesterday's: drop their simulated
  // request keys, and give live keys a new install id (as "Reset demo data" does).
  const keys = read<Record<string, unknown>>(SIM_KEYS_KEY, {})
  write(SIM_KEYS_KEY, Object.fromEntries(Object.entries(keys).filter(([k]) => !ids.has(k.split(":")[0]))))
  remove(KEYS.installId)

  const people = trainees.filter((t) => t.seeded).map((t) => ({ t, p: COHORT_08.find((p) => p.name === t.name) ?? { name: t.name, ability: 0.8, behind: 0 } }))
  const sessions = sessionPlan(cohort, 12)
  markPastSessions(sessions, people, now)
  write(KEYS.liveSessions, [...read<LiveSession[]>(KEYS.liveSessions, []).filter((s) => s.cohortId !== cohort.id), ...sessions])
  write(KEYS.storyAssignments, [...read<StoryAssignment[]>(KEYS.storyAssignments, []).filter((a) => a.cohortId !== cohort.id), ...storyAssignmentsFor(cohort, 1)])

  // The days before today, done again: the sample trainees' from their personas, a signed-in demo trainee's in full.
  const b = emptyBatch()
  for (const { t, p } of people) generateHistory(b, t, cohort, p, 1, now)
  flush(b, true)
  const signedIn = trainees.filter((t) => !t.seeded).map((t) => ({ ...t, instanceUrl: t.instanceUrl ?? sampleInstanceFor(t) }))
  write(KEYS.trainees, read<TraineeProfile[]>(KEYS.trainees, []).map((t) => signedIn.find((x) => x.id === t.id) ?? t))
  for (const t of signedIn) seedSampleHistory(t, now)
}

/** The address a demo trainee's developer instance is registered under. */
export function sampleInstanceFor(t: Pick<TraineeProfile, "email">): string {
  return `https://dev-${slug(t.email.split("@")[0]).slice(0, 30)}.service-now.com`
}

const SAMPLE_ANSWER = "Answer recorded with the sample history; in a real cohort the trainee writes their own explanation here."

/**
 * A newly signed-in trainee's sample history, up to yesterday, so today's plan
 * is ready to work through:
 *
 *   earlier weeks   complete: lessons, validated exercises, labs (the week 1
 *                   incident lab and the week 3 catalog lab each failed once
 *                   first, so there are failures to learn from), assessments
 *   this week       the lessons and exercises of the days before today
 *   alongside       one client story accepted and one waiting for review, and
 *                   attendance at the sessions already held
 *
 * On a weekend the coming working day counts as today: the days of its week
 * before it are done, and when it is a new week's day 1, nothing in it is.
 */
export function seedSampleHistory(t: TraineeProfile, now: number): void {
  const cohort = read<Cohort[]>(KEYS.cohorts, []).find((c) => c.id === t.cohortId)
  if (!cohort) return
  const weeks = BASE_CURRICULUM.weeks
  const today = trainingDayAt(cohort, weeks.length, PROGRAM.timetable, now)
  const current = today ? today.weekNumber : weeks.length + 1
  const daysDone = today ? today.day - 1 : 0
  const b = emptyBatch()
  const at = (weekNo: number, day: number, hour: number) =>
    Math.min(atTime(dayOf(cohort, weekNo, day), `${String(hour).padStart(2, "0")}:23`), now - 2 * HOUR)
  const sample = { ...t, instanceUrl: null }
  const instanceUrl = t.instanceUrl ?? sampleInstanceFor(t)

  const lessons: string[] = []
  const practicals: string[] = []
  const exercise = (weekNo: number, p: (typeof weeks)[number]["practicals"][number]) => {
    practicals.push(p.id)
    b.practiceChecks.push(
      checkPractical(p, { traineeId: t.id, attempt: 1, instanceUrl, answer: SAMPLE_ANSWER, at: at(weekNo, p.day, 12), outcome: "pass" }),
    )
  }

  for (const week of weeks.filter((w) => w.number < current)) {
    lessons.push(...week.lessons.map((l) => l.id))
    for (const p of week.practicals) exercise(week.number, p)
    week.labs.forEach((lab, i) => {
      const span = labSpan(week, i, PROGRAM.timetable.workingDays)
      const day = span.to
      if (lab.validation.type === "api") {
        const learnFrom = lab.id === "lab-w01-resolve" || lab.id === "lab-w01-catalog"
        if (learnFrom) run(b, sample, lab, 1, day > span.from ? at(week.number, day - 1, 12) : at(week.number, day, 11), "fail")
        run(b, sample, lab, learnFrom ? 2 : 1, at(week.number, day, 12), "pass")
      } else review(b, t, lab, at(week.number, day, 12), "verified", 78 + ((week.number * 7) % 13))
    })
    const a = week.assessmentId ? ASSESSMENTS.find((x) => x.id === week.assessmentId) : undefined
    if (a) sitScripted(b, a, t, 1, at(week.number, 5, 16), week.number === 1 ? a.questions.length - 1 : a.questions.length)
  }

  const thisWeek = weeks.find((w) => w.number === current)
  if (thisWeek) {
    thisWeek.lessons.forEach((l, i) => {
      if (lessonDay(i, thisWeek.lessons.length, PROGRAM.timetable.workingDays) <= daysDone) lessons.push(l.id)
    })
    for (const p of thisWeek.practicals.filter((x) => x.day <= daysDone)) exercise(current, p)
    // Labs whose days are over (week 1 pins each lab to a day), passed with the sample history.
    thisWeek.labs.forEach((lab, i) => {
      const { to } = labSpan(thisWeek, i, PROGRAM.timetable.workingDays)
      if (to > daysDone) return
      if (lab.validation.type === "api") run(b, sample, lab, 1, at(current, to, 12), "pass")
      else review(b, t, lab, at(current, to, 12), "verified", 80)
    })
  }
  b.lessons[t.id] = lessons
  b.practicals[t.id] = practicals

  const reviewer = cohort.trainers[0] ?? TRAINERS[0]
  const [firstStory, secondStory] = STORIES.filter((s) => s.week <= Math.max(1, current - 1))
  if (firstStory) storySubmission(b, t, firstStory.id, at(firstStory.week, 4, 15), "accepted", 84, reviewer)
  if (secondStory) storySubmission(b, t, secondStory.id, at(Math.max(1, current - 1), 4, 15), "pending", null, reviewer)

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
