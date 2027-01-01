/** Playwright specs for `charts/` components, on the guide's charts page. */
import chartsAr from "@spy4x/preact-charts/i18n/ar"
import chartsEn from "@spy4x/preact-charts/i18n/en"
import type { Page } from "playwright-core"
import { axeCleanIn } from "./axe-clean.ts"
import type { Spec } from "./runner.ts"
import { checkEdges, scrollRegionSpec } from "./scroll-region.ts"
import { contrast, paintedRgb, showArabic } from "./ui/shared.ts"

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
    name: "Bars, RankedBars and Kpi's change line: axe finds no violation at 390 and 1440 px " +
      `in the ${colorScheme} palette`,
    pageId: "charts",
    colorScheme,
    run: async (page) => {
      const said: string[] = []
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 })
        for (
          const selector of ["#demo-Bars", `[data-e2e="bars-ranked"]`, `[data-e2e="kpi-change"]`]
        ) {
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

  const underlineSpec = (colorScheme: "light" | "dark"): Spec => ({
    name: "RankedBars: a row's link matches pc-link underline at rest, while button and plain " +
      `labels have none in the ${colorScheme} palette`,
    pageId: "charts",
    colorScheme,
    run: async (page) => {
      const ranked = page.locator(`[data-e2e="bars-ranked"]`)
      await ranked.scrollIntoViewIfNeeded()
      await page.mouse.move(0, 0)
      const link = ranked.getByRole("link", { name: "Linen shirt, sand", exact: true })
      const button = ranked.getByRole("button", { name: "Zalo group A", exact: true })
      const plainRow = ranked.getByRole("row").filter({ hasText: "Other items" })
      await plainRow.waitFor()
      const plainControls = await plainRow.locator("a, button").count()
      if (plainControls !== 0) {
        throw new Error(`plain row rendered ${plainControls} link/button controls`)
      }
      const seen = await link.evaluate((el) => {
        const borderProbe = document.createElement("span")
        borderProbe.style.color = "var(--color-border-strong)"
        const pcLinkProbe = document.createElement("a")
        pcLinkProbe.className = "pc-link"
        pcLinkProbe.href = "#probe"
        el.after(borderProbe, pcLinkProbe)
        try {
          const style = getComputedStyle(el)
          return {
            linkLine: style.textDecorationLine,
            linkColor: style.textDecorationColor,
            borderStrong: getComputedStyle(borderProbe).color,
            pcLinkLine: getComputedStyle(pcLinkProbe).textDecorationLine,
            pcLinkColor: getComputedStyle(pcLinkProbe).textDecorationColor,
          }
        } finally {
          borderProbe.remove()
          pcLinkProbe.remove()
        }
      })
      const buttonLine = await button.evaluate((el) => getComputedStyle(el).textDecorationLine)
      const plainLine = await plainRow.getByText("Other items", { exact: true }).evaluate((el) =>
        getComputedStyle(el).textDecorationLine
      )
      if (seen.linkLine !== "underline" || seen.pcLinkLine !== "underline") {
        throw new Error(
          `${colorScheme}: link line is "${seen.linkLine}", pc-link line is "${seen.pcLinkLine}"`,
        )
      }
      if (seen.linkColor !== seen.borderStrong || seen.linkColor !== seen.pcLinkColor) {
        throw new Error(
          `${colorScheme}: link underline ${seen.linkColor}, expected --color-border-strong ` +
            `(${seen.borderStrong}) and pc-link (${seen.pcLinkColor})`,
        )
      }
      if (buttonLine !== "none" || plainLine !== "none") {
        throw new Error(
          `${colorScheme}: at rest button is "${buttonLine}", plain label is "${plainLine}"`,
        )
      }
      return `${colorScheme}: link ${seen.linkColor} ` +
        "(matches pc-link and --color-border-strong), button none, plain none"
    },
  })

  return [
    ringClearanceSpec("light"),
    ringClearanceSpec("dark"),
    underlineSpec("light"),
    underlineSpec("dark"),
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
        const isolations = await ranked.locator("table").evaluateAll((tables) =>
          tables.map((table) => ({
            label: table.getAttribute("aria-label") ?? "(unlabelled)",
            isolation: getComputedStyle(table).isolation,
          }))
        )
        if (isolations.length === 0) throw new Error("RankedBars rendered no table")
        for (const { label, isolation } of isolations) {
          if (isolation !== "isolate") {
            throw new Error(
              `RankedBars table "${label}" isolation is "${isolation}", expected "isolate"`,
            )
          }
        }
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
        const bar = ranked.locator("table svg[width]").first()
        await bar.scrollIntoViewIfNeeded()
        const fill = await bar.boundingBox()
        if (!fill) throw new Error("Zalo's bar has no box")
        await page.mouse.click(fill.x + fill.width / 2, fill.y + fill.height / 2)
        await shows("Zalo group A")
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

/** A page's reading direction. */
type Dir = "ltr" | "rtl"
const DIRS: readonly Dir[] = ["ltr", "rtl"]

/** A spec name's words for the direction: none for left to right. */
const on = (dir: Dir) => dir === "rtl" ? ", right to left" : ""

/** Turns the whole guide page right to left, as an Arabic page is. */
const rightToLeft = (page: Page) =>
  page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"))

/**
 * The graph's specs: Tab order by column, the chain highlight by focus and by hover with no script
 * of its own, dimmed labels still readable, a demo that fits at 1440 px and scrolls sideways
 * inside the frame at 390 px, two-line labels, and axe in both palettes. Right to left: the drawing
 * is mirrored and opens on the first step, English text keeps its order, and the keyboard, the
 * highlight and axe still hold.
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

  /**
   * While "Legal review" is hovered, every dimmed box's label reads 3:1 or more against its box.
   * axe cannot judge it: it asks 4.5:1 of small text, a dimmed box is meant to step back, and the
   * issue (#1291) asks 3:1. The colours are read off the page and laid over each other on a canvas
   * the way the browser composites a half-opaque group: the box's surface over what is behind the
   * graph, and the label's colour over that surface.
   */
  const dimmedContrastSpec = (palette: "light" | "dark" | "ink"): Spec => ({
    name: `DependencyGraph: a dimmed box's label reads 3:1 or more in the ${palette} palette`,
    pageId: "charts",
    colorScheme: palette === "light" ? "light" : "dark",
    run: async (page) => {
      if (palette === "ink") {
        await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
      }
      await page.setViewportSize({ width: 1440, height: 900 })
      // No fade, so the first opacity below 1 is the dimmed one, whatever its value.
      await page.addStyleTag({ content: `${GRAPH} [data-chain] { transition: none !important; }` })
      await page.locator(`${GRAPH} g[data-node]:has([title^="Legal review"])`).hover()
      await page.waitForFunction((graph) => {
        const node = document.querySelector(`${graph} [data-node]:has([title^="Build the site"])`)
        return node !== null && getComputedStyle(node).opacity !== "1"
      }, GRAPH)
      const drawn = await page.evaluate((graph) => {
        const backgrounds: string[] = []
        for (
          let at = document.querySelector(`${graph} svg`)!.parentElement;
          at;
          at = at.parentElement
        ) {
          backgrounds.push(getComputedStyle(at).backgroundColor)
        }
        const dimmed = [...document.querySelectorAll(`${graph} [data-node]`)]
          .filter((node) => getComputedStyle(node).opacity !== "1")
          .map((node) => {
            const box = node.querySelector("[title]")!
            const label = box.querySelector(".text-foreground")!
            return {
              name: label.textContent ?? "",
              alpha: Number(getComputedStyle(node).opacity),
              surface: getComputedStyle(box).backgroundColor,
              text: getComputedStyle(label).color,
            }
          })
        return { backgrounds, dimmed }
      }, GRAPH)
      // The first opaque background behind the graph.
      const painted = await paintedRgb(page, drawn.backgrounds.map((colour) => [colour]))
      const behind = drawn.backgrounds[painted.findIndex((rgb) => rgb[3] === 255)]
      if (behind === undefined) throw new Error("nothing opaque is behind the graph")
      // The label as drawn on its box, then box and label each faded over what is behind.
      const texts = await paintedRgb(page, drawn.dimmed.map((box) => [box.surface, box.text]))
      const ratios = await Promise.all(drawn.dimmed.map(async (box, index) => {
        const [r, g, b] = texts[index]
        const [surface, text] = await paintedRgb(page, [
          [behind, [box.surface, box.alpha]],
          [behind, [`rgb(${r} ${g} ${b})`, box.alpha]],
        ])
        return { name: box.name, ratio: contrast(surface, text) }
      }))
      if (ratios.length === 0) throw new Error("no box is dimmed")
      const said = ratios.map(({ name, ratio }) => `${name} ${ratio.toFixed(2)}:1`).join(", ")
      if (ratios.some(({ ratio }) => ratio < 3)) throw new Error(said)
      return said
    },
  })

  const axeSpec = (colorScheme: "light" | "dark", dir: Dir = "ltr"): Spec => ({
    name: `DependencyGraph${on(dir)}: axe finds no violation at 390 and 1440 px in the ` +
      `${colorScheme} palette`,
    pageId: "charts",
    colorScheme,
    run: async (page) => {
      if (dir === "rtl") await rightToLeft(page)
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
    ...DIRS.map((dir): Spec => ({
      name: `DependencyGraph${
        on(dir)
      }: Tab moves from the frame through the links column by column`,
      pageId: "charts",
      run: async (page) => {
        if (dir === "rtl") await rightToLeft(page)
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
          "Buy the domain, Done",
          "Design the pages, 2 of 5 pages",
          "Write the copy, Late",
          "Build the site, Holds back the launch, Everything after it waits on this step",
          "Launch, #3",
        ]
        if (order.join(" | ") !== expected.join(" | ")) throw new Error(order.join(" | "))
        return order.map((name) => name.split(",")[0]).join(" → ")
      },
    })),
    ...DIRS.map((dir): Spec => ({
      name: `DependencyGraph${
        on(dir)
      }: focusing a link keeps its chain and dims an unrelated box, with CSS`,
      pageId: "charts",
      run: async (page) => {
        if (dir === "rtl") await rightToLeft(page)
        await page.setViewportSize({ width: 1440, height: 900 })
        const copy = page.locator(GRAPH).getByRole("link", { name: "Write the copy, Late" })
        // From the link before it, so the focus is a keyboard one and `:focus-visible` holds.
        await page.locator(GRAPH).getByRole("link", { name: "Design the pages, 2 of 5 pages" })
          .focus()
        await page.keyboard.press("Tab")
        await copy.and(page.locator(":focus")).waitFor()
        await opacities(page, {
          "Write the copy": "1",
          "Build the site": "1",
          "Legal review": "1",
          "Launch": "1",
          "Design the pages": "0.5",
          "Buy the domain": "0.5",
        })
        const ring = await copy.locator("[title]").evaluate((box) =>
          getComputedStyle(box).boxShadow
        )
        // A 2 px ring 4 px off the outline reads as a box shadow spread 6 px over one spread 4 px.
        if (!ring.includes("0px 0px 0px 6px") || !ring.includes("0px 0px 0px 4px")) {
          throw new Error(`the focused box's ring does not stand 4 px off its outline: ${ring}`)
        }
        return "chain kept, Design the pages and Buy the domain dimmed, ring 4 px off the outline"
      },
    })),
    ...DIRS.map((dir): Spec => ({
      name: `DependencyGraph${
        on(dir)
      }: hovering a box without a link keeps its chain and dims the rest`,
      pageId: "charts",
      run: async (page) => {
        if (dir === "rtl") await rightToLeft(page)
        await page.setViewportSize({ width: 1440, height: 900 })
        await page.locator(`${GRAPH} g[data-node]:has([title^="Legal review"])`).hover()
        await opacities(page, {
          "Legal review": "1",
          "Write the copy": "1",
          "Launch": "1",
          "Build the site": "0.5",
          "Design the pages": "0.5",
        })
        return "chain kept, Build the site and Design the pages dimmed"
      },
    })),
    {
      name: "DependencyGraph, right to left: an English label ends in its ellipsis and a badge " +
        "reads in order, indented from the right",
      pageId: "charts",
      run: async (page) => {
        await rightToLeft(page)
        await page.setViewportSize({ width: 1440, height: 900 })
        const label = await page.locator(`${GRAPH} [title^="Legal review"] .text-foreground`)
          .evaluate((span) => {
            const range = document.createRange()
            range.setStart(span.firstChild!, 0)
            range.setEnd(span.firstChild!, 1)
            return {
              direction: getComputedStyle(span).direction,
              // Left to right, the first glyph opens the first line at the label's left edge and
              // the clamp cuts the end of the text, on the right.
              gap: range.getBoundingClientRect().left - span.getBoundingClientRect().left,
            }
          })
        const badge = await page.locator(`${GRAPH} [title^="Design the pages"] .text-xs`)
          .evaluate((span) => {
            const text = span.firstChild!
            const glyph = (at: number) => {
              const range = document.createRange()
              range.setStart(text, at)
              range.setEnd(text, at + 1)
              return range.getBoundingClientRect().left
            }
            const words = document.createRange()
            words.selectNodeContents(text)
            return {
              direction: getComputedStyle(span).direction,
              text: span.textContent ?? "",
              // "2 of 5 pages": the "2" stands left of the "o" of "of".
              inOrder: glyph(0) < glyph(2),
              // The page reads right to left, so the badge's text sits under the label at the
              // right, indented past the dot as far as the label is: 16 px in from the dot's row.
              indent: span.closest("[title]")!.firstElementChild!.getBoundingClientRect().right -
                words.getBoundingClientRect().right,
            }
          })
        const said = `label ${label.direction}, first glyph ${label.gap.toFixed(1)} px from its ` +
          `left edge; badge ${badge.direction}, "${badge.text}" in order: ${badge.inOrder}, ` +
          `${badge.indent.toFixed(1)} px in from the right`
        if (
          label.direction !== "ltr" || Math.abs(label.gap) > 1 ||
          badge.direction !== "ltr" || badge.text !== "2 of 5 pages" || !badge.inOrder ||
          Math.abs(badge.indent - 16) > 1
        ) throw new Error(said)
        return said
      },
    },
    {
      name: "DependencyGraph, right to left: the drawing is mirrored, the first step at the right",
      pageId: "charts",
      run: async (page) => {
        await rightToLeft(page)
        await page.setViewportSize({ width: 1440, height: 900 })
        const box = (title: string) =>
          page.locator(`${GRAPH} [title^="${title}"]`).evaluate((node) =>
            node.getBoundingClientRect().toJSON() as DOMRect
          )
        const first = await box("Buy the domain")
        const next = await box("Build the site")
        const said = `Buy the domain ${first.left}–${first.right} px, ` +
          `Build the site ${next.left}–${next.right} px`
        if (first.left <= next.right) throw new Error(said)
        return said
      },
    },
    ...[390, 360].map((width): Spec => ({
      name: `DependencyGraph, right to left at ${width} px: the frame opens on the first step`,
      pageId: "charts",
      run: async (page) => {
        await rightToLeft(page)
        await page.setViewportSize({ width, height: 844 })
        const frame = page.locator(`${GRAPH} [data-graph]`)
        await frame.scrollIntoViewIfNeeded()
        const seen = await frame.evaluate((node) => {
          // A frame opens at its scroll start, which is 0 in either direction.
          node.scrollLeft = 0
          const view = node.getBoundingClientRect()
          const at = (title: string) => {
            const box = node.querySelector(`[title^="${title}"]`)!.getBoundingClientRect()
            return {
              whole: box.left >= view.left - 0.5 && box.right <= view.right + 0.5,
              none: box.right <= view.left || box.left >= view.right,
            }
          }
          return { first: at("Buy the domain"), last: at("Launch") }
        })
        const said = `the first step is ${seen.first.whole ? "" : "not "}wholly in view, ` +
          `the last ${seen.last.none ? "out of view" : "in view"}`
        if (!seen.first.whole || !seen.last.none) throw new Error(said)
        return said
      },
    })),
    ...(["light", "dark", "ink"] as const).map(dimmedContrastSpec),
    ...(["light", "dark", "ink"] as const).map((palette): Spec => ({
      name: `DependencyGraph: only edges hiding columns are shaded in LTR and RTL, ${palette}`,
      pageId: "charts",
      colorScheme: palette === "light" ? "light" : "dark",
      run: async (page) => {
        if (palette === "ink") {
          await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
        }
        const frame = page.locator(`${GRAPH} [data-graph]`)
        await page.setViewportSize({ width: 390, height: 844 })
        for (const dir of DIRS) {
          const rtl = dir === "rtl"
          if (rtl) await rightToLeft(page)
          const end = await frame.evaluate((box) => box.scrollWidth - box.clientWidth) *
            (rtl ? -1 : 1)
          if (Math.abs(end) < 64) throw new Error(`only ${end}px to scroll in ${dir}`)
          await checkEdges(frame, rtl, !rtl)
          await frame.evaluate((box, end) => box.scrollLeft = end / 2, end)
          await checkEdges(frame, true, true)
          await frame.evaluate((box, end) => box.scrollLeft = end, end)
          await checkEdges(frame, !rtl, rtl)
          await page.setViewportSize({ width: 1440, height: 844 })
          await checkEdges(frame, false, false)
          await page.setViewportSize({ width: 390, height: 844 })
          await checkEdges(frame, rtl, !rtl)
        }
      },
    })),
    {
      name: "DependencyGraph: at 1440 px the guide's graph fits its frame",
      pageId: "charts",
      run: async (page) => {
        await page.setViewportSize({ width: 1440, height: 900 })
        const frame = page.locator(`${GRAPH} [data-graph]`)
        const { graph, scroll, client } = await frame.evaluate((node) => ({
          graph: node.querySelector("svg")!.getBoundingClientRect().width,
          scroll: node.scrollWidth,
          client: node.clientWidth,
        }))
        const said = `the graph is ${graph} px, the frame ${client} px and scrolls ${scroll} px`
        if (scroll > client) throw new Error(said)
        return said
      },
    },
    {
      name: "DependencyGraph: a long label shows two lines inside its box, then an ellipsis",
      pageId: "charts",
      run: async (page) => {
        await page.setViewportSize({ width: 1440, height: 900 })
        const read = await page.locator(`${GRAPH} [title^="Legal review"]`).evaluate((box) => {
          const label = box.querySelector(".text-foreground")!
          const style = getComputedStyle(label)
          const line = parseFloat(style.lineHeight)
          const shown = label.getBoundingClientRect()
          const outline = box.getBoundingClientRect()
          return {
            lines: shown.height / line,
            // Chromium draws the ellipsis wherever `-webkit-line-clamp` cuts the text.
            cut: label.scrollHeight > label.clientHeight &&
              style.getPropertyValue("-webkit-line-clamp") === "2",
            inside: shown.top >= outline.top && shown.bottom <= outline.bottom,
          }
        })
        if (Math.round(read.lines) !== 2 || !read.cut || !read.inside) {
          throw new Error(
            `${read.lines.toFixed(2)} lines, cut with an ellipsis: ${read.cut}, ` +
              `inside the box: ${read.inside}`,
          )
        }
        return "two lines inside the box, the rest cut with an ellipsis"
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
    ...DIRS.map((dir): Spec => ({
      name: `DependencyGraph${on(dir)}: each Tab stop shows the whole focused box inside the frame`,
      pageId: "charts",
      run: async (page) => {
        if (dir === "rtl") await rightToLeft(page)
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
    })),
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
    axeSpec("light", "rtl"),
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

/**
 * #1777: once hydrated in the browser, `LineChart` appends its keyboard hint to the plot's
 * accessible name from the active translator, not from the English fallback.
 */
function lineChartTranslatorSpec(): Spec {
  return {
    name:
      "LineChart under an Arabic translator: the hydrated plot appends the Arabic keyboard hint",
    pageId: "charts",
    run: async (page) => {
      const card = page.locator("#demo-LineChart")
      const englishPlot = card.locator("[data-chart-plot][tabindex]").first()
      await englishPlot.waitFor()
      const before = await englishPlot.getAttribute("aria-label") ?? ""
      if (!before.endsWith(chartsEn["LineChart.keyboardHint"])) {
        throw new Error(`English plot aria-label is ${JSON.stringify(before)}`)
      }
      const stage = await showArabic(page, "#demo-LineChart")
      const arabicPlot = stage.locator(`[data-chart-plot][tabindex]`).first()
      await arabicPlot.waitFor()
      const after = await arabicPlot.getAttribute("aria-label") ?? ""
      if (!after.endsWith(chartsAr["LineChart.keyboardHint"])) {
        throw new Error(`Arabic plot aria-label is ${JSON.stringify(after)}`)
      }
      if (after.includes(chartsEn["LineChart.keyboardHint"])) {
        throw new Error(
          `Arabic plot aria-label still carries English hint: ${JSON.stringify(after)}`,
        )
      }
      // Scan the 30-day chart (no reference line overlapping the plot) under the Arabic provider.
      const axe = await axeCleanIn(
        page,
        `#demo-LineChart [data-card-part="demo"][lang="ar"] [data-e2e="chart-30-days"]`,
      )
      return `aria-label "${after}"; ${axe}`
    },
  }
}

/** Resolves after two frames, so a resize has been measured and the chart drawn again. */
const twoFrames = (page: Page) =>
  page.evaluate(() =>
    new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  )

/**
 * #1879: a `LineChart` that mounts with no data and gets it later still measures its X axis, so at
 * a desktop width it shows the same labels as a chart that had its data from the start, not the
 * few the server's phone-width guess leaves.
 */
function lateDataSpec(): Spec {
  return {
    name: "LineChart: a chart that mounts empty and gets its data later shows as many date " +
      "labels at 1280 px as one that had its data from the start",
    pageId: "charts",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const card = page.locator("#demo-LineChart")
      const early = card.locator(`[data-e2e="chart-30-days"]`)
      const late = card.locator(`[data-e2e="chart-loads-late"]`)
      // The chart mounted empty; the plot appears once the button hands it its data.
      await late.locator(`[data-e2e="chart-load"]`).click()
      await late.locator(`[data-chart="line"]`).waitFor()
      for (const frame of [early, late]) {
        await frame.evaluate((element) => {
          ;(element as HTMLElement).style.width = "1280px"
        })
      }
      await twoFrames(page)
      // The plot and the label row both sit in an `inset-x-3` box; the label row is the last one.
      const labels = (frame: typeof late) =>
        frame.locator(`[data-chart="line"] .inset-x-3`).last().evaluate((row) =>
          [...row.querySelectorAll("span")].map((span) => span.textContent ?? "")
        )
      const want = await labels(early)
      const got = await labels(late)
      if (got.join(", ") !== want.join(", ")) {
        throw new Error(
          `the chart that got its data late shows ${got.length} labels (${got.join(", ")}); ` +
            `the one that had it from the start shows ${want.length} (${want.join(", ")})`,
        )
      }
      return `${got.length} labels: ${got.join(", ")}`
    },
  }
}

/**
 * #1879: each `DotPlot` dot sits at its value on the scale, counted from the end that the scale
 * labels with the domain's start. Right to left that end is the right one, and the dot follows it.
 */
function dotPlotPlacementSpecs(): Spec[] {
  return DIRS.map((dir) => ({
    name: `DotPlot: each dot sits at its value, counted from the scale end labelled with the ` +
      `domain's start${on(dir)}`,
    pageId: "charts",
    run: async (page) => {
      if (dir === "rtl") await rightToLeft(page)
      const plot = page.locator("#demo-DotPlot")
      await plot.locator("[data-dot]").first().waitFor()
      const seen = await plot.evaluate((root) => {
        const ends = [...root.querySelectorAll(".justify-between.tabular-nums > span")]
        const [from, to] = ends.map((end) => parseFloat(end.textContent ?? ""))
        const low = ends[0].getBoundingClientRect()
        const lowCentre = low.left + low.width / 2
        return [...root.querySelectorAll<HTMLElement>("[data-dot]")].map((dot) => {
          const track = dot.parentElement!.getBoundingClientRect()
          const startsLeft = Math.abs(lowCentre - track.left) < Math.abs(lowCentre - track.right)
          const value = parseFloat(dot.closest("li")!.lastElementChild!.textContent ?? "")
          const along = (value - from) / (to - from) * track.width
          const box = dot.getBoundingClientRect()
          return {
            value,
            startsLeft,
            want: startsLeft ? track.left + along : track.right - along,
            got: box.left + box.width / 2,
          }
        })
      })
      if (seen.length < 2) throw new Error(`only ${seen.length} dot drawn`)
      if (seen.some((dot) => dot.startsLeft !== (dir === "ltr"))) {
        throw new Error(`the scale's start label is not at the ${dir} start edge`)
      }
      const off = seen.filter((dot) => Math.abs(dot.got - dot.want) > 1)
      if (off.length > 0) {
        throw new Error(
          off.map((dot) =>
            `the dot for ${dot.value} is centred at ${dot.got.toFixed(1)}px, its value is at ` +
            `${dot.want.toFixed(1)}px`
          ).join("; "),
        )
      }
      return `${seen.length} dots within 1 px of their value`
    },
  }))
}

/**
 * #1879: the `Bars` reference line stands at the reference value on the scale of the bar beside
 * it, measured from the edge the bar grows from, in both directions.
 */
function barsReferenceSpecs(): Spec[] {
  return DIRS.map((dir) => ({
    name: `Bars: the reference line stands at its value on each row's bar, counted from the edge ` +
      `the bar grows from${on(dir)}`,
    pageId: "charts",
    run: async (page) => {
      if (dir === "rtl") await rightToLeft(page)
      const chart = page.locator("#demo-Bars")
      await chart.locator("[data-bars-reference]").first().waitFor()
      const seen = await chart.evaluate((root) => {
        const legend = root.querySelector("[data-bars-legend] li:last-child")?.textContent ?? ""
        const reference = Number(legend.split(": ").at(-1))
        const lines = [...root.querySelectorAll<HTMLElement>("[data-bars-reference]")]
        const rows = lines.map((line) => ({
          line: line.getBoundingClientRect(),
          track: line.previousElementSibling!.getBoundingClientRect(),
          fill: line.previousElementSibling!.firstElementChild!.getBoundingClientRect(),
          // A row's total is the first text in its value cell; a hidden breakdown follows it.
          total: Number(
            line.closest("tr")!.querySelector("td .tabular-nums")!.firstChild!.textContent,
          ),
        }))
        // Every bar touches the edge it grows from; a full bar touches both, so ask all of them.
        const growsRight = rows.every(({ fill, track }) => Math.abs(fill.left - track.left) < 0.5)
        return {
          growsRight,
          rows: rows.map(({ line, fill, total }) => {
            const along = fill.width * reference / total
            return {
              total,
              want: growsRight ? fill.left + along : fill.right - along,
              got: line.left + line.width / 2,
            }
          }),
        }
      })
      if (seen.rows.length < 2) throw new Error(`only ${seen.rows.length} reference line drawn`)
      if (seen.growsRight !== (dir === "ltr")) {
        throw new Error(`the bars do not grow from the ${dir} start edge`)
      }
      const off = seen.rows.filter((row) => Math.abs(row.got - row.want) > 1.5)
      if (off.length > 0) {
        throw new Error(
          off.map((row) =>
            `beside the bar of ${row.total} the line is at ${row.got.toFixed(1)}px, the ` +
            `reference value at ${row.want.toFixed(1)}px`
          ).join("; "),
        )
      }
      return `${seen.rows.length} reference lines within 1.5 px of the value`
    },
  }))
}

/** Intercepts stylesheets to remove typed CSS `attr()` declarations, simulating older browsers. */
async function stripTypedAttr(demo: Page) {
  await demo.route(/\.css(\?|$)/, async (route) => {
    const response = await route.fetch()
    const css = (await response.text()).replace(
      /(^|[;{\s])(--?[a-z-]+|[a-z][a-z-]*)(?<!\\):([^;{}]*attr\([^;{}]*type\([^;{}]*\)[^;{}]*)(?=[;}])/gi,
      "$1$2:initial",
    )
    await route.fulfill({ response, body: css })
  })
}

/** Compare painted bars in the server document and the interactive guide, with and without CSP. */
async function barPolicy(page: Page) {
  const browser = page.context().browser()
  if (!browser) throw new Error("the page has no browser")
  for (const javaScriptEnabled of [false, true]) {
    let baseline = ""
    for (const strict of [false, true]) {
      const context = await browser.newContext({ javaScriptEnabled })
      try {
        const demo = await context.newPage()
        if (!javaScriptEnabled) await stripTypedAttr(demo)
        if (strict) {
          await demo.addInitScript(() => {
            document.addEventListener("securitypolicyviolation", ({ target }) => {
              if (
                target instanceof Element &&
                target.closest("#demo-Bars, #demo-RankedBars, #explorable-fee table")
              ) {
                document.documentElement.dataset.blockedBar = "true"
              }
            })
          })
          await demo.route(page.url().split("#")[0], async (route) => {
            const response = await route.fetch()
            await route.fulfill({
              response,
              headers: { ...response.headers(), "content-security-policy": "style-src 'self'" },
            })
          })
        }
        const response = await demo.goto(page.url())
        if (strict && response?.headers()["content-security-policy"] !== "style-src 'self'") {
          throw new Error("missing style policy")
        }
        if (javaScriptEnabled) {
          await demo.locator('html[data-shown-page="charts"]').waitFor({ state: "attached" })
        }
        const result = await demo.evaluate(async () => {
          await document.fonts.ready
          const bars = document.querySelectorAll("#demo-Bars table")
          const ranked = document.querySelector("#demo-RankedBars table")!
          const ratios = (root: Element, selector: string) =>
            [...root.querySelectorAll(selector)].map((fill) => {
              const track = fill.parentElement!
              return 100 * fill.getBoundingClientRect().width / track.getBoundingClientRect().width
            })
          const widths = [
            ratios(bars[0], "svg[width]"),
            ratios(bars[1], "[data-fill]"),
            ratios(bars[1], "[data-series]"),
            ratios(ranked, "svg[width]"),
          ]
          const expected = [
            [100, 65.85, 29.27, 14.63],
            [96.67, 99.33, 100],
            [62.07, 28.97, 8.97, 60.4, 25.5, 14.09, 60, 34, 6],
            [100, 64.58, 18.75, 1.67, 75],
          ]
          for (const [index, row] of widths.entries()) {
            const want = expected[index]
            if (
              row.length !== want.length ||
              row.some((width, i) => !Number.isFinite(width) || Math.abs(width - want[i]) > 0.1)
            ) {
              throw new Error(`expected ${want} percent, saw ${row}`)
            }
          }
          for (const [row, fill] of bars[1].querySelectorAll("[data-fill]").entries()) {
            const parts = fill.querySelectorAll("[data-series]")
            if (parts.length !== 3) {
              throw new Error(`Bars row ${row + 1}: expected 3 segments, saw ${parts.length}`)
            }
            const box = fill.getBoundingClientRect()
            const rtl = getComputedStyle(fill).direction === "rtl"
            let start = 0
            for (const [i, part] of parts.entries()) {
              const rect = part.getBoundingClientRect()
              const offset = rtl ? box.right - rect.right : rect.left - box.left
              const actual = 100 * offset / box.width
              if (!Number.isFinite(actual) || Math.abs(actual - start) > 0.1) {
                throw new Error(
                  `Bars row ${row + 1}, segment ${i + 1}: expected start ${start}%, saw ${actual}%`,
                )
              }
              start += expected[2][row * 3 + i]
            }
          }
          const paint = (node: Element) => getComputedStyle(node).backgroundColor
          const fills = [...bars[0].querySelectorAll("svg[width]")].map(paint)
          const legend = [...document.querySelectorAll("#demo-Bars [data-bars-legend] svg")].map(
            paint,
          )
          const segments = [...bars[1].querySelectorAll("[data-series]")].map((node) =>
            getComputedStyle(node).fill
          )
          if (new Set(fills).size !== 4 || segments.some((color, i) => color !== legend[i % 3])) {
            throw new Error("missing palette or inconsistent segment and legend colours")
          }
          const line = bars[1].querySelector("[data-bars-reference]")!
          const label = bars[1].querySelector("th")!
          const muted = ranked.querySelector("thead tr")!
          if (
            getComputedStyle(line).borderInlineStartStyle !== "dashed" ||
            getComputedStyle(muted).color !==
              getComputedStyle(ranked.querySelector("[data-low-sample]")!).color
          ) {
            throw new Error("missing reference dash or muted row colour")
          }
          return {
            fills,
            legend,
            label: label.getBoundingClientRect().width,
            track: paint(bars[0].querySelector("svg:last-child")!),
            text: getComputedStyle(muted).color,
          }
        })
        if (!strict) baseline = JSON.stringify(result)
        else if (JSON.stringify(result) !== baseline) {
          throw new Error(`CSP changed bars: ${baseline} vs ${JSON.stringify(result)}`)
        }
        if (javaScriptEnabled && strict) {
          const ranked = demo.locator("#demo-RankedBars")
          const fill = ranked.locator("table svg[width]").first()
          const before = await fill.evaluate((node) => getComputedStyle(node).backgroundColor)
          await ranked.getByRole("button", { name: "Zalo group A" }).press("Enter")
          await ranked.getByText("Chart shows: Zalo group A").waitFor()
          if (await fill.evaluate((node) => getComputedStyle(node).backgroundColor) === before) {
            throw new Error("selection did not recolour the bar")
          }
          await demo.goto(page.url().split("#")[0] + "#/ui")
          const savings = demo.locator('#explorable-fee[data-live="true"]')
          await savings.waitFor()
          const widths = () =>
            savings.locator("table svg[width]").evaluateAll((fills) =>
              fills.map((bar) => bar.getBoundingClientRect().width)
            )
          const [full, reduced] = await widths()
          await savings.getByRole("slider", { name: "Yearly fee" }).press("Home")
          await savings.getByText("0.0% fee", { exact: true }).waitFor()
          const [first, second] = await widths()
          if (!(full > reduced && first > 0 && first === second)) {
            throw new Error("zero fee did not bring both savings bars to full width")
          }
        }
        if (await demo.locator("html[data-blocked-bar]").count()) {
          throw new Error("blocked bar style")
        }
      } finally {
        await context.close()
      }
    }
  }
}

/** Compare painted line charts in the server document and the interactive guide, with and without CSP. */
async function linePolicy(page: Page) {
  const browser = page.context().browser()
  if (!browser) throw new Error("the page has no browser")
  for (const javaScriptEnabled of [false, true]) {
    let baseline = ""
    for (const strict of [false, true]) {
      const context = await browser.newContext({ javaScriptEnabled })
      try {
        const demo = await context.newPage()
        if (strict) {
          await demo.addInitScript(() => {
            document.addEventListener("securitypolicyviolation", ({ target }) => {
              if (target instanceof Element && target.closest("#demo-LineChart")) {
                document.documentElement.dataset.blockedLine = "true"
              }
            })
          })
          await demo.route(page.url().split("#")[0], async (route) => {
            const response = await route.fetch()
            await route.fulfill({
              response,
              headers: { ...response.headers(), "content-security-policy": "style-src 'self'" },
            })
          })
        }
        const response = await demo.goto(page.url())
        if (strict && response?.headers()["content-security-policy"] !== "style-src 'self'") {
          throw new Error("missing style policy")
        }
        if (javaScriptEnabled) {
          await demo.locator('html[data-shown-page="charts"]').waitFor({ state: "attached" })
        }
        const result = await demo.evaluate(async () => {
          await document.fonts.ready
          const round = (value: number) => Math.round(value * 10) / 10
          const chart = document.querySelector("#demo-LineChart [data-chart='line']")!
          const plot = chart.querySelector("[data-chart-plot]")!
          const plotBox = plot.getBoundingClientRect()
          const bg = getComputedStyle(plot.firstElementChild!).backgroundColor
          const grids = [...plot.querySelectorAll(":scope > svg[class*='border-dashed']")].map(
            (el) => ({
              top: round(el.getBoundingClientRect().top - plotBox.top),
              color: getComputedStyle(el).borderTopColor,
              style: getComputedStyle(el).borderTopStyle,
            }),
          )
          const axisEl = plot.querySelector(":scope > svg[class*='bottom-0']")!
          const axis = {
            color: getComputedStyle(axisEl).borderTopColor,
            style: getComputedStyle(axisEl).borderTopStyle,
          }
          const refEl = chart.querySelector("[data-chart-reference]")!
          const refLine = refEl.firstElementChild!
          const refLabel = refEl.querySelector("span")!
          const reference = {
            top: round(refEl.getBoundingClientRect().top - plotBox.top),
            color: getComputedStyle(refLine).borderTopColor,
            style: getComputedStyle(refLine).borderTopStyle,
            label: refLabel.textContent ?? "",
            labelColor: getComputedStyle(refLabel).color,
          }
          const paths = [...chart.querySelectorAll("path")].map((path) => ({
            d: path.getAttribute("d"),
            bridge: path.hasAttribute("data-chart-bridge"),
            stroke: getComputedStyle(path).stroke,
            dash: getComputedStyle(path).strokeDasharray,
          }))
          const dots = [...plot.querySelectorAll("span[title]")].map((dot) => {
            const box = dot.getBoundingClientRect()
            const inner = dot.firstElementChild!
            const style = getComputedStyle(inner)
            return {
              title: dot.getAttribute("title"),
              hollow: dot.hasAttribute("data-chart-hollow"),
              left: round(box.left + box.width / 2 - plotBox.left),
              top: round(box.top + box.height / 2 - plotBox.top),
              width: round(box.width),
              height: round(box.height),
              bg: style.backgroundColor,
              border: style.borderTopColor,
            }
          })
          const swatches = [...chart.querySelectorAll("svg[class*='inline-block']")].map((el) => ({
            width: round(el.getBoundingClientRect().width),
            height: round(el.getBoundingClientRect().height),
            style: getComputedStyle(el).borderTopStyle,
            color: getComputedStyle(el).borderTopColor,
          }))
          const yTicks = [...chart.querySelectorAll("div[aria-hidden='true'] > span")].map((
            el,
          ) => ({
            text: el.textContent ?? "",
            top: round(el.getBoundingClientRect().top - plotBox.top),
          }))
          const xTicks = [...chart.querySelectorAll(".inset-x-3")].at(-1)!
          const xLabels = [...xTicks.querySelectorAll("span")].map((el) => ({
            text: el.textContent ?? "",
            left: round(el.getBoundingClientRect().left - xTicks.getBoundingClientRect().left),
          }))
          const emptyColor = getComputedStyle(
            document.querySelector("#demo-LineChart [data-e2e='chart-loads-late'] p")!,
          ).color
          const tooltipSvgs = [...chart.querySelectorAll("[data-chart-tooltip] > svg")]
          const tooltip = {
            bg: getComputedStyle(tooltipSvgs[0]).backgroundColor,
            border: getComputedStyle(tooltipSvgs[1]).borderTopColor,
            text: getComputedStyle(chart.querySelector("[data-chart-tooltip]")!).color,
          }
          const seriesStrokes = paths.filter((p) => !p.bridge).map((p) => p.stroke)
          if (
            plotBox.height !== 240 ||
            new Set(seriesStrokes).size !== 2 ||
            !paths.some((p) => p.bridge) ||
            !(reference.top > 0 && reference.top < plotBox.height) ||
            reference.style !== "dashed" ||
            grids.length < 2 ||
            grids.some((g) => g.style !== "dashed") ||
            axis.style !== "solid" ||
            !dots.some((d) => d.hollow && d.width === 10 && d.bg === "rgba(0, 0, 0, 0)") ||
            !dots.some((d) => !d.hollow && d.width === 8 && d.bg !== "rgba(0, 0, 0, 0)") ||
            swatches.filter((s) => s.style === "dashed" && s.width === 24).length < 1 ||
            swatches.filter((s) => s.style === "solid" && s.width === 12).length < 1
          ) {
            throw new Error(
              `unexpected LineChart geometry or paint: height=${plotBox.height}, ` +
                `strokes=${seriesStrokes.length}, refTop=${reference.top}, grids=${grids.length}, ` +
                `dots=${dots.length}, swatches=${JSON.stringify(swatches)}`,
            )
          }
          return {
            height: round(plotBox.height),
            bg,
            grids,
            axis,
            reference,
            paths,
            dots,
            swatches,
            yTicks,
            xLabels,
            emptyColor,
            tooltip,
          }
        })
        if (!strict) baseline = JSON.stringify(result)
        else if (JSON.stringify(result) !== baseline) {
          throw new Error(`CSP changed LineChart: ${baseline} vs ${JSON.stringify(result)}`)
        }
        if (javaScriptEnabled && strict) {
          const card = demo.locator("#demo-LineChart")
          const plot = card.locator("[data-chart-plot][tabindex]").first()
          const tooltip = card.locator("[data-chart-tooltip]").first()
          const crosshair = card.locator("[data-chart-crosshair]").first()
          await plot.focus()
          await tooltip.locator("strong").waitFor()
          const first = await crosshair.evaluate((el) => {
            const dot = el.nextElementSibling!
            const active = [...dot.children].map((svg) => getComputedStyle(svg))
            const box = el.getBoundingClientRect()
            return {
              left: box.left,
              height: box.height,
              bg: getComputedStyle(el).backgroundColor,
              dotFill: active[0].backgroundColor,
              dotBorder: active[1].borderTopColor,
            }
          })
          const firstHeading = await tooltip.locator("strong").textContent()
          await plot.press("ArrowRight")
          await tooltip.locator("strong").filter({ hasNotText: firstHeading ?? "" }).waitFor()
          const secondLeft = await crosshair.evaluate((el) => el.getBoundingClientRect().left)
          if (
            !(first.height > 0 && secondLeft > first.left &&
              first.bg !== "rgba(0, 0, 0, 0)" &&
              first.dotFill !== "rgba(0, 0, 0, 0)" &&
              first.dotBorder !== "rgba(0, 0, 0, 0)")
          ) {
            throw new Error(
              `interactive LineChart update failed: ${JSON.stringify({ first, secondLeft })}`,
            )
          }
          const late = card.locator(`[data-e2e="chart-loads-late"]`)
          await late.locator(`[data-e2e="chart-load"]`).click()
          const latePlot = late.locator("[data-chart-plot]")
          await latePlot.waitFor()
          const lateHeight = await latePlot.evaluate((el) => el.getBoundingClientRect().height)
          if (lateHeight !== 160) {
            throw new Error(`late-loaded LineChart height is ${lateHeight}, expected 160`)
          }
        }
        if (await demo.locator("html[data-blocked-line]").count()) {
          throw new Error("blocked LineChart style")
        }
      } finally {
        await context.close()
      }
    }
  }
}

/** Compare painted donut charts in the server document and the interactive guide, with and without CSP. */
async function donutPolicy(page: Page) {
  const browser = page.context().browser()
  if (!browser) throw new Error("the page has no browser")
  for (const javaScriptEnabled of [false, true]) {
    let baseline = ""
    for (const strict of [false, true]) {
      const context = await browser.newContext({ javaScriptEnabled })
      try {
        const demo = await context.newPage()
        if (strict) {
          await demo.addInitScript(() => {
            document.addEventListener("securitypolicyviolation", ({ target }) => {
              if (target instanceof Element && target.closest("#demo-DonutChart")) {
                document.documentElement.dataset.blockedDonut = "true"
              }
            })
          })
          await demo.route(page.url().split("#")[0], async (route) => {
            const response = await route.fetch()
            await route.fulfill({
              response,
              headers: { ...response.headers(), "content-security-policy": "style-src 'self'" },
            })
          })
        }
        const response = await demo.goto(page.url())
        if (strict && response?.headers()["content-security-policy"] !== "style-src 'self'") {
          throw new Error("missing style policy")
        }
        if (javaScriptEnabled) {
          await demo.locator('html[data-shown-page="charts"]').waitFor({ state: "attached" })
        }
        const result = await demo.evaluate(async () => {
          await document.fonts.ready
          const round = (value: number) => Math.round(value * 10) / 10
          const charts = [...document.querySelectorAll('#demo-DonutChart [data-chart="donut"]')]
          if (charts.length !== 2) {
            throw new Error(`expected 2 DonutCharts, saw ${charts.length}`)
          }
          const readChart = (chart: Element) => {
            const ring = chart.querySelector("[data-chart-ring]")!
            const ringBox = ring.getBoundingClientRect()
            const slices = [...ring.querySelectorAll("[data-chart-slice]")].map((el) => ({
              stroke: getComputedStyle(el).stroke,
              strokeWidth: el.getAttribute("stroke-width"),
              dasharray: el.getAttribute("stroke-dasharray"),
              dashoffset: el.getAttribute("stroke-dashoffset"),
              pathLength: el.getAttribute("pathLength"),
            }))
            const holeEl = ring.querySelector("[data-chart-hole]")!
            const hole = {
              fill: getComputedStyle(holeEl).fill,
              r: holeEl.getAttribute("r"),
            }
            const centerLabel = ring.querySelector("span")!
            const center = {
              value: ring.querySelector("strong")?.textContent ?? "",
              label: centerLabel.textContent ?? "",
              labelColor: getComputedStyle(centerLabel).color,
            }
            const legend = [...chart.querySelectorAll("li")].map((li) => ({
              color: getComputedStyle(li.querySelector("svg")!).backgroundColor,
              label: li.querySelector("span.flex-1")?.textContent ?? "",
              percent: li.querySelector("strong")?.textContent ?? "",
              href: li.querySelector("a")?.getAttribute("href") ?? null,
            }))
            const tooltipEl = chart.querySelector("[data-chart-tooltip]")!
            const tooltipSvgs = [...tooltipEl.querySelectorAll(":scope > svg")]
            const tooltip = {
              bg: getComputedStyle(tooltipSvgs[0]).backgroundColor,
              border: getComputedStyle(tooltipSvgs[1]).borderTopColor,
              text: getComputedStyle(tooltipEl).color,
            }
            return {
              ring: { width: round(ringBox.width), height: round(ringBox.height) },
              slices,
              hole,
              center,
              legend,
              tooltip,
            }
          }
          const parsed = charts.map(readChart)
          for (const [index, chart] of parsed.entries()) {
            const want = index === 0 ? 4 : 8
            if (
              chart.ring.width !== 160 ||
              chart.ring.height !== 160 ||
              chart.slices.length !== want ||
              chart.legend.length !== want ||
              new Set(chart.slices.map((s) => s.stroke)).size !== want ||
              chart.slices.some((s, i) => s.stroke !== chart.legend[i].color) ||
              chart.hole.r !== "35" ||
              chart.hole.fill === "rgba(0, 0, 0, 0)" ||
              chart.tooltip.bg === "rgba(0, 0, 0, 0)" ||
              chart.tooltip.border === "rgba(0, 0, 0, 0)" ||
              chart.tooltip.text === "rgba(0, 0, 0, 0)"
            ) {
              throw new Error(
                `unexpected DonutChart #${index} geometry or paint: ${JSON.stringify(chart)}`,
              )
            }
          }
          return parsed
        })
        if (!strict) baseline = JSON.stringify(result)
        else if (JSON.stringify(result) !== baseline) {
          throw new Error(`CSP changed DonutChart: ${baseline} vs ${JSON.stringify(result)}`)
        }
        if (javaScriptEnabled && strict) {
          const card = demo.locator("#demo-DonutChart")
          const ring = card.locator("[data-chart-ring][tabindex]").first()
          const tooltip = card.locator("[data-chart-tooltip]").first()
          await ring.focus()
          await tooltip.locator("strong").filter({ hasText: "Organic" }).waitFor()
          const readActive = () =>
            tooltip.evaluate((el) => ({
              heading: el.querySelector("strong")?.textContent ?? "",
              dot: getComputedStyle(el.querySelector("span svg")!).backgroundColor,
              hidden: el.classList.contains("invisible"),
            }))
          const first = await readActive()
          const sliceColors = await card.locator("[data-chart-slice]").evaluateAll((els) =>
            els.slice(0, 2).map((el) => getComputedStyle(el).stroke)
          )
          if (first.hidden || first.dot !== sliceColors[0]) {
            throw new Error(
              `first active DonutChart tooltip mismatch: ${JSON.stringify({ first, sliceColors })}`,
            )
          }
          await ring.press("ArrowRight")
          await tooltip.locator("strong").filter({ hasText: "Referral" }).waitFor()
          const second = await readActive()
          if (second.hidden || second.dot !== sliceColors[1] || second.dot === first.dot) {
            throw new Error(
              `second active DonutChart tooltip mismatch: ${
                JSON.stringify({ second, sliceColors })
              }`,
            )
          }
        }
        if (await demo.locator("html[data-blocked-donut]").count()) {
          throw new Error("blocked DonutChart style")
        }
      } finally {
        await context.close()
      }
    }
  }
}

/** Compare painted dot plots in the server document and the interactive guide, with and without CSP. */
async function dotPlotPolicy(page: Page) {
  const browser = page.context().browser()
  if (!browser) throw new Error("the page has no browser")
  for (const javaScriptEnabled of [false, true]) {
    let baseline = ""
    for (const strict of [false, true]) {
      const context = await browser.newContext({ javaScriptEnabled })
      try {
        const demo = await context.newPage()
        if (!javaScriptEnabled) await stripTypedAttr(demo)
        if (strict) {
          await demo.addInitScript(() => {
            document.addEventListener("securitypolicyviolation", ({ target }) => {
              if (target instanceof Element && target.closest("#demo-DotPlot")) {
                document.documentElement.dataset.blockedDotPlot = "true"
              }
            })
          })
          await demo.route(page.url().split("#")[0], async (route) => {
            const response = await route.fetch()
            await route.fulfill({
              response,
              headers: { ...response.headers(), "content-security-policy": "style-src 'self'" },
            })
          })
        }
        const response = await demo.goto(page.url())
        if (strict && response?.headers()["content-security-policy"] !== "style-src 'self'") {
          throw new Error("missing style policy")
        }
        if (javaScriptEnabled) {
          await demo.locator('html[data-shown-page="charts"]').waitFor({ state: "attached" })
        }
        const result = await demo.evaluate(async () => {
          await document.fonts.ready
          const round = (value: number) => Math.round(value * 10) / 10
          const root = document.querySelector("#demo-DotPlot")!
          const scale = [...root.querySelectorAll(".justify-between.tabular-nums > span")].map((
            span,
          ) => span.textContent ?? "")
          const rows = [...root.querySelectorAll<HTMLElement>("li[data-dot-row]")].map((li) => {
            const label = li.firstElementChild!.firstElementChild!.textContent ?? ""
            const value = li.lastElementChild!.textContent ?? ""
            const track = li.querySelector("svg[aria-hidden='true']")!
            const trackBox = track.getBoundingClientRect()
            const band = track.querySelector("[data-band]")!
            const bandBox = band.getBoundingClientRect()
            const bandStyle = getComputedStyle(band)
            const dot = track.querySelector("[data-dot]")
            const dotBox = dot?.getBoundingClientRect()
            const dotStyle = dot ? getComputedStyle(dot) : null
            const halo = track.querySelector("[data-dot-halo]")
            return {
              label,
              value,
              kind: li.dataset.dotRow ?? "",
              muted: li.dataset.muted === "true",
              bandPct: {
                start: round(100 * (bandBox.left - trackBox.left) / trackBox.width),
                width: round(100 * bandBox.width / trackBox.width),
                fill: bandStyle.fill,
              },
              dot: dot && dotBox && dotStyle
                ? {
                  center: round(dotBox.left + dotBox.width / 2 - trackBox.left),
                  expected: round((parseFloat(value) - 5) / 4 * trackBox.width),
                  size: round(dotBox.width),
                  fill: dotStyle.fill,
                  stroke: dotStyle.stroke,
                  halo: halo ? getComputedStyle(halo).fill : null,
                }
                : null,
            }
          })
          const swatch = root.querySelectorAll("ul[role='list']")[1]?.querySelector(
            "span[aria-hidden='true']",
          )
          const swatchBg = swatch ? getComputedStyle(swatch).backgroundColor : ""
          const dots = rows.flatMap((row) => row.dot ? [row] : [])
          const regularDot = dots.find((row) => row.kind === "row" && !row.muted)!
          const mutedDot = dots.find((row) => row.muted)!
          const summaryDot = dots.find((row) => row.kind === "summary")!
          const expectedValues = [7.6, 6.9, 6.4, 6.8, 7.9, 7]
          if (
            scale.join("|") !== "5 h|9 h" ||
            rows.length !== 7 ||
            !rows.some((row) => row.value === "No data") ||
            !rows.some((row) => row.label === "Everyone") ||
            dots.length !== expectedValues.length ||
            dots.some((row, index) =>
              parseFloat(row.value) !== expectedValues[index] ||
              Math.abs(row.dot!.center - row.dot!.expected) > 1
            ) ||
            !(summaryDot.dot!.size > regularDot.dot!.size) ||
            rows.some((row) =>
              Math.abs(row.bandPct.start - 50) > 0.5 ||
              Math.abs(row.bandPct.width - 50) > 0.5 ||
              row.bandPct.fill === "rgba(0, 0, 0, 0)" ||
              row.bandPct.fill !== swatchBg
            ) ||
            regularDot.dot!.fill === mutedDot.dot!.fill ||
            regularDot.dot!.stroke === mutedDot.dot!.stroke ||
            regularDot.dot!.halo !== null ||
            mutedDot.dot!.halo === null ||
            mutedDot.dot!.halo === "rgba(0, 0, 0, 0)"
          ) {
            throw new Error(
              `unexpected DotPlot geometry or paint: ${JSON.stringify({ scale, swatchBg, rows })}`,
            )
          }
          return { scale, swatchBg, rows }
        })
        if (!strict) baseline = JSON.stringify(result)
        else if (JSON.stringify(result) !== baseline) {
          throw new Error(`CSP changed DotPlot: ${baseline} vs ${JSON.stringify(result)}`)
        }
        if (await demo.locator("html[data-blocked-dot-plot]").count()) {
          throw new Error("blocked DotPlot style")
        }
      } finally {
        await context.close()
      }
    }
  }
}

/** Compare painted KPI grids in the server document and interactive guide, with and without CSP. */
async function kpiGridPolicy(page: Page) {
  const browser = page.context().browser()
  if (!browser) throw new Error("the page has no browser")
  for (const javaScriptEnabled of [false, true]) {
    let baseline = ""
    for (const strict of [false, true]) {
      const context = await browser.newContext({ javaScriptEnabled })
      try {
        const demo = await context.newPage()
        if (strict) {
          await demo.addInitScript(() => {
            document.addEventListener("securitypolicyviolation", ({ target }) => {
              if (target instanceof Element && target.closest("#demo-KpiGrid, #demo-Kpi")) {
                document.documentElement.dataset.blockedKpi = "true"
              }
            })
          })
          await demo.route(page.url().split("#")[0], async (route) => {
            const response = await route.fetch()
            await route.fulfill({
              response,
              headers: { ...response.headers(), "content-security-policy": "style-src 'self'" },
            })
          })
        }
        const response = await demo.goto(page.url())
        if (strict && response?.headers()["content-security-policy"] !== "style-src 'self'") {
          throw new Error("missing style policy")
        }
        if (javaScriptEnabled) {
          await demo.locator('html[data-shown-page="charts"]').waitFor({ state: "attached" })
        }
        const result = await demo.evaluate(async () => {
          await document.fonts.ready
          const round = (value: number) => Math.round(value * 10) / 10
          const root = document.querySelector("#demo-KpiGrid")
          if (!root) throw new Error("missing #demo-KpiGrid")
          const grids = [...root.querySelectorAll<HTMLElement>(".grid")]
          const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize)
          const expected = [
            { minWidth: "10rem", minPx: 10 * rootFontSize },
            { minWidth: "16rem", minPx: 16 * rootFontSize },
          ]
          if (grids.length !== expected.length) {
            throw new Error(`expected ${expected.length} KpiGrid elements, got ${grids.length}`)
          }
          const measured = grids.map((grid, index) => {
            const minWidth = grid.dataset.minWidth ?? ""
            const template = getComputedStyle(grid).gridTemplateColumns
            const trackWidths = template === "none"
              ? []
              : template.trim().split(/\s+/).map((track) => round(parseFloat(track)))
            const gridBox = grid.getBoundingClientRect()
            const cards = [...grid.children].map((card) => {
              const box = card.getBoundingClientRect()
              return {
                left: round(box.left - gridBox.left),
                top: round(box.top - gridBox.top),
                width: round(box.width),
                height: round(box.height),
              }
            })
            const firstRowTop = cards[0]?.top ?? 0
            const row1Count = cards.filter((card) => Math.abs(card.top - firstRowTop) <= 1).length
            const rule = expected[index]
            if (
              minWidth !== rule.minWidth ||
              cards.length !== 5 ||
              trackWidths.length < 1 ||
              trackWidths.some((width) => !Number.isFinite(width) || width < rule.minPx - 1) ||
              cards.some((card) => card.width < rule.minPx - 1)
            ) {
              throw new Error(
                `unexpected KpiGrid layout: ${
                  JSON.stringify({
                    minWidth,
                    expectedMin: rule,
                    template,
                    trackWidths,
                    row1Count,
                    cards,
                  })
                }`,
              )
            }
            return { minWidth, trackCount: trackWidths.length, trackWidths, row1Count, cards }
          })
          if (!(measured[0].row1Count > measured[1].row1Count)) {
            throw new Error(
              `expected default KpiGrid to fit more columns than 16rem: ${
                JSON.stringify(measured)
              }`,
            )
          }
          return measured
        })
        if (!strict) baseline = JSON.stringify(result)
        else if (JSON.stringify(result) !== baseline) {
          throw new Error(`CSP changed KpiGrid: ${baseline} vs ${JSON.stringify(result)}`)
        }
        if (await demo.locator("html[data-blocked-kpi]").count()) {
          throw new Error("blocked KpiGrid style")
        }
      } finally {
        await context.close()
      }
    }
  }
}

/**
 * #2292: `LineChart` Y-axis ticks hug the gutter edge next to the plot, its `referenceLabel` sits
 * at the reading end away from the Y-axis, and both `LineChart` and `DonutChart` tooltips stay
 * compact and beside the anchor in both LTR and RTL.
 */
function logicalSidesSpecs(): Spec[] {
  return DIRS.map((dir): Spec => ({
    name: `LineChart and DonutChart${
      on(dir)
    }: Y ticks, reference label and tooltips follow reading direction`,
    pageId: "charts",
    run: async (page) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      if (dir === "rtl") await rightToLeft(page)
      const lineCard = page.locator("#demo-LineChart")
      const lineChart = lineCard.locator(`[data-chart="line"]`).first()
      const linePlot = lineChart.locator("[data-chart-plot]")
      await linePlot.scrollIntoViewIfNeeded()

      const geometry = await lineChart.evaluate((chart) => {
        const plot = chart.querySelector("[data-chart-plot]")!
        const gutter = plot.previousElementSibling!
        const ref = chart.querySelector("[data-chart-reference]")!
        const refLabel = ref.querySelector("span")!
        const plotBox = plot.getBoundingClientRect()
        const gutterBox = gutter.getBoundingClientRect()
        const refBox = ref.getBoundingClientRect()
        const labelBox = refLabel.getBoundingClientRect()
        const ticks = [...gutter.querySelectorAll("span")].map((span) => {
          const rect = span.getBoundingClientRect()
          return { text: span.textContent ?? "", left: rect.left, right: rect.right }
        })
        return {
          plot: { left: plotBox.left, right: plotBox.right },
          gutter: { left: gutterBox.left, right: gutterBox.right },
          ref: { left: refBox.left, right: refBox.right },
          label: { text: refLabel.textContent ?? "", left: labelBox.left, right: labelBox.right },
          ticks,
        }
      })
      if (geometry.ticks.length === 0) throw new Error("LineChart drew no Y-axis ticks")
      const rtl = dir === "rtl"
      const gutterSideOk = rtl
        ? geometry.gutter.left >= geometry.plot.right
        : geometry.gutter.right <= geometry.plot.left
      if (!gutterSideOk) {
        throw new Error(
          `gutter (${geometry.gutter.left}–${geometry.gutter.right}) is on the wrong side of ` +
            `plot (${geometry.plot.left}–${geometry.plot.right}) in ${dir}`,
        )
      }
      for (const tick of geometry.ticks) {
        const gap = rtl
          ? Math.abs(tick.left - geometry.gutter.left)
          : Math.abs(tick.right - geometry.gutter.right)
        if (gap > 1) {
          throw new Error(
            `Y tick "${tick.text}" (${tick.left}–${tick.right}) is ${gap.toFixed(1)}px off ` +
              `the gutter edge next to the plot (${geometry.gutter.left}–${geometry.gutter.right})`,
          )
        }
      }
      if (geometry.label.text !== "Target") {
        throw new Error(`expected reference label "Target", saw "${geometry.label.text}"`)
      }
      const labelGap = rtl
        ? geometry.label.left - geometry.ref.left
        : geometry.ref.right - geometry.label.right
      if (Math.abs(labelGap - 4) > 1.5) {
        throw new Error(
          `reference label "${geometry.label.text}" is ${labelGap.toFixed(1)}px from the ${dir} ` +
            `end of the reference line, expected ~4px`,
        )
      }

      // Check LineChart tooltip is compact, inside chart & viewport, and beside the crosshair.
      const lineTooltip = lineChart.locator("[data-chart-tooltip]")
      await linePlot.focus()
      await lineTooltip.locator("strong").waitFor()
      const lineTip = await lineChart.evaluate((chart) => {
        const chartBox = chart.getBoundingClientRect()
        const tip = chart.querySelector<HTMLElement>("[data-chart-tooltip]")!
        const tipBox = tip.getBoundingClientRect()
        const crossBox = chart.querySelector("[data-chart-crosshair]")!.getBoundingClientRect()
        const anchorX = crossBox.left + crossBox.width / 2
        return {
          hidden: tip.classList.contains("invisible"),
          side: tip.dataset.side ?? "",
          inlineLeft: tip.style.left,
          width: tipBox.width,
          chartWidth: chartBox.width,
          inChart: tipBox.left >= chartBox.left - 0.5 && tipBox.right <= chartBox.right + 0.5 &&
            tipBox.top >= chartBox.top - 0.5 && tipBox.bottom <= chartBox.bottom + 0.5,
          inViewport: tipBox.left >= 0 && tipBox.right <= globalThis.innerWidth &&
            tipBox.top >= 0 && tipBox.bottom <= globalThis.innerHeight,
          expectedLeft: tip.dataset.side === "right" ? anchorX + 12 : anchorX - 12 - tipBox.width,
          actualLeft: tipBox.left,
        }
      })
      if (
        lineTip.hidden || !lineTip.inChart || !lineTip.inViewport ||
        lineTip.width > 256 || lineTip.inlineLeft !== "" ||
        Math.abs(lineTip.actualLeft - lineTip.expectedLeft) > 2
      ) {
        throw new Error(`LineChart tooltip misplaced in ${dir}: ${JSON.stringify(lineTip)}`)
      }

      // Check DonutChart tooltip is compact, inside chart & viewport, and beside its slice anchor.
      const donutChart = page.locator(`#demo-DonutChart [data-chart="donut"]`).first()
      const donutRing = donutChart.locator("[data-chart-ring][tabindex]")
      await donutRing.scrollIntoViewIfNeeded()
      const donutTooltip = donutChart.locator("[data-chart-tooltip]")
      await donutRing.focus()
      await donutTooltip.locator("strong").waitFor()
      const donutTip = await donutChart.evaluate((chart) => {
        const chartBox = chart.getBoundingClientRect()
        const ringBox = chart.querySelector("[data-chart-ring]")!.getBoundingClientRect()
        const tip = chart.querySelector<HTMLElement>("[data-chart-tooltip]")!
        const tipBox = tip.getBoundingClientRect()
        // First slice ("Organic") is 52% of the ring, so its midpoint is at 26% of a turn.
        const turn = 0.26 * 2 * Math.PI
        const radius = (ringBox.width / 2) * (1 + 0.7) / 2
        const anchorX = ringBox.left + ringBox.width / 2 + Math.sin(turn) * radius
        const minLeft = Math.max(chartBox.left, 8)
        const maxLeft = Math.min(chartBox.right, globalThis.innerWidth - 8) - tipBox.width
        const rawLeft = tip.dataset.side === "right" ? anchorX + 12 : anchorX - 12 - tipBox.width
        return {
          hidden: tip.classList.contains("invisible"),
          side: tip.dataset.side ?? "",
          inlineLeft: tip.style.left,
          width: tipBox.width,
          inChart: tipBox.left >= chartBox.left - 0.5 && tipBox.right <= chartBox.right + 0.5 &&
            tipBox.top >= chartBox.top - 0.5 && tipBox.bottom <= chartBox.bottom + 0.5,
          inViewport: tipBox.left >= 0 && tipBox.right <= globalThis.innerWidth &&
            tipBox.top >= 0 && tipBox.bottom <= globalThis.innerHeight,
          expectedLeft: Math.max(minLeft, Math.min(rawLeft, maxLeft)),
          actualLeft: tipBox.left,
        }
      })
      if (
        donutTip.hidden || !donutTip.inChart || !donutTip.inViewport ||
        donutTip.width > 256 || donutTip.inlineLeft !== "" ||
        Math.abs(donutTip.actualLeft - donutTip.expectedLeft) > 2
      ) {
        throw new Error(`DonutChart tooltip misplaced in ${dir}: ${JSON.stringify(donutTip)}`)
      }
      return `${geometry.ticks.length} ticks, Target gap ${labelGap.toFixed(1)}px, ` +
        `line tip ${lineTip.width.toFixed(0)}px (${lineTip.side}), ` +
        `donut tip ${donutTip.width.toFixed(0)}px (${donutTip.side})`
    },
  }))
}

export const specs: readonly Spec[] = [
  {
    name:
      "KpiGrid retains responsive columns and card bounds under style-src 'self' with and without JavaScript",
    pageId: "charts",
    run: kpiGridPolicy,
  },
  {
    name:
      "DotPlot retains dot positions, bands, labels and colours under style-src 'self' with and without JavaScript",
    pageId: "charts",
    run: dotPlotPolicy,
  },
  {
    name:
      "DonutChart retains ring geometry, legend, colours and tooltip updates under style-src 'self' with and without JavaScript",
    pageId: "charts",
    run: donutPolicy,
  },
  {
    name:
      "LineChart retains geometry, labels, colours and updates under style-src 'self' with and without JavaScript",
    pageId: "charts",
    run: linePolicy,
  },
  {
    name:
      "Bars and RankedBars retain widths and colours under style-src 'self' with and without JavaScript",
    pageId: "charts",
    run: barPolicy,
  },
  {
    name: "Bars: every dark palette fill reaches 3:1 against its track",
    pageId: "charts",
    colorScheme: "dark",
    run: async (page) => {
      const chart = page.locator("#demo-Bars table").first()
      await chart.scrollIntoViewIfNeeded()
      const pairs = await chart.locator("svg[width]").evaluateAll((bars) =>
        bars.map((bar) => [
          getComputedStyle(bar.nextElementSibling!).backgroundColor,
          getComputedStyle(bar).backgroundColor,
        ])
      )
      const colors = await paintedRgb(
        page,
        pairs.flatMap(([track, fill]) => [[track], [track, fill]]),
      )
      if (
        pairs.length !== 4 || pairs.some((_, i) => contrast(colors[2 * i], colors[2 * i + 1]) < 3)
      ) {
        throw new Error(`low contrast or missing bars: ${JSON.stringify(pairs)}`)
      }
    },
  },
  ...wrappedLabelSpecs(),
  ...logicalSidesSpecs(),
  labelsApartSpec(320),
  labelsApartSpec(1280),
  lateDataSpec(),
  ...dotPlotPlacementSpecs(),
  ...barsReferenceSpecs(),
  arrowDownSpec("LineChart", "[data-chart-plot]"),
  arrowDownSpec("DonutChart", "[data-chart-ring]"),
  hiddenTableSpec(),
  lineChartTranslatorSpec(),
  ...statsPieceSpecs(),
  ...dependencyGraphSpecs(),
]
