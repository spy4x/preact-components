import { AxeBuilder } from "@axe-core/playwright"
import type { Page } from "playwright-core"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

/** How one line of text in the long-titled header is drawn. */
interface DrawnText {
  /** The box's height in lines of its own line height. */
  lines: number
  /** Whether text is cut: the content runs past the box down or sideways. */
  cut: boolean
}

/** What the layout spec reads off the `PageHeader` card's long-titled header. */
interface PageHeaderLayout {
  title: DrawnText
  subtitle: DrawnText
  /** Whether the actions sit on the title's row: their box and the heading's overlap vertically. */
  actionsOnTitleRow: boolean
  /** Whether the actions start right of the heading's box. */
  actionsRightOfTitle: boolean
  /** How far the header's right edge runs past the viewport, in pixels; above 0 is off-screen. */
  pastViewport: number
  /** The smallest side among the back arrow, the primary action and the menu trigger, in pixels. */
  smallestTarget: number
  /** The primary action's label width in pixels. */
  labelWidth: number
}

/** Read the long-titled header of the `PageHeader` card at the page's current width. */
async function pageHeaderLayout(page: Page): Promise<PageHeaderLayout> {
  const heading = page.locator(`#demo-PageHeader [data-e2e="page-header-long-title"]`)
  return await heading.evaluate((h1) => {
    const header = h1.closest("header")
    const actions = header?.lastElementChild
    const title = h1.querySelector("span")
    const subtitle = h1.parentElement?.querySelector("p")
    if (!header || !actions || actions.contains(h1) || !title || !subtitle) {
      throw new Error("the long-titled header has no title, subtitle or actions")
    }
    const drawn = (element: HTMLElement) => ({
      lines: Math.round(
        element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight),
      ),
      cut: element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth,
    })
    const box = h1.getBoundingClientRect()
    const row = actions.getBoundingClientRect()
    const controls = [
      header.querySelector(`[data-e2e="page-back"]`),
      actions.querySelector(`button:not([aria-haspopup])`),
      actions.querySelector(`button[aria-haspopup="menu"]`),
    ].map((control) => control?.getBoundingClientRect())
    const label = actions.querySelector(`button:not([aria-haspopup]) span`)
    return {
      title: drawn(title),
      subtitle: drawn(subtitle),
      actionsOnTitleRow: row.top < box.bottom && row.bottom > box.top,
      actionsRightOfTitle: row.left >= box.right,
      pastViewport: Math.ceil(
        header.getBoundingClientRect().right - document.documentElement.clientWidth,
      ),
      smallestTarget: Math.min(
        ...controls.map((control) => control ? Math.min(control.width, control.height) : 0),
      ),
      labelWidth: label ? label.getBoundingClientRect().width : -1,
    }
  })
}

/** Throws with what was seen when `ok` is false. */
function expectThat(what: string, ok: boolean, seen: unknown): void {
  if (!ok) throw new Error(`${what}: ${JSON.stringify(seen)}`)
}

/**
 * How far, in pixels, the centres of the mark and of each control sit from the centre of the
 * title's first line, and how tall the header is next to one line of its title, for the
 * `PageHeader` card's header whose title carries `titleDataE2E`.
 */
async function lineUp(
  page: Page,
  titleDataE2E: string,
): Promise<{ offsets: Record<string, number>; height: number; titleLine: number }> {
  const heading = page.locator(`#demo-PageHeader [data-e2e="${titleDataE2E}"]`)
  return await heading.evaluate((h1) => {
    const header = h1.closest("header")
    const title = h1.querySelector("span")
    if (!header || !title) throw new Error("the header has no title")
    const titleLine = parseFloat(getComputedStyle(title).lineHeight)
    const lineCentre = title.getBoundingClientRect().top + titleLine / 2
    const parts = {
      mark: header.querySelector(`[data-e2e="page-header-dot"]`),
      back: header.querySelector(`[data-e2e="page-back"]`),
      menu: header.querySelector(`button[aria-haspopup="menu"]`),
    }
    const offsets: Record<string, number> = {}
    for (const [name, part] of Object.entries(parts)) {
      if (!part) continue
      const box = part.getBoundingClientRect()
      offsets[name] = Math.round((box.top + box.height / 2 - lineCentre) * 10) / 10
    }
    return { offsets, height: header.getBoundingClientRect().height, titleLine }
  })
}

/**
 * At `width`, a small mark, the back arrow and the menu of a header with a one-line title and a
 * subtitle are centred on the title's first line, and a header with a mark and no controls stays
 * one title line tall, with its mark centred on that line.
 */
async function expectLinedUp(page: Page, width: number): Promise<string> {
  await page.setViewportSize({ width, height: 900 })
  await page.locator(`#demo-PageHeader`).scrollIntoViewIfNeeded()
  const marked = await lineUp(page, "page-header-marked")
  expectThat(
    `at ${width} px the mark, the back arrow and the menu are centred on the title's first line`,
    ["mark", "back", "menu"].every((name) => Math.abs(marked.offsets[name] ?? 99) <= 1),
    marked,
  )
  const plain = await lineUp(page, "page-header-plain")
  expectThat(
    `at ${width} px a header without controls is one title line tall, its mark centred on it`,
    Math.abs(plain.height - plain.titleLine) <= 0.5 && Math.abs(plain.offsets.mark ?? 99) <= 1,
    plain,
  )
  const slot = await page.locator(`#demo-PageHeader [data-e2e="page-header-slot"]`)
    .evaluate((h1) => {
      const centre = (box: DOMRect) => box.top + box.height / 2
      const edit = h1.querySelector("button")?.getBoundingClientRect()
      const menu = h1.closest("header")?.querySelector(`button[aria-haspopup="menu"]`)
        ?.getBoundingClientRect()
      return edit && menu ? Math.round((centre(menu) - centre(edit)) * 10) / 10 : 99
    })
  expectThat(
    `at ${width} px the menu is centred on the heading slot's button`,
    Math.abs(slot) <= 1,
    slot,
  )
  return `${width} px: offsets ${JSON.stringify(marked.offsets)}, header without controls ` +
    `${plain.height} px, heading slot ${slot} px`
}

/**
 * The `PageHeader` card's long title and subtitle at `width` (#579, #1260, #1274): the title is
 * cut short with an ellipsis after `lines` lines, the subtitle is drawn in full on more lines than
 * that, and the primary action with the More actions menu sit inside the window: right of the title
 * on its row, or below it when `actionsBelow` is set.
 */
async function measure(
  page: Page,
  width: number,
  lines: number,
  actionsBelow: boolean,
): Promise<PageHeaderLayout> {
  await page.setViewportSize({ width, height: 900 })
  await page.locator(`#demo-PageHeader`).scrollIntoViewIfNeeded()
  const layout = await pageHeaderLayout(page)
  expectThat(`at ${width} px New task is visible`, layout.labelWidth > 1, layout)
  expectThat(
    `at ${width} px the long title is cut after ${lines} line(s)`,
    layout.title.lines === lines && layout.title.cut,
    layout.title,
  )
  expectThat(
    `at ${width} px the long subtitle is drawn in full on more than ${lines} line(s)`,
    layout.subtitle.lines > lines && !layout.subtitle.cut,
    layout.subtitle,
  )
  expectThat(
    `at ${width} px the actions sit ${
      actionsBelow ? "below" : "right of"
    } the title, in the window`,
    layout.actionsOnTitleRow === !actionsBelow &&
      (actionsBelow || layout.actionsRightOfTitle) && layout.pastViewport <= 0,
    layout,
  )
  return layout
}

/** How wide a header's heading is next to what it holds and to its column, in pixels. */
interface HeadingWidth {
  heading: number
  content: number
  column: number
  /** How far the heading sits from the column's start edge: the left, or the right in RTL. */
  fromStart: number
}

/**
 * Focuses the `PageHeader` card's heading tagged `titleDataE2E` as a route change does (#1053) and
 * measures it: the focus ring is drawn around its box, so that box is what a person sees ringed.
 * The content is the title's words, or the heading slot's button.
 */
async function headingWidth(page: Page, titleDataE2E: string): Promise<HeadingWidth> {
  const heading = page.locator(`#demo-PageHeader [data-e2e="${titleDataE2E}"]`)
  return await heading.evaluate((h1) => {
    h1.setAttribute("tabindex", "-1")
    h1.focus()
    const column = h1.parentElement
    const slot = h1.querySelector("button")
    const range = document.createRange()
    // The span's text, not the span: a range over an element measures the element's box.
    range.selectNodeContents(h1.querySelector("span") ?? h1)
    const content = (slot ?? range).getBoundingClientRect()
    if (!column || content.width === 0) throw new Error("the heading has no column or content")
    const box = h1.getBoundingClientRect()
    const edge = column.getBoundingClientRect()
    h1.removeAttribute("tabindex")
    return {
      heading: Math.round(box.width),
      content: Math.round(Math.min(content.width, edge.width)),
      column: Math.round(edge.width),
      fromStart: Math.round(
        getComputedStyle(column).direction === "rtl"
          ? edge.right - box.right
          : box.left - edge.left,
      ),
    }
  })
}

/** How a wrapped `dir="auto"` child inside the heading slot lines up against the page. */
interface HeadingSlotSide {
  /** Computed `text-align` on the heading element (absolute `"left"` or `"right"`, not `"start"`). */
  textAlign: string
  /** Computed `text-align-last` on the heading element (absolute `"left"` or `"right"`). */
  textAlignLast: string
  /** Number of wrapped lines drawn by the probe. */
  lines: number
  /** Distance from each line to the page's start edge (left in LTR, right in RTL), in pixels. */
  offsets: number[]
  /** Unused horizontal room on each line, so any flip to the opposite side moves visibly. */
  slacks: number[]
}

/**
 * Checks that the `PageHeader` card's heading slot takes the page's absolute side (`left` in LTR,
 * `right` in RTL) rather than logical `start`, by reading the heading's computed alignment and
 * placing a temporary two-line `dir="auto"` opposite-script child inside it (#1763). A soft wrap
 * ensures line 1 obeys `text-align` and line 2 obeys `text-align-last`.
 */
async function headingSlotSide(page: Page, text: string): Promise<HeadingSlotSide> {
  const heading = page.locator(`#demo-PageHeader [data-e2e="page-header-slot"]`)
  return await heading.evaluate((h1, words) => {
    const column = h1.parentElement
    if (!column) throw new Error("the heading slot has no column")
    const rightToLeft = getComputedStyle(column).direction === "rtl"
    const style = getComputedStyle(h1)
    const probe = document.createElement("span")
    probe.setAttribute("dir", "auto")
    probe.style.cssText = "display: block; white-space: nowrap"
    probe.textContent = words
    h1.append(probe)
    try {
      const range = document.createRange()
      range.selectNodeContents(probe)
      const singleLine = range.getBoundingClientRect().width
      probe.style.cssText = `display: block; width: ${Math.floor(singleLine * 0.75)}px`
      const box = probe.getBoundingClientRect()
      const lineHeight = parseFloat(getComputedStyle(probe).lineHeight)
      const rows = new Map<number, { left: number; right: number }>()
      for (const rect of range.getClientRects()) {
        if (rect.width === 0) continue
        const index = Math.floor((rect.top + rect.height / 2 - box.top) / lineHeight)
        const row = rows.get(index) ?? { left: rect.left, right: rect.right }
        rows.set(index, {
          left: Math.min(row.left, rect.left),
          right: Math.max(row.right, rect.right),
        })
      }
      const lines = [...rows.entries()].sort(([a], [b]) => a - b).map(([, row]) => row)
      return {
        textAlign: style.textAlign,
        textAlignLast: style.textAlignLast,
        lines: lines.length,
        offsets: lines.map((row) =>
          Math.round(rightToLeft ? box.right - row.right : row.left - box.left)
        ),
        slacks: lines.map((row) => Math.round(box.width - (row.right - row.left))),
      }
    } finally {
      probe.remove()
    }
  }, text)
}

export const specs: readonly Spec[] = [
  {
    name: "PageHeader's heading slot takes the page's absolute side in LTR and RTL, not logical " +
      "start, so opposite-script content inside it aligns with the page",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const card = page.locator(`#demo-PageHeader`)
      await card.scrollIntoViewIfNeeded()
      const cases = [
        { direction: "ltr", side: "left", text: "التصميم التقويم" },
        { direction: "rtl", side: "right", text: "Design system" },
      ] as const
      const seen: string[] = []
      try {
        for (const { direction, side, text } of cases) {
          await card.evaluate((element, dir) => element.setAttribute("dir", dir), direction)
          const result = await headingSlotSide(page, text)
          expectThat(
            `in ${direction} the heading slot computes text-align and text-align-last to ${side}`,
            result.textAlign === side && result.textAlignLast === side,
            result,
          )
          expectThat(
            `in ${direction} the opposite-script heading slot probe wraps across two lines with room`,
            result.lines === 2 && result.slacks.every((slack) => slack >= 20),
            result,
          )
          expectThat(
            `in ${direction} every line of the opposite-script heading slot starts on the ${side}`,
            result.offsets.every((offset) => Math.abs(offset) <= 1),
            result,
          )
          seen.push(
            `${direction}: ${result.textAlign}/${result.textAlignLast}, ` +
              `offsets ${JSON.stringify(result.offsets)}`,
          )
        }
      } finally {
        await card.evaluate((element) => element.removeAttribute("dir"))
      }
      return seen.join("; ")
    },
  },
  {
    name: "PageHeader at 1440 px: a focused short heading, plain or a slot, is as wide as its " +
      "text and sits at the page's start in both directions, and a long one fills its column",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const card = page.locator(`#demo-PageHeader`)
      await card.scrollIntoViewIfNeeded()
      const seen: string[] = []
      for (const direction of ["ltr", "rtl"]) {
        await card.evaluate((element, dir) => element.setAttribute("dir", dir), direction)
        for (
          const titleDataE2E of ["page-header-plain", "page-header-marked", "page-header-slot"]
        ) {
          const width = await headingWidth(page, titleDataE2E)
          expectThat(
            `the ${direction} ${titleDataE2E} heading hugs its text at the page's start`,
            Math.abs(width.heading - width.content) <= 1 && width.heading < width.column / 2 &&
              Math.abs(width.fromStart) <= 1,
            width,
          )
          seen.push(`${direction} ${titleDataE2E} ${width.heading}/${width.column} px`)
        }
        const long = await headingWidth(page, "page-header-long-title")
        expectThat(
          `the ${direction} long heading fills its column and no more`,
          Math.abs(long.heading - long.column) <= 1,
          long,
        )
      }
      await card.evaluate((element) => element.removeAttribute("dir"))
      return seen.join(", ")
    },
  },
  {
    name: "PageHeader at 390 and 375 px: a long title takes two lines, cut short, a long " +
      "subtitle shows in full, the named action and menu sit below the title, and the " +
      "card passes axe",
    pageId: "ui",
    run: async (page) => {
      await measure(page, 390, 2, true)
      const layout = await measure(page, 375, 2, true)
      expectThat("every control is a 44 px touch target", layout.smallestTarget >= 44, layout)
      const { violations } = await new AxeBuilder({ page }).include("#demo-PageHeader").analyze()
      expectThat("the card passes axe", violations.length === 0, violations.map((v) => v.id))
      return `title ${layout.title.lines} lines, subtitle ${layout.subtitle.lines} lines, ` +
        `smallest target ${Math.round(layout.smallestTarget)} px`
    },
  },
  {
    name:
      "PageHeader at 390 and 360 px: a long title or heading slot keeps at least 160 px beside " +
      "or above a long action and a menu, and a short title with a subtitle shares its row with a short action, " +
      "in LTR and RTL",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-PageHeader")
      await card.evaluate((element) => {
        const actionOf = (dataE2E: string) =>
          element.querySelector(`[data-e2e="${dataE2E}"]`)!.closest("header")!.lastElementChild!
        const long = actionOf("page-header-long-title")
        long.querySelector("button:not([aria-haspopup]) span")!.textContent = "Open pull request"
        actionOf("page-header-slot").prepend(long.firstElementChild!.cloneNode(true))
        const slot = element.querySelector(`[data-e2e="page-header-slot"]`)!
        slot.innerHTML = `<span class="block truncate">${"Two-factor sign-in ".repeat(5)}</span>`
      })
      const seen: string[] = []
      for (const width of [390, 360]) {
        await page.setViewportSize({ width, height: 900 })
        for (const dir of ["ltr", "rtl"]) {
          await card.evaluate((element, dir) => element.setAttribute("dir", dir), dir)
          const boxes = await card.evaluate((element) =>
            ["page-header-long-title", "page-header-slot", "page-header-short"].map((dataE2E) => {
              const heading = element.querySelector(`[data-e2e="${dataE2E}"]`)!
              const header = heading.closest("header")!
              const title = heading.parentElement!.getBoundingClientRect()
              const actions = header.lastElementChild!.getBoundingClientRect()
              const back = header.querySelector(`[data-e2e="page-back"]`)?.getBoundingClientRect()
              return {
                title: Math.round(title.width),
                sharesRow: actions.top < title.bottom && actions.bottom > title.top,
                besideBack: !back || back.bottom > title.top,
                overflows: header.scrollWidth > header.clientWidth,
              }
            })
          )
          const [long, slot, short] = boxes
          expectThat(
            `at ${width} px ${dir} the titles keep 160 px beside the back arrow, the short one its row`,
            long.title >= 160 && slot.title >= 160 && short.sharesRow &&
              boxes.every((box) => box.besideBack && !box.overflows),
            boxes,
          )
          seen.push(`${width} ${dir}: ${boxes.map((box) => box.title).join("/")}`)
        }
      }
      return `title columns ${seen.join(", ")} px`
    },
  },
  {
    name:
      "PageHeader at 1440 px in a parent as wide as its content: the phone's 160 px cap is gone, " +
      "so a title and a subtitle that fit take one line each",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const card = page.locator("#demo-PageHeader")
      const seen = await card.evaluate((element) => {
        const find = (dataE2E: string) =>
          element.querySelector<HTMLElement>(`[data-e2e="${dataE2E}"]`)!
        const short = find("page-header-short")
        const header = short.closest("header")!
        header.style.width = "max-content"
        const subtitle = header.querySelector("p")!
        const subtitleLines = Math.round(
          subtitle.clientHeight / parseFloat(getComputedStyle(subtitle).lineHeight),
        )
        subtitle.remove()
        const title = short.querySelector("span")!
        title.textContent = "Groceries for the long weekend"
        return { subtitleLines, titleCut: title.scrollWidth > title.clientWidth }
      })
      expectThat("nothing wraps or is cut", seen.subtitleLines === 1 && !seen.titleCut, seen)
      return JSON.stringify(seen)
    },
  },
  {
    name: "PageHeader at 375 px: long labels wrap with the menu below the title in LTR and RTL",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 375, height: 900 })
      const card = page.locator("#demo-PageHeader")
      const action = card.getByRole("button", { name: "New task", exact: true })
      const label = action.getByText("New task", { exact: true })
      await label.evaluate((span) => span.textContent = "NewTask".repeat(10))
      for (const dir of ["ltr", "rtl"]) {
        await card.evaluate((element, dir) => element.setAttribute("dir", dir), dir)
        const fits = await card.locator("[data-e2e=page-header-long-title]").evaluate((title) => {
          const header = title.closest("header")!
          const button = header.querySelector("button:not([aria-haspopup])")!
          const label = button.querySelector("span")!
          const menu = header.querySelector("button[aria-haspopup=menu]")!.getBoundingClientRect()
          const box = button.getBoundingClientRect()
          const bounds = header.getBoundingClientRect()
          return box.top >= title.parentElement!.getBoundingClientRect().bottom &&
            label.clientHeight > parseFloat(getComputedStyle(label).lineHeight) &&
            label.scrollWidth <= label.clientWidth && header.scrollWidth <= header.clientWidth &&
            menu.width >= 44 && menu.top >= box.top && menu.bottom <= box.bottom &&
            (header.matches(":dir(rtl)")
              ? menu.right <= box.left && Math.abs(menu.left - bounds.left) < 1
              : menu.left >= box.right && Math.abs(menu.right - bounds.right) < 1)
        })
        expectThat("the full label and menu fit on the next row", fits, dir)
        await axeCleanIn(page, "#demo-PageHeader")
      }
      return "the label wraps and the menu stays at the end"
    },
  },
  {
    name: "PageHeader at 1440 px: a long title keeps to one line, cut short, a long subtitle " +
      "shows in full, with the action's label beside its icon",
    pageId: "ui",
    run: async (page) => {
      const layout = await measure(page, 1440, 1, false)
      return `title ${layout.title.lines} line, subtitle ${layout.subtitle.lines} lines, ` +
        `label ${Math.round(layout.labelWidth)} px wide`
    },
  },
  {
    name: "PageHeader at 390 and 1440 px: a small mark, the back arrow and the menu are centred " +
      "on the title's first line above a subtitle, and a header without controls stays one title " +
      "line tall",
    pageId: "ui",
    run: async (page) => `${await expectLinedUp(page, 390)}; ${await expectLinedUp(page, 1440)}`,
  },
  {
    name: "PageHeader's heading leaves room for the whole focus ring of a button in its heading " +
      "slot",
    pageId: "ui",
    run: async (page) => {
      const button = page.locator(`#demo-PageHeader [data-card-part="demo"]`)
        .getByRole("heading").getByRole("button", { name: "Packing list" })
      await button.focus()
      await button.and(page.locator(":focus")).waitFor()
      // The ring is measured as geometry, so this holds whether or not the browser draws
      // `:focus-visible` for a scripted focus: no box between the button and its header may hide
      // overflow while cutting into the button's box grown by the 4 px ring (#579).
      const clippers = await button.evaluate((control) => {
        const ring = 4
        const box = control.getBoundingClientRect()
        const header = control.closest("header")
        const found: string[] = []
        for (let at = control.parentElement; at && header?.contains(at); at = at.parentElement) {
          const style = getComputedStyle(at)
          if (style.overflowX === "visible" && style.overflowY === "visible") continue
          const edge = at.getBoundingClientRect()
          if (
            edge.left > box.left - ring || edge.top > box.top - ring ||
            edge.right < box.right + ring || edge.bottom < box.bottom + ring
          ) {
            found.push(`${at.tagName.toLowerCase()} overflow ${style.overflowX}/${style.overflowY}`)
          }
        }
        return header ? found : ["no header around the button"]
      })
      if (clippers.length > 0) throw new Error(`boxes that clip the ring: ${clippers.join(", ")}`)
      return "boxes that clip the ring: none"
    },
  },
]
