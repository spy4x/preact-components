import type { Locator, Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { AxeBuilder } from "@axe-core/playwright"

/** The `ImageGallery` card's strip of six portrait slides, three of which fit at 1440 px. */
const STRIP = `#demo-ImageGallery [data-e2e="gallery-strip-six"]`
/** The `ImageGallery` card's strip of five slides, landscape and portrait mixed. */
const MIXED = `#demo-ImageGallery [data-e2e="gallery-strip-mixed"]`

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
  {
    name: "ImageGallery strip: at 1440 px a strip mixing landscape and portrait images sizes " +
      "each slide by its own image, and Next and Previous land on each slide's start",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const strip = page.locator(MIXED)
      const row = strip.locator("ul").first()
      const counter = strip.locator("[data-gallery-counter]")
      const previous = strip.getByRole("button", { name: "Previous image", exact: true })
      const next = strip.getByRole("button", { name: "Next image", exact: true })
      await row.scrollIntoViewIfNeeded()
      await next.waitFor()
      await row.evaluate((element) => element.scrollTo({ left: 0 }))

      // Each slide's width and orientation, from its image's own `width` and `height`.
      const slides = await row.evaluate((element) =>
        [...element.children].map((slide) => {
          const image = slide.querySelector("img")
          return {
            portrait: Number(image?.getAttribute("height")) > Number(image?.getAttribute("width")),
            width: slide.getBoundingClientRect().width,
          }
        })
      )
      const total = slides.length
      const widths = slides.map((slide) => slide.width.toFixed(0)).join(", ")
      const portraits = slides.filter((slide) => slide.portrait).map((slide) => slide.width)
      const landscapes = slides.filter((slide) => !slide.portrait).map((slide) => slide.width)
      if (portraits.length === 0 || landscapes.length === 0) {
        throw new Error(`the demo has ${portraits.length} portrait, ${landscapes.length} landscape`)
      }
      // A portrait slide is about 2/7 of the row and a landscape one about 2/3: the widest
      // portrait slide stays under half the narrowest landscape one.
      if (Math.max(...portraits) >= Math.min(...landscapes) / 2) {
        throw new Error(`slide widths ${widths} do not follow each image's orientation`)
      }

      /**
       * Where slide `index` sits: how far its start edge is from the row's snap line (inside the
       * scroll padding), and whether the row is at its end, so it cannot scroll a slide further.
       */
      const place = (index: number) =>
        row.evaluate((element, index) => {
          const box = element.getBoundingClientRect()
          const line = box.left + element.clientLeft +
            parseFloat(getComputedStyle(element).scrollPaddingInlineStart)
          const slide = element.children[index].getBoundingClientRect()
          return {
            offset: slide.left - line,
            atEnd: element.scrollLeft >= element.scrollWidth - element.clientWidth - 1,
          }
        }, index)
      const aligned: number[] = []
      const atEnd: number[] = []
      /** Throw unless slide `position` (1-based) starts at the snap line, or the row is at its end. */
      const expectLanded = async (position: number) => {
        const { offset, atEnd: ended } = await place(position - 1)
        if (ended && offset >= -1) atEnd.push(position)
        else if (Math.abs(offset) <= 1) aligned.push(position)
        else throw new Error(`slide ${position} starts ${offset.toFixed(1)}px from the row's start`)
      }

      await expectCounter(page, counter, `1 of ${total}`)
      await expectDisabled(previous, `Previous at 1 of ${total}`, true)
      for (let position = 2; position <= total; position++) {
        await expectDisabled(next, `Next at ${position - 1} of ${total}`, false)
        await next.click()
        await expectCounter(page, counter, `${position} of ${total}`)
        await expectLanded(position)
      }
      await expectDisabled(next, `Next at ${total} of ${total}`, true)
      for (let position = total - 1; position >= 1; position--) {
        await expectDisabled(previous, `Previous at ${position + 1} of ${total}`, false)
        await previous.click()
        await expectCounter(page, counter, `${position} of ${total}`)
        await expectLanded(position)
      }
      await expectDisabled(previous, `Previous at 1 of ${total}`, true)
      await expectDisabled(next, `Next at 1 of ${total}`, false)

      // Both cases need the demo's shape: fail loudly if no slide aligns or none shares the end.
      if (aligned.length === 0 || atEnd.length === 0) {
        throw new Error(`${aligned.length} landings aligned, ${atEnd.length} at the row's end`)
      }

      const { violations } = await new AxeBuilder({ page }).include(MIXED)
        .disableRules(["color-contrast"]).analyze()
      if (violations.length > 0) {
        throw new Error(violations.map((rule) => `${rule.id}: ${rule.help}`).join("; "))
      }
      return `widths ${widths}; aligned on ${aligned.join(", ")}; at the end on ` +
        `${atEnd.join(", ")}; axe clean`
    },
  },
]
