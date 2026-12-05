import type { Locator, Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"

/**
 * `PeriodStepper` and `UsageMeter` (#1162): the keys step the month and the live region names it,
 * the return button hands focus to the next arrow, the arrows stay put when it hides (#1347), and
 * axe passes on both cards at both widths in both palettes.
 */
function periodAndUsageSpecs(): Spec[] {
  const month = (page: Page) => {
    const example = page.locator(`[data-e2e="guide-period-month"]`)
    return {
      example,
      name: example.locator(`[aria-live="polite"]`),
      value: example.locator(`[data-e2e="guide-period-month-value"]`),
      back: example.getByRole("button", { name: "This month" }),
      group: example.locator(`:scope > [role="group"]`),
      /** The return button, the only button directly in the stepper's row; found while hidden. */
      backSlot: example.locator(`:scope > [role="group"] > div > button`),
      previous: example.getByRole("button", { name: "Previous month" }),
      next: example.getByRole("button", { name: "Next month" }),
    }
  }
  const axeSpec = (colorScheme: "light" | "dark"): Spec => ({
    name: `PeriodStepper and UsageMeter: axe finds no violation at 390 and 1440 px in the ` +
      `${colorScheme} palette`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      const said: string[] = []
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 })
        for (const card of ["#demo-PeriodStepper", "#demo-UsageMeter"]) {
          await page.locator(card).scrollIntoViewIfNeeded()
          said.push(`${card} at ${width} px: ${await axeCleanIn(page, card)}`)
        }
      }
      return said.join("; ")
    },
  })

  return [
    {
      name: "PeriodStepper: ] steps October 2026 to November 2026, the live region names it, " +
        "the return button hides, and [ steps back",
      pageId: "ui",
      run: async (page) => {
        const view = month(page)
        await view.example.scrollIntoViewIfNeeded()
        await view.name.filter({ hasText: "October 2026" }).waitFor()
        await page.locator("body").press("]")
        await view.name.filter({ hasText: "November 2026" }).waitFor()
        await view.value.filter({ hasText: "2026-11-01 … 2026-11-30" }).waitFor()
        await view.back.waitFor({ state: "hidden" })
        await page.locator("body").press("[")
        await view.name.filter({ hasText: "October 2026" }).waitFor()
        await view.back.waitFor()
        return "] → November 2026 (2026-11-01 … 2026-11-30), [ → October 2026"
      },
    },
    {
      name: "PeriodStepper: the return button brings the current month back and leaves focus on " +
        "the next arrow",
      pageId: "ui",
      run: async (page) => {
        const view = month(page)
        await view.example.scrollIntoViewIfNeeded()
        await view.back.focus()
        await page.keyboard.press("Enter")
        await view.name.filter({ hasText: "November 2026" }).waitFor()
        await view.back.waitFor({ state: "hidden" })
        await view.next.and(page.locator(":focus")).waitFor()
        return "Enter on This month → November 2026, focus on Next month"
      },
    },
    {
      name: "PeriodStepper: on November 2026, the current month, the previous arrow starts the " +
        "stepper with no gap and no empty line under it, and the arrows and the name's start " +
        "stay put from October 2026 to November 2026 and back, at 1440 and 390 px (#1597)",
      pageId: "ui",
      run: async (page) => {
        const view = month(page)
        const said: string[] = []
        // The guide's font, not a fallback, decides whether a month's name fits on a line.
        await page.evaluate(() => document.fonts.ready.then(() => undefined))
        for (const width of [1440, 390]) {
          // A phone's scrollbar overlays the page; headless Chromium's takes 15 px of the layout.
          // Without adding it back, the stepper is 309 px wide at 390 px, so "October 2026" wraps
          // as well as "November 2026" and a name that wraps by its length goes unnoticed.
          await page.setViewportSize({ width, height: 900 })
          const scrollbar = await page.evaluate(() =>
            innerWidth - document.documentElement.clientWidth
          )
          await page.setViewportSize({ width: width + scrollbar, height: 900 })
          await view.example.scrollIntoViewIfNeeded()
          await view.name.filter({ hasText: "October 2026" }).waitFor()
          await view.back.waitFor()
          const october = await stepperBoxes(view)
          await page.locator("body").press("]")
          await view.name.filter({ hasText: "November 2026" }).waitFor()
          await view.back.waitFor({ state: "hidden" })
          const november = await stepperBoxes(view)
          // The hidden return button after the name leaves no hole before the arrows, and, when
          // it wraps to a line of its own, no empty line under them.
          if (november.previous.x !== 0 || november.height !== november.previous.height) {
            throw new Error(
              `at ${width} px on the current month the stepper ${november.width} × ` +
                `${november.height} px does not start with, and stay as tall as, its previous ` +
                `arrow ${JSON.stringify(november.previous)}`,
            )
          }
          await page.locator("body").press("[")
          await view.name.filter({ hasText: "October 2026" }).waitFor()
          await view.back.waitFor()
          const octoberAgain = await stepperBoxes(view)
          const later = { November: november, "October again": octoberAgain }
          for (const [label, boxes] of Object.entries(later)) {
            const moved = (["previous", "next", "nameStart"] as const).filter((part) =>
              JSON.stringify(october[part]) !== JSON.stringify(boxes[part])
            )
            if (moved.length > 0) {
              throw new Error(
                `at ${width} px ${moved.join(", ")} moved: October ` +
                  `${JSON.stringify(october)}, ${label} ${JSON.stringify(boxes)}`,
              )
            }
          }
          said.push(
            `${width} px: November ${JSON.stringify(november)}, October's return button ` +
              JSON.stringify(october.back),
          )
        }
        return said.join("; ")
      },
    },
    {
      name: "PeriodStepper: right-aligned at 1440 px, the arrows stay put through 12 months and " +
        '7 weeks whose names differ in width (#1368), and with align="end" in a header row at ' +
        "1440 and 390 px the arrows and the title beside them stay put from October 2026 to the " +
        "current November and on to December (#1597)",
      pageId: "ui",
      run: async (page) => {
        // The guide's font, not a fallback, decides each name's width.
        await page.evaluate(() => document.fonts.ready.then(() => undefined))
        const said: string[] = []
        const cases = [
          // January to December 2026, September and May included: `[` back from October, then `]`.
          // The default `align`, pushed to the row's end by the spec.
          {
            e2e: "guide-period-month",
            back: 9,
            forward: 11,
            next: "Next month",
            keys: true,
            pushToEnd: true,
            widths: [1440],
          },
          // Sunday weeks from 1 November 2026; the keys are off, so the arrow is clicked. The
          // fifth, 29 November to 5 December, crosses a month.
          {
            e2e: "guide-period-week",
            back: 0,
            forward: 6,
            next: "Next week",
            keys: false,
            pushToEnd: true,
            widths: [1440],
          },
          // `align="end"` at the end of the guide's own header row, opened on November, the
          // current month: back to October, then forward through November to December.
          {
            e2e: "guide-period-header",
            back: 1,
            forward: 2,
            next: "Next month",
            keys: false,
            pushToEnd: false,
            widths: [1440, 390],
          },
        ]
        for (const { e2e, back, forward, next, keys, pushToEnd, widths } of cases) {
          const example = page.locator(`[data-e2e="${e2e}"]`)
          const name = example.locator(`[aria-live="polite"]`)
          const previousArrow = example.getByRole("button", { name: /^Previous/ })
          const nextArrow = example.getByRole("button", { name: next })
          // The header row's title, which grows into the room the stepper leaves.
          const title = page.locator(`[data-e2e="${e2e}-title"]`)
          if (pushToEnd) {
            // As in a page header: the stepper as wide as its content, at the end of the row.
            await example.evaluate((element: HTMLElement) => {
              element.style.display = "flex"
              element.style.flexDirection = "column"
              element.style.alignItems = "flex-end"
            })
          }
          const step = async (press: () => Promise<void>) => {
            const before = await name.innerText()
            await press()
            await name.filter({ hasNotText: before }).waitFor()
          }
          const stepBack = () => keys ? page.locator("body").press("[") : previousArrow.click()
          for (const width of widths) {
            await page.setViewportSize({ width, height: 900 })
            await example.scrollIntoViewIfNeeded()
            for (let i = 0; i < back; i++) await step(stepBack)
            const seen: { name: string; previous: Box; next: Box; title?: Box }[] = []
            const box = async (locator: Locator) => {
              const found = await locator.boundingBox()
              if (!found) throw new Error(`${e2e}: ${locator} has no box`)
              return rounded(found)
            }
            const record = async () => {
              seen.push({
                name: await name.innerText(),
                previous: await box(previousArrow),
                next: await box(nextArrow),
                ...(await title.count() > 0 && { title: await box(title) }),
              })
            }
            await record()
            for (let i = 0; i < forward; i++) {
              await step(() => keys ? page.locator("body").press("]") : nextArrow.click())
              await record()
            }
            const held = ({ previous, next, title }: (typeof seen)[number]) =>
              JSON.stringify([previous, next, title])
            const moved = seen.filter((at) => held(at) !== held(seen[0]))
            if (moved.length > 0) {
              throw new Error(
                `${e2e} at ${width} px: the arrows or the title moved: ${JSON.stringify(seen)}`,
              )
            }
            said.push(
              `${e2e} at ${width} px: ${seen.map((at) => at.name).join(", ")} with arrows at ` +
                `${seen[0].previous.x} and ${seen[0].next.x}`,
            )
            // Back where it started, so the next width steps through the same periods.
            for (let i = 0; i < forward - back; i++) await step(stepBack)
          }
        }
        return said.join("; ")
      },
    },
    {
      name: 'PeriodStepper: with align="end" in a header row, on November 2026 (the current ' +
        "month) and on October 2026 (a name shorter than its cell), the name ends at the row's " +
        "end edge with no gap after it, at 1440, 390 and 360 px, in left to right and right to " +
        "left (#1597)",
      pageId: "ui",
      run: async (page) => {
        const example = page.locator(`[data-e2e="guide-period-header"]`)
        const row = example.locator(`[data-e2e="guide-period-header-row"]`)
        const card = page.locator("#demo-PeriodStepper")
        const said: string[] = []
        // The guide's font, not a fallback, decides whether the stepper fits beside the title.
        await page.evaluate(() => document.fonts.ready.then(() => undefined))
        for (const dir of ["ltr", "rtl"] as const) {
          await card.evaluate((element, dir) => element.setAttribute("dir", dir), dir)
          for (const width of [1440, 390, 360]) {
            await page.setViewportSize({ width, height: 900 })
            await example.scrollIntoViewIfNeeded()
            // November, the current month, then October, a shorter name than the cell's widest.
            for (const month of ["November 2026", "October 2026"]) {
              if (month === "October 2026") {
                await example.getByRole("button", { name: "Previous month" }).click()
              }
              await example.locator(`[aria-live="polite"]`).filter({ hasText: month }).waitFor()
              if (month === "November 2026") {
                await example.getByRole("button", { name: "This month" })
                  .waitFor({ state: "hidden" })
              }
              const edges = await row.evaluate((element, dir) => {
                const shown = element.querySelector(`[aria-live="polite"]`) as HTMLElement
                // The text, not its element: a grid item stretches to the cell's width.
                const range = document.createRange()
                range.selectNodeContents(shown)
                const text = range.getBoundingClientRect()
                const box = element.getBoundingClientRect()
                const group = (element.querySelector(`[role="group"]`) as HTMLElement)
                  .getBoundingClientRect()
                return {
                  gapAfterName: Math.round(
                    dir === "rtl" ? text.left - box.left : box.right - text.right,
                  ),
                  rowWidth: Math.round(box.width),
                  stepperWidth: Math.round(group.width),
                  textWidth: Math.round(text.width),
                }
              }, dir)
              if (edges.gapAfterName !== 0) {
                throw new Error(
                  `${dir} at ${width} px on ${month} the name ends ` +
                    `${edges.gapAfterName} px before the row's end: ${JSON.stringify(edges)}`,
                )
              }
              said.push(`${dir} at ${width} px, ${month}: ${JSON.stringify(edges)}`)
            }
            await example.getByRole("button", { name: "Next month" }).click()
          }
        }
        await card.evaluate((element) => element.removeAttribute("dir"))
        return said.join("; ")
      },
    },
    {
      name: "PeriodStepper: in a phone page's width from 390 to 320 px the name sits beside the " +
        "arrows and the hidden return button leaves no empty line, in a stepper narrower than " +
        "the arrows and the name the name wraps to its own line whole from the line's start, " +
        "and it never breaks inside on a line shorter than itself, in left to right and right " +
        "to left (#1574, #1597)",
      pageId: "ui",
      run: async (page) => {
        const view = month(page)
        const card = page.locator("#demo-PeriodStepper")
        const said: string[] = []
        // The guide's font, not a fallback, decides whether the name fits beside the arrows.
        await page.evaluate(() => document.fonts.ready.then(() => undefined))
        // The stepper as wide as `AppShell`'s content (`px-4` below `md`), as on a phone page.
        const widen = (width: number) =>
          view.group.evaluate((group, width) => group.style.width = `${width}px`, width)
        for (const dir of ["ltr", "rtl"] as const) {
          await card.evaluate((element, dir) => element.setAttribute("dir", dir), dir)
          for (const viewport of [390, 375, 360, 320]) {
            await page.setViewportSize({ width: viewport, height: 900 })
            await widen(viewport - 32)
            await view.example.scrollIntoViewIfNeeded()
            await view.name.filter({ hasText: "October 2026" }).waitFor()
            await view.back.waitFor()
            const layout = await nameLayout(view)
            const where = `${dir} at ${viewport} px`
            assertWhole(where, layout)
            if (!layout.besideArrows) {
              throw new Error(
                `${where} the name is not beside the arrows: ${JSON.stringify(layout)}`,
              )
            }
            await page.locator("body").press("]")
            await view.name.filter({ hasText: "November 2026" }).waitFor()
            await view.back.waitFor({ state: "hidden" })
            const current = await nameLayout(view)
            if (current.stepperHeight !== current.arrowsHeight) {
              throw new Error(
                `${where} the hidden return button leaves an empty line: ${
                  JSON.stringify(current)
                }`,
              )
            }
            await page.locator("body").press("[")
            await view.name.filter({ hasText: "October 2026" }).waitFor()
            said.push(
              `${where}: name beside, return button ${layout.backWrapped ? "wrapped" : "beside"}` +
                `, ${current.stepperHeight} px tall on November`,
            )
          }
          // Narrower than the arrows and the name together: the name wraps, whole, from the start.
          const narrow = await view.name.evaluate((shown) =>
            (shown.parentElement as HTMLElement).offsetWidth + 20
          )
          await widen(narrow)
          const own = await nameLayout(view)
          assertWhole(`${dir} in a ${narrow} px stepper`, own)
          if (own.besideArrows || Math.abs(own.fromStart) > 1) {
            throw new Error(
              `${dir} in a ${narrow} px stepper the name is not on its own line from the line's ` +
                `start: ${JSON.stringify(own)}`,
            )
          }
          said.push(`${dir} in a ${narrow} px stepper: own line`)
          // A header slot squeezed below the name's own width: the name overflows, whole.
          const squeezed = await view.name.evaluate((shown) =>
            (shown.parentElement as HTMLElement).offsetWidth - 20
          )
          await widen(squeezed)
          assertWhole(`${dir} in a ${squeezed} px stepper`, await nameLayout(view))
          said.push(`${dir} in a ${squeezed} px stepper: one line`)
        }
        await view.group.evaluate((group) => group.style.removeProperty("width"))
        await card.evaluate((element) => element.removeAttribute("dir"))
        return said.join("; ")
      },
    },
    axeSpec("light"),
    axeSpec("dark"),
  ]
}

/** Where the shown name sits against the arrows, and how many lines its text takes. */
interface NameLayout {
  /** The name's cell shares the arrows' line. */
  besideArrows: boolean
  /** The name's cell sits on a line below the arrows. */
  belowArrows: boolean
  /** Lines the name's text takes: 1 unless it broke inside. */
  lines: number
  /** The cell's height against one line of its text, so a broken name reads as taller. */
  height: number
  lineHeight: number
  /** Pixels from the stepper's start edge (left, or right in right to left) to the text's start. */
  fromStart: number
  /** The stepper's and the name cell's widths, so a failure shows how much room there was. */
  stepperWidth: number
  cellWidth: number
  /** The stepper's height against its arrows', equal when it takes one line. */
  stepperHeight: number
  arrowsHeight: number
  /** The return button sits on a line below the arrows. */
  backWrapped: boolean
}

/** Measures the shown name of the month stepper against its arrows and its own lines. */
function nameLayout(view: { group: Locator; name: Locator }): Promise<NameLayout> {
  return view.group.evaluate((group) => {
    const shown = group.querySelector(`[aria-live="polite"]`) as HTMLElement
    const cell = shown.parentElement as HTMLElement
    // The row the parts wrap in: the arrows first, the return button last.
    const row = cell.parentElement as HTMLElement
    const arrows = (row.firstElementChild as HTMLElement).getBoundingClientRect()
    const back = (row.lastElementChild as HTMLElement).getBoundingClientRect()
    const box = cell.getBoundingClientRect()
    const range = document.createRange()
    range.selectNodeContents(shown)
    const text = range.getBoundingClientRect()
    const lines = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size
    const stepper = group.getBoundingClientRect()
    const rtl = getComputedStyle(group).direction === "rtl"
    return {
      besideArrows: box.top < arrows.bottom && box.bottom > arrows.top,
      belowArrows: box.top >= arrows.bottom,
      lines,
      height: Math.round(box.height),
      lineHeight: Math.round(parseFloat(getComputedStyle(cell).lineHeight)),
      fromStart: Math.round(rtl ? stepper.right - text.right : text.left - stepper.left),
      stepperWidth: Math.round(stepper.width),
      cellWidth: Math.round(box.width),
      stepperHeight: Math.round(stepper.height),
      arrowsHeight: Math.round(arrows.height),
      backWrapped: back.top >= arrows.bottom,
    }
  })
}

/** Throws unless the name is beside the arrows or wholly below them, on one line of text. */
function assertWhole(where: string, layout: NameLayout): void {
  if (!layout.besideArrows && !layout.belowArrows) {
    throw new Error(`${where} the name overlaps the arrows: ${JSON.stringify(layout)}`)
  }
  if (layout.lines !== 1 || layout.height !== layout.lineHeight) {
    throw new Error(`${where} the name broke inside: ${JSON.stringify(layout)}`)
  }
}

/** A box rounded to whole pixels, so sub-pixel noise does not read as a move. */
interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** A box rounded to whole pixels. */
function rounded({ x, y, width, height }: Box): Box {
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
  }
}

/**
 * The boxes a person aims at, relative to the stepper's top-left corner so a card growing above it
 * does not read as a move: the return button's slot, both arrows, and the start corner of the
 * name's text (its width follows the month's name, so only where it starts must hold). The text's
 * own box, not the element's, so a name aligned to the end of a full-width line reads as moving.
 * Also the stepper's own size, rounded.
 */
async function stepperBoxes(
  view: { group: Locator; backSlot: Locator; previous: Locator; next: Locator; name: Locator },
): Promise<
  {
    width: number
    height: number
    back: Box
    previous: Box
    next: Box
    nameStart: { x: number; y: number }
  }
> {
  const origin = await view.group.boundingBox()
  if (!origin) throw new Error(`${view.group} has no box`)
  const box = async (locator: Locator): Promise<Box> => {
    const found = await locator.boundingBox()
    if (!found) throw new Error(`${locator} has no box`)
    return {
      x: Math.round(found.x - origin.x),
      y: Math.round(found.y - origin.y),
      width: Math.round(found.width),
      height: Math.round(found.height),
    }
  }
  const text = await view.name.evaluate((element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    const { x, y } = range.getBoundingClientRect()
    return { x, y }
  })
  return {
    width: Math.round(origin.width),
    height: Math.round(origin.height),
    back: await box(view.backSlot),
    previous: await box(view.previous),
    next: await box(view.next),
    nameStart: { x: Math.round(text.x - origin.x), y: Math.round(text.y - origin.y) },
  }
}

export const specs: readonly Spec[] = [
  ...periodAndUsageSpecs(),
]
