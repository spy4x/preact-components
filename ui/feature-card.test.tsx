import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { IconSprout } from "@spy4x/preact-icons"
import { render } from "preact-render-to-string"
import { FeatureCard } from "./feature-card.tsx"

describe("FeatureCard", () => {
  it("draws the title as an h3 with the given id, labelling the card's article", () => {
    const html = render(<FeatureCard id="sign-in" title="Sign-in">Passkeys and email.</FeatureCard>)
    expect(html).toMatch(/^<div role="article" aria-labelledby="sign-in"/)
    expect(html).toMatch(/<h3 id="sign-in"[^>]*>Sign-in<\/h3>/)
    expect(html).toContain("Passkeys and email.")
  })

  it("draws the title at the heading level it is given", () => {
    const html = render(
      <FeatureCard id="sign-in" title="Sign-in" headingLevel={2}>Text.</FeatureCard>,
    )
    expect(html).toMatch(/<h2 id="sign-in"/)
    expect(html).not.toContain("<h3")
  })

  it("links to href with the default label, described by the heading", () => {
    const html = render(
      <FeatureCard id="sign-in" title="Sign-in" href="/features#sign-in">Text.</FeatureCard>,
    )
    expect(html).toMatch(/<a href="\/features#sign-in" aria-describedby="sign-in"[^>]*>Learn more /)
  })

  it("gives the link the library's focus ring, as a Button has", () => {
    const html = render(<FeatureCard id="sign-in" title="Sign-in" href="/x">Text.</FeatureCard>)
    const link = html.match(/<a [^>]*>/)?.[0] ?? ""
    for (
      const utility of [
        "focus-visible:outline-hidden",
        "focus-visible:ring-2",
        "focus-visible:ring-focus",
        "focus-visible:ring-offset-2",
        "focus-visible:ring-offset-focus",
      ]
    ) expect(link).toContain(utility)
  })

  it("prints the link label it is given in place of the default", () => {
    const html = render(
      <FeatureCard id="sign-in" title="Sign-in" href="/x" linkLabel="Read the guide">
        Text.
      </FeatureCard>,
    )
    expect(html).toContain("Read the guide")
    expect(html).not.toContain("Learn more")
  })

  it("draws no link when href is not given", () => {
    const html = render(<FeatureCard id="sign-in" title="Sign-in">Text.</FeatureCard>)
    expect(html).not.toContain("<a ")
    expect(html).not.toContain("Learn more")
  })

  it("draws the media after the text, in a block of its own", () => {
    const html = render(
      <FeatureCard id="sign-in" title="Sign-in" media={<img src="/shot.png" alt="The form" />}>
        Text.
      </FeatureCard>,
    )
    expect(html).toMatch(
      /Text\.<\/div><\/div><div class="border-t border-subtle"><img src="\/shot.png"/,
    )
  })

  it("spans two columns from lg only when wide", () => {
    const wide = render(<FeatureCard id="a" title="A" wide>Text.</FeatureCard>)
    const narrow = render(<FeatureCard id="a" title="A">Text.</FeatureCard>)
    expect(wide).toMatch(/^<div [^>]*class="[^"]*\blg:col-span-2\b/)
    expect(narrow).not.toContain("lg:col-span-2")
  })

  it("draws the icon in a tile hidden from assistive technology, and no tile without one", () => {
    const withIcon = render(<FeatureCard id="a" title="A" Icon={IconSprout}>Text.</FeatureCard>)
    const without = render(<FeatureCard id="a" title="A">Text.</FeatureCard>)
    expect(withIcon).toMatch(/<span class="[^"]*\bbg-selected-soft\b[^"]*" aria-hidden="true"><svg/)
    expect(without).not.toContain("<svg")
  })

  it("holds block children such as a list without wrapping them in a paragraph", () => {
    const html = render(
      <FeatureCard id="a" title="A">
        <ul>
          <li>One</li>
        </ul>
      </FeatureCard>,
    )
    expect(html).toContain('<div class="text-muted text-pretty"><ul><li>One</li></ul></div>')
    expect(html).not.toContain("<p")
  })

  it("merges the caller's class onto the card", () => {
    const html = render(<FeatureCard id="a" title="A" class="shadow-raised">Text.</FeatureCard>)
    expect(html).toMatch(/^<div [^>]*class="pc-card [^"]*\bshadow-raised\b/)
  })

  it("passes a data attribute to the card's root and keeps its own data-e2e", () => {
    const html = render(
      <FeatureCard id="a" title="A" data-umami-event="feature-a" data-e2e="other">
        Text.
      </FeatureCard>,
    )
    expect(html).toMatch(/^<div [^>]*data-umami-event="feature-a"/)
    expect(html).toMatch(/^<div [^>]*data-e2e="feature-card"/)
    expect(html).not.toContain(`data-e2e="other"`)
  })

  it("gives its link the linkAttributes, target and rel", () => {
    const html = render(
      <FeatureCard
        id="a"
        title="A"
        href="https://example.com"
        target="_blank"
        rel="noopener"
        linkAttributes={{ "data-umami-event": "feature-a-link" }}
      >
        Text.
      </FeatureCard>,
    )
    const link = html.match(/<a [^>]*>/)?.[0] ?? ""
    expect(link).toContain(`data-umami-event="feature-a-link"`)
    expect(link).toContain(`target="_blank"`)
    expect(link).toContain(`rel="noopener"`)
  })
})
