/**
 * A board of columns whose cards move between and within the columns, by touch, by mouse and by
 * keyboard.
 *
 * The board is controlled: it renders `items` in the order the caller gives, reports every move
 * through the one `onMove` port, and never reorders the caller's data. `moveKanbanItem` applies a
 * reported move to an array of items for a caller that keeps its items in one.
 *
 * Pointer events cover mouse, pen and touch, so no drag library is involved: the same mechanism as
 * `SortableList`. A mouse drag starts once the pointer moves; a finger rests on a card for a
 * moment first, so a finger that moves at once still scrolls the page and the board. The dragged
 * card follows the pointer, a line marks where it would land, and near the board's edges the board
 * scrolls. Every movable card also carries an always-visible Move menu for single-pointer moves
 * up, down or to another column. The keyboard path is a card that is picked up with Space or Enter,
 * moved with the arrow keys and dropped with Space or Enter again; Escape puts it back. A polite
 * live region says what happened at every step.
 */

import { useSignal } from "@preact/signals"
import { cn } from "@spy4x/preact-cn"
import { IconArrowDown, IconArrowUp, IconEllipsisVertical } from "@spy4x/preact-icons"
import type { ComponentChildren, JSX } from "preact"
import { useEffect, useId, useLayoutEffect, useRef } from "preact/hooks"
import { buttonClasses } from "./button.tsx"
import { inlineStep, isRightToLeft } from "./direction.ts"
import { Dropdown, DropdownItem } from "./dropdown.tsx"
import { useLabels } from "./i18n.tsx"
import { edgeScrollStep, scrollPageNearEdge, useKeptFocus, usePointerDrag } from "./pointer-drag.ts"

/** One column of the board. */
export interface KanbanColumn {
  /** Stable identity, unique on the board. Items name their column by it. */
  id: string
  /** The column's visible title, which is also the accessible name of its list. */
  title: string
}

/** The two fields the board reads off an item. The caller's items may carry anything else. */
export interface KanbanItem {
  /** Stable identity, unique on the board. */
  id: string
  /** The `id` of the column the item is in. An item naming no column is not rendered. */
  column: string
}

/** A move the reader asked for, reported through {@link KanbanBoardProps.onMove}. */
export interface KanbanMove {
  /** The moved item's `id`. */
  itemId: string
  /** The column the item was in. */
  fromColumn: string
  /** The item's index in `fromColumn` before the move. */
  fromIndex: number
  /** The column the item goes to; it may be `fromColumn`. */
  toColumn: string
  /**
   * The index the item takes in `toColumn`, counted with the item already taken out of where it
   * was. `0` is the top; the column's length without the item is the bottom.
   */
  toIndex: number
}

/** Where a card is, as the announcements describe it. */
export interface KanbanPlace {
  /** The card's name, from {@link KanbanBoardProps.itemLabel}. */
  item: string
  /** The column's title. */
  column: string
  /** 1-based position in the column. */
  position: number
  /** How many cards the column holds with this one in it. */
  total: number
}

/** Every string the board shows or announces. Each has an English default. */
export interface KanbanBoardLabels {
  /** Accessible name of the board's list of columns. Defaults to `"Board"`. */
  board: string
  /** How a card describes itself instead of "button". Defaults to `"movable card"`. */
  roleDescription: string
  /** The keyboard instructions every card is described by when the board has no `onOpen`. */
  instructions: string
  /** The keyboard instructions every card is described by when `onOpen` is given. */
  instructionsWithOpen: string
  /** Announced when a card is picked up. */
  pickedUp: (place: KanbanPlace) => string
  /** Announced after each arrow key moves a picked-up card. */
  moved: (place: KanbanPlace) => string
  /** Announced when a card is dropped, by keyboard or by mouse. */
  dropped: (place: KanbanPlace) => string
  /** Announced when Escape, or focus leaving the card, puts a picked-up card back. */
  cancelled: (place: KanbanPlace) => string
  /** Accessible name of a card's Move menu trigger and panel. Defaults to `"Move <item>"`. */
  moveMenu?: (item: string) => string
  /** Move-menu item that moves a card one place up in its column. Defaults to `"Move up"`. */
  moveUp?: string
  /** Move-menu item that moves a card one place down in its column. Defaults to `"Move down"`. */
  moveDown?: string
  /** Move-menu item that moves a card to the top of another column. Defaults to `"Move to <column>"`. */
  moveTo?: (column: string) => string
}

/** The English defaults of {@link KanbanBoardLabels}. */
export const defaultKanbanLabels: Required<KanbanBoardLabels> = {
  board: "Board",
  roleDescription: "movable card",
  instructions:
    "Press Space or Enter to pick the card up, arrow keys to move it, Space or Enter to drop it, and Escape to put it back. You can also use its Move menu.",
  instructionsWithOpen:
    "Press Enter or click to open the card, or Space to pick it up. Use the arrow keys to move it, Space to drop it, and Escape to put it back. You can also use its Move menu.",
  pickedUp: (at) => `Picked up ${at.item}. ${at.column}, position ${at.position} of ${at.total}.`,
  moved: (at) => `${at.item}: ${at.column}, position ${at.position} of ${at.total}.`,
  dropped: (at) => `Dropped ${at.item} in ${at.column}, position ${at.position} of ${at.total}.`,
  cancelled: (at) => `${at.item} is back in ${at.column}, position ${at.position} of ${at.total}.`,
  moveMenu: (item) => `Move ${item}`,
  moveUp: "Move up",
  moveDown: "Move down",
  moveTo: (column) => `Move to ${column}`,
}

export interface KanbanBoardProps<Item extends KanbanItem> {
  /** The columns, in the order they are shown. */
  columns: readonly KanbanColumn[]
  /** Every item on the board. Within a column they are shown in this array's order. */
  items: readonly Item[]
  /**
   * A card's body. The board draws the card around it, and the whole card is the control that
   * drags, picks up and opens, so keep the body free of buttons and links.
   */
  renderItem: (item: Item) => ComponentChildren
  /**
   * A card's name for the announcements, such as its title. Required: only the caller knows what
   * a card is called.
   */
  itemLabel: (item: Item) => string
  /** Called once per finished move. The board shows the item where it was until `items` changes. */
  onMove: (move: KanbanMove) => void
  /**
   * Opens a card, for example in an editor. When given, a click that is not a drag opens the card,
   * and Enter opens it while Space still picks it up. Left out, a card cannot be opened: Enter
   * picks it up like Space, and a synthetic click (`detail === 0`) picks it up or drops it while a
   * plain mouse click does nothing.
   */
  onOpen?: (item: Item) => void
  /** Overrides for any of {@link defaultKanbanLabels}. */
  labels?: Partial<KanbanBoardLabels>
  /** The level of each column's heading. Defaults to 3. */
  headingLevel?: 2 | 3 | 4 | 5 | 6
  /** Extra utilities for the root element. */
  class?: string
}

/** A place on the board by indices: which column, and which index in it. */
export interface KanbanSlot {
  /** Index into the board's columns. */
  column: number
  /** Index in that column, counted without the card being moved. */
  index: number
}

/**
 * Where an arrow key sends a picked-up card.
 *
 * Up and Down step within the column; Left and Right go to the next column over at the same index,
 * or its bottom when it is shorter. In a right-to-left board, where the first column is on the
 * right, Left goes to the next column and Right to the previous one. A card at an edge stays where
 * it is. Pure and exported so the key map is testable without a browser.
 *
 * @param key `KeyboardEvent.key`.
 * @param from Where the card is now.
 * @param lengths How many cards each column holds without the card being moved.
 * @param rtl Whether the board lays out right to left. Defaults to `false`.
 * @returns The new slot, the same slot at an edge, or `undefined` for a key the board does not use.
 */
export function nextKanbanSlot(
  key: string,
  from: KanbanSlot,
  lengths: readonly number[],
  rtl = false,
): KanbanSlot | undefined {
  const clampIn = (column: number, index: number) => ({
    column,
    index: Math.min(Math.max(index, 0), lengths[column] ?? 0),
  })
  const step = inlineStep(key, rtl)
  if (step !== 0) {
    const column = from.column + step
    return column >= 0 && column < lengths.length ? clampIn(column, from.index) : from
  }
  switch (key) {
    case "ArrowUp":
      return clampIn(from.column, from.index - 1)
    case "ArrowDown":
      return clampIn(from.column, from.index + 1)
    default:
      return undefined
  }
}

/**
 * Apply a reported move to an array of items, returning a new array.
 *
 * The moved item gets `toColumn` as its column and lands where it becomes the `toIndex`-th item of
 * that column; every other item keeps its relative order. An unknown `itemId` returns a copy.
 *
 * @param items The items as the board was given them.
 * @param move What {@link KanbanBoardProps.onMove} reported.
 * @returns The items after the move.
 */
export function moveKanbanItem<Item extends KanbanItem>(
  items: readonly Item[],
  move: KanbanMove,
): Item[] {
  const moving = items.find((item) => item.id === move.itemId)
  if (moving === undefined) return [...items]
  const rest = items.filter((item) => item.id !== move.itemId)
  let seen = 0
  let insertAt = -1
  let afterLast = -1
  rest.forEach((item, index) => {
    if (item.column !== move.toColumn) return
    if (seen === move.toIndex && insertAt === -1) insertAt = index
    seen++
    afterLast = index + 1
  })
  if (insertAt === -1) insertAt = afterLast === -1 ? rest.length : afterLast
  rest.splice(insertAt, 0, { ...moving, column: move.toColumn })
  return rest
}

/** A card picked up by keyboard: where it came from and where it is shown now. */
interface Lifted {
  itemId: string
  from: KanbanSlot
  at: KanbanSlot
  /** {@link layoutOf} the board at pick-up: the slots mean nothing once it changes. */
  layout: string
}

/**
 * A card being dragged by a pointer: where its floating copy is drawn, and where it would land.
 *
 * The copy is `position: fixed`, outside the board's scrolling list, so the board neither clips it
 * nor grows its scroll area to make room for it.
 */
interface Dragged {
  itemId: string
  from: KanbanSlot
  /** {@link layoutOf} the board when the drag started. */
  layout: string
  /** The slot the drop indicator marks, or `null` while the pointer is off the board. */
  over: KanbanSlot | null
  /** The floating copy's top-left corner and width, in viewport pixels. */
  left: number
  top: number
  width: number
  /** Where the pointer holds the card, from the card's top-left corner. */
  grabX: number
  grabY: number
}

/** How long a finger rests on a card before it lifts, in milliseconds. Moving sooner scrolls. */
const TOUCH_HOLD = 250

const rootClass = "relative"
const boardClass = "flex items-start gap-4 overflow-x-auto p-1"
const columnClass = "flex min-w-60 flex-1 shrink-0 flex-col gap-2 rounded-lg bg-canvas p-2"
const headingClass =
  "flex items-center justify-between gap-2 px-1 text-sm font-semibold text-foreground"
const countClass = "text-xs font-normal text-muted"
const listClass = "flex min-h-16 flex-col gap-2"
const cardSurfaceClass =
  "flex items-start gap-0 rounded-md border border-subtle bg-surface shadow-raised transition-shadow"
const cardHandleClass =
  "cursor-grab select-none min-w-0 flex-1 break-words rounded-md text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus"
// An outline, not a ring: `shadow-popover` sets the whole box-shadow, which would drop a ring.
const cardLiftedClass = "shadow-popover outline-2 outline-(--color-selected-text)"
/** The card left in place while its copy is dragged: it marks where the card came from. */
const cardDraggedClass = "opacity-50"
const cardCopyClass = "pointer-events-none fixed z-50 cursor-grabbing"
const indicatorClass = "h-0.5 shrink-0 rounded-full bg-(--color-selected-text)"

/**
 * The items of each column in the caller's order, and each item's slot, built in one O(C + N)
 * pass. First occurrence wins if duplicate item ids appear.
 */
function indexKanbanItems<Item extends KanbanItem>(
  columns: readonly KanbanColumn[],
  items: readonly Item[],
): { lists: Item[][]; slotById: Map<string, KanbanSlot> } {
  const lists: Item[][] = columns.map(() => [])
  const colIndex = new Map<string, number>()
  for (let i = 0; i < columns.length; i++) {
    if (!colIndex.has(columns[i].id)) colIndex.set(columns[i].id, i)
  }
  const slotById = new Map<string, KanbanSlot>()
  for (const item of items) {
    const column = colIndex.get(item.column)
    if (column === undefined) continue
    const list = lists[column]
    const index = list.length
    list.push(item)
    if (!slotById.has(item.id)) slotById.set(item.id, { column, index })
  }
  return { lists, slotById }
}

/**
 * The board's layout as one string: the column ids in order, then each item's id and column in
 * the caller's order. Any card added, removed, moved or reordered, or any column added, removed or
 * reordered, changes it; a change to anything else an item carries does not.
 */
function layoutOf(columns: readonly KanbanColumn[], items: readonly KanbanItem[]): string {
  return JSON.stringify([columns.map((column) => column.id), items.map((it) => [it.id, it.column])])
}

/**
 * Kanban board: columns of cards that move between and within the columns by mouse, touch and
 * keyboard, controlled through the one `onMove` port; the module doc has the whole contract.
 *
 * Markup: a list of columns named by `labels.board`, each column a list named by its heading.
 * Every card is focusable, carries `aria-roledescription` and is described by the instructions.
 * While a card is picked up by keyboard, the board shows it at its new place before any `onMove`;
 * while one is dragged, it follows the pointer and a line marks where it would land. Once dropped,
 * the board shows the caller's `items` again and keeps focus on the card wherever they put it.
 */
export function KanbanBoard<Item extends KanbanItem>(
  {
    columns,
    items,
    renderItem,
    itemLabel,
    onMove,
    onOpen,
    labels,
    headingLevel = 3,
    class: className,
  }: KanbanBoardProps<Item>,
): JSX.Element {
  const text = useLabels<Required<KanbanBoardLabels>>("KanbanBoard", defaultKanbanLabels, labels, {
    pickedUp: "values",
    moved: "values",
    dropped: "values",
    cancelled: "values",
    moveMenu: ["item"],
    moveTo: ["column"],
  })
  const id = useId()
  const instructionsId = `kanban-${id}-instructions`
  const rootRef = useRef<HTMLDivElement>(null)
  const lifted = useSignal<Lifted | null>(null)
  const dragged = useSignal<Dragged | null>(null)
  const announcement = useSignal("")
  /** The latest dragged card, for window listeners that outlive a render. */
  const draggedRef = useRef<Dragged | null>(null)
  /** Which control of the kept card receives focus after a remount. */
  const focusTargetRef = useRef<"handle" | "move">("handle")
  /** Card whose Move button is waiting for a newly mounted Dropdown to upgrade. */
  const pendingMoveFocusRef = useRef<string | null>(null)
  const restoreObserverRef = useRef<MutationObserver | null>(null)
  const setDragged = (next: Dragged | null) => {
    draggedRef.current = next
    dragged.value = next
  }
  const currentLifted = lifted.value
  const currentDragged = dragged.value

  const { lists, slotById } = indexKanbanItems(columns, items)
  const layout = layoutOf(columns, items)
  const byId = new Map(items.map((item) => [item.id, item]))
  /** Column lengths with `itemId` taken out. */
  const lengthsWithout = (itemId: string) => {
    const slot = slotById.get(itemId)
    return lists.map((list, column) => list.length - (slot?.column === column ? 1 : 0))
  }

  const placeOf = (itemId: string, slot: KanbanSlot): KanbanPlace => {
    const item = byId.get(itemId)
    return {
      item: item === undefined ? itemId : itemLabel(item),
      column: columns[slot.column]?.title ?? "",
      position: slot.index + 1,
      total: (lengthsWithout(itemId)[slot.column] ?? 0) + 1,
    }
  }

  /** Report a move when it changes anything, and return whether it changed. */
  const reportMove = (itemId: string, from: KanbanSlot, to: KanbanSlot) => {
    const fromColumn = columns[from.column]?.id
    const toColumn = columns[to.column]?.id
    const moved = from.column !== to.column || from.index !== to.index
    if (moved && fromColumn !== undefined && toColumn !== undefined) {
      onMove({ itemId, fromColumn, fromIndex: from.index, toColumn, toIndex: to.index })
    }
  }

  /** Report a move when it changes anything, and announce the drop either way. */
  const finish = (itemId: string, from: KanbanSlot, to: KanbanSlot) => {
    reportMove(itemId, from, to)
    announcement.value = text.dropped(placeOf(itemId, to))
  }

  /** Move a card through its Move menu, keeping focus on that card's Move button. */
  const moveByMenu = (itemId: string, to: KanbanSlot) => {
    const from = slotById.get(itemId)
    if (from === undefined) return
    if (lifted.value !== null) lifted.value = null
    focusTargetRef.current = "move"
    pendingMoveFocusRef.current = itemId
    focus.keep(itemId)
    reportMove(itemId, from, to)
    announcement.value = text.moved(placeOf(itemId, to))
  }

  /** The board's own scrolling list of columns. */
  const boardOf = () => (rootRef.current?.firstElementChild as HTMLElement | null) ?? null
  /** A card's outer `<li>` surface, for measuring the floating drag copy's exact box. */
  const itemOf = (itemId: string) =>
    rootRef.current?.querySelector<HTMLElement>(
      `[data-kanban-item="${CSS.escape(itemId)}"]`,
    ) ?? null
  /** A card's movable handle element, wherever the board shows it. */
  const handleOf = (itemId: string) =>
    rootRef.current?.querySelector<HTMLElement>(
      `[data-kanban-item="${CSS.escape(itemId)}"] [data-kanban-handle]`,
    ) ?? null
  /** A card's focusable control (handle or Move button), wherever the board shows it. */
  const cardOf = (itemId: string) =>
    focusTargetRef.current === "move"
      ? rootRef.current?.querySelector<HTMLElement>(
        `[data-kanban-item="${
          CSS.escape(itemId)
        }"] [data-kanban-move] button[aria-haspopup="menu"]`,
      ) ?? null
      : handleOf(itemId)

  /**
   * The card to keep focused while it is picked up and after a drop or Move-menu choice, until
   * focus moves somewhere else. A card moved to another column is a new element there, so focus
   * is put back on it.
   */
  const focus = useKeptFocus(cardOf)
  useEffect(() => () => restoreObserverRef.current?.disconnect(), [])
  useLayoutEffect(() => {
    restoreObserverRef.current?.disconnect()
    restoreObserverRef.current = null
    focus.restore()
    const pendingId = pendingMoveFocusRef.current
    const root = rootRef.current
    if (pendingId === null) return
    if (
      focusTargetRef.current !== "move" || !focus.isKept(pendingId) || !byId.has(pendingId) ||
      root === null
    ) {
      pendingMoveFocusRef.current = null
      return
    }
    if (cardOf(pendingId) !== null) {
      pendingMoveFocusRef.current = null
      return
    }
    // A card moved to another column mounts a fresh Dropdown whose first commit renders its
    // <details> fallback; retry once Dropdown upgrades it to the trigger button.
    const observer = new MutationObserver(() => {
      if (focusTargetRef.current !== "move" || !focus.isKept(pendingId)) {
        pendingMoveFocusRef.current = null
        observer.disconnect()
        restoreObserverRef.current = null
        return
      }
      if (cardOf(pendingId) === null) return
      focus.restore()
      pendingMoveFocusRef.current = null
      observer.disconnect()
      restoreObserverRef.current = null
    })
    observer.observe(root, { childList: true, subtree: true })
    restoreObserverRef.current = observer
  })

  /** Put a picked-up card back where it came from. */
  const cancel = (from: Lifted) => {
    lifted.value = null
    announcement.value = text.cancelled(placeOf(from.itemId, from.from))
  }

  /** The latest render's picked-up card and `cancel`, for the blur handler's deferred read. */
  const latest = useRef({ lifted: currentLifted, cancel })
  latest.current = { lifted: currentLifted, cancel }

  /**
   * Focus leaving a card handle: a picked-up card is put back (Tab, or a click anywhere else), and
   * a card waiting to be refocused after a drop is forgotten. `useKeptFocus` says why a task later.
   */
  const onCardBlur = (itemId: string) => {
    const held = currentLifted !== null && currentLifted.itemId === itemId
    if (!held && !(focusTargetRef.current === "handle" && focus.isKept(itemId))) return
    focus.blurred(itemId, () => {
      const { lifted: now, cancel: putBack } = latest.current
      if (now !== null && now.itemId === itemId) putBack(now)
    })
  }

  /** Focus leaving a card's Move menu wrapper forgets the kept Move target. */
  const onMoveFocusOut = (event: FocusEvent, itemId: string) => {
    if (focusTargetRef.current !== "move" || !focus.isKept(itemId)) return
    const current = event.currentTarget
    const next = event.relatedTarget
    if (current instanceof Node && next instanceof Node && current.contains(next)) return
    focus.blurred(itemId, () => {})
  }

  /** Pick up a card by keyboard or synthetic click. */
  const pickUp = (itemId: string) => {
    const slot = slotById.get(itemId)
    if (slot === undefined) return
    focusTargetRef.current = "handle"
    focus.keep(itemId)
    lifted.value = { itemId, from: slot, at: slot, layout }
    announcement.value = text.pickedUp(placeOf(itemId, slot))
  }

  /** Drop the currently picked-up card. */
  const dropHeld = (held: Lifted) => {
    focusTargetRef.current = "handle"
    focus.keep(held.itemId)
    lifted.value = null
    finish(held.itemId, held.from, held.at)
  }

  const onCardClick = (event: MouseEvent, itemId: string) => {
    if (draggedRef.current !== null) return
    const held = lifted.value
    if (onOpen !== undefined) {
      if (held?.itemId === itemId) {
        if (event.detail === 0) dropHeld(held)
        return
      }
      const item = byId.get(itemId)
      if (item !== undefined) onOpen(item)
      return
    }
    if (event.detail !== 0) return
    if (held === null) pickUp(itemId)
    else if (held.itemId === itemId) dropHeld(held)
  }

  const onCardKeyDown = (event: KeyboardEvent, itemId: string) => {
    if (draggedRef.current !== null) return
    const pick = event.key === " " || event.key === "Enter"
    const held = lifted.value
    if (held === null || held.itemId !== itemId) {
      if (!pick || event.repeat) return
      const item = byId.get(itemId)
      if (event.key === "Enter" && onOpen !== undefined && item !== undefined) {
        event.preventDefault()
        onOpen(item)
        return
      }
      event.preventDefault()
      pickUp(itemId)
      return
    }
    if (pick) {
      event.preventDefault()
      if (event.repeat) return
      dropHeld(held)
      return
    }
    if (event.key === "Escape") {
      // Escape stays with the board, so a dialog around it does not close too.
      event.preventDefault()
      event.stopPropagation()
      focusTargetRef.current = "handle"
      focus.keep(itemId)
      cancel(held)
      return
    }
    const rtl = isRightToLeft(event.currentTarget as Element)
    const next = nextKanbanSlot(event.key, held.at, lengthsWithout(itemId), rtl)
    if (next === undefined) return
    event.preventDefault()
    if (next.column === held.at.column && next.index === held.at.index) return
    lifted.value = { ...held, at: next }
    announcement.value = text.moved(placeOf(itemId, next))
  }

  /**
   * The slot under viewport point (`x`, `y`): the column nearest across, and in it the place
   * before the first card whose middle is below. `null` when the point is off the board.
   */
  const slotAt = (x: number, y: number, itemId: string): KanbanSlot | null => {
    const board = boardOf()
    if (board === null) return null
    const area = board.getBoundingClientRect()
    if (x < area.left || x > area.right || y < area.top || y > area.bottom) return null
    const columnElements = [...board.querySelectorAll<HTMLElement>(":scope > [data-kanban-column]")]
    let column = -1
    let nearest = Infinity
    columnElements.forEach((element, index) => {
      const box = element.getBoundingClientRect()
      const distance = x < box.left ? box.left - x : x > box.right ? x - box.right : 0
      if (distance < nearest) {
        nearest = distance
        column = index
      }
    })
    if (column === -1) return null
    const cards = [...columnElements[column].querySelectorAll<HTMLElement>("[data-kanban-item]")]
      .filter((card) => card.dataset.kanbanItem !== itemId)
    const index = cards.filter((card) => {
      const box = card.getBoundingClientRect()
      return box.top + box.height / 2 < y
    }).length
    return { column, index }
  }

  /** Follow the pointer at viewport (`x`, `y`): where the card is drawn and where it would land. */
  const follow = (x: number, y: number) => {
    const now = draggedRef.current
    if (now === null) return
    const left = Math.round(x - now.grabX)
    const top = Math.round(y - now.grabY)
    const over = slotAt(x, y, now.itemId)
    const moved = over?.column !== now.over?.column || over?.index !== now.over?.index
    if (!moved && left === now.left && top === now.top) return
    if (moved && over !== null) announcement.value = text.moved(placeOf(now.itemId, over))
    setDragged({ ...now, over, left, top })
  }

  /** End a drag: a card released over the board lands there, anywhere else it goes back. */
  const release = (itemId: string, land: boolean) => {
    const now = draggedRef.current
    setDragged(null)
    focusTargetRef.current = "handle"
    focus.keep(itemId)
    if (now === null) return
    if (land && now.over !== null) finish(itemId, now.from, now.over)
    else announcement.value = text.cancelled(placeOf(itemId, now.from))
  }

  const drag = usePointerDrag({
    start: (itemId, x, y) => {
      const slot = slotById.get(itemId)
      const itemEl = itemOf(itemId)
      const card = handleOf(itemId)
      if (slot === undefined || itemEl === null || card === null || lifted.value !== null) {
        return false
      }
      focusTargetRef.current = "handle"
      const box = itemEl.getBoundingClientRect()
      focus.forget()
      // A touch never focuses the card it drags; the drop keeps focus on it.
      card.focus({ preventScroll: true })
      setDragged({
        itemId,
        from: slot,
        layout,
        over: slot,
        left: box.left,
        top: box.top,
        width: box.width,
        grabX: x - box.left,
        grabY: y - box.top,
      })
      announcement.value = text.pickedUp(placeOf(itemId, slot))
      return true
    },
    move: follow,
    drop: (itemId) => release(itemId, true),
    cancel: (itemId) => release(itemId, false),
    // Scroll the board sideways near its left and right edges, and the page near its top and bottom.
    frame: (x, y) => {
      const board = boardOf()
      if (board === null) return
      const area = board.getBoundingClientRect()
      const step = board.scrollWidth > board.clientWidth
        ? edgeScrollStep(x, area.left, area.right)
        : 0
      if (step !== 0) board.scrollBy({ left: step, behavior: "instant" })
      if (scrollPageNearEdge(board, y) || step !== 0) follow(x, y)
    },
  }, { hold: TOUCH_HOLD, area: rootRef })

  // The caller changed the columns or the cards under a held card, as a live update or a filter
  // does: its slots no longer mean anything, so the hold ends and the card shows where the new
  // data puts it. A layout effect, so it runs in the same commit, before any later key or pointer.
  useLayoutEffect(() => {
    const held = draggedRef.current ?? lifted.value
    if (held === null || held.layout === layout) return
    drag.end()
    setDragged(null)
    lifted.value = null
    const slot = slotById.get(held.itemId)
    if (slot !== undefined) {
      focusTargetRef.current = "handle"
      focus.keep(held.itemId)
    }
    announcement.value = slot === undefined ? "" : text.cancelled(placeOf(held.itemId, slot))
  }, [layout])

  // What each column shows: the caller's order, with a keyboard-lifted card moved to where it is.
  // A lift from before the layout changed is ignored until the effect above ends it.
  const shown: Item[][] = lists.map((list) => [...list])
  if (currentLifted !== null && currentLifted.layout === layout) {
    const card = byId.get(currentLifted.itemId)
    if (card !== undefined) {
      shown[currentLifted.from.column] = shown[currentLifted.from.column].filter((item) =>
        item.id !== card.id
      )
      shown[currentLifted.at.column].splice(currentLifted.at.index, 0, card)
    }
  }

  const Heading = `h${headingLevel}` as "h3"
  const draggedItem = currentDragged === null ? undefined : byId.get(currentDragged.itemId)
  const draggedHasMove = currentDragged !== null &&
    (columns.length > 1 || (lists[currentDragged.from.column]?.length ?? 0) > 1)

  return (
    <div ref={rootRef} class={cn(rootClass, currentDragged !== null && "select-none", className)}>
      <ul aria-label={text.board} class={boardClass}>
        {columns.map((column, columnIndex) => {
          const titleId = `kanban-${id}-column-${columnIndex}`
          const cards = shown[columnIndex]
          const indicatorAt = currentDragged?.over?.column === columnIndex
            ? currentDragged.over.index
            : -1
          let beforeIndicator = 0
          const rows: ComponentChildren[] = []
          for (const item of cards) {
            if (item.id !== currentDragged?.itemId) {
              if (beforeIndicator === indicatorAt) {
                rows.push(<Indicator key="indicator" />)
              }
              beforeIndicator++
            }
            const isLifted = currentLifted?.itemId === item.id
            const isDragged = currentDragged?.itemId === item.id
            const restSlot = slotById.get(item.id)
            const cardColumnIndex = restSlot?.column ?? columnIndex
            const cardIndex = restSlot?.index ?? 0
            const cardColumnLength = lists[cardColumnIndex]?.length ?? 0
            const hasMove = columns.length > 1 || cardColumnLength > 1
            const moveMenuLabel = text.moveMenu(itemLabel(item))
            rows.push(
              <li
                key={item.id}
                data-kanban-item={item.id}
                class={cn(
                  cardSurfaceClass,
                  isLifted && cardLiftedClass,
                  isDragged && cardDraggedClass,
                )}
              >
                <div
                  data-kanban-handle=""
                  role="button"
                  tabIndex={0}
                  aria-pressed={isLifted || isDragged ? "true" : "false"}
                  aria-roledescription={text.roleDescription}
                  aria-describedby={hasMove || onOpen !== undefined ? instructionsId : undefined}
                  class={cn(cardHandleClass, hasMove ? "py-3 ps-3 pe-1" : "p-3")}
                  onKeyDown={(event) =>
                    onCardKeyDown(event, item.id)}
                  onClick={(event) =>
                    onCardClick(event, item.id)}
                  onBlur={() => onCardBlur(item.id)}
                  onPointerDown={(event) => {
                    if (lifted.value === null) drag.onPointerDown(event, item.id)
                  }}
                  // A long press on a touch screen would otherwise open the browser's menu.
                  onContextMenu={(event) => {
                    if (drag.pressing()) event.preventDefault()
                  }}
                >
                  {renderItem(item)}
                </div>
                {hasMove && (
                  <span
                    data-kanban-move=""
                    class="shrink-0 sm:p-1"
                    onFocusOut={(event) => onMoveFocusOut(event, item.id)}
                  >
                    <Dropdown
                      trigger={<IconEllipsisVertical class="size-5" aria-hidden="true" />}
                      triggerClasses={buttonClasses("icon", "md")}
                      triggerLabel={moveMenuLabel}
                      menuLabel={moveMenuLabel}
                      horizontal="end"
                    >
                      {cardColumnLength > 1 && (
                        <>
                          <DropdownItem
                            disabled={cardIndex === 0}
                            onClick={() =>
                              moveByMenu(item.id, {
                                column: cardColumnIndex,
                                index: cardIndex - 1,
                              })}
                          >
                            <IconArrowUp class="size-4 shrink-0" aria-hidden="true" />
                            {text.moveUp}
                          </DropdownItem>
                          <DropdownItem
                            disabled={cardIndex === cardColumnLength - 1}
                            onClick={() =>
                              moveByMenu(item.id, {
                                column: cardColumnIndex,
                                index: cardIndex + 1,
                              })}
                          >
                            <IconArrowDown class="size-4 shrink-0" aria-hidden="true" />
                            {text.moveDown}
                          </DropdownItem>
                          {columns.length > 1 && <hr class="my-1 border-t border-subtle" />}
                        </>
                      )}
                      {columns.map((targetColumn, targetIndex) =>
                        targetIndex === cardColumnIndex ? null : (
                          <DropdownItem
                            key={targetColumn.id}
                            onClick={() => moveByMenu(item.id, { column: targetIndex, index: 0 })}
                          >
                            {text.moveTo(targetColumn.title)}
                          </DropdownItem>
                        )
                      )}
                    </Dropdown>
                  </span>
                )}
              </li>,
            )
          }
          if (indicatorAt !== -1 && beforeIndicator === indicatorAt) {
            rows.push(<Indicator key="indicator" />)
          }
          return (
            <li key={column.id} data-kanban-column={column.id} class={columnClass}>
              <Heading class={headingClass}>
                <span id={titleId}>{column.title}</span>
                <span class={countClass}>{lists[columnIndex].length}</span>
              </Heading>
              <ul aria-labelledby={titleId} data-kanban-list="" class={listClass}>
                {rows}
              </ul>
            </li>
          )
        })}
      </ul>
      {draggedItem !== undefined && currentDragged !== null && (
        <div
          aria-hidden="true"
          data-kanban-dragging=""
          class={cn(cardSurfaceClass, cardLiftedClass, cardCopyClass)}
          style={{
            left: currentDragged.left,
            top: currentDragged.top,
            width: currentDragged.width,
          }}
        >
          <div
            class={cn(
              "min-w-0 flex-1 break-words text-sm text-foreground",
              draggedHasMove ? "py-3 ps-3 pe-1" : "p-3",
            )}
          >
            {renderItem(draggedItem)}
          </div>
          {draggedHasMove && <span aria-hidden="true" class="w-11 shrink-0" />}
        </div>
      )}
      <span id={instructionsId} class="sr-only">
        {onOpen === undefined ? text.instructions : text.instructionsWithOpen}
      </span>
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-kanban-live=""
        class="sr-only"
      >
        {announcement.value}
      </div>
    </div>
  )
}

/** The line that marks where a dragged card would land. Hidden from assistive technology. */
function Indicator(): JSX.Element {
  return <li aria-hidden="true" data-kanban-indicator="" class={indicatorClass} />
}
