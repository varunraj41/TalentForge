import { Link, useLocation } from "react-router-dom"
import {
  BookOpen,
  Building2,
  ClipboardCheck,
  Gauge,
  House,
  Library,
  PanelLeft,
  Users,
  type LucideIcon,
} from "lucide-react"
import { cn } from "@/lib/utils"
import type { Role } from "@/domain/records"

/**
 * The navigation rail. Each role sees only its own destinations;
 * collapsed and expanded render the same elements at different widths.
 */
const NAV: Record<Role, { to: string; label: string; icon: LucideIcon; exact?: boolean }[]> = {
  trainee: [
    { to: "/home", label: "Home", icon: House },
    { to: "/curriculum", label: "Curriculum", icon: BookOpen },
    { to: "/scorecard", label: "My scorecard", icon: Gauge },
  ],
  trainer: [
    { to: "/trainer", label: "Cohorts", icon: Users, exact: true },
    { to: "/trainer/reviews", label: "Lab reviews", icon: ClipboardCheck },
    { to: "/trainer/content", label: "Content links", icon: Library },
    { to: "/curriculum", label: "Curriculum", icon: BookOpen },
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
      {NAV[role].map(({ to, label, icon: Icon, exact }) => {
        const active = exact
          ? path === to || path.startsWith(`${to}/trainees`)
          : path === to || path.startsWith(`${to}/`) || (to === "/curriculum" && path.startsWith("/weeks/")) ||
            (to === "/home" && path.startsWith("/labs/"))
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
