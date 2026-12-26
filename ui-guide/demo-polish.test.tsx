import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { classDemos, demoRegistry } from "./registry.ts"
import { enableStandingMenuTabStops } from "./sections/inputs.tsx"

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

/** Returns the opening tag of the `<button>` or `<a>` carrying `data-e2e={name}`. */
function openingTagForE2E(html: string, name: string): string {
  const marker = `data-e2e="${name}"`
  const index = html.indexOf(marker)
  if (index === -1) return ""
  const start = html.lastIndexOf("<", index)
  const end = html.indexOf(">", index)
  return start === -1 || end === -1 ? "" : html.slice(start, end + 1)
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
  it("restores Tab stops on enabled standing menu items and skips disabled ones", () => {
    const makeItem = (attrs: Record<string, string>) => ({
      tabIndex: -1,
      hasAttribute: (name: string) => name in attrs,
      getAttribute: (name: string) => attrs[name] ?? null,
    })
    const link = makeItem({})
    const danger = makeItem({ "data-e2e": "dropdown-item-danger" })
    const disabled = makeItem({ disabled: "" })
    const ariaDisabled = makeItem({ "aria-disabled": "true" })
    const menu = {
      querySelectorAll: (selector: string) =>
        selector === `[role="menuitem"]` ? [link, danger, disabled, ariaDisabled] : [],
    }

    enableStandingMenuTabStops(menu)

    expect(link.tabIndex).toBe(0)
    expect(danger.tabIndex).toBe(0)
    expect(disabled.tabIndex).toBe(-1)
    expect(ariaDisabled.tabIndex).toBe(-1)
  })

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

  it("spaces and accents checkbox and radio demos on the theme page", () => {
    const keys = ["class-label", "class-checkbox", "class-radio"] as const
    for (const key of keys) {
      const html = render(<>{classDemos[key].render()}</>)
      const labels = html.match(/<label\b[^>]*>[\s\S]*?<\/label>/g) ?? []
      const choiceLabels = labels.filter((label) =>
        label.includes("pc-checkbox") || label.includes("pc-radio")
      )
      expect(choiceLabels.length, `${key} renders choice labels`).toBeGreaterThan(0)
      for (const label of choiceLabels) {
        const labelTag = label.match(/^<label\b[^>]*>/)?.[0] ?? ""
        expect(labelTag, `${key} label spacing`).toContain("items-center")
        expect(labelTag, `${key} label gap`).toContain("gap-2")
        const inputTag = label.match(/<input\b[^>]*>/)?.[0] ?? ""
        expect(inputTag, `${key} input accent`).toContain("accent-(--color-primary-muted)")
      }
    }
  })

  it("polishes compact RailShell demo controls, account header, and focus ring", () => {
    const html = render(<>{demoRegistry.RailShell.render()}</>)

    const topCell = railCellForE2E(html, "rail-shell-demo-top-rail")
    expect(topCell).toContain("Acme")

    const notificationsCell = railCellForE2E(html, "rail-shell-demo-notifications-rail")
    expect(notificationsCell).toContain("Notifications")
    const notificationsLink = elementHtml(html, 'data-e2e="rail-shell-demo-notifications-rail"')
    expect(notificationsLink).toMatch(/<span[^>]*>3<\/span><\/a>$/)

    const accountCell = railCellForE2E(html, "rail-shell-demo-account-menu-rail")
    expect(accountCell).toContain("Uma Lee")

    expect(html).toContain('data-e2e="rail-shell-demo-account-menu-rail-header"')
    const triggerTag = openingTagForE2E(html, "rail-shell-demo-account-menu-rail")
    expect(triggerTag).toContain("focus-visible:outline-(--color-ring)")
  })

  it("keeps surfaces.tsx within 100 columns", async () => {
    const text = await Deno.readTextFile(new URL("./sections/surfaces.tsx", import.meta.url))
    const longLines = text.split("\n")
      .map((line, index) => ({ line: index + 1, length: line.length }))
      .filter((entry) => entry.length > 100)

    expect(longLines).toEqual([])
  })

  it("keeps non-table prose in docs/design-language.md within 100 columns", async () => {
    const text = await Deno.readTextFile(
      new URL("../docs/design-language.md", import.meta.url),
    )
    const longLines: { line: number; length: number }[] = []
    let inFence = false
    for (const [index, line] of text.split("\n").entries()) {
      if (line.trimStart().startsWith("```")) {
        inFence = !inFence
        continue
      }
      if (inFence || line.trimStart().startsWith("|")) continue
      if (line.length > 100) longLines.push({ line: index + 1, length: line.length })
    }

    expect(longLines).toEqual([])
  })
})
