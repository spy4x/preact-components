import { AxeBuilder } from "@axe-core/playwright"
import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"

/** Every URL Cloudflare's script is loaded from; the specs answer it and never reach the network. */
const SCRIPT = /^https:\/\/challenges\.cloudflare\.com\/turnstile\/v0\/api\.js/

/**
 * A stand-in for Cloudflare's script: `window.turnstile` records every call in `turnstileCalls`,
 * draws a focusable checkbox where the real iframe goes, and `turnstileFire(id, name, arg)` calls
 * the options' `callback`, `expired-callback` or `error-callback` of widget `id`.
 */
const STUB = `
  const calls = { renders: [], resets: [], removes: [] }
  const widgets = []
  globalThis.turnstileCalls = calls
  globalThis.turnstileFire = (id, name, arg) => widgets[Number(id)][name](arg)
  globalThis.turnstile = {
    render(container, options) {
      const id = String(widgets.length)
      widgets.push(options)
      calls.renders.push({ id, ...Object.fromEntries(
        Object.entries(options).filter(([, value]) => typeof value !== "function"),
      ) })
      const label = document.createElement("label")
      const box = document.createElement("input")
      box.type = "checkbox"
      label.append(box, " Verify you are human")
      container.append(label)
      return id
    },
    reset(id) { calls.resets.push(id) },
    remove(id) { calls.removes.push(id) },
  }
`

interface Calls {
  renders: {
    id: string
    sitekey: string
    theme: string
    language: string
    size: string
    action: string
  }[]
  resets: string[]
  removes: string[]
}

/** Answers Cloudflare's script with {@link STUB}, or fails it; returns how many requests came. */
async function stubScript(page: Page, fail = false): Promise<() => number> {
  let requests = 0
  await page.route(SCRIPT, async (route) => {
    requests++
    await (fail ? route.abort() : route.fulfill({ contentType: "text/javascript", body: STUB }))
  })
  return () => requests
}

function calls(page: Page): Promise<Calls> {
  return page.evaluate(() => (globalThis as unknown as { turnstileCalls: Calls }).turnstileCalls)
}

function fire(page: Page, id: string, name: string, arg?: string): Promise<void> {
  return page.evaluate(
    ([id, name, arg]) =>
      (globalThis as unknown as {
        turnstileFire: (id: string, name: string, arg?: string) => void
      }).turnstileFire(id, name, arg),
    [id, name, arg] as const,
  )
}

function card(page: Page) {
  return page.locator(`[data-e2e="turnstile-demo"]`)
}

/** Presses the card's button that hands both widgets the test key, and waits for both to draw. */
async function loadWidgets(page: Page): Promise<void> {
  const button = card(page).locator(`[data-e2e="turnstile-load"]`)
  await button.scrollIntoViewIfNeeded()
  await button.click()
  await card(page).getByRole("checkbox").nth(1).waitFor()
}

function tokenLine(page: Page, theme: "light" | "dark", state: "none" | "received") {
  return card(page).locator(`[data-e2e="turnstile-token-${theme}"]`)
    .filter({ hasText: `${theme} token: ${state}` })
}

async function axeClean(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).include(`[data-e2e="turnstile-demo"]`)
    .analyze()
  if (violations.length > 0) {
    throw new Error(violations.map((v) => `${v.id}: ${v.help}`).join("; "))
  }
}

export const specs: readonly Spec[] = [
  {
    name: "Turnstile: no site key renders nothing and requests no script until one is given",
    pageId: "ui",
    run: async (page) => {
      const requests = await stubScript(page)
      await card(page).locator(`[data-e2e="turnstile-load"]`).waitFor()
      if (await card(page).getByRole("group").count() > 0) {
        throw new Error("a group is drawn with no site key")
      }
      if (requests() > 0) throw new Error("the script was requested with no site key")
    },
  },
  {
    name: "Turnstile: two widgets load the script once and render with the key, their theme, " +
      "the automatic language and the flexible size, each in a group named Bot check",
    pageId: "ui",
    run: async (page) => {
      const requests = await stubScript(page)
      await loadWidgets(page)
      if (requests() !== 1) throw new Error(`the script was requested ${requests()} times`)
      await card(page).getByRole("group", { name: "Bot check", exact: true }).nth(1).waitFor()
      const { renders, resets } = await calls(page)
      const seen = renders.map((r) => `${r.sitekey} ${r.theme} ${r.language} ${r.size} ${r.action}`)
        .join(", ")
      const expected = "1x00000000000000000000AA light auto flexible guide-demo, " +
        "1x00000000000000000000AA dark auto flexible guide-demo"
      if (seen !== expected) throw new Error(`render got ${seen}`)
      if (resets.length > 0) throw new Error(`the first mount reset ${resets.join(", ")}`)
    },
  },
  {
    name: "Turnstile: Tab reaches the widget, a token shows as received, and an expiry clears it " +
      "and resets that widget",
    pageId: "ui",
    run: async (page) => {
      await stubScript(page)
      await loadWidgets(page)
      await card(page).locator(`[data-e2e="turnstile-reset"]`).focus()
      await page.keyboard.press("Tab")
      await card(page).locator(`[data-e2e="turnstile-light"] input[type="checkbox"]:focus`)
        .waitFor()

      await fire(page, "0", "callback", "token-a")
      await tokenLine(page, "light", "received").waitFor()
      await fire(page, "0", "expired-callback")
      await tokenLine(page, "light", "none").waitFor()
      const { resets } = await calls(page)
      if (resets.join() !== "0") throw new Error(`expiry reset ${resets.join(", ")}`)
    },
  },
  {
    name: "Turnstile: an error clears the token without a reset, and the Reset button resets " +
      "both widgets and clears their tokens",
    pageId: "ui",
    run: async (page) => {
      await stubScript(page)
      await loadWidgets(page)
      await fire(page, "1", "callback", "token-b")
      await tokenLine(page, "dark", "received").waitFor()
      await fire(page, "1", "error-callback")
      await tokenLine(page, "dark", "none").waitFor()
      if ((await calls(page)).resets.length > 0) throw new Error("an error reset the widget")

      await fire(page, "0", "callback", "token-c")
      await tokenLine(page, "light", "received").waitFor()
      await card(page).locator(`[data-e2e="turnstile-reset"]`).click()
      await tokenLine(page, "light", "none").waitFor()
      const { resets } = await calls(page)
      if (resets.toSorted().join() !== "0,1") throw new Error(`Reset reset ${resets.join(", ")}`)
    },
  },
  {
    name: "Turnstile: an error and an expiry each say so as an alert in that widget's group, " +
      "and a new token clears the line",
    pageId: "ui",
    run: async (page) => {
      await stubScript(page)
      await loadWidgets(page)
      const light = card(page).locator(`[data-e2e="turnstile-light"]`).getByRole("group")
      const problem = (text: string) => light.getByRole("alert").filter({ hasText: text })

      await fire(page, "0", "error-callback")
      await problem("The bot check failed. Try it again, or reload the page.").waitFor()
      await fire(page, "0", "callback", "token-d")
      await light.getByRole("alert").waitFor({ state: "detached" })

      await fire(page, "0", "expired-callback")
      await problem("The bot check expired. Confirm again before you send the form.").waitFor()
      const dark = card(page).locator(`[data-e2e="turnstile-dark"]`)
      if (await dark.getByRole("alert").count() > 0) {
        throw new Error("the dark widget shows a problem")
      }
      await axeClean(page)
      await fire(page, "0", "callback", "token-e")
      await light.getByRole("alert").waitFor({ state: "detached" })
    },
  },
  {
    name: "Turnstile: leaving the page removes both widgets",
    pageId: "ui",
    run: async (page) => {
      await stubScript(page)
      await loadWidgets(page)
      await page.evaluate(() => location.hash = "#/icons")
      await page.waitForFunction(() =>
        (globalThis as unknown as { turnstileCalls: Calls }).turnstileCalls.removes.length === 2
      )
    },
  },
  {
    name: "Turnstile: a script that does not load shows the load error as an alert in each group",
    pageId: "ui",
    run: async (page) => {
      await stubScript(page, true)
      await card(page).locator(`[data-e2e="turnstile-load"]`).click()
      const alert = card(page).getByRole("group", { name: "Bot check" }).getByRole("alert")
        .filter({ hasText: "The bot check did not load. Reload the page to try again." })
      await alert.nth(1).waitFor()
      await tokenLine(page, "light", "none").waitFor()
      await axeClean(page)
    },
  },
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name: `Turnstile: the card has no axe violation with both widgets drawn (${colorScheme})`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      await stubScript(page)
      await loadWidgets(page)
      await axeClean(page)
    },
  })),
]
