import type { Route } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"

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
]
