import { expectNotCovered } from "@spy4x/preact-playwright"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"

/**
 * The week presets of `DateRangePicker` (#1162): a Sunday-start "This week" is the week from that
 * Sunday and stays pressed.
 */
function dateRangePickerWeekSpecs(): Spec[] {
  return [
    {
      name: "DateRangePicker: with firstWeekday 7, This week on Sunday 15 February 2026 is " +
        "15 to 21 February and stays pressed",
      pageId: "ui",
      run: async (page) => {
        const trigger = page.locator(`[data-e2e="guide-date-range-week"]`)
        const picker = trigger.locator("xpath=..")
        await trigger.scrollIntoViewIfNeeded()
        await trigger.click()
        await picker.getByRole("button", { name: "This week" }).click()
        await page.locator(`[data-e2e="week-value"]`)
          .filter({ hasText: "2026-02-15 … 2026-02-21" }).waitFor()
        if (!await picker.getByRole("button", { name: "This week" }).isVisible()) {
          await trigger.click()
        }
        await picker.locator(`button[aria-pressed="true"]`, { hasText: "This week" }).waitFor()
        return "This week → 2026-02-15 … 2026-02-21, pressed"
      },
    },
  ]
}

/**
 * Checks that `DateRangePicker` flips upward near the bottom at 390×844, reopens downward when
 * there is room below, and inside `FilterBar` flips upward on desktop while staying a bottom sheet
 * on a phone.
 */
function dateRangePickerFlipSpecs(): Spec[] {
  const placeAndAssert = async (
    page: Parameters<Spec["run"]>[0],
    triggerSelector: string,
    viewport: { width: number; height: number },
    up: boolean,
    label: string,
  ) => {
    await page.setViewportSize(viewport)
    const trigger = page.locator(triggerSelector)
    const panel = trigger.locator("xpath=..").locator(`[role="group"]`)
    await page.evaluate(async () => {
      document.documentElement.style.scrollBehavior = "auto"
      await document.fonts.ready
    })
    await trigger.scrollIntoViewIfNeeded()
    await trigger.evaluate(async (el, up) => {
      const view = document.documentElement.clientHeight
      const rect = el.getBoundingClientRect()
      globalThis.scrollBy({
        top: up ? rect.bottom - view + 16 : rect.top - 120,
        behavior: "instant",
      })
      await new Promise((resolve) => requestAnimationFrame(resolve))
    }, up)
    await trigger.click()
    await panel.waitFor()
    const result = await panel.evaluate((el, triggerEl) => {
      if (!triggerEl) throw new Error("missing trigger")
      const p = el.getBoundingClientRect()
      const t = triggerEl.getBoundingClientRect()
      return {
        hasAttr: el.hasAttribute("data-opens-up"),
        panelTop: p.top,
        panelBottom: p.bottom,
        panelHeight: p.height,
        triggerTop: t.top,
        triggerBottom: t.bottom,
        viewport: document.documentElement.clientHeight,
      }
    }, await trigger.elementHandle())
    const needed = result.panelHeight + 8
    const below = result.viewport - result.triggerBottom
    const precondition = up ? below < needed && result.triggerTop >= needed : below >= needed
    const placed = up
      ? result.hasAttr && result.panelBottom <= result.triggerTop
      : !result.hasAttr && Math.abs(result.panelTop - (result.triggerBottom + 8)) <= 1
    const onScreen = result.panelTop >= 0 && result.panelBottom <= result.viewport
    if (!precondition || !placed || !onScreen) {
      throw new Error(
        `${label}: expected ${up ? "up" : "down"} on screen, got ${JSON.stringify(result)}`,
      )
    }
    return { trigger, panel }
  }

  return [
    {
      name:
        "DateRangePicker at 390×844: flips upward near the bottom and reopens downward with room",
      pageId: "ui",
      run: async (page) => {
        const up = await placeAndAssert(
          page,
          `[data-e2e="guide-date-range"]`,
          { width: 390, height: 844 },
          true,
          "standalone near bottom",
        )
        const panelId = await up.panel.getAttribute("id")
        if (!panelId) throw new Error("DateRangePicker panel has no id")
        // Scan the panel itself: flipped up, it overlaps the heading behind it.
        await axeCleanIn(page, `#${panelId}`)
        await page.keyboard.press("Escape")
        await up.panel.waitFor({ state: "hidden" })

        const down = await placeAndAssert(
          page,
          `[data-e2e="guide-date-range"]`,
          { width: 390, height: 844 },
          false,
          "standalone with room below",
        )
        await page.keyboard.press("Escape")
        await down.panel.waitFor({ state: "hidden" })
      },
    },
    {
      name:
        "DateRangePicker at 390×844: documented phone sheet stays flush and bottom-full keeps height",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        const trigger = page.locator(`[data-e2e="guide-date-range"]`)
        const panel = trigger.locator("xpath=..").locator(`[role="group"]`)
        await page.evaluate(async () => {
          document.documentElement.style.scrollBehavior = "auto"
          await document.fonts.ready
        })

        const measure = async (scroll: { edge: "top" | "bottom"; offset: number }) => {
          await trigger.scrollIntoViewIfNeeded()
          await trigger.evaluate(async (el, pos) => {
            const view = document.documentElement.clientHeight
            const rect = el.getBoundingClientRect()
            globalThis.scrollBy({
              top: pos.edge === "bottom" ? rect.bottom - view + pos.offset : rect.top - pos.offset,
              behavior: "instant",
            })
            await new Promise((resolve) => requestAnimationFrame(resolve))
          }, scroll)
          await trigger.click()
          await panel.waitFor()
          return await panel.evaluate((el, triggerEl) => {
            if (!triggerEl) throw new Error("missing trigger")
            const p = el.getBoundingClientRect()
            const t = triggerEl.getBoundingClientRect()
            return {
              position: getComputedStyle(el).position,
              hasAttr: el.hasAttribute("data-opens-up"),
              panelTop: p.top,
              panelBottom: p.bottom,
              panelHeight: p.height,
              triggerTop: t.top,
              triggerBottom: t.bottom,
              viewport: document.documentElement.clientHeight,
            }
          }, await trigger.elementHandle())
        }

        const panelId = await panel.getAttribute("id")
        if (!panelId) throw new Error("DateRangePicker panel has no id")
        // Use a stylesheet rule instead of `classList.add`: when `panelPlacement` switches to
        // `"fixed"`, Preact rewrites `class` and would drop classes added directly to the node.
        const styleEl = await page.addStyleTag({
          content:
            `@media (width < 40rem) { #${panelId} { position: fixed; inset-inline: 0; bottom: 0; width: auto; } }`,
        })
        try {
          for (
            const [label, scroll] of [
              ["near top", { edge: "top", offset: 120 }],
              ["near bottom", { edge: "bottom", offset: 16 }],
            ] as const
          ) {
            const res = await measure(scroll)
            const ok = res.position === "fixed" &&
              !res.hasAttr &&
              res.panelTop >= 0 &&
              Math.abs(res.panelBottom - res.viewport) <= 1 &&
              res.panelHeight > 150
            await page.keyboard.press("Escape")
            await panel.waitFor({ state: "hidden" })
            if (!ok) {
              throw new Error(`phone sheet (${label}) mispositioned: ${JSON.stringify(res)}`)
            }
          }
        } finally {
          await styleEl.evaluate((el) => el.parentNode?.removeChild(el))
        }

        // A caller setting its own `bottom` (such as `bottom-full mb-2` or `sm:bottom-full`) keeps
        // full height and stays above the trigger without `top-full` collapsing it.
        const bottomStyle = await page.addStyleTag({
          content: `#${panelId} { bottom: 100%; margin-bottom: 0.5rem; }`,
        })
        try {
          const res = await measure({ edge: "top", offset: 400 })
          const ok = !res.hasAttr &&
            res.panelHeight > 150 &&
            res.panelBottom <= res.triggerTop
          await page.keyboard.press("Escape")
          await panel.waitFor({ state: "hidden" })
          if (!ok) {
            throw new Error(`forced bottom-full panel broken: ${JSON.stringify(res)}`)
          }
        } finally {
          await bottomStyle.evaluate((el) => el.parentNode?.removeChild(el))
        }

        // A caller setting its own `top` (such as `top-full start-0`) near the bottom must not get
        // `bottom-full` added beside it, which would collapse the panel to padding height.
        const topStyle = await page.addStyleTag({
          content: `#${panelId} { top: 100%; }`,
        })
        try {
          const res = await measure({ edge: "bottom", offset: 16 })
          const ok = !res.hasAttr && res.panelHeight > 150
          await page.keyboard.press("Escape")
          await panel.waitFor({ state: "hidden" })
          if (!ok) {
            throw new Error(`forced top-full panel near bottom collapsed: ${JSON.stringify(res)}`)
          }
        } finally {
          await topStyle.evaluate((el) => el.parentNode?.removeChild(el))
        }
      },
    },
    {
      name:
        "DateRangePicker in FilterBar: flips upward on desktop and stays a bottom sheet at 390×844",
      pageId: "ui",
      run: async (page) => {
        const desktopUp = await placeAndAssert(
          page,
          `[data-e2e="filter-dates"]`,
          { width: 1280, height: 520 },
          true,
          "FilterBar desktop near bottom",
        )
        await page.keyboard.press("Escape")
        await desktopUp.panel.waitFor({ state: "hidden" })

        await page.setViewportSize({ width: 390, height: 844 })
        const trigger = page.locator(`[data-e2e="filter-dates"]`)
        const panel = trigger.locator("xpath=..").locator(`[role="group"]`)
        await trigger.scrollIntoViewIfNeeded()
        await trigger.click()
        await panel.waitFor()
        const sheet = await panel.evaluate((el) => {
          const rect = el.getBoundingClientRect()
          return { bottom: rect.bottom, viewport: document.documentElement.clientHeight }
        })
        if (Math.abs(sheet.bottom - sheet.viewport) > 1) {
          throw new Error(`FilterBar phone sheet is not pinned to bottom: ${JSON.stringify(sheet)}`)
        }
        await page.keyboard.press("Escape")
        await panel.waitFor({ state: "hidden" })
      },
    },
  ]
}

/** A panel opened from a table cell that scrolls, which would clip it below the browser's top layer. */
function dateRangePickerCellSpecs(): Spec[] {
  type Page = Parameters<Spec["run"]>[0]

  /** Moves a guide picker into a scrolling cell of a table fixed `top` px down the viewport. */
  const placeInCell = async (page: Page, dataE2E: string, top: number, dir = "ltr") => {
    const trigger = page.locator(`[data-e2e="${dataE2E}"]`)
    const panelId = await trigger.getAttribute("aria-controls")
    const rowHeight = await trigger.evaluate(async (node, { top, dir }) => {
      await document.fonts.ready
      const root = node.closest(".relative")!
      const scroller = document.createElement("div")
      scroller.style.cssText =
        `position:fixed;left:32px;top:${top}px;width:290px;height:60px;overflow:auto;z-index:99`
      root.before(scroller)
      const table = document.createElement("table")
      table.dir = dir
      table.style.cssText = "table-layout:fixed;width:100%;margin-bottom:100px"
      scroller.append(table)
      const cell = table.insertRow().insertCell()
      cell.style.overflow = "auto"
      cell.append(root)
      return cell.offsetHeight
    }, { top, dir })
    return { trigger, panel: page.locator(`[id="${panelId}"]`), panelId, rowHeight }
  }
  type Placed = Awaited<ReturnType<typeof placeInCell>>

  /** Opens the panel and throws unless it is on screen, in the top layer, 8 px from the trigger. */
  const openAbove = async ({ trigger, panel, rowHeight }: Placed, side: "down" | "up") => {
    await trigger.click()
    await panel.locator(":focus").waitFor()
    const layout = await panel.evaluate((node) => {
      const cell = node.closest("td")!
      const button = cell.querySelector("button")!.getBoundingClientRect()
      const box = node.getBoundingClientRect()
      return {
        layered: node.matches(":popover-open"),
        rowHeight: cell.offsetHeight,
        down: box.top - button.bottom,
        up: button.top - box.bottom,
        onScreen: box.left >= 8 && box.right <= document.documentElement.clientWidth - 8 &&
          box.top >= 0 && box.bottom <= document.documentElement.clientHeight,
        // The panel starts at the trigger's start edge, or as near as the screen allows.
        start: getComputedStyle(cell).direction === "rtl" ? box.left - 8 : box.left - button.left,
      }
    })
    if (
      !layout.layered || layout.rowHeight !== rowHeight || Math.abs(layout[side] - 8) >= 1 ||
      !layout.onScreen || Math.abs(layout.start) >= 1
    ) {
      throw new Error(
        `expected a ${side}ward panel over a ${rowHeight}px row, got ${JSON.stringify(layout)}`,
      )
    }
    await expectNotCovered(panel)
  }

  /** Waits for the close, then throws when it left focus off the trigger or styles on the panel. */
  const expectClosed = async ({ trigger, panel }: Placed, how: string) => {
    const within = { timeout: 5000 }
    await panel.waitFor({ state: "hidden", ...within }).catch(() => {
      throw new Error(`${how} left the panel open`)
    })
    await trigger.and(trigger.page().locator(":focus")).waitFor(within).catch(() => {
      throw new Error(`${how} did not return focus to the trigger`)
    })
    const left = await panel.evaluate((node) =>
      node.hasAttribute("popover") || node.hasAttribute("style")
    )
    if (left) throw new Error(`${how} left a popover attribute or inline style on the closed panel`)
  }

  return [
    ...[390, 1440].flatMap((width) =>
      ["ltr", "rtl"].map((dir): Spec => ({
        name: `DateRangePicker in a scrolling cell at ${width}px ${dir} opens above it, ` +
          "and a preset, Apply, Escape and a scroll return focus",
        pageId: "ui",
        run: async (page) => {
          await page.setViewportSize({ width, height: 820 })
          const value = page.locator(
            `#demo-DateRangePicker [data-e2e="controlled-value"]`,
          ).first()
          const picker = await placeInCell(page, "guide-date-range", 350, dir)
          const { trigger, panel } = picker

          await openAbove(picker, "down")
          await axeCleanIn(page, `[id="${picker.panelId}"]`)
          await panel.getByRole("button", { name: "This month" }).click()
          await expectClosed(picker, "a preset")
          await value.filter({ hasText: "2026-02-01 → 2026-02-28" }).waitFor()

          await openAbove(picker, "down")
          await panel.getByLabel("From").fill("2026-01-05")
          await panel.getByLabel("To").fill("2026-01-09")
          await panel.getByRole("button", { name: "Apply" }).click()
          await expectClosed(picker, "Apply")
          await value.filter({ hasText: "2026-01-05 → 2026-01-09" }).waitFor()

          await openAbove(picker, "down")
          await page.keyboard.press("Escape")
          await expectClosed(picker, "Escape")

          await openAbove(picker, "down")
          const pageTop = await page.evaluate(() => scrollY)
          await trigger.evaluate((node) => node.closest("table")!.parentElement!.scrollBy(0, 50))
          await expectClosed(picker, "a scroll")
          const scrolled = await trigger.evaluate((node) => ({
            table: node.closest("table")!.parentElement!.scrollTop,
            page: scrollY,
          }))
          if (scrolled.table !== 50 || scrolled.page !== pageTop) {
            throw new Error(`returning focus moved the scroll: ${JSON.stringify(scrolled)}`)
          }

          await trigger.evaluate((node) => node.closest("table")!.parentElement!.scrollTo(0, 0))
          await openAbove(picker, "down")
          await trigger.evaluate((node) => node.closest("tr")!.remove())
          await page.locator(":popover-open").waitFor({ state: "hidden" })
        },
      }))
    ),
    {
      name: "DateRangePicker in a scrolling cell near the viewport bottom opens up, " +
        "and closes on a resize or an outside press",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1440, height: 820 })
        const picker = await placeInCell(page, "guide-date-range", 760)
        await openAbove(picker, "up")
        await page.setViewportSize({ width: 1400, height: 820 })
        await expectClosed(picker, "a resize")

        await openAbove(picker, "up")
        await page.mouse.click(1200, 20)
        await picker.panel.waitFor({ state: "hidden" })
        if (await picker.trigger.evaluate((node) => node === document.activeElement)) {
          throw new Error("an outside press pulled focus back to the trigger")
        }
      },
    },
    {
      name:
        "DateRangePicker in a scrolling cell with room on neither side scrolls inside its panel",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 420 })
        const picker = await placeInCell(page, "guide-date-range", 150)
        const { panel } = picker
        await openAbove(picker, "down")
        await panel.evaluate(async (node) => {
          node.scrollTop = node.scrollHeight
          // A scroll event fires before the next frame; two frames leave time for a wrong close.
          for (let frame = 0; frame < 2; frame++) {
            await new Promise((resolve) => requestAnimationFrame(resolve))
          }
          if (node.scrollTop === 0) throw new Error("the panel does not scroll")
          if (!node.matches(":popover-open")) throw new Error("scrolling the panel closed it")
        })
        // Past its end the panel keeps the wheel: a page scroll would close it and lose the draft.
        await panel.hover()
        const before = await page.evaluate(() => scrollY)
        await page.mouse.wheel(0, 200)
        const after = await page.evaluate(async () => {
          for (let frame = 0; frame < 20; frame++) {
            await new Promise((resolve) => requestAnimationFrame(resolve))
          }
          return scrollY
        })
        if (after !== before) throw new Error(`the wheel moved the page ${after - before}px`)
        for (const name of ["From", "To"]) {
          const field = panel.getByLabel(name)
          await field.scrollIntoViewIfNeeded()
          await expectNotCovered(field)
          await field.fill("2026-01-05")
        }
        await panel.getByRole("button", { name: "Apply" }).click()
        await expectClosed(picker, "Apply")
      },
    },
    {
      name: "DateRangePicker in a scrolling cell stays on screen when a withTime note appears",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 820 })
        const picker = await placeInCell(page, "guide-date-range-time", 350)
        const { panel } = picker
        await openAbove(picker, "down")
        const bottom = await panel.evaluate((node) => node.getBoundingClientRect().bottom)
        await page.keyboard.press("Escape")
        await expectClosed(picker, "Escape")
        // Leave just enough room for the panel as it opens.
        await page.setViewportSize({ width: 390, height: Math.ceil(bottom) + 2 })
        await openAbove(picker, "down")
        await panel.getByLabel("From").fill("2026-10-25T02:30")
        await panel.getByRole("radio").first().waitFor()
        const grown = await panel.evaluate((node) => ({
          bottom: node.getBoundingClientRect().bottom,
          viewport: document.documentElement.clientHeight,
          scrolls: node.scrollHeight > node.clientHeight,
        }))
        if (grown.bottom > grown.viewport || !grown.scrolls) {
          throw new Error(`the grown panel left the screen: ${JSON.stringify(grown)}`)
        }
      },
    },
    {
      name: "DateRangePicker in a scrolling cell keeps the place its panelClass chose",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 820 })
        const picker = await placeInCell(page, "guide-date-range", 400)
        const { trigger, panel, panelId } = picker
        const above = await page.addStyleTag({
          content: `[id="${panelId}"] { bottom: 100%; margin-bottom: 0.5rem; }`,
        })
        // There is room below, so only the caller's own `bottom` puts it above.
        await openAbove(picker, "up")
        await page.keyboard.press("Escape")
        await expectClosed(picker, "Escape")
        await above.evaluate((node) => (node as Element).remove())

        await page.addStyleTag({
          content:
            `[id="${panelId}"] { position: fixed; inset-inline: 0; bottom: 0; width: auto; }`,
        })
        await trigger.click()
        await panel.locator(":focus").waitFor()
        const sheet = await panel.evaluate((node) => ({
          popover: node.hasAttribute("popover"),
          bottom: node.getBoundingClientRect().bottom,
        }))
        if (sheet.popover || sheet.bottom !== 820) {
          throw new Error(`the phone sheet was lifted or moved: ${JSON.stringify(sheet)}`)
        }
      },
    },
  ]
}

export const specs: readonly Spec[] = [
  ...dateRangePickerWeekSpecs(),
  ...dateRangePickerFlipSpecs(),
  ...dateRangePickerCellSpecs(),
  {
    name: "DateRangePicker: From and To inputs are at least 44 px tall on a 390 px phone",
    pageId: "ui",
    run: async (page) => {
      const previous = page.viewportSize()
      const trigger = page.locator(`[data-e2e="guide-date-range"]`)
      const picker = trigger.locator("xpath=..")
      try {
        await page.setViewportSize({ width: 390, height: 844 })
        await trigger.scrollIntoViewIfNeeded()
        await trigger.click()
        const heights: Record<string, number> = {}
        for (const hook of ["date-range-from", "date-range-to"]) {
          const input = picker.locator(`[data-e2e="${hook}"]`)
          await input.waitFor()
          const box = await input.boundingBox()
          if (box === null) throw new Error(`${hook} has no bounding box`)
          if (box.height < 44) {
            throw new Error(`expected ${hook} height >= 44 px at 390 px, got ${box.height}`)
          }
          heights[hook] = box.height
        }
        return `From ${heights["date-range-from"]} px, To ${heights["date-range-to"]} px`
      } finally {
        if (previous !== null) await page.setViewportSize(previous)
      }
    },
  },
  {
    name: "DateRangePicker: default trigger is at least 192 px wide and 44 px tall at 390 px",
    pageId: "ui",
    run: async (page) => {
      const previous = page.viewportSize()
      const trigger = page.locator(`[data-e2e="guide-date-range"]`)
      try {
        await page.setViewportSize({ width: 390, height: 844 })
        await trigger.scrollIntoViewIfNeeded()
        const box = await trigger.boundingBox()
        if (box === null) throw new Error("guide-date-range trigger has no bounding box")
        if (box.width < 192 || box.height < 44) {
          throw new Error(
            `expected guide-date-range trigger >= 192 by 44 px at 390 px, got ${box.width} by ${box.height}`,
          )
        }
        return `${box.width} by ${box.height} px`
      } finally {
        if (previous !== null) await page.setViewportSize(previous)
      }
    },
  },
]
