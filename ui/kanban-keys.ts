import type { KanbanSlot } from "./kanban-board.tsx"

interface CardKey<Item, Held> {
  key: string
  repeat: boolean
  dragged: boolean
  itemId: string
  held: Held | null
  byId: ReadonlyMap<string, Item>
  onOpen: ((item: Item) => void) | undefined
  nextSlot: (from: KanbanSlot) => KanbanSlot | undefined
}

type Action<Item, Held> =
  | { type: "ignore" | "prevent" | "pick" }
  | { type: "open"; item: Item; onOpen: (item: Item) => void }
  | { type: "drop" | "cancel"; held: Held }
  | { type: "move"; held: Held; at: KanbanSlot }

/** Decide what a handle key does, measuring the board only for possible movement. */
export function kanbanKeyAction<Item, Held extends { itemId: string; at: KanbanSlot }>(
  input: CardKey<Item, Held>,
): Action<Item, Held> {
  if (input.dragged) return { type: "ignore" }
  const { key, repeat, held, itemId, byId, onOpen } = input
  const pick = key === " " || key === "Enter"
  if (held === null || held.itemId !== itemId) {
    if (!pick || repeat) return { type: "ignore" }
    const item = byId.get(itemId)
    if (key === "Enter" && onOpen !== undefined && item !== undefined) {
      return { type: "open", item, onOpen }
    }
    return { type: "pick" }
  }
  if (pick) return repeat ? { type: "prevent" } : { type: "drop", held }
  if (key === "Escape") return { type: "cancel", held }
  const at = input.nextSlot(held.at)
  if (at === undefined) return { type: "ignore" }
  if (at.column === held.at.column && at.index === held.at.index) return { type: "prevent" }
  return { type: "move", held, at }
}
