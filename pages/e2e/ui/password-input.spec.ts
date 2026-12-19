import { AxeBuilder } from "@axe-core/playwright"
import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"

/** Specs of the `PasswordInput` card. */
export const specs: readonly Spec[] = [
  {
    name:
      "PasswordInput: the eye shows the password and back, renames itself with no pressed state, never submits the form, and the card passes axe",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-PasswordInput")
      const input = card.locator(`[data-e2e="password-input"]`)
      const toggle = card.locator(`[data-e2e="password-toggle"]`)
      await input.fill("hunter22")

      await card.getByRole("button", { name: "Show password", exact: true }).click()
      await input.and(page.locator(`[type="text"]`)).waitFor()
      await toggle.and(page.locator(`[aria-label="Hide password"]:not([aria-pressed])`)).waitFor()
      // The Enter below goes to the toggle. Chromium focuses a clicked button on its own, so this
      // does not prove the component's own focus call, which is there for engines that do not.
      await toggle.and(page.locator(":focus")).waitFor()

      await page.keyboard.press("Enter")
      await input.and(page.locator(`[type="password"]`)).waitFor()
      await toggle.and(page.locator(`[aria-label="Show password"]:not([aria-pressed])`))
        .waitFor()
      await card.locator(`[data-e2e="password-submits"]`).getByText("submits: 0", { exact: true })
        .waitFor()
      if ((await input.inputValue()) !== "hunter22") throw new Error("the toggle lost the text")

      const { violations } = await new AxeBuilder({ page }).include("#demo-PasswordInput")
        .analyze()
      if (violations.length > 0) {
        throw new Error(`axe: ${violations.map((violation) => violation.id).join(", ")}`)
      }
    },
  },
  ...[{ width: 390, side: 44, exact: false }, { width: 1024, side: 36, exact: true }].map(
    ({ width, side, exact }): Spec => ({
      name: `PasswordInput at ${width} px: the toggle is a ${side} px target inside the field, ` +
        "clear of the text",
      pageId: "ui",
      run: async (page: Page) => {
        await page.setViewportSize({ width, height: 800 })
        const card = page.locator("#demo-PasswordInput")
        // Both boxes in one read, so a scroll between two reads cannot shift one against the other.
        const { fieldBox, box } = await card.evaluate((element) => {
          const input = element.querySelector(`[data-e2e="password-input"]`)
          const toggle = element.querySelector(`[data-e2e="password-toggle"]`)
          if (!input || !toggle) throw new Error("the card has no password field or toggle")
          const field = input.getBoundingClientRect()
          return {
            fieldBox: {
              top: field.top,
              bottom: field.bottom,
              right: field.right,
              height: field.height,
              textEnd: field.right - parseFloat(getComputedStyle(input).paddingRight),
            },
            box: toggle.getBoundingClientRect().toJSON() as DOMRect,
          }
        })
        const across = box.right - box.left
        const down = box.bottom - box.top
        const sized = exact ? across === side && down === side : across >= side && down >= side
        if (!sized) {
          throw new Error(`the toggle is ${across}×${down} in a ${fieldBox.height} px field`)
        }
        if (box.top < fieldBox.top || box.bottom > fieldBox.bottom || box.right > fieldBox.right) {
          throw new Error(`the toggle overflows the ${fieldBox.height} px field`)
        }
        if (box.left < fieldBox.textEnd) {
          throw new Error(`the text runs to ${fieldBox.textEnd}, under the toggle at ${box.left}`)
        }
      },
    }),
  ),
]
