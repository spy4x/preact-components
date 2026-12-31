import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import {
  KanbanBoard,
  type KanbanColumn,
  type KanbanItem,
  moveKanbanItem,
  nextKanbanSlot,
} from "./kanban-board.tsx"
import { kanbanKeyAction } from "./kanban-keys.ts"

interface Task extends KanbanItem {
  title: string
}

const columns: KanbanColumn[] = [
  { id: "todo", title: "To do" },
  { id: "doing", title: "Doing" },
  { id: "done", title: "Done" },
]

const tasks: Task[] = [
  { id: "a", column: "todo", title: "Alpha" },
  { id: "b", column: "doing", title: "Beta" },
  { id: "c", column: "todo", title: "Gamma" },
]

function board(extra: Partial<Parameters<typeof KanbanBoard<Task>>[0]> = {}): string {
  return render(
    <KanbanBoard
      columns={columns}
      items={tasks}
      renderItem={(task) => <span>{task.title}</span>}
      itemLabel={(task) => task.title}
      onMove={() => {}}
      {...extra}
    />,
  )
}

/** The markup of the column whose `data-kanban-column` is `id`, up to the next column. */
function columnHtml(html: string, id: string): string {
  const start = html.indexOf(`data-kanban-column="${id}"`)
  const next = html.indexOf("data-kanban-column=", start + 1)
  return html.slice(start, next === -1 ? undefined : next)
}

describe("KanbanBoard", () => {
  it("renders the columns as a named list of lists, each named by its heading", () => {
    const html = board()

    expect(html).toContain('<ul aria-label="Board"')
    for (const column of columns) {
      const markup = columnHtml(html, column.id)
      const titleId = markup.match(/<span id="([^"]+)">([^<]+)<\/span>/)
      expect(titleId?.[2]).toBe(column.title)
      expect(markup).toContain(`<ul aria-labelledby="${titleId?.[1]}"`)
    }
  })

  it("puts each item in its column, in the order of the items array", () => {
    const html = board()

    const todo = columnHtml(html, "todo")
    expect(todo.indexOf(">Alpha<")).toBeGreaterThan(-1)
    expect(todo.indexOf(">Gamma<")).toBeGreaterThan(todo.indexOf(">Alpha<"))
    expect(columnHtml(html, "doing")).toContain(">Beta<")
    expect(columnHtml(html, "todo")).not.toContain(">Beta<")
  })

  it("renders an empty column with its list, so it can take a drop", () => {
    const done = columnHtml(board(), "done")

    expect(done).toContain("data-kanban-list")
    expect(done).not.toContain("data-kanban-item")
  })

  it("shows each column's count next to its title", () => {
    const html = board()

    expect(columnHtml(html, "todo")).toMatch(/To do<\/span><span[^>]*>2<\/span>/)
    expect(columnHtml(html, "done")).toMatch(/Done<\/span><span[^>]*>0<\/span>/)
  })

  it("makes every card a focusable control described by the instructions, with no native drag", () => {
    const html = board()
    const handles = html.match(/<div data-kanban-handle[^>]*>/g) ?? []
    const instructions = html.match(/<span id="([^"]+)" class="sr-only">Press Space or Enter/)

    expect(handles.length).toBe(3)
    expect(instructions).not.toBeNull()
    for (const handle of handles) {
      expect(handle).toContain('role="button"')
      expect(handle).toContain('tabindex="0"')
      // Native drag and drop does not start from a touch on most phones; pointer events do.
      expect(handle).not.toContain("draggable")
      expect(handle).toContain('aria-roledescription="movable card"')
      expect(handle).toContain(`aria-describedby="${instructions?.[1]}"`)
    }
  })

  it("renders an empty polite live region for the announcements, as SortableList does", () => {
    expect(board()).toContain(
      '<div role="status" aria-live="polite" aria-atomic="true" data-kanban-live class="sr-only"></div>',
    )
  })

  it("takes its visible and announced strings from labels", () => {
    const html = board({
      labels: { board: "Tafel", roleDescription: "Karte", instructions: "Leertaste" },
    })

    expect(html).toContain('aria-label="Tafel"')
    expect(html).toContain('aria-roledescription="Karte"')
    expect(html).toContain('class="sr-only">Leertaste</span>')
  })

  it("describes cards with the open instructions only when onOpen is given", () => {
    const opening = board({ onOpen: () => {} })

    expect(opening).toContain(
      'class="sr-only">Press Enter or click to open the card, or Space to pick it up. Use the arrow keys to move it, Space to drop it, and Escape to put it back. You can also use its Move menu.',
    )
    expect(board()).toContain(
      'class="sr-only">Press Space or Enter to pick the card up, arrow keys to move it, Space or Enter to drop it, and Escape to put it back. You can also use its Move menu.',
    )
    expect(board()).not.toContain("Press Enter or click to open the card")
  })

  it("renders column headings at the level asked for", () => {
    expect(board()).toContain("<h3 ")
    expect(board({ headingLevel: 2 })).toContain("<h2 ")
    expect(board({ headingLevel: 2 })).not.toContain("<h3 ")
  })

  it("does not render an item whose column is not on the board", () => {
    const html = board({ items: [...tasks, { id: "x", column: "gone", title: "Lost" }] })

    expect(html).not.toContain(">Lost<")
  })

  it("never renders a drop indicator before a drag starts", () => {
    expect(board()).not.toContain("data-kanban-indicator")
  })

  it("renders a Move menu sibling inside each card li and sets aria-pressed false at rest", () => {
    const html = board()
    const items = [
      ...html.matchAll(/<li data-kanban-item="([^"]+)"[^>]*>([\s\S]*?)<\/li>/g),
    ]
    expect(items.length).toBe(3)
    for (const [, , inner] of items) {
      const handleEnd = inner.indexOf("</div>")
      const moveStart = inner.indexOf("data-kanban-move")
      expect(handleEnd).toBeGreaterThan(-1)
      expect(moveStart).toBeGreaterThan(handleEnd)
      const handleTag = inner.match(/<div data-kanban-handle[^>]*>/)?.[0] ?? ""
      expect(handleTag).toContain('aria-pressed="false"')
    }
  })

  it("populates Move menu items with disabled ends, divider, and other columns", () => {
    const html = board()
    const itemHtml = (id: string) => {
      const start = html.indexOf(`data-kanban-item="${id}"`)
      const end = html.indexOf("</li>", start)
      return html.slice(start, end)
    }
    const buttonsOf = (markup: string) =>
      [...markup.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, body]) => ({
        disabled: /\sdisabled(?:\s|=|$)/.test(attrs),
        label: body.replace(/<[^>]+>/g, ""),
      }))
    const alpha = itemHtml("a")
    expect(alpha).toContain('aria-label="Move Alpha"')
    expect(buttonsOf(alpha)).toEqual([
      { disabled: true, label: "Move up" },
      { disabled: false, label: "Move down" },
      { disabled: false, label: "Move to Doing" },
      { disabled: false, label: "Move to Done" },
    ])
    expect(alpha).toContain("<hr ")

    const gamma = itemHtml("c")
    expect(buttonsOf(gamma)).toEqual([
      { disabled: false, label: "Move up" },
      { disabled: true, label: "Move down" },
      { disabled: false, label: "Move to Doing" },
      { disabled: false, label: "Move to Done" },
    ])

    const beta = itemHtml("b")
    expect(buttonsOf(beta)).toEqual([
      { disabled: false, label: "Move to To do" },
      { disabled: false, label: "Move to Done" },
    ])
    expect(beta).not.toContain("<hr ")
  })

  it("shows only Move up and Move down on a single-column board with multiple cards", () => {
    const html = board({
      columns: [{ id: "todo", title: "To do" }],
      items: [
        { id: "a", column: "todo", title: "Alpha" },
        { id: "c", column: "todo", title: "Gamma" },
      ],
    })
    expect(html).toContain("Move up")
    expect(html).toContain("Move down")
    expect(html).not.toContain("<hr ")
    expect(html).not.toContain("Move to ")
  })

  it("omits the Move menu and instructions reference on a single-column single-card board without onOpen", () => {
    const html = board({
      columns: [{ id: "todo", title: "To do" }],
      items: [{ id: "a", column: "todo", title: "Alpha" }],
    })
    expect(html).not.toContain("data-kanban-move")
    const handleTag = html.match(/<div data-kanban-handle[^>]*>/)?.[0] ?? ""
    expect(handleTag).not.toContain("aria-describedby")

    const withOpen = board({
      columns: [{ id: "todo", title: "To do" }],
      items: [{ id: "a", column: "todo", title: "Alpha" }],
      onOpen: () => {},
    })
    expect(withOpen).not.toContain("data-kanban-move")
    expect(withOpen.match(/<div data-kanban-handle[^>]*>/)?.[0] ?? "").toContain(
      "aria-describedby",
    )
  })

  it("overrides Move menu labels through labels prop", () => {
    const html = board({
      labels: {
        moveMenu: (item) => `Verschiebe ${item}`,
        moveUp: "Nach oben",
        moveDown: "Nach unten",
        moveTo: (column) => `Nach ${column}`,
      },
    })
    expect(html).toContain('aria-label="Verschiebe Alpha"')
    expect(html).toContain("Nach oben")
    expect(html).toContain("Nach unten")
    expect(html).toContain("Nach Doing")
    expect(html).toContain("Nach Done")
  })
})

describe("Kanban card keys", () => {
  const held = { itemId: "a", at: { column: 0, index: 0 } }
  const other = { ...held, itemId: "b" }
  const idle = {
    itemId: "a",
    dragged: false,
    held: null,
    repeat: false,
    byId: new Map(tasks.map((task) => [task.id, task])),
    onOpen: (_item: Task) => {},
    nextSlot: () => {
      throw new Error("Unexpected board measurement")
    },
  }

  it("ignores keys during a pointer drag", () => {
    for (const key of ["Enter", " ", "Escape", "ArrowRight"]) {
      expect(kanbanKeyAction({ ...idle, key, dragged: true })).toEqual({ type: "ignore" })
    }
  })

  it("opens on Enter only with a known card and callback, otherwise picks up", () => {
    for (const lifted of [null, other]) {
      const enter = { ...idle, held: lifted, key: "Enter" }
      expect(kanbanKeyAction(enter)).toEqual({ type: "open", item: tasks[0], onOpen: idle.onOpen })
      expect(kanbanKeyAction({ ...enter, onOpen: undefined })).toEqual({ type: "pick" })
      expect(kanbanKeyAction({ ...enter, itemId: "missing" })).toEqual({ type: "pick" })
      expect(kanbanKeyAction({ ...enter, key: " " })).toEqual({ type: "pick" })
      expect(kanbanKeyAction({ ...enter, key: "Escape" })).toEqual({ type: "ignore" })
    }
  })

  it("drops once and consumes repeats only on the held card", () => {
    for (const key of [" ", "Enter"]) {
      expect(kanbanKeyAction({ ...idle, key, held })).toEqual({ type: "drop", held })
      const repeated = { ...idle, key, repeat: true }
      expect(kanbanKeyAction(repeated)).toEqual({ type: "ignore" })
      expect(kanbanKeyAction({ ...repeated, held: other })).toEqual({ type: "ignore" })
      expect(kanbanKeyAction({ ...repeated, held })).toEqual({ type: "prevent" })
    }
  })

  it("cancels a held card on Escape without measuring the board", () => {
    expect(kanbanKeyAction({ ...idle, held, key: "Escape" })).toEqual({ type: "cancel", held })
  })

  it("ignores unused keys, consumes edges and moves only to a different slot", () => {
    const move = (key: string, rtl = false) =>
      kanbanKeyAction({
        ...idle,
        key,
        held,
        nextSlot: (from) => nextKanbanSlot(key, from, [1, 0], rtl),
      })
    expect(move("Home")).toEqual({ type: "ignore" })
    expect(move("ArrowUp")).toEqual({ type: "prevent" })
    expect(move("ArrowDown")).toEqual({ type: "move", held, at: { column: 0, index: 1 } })
    expect(move("ArrowLeft", true)).toEqual({ type: "move", held, at: { column: 1, index: 0 } })
  })
})

describe("nextKanbanSlot", () => {
  it("swaps Left and Right on a right-to-left board, where the first column is on the right", () => {
    const lengths = [2, 2, 2]
    expect(nextKanbanSlot("ArrowLeft", { column: 0, index: 1 }, lengths, true))
      .toEqual({ column: 1, index: 1 })
    expect(nextKanbanSlot("ArrowRight", { column: 1, index: 1 }, lengths, true))
      .toEqual({ column: 0, index: 1 })
    expect(nextKanbanSlot("ArrowRight", { column: 0, index: 1 }, lengths, true))
      .toEqual({ column: 0, index: 1 })
  })

  const lengths = [2, 0, 4]

  it("steps up and down within the column, stopping at both ends", () => {
    expect(nextKanbanSlot("ArrowDown", { column: 0, index: 0 }, lengths)).toEqual({
      column: 0,
      index: 1,
    })
    expect(nextKanbanSlot("ArrowDown", { column: 0, index: 2 }, lengths)).toEqual({
      column: 0,
      index: 2,
    })
    expect(nextKanbanSlot("ArrowUp", { column: 0, index: 0 }, lengths)).toEqual({
      column: 0,
      index: 0,
    })
  })

  it("moves sideways at the same index, or to the bottom of a shorter column", () => {
    expect(nextKanbanSlot("ArrowRight", { column: 0, index: 2 }, lengths)).toEqual({
      column: 1,
      index: 0,
    })
    expect(nextKanbanSlot("ArrowLeft", { column: 2, index: 3 }, lengths)).toEqual({
      column: 1,
      index: 0,
    })
    expect(nextKanbanSlot("ArrowRight", { column: 1, index: 0 }, lengths)).toEqual({
      column: 2,
      index: 0,
    })
  })

  it("keeps a card at the first and last column where it is", () => {
    expect(nextKanbanSlot("ArrowLeft", { column: 0, index: 1 }, lengths)).toEqual({
      column: 0,
      index: 1,
    })
    expect(nextKanbanSlot("ArrowRight", { column: 2, index: 1 }, lengths)).toEqual({
      column: 2,
      index: 1,
    })
  })

  it("answers undefined for a key the board does not use", () => {
    expect(nextKanbanSlot("Home", { column: 0, index: 0 }, lengths)).toBeUndefined()
  })
})

describe("moveKanbanItem", () => {
  const ids = (items: readonly Task[], column: string) =>
    items.filter((item) => item.column === column).map((item) => item.id)

  it("moves an item to another column at the index asked for", () => {
    const moved = moveKanbanItem(tasks, {
      itemId: "a",
      fromColumn: "todo",
      fromIndex: 0,
      toColumn: "doing",
      toIndex: 0,
    })

    expect(ids(moved, "doing")).toEqual(["a", "b"])
    expect(ids(moved, "todo")).toEqual(["c"])
    expect(moved.find((item) => item.id === "a")?.title).toBe("Alpha")
  })

  it("moves an item to the bottom of a column and into an empty one", () => {
    const bottom = moveKanbanItem(tasks, {
      itemId: "a",
      fromColumn: "todo",
      fromIndex: 0,
      toColumn: "doing",
      toIndex: 1,
    })
    const empty = moveKanbanItem(tasks, {
      itemId: "b",
      fromColumn: "doing",
      fromIndex: 0,
      toColumn: "done",
      toIndex: 0,
    })

    expect(ids(bottom, "doing")).toEqual(["b", "a"])
    expect(ids(empty, "done")).toEqual(["b"])
    expect(ids(empty, "doing")).toEqual([])
  })

  it("reorders within one column, counting the index without the item", () => {
    const moved = moveKanbanItem(tasks, {
      itemId: "a",
      fromColumn: "todo",
      fromIndex: 0,
      toColumn: "todo",
      toIndex: 1,
    })

    expect(ids(moved, "todo")).toEqual(["c", "a"])
  })

  it("does not change the array it was given", () => {
    const before = structuredClone(tasks)
    moveKanbanItem(tasks, {
      itemId: "a",
      fromColumn: "todo",
      fromIndex: 0,
      toColumn: "done",
      toIndex: 0,
    })

    expect(tasks).toEqual(before)
  })

  it("returns a copy for an item it does not know", () => {
    const moved = moveKanbanItem(tasks, {
      itemId: "zzz",
      fromColumn: "todo",
      fromIndex: 0,
      toColumn: "done",
      toIndex: 0,
    })

    expect(moved).toEqual(tasks)
    expect(moved).not.toBe(tasks)
  })
})

describe("KanbanBoard indexing work (#2524)", () => {
  it("indexes columns and item slots linearly instead of scanning per column and per card", () => {
    let columnReads = 0
    let idReads = 0
    const cols: KanbanColumn[] = Array.from({ length: 5 }, (_, i) => ({
      id: `c${i}`,
      title: `Col ${i}`,
    }))
    const count = 100
    const items: Task[] = Array.from({ length: count }, (_, i) => {
      const id = `k${i}`
      const column = `c${i % cols.length}`
      return {
        get id() {
          idReads++
          return id
        },
        get column() {
          columnReads++
          return column
        },
        title: `Card ${i}`,
      }
    })

    render(
      <KanbanBoard
        columns={cols}
        items={items}
        renderItem={(task) => <span>{task.title}</span>}
        itemLabel={(task) => task.title}
        onMove={() => {}}
      />,
    )

    // O(C + N): old itemsByColumn read `column` C times per item (600+ reads here).
    expect(columnReads).toBeLessThanOrEqual(count * 3)
    // O(N): old slotOf inside the card render loop read `id` quadratically (5000+ reads here).
    expect(idReads).toBeLessThanOrEqual(count * 12)
  })
})
