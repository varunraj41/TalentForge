import * as React from "react"
import { Link, useLocation } from "react-router-dom"
import {
  BookOpen,
  Building2,
  CalendarCheck,
  CalendarDays,
  ClipboardCheck,
  Gauge,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  SlidersHorizontal,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react"
import { Logo, Wordmark } from "@/components/Logo"
import { cn } from "@/lib/utils"
import type { Role } from "@/domain/records"

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  /** When the item counts as the current page; by default its own path and everything under it. */
  active?: (path: string) => boolean
}

const under = (path: string, to: string) => path === to || path.startsWith(`${to}/`)

const learningPlan = (p: string) => under(p, "/curriculum") || p.startsWith("/weeks/") || p.startsWith("/trainer/content")

/**
 * Kept short on purpose: each role has a handful of destinations, and the
 * screens they lead to link onward (a trainee's labs and stories from Today and
 * the week; a trainer's validation runs from the cohort; stories from reviews).
 */
const NAV: Record<Role, NavItem[]> = {
  admin: [
    { to: "/admin", label: "Academy", icon: LayoutDashboard, active: (p) => p === "/admin" || p.startsWith("/admin/cohorts") || p.startsWith("/admin/trainers") },
    { to: "/admin/candidates", label: "Candidates", icon: UserPlus },
    {
      to: "/trainer",
      label: "Cohort progress",
      icon: Gauge,
      active: (p) => p === "/trainer" || p.startsWith("/trainer/trainees") || p.startsWith("/trainer/validation") || p.startsWith("/validation/") || p.startsWith("/trainer/sessions") || p.startsWith("/trainer/reviews") || p.startsWith("/trainer/stories"),
    },
    { to: "/curriculum", label: "Learning plan", icon: BookOpen, active: learningPlan },
    { to: "/admin/program", label: "Settings", icon: SlidersHorizontal },
  ],
  trainee: [
    { to: "/home", label: "Today", icon: CalendarCheck, active: (p) => p === "/home" },
    { to: "/curriculum", label: "Learning plan", icon: BookOpen, active: (p) => learningPlan(p) || p.startsWith("/labs/") },
    {
      to: "/scorecard",
      label: "Progress",
      icon: Gauge,
      active: (p) => p === "/scorecard" || p.startsWith("/certificate/") || under(p, "/validation") || under(p, "/stories") || p === "/schedule",
    },
  ],
  trainer: [
    {
      to: "/trainer",
      label: "Cohort",
      icon: Users,
      active: (p) => p === "/trainer" || p.startsWith("/trainer/trainees") || p.startsWith("/trainer/validation") || p.startsWith("/validation/"),
    },
    { to: "/trainer/sessions", label: "Schedule", icon: CalendarDays },
    { to: "/trainer/reviews", label: "Reviews", icon: ClipboardCheck, active: (p) => under(p, "/trainer/reviews") || under(p, "/trainer/stories") },
    { to: "/curriculum", label: "Learning plan", icon: BookOpen, active: learningPlan },
  ],
  client: [{ to: "/client", label: "Associates", icon: Building2 }],
}

const SECTION: Record<Role, string> = {
  trainee: "My learning",
  trainer: "Teaching",
  admin: "Administration",
  client: "Hiring",
}

export interface AppRailProps {
  role: Role
  expanded: boolean
  onToggle: () => void
  /** Where the brand at the top leads: the role's home. */
  home: string
  /** Shown above the collapse control when the rail is expanded (the trainee's journey card). */
  footer?: React.ReactNode
}

/**
 * The navigation rail: brand navy, full height, with the TalentForge brand at
 * the top. Each role sees only its own destinations; collapsed and expanded
 * render the same elements at different widths, labels hidden when collapsed.
 */
export function AppRail({ role, expanded, onToggle, home, footer }: AppRailProps) {
  const path = useLocation().pathname
  const whenExpanded = expanded ? "hidden md:block" : "hidden"

  return (
    <nav
      aria-label="Sections"
      data-state={expanded ? "expanded" : "collapsed"}
      className={cn(
        "flex h-full shrink-0 flex-col bg-sidebar text-sidebar-foreground transition-[width] duration-200 ease-linear",
        "w-16",
        expanded && "md:w-64",
      )}
    >
      <Link
        to={home}
        aria-label="TalentForge home"
        className="flex h-16 shrink-0 items-center gap-3 border-b border-sidebar-border px-4 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
      >
        <Logo className="size-8 shrink-0" />
        <Wordmark className={whenExpanded} />
      </Link>

      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3 py-4">
        <div className={cn("px-2.5 pb-2 text-xs font-semibold tracking-wider text-sidebar-foreground/45 uppercase", whenExpanded)}>
          {SECTION[role]}
        </div>
        {NAV[role].map(({ to, label, icon: Icon, active: isActive }) => {
          const active = isActive ? isActive(path) : under(path, to)
          return (
            <Link
              key={to}
              to={to}
              title={label}
              aria-label={label}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex h-10 shrink-0 items-center gap-3 rounded-lg px-2.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
              )}
            >
              {active && <span aria-hidden className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-sidebar-primary" />}
              <Icon
                className={cn(
                  "size-5 shrink-0 transition-colors",
                  active ? "text-sidebar-primary" : "text-sidebar-foreground/55 group-hover:text-sidebar-accent-foreground",
                )}
              />
              <span className={cn("truncate whitespace-nowrap", expanded ? "hidden md:inline" : "hidden")}>{label}</span>
            </Link>
          )
        })}
      </div>

      {footer && <div className={cn("shrink-0 px-3 pb-3", whenExpanded)}>{footer}</div>}

      <div className="hidden shrink-0 border-t border-sidebar-border p-3 md:block">
        <button
          type="button"
          onClick={onToggle}
          title={expanded ? "Collapse sidebar" : "Expand sidebar"}
          aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
          className="flex h-10 w-full items-center gap-3 rounded-lg px-2.5 text-sm text-sidebar-foreground/60 transition-colors outline-none hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
        >
          {expanded ? <PanelLeftClose className="size-5 shrink-0" /> : <PanelLeftOpen className="size-5 shrink-0" />}
          <span className={cn("truncate whitespace-nowrap", expanded ? "inline" : "hidden")}>Collapse</span>
        </button>
      </div>
    </nav>
  )
}
