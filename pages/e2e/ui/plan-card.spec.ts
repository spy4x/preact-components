import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

const ROW = `[data-e2e="plan-card-row"]`
const TWO_WAYS = `[data-e2e="plan-card-two-ways"]`

/** Where the two prices of the `secondPrice` demo card sit, at a viewport of `width`. */
async function twoPrices(page: Parameters<Spec["run"]>[0], width: number) {
  await page.setViewportSize({ width, height: 900 })
  const card = page.locator(TWO_WAYS)
  await card.scrollIntoViewIfNeeded()
  return await card.evaluate((root) => {
    const columns = root.querySelector(".pc-card-body .grid")?.children
    if (columns?.length !== 2) throw new Error("the card has no two price columns")
    const [first, second] = [...columns].map((column) => {
      // An empty inline block sits on the first line's baseline, so its bottom is that baseline.
      const probe = document.createElement("span")
      probe.style.display = "inline-block"
      const line = column.querySelector("p > span") ?? column.querySelector("p")
      line?.prepend(probe)
      const baseline = probe.getBoundingClientRect().bottom
      probe.remove()
      const { left, top, bottom, width } = column.getBoundingClientRect()
      return { left, top, bottom, width, baseline }
    })
    const overflow = [root, ...root.querySelectorAll("*")].filter((element) =>
      element.clientWidth > 0 && element.scrollWidth > element.clientWidth
    ).length
    const page = document.documentElement
    return { first, second, overflow: overflow + Number(page.scrollWidth > page.clientWidth) }
  })
}

/** Specs for the Manage billing form, title alignment and two prices on one card. */
export const specs: readonly Spec[] = [
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name: `PlanCard: a failed billing callback keeps focus on Manage billing (${colorScheme})`,
    pageId: "ui",
    colorScheme,
    expectedPageError: "The demo's onSubmit failed on purpose",
    run: async (page) => {
      const demo = page.locator("#demo-PlanCard")
      const form = "#demo-PlanCard [data-status='2']:first-child form"
      const button = page.locator(form).getByRole("button", { name: "Manage billing" })
      await demo.locator("[data-e2e=plan-fail-toggle]").check()
      await button.click()
      const status = `${form} [role=status]`
      const region = page.locator(status)
      await region.waitFor()
      const message = await region.textContent()
      const box = await region.boundingBox()
      if (message !== "Something went wrong. Try again." || !box || box.height <= 1) {
        throw new Error(`Expected a visible generic billing failure, got "${message}"`)
      }
      if (!await button.isEnabled() || !await button.evaluate((el) => el.matches(":focus"))) {
        throw new Error("Manage billing should stay enabled and focused after failure")
      }
      await axeCleanIn(page, status)
      const calls = await demo.locator("[data-e2e=plan-calls]").textContent()
      const errors = await page.pageErrors()
      if (calls !== "1" || errors.length !== 1) {
        throw new Error(`Expected one onSubmit and one error, got ${calls} and ${errors.length}`)
      }
      return message
    },
  })),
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
      await axeCleanIn(page, ROW)
      return evidence
    },
  },
  {
    name:
      "PlanCard with secondPrice: the two prices share a baseline in equal columns 24px apart " +
      "on a wide card, stack 16px apart on a narrow one, and nothing overflows at 390 px",
    pageId: "ui",
    run: async (page) => {
      const wide = await twoPrices(page, 1440)
      const evidence = JSON.stringify(wide)
      if (
        wide.second.left <= wide.first.left ||
        Math.abs(wide.first.width - wide.second.width) > 0.5 ||
        Math.abs(wide.second.left - wide.first.left - wide.first.width - 24) > 0.5 ||
        Math.abs(wide.first.baseline - wide.second.baseline) > 0.5
      ) {
        throw new Error(`the wide card's prices are not side by side on a baseline: ${evidence}`)
      }
      await axeCleanIn(page, TWO_WAYS)
      const narrow = await twoPrices(page, 390)
      const stacked = JSON.stringify(narrow)
      if (
        Math.abs(narrow.second.left - narrow.first.left) > 0.5 ||
        Math.abs(narrow.second.top - narrow.first.bottom - 16) > 0.5 || narrow.overflow > 0
      ) {
        throw new Error(`the narrow card's prices do not stack 16px apart: ${stacked}`)
      }
      return `wide ${evidence}; narrow ${stacked}`
    },
  },
]
