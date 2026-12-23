import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

/** Check each glyph apart from other glyphs, so a passing one cannot stand in for an unmeasured one. */
export const specs: readonly Spec[] = [
  {
    name: "Kbd: axe measures both arrow hints in the desktop command palette",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1280, height: 800 })
      await page.locator('[data-e2e="palette-forgiving-open"]').click()
      for (const [name, glyph] of [["Up arrow", "↑"], ["Down arrow", "↓"]]) {
        const selector =
          `[data-e2e="palette-forgiving-keys"] kbd[title="${name}"] [aria-hidden="true"]`
        await page.locator(selector).filter({ hasText: glyph }).waitFor()
        await axeCleanIn(page, selector)
      }
    },
  },
  {
    name: "Kbd: axe measures every modifier and sideways arrow glyph, each named and in order",
    pageId: "ui",
    run: async (page) => {
      const glyphs = [
        ["Command", "⌘"],
        ["Shift", "⇧"],
        ["Option", "⌥"],
        ["Control", "⌃"],
        ["Left arrow", "←"],
        ["Right arrow", "→"],
      ]
      for (const [name, glyph] of glyphs) {
        // Every cap of this one key on the card: axe fails the scan if it cannot judge any of them.
        // Not in mod+shift+p: keys that long can reach the next column, and axe skips covered text.
        const selector = `#demo-Kbd kbd:not(:has(> [title="Shift"] + [title="Command"])) > ` +
          `[title="${name}"] [aria-hidden="true"]`
        const cap = page.locator(selector).filter({ hasText: glyph }).first()
        await cap.waitFor()
        const spoken = await cap.locator("xpath=following-sibling::*").textContent()
        if (spoken !== name) throw new Error(`${glyph} is named "${spoken}", not "${name}"`)
        await axeCleanIn(page, selector)
      }
      const read = await page.locator(
        '#demo-Kbd kbd:has(> kbd[title="Shift"]):has(> kbd[title="Command"])',
      ).evaluate((group) =>
        [...group.children].map((key) => (key.querySelector(".sr-only") ?? key).textContent)
      )
      if (read.join() !== "Shift,Command,P") throw new Error(`mod+shift+p reads ${read.join()}`)
    },
  },
]
