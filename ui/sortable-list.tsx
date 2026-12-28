/**
 * A vertical list whose items move by dragging a handle, on touch screens and with a mouse, by an
 * always-visible Move menu, and by keyboard.
 *
 * The list is controlled: it renders `items` in the order the caller gives, reports a finished move
 * through the one `onMove(from, to)` port, and never reorders the caller's data.
 *
 * Pointer events cover mouse, pen and touch, so no drag library is involved. A drag starts only on
 * an item's handle, the one element with `touch-action: none`, so a finger anywhere else on the
 * list still scrolls the page. While an item is held, the other rows slide out of its way with CSS
 * transforms and nothing in the DOM moves until the drop; near the edge of the scrolling area the
 * area scrolls. Lists with two or more items also show a Move menu on each row for single-pointer
 * moves up or down. The keyboard path is the handle: Space or Enter picks the item up, the arrow
 * keys move it, Space or Enter drops it and Escape puts it back. A polite live region says what
 * happened at every step.
 */

import { useSignal } from "@preact/signals"
import { cn } from "@spy4x/preact-cn"
import { IconArrowDown, IconArrowUp, IconBars3, IconEllipsisVertical } from "@spy4x/preact-icons"
import type { ComponentChildren, JSX } from "preact"
import { useId, useLayoutEffect, useRef } from "preact/hooks"
import { buttonClasses } from "./button.tsx"
import { Dropdown, DropdownItem } from "./dropdown.tsx"
import { scrollPageNearEdge, useKeptFocus, usePointerDrag } from "./pointer-drag.ts"
import { useLabels } from "./i18n.tsx"

export { edgeScrollStep } from "./pointer-drag.ts"

/** The one field the list reads off an item. The caller's items may carry anything else. */
export interface SortableItem {
  /** Stable identity, unique in the list. */
  id: string
}

/** Where an item is, as the announcements describe it. */
export interface SortablePlace {
  /** The item's name, from {@link SortableListProps.itemLabel}. */
  item: string
  /** 1-based position in the list. */
  position: number
  /** How many items the list holds. */
  total: number
}

/** Every string the list shows to assistive technology. Each has an English default. */
export interface SortableListLabels {
  /** Accessible name of an item's handle. Defaults to `Reorder <item>`. */
  handle: (item: string) => string
  /** The keyboard instructions every handle is described by. */
  instructions: string
  /** Announced when an item is picked up, by keyboard or by a drag. */
  pickedUp: (place: SortablePlace) => string
  /** Announced each time a held item reaches a new position. */
  moved: (place: SortablePlace) => string
  /** Announced when a held item is dropped. */
  dropped: (place: SortablePlace) => string
  /** Announced when Escape, a cancelled touch or focus leaving the handle puts an item back. */
  cancelled: (place: SortablePlace) => string
  /** Accessible name of an item's Move menu trigger and panel. Defaults to `"Move <item>"`. */
  moveMenu?: (item: string) => string
  /** Move-menu item that moves an item one place up. Defaults to `"Move up"`. */
  moveUp?: string
  /** Move-menu item that moves an item one place down. Defaults to `"Move down"`. */
  moveDown?: string
}

/** The English defaults of {@link SortableListLabels}. */
export const defaultSortableListLabels: Required<SortableListLabels> = {
  handle: (item) => `Reorder ${item}`,
  instructions:
    "Press Space or Enter to pick the item up. Use the arrow keys to move it, Space or Enter to drop it, and Escape to cancel. You can also use its Move menu.",
  pickedUp: (at) => `Picked up ${at.item}, position ${at.position} of ${at.total}.`,
  moved: (at) => `Moved ${at.item} to position ${at.position} of ${at.total}.`,
  dropped: (at) => `Dropped ${at.item} at position ${at.position} of ${at.total}.`,
  cancelled: (at) => `Cancelled. ${at.item} is back at position ${at.position} of ${at.total}.`,
  moveMenu: (item) => `Move ${item}`,
  moveUp: "Move up",
  moveDown: "Move down",
}

export interface SortableListProps<Item extends SortableItem> {
  /** The items, in the order they are shown. */
  items: readonly Item[]
  /** An item's body, drawn beside its handle. It may hold its own buttons and links. */
  renderItem: (item: Item) => ComponentChildren
  /**
   * An item's name for its handle and the announcements, such as its title. Required: only the
   * caller knows what an item is called.
   */
  itemLabel: (item: Item) => string
  /**
   * Called once per finished move that changes the order. `from` is the item's index before the
   * move and `to` its index after it, so `items.splice(to, 0, ...items.splice(from, 1))` applies
   * it. The list shows the caller's order again right after the drop.
   */
  onMove: (from: number, to: number) => void
  /** Overrides for any of {@link defaultSortableListLabels}. */
  labels?: Partial<SortableListLabels>
  /** Extra utilities for the root element. */
  class?: string
}

/** One row's place inside the list, measured when an item is picked up. */
export interface SortableBox {
  /** Distance from the list's top edge to the row's top edge, in pixels. */
  top: number
  /** The row's height, in pixels. */
  height: number
}

/**
 * The index a held item would drop at, from where its middle is now.
 *
 * Counts the other rows whose middle is above the held item's middle. Pure and exported so the
 * drop rule is testable without a browser.
 *
 * @param boxes Every row's box as measured at pick-up, in list order.
 * @param from The held item's index.
 * @param center The held item's middle now, in the same coordinates as `boxes`.
 * @returns The index the item takes once dropped.
 */
export function sortableTarget(
  boxes: readonly SortableBox[],
  from: number,
  center: number,
): number {
  let to = 0
  boxes.forEach((box, index) => {
    if (index !== from && box.top + box.height / 2 < center) to++
  })
  return to
}

/**
 * How far each row is shifted while the item at `from` is shown at `to`.
 *
 * The rows between the two places slide by the held row's height plus the gap between rows, and
 * the held row lands where its new neighbours leave room. Pure and exported so the layout rule is
 * testable without a browser.
 *
 * @param boxes Every row's box as measured at pick-up, in list order.
 * @param from The held item's index.
 * @param to Where it is shown now.
 * @returns One vertical offset in pixels per row, in list order.
 */
export function sortableOffsets(
  boxes: readonly SortableBox[],
  from: number,
  to: number,
): number[] {
  const offsets = boxes.map(() => 0)
  const held = boxes[from]
  if (held === undefined || to === from || boxes[to] === undefined) return offsets
  const gap = boxes.length > 1 ? boxes[1].top - (boxes[0].top + boxes[0].height) : 0
  const step = held.height + gap
  if (to > from) {
    for (let index = from + 1; index <= to; index++) offsets[index] = -step
    offsets[from] = boxes[to].top + boxes[to].height - (held.top + held.height)
  } else {
    for (let index = to; index < from; index++) offsets[index] = step
    offsets[from] = boxes[to].top - held.top
  }
  return offsets
}

/** An item held by keyboard (`pointer` is `null`) or by a drag. */
interface Held {
  id: string
  from: number
  to: number
  boxes: SortableBox[]
  /** The items' ids at pick-up, joined: a different order or membership invalidates the indexes. */
  order: string
  /** For a drag, how far the held row follows the pointer from where it was; `null` by keyboard. */
  pointer: number | null
}

const listClass = "flex flex-col gap-2"
const rowClass =
  "relative flex items-center gap-2 rounded-md border border-subtle bg-surface p-1 text-sm text-foreground"
const rowSlideClass = "transition-transform duration-150 motion-reduce:transition-none"
const rowHeldClass = "z-10 shadow-popover ring-2 ring-(--color-selected-text)"
const handleClass =
  "inline-flex size-11 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-md text-muted hover:bg-canvas hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus"
const bodyClass = "min-w-0 flex-1"

/** The items' ids in order, as one string to compare. */
function orderOf(items: readonly SortableItem[]): string {
  return items.map((item) => item.id).join("\n")
}

/**
 * A list whose items are reordered by dragging a handle, by touch or mouse, through its Move menu,
 * or from the keyboard.
 *
 * The module doc says how each path works.
 *
 * Markup: a `<ul>` of rows, each a handle `<button>` named by `labels.handle` and described by the
 * instructions, then the caller's `renderItem` body, and (when there are two or more items) a Move
 * menu named by `labels.moveMenu`. A held item is shown at its new place before any `onMove`; once
 * dropped, the list shows the caller's `items` again and keeps focus on the control used to move
 * it.
 */
export function SortableList<Item extends SortableItem>(
  { items, renderItem, itemLabel, onMove, labels, class: className }: SortableListProps<Item>,
): JSX.Element {
  const text = useLabels<Required<SortableListLabels>>(
    "SortableList",
    defaultSortableListLabels,
    labels,
    {
      handle: ["item"],
      pickedUp: "values",
      moved: "values",
      dropped: "values",
      cancelled: "values",
      moveMenu: ["item"],
    },
  )
  const instructionsId = `sortable-${useId()}-instructions`
  const listRef = useRef<HTMLUListElement>(null)
  const held = useSignal<Held | null>(null)
  const announcement = useSignal("")
  /** The latest held item, for window listeners and timers that outlive a render. */
  const heldRef = useRef<Held | null>(null)
  /** Which control of the kept item receives focus after a reorder or cancel. */
  const focusTargetRef = useRef<"handle" | "move">("handle")
  /** Where the drag began inside the list, in pixels from its top edge; `null` with no drag. */
  const startInList = useRef<number | null>(null)
  /** The latest render's props, for listeners that outlive the render that added them. */
  const latest = useRef({ items, itemLabel, onMove, text })
  latest.current = { items, itemLabel, onMove, text }
  const currentHeld = held.value

  const setHeld = (next: Held | null) => {
    heldRef.current = next
    held.value = next
  }

  const placeOf = (id: string, index: number): SortablePlace => {
    const { items, itemLabel } = latest.current
    const item = items.find((candidate) => candidate.id === id)
    return {
      item: item === undefined ? id : itemLabel(item),
      position: index + 1,
      total: items.length,
    }
  }

  const handleOf = (id: string) =>
    listRef.current?.querySelector<HTMLElement>(
      `[data-sortable-item="${CSS.escape(id)}"] [data-sortable-handle]`,
    ) ?? null

  const controlOf = (id: string) =>
    focusTargetRef.current === "move"
      ? listRef.current?.querySelector<HTMLElement>(
        `[data-sortable-item="${
          CSS.escape(id)
        }"] [data-sortable-move] button[aria-haspopup="menu"]`,
      ) ?? null
      : handleOf(id)

  /** The control to keep focused after a drop, menu move or cancel, until focus leaves. */
  const focus = useKeptFocus(controlOf)

  /** Every row's box relative to the list's top edge, in list order. */
  const measure = (): SortableBox[] => {
    const list = listRef.current
    if (list === null) return []
    const top = list.getBoundingClientRect().top
    return [...list.querySelectorAll<HTMLElement>(":scope > [data-sortable-item]")].map((row) => {
      const box = row.getBoundingClientRect()
      return { top: box.top - top, height: box.height }
    })
  }

  const pickUp = (id: string, pointer: number | null): boolean => {
    const { items } = latest.current
    const from = items.findIndex((item) => item.id === id)
    const boxes = measure()
    if (from === -1 || boxes.length !== items.length) return false
    setHeld({ id, from, to: from, boxes, order: orderOf(items), pointer })
    announcement.value = latest.current.text.pickedUp(placeOf(id, from))
    return true
  }

  /** Show the held item at `to`, announcing it when that is a new place. */
  const moveTo = (to: number, pointer: number | null) => {
    const now = heldRef.current
    if (now === null) return
    if (to !== now.to) announcement.value = latest.current.text.moved(placeOf(now.id, to))
    if (to !== now.to || pointer !== now.pointer) setHeld({ ...now, to, pointer })
  }

  /** Drop the held item: report the move when it changes the order, and announce the drop. */
  const drop = () => {
    const now = heldRef.current
    if (now === null) return
    setHeld(null)
    announcement.value = latest.current.text.dropped(placeOf(now.id, now.to))
    if (now.to !== now.from) latest.current.onMove(now.from, now.to)
  }

  /** Put the held item back where it was, reporting nothing. */
  const cancel = () => {
    const now = heldRef.current
    if (now === null) return
    setHeld(null)
    announcement.value = latest.current.text.cancelled(placeOf(now.id, now.from))
  }

  // The caller changed the list under a held item: its indexes no longer mean anything. A layout
  // effect, so the check runs in the same commit and never lands after a later pick-up.
  const order = orderOf(items)
  useLayoutEffect(() => {
    const now = heldRef.current
    if (now === null || now.order === order) return
    drag.end()
    cancel()
  }, [order])

  // After a drop, menu move or cancel the caller's new order can re-insert the row, which takes
  // focus off its control: put it back. A keyboard-held row also stays in view as it moves.
  useLayoutEffect(() => {
    if (currentHeld !== null && currentHeld.pointer === null) {
      handleOf(currentHeld.id)?.scrollIntoView?.({ block: "nearest" })
      return
    }
    focus.restore()
  })

  /**
   * Focus leaving a handle: a keyboard-held item is put back (Tab, or a click elsewhere), and a
   * handle waiting to be refocused after a drop is forgotten. `useKeptFocus` says why a task later.
   */
  const onHandleBlur = (id: string) => {
    const now = heldRef.current
    const keyboardHeld = now !== null && now.pointer === null && now.id === id
    if (!keyboardHeld && !(focusTargetRef.current === "handle" && focus.isKept(id))) return
    focus.blurred(id, () => {
      const still = heldRef.current
      if (still !== null && still.pointer === null && still.id === id) cancel()
    })
  }

  /** Focus leaving an item's Move menu wrapper forgets the kept Move target. */
  const onMoveFocusOut = (event: FocusEvent, id: string) => {
    if (focusTargetRef.current !== "move" || !focus.isKept(id)) return
    const current = event.currentTarget
    const next = event.relatedTarget
    if (current instanceof Node && next instanceof Node && current.contains(next)) return
    focus.blurred(id, () => {})
  }

  /** Move an item through its Move menu, keeping focus on that item's Move trigger. */
  const moveByMenu = (id: string, from: number, to: number) => {
    if (to === from || to < 0 || to >= latest.current.items.length) return
    if (heldRef.current !== null) {
      drag.end()
      setHeld(null)
    }
    focusTargetRef.current = "move"
    focus.keep(id)
    announcement.value = latest.current.text.moved(placeOf(id, to))
    latest.current.onMove(from, to)
  }

  const onHandleKeyDown = (event: KeyboardEvent, id: string) => {
    const now = heldRef.current
    const pick = event.key === " " || event.key === "Enter"
    if (now === null) {
      if (!pick) return
      event.preventDefault()
      if (event.repeat) return
      focusTargetRef.current = "handle"
      focus.forget()
      pickUp(id, null)
      return
    }
    if (now.id !== id || now.pointer !== null) return
    if (pick) {
      event.preventDefault()
      if (event.repeat) return
      focusTargetRef.current = "handle"
      focus.keep(id)
      drop()
      return
    }
    if (event.key === "Escape") {
      // Escape stays with the list, so a dialog around it does not close too.
      event.preventDefault()
      event.stopPropagation()
      focusTargetRef.current = "handle"
      focus.keep(id)
      cancel()
      return
    }
    const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0
    if (step === 0) return
    event.preventDefault()
    moveTo(Math.min(Math.max(now.to + step, 0), now.boxes.length - 1), null)
  }

  /**
   * A click with no pointer behind it (`detail` 0) is how a screen reader in its default reading
   * mode presses a button, so it picks the item up and, once moved, drops it. Keyboard Space and
   * Enter are handled on keydown and never get here; a mouse click is a press without a drag.
   */
  const onHandleClick = (event: MouseEvent, id: string) => {
    if (event.detail !== 0) return
    const now = heldRef.current
    if (now === null) {
      focusTargetRef.current = "handle"
      focus.forget()
      pickUp(id, null)
      return
    }
    if (now.id !== id || now.pointer !== null) return
    focusTargetRef.current = "handle"
    focus.keep(id)
    drop()
  }

  /** Follow the pointer at viewport height `y`: the held row's offset and its drop index. */
  const follow = (y: number) => {
    const now = heldRef.current
    const list = listRef.current
    if (now === null || startInList.current === null || list === null) return
    const box = now.boxes[now.from]
    const last = now.boxes[now.boxes.length - 1]
    const offset = Math.min(
      Math.max(y - list.getBoundingClientRect().top - startInList.current, -box.top),
      last.top + last.height - box.height - box.top,
    )
    moveTo(sortableTarget(now.boxes, now.from, box.top + offset + box.height / 2), offset)
  }

  const drag = usePointerDrag({
    start: (id, _x, y) => {
      const list = listRef.current
      if (list === null || !pickUp(id, 0)) return false
      focusTargetRef.current = "handle"
      focus.forget()
      // A touch never focuses the button it drags; the drop keeps focus on this handle.
      handleOf(id)?.focus({ preventScroll: true })
      startInList.current = y - list.getBoundingClientRect().top
      return true
    },
    move: (_x, y) => follow(y),
    drop: (id) => {
      startInList.current = null
      focusTargetRef.current = "handle"
      focus.keep(id)
      drop()
    },
    cancel: (id) => {
      startInList.current = null
      focusTargetRef.current = "handle"
      focus.keep(id)
      cancel()
    },
    // Scroll the nearest scrolling area while the pointer is near its edge, one step per frame.
    frame: (_x, y) => {
      const list = listRef.current
      if (list !== null && scrollPageNearEdge(list, y)) follow(y)
    },
  })

  const onHandlePointerDown = (event: PointerEvent, id: string) => {
    if (heldRef.current === null) drag.onPointerDown(event, id)
  }

  const offsets = currentHeld === null
    ? []
    : sortableOffsets(currentHeld.boxes, currentHeld.from, currentHeld.to)
  if (currentHeld !== null && currentHeld.pointer !== null) {
    offsets[currentHeld.from] = currentHeld.pointer
  }
  const dragging = currentHeld !== null && currentHeld.pointer !== null
  const hasMove = items.length >= 2

  return (
    <div class={cn(dragging && "select-none", className) || undefined}>
      <ul ref={listRef} class={listClass}>
        {items.map((item, index) => {
          const isHeld = currentHeld?.id === item.id
          const offset = offsets[index] ?? 0
          const moveMenuLabel = text.moveMenu(itemLabel(item))
          return (
            <li
              key={item.id}
              data-sortable-item={item.id}
              class={cn(
                rowClass,
                !hasMove && "pe-3",
                !(isHeld && dragging) && rowSlideClass,
                isHeld && rowHeldClass,
              )}
              style={offset === 0 ? undefined : { transform: `translateY(${offset}px)` }}
            >
              <button
                type="button"
                data-sortable-handle=""
                aria-label={text.handle(itemLabel(item))}
                aria-describedby={instructionsId}
                aria-pressed={isHeld ? "true" : "false"}
                class={cn(handleClass, dragging && "cursor-grabbing")}
                onKeyDown={(event) => onHandleKeyDown(event, item.id)}
                onPointerDown={(event) => onHandlePointerDown(event, item.id)}
                onClick={(event) => onHandleClick(event, item.id)}
                // A long press on a touch screen would otherwise open the browser's menu mid-drag.
                onContextMenu={(event) => event.preventDefault()}
                onBlur={() => onHandleBlur(item.id)}
              >
                <IconBars3 class="size-5" />
              </button>
              <div class={bodyClass}>{renderItem(item)}</div>
              {hasMove && (
                <span
                  data-sortable-move=""
                  class="shrink-0"
                  onFocusOut={(event) => onMoveFocusOut(event, item.id)}
                >
                  <Dropdown
                    trigger={<IconEllipsisVertical class="size-5" aria-hidden="true" />}
                    triggerClasses={buttonClasses("icon", "md")}
                    triggerLabel={moveMenuLabel}
                    menuLabel={moveMenuLabel}
                    horizontal="end"
                    vertical={index === items.length - 1 ? "up" : "auto"}
                  >
                    <DropdownItem
                      disabled={index === 0}
                      onClick={() => moveByMenu(item.id, index, index - 1)}
                    >
                      <IconArrowUp class="size-4 shrink-0" aria-hidden="true" />
                      {text.moveUp}
                    </DropdownItem>
                    <DropdownItem
                      disabled={index === items.length - 1}
                      onClick={() => moveByMenu(item.id, index, index + 1)}
                    >
                      <IconArrowDown class="size-4 shrink-0" aria-hidden="true" />
                      {text.moveDown}
                    </DropdownItem>
                  </Dropdown>
                </span>
              )}
            </li>
          )
        })}
      </ul>
      <span id={instructionsId} class="sr-only">{text.instructions}</span>
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-sortable-live=""
        class="sr-only"
      >
        {announcement.value}
      </div>
    </div>
  )
}
