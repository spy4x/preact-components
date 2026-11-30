import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { cn } from "./cn.ts"

describe("cn", () => {
  it("joins plain class names in order", () => {
    expect(cn("p-2", "text-sm")).toBe("p-2 text-sm")
  })

  it("drops false, null and undefined inputs", () => {
    expect(cn("p-2", false, null, undefined, "text-sm")).toBe("p-2 text-sm")
  })

  it("keeps a conditionally included class", () => {
    const isActive = true
    const isDisabled = false
    expect(cn("base", isActive && "active", isDisabled && "disabled")).toBe("base active")
  })

  it("keeps utilities from different groups", () => {
    expect(cn("p-2", "m-4", "text-sm")).toBe("p-2 m-4 text-sm")
  })

  it("lets a later conflicting spacing utility win", () => {
    expect(cn("p-2", "p-4")).toBe("p-4")
  })

  it("lets a later conflicting colour win", () => {
    expect(cn("text-red-500", "text-blue-500")).toBe("text-blue-500")
  })

  it("lets a caller override beat the default it was merged into", () => {
    expect(cn("px-2 py-1 rounded", "px-4")).toBe("py-1 rounded px-4")
  })

  it("returns an empty string when nothing survives", () => {
    expect(cn(false, null, undefined)).toBe("")
  })

  it("keeps both theme component classes, which it does not know how to merge", () => {
    expect(cn("btn-primary", "btn-danger")).toBe("btn-primary btn-danger")
  })

  it("lets shadow-none replace the theme's raised and popover shadows", () => {
    expect(cn("shadow-raised", "shadow-none")).toBe("shadow-none")
    expect(cn("shadow-popover", "shadow-lg")).toBe("shadow-lg")
  })

  it("lets a Tailwind radius replace the theme's card, control and primary radii", () => {
    expect(cn("rounded-card", "rounded-none")).toBe("rounded-none")
    expect(cn("rounded-control", "rounded-lg")).toBe("rounded-lg")
    expect(cn("rounded-primary", "rounded-full")).toBe("rounded-full")
  })

  it("lets a Tailwind padding replace the theme's safe-area and dock padding", () => {
    expect(cn("pb-safe", "pb-0")).toBe("pb-0")
    expect(cn("pb-safe-3", "pb-4")).toBe("pb-4")
    expect(cn("pb-dock", "pb-2")).toBe("pb-2")
    expect(cn("ps-safe", "ps-2")).toBe("ps-2")
  })

  it("keeps a theme shadow next to the shadow colour that tints it", () => {
    expect(cn("shadow-raised", "shadow-black/20")).toBe("shadow-raised shadow-black/20")
  })

  it("lets every shadow, radius and padding utility in the theme preset be overridden", async () => {
    const css = await Deno.readTextFile(new URL("../theme/preset.css", import.meta.url))
    const names = [...css.matchAll(/@utility ((shadow|rounded|p[xytrbse]?)-[\w-]+)/g)]
    // The Tailwind class that must replace each theme utility, by its prefix.
    const overrides: Record<string, string> = {
      shadow: "shadow-none",
      rounded: "rounded-none",
      pb: "pb-0",
      ps: "ps-0",
    }
    expect(names.length).toBeGreaterThan(0)
    for (const [, name, prefix] of names) {
      const override = overrides[prefix]
      if (!override) throw new Error(`no override class for the theme utility ${name}`)
      expect({ name, merged: cn(name, override) }).toEqual({ name, merged: override })
    }
  })
})
