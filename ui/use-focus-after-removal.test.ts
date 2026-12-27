import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { focusIsLost } from "./use-focus-after-removal-internals.ts"

describe("focusIsLost", () => {
  const body = {}
  const element = (isConnected: boolean) => ({ isConnected, ownerDocument: { body } })

  it("is lost when nothing has focus", () => {
    expect(focusIsLost(null)).toBe(true)
  })

  it("is lost when the page's body has focus", () => {
    const page = { isConnected: true, ownerDocument: { body: {} } }
    page.ownerDocument.body = page
    expect(focusIsLost(page)).toBe(true)
  })

  it("is lost when the element that has focus left the page", () => {
    expect(focusIsLost(element(false))).toBe(true)
  })

  it("is not lost when another element in the page has focus", () => {
    expect(focusIsLost(element(true))).toBe(false)
  })
})
