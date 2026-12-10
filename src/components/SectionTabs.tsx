/**
 * Tabs that join the pages of one menu destination. The menu stays short;
 * these lead on to the pages behind it (a trainee's Progress holds the
 * scorecard, validation runs and client stories).
 */
import { Link, useLocation } from "react-router-dom"
import { cn } from "@/lib/utils"
import { getSession } from "@/lib/workbench"

interface Tab {
  to: string
  label: string
  /** When the tab is the current one; by default its own path and everything under it. */
  match?: (path: string) => boolean
}

function SectionTabs({ tabs, label }: { tabs: Tab[]; label: string }) {
  const { pathname } = useLocation()
  return (
    // The baseline is an inset shadow, not a border, so the active tab's underline sits on it without overflowing.
    <nav aria-label={label} className="-mt-1 flex gap-1 overflow-x-auto shadow-[inset_0_-1px_0_var(--border)]">
      {tabs.map((t) => {
        const active = t.match ? t.match(pathname) : pathname === t.to || pathname.startsWith(`${t.to}/`)
        return (
          <Link
            key={t.to}
            to={t.to}
            aria-current={active ? "page" : undefined}
            className={cn(
              "border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors",
              active ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </Link>
        )
      })}
    </nav>
  )
}

/** A trainee's Progress: the scorecard and the evidence behind it. */
export function ProgressTabs() {
  return (
    <SectionTabs
      label="Progress"
      tabs={[
        { to: "/scorecard", label: "Scorecard" },
        { to: "/validation", label: "Validation runs" },
        { to: "/stories", label: "Client stories" },
        { to: "/schedule", label: "Attendance" },
      ]}
    />
  )
}

/** A trainer's or admin's view of a cohort. Admins also reach the trainer's working pages here. */
export function CohortTabs() {
  const role = getSession()?.role
  const tabs: Tab[] = [
    { to: "/trainer", label: "Trainees", match: (p) => p === "/trainer" || p.startsWith("/trainer/trainees") },
    { to: "/trainer/validation", label: "Validation runs", match: (p) => p.startsWith("/trainer/validation") || p.startsWith("/validation/") },
  ]
  if (role === "admin") {
    tabs.push(
      { to: "/trainer/sessions", label: "Schedule" },
      { to: "/trainer/reviews", label: "Lab reviews" },
      { to: "/trainer/stories", label: "Client stories" },
    )
  }
  return <SectionTabs label="Cohort" tabs={tabs} />
}

/** Reviews: labs checked by a trainer, and client stories. An admin reaches them from the cohort instead. */
export function ReviewTabs() {
  if (getSession()?.role === "admin") return <CohortTabs />
  return (
    <SectionTabs
      label="Reviews"
      tabs={[
        { to: "/trainer/reviews", label: "Lab reviews" },
        { to: "/trainer/stories", label: "Client stories" },
      ]}
    />
  )
}

/** The schedule: in the trainer's menu, and under the cohort for an admin. */
export function ScheduleTabs() {
  return getSession()?.role === "admin" ? <CohortTabs /> : null
}

/** The academy: cohorts and the trainers who lead them. */
export function AcademyTabs() {
  return (
    <SectionTabs
      label="Academy"
      tabs={[
        { to: "/admin", label: "Cohorts", match: (p) => p === "/admin" || p.startsWith("/admin/cohorts") },
        { to: "/admin/trainers", label: "Trainers" },
      ]}
    />
  )
}

/** The learning plan, and (for staff) the links behind its lessons. */
export function PlanTabs() {
  return (
    <SectionTabs
      label="Learning plan"
      tabs={[
        { to: "/curriculum", label: "Weeks", match: (p) => p === "/curriculum" },
        { to: "/trainer/content", label: "Content links" },
      ]}
    />
  )
}
