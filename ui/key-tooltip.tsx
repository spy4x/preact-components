import { join } from "@spy4x/preact-cn/join"
import type { ComponentChildren, JSX } from "preact"
import { useLabels } from "./i18n.tsx"
import { KBD_LABELS, type KbdLabels, keyFaces, sequenceSteps } from "./kbd-keys.tsx"
import { TooltipCore } from "./tooltip-core.tsx"

/**
 * A button's key in a tooltip, for `Button` and `DecisionCard`. Package-internal: not in
 * `deno.json`'s exports.
 *
 * The wrapper has no box, so the control is laid out as it is without one, and adds no tab stop. No
 * description is set: the control announces the key with `aria-keyshortcuts`. Shown only where the
 * main pointer is fine, such as a mouse or a trackpad.
 *
 * `keys` left out draws no tooltip but keeps the wrapper, so the control is not remounted.
 */
export function KeyTooltip(
  { keys, apple, labels, dismissals, children }: {
    keys: string | undefined
    apple: boolean
    labels?: Partial<KbdLabels>
    dismissals?: WeakSet<KeyboardEvent>
    children: ComponentChildren
  },
): JSX.Element {
  const words = useLabels("Kbd", KBD_LABELS, labels)
  const text = keys && sequenceSteps(keys)
    .map((step) => keyFaces(step, apple, words).map((face) => face.text).join(apple ? "" : "+"))
    .join(` ${words.then} `)
  return (
    <TooltipCore
      anchored
      merge={join}
      dismissals={dismissals}
      focusable={false}
      contentClass="hidden pointer-fine:block"
      content={text && <span dir="ltr" data-hotkey-hint="">{text}</span>}
    >
      {children}
    </TooltipCore>
  )
}
