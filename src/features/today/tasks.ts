/**
 * A planned day as a flat list of tasks, and how each task is shown: its icon,
 * label and where it opens. Shared by the week page's day row and its
 * full-week board so both read the same.
 */
import { ClipboardCheck, FileText, FlaskConical, Library, PlayCircle, Video, Wrench, type LucideIcon } from "lucide-react"
import { findAssessment, findReading, readingMinutes } from "@/domain/content"
import type { DayPlan, PlanItem } from "@/domain/schedule"
import type { Week } from "@/domain/types"

/** Where on the week page a task opens: a section, and the exercise or video in it. */
export interface TaskTarget {
  tab: "learn" | "practice" | "assessment" | "explore"
  /** A practice exercise to open and scroll to. */
  item?: string
  /** A video to play in place. */
  play?: string
}

export interface TaskView {
  icon: LucideIcon
  /** Classes for the icon's tinted square. */
  tile: string
  title: string
  label: string
  /** One more line of fact: its length, the host, the questions. */
  detail?: string
  /** The action's wording: Watch, Read, Start... */
  verb: string
  /** Another page (a reading, a lab). */
  href?: string
  /** This week's page, opened in place. */
  here?: TaskTarget
}

export interface PlannedTask {
  item: PlanItem
  /** When its block starts. */
  at: number
}

/** The day's tasks in timetable order; breaks hold none. */
export function planTasks(plan: DayPlan): PlannedTask[] {
  return plan.blocks.flatMap((b) => (b.kind === "break" ? [] : b.items.map((item) => ({ item, at: b.startsAt }))))
}

const SKY = "bg-sky-500/10 text-sky-700 dark:text-sky-300"
const EMERALD = "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"

const mins = (m: number | undefined) => (m ? `${m} min` : undefined)

export function taskView(item: PlanItem, week: Week): TaskView {
  switch (item.type) {
    case "lesson": {
      const l = item.lesson
      if (l.kind === "video")
        return { icon: PlayCircle, tile: SKY, title: l.title, label: "Video lesson", detail: mins(l.minutes), verb: "Watch", here: { tab: "learn", play: l.id } }
      const reading = findReading(l.id)
      return {
        icon: FileText,
        tile: SKY,
        title: l.title,
        label: l.kind === "example" ? "Worked example" : "Reading",
        detail: mins(reading ? readingMinutes(reading) : l.minutes),
        verb: "Read",
        href: `/weeks/${week.id}/read/${l.id}`,
      }
    }
    case "practical":
      return {
        icon: Wrench,
        tile: EMERALD,
        title: item.practical.title,
        label: "Practice exercise",
        detail: [mins(item.practical.minutes), "validated on your instance"].filter(Boolean).join(" · "),
        verb: "Start",
        here: { tab: "practice", item: item.practical.id },
      }
    case "lab":
      return {
        icon: FlaskConical,
        tile: EMERALD,
        title: item.lab.title,
        label: "Lab",
        detail: item.lab.validation.type === "api" ? "Automated validation" : "Trainer review",
        verb: "Open lab",
        href: `/labs/${item.lab.id}`,
      }
    case "assessment": {
      const a = findAssessment(item.assessmentId)
      return {
        icon: ClipboardCheck,
        tile: "bg-amber-500/12 text-amber-800 dark:text-amber-300",
        title: a?.title ?? "Weekly assessment",
        label: "Assessment",
        detail: a ? `${a.questions.length} questions · pass mark ${a.passMark}%` : undefined,
        verb: "Go to assessment",
        here: { tab: "assessment" },
      }
    }
    case "revision":
      return {
        icon: Library,
        tile: SKY,
        title: "Revision and additional resources",
        label: "Self-paced",
        detail: "Revise the week and go deeper",
        verb: "Open resources",
        here: { tab: "explore" },
      }
    case "session":
      return {
        icon: Video,
        tile: "bg-violet-500/10 text-violet-700 dark:text-violet-300",
        title: item.session.title,
        label: "Live session",
        detail: item.session.host,
        verb: "Join",
      }
  }
}
