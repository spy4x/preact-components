import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"

/**
 * Measures Previous, page 1 and Next of the guide's "Five pages" pager at `width` and throws when
 * one is under `min` px either way, or when the page scrolls sideways.
 */
async function controlSizes(page: Page, width: number, min: number): Promise<string> {
  await page.setViewportSize({ width, height: 844 })
  const nav = page.locator(`#demo-Pagination nav[aria-label="Five pages"]`)
  await nav.getByRole("button", { name: "Page 1" }).waitFor()
  const fit = await nav.evaluate((element) => {
    const named = (name: string) => element.querySelector(`button[aria-label="${name}"]`)
    const controls = ["Previous page", "Page 1", "Next page"].map((name) => {
      const r = named(name)?.getBoundingClientRect()
      return { name, width: r?.width ?? 0, height: r?.height ?? 0 }
    })
    const root = document.documentElement
    return { controls, scroll: root.scrollWidth, client: root.clientWidth }
  })
  const small = fit.controls.filter((control) => control.width < min || control.height < min)
  if (small.length > 0 || fit.scroll > fit.client) {
    throw new Error(`Pagination at ${width} px, wanted ${min} px: ${JSON.stringify(fit)}`)
  }
  const sizes = fit.controls.map((c) => `${c.name} ${Math.round(c.width)}×${Math.round(c.height)}`)
  return `${sizes.join(", ")}; page ${fit.scroll} px wide in ${fit.client} px`
}

export const specs: readonly Spec[] = [
  {
    name: "Pagination: at 320 px the five-page pager scrolls nothing sideways, each control 44 px",
    pageId: "ui",
    run: async (page) => await controlSizes(page, 320, 44),
  },
  {
    name: "Pagination: at 375 px Previous, a page number and Next are each at least 44 px",
    pageId: "ui",
    run: async (page) => await controlSizes(page, 375, 44),
  },
  {
    name: "Pagination: at 640 px Previous, a page number and Next are each at least 36 px",
    pageId: "ui",
    run: async (page) => await controlSizes(page, 640, 36),
  },
]
