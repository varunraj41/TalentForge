/**
 * A planned day as a flat list of tasks, and how each task is shown: its icon,
 * label and where it opens. Shared by the week page's day row and its
 * full-week board so both read the same.
 */
import { ClipboardCheck, FileText, FlaskConical, Library, PlayCircle, Video, Wrench, type LucideIcon } from "lucide-react"
import { findAssessment } from "@/domain/content"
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

export function taskView(item: PlanItem, week: Week): TaskView {
  switch (item.type) {
    case "lesson":
      return item.lesson.kind === "video"
        ? { icon: PlayCircle, tile: SKY, title: item.lesson.title, label: "Video lesson", verb: "Watch", here: { tab: "learn", play: item.lesson.id } }
        : {
            icon: FileText,
            tile: SKY,
            title: item.lesson.title,
            label: item.lesson.kind === "example" ? "Worked example" : "Reading",
            verb: "Read",
            href: `/weeks/${week.id}/read/${item.lesson.id}`,
          }
    case "practical":
      return { icon: Wrench, tile: EMERALD, title: item.practical.title, label: "Practice exercise", verb: "Start", here: { tab: "practice", item: item.practical.id } }
    case "lab":
      return { icon: FlaskConical, tile: EMERALD, title: item.lab.title, label: "Lab", verb: "Open lab", href: `/labs/${item.lab.id}` }
    case "assessment":
      return {
        icon: ClipboardCheck,
        tile: "bg-amber-500/12 text-amber-800 dark:text-amber-300",
        title: findAssessment(item.assessmentId)?.title ?? "Weekly assessment",
        label: "Assessment",
        verb: "Go to assessment",
        here: { tab: "assessment" },
      }
    case "revision":
      return { icon: Library, tile: SKY, title: "Revision and additional resources", label: "Self-paced", verb: "Open resources", here: { tab: "explore" } }
    case "session":
      return { icon: Video, tile: "bg-violet-500/10 text-violet-700 dark:text-violet-300", title: item.session.title, label: "Live session", verb: "Join" }
  }
}
