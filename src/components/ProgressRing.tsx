import { cn } from "@/lib/utils"

/**
 * A circular completion arc with its percentage at the centre.
 *
 * Local, not a registry component: the registry's `progress` is a linear bar
 * built on `@radix-ui/react-progress`, whose primitive renders a track and an
 * indicator as block elements. It carries no arc geometry and no centred
 * label, and no other registry component does either. This file lives outside
 * `src/components/ui/` so a later `shadcn add` cannot overwrite it.
 *
 * Two parts of the contract are worth stating because they are easy to lose:
 *
 *   - It shows exactly the figure it is given: rounding happens once, here.
 *   - The percentage is TEXT, not geometry. The arc is `aria-hidden`; what
 *     assistive technology reads is the label and the centred figure, so the
 *     number is never carried by the drawing alone.
 *
 * Colour comes from `currentColor` and a token, never a literal: on the filled
 * hero that resolves to `--primary-foreground`, which is the pairing
 * `src/index.css` measured against `--primary` for every accent and theme.
 */
export function ProgressRing({
  value,
  label,
  size = 72,
  stroke = 6,
  className,
  figureClassName,
}: {
  /** 0-100. Clamped, then rounded once, here. */
  value: number
  /** What the figure measures, for the accessible name. */
  label: string
  size?: number
  stroke?: number
  className?: string
  /** Classes for the centred figure (size, colour). */
  figureClassName?: string
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)))

  // r is inset by half the stroke so the arc's outer edge lands on the box.
  const r = (size - stroke) / 2
  const circumference = 2 * Math.PI * r
  const dash = (pct / 100) * circumference

  return (
    <div
      className={cn("relative shrink-0", className)}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox={`0 0 ${size} ${size}`}
        width={size}
        height={size}
        aria-hidden
        className="-rotate-90"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          className="opacity-25"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference - dash}`}
          className="transition-[stroke-dasharray] duration-500"
        />
      </svg>
      <span className={cn("num absolute inset-0 grid place-items-center text-sm font-semibold", figureClassName)}>
        <span>
          {pct}%
          <span className="sr-only"> {label}</span>
        </span>
      </span>
    </div>
  )
}
