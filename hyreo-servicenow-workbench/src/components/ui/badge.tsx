import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

// PRODUCT EXTENSION -- not stock shadcn. Re-running `shadcn add badge` with
// --overwrite drops everything marked below.
//   * `success` and `warning` variants: this product colour-codes status.
//   * `destructive` is overridden to the product's measured --danger pair.
//     Stock is `bg-destructive/10 text-destructive`, which is 4.06:1 as text
//     and fails the WCAG AA floor the ui-theming spec requires.
// All three are soft tinted chips, never solid fills: they are scanned beside
// columns of numbers, where a solid fill would dominate the row.
const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-[0.625rem] font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-2.5!",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary/80",
        secondary:
          "bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80",
        // PRODUCT EXTENSION
        destructive:
          "bg-danger-soft text-danger focus-visible:ring-destructive/20 [a]:hover:bg-danger-soft/80",
        // PRODUCT EXTENSION
        success: "bg-success-soft text-success [a]:hover:bg-success-soft/80",
        // PRODUCT EXTENSION
        warning: "bg-warning-soft text-warning [a]:hover:bg-warning-soft/80",
        outline:
          "border-border bg-input/20 text-foreground dark:bg-input/30 [a]:hover:bg-muted [a]:hover:text-muted-foreground",
        ghost:
          "hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50",
        link: "text-primary underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
