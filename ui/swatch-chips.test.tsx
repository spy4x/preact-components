import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type ComponentChildren, isValidElement, toChildArray, type VNode } from "preact"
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
      /<span aria-hidden="true" class="[^"]*rounded-full border border-strong[^"]*\[background-color:attr\(data-bg_type\(&lt;color>\)\)\]" data-bg="#7a5230"><\/span>Brown<\/label>/,
    )
    expect(html).toContain('data-bg="#ffffff"></span>White</label>')
  })

  it("renders swatches with no inline style blocked by strict CSP, including non-hex CSS colours", () => {
    const html = render(
      <SwatchChips
        legend="Colour"
        name="colour"
        options={[
          ...COLOURS,
          { value: "purple", name: "Purple", color: "rebeccapurple" },
        ]}
      />,
    )
    expect(html).not.toMatch(/\sstyle=/)
    expect(html).toContain('data-bg="rebeccapurple"></span>Purple</label>')
  })

  it("updates each swatch's CSSOM backgroundColor through its ref", () => {
    function* elements(tree: ComponentChildren): Generator<VNode> {
      for (const node of toChildArray(tree)) {
        if (!isValidElement(node)) continue
        yield node
        yield* elements(node.props.children)
      }
    }

    const findSwatch = (color: string): VNode => {
      const chips = SwatchChips({
        legend: "Colour",
        name: "colour",
        options: [{ value: "c", name: "Choice", color }],
      })
      const options = (chips.props as { options: { label: ComponentChildren }[] }).options
      const swatch = [...elements(options[0].label)].find(({ props }) => "data-bg" in props)
      if (!swatch) throw new Error("Missing swatch element")
      return swatch
    }

    const target = { style: { backgroundColor: "" } }
    const first = findSwatch("#7a5230")
    if (typeof first.ref !== "function") throw new Error("Missing swatch ref")
    first.ref(target)
    expect(target.style.backgroundColor).toBe("#7a5230")

    const second = findSwatch("rebeccapurple")
    if (typeof second.ref !== "function") throw new Error("Missing swatch ref")
    second.ref(target)
    expect(target.style.backgroundColor).toBe("rebeccapurple")
  })

  it("rings the swatch in the label colour on the checked chip, so it stands off the accent fill", () => {
    const html = render(<SwatchChips legend="Colour" name="colour" options={COLOURS} />)
    const swatches = html.match(/<span aria-hidden="true" class="[^"]*"/g) ?? []
    expect(swatches.length).toBe(3)
    for (const swatch of swatches) {
      expect(swatch).toContain(
        "group-has-[:checked]/chip:ring-2 group-has-[:checked]/chip:ring-current",
      )
    }
  })
})
