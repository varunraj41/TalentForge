import * as React from "react"
import { cn } from "@/lib/utils"

/**
 * The uppercase tracked label above every card and section.
 *
 * Local, not a registry component: the shadcn registry has no equivalent, and
 * this file lives outside `src/components/ui/` so a later `shadcn add` cannot
 * overwrite it.
 */
export function Eyebrow({
  className,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("eyebrow", className)} {...rest} />
}
