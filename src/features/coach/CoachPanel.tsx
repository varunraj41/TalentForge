import * as React from "react"
import { AlertOctagon, AlertTriangle, Lightbulb, Loader2, Sparkles, Wand2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Panel, PanelTitle } from "@/components/wb"
import { cn } from "@/lib/utils"
import type { CoachReview, CoachSeverity } from "@/domain/coach"
import { coach } from "@/lib/coach"

const SEVERITY: Record<CoachSeverity, { label: string; icon: typeof AlertOctagon; tone: string }> = {
  issue: { label: "Fix", icon: AlertOctagon, tone: "text-danger bg-danger-soft" },
  warning: { label: "Look at", icon: AlertTriangle, tone: "text-warning bg-warning-soft" },
  tip: { label: "Tip", icon: Lightbulb, tone: "text-primary bg-primary/10" },
}

/**
 * Paste a script, get a review: what to fix, what to look at, and tips, each
 * with the line it refers to. Nothing typed here is saved or sent anywhere.
 */
export function CoachPanel({ topic, failing = [] }: { topic?: string; failing?: string[] }) {
  const [code, setCode] = React.useState("")
  const [review, setReview] = React.useState<CoachReview | null>(null)
  const [busy, setBusy] = React.useState(false)

  const run = async () => {
    setBusy(true)
    setReview(await coach.review({ code, topic, failing }))
    setBusy(false)
  }

  return (
    <Panel>
      <PanelTitle hint={coach.label}>
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="size-4 text-primary" /> Code coach
        </span>
      </PanelTitle>
      <p className="mb-2 text-xs text-muted-foreground">
        Paste a business rule, client script or Script Include from your instance. The coach points out common review findings
        with the line and a fix. What you paste is not saved.
      </p>
      {failing.length > 0 && (
        <div className="mb-3 rounded-lg bg-muted/60 p-3 text-xs">
          <p className="mb-1 font-medium">Your last validation still needs:</p>
          <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
            {failing.slice(0, 5).map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      )}
      <textarea
        value={code}
        onChange={(e) => setCode(e.target.value)}
        aria-label="Script to review"
        placeholder={"(function executeRule(current, previous) {\n  ...\n})(current, previous);"}
        spellCheck={false}
        rows={8}
        className="w-full resize-y rounded-lg border bg-background p-3 font-mono text-xs leading-5 outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      />
      <div className="mt-2 flex items-center gap-3">
        <Button size="sm" onClick={run} disabled={busy || !code.trim()}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />} Review my script
        </Button>
        {review && <span className="text-xs text-muted-foreground">{review.summary}</span>}
      </div>
      {review && review.findings.length > 0 && (
        <ul className="mt-3 space-y-2" aria-live="polite">
          {review.findings.map((f, i) => {
            const s = SEVERITY[f.severity]
            return (
              <li key={`${f.rule}-${f.line}-${i}`} className="flex gap-2.5 rounded-lg border p-3">
                <span className={cn("grid size-6 shrink-0 place-items-center rounded-md", s.tone)}>
                  <s.icon className="size-3.5" />
                </span>
                <div className="min-w-0 text-sm">
                  <p className="font-medium">
                    {f.title}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      {s.label}
                      {f.line !== null ? ` · line ${f.line}` : ""}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{f.detail}</p>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}
