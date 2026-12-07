import type { Locator, Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { AxeBuilder } from "@axe-core/playwright"

/** The `ImageGallery` card's strip of six portrait slides, three of which fit at 1440 px. */
const STRIP = `#demo-ImageGallery [data-e2e="gallery-strip-six"]`

/** Wait two frames, so a scroll event the last press caused has been handled and drawn. */
function settle(page: Page): Promise<void> {
  return page.evaluate(() =>
    new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
  )
}

/** Throw unless the counter reads `expected` and still does after the row's scroll has settled. */
async function expectCounter(page: Page, counter: Locator, expected: string): Promise<void> {
  await counter.getByText(expected, { exact: true }).waitFor().catch(async () => {
    throw new Error(`the counter reads "${await counter.textContent()}", not "${expected}"`)
  })
  await settle(page)
  const after = await counter.textContent()
  if (after !== expected) throw new Error(`the counter read "${expected}", then "${after}"`)
}

/** Throw unless `button`'s `aria-disabled` is `"true"` when `disabled`, and absent otherwise. */
async function expectDisabled(button: Locator, name: string, disabled: boolean): Promise<void> {
  const value = await button.getAttribute("aria-disabled")
  if ((value === "true") !== disabled) {
    throw new Error(`${name} has aria-disabled=${JSON.stringify(value)}, expected ${disabled}`)
  }
}

export const specs: readonly Spec[] = [
  {
    name: "ImageGallery strip: at 1440 px with three of six slides in view, Next walks the " +
      "counter one slide per press to 6 of 6 and Previous walks it back to 1 of 6",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const strip = page.locator(STRIP)
      const row = strip.locator("ul").first()
      const counter = strip.locator("[data-gallery-counter]")
      const previous = strip.getByRole("button", { name: "Previous image", exact: true })
      const next = strip.getByRole("button", { name: "Next image", exact: true })
      await row.scrollIntoViewIfNeeded()
      await next.waitFor()
      await row.evaluate((element) => element.scrollTo({ left: 0 }))
      await expectCounter(page, counter, "1 of 6")

      // The bug needs several slides in view at once: fail loudly if the demo stops showing three.
      const inView = await row.evaluate((element) => {
        const box = element.getBoundingClientRect()
        return [...element.children].filter((slide) => {
          const edge = slide.getBoundingClientRect()
          return edge.left >= box.left - 1 && edge.right <= box.right + 1
        }).length
      })
      if (inView < 3) throw new Error(`${inView} slides fit in the row at 1440 px, not 3`)

      await expectDisabled(previous, "Previous at 1 of 6", true)
      await expectDisabled(next, "Next at 1 of 6", false)
      const walked: string[] = []
      for (let position = 2; position <= 6; position++) {
        await expectDisabled(next, `Next at ${position - 1} of 6`, false)
        await next.click()
        await expectCounter(page, counter, `${position} of 6`)
        walked.push(`${position}`)
      }
      await expectDisabled(next, "Next at 6 of 6", true)
      await expectDisabled(previous, "Previous at 6 of 6", false)

      for (let position = 5; position >= 1; position--) {
        await expectDisabled(previous, `Previous at ${position + 1} of 6`, false)
        await previous.click()
        await expectCounter(page, counter, `${position} of 6`)
        walked.push(`${position}`)
      }
      await expectDisabled(previous, "Previous at 1 of 6", true)
      await expectDisabled(next, "Next at 1 of 6", false)

      // The page-wide scans in `ui-guide.spec.ts` measure contrast with the demo's dotted
      // background taken off; here every other rule runs on the strip itself.
      const { violations } = await new AxeBuilder({ page }).include(STRIP)
        .disableRules(["color-contrast"]).analyze()
      if (violations.length > 0) {
        throw new Error(violations.map((rule) => `${rule.id}: ${rule.help}`).join("; "))
      }
      return `${inView} slides in view; counter ${walked.join(", ")}; axe clean`
    },
  },
]
