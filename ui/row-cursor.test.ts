import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { h, render } from "preact"
import { act } from "preact/test-utils"
import { type RowCursor, stepRowCursor, useRowCursor } from "./row-cursor.ts"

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
