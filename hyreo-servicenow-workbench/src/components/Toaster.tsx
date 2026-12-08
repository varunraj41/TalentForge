/**
 * Toasts: short confirmations and warnings (validation started, link saved,
 * lab verified). An empty message is ignored.
 */
import * as React from "react"
import { AlertTriangle, CheckCircle2, Info } from "lucide-react"
import { cn } from "@/lib/utils"

export type ToastTone = "info" | "success" | "warning" | "error"

interface Toast {
  id: number
  message: string
  tone: ToastTone
}

type PushToast = (message: string, tone?: ToastTone) => void

const ToastContext = React.createContext<PushToast>(() => {})

/** Returns the push function itself, so callers read as `toast("...", "error")`. */
export function useToast(): PushToast {
  return React.useContext(ToastContext)
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<Toast[]>([])
  const nextId = React.useRef(1)

  const push = React.useCallback((message: string, tone: ToastTone = "info") => {
    // An empty message is a deliberate no-op.
    if (!message) return
    const id = nextId.current++
    setToasts((t) => [...t, { id, message, tone }])
    window.setTimeout(
      () => setToasts((t) => t.filter((x) => x.id !== id)),
      tone === "error" || tone === "warning" ? 6000 : 3800,
    )
  }, [])

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4"
        role="status"
        aria-live="polite"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cn(
              "pointer-events-auto flex max-w-xl items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm shadow-lg",
              t.tone === "error" && "border-danger/30 bg-danger-soft text-danger",
              t.tone === "warning" &&
                "border-warning/30 bg-warning-soft text-warning",
              t.tone === "success" &&
                "border-success/30 bg-success-soft text-success",
              t.tone === "info" && "bg-card text-foreground",
            )}
          >
            {t.tone === "success" ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
            ) : t.tone === "info" ? (
              <Info className="mt-0.5 size-4 shrink-0 opacity-70" />
            ) : (
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            )}
            <span className="min-w-0">{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
