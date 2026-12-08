import * as React from "react"
import { cn } from "@/lib/utils"

/**
 * The product logomark. Decorative by default -- every call site sits beside
 * the product name, so the image is hidden from screen readers rather
 * than announcing the brand name twice.
 *
 * Local, not a registry component: the shadcn registry has no equivalent, and
 * this file lives outside `src/components/ui/` so a later `shadcn add` cannot
 * overwrite it.
 */
export function Logo({
  className,
  ...rest
}: React.ImgHTMLAttributes<HTMLImageElement>) {
  return (
    <img
      src="/workbench.svg"
      alt=""
      aria-hidden
      className={cn("size-full object-contain", className)}
      {...rest}
    />
  )
}
