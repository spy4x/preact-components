import { AxeBuilder } from "@axe-core/playwright"
import type { Spec } from "../runner.ts"

const ROW = `[data-e2e="plan-card-row"]`

/** Specs proving a row of `PlanCard`s with `subgrid` lines its titles up. */
export const specs: readonly Spec[] = [
  {
    name: "PlanCard with subgrid: at 1440 px the three titles of a row start at the same height, " +
      "though one wraps, and the row passes axe",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const row = page.locator(ROW)
      await row.scrollIntoViewIfNeeded()
      const titles = await row.locator("h4").evaluateAll((headings) =>
        headings.map((heading) => {
          const { top, height } = heading.getBoundingClientRect()
          const card = heading.closest(".pc-card")
          if (card === null) throw new Error("a title is outside a card")
          return { top, height, cardTop: card.getBoundingClientRect().top }
        })
      )
      const evidence = titles.map(({ top, height }) => `top ${top}, height ${height}`).join("; ")
      if (titles.length !== 3) throw new Error(`${titles.length} titles; wanted 3`)
      if (titles.some(({ cardTop }) => Math.abs(cardTop - titles[0].cardTop) > 0.5)) {
        throw new Error(`the three cards are not in one row: ${JSON.stringify(titles)}`)
      }
      const heights = titles.map(({ height }) => height).sort((a, b) => a - b)
      if (heights[2] < heights[1] * 1.5 || heights[1] - heights[0] > 0.5) {
        throw new Error(`exactly one title should wrap: ${evidence}`)
      }
      const tops = titles.map(({ top }) => top)
      if (Math.max(...tops) - Math.min(...tops) > 0.5) {
        throw new Error(`the titles start at different heights: ${evidence}`)
      }
      const { violations } = await new AxeBuilder({ page }).include(ROW).analyze()
      if (violations.length > 0) {
        throw new Error(violations.map((v) => `${v.id}: ${v.help}`).join("; "))
      }
      return evidence
    },
  },
]
