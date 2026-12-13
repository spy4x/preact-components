import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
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
  return [...bar.matchAll(/<span class="[^"]*">([^<]+)<\/span>/g)].map((m) => m[1])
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
})
