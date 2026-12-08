import * as React from "react"
import { AlertTriangle, BookOpen as BookOpenIcon, Check, Copy, Info, Lightbulb } from "lucide-react"
import { cn } from "@/lib/utils"
import type { ReadingBlock } from "@/domain/types"

/**
 * Renders reading content. Text supports `code`, **bold** and *emphasis*;
 * everything is plain React nodes, so content can never inject HTML.
 */
export function RichText({ text }: { text: string }) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g)
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith("`") && part.endsWith("`") && part.length > 1) {
          return (
            <code key={i} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em] text-foreground">
              {part.slice(1, -1)}
            </code>
          )
        }
        if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
          return (
            <strong key={i} className="font-semibold text-foreground">
              {part.slice(2, -2)}
            </strong>
          )
        }
        if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
          return <em key={i}>{part.slice(1, -1)}</em>
        }
        return <React.Fragment key={i}>{part}</React.Fragment>
      })}
    </>
  )
}

const CALLOUT = {
  tip: { icon: Lightbulb, label: "Tip", cls: "border-success/30 bg-success-soft/60", iconCls: "text-success" },
  note: { icon: Info, label: "Note", cls: "border-primary/25 bg-primary/6", iconCls: "text-primary" },
  warning: { icon: AlertTriangle, label: "Watch out", cls: "border-warning/35 bg-warning-soft/70", iconCls: "text-warning" },
}

function CodeBlock({ code, language, caption }: { code: string; language: string; caption?: string }) {
  const [copied, setCopied] = React.useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard unavailable: nothing to do */
    }
  }
  return (
    <figure className="overflow-hidden rounded-xl bg-neutral-950 ring-1 ring-foreground/10">
      <div className="flex items-center gap-2 border-b border-white/10 px-3 py-1.5">
        <span className="text-[11px] font-medium tracking-wide text-neutral-400 uppercase">
          {language === "javascript" ? "JavaScript" : "Example"}
        </span>
        {caption && <figcaption className="truncate text-[11px] text-neutral-400">· {caption}</figcaption>}
        <button
          type="button"
          onClick={copy}
          className="ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-neutral-300 hover:bg-white/10"
          aria-label="Copy code"
        >
          {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 text-[0.8125rem] leading-relaxed text-neutral-100">
        <code className="font-mono">{code}</code>
      </pre>
    </figure>
  )
}

export function Block({ block }: { block: ReadingBlock }) {
  switch (block.type) {
    case "p":
      return (
        <p className="leading-7 text-foreground/90">
          <RichText text={block.text} />
        </p>
      )
    case "list": {
      const Tag = block.ordered ? "ol" : "ul"
      return (
        <Tag className={cn("space-y-1.5 pl-5 leading-7 text-foreground/90", block.ordered ? "list-decimal" : "list-disc marker:text-primary")}>
          {block.items.map((item, i) => (
            <li key={i} className="pl-1">
              <RichText text={item} />
            </li>
          ))}
        </Tag>
      )
    }
    case "code":
      return <CodeBlock code={block.code} language={block.language} caption={block.caption} />
    case "callout": {
      const c = CALLOUT[block.tone]
      return (
        <aside className={cn("flex gap-3 rounded-xl border p-4", c.cls)}>
          <c.icon className={cn("mt-0.5 size-4.5 shrink-0", c.iconCls)} />
          <div className="space-y-0.5 text-sm leading-6">
            <div className="font-semibold">{block.title ?? c.label}</div>
            <div className="text-foreground/90">
              <RichText text={block.text} />
            </div>
          </div>
        </aside>
      )
    }
    case "table":
      return (
        <div className="overflow-x-auto rounded-xl ring-1 ring-foreground/10">
          <table className="w-full text-sm">
            <thead className="bg-muted/70 text-left">
              <tr>
                {block.headers.map((h, i) => (
                  <th key={i} className="px-3 py-2 font-semibold whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {block.rows.map((row, r) => (
                <tr key={r} className="align-top">
                  {row.map((cell, c) => (
                    <td key={c} className={cn("px-3 py-2 leading-6", c === 0 && "font-medium")}>
                      <RichText text={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case "steps":
      return (
        <ol className="relative space-y-4 pl-10">
          <span aria-hidden className="absolute top-2 bottom-2 left-[0.9rem] w-px bg-border" />
          {block.items.map((s, i) => (
            <li key={i} className="relative">
              <span className="num absolute top-0 -left-10 grid size-7 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground ring-4 ring-card">
                {i + 1}
              </span>
              <div className="font-semibold">{s.title}</div>
              <div className="mt-0.5 leading-7 text-foreground/90">
                <RichText text={s.text} />
              </div>
            </li>
          ))}
        </ol>
      )
  }
}

/** A document-style cover for reading and worked-example cards: type, opening lines, minutes. */
export function DocCover({
  kind,
  excerpt,
  minutes,
  done,
  className,
}: {
  kind: "reading" | "example"
  excerpt?: string
  minutes?: number
  done?: boolean
  className?: string
}) {
  const Icon = kind === "example" ? Lightbulb : BookOpenIcon
  return (
    <div
      className={cn(
        "relative flex aspect-video flex-col overflow-hidden rounded-lg bg-linear-to-br from-primary/14 via-primary/5 to-transparent p-4 ring-1 ring-foreground/5 ring-inset",
        className,
      )}
    >
      <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-primary uppercase">
        <Icon className="size-3.5" />
        {kind === "example" ? "Worked example" : "Reading"}
      </div>
      {excerpt ? (
        <p className="mt-2 line-clamp-3 text-xs leading-5 text-foreground/75">{excerpt.replace(/[`*]/g, "")}</p>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">Notes not added yet</p>
      )}
      <div className="mt-auto space-y-1.5 pr-20" aria-hidden>
        <div className="h-1.5 w-11/12 rounded-full bg-foreground/8" />
        <div className="h-1.5 w-3/4 rounded-full bg-foreground/8" />
      </div>
      {minutes && (
        <span className="num absolute right-2 bottom-2 rounded bg-foreground/80 px-1.5 py-0.5 text-[11px] font-medium text-background">
          {minutes} min read
        </span>
      )}
      {done && (
        <span className="absolute top-2 right-2 rounded bg-success px-1.5 py-0.5 text-[10px] font-semibold text-white">Done</span>
      )}
    </div>
  )
}
