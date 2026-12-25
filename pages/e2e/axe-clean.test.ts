import { assertEquals } from "@std/assert"
import { isOpaqueSurface } from "./axe-clean.ts"

Deno.test("isOpaqueSurface accepts opaque CSS colors with opacity 1", () => {
  const cases: readonly (readonly [string, string])[] = [
    ["oklch(1 0 0)", "1"],
    ["rgb(255, 255, 255)", "1"],
    ["rgba(255, 255, 255, 1)", "1"],
    ["oklch(0.278 0.033 256.848 / 100%)", "1"],
    ["oklch(1 0 0 / 1)", "1"],
    ["rgb(255 255 255 / 100%)", "1"],
    ["hsl(0, 0%, 100%)", "1"],
    ["rgb(255, 255, 255)", "1.0"],
  ]
  for (const [backgroundColor, opacity] of cases) {
    assertEquals(isOpaqueSurface(backgroundColor, opacity), true, `${backgroundColor} / ${opacity}`)
  }
})

Deno.test("isOpaqueSurface rejects translucent, transparent, empty, and non-opaque values", () => {
  const cases: readonly (readonly [string, string])[] = [
    ["rgba(0, 0, 0, 0)", "1"],
    ["rgba(255, 255, 255, 0.5)", "1"],
    ["rgba(255, 255, 255, 50%)", "1"],
    ["hsla(0, 0%, 100%, 0.5)", "1"],
    ["oklch(1 0 0 / 0.85)", "1"],
    ["oklch(1 0 0 / 50%)", "1"],
    ["oklch(1 0 0 / .5)", "1"],
    ["oklch(1 0 0 / 0)", "1"],
    ["oklch(1 0 0 / none)", "1"],
    ["rgb(255 255 255 / 0.5)", "1"],
    ["transparent", "1"],
    ["TRANSPARENT", "1"],
    ["", "1"],
    ["rgb(255, 255, 255)", "0.99"],
    ["rgb(255, 255, 255)", "0"],
    ["rgb(255, 255, 255)", ""],
    ["rgb(255, 255, 255)", "abc"],
    ["rgb(255, 255, 255)", "NaN"],
  ]
  for (const [backgroundColor, opacity] of cases) {
    assertEquals(
      isOpaqueSurface(backgroundColor, opacity),
      false,
      `${backgroundColor} / ${opacity}`,
    )
  }
})
