/**
 * Typed access to the declared content, plus the link overrides a trainer adds
 * from the Content screen. How a link plays in-app lives in `domain/media`.
 *
 * Imports no React and no storage: callers pass overrides in.
 */
import programJson from "@/content/program.json"
import curriculumJson from "@/content/curriculum.json"
import assessmentsJson from "@/content/assessments.json"
import readingsJson from "@/content/readings.json"
import storiesJson from "@/content/stories.json"
import type {
  Assessment,
  Curriculum,
  Lab,
  Lesson,
  Program,
  Reading,
  ReadingBlock,
  Resource,
  Story,
  Week,
} from "@/domain/types"

export const PROGRAM = programJson as Program
export const BASE_CURRICULUM = curriculumJson as Curriculum
export const ASSESSMENTS = (assessmentsJson as { assessments: Assessment[] }).assessments
export const READINGS = (readingsJson as { readings: Reading[] }).readings
/** The Real Story Engine's declared library. Trainers add their own on top (see `lib/workbench`). */
export const STORIES = (storiesJson as { stories: Story[] }).stories

export function findReading(lessonId: string): Reading | undefined {
  return READINGS.find((r) => r.lessonId === lessonId)
}

function blockText(b: ReadingBlock): string {
  switch (b.type) {
    case "p":
      return b.text
    case "list":
      return b.items.join(" ")
    case "code":
      return b.code
    case "callout":
      return `${b.title ?? ""} ${b.text}`
    case "table":
      return [...b.headers, ...b.rows.flat()].join(" ")
    case "steps":
      return b.items.map((i) => `${i.title} ${i.text}`).join(" ")
  }
}

/** Minutes to read at about 200 words a minute (code counts as words too, which is fair: it is read slowly). */
export function readingMinutes(r: Reading): number {
  const text = [
    r.intro,
    ...r.sections.flatMap((s) => [s.heading, ...s.blocks.map(blockText)]),
    ...r.keyTerms.map((k) => `${k.term} ${k.definition}`),
    ...r.takeaways,
    ...r.selfCheck.map((q) => `${q.question} ${q.answer}`),
  ].join(" ")
  return Math.max(1, Math.round(text.split(/\s+/).filter(Boolean).length / 200))
}

/** Where a lesson opens: readings and worked examples have their own reader; videos play in the player. */
export function lessonHref(weekId: string, l: Lesson): string {
  return l.kind === "video" ? `/weeks/${weekId}?tab=learn&play=${l.id}` : `/weeks/${weekId}/read/${l.id}`
}

/** A practice exercise, opened in its week's Practice section. */
export function practiceHref(weekId: string, practicalId: string): string {
  return `/weeks/${weekId}?tab=practice&item=${practicalId}`
}

/** What a trainer has changed from the Content screen. Kept apart from the declared files. */
export interface ContentOverrides {
  /** lessonId -> url */
  lessonUrls: Record<string, string>
  /** lessonId -> custom thumbnail url */
  lessonThumbs?: Record<string, string>
  /** weekId -> resources added on top of the declared ones */
  extraResources: Record<string, Resource[]>
}

export const EMPTY_OVERRIDES: ContentOverrides = { lessonUrls: {}, lessonThumbs: {}, extraResources: {} }

export function applyOverrides(base: Curriculum, o: ContentOverrides): Curriculum {
  return {
    weeks: base.weeks.map((w) => ({
      ...w,
      lessons: w.lessons.map((l) => ({
        ...l,
        ...(o.lessonUrls[l.id] !== undefined ? { url: o.lessonUrls[l.id] } : {}),
        ...(o.lessonThumbs?.[l.id] ? { thumbnail: o.lessonThumbs[l.id] } : {}),
      })),
      resources: [...w.resources, ...(o.extraResources[w.id] ?? [])],
    })),
  }
}

export function findWeek(c: Curriculum, weekId: string): Week | undefined {
  return c.weeks.find((w) => w.id === weekId)
}

export function allLabs(c: Curriculum): Lab[] {
  return c.weeks.flatMap((w) => w.labs)
}

export function findLab(c: Curriculum, labId: string): { lab: Lab; week: Week } | undefined {
  for (const week of c.weeks) {
    const lab = week.labs.find((l) => l.id === labId)
    if (lab) return { lab, week }
  }
  return undefined
}

export function findAssessment(id: string): Assessment | undefined {
  return ASSESSMENTS.find((a) => a.id === id)
}

export function weekOfAssessment(c: Curriculum, assessmentId: string): Week | undefined {
  return c.weeks.find((w) => w.assessmentId === assessmentId)
}

export function lessonHasContent(l: Lesson): boolean {
  return l.url.trim().length > 0
}

/** Everything a week's player can show, in order: the lessons, then the further-learning videos. */
export interface WatchItem {
  id: string
  title: string
  url: string
  thumbnail?: string
  minutes?: number
  summary?: string
  lesson?: Lesson
  resource?: Resource
}

export function watchItems(w: Week): WatchItem[] {
  return [
    ...w.lessons.map((l) => ({ id: l.id, title: l.title, url: l.url, thumbnail: l.thumbnail, minutes: l.minutes, summary: l.summary, lesson: l })),
    ...w.resources
      .filter((r) => r.kind === "video")
      .map((r) => ({ id: r.id, title: r.title, url: r.url, thumbnail: r.thumbnail, minutes: r.minutes, resource: r })),
  ]
}

/**
 * Until a video lesson has its own recording, the week's matching recommended
 * video stands in for it: the first video lesson gets the first recommended
 * video, and so on. Never used once the lesson has a link of its own.
 */
export function standInFor(week: Week, lesson: Lesson): Resource | undefined {
  if (lesson.kind !== "video" || lesson.url) return undefined
  const videos = week.resources.filter((r) => r.kind === "video")
  const i = week.lessons.filter((l) => l.kind === "video").findIndex((l) => l.id === lesson.id)
  return videos[i] ?? videos[0]
}

/** A plain http(s) URL, or empty. Anything else is refused at the Content screen. */
export function isAcceptableUrl(raw: string): boolean {
  if (raw.trim() === "") return true
  try {
    const u = new URL(raw.trim())
    return u.protocol === "https:" || u.protocol === "http:"
  } catch {
    return false
  }
}
