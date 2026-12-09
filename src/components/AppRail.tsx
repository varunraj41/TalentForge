import { Link, useLocation } from "react-router-dom"
import {
  BookOpen,
  Building2,
  CalendarDays,
  ClipboardCheck,
  Gauge,
  House,
  LayoutDashboard,
  Library,
  MessagesSquare,
  PanelLeft,
  ShieldCheck,
  SlidersHorizontal,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react"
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

/**
 * The navigation rail. Each role sees only its own destinations;
 * collapsed and expanded render the same elements at different widths.
 */
const NAV: Record<Role, NavItem[]> = {
  admin: [
    { to: "/admin", label: "Academy", icon: LayoutDashboard, active: (p) => p === "/admin" || p.startsWith("/admin/cohorts") },
    { to: "/admin/candidates", label: "Candidates", icon: UserPlus },
    { to: "/admin/trainers", label: "Trainers", icon: Users },
    { to: "/trainer", label: "Cohort progress", icon: Gauge, active: (p) => p === "/trainer" || p.startsWith("/trainer/trainees") },
    { to: "/trainer/validation", label: "Validation", icon: ShieldCheck, active: (p) => under(p, "/trainer/validation") || p.startsWith("/validation/") },
    { to: "/trainer/sessions", label: "Schedule & attendance", icon: CalendarDays },
    { to: "/trainer/content", label: "Content links", icon: Library },
    { to: "/curriculum", label: "Curriculum", icon: BookOpen, active: (p) => under(p, "/curriculum") || p.startsWith("/weeks/") },
    { to: "/admin/program", label: "Program settings", icon: SlidersHorizontal },
  ],
  trainee: [
    { to: "/home", label: "Home", icon: House, active: (p) => p === "/home" || p.startsWith("/labs/") },
    { to: "/curriculum", label: "Curriculum", icon: BookOpen, active: (p) => under(p, "/curriculum") || p.startsWith("/weeks/") },
    { to: "/validation", label: "Validation", icon: ShieldCheck, active: (p) => under(p, "/validation") },
    { to: "/stories", label: "Client stories", icon: MessagesSquare },
    { to: "/schedule", label: "Schedule", icon: CalendarDays },
    { to: "/scorecard", label: "My scorecard", icon: Gauge, active: (p) => p === "/scorecard" || p.startsWith("/certificate/") },
  ],
  trainer: [
    { to: "/trainer", label: "Cohorts", icon: Users, active: (p) => p === "/trainer" || p.startsWith("/trainer/trainees") },
    { to: "/trainer/sessions", label: "Schedule & attendance", icon: CalendarDays },
    { to: "/trainer/reviews", label: "Lab reviews", icon: ClipboardCheck },
    { to: "/trainer/validation", label: "Validation", icon: ShieldCheck, active: (p) => under(p, "/trainer/validation") || p.startsWith("/validation/") },
    { to: "/trainer/stories", label: "Client stories", icon: MessagesSquare },
    { to: "/trainer/content", label: "Content links", icon: Library },
    { to: "/curriculum", label: "Curriculum", icon: BookOpen, active: (p) => under(p, "/curriculum") || p.startsWith("/weeks/") },
  ],
  client: [{ to: "/client", label: "Associates", icon: Building2 }],
}

export interface AppRailProps {
  role: Role
  expanded: boolean
  onToggle: () => void
}

export function AppRail({ role, expanded, onToggle }: AppRailProps) {
  const location = useLocation()
  const path = location.pathname

  return (
    <nav
      aria-label="Sections"
      data-state={expanded ? "expanded" : "collapsed"}
      className={cn(
        "flex shrink-0 flex-col gap-1 border-r bg-card p-2 transition-[width] duration-200 ease-linear",
        "w-14",
        expanded && "md:w-55",
      )}
    >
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
              "flex h-10 shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors",
              active
                ? "bg-primary/12 font-medium text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon className="size-5 shrink-0" />
            <span className={cn("truncate whitespace-nowrap", expanded ? "hidden md:inline" : "hidden")}>{label}</span>
          </Link>
        )
      })}

      <button
        type="button"
        onClick={onToggle}
        title={expanded ? "Collapse sidebar" : "Expand sidebar"}
        aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
        className="mt-auto hidden h-10 shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:flex"
      >
        <PanelLeft className={cn("size-5 shrink-0 transition-transform", expanded && "rotate-180")} />
        <span className={cn("truncate whitespace-nowrap", expanded ? "inline" : "hidden")}>Collapse</span>
      </button>
    </nav>
  )
}
