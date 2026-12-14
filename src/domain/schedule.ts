/**
 * The training day and week: what a trainee does on each working day, in
 * order and by the hour.
 *
 * The program's timetable gives the shape of a day (learning, hands-on lab,
 * lunch, live session, and on the week's last day the weekly assessment).
 * This module lays a week's content onto it:
 *
 *   lessons      one per day from day 1; a day without one is for revision
 *   exercises    each practical on its declared day
 *   labs         spread over days 2 to 5, one block of days per lab; a week
 *                with a lab for every day (week 1) has one lab a day from day 1
 *   live         the cohort's scheduled sessions for that date, at their own
 *                times (the timetable's live slot when none is scheduled)
 *   assessment   on the days the timetable's assessment block names
 *
 * A cohort may start on any date. Its week N is the seven days from
 * start + 7(N - 1), and "day d" is the d-th working day (Monday to Friday) in
 * them. A cohort that starts on a Monday gets Monday to Friday; one that starts
 * on a Thursday gets Thursday, Friday, Monday, Tuesday, Wednesday.
 *
 * Pure: the week, the cohort, the timetable and the sessions are passed in.
 */
import type { Cohort, LiveSession } from "@/domain/records"
import type { BlockKind, Lab, Lesson, Practical, Timetable, TimetableBlock, Week } from "@/domain/types"

const DAY = 24 * 60 * 60 * 1000
const MINUTE = 60_000

export type PlanItem =
  | { type: "lesson"; lesson: Lesson }
  | { type: "practical"; practical: Practical }
  | { type: "lab"; lab: Lab }
  | { type: "session"; session: LiveSession }
  | { type: "assessment"; assessmentId: string }
  /** A learning block with no new lesson: revise the week and use its additional resources. */
  | { type: "revision" }

export interface PlanBlock {
  kind: BlockKind
  title: string
  startsAt: number
  endsAt: number
  items: PlanItem[]
}

export interface DayPlan {
  weekNumber: number
  /** The working day of the week: 1 is the first (Monday when the cohort starts on a Monday). */
  day: number
  /** Local midnight at the start of the day. */
  date: number
  blocks: PlanBlock[]
}

/** Local midnight of the cohort's week N, day 1. */
export function weekStart(cohort: Cohort, weekNumber: number): number {
  return Date.parse(`${cohort.startDate}T00:00:00`) + (weekNumber - 1) * 7 * DAY
}

/** A local HH:MM on the day that starts at `midnight`. */
export function atTime(midnight: number, hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number)
  const d = new Date(midnight)
  d.setHours(h, m, 0, 0)
  return d.getTime()
}

function midnightOf(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Monday to the timetable's last working weekday (Friday for five working days). */
export function isWorkingDate(midnight: number, workingDays: number): boolean {
  const weekday = new Date(midnight).getDay() // 0 = Sunday
  return workingDays >= 7 || (weekday >= 1 && weekday <= workingDays)
}

/** Local midnight of each working day in the cohort's week N, in order: index 0 is day 1. */
export function weekDates(cohort: Cohort, weekNumber: number, workingDays: number): number[] {
  const out: number[] = []
  const d = new Date(weekStart(cohort, weekNumber))
  d.setHours(0, 0, 0, 0)
  for (let i = 0; i < 7 && out.length < workingDays; i++) {
    if (isWorkingDate(d.getTime(), workingDays)) out.push(d.getTime())
    d.setDate(d.getDate() + 1)
  }
  return out
}

/** The working day a lesson is planned for: one a day from day 1, spread evenly when there are more lessons than days. */
export function lessonDay(index: number, count: number, workingDays: number): number {
  if (count <= workingDays) return index + 1
  return Math.floor((index * workingDays) / count) + 1
}

/**
 * The days a lab is worked on: labs share day 2 onwards in turn, the first lab
 * first. When there are at least as many labs as working days, they start on
 * day 1, one a day.
 */
export function labDays(index: number, count: number, workingDays: number): { from: number; to: number } {
  const first = count >= workingDays ? 1 : Math.min(2, workingDays)
  const span = workingDays - first + 1
  return {
    from: first + Math.floor((index * span) / count),
    to: first - 1 + Math.floor(((index + 1) * span) / count),
  }
}

/** The days a week's lab at `index` is worked on: its own `day` when it has one, otherwise spread with `labDays`. */
export function labSpan(week: Pick<Week, "labs">, index: number, workingDays: number): { from: number; to: number } {
  const day = week.labs[index]?.day
  if (day) {
    const d = Math.min(Math.max(1, Math.round(day)), workingDays)
    return { from: d, to: d }
  }
  return labDays(index, week.labs.length, workingDays)
}

const runsOn = (b: TimetableBlock, day: number) => !b.days || b.days.includes(day)

/** One working day of a week. `sessions` may hold any sessions; only those on this date are used. */
export function planDay(week: Week, day: number, cohort: Cohort, timetable: Timetable, sessions: LiveSession[]): DayPlan {
  const days = timetable.workingDays
  const date = weekDates(cohort, week.number, days)[day - 1] ?? weekStart(cohort, week.number) + (day - 1) * DAY
  const lessons = week.lessons.filter((_, i) => lessonDay(i, week.lessons.length, days) === day)
  const practicals = week.practicals.filter((p) => p.day === day)
  const labs = week.labs.filter((_, i) => {
    const span = labSpan(week, i, days)
    return day >= span.from && day <= span.to
  })
  const today = sessions
    .filter((s) => s.cohortId === cohort.id && midnightOf(s.startsAt) === midnightOf(date))
    .sort((a, b) => a.startsAt - b.startsAt)

  const blocks: PlanBlock[] = []
  for (const t of timetable.blocks.filter((b) => runsOn(b, day))) {
    const startsAt = atTime(date, t.start)
    const at = { kind: t.kind, title: t.title, startsAt, endsAt: startsAt + t.minutes * MINUTE }
    switch (t.kind) {
      case "learning":
        blocks.push({ ...at, items: lessons.length ? lessons.map((lesson) => ({ type: "lesson", lesson })) : [{ type: "revision" }] })
        break
      case "lab":
        blocks.push({
          ...at,
          items: [...practicals.map((practical) => ({ type: "practical", practical }) as PlanItem), ...labs.map((lab) => ({ type: "lab", lab }) as PlanItem)],
        })
        break
      case "live":
        // Scheduled sessions take their own times; the slot stays when nothing is scheduled.
        if (today.length) {
          for (const session of today) {
            blocks.push({
              kind: "live",
              title: t.title,
              startsAt: session.startsAt,
              endsAt: session.startsAt + session.minutes * MINUTE,
              items: [{ type: "session", session }],
            })
          }
        } else blocks.push({ ...at, items: [] })
        break
      case "assessment":
        if (week.assessmentId) blocks.push({ ...at, items: [{ type: "assessment", assessmentId: week.assessmentId }] })
        break
      case "break":
        blocks.push({ ...at, items: [] })
        break
    }
  }
  blocks.sort((a, b) => a.startsAt - b.startsAt || order(a.kind) - order(b.kind))
  return { weekNumber: week.number, day, date, blocks }
}

const ORDER: BlockKind[] = ["learning", "lab", "break", "live", "assessment"]
const order = (k: BlockKind) => ORDER.indexOf(k)

/** Every working day of a week, day 1 first. */
export function planWeek(week: Week, cohort: Cohort, timetable: Timetable, sessions: LiveSession[]): DayPlan[] {
  return Array.from({ length: timetable.workingDays }, (_, i) => planDay(week, i + 1, cohort, timetable, sessions))
}

export interface TrainingDay {
  weekNumber: number
  /** The working day of the week, 1 first. */
  day: number
  date: number
}

/**
 * Where `now` falls in the cohort's program: the working day it is. On a
 * weekend, or before week 1, it is the next working day instead, marked
 * `upcoming`. Null once the last week has ended.
 */
export function trainingDayAt(cohort: Cohort, totalWeeks: number, timetable: Timetable, now: number): (TrainingDay & { upcoming: boolean }) | null {
  const n = timetable.workingDays
  const start = weekStart(cohort, 1)
  const today = midnightOf(now)
  if (today < start) return { weekNumber: 1, day: 1, date: weekDates(cohort, 1, n)[0] ?? start, upcoming: true }
  const weekNumber = Math.floor(Math.floor((today - start) / DAY + 0.5) / 7) + 1
  if (weekNumber > totalWeeks) return null
  const dates = weekDates(cohort, weekNumber, n)
  const i = dates.indexOf(today)
  if (i >= 0) return { weekNumber, day: i + 1, date: today, upcoming: false }
  // A weekend: the next working day, later this week or at the start of the next.
  const later = dates.findIndex((d) => d > today)
  if (later >= 0) return { weekNumber, day: later + 1, date: dates[later], upcoming: true }
  if (weekNumber + 1 > totalWeeks) return null
  const next = weekDates(cohort, weekNumber + 1, n)
  return { weekNumber: weekNumber + 1, day: 1, date: next[0] ?? weekStart(cohort, weekNumber + 1), upcoming: true }
}

/** Where a block stands against the clock. */
export type BlockTime = "past" | "now" | "later"

export function blockTime(b: Pick<PlanBlock, "startsAt" | "endsAt">, now: number): BlockTime {
  if (now >= b.endsAt) return "past"
  if (now >= b.startsAt) return "now"
  return "later"
}
