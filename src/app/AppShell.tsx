/**
 * The signed-in chrome: the brand-navy navigation rail down the left, and
 * beside it a slim bar (the date and where you are; the account menu) over the
 * page, which is the scroll container.
 */
import * as React from "react"
import { Outlet, useLocation, useNavigate } from "react-router-dom"
import { CalendarDays, ChevronsUpDown, LogOut, Trash2 } from "lucide-react"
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
import { AppRail } from "@/components/AppRail"
import { SidebarJourney } from "@/components/SidebarJourney"
import { AppearanceControls } from "@/components/AppearanceControls"
import { useAppearance } from "@/hooks/use-appearance"
import { useSidebarState } from "@/hooks/use-sidebar-state"
import { useNow, useStoreVersion } from "@/hooks/use-store"
import { clearData } from "@/lib/storage"
import { getCohort, getSession, getTrainee, signOut } from "@/lib/workbench"
import { homeFor } from "./homeFor"


const ROLE_LABEL = { admin: "Academy admin", trainee: "Trainee", trainer: "Trainer", client: "Client" } as const
const WORKSPACE = { admin: "Academy administration", trainee: "", trainer: "Trainer workspace", client: "Hiring client" } as const
const HEADER_DATE = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })

export function AppShell() {
  useStoreVersion()
  const now = useNow(60_000)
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

  const role = session?.role ?? "trainee"
  // Where you are: a trainee's cohort, or the staff workspace.
  const trainee = role === "trainee" && session ? getTrainee(session.userId) : undefined
  const where = trainee ? (getCohort(trainee.cohortId)?.name ?? "") : WORKSPACE[role]

  return (
    <div className="flex h-dvh bg-muted">
      <AppRail
        role={role}
        expanded={expanded}
        onToggle={toggleSidebar}
        home={homeFor(session?.role)}
        footer={role === "trainee" && session ? <SidebarJourney traineeId={session.userId} /> : undefined}
      />
      <div className="flex min-w-0 flex-1 flex-col">
      <header className="z-40 flex h-16 shrink-0 items-center gap-3 border-b bg-card px-4 md:px-6">
        <div className="flex min-w-0 items-center gap-3 text-sm">
          <span className="hidden items-center gap-2 font-medium sm:inline-flex">
            <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary">
              <CalendarDays className="size-4" />
            </span>
            {HEADER_DATE.format(new Date(now))}
          </span>
          {where && (
            <>
              <span aria-hidden className="hidden h-5 w-px bg-border sm:block" />
              <span className="truncate text-muted-foreground">{where}</span>
            </>
          )}
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          {session && <Badge variant="secondary">{ROLE_LABEL[session.role]}</Badge>}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="flex items-center gap-2 rounded-full p-1 pr-2 text-left transition-colors hover:bg-muted"
                aria-label="Account"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-cyan to-brand-blue text-xs font-semibold text-white">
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
                  This clears everything this browser has stored for TalentForge: progress, validation runs,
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

      <main ref={scrollRef} className="relative min-h-0 min-w-0 flex-1 overflow-auto">
        <Outlet />
      </main>
      </div>
    </div>
  )
}
