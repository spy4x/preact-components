import { expect } from "@std/expect"
import { createRef, render } from "preact"
import { act } from "preact/test-utils"
import { VirtualList, type VirtualListHandle, type VirtualListItem } from "./virtual-list.tsx"

const items = Array.from({ length: 10000 }, (_, i): VirtualListItem => ({
  key: String(i),
  kind: i % 100 === 0 ? "heading" : "row",
}))

/** Just the elements Preact mounts for a list whose renderItem returns null. */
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
  const draw = (data: VirtualListItem[]) =>
    act(() =>
      render(
        <VirtualList
          listRef={listRef}
          items={data}
          estimates={{ heading: 40, row: 100 }}
          renderItem={() => null}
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
