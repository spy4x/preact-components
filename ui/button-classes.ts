import { join } from "@spy4x/preact-cn/join"

/**
 * Visual role of a `Button`. `"danger-ghost"` is the quiet destructive action: transparent
 * like `"ghost"`, in the danger text colour, for a dialog footer or a menu where a confirmation
 * guards it; `"danger"` is the filled one that confirms.
 */
export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "icon"
  | "danger"
  | "danger-ghost"

/** Control height and text scale of a `Button`. */
export type ButtonSize = "sm" | "md" | "lg"

const baseLayout = "inline-flex items-center justify-center"
const baseLook =
  "rounded-md font-medium transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50"

const pressedTint =
  "aria-pressed:bg-selected-soft aria-pressed:hover:bg-selected-soft-hover aria-pressed:text-selected"
const pressedEdge = "aria-pressed:border-selected"

/**
 * The primary fill reads `--color-primary-fill`, its hover `--color-primary-fill-hover` and its
 * label `--color-primary-fill-foreground`: accent step 900/800 with the accent label in light, and
 * step 500/400 with near-black in dark, so the fill stands 3:1 off both the page and a card in
 * every palette while keeping the label at 4.5:1 (#1797).
 *
 * The secondary fill is the hover step, which in light is the canvas itself, so its edge is a
 * `--color-border-button` border that stands 3:1 off the page and a card in every palette. The
 * outline variant draws the same edge.
 *
 * A toggle shows its state with `aria-pressed="true"` (#1747). The neutral variants (secondary,
 * outline, ghost and icon) then take the `--color-selected-soft` tint, its hover step under the
 * pointer, and the `--color-selected-text` label (`text-selected`); secondary and outline draw
 * their edge in that colour too (`border-selected`), so the pressed state reads by more than a
 * faint tint. The label holds 4.5:1 on the tint and the edge 3:1 off the page and a card in both
 * palettes. The filled and the danger variants keep their look: swap the variant to show a filled
 * one pressed, as `OnOffButtons` does.
 *
 * The quiet danger text is `--color-danger`, and its hover the `--color-danger-soft` tint: in
 * light red-700 reads 5.8:1 or better on the canvas, a card and the tint; in dark red-400 reads
 * 4.7:1 or better on the gray-800 card, the ink card and the tint over either.
 */
const variantClasses: Record<ButtonVariant, string> = {
  primary: "bg-primary-fill text-primary-fill-foreground hover:bg-primary-fill-hover",
  secondary:
    `border border-button bg-hover text-foreground hover:bg-track ${pressedTint} ${pressedEdge}`,
  outline:
    `border border-button bg-surface text-foreground hover:bg-hover ${pressedTint} ${pressedEdge}`,
  ghost: `bg-transparent text-foreground hover:bg-hover ${pressedTint}`,
  icon: `bg-transparent text-muted hover:bg-hover hover:text-foreground ${pressedTint}`,
  danger: "bg-danger-fill text-danger-fill-foreground hover:bg-danger-fill-hover",
  "danger-ghost": "bg-transparent text-danger hover:bg-danger-soft",
}

const sizeClasses: Record<ButtonSize | "none", string> = {
  none: "",
  // The minimum height sets each size, a secondary or outline border included, so every variant
  // is one height (#825): `sm` is 32 px; `md` and `lg` are at least 44 px on a phone, the tap
  // target of the house design language, and 36 and 40 px from the `sm` breakpoint up. The
  // padding only spaces text that wraps past that height.
  sm: "min-h-8 px-2 py-1 text-xs",
  md: "min-h-11 px-3 py-1 text-sm sm:min-h-9",
  lg: "min-h-11 px-4 py-1 text-base sm:min-h-10",
}

const iconSizeClasses: Record<ButtonSize | "none", string> = {
  none: "",
  sm: "size-8",
  md: "size-11 sm:size-9",
  lg: "size-11 sm:size-10",
}

/**
 * Compose the class list of a button with `join`, without `tailwind-merge`, so an island that
 * styles a link or a button this way does not carry the ~28 KB it adds.
 *
 * A caller's class is appended, not merged: it does not replace a conflicting utility of the
 * button's own, so `px-8` lands beside the size's `px-3` and the stylesheet's order decides. Use
 * `buttonClasses` from `./button.tsx` when the caller's class must win.
 *
 * @param variant Visual role, defaults to `"primary"`.
 * @param size Control height, defaults to `"md"`, which is at least 44 px on a phone and 36 px
 *   from `sm` up; `"lg"` is at least 44 px on a phone and 40 px from `sm`; `"sm"` is 32 px. Every
 *   variant is the same height at a size. The `icon` variant maps it to a square box. `"none"` adds
 *   no padding, gap, text size, minimum height or box size.
 * @param className Extra utilities supplied by the caller, appended last.
 * @returns The `class` attribute value.
 */
export function buttonClassesJoined(
  variant: ButtonVariant = "primary",
  size: ButtonSize | "none" = "md",
  className?: string,
): string {
  return join(
    baseLayout,
    // Every size has the same gap; `"none"` adds none.
    size !== "none" && "gap-2",
    baseLook,
    variantClasses[variant],
    variant === "icon" ? iconSizeClasses[size] : sizeClasses[size],
    className,
  )
}
