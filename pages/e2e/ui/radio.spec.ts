import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axePasses } from "./shared.ts"

/** Each width the rows are measured at, with the least height a row must reach there. */
const ROW_HEIGHTS = [
  { width: 390, least: 44 },
  { width: 1024, least: 36 },
] as const

/**
 * `RadioGroup`: every row is a tap target at least 44 px tall on a phone and 36 px from `sm`, a
 * click on the label's text picks the choice, and axe passes on the card in both palettes.
 */
function radioSpecs(): Spec[] {
  const card = (page: Page) => page.locator("#demo-RadioGroup")
  return [
    ...ROW_HEIGHTS.map(({ width, least }): Spec => ({
      name:
        `RadioGroup: each row is at least ${least} px tall at ${width} px, and a click on its label text picks it`,
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width, height: 900 })
        const group = card(page).getByRole("group", { name: "Notification method" })
        await group.getByRole("radio", { name: "Email", checked: true }).waitFor()
        const heights = await group.locator("label").evaluateAll((labels) =>
          labels.map((label) => label.getBoundingClientRect().height)
        )
        if (heights.length !== 3 || heights.some((height) => height < least)) {
          throw new Error(`row heights ${heights.join(", ")} px; each must be at least ${least}`)
        }

        await group.getByText("Phone (SMS)").click()
        await group.getByRole("radio", { name: "Phone (SMS)", checked: true }).waitFor()
        return `row heights ${heights.join(", ")} px`
      },
    })),
    ...(["light", "dark"] as const).map((colorScheme): Spec => ({
      name:
        `RadioGroup: axe finds no violation on the card, text colour contrast included, ${colorScheme}`,
      pageId: "ui",
      colorScheme,
      run: async (page) => {
        await card(page).getByRole("radio", { name: "Email", checked: true }).waitFor()
        return await axePasses(page, ["#demo-RadioGroup"])
      },
    })),
  ]
}

export const specs: readonly Spec[] = [
  ...radioSpecs(),
]
