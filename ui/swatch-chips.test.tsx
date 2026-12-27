import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { SwatchChips, type SwatchOption } from "./swatch-chips.tsx"

const COLOURS: SwatchOption[] = [
  { value: "brown", name: "Brown", color: "#7a5230", id: "colour-brown" },
  { value: "grey", name: "Grey", color: "#8a8d91" },
  { value: "white", name: "White", color: "#ffffff", disabled: true },
]

describe("SwatchChips", () => {
  it("is a fieldset of native radios sharing a name, so the choice works with no script", () => {
    const html = render(
      <SwatchChips legend="Colour" name="colour" options={COLOURS} defaultValue="grey" />,
    )
    expect(html).toMatch(/^<fieldset[^>]*><legend class="pc-label mb-2">Colour<\/legend>/)
    const radios = html.match(/<input[^>]*>/g) ?? []
    expect(radios.length).toBe(3)
    for (const radio of radios) expect(radio).toContain('type="radio" class="sr-only"')
    expect(radios.filter((radio) => / checked/.test(radio))).toEqual([
      expect.stringContaining('value="grey"'),
    ])
    expect(radios[0]).toContain('id="colour-brown"')
    expect(radios[2]).toContain("disabled")
    expect(html).not.toContain("<script")
  })

  it("names each radio by the colour's written name, after a hidden swatch in that colour", () => {
    const html = render(<SwatchChips legend="Colour" name="colour" options={COLOURS} />)
    expect(html).toMatch(
      /<svg aria-hidden="true" viewBox="0 0 16 16" class="[^"]*rounded-full border border-strong[^"]*"><circle cx="8" cy="8" r="8" fill="#7a5230"><\/circle><\/svg>Brown<\/label>/,
    )
    expect(html).toContain(
      '<circle cx="8" cy="8" r="8" fill="#ffffff"></circle></svg>White</label>',
    )
  })

  it("renders swatches as inline SVG with no inline style or data-bg, including non-hex CSS colours", () => {
    const html = render(
      <SwatchChips
        legend="Colour"
        name="colour"
        options={[
          ...COLOURS,
          { value: "purple", name: "Purple", color: "rebeccapurple" },
          { value: "slate", name: "Slate", color: "rgb(100, 116, 139)" },
        ]}
      />,
    )
    expect(html).not.toMatch(/\sstyle=/)
    expect(html).not.toContain("data-bg")
    expect(html).toContain(
      '<circle cx="8" cy="8" r="8" fill="rebeccapurple"></circle></svg>Purple</label>',
    )
    expect(html).toContain(
      '<circle cx="8" cy="8" r="8" fill="rgb(100, 116, 139)"></circle></svg>Slate</label>',
    )
  })

  it("rings the swatch in the label colour on the checked chip, so it stands off the accent fill", () => {
    const html = render(<SwatchChips legend="Colour" name="colour" options={COLOURS} />)
    const swatches = html.match(/<svg aria-hidden="true" viewBox="0 0 16 16" class="[^"]*"/g) ?? []
    expect(swatches.length).toBe(3)
    for (const swatch of swatches) {
      expect(swatch).toContain(
        "group-has-[:checked]/chip:ring-2 group-has-[:checked]/chip:ring-current",
      )
    }
  })
})
