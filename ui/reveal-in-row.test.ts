import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { revealOffset } from "./reveal-in-row.ts"

/** A row 300px wide from x=100, its fades 32px wide: the inset zone runs from 132 to 368. */
const row = { left: 100, right: 400 }
const fade = 32

describe("revealOffset", () => {
  it("leaves a row that does not overflow where it is, whatever the item's place", () => {
    expect(revealOffset(row, { left: 380, right: 460 }, fade, false)).toBe(0)
    expect(revealOffset(row, { left: 40, right: 120 }, fade, false)).toBe(0)
  })

  it("leaves the row where it is when the item is whole inside the zone the fades leave", () => {
    expect(revealOffset(row, { left: 132, right: 368 }, fade, true)).toBe(0)
    expect(revealOffset(row, { left: 200, right: 280 }, fade, true)).toBe(0)
  })

  it("centres an item past the row's right edge or under its right fade", () => {
    // Centre of the row is 250; centre of the item is 460 and 340.
    expect(revealOffset(row, { left: 420, right: 500 }, fade, true)).toBe(210)
    expect(revealOffset(row, { left: 300, right: 380 }, fade, true)).toBe(90)
  })

  it("centres an item past the row's left edge or under its left fade", () => {
    expect(revealOffset(row, { left: 0, right: 80 }, fade, true)).toBe(-210)
    expect(revealOffset(row, { left: 120, right: 200 }, fade, true)).toBe(-90)
  })
})
