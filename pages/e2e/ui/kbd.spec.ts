import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

/** Check each glyph alone so a passing neighbour cannot stand in for an unmeasured arrow. */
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
]
