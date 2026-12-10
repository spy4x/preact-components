import type { Locator, Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"

/** The scrolling box of the guide's `ComparisonTable` card: 0 compares four products, 1 two. */
function comparisonScroller(page: Page, index: 0 | 1): Locator {
  return page.locator(`#demo-ComparisonTable [data-e2e="comparison-scroller"]`).nth(index)
}

/**
 * `ComparisonTable` on a 390 px phone (#881): a two-product table fits whole, a wider one shows a
 * shadow at its right edge until it is scrolled to the end, and its held column draws its edge.
 */
function comparisonTablePhoneSpecs(): Spec[] {
  return [
    {
      name: "ComparisonTable: at 390px a two-product table shows both product columns whole, " +
        "with nothing to scroll",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        const box = comparisonScroller(page, 1)
        await box.scrollIntoViewIfNeeded()
        const fit = await box.evaluate((node) => {
          const right = node.getBoundingClientRect().right
          return {
            overflow: node.scrollWidth - node.clientWidth,
            past: [...node.querySelectorAll("thead th")].map((cell) =>
              Math.round(cell.getBoundingClientRect().right - right)
            ),
          }
        })
        if (fit.past.length !== 3) throw new Error(`${fit.past.length} column headers, expected 3`)
        if (fit.overflow > 0 || fit.past.some((past) => past > 0)) {
          throw new Error(
            `the box overflows by ${fit.overflow}px; headers end ${fit.past.join(", ")}px past it`,
          )
        }
        return `headers end ${fit.past.join(", ")}px from the box's right edge`
      },
    },
    ...(["light", "dark"] as const).map((colorScheme): Spec => ({
      name: `ComparisonTable: at 390px a table too wide to fit shows a shadow at its right edge ` +
        `until it is scrolled to the end, ${colorScheme}`,
      pageId: "ui",
      colorScheme,
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        const box = comparisonScroller(page, 0)
        await box.scrollIntoViewIfNeeded()
        // The values are hidden, so the strip shows only what the box paints behind the cells.
        const room = await box.evaluate((node) => {
          for (const value of node.querySelectorAll<HTMLElement>("td > *")) {
            value.style.visibility = "hidden"
          }
          return node.scrollWidth - node.clientWidth
        })
        if (room <= 0) throw new Error("the table fits, so the spec proves nothing")
        const strip = async () => {
          const outer = await box.boundingBox()
          const body = await box.locator("tbody").boundingBox()
          if (outer === null || body === null) throw new Error("the table has no box")
          return page.screenshot({
            animations: "disabled",
            clip: { x: outer.x + outer.width - 8, y: body.y + 4, width: 6, height: 24 },
          })
        }
        const atRest = await strip()
        const short = await box.evaluate((node) => {
          node.scrollLeft = node.scrollWidth
          return node.scrollWidth - node.clientWidth - node.scrollLeft
        })
        if (short > 1) throw new Error(`the box stopped ${short}px before its end`)
        const atEnd = await strip()
        if (atRest.equals(atEnd)) {
          throw new Error("the right edge looks the same with more to the right and at the end")
        }
      },
    })),
    ...(["light", "dark", "ink"] as const).map((palette): Spec => ({
      name: `ComparisonTable: the last product's header paints one colour to its right end, with ` +
        `no band cut out of it, ${palette}`,
      pageId: "ui",
      colorScheme: palette === "light" ? "light" : "dark",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        if (palette === "ink") {
          await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
          await page.locator(`html.dark[data-theme="ink"]`).waitFor({ state: "attached" })
        }
        // The two-product table fits, so no shadow is drawn and the header's ground is all there is.
        const header = comparisonScroller(page, 1).locator("thead th").last()
        await header.scrollIntoViewIfNeeded()
        await header.evaluate((cell) => (cell as HTMLElement).style.color = "transparent")
        const box = await header.boundingBox()
        if (box === null) throw new Error("the last product's header has no box")
        const strip = (x: number) =>
          page.screenshot({
            animations: "disabled",
            clip: { x, y: box.y + box.height / 2 - 4, width: 4, height: 8 },
          })
        const start = await strip(box.x + 2)
        const end = await strip(box.x + box.width - 8)
        if (!start.equals(end)) {
          throw new Error("the header's right end is painted another colour than its start")
        }
      },
    })),
    {
      name: "ComparisonTable: at 390px every cell of the held first column draws its right edge",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        const edges = await comparisonScroller(page, 0).evaluate((node) =>
          [...node.querySelectorAll("tr > th:first-child")].map((cell) => {
            const style = getComputedStyle(cell)
            return `${style.borderRightStyle} ${style.borderRightWidth}`
          })
        )
        if (edges.length < 2 || edges.some((edge) => edge !== "solid 1px")) {
          throw new Error(`right edges: ${edges.join(", ")}`)
        }
      },
    },
  ]
}

/**
 * A row's source link (#1387): Tab reaches it from the scrolling box, it shows the focus ring and
 * is 44 px tall on a phone and 36 px from `sm`, axe passes, and in a right-to-left page it starts
 * its line on the right.
 */
function comparisonTableSourceSpecs(): Spec[] {
  return [
    ...(["light", "dark"] as const).map((colorScheme): Spec => ({
      name: `ComparisonTable, ${colorScheme}: Tab goes from the scrolling box to the first row's ` +
        "source link, which shows a focus ring; every source link is 44px tall at 390px and 36px at 1280px; axe passes",
      pageId: "ui",
      colorScheme,
      run: async (page) => {
        const box = comparisonScroller(page, 0)
        const link = box.getByRole("link", { name: "Product A help page, read 1 October 2026" })
        await box.focus()
        await page.keyboard.press("Tab")
        await link.and(page.locator(":focus")).waitFor()
        const look = await link.evaluate((element) => ({
          ring: getComputedStyle(element).boxShadow,
          underline: getComputedStyle(element).textDecorationLine,
        }))
        // The shortest link of the card, one line of small text, is a full touch target: 44 px on
        // a 390 px phone, 36 px from `sm`.
        const shortest = (): Promise<number> =>
          page.evaluate(() =>
            Math.min(
              ...[...document.querySelectorAll("#demo-ComparisonTable tbody th a")]
                .map((node) => node.getBoundingClientRect().height),
            )
          )
        await page.setViewportSize({ width: 390, height: 900 })
        const phone = await shortest()
        await page.setViewportSize({ width: 1280, height: 900 })
        const wide = await shortest()
        // Tailwind lists transparent shadows even with no ring, so only a coloured one counts.
        const ring = look.ring.split(/,(?![^(]*\))/).map((part) => part.trim())
          .filter((part) => !part.startsWith("rgba(0, 0, 0, 0)") && /0px [1-9]\d*px$/.test(part))
        if (ring.length === 0) {
          throw new Error(`the focused source link shows no focus ring: ${look.ring}`)
        }
        if (!look.underline.includes("underline")) throw new Error("the link is not underlined")
        if (phone < 44) throw new Error(`at 390px a link is ${phone}px tall, under 44`)
        if (wide < 36) throw new Error(`at 1280px a link is ${wide}px tall, under 36`)
        const axe = await axeCleanIn(page, "#demo-ComparisonTable")
        return `ring ${
          ring.join(", ")
        }, shortest link ${phone}px at 390, ${wide}px at 1280, axe ${axe}`
      },
    })),
    {
      name: "ComparisonTable: in a right-to-left page a row's source link starts on the right, " +
        "under its capability",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-ComparisonTable")
        await card.evaluate((element) => element.setAttribute("dir", "rtl"))
        await card.scrollIntoViewIfNeeded()
        // A link that wraps fills its cell and proves nothing, so only the narrower ones count.
        const gaps = await card.evaluate((element) =>
          [...element.querySelectorAll("tbody th:has(a)")].flatMap((cell) => {
            const link = cell.querySelector("a")!.getBoundingClientRect()
            const style = getComputedStyle(cell)
            const box = cell.getBoundingClientRect()
            const right = box.right - parseFloat(style.paddingRight)
            const width = right - box.left - parseFloat(style.paddingLeft)
            return width - link.width > 8 ? [Math.round(right - link.right)] : []
          })
        )
        if (gaps.length === 0) throw new Error("every source link fills its cell: nothing to prove")
        if (gaps.some((gap) => Math.abs(gap) > 1)) {
          throw new Error(`links end ${gaps.join(", ")}px from their cell's right content edge`)
        }
        return `links end ${gaps.join(", ")}px from their cell's right content edge`
      },
    },
  ]
}

/**
 * `ComparisonTable` on a desktop (#891): the phone minimums stay below `sm`, so the capability
 * column keeps its 8rem floor and product headers have none of their own.
 */
const comparisonTableDesktopSpec: Spec = {
  name: "ComparisonTable: at 1280px the capability column keeps 8rem at least and product " +
    "headers set no minimum width",
  pageId: "ui",
  run: async (page) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    const box = comparisonScroller(page, 0)
    await box.scrollIntoViewIfNeeded()
    const mins = await box.evaluate((node) => ({
      capability: [...node.querySelectorAll("tbody th")].map((cell) =>
        getComputedStyle(cell).minWidth
      ),
      products: [...node.querySelectorAll("thead th")].slice(1).map((cell) =>
        getComputedStyle(cell).minWidth
      ),
    }))
    if (mins.capability.length === 0 || mins.products.length === 0) {
      throw new Error("no cells found: nothing to prove")
    }
    const rem = await page.evaluate(() =>
      parseFloat(getComputedStyle(document.documentElement).fontSize)
    )
    if (mins.capability.some((min) => min !== `${8 * rem}px`)) {
      throw new Error(`capability cells' minimum widths: ${mins.capability.join(", ")}`)
    }
    if (mins.products.some((min) => min !== "auto" && min !== "0px")) {
      throw new Error(`product headers' minimum widths: ${mins.products.join(", ")}`)
    }
    return `capability ${mins.capability[0]}, products ${mins.products.join(", ")}`
  },
}

/**
 * `ComparisonTable` with four products on a desktop (#1836): the long product name wraps within
 * 5rem, so the capability column keeps 12rem at least and the table fits its box. With two products
 * the long name stays on one line.
 */
const comparisonTableDenseSpec: Spec = {
  name: "ComparisonTable: at 1280px a four-product table wraps its long product name within " +
    "5rem, keeps 12rem for capabilities and does not scroll; a two-product table keeps its " +
    "long name on one line",
  pageId: "ui",
  run: async (page) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    // How many lines the last product's name takes, the capability column's width and the overflow.
    const measure = (index: 0 | 1) =>
      comparisonScroller(page, index).evaluate((node) => {
        const name = document.createTreeWalker(
          node.querySelector("thead th:last-child")!,
          NodeFilter.SHOW_TEXT,
        ).nextNode()!
        const range = document.createRange()
        range.selectNodeContents(name)
        const tops = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)))
        return {
          name: name.textContent,
          lines: tops.size,
          width: range.getBoundingClientRect().width,
          capability: node.querySelector("tbody th")!.getBoundingClientRect().width,
          overflow: node.scrollWidth - node.clientWidth,
        }
      })
    const rem = await page.evaluate(() =>
      parseFloat(getComputedStyle(document.documentElement).fontSize)
    )
    const four = await measure(0)
    const two = await measure(1)
    const found = `four: "${four.name}" ${four.lines} lines ${four.width}px wide, ` +
      `capability ${four.capability}px, overflow ${four.overflow}px; ` +
      `two: "${two.name}" ${two.lines} lines`
    if (four.lines < 2) throw new Error(`the long name stays on one line: ${found}`)
    if (four.width > 5 * rem) throw new Error(`the long name is wider than 5rem: ${found}`)
    if (four.capability < 12 * rem) throw new Error(`the capability column is narrow: ${found}`)
    if (four.overflow > 0) throw new Error(`the four-product table scrolls: ${found}`)
    if (two.lines !== 1) throw new Error(`the two-product table wraps its name: ${found}`)
    return found
  },
}

export const specs: readonly Spec[] = [
  ...comparisonTablePhoneSpecs(),
  comparisonTableDesktopSpec,
  comparisonTableDenseSpec,
  ...comparisonTableSourceSpecs(),
]
