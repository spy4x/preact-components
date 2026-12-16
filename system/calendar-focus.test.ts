import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { tabStop, weekEnds } from "./calendar-focus.ts"

// Wednesday 5 August 2026: what Home and End answer from it under each first day of the week.
const WEDNESDAY = "2026-08-05"

describe("weekEnds, the week Home and End move along", () => {
  it("runs Monday to Sunday when the week starts on Monday", () => {
    expect(weekEnds(WEDNESDAY, 1)).toEqual({ first: "2026-08-03", last: "2026-08-09" })
  })

  it("runs Sunday to Saturday when the week starts on Sunday", () => {
    expect(weekEnds(WEDNESDAY, 7)).toEqual({ first: "2026-08-02", last: "2026-08-08" })
  })

  it("runs Saturday to Friday when the week starts on Saturday", () => {
    expect(weekEnds(WEDNESDAY, 6)).toEqual({ first: "2026-08-01", last: "2026-08-07" })
  })

  it("stops at the month's first day when the week began in the month before", () => {
    // Saturday 1 August's Monday-first week starts on 27 July, which is not on this month's grid.
    expect(weekEnds("2026-08-01", 1)).toEqual({ first: "2026-08-01", last: "2026-08-02" })
  })
})

/**
 * August 2026's grid as the keyboard sees it, Monday first: two cells of July lead it.
 *
 * @param pickable The only days that can be picked.
 */
function august(pickable: string[]): { date: string; inMonth: boolean; disabled: boolean }[] {
  const cells = ["2026-07-30", "2026-07-31"]
  for (let day = 1; day <= 31; day++) cells.push(`2026-08-${String(day).padStart(2, "0")}`)
  return cells.map((date) => ({
    date,
    inMonth: date.startsWith("2026-08"),
    disabled: !pickable.includes(date),
  }))
}

const nothingAsked = { requestedDate: null, arrowFrom: null }

describe("tabStop, the day the grid offers to Tab", () => {
  it("is the selection when it is on screen", () => {
    const days = august(["2026-08-05", "2026-08-10", "2026-08-20"])
    const stop = { ...nothingAsked, selectedDate: "2026-08-20", currentDate: "2026-08-10" }

    expect(tabStop(stop, "2026-08", days)).toBe("2026-08-20")
  })

  it("is the first day that can be picked when nothing is selected and today cannot be", () => {
    const days = august(["2026-08-14", "2026-08-20"])
    const stop = { ...nothingAsked, selectedDate: null, currentDate: "2026-08-10" }

    expect(tabStop(stop, "2026-08", days)).toBe("2026-08-14")
  })

  it("is today when nothing is selected and today can be picked, ahead of earlier open days", () => {
    const days = august(["2026-08-03", "2026-08-10", "2026-08-20"])
    const stop = { ...nothingAsked, selectedDate: null, currentDate: "2026-08-10" }

    expect(tabStop(stop, "2026-08", days)).toBe("2026-08-10")
  })

  it("is today when no day can be picked", () => {
    const stop = { ...nothingAsked, selectedDate: null, currentDate: "2026-08-10" }

    expect(tabStop(stop, "2026-08", august([]))).toBe("2026-08-10")
  })

  it("is the month's first day when no day can be picked and today is in another month", () => {
    const stop = { ...nothingAsked, selectedDate: null, currentDate: "2026-09-10" }

    expect(tabStop(stop, "2026-08", august([]))).toBe("2026-08-01")
  })

  it("is a day the reader asked for, ahead of the selection and anything pickable", () => {
    const days = august(["2026-08-05", "2026-08-20"])
    const stop = {
      requestedDate: "2026-08-12",
      arrowFrom: "2026-08-15",
      selectedDate: "2026-08-20",
      currentDate: "2026-08-10",
    }

    expect(tabStop(stop, "2026-08", days)).toBe("2026-08-12")
    expect(tabStop({ ...stop, requestedDate: null }, "2026-08", days)).toBe("2026-08-15")
  })
})
