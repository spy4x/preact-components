/**
 * Class lists that components share as plain strings, without `cn`, so a component that keeps
 * `tailwind-merge` out of its island, such as `PricingTable`, draws the same pill and the same
 * columns as `Badge` and `Grid`.
 *
 * @module
 */

/** Every badge's shape: a small pill of medium text on one line. */
export const BADGE_BASE =
  "inline-flex items-center border rounded-md px-2 py-1 text-xs whitespace-nowrap font-medium"

/** A grey outline badge's colours: the muted text token on the control border. */
export const BADGE_OUTLINE_GRAY = "border-control text-muted"

/** A filled grey badge's colours: the foreground on the track fill. */
export const BADGE_FILLED_GRAY = "border-subtle bg-track text-foreground"

/** A filled accent badge's colours, `purple` by default. */
export const BADGE_FILLED_ACCENT = "border-transparent bg-selected text-selected-foreground"

/** A button with no size leaves the gap to the caller. */
export const BUTTON_LAYOUT = "inline-flex items-center justify-center"

/** Every sized button spaces its icon and text alike. */
export const BUTTON_SPACED_LAYOUT = `${BUTTON_LAYOUT} gap-2`

/** Shape, focus and disabled states shared by every button variant. */
export const BUTTON_LOOK =
  "rounded-md font-medium transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50"

/** The icon button's colours at rest and on hover. */
export const BUTTON_ICON = "bg-transparent text-muted hover:bg-hover hover:text-foreground"

/** The medium icon button's square target, also used by the modal dismiss control. */
export const BUTTON_ICON_MD = "size-11 sm:size-9"

/**
 * Every `ToggleChips` and `LinkChips` chip, laid over a badge's classes: a 44 px touch target on a
 * phone, at least 44 px wide and tall with its label centred, 32 px tall (`min-h-8`) from `sm` up,
 * with a 4 px gap between a chip's parts, such as a coloured chip's dot and its text, or a link
 * chip's text and its count.
 */
export const CHIP =
  "normal-case gap-1 min-h-11 sm:min-h-8 max-sm:min-w-11 justify-center px-3 cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50"

/**
 * A chip that is not pressed or current: the surface with full-strength text and a quiet border, so
 * it reads as a live control rather than a disabled one. Its text is the foreground token on the
 * surface token, and on the hover token under the pointer, in both palettes.
 */
export const CHIP_UNPRESSED = "bg-surface text-foreground border-subtle hover:bg-hover"

/** A `Grid`'s columns at `minColumnWidth="md"`: as many 16 rem columns as fit. */
export const GRID_COLUMNS_MD = "grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))]"

/**
 * A dialog's button row, as `DialogActions` and `Modal`'s footer draw it: a column on a phone,
 * whose children stretch to its full width, and one right-aligned row from `sm`, where each child
 * keeps its own width (a wrapper with `w-full` stays full width). The column keeps DOM order, so
 * the submit, written last, is at the bottom on a phone and Tab reaches it last.
 */
export const DIALOG_ACTIONS = "flex flex-col gap-3 sm:flex-row sm:justify-end"
