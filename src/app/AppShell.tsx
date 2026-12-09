/**
 * The signed-in chrome: a full-width bar over a
 * left navigation rail, with the routes rendered into an inset panel that is
 * the scroll container.
 */
import * as React from "react"
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom"
import { ChevronsUpDown, FlaskConical, LogOut, Trash2 } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Logo } from "@/components/Logo"
import { AppRail } from "@/components/AppRail"
import { AppearanceControls } from "@/components/AppearanceControls"
import { useAppearance } from "@/hooks/use-appearance"
import { useSidebarState } from "@/hooks/use-sidebar-state"
import { useStoreVersion } from "@/hooks/use-store"
import { clearData } from "@/lib/storage"
import { getProgram, getSession, signOut } from "@/lib/workbench"
import { homeFor } from "./homeFor"


const ROLE_LABEL = { admin: "Academy admin", trainee: "Trainee", trainer: "Trainer", client: "Client" } as const

export function AppShell() {
  useStoreVersion()
  const PROGRAM = getProgram()
  const location = useLocation()
  const navigate = useNavigate()
  const { theme, accent, setTheme, setAccent } = useAppearance()
  const { expanded, toggleSidebar } = useSidebarState()
  const session = getSession()
  const scrollRef = React.useRef<HTMLElement>(null)
  const [confirmReset, setConfirmReset] = React.useState(false)

  React.useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [location.pathname])

  // Reload rather than navigate: every hook re-reads an empty store, and the
  // back button cannot re-enter the signed-in shell.
  const resetAndReload = () => {
    clearData()
    window.location.replace("/login")
  }

  const initials = (session?.name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("")

  return (
    <div className="flex h-dvh flex-col bg-card">
      <header className="z-40 flex h-14 shrink-0 items-center gap-3 border-b bg-card px-4">
        <Link to={homeFor(session?.role)} className="flex shrink-0 items-center gap-2.5">
          <Logo className="size-7" />
          <span className="font-semibold tracking-tight">{PROGRAM.name}</span>
          <span className="hidden text-sm text-muted-foreground md:inline">{PROGRAM.tagline}</span>
        </Link>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <Badge variant="outline" className="hidden gap-1 sm:inline-flex" title="No backend yet: data stays in this browser and validation runs are simulated">
            <FlaskConical className="size-3" />
            Demo build
          </Badge>
          {session && <Badge variant="secondary">{ROLE_LABEL[session.role]}</Badge>}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="flex items-center gap-2 rounded-full p-1 pr-2 text-left transition-colors hover:bg-muted"
                aria-label="Account"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold">
                  {initials || "?"}
                </span>
                <span className="hidden min-w-0 lg:block">
                  <span className="block truncate text-sm leading-tight font-medium">{session?.name}</span>
                  <span className="block truncate text-xs leading-tight text-muted-foreground">
                    {session?.org ?? session?.email}
                  </span>
                </span>
                <ChevronsUpDown className="hidden size-3.5 shrink-0 text-muted-foreground lg:block" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel>Signed in as {session ? ROLE_LABEL[session.role].toLowerCase() : ""}</DropdownMenuLabel>
              <div className="px-2 pb-1.5">
                <div className="truncate text-sm font-medium">{session?.name}</div>
                <div className="truncate text-xs text-muted-foreground">{session?.email}</div>
              </div>
              <DropdownMenuSeparator />
              <AppearanceControls theme={theme} accent={accent} onThemeChange={setTheme} onAccentChange={setAccent} />
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => {
                  signOut()
                  navigate("/login", { replace: true })
                }}
              >
                <LogOut className="size-3.5 opacity-70" />
                Log out
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setConfirmReset(true)}>
                <Trash2 className="size-3.5" />
                Reset demo data
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Dialog open={confirmReset} onOpenChange={setConfirmReset}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Reset demo data?</DialogTitle>
                <DialogDescription>
                  This clears everything this browser has stored for the Workbench: progress, validation runs,
                  assessments, reviews, scorecards and content links. Theme and layout choices are kept. It cannot be
                  undone.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setConfirmReset(false)}>
                  Cancel
                </Button>
                <Button variant="destructive" onClick={resetAndReload}>
                  Reset everything
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <AppRail role={session?.role ?? "trainee"} expanded={expanded} onToggle={toggleSidebar} />
        <main
          ref={scrollRef}
          className="relative min-h-0 min-w-0 flex-1 overflow-auto rounded-tl-xl border-t border-l bg-muted"
        >
          <Outlet />
        </main>
      </div>
    </div>
  )
}
