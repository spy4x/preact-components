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
 * for the primary fill tokens (#1797), for the pressed toggle's look (#1747) and for the 44 px phone
 * size of `sm` (#2818). Recompute it only for a deliberate change to a button's look.
 */
const CLASSES_BEFORE_THE_MOVE = "050eb7a5ed3d97469767f02d78cfc9d775978be7811c7c091debf632ace17f8d"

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

  it("makes an sm button at least 44 by 44 px on a phone and 32 px from sm up", () => {
    const classes = buttonClassesJoined("primary", "sm").split(" ")
    expect(classes).toEqual(
      expect.arrayContaining(["min-h-8", "max-sm:min-h-11", "min-w-11"]),
    )
    expect(classes).not.toContain("max-sm:min-w-11")
    expect(buttonClassesJoined("icon", "sm").split(" ")).toEqual(
      expect.arrayContaining(["size-8", "max-sm:size-11"]),
    )
  })

  it("replaces min-w-11 when a caller passes its own min-w utility on an sm button", () => {
    for (const minWidth of ["min-w-48", "min-w-0"]) {
      const classes = buttonClasses("primary", "sm", minWidth).split(" ")
      expect(classes).toContain(minWidth)
      expect(classes).not.toContain("min-w-11")
      expect(classes).not.toContain("max-sm:min-w-11")
    }
  })

  it("keeps a caller's own desktop height on an sm button", () => {
    const classes = buttonClasses("primary", "sm", "min-h-9").split(" ")
    expect(classes).toEqual(expect.arrayContaining(["min-h-9", "max-sm:min-h-11"]))
    expect(classes.filter((name) => /^(sm:)?min-h-/.test(name))).toEqual(["min-h-9"])
  })

  it("draws the outline variant's edge in the button border token, 3:1 off the page and a card", () => {
    const classes = buttonClassesJoined("outline", "md").split(" ")
    expect(classes).toContain("border-button")
    expect(classes).not.toContain("border-control")
  })

  it("tints the fill and edge of a pressed outline toggle", () => {
    expect(buttonClassesJoined("outline", "md").split(" ")).toEqual(expect.arrayContaining([
      "aria-pressed:bg-selected-soft",
      "aria-pressed:border-selected",
    ]))
  })

  it("leaves the other variants unchanged when pressed", () => {
    for (const variant of VARIANTS) {
      if (variant === "outline") continue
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
