import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"

/**
 * The guide's two pagers with controls, and whether their page numbers fit one row at 375 px.
 *
 * "Twenty-four pages" opens on page 12, nine items (`1 … 10 11 12 13 14 … 24`) that need 381 px on
 * one line; the card's content is 294 px wide at 375 px, so its numbers take two rows there.
 */
const PAGERS = [
  { label: "Five pages", numbersOnOneRowAt375: true },
  { label: "Twenty-four pages", numbersOnOneRowAt375: false },
] as const

/** One button of a pager as the browser laid it out. */
interface Box {
  name: string
  /** A page number, as opposed to Previous or Next. */
  isPage: boolean
  top: number
  width: number
  height: number
  scrollWidth: number
  clientWidth: number
  /** Px the label's own box reaches past the button's left or right edge; 0 when it fits. */
  spill: number
}

/** A pager's buttons, its own box and the widths around it, read in one round trip. */
interface Layout {
  buttons: Box[]
  nav: { left: number; right: number; width: number }
  /** Sum of the page list's items and the gaps between them, as if on one line. */
  listOneRow: number
  pageScroll: number
  pageClient: number
}

/** Lays out `label`'s pager at `width` px and reads every box the assertions below need. */
async function measure(page: Page, width: number, label: string): Promise<Layout> {
  await page.setViewportSize({ width, height: 844 })
  const nav = page.locator(`#demo-Pagination nav[aria-label="${label}"]`)
  await nav.getByRole("button", { name: "Page 1", exact: true }).waitFor()
  return await nav.evaluate((element) => {
    const buttons = [...element.querySelectorAll("button")].map((button) => {
      const r = button.getBoundingClientRect()
      // `scrollWidth` alone missed a squeezed button: a 67 px Previous whose label needs 81 px
      // reported 65 for both. The label's own box against the button's edges does not.
      const range = document.createRange()
      range.selectNodeContents(button)
      const text = range.getBoundingClientRect()
      return {
        name: button.getAttribute("aria-label") ?? button.textContent ?? "",
        isPage: button.closest("ul") !== null,
        top: Math.round(r.top),
        width: r.width,
        height: r.height,
        scrollWidth: button.scrollWidth,
        clientWidth: button.clientWidth,
        spill: Math.max(0, Math.round(r.left - text.left), Math.round(text.right - r.right)),
      }
    })
    const list = element.querySelector("ul")
    const items = list === null ? [] : [...list.children]
    const gap = list === null ? 0 : parseFloat(getComputedStyle(list).columnGap) || 0
    const listOneRow = items.reduce((sum, item) => sum + item.getBoundingClientRect().width, 0) +
      gap * Math.max(0, items.length - 1)
    const r = element.getBoundingClientRect()
    const root = document.documentElement
    return {
      buttons,
      nav: { left: r.left, right: r.right, width: r.width },
      listOneRow: Math.round(listOneRow),
      pageScroll: root.scrollWidth,
      pageClient: root.clientWidth,
    }
  })
}

/** Distinct tops of `boxes`: one value means one row. */
function tops(boxes: Box[]): number[] {
  return [...new Set(boxes.map((box) => box.top))]
}

/**
 * Checks both pagers at `width`: Previous, page 1 and Next are at least `min` px either way, no
 * label spills out of its button, neither the nav nor the page reaches past the viewport, and the
 * rows are as `rows` says. `"phone"`: Previous and Next share one row under every page number, and
 * a pager that fits keeps its numbers on one row. Returns the measurements as evidence.
 */
async function pagerLayout(
  page: Page,
  width: number,
  min: number,
  rows: "phone" | "one" | "any",
): Promise<string> {
  const evidence: string[] = []
  for (const { label, numbersOnOneRowAt375 } of PAGERS) {
    const fit = await measure(page, width, label)
    const problems: string[] = []
    for (const name of ["Previous page", "Page 1", "Next page"]) {
      const box = fit.buttons.find((button) => button.name === name)
      if (box === undefined || box.width < min || box.height < min) problems.push(`${name} small`)
    }
    for (const box of fit.buttons) {
      if (box.scrollWidth > box.clientWidth || box.spill > 0) {
        problems.push(`${box.name} text spills`)
      }
    }
    if (fit.nav.left < 0 || fit.nav.right > fit.pageClient) problems.push("nav past viewport")
    if (fit.pageScroll > fit.pageClient) problems.push("page scrolls sideways")
    const pages = fit.buttons.filter((box) => box.isPage)
    const ends = fit.buttons.filter((box) => !box.isPage)
    if (rows === "phone") {
      if (numbersOnOneRowAt375 && tops(pages).length !== 1) {
        problems.push(`page numbers on ${tops(pages).length} rows`)
      }
      if (tops(ends).length !== 1) problems.push("Previous and Next on different rows")
      if ((ends[0]?.top ?? 0) <= Math.max(...tops(pages))) {
        problems.push("Previous and Next not below the numbers")
      }
    }
    if (rows === "one" && tops(fit.buttons).length !== 1) problems.push("buttons on several rows")
    if (problems.length > 0) {
      throw new Error(`${label} at ${width} px: ${problems.join(", ")}: ${JSON.stringify(fit)}`)
    }
    const sizes = fit.buttons
      .filter((box) => ["Previous page", "Page 1", "Next page"].includes(box.name))
      .map((box) => `${box.name} ${Math.round(box.width)}×${Math.round(box.height)}`)
    evidence.push(
      `${label}: ${sizes.join(", ")}; nav ${Math.round(fit.nav.width)} px, ` +
        `list ${fit.listOneRow} px on one line, ${tops(fit.buttons).length} button rows`,
    )
  }
  return evidence.join("; ")
}

export const specs: readonly Spec[] = [
  {
    name: "Pagination: at 320 px no pager label spills or scrolls sideways, each control 44 px",
    pageId: "ui",
    run: async (page) => await pagerLayout(page, 320, 44, "any"),
  },
  {
    name: "Pagination: at 375 px page numbers come first, Previous and Next share the row below",
    pageId: "ui",
    run: async (page) => await pagerLayout(page, 375, 44, "phone"),
  },
  {
    name: "Pagination: at 640 px each pager is one row and each control at least 36 px",
    pageId: "ui",
    run: async (page) => await pagerLayout(page, 640, 36, "one"),
  },
]
