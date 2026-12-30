import { join } from "@spy4x/preact-cn/join"
import type { ComponentChildren, JSX } from "preact"
import { shiftIntoView } from "./hint-bubble.ts"
import { useLabels } from "./i18n.tsx"
import { KBD_LABELS, type KbdLabels, keyFaces, sequenceSteps } from "./kbd-keys.tsx"
import { capture, lift, TooltipCore } from "./tooltip-core.tsx"

/** Follow only while engaged. A sibling can move the control without resizing or scrolling it. */
function anchor(surface: HTMLElement) {
  const control = surface.previousElementSibling!
  const { min, max } = Math
  const rect = (element: Element | Range) => element.getBoundingClientRect()
  lift(surface)
  let frame: number
  const place = () => {
    let { left, top, right, bottom } = rect(control)
    const width = document.documentElement.clientWidth
    left = max(left, 0)
    right = min(right, width)
    top = max(top, 0)
    bottom = min(bottom, innerHeight)
    for (let parent = control.parentElement; parent?.parentElement; parent = parent.parentElement) {
      const { overflowX, overflowY } = getComputedStyle(parent)
      if (overflowX !== "visible") {
        left = max(left, rect(parent).left)
        right = min(right, rect(parent).right)
      }
      if (overflowY !== "visible") {
        top = max(top, rect(parent).top)
        bottom = min(bottom, rect(parent).bottom)
      }
    }
    const hidden = left >= right || top >= bottom
    if (surface.hidden !== hidden) surface.hidden = hidden
    if (hidden) return
    const { width: w, height: h } = rect(surface)
    let x = (left + right - w) / 2
    let y = top < h ? bottom : top - h
    const above = document.elementFromPoint(x + w / 2, y + h / 2)?.closest("button,a")
    if (above) {
      x = control.matches(":dir(rtl)") ? left : right - w
      const nodes = document.createTreeWalker(above, NodeFilter.SHOW_TEXT)
      const range = document.createRange()
      while (y < top && bottom + h <= innerHeight && nodes.nextNode()) {
        range.selectNodeContents(nodes.currentNode)
        const r = rect(range)
        if (r.top < y + h - 8 && r.bottom > y + 8 && r.left < x + w && r.right > x) {
          y = bottom
          x = (left + right - w) / 2
          break
        }
      }
    }
    surface.style.inset = `${y}px auto auto ${x + shiftIntoView(x, x + w, width)}px`
  }
  const follow = () => {
    place()
    frame = requestAnimationFrame(follow)
  }
  follow()
  const stop = capture("scroll", place)
  return () => {
    stop()
    cancelAnimationFrame(frame)
    surface.popover = null
    surface.removeAttribute("style")
  }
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
