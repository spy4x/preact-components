/**
 * The keyboard decision behind `Dropdown`. Apart from the component so it can be tested without a
 * browser. Not an entry point of the package: an app imports `./dropdown.tsx` alone.
 *
 * @module
 */

import { isImeKeyPress } from "./ime.ts"

/**
 * Whether a key press in an open {@link Dropdown} closes it, passes through to menu navigation, or
 * is left to the browser.
 *
 * @param event Key press, or anything shaped like one.
 * @param inHeader Whether the key press came from inside the menu's header.
 */
export function dropdownKeyAction(
  event: Pick<KeyboardEvent, "key"> & { isComposing?: boolean; keyCode?: number },
  inHeader: boolean,
): "close" | "navigate" | undefined {
  if (isImeKeyPress({ isComposing: event.isComposing === true, keyCode: event.keyCode ?? 0 })) {
    return undefined
  }
  if (event.key === "Escape") return "close"
  // Home and End in a header's field move the caret, as in any text field.
  if (inHeader && (event.key === "Home" || event.key === "End")) return undefined
  return "navigate"
}
