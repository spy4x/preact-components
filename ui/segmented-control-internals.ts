/**
 * The keyboard decision behind `SegmentedControl`. Apart from the component so it can be tested
 * without a browser. Not an entry point of the package: an app imports `./segmented-control.tsx`
 * alone.
 *
 * @module
 */
import { nextTabIndex } from "./tabs.tsx"

/**
 * The key `nextTabIndex` reads for a key pressed in the group: Up and Down step as Left and Right
 * do, and Left and Right swap in a right-to-left page, where the first segment is on the right.
 */
function stepKey(key: string, rtl: boolean): string | undefined {
  if (key === "Home" || key === "End") return key
  if (key === "ArrowUp") return "ArrowLeft"
  if (key === "ArrowDown") return "ArrowRight"
  if (key === "ArrowLeft") return rtl ? "ArrowRight" : "ArrowLeft"
  if (key === "ArrowRight") return rtl ? "ArrowLeft" : "ArrowRight"
  return undefined
}

/**
 * Index of the segment a key press on the segment at `current` chooses, or `undefined` when the
 * control leaves the key to the browser.
 *
 * @param event Key press, or anything shaped like one.
 * @param current Index of the focused segment.
 * @param count Number of segments.
 * @param rtl Whether the control lays out right to left. Defaults to `false`.
 */
export function segmentedControlNextIndex(
  event: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey">,
  current: number,
  count: number,
  rtl = false,
): number | undefined {
  if (event.altKey || event.ctrlKey || event.metaKey) return undefined
  const key = stepKey(event.key, rtl)
  if (key === undefined) return undefined
  return nextTabIndex(key, current, count)
}
