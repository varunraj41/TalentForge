/**
 * The content model. Everything a trainee reads, watches, builds or answers is
 * declared in `src/content/*.json` against these types -- no week, lesson,
 * lab, question or weight is written into a component.
 */

/** The five areas of the certification framework (deck: "Weighted assessment framework"). */
export type AreaId = "scripting" | "knowledge" | "admin" | "capstone" | "communication"

export interface Area {
  id: AreaId
  label: string
  /** Percentage weight; the five sum to 100. */
  weight: number
  /** One line saying where this area's evidence comes from. */
  evidence: string
}

export interface Program {
  name: string
  tagline: string
  areas: Area[]
  /** How an automated lab's score blends its two dimensions (sum to 100). */
  labScoreWeights: { functional: number; quality: number }
  certification: {
    /** Composite readiness a trainee must reach. The deck states no figure; this is an assumption. */
    passMark: number
    /** The assessment that must be passed to certify (the week 12 final). */
    finalAssessmentId: string
  }
  /** A trainee is "at risk" when this many past weeks are still incomplete. */
  behindWeeksAtRisk: number
  /** Attendance below this percentage is flagged to trainers. Shown, not scored. An assumption. */
  attendanceTarget: number
  /** How candidates are screened and how cohorts are sized. */
  intake: Intake
  /** The shape of a training day: when trainees learn, build, meet and are assessed. */
  timetable: Timetable
}

/** What a block of the training day is for. */
export type BlockKind = "learning" | "lab" | "break" | "live" | "assessment"

export interface TimetableBlock {
  kind: BlockKind
  /** Local start time, HH:MM (24-hour). */
  start: string
  minutes: number
  title: string
  /** The days of the training week it runs on (1 = the week's first working day); every day when left out. */
  days?: number[]
}

export interface Timetable {
  /** Training days per week: Monday to Friday for five, in the order they fall after the cohort's start. */
  workingDays: number
  blocks: TimetableBlock[]
}

export type ScreeningId = "aptitude" | "javascript" | "communication"

export interface Intake {
  /** Degrees the academy recruits from (deck: B.E., B.Tech, MCA). */
  degrees: string[]
  /** The AI-led evaluation's three dimensions and how they weigh (weights sum to 100). */
  screening: { id: ScreeningId; label: string; weight: number }[]
  /** Weighted screening score a candidate needs to be recommended. The deck gives none; an assumption. */
  screeningPassMark: number
  /** Associates per cohort (deck: 10–15). */
  cohortSize: { min: number; max: number }
  /** Candidates recruited on top of a cohort's seats, as a percentage (deck: 15%). */
  recruitmentBufferPercent: number
}

export type LessonKind = "video" | "reading" | "example"

export interface Lesson {
  id: string
  title: string
  kind: LessonKind
  /**
   * Online location, played or shown inside the Workbench (see `domain/media`).
   * A video lesson's link must be playable in-app. Empty until the content team adds it.
   */
  url: string
  /** Optional thumbnail; YouTube and Drive links get one automatically. */
  thumbnail?: string
  minutes?: number
  summary?: string
}

export type ResourceSource =
  | "YouTube"
  | "ServiceNow Docs"
  | "ServiceNow Developer"
  | "ServiceNow Community"
  | "ServiceNow University"
  | "Reddit"
  | "Stack Overflow"
  | "Other"

export interface Resource {
  id: string
  title: string
  /** A video resource must be playable inside the Workbench; articles and forums open in a new tab. */
  url: string
  source: ResourceSource
  kind: "video" | "article" | "forum" | "course"
  /** For videos: the publishing channel, shown under the thumbnail. */
  channel?: string
  /** One sentence on what the trainee will learn there (articles and forums). */
  description?: string
  thumbnail?: string
  minutes?: number
}

/** The Validation API's own assessments (integration guide, "Available assessments"); `all` runs these five. */
export type CoreAssignment = "catalog" | "incident" | "scripting" | "policy" | "rbac"
/**
 * TalentForge's week 1 ITSM labs, installed on the instance by
 * servicenow/deploy-itsm-labs.mjs. Each grades one named candidate's own
 * records, and none is part of `all`.
 */
export type ItsmAssignment = "itsm-log" | "itsm-resolve" | "itsm-problem" | "itsm-change" | "itsm-knowledge"
/**
 * A daily practice exercise the instance grades, installed alongside the ITSM
 * labs: `practice-` and the exercise's id, e.g. practice-w01-p1. Like the
 * labs, it grades one named candidate's own records.
 */
export type PracticeAssignment = `practice-${string}`
export type Assignment = CoreAssignment | ItsmAssignment | PracticeAssignment | "all"
export type RunMode = "full" | "scripts"

export type LabValidation =
  | { type: "api"; assignment: Assignment; mode: RunMode }
  | { type: "trainer" }

export interface Lab {
  id: string
  title: string
  area: Exclude<AreaId, "knowledge" | "communication">
  brief: string
  tasks: string[]
  validation: LabValidation
  estimatedHours?: number
  /** 1–5: the working day it is scheduled on. Without it, a week's labs are spread across its days (`labDays`). */
  day?: number
}

/**
 * A short hands-on exercise for one day of the week, done on the trainee's own
 * instance and validated before it counts.
 */
export interface Practical {
  id: string
  /** 1–5: the working day it belongs to. */
  day: number
  title: string
  task: string
  minutes: number
  /** What validation looks for on the trainee's instance. */
  checks: string[]
  /** A question the trainee answers in writing; validated for a substantive answer. */
  answer?: string
  /**
   * Set when the instance grades `checks` for real (one criterion per check,
   * in order). Without it, or off the connected instance, they are simulated.
   */
  validation?: { assignment: PracticeAssignment }
}

export interface Week {
  id: string
  number: number
  title: string
  summary: string
  objectives: string[]
  lessons: Lesson[]
  /** The daily practicals: one short task per working day. */
  practicals: Practical[]
  resources: Resource[]
  labs: Lab[]
  assessmentId: string | null
}

export interface Curriculum {
  weeks: Week[]
}

export interface QuestionOption {
  id: string
  text: string
}

/** A multiple-choice question. Declarations without a `type` are this kind. */
export interface ChoiceQuestion {
  id: string
  type?: "choice"
  text: string
  options: QuestionOption[]
  /** The id of the one correct option. */
  answer: string
  points: number
  /** Overrides the assessment's per-question allowance. */
  seconds?: number
  /** Shown on the result review, after the sitting. */
  explanation?: string
}

/** One call of the trainee's function and the value it must return. */
export interface CodeTest {
  args: unknown[]
  expected: unknown
}

/**
 * A coding question: the trainee writes one JavaScript function, which runs
 * against declared tests in the browser. Points are awarded in proportion to
 * the tests passed.
 */
export interface CodeQuestion {
  id: string
  type: "code"
  text: string
  /** The function the trainee must define; the tests call it by this name. */
  functionName: string
  /** What the editor starts with. */
  starter: string
  tests: CodeTest[]
  /** How many of the tests are shown as examples before submitting (the rest stay hidden). */
  examples: number
  points: number
  seconds?: number
  explanation?: string
}

export type Question = ChoiceQuestion | CodeQuestion

export function isCodeQuestion(q: Question): q is CodeQuestion {
  return q.type === "code"
}

/** Browser-level supervision for a sitting. Nothing is recorded or sent: the camera view is live only. */
export interface Proctoring {
  /** The trainee's camera must be on, with a live self-view, for the whole sitting. */
  camera: boolean
  /** The sitting runs full screen; leaving full screen is recorded. */
  fullscreen: boolean
}

export interface Assessment {
  id: string
  weekId: string
  title: string
  passMark: number
  /** The default allowance; a question may set its own `seconds`. */
  secondsPerQuestion: number
  maxAttempts: number
  questions: Question[]
  proctoring?: Proctoring
}

/* -------------------------------------------------------------- stories -- */

export type StoryKind = "feature" | "defect" | "enhancement"
export type StoryDifficulty = "starter" | "intermediate" | "advanced"

/**
 * A client-style story (the "Real Story Engine"): a request written the way a
 * customer would raise it, worked on the trainee's own instance and reviewed
 * by a trainer. The library is declared in `src/content/stories.json`;
 * trainers can add their own.
 */
export interface Story {
  id: string
  title: string
  /** The (fictional) customer raising it. */
  client: string
  /** Who at the customer is asking, and their role. */
  requester: string
  kind: StoryKind
  area: Lab["area"]
  /** The earliest week whose material the story needs. */
  week: number
  difficulty: StoryDifficulty
  /** The request, as the customer tells it. */
  narrative: string
  acceptance: string[]
  hints: string[]
  estimatedHours: number
  /** Written by a trainer in the Workbench rather than declared in the library. */
  custom?: boolean
}

/* ------------------------------------------------------------- readings -- */

/**
 * Theory notes for a reading or worked-example lesson, declared as typed
 * blocks in `src/content/readings.json` and rendered by the in-app reader.
 * Text supports two inline marks only: `code` and **bold**. No HTML.
 */
export type ReadingBlock =
  | { type: "p"; text: string }
  | { type: "list"; items: string[]; ordered?: boolean }
  | { type: "code"; language: "javascript" | "text"; code: string; caption?: string }
  | { type: "callout"; tone: "tip" | "note" | "warning"; title?: string; text: string }
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "steps"; items: { title: string; text: string }[] }

export interface ReadingSection {
  id: string
  heading: string
  blocks: ReadingBlock[]
}

export interface Reading {
  lessonId: string
  intro: string
  sections: ReadingSection[]
  keyTerms: { term: string; definition: string }[]
  takeaways: string[]
  selfCheck: { question: string; answer: string }[]
}
