import type { Signal } from "@preact/signals"
import { join } from "@spy4x/preact-cn/join"
import type { ComponentChildren, JSX } from "preact"
import { shiftIntoView } from "./hint-bubble.ts"
import { useLabels } from "./i18n.tsx"
import { KBD_LABELS, type KbdLabels, keyFaces, sequenceSteps } from "./kbd-keys.tsx"
import { capture, TooltipCore } from "./tooltip-core.tsx"

// Keep control tracking and positioning out of islands that only use ordinary tooltips.
const anchor = {
  observe(control: Element, place: Signal<DOMRectReadOnly | null>) {
    const observer = new IntersectionObserver((entries) => {
      const { intersectionRatio, intersectionRect } = entries.at(-1)!
      place.value = intersectionRatio > 0 ? intersectionRect : null
    })
    observer.observe(control)
    const follow = (event: Event) => {
      if (!(event.target as Node).contains(control)) return
      place.value = null
      observer.unobserve(control)
      if (event.type === "scrollend") observer.observe(control)
    }
    const stopScroll = capture("scroll", follow)
    const stopScrollEnd = capture("scrollend", follow)
    return () => {
      observer.disconnect()
      stopScroll()
      stopScrollEnd()
    }
  },
  position(surface: HTMLElement, box: DOMRect, width: number, inView: DOMRectReadOnly) {
    const own = surface.getBoundingClientRect()
    const x = inView.left + (inView.width - own.width) / 2 - own.left
    const shift = shiftIntoView(box.left + x, box.right + x, width)
    const top = inView.top < own.height ? inView.bottom : inView.top - own.height
    surface.style.transform = `translate(${x + shift}px, ${top - own.top}px)`
  },
}

/**
 * A control's key in a tooltip, for `Button`, `Tabs` and `DecisionCard`. Package-internal: not in
 * `deno.json`'s exports.
 *
 * The wrapper has no box, so the control is laid out as it is without one, and adds no tab stop. No
 * description is set: the control announces the key with `aria-keyshortcuts`. Shown only where the
 * main pointer is fine, such as a mouse or a trackpad.
 *
 * `keys` left out draws no tooltip but keeps the wrapper, so the control is not remounted.
 */
export function KeyTooltip(
  { keys, apple, labels, visualOnly, children }: {
    keys: string | undefined
    apple: boolean
    labels?: Partial<KbdLabels>
    visualOnly?: boolean
    children: ComponentChildren
  },
): JSX.Element {
  const words = useLabels("Kbd", KBD_LABELS, labels)
  const text = keys && sequenceSteps(keys)
    .map((step) => keyFaces(step, apple, words).map((face) => face.text).join(apple ? "" : "+"))
    .join(` ${words.then} `)
  return (
    <TooltipCore
      anchored={anchor}
      visualOnly={visualOnly}
      merge={join}
      focusable={false}
      contentClass="hidden pointer-fine:block"
      content={text && <span dir="ltr" data-hotkey-hint="">{text}</span>}
    >
      {children}
    </TooltipCore>
  )
}
