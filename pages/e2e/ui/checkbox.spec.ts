import type { Spec } from "../runner.ts"
import { axePasses } from "./shared.ts"

export const specs: readonly Spec[] = [
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name: `Checkbox: axe finds no violation on the card, colour contrast included, ${colorScheme}`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      await page.locator("#demo-Checkbox").getByRole("checkbox").first().waitFor()
      return await axePasses(page, ["#demo-Checkbox"])
    },
  })),
  {
    name: "Checkbox: Space on the focused box ticks it and Space again clears it",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-Checkbox")
      const box = (checked: boolean) =>
        card.getByRole("checkbox", { name: "Show archived rows", exact: true, checked })
      const value = (text: string) =>
        card.locator(`[data-e2e="controlled-value"]`).getByText(text).waitFor()
      await box(false).focus()
      await page.keyboard.press("Space")
      await box(true).and(page.locator(":focus")).waitFor()
      await value("archived: on")
      await page.keyboard.press("Space")
      await box(false).waitFor()
      await value("archived: off")
      return "Space ticked it, then cleared it, and the card's value followed"
    },
  },
  {
    name: "Checkbox: a click on the label's text ticks the round box and a second clears it",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-Checkbox")
      const box = (checked: boolean) =>
        card.getByRole("checkbox", { name: "Water the plants", exact: true, checked })
      const text = card.getByText("Water the plants", { exact: true })
      const value = (state: string) =>
        card.locator(`[data-e2e="controlled-value"]`).getByText(state).waitFor()
      await box(false).waitFor()
      await text.click()
      await box(true).waitFor()
      await value("plants: done")
      await text.click()
      await box(false).waitFor()
      await value("plants: to do")
      return "the label's text ticked the box, then cleared it, and the card's value followed"
    },
  },
]
