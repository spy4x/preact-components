import { assertAlmostEquals, assertEquals } from "@std/assert"
import { contrast, luminance } from "./shared.ts"

const WHITE = [255, 255, 255, 255]
const BLACK = [0, 0, 0, 255]

Deno.test("luminance runs from 0 for black to 1 for white", () => {
  assertEquals(luminance(BLACK), 0)
  assertEquals(luminance(WHITE), 1)
})

Deno.test("contrast reads 21:1 for black on white, in either order", () => {
  assertEquals(contrast(BLACK, WHITE), 21)
  assertEquals(contrast(WHITE, BLACK), 21)
})

Deno.test("contrast reads #767676 on white as the 4.54:1 WCAG quotes", () => {
  assertAlmostEquals(contrast([118, 118, 118, 255], WHITE), 4.54, 0.01)
})

Deno.test("contrast reads a colour against itself as 1:1", () => {
  assertEquals(contrast([90, 40, 200, 255], [90, 40, 200, 255]), 1)
})

Deno.test("contrast reads a fully transparent colour as 1:1, since it draws nothing", () => {
  assertEquals(contrast([0, 0, 0, 0], WHITE), 1)
})
