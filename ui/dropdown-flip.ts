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
 * this decides.
 *
 * @param trigger The trigger's `top` and `bottom`, in viewport pixels.
 * @param panelHeight The open panel's height, in pixels.
 * @param viewportHeight The viewport's height, in pixels.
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
