import { HONEYPOT_FIELD_NAME } from "@spy4x/platform/universal/honeypot"
import ar from "@spy4x/preact-ui/i18n/ar"
import { SubscribeForm } from "@spy4x/preact-ui/subscribe-form"
import type { Locator, Page } from "playwright-core"
import { h } from "preact"
import { render } from "preact-render-to-string"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"
import { focusTrail, holdTimer, showArabic } from "./shared.ts"

const CARD = "#demo-SubscribeForm"
const STATES = ["Idle", "Sending", "Sent", "Invalid", "Failed", "Already"] as const
/** The demo server's own message for a refused address, which the card passes back as `error`. */
const INVALID = "Check the part after the @: it needs a dot, as in example.com."
const FAILED = "We couldn't subscribe you. Check your connection and try again."
/** How long the demo's subscribe call waits before it answers. */
const SEND_MS = 400

/** The card's inline or stacked form, the state switch and the count of `onSubmit` calls. */
function demo(page: Page, layout: "inline" | "stacked" = "inline") {
  const card = page.locator(CARD)
  const form = card.locator(`[data-e2e="subscribe-${layout}"] form`)
  return {
    card,
    form,
    email: form.locator(`#guide-subscribe-${layout}`),
    error: form.locator(`#guide-subscribe-${layout}-error`),
    button: form.locator(`button[type="submit"]`),
    region: form.locator(`[role="status"]`),
    /** The wrapper `EnhancedForm` focuses around the shown message. */
    message: form.locator(`div[tabindex="-1"]`),
    reset: form.getByRole("link", { name: "Use a different email" }),
    privacy: form.getByRole("link", { name: "Privacy policy" }),
    honeypot: form.locator(`input[name="${HONEYPOT_FIELD_NAME}"]`),
    count: card.locator(`[data-e2e="subscribe-form-subscribes"]`),
    /** Renders both forms as the server would answer with `state`, by clicking its chip. */
    show: async (state: typeof STATES[number]) => {
      const radio = page.getByRole("radio", { name: state, exact: true })
      await card.locator("label").filter({ has: radio }).click()
      await card.getByRole("radio", { name: state, exact: true, checked: true }).waitFor()
    },
  }
}

/** Throws unless the count under the card reads `subscribes: <count>`. */
async function subscribed(count: Locator, expected: number) {
  const text = (await count.textContent())?.trim()
  if (text !== `subscribes: ${expected}`) throw new Error(`the count reads "${text}"`)
}

/** The element's box, or a thrown error naming it. */
async function box(locator: Locator, what: string) {
  const found = await locator.boundingBox()
  if (found === null) throw new Error(`${what} has no box`)
  return found
}

/** What {@link recordSending} saw: whether the error was in the page when sending began. */
interface SendingRecord {
  errorWhileSending?: boolean
}

/**
 * Notes, in the page, whether the inline form's error is still there at the moment its button
 * first reads "Subscribing…". The demo's send lasts 400 ms, and a loaded CI machine can poll past
 * that whole window, so the spec reads this record afterwards instead of catching the state live.
 */
async function recordSending(page: Page) {
  await page.locator(CARD).evaluate((card) => {
    const record: SendingRecord = {}
    Object.assign(window, { errorWhileSending: undefined })
    const observer = new MutationObserver(() => {
      const form = card.querySelector(`[data-e2e="subscribe-inline"] form`)
      const button = form?.querySelector(`button[type="submit"]`)
      if (!button?.textContent?.includes("Subscribing…")) return
      record.errorWhileSending = form?.querySelector("#guide-subscribe-inline-error") !== null
      Object.assign(window, record)
      observer.disconnect()
    })
    observer.observe(card, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    })
  })
}

/** Shows the card in `state` and runs axe on it. */
async function axeInState(page: Page, state: typeof STATES[number]) {
  const form = demo(page)
  await form.show(state)
  await form.card.locator(`[data-e2e="subscribe-inline"] form`).waitFor()
  await axeCleanIn(page, CARD)
}

export const specs: Spec[] = [
  {
    name:
      "SubscribeForm without JavaScript: the browser blocks an empty submit, and a valid one posts to action",
    pageId: "ui",
    run: async (page) => {
      const browser = page.context().browser()
      if (browser === null) throw new Error("the page has no browser")
      const context = await browser.newContext({ javaScriptEnabled: false })
      try {
        const bare = await context.newPage()
        await bare.goto(page.url(), { waitUntil: "load" })
        const form = demo(bare)
        await form.button.click()
        await form.email.and(bare.locator(":invalid")).waitFor()
        if (bare.url() !== page.url()) throw new Error(`an empty submit went to ${bare.url()}`)
        await form.email.fill("ada@example.com")
        await Promise.all([bare.waitForURL(/form-demo\/$/), form.button.click()])
      } finally {
        await context.close()
      }
    },
  },
  ...([["invalid", "email field"], ["failed", "failure message"]] as const).map(
    ([status, target]): Spec => ({
      name:
        `SubscribeForm without JavaScript: the ${status} response focuses the ${target} on load`,
      pageId: "ui",
      run: async (page) => {
        const browser = page.context().browser()
        if (browser === null) throw new Error("the page has no browser")
        const context = await browser.newContext({ javaScriptEnabled: false })
        try {
          const bare = await context.newPage()
          const form = render(h(SubscribeForm, { id: "email", action: "/subscribe", status }))
          const url = new URL("/subscribe", page.url()).href
          await bare.route(
            url,
            (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html>${form}` }),
          )
          await bare.goto(url)
          const focused = status === "invalid"
            ? bare.locator('input[type="email"]:focus')
            : bare.locator("p:focus").filter({ hasText: FAILED })
          try {
            await focused.waitFor()
          } catch (cause) {
            const actual = await bare.evaluate(() => document.activeElement?.tagName)
            throw new Error(`Expected focus on the ${target}, got ${actual}`, { cause })
          }
        } finally {
          await context.close()
        }
      },
    }),
  ),
  {
    name:
      "SubscribeForm rendered invalid by the server: the error is tied to the input, which is marked, autofocused and keeps the address",
    pageId: "ui",
    run: async (page) => {
      const form = demo(page)
      await form.show("Invalid")
      await form.error.filter({ hasText: INVALID }).waitFor()
      await form.email.and(page.locator(`[aria-invalid="true"][autofocus]`)).waitFor()
      const describedBy = await form.email.getAttribute("aria-describedby")
      if (!describedBy?.split(" ").includes("guide-subscribe-inline-error")) {
        throw new Error(`aria-describedby is "${describedBy}"`)
      }
      const value = await form.email.inputValue()
      if (value !== "ana@example") throw new Error(`the input holds "${value}"`)
    },
  },
  {
    name:
      "SubscribeForm with JavaScript: a refused address takes focus, the error clears while sending, and a repeat takes focus again",
    pageId: "ui",
    run: async (page) => {
      const form = demo(page)
      await form.email.fill("ana@example")
      await form.button.click()
      await form.error.filter({ hasText: INVALID }).waitFor()
      await form.email.and(page.locator(":focus")).waitFor()
      await recordSending(page)
      await form.email.press("Enter")
      await form.error.filter({ hasText: INVALID }).waitFor()
      const errorWhileSending = await page.evaluate(() =>
        (window as unknown as SendingRecord).errorWhileSending
      )
      if (errorWhileSending === undefined) throw new Error("the button never said Subscribing…")
      if (errorWhileSending) throw new Error("the error stayed while sending")
      await form.email.and(page.locator(`:focus[aria-invalid="true"]`)).waitFor()
      await subscribed(form.count, 2)
    },
  },
  {
    name:
      "SubscribeForm pending: the fieldset is disabled, only the button says Subscribing… on screen and keeps its width, and a double click subscribes once",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const form = demo(page)
      const idle = await box(form.button, "the idle button")
      await form.show("Sending")
      await form.form.locator("fieldset[disabled]").waitFor()
      await form.button.filter({ hasText: "Subscribing…" }).waitFor()
      await form.region.filter({ hasText: "Subscribing…" }).waitFor({ state: "attached" })
      const said = await box(form.region, "the status line")
      if (said.width > 1) throw new Error("the status line repeats Subscribing… on screen")
      const pending = await box(form.button, "the pending button")
      if (Math.abs(idle.width - pending.width) > 0.5) {
        throw new Error(`the button is ${idle.width} px idle and ${pending.width} px pending`)
      }
      await form.show("Idle")
      await form.email.fill("ada@example.com")
      await form.button.dblclick()
      await form.form.getByText("Check your inbox", { exact: true }).waitFor()
      await subscribed(form.count, 1)
    },
  },
  {
    name:
      "SubscribeForm sent: the message names the address, and Use a different email brings the form back with it, focused",
    pageId: "ui",
    run: async (page) => {
      const form = demo(page)
      await form.email.fill("ada@example.com")
      await form.button.click()
      await form.reset.waitFor()
      await form.form.getByText("We sent a link to ada@example.com. Open it to confirm.", {
        exact: true,
      }).waitFor()
      const said = await form.region.textContent()
      if (!said?.startsWith("Check your inbox. We sent a link to ada@example.com.")) {
        throw new Error(`the region says "${said}"`)
      }
      await axeCleanIn(page, CARD)
      const before = page.url()
      await form.reset.click()
      await form.email.and(page.locator(":focus")).waitFor()
      const value = await form.email.inputValue()
      if (value !== "ada@example.com") throw new Error(`the input holds "${value}"`)
      if (page.url() !== before) throw new Error(`the reset link navigated to ${page.url()}`)
    },
  },
  {
    name:
      "SubscribeForm failed: a rejected promise and a thrown error both show the message under the form, keep the address and enable the button",
    pageId: "ui",
    run: async (page) => {
      const form = demo(page)
      for (const [address, count] of [["fail@example.com", 1], ["throw@example.com", 2]] as const) {
        await form.email.fill(address)
        await form.button.click()
        await form.region.filter({ hasText: FAILED }).waitFor()
        await form.button.and(page.locator(":enabled")).waitFor()
        await subscribed(form.count, count)
        const value = await form.email.inputValue()
        if (value !== address) throw new Error(`after ${address} the input holds "${value}"`)
        const region = await box(form.region, "the failure")
        const fields = await box(form.form.locator("fieldset"), "the fields")
        if (region.y < fields.y + fields.height) {
          throw new Error("the failure is not under the form")
        }
      }
    },
  },
  {
    name:
      "SubscribeForm rendered failed by the server: the message sits above the form, autofocused, and a later failed submit shows it under the form only",
    pageId: "ui",
    run: async (page) => {
      const form = demo(page)
      await form.show("Failed")
      // The guide remounts on a chip click, and a browser autofocuses only while loading.
      const top = form.form.locator(`p[tabindex="-1"][autofocus]`).filter({ hasText: FAILED })
      await top.waitFor()
      const above = await box(top, "the top message")
      const input = await box(form.email, "the input")
      if (above.y + above.height > input.y) throw new Error("the failure is not above the field")
      const text = await form.region.textContent()
      if (text) throw new Error(`the region under the form holds "${text}"`)
      await form.email.fill("fail@example.com")
      await form.button.click()
      await form.region.filter({ hasText: FAILED }).waitFor()
      const shown = await form.form.getByText(FAILED).count()
      if (shown !== 1) throw new Error(`the form shows the failure ${shown} times`)
    },
  },
  {
    name:
      "SubscribeForm honeypot: out of the tab order and the accessibility tree, and a filled one shows sent without calling onSubmit",
    pageId: "ui",
    run: async (page) => {
      const form = demo(page)
      if (await form.honeypot.getAttribute("tabindex") !== "-1") {
        throw new Error("the honeypot is in the tab order")
      }
      const textboxes = await form.form.getByRole("textbox").count()
      if (textboxes !== 1) throw new Error(`the form exposes ${textboxes} text boxes`)
      await form.honeypot.evaluate((input) => (input as HTMLInputElement).value = "bot")
      await form.email.fill("ada@example.com")
      await form.button.click()
      await form.reset.waitFor()
      await subscribed(form.count, 0)
    },
  },
  {
    name:
      "SubscribeForm layout: inline at 1440 px the input and button share a row an error does not move; at 390 px they stack, full width",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const form = demo(page)
      const input = await box(form.email, "the input")
      const button = await box(form.button, "the button")
      if (Math.abs(input.y - button.y) > 0.5 || Math.abs(input.height - button.height) > 0.5) {
        throw new Error(`input ${JSON.stringify(input)}, button ${JSON.stringify(button)}`)
      }
      await form.show("Invalid")
      await form.error.waitFor()
      // Boxes are viewport-relative and the chip click scrolls, so compare within the row.
      const field = await box(form.email, "the input beside an error")
      const moved = await box(form.button, "the button beside an error")
      const message = await box(form.error, "the error")
      if (Math.abs(moved.y - field.y) > 0.5 || Math.abs(moved.height - field.height) > 0.5) {
        throw new Error(`the error moved the button off the input's row`)
      }
      if (message.y < moved.y + moved.height) throw new Error("the error is not under the row")

      await page.setViewportSize({ width: 390, height: 844 })
      await form.show("Idle")
      for (const layout of ["inline", "stacked"] as const) {
        const narrow = demo(page, layout)
        const field = await box(narrow.email, `the ${layout} input`)
        const press = await box(narrow.button, `the ${layout} button`)
        if (press.y < field.y + field.height) throw new Error(`the ${layout} button is not below`)
        if (Math.abs(press.width - field.width) > 0.5) {
          throw new Error(`the ${layout} button is ${press.width} px, the input ${field.width} px`)
        }
        if (press.height < 44) throw new Error(`the ${layout} button is ${press.height} px tall`)
      }
      const sideways = await page.evaluate(() =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      )
      if (sideways > 0) throw new Error(`the page scrolls ${sideways} px sideways`)
    },
  },
  {
    name:
      "SubscribeForm keyboard: Tab goes input, button, privacy link, and Enter in the input submits",
    pageId: "ui",
    run: async (page) => {
      const form = demo(page)
      await form.email.focus()
      await page.keyboard.press("Tab")
      await form.button.and(page.locator(":focus")).waitFor()
      await page.keyboard.press("Tab")
      await form.privacy.and(page.locator(":focus")).waitFor()
      await form.email.fill("ada@example.com")
      await form.email.press("Enter")
      await form.reset.waitFor()
      await subscribed(form.count, 1)
    },
  },
  ...([["sent", "ada@example.com", "Check your inbox"], [
    "already",
    "already@example.com",
    "You're already subscribed",
  ]] as const).map(([result, address, title]): Spec => ({
    name:
      `SubscribeForm ${result} from the keyboard: focus skips the hidden status line, lands on the shown message, and the next Tab reaches Use a different email`,
    pageId: "ui",
    run: async (page) => {
      const form = demo(page)
      const trail = await focusTrail(form.form)
      await form.email.fill(address)
      await form.email.press("Enter")
      await form.message.filter({ hasText: title }).and(page.locator(":focus")).waitFor()
      const seen = await trail()
      if (seen.includes("region")) throw new Error(`focus went ${seen.join(" → ")}`)
      await page.keyboard.press("Tab")
      await form.reset.and(page.locator(":focus")).waitFor()
    },
  })),
  {
    name:
      "SubscribeForm failed from the keyboard: focus lands on the failure line shown under the form",
    pageId: "ui",
    run: async (page) => {
      const form = demo(page)
      await form.email.fill("fail@example.com")
      await form.email.press("Enter")
      await form.region.filter({ hasText: FAILED }).and(page.locator(":focus")).waitFor()
      const line = await box(form.region, "the failure line")
      if (line.width <= 1 || line.height <= 1) throw new Error("the focused failure line is hidden")
    },
  },
  {
    name:
      "SubscribeForm leaves focus on a control the visitor moved to while sending, once the result shows",
    pageId: "ui",
    run: async (page) => {
      const form = demo(page)
      const elsewhere = page.locator(`${CARD} [data-e2e="usage"] button`)
      const release = await holdTimer(page, SEND_MS)
      await form.email.fill("ada@example.com")
      await form.email.press("Enter")
      await form.button.filter({ hasText: "Subscribing…" }).waitFor()
      await elsewhere.focus()
      await release()
      await form.reset.waitFor()
      await elsewhere.and(page.locator(":focus")).waitFor()
    },
  },
  {
    name: "SubscribeForm submitted by a script while focus is outside it moves no focus",
    pageId: "ui",
    run: async (page) => {
      const form = demo(page)
      await form.email.fill("ada@example.com")
      await form.email.blur()
      await form.form.evaluate((node) => (node as HTMLFormElement).requestSubmit())
      await form.reset.waitFor()
      const focused = await page.evaluate(() => document.activeElement?.tagName)
      if (focused !== "BODY") throw new Error(`focus moved to a ${focused}`)
    },
  },
  {
    name:
      "SubscribeForm's Use a different email link is at least 44 px tall at 390 px, in both layouts",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const form = demo(page)
      await form.show("Sent")
      for (const layout of ["inline", "stacked"] as const) {
        const link = await box(demo(page, layout).reset, `the ${layout} reset link`)
        if (link.height < 44) throw new Error(`the ${layout} reset link is ${link.height} px tall`)
      }
    },
  },
  {
    name:
      "SubscribeForm in Arabic: the sent and already lines are translated, with the address whole and bold, and nothing scrolls sideways at 390 px",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const rtl = await showArabic(page, CARD)
      const form = demo(page)
      const lines = [
        ["Sent", ar["SubscribeForm.sentBodyWithEmail"]],
        ["Already", ar["SubscribeForm.alreadyBodyWithEmail"]],
      ] as const
      for (const [state, message] of lines) {
        await form.show(state)
        const inline = rtl.locator(`[data-e2e="subscribe-inline"] form`)
        await inline.getByText(message.replace("{email}", "ana@example.com"), { exact: true })
          .waitFor()
        const bold = (await inline.locator("bdi").textContent())?.trim()
        if (bold !== "ana@example.com") throw new Error(`${state}: the bold part is "${bold}"`)
        const sideways = await page.evaluate(() =>
          document.documentElement.scrollWidth - document.documentElement.clientWidth
        )
        if (sideways > 0) throw new Error(`${state}: the page scrolls ${sideways} px sideways`)
      }
    },
  },
  // One spec per state and palette: six axe runs in one spec took longer than a spec's limit
  // on a busy CI machine.
  ...(["light", "dark"] as const).flatMap((colorScheme) =>
    STATES.map((state): Spec => ({
      name: `SubscribeForm passes axe in the ${state} state, ${colorScheme} palette`,
      pageId: "ui",
      colorScheme,
      run: (page) => axeInState(page, state),
    }))
  ),
]
