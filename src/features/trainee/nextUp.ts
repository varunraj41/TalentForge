import type { Scorecard } from "@/lib/workbench"
import { lessonHref } from "@/domain/content"

export interface NextItem {
  kind: "lesson" | "practice" | "lab" | "assessment"
  title: string
  weekNumber: number
  to: string
}

/** The first thing a trainee can act on, in week order: lessons, daily practice, labs, then the assessment. */
export function nextUp(sc: Scorecard): NextItem | null {
  for (const wp of sc.weeks) {
    if (!wp.open || wp.complete) continue
    const w = wp.week
    const lesson = w.lessons.find((l) => !sc.evidence.lessonsDone.has(l.id))
    if (lesson) return { kind: "lesson", title: lesson.title, weekNumber: w.number, to: lessonHref(w.id, lesson) }
    const practical = w.practicals.find((p) => !sc.evidence.practicalsDone.has(p.id))
    if (practical) return { kind: "practice", title: practical.title, weekNumber: w.number, to: `/weeks/${w.id}?tab=practice` }
    const lab = w.labs.find((l) => {
      const s = sc.evidence.labs[l.id]?.status
      return s !== "passed" && s !== "verified" && s !== "pending_review" && s !== "running"
    })
    if (lab) return { kind: "lab", title: lab.title, weekNumber: w.number, to: `/labs/${lab.id}` }
    if (wp.assessment && !wp.assessment.passed && wp.assessment.attemptsLeft > 0) {
      return {
        kind: "assessment",
        title: wp.assessment.assessment.title,
        weekNumber: w.number,
        to: `/weeks/${w.id}?tab=assessment`,
      }
    }
  }
  return null
}
