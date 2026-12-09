import * as React from "react"
import { useNavigate } from "react-router-dom"
import { ArrowRight, Building2, GraduationCap, LayoutDashboard, ShieldCheck, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Logo } from "@/components/Logo"
import { Eyebrow } from "@/components/Eyebrow"
import { useAppearance } from "@/hooks/use-appearance"
import { cn } from "@/lib/utils"
import type { Role } from "@/domain/records"
import { getProgram, getSession, getTrainee, setSession, upsertTrainee } from "@/lib/workbench"
import { ADMIN_NAME, CLIENT_ORG, CURRENT_COHORT_ID, TRAINERS, seedSampleHistory } from "@/lib/seed"
import { homeFor } from "@/app/homeFor"

const ROLES: { id: Role; label: string; icon: typeof Users; blurb: string }[] = [
  { id: "trainee", label: "Trainee", icon: GraduationCap, blurb: "Learn, build on your own instance, take weekly assessments." },
  { id: "trainer", label: "Trainer", icon: Users, blurb: "Track the cohort, run sessions and attendance, review labs and client stories, manage content links." },
  { id: "admin", label: "Admin", icon: LayoutDashboard, blurb: "Run the academy: candidates and screening, cohorts and trainers, program settings." },
  { id: "client", label: "Client", icon: Building2, blurb: "See readiness scorecards for the associates being trained for you." },
]

const DEFAULTS: Record<Role, { name: string; email: string }> = {
  trainee: { name: "Riya Sen", email: "riya.sen@trainee.example" },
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
  const [sample, setSample] = React.useState(true)

  React.useEffect(() => {
    const s = getSession()
    if (s) navigate(homeFor(s.role), { replace: true })
  }, [navigate])

  const pickRole = (r: Role) => {
    setRole(r)
    setName(DEFAULTS[r].name)
    setEmail(DEFAULTS[r].email)
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const now = Date.now()
    const cleanName = name.trim() || DEFAULTS[role].name
    const cleanEmail = email.trim() || DEFAULTS[role].email
    if (role === "trainee") {
      const id = `t-u-${slug(cleanEmail)}`.slice(0, 40)
      if (!getTrainee(id)) {
        const profile = {
          id,
          name: cleanName,
          email: cleanEmail,
          cohortId: CURRENT_COHORT_ID,
          instanceUrl: null,
          instanceUser: "admin",
          joinedAt: now,
          seeded: false,
        }
        upsertTrainee(profile)
        if (sample) seedSampleHistory(profile, now)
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
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg bg-primary-foreground p-0.5">
            <Logo />
          </span>
          <span className="text-lg font-semibold tracking-tight">{PROGRAM.name}</span>
        </div>

        <div className="relative max-w-md space-y-5">
          <Eyebrow className="text-primary-foreground/70">{PROGRAM.tagline}</Eyebrow>
          <h1 className="text-3xl leading-tight font-semibold tracking-tight">
            Learn it, build it on your own instance, and prove it every week.
          </h1>
          <ul className="space-y-2 text-sm leading-relaxed text-primary-foreground/85">
            <li>Twelve weeks of theory, videos and curated links, from ITSM basics to HRSD.</li>
            <li>Labs on your own ServiceNow developer instance, checked by automated validation.</li>
            <li>Weekly assessments, live sessions and client stories, and a scorecard that shows exactly where you stand.</li>
          </ul>
        </div>

        <p className="relative flex items-center gap-2 text-xs text-primary-foreground/70">
          <ShieldCheck className="size-3.5" />
          Demo build: no accounts, data stays in this browser, validation runs are simulated.
        </p>
      </div>

      <div className="flex items-center justify-center p-6">
        <Card className="w-full max-w-md [--card-spacing:--spacing(6)]">
          <CardHeader>
            <Eyebrow>Sign in</Eyebrow>
            <CardTitle className="text-xl font-semibold tracking-tight">Welcome to the Workbench</CardTitle>
            <CardDescription className="text-sm">
              Choose who you are. This demo has no passwords; everything is kept in this browser.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="space-y-4">
              <div role="radiogroup" aria-label="Role" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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
              {role === "trainee" && (
                <label className="flex items-start gap-2.5 text-sm">
                  <Checkbox checked={sample} onCheckedChange={(v) => setSample(v === true)} className="mt-0.5" />
                  <span>
                    Start with sample progress
                    <span className="block text-xs text-muted-foreground">
                      Weeks 1–2 done and week 3 under way, so the dashboard and scorecard have something to show.
                      Applies the first time this email signs in.
                    </span>
                  </span>
                </label>
              )}
              {role === "client" && (
                <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                  Signing in for <span className="font-medium text-foreground">{CLIENT_ORG}</span> (demo client).
                </p>
              )}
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
