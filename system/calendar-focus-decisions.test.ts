import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { arrowStale, calendarKey, cursorAfterRender, focusAfterRender } from "./calendar-focus.ts"

const from = "2026-02-11"

describe("the calendar cursor after a render", () => {
  it("drops an arrow request only when the month or selection changes", () => {
    const arrow = { from, selected: null }
    expect(arrowStale(null, "2026-02", from)).toBe(false)
    expect(arrowStale(arrow, "2026-02", null)).toBe(false)
    expect(arrowStale(arrow, "2026-03", null)).toBe(true)
    expect(arrowStale(arrow, "2026-02", from)).toBe(true)
  })

  it("follows the Tab stop unless another press is pending", () => {
    expect(cursorAfterRender(null, from, "2026-02-12")).toBe("2026-02-12")
    expect(cursorAfterRender("2026-02-13", from, "2026-02-12")).toBe(from)
  })
})

describe("calendar keys", () => {
  function press(key: string, date: string | undefined, {
    rtl = false,
    firstWeekday = 1,
    accept = true,
    ...modifiers
  }: {
    rtl?: boolean
    firstWeekday?: number
    accept?: boolean
    altKey?: boolean
    ctrlKey?: boolean
    metaKey?: boolean
    shiftKey?: boolean
  } = {}) {
    const actions: (string | number | boolean)[] = []
    calendarKey(
      {
        key,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        ...modifiers,
        preventDefault: () => actions.push("prevent"),
      },
      date,
      firstWeekday,
      () => rtl ? "rtl" : "ltr",
      (day) => actions.push(day),
      (months, focus) => {
        actions.push(months, focus)
        return accept
      },
    )
    return actions
  }

  it("leaves missing cursors, shortcuts and other keys to the browser", () => {
    expect(press("ArrowRight", undefined)).toEqual([])
    expect(press("ArrowRight", from, { altKey: true })).toEqual([])
    expect(press("ArrowRight", from, { ctrlKey: true })).toEqual([])
    expect(press("ArrowRight", from, { metaKey: true })).toEqual([])
    expect(press("Enter", from)).toEqual([])
  })

  it("reverses horizontal arrows in RTL and allows Shift", () => {
    expect(press("ArrowLeft", from)).toEqual(["2026-02-10", "prevent"])
    expect(press("ArrowRight", from, { shiftKey: true })).toEqual(["2026-02-12", "prevent"])
    expect(press("ArrowLeft", from, { rtl: true })).toEqual(["2026-02-12", "prevent"])
    expect(press("ArrowRight", from, { rtl: true })).toEqual(["2026-02-10", "prevent"])
  })

  it("moves one week vertically and consumes arrows that cross the cursor month", () => {
    expect(press("ArrowUp", from)).toEqual(["2026-02-04", "prevent"])
    expect(press("ArrowDown", from, { rtl: true })).toEqual(["2026-02-18", "prevent"])
    expect(press("ArrowDown", "2026-02-25")).toEqual(["prevent"])
    expect(press("ArrowLeft", "2026-02-01")).toEqual(["prevent"])
  })

  it("uses the cursor week and clips Home and End to the month", () => {
    expect(press("Home", from, { firstWeekday: 7 })).toEqual(["2026-02-08", "prevent"])
    expect(press("End", from)).toEqual(["2026-02-15", "prevent"])
    expect(press("Home", "2026-02-01")).toEqual(["2026-02-01", "prevent"])
    expect(press("End", "2026-02-27")).toEqual(["2026-02-28", "prevent"])
  })

  it("asks for focus and prevents scrolling only for accepted month requests", () => {
    expect(press("PageUp", from)).toEqual([-1, true, "prevent"])
    expect(press("PageDown", from)).toEqual([1, true, "prevent"])
    expect(press("PageUp", from, { accept: false })).toEqual([-1, true])
    expect(press("PageDown", from, { accept: false })).toEqual([1, true])
  })
})

const february = {
  firstOfMonth: "2026-02-01",
  activeDate: from,
  days: [from, "2026-02-20", "2026-03-01"].map((date) => ({
    date,
    inMonth: date !== "2026-03-01",
    disabled: false,
  })),
  target: null,
  requestedDate: null,
  parked: null,
  wasOn: "2026-01-31",
  lost: true,
  onGrid: false,
}

describe("calendar focus after a render", () => {
  it("restores a replaced cell by day number, clamped for a late month", () => {
    expect(focusAfterRender(february)).toEqual({ kind: "restore", date: "2026-02-28" })
    expect(focusAfterRender({ ...february, wasOn: "grid" })).toEqual({
      kind: "restore",
      date: from,
    })
  })

  it("leaves retained, departed, unchanged and absent focus alone", () => {
    expect(focusAfterRender({ ...february, lost: false })).toBeNull()
    expect(focusAfterRender({ ...february, wasOn: null })).toBeNull()
    expect(focusAfterRender({ ...february, wasOn: from })).toBeNull()
    expect(focusAfterRender({ ...february, wasOn: "grid", activeDate: undefined })).toBeNull()
  })

  it("focuses a satisfied target and leaves a newer request pending", () => {
    expect(focusAfterRender({ ...february, target: from })).toEqual({ kind: "focus", date: from })
    expect(focusAfterRender({ ...february, target: "2026-03-11", requestedDate: from })).toBeNull()
    const target = "2026-02-20"
    expect(focusAfterRender({ ...february, target, requestedDate: target })).toBeNull()
  })

  const refused = {
    ...february,
    target: "2026-03-01",
    requestedDate: "2026-03-01",
    lost: false,
    onGrid: true,
    parked: "2026-02-20",
  }

  it("rewinds a refused request but moves focus only from the grid", () => {
    expect(focusAfterRender(refused)).toEqual({ kind: "refused", date: "2026-02-20", focus: true })
    expect(focusAfterRender({ ...refused, onGrid: false })).toEqual({
      kind: "refused",
      date: "2026-02-20",
      focus: false,
    })
  })

  it("clamps a burst's off-screen origin and falls back when none was parked", () => {
    expect(focusAfterRender({ ...refused, parked: "2026-01-31" })).toEqual({
      kind: "refused",
      date: "2026-02-28",
      focus: true,
    })
    expect(focusAfterRender({ ...refused, parked: null })).toEqual({
      kind: "refused",
      date: from,
      focus: true,
    })
  })
})
