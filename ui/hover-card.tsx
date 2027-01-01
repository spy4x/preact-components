import { cn } from "@spy4x/preact-cn"
import { useSignal } from "@preact/signals"
import type { ComponentChildren, JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { viewportBottom } from "./dropdown-flip.ts"
import { placeHoverCard } from "./hover-card-place.ts"
import { isImeKeyPress } from "./ime.ts"

export interface HoverCardProps {
  /**
   * The caller's own focusable link or button, such as a name in a list. It is rendered as it is,
   * and gets `aria-keyshortcuts="i"` once hydrated.
   */
  trigger: ComponentChildren
  /** The card: the thing's name as a title, a few facts, up to three ghost-button actions. */
  children: ComponentChildren
  /** The card's accessible name, such as the thing's name. Required: only the caller knows it. */
  label: string
  /** Utilities added to the card's visible panel, merged with `cn`. */
  class?: string
  /** `data-e2e` on the card. */
  dataE2E?: string
}

/** How long the pointer rests on the trigger before the card opens, in milliseconds. */
const OPEN_DELAY = 400
/** How long the pointer stays off both the trigger and the card before it closes. */
const CLOSE_DELAY = 300
/** Marks every hover card, so opening one finds and closes another without shared state. */
const CARD_SELECTOR = "[data-hover-card]"
/** The controls `i` can move focus to, in document order. */
const FOCUSABLE =
  "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])"

/**
 * The top-layer box. Transparent, with `py-2` of hoverable padding on both sides: the bridge the
 * pointer crosses between the trigger and the panel. The browser's own popover box (inset, margin,
 * border, padding, background) is reset; `top` and `left` are set when it opens. It fades in over
 * 150 ms and out over 100 ms, and not at all under reduced motion.
 */
const cardClasses =
  "fixed inset-auto m-0 w-72 max-w-[calc(100vw-2rem)] overflow-visible border-0 bg-transparent p-0 py-2 text-start text-sm font-normal whitespace-normal text-foreground outline-hidden opacity-0 transition-[opacity,display,overlay] transition-discrete duration-100 ease-out open:opacity-100 open:duration-150 starting:open:opacity-0 motion-reduce:transition-none"

/** The visible panel, the surface of `Dropdown`'s menu. */
const panelClasses =
  "rounded-md bg-surface pc-focus-offset-surface p-3 shadow-popover ring-1 ring-subtle"

/**
 * A small card of facts and quick actions for a named thing in a list, shown when a mouse or pen
 * rests on its name. Never the only way to an action: touch never opens it, so the row's own menu
 * has the same actions.
 *
 * - **Mouse or pen:** it opens once the pointer has rested on the trigger for 400 ms, counted from
 *   the last movement, so a pointer sweeping down a list opens nothing; nothing opens while a
 *   button is held or the page scrolls. It closes 300 ms after the pointer leaves both the trigger
 *   and the card; the card's transparent padding bridges the gap between them. Once one card is
 *   open, moving onto another trigger opens that one at once and closes the first.
 * - **Touch** never opens it, decided per event from `pointerType`: a tap follows the trigger.
 * - **Keyboard:** focus alone never opens it. `i` on the focused trigger, with no modifier and not
 *   during IME composition, opens it and moves focus to its first control. Escape closes it,
 *   claims the press so an enclosing `Modal` stays open, and returns focus to the trigger when
 *   focus was in the card. Focus leaving the trigger and the card, as Tab past the last control
 *   does, closes it.
 *
 * The card is a non-modal `role="dialog"` named by `label`, in the browser's top layer
 * (`popover="manual"`), so a scrolling table cannot clip it. It sits below the trigger,
 * start-aligned, flips above it by `Dropdown`'s rule, shifts sideways into the viewport, and closes
 * when anything scrolls, handing focus back to the trigger as Escape does. Rendered on the server, and in a browser without the Popover API, there is
 * no card: the trigger is a plain link.
 */
export function HoverCard(
  { trigger, children, label, class: className, dataE2E }: HoverCardProps,
): JSX.Element {
  const live = useSignal(false)
  const rootRef = useRef<HTMLSpanElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const openTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const triggerElement = () => {
    const first = rootRef.current?.firstElementChild
    return first instanceof HTMLElement && first !== cardRef.current ? first : null
  }
  const isOpen = () => cardRef.current?.matches(":popover-open") === true
  const stopTimers = () => {
    clearTimeout(openTimer.current)
    clearTimeout(closeTimer.current)
  }
  const hide = () => {
    stopTimers()
    if (isOpen()) cardRef.current?.hidePopover()
  }
  const show = () => {
    stopTimers()
    const card = cardRef.current
    const anchor = triggerElement()
    if (!card || !anchor || isOpen()) return
    for (const other of document.querySelectorAll<HTMLElement>(`${CARD_SELECTOR}:popover-open`)) {
      other.hidePopover()
    }
    card.showPopover()
    const page = document.documentElement
    const { top, left } = placeHoverCard(
      anchor.getBoundingClientRect(),
      card.offsetWidth,
      card.offsetHeight,
      { width: page.clientWidth, height: viewportBottom(page) },
      getComputedStyle(anchor).direction === "rtl",
    )
    card.style.top = `${top}px`
    card.style.left = `${left}px`
  }

  // Once, for the component's life, reading the card's state at event time. Capture phase, so
  // Escape is claimed before a `Modal` around the card hears it, and a scroll inside any box, such
  // as a table scrolling sideways, is seen too.
  // Both close the card and, when focus was in it, hand focus back to the trigger rather than lose
  // it to the page.
  useEffect(() => {
    const dismiss = () => {
      const inside = cardRef.current?.contains(document.activeElement) === true
      hide()
      if (inside) triggerElement()?.focus({ preventScroll: true })
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || isImeKeyPress(event) || !isOpen()) return
      event.preventDefault()
      event.stopPropagation()
      dismiss()
    }
    const onScroll = () => {
      clearTimeout(openTimer.current)
      if (isOpen()) dismiss()
    }
    document.addEventListener("keydown", onKey, true)
    document.addEventListener("scroll", onScroll, true)
    live.value = "showPopover" in HTMLElement.prototype
    return () => {
      document.removeEventListener("keydown", onKey, true)
      document.removeEventListener("scroll", onScroll, true)
      stopTimers()
    }
  }, [])

  useEffect(() => {
    if (live.value) triggerElement()?.setAttribute("aria-keyshortcuts", "i")
  }, [live.value])

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === "touch") return
    if (cardRef.current?.contains(event.target as Node)) return
    clearTimeout(closeTimer.current)
    if (isOpen()) return
    clearTimeout(openTimer.current)
    if (event.buttons !== 0) return
    if (document.querySelector(`${CARD_SELECTOR}:popover-open`)) show()
    else openTimer.current = setTimeout(show, OPEN_DELAY)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey
    if (event.key !== "i" || !plain || isImeKeyPress(event)) return
    if (event.target !== triggerElement()) return
    event.preventDefault()
    show()
    const card = cardRef.current
    const first = card?.querySelector<HTMLElement>(FOCUSABLE) ?? card
    first?.focus({ preventScroll: true })
  }

  return (
    <span
      ref={rootRef}
      class="contents"
      onPointerMove={onPointerMove}
      onPointerEnter={(event) => event.pointerType !== "touch" && clearTimeout(closeTimer.current)}
      onPointerLeave={(event) => {
        if (event.pointerType === "touch") return
        clearTimeout(openTimer.current)
        if (isOpen()) closeTimer.current = setTimeout(hide, CLOSE_DELAY)
      }}
      onPointerDown={() => clearTimeout(openTimer.current)}
      onKeyDown={onKeyDown}
      onFocusOut={(event) => {
        const next = event.relatedTarget
        if (next instanceof Node && rootRef.current?.contains(next)) return
        hide()
      }}
    >
      {trigger}
      {live.value && (
        <div
          ref={cardRef}
          popover="manual"
          role="dialog"
          aria-label={label}
          tabIndex={-1}
          data-hover-card=""
          data-e2e={dataE2E}
          class={cardClasses}
        >
          <div class={cn(panelClasses, className)}>{children}</div>
        </div>
      )}
    </span>
  )
}
