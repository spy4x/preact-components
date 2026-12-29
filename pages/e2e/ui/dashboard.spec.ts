import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"
import { checkStrictCspParity, showArabic } from "./shared.ts"

/** Specs of the dashboard cards: `WidgetCard`, `LayoutCustomiser`, and the picker's preset. */
const dashboardSpecs: Spec[] = [
  {
    name: "WidgetCard: caption lines stay separate and long words fit a half-width phone card",
    pageId: "ui",
    run: async (page) => {
      const selector = '[data-e2e="widget-card-demo"]'
      const widget = page.locator(selector)
      const caption = widget.getByText("1–30 Jun At 14:02", { exact: true })
      await caption.evaluate((el) => {
        const lines = el.getBoundingClientRect().height /
          parseFloat(getComputedStyle(el).lineHeight)
        if (Math.round(lines) !== 2) throw new Error(`Expected two caption lines, got ${lines}`)
      })
      await page.setViewportSize({ width: 390, height: 844 })
      const plain = page.locator('[data-e2e="dashboard-grid-default"] [data-widget-status]').first()
      for (const card of [plain, widget]) {
        await card.evaluate((el) => el.style.width = "173px")
      }
      const link = widget.getByRole("heading").getByRole("link")
      for (const field of [plain.getByRole("heading"), link, caption]) {
        await field.evaluate((el) => {
          const card = el.closest("[data-widget-status]")
          if (!card || el.querySelector("a")) throw new Error("Expected a plain text field or link")
          el.textContent = "W".repeat(30)
          const range = document.createRange()
          range.selectNodeContents(el)
          const text = range.getBoundingClientRect()
          for (const container of [el.closest("h2") ?? el, card]) {
            const box = container.getBoundingClientRect()
            if (
              range.getClientRects().length < 3 || text.left < box.left - 1 ||
              text.right > box.right + 1 || text.bottom > box.bottom + 1 ||
              text.top < box.top - 1
            ) {
              throw new Error(
                `${el.tagName} text ${JSON.stringify(text)} exceeds ${JSON.stringify(box)}`,
              )
            }
          }
        })
      }
      await axeCleanIn(page, selector)
    },
  },
  {
    name:
      "WidgetCard: a load shows its skeleton after the delay; Try again calls the retry and keeps focus on the card",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-WidgetCard")
      const widget = card.locator(`[data-e2e="widget-card-demo"]`)
      await card.locator(`[data-e2e="widget-status-loading"]`).click()
      await widget.and(page.locator(`[aria-busy="true"]`)).waitFor()
      await widget.locator("[data-widget-skeleton]").waitFor()
      await widget.getByRole("status").filter({ hasText: "Loading the note count" }).waitFor()

      await card.locator(`[data-e2e="widget-status-error"]`).click()
      await widget.getByRole("status").filter({ hasText: "We could not load the note count." })
        .waitFor()
      const retry = widget.getByRole("button", { name: "Try again", exact: true })
      await retry.focus()
      await page.keyboard.press("Enter")
      await card.locator(`[data-e2e="widget-retries"]`).getByText("Retries: 1", { exact: true })
        .waitFor()
      // The button is gone; focus is on the card, not the page, and stays there once data arrives.
      await widget.and(page.locator(":focus")).waitFor()
      await widget.and(page.locator(`[data-widget-status="ready"]`)).waitFor()
      await widget.and(page.locator(":focus")).waitFor()
    },
  },
  {
    name: "WidgetCard: in the error state a screen reader finds the error once, in the status " +
      "region (#1926)",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-WidgetCard")
      const widget = card.locator(`[data-e2e="widget-card-demo"]`)
      const error = "We could not load the note count."
      await card.locator(`[data-e2e="widget-status-error"]`).click()
      await widget.getByRole("status").filter({ hasText: error }).waitFor()
      const tree = await widget.ariaSnapshot()
      const heard = tree.split(error).length - 1
      if (heard !== 1) throw new Error(`the error is in the accessibility tree ${heard} times`)
      return "once, in the status region"
    },
  },
  {
    name:
      "WidgetStat: a long value fits a 10 rem card on one line, is text-3xl in a wide card, a short value is text-3xl, sizeBy keeps a worded value at its number's size, signed and spaced amounts fit on one line in English and Arabic with wide digits, a value too long for every step wraps inside its card, and the card passes axe",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-WidgetStat")
      const short = card.locator(`[data-e2e="widget-stat-short"] p.tabular-nums`)
      const narrow = card.locator(`[data-e2e="widget-stat-long"]`)
      const wide = card.locator(`[data-e2e="widget-stat-long-wide"]`)
      await short.waitFor()

      /** The value's font size, its line count, and how it sits in its card's content box. */
      const measure = (value: typeof short) =>
        value.evaluate((el: HTMLElement) => {
          const style = getComputedStyle(el)
          const box = el.closest("[data-e2e]") as HTMLElement
          const boxStyle = getComputedStyle(box)
          const outer = box.getBoundingClientRect()
          // The text's own extent, not the paragraph's box, which is always the card's width.
          const range = document.createRange()
          range.selectNodeContents(el)
          const inner = range.getBoundingClientRect()
          const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
          return {
            fontSize: parseFloat(style.fontSize),
            text3xl: parseFloat(style.getPropertyValue("--text-3xl")) * rem,
            lines: Math.round(el.getBoundingClientRect().height / parseFloat(style.lineHeight)),
            overflow: el.scrollWidth - el.clientWidth,
            cardWidth: outer.width / rem,
            inside: inner.left >= outer.left + parseFloat(boxStyle.paddingLeft) - 0.5 &&
              inner.right <= outer.right - parseFloat(boxStyle.paddingRight) + 0.5,
          }
        })
      /** Throws with the measurement when it breaks a rule. */
      const expectThat = (what: string, ok: boolean, seen: unknown) => {
        if (!ok) throw new Error(`${what}: ${JSON.stringify(seen)}`)
      }

      const shortSize = await measure(short)
      expectThat(
        "a short value draws at text-3xl",
        shortSize.fontSize === shortSize.text3xl,
        shortSize,
      )

      const longValue = narrow.locator("p.tabular-nums")
      const long = await measure(longValue)
      expectThat("the long value's card is 10 rem wide", long.cardWidth === 10, long)
      expectThat(
        "a 14-character value fits a 10 rem card on one line, smaller than text-3xl",
        long.overflow <= 0 && long.inside && long.lines === 1 && long.fontSize < long.text3xl,
        long,
      )

      const wideLong = await measure(wide.locator("p.tabular-nums"))
      expectThat(
        "the same value in an 18 rem card draws at text-3xl on one line",
        wideLong.fontSize === wideLong.text3xl && wideLong.lines === 1 && wideLong.inside,
        wideLong,
      )

      const worded = card.locator(`[data-e2e="widget-stat-size-by"] p.tabular-nums`)
      const about = await measure(worded)
      const wordTops = await worded.evaluate((el: HTMLElement) => {
        const text = el.firstChild as Text
        const range = document.createRange()
        range.setStart(text, text.data.indexOf("₫"))
        range.setEnd(text, text.data.length)
        return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size
      })
      expectThat(
        "with sizeBy a worded value keeps its number's size, and only the word takes another line",
        about.fontSize === wideLong.fontSize && about.lines === 2 && wordTops === 1 && about.inside,
        { ...about, numberLines: wordTops },
      )

      await axeCleanIn(page, "#demo-WidgetStat")

      await page.setViewportSize({ width: 360, height: 800 })
      // Past the last step the value wraps rather than overflowing.
      await longValue.evaluate((el) => (el.textContent = "₫123,456,789,012,345,678"))
      const absurd = await measure(longValue)
      expectThat(
        "a value too long for every step wraps inside its card",
        absurd.overflow <= 0 && absurd.inside && absurd.lines > 1,
        absurd,
      )

      for (const language of ["English", "Arabic"]) {
        if (language === "Arabic") await showArabic(page, "#demo-WidgetStat")
        // Digits as wide as DejaVu Sans Bold's, from a font the CI image has. `load` rejects without it.
        await page.evaluate(async () => {
          const font = new FontFace(
            "Wide Digits",
            `local("Liberation Sans Bold"), local("LiberationSans-Bold")`,
            // TypeScript's DOM types lack `sizeAdjust`.
            { sizeAdjust: "125%", weight: "600" } as FontFaceDescriptors,
          )
          document.fonts.add(await font.load())
        })
        for (const amount of ["₫ 1.111.111.111", "-₫8,888,888,888"]) {
          const value = card.getByText(amount, { exact: true })
          const digit = await value.evaluate((el: HTMLElement) => {
            el.style.fontFamily = "Wide Digits"
            // This font draws "11" closer together, which tabular figures never do.
            el.style.fontKerning = "none"
            const text = el.firstChild as Text
            const range = document.createRange()
            range.setStart(text, text.data.search(/\d/))
            range.setEnd(text, range.startOffset + 1)
            const { fontSize, letterSpacing } = getComputedStyle(el)
            const tracking = parseFloat(letterSpacing) || 0
            return (range.getBoundingClientRect().width - tracking) / parseFloat(fontSize)
          })
          expectThat("a digit is about 0.696 em wide", Math.abs(digit - 0.696) < 0.006, digit)
          let narrowSize = 0
          for (const width of [9.75, 10, 14, 16, 18]) {
            await value.evaluate((el, rem) => {
              const box = el.closest<HTMLElement>("[data-e2e]")!
              // A classic scrollbar leaves the demo row narrower than 18 rem.
              box.style.flexShrink = "0"
              box.style.width = `${rem}rem`
            }, width)
            const seen = await measure(value)
            expectThat(
              `${language}: ${amount} fits a ${width} rem card on one line`,
              seen.cardWidth === width && seen.lines === 1 && seen.inside && seen.overflow <= 0,
              seen,
            )
            if (width === 10) narrowSize = seen.fontSize
            if (width === 18) {
              expectThat("the amount grows with its card", seen.fontSize > narrowSize, seen)
            }
          }
        }
      }
    },
  },
  {
    name: "LayoutCustomiser: a switch hides a widget from the page at once, Reset brings it back",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-LayoutCustomiser")
      const order = card.locator(`[data-e2e="layout-order"]`)
      await card.locator(`[data-e2e="layout-open"]`).click()
      const dialog = page.locator(`dialog[data-e2e="layout-customiser"]`)
      await dialog.waitFor()
      const toggle = dialog.getByRole("switch", { name: "Show Notes", exact: true })
      await toggle.click()
      await toggle.and(page.locator(`[aria-checked="false"]`)).waitFor()
      await order.getByText("Shown: Notes changed, Notes over time", { exact: true }).waitFor()
      await card.locator(`#demo-LayoutCustomiser [role="region"] h2`).filter({ hasText: /^Notes$/ })
        .waitFor({ state: "detached" })

      await dialog.getByRole("button", { name: "Reset to default", exact: true }).click()
      await order.getByText("Shown: Notes, Notes changed, Notes over time", { exact: true })
        .waitFor()
      await dialog.getByRole("button", { name: "Done", exact: true }).click()
      await dialog.waitFor({ state: "hidden" })
    },
  },
  {
    name:
      "LayoutCustomiser: the ✕ named Close in the header closes the dialog through onClose, so it opens again",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-LayoutCustomiser")
      const open = card.locator(`[data-e2e="layout-open"]`)
      await open.click()
      const dialog = page.locator(`dialog[data-e2e="layout-customiser"]`)
      await dialog.waitFor()
      await dialog.getByRole("button", { name: "Close", exact: true }).click()
      await dialog.waitFor({ state: "hidden" })
      // Reopens only when onClose set the caller's `open` back to false.
      await open.click()
      await dialog.waitFor()
    },
  },
  {
    name: "LayoutCustomiser: the keyboard moves a widget and the page follows",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-LayoutCustomiser")
      await card.locator(`[data-e2e="layout-open"]`).click()
      const dialog = page.locator(`dialog[data-e2e="layout-customiser"]`)
      const handle = dialog.getByRole("button", { name: "Reorder Notes over time", exact: true })
      await handle.focus()
      await page.keyboard.press("Space")
      await page.keyboard.press("ArrowUp")
      await page.keyboard.press("ArrowUp")
      await page.keyboard.press("Space")
      await card.locator(`[data-e2e="layout-order"]`)
        .getByText("Shown: Notes over time, Notes, Notes changed", { exact: true }).waitFor()
      await card.locator(`[data-e2e="layout-changes"]`).getByText("Changes: 1", { exact: true })
        .waitFor()
    },
  },
  {
    name:
      "LayoutCustomiser: the Move menu reorders a widget, updates change count, announces the move, and keeps focus on the Move trigger",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-LayoutCustomiser")
      await card.locator(`[data-e2e="layout-open"]`).click()
      const dialog = page.locator(`dialog[data-e2e="layout-customiser"]`)
      await dialog.waitFor()
      const live = dialog.locator("[data-sortable-live]")
      const moveTrigger = (id: string) =>
        dialog.locator(
          `[data-sortable-item="${id}"] [data-sortable-move] button[aria-haspopup="menu"]`,
        )
      const moveMenu = (id: string) =>
        dialog.locator(`[data-sortable-item="${id}"] [data-sortable-move] [role="menu"]`)

      await moveTrigger("count").click()
      let menu = moveMenu("count")
      await menu.waitFor()
      if (!(await menu.getByRole("menuitem", { name: "Move up", exact: true }).isDisabled())) {
        throw new Error("Move up is enabled on the first widget")
      }
      await menu.getByRole("menuitem", { name: "Move down", exact: true }).click()
      await card.locator(`[data-e2e="layout-order"]`)
        .getByText("Shown: Notes changed, Notes, Notes over time", { exact: true }).waitFor()
      await card.locator(`[data-e2e="layout-changes"]`).getByText("Changes: 1", { exact: true })
        .waitFor()
      await live.filter({ hasText: "Moved Notes to position 2 of 3." }).waitFor()
      await moveTrigger("count").and(page.locator(":focus")).waitFor()

      await moveTrigger("trend").click()
      menu = moveMenu("trend")
      await menu.waitFor()
      if (!(await menu.getByRole("menuitem", { name: "Move down", exact: true }).isDisabled())) {
        throw new Error("Move down is enabled on the last widget")
      }
      await menu.getByRole("menuitem", { name: "Move up", exact: true }).click()
      await card.locator(`[data-e2e="layout-order"]`)
        .getByText("Shown: Notes changed, Notes over time, Notes", { exact: true }).waitFor()
      await card.locator(`[data-e2e="layout-changes"]`).getByText("Changes: 2", { exact: true })
        .waitFor()
      await live.filter({ hasText: "Moved Notes over time to position 2 of 3." }).waitFor()
      await moveTrigger("trend").and(page.locator(":focus")).waitFor()
    },
  },
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name:
      `LayoutCustomiser (${colorScheme}): Move menu and hidden row stack cleanly with 44 px targets, no overflow, and axe-clean at 360 and 390 px`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      if (colorScheme === "dark") {
        await page.locator("html.dark").waitFor({ state: "attached" })
      }
      const card = page.locator("#demo-LayoutCustomiser")
      await card.locator(`[data-e2e="layout-open"]`).click()
      const dialog = page.locator(`dialog[data-e2e="layout-customiser"]`)
      await dialog.waitFor()
      // Hide the first row so its Hidden badge renders at narrow widths.
      await dialog.locator(`[data-sortable-item="count"] button[role="switch"]`).click()
      await dialog.locator(
        `[data-sortable-item="count"] button[role="switch"][aria-checked="false"]`,
      )
        .waitFor()

      const notes: string[] = []
      for (const width of [360, 390]) {
        await page.setViewportSize({ width, height: 844 })
        await page.evaluate(() =>
          new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        )
        const trigger = dialog.locator(
          `[data-sortable-item="count"] [data-sortable-move] button[aria-haspopup="menu"]`,
        )
        const box = await trigger.boundingBox()
        if (box === null || box.width < 44 || box.height < 44) {
          throw new Error(
            `${colorScheme} ${width}px: Move button box ${JSON.stringify(box)}, wanted >= 44`,
          )
        }
        const check = await dialog.evaluate((el) => {
          const row = el.querySelector(`[data-sortable-item="count"]`)
          const title = row?.querySelector(`[data-sortable-handle] + div span`)
          const badge = title?.nextElementSibling
          const titleRect = title?.getBoundingClientRect()
          const badgeRect = badge?.getBoundingClientRect()
          return {
            pageOverflow: document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
            dialogOverflow: el.scrollWidth - el.clientWidth,
            titleWidth: titleRect?.width ?? 0,
            badgeBelow: badgeRect !== undefined && titleRect !== undefined &&
              badgeRect.top >= titleRect.bottom - 1,
          }
        })
        if (
          check.pageOverflow > 0 || check.dialogOverflow > 0 || check.titleWidth < 40 ||
          !check.badgeBelow
        ) {
          throw new Error(`${colorScheme} ${width}px: ${JSON.stringify(check)}`)
        }
        if (width === 390) {
          const closed = await axeCleanIn(page, `dialog[data-e2e="layout-customiser"]`)
          await trigger.click()
          const menu = dialog.locator(
            `[data-sortable-item="count"] [data-sortable-move] [role="menu"]`,
          )
          await menu.waitFor()
          const open = await axeCleanIn(
            page,
            `dialog[data-e2e="layout-customiser"] [data-sortable-item="count"] [data-sortable-move] [role="menu"]`,
          )
          await page.keyboard.press("Escape")
          // Last row's Move menu opens upward so it does not scroll or clip the modal body.
          const lastTrigger = dialog.locator(
            `[data-sortable-item="trend"] [data-sortable-move] button[aria-haspopup="menu"]`,
          )
          await lastTrigger.click()
          const lastMenu = dialog.locator(
            `[data-sortable-item="trend"] [data-sortable-move] [role="menu"]`,
          )
          await lastMenu.waitFor()
          const lastCheck = await dialog.evaluate((el) => {
            const body = el.querySelector<HTMLElement>(`[role="group"]`)?.parentElement
              ?.parentElement
            const menuEl = el.querySelector<HTMLElement>(
              `[data-sortable-item="trend"] [data-sortable-move] [role="menu"]`,
            )
            const bodyRect = body?.getBoundingClientRect()
            const menuRect = menuEl?.getBoundingClientRect()
            return {
              scrollTop: body?.scrollTop ?? -1,
              clipsTop: bodyRect && menuRect ? menuRect.top < bodyRect.top : true,
              clipsBottom: bodyRect && menuRect ? menuRect.bottom > bodyRect.bottom : true,
            }
          })
          if (lastCheck.scrollTop !== 0 || lastCheck.clipsTop || lastCheck.clipsBottom) {
            throw new Error(
              `${colorScheme} 390px last-row menu scrolled or clipped: ${
                JSON.stringify(lastCheck)
              }`,
            )
          }
          await page.keyboard.press("Escape")
          notes.push(`390px: ${closed}/${open}`)
        } else {
          notes.push(`360px: ${Math.round(box.width)}x${Math.round(box.height)}`)
        }
      }
      return notes.join("; ")
    },
  })),
  {
    name:
      "LayoutCustomiser (RTL): Move menu and hidden row stack cleanly with 44 px targets, no overflow, and axe-clean at 360 and 390 px",
    pageId: "ui",
    run: async (page) => {
      await showArabic(page, "#demo-LayoutCustomiser")
      const card = page.locator("#demo-LayoutCustomiser")
      await card.locator(`[data-e2e="layout-open"]`).click()
      const dialog = page.locator(`dialog[data-e2e="layout-customiser"]`)
      await dialog.waitFor()
      await dialog.locator(`[data-sortable-item="count"] button[role="switch"]`).click()
      await dialog.locator(
        `[data-sortable-item="count"] button[role="switch"][aria-checked="false"]`,
      )
        .waitFor()

      const notes: string[] = []
      for (const width of [360, 390]) {
        await page.setViewportSize({ width, height: 844 })
        await page.evaluate(() =>
          new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        )
        const trigger = dialog.locator(
          `[data-sortable-item="count"] [data-sortable-move] button[aria-haspopup="menu"]`,
        )
        const box = await trigger.boundingBox()
        if (box === null || box.width < 44 || box.height < 44) {
          throw new Error(`RTL ${width}px: Move button box ${JSON.stringify(box)}, wanted >= 44`)
        }
        const check = await dialog.evaluate((el) => {
          const row = el.querySelector(`[data-sortable-item="count"]`)
          const title = row?.querySelector(`[data-sortable-handle] + div span`)
          const badge = title?.nextElementSibling
          const titleRect = title?.getBoundingClientRect()
          const badgeRect = badge?.getBoundingClientRect()
          return {
            pageOverflow: document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
            dialogOverflow: el.scrollWidth - el.clientWidth,
            titleWidth: titleRect?.width ?? 0,
            badgeBelow: badgeRect !== undefined && titleRect !== undefined &&
              badgeRect.top >= titleRect.bottom - 1,
          }
        })
        if (
          check.pageOverflow > 0 || check.dialogOverflow > 0 || check.titleWidth < 40 ||
          !check.badgeBelow
        ) {
          throw new Error(`RTL ${width}px: ${JSON.stringify(check)}`)
        }
        if (width === 390) {
          notes.push(`390px: ${await axeCleanIn(page, `dialog[data-e2e="layout-customiser"]`)}`)
        } else {
          notes.push(`360px: ${Math.round(box.width)}x${Math.round(box.height)}`)
        }
      }
      return notes.join("; ")
    },
  },
  {
    name: "DashboardGrid: adjacent stat cards stay equally tall when only one title wraps",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const row = page.locator(
        `#demo-DashboardGrid [data-e2e="dashboard-grid-default"] [data-min-stat-width]`,
      )
      await row.waitFor()
      await page.evaluate(() => document.fonts.ready)
      const pair = await row.getByRole("group").evaluateAll((cards) =>
        cards.slice(0, 2).map((card) => {
          const { top, right, left, height } = card.getBoundingClientRect()
          const title = card.querySelector("h2")!
          const lines = title.clientHeight / parseFloat(getComputedStyle(title).lineHeight)
          return { top, right, left, height, lines }
        })
      )
      const [first, second] = pair
      if (
        first.top !== second.top || first.right > second.left || first.lines !== 1 ||
        second.lines !== 2
      ) {
        throw new Error(`Expected adjacent one- and two-line titles: ${JSON.stringify(pair)}`)
      }
      if (first.height !== second.height) {
        throw new Error(`Unequal stat card heights: ${first.height} and ${second.height}`)
      }
      return await axeCleanIn(page, "#demo-DashboardGrid")
    },
  },
  {
    name: "DashboardGrid: reordering two stats in one row keeps the row and its cards mounted",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-LayoutCustomiser")
      const row = card.locator(`[role="region"] > div`).first()
      const cards = row.locator(`:scope > div > [role="group"]`)
      // Marks on the DOM nodes survive only if Preact keeps the nodes rather than remounting them.
      await row.evaluate((el: HTMLElement) => el.dataset.mark = "kept")
      await cards.evaluateAll((els: HTMLElement[]) => els.forEach((el) => el.dataset.mark = "kept"))

      await card.locator(`[data-e2e="layout-open"]`).click()
      const dialog = page.locator(`dialog[data-e2e="layout-customiser"]`)
      const handle = dialog.getByRole("button", { name: "Reorder Notes changed", exact: true })
      await handle.focus()
      await page.keyboard.press("Space")
      await page.keyboard.press("ArrowUp")
      await page.keyboard.press("Space")
      await card.locator(`[data-e2e="layout-order"]`)
        .getByText("Shown: Notes changed, Notes, Notes over time", { exact: true }).waitFor()

      const marks = {
        row: await row.evaluate((el: HTMLElement) => el.dataset.mark ?? null),
        cards: await cards.evaluateAll((els: HTMLElement[]) =>
          els.map((el) => el.dataset.mark ?? null)
        ),
      }
      if (marks.row !== "kept" || marks.cards.join() !== "kept,kept") {
        throw new Error(`the stat row or a card was remounted: ${JSON.stringify(marks)}`)
      }
    },
  },
  {
    name: "DashboardGrid: the first of three stats is wide only while the stats are two columns, " +
      "and its menu opens beside its button",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      const grid = page.locator(`#demo-DashboardGrid [data-e2e="dashboard-grid-odd"]`)
      const said: string[] = []
      for (const width of [358, 511, 512, 513]) {
        const read = await grid.evaluate((wrapper: HTMLElement, width) => {
          wrapper.style.width = `${width}px`
          const row = wrapper.querySelector(`[role="region"] > div`)!
          const boxes = [...row.children].map((child) => child.getBoundingClientRect())
          const edges = row.getBoundingClientRect()
          const rows = [...new Set(boxes.map((box) => Math.round(box.top)))].map((top) => {
            const line = boxes.filter((box) => Math.round(box.top) === top)
            return {
              cards: line.length,
              // What a row leaves empty at either side.
              hole: Math.round(
                Math.min(...line.map((box) => box.left)) - edges.left + edges.right -
                  Math.max(...line.map((box) => box.right)),
              ),
            }
          })
          return { width: Math.round(edges.width), rows }
        }, width)
        const expected = width < 512 ? "1,2" : "3"
        const cards = read.rows.map((row) => row.cards).join()
        if (read.width !== width || cards !== expected || read.rows.some((row) => row.hole > 1)) {
          throw new Error(`at ${width} px wanted rows ${expected}: ${JSON.stringify(read)}`)
        }
        said.push(`${width} px: ${cards}`)
      }

      await page.setViewportSize({ width: 390, height: 844 })
      const card = page.locator("#demo-LayoutCustomiser").getByRole("group", {
        name: "Notes changed",
      })
      const button = card.getByRole("button").first()
      await button.scrollIntoViewIfNeeded()
      await button.click()
      const menu = card.getByRole("menu")
      await menu.waitFor()
      const from = (await button.boundingBox())!
      const to = (await menu.boundingBox())!
      const gap = Math.min(
        Math.abs(to.y - (from.y + from.height)),
        Math.abs(from.y - (to.y + to.height)),
      )
      if (gap > 16 || to.x < 0 || to.x + to.width > 390) {
        throw new Error(`the menu is away from its button: ${JSON.stringify({ from, to })}`)
      }
      return `${said.join("; ")}; menu ${gap} px from its button`
    },
  },
  ...([false, true] as const).map((javaScriptEnabled): Spec => ({
    name:
      `DashboardGrid: style-src 'self' keeps column widths and spans matching unrestricted rendering ${
        javaScriptEnabled ? "after hydration" : "before hydration"
      }`,
    pageId: "ui",
    run: async (page, operation) => {
      const viewports = [
        { width: 390, height: 844 },
        { width: 768, height: 900 },
        { width: 1280, height: 900 },
      ] as const
      const readGrid = (demo: typeof page, wrapperSelector: string) =>
        demo.locator(`#demo-DashboardGrid ${wrapperSelector} [role="region"]`).evaluate((grid) => {
          const round = (n: number) => Math.round(n * 10) / 10
          const rows = [...grid.children] as HTMLElement[]
          if (rows.length !== 2) {
            throw new Error(`expected 2 rows in DashboardGrid, got ${rows.length}`)
          }
          const statRow = rows[0]
          const fullRow = rows[1]
          const minStatWidth = statRow.dataset.minStatWidth ?? ""
          const fullHasAttr = fullRow.hasAttribute("data-min-stat-width")
          const template = getComputedStyle(statRow).gridTemplateColumns
          const trackWidths = template === "none"
            ? []
            : template.trim().split(/\s+/).map((track) => round(parseFloat(track)))
          const gapPx = parseFloat(getComputedStyle(statRow).columnGap) || 0
          const gridBox = grid.getBoundingClientRect()
          const statRowWidth = round(statRow.getBoundingClientRect().width)
          const stats = [...statRow.children].map((item) => {
            const box = item.getBoundingClientRect()
            return {
              left: round(box.left - gridBox.left),
              top: round(box.top - gridBox.top),
              width: round(box.width),
              height: round(box.height),
            }
          })
          const fullBox = fullRow.getBoundingClientRect()
          const full = {
            left: round(fullBox.left - gridBox.left),
            top: round(fullBox.top - gridBox.top),
            width: round(fullBox.width),
            height: round(fullBox.height),
          }
          const firstRowTop = stats[0]?.top ?? 0
          const row1Count = stats.filter((stat) => Math.abs(stat.top - firstRowTop) <= 1).length
          const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
          const minPx = minStatWidth.endsWith("rem")
            ? parseFloat(minStatWidth) * rem
            : parseFloat(minStatWidth)
          return {
            minStatWidth,
            fullHasAttr,
            minPx: round(minPx),
            gapPx: round(gapPx),
            gridWidth: round(gridBox.width),
            statRowWidth,
            template,
            trackCount: trackWidths.length,
            trackWidths,
            row1Count,
            stats,
            full,
          }
        })
      const settle = (demo: typeof page) =>
        demo.evaluate(() =>
          new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        )
      const assertGrid = (
        label: string,
        viewport: { width: number; height: number },
        expectedMin: string,
        grid: Awaited<ReturnType<typeof readGrid>>,
      ) => {
        if (grid.minStatWidth !== expectedMin) {
          throw new Error(
            `${label} ${viewport.width}px: expected data-min-stat-width="${expectedMin}", got "${grid.minStatWidth}"`,
          )
        }
        if (grid.fullHasAttr) {
          throw new Error(
            `${label} ${viewport.width}px: full row should not set data-min-stat-width`,
          )
        }
        // `auto-fit` collapses empty trailing tracks to `0px`, so only positive tracks hold cards.
        const occupiedTracks = grid.trackWidths.filter((width) => width > 0)
        if (
          grid.trackWidths.some((width) => !Number.isFinite(width) || width < 0) ||
          occupiedTracks.length !== grid.row1Count ||
          occupiedTracks.length < 1
        ) {
          throw new Error(
            `${label} ${viewport.width}px: invalid gridTemplateColumns ${JSON.stringify(grid)}`,
          )
        }
        if (Math.abs(grid.full.width - grid.gridWidth) > 1) {
          throw new Error(
            `${label} ${viewport.width}px: full widget width ${grid.full.width} !== grid width ${grid.gridWidth}`,
          )
        }
        const effectiveMin = Math.min(grid.minPx, (grid.statRowWidth - grid.gapPx) / 2)
        if (grid.stats.some((stat) => stat.width < effectiveMin - 1)) {
          throw new Error(
            `${label} ${viewport.width}px: stat card narrower than min ${effectiveMin}: ${
              JSON.stringify(grid)
            }`,
          )
        }
        if (viewport.width === 390 && grid.row1Count !== 2) {
          throw new Error(
            `${label} 390px: expected 2 stat columns on row 1, got ${grid.row1Count}: ${
              JSON.stringify(grid)
            }`,
          )
        }
      }

      return await checkStrictCspParity(
        page,
        javaScriptEnabled,
        "#demo-DashboardGrid",
        operation,
        async (demo) => {
          const results = []
          for (const viewport of viewports) {
            operation(
              `measuring #demo-DashboardGrid at ${viewport.width}px (scripts ${javaScriptEnabled})`,
            )
            await demo.setViewportSize(viewport)
            const defaultGrid = await readGrid(demo, `[data-e2e="dashboard-grid-default"]`)
            const customGrid = await readGrid(demo, `[data-e2e="dashboard-grid-custom"]`)
            assertGrid("default", viewport, "10rem", defaultGrid)
            assertGrid("custom", viewport, "16rem", customGrid)
            if (viewport.width === 1280 && !(defaultGrid.row1Count > customGrid.row1Count)) {
              throw new Error(
                `1280px: expected default 10rem (${defaultGrid.row1Count} cols) to fit more columns than 16rem (${customGrid.row1Count} cols): ${
                  JSON.stringify({ defaultGrid, customGrid })
                }`,
              )
            }
            results.push({ width: viewport.width, defaultGrid, customGrid })
          }
          return results
        },
        async (demo) => {
          const viewport = { width: 1280, height: 900 }
          await demo.setViewportSize(viewport)
          await settle(demo)
          const card = demo.locator("#demo-DashboardGrid")
          const customStatRow = card.locator(
            `[data-e2e="dashboard-grid-custom"] [role="region"] > div`,
          ).first()
          const defaultGrid = await readGrid(demo, `[data-e2e="dashboard-grid-default"]`)
          const initialCustom = await readGrid(demo, `[data-e2e="dashboard-grid-custom"]`)
          assertGrid("initial custom", viewport, "16rem", initialCustom)

          await card.locator(`[data-e2e="dashboard-grid-min-10rem"]`).click()
          await customStatRow.and(demo.locator(`[data-min-stat-width="10rem"]`)).waitFor()
          await settle(demo)
          const updated10 = await readGrid(demo, `[data-e2e="dashboard-grid-custom"]`)
          assertGrid("updated 10rem", viewport, "10rem", updated10)
          if (
            updated10.template !== defaultGrid.template ||
            updated10.row1Count !== defaultGrid.row1Count ||
            !(updated10.row1Count > initialCustom.row1Count)
          ) {
            throw new Error(
              `after switching to 10rem: ${
                JSON.stringify({ defaultGrid, initialCustom, updated10 })
              }`,
            )
          }

          await card.locator(`[data-e2e="dashboard-grid-min-14rem"]`).click()
          await customStatRow.and(demo.locator(`[data-min-stat-width="14rem"]`)).waitFor()
          await settle(demo)
          const updated14 = await readGrid(demo, `[data-e2e="dashboard-grid-custom"]`)
          assertGrid("updated 14rem", viewport, "14rem", updated14)

          await card.locator(`[data-e2e="dashboard-grid-min-16rem"]`).click()
          await customStatRow.and(demo.locator(`[data-min-stat-width="16rem"]`)).waitFor()
          await settle(demo)
          const restored16 = await readGrid(demo, `[data-e2e="dashboard-grid-custom"]`)
          assertGrid("restored 16rem", viewport, "16rem", restored16)
          if (restored16.template !== initialCustom.template) {
            throw new Error(
              `after restoring 16rem: expected ${initialCustom.template}, got ${restored16.template}`,
            )
          }

          await demo.setViewportSize({ width: 390, height: 844 })
          await settle(demo)
          const label = card.getByText("Minimum stat width", { exact: true })
          if (!(await label.isVisible())) {
            throw new Error("DashboardGrid width switcher label is not visible at 390px")
          }
          const group = card.getByRole("group", { name: "Minimum stat width", exact: true })
          await group.waitFor()
          for (const width of ["10rem", "14rem", "16rem"]) {
            const button = group.locator(`[data-e2e="dashboard-grid-min-${width}"]`)
            const box = await button.boundingBox()
            if (box === null || box.height < 44) {
              throw new Error(
                `390px: DashboardGrid ${width} button height ${box?.height ?? null}, wanted >= 44`,
              )
            }
          }
          const overflow = await card.evaluate((el) => ({
            page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            card: el.scrollWidth - el.clientWidth,
          }))
          if (overflow.page > 0 || overflow.card > 0) {
            throw new Error(
              `390px: DashboardGrid overflows horizontally: ${JSON.stringify(overflow)}`,
            )
          }
        },
      )
    },
  })),
  {
    name: "DateRangePicker: onChange reports the preset the person chose",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-DateRangePicker")
      await card.locator("button[aria-controls]").first().click()
      await card.getByRole("button", { name: "This month", exact: true }).click()
      await card.locator(`[data-e2e="controlled-preset"]`)
        .getByText("preset: this-month", { exact: true }).waitFor()
    },
  },
]

export const specs: readonly Spec[] = [
  ...dashboardSpecs,
]
