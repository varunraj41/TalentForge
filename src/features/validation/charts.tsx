/**
 * Validation charts. Colors follow the dataviz method: two categorical series
 * (validated slots 1-2, `--series-1/2` in index.css) for functional and quality,
 * the reserved status inks for check outcomes (always with an icon and a word),
 * one hue for a ranked magnitude. Text stays in text inks; every chart has a
 * hover/focus readout, and each page that shows one also lists the same
 * numbers in a table.
 */
import * as React from "react"
import { CheckCircle2, MinusCircle, XCircle } from "lucide-react"
import { cn } from "@/lib/utils"

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = React.useRef<T>(null)
  const [w, setW] = React.useState(0)
  React.useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

/* ------------------------------------------------------------ score trend -- */

export interface TrendPoint {
  key: string
  /** Shown under the axis and in the readout, e.g. "Run 3". */
  label: string
  detail: string
  functional: number | null
  quality: number | null
}

const SERIES = [
  { key: "functional" as const, name: "Functional", color: "var(--series-1)" },
  { key: "quality" as const, name: "Quality", color: "var(--series-2)" },
]

/** Functional and quality over runs, 0–100, one axis. Gaps where a score was not determined. */
export function ScoreTrend({ points, height = 200, onPick }: { points: TrendPoint[]; height?: number; onPick?: (key: string) => void }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = React.useState<number | null>(null)
  const pad = { top: 12, right: 92, bottom: 26, left: 30 }
  const w = Math.max(0, width - pad.left - pad.right)
  const h = height - pad.top - pad.bottom
  const n = points.length
  const x = (i: number) => pad.left + (n <= 1 ? w / 2 : (i * w) / (n - 1))
  const y = (v: number) => pad.top + h - (v / 100) * h
  const slot = n <= 1 ? w : w / (n - 1)

  const path = (k: "functional" | "quality") => {
    let d = ""
    let pen = false
    points.forEach((p, i) => {
      const v = p[k]
      if (v === null) {
        pen = false
        return
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`
      pen = true
    })
    return d
  }

  // Direct labels at each line's last value, nudged apart when they would collide.
  const ends = SERIES.map((s) => {
    const i = [...points.keys()].reverse().find((j) => points[j][s.key] !== null)
    return i === undefined ? null : { s, i, v: points[i][s.key] as number, ly: y(points[i][s.key] as number) }
  }).filter((e): e is NonNullable<typeof e> => e !== null)
  if (ends.length === 2 && Math.abs(ends[0].ly - ends[1].ly) < 14) {
    const [hi, lo] = ends[0].ly <= ends[1].ly ? [ends[0], ends[1]] : [ends[1], ends[0]]
    const mid = (hi.ly + lo.ly) / 2
    hi.ly = mid - 7
    lo.ly = mid + 7
  }

  const active = hover !== null ? points[hover] : null
  const summary = n
    ? `Scores over ${n} runs. Latest: functional ${points[n - 1].functional ?? "not determined"}, quality ${points[n - 1].quality ?? "not determined"}.`
    : "No finished runs yet."

  return (
    <div className="space-y-2">
      <ul className="flex flex-wrap gap-4 text-xs text-muted-foreground" aria-label="Legend">
        {SERIES.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span aria-hidden className="h-0.5 w-4 rounded-full" style={{ background: s.color }} />
            {s.name} score
          </li>
        ))}
      </ul>
      <div ref={ref} className="relative" style={{ height }}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={summary} className="overflow-visible">
            {[0, 50, 100].map((g) => (
              <g key={g}>
                <line x1={pad.left} x2={pad.left + w} y1={y(g)} y2={y(g)} className="stroke-foreground/10" strokeWidth={1} />
                <text x={pad.left - 6} y={y(g)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[10px]">
                  {g}
                </text>
              </g>
            ))}
            {n > 0 && (
              <>
                <text x={x(0)} y={height - 6} textAnchor={n === 1 ? "middle" : "start"} className="fill-muted-foreground text-[10px]">
                  {points[0].label}
                </text>
                {n > 1 && (
                  <text x={x(n - 1)} y={height - 6} textAnchor="end" className="fill-muted-foreground text-[10px]">
                    {points[n - 1].label}
                  </text>
                )}
              </>
            )}
            {hover !== null && (
              <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={pad.top + h} className="stroke-foreground/30" strokeWidth={1} />
            )}
            {SERIES.map((s) => (
              <g key={s.key}>
                <path d={path(s.key)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                {points.map((p, i) =>
                  p[s.key] === null ? null : (
                    <circle
                      key={p.key}
                      cx={x(i)}
                      cy={y(p[s.key] as number)}
                      r={hover === i || n <= 12 ? 4 : 0}
                      fill={s.color}
                      className="stroke-card"
                      strokeWidth={2}
                    />
                  ),
                )}
              </g>
            ))}
            {ends.map((e) => (
              <text key={e.s.key} x={x(e.i) + 10} y={e.ly} dy="0.32em" className="fill-foreground text-[11px]">
                {e.s.name} <tspan className="num font-semibold">{e.v}</tspan>
              </text>
            ))}
            {points.map((p, i) => (
              <rect
                key={p.key}
                x={x(i) - slot / 2}
                y={pad.top}
                width={Math.max(slot, 12)}
                height={h}
                fill="transparent"
                tabIndex={0}
                role="button"
                aria-label={`${p.label}: functional ${p.functional ?? "not determined"}, quality ${p.quality ?? "not determined"}. ${p.detail}`}
                className={cn("outline-none", onPick && "cursor-pointer")}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                onClick={() => onPick?.(p.key)}
                onKeyDown={(e) => {
                  if (onPick && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault()
                    onPick(p.key)
                  }
                }}
              />
            ))}
          </svg>
        )}
        {active && hover !== null && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 w-44 rounded-lg bg-popover p-2.5 text-xs text-popover-foreground shadow-md ring-1 ring-foreground/10"
            style={{ left: Math.min(Math.max(0, x(hover) + 12), Math.max(0, width - 180)) }}
          >
            <div className="font-medium">{active.label}</div>
            <div className="mb-1.5 text-muted-foreground">{active.detail}</div>
            {SERIES.map((s) => (
              <div key={s.key} className="flex items-center gap-1.5">
                <span aria-hidden className="size-2 rounded-full" style={{ background: s.color }} />
                <span className="flex-1">{s.name}</span>
                <span className="num font-semibold">{active[s.key] ?? "—"}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------- check outcome -- */

const OUTCOMES = [
  { key: "passed" as const, label: "Passed", Icon: CheckCircle2, bar: "bg-success", ink: "text-success" },
  { key: "failed" as const, label: "Failed", Icon: XCircle, bar: "bg-danger", ink: "text-danger" },
  { key: "unevaluated" as const, label: "Not evaluated", Icon: MinusCircle, bar: "bg-warning", ink: "text-warning" },
]

/** How a run's checks came out: one stacked bar in the status inks, with icon-and-word counts. */
export function CheckOutcomeBar({ counts }: { counts: { passed: number; failed: number; unevaluated: number; total: number } }) {
  const [hover, setHover] = React.useState<string | null>(null)
  const total = Math.max(1, counts.total)
  return (
    <div className="space-y-2">
      <div className="flex h-3 w-full gap-0.5" role="img" aria-label={`${counts.passed} passed, ${counts.failed} failed, ${counts.unevaluated} not evaluated, of ${counts.total} checks`}>
        {counts.total === 0 ? (
          <div className="h-full w-full rounded-full bg-muted" />
        ) : (
          OUTCOMES.filter((o) => counts[o.key] > 0).map((o, i, all) => (
            <div
              key={o.key}
              title={`${o.label}: ${counts[o.key]}`}
              onMouseEnter={() => setHover(o.key)}
              onMouseLeave={() => setHover(null)}
              className={cn(
                "h-full transition-opacity",
                o.bar,
                i === 0 && "rounded-l-full",
                i === all.length - 1 && "rounded-r-full",
                hover && hover !== o.key && "opacity-40",
              )}
              style={{ width: `${(counts[o.key] / total) * 100}%` }}
            />
          ))
        )}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {OUTCOMES.map((o) => (
          <li key={o.key} className="flex items-center gap-1" onMouseEnter={() => setHover(o.key)} onMouseLeave={() => setHover(null)}>
            <o.Icon className={cn("size-3.5", o.ink)} aria-hidden />
            <span className="text-muted-foreground">{o.label}</span>
            <span className="num font-semibold">{counts[o.key]}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ------------------------------------------------------------ ranked bars -- */

export interface RankedItem {
  key: string
  label: string
  sub?: string
  value: number
  detail?: string
}

/** A ranked list with one-hue bars, value labelled in text ink. For counts such as "failed in N runs". */
export function RankedBars({ items, unit }: { items: RankedItem[]; unit: (n: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value))
  return (
    <ol className="space-y-2.5">
      {items.map((it) => (
        <li key={it.key} title={it.detail} className="space-y-1">
          <div className="flex items-baseline gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate">{it.label}</span>
            <span className="num shrink-0 text-xs text-muted-foreground">{unit(it.value)}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-1.5 flex-1 rounded-full bg-muted">
              <div className="h-full rounded-full" style={{ width: `${(it.value / max) * 100}%`, background: "var(--series-1)" }} />
            </div>
          </div>
          {it.sub && <div className="text-[11px] text-muted-foreground">{it.sub}</div>}
        </li>
      ))}
    </ol>
  )
}
