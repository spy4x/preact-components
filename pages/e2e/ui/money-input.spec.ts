import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"

/**
 * Specs proving `MoneyInput autoFocus` takes focus when the `Modal` around it opens: the native
 * `<dialog>` focuses the element carrying `autofocus` in `showModal()`, so the attribute has to
 * reach the visible input after hydration. Check the attribute too, since the first field can
 * receive focus without it. The others prove what a refused amount shows, that blur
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
      return await axeCleanIn(page, `#demo-MoneyInput form:has(#guide-money-input)`)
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
]
