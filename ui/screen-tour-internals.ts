/**
 * The keyboard decisions behind `ScreenTour`. Apart from the component so they can be tested
 * without a browser. Not an entry point of the package: an app imports `./screen-tour.tsx` alone.
 *
 * @module
 */
import { nextTabIndex } from "./tabs.tsx"

/**
 * Index of the step a key press on the tab at `current` moves to: `Tabs`' {@link nextTabIndex},
 * with Up and Down stepping like Left and Right, because the list is a column from 1024 px and a
 * row below it. Wraps at both ends; Home and End jump. In a right-to-left page Left and Right swap,
 * and Up and Down still go to the previous and the next step.
 *
 * @param key Value of `KeyboardEvent.key`.
 * @param current Index of the focused tab.
 * @param count Number of steps.
 * @param rtl Whether the list lays out right to left. Defaults to `false`.
 * @returns The index to move to, or `undefined` for a key the tour does not own.
 */
export function nextStepIndex(
  key: string,
  current: number,
  count: number,
  rtl = false,
): number | undefined {
  const [back, forward] = rtl ? ["ArrowRight", "ArrowLeft"] : ["ArrowLeft", "ArrowRight"]
  const rowKey = key === "ArrowUp" ? back : key === "ArrowDown" ? forward : key
  return nextTabIndex(rowKey, current, count, [], rtl)
}

/**
 * Index of the step a keyboard event on the tab at `current` moves to, or `undefined` when the
 * tour leaves the key to the browser.
 *
 * @param event Key press, or anything shaped like one.
 * @param current Index of the focused tab.
 * @param count Number of steps.
 * @param rtl Whether the list lays out right to left. Defaults to `false`.
 */
export function screenTourNextIndex(
  event: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey">,
  current: number,
  count: number,
  rtl = false,
): number | undefined {
  if (event.altKey || event.ctrlKey || event.metaKey) return undefined
  return nextStepIndex(event.key, current, count, rtl)
}
