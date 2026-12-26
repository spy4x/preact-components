/** The space between the trigger and the panel, in pixels: the panel's `mt-2` or `mb-2`. */
const PANEL_GAP = 8

/**
 * Whether a `vertical="auto"` menu opens upward. Down is preferred: the menu flips up only when
 * the panel does not fit between the trigger and the bottom of the viewport but does fit between
 * the top of the viewport and the trigger, as for the last row of a long table. When neither side
 * fits it opens down, and the page scrolls to show it, instead of running off the top of the
 * window over what sits above the trigger, such as the page's header.
 *
 * Pure and exported so the decision is unit-testable without a layout: the component measures,
 * this decides. Callers pass the unobstructed viewport bottom (for example {@link viewportBottom}),
 * subtracting any bottom `scroll-padding-bottom` reserved by a fixed bar.
 *
 * @param trigger The trigger's `top` and `bottom`, in viewport pixels.
 * @param panelHeight The open panel's height, in pixels.
 * @param viewportHeight The unobstructed viewport bottom, in pixels.
 * @returns `true` when the menu should open above the trigger.
 */
export function dropdownOpensUp(
  trigger: { top: number; bottom: number },
  panelHeight: number,
  viewportHeight: number,
): boolean {
  const needed = panelHeight + PANEL_GAP
  if (needed <= viewportHeight - trigger.bottom) return false
  return needed <= trigger.top
}

/**
 * Parses a computed `scroll-padding-*` CSS value into pixels. Returns `0` for `""`, `"auto"`,
 * non-finite, or non-positive values, and resolves percentages against `containerHeight`.
 *
 * @param value The computed `scroll-padding-*` string.
 * @param containerHeight The container's `clientHeight`, used to resolve percentage values.
 * @returns The scroll padding in pixels, never negative.
 */
export function parseScrollPadding(value: string, containerHeight: number): number {
  const parsed = parseFloat(value)
  const px = value.endsWith("%") ? (parsed / 100) * containerHeight : parsed
  return Number.isFinite(px) && px > 0 ? px : 0
}

/**
 * Reads an element's computed `scroll-padding-bottom` in pixels.
 *
 * @param element The scroll container or root element.
 * @returns The bottom scroll padding in pixels, never negative.
 */
export function scrollPaddingBottom(element: Element): number {
  if (typeof getComputedStyle !== "function") return 0
  return parseScrollPadding(getComputedStyle(element).scrollPaddingBottom, element.clientHeight)
}

/**
 * The unobstructed bottom edge of the viewport, subtracting the root element's computed
 * `scroll-padding-bottom` so menus clear fixed bottom bars such as `RailShell`'s phone tab bar.
 *
 * @param page The root element; defaults to `document.documentElement`.
 * @returns The unobstructed viewport bottom in pixels, clamped at `0`.
 */
export function viewportBottom(page: HTMLElement = document.documentElement): number {
  return Math.max(0, page.clientHeight - scrollPaddingBottom(page))
}
