import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { isSafeHref } from "./safe-href.ts"

describe("isSafeHref", () => {
  it("accepts a relative URL, a query, a fragment, http(s) and mailto", () => {
    for (
      const href of ["/path", "?source=referral", "#x", "https://example.com/a", "mailto:a@b.c"]
    ) {
      expect(isSafeHref(href)).toBe(true)
    }
    expect(isSafeHref("http://example.com")).toBe(true)
  })

  it("refuses an unsafe scheme, an empty or missing value and one that does not parse", () => {
    const hrefs = [
      "javascript:alert(1)",
      " JaVaScRiPt:alert(1)",
      "\tjava\nscript:alert(1)",
      "data:text/html,<b>x</b>",
      "vbscript:x",
      "http://[::1",
      "",
      undefined,
    ]
    for (const href of hrefs) expect(isSafeHref(href)).toBe(false)
  })
})
