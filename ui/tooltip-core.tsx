import { type Signal, useSignal } from "@preact/signals"
import type { JSX } from "preact"
import { useEffect, useId, useLayoutEffect, useMemo, useRef } from "preact/hooks"
import { hintBubbleClasses, shiftIntoView } from "./hint-bubble.ts"
import { isPlainEscape } from "./ime.ts"
import type { TooltipPlacement, TooltipProps } from "./tooltip.tsx"

/**
 * The trigger wrapper. A named group, `group/tooltip`, which the surface's `group-hover/tooltip:`
 * answers to: an unnamed `group-hover:` matches a hover on any
 * ancestor `.group`, so a caller's hoverable card would show every hint inside it.
 */
const triggerBase =
  "relative inline-flex cursor-help rounded-sm group/tooltip focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden"

/**
 * The anchored surface: where the hint sits, when it is revealed, and the bridge that reaches it.
 *
 * `opacity-0` + `invisible` rather than `hidden`: a `display: none` surface is pruned from the
 * accessibility tree, so `aria-describedby` would have nothing to resolve. `visibility: hidden`
 * also takes the surface out of hit testing, so a hint that is not shown catches no pointer and no
 * click anywhere in its box, bridge included.
 *
 * The surface is transparent and carries no padding of its own beyond that bridge; everything a
 * reader sees is {@link bubbleBase} inside it. The surface **does** take pointer events, which is
 * the point of it: it is a descendant of the trigger wrapper, so a pointer resting on the hint
 * keeps the wrapper's `:hover` and the hint stays up long enough to be read.
 */
const surfaceBase =
  "absolute z-50 w-max max-w-xs transition-opacity duration-150 group-hover/tooltip:visible group-hover/tooltip:opacity-100"

/**
 * The visible bubble, inside the surface.
 *
 * Background, padding, rounding and shadow live here rather than on the surface, which is what
 * lets the gap between trigger and bubble be the surface's padding instead of a margin. A margin
 * would leave dead space between the two, and a pointer crossing dead space leaves the wrapper:
 * the hint would vanish on the way to it, which is no better than not being hoverable at all.
 */
const bubbleBase = hintBubbleClasses

/** The first focusable element inside a `focusable={false}` wrapper, which takes the description. */
const controlSelector =
  "button, a[href], input, select, textarea, summary, [tabindex]:not([tabindex='-1'])"

/** Centred on the trigger in either direction: the half-width shift swaps sign under `rtl:`. */
const centred = "start-1/2 -translate-x-1/2 [&:dir(rtl)]:translate-x-1/2"

/**
 * Where the surface sits, and which of its sides carries the bridge back to the trigger.
 *
 * The padding is the gap: `pb-2` on a surface anchored above the trigger puts 8px of transparent,
 * hoverable surface between the bubble's bottom edge and the trigger's top edge, so the two boxes
 * touch and the pointer never leaves the wrapper on its way from one to the other.
 */
const placementClasses: Record<TooltipPlacement, string> = {
  top: `bottom-full ${centred} pb-2`,
  end: "top-1/2 start-full -translate-y-1/2 ps-2",
  bottom: `top-full ${centred} pt-2`,
  start: "top-1/2 end-full -translate-y-1/2 pe-2",
  right: "top-1/2 start-full -translate-y-1/2 ps-2",
  left: "top-1/2 end-full -translate-y-1/2 pe-2",
}

/**
 * Whether a key press hides the hint: an Escape the input method did not take, while it is shown.
 *
 * A `Tooltip` claims the press that does: it is stopped at the trigger, so one Escape does one
 * thing. An anchored hint is passive and lets it through.
 *
 * @param event The key press.
 * @param visible Whether the hint is up: the trigger is hovered or focused and not dismissed.
 */
export function hidesHint(
  event: Pick<KeyboardEvent, "key" | "isComposing" | "keyCode">,
  visible: boolean,
): boolean {
  return visible && isPlainEscape(event)
}

/** Listens on the document in the capture phase, and returns the function that stops. */
function capture<K extends keyof DocumentEventMap>(
  type: K,
  listener: (event: DocumentEventMap[K]) => void,
): () => void {
  document.addEventListener(type, listener, true)
  return () => document.removeEventListener(type, listener, true)
}

/**
 * `Tooltip`'s whole behaviour, with the function that joins its classes passed in as `merge`.
 *
 * A module of its own, not exported from the package: `Tooltip` passes `cn`, so a caller's `class`
 * and `contentClass` replace the utilities they conflict with, and `CommandPalette` passes `join`,
 * which keeps `tailwind-merge` out of its island bundle. Behaviour and limits: `Tooltip`'s doc.
 */
export function TooltipCore(
  {
    merge,
    children,
    content,
    ariaLabel,
    label,
    placement = "top",
    focusable = true,
    class: className,
    contentClass,
    anchored = false,
  }: Omit<TooltipProps, "ariaLabel" | "label"> & {
    /**
     * A wrapper with no box, so the control is laid out as if it were not wrapped: for a
     * `focusable={false}` hint. The surface is rendered hidden until first engaged, then placed over
     * the control, or under it when there is no room above. `placement` and `class` are ignored, and
     * no `content` means no surface.
     *
     * It is passive: it takes no pointer and no Escape, and only keyboard focus (`:focus-visible`) or
     * a hovering pointer shows it. It is not drawn while its control scrolls or is out of view.
     */
    anchored?: boolean
    /**
     * The wrapper's name; see `Tooltip`'s. Optional here, for a `focusable={false}` hint that only
     * repeats what its control already says: left out, the group has no name and the control no
     * description, so a screen reader says the name once.
     */
    ariaLabel?: string
    /** Deprecated alias of `ariaLabel`. */
    label?: string
    merge: (...classes: (string | undefined)[]) => string
  },
): JSX.Element {
  const name = ariaLabel ?? label
  const tooltipId = useId()
  const hovered = useSignal(false)
  const focused = useSignal(false)
  const dismissed = useSignal(false)
  const wrapperRef = useRef<HTMLElement>(null)
  const surfaceRef = useRef<HTMLSpanElement>(null)
  const enabled = !anchored || !!content
  // Counts engagements from nothing; each one measures the bubble again, after the render that may
  // have just un-hidden a dismissed surface.
  const engagements = useSignal(0)
  // The part of an anchored hint's control that is in view; null when none is, or while it scrolls.
  const place = useSignal<DOMRectReadOnly | null>(null)
  const inView = place.value

  // A press outside the wrapper never bubbles through it. Do not retain its target.
  const hidingPresses = useMemo(() => new WeakSet<KeyboardEvent>(), [])

  // The set is stable, so this attaches once on mount rather than reacting to
  // whether the trigger is engaged, and reads the signals straight off at press time instead of
  // closing over a render's value of that condition. The capture phase runs before any control
  // inside the trigger can stop the press, so a Combobox closing its list still hides the hint.
  // See `Tooltip`'s "Dismissible" bullet.
  useEffect(() => {
    const dismiss = (event: KeyboardEvent) => {
      const visible = !!surfaceRef.current && (hovered.value || focused.value) && !dismissed.value
      if (!hidesHint(event, visible)) return
      dismissed.value = true
      if (!anchored) hidingPresses.add(event)
    }
    return capture("keydown", dismiss)
  }, [])

  /**
   * Mark one channel — the pointer or focus — engaged.
   *
   * A dismissed hint comes back only when the trigger is engaged again from nothing, so releasing
   * one channel while the other still holds it does not resurrect it: hovering a focused trigger,
   * pressing Escape and then moving the pointer away leaves the hint dismissed.
   *
   * @param channel The signal for the channel that just engaged.
   */
  const engage = (channel: Signal<boolean>) => {
    if (!hovered.value && !focused.value) {
      dismissed.value = false
      place.value = null
      engagements.value++
    }
    channel.value = true
  }

  // Slide the surface sideways so the bubble fits the viewport, before the browser paints it. The
  // bubble is measured where its anchor puts it, with no slide, so a hint that fits again after a
  // resize goes back to centre. A `transform` rather than `translate`: the anchor utilities already
  // set `translate`, and the two properties add up.
  const engagement = engagements.value
  useLayoutEffect(() => {
    const surface = surfaceRef.current
    const bubble = surface?.firstElementChild
    if (engagement === 0 || !surface || !bubble) return
    surface.style.transform = ""
    const box = bubble.getBoundingClientRect()
    const width = document.documentElement.clientWidth
    if (!anchored) {
      const shift = shiftIntoView(box.left, box.right, width)
      if (shift !== 0) surface.style.transform = `translateX(${shift}px)`
      return
    }
    if (!inView) return
    const own = surface.getBoundingClientRect()
    const x = inView.left + (inView.width - own.width) / 2 - own.left
    const shift = shiftIntoView(box.left + x, box.right + x, width)
    const top = inView.top < own.height ? inView.bottom : inView.top - own.height
    surface.style.transform = `translate(${x + shift}px, ${top - own.top}px)`
  }, [engagement, enabled, inView])

  const engaged = anchored && (hovered.value || focused.value)
  const hidden = dismissed.value || (anchored && !(engaged && inView))

  // An anchored surface does not follow its control by CSS. A scroll of a box around the control
  // hides it until the scroll ends and the control is seen again; a parent's new render looks again
  // too. Captured, because an element's scroll does not bubble.
  useLayoutEffect(() => {
    if (!engaged) return
    const control = wrapperRef.current!.firstElementChild!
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
  }, [engaged, engagement, anchored && children])

  // With `focusable={false}` the description goes on the caller's control, not on the group. It is
  // added to the ids the control already has and taken off again when the hint is dismissed.
  useEffect(() => {
    if (focusable || hidden || name === undefined) return
    const control = wrapperRef.current?.querySelector(controlSelector)
    if (!control) return
    const own = control.getAttribute("aria-describedby")
    control.setAttribute("aria-describedby", own ? `${own} ${tooltipId}` : tooltipId)
    return () => {
      if (own === null) control.removeAttribute("aria-describedby")
      else control.setAttribute("aria-describedby", own)
    }
  }, [focusable, hidden, name, tooltipId])

  const surface = enabled && (
    <span
      ref={surfaceRef}
      id={tooltipId}
      role="tooltip"
      hidden={hidden}
      class={merge(
        surfaceBase,
        focused.value ? "visible opacity-100" : "invisible opacity-0",
        anchored ? "pointer-events-none top-0 start-0 py-2" : placementClasses[placement],
        contentClass,
      )}
    >
      <span class={bubbleBase}>{content}</span>
    </span>
  )
  const wrapper = {
    class: anchored ? "contents group/tooltip" : merge(triggerBase, className),
    "aria-label": name,
    onPointerEnter: () => engage(hovered),
    onPointerLeave: () => hovered.value = false,
    onFocusIn: (event: FocusEvent) => {
      if (event.target instanceof Element && event.target.matches(":focus-visible")) engage(focused)
    },
    // A button reached by Tab can keep :focus-visible through a click without another focus event.
    onPointerDownCapture: (event: PointerEvent) => {
      if (event.pointerType === "touch") return
      if (document.activeElement?.matches("button, a[href], summary, [role=button]")) {
        focused.value = false
      }
    },
    // A tap can focus a button without :focus-visible. Check where focus landed after the tap.
    onClickCapture: (event: MouseEvent) => {
      if (
        !anchored && event instanceof PointerEvent && event.pointerType === "touch" &&
        event.currentTarget instanceof Element && event.currentTarget.matches(":focus-within")
      ) engage(focused)
    },
    onFocusOut: () => focused.value = false,
    // Bubble phase, so it runs before a `Modal` or `Drawer` around the trigger hears the press.
    onKeyDown: (event: KeyboardEvent) => {
      if (!hidingPresses.delete(event) || !focused.value) return
      event.preventDefault()
      event.stopPropagation()
    },
  }

  if (!focusable) {
    return (
      <span ref={wrapperRef} role={anchored ? undefined : "group"} {...wrapper}>
        {children}
        {surface}
      </span>
    )
  }

  return (
    <button type="button" aria-describedby={hidden ? undefined : tooltipId} {...wrapper}>
      {children}
      {surface}
    </button>
  )
}
