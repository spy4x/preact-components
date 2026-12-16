import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { weekEnds } from "./calendar-focus.ts"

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
