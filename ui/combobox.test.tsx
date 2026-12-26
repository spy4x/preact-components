import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render as mountRender } from "preact"
import { render } from "preact-render-to-string"
import { act } from "preact/test-utils"
import {
  activeDescendant,
  Combobox,
  type ComboboxGroup,
  type ComboboxKey,
  comboboxKeyAction,
  comboboxListboxId,
  comboboxOptionId,
  comboboxSections,
  type ComboboxState,
  defaultGetLabel,
  filterItems,
  fold,
  listboxContent,
  matchesQuery,
  nextComboboxState,
} from "./combobox.tsx"
import {
  comboboxKey,
  leavesCombobox,
  naming,
  openingState,
  selectableIndex,
  typingState,
} from "./combobox-internals.ts"

/** Mount a real `<Combobox />`, open it with `Alt+ArrowDown`, and return its listbox markup. */
function renderOpenCombobox<T>(
  props: Omit<Parameters<typeof Combobox<T>>[0], "onChange"> & {
    onChange?: (value: T | null) => void
  },
): string {
  const prevDocument = (globalThis as { document?: unknown }).document
  const doc = new StubDocument()
  const host = doc.createElement("div")
  doc.body.appendChild(host)
  Object.assign(globalThis, { document: doc })
  try {
    act(() => {
      mountRender(
        <Combobox {...props} onChange={props.onChange ?? (() => {})} />,
        host as unknown as Element,
      )
    })
    const input = host.findByAttr("role", "combobox")
    if (!input) throw new Error("combobox input not mounted")
    act(() => {
      input.dispatchEvent(
        Object.assign(new Event("keydown", { cancelable: true }), {
          key: "ArrowDown",
          ctrlKey: false,
          metaKey: false,
          altKey: true,
        }),
      )
    })
    if (input.getAttribute("aria-expanded") !== "true") {
      throw new Error("combobox did not open on Alt+ArrowDown")
    }
    const listbox = host.findByAttr("role", "listbox")
    if (!listbox) throw new Error("combobox listbox not mounted")
    return listbox.outerHTML
  } finally {
    act(() => mountRender(null, host as unknown as Element))
    if (prevDocument === undefined) delete (globalThis as { document?: unknown }).document
    else (globalThis as { document?: unknown }).document = prevDocument
  }
}

/** Closed, nothing highlighted: the state every reducer case starts from unless it says otherwise. */
const closed: ComboboxState = { activeIndex: -1, isOpen: false }

/** Open with `active` highlighted. */
const openAt = (active: number): ComboboxState => ({ activeIndex: active, isOpen: true })

describe("fold", () => {
  it("lower-cases", () => {
    expect(fold("Bitcoin")).toBe("bitcoin")
  })

  it("strips diacritics", () => {
    expect(fold("São Paulo")).toBe("sao paulo")
    expect(fold("ÉCU")).toBe("ecu")
    expect(fold("Zürich")).toBe("zurich")
  })

  it("leaves text without diacritics untouched", () => {
    expect(fold("usd/eur 100%")).toBe("usd/eur 100%")
  })

  it("keeps Hindi vowel signs, so का and कि stay apart", () => {
    expect(fold("का")).not.toBe(fold("कि"))
  })

  it("is idempotent", () => {
    expect(fold(fold("Ünïcödé"))).toBe(fold("Ünïcödé"))
  })
})

describe("defaultGetLabel", () => {
  it("stringifies a string", () => {
    expect(defaultGetLabel("BTC")).toBe("BTC")
  })

  it("stringifies a number", () => {
    expect(defaultGetLabel(42)).toBe("42")
  })

  it("stringifies an object rather than throwing", () => {
    expect(defaultGetLabel({ id: 1 })).toBe("[object Object]")
  })
})

describe("matchesQuery", () => {
  it("matches everything against an empty query", () => {
    expect(matchesQuery("BTC", "")).toBe(true)
  })

  it("treats a whitespace-only query as empty", () => {
    expect(matchesQuery("BTC", "   ")).toBe(true)
  })

  it("matches the words of the query in any order, each at the start of a word", () => {
    expect(matchesQuery("Eating out", "out eat")).toBe(true)
  })

  it("does not match the middle of a word", () => {
    expect(matchesQuery("Bitcoin", "coin")).toBe(false)
  })

  it("forgives one typo in a word of four letters or more", () => {
    expect(matchesQuery("Eating out", "eatng out")).toBe(true)
  })

  it("matches an alias as it matches the label", () => {
    const aliases = () => ["restaurant"]
    expect(matchesQuery("Eating out", "restaurant", undefined, aliases)).toBe(true)
    expect(matchesQuery("Eating out", "restaurant")).toBe(false)
  })

  it("matches a query typed in the Russian keyboard layout", () => {
    // `out eating` typed with the Russian layout on.
    expect(matchesQuery("Eating out", "щге уфештп")).toBe(true)
  })

  it("matches case-insensitively", () => {
    expect(matchesQuery("Bitcoin", "BIT")).toBe(true)
    expect(matchesQuery("bitcoin", "BIT")).toBe(true)
  })

  it("ignores diacritics on both sides", () => {
    expect(matchesQuery("São Paulo", "sao")).toBe(true)
    expect(matchesQuery("Sao Paulo", "são")).toBe(true)
  })

  it("ignores surrounding whitespace in the query", () => {
    expect(matchesQuery("Bitcoin", "  bit  ")).toBe(true)
  })

  it("rejects a query the label does not contain", () => {
    expect(matchesQuery("Bitcoin", "ethereum")).toBe(false)
    expect(matchesQuery("Bitcoin", "coins")).toBe(false)
  })

  it("matches against the label the caller supplies", () => {
    const item = { code: "XBT", name: "Bitcoin" }
    expect(matchesQuery(item, "bit", (entry) => entry.name)).toBe(true)
    expect(matchesQuery(item, "bit", (entry) => entry.code)).toBe(false)
  })

  it("keeps the file's own row when the query is empty even for objects", () => {
    expect(matchesQuery({ code: "BTC" }, "")).toBe(true)
  })
})

describe("filterItems", () => {
  const items = ["Bitcoin", "Ethereum", "Litecoin"]

  it("returns every item for an empty query", () => {
    expect(filterItems(items, "")).toEqual(items)
  })

  it("returns every item for a whitespace-only query", () => {
    expect(filterItems(items, "  ")).toEqual(items)
  })

  it("keeps the original order among equally good matches", () => {
    expect(filterItems(["Litecoin", "Bitcoin", "Bitcoin Cash"], "bit")).toEqual([
      "Bitcoin",
      "Bitcoin Cash",
    ])
  })

  it("puts the best match first", () => {
    expect(filterItems(["Bitcoin Cash", "Cash"], "cash")).toEqual(["Cash", "Bitcoin Cash"])
  })

  it("is case-insensitive", () => {
    expect(filterItems(items, "ETHER")).toEqual(["Ethereum"])
  })

  it("matches the start of a word, not the middle of one", () => {
    expect(filterItems(items, "her")).toEqual([])
    expect(filterItems(items, "eth")).toEqual(["Ethereum"])
  })

  it("returns an empty list when nothing matches", () => {
    expect(filterItems(items, "dogecoin")).toEqual([])
  })

  it("returns an empty list for an empty input list", () => {
    expect(filterItems([], "")).toEqual([])
    expect(filterItems([], "btc")).toEqual([])
  })

  it("never mutates the input", () => {
    const source = [...items]
    filterItems(source, "coin")
    expect(source).toEqual(items)
  })

  it("filters objects through the caller's getLabel", () => {
    const rows = [{ code: "BTC", name: "Bitcoin" }, { code: "ETH", name: "Ethereum" }]
    expect(filterItems(rows, "ether", (row) => row.name).map((row) => row.code)).toEqual(["ETH"])
  })

  it("folds diacritics in both the label and the query", () => {
    expect(filterItems(["São Paulo", "Santiago"], "sao")).toEqual(["São Paulo"])
  })

  it("folds stroked letters, so da nang finds Đà Nẵng", () => {
    expect(filterItems(["Đà Nẵng", "Hà Nội"], "da nang")).toEqual(["Đà Nẵng"])
  })
})

describe("nextComboboxState", () => {
  it("opens on ArrowDown from closed and activates the first option", () => {
    expect(nextComboboxState(closed, "ArrowDown", 3)).toEqual({
      activeIndex: 0,
      isOpen: true,
      handled: true,
    })
  })

  it("moves down one from a fresh open", () => {
    expect(nextComboboxState(openAt(0), "ArrowDown", 3).activeIndex).toBe(1)
  })

  it("wraps from the last option to the first", () => {
    expect(nextComboboxState(openAt(2), "ArrowDown", 3).activeIndex).toBe(0)
  })

  it("wraps from the first option up to the last", () => {
    expect(nextComboboxState(openAt(0), "ArrowUp", 3).activeIndex).toBe(2)
  })

  it("opens on ArrowUp from closed and activates the last option", () => {
    expect(nextComboboxState(closed, "ArrowUp", 3)).toEqual({
      activeIndex: 2,
      isOpen: true,
      handled: true,
    })
  })

  it("treats a stale out-of-range active index as no active option", () => {
    expect(nextComboboxState({ activeIndex: 7, isOpen: true }, "ArrowDown", 3).activeIndex).toBe(0)
    expect(nextComboboxState({ activeIndex: 7, isOpen: true }, "ArrowUp", 3).activeIndex).toBe(2)
    expect(nextComboboxState({ activeIndex: -4, isOpen: true }, "ArrowDown", 3).activeIndex).toBe(0)
  })

  it("keeps the list open and nothing active when the filtered list is empty", () => {
    expect(nextComboboxState(closed, "ArrowDown", 0)).toEqual({
      activeIndex: -1,
      isOpen: true,
      handled: true,
    })
    expect(nextComboboxState(openAt(-1), "ArrowUp", 0)).toEqual({
      activeIndex: -1,
      isOpen: true,
      handled: true,
    })
  })

  it("activates the single option from both directions", () => {
    expect(nextComboboxState(closed, "ArrowDown", 1).activeIndex).toBe(0)
    expect(nextComboboxState(closed, "ArrowUp", 1).activeIndex).toBe(0)
    expect(nextComboboxState(openAt(0), "ArrowDown", 1).activeIndex).toBe(0)
    expect(nextComboboxState(openAt(0), "ArrowUp", 1).activeIndex).toBe(0)
  })

  it("opens with nothing active on Alt+ArrowDown", () => {
    expect(nextComboboxState(closed, "Alt+ArrowDown", 3)).toEqual({
      activeIndex: -1,
      isOpen: true,
      handled: true,
    })
  })

  it("clears the highlight without closing on Alt+ArrowDown", () => {
    expect(nextComboboxState(openAt(2), "Alt+ArrowDown", 3)).toEqual({
      activeIndex: -1,
      isOpen: true,
      handled: true,
    })
  })

  it("closes on Alt+ArrowUp from both states", () => {
    expect(nextComboboxState(openAt(1), "Alt+ArrowUp", 3)).toEqual({
      activeIndex: -1,
      isOpen: false,
      handled: true,
    })
    expect(nextComboboxState(closed, "Alt+ArrowUp", 3).isOpen).toBe(false)
  })

  it("jumps to the first option on Home while open", () => {
    expect(nextComboboxState(openAt(2), "Home", 3).activeIndex).toBe(0)
  })

  it("jumps to the last option on End while open", () => {
    expect(nextComboboxState(openAt(0), "End", 3).activeIndex).toBe(2)
  })

  it("ignores Home and End while closed, so the caret keeps them", () => {
    expect(nextComboboxState(closed, "Home", 3)).toEqual({
      activeIndex: -1,
      isOpen: false,
      handled: true,
    })
    expect(nextComboboxState(closed, "End", 3)).toEqual({
      activeIndex: -1,
      isOpen: false,
      handled: true,
    })
  })

  it("ignores Home and End when the filtered list is empty", () => {
    expect(nextComboboxState(openAt(-1), "Home", 0).activeIndex).toBe(-1)
    expect(nextComboboxState(openAt(-1), "End", 0).activeIndex).toBe(-1)
  })

  it("closes on Enter and clears the highlight, leaving the choice to the caller", () => {
    expect(nextComboboxState(openAt(1), "Enter", 3)).toEqual({
      activeIndex: -1,
      isOpen: false,
      handled: true,
    })
  })

  it("ignores Enter while closed", () => {
    expect(nextComboboxState(closed, "Enter", 3)).toEqual({
      activeIndex: -1,
      isOpen: false,
      handled: true,
    })
  })

  it("closes on Escape, keeping the query where it is", () => {
    expect(nextComboboxState(openAt(2), "Escape", 3)).toEqual({
      activeIndex: -1,
      isOpen: false,
      handled: true,
    })
  })

  it("ignores Escape while closed", () => {
    expect(nextComboboxState(closed, "Escape", 3).isOpen).toBe(false)
  })

  it("never mutates the state it was given", () => {
    const state = openAt(1)
    nextComboboxState(state, "ArrowDown", 3)
    expect(state).toEqual({ activeIndex: 1, isOpen: true })
  })

  it("answers every key in the table", () => {
    const keys: ComboboxKey[] = [
      "ArrowDown",
      "ArrowUp",
      "Alt+ArrowDown",
      "Alt+ArrowUp",
      "Home",
      "End",
      "Enter",
      "Escape",
    ]
    for (const key of keys) {
      for (const count of [0, 1, 3]) {
        expect(nextComboboxState(closed, key, count).handled).toBe(true)
        expect(nextComboboxState(openAt(0), key, count).handled).toBe(true)
      }
    }
  })
})

describe("comboboxKey", () => {
  it("maps a plain arrow key", () => {
    expect(comboboxKey({ key: "ArrowDown", altKey: false })).toBe("ArrowDown")
    expect(comboboxKey({ key: "ArrowUp", altKey: false })).toBe("ArrowUp")
  })

  it("maps the alt-arrow pair", () => {
    expect(comboboxKey({ key: "ArrowDown", altKey: true })).toBe("Alt+ArrowDown")
    expect(comboboxKey({ key: "ArrowUp", altKey: true })).toBe("Alt+ArrowUp")
  })

  it("maps Home, End, Enter and Escape", () => {
    expect(comboboxKey({ key: "Home", altKey: false })).toBe("Home")
    expect(comboboxKey({ key: "End", altKey: false })).toBe("End")
    expect(comboboxKey({ key: "Enter", altKey: false })).toBe("Enter")
    expect(comboboxKey({ key: "Escape", altKey: false })).toBe("Escape")
  })

  it("ignores typing so the platform keeps it", () => {
    expect(comboboxKey({ key: "a", altKey: false })).toBeUndefined()
    expect(comboboxKey({ key: " ", altKey: false })).toBeUndefined()
  })

  it("ignores Tab, which moves focus out", () => {
    expect(comboboxKey({ key: "Tab", altKey: false })).toBeUndefined()
  })

  it("ignores alt-modified keys it has no rule for", () => {
    expect(comboboxKey({ key: "Home", altKey: true })).toBeUndefined()
    expect(comboboxKey({ key: "Enter", altKey: true })).toBeUndefined()
  })

  it("leaves modified Home and End to text selection and document navigation", () => {
    for (const key of ["Home", "End"]) {
      for (const modifier of ["shiftKey", "ctrlKey", "metaKey"] as const) {
        expect(comboboxKey({ key, altKey: false, [modifier]: true })).toBeUndefined()
      }
    }
  })

  it("keeps Ctrl+Enter and Meta+Enter for CommandPalette's alternative action", () => {
    expect(comboboxKey({ key: "Enter", altKey: false, ctrlKey: true })).toBe("Enter")
    expect(comboboxKey({ key: "Enter", altKey: false, metaKey: true })).toBe("Enter")
  })
})

describe("comboboxKeyAction", () => {
  it("keeps the caret keys for the browser while closed", () => {
    expect(comboboxKeyAction("Home", closed, 3).preventDefault).toBe(false)
    expect(comboboxKeyAction("End", closed, 3).preventDefault).toBe(false)
  })

  it("takes the caret keys over once the list is open", () => {
    expect(comboboxKeyAction("Home", openAt(2), 3)).toEqual({
      state: { activeIndex: 0, isOpen: true },
      preventDefault: true,
      stopPropagation: false,
      select: -1,
    })
    expect(comboboxKeyAction("End", openAt(0), 3).state.activeIndex).toBe(2)
    expect(comboboxKeyAction("End", openAt(0), 3).preventDefault).toBe(true)
  })

  it("consumes the arrows, which would otherwise scroll the page", () => {
    expect(comboboxKeyAction("ArrowDown", closed, 3).preventDefault).toBe(true)
    expect(comboboxKeyAction("ArrowUp", openAt(0), 3).preventDefault).toBe(true)
    expect(comboboxKeyAction("Alt+ArrowDown", closed, 3).preventDefault).toBe(true)
    expect(comboboxKeyAction("Alt+ArrowUp", openAt(0), 3).preventDefault).toBe(true)
  })

  it("consumes Escape, which Safari would use to clear the input", () => {
    expect(comboboxKeyAction("Escape", openAt(1), 3)).toEqual({
      state: { activeIndex: -1, isOpen: false },
      preventDefault: true,
      stopPropagation: true,
      select: -1,
    })
    expect(comboboxKeyAction("Escape", closed, 3).preventDefault).toBe(true)
  })

  it("keeps an Escape that closes the list from a dialog around it, and lets a closed one through", () => {
    expect(comboboxKeyAction("Escape", openAt(1), 3).stopPropagation).toBe(true)
    expect(comboboxKeyAction("Escape", openAt(-1), 0).stopPropagation).toBe(true)
    expect(comboboxKeyAction("Escape", closed, 3).stopPropagation).toBe(false)
    expect(comboboxKeyAction("Enter", openAt(1), 3).stopPropagation).toBe(false)
    expect(comboboxKeyAction("ArrowDown", openAt(1), 3).stopPropagation).toBe(false)
  })

  it("selects the highlighted option on Enter", () => {
    expect(comboboxKeyAction("Enter", openAt(1), 3)).toEqual({
      state: { activeIndex: -1, isOpen: false },
      preventDefault: true,
      stopPropagation: false,
      select: 1,
    })
  })

  it("selects nothing on Enter with no highlight", () => {
    expect(comboboxKeyAction("Enter", openAt(-1), 3).select).toBe(-1)
  })

  it("selects nothing on Enter while closed", () => {
    expect(comboboxKeyAction("Enter", closed, 3)).toEqual({
      state: { activeIndex: -1, isOpen: false },
      preventDefault: true,
      stopPropagation: false,
      select: -1,
    })
  })

  it("opens on the arrows and reports the new highlight", () => {
    expect(comboboxKeyAction("ArrowDown", closed, 3).state).toEqual({
      activeIndex: 0,
      isOpen: true,
    })
    expect(comboboxKeyAction("Alt+ArrowDown", closed, 3).state).toEqual({
      activeIndex: -1,
      isOpen: true,
    })
  })
})

// https://github.com/spy4x/preact-components/issues/1913: the keyboard reached and chose options
// the app marked unselectable.
describe("keys skip disabled options", () => {
  /** A predicate for `nextComboboxState` that disables the given indexes. */
  const off = (...indexes: number[]) => (index: number) => indexes.includes(index)

  it("moves ArrowDown past a disabled option", () => {
    expect(nextComboboxState(openAt(0), "ArrowDown", 4, off(1)).activeIndex).toBe(2)
  })

  it("moves ArrowUp past a disabled option", () => {
    expect(nextComboboxState(openAt(2), "ArrowUp", 4, off(1)).activeIndex).toBe(0)
  })

  it("opens on the first enabled option from closed", () => {
    expect(nextComboboxState(closed, "ArrowDown", 4, off(0, 1))).toEqual({
      activeIndex: 2,
      isOpen: true,
      handled: true,
    })
    expect(nextComboboxState(closed, "ArrowUp", 4, off(3)).activeIndex).toBe(2)
  })

  it("wraps past disabled options at the end of the list", () => {
    expect(nextComboboxState(openAt(3), "ArrowDown", 4, off(0, 1)).activeIndex).toBe(2)
  })

  it("sends Home to the first enabled option", () => {
    expect(nextComboboxState(openAt(3), "Home", 4, off(0, 1)).activeIndex).toBe(2)
  })

  it("sends End to the last enabled option", () => {
    expect(nextComboboxState(openAt(0), "End", 4, off(1, 3)).activeIndex).toBe(2)
  })

  it("keeps the list open with nothing active when every option is disabled", () => {
    const all = off(0, 1, 2, 3)
    expect(nextComboboxState(closed, "ArrowDown", 4, all)).toEqual({
      activeIndex: -1,
      isOpen: true,
      handled: true,
    })
    expect(nextComboboxState(openAt(-1), "Home", 4, all)).toEqual({
      activeIndex: -1,
      isOpen: true,
      handled: true,
    })
  })

  it("selects nothing on Enter over a disabled option and keeps the list as it was", () => {
    expect(comboboxKeyAction("Enter", openAt(1), 4, off(1))).toEqual({
      state: openAt(1),
      preventDefault: true,
      stopPropagation: false,
      select: -1,
    })
  })

  it("selects an enabled option on Enter and closes, as without disabled options", () => {
    expect(comboboxKeyAction("Enter", openAt(2), 4, off(1))).toEqual({
      state: closed,
      preventDefault: true,
      stopPropagation: false,
      select: 2,
    })
  })
})

describe("ids and aria-activedescendant", () => {
  it("derives the listbox id from the base id", () => {
    expect(comboboxListboxId("cb")).toBe("cb-listbox")
  })

  it("derives an option id per index", () => {
    expect(comboboxOptionId("cb", 0)).toBe("cb-option-0")
    expect(comboboxOptionId("cb", 2)).toBe("cb-option-2")
  })

  it("points at the active option while open", () => {
    expect(activeDescendant("cb", openAt(0))).toBe("cb-option-0")
    expect(activeDescendant("cb", openAt(2))).toBe("cb-option-2")
  })

  it("omits the pointer when nothing is highlighted", () => {
    expect(activeDescendant("cb", openAt(-1))).toBeUndefined()
  })

  it("omits the pointer while closed, so it never dangles", () => {
    expect(activeDescendant("cb", { activeIndex: 0, isOpen: false })).toBeUndefined()
  })
})

/**
 * An `items` array that counts the element reads made through it.
 *
 * `indexOf` walks the array by reading every slot, so a per-row scan shows up as a read count that
 * grows with the square of the item count — the property the single-pass index has to keep, and one
 * that is visible from the order of operations alone. No clock, no warm-up, no flake: a timing
 * assertion is not evidence of complexity.
 */
function countingItems(values: string[]): { items: string[]; reads: () => number } {
  let reads = 0
  const items = new Proxy(values, {
    get(target, property, receiver) {
      if (typeof property === "string" && /^\d+$/.test(property)) reads++
      return Reflect.get(target, property, receiver)
    },
  })
  return { items, reads: () => reads }
}

/** Distinct labels, so a fixture is reproducible and every index is addressable. */
function labels(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `Item ${index}`)
}

/** Element reads the whole combobox makes rendering `count` items with the last one selected. */
function readsPerRender(count: number): number {
  const { items, reads } = countingItems(labels(count))
  render(<Combobox items={items} value={items[count - 1]} onChange={() => {}} />)
  return reads()
}

/** Element reads the combobox makes when opening `count` items with the last one selected. */
function readsWhenOpened(count: number): number {
  const { items, reads } = countingItems(labels(count))
  const prevDocument = (globalThis as { document?: unknown }).document
  const doc = new StubDocument()
  const host = doc.createElement("div")
  doc.body.appendChild(host)
  Object.assign(globalThis, { document: doc })
  try {
    act(() => {
      mountRender(
        <Combobox items={items} value={items[count - 1]} onChange={() => {}} />,
        host as unknown as Element,
      )
    })
    const beforeOpen = reads()
    const input = host.findByAttr("role", "combobox")!
    act(() => {
      input.dispatchEvent(
        Object.assign(new Event("keydown", { cancelable: true }), {
          key: "ArrowDown",
          ctrlKey: false,
          metaKey: false,
          altKey: true,
        }),
      )
    })
    if (input.getAttribute("aria-expanded") !== "true") {
      throw new Error("combobox did not open on Alt+ArrowDown")
    }
    return reads() - beforeOpen
  } finally {
    act(() => mountRender(null, host as unknown as Element))
    if (prevDocument === undefined) delete (globalThis as { document?: unknown }).document
    else (globalThis as { document?: unknown }).document = prevDocument
  }
}

describe("Combobox render cost", () => {
  it("reads the item list once per render, not once per option", () => {
    const size = 200
    const total = readsPerRender(size)

    // A single pass is `2n + 1`: one walk to build the index, one to filter, one read of the
    // selected item. The bound leaves room; a per-row scan is `n² + 2n + 1` here, 40 401.
    expect(
      total,
      `rendering ${size} options read the item array ${total} times; an index built in one pass reads it O(n)`,
    ).toBeLessThanOrEqual(3 * size)
  })

  it("stays linear when the list grows", () => {
    const small = readsPerRender(100)
    const large = readsPerRender(300)
    const ratio = large / small

    // Three times the items must not cost nine times the reads: 100 -> 300 items is 9x for a
    // per-row scan and 3x for a single pass.
    expect(
      ratio,
      `3x the items cost ${
        ratio.toFixed(2)
      }x the item reads (${small} -> ${large}); a per-row scan costs 9x`,
    ).toBeLessThanOrEqual(6)
  })

  it("reads the item list linearly when open, not once per option", () => {
    const size = 200
    const total = readsWhenOpened(size)
    const small = readsWhenOpened(100)
    const large = readsWhenOpened(300)
    const ratio = large / small

    expect(
      total,
      `opening ${size} options read the item array ${total} times; positions.get keeps it O(n)`,
    ).toBeLessThanOrEqual(4 * size)
    expect(
      ratio,
      `3x the items cost ${
        ratio.toFixed(2)
      }x the item reads (${small} -> ${large}); a per-row scan costs 9x`,
    ).toBeLessThanOrEqual(6)
  })
})

/**
 * The whole live region, its own opening tag included.
 *
 * The region is the last child of the component's root, so its markup runs from its opening tag to
 * just before the root's closing tag — which is what lets these tests assert that a message is
 * *inside* it rather than merely somewhere in the same render.
 *
 * Throws rather than returning `undefined`: a combobox with no live region at all is the failure
 * these tests exist to catch, and it must not read as "no assertion to make here".
 */
function statusRegion(html: string): string {
  const at = html.indexOf(' role="status"')
  if (at < 0) throw new Error(`no live region in this render: ${html.slice(0, 200)}`)
  return html.slice(html.lastIndexOf("<", at), html.length - "</div>".length)
}

/** The `id` of that region. */
function statusRegionId(html: string): string {
  const id = /id="([^"]+)"/.exec(statusRegion(html))?.[1]
  if (id === undefined) throw new Error(`the live region carries no id: ${statusRegion(html)}`)
  return id
}

/** The exact markup of an empty live region belonging to the input with this id. */
function emptyRegion(inputId: string): string {
  return `<div id="${inputId}-status" role="status" aria-live="polite" aria-atomic="true"></div>`
}

/** The `id` the component gave its input. */
function inputId(html: string): string {
  const id = /<input[^>]*id="([^"]+)"/.exec(html)?.[1]
  if (id === undefined) throw new Error(`no input in this render: ${html.slice(0, 200)}`)
  return id
}

/** How many times the exact attribute `id="…"` appears in rendered markup. */
function countId(html: string, id: string): number {
  return html.split(`id="${id}"`).length - 1
}

describe("Combobox markup", () => {
  const items = ["BTC", "ETH", "USD"]
  /** Two items one letter starts, so a count has a plural to say. */
  const twoBs = ["BTC", "BCH", "USD"]

  it("disables the input, keeps the selection and suppresses Clear and search feedback", () => {
    const html = render(
      <Combobox items={items} value="BTC" query="zzz" disabled onChange={() => {}} />,
    )
    expect(html).toMatch(/<input[^>]* disabled[ >]/)
    expect(html).toContain('value="BTC"')
    expect(html).not.toContain("Clear selection")
    expect(html).not.toContain("No matches")
  })

  it("reserves space for a decorative start icon only beside a selection", () => {
    const props = { items, onChange: () => {}, start: <svg data-coin /> }
    for (const disabled of [true, false]) {
      const html = render(<Combobox {...props} value="BTC" disabled={disabled} />)
      expect(html).toMatch(/<span[^>]*aria-hidden="true"[^>]*><svg data-coin/)
      expect(html).toMatch(/<input[^>]*ps-8/)
      const empty = render(<Combobox {...props} disabled={disabled} />)
      expect(empty).not.toContain("data-coin")
      expect(empty).not.toContain("ps-8")
    }
    expect(render(<Combobox items={items} value="BTC" onChange={() => {}} />))
      .not.toContain("ps-8")
  })

  it("starts closed and announces itself as a collapsed combobox", () => {
    const html = render(<Combobox items={items} onChange={() => {}} />)

    expect(html).toContain('role="combobox"')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain('aria-autocomplete="list"')
  })

  it("turns spell-check off on the input, which holds a label or a query, never prose", () => {
    const html = render(<Combobox items={items} value="ETH" onChange={() => {}} />)

    expect(html.match(/<input[^>]*>/)?.[0]).toContain('spellcheck="false"')
  })

  it("carries no active descendant while closed", () => {
    expect(render(<Combobox items={items} value="ETH" onChange={() => {}} />))
      .not.toContain("aria-activedescendant")
  })

  it("points aria-controls at the listbox it renders, even closed", () => {
    const html = render(<Combobox items={items} onChange={() => {}} />)
    const controls = /aria-controls="([^"]+)"/.exec(html)?.[1]
    const listbox = /<ul[^>]*id="([^"]+)"/.exec(html)?.[1]

    expect(controls).toBeDefined()
    expect(controls).toBe(listbox)
    expect(html).toContain('role="listbox"')
  })

  it("hides the listbox with the attribute while closed, at markup level", () => {
    const html = render(<Combobox items={items} onChange={() => {}} />)
    const listboxId = /aria-controls="([^"]+)"/.exec(html)?.[1]

    // The `hidden` attribute, not a utility class: the popup must disappear without the stylesheet.
    // While closed, no options are rendered (#2524).
    expect(listboxId).toBeDefined()
    expect(html).toContain(`<ul id="${listboxId}" role="listbox" hidden`)
    expect(html.match(/role="option"/g)).toBeNull()
  })

  it("marks the selected option and only that one", () => {
    const html = renderOpenCombobox({ items, value: "ETH" })

    expect(html.match(/aria-selected="true"/g)?.length).toBe(1)
    expect(html.match(/aria-selected="false"/g)?.length).toBe(2)
    const selected = /<li[^>]*aria-selected="true"[^>]*>(ETH)<\/li>/.exec(html)
    expect(selected).not.toBeNull()
  })

  it("marks the selected rows through the item index, duplicates included", () => {
    const html = renderOpenCombobox({ items: ["BTC", "ETH", "BTC"], value: "BTC" })

    // `items.indexOf("BTC")` reports 0 for both rows, and the index keeps that first-occurrence
    // rule: the duplicate rows stay selected exactly as they did before the lookup changed.
    expect(html.match(/aria-selected="true"/g)?.length).toBe(2)
  })

  it("treats a NaN selection as no selection, as indexOf does", () => {
    const html = renderOpenCombobox({ items: [1, Number.NaN, 3], value: Number.NaN })

    expect(html.match(/aria-selected="true"/g)).toBeNull()
    expect(html.match(/aria-selected="false"/g)?.length).toBe(3)
  })

  it("paints the selected option, and leaves the unselected ones on the base text colour", () => {
    const html = renderOpenCombobox({ items, value: "ETH" })

    expect(html).toContain("bg-selected-soft font-medium text-selected")
    // Each row gets one text colour: the base colour must not reach the selected row beside the
    // selected row's own.
    expect(html.match(/text-foreground/g)?.length).toBe(2)
  })

  it("darkens the chosen option's fill on hover, so its text keeps its contrast", () => {
    const html = renderOpenCombobox({ items, value: "ETH" })

    expect(html).toContain("hover:bg-selected-soft-hover")
  })

  it("renders one option per item, in order, with ids derived from the input id", () => {
    const html = renderOpenCombobox({ id: "coins", items })

    for (const [index, item] of items.entries()) {
      expect(html).toContain(`id="${comboboxOptionId("coins", index)}"`)
      expect(html).toContain(`>${item}</li>`)
    }
  })

  it("uses the placeholder and shows no value without a selection", () => {
    const html = render(
      <Combobox items={items} onChange={() => {}} placeholder="Pick a coin" />,
    )

    expect(html).toContain('placeholder="Pick a coin"')
    // Preact drops the `=""` of an empty string attribute, so the closed input renders as `value`.
    expect(html).toContain(" value ")
  })

  it("renders autofocus on the input only when autoFocus is set", () => {
    const focused = render(<Combobox items={items} onChange={() => {}} autoFocus />)
    const plain = render(<Combobox items={items} onChange={() => {}} />)

    expect(focused).toMatch(/<input[^>]*\sautofocus[\s>]/)
    expect(plain).not.toContain("autofocus")
  })

  it("renders labels through getLabel", () => {
    const rows = [{ code: "BTC", name: "Bitcoin" }]
    const html = renderOpenCombobox({ items: rows, getLabel: (row) => row.name })

    expect(html).toContain("Bitcoin")
    expect(html).not.toContain("BTC")
  })

  it("shows the empty message when the query matches nothing", () => {
    const html = render(<Combobox items={items} onChange={() => {}} query="zzz" />)

    expect(html).toContain("No matches")
    expect(html.match(/role="option"/g)).toBeNull()
  })

  it("keeps the listbox empty when the query matches nothing, with no non-option child", () => {
    const html = render(<Combobox items={items} onChange={() => {}} query="zzz" />)
    const listbox = /<ul id="[^"]+" role="listbox"[^>]*>(.*?)<\/ul>/.exec(html)?.[1]

    // `role="listbox"` may only contain `role="option"` or `role="group"`, so the message lives
    // outside it; a message row inside is an `aria-required-children` violation.
    expect(listbox).toBe("")
    expect(html).not.toContain('role="presentation"')
  })

  it("renders one empty live region before there is anything to announce", () => {
    const html = render(<Combobox items={items} onChange={() => {}} />)

    // The whole of this change, in one string: a marked, empty region in the first render — the
    // server render included — so that a message can later arrive as a *change* to an element a
    // reader was already watching. A region created together with its message is the shape
    // assistive technology announces least reliably.
    expect(html).toContain(emptyRegion(inputId(html)))
    expect(html.match(/role="status"/g)?.length).toBe(1)
  })

  it("gives every combobox on the page its own live region", () => {
    const html = render(
      <div>
        <Combobox items={items} onChange={() => {}} ariaLabel="First" />
        <Combobox items={items} onChange={() => {}} ariaLabel="Second" />
      </div>,
    )
    const regions = html.match(/id="([^"]+)-status"/g) ?? []
    const inputs = html.match(/<input[^>]*id="([^"]+)"/g) ?? []

    // Two fields, two regions, no id in common: a shared region would have one field's answer
    // arriving in the other field's ear.
    expect(inputs.length).toBe(2)
    expect(regions.length).toBe(2)
    expect(new Set(regions).size).toBe(2)
  })

  it("describes the input by the region while the empty message is in it, and never otherwise", () => {
    const untouched = render(<Combobox items={items} onChange={() => {}} />)
    const counting = render(<Combobox items={items} onChange={() => {}} query="b" />)
    const nothing = render(<Combobox items={items} onChange={() => {}} query="zzz" />)

    // The two sentences the region can hold are different kinds of thing. "No matches" is a
    // standing fact about the field: a live region announces a change and says nothing on focus,
    // so a reader arriving at a server-filtered field that was rendered with a query matching
    // nothing would otherwise be told nothing about a message sitting in plain sight. A count is
    // about the last keystroke rather than about the field, and a description is re-read every
    // time the input is announced, so it would be spoken as part of the field's identity long
    // after the number was true.
    expect(untouched).not.toContain("aria-describedby")
    expect(counting).not.toContain("aria-describedby")
    expect(nothing).toContain(`aria-describedby="${statusRegionId(nothing)}"`)
    expect(countId(nothing, statusRegionId(nothing))).toBe(1)
  })

  it("describes a closed field that a controlled query left with nothing to show", () => {
    // The state a server-filtered field is rendered in before anybody touches it: the caller's
    // `query` in a prop, no option matching it, the list closed. This is the case that made the
    // description worth keeping — measured on the change before this one, the browser computed
    // the input's description here as "No matches", and dropping the attribute made it empty.
    const html = render(<Combobox items={items} onChange={() => {}} query="zzz" />)

    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain(`aria-describedby="${statusRegionId(html)}"`)
  })

  it("puts the empty message inside the region that was already there, once", () => {
    const html = render(
      <Combobox items={items} onChange={() => {}} query="zzz" emptyMessage="Nada" />,
    )
    const statusId = statusRegionId(html)

    // The regression this pins: the message used to be rendered twice — visibly, and again in a
    // visually hidden `role="status"` copy — so one empty keystroke was both described and
    // announced. One region, holding the one visible copy, is what replaced that.
    const elements = countId(html, statusId)
    expect(
      elements,
      `id="${statusId}" resolves to ${elements} elements; it must resolve to exactly 1`,
    ).toBe(1)

    const copies = html.split("Nada").length - 1
    expect(
      copies,
      `the empty message "Nada" is rendered in ${copies} elements; it must be rendered exactly once`,
    ).toBe(1)
    expect(statusRegion(html), "the message must be inside the live region").toContain("Nada")
  })

  it("renders a JSX empty state inside the live region too", () => {
    const html = render(
      <Combobox
        items={items}
        onChange={() => {}}
        query="zzz"
        emptyMessage={() => <em>Nada</em>}
      />,
    )

    // The caller's node is the region's content, not a sibling beside it — which is what a hidden
    // copy of the message would be, and what would make the two drift apart.
    expect(statusRegion(html)).toContain("<em>Nada</em>")
    expect(html.split("Nada").length - 1).toBe(1)
  })

  it("keeps the live region empty while the list has options and nobody has typed", () => {
    const html = render(<Combobox items={items} onChange={() => {}} />)

    expect(statusRegion(html)).toBe(emptyRegion(inputId(html)))
  })

  it("says nothing about matches on an untouched field whose list is empty", () => {
    // The defect: a page whose options arrive over the network renders this combobox with `items`
    // still empty, and the closed field showed "No matches" and announced it through a live
    // region — to everyone, about a control nobody had touched.
    const html = render(<Combobox items={[]} onChange={() => {}} ariaLabel="Currency" />)

    expect(html).not.toContain("No matches")
    // The region is there, which is the point of it; what it must not carry is a word.
    expect(statusRegion(html)).toBe(emptyRegion(inputId(html)))
    // Still a working, collapsed combobox — it is silent, not broken.
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain('role="listbox"')
  })

  it("stays silent on an untouched empty field whatever the caller's message says", () => {
    const text = render(
      <Combobox items={[]} onChange={() => {}} emptyMessage="Still loading the list" />,
    )
    const fromQuery = render(
      <Combobox items={[]} onChange={() => {}} emptyMessage={(query) => `Nothing for ${query}`} />,
    )

    expect(text).not.toContain("Still loading the list")
    expect(fromQuery).not.toContain("Nothing for")
    expect(statusRegion(text)).toBe(emptyRegion(inputId(text)))
    expect(statusRegion(fromQuery)).toBe(emptyRegion(inputId(fromQuery)))
  })

  it("answers with the empty message once the field carries a query", () => {
    // The pair that makes the silence above a rule rather than an accident: the same empty list and
    // the same message, and the only difference is that somebody has typed.
    const untouched = render(<Combobox items={[]} onChange={() => {}} />)
    const typed = render(<Combobox items={[]} onChange={() => {}} query="btc" />)

    expect(untouched).not.toContain("No matches")
    expect(statusRegion(untouched)).toBe(emptyRegion(inputId(untouched)))
    expect(statusRegion(typed)).toContain("No matches")
  })

  it("treats a caller's empty query like no query at all", () => {
    // A controlled query belongs to the caller, and an empty one has asked as little as an
    // untouched draft: a server-search field rendered with `query=""` is a field nobody has used.
    const silent = render(<Combobox items={[]} onChange={() => {}} query="" />)
    const asked = render(<Combobox items={[]} onChange={() => {}} query="btc" />)

    expect(silent).not.toContain("No matches")
    expect(statusRegion(silent)).toBe(emptyRegion(inputId(silent)))
    expect(statusRegion(asked)).toContain("No matches")
  })

  it("says nothing on an untouched field holding one option, or several", () => {
    for (const list of [["BTC"], items]) {
      const html = render(<Combobox items={list} onChange={() => {}} />)

      expect(statusRegion(html), `a closed field over ${list.length} option(s)`)
        .toBe(emptyRegion(inputId(html)))
      expect(html).not.toContain("No matches")
    }
  })

  it("announces how many options the query left, inside that same region", () => {
    // `"b"` starts `"BTC"` and `"BCH"` but not `"USD"`, so the number is a fact about the list
    // rather than a copy of it — case-folded, like every other match this component makes.
    const html = render(<Combobox items={twoBs} onChange={() => {}} query="b" />)

    expect(statusRegion(html)).toContain('<span class="sr-only">2 matches</span>')
    expect(statusRegionId(html)).toBe(`${inputId(html)}-status`)
  })

  it("counts a single match in the singular", () => {
    expect(statusRegion(render(<Combobox items={items} onChange={() => {}} query="U" />)))
      .toContain(">1 match<")
  })

  it("takes the count wording from the caller, and defaults it to English otherwise", () => {
    expect(statusRegion(render(<Combobox items={twoBs} onChange={() => {}} query="b" />)))
      .toContain(">2 matches<")
    expect(
      statusRegion(
        render(
          <Combobox
            items={twoBs}
            onChange={() => {}}
            query="b"
            countMessage={(count) => `noch ${count} Treffer`}
          />,
        ),
      ),
    ).toContain(">noch 2 Treffer<")
  })

  it("counts nothing on a field nobody has typed in, however long its list is", () => {
    // The count answers typing. A field that has only been rendered has not been asked anything,
    // which is the rule an earlier fix put on the empty message and this one keeps.
    const html = render(<Combobox items={items} onChange={() => {}} />)

    expect(html).not.toContain("matches")
    expect(statusRegion(html)).toBe(emptyRegion(inputId(html)))
  })

  it("announces the empty message rather than a count of nothing", () => {
    // Both in one region would say the same thing twice, and "0 matches" says it worse. It is
    // also what makes the description above safe: while the input is described by the region,
    // the region's text is the empty message and nothing else.
    const html = render(<Combobox items={items} onChange={() => {}} query="zzz" />)

    expect(statusRegion(html)).toContain("No matches")
    expect(statusRegion(html)).not.toContain("sr-only")
    expect(html).toContain(`aria-describedby="${statusRegionId(html)}"`)
  })

  it("does not say there are no matches while the options are still loading", () => {
    // #205: a search that fetches per keystroke holds an empty list for the length of every fetch,
    // and the same query without `loading` is the control — it does say "No matches".
    const fetching = render(<Combobox items={[]} onChange={() => {}} query="btc" loading />)
    const settled = render(<Combobox items={[]} onChange={() => {}} query="btc" />)

    expect(fetching).not.toContain("No matches")
    expect(statusRegion(fetching)).toContain("Loading…")
    expect(fetching).not.toContain("aria-describedby")
    expect(statusRegion(settled)).toContain("No matches")
  })

  it("counts nothing while loading, because the rows on screen are the last query's", () => {
    const html = render(<Combobox items={twoBs} onChange={() => {}} query="b" loading />)

    expect(statusRegion(html)).not.toContain("matches")
    expect(statusRegion(html)).toContain("Loading…")
  })

  it("takes the loading message from the caller, and defaults it to English otherwise", () => {
    const html = render(
      <Combobox items={[]} onChange={() => {}} query="btc" loading loadingMessage="Lädt…" />,
    )

    expect(statusRegion(html)).toContain("Lädt…")
    expect(html).not.toContain("Loading…")
  })

  it("stays silent while loading on a field nobody has touched", () => {
    const html = render(<Combobox items={[]} onChange={() => {}} loading />)

    expect(html).not.toContain("Loading…")
    expect(statusRegion(html)).toBe(emptyRegion(inputId(html)))
  })

  it("takes an overridden placeholder, and defaults it to English otherwise", () => {
    expect(render(<Combobox items={items} onChange={() => {}} />))
      .toContain('placeholder="Choose…"')
    expect(render(<Combobox items={items} onChange={() => {}} placeholder="Währung wählen" />))
      .toContain('placeholder="Währung wählen"')
  })

  it("takes an overridden clear label, and defaults it to English otherwise", () => {
    expect(render(<Combobox items={items} value="ETH" onChange={() => {}} />))
      .toContain('aria-label="Clear selection"')
    expect(
      render(
        <Combobox items={items} value="ETH" onChange={() => {}} clearLabel="Auswahl löschen" />,
      ),
    ).toContain('aria-label="Auswahl löschen"')
  })

  it("takes the empty message from the caller, as text or as a function of the query", () => {
    expect(render(<Combobox items={items} onChange={() => {}} query="zzz" emptyMessage="Nada" />))
      .toContain("Nada")
    expect(
      render(
        <Combobox
          items={items}
          onChange={() => {}}
          query="zzz"
          emptyMessage={(text) => `Nothing for ${text}`}
        />,
      ),
    ).toContain("Nothing for zzz")
  })

  it("shows the selection in the input while closed", () => {
    const html = render(<Combobox items={items} value="ETH" onChange={() => {}} />)

    expect(html).toContain('value="ETH"')
  })

  it("shows no value at all when nothing is selected", () => {
    const html = render(<Combobox items={items} value={null} onChange={() => {}} />)

    expect(html).toContain(" value ")
    expect(html).not.toContain('value="')
  })

  it("shows no value when the selection is not one of the items", () => {
    expect(render(<Combobox items={items} value="EUR" onChange={() => {}} />))
      .not.toContain('value="EUR"')
  })

  it("shows a numeric selection", () => {
    const html = render(<Combobox items={[1, 2, 3]} value={2} onChange={() => {}} />)
    const openHtml = renderOpenCombobox({ items: [1, 2, 3], value: 2 })

    expect(html).toContain('value="2"')
    expect(openHtml.match(/aria-selected="true"/g)?.length).toBe(1)
  })

  it("counts the selection by value, not by label, for objects", () => {
    const rows = [{ id: 1, name: "One" }, { id: 2, name: "Two" }]
    const html = render(
      <Combobox
        items={rows}
        value={rows[1]}
        onChange={() => {}}
        getLabel={(row) => row.name}
      />,
    )
    const openHtml = renderOpenCombobox({
      id: "rows",
      items: rows,
      value: rows[1],
      getLabel: (row) => row.name,
    })

    expect(html).toContain('value="Two"')
    expect(openHtml).toContain(
      `<li id="${comboboxOptionId("rows", 1)}" role="option" aria-selected="true"`,
    )
  })

  it("filters the option list by the controlled query", () => {
    const html = renderOpenCombobox({ items, query: "et" })

    expect(html.match(/role="option"/g)?.length).toBe(1)
    expect(html).toContain(">ETH</li>")
    expect(html).not.toContain(">USD</li>")
  })

  it("takes a custom filter wholesale", () => {
    const html = renderOpenCombobox({
      items,
      query: "ignored",
      filter: (all) => [...all],
    })

    expect(html.match(/role="option"/g)?.length).toBe(3)
  })

  it("lets renderOption own the option content", () => {
    const html = renderOpenCombobox({
      items,
      value: "BTC",
      renderOption: (item, state) => (
        <span data-e2e={item}>{state.selected ? "picked" : "idle"}</span>
      ),
    })

    expect(html).toContain('data-e2e="BTC"')
    expect(html).toContain("picked")
    expect(html).toContain("idle")
  })

  it("marks a disabled item and leaves the rest alone", () => {
    const html = renderOpenCombobox({
      items,
      isItemDisabled: (item) => item === "ETH",
    })

    expect(html.match(/aria-disabled="true"/g)?.length).toBe(1)
  })

  it("renders no clear button without a selection or a query", () => {
    expect(render(<Combobox items={items} onChange={() => {}} />))
      .not.toContain('aria-label="Clear selection"')
  })

  it("renders a named clear button when something is selected", () => {
    const html = render(<Combobox items={items} value="ETH" onChange={() => {}} />)

    expect(html).toContain('aria-label="Clear selection"')
    expect(html).toContain('type="button"')
  })

  it("sizes the clear button for a 44 px touch target on mobile and 36 px from sm", () => {
    const html = render(<Combobox items={items} value="ETH" onChange={() => {}} />)
    const input = html.match(/<input[^>]*class="([^"]*)"/)?.[1]?.split(" ") ?? []
    const wrapper = html.match(/<div class="([^"]*)"><button[^>]*aria-label="Clear selection"/)?.[1]
      ?.split(" ") ?? []
    const clear = html.match(/<button[^>]*class="([^"]*)"[^>]*aria-label="Clear selection"/)?.[1]
      ?.split(" ") ?? []

    expect(input).toContain("pe-16")
    expect(wrapper).toEqual(expect.arrayContaining(["end-1", "sm:end-3", "pointer-events-none"]))
    expect(wrapper).not.toContain("gap-1")
    expect(clear).toEqual(
      expect.arrayContaining([
        "size-11",
        "sm:size-9",
        "pointer-events-auto",
        "focus-visible:ring-inset",
      ]),
    )
    expect(clear).not.toContain("size-7")
  })

  it("renders the clear button when only the query has content", () => {
    expect(render(<Combobox items={items} onChange={() => {}} query="bt" />))
      .toContain('aria-label="Clear selection"')
  })

  it("takes the clear button's accessible name from the caller", () => {
    expect(render(<Combobox items={items} value="ETH" onChange={() => {}} clearLabel="Effacer" />))
      .toContain('aria-label="Effacer"')
  })

  it("can turn the clear button off", () => {
    const html = render(
      <Combobox items={items} value="ETH" onChange={() => {}} showClearButton={false} />,
    )
    const input = html.match(/<input[^>]*class="([^"]*)"/)?.[1]?.split(" ") ?? []
    expect(html).not.toContain("aria-label=")
    expect(input).toContain("pe-8")
    expect(input).not.toContain("pe-16")
  })

  it("names the input and the listbox for assistive tech", () => {
    const html = render(<Combobox items={items} onChange={() => {}} ariaLabel="Currency" />)

    expect(html.match(/aria-label="Currency"/g)?.length).toBe(2)
  })

  it("takes an id so a visible label can point at the input", () => {
    const html = render(<Combobox items={items} onChange={() => {}} id="coin" ariaLabel="Coin" />)
    const openHtml = renderOpenCombobox({ id: "coin", items })

    expect(html).toContain('<input id="coin"')
    expect(html).toContain('aria-controls="coin-listbox"')
    expect(html).toContain('<ul id="coin-listbox"')
    expect(openHtml).toContain('id="coin-option-0"')
  })

  it("can be named by the caller's own label instead of aria-label", () => {
    const html = render(
      <Combobox
        items={items}
        onChange={() => {}}
        id="coin"
        aria-labelledby="coin-label"
      />,
    )

    expect(html.match(/aria-labelledby="coin-label"/g)?.length).toBe(2)
    expect(html).not.toContain("aria-label=")
  })

  it("falls back to a generated id when the caller passes none", () => {
    const html = render(<Combobox items={items} onChange={() => {}} ariaLabel="Coin" />)
    const id = /<input id="([^"]+)"/.exec(html)?.[1]

    expect(id).toBeDefined()
    expect(html).toContain(`aria-controls="${id}-listbox"`)
  })

  it("appends caller classes instead of replacing the component's own", () => {
    const html = render(
      <Combobox
        items={items}
        onChange={() => {}}
        class="w-64"
        inputClass="pl-9"
        listboxClass="max-h-40"
      />,
    )

    expect(html).toContain("w-64")
    expect(html).toContain("pl-9")
    expect(html).toContain("pc-input")
    expect(html).toContain("max-h-40")
  })

  it("gives every combobox on a page its own ids", () => {
    const html = render(
      <div>
        <Combobox items={items} onChange={() => {}} />
        <Combobox items={items} onChange={() => {}} />
      </div>,
    )
    const ids = [...html.matchAll(/<input[^>]*id="([^"]+)"/g)].map((match) => match[1])

    expect(ids.length).toBe(2)
    expect(new Set(ids).size).toBe(2)
  })
})

describe("selectableIndex", () => {
  const list = ["a", "b", "c"]

  it("prefers the selected index", () => {
    expect(selectableIndex(list, 2)).toBe(2)
  })

  it("falls back to the first item when nothing is selected", () => {
    expect(selectableIndex(list, -1)).toBe(0)
  })

  it("falls back to the first item when the selection is filtered out", () => {
    expect(selectableIndex(["x", "y"], 0)).toBe(0)
    expect(selectableIndex([], 0)).toBe(-1)
  })

  it("ignores a preference out of range", () => {
    expect(selectableIndex(list, 9)).toBe(0)
  })

  it("skips a disabled preference for the first enabled item", () => {
    expect(selectableIndex(list, 0, (item) => item === "a")).toBe(1)
  })

  it("skips disabled items when there is no preference", () => {
    expect(selectableIndex(list, -1, (item) => item !== "b")).toBe(1)
  })

  it("reports nothing to highlight when every item is disabled", () => {
    expect(selectableIndex(list, 1, () => true)).toBe(-1)
  })

  it("reports nothing to highlight for an empty list", () => {
    expect(selectableIndex([], -1)).toBe(-1)
  })
})

describe("leavesCombobox", () => {
  /** Stand-in for the input: `isSameNode` is all the function asks of a node. */
  const input = { isSameNode: (other: unknown) => other === input }
  /** Stand-in for anything else focus can land on. */
  const elsewhere = { isSameNode: () => false } as unknown as Node

  it("stays when focus is still on the input", () => {
    expect(leavesCombobox(input, input as unknown as Node)).toBe(false)
  })

  it("leaves when focus moves to another element", () => {
    expect(leavesCombobox(input, elsewhere)).toBe(true)
  })

  it("does not treat a null relatedTarget as a leave, so a click on an option keeps the list", () => {
    expect(leavesCombobox(input, null)).toBe(false)
  })

  it("leaves for a descendant that is not the input — the clear button", () => {
    expect(leavesCombobox(input, elsewhere)).toBe(true)
  })

  it("leaves for the listbox itself, which a click can focus", () => {
    const scroller = { isSameNode: (other: unknown) => other === input } as unknown as Node
    expect(leavesCombobox(input, scroller)).toBe(true)
  })
})

describe("naming", () => {
  it("reports aria-labelledby when the caller points at a label", () => {
    expect(naming({ "aria-labelledby": "coin-label" })).toBe("aria-labelledby")
  })

  it("reports aria-label when the caller gives a plain name", () => {
    expect(naming({ ariaLabel: "Coin" })).toBe("aria-label")
  })

  it("prefers aria-labelledby when both are set, as the accessibility tree does", () => {
    expect(naming({ ariaLabel: "Coin", "aria-labelledby": "coin-label" })).toBe("aria-labelledby")
  })

  it("reports no name when neither is set, which is the failure mode it guards", () => {
    expect(naming({})).toBeNull()
    expect(naming({ ariaLabel: "" })).toBeNull()
  })
})

describe("listboxContent", () => {
  const items = ["BTC", "ETH"]

  it("returns the options untouched when the filter left something", () => {
    expect(listboxContent(items, "bt")).toEqual({ options: items, emptyMessage: undefined })
  })

  it("empties the listbox and produces the message when nothing matched", () => {
    expect(listboxContent([], "zzz")).toEqual({ options: [], emptyMessage: "No matches" })
  })

  it("takes the caller's message", () => {
    expect(listboxContent([], "zzz", "Nada").emptyMessage).toBe("Nada")
  })

  it("resolves a function-form message with the query", () => {
    expect(listboxContent([], "zzz", (query) => `Nothing for ${query}`).emptyMessage)
      .toBe("Nothing for zzz")
  })

  it("never returns a message next to options, which would mean a listbox child that is not an option", () => {
    const content = listboxContent(items, "", "No matches")
    expect(content.options.length > 0 && content.emptyMessage !== undefined).toBe(false)
  })
})

describe("typingState", () => {
  it("opens and highlights the first item the query left", () => {
    expect(typingState(["Ethereum"])).toEqual({ activeIndex: 0, isOpen: true })
  })

  it("opens with nothing highlighted when the query left nothing", () => {
    expect(typingState([])).toEqual({ activeIndex: -1, isOpen: true })
  })

  it("skips a disabled item, so Enter after typing cannot land on one", () => {
    expect(typingState(["BTC", "ETH"], (item) => item === "BTC").activeIndex).toBe(1)
  })

  it("opens when every item is disabled, with nothing highlighted", () => {
    expect(typingState(["BTC"], () => true)).toEqual({ activeIndex: -1, isOpen: true })
  })

  it("feeds Enter: the keystroke path selects the highlighted row", () => {
    const afterTyping = typingState(filterItems(["Bitcoin", "Ethereum"], "eth"))
    const enter = comboboxKeyAction("Enter", afterTyping, 1)

    expect(afterTyping.activeIndex).toBe(0)
    expect(enter.select).toBe(0)
  })

  it("keeps Enter a no-op after a query that matched nothing", () => {
    const afterTyping = typingState(filterItems(["Bitcoin"], "zzz"))
    const enter = comboboxKeyAction("Enter", afterTyping, 0)

    expect(afterTyping.activeIndex).toBe(-1)
    expect(enter.select).toBe(-1)
  })
})

describe("openingState", () => {
  const items = ["BTC", "ETH", "USD"]

  it("highlights the selected item when the list still has it", () => {
    const visible = filterItems(items, "eth")
    expect(openingState(items, items.indexOf("ETH"), visible)).toEqual({
      activeIndex: 0,
      isOpen: true,
    })
  })

  it("falls back to the first item when the selection is filtered out", () => {
    const visible = filterItems(items, "usd")
    expect(openingState(items, items.indexOf("ETH"), visible).activeIndex).toBe(0)
  })

  it("highlights nothing when the list is empty", () => {
    expect(openingState(items, 1, []).activeIndex).toBe(-1)
  })

  it("skips a disabled selection for the first enabled item", () => {
    const state = openingState(items, 0, items, (item) => item === "BTC")
    expect(state.activeIndex).toBe(1)
  })

  it("reports nothing to highlight when every item is disabled", () => {
    expect(openingState(items, 0, items, () => true).activeIndex).toBe(-1)
  })

  it("always opens", () => {
    expect(openingState(items, -1, items).isOpen).toBe(true)
    expect(openingState(items, -1, []).isOpen).toBe(true)
  })
})

/** A category tree of the kind a finance app keeps: parents lead their groups, children follow. */
interface Category {
  name: string
  parent?: string
  aliases?: readonly string[]
}

const CATEGORIES: readonly Category[] = [
  { name: "Home" },
  { name: "Rent", parent: "Home" },
  { name: "Food" },
  { name: "Groceries", parent: "Food" },
  { name: "Eating out", parent: "Food", aliases: ["restaurant"] },
  { name: "Gift" },
]

/** The group of a category: its parent's, or its own when it has children. */
const groupOfCategory = (item: Category): ComboboxGroup | null => {
  const id = item.parent ??
    (CATEGORIES.some((child) => child.parent === item.name) ? item.name : "")
  return id === "" ? null : { id, label: id }
}
const isParent = (item: Category) => item.parent === undefined
const nameOf = (item: Category) => item.name
const named = (...names: string[]) => names.map((name) => CATEGORIES.find((c) => c.name === name)!)

describe("comboboxSections", () => {
  it("puts each group's lead first and its members under it, in the caller's order", () => {
    const sections = comboboxSections(CATEGORIES, CATEGORIES, groupOfCategory, isParent)
    expect(sections.map((section) => [section.lead?.name, section.items.map(nameOf)])).toEqual([
      ["Home", ["Rent"]],
      ["Food", ["Groceries", "Eating out"]],
      [undefined, ["Gift"]],
    ])
  })

  it("keeps a lead the query did not match above its matched member, as context", () => {
    const sections = comboboxSections(named("Eating out"), CATEGORIES, groupOfCategory, isParent)
    expect(sections).toEqual([{
      group: { id: "Food", label: "Food" },
      lead: named("Food")[0],
      items: named("Eating out"),
    }])
  })

  it("orders groups by their best match", () => {
    const sections = comboboxSections(
      named("Eating out", "Rent", "Groceries"),
      CATEGORIES,
      groupOfCategory,
      isParent,
    )
    expect(sections.map((section) => section.group?.id)).toEqual(["Food", "Home"])
    expect(sections[0].items.map(nameOf)).toEqual(["Eating out", "Groceries"])
  })

  it("leaves a group without a lead item leadless, so the popup draws its heading", () => {
    const recent = ["Gym", "Taxi"]
    const sections = comboboxSections(recent, recent, () => ({ id: "recent", label: "Recent" }))
    expect(sections).toEqual([{
      group: { id: "recent", label: "Recent" },
      lead: undefined,
      items: recent,
    }])
  })

  it("draws an ungrouped list as one section, and nothing as none", () => {
    expect(comboboxSections(["a", "b"], ["a", "b"])).toEqual([{ items: ["a", "b"] }])
    expect(comboboxSections([], ["a"])).toEqual([])
  })
})

describe("Combobox groups, aliases and Create", () => {
  const grouped = (extra: Record<string, unknown> = {}) =>
    render(
      <Combobox
        id="category"
        ariaLabel="Category"
        items={CATEGORIES}
        getLabel={nameOf}
        groupOf={groupOfCategory}
        isGroupLead={isParent}
        aliasesOf={(item) => item.aliases ?? []}
        onChange={() => {}}
        {...extra}
      />,
    )

  const groupedOpen = (extra: Partial<Parameters<typeof renderOpenCombobox<Category>>[0]> = {}) =>
    renderOpenCombobox({
      id: "category",
      items: CATEGORIES,
      getLabel: nameOf,
      groupOf: groupOfCategory,
      isGroupLead: isParent,
      aliasesOf: (item) => item.aliases ?? [],
      ...extra,
    })

  it("draws one group per parent, named by the parent's own option", () => {
    const html = groupedOpen()
    const groups = html.match(/<ul role="group" aria-labelledby="([^"]+)"/g) ?? []
    expect(groups).toEqual([
      `<ul role="group" aria-labelledby="${comboboxOptionId("category", 0)}"`,
      `<ul role="group" aria-labelledby="${comboboxOptionId("category", 2)}"`,
    ])
    // The parent is an option, so it can be chosen: drawn once, as the group's first row.
    expect(html).toContain(`id="${comboboxOptionId("category", 2)}" role="option"`)
    expect(html.split(">Food<").length - 1).toBe(1)
  })

  it("names a group without a lead by a heading that is not an option", () => {
    const html = renderOpenCombobox({
      id: "recent",
      items: ["Gym", "Taxi"],
      groupOf: () => ({ id: "recent", label: "Recent" }),
    })
    expect(html).toContain('<ul role="group" aria-labelledby="recent-group-0">')
    expect(html).toMatch(/<li id="recent-group-0" role="presentation"[^>]*>Recent<\/li>/)
    // Options are numbered without the heading, so the arrow keys never land on it.
    expect(html).toContain(`id="${comboboxOptionId("recent", 0)}" role="option"`)
    expect(html).toContain(">Gym<")
  })

  it("separates a group from a following ungrouped section without double-bordering adjacent groups", () => {
    const recentThenRest = renderOpenCombobox({
      id: "mixed",
      items: ["EUR", "USD", "AED", "AFN"],
      groupOf: (code) =>
        code === "EUR" || code === "USD" ? { id: "recent", label: "Recent" } : null,
    })
    expect(recentThenRest).toMatch(
      /<li role="none" class="border-b border-subtle"><ul role="group" aria-labelledby="mixed-group-0">/,
    )

    const twoGroups = renderOpenCombobox({
      id: "two",
      items: ["EUR", "AED"],
      groupOf: (code) =>
        code === "EUR" ? { id: "recent", label: "Recent" } : { id: "other", label: "Other" },
    })
    expect(twoGroups).toContain('<li role="none"><ul role="group" aria-labelledby="two-group-0">')
    expect(twoGroups).toContain(
      '<li role="none" class="border-t border-subtle"><ul role="group" aria-labelledby="two-group-1">',
    )

    const middleGroup = renderOpenCombobox({
      id: "mid",
      items: ["A", "B", "C"],
      groupOf: (item) => (item === "B" ? { id: "mid", label: "Middle" } : null),
    })
    expect(middleGroup).toContain(
      '<li role="none" class="border-t border-b border-subtle"><ul role="group" aria-labelledby="mid-group-1">',
    )
  })

  it("finds a child by an alias, with its parent above it", () => {
    const html = groupedOpen({ query: "restaurant" })
    expect(html).toContain(">Eating out<")
    expect(html).toContain(">Food<")
    expect(html).not.toContain(">Groceries<")
    expect(statusRegion(grouped({ query: "restaurant" }))).toContain(">1 match<")
  })

  it("reads a chosen child with its group in the closed field", () => {
    expect(grouped({ value: named("Eating out")[0] })).toContain('value="Eating out (Food)"')
    expect(grouped({ value: named("Food")[0] })).toContain('value="Food"')
  })

  it("offers Create as the last row for a query no item is called", () => {
    const html = groupedOpen({ query: "Gym", onCreate: () => {} })
    expect(html).toMatch(/role="option"[^>]*>.*Create “Gym”/)
    // Nothing else matches, so it is the only option, numbered as the first.
    expect(html).toContain(`id="${comboboxOptionId("category", 0)}"`)
    expect(html).not.toContain(`id="${comboboxOptionId("category", 1)}"`)
    expect(statusRegion(grouped({ query: "Gym", onCreate: () => {} }))).toContain(
      "No matches. You can create “Gym”.",
    )
    expect(html).not.toContain(">No matches<")
  })

  it("puts Create after the matches when some items match", () => {
    const html = groupedOpen({ query: "gi", onCreate: () => {} })
    expect(html.indexOf(">Gift<")).toBeLessThan(html.indexOf("Create “gi”"))
  })

  it("offers no Create for a query that is already an item's name, in any case", () => {
    expect(groupedOpen({ query: "  food ", onCreate: () => {} })).not.toContain("Create “")
  })

  it("offers no Create without onCreate", () => {
    expect(groupedOpen({ query: "Gym" })).not.toContain("Create “")
  })
})

class StubNode extends EventTarget {
  nodeType: number
  tagName: string
  localName: string
  childNodes: StubNode[] = []
  parentNode: StubNode | null = null
  attrs = new Map<string, string>()
  style: Record<string, string> = {}
  data = ""
  nodeValue = ""
  value = ""
  disabled = false
  clientTop = 0
  clientHeight = 0
  offsetHeight = 0
  scrollTop = 0
  oninput = null
  onkeydown = null
  onclick = null
  onmousedown = null
  onblur = null

  constructor(private doc: StubDocument, tag: string, nodeType = 1) {
    super()
    this.nodeType = nodeType
    this.localName = tag.toLowerCase()
    this.tagName = tag.toUpperCase()
  }

  get firstChild(): StubNode | null {
    return this.childNodes[0] ?? null
  }
  get lastChild(): StubNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null
  }
  get nextSibling(): StubNode | null {
    if (!this.parentNode) return null
    const idx = this.parentNode.childNodes.indexOf(this)
    return idx >= 0 ? this.parentNode.childNodes[idx + 1] ?? null : null
  }
  get textContent(): string {
    if (this.nodeType === 3) return this.data
    return this.childNodes.map((child) => child.textContent).join("")
  }
  set textContent(value: string) {
    this.childNodes = value ? [new StubNode(this.doc, "#text", 3)] : []
    if (this.childNodes[0]) this.childNodes[0].data = value
  }
  get outerHTML(): string {
    if (this.nodeType === 3) {
      return this.data.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    }
    let attrs = ""
    for (const [name, value] of this.attrs) {
      attrs += value === ""
        ? ` ${name}`
        : ` ${name}="${value.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}"`
    }
    const inner = this.childNodes.map((child) => child.outerHTML).join("")
    return `<${this.localName}${attrs}>${inner}</${this.localName}>`
  }
  get className(): string {
    return this.attrs.get("class") ?? ""
  }
  set className(value: string) {
    this.attrs.set("class", value)
  }
  setAttribute(name: string, value: string) {
    this.attrs.set(name, String(value))
  }
  removeAttribute(name: string) {
    this.attrs.delete(name)
  }
  toggleAttribute(name: string, force?: boolean): boolean {
    const next = force ?? !this.attrs.has(name)
    if (next) this.attrs.set(name, "")
    else this.attrs.delete(name)
    return next
  }
  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null
  }
  contains(node: StubNode | null): boolean {
    if (node === this) return true
    return this.childNodes.some((child) => child.contains(node))
  }
  insertBefore(child: StubNode, before: StubNode | null): StubNode {
    if (child.parentNode) child.parentNode.removeChild(child)
    child.parentNode = this
    const at = before ? this.childNodes.indexOf(before) : -1
    if (at >= 0) this.childNodes.splice(at, 0, child)
    else this.childNodes.push(child)
    return child
  }
  appendChild(child: StubNode): StubNode {
    return this.insertBefore(child, null)
  }
  removeChild(child: StubNode): StubNode {
    const at = this.childNodes.indexOf(child)
    if (at >= 0) this.childNodes.splice(at, 1)
    child.parentNode = null
    return child
  }
  findByAttr(name: string, value: string): StubNode | null {
    for (const child of this.childNodes) {
      if (child.getAttribute(name) === value) return child
      const nested = child.findByAttr(name, value)
      if (nested) return nested
    }
    return null
  }
  querySelector(_selector: string): StubNode | null {
    return null
  }
  setCustomValidity(_message: string) {}
  select() {}
  focus() {
    this.doc.activeElement = this
  }
  getBoundingClientRect() {
    return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }
  }
  getRootNode() {
    return this.doc
  }
}

class StubDocument extends EventTarget {
  documentElement: StubNode
  body: StubNode
  activeElement: StubNode | null = null
  constructor() {
    super()
    this.documentElement = new StubNode(this, "html")
    this.body = new StubNode(this, "body")
  }
  createElement(tag: string): StubNode {
    return new StubNode(this, tag)
  }
  createElementNS(_ns: string, tag: string): StubNode {
    return new StubNode(this, tag)
  }
  createTextNode(text: string): StubNode {
    const node = new StubNode(this, "#text", 3)
    node.data = text
    node.nodeValue = text
    return node
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function withMountedCombobox(
  run: (ctx: {
    host: StubNode
    draw: (props: {
      onChange: (value: string | null) => void
      onCreate: (query: string) => Promise<string>
    }) => void
    unmount: () => void
    type: (value: string, isComposing?: boolean) => void
    pressEnter: () => void
  }) => Promise<void>,
) {
  const prevDocument = (globalThis as { document?: unknown }).document
  const doc = new StubDocument()
  const host = doc.createElement("div")
  doc.body.appendChild(host)
  Object.assign(globalThis, { document: doc })
  const draw = (props: {
    onChange: (value: string | null) => void
    onCreate: (query: string) => Promise<string>
  }) => {
    act(() => {
      mountRender(
        <Combobox
          id="late-create"
          ariaLabel="Category"
          items={["Food"]}
          value={null}
          onChange={props.onChange}
          onCreate={props.onCreate}
        />,
        host as unknown as Element,
      )
    })
  }
  const unmount = () => act(() => mountRender(null, host as unknown as Element))
  const input = () => {
    const node = host.findByAttr("role", "combobox")
    if (!node) throw new Error("combobox input not mounted")
    return node
  }
  const type = (value: string, isComposing = false) => {
    act(() => {
      const node = input()
      node.value = value
      node.dispatchEvent(Object.assign(new Event("input"), { isComposing }))
    })
  }
  const pressEnter = () => {
    act(() => {
      input().dispatchEvent(
        Object.assign(new Event("keydown", { cancelable: true }), {
          key: "Enter",
          ctrlKey: false,
          metaKey: false,
          altKey: false,
        }),
      )
    })
  }
  try {
    await run({ host, draw, unmount, type, pressEnter })
  } finally {
    unmount()
    if (prevDocument === undefined) delete (globalThis as { document?: unknown }).document
    else (globalThis as { document?: unknown }).document = prevDocument
  }
}

describe("Combobox pending create settlement", () => {
  it("calls the latest onChange when a pending create resolves after re-render", async () => {
    const pending = deferred<string>()
    const firstCalls: Array<string | null> = []
    const secondCalls: Array<string | null> = []
    const onCreate = () => pending.promise
    await withMountedCombobox(async ({ draw, type, pressEnter }) => {
      draw({ onChange: (value) => firstCalls.push(value), onCreate })
      type("Gym")
      pressEnter()
      draw({ onChange: (value) => secondCalls.push(value), onCreate })
      await act(async () => {
        pending.resolve("Gym")
        await pending.promise
      })
      expect(firstCalls).toEqual([])
      expect(secondCalls).toEqual(["Gym"])
    })
  })

  it("ignores a pending create that resolves or rejects after unmount", async () => {
    for (const shouldReject of [false, true]) {
      const pending = deferred<string>()
      const calls: Array<string | null> = []
      let started = 0
      await withMountedCombobox(async ({ draw, unmount, type, pressEnter }) => {
        draw({
          onChange: (value) => calls.push(value),
          onCreate: () => {
            started++
            return pending.promise
          },
        })
        type("Gym")
        pressEnter()
        expect(started).toBe(1)
        unmount()
        await act(async () => {
          if (shouldReject) pending.reject(new Error("boom"))
          else pending.resolve("Gym")
          await pending.promise.catch(() => {})
          await Promise.resolve()
        })
        expect(calls).toEqual([])
      })
    }
  })

  it("ignores a pending create that resolves or rejects after IME composition input", async () => {
    for (const shouldReject of [false, true]) {
      const pending = deferred<string>()
      const calls: Array<string | null> = []
      let started = 0
      await withMountedCombobox(async ({ host, draw, type, pressEnter }) => {
        draw({
          onChange: (value) => calls.push(value),
          onCreate: () => {
            started++
            return pending.promise
          },
        })
        type("Gym")
        pressEnter()
        expect(started).toBe(1)
        type("한", true)
        await act(async () => {
          if (shouldReject) pending.reject(new Error("boom"))
          else pending.resolve("Gym")
          await pending.promise.catch(() => {})
          await Promise.resolve()
        })
        expect(calls).toEqual([])
        expect(host.findByAttr("role", "alert")).toBeNull()
      })
    }
  })
})

describe("Combobox closed list work (#2524)", () => {
  it("draws no options and does not call filter while closed with no query", () => {
    let filterCalls = 0
    const html = render(
      <Combobox
        id="closed-idle"
        ariaLabel="Currency"
        items={["BTC", "ETH", "USD"]}
        onChange={() => {}}
        filter={(all, q) => {
          filterCalls++
          return all.filter((item) => item.includes(q))
        }}
      />,
    )

    expect(html.match(/role="option"/g)).toBeNull()
    expect(filterCalls).toBe(0)
  })

  it("draws no options while closed with a controlled query, keeping the live count", () => {
    const html = render(
      <Combobox
        id="closed-query"
        ariaLabel="Currency"
        items={["BTC", "ETH", "USD"]}
        query="ET"
        onChange={() => {}}
      />,
    )

    expect(html.match(/role="option"/g)).toBeNull()
    expect(html).toContain(">1 match<")
  })

  it("skips emptyMessage callback while closed with no query", () => {
    let emptyCalls = 0
    const html = render(
      <Combobox
        id="closed-empty-fn"
        ariaLabel="Currency"
        items={[]}
        onChange={() => {}}
        emptyMessage={(query) => {
          emptyCalls++
          return `Nothing for ${query}`
        }}
      />,
    )

    expect(emptyCalls).toBe(0)
    expect(html).not.toContain("Nothing for")
  })

  it("opens on ArrowDown, ArrowUp, Alt+ArrowDown and click without stealing cleared highlight", () => {
    const prevDocument = (globalThis as { document?: unknown }).document
    const doc = new StubDocument()
    const host = doc.createElement("div")
    doc.body.appendChild(host)
    Object.assign(globalThis, { document: doc })
    const mount = (props: Partial<Parameters<typeof Combobox<string>>[0]> = {}) => {
      act(() => {
        mountRender(
          <Combobox
            id="kbd-open"
            ariaLabel="Coin"
            items={["Disabled", "BTC", "ETH"]}
            isItemDisabled={(item) => item === "Disabled"}
            onChange={() => {}}
            {...props}
          />,
          host as unknown as Element,
        )
      })
    }
    const input = () => host.findByAttr("role", "combobox")!
    const countOptions = (node: StubNode): number =>
      (node.getAttribute("role") === "option" ? 1 : 0) +
      node.childNodes.reduce((sum, child) => sum + countOptions(child), 0)
    const key = (k: string, altKey = false) => {
      act(() => {
        input().dispatchEvent(
          Object.assign(new Event("keydown", { cancelable: true }), {
            key: k,
            ctrlKey: false,
            metaKey: false,
            altKey,
          }),
        )
      })
    }
    const click = () => {
      act(() => {
        input().dispatchEvent(new Event("click", { bubbles: true }))
      })
    }
    const close = () => key("Escape")
    try {
      mount()
      expect(countOptions(host)).toBe(0)

      // ArrowDown opens and skips the disabled first row.
      key("ArrowDown")
      expect(input().getAttribute("aria-expanded")).toBe("true")
      expect(input().getAttribute("aria-activedescendant")).toBe("kbd-open-option-1")
      expect(countOptions(host)).toBe(3)
      close()
      expect(countOptions(host)).toBe(0)

      // ArrowUp opens on the last enabled row.
      key("ArrowUp")
      expect(input().getAttribute("aria-activedescendant")).toBe("kbd-open-option-2")
      close()

      // Alt+ArrowDown opens a non-empty list with no highlight (guards wasEmpty).
      key("ArrowDown", true)
      expect(input().getAttribute("aria-expanded")).toBe("true")
      expect(input().getAttribute("aria-activedescendant")).toBeNull()
      close()

      // Clicking with a controlled query opens and highlights the matching row.
      mount({ query: "et" })
      expect(countOptions(host)).toBe(0)
      click()
      expect(input().getAttribute("aria-expanded")).toBe("true")
      expect(countOptions(host)).toBe(1)
      expect(input().getAttribute("aria-activedescendant")).toBe("kbd-open-option-0")
    } finally {
      act(() => mountRender(null, host as unknown as Element))
      if (prevDocument === undefined) delete (globalThis as { document?: unknown }).document
      else (globalThis as { document?: unknown }).document = prevDocument
    }
  })

  it("skips filtering for closed non-opening keys and filters only once on Alt+ArrowDown", () => {
    const prevDocument = (globalThis as { document?: unknown }).document
    const doc = new StubDocument()
    const host = doc.createElement("div")
    doc.body.appendChild(host)
    Object.assign(globalThis, { document: doc })
    let filterCalls = 0
    const key = (k: string, altKey = false) => {
      act(() => {
        host.findByAttr("role", "combobox")!.dispatchEvent(
          Object.assign(new Event("keydown", { cancelable: true }), {
            key: k,
            ctrlKey: false,
            metaKey: false,
            altKey,
          }),
        )
      })
    }
    try {
      act(() => {
        mountRender(
          <Combobox
            id="closed-keys"
            ariaLabel="Coin"
            items={["BTC", "ETH", "USD"]}
            onChange={() => {}}
            filter={(all, q) => {
              filterCalls++
              return filterItems(all, q)
            }}
          />,
          host as unknown as Element,
        )
      })
      for (const k of ["Enter", "Escape", "Home", "End"]) key(k)
      key("ArrowUp", true)
      expect(filterCalls).toBe(0)

      key("ArrowDown", true)
      expect(filterCalls).toBe(1)
    } finally {
      act(() => mountRender(null, host as unknown as Element))
      if (prevDocument === undefined) delete (globalThis as { document?: unknown }).document
      else (globalThis as { document?: unknown }).document = prevDocument
    }
  })

  it("highlights the first row when items arrive under an open empty popup", () => {
    const prevDocument = (globalThis as { document?: unknown }).document
    const doc = new StubDocument()
    const host = doc.createElement("div")
    doc.body.appendChild(host)
    Object.assign(globalThis, { document: doc })
    const mount = (items: string[]) => {
      act(() => {
        mountRender(
          <Combobox id="arrive" ariaLabel="Coin" items={items} onChange={() => {}} />,
          host as unknown as Element,
        )
      })
    }
    const input = () => host.findByAttr("role", "combobox")!
    try {
      mount([])
      act(() => {
        input().dispatchEvent(new Event("click", { bubbles: true }))
      })
      expect(input().getAttribute("aria-expanded")).toBe("true")
      expect(input().getAttribute("aria-activedescendant")).toBeNull()

      mount(["BTC", "ETH"])
      expect(input().getAttribute("aria-activedescendant")).toBe("arrive-option-0")
    } finally {
      act(() => mountRender(null, host as unknown as Element))
      if (prevDocument === undefined) delete (globalThis as { document?: unknown }).document
      else (globalThis as { document?: unknown }).document = prevDocument
    }
  })
})
