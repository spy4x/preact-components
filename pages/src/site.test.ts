/**
 * Default mount configuration for the live guide.
 */

import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { DEFAULT_BASE, DEFAULT_ORIGIN, normalizeBase } from "./site.ts"

describe("site defaults", () => {
  it("serves from the root of ui.antonshubin.com by default", () => {
    expect(DEFAULT_BASE).toBe("/")
    expect(DEFAULT_ORIGIN).toBe("https://ui.antonshubin.com")
  })
})

describe("normalizeBase", () => {
  it("keeps the root path as a single slash", () => {
    expect(normalizeBase("/")).toBe("/")
  })

  it("wraps a custom subpath with leading and trailing slashes", () => {
    expect(normalizeBase("preact-components")).toBe("/preact-components/")
    expect(normalizeBase("/preact-components")).toBe("/preact-components/")
    expect(normalizeBase("preact-components/")).toBe("/preact-components/")
    expect(normalizeBase("/preact-components/")).toBe("/preact-components/")
  })
})
