/** Playwright specs for `charts/` components, on the guide's charts page. */
import type { Page } from "playwright-core"
import { axeCleanIn } from "./axe-clean.ts"
import type { Spec } from "./runner.ts"
import { scrollRegionSpec } from "./scroll-region.ts"

/** The left and right edge of one X label, in pixels, with its text. */
interface LabelBox {
  text: string
  left: number
  right: number
}

/**
 * A 30-day `LineChart` drawn `width` pixels wide shows its first and its last date, and no two of
 * its X labels touch.
 */
function labelsApartSpec(width: number): Spec {
  return {
    name: `LineChart: at ${width} px a 30-day chart's date labels do not overlap, and the first ` +
      "and the last are shown",
    pageId: "charts",
    run: async (page) => {
      const frame = page.locator(`#demo-LineChart [data-e2e="chart-30-days"]`)
      await frame.evaluate((element, px) => {
        ;(element as HTMLElement).style.width = `${px}px`
      }, width)
      // The plot and the label row both sit in an `inset-x-3` box; the label row is the last one.
      const row = frame.locator(`[data-chart="line"] .inset-x-3`).last()
      // The chart measures its axis after a resize and picks its labels again; wait for that pass.
      await page.evaluate(() =>
        new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      )
      const boxes = await row.evaluate((element): LabelBox[] =>
        [...element.querySelectorAll("span")].map((span) => {
          const box = span.getBoundingClientRect()
          return { text: span.textContent ?? "", left: box.left, right: box.right }
        })
      )
      if (boxes.length < 2) throw new Error(`only ${boxes.length} label drawn`)
      for (let index = 1; index < boxes.length; index++) {
        if (boxes[index].left < boxes[index - 1].right) {
          throw new Error(
            `"${boxes[index - 1].text}" ends at ${boxes[index - 1].right}px and ` +
              `"${boxes[index].text}" starts at ${boxes[index].left}px`,
          )
        }
      }
      const shown = boxes.map((box) => box.text)
      if (shown[0] !== "Oct 1" || shown.at(-1) !== "Oct 30") {
        throw new Error(`the labels run from "${shown[0]}" to "${shown.at(-1)}"`)
      }
      return shown.join(", ")
    },
  }
}

/**
 * #855: in `card`'s first chart, focusing `plot` shows the first item, ArrowDown moves to the same
 * next item ArrowRight does, and ArrowUp comes back.
 */
function arrowDownSpec(component: string, plot: string): Spec {
  return {
    name: `${component}: ArrowDown moves to the next item, as ArrowRight does, and ArrowUp back`,
    pageId: "charts",
    run: async (page) => {
      const card = page.locator(`#demo-${component}`)
      const target = card.locator(plot).first()
      const heading = card.locator("[data-chart-tooltip]").first().locator("strong")
      const read = async () => (await heading.textContent())?.trim() ?? ""
      const exactly = (text: string) =>
        new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`)
      await target.and(page.locator("[tabindex]")).waitFor()
      await target.focus()
      await heading.waitFor()
      const first = await read()
      await target.press("ArrowDown")
      await heading.filter({ hasNotText: exactly(first) }).waitFor()
      const down = await read()
      await target.press("ArrowUp")
      await heading.filter({ hasText: exactly(first) }).waitFor()
      await target.press("ArrowRight")
      await heading.filter({ hasNotText: exactly(first) }).waitFor()
      const right = await read()
      if (down !== right) throw new Error(`ArrowDown went to "${down}", ArrowRight to "${right}"`)
      return `${first} → ArrowDown ${down} → ArrowUp ${first} → ArrowRight ${right}`
    },
  }
}

/**
 * The hidden data table of a 30-day `LineChart` takes no room: on a 390 px page the chart's box
 * holds nothing that scrolls below it, and the page does not scroll sideways.
 */
function hiddenTableSpec(): Spec {
  return {
    name: "LineChart: at 390 px the hidden data table adds no scroll height and no sideways scroll",
    pageId: "charts",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const chart = page.locator(`#demo-LineChart [data-e2e="chart-30-days"] [data-chart="line"]`)
      await chart.locator("[data-chart-table] tr").nth(30).waitFor({ state: "attached" })
      const sizes = await chart.evaluate((element) => {
        const table = element.querySelector("[data-chart-table]") as HTMLElement
        return {
          overflow: element.scrollHeight - element.clientHeight,
          table: table.getBoundingClientRect().height,
          sideways: document.documentElement.scrollWidth - globalThis.innerWidth,
        }
      })
      if (sizes.overflow > 1) throw new Error(`the chart scrolls ${sizes.overflow} px below itself`)
      if (sizes.table > 1) throw new Error(`the hidden table is ${sizes.table} px tall`)
      if (sizes.sideways > 0) throw new Error(`the page scrolls ${sizes.sideways} px sideways`)
      return `table ${sizes.table} px tall, no overflow`
    },
  }
}

/** `RankedBars` and `Kpi`'s change line, both drawn for spy4x/seed#485. */
function statsPieceSpecs(): Spec[] {
  const axeSpec = (colorScheme: "light" | "dark"): Spec => ({
    name: "RankedBars and Kpi's change line: axe finds no violation at 390 and 1440 px " +
      `in the ${colorScheme} palette`,
    pageId: "charts",
    colorScheme,
    run: async (page) => {
      const said: string[] = []
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 })
        for (const selector of [`[data-e2e="bars-ranked"]`, `[data-e2e="kpi-change"]`]) {
          await page.locator(selector).scrollIntoViewIfNeeded()
          said.push(`${width} px ${selector}: ${await axeCleanIn(page, selector)}`)
        }
      }
      return said.join("; ")
    },
  })

  /** spy4x/preact-components#1082: the inset ring sat on the label's first letter. */
  const ringClearanceSpec = (colorScheme: "light" | "dark"): Spec => ({
    name: "RankedBars: a focused row's ring clears its label and its last number by 2 px, " +
      `and the row keeps its box, at 390 and 1440 px in the ${colorScheme} palette`,
    pageId: "charts",
    colorScheme,
    run: async (page) => {
      const said: string[] = []
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 })
        const ranked = page.locator(`[data-e2e="bars-ranked"]`)
        await ranked.scrollIntoViewIfNeeded()
        for (const label of ["Zalo group A", "Linen shirt, sand"]) {
          const row = ranked.getByRole("row").filter({ hasText: label })
          // The row's box on the page, not the viewport: focus may scroll it into view.
          const box = () =>
            row.evaluate((tr) => {
              const { left, top, width, height } = tr.getBoundingClientRect()
              return [left + scrollX, top + scrollY, width, height].join(" ")
            })
          const before = await box()
          await row.locator("a, button").first().focus()
          const after = await box()
          const where = `${width} px ${label}`
          if (before !== after) {
            throw new Error(`${where}: focus moved the row ${before} → ${after}`)
          }
          const read = await row.evaluate((tr: HTMLTableRowElement) => {
            const edges = (node: Node) => {
              const range = document.createRange()
              range.selectNodeContents(node)
              return range.getBoundingClientRect()
            }
            const shown = [...tr.cells].filter((cell) => cell.getClientRects().length > 0)
            const { left, right } = tr.getBoundingClientRect()
            return {
              left,
              right,
              // The label cell's content: the photo, else the label's own text.
              start: edges(tr.cells[0].firstElementChild!).left,
              end: edges(shown.at(-1)!).right,
              focused: tr.querySelector(":focus-visible") !== null,
            }
          })
          if (!read.focused) throw new Error(`${where}: the row's control is not focus-visible`)
          // The ring is `ring-2`, drawn inside the row's edges.
          const startGap = read.start - read.left - 2
          const endGap = read.right - 2 - read.end
          if (startGap < 2) throw new Error(`${where}: the label is ${startGap} px from the ring`)
          if (endGap < 2) throw new Error(`${where}: the last number is ${endGap} px from the ring`)
          said.push(`${where}: ${startGap} px / ${endGap} px`)
        }
      }
      return said.join("; ")
    },
  })

  return [
    ringClearanceSpec("light"),
    ringClearanceSpec("dark"),
    {
      name: "RankedBars: a row's button sets the filter by Enter and by a click anywhere " +
        "on its row, and its focus ring is drawn",
      pageId: "charts",
      run: async (page) => {
        await page.setViewportSize({ width: 1440, height: 900 })
        const ranked = page.locator(`[data-e2e="bars-ranked"]`)
        const filter = ranked.locator(`[data-e2e="bars-ranked-filter"]`)
        const shows = (name: string) =>
          filter.getByText(`Chart shows: ${name}`, { exact: true }).waitFor()
        await ranked.scrollIntoViewIfNeeded()
        const zalo = ranked.getByRole("button", { name: "Zalo group A", exact: true })
        await zalo.focus()
        await page.keyboard.press("Enter")
        await shows("Zalo group A")
        // Tailwind always sets a shadow list; the ring is the one shadow with a colour and a spread.
        const ring = await zalo.evaluate((button) =>
          getComputedStyle(button, "::after").boxShadow.split(/,(?![^(]*\))/)
            .map((shadow) => shadow.trim())
            .find((shadow) => !shadow.startsWith("rgba(0, 0, 0, 0)") && /\b[1-9]\d*px/.test(shadow))
        )
        if (!ring) throw new Error("the focused row draws no ring")
        // The last cell of Instagram's row, "2.2%", is outside the button but inside its hit area.
        // A real pointer press at the cell's centre: Playwright's own click would refuse a cell
        // whose point the row's button takes, which is the behaviour proven here.
        const row = ranked.getByRole("row").filter({ hasText: "Instagram" })
        const box = await row.getByRole("cell").last().boundingBox()
        if (!box) throw new Error("Instagram's last cell has no box")
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
        await shows("Instagram")
        return `ring ${ring}`
      },
    },
    {
      name: "RankedBars: at 390 px each row shows its extra numbers as a muted second " +
        "line, and the page does not scroll sideways",
      pageId: "charts",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        const ranked = page.locator(`[data-e2e="bars-ranked"]`)
        await ranked.scrollIntoViewIfNeeded()
        const row = ranked.getByRole("row").filter({ hasText: "Zalo group A" })
        await row.getByText("Order clicks 24 · Order rate 5.0%", { exact: true }).waitFor()
        const hidden = await row.getByRole("cell").count()
        if (hidden !== 1) throw new Error(`${hidden} number cells show at 390 px, expected 1`)
        const sideways = await page.evaluate(() =>
          document.documentElement.scrollWidth - globalThis.innerWidth
        )
        if (sideways > 0) throw new Error(`the page scrolls ${sideways} px sideways`)
        return "two lines, one number cell"
      },
    },
    {
      name: "RankedBars: an item's 40 px photo leads its row and its note follows the extra " +
        "numbers on one muted line, at 390 and 1440 px without sideways scroll",
      pageId: "charts",
      run: async (page) => {
        const said: string[] = []
        const widths: [number, string][] = [[390, "Views 210 · mostly Zalo A"], [
          1440,
          "mostly Zalo A",
        ]]
        for (const [width, line] of widths) {
          await page.setViewportSize({ width, height: 900 })
          const ranked = page.locator(`[data-e2e="bars-ranked"]`)
          await ranked.scrollIntoViewIfNeeded()
          const row = ranked.getByRole("row").filter({ hasText: "Linen shirt, sand" })
          await row.waitFor()
          const read = await row.evaluate((tr) => {
            const image = tr.querySelector("img")!.getBoundingClientRect()
            const link = tr.querySelector("a")!
            // The muted line follows the label's own; innerText leaves out what CSS hides.
            const muted = link.parentElement!.nextElementSibling as HTMLElement
            return {
              image: [image.width, image.height],
              before: image.right <= link.getBoundingClientRect().left,
              line: muted.innerText,
              sideways: document.documentElement.scrollWidth - globalThis.innerWidth,
            }
          })
          const found =
            `${width} px: photo ${read.image.join("×")}, before label ${read.before}, ` +
            `line "${read.line}", sideways ${read.sideways}`
          if (
            read.image[0] !== 40 || read.image[1] !== 40 || !read.before ||
            read.line !== line || read.sideways > 0
          ) throw new Error(found)
          said.push(found)
        }
        return said.join("; ")
      },
    },
    axeSpec("light"),
    axeSpec("dark"),
  ]
}

/** The guide's dependency graph of a website launch. */
const GRAPH = `[data-e2e="dependency-graph"]`

/**
 * The graph's specs: Tab order by column, the chain highlight by focus and by hover with no script
 * of its own, sideways scroll inside the frame at 390 px, and axe in both palettes.
 */
function dependencyGraphSpecs(): Spec[] {
  /** Waits until each box, found by the start of its `title`, has the given opacity. */
  const opacities = (page: Page, wanted: Record<string, string>) =>
    page.waitForFunction(({ graph, wanted }) => {
      const nodes = [...document.querySelectorAll(`${graph} [data-node]`)]
      return Object.entries(wanted).every(([title, opacity]) => {
        const node = nodes.find((node) =>
          node.querySelector("[title]")?.getAttribute("title")?.startsWith(title)
        )
        return node !== undefined && getComputedStyle(node).opacity === opacity
      })
    }, { graph: GRAPH, wanted })

  const axeSpec = (colorScheme: "light" | "dark"): Spec => ({
    name:
      `DependencyGraph: axe finds no violation at 390 and 1440 px in the ${colorScheme} palette`,
    pageId: "charts",
    colorScheme,
    run: async (page) => {
      const said: string[] = []
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 })
        await page.locator(GRAPH).scrollIntoViewIfNeeded()
        said.push(`${width} px: ${await axeCleanIn(page, GRAPH)}`)
      }
      return said.join("; ")
    },
  })

  return [
    {
      name: "DependencyGraph: Tab moves from the frame through the links column by column",
      pageId: "charts",
      run: async (page) => {
        await page.setViewportSize({ width: 1440, height: 900 })
        await page.locator(GRAPH).getByRole("group", { name: "Website launch" }).focus()
        const order: string[] = []
        for (let step = 0; step < 5; step++) {
          await page.keyboard.press("Tab")
          order.push(
            await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? ""),
          )
        }
        const expected = [
          "Write the brief, Done",
          "Design the pages, 2 of 5 pages",
          "Write the copy, Late",
          "Build the site, Holds back 2, Everything after it waits on this step",
          "Launch, #4",
        ]
        if (order.join(" | ") !== expected.join(" | ")) throw new Error(order.join(" | "))
        return order.map((name) => name.split(",")[0]).join(" → ")
      },
    },
    {
      name: "DependencyGraph: focusing a link keeps its chain and dims an unrelated box, with CSS",
      pageId: "charts",
      run: async (page) => {
        await page.setViewportSize({ width: 1440, height: 900 })
        const copy = page.locator(GRAPH).getByRole("link", { name: "Write the copy, Late" })
        // From the link before it, so the focus is a keyboard one and `:focus-visible` holds.
        await page.locator(GRAPH).getByRole("link", { name: "Design the pages, 2 of 5 pages" })
          .focus()
        await page.keyboard.press("Tab")
        await copy.and(page.locator(":focus")).waitFor()
        await opacities(page, {
          "Write the copy": "1",
          "Write the brief": "1",
          "Build the site": "1",
          "Announce it": "1",
          "Design the pages": "0.2",
        })
        const ring = await copy.locator("[title]").evaluate((box) =>
          getComputedStyle(box).boxShadow
        )
        if (ring === "none") throw new Error("the focused box draws no ring")
        return "chain kept, Design the pages dimmed, ring drawn"
      },
    },
    {
      name: "DependencyGraph: hovering a box without a link keeps its chain and dims the rest",
      pageId: "charts",
      run: async (page) => {
        await page.setViewportSize({ width: 1440, height: 900 })
        await page.locator(`${GRAPH} g[data-node]:has([title^="Legal review"])`).hover()
        await opacities(page, {
          "Legal review": "1",
          "Write the copy": "1",
          "Launch": "1",
          "Build the site": "0.2",
          "Design the pages": "0.2",
        })
        return "chain kept, Build the site and Design the pages dimmed"
      },
    },
    {
      name: "DependencyGraph: at 390 px the frame scrolls sideways and the page does not",
      pageId: "charts",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        const frame = page.locator(`${GRAPH} [data-graph]`)
        await frame.scrollIntoViewIfNeeded()
        // The guide's card clips what overflows it, so the page alone would stay put even with no
        // scrolling frame: the frame must also move when it is scrolled.
        const read = await frame.evaluate((node) => {
          node.scrollLeft = node.scrollWidth
          return {
            room: node.scrollWidth - node.clientWidth,
            moved: node.scrollLeft,
            sideways: document.documentElement.scrollWidth - globalThis.innerWidth,
          }
        })
        if (read.room <= 0 || read.moved <= 0 || read.sideways > 0) {
          throw new Error(
            `frame room ${read.room} px, scrolled ${read.moved} px, page sideways ${read.sideways} px`,
          )
        }
        return `frame scrolled ${read.moved} of ${read.room} px, page 0 px`
      },
    },
    {
      name: "DependencyGraph: each Tab stop shows the whole focused box inside the frame",
      pageId: "charts",
      run: async (page) => {
        const said: string[] = []
        for (const width of [390, 1440]) {
          await page.setViewportSize({ width, height: 900 })
          const frame = page.locator(`${GRAPH} [data-graph]`)
          await frame.evaluate((node) => node.scrollLeft = 0)
          await frame.focus()
          const links = await page.locator(`${GRAPH} a[data-node]`).count()
          if (links === 0) throw new Error("the graph has no link to tab to")
          for (let step = 0; step < links; step++) {
            await page.keyboard.press("Tab")
            // A smooth scroll may still be moving: wait for the box to settle inside the frame.
            const settled = await page.waitForFunction(
              () => {
                const link = document.activeElement
                const frame = link?.closest("[data-graph]")?.getBoundingClientRect()
                const box = link?.querySelector("[title]")?.getBoundingClientRect()
                return frame !== undefined && box !== undefined &&
                  box.left >= frame.left - 0.5 && box.right <= frame.right + 0.5 &&
                  box.top >= frame.top - 0.5 && box.bottom <= frame.bottom + 0.5
              },
              undefined,
              { timeout: 2000 },
            ).then(() => true, () => false)
            if (!settled) {
              const miss = await page.evaluate(() => {
                const link = document.activeElement
                const frame = link?.closest("[data-graph]")?.getBoundingClientRect()
                const box = link?.querySelector("[title]")?.getBoundingClientRect()
                const name = link?.getAttribute("aria-label")?.split(",")[0]
                return `${name}: box ${box?.left}–${box?.right} px, frame ${frame?.left}–${frame?.right} px`
              })
              throw new Error(`${width} px, ${miss}`)
            }
          }
          said.push(`${width} px: ${links} boxes in view`)
        }
        return said.join("; ")
      },
    },
    scrollRegionSpec({
      what: "DependencyGraph",
      pageId: "charts",
      selector: `${GRAPH} [data-graph]`,
      name: "Website launch",
      key: "ArrowRight",
      width: 390,
    }),
    axeSpec("light"),
    axeSpec("dark"),
  ]
}

/**
 * #982: a `Bars` row label long enough to wrap starts each line at the label column's start edge,
 * like a short label, left to right and right to left. The guide's labels are short, so the spec
 * writes a long one into the "Spending by month" chart's first row. Its long first word sets the
 * column's width and its short last word wraps alone, so a centred label starts that line late.
 */
function wrappedLabelSpecs(): Spec[] {
  return (["ltr", "rtl"] as const).map((dir): Spec => ({
    name: `Bars at 390 px, ${dir}: a wrapped row label starts each line at the start edge`,
    pageId: "charts",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const label = page.locator("#demo-Bars th[scope=row]").filter({ hasText: "January" })
      await label.scrollIntoViewIfNeeded()
      const seen = await label.evaluate((th, dir) => {
        th.closest("table")?.setAttribute("dir", dir)
        th.textContent = "Experimentation run"
        const style = getComputedStyle(th)
        const box = th.getBoundingClientRect()
        const range = document.createRange()
        range.selectNodeContents(th)
        const lines = [...range.getClientRects()]
        const start = dir === "ltr"
          ? box.left + parseFloat(style.paddingLeft)
          : box.right - parseFloat(style.paddingRight)
        return {
          textAlign: style.textAlign,
          lines: lines.length,
          offsets: lines.map((line) =>
            Math.round(Math.abs((dir === "ltr" ? line.left : line.right) - start))
          ),
        }
      }, dir)
      if (seen.lines < 2) throw new Error(`the label did not wrap: ${seen.lines} line`)
      if (seen.textAlign !== "start" || seen.offsets.some((offset) => offset > 1)) {
        throw new Error(
          `text-align is ${seen.textAlign}; the lines start ${seen.offsets.join(", ")} px from ` +
            "the start edge",
        )
      }
      return `${seen.lines} lines, text-align ${seen.textAlign}, each at the start edge`
    },
  }))
}

export const specs: readonly Spec[] = [
  ...wrappedLabelSpecs(),
  labelsApartSpec(320),
  labelsApartSpec(1280),
  arrowDownSpec("LineChart", "[data-chart-plot]"),
  arrowDownSpec("DonutChart", "[data-chart-ring]"),
  hiddenTableSpec(),
  ...statsPieceSpecs(),
  ...dependencyGraphSpecs(),
]
