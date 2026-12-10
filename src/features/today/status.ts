/**
 * How far a trainee has got with a planned day: each item, each block, each
 * day. Derived from the scorecard's evidence; nothing here is stored.
 */
import { isLabDone } from "@/domain/scoring"
import { blockTime, type DayPlan, type PlanBlock, type PlanItem } from "@/domain/schedule"
import type { Scorecard } from "@/lib/workbench"

/** Join opens this long before a live session starts. */
export const JOIN_EARLY_MS = 15 * 60_000

/** Done, not done, or nothing to track (revision, an unmarked or future session). */
export function itemDone(item: PlanItem, sc: Scorecard): boolean | null {
  switch (item.type) {
    case "lesson":
      return sc.evidence.lessonsDone.has(item.lesson.id)
    case "practical":
      return sc.evidence.practicalsDone.has(item.practical.id)
    case "lab": {
      const o = sc.evidence.labs[item.lab.id]
      return o ? isLabDone(o) : false
    }
    case "assessment":
      return sc.weeks.some((w) => w.assessment?.assessment.id === item.assessmentId && w.assessment.passed)
    case "session": {
      const mark = item.session.attendance[sc.profile.id]
      return mark === "present" || mark === "late" ? true : mark === "absent" ? false : null
    }
    case "revision":
      return null
  }
}

/** `ended`: over, with nothing to tick off (an unmarked session, a revision block). */
export type BlockStatus = "completed" | "now" | "unfinished" | "ended" | "later" | "free"

export function blockStatus(b: PlanBlock, sc: Scorecard | null, now: number): BlockStatus {
  if (b.kind === "break") return "free"
  const tracked = sc ? b.items.map((i) => itemDone(i, sc)).filter((d): d is boolean => d !== null) : []
  if (tracked.length && tracked.every(Boolean)) return "completed"
  const t = blockTime(b, now)
  if (t === "now") return "now"
  if (t === "past") return tracked.length ? "unfinished" : "ended"
  return "later"
}

export interface DayProgress {
  done: number
  total: number
}

/** The day's trackable work (lessons, exercises, the assessment), done over total. Labs span days, so they are not counted per day. */
export function dayProgress(plan: DayPlan, sc: Scorecard): DayProgress {
  const items = plan.blocks.flatMap((b) => b.items).filter((i) => i.type === "lesson" || i.type === "practical" || i.type === "assessment")
  return { done: items.filter((i) => itemDone(i, sc) === true).length, total: items.length }
}
