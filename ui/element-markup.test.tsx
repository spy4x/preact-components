import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { IconCheck } from "@spy4x/preact-icons"
import { render } from "preact-render-to-string"
import { elementMarkup } from "./element-markup.ts"

describe("elementMarkup", () => {
  it("writes an element with its attributes and an explicit closing tag", () => {
    expect(elementMarkup(<path d="M0 0" />)).toBe('<path d="M0 0"></path>')
  })

  it("leaves out null, undefined and false attributes", () => {
    const svg = <svg stroke={undefined} fill={null as unknown as string} hidden={false} />
    expect(elementMarkup(svg)).toBe("<svg></svg>")
  })

  it("escapes attribute values and text", () => {
    expect(elementMarkup(<title data-x='a&"<'>{"a & <b>"}</title>)).toBe(
      '<title data-x="a&amp;&quot;&lt;">a &amp; &lt;b&gt;</title>',
    )
  })

  it("flattens child arrays and skips empty children", () => {
    expect(elementMarkup(<g>{[null, [<a key="a" />, false], undefined, 1]}</g>)).toBe(
      "<g><a></a>1</g>",
    )
  })

  it("refuses a component, which it cannot call", () => {
    const Part = () => <a />
    expect(() => elementMarkup(<Part />)).toThrow("plain elements only")
  })

  it("writes an icon, its title included, as preact-render-to-string does", () => {
    const icon = IconCheck({ class: "size-4", title: `Done & "dusted"` })
    expect(elementMarkup(icon)).toBe(render(icon))
  })
})
