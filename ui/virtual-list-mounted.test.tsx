import { signal } from "@preact/signals"
import { expect } from "@std/expect"
import { type ComponentChildren, createRef, render } from "preact"
import { act } from "preact/test-utils"
import { VirtualList, type VirtualListHandle, type VirtualListItem } from "./virtual-list.tsx"

const items = Array.from({ length: 10000 }, (_, i): VirtualListItem => ({
  key: String(i),
  kind: i % 100 === 0 ? "heading" : "row",
}))

/** Just the elements Preact mounts for a list whose rows are empty or one plain element. */
class Box extends EventTarget {
  onfocusin = null
  onfocusout = null
  contains(node: Box | null) {
    return node !== null && this.children.includes(node)
  }
  children: Box[] = []
  style = { top: "" }
  dataset = { key: "" }
  parentNode?: Box
  setAttribute(name: string, value: string) {
    if (name === "data-key") this.dataset.key = value
  }
  insertBefore(child: Box, before: Box | null) {
    child.parentNode?.removeChild(child)
    child.parentNode = this
    this.children.splice(before ? this.children.indexOf(before) : this.children.length, 0, child)
  }
  removeChild(child: Box) {
    this.children.splice(this.children.indexOf(child), 1)
  }
}

/** Deliver a batch for each newly observed box, as in a browser layout pass. */
function mount(top = 0) {
  const body = new Box()
  const listRef = createRef<VirtualListHandle>()
  const observers = new Set<Observer>()
  class Observer {
    boxes = new Set<Box>()
    constructor(readonly notify: (entries: object[]) => void) {}
    observe(box: Box) {
      observers.add(this)
      this.boxes.add(box)
    }
    disconnect() {
      observers.delete(this)
    }
  }
  const globals = {
    document: {
      body,
      createElementNS: () => Object.assign(new Box(), { getBoundingClientRect: () => ({ top }) }),
    },
    innerHeight: 800,
    scrollBy: (options: ScrollToOptions) => top -= options.top!,
    ResizeObserver: Observer,
    IntersectionObserver: Observer,
  }
  Object.assign(globalThis, globals)
  const host = document.body
  const draw = (
    data: VirtualListItem[],
    renderItem: (item: VirtualListItem) => ComponentChildren = () => null,
  ) =>
    act(() =>
      render(
        <VirtualList
          listRef={listRef}
          items={data}
          estimates={{ heading: 40, row: 100 }}
          renderItem={renderItem}
        />,
        host,
      )
    )
  draw(items)
  return {
    draw,
    row: (key: string) => body.children[0].children.find((box) => box.dataset.key === key),
    get top() {
      return top
    },
    jump: () => act(() => listRef.current!.scrollToKey("750")),
    moveTo(y: number) {
      top = y
    },
    rowTop(key: string) {
      const row = body.children[0].children.find((box) => box.dataset.key === key)
      return row && top + parseFloat(row.style.top)
    },
    measure() {
      act(() => {
        for (const observer of observers) {
          const entries = [...observer.boxes].map((target) => {
            const key = Number(target.dataset.key)
            return { target, contentRect: { height: key >= 740 && key <= 743 ? 220 : 40 } }
          })
          observer.notify(entries)
        }
      })
    },
    [Symbol.dispose]() {
      render(null, host)
      for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key)
      expect(observers.size).toBe(0)
    },
  }
}

Deno.test("a keyed jump stays centered through successive measurements", () => {
  using list = mount()
  list.jump()
  for (let i = 0; i < 6; i++) list.measure()
  expect(list.rowTop("750")).toBe(400)
})

Deno.test("offscreen Tab keeps its destination mounted between focusout and focusin", () => {
  using list = mount()
  list.jump()
  const from = list.row("750")!
  act(() => {
    from.dispatchEvent(new Event("focusin"))
  })
  list.moveTo(0)
  act(() => {
    dispatchEvent(new Event("scroll"))
  })
  const to = list.row("751")!
  act(() => {
    from.dispatchEvent(Object.assign(new Event("focusout"), { relatedTarget: to }))
  })
  expect(list.row("751")).toBe(to)
  act(() => {
    to.dispatchEvent(new Event("focusin"))
  })
  expect(list.row("752")).toBeDefined()
  act(() => {
    to.dispatchEvent(Object.assign(new Event("focusout"), { relatedTarget: document.body }))
  })
  expect(list.row("751")).toBeUndefined()
})

Deno.test("a removed focused row stays unpinned when its key returns", () => {
  using list = mount()
  list.jump()
  act(() => {
    list.row("750")!.dispatchEvent(new Event("focusin"))
  })
  list.moveTo(0)
  list.draw([])
  list.draw(items)
  expect(list.row("750")).toBeUndefined()
})

Deno.test("collapsing a panel above the list fills the viewport without scrolling", () => {
  using list = mount(900)
  list.measure()
  list.moveTo(0)
  for (let i = 0; i < 6; i++) list.measure()
  expect(list.rowTop("19")).toBe(760)
})

Deno.test("user scrolling cancels pending jump corrections", () => {
  using list = mount()
  list.jump()
  list.moveTo(0)
  act(() => {
    dispatchEvent(new Event("scroll"))
  })
  list.measure()
  expect(list.rowTop("0")).toBe(0)
})

Deno.test("removing a pending target does not revive the jump when it returns", () => {
  using list = mount()
  list.jump()
  const position = list.top
  list.draw([])
  list.draw(items)
  list.measure()
  expect(list.top).toBe(position)
})

/** Rows 0 to 10 are in the window at the top; `calls` lists the keys drawn since it was emptied. */
function mountCounted() {
  const list = mount()
  const calls: string[] = []
  const picked = signal("none")
  const renderItem = ({ key }: VirtualListItem) => {
    calls.push(key)
    return <p data-key={key === "5" ? picked.value : key} />
  }
  list.draw(items, renderItem)
  calls.length = 0
  return {
    list,
    calls,
    picked,
    renderItem,
    content: (key: string) => list.row(key)?.children[0]?.dataset.key,
    scroll(y: number) {
      calls.length = 0
      list.moveTo(-y)
      act(() => {
        dispatchEvent(new Event("scroll"))
      })
    },
    [Symbol.dispose]: () => list[Symbol.dispose](),
  }
}

const firstWindow = Array.from({ length: 11 }, (_, i) => String(i))

Deno.test("scrolling by one row draws only the row that enters", () => {
  using counted = mountCounted()
  counted.scroll(100)
  expect(counted.calls).toEqual(["11"])
  expect(counted.content("11")).toBe("11")
  expect(counted.content("4")).toBe("4")
})

Deno.test("a measurement moves the drawn rows without drawing them again", () => {
  using counted = mountCounted()
  expect(counted.list.rowTop("2")).toBe(140)
  counted.list.measure()
  expect(counted.list.rowTop("2")).toBe(80)
  expect(counted.calls).toContain("11")
  expect(counted.calls.filter((key) => firstWindow.includes(key))).toEqual([])
})

Deno.test("a new renderItem draws every visible row again", () => {
  using counted = mountCounted()
  counted.list.draw(items, ({ key }) => <p data-key={`new ${key}`} />)
  expect(firstWindow.map(counted.content)).toEqual(firstWindow.map((key) => `new ${key}`))
})

Deno.test("replacing one item under the same key draws only that row again", () => {
  using counted = mountCounted()
  counted.list.draw(items.with(3, { ...items[3] }), counted.renderItem)
  expect(counted.calls).toEqual(["3"])
})

Deno.test("a signal change draws only the row that reads it, and a scroll keeps the result", () => {
  using counted = mountCounted()
  act(() => {
    counted.picked.value = "picked"
  })
  expect(counted.calls).toEqual(["5"])
  expect(counted.content("5")).toBe("picked")
  counted.scroll(100)
  expect(counted.content("5")).toBe("picked")
})

Deno.test("a row that left the window is drawn again when it returns", () => {
  using counted = mountCounted()
  counted.scroll(5000)
  expect(counted.list.row("5")).toBeUndefined()
  counted.picked.value = "picked"
  counted.scroll(0)
  // The section heading stayed mounted.
  expect(counted.calls).toEqual(firstWindow.slice(1))
  expect(counted.content("5")).toBe("picked")
})
