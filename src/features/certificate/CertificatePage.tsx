import { Link, Navigate, useParams } from "react-router-dom"
import { ArrowLeft, Lock, Printer } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Logo } from "@/components/Logo"
import { fmtDate } from "@/lib/format"
import { useNow, useStoreVersion } from "@/hooks/use-store"
import { scoreSitting } from "@/domain/assessment"
import { ASSESSMENTS } from "@/domain/content"
import { getProgram, getSession, scorecardFor } from "@/lib/workbench"
import { homeFor } from "@/app/homeFor"

/** A short, stable reference for a certificate: the same trainee always gets the same one. */
function credentialId(cohortId: string, traineeId: string): string {
  let h = 2166136261
  for (const ch of traineeId) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return `HY-SN-${cohortId.replace(/\W/g, "").toUpperCase()}-${(h >>> 0).toString(36).toUpperCase().padStart(7, "0")}`
}

/**
 * The certificate a trainee earns once every certification gap is closed.
 * Printable (or save as PDF from the print dialog); outside the shell so the
 * page prints on its own.
 */
export function CertificatePage() {
  useStoreVersion()
  const now = useNow(60_000)
  const { traineeId = "" } = useParams()
  const session = getSession()
  if (!session) return <Navigate to="/login" replace />
  const staff = session.role === "trainer" || session.role === "admin"
  if (!staff && !(session.role === "trainee" && session.userId === traineeId)) return <Navigate to={homeFor(session.role)} replace />

  const sc = scorecardFor(traineeId, now)
  const back = staff ? { to: `/trainer/trainees/${traineeId}`, label: "Trainee" } : { to: "/scorecard", label: "My scorecard" }
  const program = getProgram()

  if (!sc || !sc.readiness.certified) {
    return (
      <main className="grid min-h-svh place-items-center bg-muted/40 p-6">
        <div className="w-full max-w-md space-y-3 rounded-xl bg-card p-6 ring-1 ring-foreground/10">
          <h1 className="text-lg font-semibold">Not certified yet</h1>
          <p className="text-sm text-muted-foreground">The certificate is issued once every item below is closed.</p>
          <ul className="space-y-1">
            {(sc?.readiness.gaps ?? ["No scorecard for this trainee"]).map((g) => (
              <li key={g} className="flex items-start gap-2 text-sm">
                <Lock className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                {g}
              </li>
            ))}
          </ul>
          <Button asChild variant="outline" size="sm">
            <Link to={back.to}>
              <ArrowLeft className="size-3.5" /> {back.label}
            </Link>
          </Button>
        </div>
      </main>
    )
  }

  const final = ASSESSMENTS.find((a) => a.id === program.certification.finalAssessmentId)
  const passes = final
    ? sc.evidence.sittings
        .filter((s) => s.assessmentId === final.id && s.finishedAt !== null && scoreSitting(s, final).passed)
        .map((s) => s.finishedAt as number)
    : []
  const issued = passes.length ? Math.min(...passes) : now
  const id = credentialId(sc.cohort.id, sc.profile.id)

  return (
    <main className="min-h-svh bg-muted/40 p-4 md:p-8 print:bg-white print:p-0">
      <div className="mx-auto mb-4 flex max-w-4xl items-center justify-between gap-2 print:hidden">
        <Link to={back.to} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-3.5" /> {back.label}
        </Link>
        <Button size="sm" onClick={() => window.print()}>
          <Printer className="size-3.5" /> Print or save as PDF
        </Button>
      </div>

      <article
        aria-label="Certificate"
        className="relative mx-auto aspect-[1.414] w-full max-w-4xl overflow-hidden rounded-xl bg-card text-card-foreground shadow-sm ring-1 ring-foreground/10 print:rounded-none print:shadow-none print:ring-0"
      >
        <div aria-hidden className="absolute inset-3 rounded-lg border-2 border-primary/30 md:inset-5" />
        <div className="relative flex h-full flex-col items-center justify-between px-8 py-8 text-center md:px-16 md:py-14">
          <div className="flex items-center gap-2">
            <span className="size-8">
              <Logo />
            </span>
            <span className="text-sm font-semibold tracking-wide">{program.name}</span>
          </div>

          <div className="space-y-2 md:space-y-4">
            <p className="text-[11px] tracking-[0.3em] text-muted-foreground uppercase md:text-xs">Certificate of completion</p>
            <h1 className="font-serif text-3xl font-semibold tracking-tight md:text-5xl">{sc.profile.name}</h1>
            <p className="mx-auto max-w-xl text-xs text-muted-foreground md:text-sm">
              completed the {sc.weeks.length}-week ServiceNow developer program with {sc.cohort.name}, passed the final assessment
              and every lab, and met Hyreo's certification standard with a readiness score of{" "}
              <strong className="text-foreground">{sc.readiness.composite}</strong> against a mark of {program.certification.passMark}.
            </p>
          </div>

          <ul className="grid w-full max-w-2xl grid-cols-5 gap-2 text-[10px] md:text-xs">
            {sc.readiness.areas.map((a) => (
              <li key={a.area.id} className="space-y-0.5">
                <div className="num text-base font-semibold md:text-xl">{a.score ?? "—"}</div>
                <div className="leading-tight text-muted-foreground">{a.area.label}</div>
              </li>
            ))}
          </ul>

          <div className="grid w-full max-w-2xl grid-cols-3 items-end gap-4 text-[10px] md:text-xs">
            <div className="text-left">
              <div className="text-muted-foreground">Issued</div>
              <div className="font-medium">{fmtDate(issued)}</div>
            </div>
            <div>
              {sc.cohort.trainers.length > 0 && (
                <>
                  <div className="border-t border-foreground/30 pt-1 font-medium">{sc.cohort.trainers.join(" · ")}</div>
                  <div className="text-muted-foreground">Program {sc.cohort.trainers.length > 1 ? "trainers" : "trainer"}</div>
                </>
              )}
            </div>
            <div className="text-right">
              <div className="text-muted-foreground">Credential</div>
              <div className="num font-medium">{id}</div>
            </div>
          </div>
        </div>
      </article>
    </main>
  )
}
