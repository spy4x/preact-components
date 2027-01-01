import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  coachmarkMoved,
  goToDisabled,
  layoutMode,
  mirrorsPlacement,
  needsResolution,
  shouldDisarm,
  targetBox,
} from "./coachmark-internals.ts"

describe("Coachmark layout", () => {
  it("disarms on the fifth idle pass only while armed and before scrolling", () => {
    const idle = { frames: 0 }
    for (let pass = 0; pass < 4; pass++) {
      expect(shouldDisarm(true, false, idle)).toBe(false)
    }
    expect(shouldDisarm(true, false, idle)).toBe(true)
    expect(shouldDisarm(false, false, idle)).toBe(false)
    expect(shouldDisarm(true, true, idle)).toBe(false)
  })

  it("checks a present target every frame and retries a missing one on DOM or width changes", () => {
    expect(needsResolution(true, false, 640, 640)).toBe(true)
    expect(needsResolution(false, true, 640, 640)).toBe(true)
    expect(needsResolution(false, false, 640, 641)).toBe(true)
    expect(needsResolution(false, false, 640, 640)).toBe(false)
  })

  it("keeps the current box and measures replacements after marking and disconnecting", () => {
    const calls: string[] = []
    const first = { getBoundingClientRect: () => 1 }
    const next = { getBoundingClientRect: () => calls.push("measure") }
    const update = targetBox<number, typeof first>
    const effects = {
      goToFocused: () => true,
      focusHeading: () => calls.push("focus"),
      mark: (target: typeof first | null) => calls.push(target === next ? "mark" : "clear"),
      disconnect: () => calls.push("disconnect"),
      watch: () => calls.push("watch"),
    }
    expect(update(first, first, 7, effects)).toBe(7)
    expect(update(null, null, undefined, effects)).toBeUndefined()
    expect(calls).toEqual([])
    for (const previous of [first, null]) {
      expect(update(next, previous, 1, effects)).toBe(3)
      expect(calls.splice(0)).toEqual(["mark", "disconnect", "measure"])
    }
    expect(update(null, first, 1, effects)).toBeUndefined()
    expect(calls.splice(0)).toEqual(["focus", "clear", "watch"])
    effects.goToFocused = () => false
    expect(update(null, first, 1, effects)).toBeUndefined()
    expect(calls).toEqual(["clear", "watch"])
  })

  it("disables Go to only for a disabled target", () => {
    expect(goToDisabled({ matches: (selector) => selector === ":disabled" })).toBe(true)
    expect(goToDisabled({ matches: () => false })).toBe(false)
    expect(goToDisabled(null)).toBe(false)
  })

  const box = { top: -10, bottom: 490, left: -10, right: 650 }
  it("uses a sheet without a box or below 640 and resets style only on entering measured mode", () => {
    expect(layoutMode(undefined, 640, 480, "measured")).toBe("sheet")
    expect(layoutMode(box, 639, 480, "measured")).toBe("sheet")
    expect(layoutMode(box, 640, 480, "sheet")).toBe("reset")
    expect(layoutMode(box, 640, 480, "measured")).toBe("measure")
  })

  it("requires overlap, not contact, at each viewport edge", () => {
    for (
      const [edge, limit, inside] of [
        ["top", 480, 479],
        ["bottom", 0, 1],
        ["left", 640, 639],
        ["right", 0, 1],
      ] as const
    ) {
      expect(layoutMode({ ...box, [edge]: limit }, 640, 480, "measured")).toBe("sheet")
      expect(layoutMode({ ...box, [edge]: inside }, 640, 480, "measured")).toBe("measure")
    }
  })

  it("reads direction only for logical sides and mirrors only RTL", () => {
    for (const side of ["start", "end"] as const) {
      expect(mirrorsPlacement(side, () => "rtl")).toBe(true)
      expect(mirrorsPlacement(side, () => "ltr")).toBe(false)
    }
    for (const side of ["top", "bottom", "left", "right"] as const) {
      expect(mirrorsPlacement(side, () => {
        throw new Error("Unexpected direction read")
      })).toBe(false)
    }
  })

  it("updates the spot if either coordinate moves", () => {
    const spot = { top: 1, left: 2 }
    expect(coachmarkMoved(spot, 1, 2)).toBe(false)
    expect(coachmarkMoved(spot, 3, 2)).toBe(true)
    expect(coachmarkMoved(spot, 1, 3)).toBe(true)
  })
})
