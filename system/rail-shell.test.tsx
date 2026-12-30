import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { AccountMenu } from "./account-menu.tsx"
import { RailShell } from "./rail-shell.tsx"

const fiveItems = Array.from({ length: 5 }, (_, index) => ({
  key: `i${index + 1}`,
  label: `Item ${index + 1}`,
  href: `/i${index + 1}`,
}))

function tabLabels(html: string): string[] {
  const start = html.indexOf('data-e2e="rail-shell-tabbar"')
  if (start < 0) return []
  const bar = html.slice(start, html.indexOf("</nav>", start))
  return [...bar.matchAll(/<span class="[^"]*" dir="auto">([^<]+)<\/span>/g)].map((m) => m[1])
}

describe("RailShell", () => {
  it("draws Rail's icons variant, calling its slots with the earlier place names", () => {
    const calls: string[] = []
    const html = render(
      <RailShell
        items={[{ key: "a", label: "A", href: "/a" }]}
        sidebarTop={(place) => {
          calls.push(`top:${place}`)
          return null
        }}
        sidebarBottom={(place) => {
          calls.push(`bottom:${place}`)
          return null
        }}
      >
        page
      </RailShell>,
    )
    expect(calls.sort()).toEqual(["bottom:overlay", "bottom:rail", "top:overlay", "top:rail"])
    expect(html).toContain('data-rail-variant="icons"')
  })

  it("reserves the fifth phone slot for More when five items have a sidebar slot", () => {
    const withTop = render(
      <RailShell items={fiveItems} sidebarTop={() => <span>top</span>}>page</RailShell>,
    )
    const withBottom = render(
      <RailShell items={fiveItems} sidebarBottom={() => <span>bottom</span>}>page</RailShell>,
    )
    expect(tabLabels(withTop)).toEqual(["Item 1", "Item 2", "Item 3", "Item 4", "More"])
    expect(tabLabels(withBottom)).toEqual(["Item 1", "Item 2", "Item 3", "Item 4", "More"])
  })

  it("draws all five items as phone tabs with no More slot when no sidebar slot is given", () => {
    const html = render(<RailShell items={fiveItems}>page</RailShell>)
    expect(tabLabels(html)).toEqual(["Item 1", "Item 2", "Item 3", "Item 4", "Item 5"])
    expect(html).not.toContain('data-e2e="rail-shell-more"')
  })

  // Regression for #1801: AccountMenu rendered in every RailShell place must not repeat theme
  // item data-e2e hooks across the rail and the overlay.
  it("gives each AccountMenu theme item a unique data-e2e across its places (#1801)", () => {
    const html = render(
      <RailShell
        items={[{ key: "a", label: "A", href: "/a" }]}
        sidebarBottom={(place) => (
          <AccountMenu
            user={{ name: "Ada Lovelace", email: "ada@example.com" }}
            header
            language={{ languages: ["en", "de"], current: "en", onSelect: () => undefined }}
            theme="system"
            onThemeChange={() => undefined}
            dataE2E={`rail-account-${place}`}
          />
        )}
      >
        page
      </RailShell>,
    )
    const count = (name: string) => html.match(new RegExp(`data-e2e="${name}"`, "g"))?.length ?? 0

    for (const place of ["rail", "overlay"]) {
      const prefix = `rail-account-${place}`
      expect(count(prefix)).toBe(1)
      expect(count(`${prefix}-header`)).toBe(1)
      expect(count(`${prefix}-language`)).toBe(1)
      expect(count(`${prefix}-theme`)).toBe(1)
      for (const theme of ["system", "light", "dark"]) {
        expect(count(`${prefix}-theme-${theme}`)).toBe(1)
      }
    }
    expect(html).not.toContain('data-e2e="account-menu-')
  })
})
