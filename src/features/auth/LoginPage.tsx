import * as React from "react"
import { useNavigate } from "react-router-dom"
import {
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  GraduationCap,
  LayoutDashboard,
  ShieldCheck,
  Users,
  Video,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { BrandLockup, HyreoLogo, Logo } from "@/components/Logo"
import { Eyebrow } from "@/components/Eyebrow"
import { useAppearance } from "@/hooks/use-appearance"
import { cn } from "@/lib/utils"
import type { Role } from "@/domain/records"
import { getProgram, getSession, getTrainee, liveConnection, setSession, upsertTrainee } from "@/lib/workbench"
import {
  ADMIN_NAME,
  CLIENT_ORG,
  CURRENT_COHORT_ID,
  NEW_JOINER,
  STARTING_COHORT_ID,
  TRAINERS,
  keepStartingCohortCurrent,
  sampleInstanceFor,
  seedSampleHistory,
} from "@/lib/seed"
import { homeFor } from "@/app/homeFor"

// The client view (/client) still exists; it is hidden from sign-in for now.
const ROLES: { id: Role; label: string; icon: typeof Users; blurb: string }[] = [
  { id: "trainee", label: "Trainee", icon: GraduationCap, blurb: "Daily plan, labs and assessments." },
  { id: "trainer", label: "Trainer", icon: Users, blurb: "Cohort progress, sessions and reviews." },
  { id: "admin", label: "Admin", icon: LayoutDashboard, blurb: "Candidates, cohorts and settings." },
]

const HIGHLIGHTS = [
  { icon: CalendarDays, label: "12-week ServiceNow program" },
  { icon: BadgeCheck, label: "Validated labs and daily exercises" },
  { icon: Video, label: "Live sessions every afternoon" },
]

/** The two demo trainees: a new joiner on week 1, day 3 (ITSM), or one mid-program; each has their work up to yesterday done. */
type Start = "new" | "sample"
const STARTS: { id: Start; label: string; hint: string; name: string; email: string }[] = [
  { id: "new", label: "New joiner", hint: "Week 1, day 3 · ITSM", ...NEW_JOINER },
  { id: "sample", label: "Mid-program", hint: "Week 4, sample progress", name: "Riya Sen", email: "riya.sen@trainee.example" },
]

const DEFAULTS: Record<Role, { name: string; email: string }> = {
  trainee: NEW_JOINER,
  trainer: { name: TRAINERS[0], email: "neha.kapoor@hyreo.example" },
  admin: { name: ADMIN_NAME, email: "sana.qureshi@hyreo.example" },
  client: { name: "Jordan Blake", email: "jordan.blake@northwind.example" },
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")

export function LoginPage() {
  const navigate = useNavigate()
  useAppearance()
  const PROGRAM = getProgram()
  const [role, setRole] = React.useState<Role>("trainee")
  const [name, setName] = React.useState(DEFAULTS.trainee.name)
  const [email, setEmail] = React.useState(DEFAULTS.trainee.email)
  const [start, setStart] = React.useState<Start>("new")

  React.useEffect(() => {
    const s = getSession()
    if (s) navigate(homeFor(s.role), { replace: true })
  }, [navigate])

  const pickRole = (r: Role) => {
    setRole(r)
    const who = r === "trainee" ? STARTS.find((x) => x.id === start)! : DEFAULTS[r]
    setName(who.name)
    setEmail(who.email)
  }

  const pickStart = (id: Start) => {
    const who = STARTS.find((x) => x.id === id)!
    setStart(id)
    setName(who.name)
    setEmail(who.email)
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const now = Date.now()
    const who = role === "trainee" ? STARTS.find((x) => x.id === start)! : DEFAULTS[role]
    const cleanName = name.trim() || who.name
    const cleanEmail = email.trim() || who.email
    if (role === "trainee") {
      const id = `t-u-${slug(cleanEmail)}`.slice(0, 40)
      const joiner = start === "new"
      // Cohort 08 is on week 1, day 3 today; if the page was opened yesterday, move it now.
      keepStartingCohortCurrent(now)
      if (!getTrainee(id)) {
        const profile = {
          id,
          name: cleanName,
          email: cleanEmail,
          cohortId: joiner ? STARTING_COHORT_ID : CURRENT_COHORT_ID,
          // A demo instance is registered (a new joiner did it on day 1), so today's
          // exercises validate straight away. Where live validation is set up, a new
          // joiner's is the connected instance: week 1's labs are done and graded
          // there, as the ServiceNow user named after their email (aryan.malhotra).
          instanceUrl: (joiner ? liveConnection()?.instanceUrl : undefined) ?? sampleInstanceFor({ email: cleanEmail }),
          instanceUser: cleanEmail.split("@")[0].toLowerCase(),
          joinedAt: now,
          seeded: false,
        }
        upsertTrainee(profile)
        // Their work up to yesterday: days 1 and 2 for a new joiner, weeks 1 to 3 and more mid-program.
        seedSampleHistory(profile, now)
      }
      setSession({ role, userId: id, name: cleanName, email: cleanEmail })
    } else {
      setSession({
        role,
        userId: `${role}-${slug(cleanEmail)}`,
        name: cleanName,
        email: cleanEmail,
        org: role === "client" ? CLIENT_ORG : "Hyreo",
      })
    }
    navigate(homeFor(role), { replace: true })
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-primary p-10 text-primary-foreground lg:flex">
        <div aria-hidden className="absolute -top-24 -right-24 size-96 rounded-full bg-primary-foreground/10 blur-3xl" />
        {/* Set like the brand lockup: Hyreo, a rule, then the TalentForge mark and name. */}
        <div className="flex items-center gap-3.5">
          <HyreoLogo className="h-7" />
          <span aria-hidden className="h-8 w-px bg-primary-foreground/35" />
          <span className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-lg bg-primary-foreground p-0.5">
              <Logo />
            </span>
            <span className="text-lg font-semibold tracking-tight">TalentForge</span>
          </span>
        </div>

        <div className="relative max-w-xl space-y-6">
          <div className="space-y-5">
            <Eyebrow className="text-primary-foreground/70">{PROGRAM.tagline}</Eyebrow>
            <h1 className="text-3xl leading-tight font-semibold tracking-tight">
              Plan every day. Prove every skill.
            </h1>
          </div>
          <ul className="grid grid-cols-3 gap-3">
            {HIGHLIGHTS.map((h) => (
              <li key={h.label} className="space-y-2 rounded-lg bg-primary-foreground/10 p-3">
                <h.icon className="size-5 text-primary-foreground/90" />
                <p className="text-sm leading-snug text-primary-foreground/90">{h.label}</p>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative flex items-center gap-2 text-xs text-primary-foreground/70">
          <ShieldCheck className="size-3.5" />
          Demo environment. Data stays in this browser.
        </p>
      </div>

      <div className="flex items-center justify-center p-6">
        <Card className="w-full max-w-md [--card-spacing:--spacing(6)]">
          <CardHeader>
            <BrandLockup className="mb-3 h-9" />
            <Eyebrow>Sign in</Eyebrow>
            <CardTitle className="text-xl font-semibold tracking-tight">Welcome to TalentForge</CardTitle>
            <CardDescription className="text-sm">
              Choose a role to explore. No password needed.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="space-y-4">
              <div role="radiogroup" aria-label="Role" className="grid grid-cols-3 gap-2">
                {ROLES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    role="radio"
                    aria-checked={role === r.id}
                    onClick={() => pickRole(r.id)}
                    className={cn(
                      "flex flex-col items-center gap-1.5 rounded-lg border p-3 text-sm transition-colors",
                      role === r.id ? "border-primary bg-primary/8 font-medium text-primary" : "hover:bg-muted",
                    )}
                  >
                    <r.icon className="size-5" />
                    {r.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">{ROLES.find((r) => r.id === role)?.blurb}</p>

              {role === "trainee" && (
                <div className="space-y-1.5">
                  <Label id="login-start">Demo trainee</Label>
                  <div role="radiogroup" aria-labelledby="login-start" className="grid grid-cols-2 gap-2">
                    {STARTS.map((x) => (
                      <button
                        key={x.id}
                        type="button"
                        role="radio"
                        aria-checked={start === x.id}
                        onClick={() => pickStart(x.id)}
                        className={cn(
                          "rounded-lg border px-3 py-2 text-left transition-colors",
                          start === x.id ? "border-primary bg-primary/8" : "hover:bg-muted",
                        )}
                      >
                        <span className={cn("block text-sm font-medium", start === x.id && "text-primary")}>{x.label}</span>
                        <span className="block text-xs text-muted-foreground">{x.hint}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="login-name">Full name</Label>
                <Input id="login-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="login-email">Email</Label>
                <Input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                />
              </div>
              <Button type="submit" className="w-full">
                Continue
                <ArrowRight className="size-4" />
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
