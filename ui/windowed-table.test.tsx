import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render as mountRender } from "preact"
import { act } from "preact/test-utils"
import { anchorIndex, windowedRowKey, WindowedTable } from "./windowed-table.tsx"

function keys(list: (string | number)[]): string[] {
  return list.map(windowedRowKey)
}

describe("anchorIndex", () => {
  it("holds a visible row when one row is prepended at index 0", () => {
    const prev = keys([1, 2, 3, 4, 5])
    const next = keys([0, 1, 2, 3, 4, 5])
    expect(anchorIndex(prev, next, windowedRowKey(3), false)).toBe(3)
  })

  it("holds a visible row when a batch of rows is prepended at index 0", () => {
    const prev = keys(Array.from({ length: 100 }, (_, i) => i + 1))
    const batch = Array.from({ length: 25 }, (_, i) => i - 24)
    const next = keys([...batch, ...prev.map((_, i) => i + 1)])
    expect(anchorIndex(prev, next, windowedRowKey(50), false)).toBe(74)
  })

  it("does not scroll down when parked at the top and a row is prepended", () => {
    const prev = keys([1, 2, 3])
    const next = keys([0, 1, 2, 3])
    expect(anchorIndex(prev, next, windowedRowKey(1), true)).toBe(-1)
    // When row 0 is partially scrolled above the top edge, hold its position.
    expect(anchorIndex(prev, next, windowedRowKey(1), false)).toBe(1)
  })

  it("holds when a row is inserted at a non-zero index above the viewport", () => {
    const prev = keys([1, 2, 3, 4, 5])
    const next = keys([1, 2, 99, 3, 4, 5])
    expect(anchorIndex(prev, next, windowedRowKey(4), false)).toBe(4)
  })

  it("holds when a capped live feed prepends at the top and drops at the bottom", () => {
    const prev = keys([1, 2, 3, 4, 5])
    const next = keys([0, 1, 2, 3, 4])
    expect(anchorIndex(prev, next, windowedRowKey(3), false)).toBe(3)
  })

  it("does not scroll when rows are appended at the end", () => {
    const prev = keys([1, 2, 3])
    const next = keys([1, 2, 3, 4, 5])
    expect(anchorIndex(prev, next, windowedRowKey(2), false)).toBe(-1)
  })

  it("does not chase the held row when a sort reorders the list", () => {
    const prev = keys([1, 2, 3, 4, 5])
    expect(anchorIndex(prev, keys([5, 4, 3, 2, 1]), windowedRowKey(3), false)).toBe(-1)
    // Even a reorder strictly below the held row disqualifies anchoring.
    expect(anchorIndex(prev, keys([0, 1, 2, 3, 5, 4]), windowedRowKey(2), false)).toBe(-1)
  })

  it("does not chase when a changed search drops the held row", () => {
    const prev = keys([1, 2, 3, 4, 5])
    const next = keys([10, 20, 30])
    expect(anchorIndex(prev, next, windowedRowKey(3), false)).toBe(-1)
  })

  it("does not chase when narrowing, switching, or widening a search keeps the held row", () => {
    // Narrowing search drops rows above held.
    expect(
      anchorIndex(keys([1, 2, 3, 4, 5, 6]), keys([2, 4, 6]), windowedRowKey(6), false),
    ).toBe(-1)
    // Switching search replaces rows above held.
    expect(
      anchorIndex(keys([1, 2, 3, 50]), keys([4, 5, 50]), windowedRowKey(50), false),
    ).toBe(-1)
    // Widening/clearing search splits existing rows above held across multiple insertion gaps.
    const filtered = keys([5, 15, 25, 35, 45, 50])
    const full = keys(Array.from({ length: 100 }, (_, i) => i + 1))
    expect(anchorIndex(filtered, full, windowedRowKey(50), false)).toBe(-1)
    expect(anchorIndex(filtered, full, windowedRowKey(15), false)).toBe(-1)
  })

  it("keeps numeric 1 and string '1' distinct", () => {
    expect(windowedRowKey(1)).not.toBe(windowedRowKey("1"))
    expect(
      anchorIndex(keys([1, 2, 3]), keys([0, "1", 2, 3]), windowedRowKey(1), false),
    ).toBe(-1)
    expect(
      anchorIndex(keys(["1", 2, 3]), keys([0, "1", 2, 3]), windowedRowKey("1"), false),
    ).toBe(1)
  })

  it("handles empty lists and single-row lists safely", () => {
    expect(anchorIndex([], [], windowedRowKey(1), false)).toBe(-1)
    expect(anchorIndex([], keys([1]), windowedRowKey(1), false)).toBe(-1)
    expect(anchorIndex(keys([1]), [], windowedRowKey(1), false)).toBe(-1)
    expect(anchorIndex(keys([1]), keys([0, 1]), windowedRowKey(1), true)).toBe(-1)
    expect(anchorIndex(keys([1]), keys([0, 1]), windowedRowKey(1), false)).toBe(1)
  })

  it("handles 10,000 keys", () => {
    const prev = keys(Array.from({ length: 10_000 }, (_, i) => i))
    const prepended = keys([-1, ...Array.from({ length: 10_000 }, (_, i) => i)])
    const batch = Array.from({ length: 25 }, (_, i) => i - 25)
    const batchNext = keys([...batch, ...Array.from({ length: 10_000 }, (_, i) => i)])
    const reversed = keys(Array.from({ length: 10_000 }, (_, i) => 9_999 - i))

    expect(anchorIndex(prev, prepended, windowedRowKey(5_000), false)).toBe(5_001)
    expect(anchorIndex(prev, batchNext, windowedRowKey(5_000), false)).toBe(5_025)
    expect(anchorIndex(prev, reversed, windowedRowKey(5_000), false)).toBe(-1)
  })
})

interface Rect {
  top: number
  bottom: number
  left: number
  right: number
  width: number
  height: number
}

function makeRect(top: number, height: number, width = 600): Rect {
  return { top, bottom: top + height, left: 0, right: width, width, height }
}

/** Minimal stub DOM for mounting WindowedTable and inspecting scrollBy calls and mounted rows. */
function windowedHost(initialScrollTop: number, rowHeight = 64, headHeight = 0) {
  let scrollTop = initialScrollTop
  const scrollCalls: number[] = []
  let rowCount = 0
  const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>()

  class NodeStub extends EventTarget {
    childNodes: NodeStub[] = []
    parentNode: NodeStub | null = null
    attrs = new Map<string, string>()
    style: Record<string, string> = {}
    data = ""
    nodeValue = ""
    localName: string
    tagName: string
    tabIndex = -1
    clientWidth = 600
    clientHeight = 288
    onkeydown: ((event: KeyboardEvent) => void) | null = null

    constructor(readonly nodeType: number, tag: string) {
      super()
      this.localName = tag.toLowerCase()
      this.tagName = tag.toUpperCase()
    }
    get parentElement(): NodeStub | null {
      return this.parentNode?.nodeType === 1 ? this.parentNode : null
    }
    getRootNode(): NodeStub {
      return host
    }
    get isConnected(): boolean {
      return this === host || (this.parentNode?.isConnected ?? false)
    }
    get firstChild(): NodeStub | null {
      return this.childNodes[0] ?? null
    }
    get lastChild(): NodeStub | null {
      return this.childNodes[this.childNodes.length - 1] ?? null
    }
    get nextSibling(): NodeStub | null {
      if (!this.parentNode) return null
      const i = this.parentNode.childNodes.indexOf(this)
      return i >= 0 ? this.parentNode.childNodes[i + 1] ?? null : null
    }
    get dataset(): Record<string, string | undefined> {
      const key = this.attrs.get("data-key")
      return key === undefined ? {} : { key }
    }
    get tHead(): { rows: [{ cells: NodeStub[] }] } | null {
      const head = this.childNodes.find((c) => c.localName === "thead")
      const row = head?.childNodes.find((c) => c.localName === "tr")
      return row ? { rows: [{ cells: row.childNodes.filter((c) => c.localName === "th") }] } : null
    }
    get scrollTop(): number {
      return this === panel ? scrollTop : 0
    }
    getBoundingClientRect(): Rect {
      if (this === panel) return makeRect(0, 288)
      if (this.localName === "tbody") return makeRect(headHeight - scrollTop, rowCount * rowHeight)
      if (this.attrs.has("data-key")) {
        const at = Number(this.attrs.get("aria-rowindex")) - 2
        return makeRect(headHeight + at * rowHeight - scrollTop, rowHeight)
      }
      return makeRect(0, 40, 200)
    }
    setAttribute(name: string, value: string) {
      this.attrs.set(name, String(value))
    }
    removeAttribute(name: string) {
      this.attrs.delete(name)
    }
    getAttribute(name: string): string | null {
      return this.attrs.get(name) ?? null
    }
    insertBefore(child: NodeStub, before: NodeStub | null): NodeStub {
      if (child.parentNode) child.parentNode.removeChild(child)
      child.parentNode = this
      const at = before ? this.childNodes.indexOf(before) : -1
      if (at >= 0) this.childNodes.splice(at, 0, child)
      else this.childNodes.push(child)
      return child
    }
    appendChild(child: NodeStub): NodeStub {
      return this.insertBefore(child, null)
    }
    removeChild(child: NodeStub): NodeStub {
      const at = this.childNodes.indexOf(child)
      if (at >= 0) this.childNodes.splice(at, 1)
      child.parentNode = null
      return child
    }
    closest(selector: string): NodeStub | null {
      return this.localName === selector ? this : (this.parentElement?.closest(selector) ?? null)
    }
    querySelectorAll(selector: string): NodeStub[] {
      const found: NodeStub[] = []
      const visit = (node: NodeStub) => {
        for (const child of node.childNodes) {
          if (
            selector === "tr[data-key]" && child.localName === "tr" && child.attrs.has("data-key")
          ) {
            found.push(child)
          }
          visit(child)
        }
      }
      visit(this)
      return found
    }
    querySelector(selector: string): NodeStub | null {
      const rowMatch = selector.match(/tr\[aria-rowindex="(\d+)"\]/)
      if (rowMatch) {
        const direct = selector.startsWith(":scope >")
        const target = rowMatch[1]
        const search = (node: NodeStub): NodeStub | null => {
          for (const child of node.childNodes) {
            if (child.localName === "tr" && child.attrs.get("aria-rowindex") === target) {
              return child
            }
            if (!direct) {
              const nested = search(child)
              if (nested) return nested
            }
          }
          return null
        }
        return search(this)
      }
      return null
    }
    override addEventListener(type: string, listener: EventListenerOrEventListenerObject) {
      super.addEventListener(type, listener)
      if (this === panel) {
        const set = listeners.get(type) ?? new Set()
        set.add(listener)
        listeners.set(type, set)
      }
    }
    override removeEventListener(type: string, listener: EventListenerOrEventListenerObject) {
      super.removeEventListener(type, listener)
      if (this === panel) listeners.get(type)?.delete(listener)
    }
    scrollBy(options: { top?: number }) {
      const delta = options.top ?? 0
      scrollCalls.push(delta)
      scrollTop += delta
    }
    scrollIntoView() {}
    focus() {
      doc.activeElement = this as unknown as null
    }
  }

  class ResizeObserverStub {
    observe() {}
    disconnect() {}
  }

  const prev = {
    document: (globalThis as { document?: unknown }).document,
    ResizeObserver: (globalThis as { ResizeObserver?: unknown }).ResizeObserver,
    getComputedStyle: (globalThis as { getComputedStyle?: unknown }).getComputedStyle,
    innerHeight: (globalThis as { innerHeight?: unknown }).innerHeight,
    Node: (globalThis as { Node?: unknown }).Node,
    addEventListener: globalThis.addEventListener,
    removeEventListener: globalThis.removeEventListener,
  }
  const panel = new NodeStub(1, "div")
  const host = panel
  const doc = Object.assign(new EventTarget(), {
    body: new NodeStub(1, "body"),
    documentElement: new NodeStub(1, "html"),
    activeElement: null,
    createElement: (tag: string) => new NodeStub(1, tag),
    createElementNS: (_ns: string, tag: string) => new NodeStub(1, tag),
    createTextNode: (text: string) => {
      const node = new NodeStub(3, "#text")
      node.data = text
      node.nodeValue = text
      return node
    },
  })
  Object.assign(globalThis, {
    document: doc,
    ResizeObserver: ResizeObserverStub,
    getComputedStyle: (node: unknown) => ({ overflowY: node === panel ? "auto" : "visible" }),
    innerHeight: 800,
    Node: { DOCUMENT_POSITION_FOLLOWING: 4, DOCUMENT_POSITION_PRECEDING: 2 },
    addEventListener: () => {},
    removeEventListener: () => {},
  })

  return {
    panel,
    scrollCalls,
    get scrollTop() {
      return scrollTop
    },
    setScrollTop(next: number) {
      scrollTop = next
      for (const listener of listeners.get("scroll") ?? []) {
        if (typeof listener === "function") listener(new Event("scroll"))
        else listener.handleEvent(new Event("scroll"))
      }
    },
    setRowCount(count: number) {
      rowCount = count
    },
    [Symbol.dispose]() {
      act(() => mountRender(null, host as unknown as Element))
      Object.assign(globalThis, prev)
    },
  }
}

describe("WindowedTable anchoring", () => {
  it("pins and scrolls to the anchored row when a batch prepend pushes it past overscan", () => {
    using host = windowedHost(50 * 64)
    const draw = (ids: number[]) => {
      host.setRowCount(ids.length)
      act(() => {
        mountRender(
          <WindowedTable
            caption="Invoices"
            headerSlot={<th>Invoice</th>}
            rows={ids}
            bodyKeys={ids}
            columnKey="id"
            rowHeight={64}
            previousFocus={{ current: undefined }}
            renderRow={(i) => <td>#{ids[i]}</td>}
          />,
          host.panel as unknown as Element,
        )
      })
    }

    const initial = Array.from({ length: 100 }, (_, i) => i + 1)
    draw(initial)
    // Scroll event updates viewport to row 50 (top = 3200).
    act(() => host.setScrollTop(50 * 64))
    expect(host.panel.querySelectorAll("tr[data-key]").some((r) => r.dataset.key === "51")).toBe(
      true,
    )
    host.scrollCalls.length = 0

    // Prepend 25 rows at once (1,600 px > viewport + overscan).
    const prepended = [...Array.from({ length: 25 }, (_, i) => i - 24), ...initial]
    draw(prepended)

    // Row 51 (index 50 -> 75) stays mounted and scrollBy restores it by 25 * 64 = 1600 px.
    expect(host.panel.querySelectorAll("tr[data-key]").some((r) => r.dataset.key === "51")).toBe(
      true,
    )
    expect(host.scrollCalls).toEqual([25 * 64])
  })

  it("does not anchor or scroll during a probe?.step Tab scan", () => {
    using host = windowedHost(50 * 64)
    let tabDispatches = 0
    const initial = Array.from({ length: 100 }, (_, i) => i + 1)
    const drawTable = (ids: number[]) => {
      host.setRowCount(ids.length)
      act(() => {
        mountRender(
          <WindowedTable
            caption="Invoices"
            headerSlot={<th>Invoice</th>}
            rows={ids}
            bodyKeys={ids}
            columnKey="id"
            rowHeight={64}
            previousFocus={{ current: undefined }}
            renderRow={(i) => {
              if (i >= 60) tabDispatches++
              return <td>#{ids[i]}</td>
            }}
          />,
          host.panel as unknown as Element,
        )
      })
    }

    drawTable(initial)
    act(() => host.setScrollTop(50 * 64))
    host.scrollCalls.length = 0

    // Trigger Tab on a mounted row so WindowedTable enters a probe?.step scan.
    const row = host.panel.querySelectorAll("tr[data-key]")[0]
    const originalRect = row.getBoundingClientRect.bind(row)
    let reads = 0
    row.getBoundingClientRect = () => {
      const rect = originalRect()
      reads++
      // Shift top between reads so anchoring during the scan would fire scrollBy.
      return { ...rect, top: rect.top + (reads > 2 ? 12 : 0) }
    }
    const event = new Event("keydown")
    Object.assign(event, { key: "Tab", shiftKey: false })
    act(() => {
      row.dispatchEvent(event)
    })

    expect(tabDispatches).toBeGreaterThan(0)
    expect(reads).toBe(0)
    expect(host.scrollCalls).toEqual([])
  })

  it("lets focusKey win over prepend anchoring", () => {
    using host = windowedHost(50 * 64)
    const previousFocus = { current: undefined as string | number | undefined }
    const draw = (ids: number[], focusKey?: number) => {
      host.setRowCount(ids.length)
      act(() => {
        mountRender(
          <WindowedTable
            caption="Invoices"
            headerSlot={<th>Invoice</th>}
            rows={ids}
            bodyKeys={ids}
            columnKey="id"
            rowHeight={64}
            focusKey={focusKey}
            previousFocus={previousFocus}
            renderRow={(i) => <td>#{ids[i]}</td>}
          />,
          host.panel as unknown as Element,
        )
        previousFocus.current = focusKey
      })
    }
    const initial = Array.from({ length: 100 }, (_, i) => i + 1)
    draw(initial)
    act(() => host.setScrollTop(50 * 64))
    host.scrollCalls.length = 0

    draw([0, ...initial], 90)
    expect(host.scrollCalls).toEqual([])
    expect((document.activeElement as unknown as { dataset?: { key?: string } })?.dataset?.key)
      .toBe("90")
  })

  it("does not scroll when parked at the top and a row is prepended", () => {
    using host = windowedHost(0, 64, 44)
    const draw = (ids: number[]) => {
      host.setRowCount(ids.length)
      act(() => {
        mountRender(
          <WindowedTable
            caption="Invoices"
            headerSlot={<th>Invoice</th>}
            rows={ids}
            bodyKeys={ids}
            columnKey="id"
            rowHeight={64}
            previousFocus={{ current: undefined }}
            renderRow={(i) => <td>#{ids[i]}</td>}
          />,
          host.panel as unknown as Element,
        )
      })
    }
    const initial = Array.from({ length: 10 }, (_, i) => i + 1)
    draw(initial)
    host.scrollCalls.length = 0

    draw([0, ...initial])
    expect(host.panel.querySelectorAll("tr[data-key]").some((r) => r.dataset.key === "0")).toBe(
      true,
    )
    expect(host.scrollCalls).toEqual([])
  })

  it("scrolls to hold row 1 when scrolled slightly into thead and a row is prepended", () => {
    using host = windowedHost(0, 64, 44)
    const draw = (ids: number[]) => {
      host.setRowCount(ids.length)
      act(() => {
        mountRender(
          <WindowedTable
            caption="Invoices"
            headerSlot={<th>Invoice</th>}
            rows={ids}
            bodyKeys={ids}
            columnKey="id"
            rowHeight={64}
            previousFocus={{ current: undefined }}
            renderRow={(i) => <td>#{ids[i]}</td>}
          />,
          host.panel as unknown as Element,
        )
      })
    }
    const initial = Array.from({ length: 10 }, (_, i) => i + 1)
    draw(initial)
    act(() => host.setScrollTop(20))
    const row1 = host.panel.querySelectorAll("tr[data-key]").find((r) => r.dataset.key === "1")!
    expect(row1.getBoundingClientRect().top).toBeGreaterThan(0)
    host.scrollCalls.length = 0

    draw([0, ...initial])
    expect(host.scrollCalls).toEqual([64])
  })
})
