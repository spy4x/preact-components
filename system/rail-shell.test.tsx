import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { AccountMenu } from "./account-menu.tsx"
import { RailShell } from "./rail-shell.tsx"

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
