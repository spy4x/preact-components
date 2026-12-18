import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { dataAttributes } from "./data-attributes.ts"

describe("dataAttributes", () => {
  it("keeps only the data-* keys of an object", () => {
    const props = { "data-umami-event": "signup", href: "/x", onClick: () => {}, dataset: "no" }
    expect(dataAttributes(props)).toEqual({ "data-umami-event": "signup" })
  })
})
