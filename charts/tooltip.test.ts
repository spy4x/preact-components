import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { placeTooltip, positionTooltip, visibleBounds } from "./tooltip.ts"

const box = { left: 0, top: 0, right: 400, bottom: 300 }
const size = { width: 120, height: 60 }

describe("placeTooltip", () => {
  it("puts the tooltip to the right of the point, centred on it", () => {
    expect(placeTooltip({ x: 100, y: 150 }, size, box)).toEqual({
      left: 112,
      top: 120,
      side: "right",
    })
  })

  it("flips to the left of the point when the right has no room", () => {
    expect(placeTooltip({ x: 350, y: 150 }, size, box)).toEqual({
      left: 218,
      top: 120,
      side: "left",
    })
  })

  it("pushes the tooltip back inside when neither side has room", () => {
    const narrow = { left: 0, top: 0, right: 200, bottom: 300 }

    expect(placeTooltip({ x: 100, y: 150 }, size, narrow)).toEqual({
      left: 0,
      top: 120,
      side: "left",
    })
  })

  it("keeps the tooltip inside the top and bottom edges at the first and last value", () => {
    expect(placeTooltip({ x: 100, y: 5 }, size, box).top).toBe(0)
    expect(placeTooltip({ x: 100, y: 298 }, size, box).top).toBe(240)
  })

  it("keeps the top-left corner in view when the tooltip is larger than the space", () => {
    const tiny = { left: 10, top: 20, right: 60, bottom: 50 }

    expect(placeTooltip({ x: 30, y: 30 }, size, tiny)).toMatchObject({ left: 10, top: 20 })
  })
})

describe("visibleBounds", () => {
  it("is the part of the chart inside the viewport, kept 8 pixels off its edges", () => {
    const chart = { left: -50, top: 100, right: 500, bottom: 900 }

    expect(visibleBounds(chart, { width: 375, height: 812 })).toEqual({
      left: 8,
      top: 100,
      right: 367,
      bottom: 804,
    })
  })
})

describe("positionTooltip", () => {
  /** Runs `run` with temporary `document` and `getComputedStyle` globals, then restores them. */
  function withGlobals(direction: "ltr" | "rtl" | undefined, run: () => void): void {
    const savedDoc = Object.getOwnPropertyDescriptor(globalThis, "document")
    const savedGet = Object.getOwnPropertyDescriptor(globalThis, "getComputedStyle")
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      writable: true,
      value: { documentElement: { clientWidth: 1000, clientHeight: 800 } },
    })
    if (direction === undefined) {
      Reflect.deleteProperty(globalThis, "getComputedStyle")
    } else {
      Object.defineProperty(globalThis, "getComputedStyle", {
        configurable: true,
        writable: true,
        value: () => ({ direction }),
      })
    }
    try {
      run()
    } finally {
      if (savedDoc) Object.defineProperty(globalThis, "document", savedDoc)
      else Reflect.deleteProperty(globalThis, "document")
      if (savedGet) Object.defineProperty(globalThis, "getComputedStyle", savedGet)
      else Reflect.deleteProperty(globalThis, "getComputedStyle")
    }
  }

  function fakeRoot(rect: { left: number; top: number; right: number; bottom: number }) {
    return { getBoundingClientRect: () => rect } as unknown as HTMLElement
  }

  function fakeTooltip(width: number, height: number) {
    return {
      offsetWidth: width,
      offsetHeight: height,
      style: {} as Record<string, string>,
      dataset: {} as Record<string, string>,
    } as unknown as HTMLElement
  }

  it("writes insetInlineStart from the left edge in LTR", () => {
    withGlobals("ltr", () => {
      const root = fakeRoot({ left: 100, top: 50, right: 500, bottom: 350 })
      const tip = fakeTooltip(120, 60)
      positionTooltip(root, tip, { x: 200, y: 200 })
      expect(tip.style.insetInlineStart).toBe("112px")
      expect(tip.style.left).toBeUndefined()
      expect(tip.style.top).toBe("120px")
      expect(tip.dataset.side).toBe("right")
    })
  })

  it("writes insetInlineStart from the right edge in RTL", () => {
    withGlobals("rtl", () => {
      const root = fakeRoot({ left: 100, top: 50, right: 500, bottom: 350 })
      const tip = fakeTooltip(120, 60)
      // placed.left = 212 (spans 212..332); from box.right (500): 500 - 212 - 120 = 168.
      positionTooltip(root, tip, { x: 200, y: 200 })
      expect(tip.style.insetInlineStart).toBe("168px")
      expect(tip.style.left).toBeUndefined()
      expect(tip.style.top).toBe("120px")
      expect(tip.dataset.side).toBe("right")
    })
  })

  it("defaults to LTR when getComputedStyle is unavailable", () => {
    withGlobals(undefined, () => {
      const root = fakeRoot({ left: 100, top: 50, right: 500, bottom: 350 })
      const tip = fakeTooltip(120, 60)
      positionTooltip(root, tip, { x: 200, y: 200 })
      expect(tip.style.insetInlineStart).toBe("112px")
      expect(tip.style.left).toBeUndefined()
    })
  })
})
