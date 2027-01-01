import { expectNotCovered } from "@spy4x/preact-playwright"
import type { Page, Route } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { showArabic } from "./shared.ts"

/** The currency panel opened from a table cell that scrolls, which would clip it. */
function moneyInputCellSpecs(): Spec[] {
  /** Moves the guide field into a scrolling cell of a table fixed `top` px down the viewport. */
  const placeInCell = async (page: Page, top: number, dir = "ltr", left = 32) => {
    const trigger = page.locator(
      `#demo-MoneyInput button[aria-controls="guide-money-picker-currency-panel"]`,
    )
    const rowHeight = await trigger.evaluate(async (node, { top, dir, left }) => {
      await document.fonts.ready
      const field = node.parentElement!
      const scroller = document.createElement("div")
      scroller.style.cssText =
        `position:fixed;left:${left}px;top:${top}px;width:290px;height:60px;overflow:auto;z-index:99`
      field.before(scroller)
      const table = document.createElement("table")
      table.dir = dir
      table.style.cssText = "table-layout:fixed;width:100%;margin-bottom:100px"
      scroller.append(table)
      const cell = table.insertRow().insertCell()
      cell.style.overflow = "auto"
      cell.append(field)
      return cell.offsetHeight
    }, { top, dir, left })
    return {
      page,
      trigger,
      rowHeight,
      panel: page.locator("#guide-money-picker-currency-panel"),
      search: page.locator("#guide-money-picker-currency-picker"),
      list: page.locator("#guide-money-picker-currency-picker-listbox"),
      readout: page.locator(`#demo-MoneyInput [data-e2e="money-picker-value"]`),
    }
  }
  type Placed = Awaited<ReturnType<typeof placeInCell>>

  /** Opens the panel and throws unless it is on screen, in the top layer, by the field. */
  const openAbove = async (
    { trigger, panel, search, rowHeight, page }: Placed,
    side: "down" | "up",
  ) => {
    await trigger.click()
    await search.and(page.locator(":focus")).waitFor()
    const layout = await panel.evaluate((node) => {
      const cell = node.closest("td")!
      const field = node.parentElement!.getBoundingClientRect()
      const box = node.getBoundingClientRect()
      const width = document.documentElement.clientWidth
      return {
        layered: node.matches(":popover-open"),
        rowHeight: cell.offsetHeight,
        cellScroll: cell.scrollTop,
        down: box.top - field.bottom,
        up: field.top - box.bottom,
        onScreen: box.left >= 8 && box.right <= width - 8 && box.top >= 0 &&
          box.bottom <= document.documentElement.clientHeight,
        // The panel ends at the field's end edge, or as near as the screen allows.
        end: getComputedStyle(cell).direction === "rtl"
          ? box.left - field.left
          : box.left - Math.max(8, field.right - box.width),
      }
    })
    if (
      !layout.layered || layout.rowHeight !== rowHeight || layout.cellScroll !== 0 ||
      Math.abs(layout[side] - 7) >= 1 || !layout.onScreen || Math.abs(layout.end) >= 2
    ) {
      throw new Error(
        `expected a ${side}ward panel over a ${rowHeight}px row, got ${JSON.stringify(layout)}`,
      )
    }
    await expectNotCovered(panel)
  }

  /** Opens the currency list and throws unless it lies whole on screen, above the panel. */
  const openList = async ({ page, list }: Placed) => {
    await page.keyboard.press("ArrowDown")
    await list.waitFor()
    const layout = await list.evaluate((node) => {
      const box = node.getBoundingClientRect()
      return {
        layered: node.closest(":popover-open")?.id !== "guide-money-picker-currency-panel",
        height: box.height,
        onScreen: box.left >= 0 && box.right <= document.documentElement.clientWidth &&
          box.top >= 0 && box.bottom <= document.documentElement.clientHeight,
      }
    })
    if (!layout.layered || !layout.onScreen || layout.height < 44) {
      throw new Error(`expected a whole currency list on screen, got ${JSON.stringify(layout)}`)
    }
    await expectNotCovered(list)
  }

  /** Throws unless the panel closed with nothing left behind, by default with focus returned. */
  const expectClosed = async (
    { page, trigger, panel }: Placed,
    how: string,
    returnsFocus = true,
  ) => {
    const within = { timeout: 5000 }
    await panel.waitFor({ state: "hidden", ...within }).catch(() => {
      throw new Error(`${how} left the panel open`)
    })
    if (returnsFocus) {
      await trigger.and(page.locator(":focus")).waitFor(within).catch(() => {
        throw new Error(`${how} did not return focus to the trigger`)
      })
    }
    const left = await panel.evaluate((node) => ({
      popover: node.hasAttribute("popover") || document.querySelector(":popover-open") !== null,
      style: node.getAttribute("style"),
      focused: node.parentElement!.contains(document.activeElement),
    }))
    if (left.popover || left.style !== null || left.focused !== returnsFocus) {
      throw new Error(`${how} left ${JSON.stringify(left)}`)
    }
  }

  return [
    ...[390, 1440].flatMap((width) =>
      ["ltr", "rtl"].map((dir): Spec => ({
        name:
          `MoneyInput in a scrolling cell at ${width}px ${dir} opens its currencies above it, ` +
          "keeps the amount, and closes both layers on Escape, a choice, a scroll and row removal",
        pageId: "ui",
        run: async (page) => {
          await page.setViewportSize({ width, height: 820 })
          // At 1440px the panel has room to reach the field's end; at 390px the screen stops it.
          const picker = await placeInCell(page, 350, dir, width === 1440 ? 400 : 32)
          const { trigger, panel, search, list, readout } = picker

          await openAbove(picker, "down")
          await axeCleanIn(page, "#guide-money-picker-currency-panel")
          await openList(picker)
          await list.evaluate(async (node) => {
            node.scrollTop = 40
            // A scroll event fires before the next frame; two frames leave time for a wrong close.
            for (let frame = 0; frame < 2; frame++) {
              await new Promise((resolve) => requestAnimationFrame(resolve))
            }
            if (node.scrollTop !== 40) throw new Error("the currency list does not scroll")
            if (!node.checkVisibility()) throw new Error("scrolling the currency list closed it")
          })
          await page.keyboard.press("Escape")
          await list.waitFor({ state: "hidden" })
          if (!await search.and(page.locator(":focus")).isVisible()) {
            throw new Error("the first Escape closed more than the currency list")
          }
          await page.keyboard.press("Escape")
          await expectClosed(picker, "Escape")

          await openAbove(picker, "down")
          await search.fill("jpy")
          await search.press("Enter")
          await expectClosed(picker, "Enter on a currency")
          await readout.filter({ hasText: "amount: 1250 · currency: JPY" }).waitFor()

          await openAbove(picker, "down")
          await openList(picker)
          await list.getByRole("option", { name: "KWD" }).click()
          await expectClosed(picker, "a click on a currency")
          await readout.filter({ hasText: "amount: 1250 · currency: KWD" }).waitFor()

          await openAbove(picker, "down")
          await openList(picker)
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
          await openList(picker)
          await panel.evaluate((node) => node.closest("tr")!.remove())
          await page.locator(":popover-open").waitFor({ state: "detached" })
        },
      }))
    ),
    {
      name:
        "MoneyInput in a scrolling cell near the viewport bottom opens its currencies up, and " +
        "closes on a resize, an outside press, Tab and being disabled",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1440, height: 820 })
        const picker = await placeInCell(page, 760)
        await openAbove(picker, "up")
        await openList(picker)
        await page.setViewportSize({ width: 1400, height: 820 })
        await expectClosed(picker, "a resize")

        await openAbove(picker, "up")
        await openList(picker)
        await page.mouse.click(1200, 20)
        await expectClosed(picker, "an outside press", false)

        await openAbove(picker, "up")
        await page.keyboard.press("Tab")
        await expectClosed(picker, "Tab", false)

        await openAbove(picker, "up")
        // A scripted click: a real press would already close the panel as an outside one.
        await page.locator(`#demo-MoneyInput [data-e2e="money-picker-lock"]`)
          .evaluate((node) => (node as HTMLElement).click())
        await expectClosed(picker, "disabling the field", false)
      },
    },
    {
      name: "MoneyInput in a scrolling cell with room on neither side scrolls inside its panel",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 220 })
        const picker = await placeInCell(page, 80)
        const { panel, search, readout } = picker
        await openAbove(picker, "down")
        if (!await panel.evaluate((node) => node.scrollHeight > node.clientHeight)) {
          throw new Error("the panel fits, so this layout does not test a short screen")
        }
        await expectNotCovered(search)
        await search.fill("jpy")
        await search.press("Enter")
        await expectClosed(picker, "Enter on a currency")
        await readout.filter({ hasText: "amount: 1250 · currency: JPY" }).waitFor()
      },
    },
  ]
}

/**
 * Specs proving `MoneyInput autoFocus` takes focus when the `Modal` around it opens: the native
 * `<dialog>` focuses the element carrying `autofocus` in `showModal()`, so the attribute has to
 * reach the visible input after hydration. Check the attribute too, since the first field can
 * receive focus without it. The others prove what a refused amount shows, where focus lands on a
 * refused submit, that whitespace typed before hydration is cleared on mount, that blur
 * re-formats with the caller's `decimals`, and that a disabled field posts no amount.
 */
export const specs: readonly Spec[] = [
  {
    name: "MoneyInput autoFocus: the amount has focus when the Modal around it opens",
    pageId: "ui",
    run: async (page) => {
      await page.locator(`#demo-MoneyInput [data-e2e="money-dialog-open"]`).click()
      // `showModal()` moves focus before it returns, so once the dialog is modal, focus is set.
      await page.locator(`dialog[data-e2e="guide-money-dialog"]:modal`).waitFor()
      const focused = await page.evaluate(() => {
        const active = document.activeElement
        if (active === null) return "nothing"
        return active.id || active.getAttribute("aria-label") || active.tagName
      })
      if (focused !== "guide-money-dialog-amount") throw new Error(`focus is on ${focused}`)
      if (await page.locator("#guide-money-dialog-amount").getAttribute("autofocus") === null) {
        throw new Error("MoneyInput did not forward autofocus to the amount field")
      }
      return await axeCleanIn(page, `dialog[data-e2e="guide-money-dialog"]`)
    },
  },
  {
    name: "MoneyInput: too many decimals shows a Field-style error and no browser bubble on submit",
    pageId: "ui",
    run: async (page) => {
      const field = page.locator("#guide-money-input")
      await field.fill("1,234")
      const status = page.locator("#guide-money-input-status")
        .filter({ hasText: "EUR takes up to 2 decimal places" })
      await status.waitFor()
      const look = await status.evaluate((element) => {
        // A `Field` error is the danger colour: a probe with that utility gives its value.
        const probe = document.createElement("span")
        probe.className = "text-danger"
        document.body.append(probe)
        const danger = getComputedStyle(probe).color
        probe.remove()
        const style = getComputedStyle(element)
        return { color: style.color, danger, display: style.display, size: style.fontSize }
      })
      if (look.color !== look.danger || look.display !== "block" || look.size !== "14px") {
        throw new Error(`the message does not look like a field error: ${JSON.stringify(look)}`)
      }
      // Registered after the component's own handler, so it sees whether that one cancelled the
      // event, which is what keeps the browser's bubble from covering the message.
      await field.evaluate((input) => {
        input.addEventListener("invalid", (event) => {
          input.dataset.bubble = event.defaultPrevented ? "held" : "shown"
        })
      })
      await page.locator(`[data-e2e="money-input-submit"]`).click()
      await field.and(page.locator(`[data-bubble]`)).waitFor()
      const bubble = await field.getAttribute("data-bubble")
      if (bubble !== "held") throw new Error(`the browser's own bubble was ${bubble}`)
      await page.locator(`[data-e2e="money-input-submits"]`)
        .filter({ hasText: "submits: 0," }).waitFor()
      // Cancelling `invalid` hides the browser bubble and also stops the browser from focusing the
      // first invalid control, so MoneyInput moves focus itself on the next task so its error is
      // read again.
      await page.waitForFunction(() => document.activeElement?.id === "guide-money-input")
      const state = await field.evaluate((input) => {
        const active = document.activeElement
        const statusEl = document.querySelector("#guide-money-input-status")
        return {
          activeId: active === null
            ? "nothing"
            : active.id || active.getAttribute("data-e2e") || active.tagName,
          ariaInvalid: input.getAttribute("aria-invalid"),
          ariaDescribedBy: input.getAttribute("aria-describedby") ?? "",
          statusRole: statusEl?.getAttribute("role") ?? null,
          statusText: statusEl?.textContent?.trim() ?? "",
        }
      })
      if (state.activeId !== "guide-money-input") {
        throw new Error(`after refused submit focus is on ${state.activeId}`)
      }
      if (
        state.ariaInvalid !== "true" ||
        !state.ariaDescribedBy.includes("guide-money-input-status")
      ) {
        throw new Error(`field ARIA after refused submit: ${JSON.stringify(state)}`)
      }
      if (
        state.statusRole !== "status" ||
        state.statusText !== "EUR takes up to 2 decimal places"
      ) {
        throw new Error(`status region after refused submit: ${JSON.stringify(state)}`)
      }
      return await axeCleanIn(page, `#demo-MoneyInput form:has(#guide-money-input)`)
    },
  },
  {
    name: "MoneyInput: refused submit does not steal focus from an earlier invalid control",
    pageId: "ui",
    run: async (page) => {
      const field = page.locator("#guide-money-input")
      await field.fill("1,234")
      await page.locator("#guide-money-input-status")
        .filter({ hasText: "EUR takes up to 2 decimal places" }).waitFor()
      // Model a preceding invalid field whose own `invalid` handler cancels the bubble and takes
      // focus: a later MoneyInput must see it is not the first invalid control and leave focus
      // alone.
      await field.evaluate((input) => {
        if (!(input instanceof HTMLInputElement)) throw new Error("expected an input element")
        const form = input.form
        if (form === null) throw new Error("MoneyInput is not inside a form")
        const earlier = document.createElement("input")
        earlier.id = "earlier-invalid"
        earlier.type = "text"
        earlier.required = true
        earlier.setAttribute("aria-label", "Earlier required field")
        earlier.addEventListener("invalid", (event) => {
          event.preventDefault()
          earlier.focus()
        })
        form.prepend(earlier)
        input.addEventListener("invalid", (event) => {
          input.dataset.bubble = event.defaultPrevented ? "held" : "shown"
        })
      })
      await page.locator(`[data-e2e="money-input-submit"]`).click()
      await field.and(page.locator(`[data-bubble="held"]`)).waitFor()
      await page.locator(`[data-e2e="money-input-submits"]`)
        .filter({ hasText: "submits: 0," }).waitFor()
      // Yield past any deferred focus task queued during `invalid`.
      await page.evaluate(() =>
        new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 0)))
      )
      const activeId = await page.evaluate(() => {
        const active = document.activeElement
        return active === null
          ? "nothing"
          : active.id || active.getAttribute("data-e2e") || active.tagName
      })
      if (activeId !== "earlier-invalid") {
        throw new Error(`expected focus on earlier-invalid, got ${activeId}`)
      }
      return "focus stayed on earlier-invalid"
    },
  },
  {
    name: "MoneyInput: refused submit does not steal focus from an earlier plain required field",
    pageId: "ui",
    run: async (page) => {
      const field = page.locator("#guide-money-input")
      await field.fill("1,234")
      await page.locator("#guide-money-input-status")
        .filter({ hasText: "EUR takes up to 2 decimal places" }).waitFor()
      await field.evaluate((input) => {
        if (!(input instanceof HTMLInputElement)) throw new Error("expected an input element")
        const form = input.form
        if (form === null) throw new Error("MoneyInput is not inside a form")
        const earlier = document.createElement("input")
        earlier.id = "earlier-required"
        earlier.type = "text"
        earlier.required = true
        earlier.setAttribute("aria-label", "Earlier required field")
        form.prepend(earlier)
        input.addEventListener("invalid", (event) => {
          input.dataset.bubble = event.defaultPrevented ? "held" : "shown"
        })
      })
      await page.locator(`[data-e2e="money-input-submit"]`).click()
      await field.and(page.locator(`[data-bubble="held"]`)).waitFor()
      await page.locator(`[data-e2e="money-input-submits"]`)
        .filter({ hasText: "submits: 0," }).waitFor()
      await page.evaluate(() =>
        new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 0)))
      )
      const activeId = await page.evaluate(() => {
        const active = document.activeElement
        return active === null
          ? "nothing"
          : active.id || active.getAttribute("data-e2e") || active.tagName
      })
      if (activeId !== "earlier-required") {
        throw new Error(`expected focus on earlier-required, got ${activeId}`)
      }
      return "focus stayed on earlier-required"
    },
  },
  {
    name: "MoneyInput: refused submit keeps focus over a later plain required field",
    pageId: "ui",
    run: async (page) => {
      const field = page.locator("#guide-money-input")
      await field.fill("1,234")
      await page.locator("#guide-money-input-status")
        .filter({ hasText: "EUR takes up to 2 decimal places" }).waitFor()
      await field.evaluate((input) => {
        if (!(input instanceof HTMLInputElement)) throw new Error("expected an input element")
        const form = input.form
        if (form === null) throw new Error("MoneyInput is not inside a form")
        const later = document.createElement("input")
        later.id = "later-required"
        later.type = "text"
        later.required = true
        later.setAttribute("aria-label", "Later required field")
        form.append(later)
        input.addEventListener("invalid", (event) => {
          input.dataset.bubble = event.defaultPrevented ? "held" : "shown"
        })
      })
      await page.locator(`[data-e2e="money-input-submit"]`).click()
      await field.and(page.locator(`[data-bubble="held"]`)).waitFor()
      await page.locator(`[data-e2e="money-input-submits"]`)
        .filter({ hasText: "submits: 0," }).waitFor()
      try {
        await page.waitForFunction(() => document.activeElement?.id === "guide-money-input")
      } catch {
        // Fall through to report whichever element kept focus.
      }
      await page.evaluate(() =>
        new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 0)))
      )
      const activeId = await page.evaluate(() => {
        const active = document.activeElement
        return active === null
          ? "nothing"
          : active.id || active.getAttribute("data-e2e") || active.tagName
      })
      if (activeId !== "guide-money-input") {
        throw new Error(`expected focus on guide-money-input, got ${activeId}`)
      }
      return "focus stayed on guide-money-input"
    },
  },
  {
    name:
      "MoneyInput: clears spaces typed before hydration so a required field cannot submit blank text",
    pageId: "ui",
    run: async (page) => {
      let release = () => {}
      const gate = new Promise<void>((resolve) => release = resolve)
      const pattern = "**/assets/main.*.js"
      const holdBundle = async (route: Route) => {
        await gate
        await route.continue()
      }
      await page.route(pattern, holdBundle)
      try {
        await page.reload({ waitUntil: "commit" })
        const field = page.locator("#guide-money-input")
        await field.waitFor()
        const hydratedBefore = await page.evaluate(() =>
          document.documentElement.dataset.hydrated === "true"
        )
        if (hydratedBefore) {
          throw new Error("the page hydrated before its main bundle was released")
        }
        await field.fill("   ")
        const before = await field.inputValue()
        if (before !== "   ") {
          throw new Error(`expected unhydrated field to hold "   ", got ${JSON.stringify(before)}`)
        }
        release()
        await page.locator(`html[data-hydrated="true"]`).waitFor({ state: "attached" })
        const after = await field.inputValue()
        if (after !== "") {
          throw new Error(`after hydration the field still held ${JSON.stringify(after)}`)
        }
        return `cleared ${JSON.stringify(before)} on mount`
      } finally {
        release()
        await page.unroute(pattern, holdBundle)
      }
    },
  },
  {
    name: "MoneyInput: an amount past the safe range says it is too large, in the caller's words",
    pageId: "ui",
    run: async (page) => {
      await page.locator("#guide-money-input").fill("99999999999999999")
      await page.locator("#guide-money-input-status")
        .filter({ hasText: "This amount is too large" }).waitFor()
      await page.locator("#guide-money-btc").fill("100000000")
      await page.locator("#guide-money-btc-status")
        .filter({ hasText: "No balance is that large" }).waitFor()
      return await axeCleanIn(page, `#demo-MoneyInput`)
    },
  },
  {
    name: "MoneyInput: leaving the BTC field re-formats the amount with all 8 of its decimals",
    pageId: "ui",
    run: async (page) => {
      const coin = page.locator("#demo-MoneyInput #guide-money-btc")
      // The guide starts the field at one satoshi; its second character is the decimal mark.
      const decimal = (await coin.inputValue())[1]
      await coin.click()
      await coin.fill(`1${decimal}5`)
      await page.keyboard.press("Tab")
      // A real blur re-formats the text; wait for that, then read what it became.
      await page.waitForFunction(() => {
        const field = document.querySelector<HTMLInputElement>("#guide-money-btc")
        return field !== null && document.activeElement !== field && field.value.length > 3
      })
      const shown = await coin.inputValue()
      if (shown !== `1${decimal}50000000`) {
        throw new Error(`after blur the field reads "${shown}", wanted 1${decimal}50000000`)
      }
      return `after blur: ${shown}`
    },
  },
  {
    name: "MoneyInput disabled: a real submit posts no amount, and posts it again once enabled",
    pageId: "ui",
    run: async (page) => {
      const lock = page.locator(`[data-e2e="money-input-lock"]`)
      const submit = page.locator(`[data-e2e="money-input-submit"]`)
      const submits = page.locator(`[data-e2e="money-input-submits"]`)
      await lock.click()
      await page.locator("#guide-money-input:disabled").waitFor()
      await submit.click()
      await submits.filter({ hasText: "submits: 1," }).waitFor()
      const posted = await submits.textContent()
      if (!posted?.includes("posted: (none)")) throw new Error(`a disabled field ${posted}`)
      await lock.click()
      await page.locator("#guide-money-input:enabled").waitFor()
      await submit.click()
      await submits.filter({ hasText: "submits: 2, posted: 1999" }).waitFor()
      return await axeCleanIn(page, `#demo-MoneyInput`)
    },
  },
  {
    name:
      "MoneyInput: changing decimals on an unfocused field reformats immediately and clears errors",
    pageId: "ui",
    run: async (page) => {
      const coin = page.locator("#demo-MoneyInput #guide-money-btc")
      const toggle = page.locator(`[data-e2e="money-btc-decimals-toggle"]`)
      const status = page.locator("#guide-money-btc-status")
      const initial = await coin.inputValue()
      if (!/^0[.,]00000001$/.test(initial)) {
        throw new Error(`expected initial BTC value with 8 decimals, got "${initial}"`)
      }
      const decimal = initial[1]
      const settle = () =>
        page.evaluate(() =>
          new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 0)))
        )

      await toggle.click()
      await toggle.filter({ hasText: "Use 8 decimals" }).waitFor()
      await settle()
      const twoDecimals = await coin.inputValue()
      if (twoDecimals !== `0${decimal}01`) {
        throw new Error(
          `after changing decimals to 2 the field reads "${twoDecimals}", wanted "0${decimal}01"`,
        )
      }

      await toggle.click()
      await toggle.filter({ hasText: "Use 2 decimals" }).waitFor()
      await settle()
      const eightDecimals = await coin.inputValue()
      if (eightDecimals !== `0${decimal}00000001`) {
        throw new Error(
          `after changing decimals to 8 the field reads "${eightDecimals}", ` +
            `wanted "0${decimal}00000001"`,
        )
      }

      await coin.fill(`0${decimal}000000001`)
      await status.filter({ hasText: "BTC takes up to 8 decimal places" }).waitFor()
      await toggle.click()
      await toggle.filter({ hasText: "Use 8 decimals" }).waitFor()
      await settle()
      const cleared = await coin.inputValue()
      const statusText = (await status.textContent())?.trim() ?? ""
      if (cleared !== `0${decimal}01` || statusText !== "") {
        throw new Error(
          `expected decimals change to clear error and show "0${decimal}01", ` +
            `got "${cleared}" with status "${statusText}"`,
        )
      }
      return await axeCleanIn(page, `#demo-MoneyInput`)
    },
  },
  {
    name:
      "MoneyInput: with forced colours only the focused input shows a 2 px outline, and normal mode shows none",
    pageId: "ui",
    run: async (page) => {
      const input = page.locator("#guide-money-input")
      await input.waitFor()
      const readOutline = () =>
        input.evaluate((element) => {
          const style = getComputedStyle(element)
          return {
            style: style.outlineStyle,
            width: style.outlineWidth,
            color: style.outlineColor,
          }
        })
      await page.emulateMedia({ forcedColors: "active" })
      await input.blur()
      const unfocused = await readOutline()
      if (unfocused.style !== "none") {
        throw new Error(
          `unfocused forced-colors outline is ${unfocused.style} ${unfocused.width}`,
        )
      }
      await input.focus()
      const focused = await readOutline()
      if (
        focused.style !== "solid" ||
        focused.width !== "2px" ||
        focused.color === "transparent" ||
        focused.color === "rgba(0, 0, 0, 0)"
      ) {
        throw new Error(
          `focused forced-colors outline is ${focused.style} ${focused.width} ${focused.color}`,
        )
      }
      await page.emulateMedia({ forcedColors: "none" })
      const stillFocused = await input.evaluate((element) => document.activeElement === element)
      if (!stillFocused) throw new Error("input lost focus after turning forced colours off")
      const normal = await readOutline()
      if (normal.style !== "none") {
        throw new Error(`focused normal-mode outline is ${normal.style} ${normal.width}`)
      }
      return `unfocused ${unfocused.style}, focused ${focused.width} ${focused.style} ${focused.color}, normal ${normal.style}`
    },
  },
  {
    name:
      "MoneyInput currency picker: keyboard selection reformats across decimals and clears decimals errors",
    pageId: "ui",
    run: async (page) => {
      const amount = page.locator("#guide-money-picker")
      const trigger = page.locator(
        `#demo-MoneyInput button[aria-controls="guide-money-picker-currency-panel"]`,
      )
      const panel = page.locator("#guide-money-picker-currency-panel")
      const search = page.locator("#guide-money-picker-currency-picker")
      const readout = page.locator(`#demo-MoneyInput [data-e2e="money-picker-value"]`)
      const status = page.locator("#guide-money-picker-status")

      const initial = await amount.inputValue()
      if (!/^12[.,]50$/.test(initial)) {
        throw new Error(`expected initial EUR amount "12.50" or "12,50", got "${initial}"`)
      }
      const decimal = initial[2]

      // Open with Enter, verify focus lands on the search input with its listbox closed.
      await trigger.focus()
      await page.keyboard.press("Enter")
      await panel.waitFor({ state: "visible" })
      await page.waitForFunction(() =>
        document.activeElement?.id === "guide-money-picker-currency-picker"
      )
      if (await search.getAttribute("aria-expanded") !== "false") {
        throw new Error("CurrencyField listbox opened on popover open instead of staying closed")
      }
      // Verify recentCurrencies are listed first under the Recent group when ArrowDown opens it.
      await page.keyboard.press("ArrowDown")
      const recentCodes = await page.locator(
        `#guide-money-picker-currency-picker-listbox ul[role="group"] li[role="option"]`,
      ).allTextContents()
      if (
        recentCodes.length !== 4 ||
        !recentCodes[0].startsWith("EUR") ||
        !recentCodes[1].startsWith("JPY") ||
        !recentCodes[2].startsWith("KWD") ||
        !recentCodes[3].startsWith("BTC")
      ) {
        throw new Error(`unexpected recent currencies: ${JSON.stringify(recentCodes)}`)
      }

      // Select JPY (0 decimals).
      await search.fill("jpy")
      await search.press("Enter")
      await panel.waitFor({ state: "hidden" })
      await page.waitForFunction(() =>
        document.activeElement?.getAttribute("aria-controls") ===
          "guide-money-picker-currency-panel"
      )
      if (await amount.inputValue() !== "1250") {
        throw new Error(`expected JPY text "1250", got "${await amount.inputValue()}"`)
      }
      await readout.filter({ hasText: "amount: 1250 · currency: JPY · decimals: 0" }).waitFor()

      // Open with ArrowDown and select KWD (3 decimals).
      await page.keyboard.press("ArrowDown")
      await panel.waitFor({ state: "visible" })
      await page.waitForFunction(() =>
        document.activeElement?.id === "guide-money-picker-currency-picker"
      )
      await search.fill("kwd")
      await search.press("Enter")
      await panel.waitFor({ state: "hidden" })
      if (await amount.inputValue() !== `1${decimal}250`) {
        throw new Error(`expected KWD text "1${decimal}250", got "${await amount.inputValue()}"`)
      }
      await readout.filter({ hasText: "amount: 1250 · currency: KWD · decimals: 3" }).waitFor()

      // Open with Enter and select BTC (8 decimals from option, no decimals prop).
      await page.keyboard.press("Enter")
      await panel.waitFor({ state: "visible" })
      await search.fill("btc")
      await search.press("Enter")
      await panel.waitFor({ state: "hidden" })
      if (await amount.inputValue() !== `0${decimal}00001250`) {
        throw new Error(
          `expected BTC text "0${decimal}00001250", got "${await amount.inputValue()}"`,
        )
      }
      await readout.filter({ hasText: "amount: 1250 · currency: BTC · decimals: 8" }).waitFor()

      // Switch to JPY, trigger a decimals error, then switch to EUR and confirm it clears.
      await trigger.click()
      await panel.waitFor({ state: "visible" })
      await search.fill("jpy")
      await search.press("Enter")
      await panel.waitFor({ state: "hidden" })
      await amount.fill(`0${decimal}5`)
      await status.filter({ hasText: "JPY takes whole amounts only" }).waitFor()

      await trigger.click()
      await panel.waitFor({ state: "visible" })
      await search.fill("eur")
      await search.press("Enter")
      await panel.waitFor({ state: "hidden" })
      await page.waitForFunction(() =>
        document.querySelector("#guide-money-picker-status")?.textContent?.trim() === ""
      )
      if (await amount.inputValue() !== `12${decimal}50`) {
        throw new Error(
          `expected EUR text "12${decimal}50" after clearing JPY error, got "${await amount
            .inputValue()}"`,
        )
      }
      await readout.filter({ hasText: "amount: 1250 · currency: EUR · decimals: 2" }).waitFor()
      return await axeCleanIn(page, `#demo-MoneyInput`)
    },
  },
  {
    name:
      "MoneyInput currency picker: Escape closes the list then the popover; outside click and Tab out cancel",
    pageId: "ui",
    run: async (page) => {
      const trigger = page.locator(
        `#demo-MoneyInput button[aria-controls="guide-money-picker-currency-panel"]`,
      )
      const panel = page.locator("#guide-money-picker-currency-panel")
      const search = page.locator("#guide-money-picker-currency-picker")
      const readout = page.locator(`#demo-MoneyInput [data-e2e="money-picker-value"]`)
      const outside = page.locator(`#demo-MoneyInput [data-e2e="controlled-value"]`)

      // Record bubbling Escape presses so we verify a surrounding Modal never sees them.
      await page.evaluate(() => {
        const w = window as unknown as {
          __escapedKeys?: number
          __escapeListener?: (event: KeyboardEvent) => void
        }
        w.__escapedKeys = 0
        w.__escapeListener = (event: KeyboardEvent) => {
          if (event.key === "Escape" && !event.isComposing) {
            w.__escapedKeys = (w.__escapedKeys ?? 0) + 1
          }
        }
        document.addEventListener("keydown", w.__escapeListener)
      })

      try {
        await trigger.click()
        await panel.waitFor({ state: "visible" })
        // An IME-composing Escape must leave the popover open so CJK users can cancel a word.
        await search.evaluate((input) => {
          input.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "Escape",
              isComposing: true,
              bubbles: true,
              cancelable: true,
            }),
          )
        })
        if (!await panel.isVisible()) {
          throw new Error("IME-composing Escape closed the currency popover")
        }
        await page.keyboard.press("ArrowDown")
        await search.and(page.locator(`[aria-expanded="true"]`)).waitFor()

        // First Escape closes only the listbox; popover stays open and search keeps focus.
        await page.keyboard.press("Escape")
        await search.and(page.locator(`[aria-expanded="false"]`)).waitFor()
        if (!await panel.isVisible()) {
          throw new Error("first Escape closed the popover instead of only the currency list")
        }
        const afterFirst = await page.evaluate(() => ({
          activeId: document.activeElement?.id,
          escaped: (window as unknown as { __escapedKeys: number }).__escapedKeys,
        }))
        if (afterFirst.activeId !== "guide-money-picker-currency-picker") {
          throw new Error(`first Escape moved focus to ${afterFirst.activeId}`)
        }
        if (afterFirst.escaped !== 0) {
          throw new Error("first Escape bubbled past the currency list")
        }

        // Second Escape closes the popover, returns focus to the trigger, and stops bubbling.
        await page.keyboard.press("Escape")
        await panel.waitFor({ state: "hidden" })
        const afterSecond = await page.evaluate(() => ({
          controls: document.activeElement?.getAttribute("aria-controls"),
          escaped: (window as unknown as { __escapedKeys: number }).__escapedKeys,
        }))
        if (afterSecond.controls !== "guide-money-picker-currency-panel") {
          throw new Error(
            `second Escape did not return focus to the unit button: ${afterSecond.controls}`,
          )
        }
        if (afterSecond.escaped !== 0) {
          throw new Error("second Escape bubbled past the MoneyInput popover")
        }
      } finally {
        await page.evaluate(() => {
          const w = window as unknown as { __escapeListener?: (event: KeyboardEvent) => void }
          if (w.__escapeListener) {
            document.removeEventListener("keydown", w.__escapeListener)
            delete w.__escapeListener
          }
        })
      }

      // Outside click closes without changing currency or stealing focus back.
      await trigger.click()
      await panel.waitFor({ state: "visible" })
      await outside.click()
      await panel.waitFor({ state: "hidden" })
      const afterOutside = await page.evaluate(() =>
        document.activeElement?.getAttribute("aria-controls")
      )
      if (afterOutside === "guide-money-picker-currency-panel") {
        throw new Error("outside click pulled focus back to the unit button")
      }

      // Tab out closes without changing currency or pulling focus back.
      await trigger.click()
      await panel.waitFor({ state: "visible" })
      await page.waitForFunction(() =>
        document.activeElement?.id === "guide-money-picker-currency-picker"
      )
      await page.keyboard.press("Tab")
      await panel.waitFor({ state: "hidden" })
      const afterTab = await page.evaluate(() =>
        document.activeElement?.id || document.activeElement?.getAttribute("data-e2e")
      )
      if (afterTab === "guide-money-picker-currency-picker") {
        throw new Error("Tab out left focus inside the closed picker")
      }
      await readout.filter({ hasText: "currency: EUR" }).waitFor()
      return "two-step Escape, outside click, and Tab out cancelled cleanly"
    },
  },
  {
    name:
      "MoneyInput currency picker: disabled state disables the unit button and re-enabling restores it",
    pageId: "ui",
    run: async (page) => {
      const lock = page.locator(`#demo-MoneyInput [data-e2e="money-picker-lock"]`)
      const amount = page.locator("#guide-money-picker")
      const trigger = page.locator(
        `#demo-MoneyInput button[aria-controls="guide-money-picker-currency-panel"]`,
      )
      const panel = page.locator("#guide-money-picker-currency-panel")

      await lock.click()
      await amount.and(page.locator(":disabled")).waitFor()
      await trigger.and(page.locator(":disabled")).waitFor()
      if (await panel.isVisible()) {
        throw new Error("popover stayed open when disabled")
      }
      // Verify the disabled button is skipped in Tab order.
      await page.locator("#guide-money-jpy").focus()
      await page.keyboard.press("Tab")
      const nextActive = await page.evaluate(() =>
        document.activeElement?.getAttribute("aria-controls") ??
          document.activeElement?.getAttribute("data-e2e")
      )
      if (nextActive === "guide-money-picker-currency-panel") {
        throw new Error("Tab landed on the disabled currency trigger button")
      }
      const disabledScan = await axeCleanIn(page, `#demo-MoneyInput`)

      await lock.click()
      await amount.and(page.locator(":enabled")).waitFor()
      await trigger.and(page.locator(":enabled")).waitFor()
      await trigger.click()
      await panel.waitFor({ state: "visible" })
      const openScan = await axeCleanIn(page, `#guide-money-picker-currency-panel`)
      return `${disabledScan}; ${openScan}`
    },
  },
  {
    name: "MoneyInput currency picker: open popover stays within 390px, 360px and RTL viewports",
    pageId: "ui",
    run: async (page) => {
      const assertFits = async (label: string) => {
        const trigger = page.locator(
          `#demo-MoneyInput button[aria-controls="guide-money-picker-currency-panel"]`,
        )
        const panel = page.locator("#guide-money-picker-currency-panel")
        await trigger.click()
        await panel.waitFor({ state: "visible" })
        const fit = await panel.evaluate((element) => {
          const rect = element.getBoundingClientRect()
          return {
            left: rect.left,
            right: rect.right,
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: globalThis.innerWidth,
          }
        })
        if (fit.scrollWidth > fit.innerWidth) {
          throw new Error(`${label} overflowed sideways: ${JSON.stringify(fit)}`)
        }
        if (fit.left < 0 || fit.right > fit.innerWidth) {
          throw new Error(`${label} popover left viewport: ${JSON.stringify(fit)}`)
        }
        const scan = await axeCleanIn(page, `#guide-money-picker-currency-panel`)
        await page.keyboard.press("Escape")
        await panel.waitFor({ state: "hidden" })
        return scan
      }

      await page.setViewportSize({ width: 390, height: 844 })
      const at390 = await assertFits("390px LTR")

      await page.setViewportSize({ width: 360, height: 800 })
      const at360 = await assertFits("360px LTR")

      await showArabic(page, "#demo-MoneyInput")
      await page.setViewportSize({ width: 360, height: 800 })
      const at360Rtl = await assertFits("360px RTL")

      return `${at390}; ${at360}; ${at360Rtl}`
    },
  },
  ...moneyInputCellSpecs(),
]
