import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

export const specs: readonly Spec[] = (["light", "dark"] as const).map((colorScheme) => ({
  name:
    `VirtualList: native Tab crosses sections and keeps focus during page scroll in ${colorScheme}`,
  pageId: "ui",
  colorScheme,
  async run(page) {
    await page.setViewportSize({ width: colorScheme === "light" ? 390 : 1440, height: 800 })
    const selector = "#demo-VirtualList"
    const card = page.locator(selector)
    const jump = card.getByRole("button", { name: "Jump to row 750" })
    await jump.click()
    const focused = (n: number) => card.locator(`[data-row="${n}"]:focus`)
    await focused(750).waitFor()
    await axeCleanIn(page, selector)
    await page.keyboard.press("Tab")
    await focused(751).waitFor()
    await page.keyboard.press("Shift+Tab")
    await focused(750).waitFor()
    await card.locator("[data-list]").evaluate((node) => node.scrollIntoView({ block: "end" }))
    await card.locator('[data-row="9803"]').waitFor({ state: "attached" })
    await card.getByRole("heading", { name: "Section 197" }).waitFor()
    await focused(750).waitFor()
    const count = await card.locator("[data-key]").count()
    if (count > 30) throw new Error(`Mounted ${count} items from 10,000`)
    await card.locator("[data-list]").evaluate((node) => node.scrollIntoView({ block: "start" }))
    await card.locator('[data-row="2"]').waitFor()
    if (!await focused(750).count()) throw new Error("Scrolling up dropped focus from row 750")
    await page.keyboard.press("Tab")
    await focused(751).waitFor()
    await page.keyboard.press("Shift+Tab")
    await focused(750).waitFor()
    await card.getByRole("button", { name: "Close demo" }).click()
    await jump.and(page.locator(":focus")).waitFor()
    await card.locator('[data-row="2"]').waitFor()
    if (await card.locator("[data-row]").count() !== 2) throw new Error("Expected two preview rows")
    await axeCleanIn(page, selector)
    await jump.click()
    await focused(750).waitFor()
    await page.keyboard.press("Escape")
    await jump.and(page.locator(":focus")).waitFor()
  },
}))
