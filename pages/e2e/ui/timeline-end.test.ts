import { assertEquals, assertThrows } from "@std/assert"
import { observeTimelineEnd } from "./timeline-end.ts"

Deno.test("Timeline live: axe setup sees the end enter view even in a single batch", () => {
  const marker = {} as Element
  const dataset: DOMStringMap = {}
  const box = { querySelector: () => marker, dataset }
  const original = Object.getOwnPropertyDescriptor(globalThis, "IntersectionObserver")
  class Observer {
    constructor(readonly deliver: (entries: { isIntersecting: boolean }[]) => void) {}

    observe(target: Element) {
      assertEquals(target === marker, true)
      const hidden = { isIntersecting: false }
      const visible = { isIntersecting: true }
      this.deliver([hidden, visible])
      assertEquals(dataset.e2eEnd, "in")
      this.deliver([hidden])
      assertEquals(dataset.e2eEnd, "out")
      this.deliver([visible, hidden])
    }
  }
  Object.defineProperty(globalThis, "IntersectionObserver", { configurable: true, value: Observer })
  try {
    observeTimelineEnd(box)
    assertEquals(dataset.e2eEnd, "out")
  } finally {
    if (original) Object.defineProperty(globalThis, "IntersectionObserver", original)
    else Reflect.deleteProperty(globalThis, "IntersectionObserver")
  }
})

Deno.test("Timeline live: setup fails immediately without an end marker", () => {
  const box = { querySelector: () => null, dataset: {} }
  assertThrows(() => observeTimelineEnd(box), Error, "the live timeline has no end marker")
})
