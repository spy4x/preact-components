import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { demoRegistry } from "./registry.ts"

/** Extracts the HTML starting at the opening tag matching `marker` through its balanced close. */
function elementHtml(html: string, marker: string): string {
  const index = html.indexOf(marker)
  if (index === -1) return ""
  const start = html.lastIndexOf("<", index)
  if (start === -1) return ""
  const tagMatch = html.slice(start).match(/^<([a-zA-Z][\w-]*)/)
  if (!tagMatch) return ""
  const tag = tagMatch[1]
  const token = new RegExp(`<(\\/?)${tag}\\b[^>]*>`, "g")
  token.lastIndex = start
  let depth = 0
  let match: RegExpExecArray | null
  while ((match = token.exec(html)) !== null) {
    if (match[1] === "/") {
      depth--
      if (depth === 0) return html.slice(start, token.lastIndex)
    } else if (!match[0].endsWith("/>")) {
      depth++
    }
  }
  return html.slice(start)
}

/** Returns the balanced `[data-rail-cell]` wrapper immediately enclosing `data-e2e={name}`. */
function railCellForE2E(html: string, name: string): string {
  const marker = `data-e2e="${name}"`
  const target = html.indexOf(marker)
  if (target === -1) return ""
  const cellStart = html.lastIndexOf("<div ", target)
  const wrapperStart = html.lastIndexOf("data-rail-cell", target)
  if (wrapperStart === -1) return ""
  const divStart = html.lastIndexOf("<div", wrapperStart)
  if (divStart === -1 || divStart > cellStart) return ""
  return elementHtml(html.slice(divStart), "data-rail-cell")
}

describe("UI guide demo polish (#2500)", () => {
  it("gives the inset EmptyState demo an action button", () => {
    const html = render(<>{demoRegistry.EmptyState.render()}</>)
    const insetCard = elementHtml(html, 'data-e2e="empty-state-inset-demo"')

    expect(insetCard).toContain("<button")
    expect(insetCard).toContain("Add device")
  })

  it("wraps DropdownItemCheckedDemo's radio items in a labelled group", () => {
    const html = render(<>{demoRegistry.DropdownItem.render()}</>)
    const group = elementHtml(html, 'role="group" aria-label="Switch group"')

    expect(group).toContain("Family")
    expect(group).toContain("Work")
    expect(group).toContain("Book club")
  })

  it("renders compact RailShell demo tooltips and account menu header", () => {
    const html = render(<>{demoRegistry.RailShell.render()}</>)

    const topCell = railCellForE2E(html, "rail-shell-demo-top-rail")
    expect(topCell).toContain("Acme")

    const notificationsCell = railCellForE2E(html, "rail-shell-demo-notifications-rail")
    expect(notificationsCell).toContain("Notifications")

    const accountCell = railCellForE2E(html, "rail-shell-demo-account-menu-rail")
    expect(accountCell).toContain("Uma Lee")

    expect(html).toContain('data-e2e="rail-shell-demo-account-menu-rail-header"')
  })
})
