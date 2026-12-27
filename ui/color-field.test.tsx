import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { isHexColor } from "@spy4x/platform/universal/color-core"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import { render } from "preact-render-to-string"
import { COLOR_PRESETS, ColorField } from "./color-field.tsx"
import de from "./i18n/de.ts"
import en from "./i18n/en.ts"
import { I18nContext } from "./i18n.tsx"

/** Each radio's opening tag, in the order of the swatches. */
function radios(html: string): string[] {
  return html.match(/<input[^>]*type="radio"[^>]*>/g) ?? []
}

/** The radios the markup checks. */
function checkedRadios(html: string): string[] {
  return radios(html).filter((input) => / checked(\s|\/|>)/.test(input))
}

/** The opening tag of the element with this `id`. */
function elementWithId(html: string, id: string): string {
  return html.match(new RegExp(`<[a-z]+[^>]*\\sid="${id}"[^>]*>`))?.[0] ?? ""
}

const noop = () => {}

describe("COLOR_PRESETS", () => {
  it("holds 16 distinct lower-case hex colours, a grey named Grey among them", () => {
    expect(COLOR_PRESETS.length).toBe(16)
    expect(new Set(COLOR_PRESETS.map((preset) => preset.value)).size).toBe(16)
    for (const preset of COLOR_PRESETS) {
      expect(isHexColor(preset.value)).toBe(true)
      expect(preset.value).toBe(preset.value.toLowerCase())
    }
    expect(COLOR_PRESETS.some((preset) => preset.label === "Grey")).toBe(true)
  })
})

describe("ColorField", () => {
  it("renders a fieldset named by its legend, a radio per preset and Custom last, sharing a name", () => {
    const html = render(<ColorField value="#b91c1c" onChange={noop} legend="Tag colour" />)

    expect(html).toMatch(/^<fieldset[^>]*><legend class="pc-label mb-2">Tag colour<\/legend>/)
    const inputs = radios(html)
    expect(inputs.length).toBe(17)
    const name = inputs[0].match(/name="([^"]+)"/)?.[1]
    expect(name).toBeTruthy()
    for (const input of inputs) expect(input).toContain(`name="${name}"`)
    expect(inputs.at(-1)).toContain(`value="custom"`)
    expect(html).toMatch(/<span class="sr-only">Pick a custom colour<\/span><\/label><\/div>/)
    expect(html).toContain(`<span class="sr-only">Red</span>`)
  })

  it("checks the preset that matches the value, in any case, and draws one check mark", () => {
    const html = render(<ColorField value="#B91C1C" onChange={noop} />)

    const checked = checkedRadios(html)
    expect(checked.length).toBe(1)
    expect(checked[0]).toContain(`value="#b91c1c"`)
    expect(html.match(/<svg/g)?.length).toBe(1)
    expect(html).toContain("conic-gradient(") // Custom, with no custom colour chosen
    expect(html).not.toContain("Hex code")
  })

  it("posts the chosen preset's hex under name from a hidden input, not from the radios", () => {
    const html = render(<ColorField value="#B91C1C" onChange={noop} name="tag" />)

    expect(html.match(/name="tag"/g)?.length).toBe(1)
    expect(html).toMatch(/<input type="hidden" name="tag" value="#b91c1c"/)
    for (const input of radios(html)) expect(input).not.toContain(`name="tag"`)
  })

  it("posts a custom colour's hex under name", () => {
    const html = render(<ColorField value="#59168b" onChange={noop} name="tag" />)

    expect(html).toMatch(/<input type="hidden" name="tag" value="#59168b"/)
  })

  it("posts an empty value under name for No colour", () => {
    const html = render(<ColorField value={null} onChange={noop} allowNone name="tag" />)

    // The string renderer writes an empty attribute bare; the browser reads it as "".
    expect(html).toMatch(/<input type="hidden" name="tag" value(="")?\/>/)
  })

  it("renders no hidden input without a name", () => {
    expect(render(<ColorField value="#b91c1c" onChange={noop} />)).not.toContain(`type="hidden"`)
  })

  it("draws the check in the readable text colour of its swatch", () => {
    const html = render(<ColorField value="#facc15" onChange={noop} />)

    expect(html).toMatch(
      /data-bg="#facc15"[^>]*><span class="inline-flex \[color:#000000\]"/,
    )

    const blue = render(<ColorField value="#1d4ed8" onChange={noop} />)
    expect(blue).toMatch(
      /data-bg="#1d4ed8"[^>]*><span class="inline-flex \[color:#ffffff\]"/,
    )
  })

  it("opens on Custom for a colour no preset has, filling the swatch and the hex field", () => {
    const html = render(<ColorField value="#59168b" onChange={noop} />)

    const checked = checkedRadios(html)
    expect(checked.length).toBe(1)
    expect(checked[0]).toContain(`value="custom"`)
    expect(html).toContain(`[background-color:attr(data-bg_type(&lt;color>))]`)
    expect(html).toContain(`data-bg="#59168b"`)
    expect(html).toContain(">Hex code</label>")
    expect(html).toMatch(/<input[^>]*value="#59168b"[^>]*placeholder="#rrggbb"/)
    expect(html).toMatch(/<input type="color"[^>]*aria-label="Colour picker"[^>]*value="#59168b"/)
  })

  it("renders swatches, checks and the custom wheel with no inline style blocked by strict CSP", () => {
    const wheel =
      "[background:conic-gradient(#ef4444,#eab308,#22c55e,#06b6d4,#3b82f6,#a855f7,#ef4444)]"
    for (
      const html of [
        render(<ColorField value="#facc15" onChange={noop} />),
        render(<ColorField value="#1d4ed8" onChange={noop} />),
        render(<ColorField value={null} onChange={noop} allowNone />),
        render(<ColorField value={null} onChange={noop} />),
        render(<ColorField value="#59168b" onChange={noop} />),
      ]
    ) {
      expect(html).not.toMatch(/\sstyle=/)
    }

    const none = render(<ColorField value={null} onChange={noop} allowNone />)
    const noneLabel = none.match(/<label[^>]*><input[^>]*value="none"[^>]*>.*?<\/label>/)?.[0] ??
      ""
    expect(noneLabel).toContain("bg-surface text-muted")
    expect(noneLabel).not.toContain("data-bg=")

    const unchosenCustom = none.match(/<label[^>]*><input[^>]*value="custom"[^>]*>.*?<\/label>/)
      ?.[0] ?? ""
    expect(unchosenCustom).toContain(wheel)
    expect(unchosenCustom).not.toContain("data-bg=")

    const chosenCustom = render(<ColorField value="#59168b" onChange={noop} />)
    const customLabel =
      chosenCustom.match(/<label[^>]*><input[^>]*value="custom"[^>]*>.*?<\/label>/)?.[0] ?? ""
    expect(customLabel).toContain(`data-bg="#59168b"`)
    expect(customLabel).toContain(wheel)
  })

  it("makes the hex field required to a #rrggbb pattern, so a form cannot submit without a colour", () => {
    const html = render(<ColorField value="#59168b" onChange={noop} />)

    const hex = html.match(/<input[^>]*placeholder="#rrggbb"[^>]*>/)?.[0] ?? ""
    expect(hex).toMatch(/\srequired(\s|\/|>|=)/)
    expect(hex).toContain(`pattern="#[0-9a-fA-F]{6}"`)
  })

  it("checks None for no colour when allowed, and nothing when not", () => {
    const allowed = render(
      <ColorField value={null} onChange={noop} allowNone noneLabel="No group colour" />,
    )
    expect(radios(allowed)[0]).toContain(`value="none"`)
    expect(checkedRadios(allowed).length).toBe(1)
    expect(checkedRadios(allowed)[0]).toContain(`value="none"`)
    expect(allowed).toContain(`<span class="sr-only">No group colour</span>`)

    const plain = render(<ColorField value={null} onChange={noop} />)
    expect(radios(plain).length).toBe(17)
    expect(checkedRadios(plain).length).toBe(0)
  })

  it("keeps the wheel mark on Custom while it holds a colour, so it never looks like a preset", () => {
    const custom = render(<ColorField value="#59168b" onChange={noop} />)
    const mark = custom.match(/<label[^>]*><input[^>]*value="custom"[^>]*>.*?<\/label>/)?.[0] ?? ""
    expect(mark).toContain(`data-e2e="color-field-custom-mark"`)
    expect(mark).toContain("conic-gradient(")

    const preset = render(<ColorField value="#b91c1c" onChange={noop} />)
    expect(preset).not.toContain(`color-field-custom-mark`)
  })

  it("draws the check on the checked None swatch, as on every other", () => {
    const html = render(<ColorField value={null} onChange={noop} allowNone />)
    const none = html.match(/<label[^>]*><input[^>]*value="none"[^>]*>.*?<\/label>/)?.[0] ?? ""
    expect(none).toContain("<svg")
    expect(html.match(/<svg/g)?.length).toBe(1)
  })

  it("treats a value that is not #rrggbb as no colour", () => {
    const html = render(<ColorField value="red" onChange={noop} preview={() => "sample"} />)

    expect(checkedRadios(html).length).toBe(0)
    expect(html).not.toContain("sample")
  })

  it("hands the preview the colour and its readable text colour, only while one is chosen", () => {
    const seen: string[] = []
    const html = render(
      <ColorField
        value="#facc15"
        onChange={noop}
        preview={(color, text) => {
          seen.push(`${color} ${text}`)
          return <b>Groceries</b>
        }}
      />,
    )
    expect(seen).toEqual(["#facc15 #000000"])
    expect(html).toContain("<b>Groceries</b>")

    render(<ColorField value={null} onChange={noop} preview={() => seen.push("none")} />)
    expect(seen).toEqual(["#facc15 #000000"])
  })

  it("ties the caller's error and the hint to the group with aria-describedby", () => {
    const html = render(
      <ColorField value={null} onChange={noop} error="Pick a colour" hint="Shown on the tag" />,
    )

    const describedBy = html.match(/<fieldset[^>]*aria-describedby="([^"]+)"/)?.[1]?.split(" ")
    expect(describedBy?.length).toBe(2)
    expect(elementWithId(html, describedBy![0])).toContain(`text-danger`)
    expect(html).toContain(">Pick a colour</p>")
    expect(elementWithId(html, describedBy![1])).toContain(`text-muted`)
    expect(html).toContain(">Shown on the tag</p>")

    const bare = render(<ColorField value={null} onChange={noop} />)
    expect(bare).not.toMatch(/<fieldset[^>]*aria-describedby/)
  })

  // #2039: a live region that arrives already holding its text is commonly not announced.
  it("keeps an empty live region with no id and no description while there is no error", () => {
    for (const error of [undefined, null, ""]) {
      const html = render(<ColorField value={null} onChange={noop} error={error} />)
      expect(html).toContain('<p aria-live="polite" aria-atomic="true"></p>')
      expect(html).not.toContain('-error"')
      expect(html).not.toContain("aria-describedby")
    }
  })

  it("puts the error in the live region and describes the group by it", () => {
    const html = render(<ColorField value={null} onChange={noop} error="Pick a colour" />)

    const describedBy = html.match(/<fieldset[^>]*aria-describedby="([^"]+)"/)?.[1]
    expect(describedBy).toMatch(/-error$/)
    expect(html).toContain(
      `<p id="${describedBy}" class="mt-2 text-sm text-danger" aria-live="polite" aria-atomic="true">Pick a colour</p>`,
    )
  })

  it("ties the error and the hint to every radio too, and leaves a bare radio without the attribute", () => {
    const attribute = (input: string) => input.match(/aria-describedby="([^"]+)"/)?.[1]
    const html = render(
      <ColorField value={null} onChange={noop} error="Pick a colour" hint="Shown on the tag" />,
    )
    const group = html.match(/<fieldset[^>]*aria-describedby="([^"]+)"/)?.[1]
    expect(group?.split(" ").length).toBe(2)
    expect(radios(html).length).toBeGreaterThan(1)
    for (const input of radios(html)) expect(attribute(input)).toBe(group)

    for (const only of [{ error: "Pick a colour" }, { hint: "Shown on the tag" }]) {
      const one = render(<ColorField value={null} onChange={noop} {...only} />)
      const ids = one.match(/<fieldset[^>]*aria-describedby="([^"]+)"/)?.[1]
      expect(ids?.split(" ").length).toBe(1)
      for (const input of radios(one)) expect(attribute(input)).toBe(ids)
    }

    for (const input of radios(render(<ColorField value={null} onChange={noop} />))) {
      expect(input).not.toContain("aria-describedby")
    }
  })

  it("takes every word of the Custom swatch from labels", () => {
    const html = render(
      <ColorField
        value="#59168b"
        onChange={noop}
        labels={{
          custom: "Own colour",
          picker: "Picker",
          hexCode: "Code",
          hexPlaceholder: "#000000",
        }}
      />,
    )
    expect(html).toContain(`<span class="sr-only">Own colour</span>`)
    expect(html).toContain(`aria-label="Picker"`)
    expect(html).toContain(">Code</label>")
    expect(html).toContain(`placeholder="#000000"`)
  })

  it("names built-in presets by colour rather than position, and keeps custom labels or falls back to the hex", () => {
    const german = createTranslator({
      language: "de",
      catalogs: [{ source: en, translation: de }],
    })
    const reordered = render(
      <I18nContext.Provider value={german}>
        <ColorField
          value="#1d4ed8"
          onChange={noop}
          presets={[
            COLOR_PRESETS[11], // Blue at position 0
            COLOR_PRESETS[1], // Red at position 1
            { value: "#b91c1c", label: "Urgent" },
            { value: "#123456", label: "Brand navy" },
            { value: "#654321", label: "   " },
          ]}
        />
      </I18nContext.Provider>,
    )
    expect(reordered).toContain(`<span class="sr-only">${de["ColorField.preset.blue"]}</span>`)
    expect(reordered).toContain(`<span class="sr-only">${de["ColorField.preset.red"]}</span>`)
    expect(reordered).not.toContain(`<span class="sr-only">${de["ColorField.preset.gray"]}</span>`)
    expect(reordered).toContain(`<span class="sr-only">Urgent</span>`)
    expect(reordered).toContain(`<span class="sr-only">Brand navy</span>`)
    expect(reordered).toContain(`<span class="sr-only">#654321</span>`)

    const defaults = render(
      <I18nContext.Provider value={german}>
        <ColorField value="#1d4ed8" onChange={noop} />
      </I18nContext.Provider>,
    )
    expect(defaults).toContain(`<span class="sr-only">${de["ColorField.preset.gray"]}</span>`)
    expect(defaults).toContain(`<span class="sr-only">${de["ColorField.preset.blue"]}</span>`)
  })
})
