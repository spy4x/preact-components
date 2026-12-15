import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { encodeHex } from "@std/encoding/hex"
import { buttonClassesJoined, type ButtonSize, type ButtonVariant } from "./button-classes.ts"
import { buttonClasses } from "./button.tsx"

const VARIANTS: ButtonVariant[] = [
  "primary",
  "secondary",
  "outline",
  "ghost",
  "icon",
  "danger",
  "danger-ghost",
]
const SIZES: Array<ButtonSize | "none"> = ["sm", "md", "lg", "none"]
/** No class, a class that conflicts with none, padding and box size and text size that do. */
const CALLER_CLASSES = [undefined, "mt-2", "px-8", "size-12 text-lg"]

/**
 * SHA-256 of `buttonClasses` for every variant, size and caller class above, one per line, as
 * `ui/button.tsx` composed them before the tables moved to `button-classes.ts` (#1367), recomputed
 * for the 44 px phone height of the md and lg sizes (#757), for one height across variants (#825),
 * for the primary fill tokens (#1797) and for the pressed toggle's look (#1747). Recompute it only
 * for a deliberate change to a button's look.
 */
const CLASSES_BEFORE_THE_MOVE = "64050ce67f67ead920a4cf2dc5d36bc9cdfd36aff591e315c76dcb3673f49717"

describe("buttonClasses", () => {
  it("composes every variant, size and caller class as it did before the move", async () => {
    const lines: string[] = []
    for (const variant of VARIANTS) {
      for (const size of SIZES) {
        for (const className of CALLER_CLASSES) {
          lines.push(buttonClasses(variant, size, className))
        }
      }
    }
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(lines.join("\n")),
    )
    expect(lines.length).toBe(112)
    expect(encodeHex(digest)).toBe(CLASSES_BEFORE_THE_MOVE)
  })
})

describe("buttonClassesJoined", () => {
  it("gives the same classes as buttonClasses when the caller adds none", () => {
    for (const variant of VARIANTS) {
      for (const size of SIZES) {
        expect(buttonClassesJoined(variant, size)).toBe(buttonClasses(variant, size))
      }
    }
  })

  it("defaults to the primary variant at the md size", () => {
    expect(buttonClassesJoined()).toBe(buttonClassesJoined("primary", "md"))
    expect(buttonClassesJoined().split(" ")).toEqual(
      expect.arrayContaining(["bg-primary-fill", "px-3", "text-sm", "gap-2"]),
    )
  })

  it("makes a text md button at least 44 px tall on a phone and 36 px from sm", () => {
    expect(buttonClassesJoined("primary", "md").split(" ")).toEqual(
      expect.arrayContaining(["min-h-11", "sm:min-h-9"]),
    )
  })

  it("makes an icon md button a 44 px square on a phone and 36 px from sm", () => {
    const classes = buttonClassesJoined("icon", "md").split(" ")
    expect(classes).toEqual(expect.arrayContaining(["size-11", "sm:size-9"]))
    expect(classes).not.toContain("min-h-11")
  })

  it("makes an lg button at least 44 px on a phone and 40 px from sm", () => {
    expect(buttonClassesJoined("primary", "lg").split(" ")).toEqual(
      expect.arrayContaining(["min-h-11", "sm:min-h-10"]),
    )
    expect(buttonClassesJoined("icon", "lg").split(" ")).toEqual(
      expect.arrayContaining(["size-11", "sm:size-10"]),
    )
  })

  it("makes an sm text button 32 px on every screen", () => {
    const classes = buttonClassesJoined("primary", "sm").split(" ")
    expect(classes).toContain("min-h-8")
    expect(buttonClassesJoined("primary", "sm")).not.toMatch(/min-h-11|sm:min-h|size-11|sm:size-9/)
  })

  it("draws the outline variant's edge in the button border token, 3:1 off the page and a card", () => {
    const classes = buttonClassesJoined("outline", "md").split(" ")
    expect(classes).toContain("border-button")
    expect(classes).not.toContain("border-control")
  })

  it("tints a pressed secondary, outline, ghost or icon toggle in the selected colours", () => {
    for (const variant of ["secondary", "outline", "ghost", "icon"] as const) {
      expect(buttonClassesJoined(variant, "md").split(" ")).toEqual(expect.arrayContaining([
        "aria-pressed:bg-selected-soft",
        "aria-pressed:hover:bg-selected-soft-hover",
        "aria-pressed:text-selected",
      ]))
    }
  })

  it("draws a pressed secondary or outline toggle's edge in the selected text colour", () => {
    for (const variant of ["secondary", "outline"] as const) {
      expect(buttonClassesJoined(variant, "md").split(" ")).toContain(
        "aria-pressed:border-selected",
      )
    }
  })

  it("leaves a pressed primary, danger or danger-ghost button looking unpressed", () => {
    for (const variant of ["primary", "danger", "danger-ghost"] as const) {
      expect(buttonClassesJoined(variant, "md")).not.toContain("aria-pressed:")
    }
  })

  it("gives the icon variant a square box instead of padding", () => {
    const classes = buttonClassesJoined("icon", "sm").split(" ")
    expect(classes).toContain("size-8")
    expect(classes).not.toContain("px-2")
  })

  it("adds no gap, padding, text size or box size at the none size", () => {
    for (const variant of ["primary", "icon"] as const) {
      const classes = buttonClassesJoined(variant, "none").split(" ")
      for (
        const absent of [
          "gap-2",
          "px-3",
          "py-1",
          "text-sm",
          "min-h-8",
          "size-9",
          "min-h-11",
          "sm:min-h-9",
          "size-11",
          "sm:size-9",
        ]
      ) {
        expect(classes).not.toContain(absent)
      }
    }
  })

  it("appends a conflicting caller class instead of replacing the button's own", () => {
    const classes = buttonClassesJoined("primary", "md", "px-8").split(" ")
    expect(classes).toContain("px-3")
    expect(classes.at(-1)).toBe("px-8")
    expect(buttonClasses("primary", "md", "px-8").split(" ")).not.toContain("px-3")
  })

  it("leaves no trailing space when the caller adds no class", () => {
    expect(buttonClassesJoined("ghost", "sm")).not.toMatch(/\s$/)
  })
})
