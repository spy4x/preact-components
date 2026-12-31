import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  focusIsLost,
  focusRow,
  type Removal,
  removedIndex,
  startRemoval,
} from "./use-focus-after-removal-internals.ts"

describe("focusIsLost", () => {
  const body = {}
  const element = (isConnected: boolean) => ({ isConnected, ownerDocument: { body } })

  it("is lost when nothing has focus", () => {
    expect(focusIsLost(null)).toBe(true)
  })

  it("is lost when the page's body has focus", () => {
    const page = { isConnected: true, ownerDocument: { body: {} } }
    page.ownerDocument.body = page
    expect(focusIsLost(page)).toBe(true)
  })

  it("is lost when the element that has focus left the page", () => {
    expect(focusIsLost(element(false))).toBe(true)
  })

  it("is not lost when another element in the page has focus", () => {
    expect(focusIsLost(element(true))).toBe(false)
  })
})

describe("removal focus", () => {
  const known = [0, "", "last"]

  it("ignores unrelated departures and waits through unloaded lists", () => {
    const state: Removal = { known }
    expect(removedIndex(state, [0, ""], null, null)).toBeNull()
    startRemoval(state, "")
    expect(removedIndex(state, undefined, "", null)).toBeNull()
    expect(removedIndex(state, null, null, null)).toBeNull()
    expect(removedIndex(state, [0], null, null)).toBe(1)
  })

  it("waits while any copy remains and keeps the first original position", () => {
    const state: Removal = { known: [...known, ""] }
    startRemoval(state, "")
    expect(removedIndex(state, [""], "", null)).toBeNull()
    startRemoval(state, "")
    expect(removedIndex(state, [], null, null)).toBe(1)
  })

  it("forgets a refused removal before a later departure", () => {
    const state: Removal = { known }
    startRemoval(state, 0)
    expect(removedIndex(state, known, null, null)).toBeNull()
    expect(removedIndex(state, [], null, null)).toBeNull()
  })

  it("uses the latest request and clears it when the row and request leave together", () => {
    const state: Removal = { known }
    startRemoval(state, "last")
    expect(removedIndex(state, ["last", 0], "last", null)).toBeNull()
    startRemoval(state, 0)
    startRemoval(state, null)
    expect(removedIndex(state, [], null, null)).toBe(1)
    expect(removedIndex(state, [], null, null)).toBeNull()
  })

  for (const moved of [false, true]) {
    it(`consumes an early departure once with focus ${moved ? "elsewhere" : "lost"}`, () => {
      const state: Removal = { known }
      const active = moved ? { isConnected: true, ownerDocument: { body: {} } } : null
      startRemoval(state, 0)
      expect(removedIndex(state, [""], 0, active)).toBe(moved ? null : 0)
      startRemoval(state, 0)
      expect(removedIndex(state, [], 0, null)).toBeNull()
      expect(removedIndex(state, [], null, null)).toBeNull()
    })
  }

  it("starts at the first row when the original position is unknown", () => {
    const state: Removal = { known: null }
    startRemoval(state, 0)
    expect(removedIndex(state, [""], null, null)).toBe(0)
  })
})

describe("focusRow", () => {
  it("passes missing and refusing controls, then stops at the nearest earlier success", () => {
    const attempts: number[] = []
    const ownerDocument = { activeElement: null as object | null }
    focusRow(
      [0, 1, 2, 3],
      2,
      (row) => {
        attempts.push(row)
        if (row === 2) return null
        return {
          ownerDocument,
          focus() {
            if (row === 1) ownerDocument.activeElement = this
          },
        }
      },
      true,
      () => {
        throw new Error("A row already took focus")
      },
    )
    expect(attempts).toEqual([2, 3, 1])
  })

  it("skips earlier rows when disabled and focuses the fallback after exhaustion", () => {
    const attempts: number[] = []
    focusRow(
      [0, 1],
      1,
      (row) => {
        attempts.push(row)
        return null
      },
      false,
      () => ({ focus: () => attempts.push(-1) }),
    )
    expect(attempts).toEqual([1, -1])
  })

  it("uses the optional fallback on an empty list", () => {
    let calls = 0
    focusRow([], 0, () => null, true, () => ({ focus: () => calls++ }))
    focusRow([], 0, () => null, true)
    focusRow([], 0, () => null, true, () => null)
    focusRow([], 0, () => null, true, () => undefined)
    expect(calls).toBe(1)
  })
})
