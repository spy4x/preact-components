import { join } from "@spy4x/preact-cn/join"
import {
  BUTTON_ICON,
  BUTTON_ICON_MD,
  BUTTON_LAYOUT,
  BUTTON_LOOK,
  BUTTON_SPACED_LAYOUT,
} from "./plain-classes.ts"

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

const edge = "border border-button"
const neutral = "text-foreground hover:bg-hover"

/**
 * The primary fill reads `--color-primary-fill`, its hover `--color-primary-fill-hover` and its
 * label `--color-primary-fill-foreground`: accent step 900/800 with the accent label in light, and
 * step 500/400 with near-black in dark, so the fill stands 3:1 off both the page and a card in
 * every palette while keeping the label at 4.5:1.
 *
 * The secondary fill is the hover step, which in light is the canvas itself, so its edge is a
 * `--color-border-button` border that stands 3:1 off the page and a card in every palette. The
 * outline variant draws the same edge. When pressed, it takes the selection tint and border.
 *
 * The quiet danger text is `--color-danger`, and its hover the `--color-danger-soft` tint: in
 * light red-700 reads 5.8:1 or better on the canvas, a card and the tint; in dark red-400 reads
 * 4.7:1 or better on the gray-800 card, the ink card and the tint over either.
 */
const variantClasses: Record<ButtonVariant, string> = {
  primary: "bg-primary-fill text-primary-fill-foreground hover:bg-primary-fill-hover",
  secondary: `${edge} bg-hover text-foreground hover:bg-track`,
  outline:
    `${edge} bg-surface ${neutral} aria-pressed:bg-selected-soft aria-pressed:border-selected`,
  ghost: `bg-transparent ${neutral}`,
  icon: BUTTON_ICON,
  danger: "bg-danger-fill text-danger-fill-foreground hover:bg-danger-fill-hover",
  "danger-ghost": "bg-transparent text-danger hover:bg-danger-soft",
}

const sizeClasses: Record<ButtonSize | "none", string> = {
  none: "",
  // The minimum height sets each size, a secondary or outline border included, so every variant
  // is one height: at least 44 px on a phone, the tap target of the house design language, and
  // 32, 36 and 40 px for `sm`, `md` and `lg` from the `sm` breakpoint up. The padding only spaces
  // text that wraps past that height.
  // `sm` sets its phone height with `max-sm:`: callers pass `min-h-9`, which `tailwind-merge`
  // replaces only at the same breakpoint, so an `sm:min-h-8` here would win over it on a desktop.
  // Its width is plain `min-w-11` so a caller's `min-w-48` (`DateRangePicker`) or `min-w-0`
  // (`FilterBar`) replaces it at all widths through `tailwind-merge`, instead of sitting beside
  // a `max-sm:min-w-11` that comes later in the stylesheet and wins on a phone.
  sm: "min-h-8 max-sm:min-h-11 min-w-11 px-2 py-1 text-xs",
  md: "min-h-11 px-3 py-1 text-sm sm:min-h-9",
  lg: "min-h-11 px-4 py-1 text-base sm:min-h-10",
}

const iconSizeClasses: Record<ButtonSize | "none", string> = {
  none: "",
  sm: "size-8 max-sm:size-11",
  md: BUTTON_ICON_MD,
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
 *   from `sm` up; `"lg"` is at least 44 px on a phone and 40 px from `sm`; `"sm"` is at least 44 px
 *   wide (replaced by a caller's `min-w-*`), at least 44 px tall on a phone and 32 px tall from
 *   `sm` up. Every variant is the same height at a size. The `icon` variant maps it to a square
 *   box (44 px on a phone, 32 px from `sm` up). `"none"` adds no padding, gap, text size, minimum
 *   height or box size.
 * @param className Extra utilities supplied by the caller, appended last.
 * @returns The `class` attribute value.
 */
export function buttonClassesJoined(
  variant: ButtonVariant = "primary",
  size: ButtonSize | "none" = "md",
  className?: string,
): string {
  return join(
    size === "none" ? BUTTON_LAYOUT : BUTTON_SPACED_LAYOUT,
    BUTTON_LOOK,
    variantClasses[variant],
    variant === "icon" ? iconSizeClasses[size] : sizeClasses[size],
    className,
  )
}
