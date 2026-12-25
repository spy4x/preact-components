import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { chosenPosition } from "./site-search-palette.tsx"

const a1 = { id: "a1", label: "Alpha one", group: "A" }
const b1 = { id: "b1", label: "Beta one", group: "B" }
const a2 = { id: "a2", label: "Alpha two", group: "A" }
const hello = { id: "hello", label: "Say hello", group: "B", run: () => {} }

describe("chosenPosition", () => {
  it("is undefined when nothing was chosen", () => {
    expect(chosenPosition([a1, b1], "alpha", undefined)).toBe(undefined)
  })

  it("follows the grouped order when no command is pinned", () => {
    expect(chosenPosition([a1, b1, a2], "alpha", a2)).toBe(2)
  })

  it("is 1 for the pinned best match", () => {
    expect(chosenPosition([a1, hello, b1], "say", hello)).toBe(1)
  })

  it("shifts a row listed before the pinned command by one", () => {
    expect(chosenPosition([a1, b1, hello], "say", a1)).toBe(2)
  })

  it("counts the pinned row once, not twice, for a row after it", () => {
    expect(chosenPosition([a1, hello, b1], "say", b1)).toBe(3)
  })

  it("pins nothing for a blank query", () => {
    expect(chosenPosition([a1, hello, b1], "", hello)).toBe(2)
    expect(chosenPosition([a1, hello, b1], "?", hello)).toBe(2)
  })

  it("is undefined when the chosen row is not in the rows", () => {
    expect(chosenPosition([a1, b1], "alpha", a2)).toBe(undefined)
  })
})
