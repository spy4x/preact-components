import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { h, render } from "preact"
import { act } from "preact/test-utils"
import { type RowCursor, type RowCursorOptions, stepRowCursor, useRowCursor } from "./row-cursor.ts"

describe("useRowCursor.moveTo", () => {
  const container = { childNodes: [], firstChild: null } as unknown as Element
  let cursor: RowCursor

  function List({ count }: { count: number }) {
    cursor = useRowCursor({
      count,
      enabled: false,
      onOpen: () => {
        throw new Error("moveTo opened a row")
      },
    })
    return null
  }

  const saved = Object.getOwnPropertyDescriptor(globalThis, "document")
  beforeEach(() => {
    Object.defineProperty(globalThis, "document", { configurable: true, value: {} })
  })
  afterEach(() => {
    try {
      act(() => render(null, container))
    } finally {
      if (saved) Object.defineProperty(globalThis, "document", saved)
      else delete (globalThis as { document?: unknown }).document
    }
  })

  it("highlights with keys off, with a missing ref and on repeated moves", () => {
    act(() => render(h(List, { count: 3 }), container))
    act(() => cursor.moveTo(0))
    expect(cursor.index).toBe(0)
    act(() => cursor.moveTo(2))
    act(() => cursor.moveTo(2))
    expect(cursor.index).toBe(2)
    expect(cursor.rowProps(2)["aria-current"]).toBe("true")
    expect(cursor.rowProps(0)["aria-current"]).toBeUndefined()
  })

  it("scrolls the requested row to the nearest edge without opening it", () => {
    act(() => render(h(List, { count: 3 }), container))
    const calls: ScrollIntoViewOptions[] = []
    cursor.rowProps(1).ref({
      scrollIntoView(options: ScrollIntoViewOptions) {
        calls.push(options)
      },
    } as HTMLElement)
    act(() => cursor.moveTo(1))
    expect(calls).toEqual([{ block: "nearest" }])
  })

  it("keeps the current row for invalid indexes", () => {
    act(() => render(h(List, { count: 3 }), container))
    act(() => cursor.moveTo(1))
    for (const index of [-1, 0.5, NaN, Infinity, -Infinity, 3, 4]) {
      act(() => cursor.moveTo(index))
      expect(cursor.index).toBe(1)
    }
  })

  it("ignores a move in an empty list even when rows arrive later", () => {
    act(() => render(h(List, { count: 0 }), container))
    act(() => cursor.moveTo(0))
    act(() => render(h(List, { count: 1 }), container))
    expect(cursor.index).toBe(-1)
  })
})

/** The part of an element Preact needs to draw, move and remove the rows of a list. */
class FakeElement {
  childNodes: FakeElement[] = []
  parentNode: FakeElement | null = null
  attributes = new Map<string, string>()
  constructor(readonly onScroll: (key: string | undefined) => void) {}
  get firstChild() {
    return this.childNodes[0] ?? null
  }
  get nextSibling(): FakeElement | null {
    const all = this.parentNode?.childNodes ?? []
    return all[all.indexOf(this) + 1] ?? null
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, String(value))
  }
  removeAttribute(name: string) {
    this.attributes.delete(name)
  }
  insertBefore(child: FakeElement, before: FakeElement | null) {
    child.parentNode?.removeChild(child)
    child.parentNode = this
    this.childNodes.splice(before ? this.childNodes.indexOf(before) : Infinity, 0, child)
  }
  removeChild(child: FakeElement) {
    this.childNodes.splice(this.childNodes.indexOf(child), 1)
    child.parentNode = null
  }
  scrollIntoView() {
    this.onScroll(this.attributes.get("data-key"))
  }
}

type Keys = readonly (string | number)[]

/** Draws rows on a stand-in `document` and presses keys on it. */
class RowsPage {
  /** The indexes `onOpen` got. */
  opened: number[] = []
  /** The `data-key` of each row scrolled into view. */
  scrolled: (string | undefined)[] = []
  cursor!: RowCursor
  #listeners = new Set<(event: KeyboardEvent) => void>()
  #element = () => new FakeElement((key) => this.scrolled.push(key))
  #host = this.#element()
  /** What `globalThis.document` is while the page is used. */
  document = {
    createElementNS: this.#element,
    addEventListener: (_: string, listener: (event: KeyboardEvent) => void) =>
      void this.#listeners.add(listener),
    removeEventListener: (_: string, listener: (event: KeyboardEvent) => void) =>
      void this.#listeners.delete(listener),
    querySelector: () => null,
  }

  #List = ({ keys, options }: { keys: Keys; options: Partial<RowCursorOptions> }) => {
    this.cursor = useRowCursor({
      count: keys.length,
      onOpen: (index) => void this.opened.push(index),
      ...options,
    })
    return keys.map((key, index) =>
      h("li", { key, "data-key": key, ...this.cursor.rowProps(index) })
    )
  }

  /** Draws a row per key and gives the hook the keys. */
  show(keys: Keys, options: Partial<RowCursorOptions> = {}) {
    this.showUnkeyed(keys, { rowKeys: keys, ...options })
  }
  /** Draws a row per key without giving the hook `rowKeys`. */
  showUnkeyed(keys: Keys, options: Partial<RowCursorOptions> = {}) {
    act(() => render(h(this.#List, { keys, options }), this.#host as unknown as Element))
  }
  unmount() {
    act(() => render(null, this.#host as unknown as Element))
  }
  /** Presses `key` and says whether the press was default-prevented. */
  press(key: string): boolean {
    let prevented = false
    const event = {
      key,
      code: "",
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      target: null,
      preventDefault: () => void (prevented = true),
    }
    act(() => this.#listeners.forEach((listener) => listener(event as unknown as KeyboardEvent)))
    return prevented
  }
  /** The `data-key` of every row marked `aria-current="true"`. */
  get marked() {
    return this.#host.childNodes
      .filter((row) => row.attributes.get("aria-current") === "true")
      .map((row) => row.attributes.get("data-key"))
  }
}

describe("useRowCursor on a list that changes", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "document")
  let page: RowsPage
  beforeEach(() => {
    page = new RowsPage()
    Object.defineProperty(globalThis, "document", { configurable: true, value: page.document })
  })
  afterEach(() => {
    try {
      page.unmount()
    } finally {
      if (saved) Object.defineProperty(globalThis, "document", saved)
      else delete (globalThis as { document?: unknown }).document
    }
  })

  it("follows its row when one is added above, without scrolling, and Enter opens it", () => {
    page.show(["a", "b"])
    page.press("j")
    page.show(["new", "a", "b"])
    expect(page.cursor.index).toBe(1)
    expect(page.marked).toEqual(["a"])
    expect(page.scrolled).toEqual(["a"])
    expect(page.press("Enter")).toBe(true)
    expect(page.opened).toEqual([1])
  })

  it("follows its row when the rows are reordered", () => {
    page.show(["a", "b", "c"])
    page.press("j")
    page.show(["c", "b", "a"])
    expect(page.cursor.index).toBe(2)
    expect(page.marked).toEqual(["a"])
  })

  it("follows its row when one above is removed", () => {
    page.show(["a", "b", "c"])
    page.press("j")
    page.press("j")
    page.show(["b", "c"])
    expect(page.cursor.index).toBe(0)
    expect(page.marked).toEqual(["b"])
  })

  it("clears when its row leaves, and stays clear when the row returns, until j", () => {
    page.show(["a", "b", "c"])
    page.press("j")
    page.press("j")
    for (const keys of [["a", "c"], ["a", "b", "c"]]) {
      page.show(keys)
      expect(page.cursor.index).toBe(-1)
      expect(page.marked).toEqual([])
      expect(page.press("Enter")).toBe(false)
      expect(page.opened).toEqual([])
    }
    page.press("j")
    expect(page.marked).toEqual(["a"])
  })

  it("stays clear when the list empties and fills again", () => {
    page.show(["a", "b"])
    page.press("j")
    page.show([])
    page.show(["a", "b"])
    expect(page.cursor.index).toBe(-1)
  })

  it("steps j and k from its row's new position", () => {
    page.show(["a", "b"])
    page.press("j")
    page.show(["x", "y", "a", "b"])
    page.press("j")
    expect(page.marked).toEqual(["b"])
    page.show(["b", "x", "y", "a"])
    page.show(["x", "y", "b", "a"])
    page.press("k")
    expect(page.marked).toEqual(["y"])
  })

  for (const key of [0, ""]) {
    it(`follows a row whose key is ${JSON.stringify(key)}`, () => {
      page.show([key, 7])
      page.press("j")
      page.show([9, key, 7])
      expect(page.cursor.index).toBe(1)
      expect(page.marked).toEqual([String(key)])
    })
  }

  it("moveTo picks and scrolls the row now at that index after a reorder, with keys off", () => {
    page.show(["a", "b", "c"], { enabled: false })
    act(() => page.cursor.moveTo(0))
    page.show(["c", "b", "a"], { enabled: false })
    expect(page.marked).toEqual(["a"])
    act(() => page.cursor.moveTo(0))
    expect(page.marked).toEqual(["c"])
    expect(page.scrolled).toEqual(["a", "c"])
  })

  it("keeps its row, or none, when rowKeys is left out later", () => {
    page.show(["a", "b", "c"])
    page.press("j")
    page.show(["new", "a", "b", "c"])
    page.showUnkeyed(["new", "a", "b", "c"])
    expect(page.marked).toEqual(["a"])
    page.show(["new", "a", "b", "c"])
    act(() => page.cursor.moveTo(1))
    page.show(["new", "b", "c"])
    page.showUnkeyed(["new", "b", "c"])
    expect(page.marked).toEqual([])
    expect(page.press("Enter")).toBe(false)
  })

  it("without rowKeys, keeps its position when a row is added above", () => {
    page.showUnkeyed(["a", "b"])
    page.press("j")
    page.showUnkeyed(["new", "a", "b"])
    expect(page.marked).toEqual(["new"])
    page.press("Enter")
    expect(page.opened).toEqual([0])
  })

  it("without rowKeys, is held to the last row when the list shrinks", () => {
    page.showUnkeyed(["a", "b", "c"])
    act(() => page.cursor.moveTo(2))
    page.showUnkeyed(["a", "b"])
    expect(page.marked).toEqual(["b"])
    page.press("Enter")
    expect(page.opened).toEqual([1])
  })

  it("without rowKeys, takes its position again when the list empties and fills", () => {
    page.showUnkeyed(["a", "b"])
    act(() => page.cursor.moveTo(1))
    page.showUnkeyed([])
    page.showUnkeyed(["a", "b"])
    expect(page.marked).toEqual(["b"])
  })
})

describe("stepRowCursor", () => {
  it("lands on the first row from no row, for j and for k", () => {
    expect(stepRowCursor(-1, 1, 3)).toBe(0)
    expect(stepRowCursor(-1, -1, 3)).toBe(0)
  })

  it("moves one row down for j and one up for k", () => {
    expect(stepRowCursor(0, 1, 3)).toBe(1)
    expect(stepRowCursor(2, -1, 3)).toBe(1)
  })

  it("stops at the last row and at the first", () => {
    expect(stepRowCursor(2, 1, 3)).toBe(2)
    expect(stepRowCursor(0, -1, 3)).toBe(0)
  })

  it("lands on no row in an empty list", () => {
    expect(stepRowCursor(-1, 1, 0)).toBe(-1)
    expect(stepRowCursor(4, -1, 0)).toBe(-1)
  })

  it("counts from the new last row when the list shrank under the cursor", () => {
    expect(stepRowCursor(5, -1, 3)).toBe(1)
    expect(stepRowCursor(5, 1, 3)).toBe(2)
  })
})
