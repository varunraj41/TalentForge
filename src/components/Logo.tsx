import * as React from "react"
import { cn } from "@/lib/utils"

/**
 * The TalentForge logomark (the "F"). Decorative by default -- every call site
 * sits beside the product name, so the image is hidden from screen readers
 * rather than announcing the brand name twice.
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
      src="/brand/talentforge-mark.png"
      alt=""
      aria-hidden
      className={cn("size-full object-contain", className)}
      {...rest}
    />
  )
}

/** "TalentForge" set as in the logo (Forge in brand cyan), for dark brand surfaces such as the sidebar. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("min-w-0 leading-none", className)}>
      <span className="block text-lg font-bold tracking-tight">
        Talent<span className="text-brand-cyan">Forge</span>
      </span>
      <span className="mt-1 block text-xs font-medium text-sidebar-foreground/55">by Hyreo</span>
    </span>
  )
}

/**
 * The full lockup: Hyreo, the mark, TalentForge and the platform line. Its
 * dark lettering needs a light ground, so in dark mode it sits on a white plate.
 */
export function BrandLockup({ className }: { className?: string }) {
  return (
    <span className={cn("inline-block dark:rounded-lg dark:bg-white dark:px-3 dark:py-2", className)}>
      <img src="/brand/talentforge-logo.png" alt="Hyreo TalentForge: ServiceNow Talent Development Platform" className="h-full w-auto" />
    </span>
  )
}
