import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { createFormatters } from "@spy4x/time/format"
import { FormatContext } from "./format.tsx"
import { PageHero } from "./page-hero.tsx"

describe("PageHero", () => {
  it("draws the eyebrow, the page's only h1, the lead and the buttons, in that order", () => {
    const html = render(
      <PageHero eyebrow="Pricing" title="Pay for what you use" lead="One price per seat.">
        <a href="/sign-up">Start free</a>
      </PageHero>,
    )
    expect(html.match(/<h1[ >]/g)?.length).toBe(1)
    const order = ["Pricing", "<h1", "Pay for what you use", "One price per seat.", "Start free"]
      .map((part) => html.indexOf(part))
    expect(order.every((index) => index >= 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })

  it("leaves out the eyebrow and the lead when they are not given", () => {
    const html = render(<PageHero title="Features" />)
    expect(html.match(/<p[ >]/g)).toBeNull()
  })

  it("sets the title and lead in the design language's marketing sizes, in the max-w-6xl column", () => {
    const html = render(<PageHero title="Features" lead="Everything in one place." />)
    expect(html).toMatch(/<h1 class="[^"]*\btext-3xl\b[^"]*\blg:text-5xl\b/)
    expect(html).toMatch(/<h1 class="[^"]*\bfont-semibold\b/)
    expect(html).toMatch(/<p class="[^"]*\btext-lg\b[^"]*\blg:text-xl\b/)
    expect(html).toMatch(/class="[^"]*\bmax-w-6xl\b[^"]*\bpy-12\b[^"]*\blg:py-16\b/)
  })

  it("draws no header or banner landmark, and merges the caller's class onto the band", () => {
    for (const size of ["page", "home"] as const) {
      const html = render(
        <PageHero
          size={size}
          eyebrow="Product"
          title="Features"
          lead="Everything in one place."
          class="bg-surface"
        />,
      )
      expect(html).not.toMatch(/<header[\s>]/i)
      expect(html).not.toMatch(/\brole\s*=\s*["'][^"']*\bbanner\b[^"']*["']/i)
      expect(html).toMatch(/^<div class="[^"]*\bbg-surface\b/)
    }
  })

  it("lets long words break in the heading and lead while keeping text-balance and text-pretty", () => {
    for (const size of ["page", "home"] as const) {
      const html = render(
        <PageHero
          size={size}
          title="Donaudampfschifffahrtsgesellschaftskapitaen"
          lead="Donaudampfschifffahrtsgesellschaftskapitaensmuetzenfabrik"
        />,
      )
      const h1 = html.match(/<h1 class="([^"]*)"/)?.[1]?.split(" ") ?? []
      const lead = html.match(
        /<p class="([^"]*)"[^>]*>Donaudampfschifffahrtsgesellschaftskapitaensmuetzenfabrik<\/p>/,
      )?.[1]?.split(" ") ?? []
      expect(h1).toContain("text-balance")
      expect(h1).toContain("wrap-anywhere")
      expect(lead).toContain("text-pretty")
      expect(lead).toContain("wrap-anywhere")
    }
  })

  it("adds a muted meta line after the buttons with the author's link and the day as <time datetime>", () => {
    const html = render(
      <PageHero
        title="Features"
        author={{ name: "Anton Shubin", href: "/about" }}
        updated="2026-10-19"
      >
        <a href="/sign-up">Start free</a>
      </PageHero>,
    )
    const meta = html.match(/<p class="([^"]*)" data-e2e="page-hero-meta">(.*?)<\/p>/)
    expect(meta?.[1]).toMatch(/\btext-sm\b.*\btext-muted\b/)
    expect(meta?.[2]).toMatch(/By <a [^>]*href="\/about"[^>]*>Anton Shubin<\/a>/)
    expect(meta?.[2]).toMatch(/Updated <time datetime="2026-10-19">[^<]*19[^<]*2026<\/time>/)
    expect(html.indexOf("Start free")).toBeLessThan(html.indexOf("page-hero-meta"))
  })

  it("shows the updated day itself in a zone west of UTC, where midnight UTC is the day before", () => {
    const html = render(
      <FormatContext.Provider
        value={createFormatters({ locale: "en-GB", timeZone: "America/Los_Angeles" })}
      >
        <PageHero title="Features" updated="2026-10-19" />
      </FormatContext.Provider>,
    )
    expect(html).toContain(`<time datetime="2026-10-19">19 Oct 2026</time>`)
  })

  it("names an author without a link as plain text, and takes the caller's words", () => {
    const html = render(
      <PageHero
        title="Features"
        author={{ name: "Anton Shubin" }}
        labels={{ by: "Von" }}
      />,
    )
    expect(html).toContain("Von <span")
    expect(html).toContain("Anton Shubin")
    expect(html).not.toContain("<a ")
    expect(html).not.toContain("<time")
  })

  it("puts the note right under the meta line, in the same quiet block", () => {
    const html = render(
      <PageHero title="Features" author={{ name: "Anton Shubin" }} note="Work in progress.">
        <a href="/sign-up">Start free</a>
      </PageHero>,
    )
    const block = html.match(/<div class="flex flex-col gap-1">(.*?)<\/div>/)?.[1] ?? ""
    expect(block).toMatch(/data-e2e="page-hero-meta">.*<\/p><p [^>]*data-e2e="page-hero-note">/)
    const note = html.match(/<p class="([^"]*)" data-e2e="page-hero-note">(.*?)<\/p>/)
    expect(note?.[1]).toMatch(/\btext-sm\b.*\btext-muted\b/)
    expect(note?.[2]).toBe("Work in progress.")
    expect(html.indexOf("Start free")).toBeLessThan(html.indexOf("page-hero-note"))
  })

  it("draws the note alone when there is no author or date", () => {
    const html = render(<PageHero title="Features" note="Work in progress." />)
    expect(html).toContain(`data-e2e="page-hero-note">Work in progress.</p>`)
    expect(html).not.toContain("page-hero-meta")
  })

  it("draws a note of 0 once, as the note, and nothing stray beside it", () => {
    for (const size of ["home", "page"] as const) {
      const html = render(<PageHero size={size} title="Features" note={0} />)
      expect(html).toContain(`data-e2e="page-hero-note">0</p>`)
      expect(html.match(/>0</g)?.length).toBe(1)
    }
  })

  it("draws no note and no meta block for a null, false, empty or missing note", () => {
    for (const note of [null, false, "", undefined]) {
      for (const size of ["home", "page"] as const) {
        const html = render(<PageHero size={size} title="Features" note={note} />)
        expect(html).not.toContain("page-hero-note")
        expect(html).not.toContain(`"flex flex-col gap-1"`)
        expect(html).not.toMatch(/>(false|0)</)
      }
    }
  })

  it("draws no meta line without an author or a date", () => {
    const html = render(<PageHero title="Features" />)
    expect(html).not.toContain("page-hero-meta")
  })

  it("refuses an updated value that is not a calendar day", () => {
    expect(() => render(<PageHero title="Features" updated="19 Oct 2026" />)).toThrow(
      "YYYY-MM-DD",
    )
  })

  it("refuses a calendar day that does not exist, such as 30 February", () => {
    expect(() => render(<PageHero title="Features" updated="2026-02-30" />)).toThrow("2026-02-30")
    expect(() => render(<PageHero title="Features" updated="2026-13-01" />)).toThrow("2026-13-01")
  })

  it("sets a home hero's title at the marketing hero size, weight 700, and a page's at 600", () => {
    const home = render(<PageHero size="home" title="Know where every euro goes" />)
    expect(home).toMatch(/<h1 class="[^"]*\btext-4xl\b[^"]*\bfont-bold\b[^"]*\blg:text-6xl\b/)
    expect(home).not.toMatch(/\btext-3xl\b|\bfont-semibold\b|\blg:text-5xl\b/)
    expect(render(<PageHero title="Features" />)).not.toMatch(/\btext-4xl\b|\bfont-bold\b/)
  })

  it("groups a home hero's text: eyebrow, title and lead, then the buttons with the note", () => {
    const html = render(
      <PageHero size="home" eyebrow="Product" title="Know" lead="Calm." note="Free.">
        <a href="/sign-up">Start free</a>
      </PageHero>,
    )
    expect(html).toContain(
      `<div class="flex min-w-0 flex-col gap-8" data-e2e="page-hero-text"><div class="flex flex-col gap-4">`,
    )
    expect(html).toMatch(
      /<div class="flex flex-col gap-4"><p[^>]*>Product<\/p><h1[^>]*>Know<\/h1><p[^>]*>Calm\.<\/p><\/div>/,
    )
    expect(html).toMatch(
      /<div class="flex flex-col gap-3"><a href="\/sign-up">Start free<\/a><div class="flex flex-col gap-1"><p [^>]*data-e2e="page-hero-note">Free\.<\/p>/,
    )
  })

  it("puts the media after the text and its buttons, in an uncropped min-w-0 wrapper", () => {
    for (const size of ["home", "page"] as const) {
      const html = render(
        <PageHero
          size={size}
          title="Know"
          media={<img src="/shot.webp" width={1280} height={720} />}
        >
          <a href="/sign-up">Start free</a>
        </PageHero>,
      )
      expect(html.indexOf("Start free")).toBeLessThan(html.indexOf("/shot.webp"))
      expect(html).toContain(
        `<div class="min-w-0" data-e2e="page-hero-media"><img src="/shot.webp"`,
      )
      expect(html).not.toContain("overflow-hidden")
    }
  })

  it("stacks the media below by default and puts it beside the text from lg with side", () => {
    const shot = <img src="/shot.webp" width={800} height={800} />
    const below = render(<PageHero size="home" title="Know" media={shot} />)
    expect(below).toMatch(/max-w-6xl[^"]*\bflex flex-col gap-12"/)
    expect(below).not.toContain("lg:grid-cols-2")
    const side = render(<PageHero size="home" title="Know" media={shot} mediaPlacement="side" />)
    expect(side).toMatch(/max-w-6xl[^"]*\bgrid gap-12 lg:grid-cols-2 lg:items-center"/)
  })

  it("draws no media wrapper without media, even with a placement", () => {
    const html = render(<PageHero size="home" title="Know" mediaPlacement="side" />)
    expect(html).not.toContain("page-hero-media")
    expect(html).not.toContain("grid")
  })

  it("gives the author link the library's focus ring classes, not the browser's outline", () => {
    const html = render(<PageHero title="Features" author={{ name: "Anton Shubin", href: "/a" }} />)
    expect(html).toMatch(
      /<a class="[^"]*\bfocus-visible:outline-hidden\b[^"]*\bfocus-visible:ring-2\b[^"]*\bfocus-visible:ring-focus\b[^"]*\bfocus-visible:ring-offset-2\b/,
    )
  })
})
