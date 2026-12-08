/**
 * The Theme and Accent rows inside the user menu.
 *
 * This lives outside `src/components/ui/` on purpose: everything in there is
 * registry-owned and a later `shadcn add` would overwrite it. Same rule as
 * `Eyebrow` and `Logo`.
 *
 * Both rows are Radix menu radio groups rather than plain buttons. A Radix
 * menu manages keyboard focus over its own collection items; a `<button>`
 * dropped inside `DropdownMenuContent` is not one of them, so the arrow keys
 * would skip straight past it. Going through the primitive gets
 * `role="menuitemradio"`, `aria-checked`, roving focus and typeahead for free.
 *
 * The primitives are used directly instead of the registry's
 * `DropdownMenuRadioItem`, which is shaped for a full-width vertical list row
 * (`pr-8`, an absolutely positioned check at the right edge) and cannot become
 * a 24px segment in a pill without fighting every class it ships.
 *
 * Two deliberate departures from menu defaults:
 *   - `onSelect` is prevented on every item, because a Radix menu item closes
 *     the menu when chosen and these settings are meant to be adjusted while
 *     looking at the result.
 *   - Each group is wired to its visible label with `aria-labelledby`, since
 *     icons and swatches carry no text of their own.
 */
import * as React from "react"
import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui"
import { Monitor, Sun, Moon } from "lucide-react"
import { cn } from "cn"
import {
  ACCENTS,
  THEMES,
  type Accent,
  type Theme,
} from "@/lib/appearance"

const THEME_ICONS: Record<Theme, React.ComponentType<{ className?: string }>> = {
  system: Monitor,
  light: Sun,
  dark: Moon,
}

const THEME_LABELS: Record<Theme, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
}

const ACCENT_LABELS: Record<Accent, string> = {
  blue: "Blue",
  violet: "Violet",
  emerald: "Emerald",
  amber: "Amber",
}

/** The label and the pill, laid out as one menu row. */
function Row({
  id,
  label,
  children,
}: {
  id: string
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-2 py-1.5">
      <span id={id} className="text-sm">
        {label}
      </span>
      {children}
    </div>
  )
}

export interface AppearanceControlsProps {
  theme: Theme
  accent: Accent
  onThemeChange: (theme: Theme) => void
  onAccentChange: (accent: Accent) => void
}

export function AppearanceControls({
  theme,
  accent,
  onThemeChange,
  onAccentChange,
}: AppearanceControlsProps) {
  const themeLabelId = React.useId()
  const accentLabelId = React.useId()

  return (
    <>
      <Row id={themeLabelId} label="Theme">
        <DropdownMenuPrimitive.RadioGroup
          value={theme}
          onValueChange={(value) => onThemeChange(value as Theme)}
          aria-labelledby={themeLabelId}
          className="flex items-center gap-0.5 rounded-full border bg-muted/50 p-0.5"
        >
          {THEMES.map((value) => {
            const Icon = THEME_ICONS[value]
            const selected = value === theme
            return (
              <DropdownMenuPrimitive.RadioItem
                key={value}
                value={value}
                aria-label={THEME_LABELS[value]}
                onSelect={(event) => event.preventDefault()}
                className={cn(
                  "grid size-6 cursor-default place-items-center rounded-full outline-hidden transition-colors",
                  // The selected segment is marked by a filled surface, not by
                  // hue, so it survives a greyscale rendering.
                  selected
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                  "data-highlighted:ring-2 data-highlighted:ring-ring",
                )}
              >
                <Icon className="size-3.5" />
              </DropdownMenuPrimitive.RadioItem>
            )
          })}
        </DropdownMenuPrimitive.RadioGroup>
      </Row>

      <Row id={accentLabelId} label="Accent">
        <DropdownMenuPrimitive.RadioGroup
          value={accent}
          onValueChange={(value) => onAccentChange(value as Accent)}
          aria-labelledby={accentLabelId}
          className="flex items-center gap-1.5 rounded-full border bg-muted/50 px-1.5 py-1"
        >
          {ACCENTS.map((value) => {
            const selected = value === accent
            return (
              <DropdownMenuPrimitive.RadioItem
                key={value}
                value={value}
                aria-label={ACCENT_LABELS[value]}
                onSelect={(event) => event.preventDefault()}
                className={cn(
                  "grid size-4 cursor-default place-items-center rounded-full outline-hidden",
                  // A ring, not a hue shift: the four swatches are
                  // indistinguishable in greyscale, the ring is not.
                  selected &&
                    "ring-2 ring-foreground ring-offset-2 ring-offset-popover",
                  "data-highlighted:ring-2 data-highlighted:ring-ring data-highlighted:ring-offset-2 data-highlighted:ring-offset-popover",
                )}
              >
                <span
                  className="size-4 rounded-full"
                  style={{ background: `var(--swatch-${value})` }}
                />
              </DropdownMenuPrimitive.RadioItem>
            )
          })}
        </DropdownMenuPrimitive.RadioGroup>
      </Row>
    </>
  )
}
