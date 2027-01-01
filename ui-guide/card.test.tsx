import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { I18nContext, useT } from "@spy4x/preact-ui"
import { DemoCard, MissingDemoBanner } from "./card.tsx"

/** The opening tag of the card's snippet `<pre>`. */
function snippetTag(html: string): string {
  return html.match(/<pre\b(?:[^>"]|"[^"]*")*>/)?.[0] ?? ""
}

describe("DemoCard", () => {
  it("marks only a nonempty props summary for measurement", () => {
    const prop = { name: "label", type: "string", description: "The button text." }
    const card = (props?: typeof prop[]) =>
      render(
        <DemoCard name="Button" label="Button" summary="A button." snippet="x" props={props}>
          demo
        </DemoCard>,
      )
    const marker = 'data-card-part="props-summary"'
    expect(card([prop])).toContain(marker)
    expect(card([])).not.toContain(marker)
    expect(card()).not.toContain(marker)
  })

  it("renders backticks in its summary as code, with no literal backtick", () => {
    const html = render(
      <DemoCard name="Button" label="Button" summary="Wraps `<button>`." snippet="x">
        demo
      </DemoCard>,
    )

    expect(html).toContain("&lt;button>")
    expect(html).toMatch(/<code\b[^>]*>&lt;button><\/code>/)
    expect(html).not.toContain("`")
  })

  it("hands its demo the translator around it, with no lang, on a page that is not right to left", () => {
    const outer: Translator<string> = {
      language: "de",
      dir: "ltr",
      t: (key) => `de:${key}`,
      parts: (key) => [`de:${key}`],
    }
    const Word = () => <span>{useT().t("Pagination.nextLabel")}</span>
    const html = render(
      <I18nContext.Provider value={outer}>
        <DemoCard name="Pagination" label="Pagination" summary="Pages." snippet="x">
          <Word />
        </DemoCard>
      </I18nContext.Provider>,
    )

    expect(html).toContain("<span>de:Pagination.nextLabel</span>")
    expect(html).toMatch(/data-card-part="demo"/)
    expect(html).not.toContain('lang="ar"')
  })

  it("makes its snippet a named Tab stop with a focus ring, laid out left to right", () => {
    const card = (labels?: { snippet: (label: string) => string }) =>
      snippetTag(render(
        <DemoCard
          name="Button"
          label="<Button />"
          summary="A button."
          snippet="<Button />"
          labels={labels}
        >
          demo
        </DemoCard>,
      ))

    const tag = card()
    expect(tag).toContain('dir="ltr"')
    expect(tag).toContain('role="group"')
    expect(tag).toContain('aria-label="&lt;Button /> snippet"')
    expect(tag).toContain('tabindex="0"')
    expect(tag).toContain("focus-visible:ring-2")
    expect(card({ snippet: (label) => `${label} Quelltext` }))
      .toContain('aria-label="&lt;Button /> Quelltext"')
  })
})

describe("MissingDemoBanner", () => {
  it("renders a danger-toned alert in theme tokens that names every missing card", () => {
    const html = render(<MissingDemoBanner names={["Button", "Modal"]} />)

    expect(html).toMatch(/^<div data-e2e="ui-guide-missing-demos" role="alert"/)
    // The theme's danger tokens, so an app's repainted danger colour and the ink palette apply.
    expect(html).toContain("border-danger bg-danger-soft")
    expect(html).not.toMatch(/red-\d/)
    expect(html).toContain("2 cards are missing from this registry")
    expect(html).toContain(`<code class="font-mono">Button</code>`)
    expect(html).toContain(`<code class="font-mono">Modal</code>`)
  })

  it("says card is, singular, when one card is missing", () => {
    const html = render(<MissingDemoBanner names={["Button"]} />)

    expect(html).toContain("1 card is missing from this registry")
  })
})
