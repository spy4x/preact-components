// Not exported from the package: what `DateRangePicker` and `MoneyInput` share to open a panel from a
// table cell that scrolls.
import { viewportBottom } from "./dropdown-flip.ts"

/**
 * Lifts the open panel out of a scrolling table cell, which would clip it, into the browser's top
 * layer. The panel keeps its place in the DOM, so dismissal and key handling still work.
 *
 * @param trigger The button the panel hangs from.
 * @param panel The open panel, still laid out inside the cell.
 * @param callerSide The side the caller's `panelClass` put the panel on, kept with its own gap.
 * @param close Runs when the trigger moves away from the panel: a scroll or a window resize.
 * @returns Whether the panel opens up, and the function that puts it back; nothing when the trigger
 * is not in a scrolling cell, where the panel stays as it is.
 */
export function liftPanel(
  trigger: HTMLElement,
  panel: HTMLElement,
  callerSide: "up" | "down" | undefined,
  close: () => void,
): { up: boolean; lower: () => void } | undefined {
  const cell = "showPopover" in panel && trigger.closest("td, th")
  if (!cell || !/auto|scroll/.test(getComputedStyle(cell).overflow)) return
  const before = trigger.getBoundingClientRect()
  const box = panel.getBoundingClientRect()
  const { style } = panel
  const viewportWidth = document.documentElement.clientWidth
  const width = Math.min(box.width, viewportWidth - 16)
  style.cssText = `position:fixed;inset:auto auto 0;margin:0;width:${width}px;` +
    `overflow-y:auto;overscroll-behavior:contain;color:${getComputedStyle(panel).color}`
  panel.popover = "manual"
  panel.showPopover()
  // Lifting the panel can remove the cell's scrollbar, which moves the trigger.
  const anchor = trigger.getBoundingClientRect()
  const { height, bottom: edge } = panel.getBoundingClientRect()
  const below = viewportBottom() - anchor.bottom
  const up = callerSide ? callerSide === "up" : height + 8 > below && anchor.top > below
  const gap = !callerSide ? 8 : up ? before.top - box.bottom : box.top - before.bottom
  // Always capped: a `DateRangePicker` `withTime` note can make the panel grow after it opens.
  style.maxHeight = `${Math.max(0, (up ? anchor.top : below) - gap)}px`
  if (up) style.bottom = `${edge - anchor.top + gap}px`
  else style.inset = `${anchor.bottom + gap}px auto auto`
  const left = box.left + anchor.left - before.left
  style.left = `${Math.max(8, Math.min(left, viewportWidth - 8 - width))}px`

  const closeIfMoved = () => {
    const current = trigger.getBoundingClientRect()
    if (current.top !== anchor.top || current.left !== anchor.left) close()
  }
  addEventListener("scroll", closeIfMoved, true)
  addEventListener("resize", close)
  return {
    up,
    lower: () => {
      removeEventListener("scroll", closeIfMoved, true)
      removeEventListener("resize", close)
      panel.popover = null
      panel.removeAttribute("style")
    },
  }
}
