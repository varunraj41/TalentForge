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

/** The Validation API's assessment ids (integration guide, "Available assessments"). */
export type Assignment = "catalog" | "incident" | "scripting" | "policy" | "rbac" | "all"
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
}

export interface Week {
  id: string
  number: number
  title: string
  summary: string
  objectives: string[]
  lessons: Lesson[]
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

export interface Question {
  id: string
  text: string
  options: QuestionOption[]
  /** The id of the one correct option. */
  answer: string
  points: number
  /** Shown on the result review, after the sitting. */
  explanation?: string
}

export interface Assessment {
  id: string
  weekId: string
  title: string
  passMark: number
  secondsPerQuestion: number
  maxAttempts: number
  questions: Question[]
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
