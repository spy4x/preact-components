import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"

/** How the long label of the guide's `UsageMeter` card lays out. */
interface LabelBox {
  lines: number
  /** The label's text runs wider than its box, as a one-line cut does. */
  cutSideways: boolean
  width: number
}

/** Where a `UsageMeter`'s figure sits against its label and the meter's own box. */
interface FigureBox {
  figure: { left: number; right: number; top: number; bottom: number; lines: number }
  label: { top: number; bottom: number }
  meter: { left: number; right: number }
  /** The figure's text runs wider than its box. */
  cutSideways: boolean
}

/**
 * Measures the figure of the guide card's meter named `label`, at `width` px and in `dir`.
 *
 * @returns The boxes, rounded to a tenth of a pixel, and a line of evidence.
 */
async function measureFigure(
  page: Page,
  width: number,
  dir: "ltr" | "rtl",
  label: string,
): Promise<{ box: FigureBox; evidence: string }> {
  await page.setViewportSize({ width, height: 900 })
  const card = page.locator(`[data-e2e="guide-usage-meter"]`)
  if (dir === "rtl") await card.evaluate((element) => element.setAttribute("dir", "rtl"))
  const meter = card.locator(`[role="meter"]`).filter({
    has: page.locator("span[id]", { hasText: new RegExp(`^${label}$`) }),
  })
  await meter.scrollIntoViewIfNeeded()
  const box = await meter.evaluate((element): FigureBox => {
    const name = element.querySelector("span[id]")
    const figure = name?.nextElementSibling
    if (!name || !(figure instanceof HTMLElement)) throw new Error("the meter has no figure")
    const round = (n: number) => Math.round(n * 10) / 10
    const f = figure.getBoundingClientRect()
    const n = name.getBoundingClientRect()
    const m = element.getBoundingClientRect()
    return {
      figure: {
        left: round(f.left),
        right: round(f.right),
        top: round(f.top),
        bottom: round(f.bottom),
        lines: Math.round(f.height / parseFloat(getComputedStyle(figure).lineHeight)),
      },
      label: { top: round(n.top), bottom: round(n.bottom) },
      meter: { left: round(m.left), right: round(m.right) },
      cutSideways: figure.scrollWidth > figure.clientWidth,
    }
  })
  const evidence = `figure ${box.figure.left}..${box.figure.right} on ${box.figure.lines} ` +
    `line(s), meter ${box.meter.left}..${box.meter.right}`
  return { box, evidence }
}

/**
 * Specs proving a long `UsageMeter` label wraps to two lines on a phone instead of being cut to
 * one, as the house list rule asks of titles, and that the figure stays inside the meter's box: a
 * long one wraps on a phone in either direction, a short one keeps the label's line.
 */
export const specs: readonly Spec[] = [
  ...(["ltr", "rtl"] as const).map((dir): Spec => ({
    name: `UsageMeter: at 360 px, ${dir === "rtl" ? "right-to-left" : "left-to-right"}, a ` +
      `figure wider than the row wraps and ends inside the meter`,
    pageId: "ui",
    run: async (page) => {
      const { box, evidence } = await measureFigure(page, 360, dir, "New car")
      const outside = dir === "rtl"
        ? box.figure.left < box.meter.left - 0.5
        : box.figure.right > box.meter.right + 0.5
      if (outside) throw new Error(`the figure runs past the meter: ${evidence}`)
      if (box.figure.lines < 2) throw new Error(`the figure did not wrap: ${evidence}`)
      if (box.cutSideways) throw new Error(`the figure scrolls sideways: ${evidence}`)
      return evidence
    },
  })),
  ...([360, 390] as const).map((width): Spec => ({
    name: `UsageMeter: at ${width} px, a wrapped figure's last line is no lone word`,
    pageId: "ui",
    run: async (page) => {
      await measureFigure(page, width, "ltr", "New car")
      const meter = page.locator(`[data-e2e="guide-usage-meter"] [role="meter"]`).filter({
        has: page.locator("span[id]", { hasText: /^New car$/ }),
      })
      const widths = await meter.evaluate((element) => {
        const figure = element.querySelector("span[id]")?.nextElementSibling
        if (!figure) throw new Error("the meter has no figure")
        const range = document.createRange()
        range.selectNodeContents(figure)
        const lines = new Map<number, number>()
        for (const rect of range.getClientRects()) {
          const top = Math.round(rect.top)
          lines.set(top, (lines.get(top) ?? 0) + rect.width)
        }
        return [...lines.entries()].sort(([a], [b]) => a - b).map(([, w]) => Math.round(w))
      })
      const evidence = `line widths ${widths.join(", ")} px`
      if (widths.length < 2) throw new Error(`the figure did not wrap: ${evidence}`)
      const last = widths[widths.length - 1]
      if (last < Math.max(...widths) * 0.4) {
        throw new Error(`the last line is far shorter than the others: ${evidence}`)
      }
      return evidence
    },
  })),
  {
    name: "UsageMeter: at 360 px, a short figure sits on the label's line at the meter's end",
    pageId: "ui",
    run: async (page) => {
      const { box, evidence } = await measureFigure(page, 360, "ltr", "Groceries")
      const said = `${evidence}, figure ${box.figure.top}..${box.figure.bottom}, ` +
        `label ${box.label.top}..${box.label.bottom}`
      if (box.figure.top < box.label.top - 0.5 || box.figure.bottom > box.label.bottom + 0.5) {
        throw new Error(`the figure left the label's line: ${said}`)
      }
      if (Math.abs(box.figure.right - box.meter.right) > 0.5) {
        throw new Error(`the figure does not end at the meter's end: ${said}`)
      }
      return said
    },
  },
  {
    name: "UsageMeter: a long label wraps to two lines at 390 px, not cut to one",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 900 })
      const card = page.locator(`[data-e2e="guide-usage-meter"]`)
      await card.scrollIntoViewIfNeeded()
      const label = card.locator(`[role="meter"] span[id]`).filter({
        hasText: "Home improvement, garden supplies and workshop tools",
      })
      const box = await label.evaluate((element): LabelBox => {
        const lineHeight = parseFloat(getComputedStyle(element).lineHeight)
        return {
          lines: Math.round(element.getBoundingClientRect().height / lineHeight),
          cutSideways: element.scrollWidth > element.clientWidth,
          width: Math.round(element.getBoundingClientRect().width),
        }
      })
      const evidence = `${box.lines} lines in ${box.width} px`
      if (box.lines !== 2 || box.cutSideways) {
        throw new Error(`${evidence}${box.cutSideways ? ", cut sideways" : ""}; wanted 2 lines`)
      }
      return evidence
    },
  },
]
