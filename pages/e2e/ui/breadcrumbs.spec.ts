import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"

/** Each step of the `Breadcrumbs` card: its box and the vertical centre of its parts. */
function measureSteps(page: Page) {
  return page.locator("#demo-Breadcrumbs li").evaluateAll((items) =>
    items.map((item) => {
      const centre = (node: Element | null) => {
        const box = node?.getBoundingClientRect()
        return box ? box.top + box.height / 2 : NaN
      }
      const link = item.querySelector("a")?.getBoundingClientRect()
      return {
        top: item.getBoundingClientRect().top,
        bottom: item.getBoundingClientRect().bottom,
        link: link ? { height: link.height, centre: link.top + link.height / 2 } : undefined,
        chevron: item.querySelector("svg") ? centre(item.querySelector("svg")) : undefined,
        current: item.querySelector("span") ? centre(item.querySelector("span")) : undefined,
      }
    })
  )
}

/** Throws when a chevron or the current page's name is off the line its links sit on. */
function assertOneLine(steps: Awaited<ReturnType<typeof measureSteps>>, where: string) {
  const line = steps[0]?.link?.centre ?? NaN
  for (const [index, step] of steps.entries()) {
    for (const centre of [step.link?.centre, step.chevron, step.current]) {
      if (centre !== undefined && !(Math.abs(centre - line) <= 1)) {
        throw new Error(
          `${where}: step ${index + 1} is centred at y ${centre}, the trail at ${line}`,
        )
      }
    }
  }
}

/** `Breadcrumbs`: its links are touch targets on a phone and stay text-sized from `sm`. */
export const specs: readonly Spec[] = [
  {
    name: "Breadcrumbs at 390 and 360 px: every link is at least 44 px tall, and the chevrons " +
      "and the current page's name stay centred on the links' line",
    pageId: "ui",
    run: async (page) => {
      const heights: number[] = []
      for (const width of [390, 360]) {
        await page.setViewportSize({ width, height: 844 })
        await page.locator("#demo-Breadcrumbs nav").waitFor()
        const steps = await measureSteps(page)
        const links = steps.flatMap((step) => step.link ? [step.link.height] : [])
        if (links.length !== 2) throw new Error(`${width} px: ${links.length} links, not 2`)
        const short = links.find((height) => height < 44)
        if (short !== undefined) throw new Error(`${width} px: a link is ${short} px tall`)
        assertOneLine(steps, `${width} px`)
        heights.push(...links)
      }
      return `link heights ${heights.join(", ")} px`
    },
  },
  {
    name: "Breadcrumbs at 390 px in a column too narrow for the trail: it wraps into rows that " +
      "do not overlap, every step and link 44 px tall, so the rows are evenly spaced",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const nav = page.locator("#demo-Breadcrumbs nav")
      await nav.evaluate((node) => (node as HTMLElement).style.width = "6rem")
      const steps = await measureSteps(page)
      const rows = new Set(steps.map((step) => Math.round(step.top))).size
      if (rows < 2) throw new Error(`the trail did not wrap: ${rows} row`)
      for (const [index, step] of steps.entries()) {
        const next = steps[index + 1]
        if (next && next.top > step.top + 1 && next.top < step.bottom) {
          throw new Error(`step ${index + 2} starts at y ${next.top}, inside the row above`)
        }
        if (step.bottom - step.top < 44) {
          throw new Error(`step ${index + 1}'s row is ${step.bottom - step.top} px tall`)
        }
        if (step.link && step.link.height < 44) {
          throw new Error(`step ${index + 1}'s link is ${step.link.height} px tall`)
        }
      }
      return `${rows} rows`
    },
  },
  {
    name: "Breadcrumbs from sm: the links keep the text's height, the trail one line",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1024, height: 800 })
      await page.locator("#demo-Breadcrumbs nav").waitFor()
      const steps = await measureSteps(page)
      const tall = steps.find((step) => step.link && step.link.height >= 44)
      if (tall) throw new Error(`a link is ${tall.link?.height} px tall from sm`)
      assertOneLine(steps, "1024 px")
      return `link heights ${steps.flatMap((step) => step.link?.height ?? []).join(", ")} px`
    },
  },
]
