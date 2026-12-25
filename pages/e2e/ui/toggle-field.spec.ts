import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

export const specs: readonly Spec[] = [
  {
    name: "ToggleField: a click on the label flips the switch and tells the caller, both ways",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-ToggleField")
      const label = card.locator("#guide-toggle-archived-label")
      const toggle = card.getByRole("switch", { name: "Show archived" })
      const report = card.locator(`[data-e2e="controlled-value"]`)

      await toggle.and(page.locator(`[aria-checked="false"]`)).waitFor()
      await label.click()
      await toggle.and(page.locator(`[aria-checked="true"]`)).waitFor()
      await report.filter({ hasText: "archived: on" }).waitFor()
      await label.click()
      await toggle.and(page.locator(`[aria-checked="false"]`)).waitFor()
      await report.filter({ hasText: "archived: off" }).waitFor()
    },
  },
  {
    name:
      "ToggleField: an errored switch is marked invalid and described by its error, a valid switch omits aria-invalid, and axe passes",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-ToggleField")
      const errored = card.getByRole("switch", { name: "Two-factor authentication" })
      const valid = card.getByRole("switch", { name: "Show archived" })

      await errored.and(
        page.locator(
          `#guide-toggle-error[aria-invalid="true"][aria-describedby="guide-toggle-error-error"]`,
        ),
      ).waitFor()
      await valid.and(page.locator("#guide-toggle-archived:not([aria-invalid])")).waitFor()
      return `errored switch invalid, valid switch unmarked; axe: ${await axeCleanIn(
        page,
        "#demo-ToggleField",
      )}`
    },
  },
]
