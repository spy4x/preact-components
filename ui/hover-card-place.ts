/**
 * Where `HoverCard` puts its card. A module of its own, not exported from the package, so the
 * decision is unit-testable without a layout: the component measures, this decides.
 */
import { dropdownOpensUp } from "./dropdown.tsx"
import { shiftIntoView } from "./hint-bubble.ts"

/** The card's transparent bridge on each of its top and bottom sides, in pixels: its `py-2`. */
const BRIDGE = 8

/**
 * The card's fixed position: below the trigger and start-aligned with it, the end edge aligned in
 * a right-to-left page. It flips above the trigger by `Dropdown`'s rule (`dropdownOpensUp`), and
 * shifts sideways into the viewport (`shiftIntoView`).
 *
 * @param trigger The trigger's box, in viewport pixels.
 * @param width The card's width, bridges included.
 * @param height The card's height, both bridges included.
 * @param viewport The viewport's size without scrollbars.
 * @param rtl Whether the trigger sits in right-to-left text.
 * @returns The card's `top` and `left`, in viewport pixels.
 */
export function placeHoverCard(
  trigger: { top: number; bottom: number; left: number; right: number },
  width: number,
  height: number,
  viewport: { width: number; height: number },
  rtl: boolean,
): { top: number; left: number } {
  const up = dropdownOpensUp(trigger, height - 2 * BRIDGE, viewport.height)
  const start = rtl ? trigger.right - width : trigger.left
  return {
    top: up ? trigger.top - height : trigger.bottom,
    left: start + shiftIntoView(start, start + width, viewport.width),
  }
}
