import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { focusTarget } from "./list-field-focus.ts"

describe("focusTarget", () => {
  it("moves focus to the new line once the parent accepts Enter in line 2 of 3", () => {
    expect(focusTarget({ target: { index: 2, atEnd: false }, length: 4 }, 4))
      .toEqual({ index: 2, atEnd: false })
  })

  it("moves focus to the end of the line before once the parent accepts Backspace", () => {
    expect(focusTarget({ target: { index: 0, atEnd: true }, length: 1 }, 1))
      .toEqual({ index: 0, atEnd: true })
  })

  it("moves focus to Add once the parent accepts removing the last line", () => {
    expect(focusTarget({ target: "add", length: 0 }, 0)).toBe("add")
  })

  it("drops a target the parent ignored, so a later reset to another list moves no focus", () => {
    // Enter in a 3-line list asked for 4 lines; the parent kept 3, then reset to 2.
    expect(focusTarget({ target: { index: 2, atEnd: false }, length: 4 }, 2)).toBeNull()
  })

  it("moves no focus when nothing asked for it", () => {
    expect(focusTarget(null, 3)).toBeNull()
  })
})
