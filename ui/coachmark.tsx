import { cn } from "@spy4x/preact-cn"
import { IconXMark } from "@spy4x/preact-icons"
import { useSignal } from "@preact/signals"
import type { ComponentChildren, JSX, RefObject } from "preact"
import { useEffect, useId, useLayoutEffect, useRef } from "preact/hooks"
import { Button } from "./button.tsx"
import { coachmarkClosesOnKey } from "./coachmark-internals.ts"
import { type CoachmarkPlacement, placeCoachmark } from "./coachmark-place.ts"
import { translate, useLabels, useT } from "./i18n.tsx"

export type { CoachmarkPlacement }

/**
 * Why a coachmark asked to close: Escape anywhere on the page, its own × button, or its Go to
 * button, which has just clicked the target.
 */
export type CoachmarkCloseReason = "escape" | "close" | "goto"

/**
 * The element a coachmark points at: a CSS selector, which prefers an exposed match (one not covered
 * or clipped out of sight) over one that is only visible, or a ref the app holds.
 */
export type CoachmarkTarget = string | RefObject<HTMLElement>

export interface CoachmarkProps {
  /** Whether the coachmark is shown. The app owns it. */
  open: boolean
  /** The element the coachmark points at. */
  target: CoachmarkTarget
  /** Change to reveal the same target and refocus the same heading. */
  stepId?: string
  /** The heading. It names the coachmark for a screen reader too. */
  title: string
  /** The body. It describes the target, which points at it through `aria-describedby`. */
  children?: ComponentChildren
  /**
   * Side of the target to sit on. Defaults to `"bottom"`. Start and end follow the target's text
   * direction. The hint flips when there is no room and shifts to stay inside the viewport.
   */
  placement?: CoachmarkPlacement
  /** Called on Escape, on the × button and on Go to. The app sets `open` to `false`. */
  onClose: (reason: CoachmarkCloseReason) => void
  /** The × button's accessible name. Defaults to `"Close"`. */
  closeLabel?: string
  /**
   * The label of the button that focuses and clicks the target, then asks to close with `"goto"`,
   * given the target's own name. Defaults to `Go to <name>`, or `"Go to the highlighted control"`
   * when the target has no name.
   */
  goToLabel?: (targetName: string) => string
  /** The coachmark's own controls, such as `Tour`'s Back and Next, between the body and Go to. */
  footer?: ComponentChildren
  /**
   * Ids of more elements inside the coachmark that describe it, after its body: `Tour` passes its
   * step count, so a screen reader announces "Step 1 of 4" with the step's text.
   */
  describedBy?: string
  /** Extra classes for the surface. */
  class?: string
}

/** Below this viewport width, in pixels, a coachmark is drawn as a sheet along the bottom edge. */
const SHEET_BELOW = 640

/** How the surface is laid out: beside the target, at a measured place, or as a sheet. */
type CoachmarkMode = "measured" | "sheet"

/** The surface's inline style while it is placed beside the target. */
const placedStyle = (top: number, left: number) =>
  `inset: auto; top: ${top}px; left: ${left}px; margin: 0;`

const surfaceClasses =
  "w-80 rounded-lg border border-subtle bg-surface pc-focus-offset-surface p-4 text-foreground shadow-popover"

/** The target's outline colour: the chain `theme/preset.css` uses for a button's focus ring. */
const TARGET_RING =
  "var(--color-focus-ring, var(--color-primary-muted, oklch(0.558 0.288 302.321)))"

/** Whether an element can be pointed at: it has a box, and `visibility` does not hide it. */
function isVisible(element: HTMLElement, box = element.getBoundingClientRect()): boolean {
  return box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== "hidden"
}

/** Sample the centre and corners inside the viewport, looking through our own surface. */
function exposed(element: HTMLElement, box: DOMRect, surface: HTMLElement): boolean {
  const left = Math.max(0, box.left)
  const right = Math.min(innerWidth, box.right)
  const top = Math.max(0, box.top)
  const bottom = Math.min(innerHeight, box.bottom)
  if (right <= left || bottom <= top) return false
  const hit = (x: number, y: number) => {
    const front = document.elementsFromPoint(x, y).find((node) => !surface.contains(node))
    return front !== undefined && element.contains(front)
  }
  return hit((left + right) / 2, (top + bottom) / 2) ||
    hit(left, top) || hit(right - 1, top) || hit(left, bottom - 1) || hit(right - 1, bottom - 1)
}

/** Keep a usable highlight. With no exposed match, retain a box for scrolling and sheet mode. */
function resolveTarget(
  target: CoachmarkTarget,
  surface: HTMLElement,
  current: HTMLElement | null = null,
  box = current?.getBoundingClientRect(),
): HTMLElement | null {
  if (typeof target !== "string") {
    return target.current !== null && isVisible(target.current) ? target.current : null
  }
  try {
    let fallback: HTMLElement | null = null
    if (current && box && current.matches(target) && isVisible(current, box)) {
      if (exposed(current, box, surface)) return current
      fallback = current
    }
    for (const element of document.querySelectorAll<HTMLElement>(target)) {
      if (element === current) continue
      const rect = element.getBoundingClientRect()
      if (!isVisible(element, rect)) continue
      if (exposed(element, rect, surface)) return element
      fallback ??= element
    }
    return fallback
  } catch {
    // An invalid selector names nothing.
  }
  return null
}

/** Whether a box overlaps the viewport. */
function inViewport(box: DOMRect): boolean {
  return box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth
}

/** The target's accessible name, as far as a Go to label needs it: `aria-label`, else its text. */
function nameOf(element: HTMLElement): string {
  return (element.getAttribute("aria-label") ?? element.textContent ?? "").trim().replace(
    /\s+/g,
    " ",
  )
}

/** What the coachmark changes on the target, as it was before, so it can be put back. */
interface Saved {
  outline: string
  outlineOffset: string
  describedBy: string | null
}

/** The English words of `Coachmark`, each one a prop of its own. */
const COACHMARK_LABELS: Required<Pick<CoachmarkProps, "closeLabel">> = {
  closeLabel: "Close",
}

/**
 * One hint anchored to one element of the page, shown while the app says `open`. `Tour` walks a
 * list of them; an app that wants a single hint uses this alone.
 *
 * The surface is a `popover="manual"` element, so it sits in the top layer above every stacking
 * context with no portal. It sits beside the target, centred on it, and flips to the opposite side
 * when the asked one has no room. The whole of it stays inside the viewport with an 8 px gutter:
 * near an edge or a corner it shifts along the target instead of running past the edge, and when
 * neither side has room it moves over the target. The place is measured with
 * `getBoundingClientRect()` on every animation frame while the coachmark is shown, so it follows a
 * scroll, a resize, a target that moves and a surface that grows; on a fast scroll it can trail the
 * target by a frame. Below 640 px wide, and when the target is missing, hidden or cannot be
 * scrolled into view, the coachmark is a sheet along the bottom edge instead. A selector that
 * matches several elements prefers an exposed match. If Go to disappears while focused,
 * focus returns to the heading. The target gets an
 * outline and `aria-describedby` while the coachmark is shown, and each goes back to what it was
 * afterwards.
 *
 * The coachmark is not modal: the page stays usable, and Tab is not trapped. Opening it remembers
 * the focused element and focuses the heading; a new step id, target or title focuses it again.
 * Go to is disabled while the target is disabled.
 * The last control, Go to, focuses the target and clicks it, so a link is followed and a button
 * opens what it opens, then asks to close with `"goto"`; that close leaves focus where the click
 * put it. Escape anywhere on the page asks to close, unless something already handled it, a modal
 * dialog is open or the key came from inside a dialog, so Escape meant for a `Modal` closes only
 * that. On any other close, focus goes back to the remembered element, or to the target when that
 * element is gone, but only when focus was in the coachmark, on its target or nowhere: a user who
 * has moved on keeps their place.
 *
 * The dialog is named by its heading and described by its body and `describedBy`. Each step
 * scrolls an off-screen or fully covered target into view and makes room above the sheet when possible.
 * If the page is still running a smooth scroll when the
 * coachmark opens, it re-checks when that glide ends and scrolls the target into view if it is
 * still hidden; any wheel, touch, pointer or key input disarms that re-check, and so do four
 * idle frames, so scrolling away afterwards still works.
 */
export function Coachmark(
  {
    open,
    target,
    stepId,
    title,
    children,
    placement = "bottom",
    onClose,
    closeLabel: closeLabelProp,
    goToLabel: goToLabelProp,
    footer,
    describedBy,
    class: className,
  }: CoachmarkProps,
): JSX.Element {
  const translator = useT()
  const goToLabel = goToLabelProp ??
    ((name: string) =>
      name
        ? translate(translator, "Coachmark.goTo", `Go to ${name}`, { name })
        : translate(translator, "Coachmark.goToHighlighted", "Go to the highlighted control"))
  const { closeLabel } = useLabels(
    "Coachmark",
    COACHMARK_LABELS,
    { closeLabel: closeLabelProp },
  )
  const id = useId()
  const headingId = `${id}-title`
  const bodyId = `${id}-body`
  const hasBody = children != null && children !== false
  const surfaceRef = useRef<HTMLDivElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const goToRef = useRef<HTMLButtonElement>(null)
  /** The target found when the coachmark last opened or moved, or `null` when there is none. */
  const targetRef = useRef<HTMLElement | null>(null)
  const disabled = useSignal(false)
  const mode = useSignal<CoachmarkMode>("sheet")
  const spot = useSignal({ top: 0, left: 0 })
  /** The shown target's name for Go to, or `null` when there is no target to go to. */
  const goToName = useSignal<string | null>(null)
  const openRef = useRef(open)
  openRef.current = open
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  /** Whether the last close asked for was Go to's: that close leaves focus where Go to put it. */
  const wentToRef = useRef(false)
  const requestClose = (reason: CoachmarkCloseReason) => {
    wentToRef.current = reason === "goto"
    onCloseRef.current(reason)
  }

  // Open and close: remember focus on open, hand it back on close. Declared first, so on close it
  // runs while the surface is still shown and on open it records focus before the heading takes it.
  useLayoutEffect(() => {
    if (!open) return
    wentToRef.current = false
    const remembered = document.activeElement
    return () => {
      if (wentToRef.current) return
      const active = document.activeElement
      const surface = surfaceRef.current
      const ours = active === null || active === document.body ||
        (surface !== null && surface.contains(active)) || active === targetRef.current
      if (!ours) return
      const back = remembered instanceof HTMLElement && remembered !== document.body &&
        remembered.isConnected
      if (back) remembered.focus()
      else targetRef.current?.focus()
    }
  }, [open])

  // Show the surface and mark the target, for as long as this target is shown.
  useLayoutEffect(() => {
    const surface = surfaceRef.current
    if (!open || surface === null) return
    try {
      if (!surface.matches(":popover-open")) surface.showPopover()
    } catch {
      // No Popover API: the element is laid out in place, which is still readable.
    }
    let saved: Saved | null = null
    const mark = (element: HTMLElement | null) => {
      const previous = targetRef.current
      if (previous && saved) {
        previous.style.outline = saved.outline
        previous.style.outlineOffset = saved.outlineOffset
        if (saved.describedBy === null) previous.removeAttribute("aria-describedby")
        else previous.setAttribute("aria-describedby", saved.describedBy)
      }
      targetRef.current = element
      goToName.value = element === null ? null : nameOf(element)
      if (!element) return
      saved = {
        outline: element.style.outline,
        outlineOffset: element.style.outlineOffset,
        describedBy: element.getAttribute("aria-describedby"),
      }
      element.style.outline = `2px solid ${TARGET_RING}`
      element.style.outlineOffset = "2px"
      if (hasBody) {
        const before = saved.describedBy
        element.setAttribute("aria-describedby", before ? `${before} ${bodyId}` : bodyId)
      }
    }
    let element = resolveTarget(target, surface)
    mark(element)
    if (element === null) {
      console.warn(
        `Coachmark: no visible target for ${
          typeof target === "string" ? `"${target}"` : "the ref"
        }; showing the step as a sheet.`,
      )
    } else if (!exposed(element, element.getBoundingClientRect(), surface)) {
      element.scrollIntoView({ block: "center", behavior: "instant" })
    }

    // Re-check once an already-running page glide stops, so a smooth scroll started before this
    // step opened cannot leave the target off-screen as a sheet. Disarm on the first user input
    // or after 4 idle frames, so scrolling away afterwards is never undone.
    let armed = element !== null
    let sawScroll = false
    let idleFrames = 0
    const mayScroll = (event: Event) =>
      event.target === document ||
      (event.target instanceof Node && element !== null && event.target.contains(element))
    const onScroll = (event: Event) => {
      if (mayScroll(event)) sawScroll = true
    }
    // Measure after Go to and the step's buttons render. Leave subsequent scrolling to the reader.
    const clearSheet = () => {
      if (!element || innerWidth >= SHEET_BELOW) return
      const box = element.getBoundingClientRect()
      const room = surface.getBoundingClientRect().top
      if (box.bottom > room && room >= box.height && exposed(element, box, surface)) {
        scrollBy({ top: box.top - (room - box.height) / 2, behavior: "instant" })
      }
    }
    const onScrollEnd = (event: Event) => {
      if (!mayScroll(event)) return
      disarm()
      if (element?.isConnected && !exposed(element, element.getBoundingClientRect(), surface)) {
        element.scrollIntoView({ block: "center", behavior: "instant" })
      }
      clearSheet()
    }
    function disarm() {
      if (!armed) return
      armed = false
      document.removeEventListener("scroll", onScroll, true)
      document.removeEventListener("scrollend", onScrollEnd, true)
      globalThis.removeEventListener("wheel", disarm, true)
      globalThis.removeEventListener("touchstart", disarm, true)
      globalThis.removeEventListener("pointerdown", disarm, true)
      globalThis.removeEventListener("keydown", disarm, true)
    }
    if (armed) {
      const options = { capture: true, passive: true }
      document.addEventListener("scroll", onScroll, options)
      document.addEventListener("scrollend", onScrollEnd, options)
      globalThis.addEventListener("wheel", disarm, options)
      globalThis.addEventListener("touchstart", disarm, options)
      globalThis.addEventListener("pointerdown", disarm, options)
      globalThis.addEventListener("keydown", disarm, options)
    }

    // Measured on every frame while shown: a scroll, a resize, a target that moves and a surface
    // that grows all change the place. A cover can move without changing either box.
    let frame = 0
    let width = innerWidth
    // Only watch for DOM changes while waiting for a match. Coalesce changes into the next layout.
    let changed = false
    const observer = new MutationObserver(() => changed = true)
    const watch = () => {
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "style", "hidden"],
      })
    }
    if (!element) watch()
    const layout = () => {
      frame = requestAnimationFrame(layout)
      if (armed && !sawScroll && idleFrames++ >= 4) disarm()
      let at = element?.getBoundingClientRect()
      if (element || changed || width !== innerWidth) {
        changed = false
        element = resolveTarget(target, surface, element, at)
        if (element !== targetRef.current) {
          if (!element && document.activeElement === goToRef.current) {
            headingRef.current?.focus({ preventScroll: true })
          }
          mark(element)
          if (element) observer.disconnect()
          else watch()
          at = element?.getBoundingClientRect()
        }
      }
      width = innerWidth
      disabled.value = element?.matches(":disabled") ?? false
      if (!element || !at || innerWidth < SHEET_BELOW || !inViewport(at)) {
        mode.value = "sheet"
        return
      }
      // As a sheet the surface is as wide as the viewport. Give it the placed layout before its
      // size is read; the render that follows writes the same style with the measured place.
      if (mode.value !== "measured") surface.style.cssText = placedStyle(0, 0)
      const { top, left } = placeCoachmark(
        placement,
        at,
        surface.offsetWidth,
        surface.offsetHeight,
        { width: document.documentElement.clientWidth, height: innerHeight },
        (placement === "start" || placement === "end") &&
          getComputedStyle(element).direction === "rtl",
      )
      mode.value = "measured"
      if (top !== spot.value.top || left !== spot.value.left) spot.value = { top, left }
    }
    layout()
    const reveal = requestAnimationFrame(() => {
      if (armed) clearSheet()
    })

    return () => {
      cancelAnimationFrame(reveal)
      cancelAnimationFrame(frame)
      observer.disconnect()
      disarm()
      mark(null)
      if (!openRef.current) {
        try {
          surface.hidePopover()
        } catch {
          // Not shown, or no Popover API.
        }
      }
    }
  }, [open, target, stepId, placement, hasBody])

  // A new step: focus its heading. After the effect above, so the surface is already shown.
  useLayoutEffect(() => {
    if (open) headingRef.current?.focus({ preventScroll: true })
  }, [open, target, title, stepId])

  // One listener for the component's life, reading `open` at press time (the shape `Tooltip` uses
  // for the race in #252), so an Escape in the same task as opening is not lost.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!coachmarkClosesOnKey(event, openRef.current)) return
      // A dialog's Escape is the dialog's. The dialog may have closed before the key reaches
      // `document`, so a key from inside any dialog is ignored too, not only one while a modal is
      // open.
      if (document.querySelector("dialog:modal") !== null) return
      if (event.target instanceof Element && event.target.closest("dialog") !== null) return
      requestClose("escape")
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])

  // Go to activates the target and asks to close. Focus stays where the target's click left it, so
  // the close does not hand it back. A target that cannot take focus gets a tabindex for as long as
  // it holds focus: taking it away on close would drop focus to the page.
  const goTo = ({ detail, clientX, clientY }: MouseEvent) => {
    const element = resolveTarget(target, surfaceRef.current!, targetRef.current)
    if (!element || element.matches(":disabled")) return
    // The next press can land on a control the target just revealed. Keep focus on the
    // target and swallow repeat clicks at this spot even after the coachmark unmounts.
    if (detail > 0) {
      const guard = new AbortController()
      const options = { capture: true, signal: guard.signal }
      const blockRepeat = (event: MouseEvent) => {
        if (event.type === "click" && event.detail === 0) return
        if (Math.hypot(event.clientX - clientX, event.clientY - clientY) > 6) return
        event.preventDefault()
        event.stopImmediatePropagation()
      }
      document.addEventListener("pointerdown", blockRepeat, options)
      document.addEventListener("click", blockRepeat, options)
      setTimeout(() => guard.abort(), 400)
    }
    if (element.tabIndex < 0 && !element.hasAttribute("tabindex")) {
      element.setAttribute("tabindex", "-1")
      element.addEventListener("blur", () => element.removeAttribute("tabindex"), { once: true })
    }
    element.focus()
    element.click()
    requestClose("goto")
  }

  const style = mode.value === "measured"
    ? placedStyle(spot.value.top, spot.value.left)
    : "inset: auto 0 0 0; width: 100%; max-width: none; margin: 0;"

  return (
    <div
      ref={surfaceRef}
      popover="manual"
      role="dialog"
      aria-modal="false"
      aria-labelledby={headingId}
      aria-describedby={[hasBody ? bodyId : "", describedBy ?? ""].join(" ").trim() || undefined}
      data-coachmark-mode={mode.value}
      style={style}
      class={cn(
        surfaceClasses,
        mode.value === "sheet" && "rounded-b-none border-x-0 border-b-0",
        className,
      )}
    >
      <div class="flex flex-col gap-3">
        <div class="flex items-start justify-between gap-2">
          <h2
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            class="text-base font-semibold"
          >
            {title}
          </h2>
          <Button
            variant="icon"
            size="sm"
            // Gives back what the phone's 44 px target adds, so the cross stays level with the title.
            class="max-sm:-my-2 max-sm:-me-2"
            aria-label={closeLabel}
            title={closeLabel}
            onClick={() => requestClose("close")}
          >
            <IconXMark class="size-4" />
          </Button>
        </div>
        {hasBody && <div id={bodyId} class="text-sm text-muted">{children}</div>}
        {(footer || goToName.value !== null) && (
          <div class="flex flex-col gap-2">
            {footer && <div class="flex flex-wrap items-center gap-2">{footer}</div>}
            {goToName.value !== null && (
              <Button
                ref={goToRef}
                variant="outline"
                size="sm"
                class="self-start"
                disabled={disabled.value}
                onClick={goTo}
              >
                {goToLabel(goToName.value)}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
