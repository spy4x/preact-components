import type { Locator, Page } from "playwright-core"
import { expectNotCovered } from "@spy4x/preact-playwright"
import { poll } from "../../checks/harness.ts"
import { COPY_BUTTON_CHECKMARK } from "../../checks/ui/shared.ts"
import type { Spec } from "../runner.ts"
import { checkEdges } from "../scroll-region.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { beforeAndAfterHydration, contrast, paintedRgb, withoutScripts } from "./shared.ts"

/** Minimum gap between visible text and the button at the start, middle and end of a scroll. */
function clearance(card: Locator, dir: "ltr" | "rtl") {
  return card.evaluate((node, dir) => {
    const wrap = node.querySelector<HTMLElement>("[data-prose-code]")
    const pre = wrap?.querySelector("pre")
    const control = wrap?.querySelector("[data-prose-copy]")
    if (!wrap || !pre || !control) throw new Error("the code card has no block or no button")
    const before = wrap.getAttribute("dir")
    wrap.dir = dir
    const button = control.getBoundingClientRect()
    const box = pre.getBoundingClientRect()
    const end = pre.scrollWidth - pre.clientWidth
    const style = getComputedStyle(pre)
    if (end <= 0 || style.overflowX !== "auto" || style.direction !== "ltr" || !button.width) {
      throw new Error("expected scrolling LTR code and a visible button")
    }
    // A line that just fit with 16 px of start padding and 48 px for Copy must still fit.
    const available = pre.clientWidth - parseFloat(style.paddingLeft) -
      parseFloat(style.paddingRight)
    if (available !== wrap.offsetWidth - 2 - 16 - 48) {
      throw new Error(`${dir} code has ${available}px inside a ${wrap.offsetWidth}px block`)
    }
    const text = document.createRange()
    text.selectNodeContents(pre)
    const gap = Math.min(...[0, end / 2, end].map((left) => {
      pre.scrollLeft = left
      // A range extends beyond the scrollport. Only its visible part can meet the button.
      const line = text.getBoundingClientRect()
      return dir === "ltr"
        ? button.left - Math.min(box.right, line.right)
        : Math.max(box.left, line.left) - button.right
    }))
    pre.scrollLeft = 0
    if (before === null) wrap.removeAttribute("dir")
    else wrap.setAttribute("dir", before)
    return Math.round(gap)
  }, dir)
}

/** The first copyable code block's height and padding, and whether its button is hidden. */
function codeBlock(page: Page) {
  return page.locator(`[data-e2e="prose-code-copy"] [data-prose-code]`).first().evaluate(
    (wrap) => {
      const pre = wrap.querySelector("pre")
      const button = wrap.querySelector("[data-prose-copy]")
      if (!pre || !button) throw new Error("the copy demo has no code block or no button")
      return {
        height: Math.round(wrap.getBoundingClientRect().height),
        reserved: wrap.clientWidth - pre.offsetWidth,
        paddingTop: getComputedStyle(pre).paddingTop,
        padding: getComputedStyle(pre).padding,
        hidden: button.hasAttribute("hidden"),
        display: getComputedStyle(button).display,
      }
    },
  )
}

/** #982: a code block keeps its room for the copy button whenever scripts run, and none without. */
const noGrowthSpecs: Spec[] = [
  {
    name: "Prose with copyCode at 390 px: a code block keeps its height when its copy button " +
      "hydrates",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const { before } = await beforeAndAfterHydration(page, () => codeBlock(page))
      if (!before.hidden) throw new Error("the copy button showed before hydration")
      await page.locator(`[data-e2e="prose-code-copy"] [data-prose-copy]:not([hidden])`).first()
        .waitFor()
      const after = await codeBlock(page)
      if (before.reserved !== 48 || after.reserved !== before.reserved) {
        throw new Error(`space for Copy before and after: ${before.reserved}, ${after.reserved}`)
      }
      if (after.height !== before.height || after.padding !== before.padding) {
        throw new Error(
          `the block went from ${before.height} px (padding ${before.padding}) to ` +
            `${after.height} px (${after.padding}) when the button showed`,
        )
      }
      // The button sits beside the first line, so the block keeps its usual top padding: no
      // empty band above the code.
      if (after.paddingTop !== "16px") {
        throw new Error(`the block's top padding is ${after.paddingTop} with the button`)
      }
      return `${before.height} px tall with padding ${before.padding}, before and after`
    },
  },
  {
    name: "Prose with copyCode and JavaScript off: the copy button stays hidden and the code " +
      "block keeps its usual padding",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const seen = await withoutScripts(page, codeBlock)
      if (seen.display !== "none") throw new Error(`the button is drawn as ${seen.display}`)
      if (seen.padding !== "16px") throw new Error(`the block's padding is ${seen.padding}`)
      return `button not drawn, padding ${seen.padding}`
    },
  },
]

/** The two scrolling tables of the Prose card. */
const WIDE_TABLES = ["Limits", "Runs per month"]

/** One table region of the Prose card, by its name. */
function tableRegion(page: Page, name: string) {
  return page.locator("#demo-Prose [data-prose-table]")
    .and(page.getByRole("region", { name, exact: true }))
}

/** Scroll a table region in `dir` to a share of its range: 0 is its start and 1 its end. */
function scrollTable(region: Locator, dir: "ltr" | "rtl", share: number) {
  return region.evaluate((box, { dir, share }) => {
    box.setAttribute("dir", dir)
    const end = box.scrollWidth - box.clientWidth
    box.scrollLeft = end * share * (dir === "rtl" ? -1 : 1)
    if (share > 0 && Math.abs(box.scrollLeft) < 14) throw new Error(`only ${end}px to scroll`)
  }, { dir, share })
}

/**
 * Colours along the header row's top padding, above its text: three points of the first column,
 * then the pixel just past it and one clear of its shade.
 */
async function headerColours(region: Locator) {
  await region.evaluate((box) => box.scrollIntoView({ block: "center", behavior: "instant" }))
  const png = (await region.screenshot({ animations: "allow" })).toString("base64")
  return await region.evaluate(async (box, png) => {
    const image = new Image()
    image.src = "data:image/png;base64," + png
    await image.decode()
    const canvas = document.createElement("canvas")
    canvas.width = image.width
    canvas.height = 1
    const ctx = canvas.getContext("2d")
    const cell = box.querySelector("th:first-child")
    if (!ctx || !cell) throw new Error("no canvas or no header cell")
    ctx.drawImage(image, 0, -6)
    const width = Math.round(cell.getBoundingClientRect().width)
    return [3, width >> 1, width - 3, width + 1, width + 24].map((x) => {
      const at = getComputedStyle(box).direction === "rtl" ? image.width - 1 - x : x
      return [...ctx.getImageData(at, 0, 1, 1).data.slice(0, 3)]
    })
  }, png)
}

/** The largest difference of two colours in one RGB channel. */
function colourGap(a: readonly number[], b: readonly number[]) {
  return Math.max(...a.map((value, i) => Math.abs(value - b[i])))
}

const firstColumnSpecs: Spec[] = [
  {
    name: "Prose wide tables at 390 px: every first cell stays at the region's start edge at the " +
      "start, middle and end of the scroll, in LTR and RTL",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      for (const name of WIDE_TABLES) {
        const region = tableRegion(page, name)
        for (const dir of ["ltr", "rtl"] as const) {
          for (const share of [0, 0.5, 1]) {
            await scrollTable(region, dir, share)
            const gaps = await region.evaluate((box, dir) => {
              const edge = box.getBoundingClientRect()
              return Array.from(box.querySelectorAll("tr > :first-child"), (cell) => {
                const at = cell.getBoundingClientRect()
                return Math.round(dir === "rtl" ? edge.right - at.right : at.left - edge.left)
              })
            }, dir)
            if (gaps.length < 3 || gaps.some((gap) => gap !== 0)) {
              throw new Error(`${name}, ${dir}, scrolled ${share}: first cells at ${gaps}px`)
            }
          }
        }
      }
    },
  },
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name:
      `Prose tables at 390 px, ${colorScheme}: nothing shows through the first column, and it ` +
      "has a shade only while the table is scrolled, in LTR and RTL",
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const wide = tableRegion(page, "Limits")
      const fit = tableRegion(page, "Files")
      await page.evaluate(() => document.fonts.ready)
      // A strong colour in the other columns shows wherever they pass behind the first one.
      for (const region of [wide, fit]) {
        await region.locator("th:not(:first-child)").evaluateAll((cells) => {
          for (const cell of cells) cell.style.backgroundColor = "rgb(0 160 0)"
        })
      }
      for (const dir of ["ltr", "rtl"] as const) {
        await scrollTable(fit, dir, 0)
        await scrollTable(wide, dir, 0)
        const [ground, , , ...rest] = await headerColours(wide)
        const [, , , ...fitting] = await headerColours(fit)
        for (const [what, [near, far]] of [["unscrolled", rest], ["fitting", fitting]] as const) {
          if (colourGap(near, far) > 5) {
            throw new Error(`${dir}: the ${what} table has a shade, ${near} beside ${far}`)
          }
        }
        for (const share of [0.5, 1]) {
          await scrollTable(wide, dir, share)
          const [start, middle, end, near, far] = await headerColours(wide)
          for (const colour of [start, middle, end]) {
            if (colourGap(colour, ground) > 2) {
              throw new Error(`${dir}, scrolled ${share}: ${colour} on the ${ground} column`)
            }
          }
          if (colourGap(near, far) <= 5) {
            throw new Error(`${dir}, scrolled ${share}: no shade, ${near} beside ${far}`)
          }
        }
      }
    },
  })),
  {
    name: "Prose wide tables at 390, 320 and 1440 px: an 84-character unbroken name in the first " +
      "column leaves at least 25% of the region to the other columns",
    pageId: "ui",
    run: async (page) => {
      const seen: string[] = []
      for (const width of [390, 320, 1440]) {
        await page.setViewportSize({ width, height: 844 })
        for (const name of WIDE_TABLES) {
          const [column, region] = await tableRegion(page, name).evaluate((box) => {
            const cell = box.querySelector("tbody td")
            if (!cell) throw new Error("the table has no cell")
            cell.textContent = "averylongunbrokenname".repeat(4)
            return [cell.getBoundingClientRect().width, box.clientWidth]
          })
          const left = Math.round((1 - column / region) * 100)
          seen.push(`${name} at ${width}px: ${Math.round(column)} of ${region}px, ${left}% left`)
          if (column > region * 0.75) throw new Error(seen.join("; "))
        }
      }
      return seen.join("; ")
    },
  },
  {
    name: "Prose wide table alone in a shrink-to-fit parent at 320 px stays usable on the page",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 320, height: 844 })
      const region = tableRegion(page, "Limits")
      const [width, available, overflow] = await region.evaluate((box) => {
        const available = box.clientWidth
        const parent = document.createElement("div")
        parent.style.width = "fit-content"
        box.replaceWith(parent)
        parent.append(box)
        const root = document.documentElement
        return [box.clientWidth, available, root.scrollWidth - root.clientWidth]
      })
      if (width < 160 || width > available || overflow > 0) {
        throw new Error(`table occupies ${width}px of ${available}px, page overflow ${overflow}px`)
      }
    },
  },
  ...[390, 1440].map((width): Spec => ({
    name:
      `Prose wide table at ${width} px: Tab from the end of the scroll brings a link in the second ` +
      "column out from under the first, in LTR and RTL",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width, height: 844 })
      const region = tableRegion(page, "Limits")
      if (width === 1440) {
        await region.evaluate((box) => {
          box.style.width = "384px"
          const first = box.querySelector("tbody td")
          if (!first) throw new Error("the table has no cell")
          first.textContent = "averylongunbrokenname".repeat(4)
        })
      }
      await region.locator("tbody td:nth-child(2)").first().evaluate((cell) => {
        // At the column's start, so the end of the scroll puts the link under the first column.
        cell.removeAttribute("align")
        cell.innerHTML = '<a href="#guide-prose-limits">20 attempts</a>'
      })
      await page.evaluate(() => document.fonts.ready)
      const link = region.getByRole("link", { name: "20 attempts", exact: true })
      // `expectNotCovered` scrolls its target into view first, which would hide a failure here.
      const reachable = () =>
        link.evaluate((node) => {
          const box = node.getBoundingClientRect()
          const y = box.y + box.height / 2
          return [box.left + 1, box.right - 1].every((x) =>
            document.elementFromPoint(x, y) === node
          )
        })
      for (const dir of ["ltr", "rtl"] as const) {
        // A plain focus starts the guide's smooth page scroll. It can outlast the centring below and
        // leave the link under the page header.
        await region.evaluate((box) => box.focus({ preventScroll: true }))
        await scrollTable(region, dir, 1)
        if (width === 1440) {
          const column = await region.locator("tbody td").first().evaluate((cell) =>
            cell.getBoundingClientRect().width
          )
          if (column > 384 * 0.75) throw new Error(`${dir}: first column takes ${column} of 384px`)
        }
        await region.evaluate((box) => box.scrollIntoView({ block: "center", behavior: "instant" }))
        if (await reachable()) throw new Error(`${dir}: the link is not under the first column`)
        await page.keyboard.press("Tab")
        await link.and(page.locator(":focus")).waitFor()
        // Focus can arrive before the browser finishes scrolling the link into view.
        if (!await poll(reachable, 2_000)) {
          throw new Error(`${dir}: the first column covers the focused link`)
        }
        await expectNotCovered(link)
      }
    },
  })),
  {
    name: "Prose tables with a spanning cell or a single column keep their first cells in the flow",
    pageId: "ui",
    run: async (page) => {
      const region = tableRegion(page, "Limits")
      await region.waitFor()
      const seen = await region.evaluate((box) => {
        const original = box.innerHTML
        const positions = (change: (table: HTMLTableElement) => void) => {
          box.innerHTML = original
          const table = box.querySelector("table")
          if (!table) throw new Error("the region has no table")
          change(table)
          const cells = Array.from(table.rows, (row) => getComputedStyle(row.cells[0]).position)
          return [...new Set(cells)].join()
        }
        return {
          plain: positions(() => {}),
          colspan: positions((table) => {
            table.rows[1].deleteCell(1)
            table.rows[1].cells[0].colSpan = 2
          }),
          rowspan: positions((table) => {
            table.rows[2].deleteCell(0)
            table.rows[1].cells[0].rowSpan = 2
          }),
          single: positions((table) => {
            for (const row of table.rows) while (row.cells.length > 1) row.deleteCell(1)
          }),
        }
      })
      const text = JSON.stringify(seen)
      if (
        text !== '{"plain":"sticky","colspan":"static","rowspan":"static","single":"static"}'
      ) {
        throw new Error(`first cells: ${text}`)
      }
    },
  },
]

export const specs: readonly Spec[] = [
  ...noGrowthSpecs,
  ...firstColumnSpecs,
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name:
      `Prose picture links, ${colorScheme}: Tab rings the image, hover dims it, text stays inline`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      const article = page.locator("#demo-Prose .pc-prose").first()
      await article.evaluate(async (node) => {
        const src = "data:image/svg+xml," +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="600">' +
              '<rect width="100%" height="100%" fill="teal"/></svg>',
          )
        node.innerHTML = `<p><a href="#text">Text</a>
          <a href="#icon">More <svg aria-hidden="true" width="16" height="16"></svg></a>
          <a href="#inline"><img class="inline" src="${src}" width="16" alt="">Read</a>
          <a href="#badge"><img class="inline-block" src="${src}" width="16" alt="">Badge</a>
          <a href="#mixed"><img src="${src}" width="16" alt=""><span>Details</span></a></p>
          <p><a href="#small"><img src="${src}" width="160" alt="Preview"></a></p>
          <p><a href="#wide"><img src="${src}" alt="Full view"></a></p>`
        await Promise.all(Array.from(node.querySelectorAll("img"), (image) => image.decode()))
      })
      const text = article.locator("p:first-child a")
      if (
        await text.evaluateAll((links) =>
          links.length !== 5 || links.some((a) => getComputedStyle(a).display !== "inline")
        )
      ) {
        throw new Error("a link with text left the line")
      }
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 844 })
        await text.last().focus()
        for (const size of ["small", "wide"]) {
          await page.keyboard.press("Tab")
          const link = article.locator(`a[href="#${size}"]:focus-visible`)
          await link.evaluate((a, size) => {
            const image = a.querySelector("img")!
            const box = a.getBoundingClientRect()
            const picture = image.getBoundingClientRect()
            const style = getComputedStyle(a)
            const expected = size === "small" ? 160 : a.parentElement!.getBoundingClientRect().width
            if (
              a.getClientRects().length !== 1 || box.x !== picture.x || box.y !== picture.y ||
              box.height !== picture.height || box.width !== expected ||
              box.width !== picture.width ||
              style.borderRadius !== getComputedStyle(image).borderRadius ||
              !style.boxShadow.includes("0px 0px 0px 4px")
            ) {
              throw new Error(
                `focus ring ${box.width}×${box.height} around ${picture.width}×${picture.height}: ${style.boxShadow}`,
              )
            }
          }, size)
          await link.hover()
          if (await link.locator("img").evaluate((img) => getComputedStyle(img).opacity === "1")) {
            throw new Error("hovering the picture link gives no cue")
          }
        }
      }
      await axeCleanIn(page, "#demo-Prose .pc-prose p")
    },
  })),
  {
    name: "Prose at 390 px honors right and center column alignment in LTR and RTL",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const table = page.getByRole("region", { name: "Limits", exact: true }).locator("table")
      for (const dir of ["ltr", "rtl"]) {
        const rows = await table.evaluate((table, dir) => {
          table.setAttribute("dir", dir)
          return Array.from(
            table.querySelectorAll("tr"),
            (row) => Array.from(row.cells, (cell) => getComputedStyle(cell).textAlign).join(","),
          )
        }, dir)
        if (rows.length < 2 || rows.some((row) => row !== "start,right,center,start")) {
          throw new Error(`${dir} column alignment: ${rows.join(" / ")}`)
        }
      }
    },
  },
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name:
      `Prose tables at 390 px, ${colorScheme}: only edges hiding columns are shaded in LTR and RTL`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const regions = page.locator("#demo-Prose [data-prose-table]")
      const wide = regions.and(page.getByRole("region", { name: "Limits", exact: true }))
      const fit = regions.and(page.getByRole("region", { name: "Files", exact: true }))
      await wide.getByText("https://hooks.example.com/jobs/failed").waitFor()
      await page.evaluate(() => document.fonts.ready)
      // Keep the real widths, but remove text, rules and chips from the pixel samples.
      await regions.locator("tr").evaluateAll((rows) => {
        for (const row of rows) row.style.visibility = "hidden"
      })
      for (const dir of ["ltr", "rtl"]) {
        const rtl = dir === "rtl"
        const end = await wide.evaluate((box, dir) => {
          box.setAttribute("dir", dir)
          box.scrollLeft = 0
          return (box.scrollWidth - box.clientWidth) * (dir === "rtl" ? -1 : 1)
        }, dir)
        if (Math.abs(end) < 64) throw new Error(`only ${end}px to scroll in ${dir}`)
        await checkEdges(wide, rtl, !rtl)
        await wide.evaluate((box, end) => box.scrollLeft = end / 2, end)
        await checkEdges(wide, true, true)
        await fit.evaluate((box, dir) => box.setAttribute("dir", dir), dir)
        if (await fit.evaluate((box) => box.scrollWidth > box.clientWidth)) {
          throw new Error(`the Files table does not fit in ${dir}`)
        }
        await checkEdges(fit, false, false)
        await wide.evaluate((box, end) => box.scrollLeft = end, end)
        await checkEdges(wide, !rtl, rtl)
      }
      await wide.evaluate((box) => {
        box.style.minHeight = "32px"
        box.replaceChildren()
      })
      for (const dir of ["ltr", "rtl"]) {
        await wide.evaluate((box, dir) => box.setAttribute("dir", dir), dir)
        await checkEdges(wide, false, false)
      }
    },
  })),
  ...(["light", "dark"] as const).map((palette): Spec => ({
    name: `Prose on a phone, ${palette}: inline code wraps at underscores without changing the ` +
      "selection or pushing a heading link off screen",
    pageId: "ui",
    colorScheme: palette,
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const article = page.locator("#demo-Prose .pc-prose").first()
      await page.evaluate(() => document.fonts.ready)
      const code = article.locator("td code").filter({ hasText: "JOB_KEEP_DAYS" })
      const lines = await code.evaluate((node) => {
        const range = document.createRange()
        range.selectNodeContents(node)
        const selection = document.getSelection()!
        selection.removeAllRanges()
        selection.addRange(range)
        const copied = selection.toString()
        selection.removeAllRanges()
        if (copied !== "JOB_KEEP_DAYS") throw new Error(`selected "${copied}"`)
        const rows = new Map<number, string>()
        for (const text of node.childNodes) {
          if (!(text instanceof Text)) continue
          for (let i = 0; i < text.length; i++) {
            range.setStart(text, i)
            range.setEnd(text, i + 1)
            const top = range.getBoundingClientRect().top
            rows.set(top, (rows.get(top) ?? "") + text.data[i])
          }
        }
        return [...rows.values()]
      })
      if (lines.join("|") !== "JOB_KEEP_|DAYS") throw new Error(`code lines: ${lines}`)

      await page.setViewportSize({ width: 360, height: 844 })
      const link = article.locator('a[href="#guide-prose-alerts"]')
      await link.focus()
      const box = await link.boundingBox()
      if (!box || box.x < 0 || box.x + box.width > 360) throw new Error("heading link off screen")
      await axeCleanIn(page, "#guide-prose-alerts, a[href='#guide-prose-alerts']")
    },
  })),
  ...(["light", "dark"] as const).map((palette): Spec => ({
    name: `Prose on a 390 px phone, ${palette}: a long code line keeps its words whole and ` +
      "scrolls inside the block, inline code and the block stand off the canvas, and axe finds " +
      "nothing",
    pageId: "ui",
    colorScheme: palette,
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const article = page.locator("#demo-Prose .pc-prose").first()
      const block = article.locator("pre").first()
      const inline = article.locator("p > code").first()
      await block.scrollIntoViewIfNeeded()
      const seen = await article.evaluate((node) => {
        const pre = node.querySelector("pre")
        const code = node.querySelector("p > code")
        if (!pre?.parentElement || !code) return null
        const probe = document.createElement("span")
        probe.style.backgroundColor = "var(--color-canvas)"
        node.append(probe)
        const canvas = getComputedStyle(probe).backgroundColor
        probe.remove()
        const style = getComputedStyle(pre)
        const content = pre.clientHeight - parseFloat(style.paddingTop) -
          parseFloat(style.paddingBottom)
        return {
          canvas,
          whiteSpace: style.whiteSpace,
          scrolls: pre.scrollWidth > pre.clientWidth,
          lines: Math.round(content / parseFloat(style.lineHeight)),
          block: getComputedStyle(pre.parentElement).backgroundColor,
          chip: getComputedStyle(code).backgroundColor,
          chipBorder: getComputedStyle(code).borderTopWidth,
        }
      })
      if (!seen) throw new Error("the Prose demo has no code block or no inline code")
      if (seen.whiteSpace !== "pre" || seen.lines !== 1) {
        throw new Error(
          `the one-line block wraps: white-space ${seen.whiteSpace}, ${seen.lines} lines`,
        )
      }
      if (!seen.scrolls) throw new Error("the long line does not scroll inside its block")
      if (seen.block === seen.canvas || seen.block !== seen.chip) {
        throw new Error(`block ${seen.block}, chip ${seen.chip}, canvas ${seen.canvas}`)
      }
      if (seen.chip === seen.canvas || seen.chipBorder === "0px") {
        throw new Error(
          `inline code is ${seen.chip} with a ${seen.chipBorder} border on ${seen.canvas}`,
        )
      }
      await inline.waitFor()
      // The article without its tables: at this width their far cells sit scrolled out of their
      // region, where axe cannot read a colour; the table regions have their own specs.
      await axeCleanIn(page, "#demo-Prose .pc-prose > :not([data-prose-table])")
      return `block ${seen.block}, chip ${seen.chip}, canvas ${seen.canvas}, one line that scrolls`
    },
  })),
  ...(["light", "dark"] as const).map((palette): Spec => ({
    name: `Prose with copyCode, ${palette}: Tab goes from a code block to its named copy button, ` +
      "which shows a focus ring, copies the block's text without its final newline and " +
      "announces it, and a long line scrolls inside the block and stays clear of the button",
    pageId: "ui",
    colorScheme: palette,
    run: async (page) => {
      const card = page.locator(`[data-e2e="prose-code-copy"]`)
      const block = card.locator("pre")
      const button = card.getByRole("button", { name: "Copy", exact: true })
      const status = card.locator("[data-prose-copy-status]")
      // The guide's two commands, without the newline the Markdown renderer ends a block with,
      // so a pasted command waits for Enter.
      const text = "deno add jsr:@spy4x/preact-ui\n" +
        "deno task dev --port=8000 --watch=static/,routes/ --env-file=.env.local"
      // The clipboard is replaced, so the spec reads what reached it and decides whether it works.
      await page.evaluate(() => {
        const state = globalThis as { __copyWorks?: boolean; __copied?: string[] }
        state.__copyWorks = true
        state.__copied = []
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: {
            writeText: (copied: string) => {
              state.__copied?.push(copied)
              return state.__copyWorks ? Promise.resolve() : Promise.reject(new Error("denied"))
            },
          },
        })
        document.execCommand = () => false
      })
      await button.waitFor()

      const wide = await block.evaluate((pre) => {
        const style = getComputedStyle(pre)
        const content = pre.clientHeight - parseFloat(style.paddingTop) -
          parseFloat(style.paddingBottom)
        return {
          scrolls: pre.scrollWidth > pre.clientWidth,
          lines: Math.round(content / parseFloat(style.lineHeight)),
        }
      })
      if (!wide.scrolls) throw new Error("the long line does not scroll inside its block")
      if (wide.lines !== 2) throw new Error(`two commands take ${wide.lines} lines: one wrapped`)
      await page.setViewportSize({ width: 390, height: 844 })
      const article = page.locator("#demo-Prose .pc-prose").first()
      const gaps = {
        "left-to-right": Math.min(await clearance(article, "ltr"), await clearance(card, "ltr")),
        "right-to-left": Math.min(await clearance(article, "rtl"), await clearance(card, "rtl")),
      }
      for (const [dir, gap] of Object.entries(gaps)) {
        if (!(gap >= 0)) {
          throw new Error(`on a ${dir} page the copy button covers the scrolled text by ${-gap} px`)
        }
      }

      await block.focus()
      await page.keyboard.press("Tab")
      await button.and(page.locator(":focus")).waitFor()
      const ring = await button.evaluate((element) => getComputedStyle(element).boxShadow)
      if (ring === "none" || !ring.includes("inset")) {
        throw new Error(`the copy button needs an inset focus ring, got: ${ring}`)
      }

      await page.keyboard.press("Enter")
      await status.filter({ hasText: /^Copied$/ }).waitFor()
      const copied = await page.evaluate(() => (globalThis as { __copied?: string[] }).__copied)
      if (JSON.stringify(copied) !== JSON.stringify([text])) {
        throw new Error(`the clipboard got ${JSON.stringify(copied)}`)
      }

      await page.evaluate(() => (globalThis as { __copyWorks?: boolean }).__copyWorks = false)
      await page.keyboard.press("Enter")
      await status.filter({ hasText: /^Couldn't copy$/ }).waitFor()
      await axeCleanIn(page, `[data-e2e="prose-code-copy"]`)
      return `ring ${ring}, ${wide.lines} lines tall, scrolled text ${gaps["left-to-right"]} px ` +
        `clear of the button, ${gaps["right-to-left"]} px on a right-to-left page`
    },
  })),
  ...(["light", "dark"] as const).map((palette): Spec => ({
    name: `Prose with copyCode, ${palette}: copy button matches IconCopy, hovers distinctly, ` +
      "colours copied state in text-success at 3:1 or better, and meets target sizes",
    pageId: "ui",
    colorScheme: palette,
    run: async (page) => {
      await page.addStyleTag({ content: "*, *::before, *::after { transition: none !important; }" })
      const card = page.locator(`[data-e2e="prose-code-copy"]`)
      const button = card.getByRole("button", { name: "Copy", exact: true })
      await button.waitFor()

      await page.setViewportSize({ width: 390, height: 844 })
      const phoneBox = await button.boundingBox()
      await page.setViewportSize({ width: 1440, height: 900 })
      const desktopBox = await button.boundingBox()
      if (!phoneBox || phoneBox.width < 44 || phoneBox.height < 44) {
        throw new Error(`390 px copy button is ${JSON.stringify(phoneBox)}, wanted >= 44x44`)
      }
      if (!desktopBox || desktopBox.width < 36 || desktopBox.height < 36) {
        throw new Error(`1440 px copy button is ${JSON.stringify(desktopBox)}, wanted >= 36x36`)
      }

      const idle = await button.evaluate((node) => {
        const svg = node.querySelector("svg:nth-child(1)")
        const rect = svg?.querySelector("rect")
        const path = svg?.querySelector("path")
        const probe = (prop: "color" | "backgroundColor", value: string) => {
          const span = document.createElement("span")
          span.style[prop] = value
          node.parentElement!.append(span)
          const colour = getComputedStyle(span)[prop]
          span.remove()
          return colour
        }
        return {
          rectWidth: rect?.getAttribute("width"),
          rectHeight: rect?.getAttribute("height"),
          strokeWidth: svg?.getAttribute("stroke-width"),
          path: path?.getAttribute("d"),
          surface: getComputedStyle(node.parentElement!).backgroundColor,
          track: probe("backgroundColor", "var(--color-track)"),
          hover: probe("backgroundColor", "var(--color-hover)"),
          success: probe("color", "var(--color-success)"),
        }
      })
      if (idle.rectWidth !== "13" || idle.rectHeight !== "13" || idle.strokeWidth !== "2") {
        throw new Error(`idle copy glyph attrs ${JSON.stringify(idle)}, wanted 13x13 stroke 2`)
      }

      await button.hover()
      const hoverFill = await button.evaluate((node) => getComputedStyle(node).backgroundColor)
      const expectedHover = palette === "light" ? idle.track : idle.hover
      if (hoverFill !== expectedHover || hoverFill === idle.surface) {
        throw new Error(
          `in ${palette}, hover fill was ${hoverFill}; expected ${expectedHover} and distinct ` +
            `from surface ${idle.surface}`,
        )
      }

      await page.mouse.move(0, 0)
      await page.evaluate(() => {
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: { writeText: () => Promise.resolve() },
        })
        document.execCommand = () => false
      })
      await button.evaluate((node) => (node as HTMLElement).click())
      await card.locator(`[data-prose-copy][data-status="copied"]`).waitFor()
      const copied = await button.evaluate((node) => {
        const check = node.querySelector("svg:nth-child(2)")
        return {
          color: getComputedStyle(node).color,
          ground: getComputedStyle(node).backgroundColor,
          checkDisplay: check ? getComputedStyle(check).display : null,
          checkPath: check?.querySelector("path")?.getAttribute("d") ?? null,
        }
      })
      if (copied.checkDisplay !== "block" || copied.checkPath !== COPY_BUTTON_CHECKMARK) {
        throw new Error(`copied icon state: ${JSON.stringify(copied)}`)
      }
      const [fg, surfaceRgb, hoverRgb] = await paintedRgb(page, [
        [copied.color],
        [copied.ground],
        [expectedHover],
      ])
      const onSurface = contrast(fg, surfaceRgb)
      const onHover = contrast(fg, hoverRgb)
      if (copied.color !== idle.success || onSurface < 3 || onHover < 3) {
        throw new Error(
          `copied colour ${copied.color} (expected ${idle.success}), contrast ${
            onSurface.toFixed(2)
          }:1 on surface and ${onHover.toFixed(2)}:1 on hover in ${palette}`,
        )
      }
      return `390px ${phoneBox.width}x${phoneBox.height}, 1440px ${desktopBox.width}x${desktopBox.height}, ` +
        `hover ${hoverFill}, copied ${onSurface.toFixed(2)}:1/${onHover.toFixed(2)}:1`
    },
  })),
]
