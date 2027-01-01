import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { IconBars3 } from "@spy4x/preact-icons"
import { isCurrentLink, SiteHeader, type SiteHeaderLink } from "./site-header.tsx"

const links: SiteHeaderLink[] = [
  { label: "Pricing", href: "/pricing" },
  { label: "Docs", href: "/docs", Icon: IconBars3 },
]

/** One attribute's value off an already-extracted tag, or `undefined`. */
function attr(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`${name}="([^"]*)"`))?.[1]
}

/** The `<summary>` tag, whole. */
function summaryTag(html: string): string {
  return html.match(/<summary[^>]*>/)?.[0] ?? ""
}

/** Every `<a href="…">…</a>` for one `href`, whole tag included — a link appears twice (desktop and
 * mobile), so a test that cares about one instance reads this list rather than assuming a count. */
function linksTo(html: string, href: string): string[] {
  return [...html.matchAll(new RegExp(`<a[^>]*href="${href}"[^>]*>.*?</a>`, "g"))].map((m) => m[0])
}

describe("isCurrentLink", () => {
  it("matches a link whose href equals currentPath", () => {
    expect(isCurrentLink("/docs", "/docs")).toBe(true)
  })

  it("does not match a different href", () => {
    expect(isCurrentLink("/docs", "/pricing")).toBe(false)
  })

  it("matches nothing when currentPath is undefined", () => {
    expect(isCurrentLink("/docs", undefined)).toBe(false)
  })
})

describe("SiteHeader", () => {
  it("renders the footer once after the phone navigation and keeps actions in the bar", () => {
    const html = render(
      <SiteHeader links={links} brand="Acme" actions="Sign in" phoneMenuFooter="Languages" />,
    )
    expect(html.split("Languages")).toHaveLength(2)
    expect(html).toMatch(/Sign in<details.*site-header-panel.*<\/nav>.*Languages.*<\/details>/)
    expect(html.split("Sign in")).toHaveLength(2)
  })

  it("ends the panel at the navigation when there is no footer", () => {
    expect(render(<SiteHeader links={links} brand="Acme" />)).toContain("</nav></div></details>")
  })

  it("ignores the footer when there is no phone menu", () => {
    for (const links of [undefined, []]) {
      expect(render(<SiteHeader brand="Acme" links={links} phoneMenuFooter="Languages" />))
        .toBe(render(<SiteHeader brand="Acme" links={links} />))
    }
  })

  it("is left out when the page is printed", () => {
    const tag = render(<SiteHeader links={links} brand="Acme" />).match(/<header[^>]*>/)?.[0] ?? ""
    expect(attr(tag, "class")?.split(" ")).toContain("print:hidden")
  })

  it("renders every link's href, once inline and once in the mobile panel", () => {
    const html = render(<SiteHeader links={links} brand="Acme" />)
    expect(linksTo(html, "/pricing")).toHaveLength(2)
    expect(linksTo(html, "/docs")).toHaveLength(2)
  })

  it("marks the link matching currentPath as the current page, and no other", () => {
    const html = render(<SiteHeader links={links} brand="Acme" currentPath="/docs" />)
    for (const tag of linksTo(html, "/docs")) expect(tag).toContain('aria-current="page"')
    for (const tag of linksTo(html, "/pricing")) expect(tag).not.toContain("aria-current")
  })

  it("marks no link current when currentPath is not given", () => {
    const html = render(<SiteHeader links={links} brand="Acme" />)
    expect(html).not.toContain("aria-current")
  })

  it("renders an icon for a link that has one, and none for a link that does not", () => {
    const html = render(<SiteHeader links={links} brand="Acme" />)
    for (const tag of linksTo(html, "/docs")) expect(tag).toContain("<svg")
    for (const tag of linksTo(html, "/pricing")) expect(tag).not.toContain("<svg")
  })

  it("marks an external link with a hidden icon after its label, and opens it in the same tab", () => {
    const html = render(
      <SiteHeader
        links={[{ label: "Hire me", href: "https://me.example", external: true }]}
        brand="Acme"
      />,
    )
    const tags = linksTo(html, "https://me.example")
    expect(tags.length).toBe(2)
    for (const tag of tags) {
      expect(tag).toMatch(/Hire me<svg[^>]*aria-hidden="true"/)
      expect(tag).not.toContain("target=")
    }
    for (const tag of linksTo(render(<SiteHeader links={links} brand="Acme" />), "/pricing")) {
      expect(tag).not.toContain("<svg")
    }
  })

  it("tells a screen reader where an external link goes, in both copies of the link", () => {
    const html = render(
      <SiteHeader
        links={[
          {
            label: "Hire me",
            href: "https://me.example",
            external: true,
            externalHint: "(opens me.example)",
          },
          { label: "Docs", href: "/docs", externalHint: "(opens docs)" },
        ]}
        brand="Acme"
      />,
    )
    const tags = linksTo(html, "https://me.example")
    expect(tags.length).toBe(2)
    for (const tag of tags) {
      expect(tag).toMatch(/<\/svg><span class="sr-only"> \(opens me\.example\)<\/span><\/a>$/)
    }
    for (const tag of linksTo(html, "/docs")) expect(tag).not.toContain("sr-only")
  })

  it("renders brand exactly as given, with no anchor of the component's own around it", () => {
    const html = render(<SiteHeader links={[]} brand={<span data-e2e="my-brand">Acme</span>} />)
    expect(html).toContain('<span data-e2e="my-brand">Acme</span>')
    expect(html).not.toMatch(/<a[^>]*>\s*<span data-e2e="my-brand"/)
  })

  it("writes no href, link label or brand text of its own", () => {
    const html = render(<SiteHeader links={links} brand="Acme" />)
    // The only distinct hrefs on the page — each link appears once inline and once in the panel —
    // are the caller's own two links.
    const hrefs = new Set([...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]))
    expect([...hrefs].sort()).toEqual(["/docs", "/pricing"])
  })

  it("renders actions exactly once, never duplicated into the mobile panel", () => {
    const html = render(
      <SiteHeader
        links={links}
        brand="Acme"
        actions={<button type="button" data-e2e="cta">Book a call</button>}
      />,
    )
    expect([...html.matchAll(/data-e2e="cta"/g)]).toHaveLength(1)
  })

  it("renders nothing extra when actions is not given", () => {
    const html = render(<SiteHeader links={links} brand="Acme" />)
    expect(html).not.toContain('data-e2e="cta"')
  })

  it(
    "omits aria-expanded on the server, rather than a hard-coded value that could go stale " +
      "before hydration reads the disclosure's real state, and names the button either way",
    () => {
      const html = render(<SiteHeader links={links} brand="Acme" />)
      const summary = summaryTag(html)
      expect(attr(summary, "aria-expanded")).toBeUndefined()
      expect(attr(summary, "aria-label")).toBe("Menu")
    },
  )

  it("points the menu button's aria-controls at the panel it opens", () => {
    const html = render(<SiteHeader links={links} brand="Acme" />)
    const controls = attr(summaryTag(html), "aria-controls")
    expect(controls).toBeTruthy()
    expect(html).toContain(`id="${controls}"`)
    expect(html).toContain('data-e2e="site-header-panel"')
  })

  it("makes the menu button 44 px on a phone and 36 px from sm, with Button's focus ring", () => {
    const classes = attr(summaryTag(render(<SiteHeader links={links} brand="Acme" />)), "class")
      ?.split(" ")
    expect(classes).toContain("size-11")
    expect(classes).toContain("sm:size-9")
    expect(classes).not.toContain("size-10")
    for (
      const ring of [
        "focus-visible:ring-2",
        "focus-visible:ring-focus",
        "focus-visible:ring-offset-2",
        "focus-visible:ring-offset-focus",
        "focus-visible:outline-hidden",
      ]
    ) expect(classes).toContain(ring)
  })

  it("makes each link in the phone panel 44 px tall, and leaves the desktop row's links as they are", () => {
    const html = render(<SiteHeader links={links} brand="Acme" />)
    const [desktop, panel] = linksTo(html, "/pricing").map((tag) => attr(tag, "class")?.split(" "))
    expect(html.indexOf("site-header-panel")).toBeLessThan(html.lastIndexOf(`href="/pricing"`))
    expect(panel).toContain("min-h-11")
    expect(desktop).not.toContain("min-h-11")
  })

  it("builds the mobile panel on <details>, so its links exist with no separate mount", () => {
    const html = render(<SiteHeader links={links} brand="Acme" />)
    expect(html).toContain("<details")
    expect(html).toContain("<summary")
  })

  it("takes a labels override for the menu button and the nav", () => {
    const html = render(
      <SiteHeader
        links={links}
        brand="Acme"
        labels={{ menu: "Ouvrir le menu", nav: "Navigation principale" }}
      />,
    )
    expect(attr(summaryTag(html), "aria-label")).toBe("Ouvrir le menu")
    expect(html).toContain('aria-label="Navigation principale"')
    expect(html).not.toContain('Menu"')
    expect(html).not.toContain("Main navigation")
  })

  it("positions the panel to overlay the header instead of sitting in its own flow", () => {
    const html = render(<SiteHeader links={links} brand="Acme" />)
    const headerTag = html.match(/<header class="[^"]*">/)?.[0] ?? ""
    const panelTag = html.match(/<div id="[^"]*" class="[^"]*" data-e2e="site-header-panel">/)
      ?.[0] ?? ""
    expect(headerTag).toContain("relative")
    expect(panelTag).toContain("absolute")
    expect(panelTag).toContain("inset-x-0")
  })

  it("sets the focus-ring gap inside the bar to the bar's colour in each palette", () => {
    const html = render(<SiteHeader links={links} brand="Acme" />)
    const headerTag = html.match(/<header class="[^"]*">/)?.[0] ?? ""
    expect(headerTag).toContain("pc-focus-offset-surface")
    expect(headerTag).toContain("dark:[--color-focus-offset:var(--color-canvas)]")
  })

  it("prints no visible text beyond the caller's own brand, link labels and actions", () => {
    const html = render(
      <SiteHeader
        links={[{ label: "Zzyzx", href: "/zzyzx" }]}
        brand={<span data-e2e="brand">Qwerty Corp</span>}
        actions={<button type="button">Frobnicate</button>}
      />,
    )
    // Every tag is stripped with its attributes, so an aria-label never shows up here — the menu
    // button's own name has no visible text at all, only the two SVG icons this component draws.
    const words = new Set(
      html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().split(" ").filter(Boolean),
    )
    expect(words).toEqual(new Set(["Qwerty", "Corp", "Zzyzx", "Frobnicate"]))
  })

  it("reports the accessible names the caller asked for, not a hard-coded pair", () => {
    const html = render(
      <SiteHeader
        links={links}
        brand="Acme"
        labels={{ menu: "Site menu", nav: "Header links" }}
      />,
    )
    expect([...html.matchAll(/aria-label="([^"]*)"/g)].map((m) => m[1])).toEqual([
      "Header links",
      "Site menu",
      "Header links",
    ])
  })

  it("draws no nav and no menu button when links is empty", () => {
    const html = render(
      <SiteHeader
        links={[]}
        brand={<span data-e2e="brand">Acme</span>}
        actions={<button type="button" data-e2e="cta">Theme</button>}
      />,
    )
    expect(html).not.toContain("<nav")
    expect(html).not.toContain("<details")
    expect(html).not.toContain('data-e2e="site-header-menu-button"')
    expect(html).toMatch(/data-e2e="brand".*data-e2e="cta"/)
  })

  it("draws no nav and no menu button when links is left out", () => {
    const html = render(<SiteHeader brand="Acme" actions={<button type="button">Theme</button>} />)
    expect(html).not.toContain("<nav")
    expect(html).not.toContain("<details")
    expect(html).toContain("Acme")
    expect(html).toContain("Theme")
  })

  it("merges a caller's class onto the header without losing its own", () => {
    const html = render(<SiteHeader links={links} brand="Acme" class="shadow-lg" />)
    const headerTag = html.match(/<header class="[^"]*">/)?.[0] ?? ""
    expect(headerTag).toContain("shadow-lg")
    expect(headerTag).toContain("border-b")
  })

  it("passes a data attribute to the root header", () => {
    const html = render(<SiteHeader links={links} brand="Acme" data-umami-event="header" />)
    expect(html).toMatch(/^<header [^>]*data-umami-event="header"/)
  })

  it("puts a link's data attribute on its desktop and its mobile panel copy", () => {
    const tracked = [{ label: "Pricing", href: "/pricing", "data-umami-event": "nav-pricing" }]
    const copies = linksTo(render(<SiteHeader links={tracked} brand="Acme" />), "/pricing")
    expect(copies.length).toBe(2)
    for (const copy of copies) expect(copy).toContain(`data-umami-event="nav-pricing"`)
  })
})
