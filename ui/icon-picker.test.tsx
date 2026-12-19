import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import { CATEGORY_ICONS } from "@spy4x/preact-icons/registry"
import { render } from "preact-render-to-string"
import en from "./i18n/en.ts"
import ru from "./i18n/ru.ts"
import { I18nContext } from "./i18n.tsx"
import { IconPicker } from "./icon-picker.tsx"

/** Each radio's opening tag, in the order of the tiles. */
function radios(html: string): string[] {
  return html.match(/<input[^>]*type="radio"[^>]*>/g) ?? []
}

/** The visually hidden names of the tiles, in order. */
function tileNames(html: string): string[] {
  return [...html.matchAll(/<span class="sr-only">([^<]*)<\/span>/g)].map((match) => match[1])
}

const noop = () => {}
const russian = createTranslator({ language: "ru", catalogs: [{ source: en, translation: ru }] })

describe("IconPicker", () => {
  it("draws a radio per category icon, sharing the name, and checks the chosen one", () => {
    const html = render(<IconPicker value="car" onChange={noop} name="icon" />)

    const inputs = radios(html)
    expect(inputs.map((input) => input.match(/value="([^"]+)"/)?.[1])).toEqual([...CATEGORY_ICONS])
    for (const input of inputs) expect(input).toContain(`name="icon"`)
    const checked = inputs.filter((input) => / checked(\s|\/|>)/.test(input))
    expect(checked).toHaveLength(1)
    expect(checked[0]).toContain(`value="car"`)
  })

  it("adds no hidden field while the chosen icon's radio is in the grid", () => {
    const html = render(<IconPicker value="car" onChange={noop} name="icon" allowNone />)

    expect(html).not.toContain(`type="hidden"`)
  })

  it("adds no hidden field while the No icon radio is in the grid", () => {
    const html = render(<IconPicker value={null} onChange={noop} name="icon" allowNone />)

    expect(html).toContain(`value="None"`)
    expect(html).not.toContain(`type="hidden"`)
  })

  it("submits nothing with no icon chosen and no No icon tile, even with no tile shown", () => {
    const html = render(<IconPicker value={null} onChange={noop} name="icon" icons={[]} />)

    expect(html).not.toContain(`<input type="radio"`)
    expect(html).not.toContain(`type="hidden"`)
  })

  it("submits a chosen icon outside the offered list through a hidden field", () => {
    const html = render(
      <IconPicker value="coffee" onChange={noop} name="icon" icons={["car", "house"]} />,
    )

    expect(radios(html).filter((input) => / checked(\s|\/|>)/.test(input))).toHaveLength(0)
    expect(html.match(/<input[^>]*type="hidden"[^>]*>/g)).toEqual([
      `<input type="hidden" name="icon" value="coffee"/>`,
    ])
  })

  it("follows the legend with the chosen icon's name, hidden from the accessible name", () => {
    const html = render(<IconPicker value="car" onChange={noop} />)

    expect(html).toMatch(
      /<legend class="pc-label mb-2">Icon<span class="ms-1 font-normal text-muted" aria-hidden="true">· Car<\/span><\/legend>/,
    )
    expect(render(<IconPicker value={null} onChange={noop} />)).toContain(
      `<legend class="pc-label mb-2">Icon</legend>`,
    )
  })

  it("puts a No icon tile first with allowNone, checked when the value is null", () => {
    const html = render(<IconPicker value={null} onChange={noop} allowNone />)

    const inputs = radios(html)
    expect(inputs).toHaveLength(CATEGORY_ICONS.length + 1)
    expect(inputs[0]).toMatch(/ checked(\s|\/|>)/)
    expect(tileNames(html)[0]).toBe("No icon")
  })

  it("names every tile, the legend and the search box in the reader's language", () => {
    const html = render(
      <I18nContext.Provider value={russian}>
        <IconPicker value="car" onChange={noop} />
      </I18nContext.Provider>,
    )

    const names = tileNames(html)
    expect(names[CATEGORY_ICONS.indexOf("car")]).toBe("Машина")
    expect(names[CATEGORY_ICONS.indexOf("house")]).toBe("Дом")
    expect(html).toContain(`>Значок<span`)
    expect(html).toContain(`>· Машина</span>`)
    expect(html).toContain(`aria-label="Найти значок"`)
  })

  it("ties the error and the hint to every radio too, and leaves a bare radio without the attribute", () => {
    const attribute = (input: string) => input.match(/aria-describedby="([^"]+)"/)?.[1]
    const html = render(
      <IconPicker value={null} onChange={noop} error="Pick an icon" hint="Shown in lists" />,
    )
    const group = html.match(/<fieldset[^>]*aria-describedby="([^"]+)"/)?.[1]
    expect(group?.split(" ").length).toBe(2)
    expect(radios(html).length).toBeGreaterThan(1)
    for (const input of radios(html)) expect(attribute(input)).toBe(group)

    for (const only of [{ error: "Pick an icon" }, { hint: "Shown in lists" }]) {
      const one = render(<IconPicker value={null} onChange={noop} {...only} />)
      const ids = one.match(/<fieldset[^>]*aria-describedby="([^"]+)"/)?.[1]
      expect(ids?.split(" ").length).toBe(1)
      for (const input of radios(one)) expect(attribute(input)).toBe(ids)
    }

    for (const input of radios(render(<IconPicker value={null} onChange={noop} />))) {
      expect(input).not.toContain("aria-describedby")
    }
  })

  it("keeps the live region empty until the search is used", () => {
    const html = render(<IconPicker value={null} onChange={noop} />)

    expect(html).toContain(`role="status" aria-live="polite" aria-atomic="true"></p>`)
  })

  // #2039: a live region that arrives already holding its text is commonly not announced.
  it("keeps an empty error region with no id and no description while there is no error", () => {
    for (const error of [undefined, null, ""]) {
      const html = render(<IconPicker value={null} onChange={noop} error={error} />)
      expect(html).toContain('<p aria-live="polite" aria-atomic="true"></p>')
      expect(html).not.toContain('-error"')
      expect(html).not.toContain("aria-describedby")
    }
  })

  it("puts the error in the live region and describes the group by it", () => {
    const html = render(<IconPicker value={null} onChange={noop} error="Pick an icon" />)

    const describedBy = html.match(/<fieldset[^>]*aria-describedby="([^"]+)"/)?.[1]
    expect(describedBy).toMatch(/-error$/)
    expect(html).toContain(
      `<p id="${describedBy}" class="mt-2 text-sm text-danger" aria-live="polite" aria-atomic="true">Pick an icon</p>`,
    )
  })
})
