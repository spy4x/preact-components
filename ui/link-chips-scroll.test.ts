import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { enhanceLinkChips } from "./link-chips-scroll.tsx"

interface FakeChipSpec {
  left: number
  right: number
  current?: boolean
  focusVisible?: boolean
}

interface FakeRowOptions {
  left?: number
  width?: number
  scrollWidth?: number
  rtl?: boolean
  paddingLeft?: number
  paddingRight?: number
  chips: FakeChipSpec[]
}

/**
 * One `LinkChips` row as the few DOM members `enhanceLinkChips` reads: a `ul[data-link-chips]`
 * with `a` chips whose bounding boxes shift by `-scrollLeft` as the row scrolls.
 */
function chipRow(options: FakeRowOptions) {
  const left = options.left ?? 16
  const width = options.width ?? 320
  const scrollWidth = options.scrollWidth ?? 700
  const rtl = options.rtl ?? false
  const paddingLeft = options.paddingLeft ?? (rtl ? 32 : 4)
  const paddingRight = options.paddingRight ?? (rtl ? 4 : 32)
  const listeners = new Map<string, Set<(event: Event) => void>>()
  let scrollLeft = 0
  const scrollCalls: ScrollToOptions[] = []

  const chips = options.chips.map((spec) => {
    const chip = {
      current: spec.current ?? false,
      focusVisible: spec.focusVisible ?? true,
      closest: (selector: string) => selector === "a" ? chip : null,
      matches: (selector: string) => selector === ":focus-visible" ? chip.focusVisible : false,
      getBoundingClientRect: () => ({
        left: spec.left - scrollLeft,
        right: spec.right - scrollLeft,
      }),
    }
    return chip
  })

  const row = {
    clientLeft: 0,
    clientWidth: width,
    scrollWidth,
    get scrollLeft() {
      return scrollLeft
    },
    set scrollLeft(value: number) {
      scrollLeft = value
    },
    scrollBy: (opts: ScrollToOptions) => {
      scrollCalls.push(opts)
      scrollLeft += opts.left ?? 0
    },
    getBoundingClientRect: () => ({ left, right: left + width }),
    contains: (node: unknown) => chips.includes(node as (typeof chips)[number]),
    querySelector: (selector: string) =>
      selector === 'a[aria-current="page"]' ? chips.find((chip) => chip.current) ?? null : null,
    addEventListener: (type: string, listener: (event: Event) => void) => {
      const set = listeners.get(type) ?? new Set()
      set.add(listener)
      listeners.set(type, set)
    },
    removeEventListener: (type: string, listener: (event: Event) => void) => {
      listeners.get(type)?.delete(listener)
    },
  }

  const root = {
    querySelectorAll: (selector: string) => selector === "ul[data-link-chips]" ? [row] : [],
  } as unknown as ParentNode

  const style = {
    direction: rtl ? "rtl" : "ltr",
    scrollPaddingLeft: `${paddingLeft}px`,
    scrollPaddingRight: `${paddingRight}px`,
  } as CSSStyleDeclaration

  /** Fires a bubbling `focusin` event originating on chip `index`. */
  const focusChip = (index: number) => {
    const event = { target: chips[index] } as unknown as Event
    for (const listener of [...(listeners.get("focusin") ?? [])]) listener(event)
  }

  /** Runs `fn` with `getComputedStyle` returning this row's direction and scroll padding. */
  const withStyle = <T>(fn: () => T): T => {
    const previous = globalThis.getComputedStyle
    globalThis.getComputedStyle = () => style
    try {
      return fn()
    } finally {
      globalThis.getComputedStyle = previous
    }
  }

  return { root, row, chips, listeners, scrollCalls, focusChip, withStyle }
}

describe("enhanceLinkChips", () => {
  it("scrolls an off-screen current chip clear of the fade on load in LTR", () => {
    // Row [16, 336], safe zone [20, 304]; current chip spans [410, 490].
    const demo = chipRow({
      chips: [
        { left: 20, right: 90 },
        { left: 410, right: 490, current: true },
      ],
    })
    demo.withStyle(() => {
      const undo = enhanceLinkChips(demo.root)
      expect(demo.row.scrollLeft).toBe(186)
      expect(demo.scrollCalls).toEqual([{ left: 186, behavior: "instant" }])
      undo()
    })
  })

  it("leaves the row unscrolled on load when the current chip is already clear of the fade", () => {
    const demo = chipRow({
      chips: [
        { left: 20, right: 90 },
        { left: 98, right: 190, current: true },
      ],
    })
    demo.withStyle(() => {
      const undo = enhanceLinkChips(demo.root)
      expect(demo.row.scrollLeft).toBe(0)
      expect(demo.scrollCalls).toEqual([])
      undo()
    })
  })

  it("scrolls a partly hidden chip clear of the inline-end fade on keyboard focus in LTR", () => {
    // Safe zone [20, 304]; chip 1 spans [280, 355.4] (partly under the 32 px fade and clipped).
    const demo = chipRow({
      chips: [
        { left: 20, right: 90 },
        { left: 280, right: 355.4 },
      ],
    })
    demo.withStyle(() => {
      const undo = enhanceLinkChips(demo.root)
      demo.focusChip(1)
      // Rounds away from zero so integer scrollLeft never leaves a subpixel inside the fade.
      expect(demo.row.scrollLeft).toBe(52)
      undo()
    })
  })

  it("scrolls a partly hidden chip clear of the start padding on Shift+Tab back in LTR", () => {
    const demo = chipRow({
      chips: [
        { left: 20, right: 90 },
        { left: 320, right: 400, current: true },
      ],
    })
    demo.withStyle(() => {
      const undo = enhanceLinkChips(demo.root)
      expect(demo.row.scrollLeft).toBe(96)
      demo.focusChip(0)
      // Chip 0 was at [20 - 96, 90 - 96] = [-76, -6]; safeLeft is 20 -> delta = -96.
      expect(demo.row.scrollLeft).toBe(0)
      undo()
    })
  })

  it("scrolls partly hidden chips clear of the left fade and right start edge in RTL", () => {
    // Row [16, 336], RTL: paddingLeft 32 (end fade), paddingRight 4 (start ring). Safe [48, 332].
    const demo = chipRow({
      rtl: true,
      chips: [
        { left: 250, right: 332 },
        { left: -53, right: 53 },
      ],
    })
    demo.withStyle(() => {
      const undo = enhanceLinkChips(demo.root)
      demo.focusChip(1)
      // Chip 1 left -53 < safeLeft 48 -> delta = -101, putting chip 1 at [48, 154].
      expect(demo.row.scrollLeft).toBe(-101)
      demo.focusChip(0)
      // Chip 0 was at [351, 433]; right 433 > safeRight 332 -> delta = +101, back to 0.
      expect(demo.row.scrollLeft).toBe(0)
      undo()
    })
  })

  it("scrolls an off-screen current chip clear of the left fade on load in RTL", () => {
    // Safe zone [48, 332]; current chip spans [-180, -100].
    const demo = chipRow({
      rtl: true,
      chips: [
        { left: 250, right: 332 },
        { left: -180, right: -100, current: true },
      ],
    })
    demo.withStyle(() => {
      const undo = enhanceLinkChips(demo.root)
      expect(demo.row.scrollLeft).toBe(-228)
      undo()
    })
  })

  it("does not scroll on pointer focus (:focus-visible false), so a click never misses", () => {
    const demo = chipRow({
      chips: [
        { left: 20, right: 90 },
        { left: 280, right: 360, focusVisible: false },
      ],
    })
    demo.withStyle(() => {
      const undo = enhanceLinkChips(demo.root)
      demo.focusChip(1)
      expect(demo.row.scrollLeft).toBe(0)
      undo()
    })
  })

  it("does nothing when the row does not overflow", () => {
    const demo = chipRow({
      width: 640,
      scrollWidth: 640,
      chips: [
        { left: 20, right: 90 },
        { left: 580, right: 660, current: true },
      ],
    })
    demo.withStyle(() => {
      const undo = enhanceLinkChips(demo.root)
      demo.focusChip(1)
      expect(demo.row.scrollLeft).toBe(0)
      undo()
    })
  })

  it("aligns a chip wider than the safe zone to its start edge without oscillating", () => {
    // Safe zone [20, 304] (284 px wide); chip is 340 px wide at [100, 440].
    const demo = chipRow({
      chips: [{ left: 100, right: 440 }],
    })
    demo.withStyle(() => {
      const undo = enhanceLinkChips(demo.root)
      demo.focusChip(0)
      // Aligns left (100) to safeLeft (20) -> delta = +80, chip now at [20, 360].
      expect(demo.row.scrollLeft).toBe(80)
      demo.focusChip(0)
      // Already aligned to start edge -> stays at 80.
      expect(demo.row.scrollLeft).toBe(80)
      undo()
    })
  })

  it("wires each row once when called twice, and removes its listener on undo", () => {
    const demo = chipRow({
      chips: [{ left: 280, right: 360 }],
    })
    demo.withStyle(() => {
      const first = enhanceLinkChips(demo.root)
      const second = enhanceLinkChips(demo.root)
      expect(demo.listeners.get("focusin")?.size).toBe(1)

      second()
      expect(demo.listeners.get("focusin")?.size).toBe(1)

      first()
      expect(demo.listeners.get("focusin")?.size).toBe(0)
      demo.focusChip(0)
      expect(demo.row.scrollLeft).toBe(0)
    })
  })
})
