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

/** The cards on the `ui` page that render a `Pagination`, and the selector for every one of them. */
const CARDS = ["#demo-Pagination", "#demo-DataTable", "#demo-I18nContext"] as const
const EVERY_PAGER = CARDS.map((card) => `${card} nav:has(> ul)`).join(", ")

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
  /** The card's id and the nav's accessible name. */
  name: string
  buttons: Box[]
  nav: { left: number; right: number; width: number }
  /** Sum of the page list's items and the gaps between them, as if on one line. */
  listOneRow: number
  /** Previous, the list and Next side by side with the nav's gaps: the width one row needs. */
  oneRow: number
  pageScroll: number
  pageClient: number
}

/** Lays out the page at `width` px and reads every pager `selector` matches. */
async function measure(page: Page, width: number, selector: string): Promise<Layout[]> {
  await page.setViewportSize({ width, height: 844 })
  for (const card of CARDS) await page.locator(`${card} nav button`).first().waitFor()
  return await page.locator(selector).evaluateAll((elements) =>
    elements.map((element) => {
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
      const ends = buttons.filter((box) => !box.isPage)
      const navGap = parseFloat(getComputedStyle(element).columnGap) || 0
      const oneRow = listOneRow + ends.reduce((sum, box) => sum + box.width + navGap, 0)
      const r = element.getBoundingClientRect()
      const root = document.documentElement
      return {
        name: `${element.closest("[id^='demo-']")?.id} ${element.getAttribute("aria-label")}`,
        buttons,
        nav: { left: r.left, right: r.right, width: r.width },
        listOneRow: Math.round(listOneRow),
        oneRow: Math.round(oneRow),
        pageScroll: root.scrollWidth,
        pageClient: root.clientWidth,
      }
    })
  )
}

/** Distinct tops of `boxes`: one value means one row. */
function tops(boxes: Box[]): number[] {
  return [...new Set(boxes.map((box) => box.top))]
}

/**
 * How a pager's buttons sit: `"one"` row; `"two"`, every page number above Previous and Next,
 * which share a row; or `"uneven"`, anything else, such as numbers wrapped between the ends.
 */
function rowsOf(fit: Layout): "one" | "two" | "uneven" {
  if (tops(fit.buttons).length === 1) return "one"
  const pages = fit.buttons.filter((box) => box.isPage)
  const ends = fit.buttons.filter((box) => !box.isPage)
  const endsTop = tops(ends)
  if (endsTop.length === 1 && Math.max(...tops(pages)) < endsTop[0]) return "two"
  return "uneven"
}

/** Labels that reach past their button, named. */
function spills(fit: Layout): string[] {
  return fit.buttons
    .filter((box) => box.scrollWidth > box.clientWidth || box.spill > 0)
    .map((box) => `${box.name} text spills`)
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
  rows: "phone" | "any",
): Promise<string> {
  const evidence: string[] = []
  for (const { label, numbersOnOneRowAt375 } of PAGERS) {
    const [fit] = await measure(page, width, `#demo-Pagination nav[aria-label="${label}"]`)
    if (fit === undefined) throw new Error(`${label} at ${width} px: no such pager`)
    const problems: string[] = [...spills(fit)]
    for (const name of ["Previous page", "Page 1", "Next page"]) {
      const box = fit.buttons.find((button) => button.name === name)
      if (box === undefined || box.width < min || box.height < min) problems.push(`${name} small`)
    }
    if (fit.nav.left < 0 || fit.nav.right > fit.pageClient) problems.push("nav past viewport")
    if (fit.pageScroll > fit.pageClient) problems.push("page scrolls sideways")
    const pages = fit.buttons.filter((box) => box.isPage)
    if (rows === "phone") {
      if (numbersOnOneRowAt375 && tops(pages).length !== 1) {
        problems.push(`page numbers on ${tops(pages).length} rows`)
      }
      if (rowsOf(fit) !== "two") problems.push("Previous and Next not on one row below the numbers")
    }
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

/** Every pager on the page at `width`, each one `rows` and its labels inside their buttons. */
async function everyPagerEven(page: Page, width: number): Promise<string> {
  const fits = await measure(page, width, EVERY_PAGER)
  if (fits.length < CARDS.length) throw new Error(`${width} px: ${fits.length} pagers found`)
  const evidence: string[] = []
  for (const fit of fits) {
    const problems = spills(fit)
    if (rowsOf(fit) === "uneven") problems.push("buttons neither one row nor numbers above ends")
    if (problems.length > 0) {
      throw new Error(`${fit.name} at ${width} px: ${problems.join(", ")}: ${JSON.stringify(fit)}`)
    }
    evidence.push(
      `${fit.name}: ${rowsOf(fit)} row(s), nav ${Math.round(fit.nav.width)} px, ` +
        `one row needs ${fit.oneRow} px`,
    )
  }
  return `${width} px: ${evidence.join("; ")}`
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
    name: "Pagination: at 640 px no pager label spills and each control is at least 36 px",
    pageId: "ui",
    run: async (page) => await pagerLayout(page, 640, 36, "any"),
  },
  {
    name: "Pagination: every pager is one row or numbers above Previous and Next, 320 to 1280 px",
    pageId: "ui",
    run: async (page) => {
      const evidence: string[] = []
      for (const width of [320, 375, 640, 1280]) evidence.push(await everyPagerEven(page, width))
      return evidence.join(" | ")
    },
  },
  {
    name: "Pagination: at 1280 px the pager follows its column, not the window",
    pageId: "ui",
    run: async (page) => {
      const fits = await measure(page, 1280, EVERY_PAGER)
      const german = fits.find((fit) => fit.name.startsWith("demo-I18nContext"))
      const five = fits.find((fit) => fit.name === "demo-Pagination Five pages")
      if (german === undefined || five === undefined) throw new Error("a pager is missing")
      const problems: string[] = []
      if (rowsOf(german) !== "two") problems.push(`German pager is ${rowsOf(german)}, not two rows`)
      if (rowsOf(five) !== "one") problems.push(`five-page pager is ${rowsOf(five)}, not one row`)
      if (problems.length > 0) {
        throw new Error(`${problems.join(", ")}: ${JSON.stringify([german, five])}`)
      }
      return `${german.name}: nav ${Math.round(german.nav.width)} px, needs ${german.oneRow}; ` +
        `${five.name}: nav ${Math.round(five.nav.width)} px, needs ${five.oneRow}`
    },
  },
]
