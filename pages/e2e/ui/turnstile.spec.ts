import { AxeBuilder } from "@axe-core/playwright"
import type { Page } from "playwright-core"
import { holdsFor } from "../../checks/ui/shared.ts"
import { abortedResource, type Spec } from "../runner.ts"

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

/**
 * {@link STUB} whose `render` hands the widget a token, then throws, as Cloudflare's does on a site
 * key it refuses.
 */
const THROWING_STUB = `${STUB}
  globalThis.turnstile.render = (container, options) => {
    options.callback("token")
    throw new Error("Invalid sitekey")
  }
`

/**
 * Answers Cloudflare's script with {@link STUB}, fails it, or answers with {@link THROWING_STUB};
 * returns how many requests came.
 */
async function stubScript(page: Page, fail: boolean | "render" = false): Promise<() => number> {
  let requests = 0
  await page.route(SCRIPT, async (route) => {
    requests++
    await (fail === true ? route.abort() : route.fulfill({
      contentType: "text/javascript",
      body: fail === "render" ? THROWING_STUB : STUB,
    }))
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

/** How long `Turnstile` waits for a renewed token before it says the old one expired. */
const EXPIRY_GRACE_MS = 3_000

/** The problem line of one demo widget: an alert that is always there, empty without a problem. */
function problemLine(page: Page, theme: "light" | "dark") {
  return card(page).locator(`[data-e2e="turnstile-${theme}"]`).getByRole("group")
    .getByRole("alert")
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

/** How long `turnstileField` waits before it shows its load error (`LOAD_ERROR_DELAY`). */
const FIELD_DELAY_MS = 5_000

/** A stand-in for Cloudflare's implicit rendering: it fills every `.cf-turnstile` box on load. */
const FILL = `
  for (const box of document.querySelectorAll(".cf-turnstile")) {
    const label = document.createElement("label")
    const input = document.createElement("input")
    input.type = "checkbox"
    label.append(input, " Verify you are human")
    box.append(label)
  }
`

/** Presses the card's button that draws the server-rendered field; returns its group and alert. */
async function drawField(page: Page) {
  const button = card(page).locator(`[data-e2e="turnstile-field-load"]`)
  await button.scrollIntoViewIfNeeded()
  await button.click()
  const field = card(page).locator(`[data-e2e="turnstile-field"]`)
  const group = field.getByRole("group", { name: "Bot check" })
  await group.waitFor()
  const loadError = field.getByRole("alert")
    .filter({ hasText: "The bot check did not load. Reload the page to try again." })
  return { group, loadError }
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
      await card(page).locator(`[data-e2e="turnstile-spanish"]`).focus()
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
    name: "Turnstile: an error says so in the widget's alert line, which stays in place, " +
      "and a new token empties it",
    pageId: "ui",
    run: async (page) => {
      await stubScript(page)
      await loadWidgets(page)
      const line = problemLine(page, "light")
      if (await line.textContent() !== "") throw new Error("the line is not empty at first")

      await fire(page, "0", "error-callback")
      await line.filter({ hasText: "The bot check failed. Try it again, or reload the page." })
        .waitFor()
      await fire(page, "0", "callback", "token-d")
      await line.filter({ hasText: /^$/ }).waitFor({ state: "attached" })
      if (await problemLine(page, "dark").textContent() !== "") {
        throw new Error("the dark widget shows a problem")
      }
    },
  },
  {
    name: "Turnstile: an expiry the widget renews at once shows nothing, and one it does not " +
      "renew says so after the grace period",
    pageId: "ui",
    run: async (page) => {
      await stubScript(page)
      await loadWidgets(page)
      const line = problemLine(page, "light")
      // The page's clock, paused, drives the grace timer, so a slow host cannot move its end.
      await page.clock.install()
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000))

      await fire(page, "0", "expired-callback")
      await fire(page, "0", "callback", "token-renewed")
      await page.clock.runFor(EXPIRY_GRACE_MS + 500)
      if (await line.textContent() !== "") throw new Error("a renewed expiry showed a problem")

      await fire(page, "0", "expired-callback")
      await page.clock.runFor(EXPIRY_GRACE_MS - 1)
      if (await line.textContent() !== "") throw new Error("the expiry showed before its grace")
      await page.clock.runFor(1)
      await line.filter({
        hasText: "The bot check expired. Wait for a new check to finish before you send the form.",
      }).waitFor()
      // axe waits on timers of its own, so the clock runs again first.
      await page.clock.resume()
      await axeClean(page)
      await fire(page, "0", "callback", "token-e")
      await line.filter({ hasText: /^$/ }).waitFor({ state: "attached" })
    },
  },
  {
    name: "Turnstile: the page's error takes the problem line over the widget's own message, " +
      "and the Reset button empties the widget's message",
    pageId: "ui",
    run: async (page) => {
      await stubScript(page)
      await loadWidgets(page)
      const line = problemLine(page, "light")
      await fire(page, "0", "error-callback")
      const refuse = card(page).locator(`[data-e2e="turnstile-refuse"]`)
      await refuse.click()
      await line.filter({
        hasText: "The server refused the bot check. Wait for a new check to finish.",
      })
        .waitFor()
      await refuse.click()
      await line.filter({ hasText: "The bot check failed. Try it again, or reload the page." })
        .waitFor()
      await card(page).locator(`[data-e2e="turnstile-reset"]`).click()
      await line.filter({ hasText: /^$/ }).waitFor({ state: "attached" })
    },
  },
  {
    name: "Turnstile: a new language draws both widgets again and drops their old tokens",
    pageId: "ui",
    run: async (page) => {
      await stubScript(page)
      await loadWidgets(page)
      await fire(page, "0", "callback", "token-f")
      await fire(page, "1", "callback", "token-g")
      await tokenLine(page, "dark", "received").waitFor()
      await card(page).locator(`[data-e2e="turnstile-spanish"]`).click()
      await tokenLine(page, "light", "none").waitFor()
      await tokenLine(page, "dark", "none").waitFor()
      const { renders, removes } = await calls(page)
      const languages = renders.map((r) => r.language).join()
      if (languages !== "auto,auto,es,es" || removes.toSorted().join() !== "0,1") {
        throw new Error(`renders ${languages}, removes ${removes.join(", ")}`)
      }
    },
  },
  {
    name: "Turnstile: the group keeps the widget's height while Cloudflare's script loads",
    pageId: "ui",
    run: async (page) => {
      let release = () => {}
      const held = new Promise<void>((resolve) => release = resolve)
      await page.route(SCRIPT, async (route) => {
        await held
        await route.fulfill({ contentType: "text/javascript", body: STUB })
      })
      await card(page).locator(`[data-e2e="turnstile-load"]`).click()
      const group = card(page).locator(`[data-e2e="turnstile-light"]`).getByRole("group")
      await group.waitFor()
      const before = (await group.boundingBox())?.height ?? 0
      release()
      if (before < 65) throw new Error(`the group is ${before} px tall before the script loads`)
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
    expectedConsoleError: (message) => abortedResource(message, SCRIPT),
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
  {
    name:
      "Turnstile: a render that throws shows the load error in each group and drops the token " +
      "it handed over",
    pageId: "ui",
    run: async (page) => {
      await stubScript(page, "render")
      await card(page).locator(`[data-e2e="turnstile-load"]`).click()
      const alert = card(page).getByRole("group", { name: "Bot check" }).getByRole("alert")
        .filter({ hasText: "The bot check did not load. Reload the page to try again." })
      await alert.nth(1).waitFor()
      await tokenLine(page, "light", "none").waitFor()
      await tokenLine(page, "dark", "none").waitFor()
      await axeClean(page)
    },
  },
  {
    name: "turnstileField: a blocked script shows the load error over the empty box after the " +
      "delay, with no submit and no change in height, and axe passes",
    expectedConsoleError: (message) => abortedResource(message, SCRIPT),
    pageId: "ui",
    run: async (page) => {
      await page.route(SCRIPT, (route) => route.abort())
      const { group, loadError } = await drawField(page)
      const before = (await group.boundingBox())?.height ?? 0
      if (before < 65) throw new Error(`the group is ${before} px tall before the delay`)
      if (await loadError.isVisible()) throw new Error("the load error showed before the delay")
      await loadError.waitFor({ timeout: FIELD_DELAY_MS * 3 })
      const after = (await group.boundingBox())?.height ?? 0
      if (after !== before) throw new Error(`the group went from ${before} to ${after} px`)
      await axeClean(page)
    },
  },
  {
    name: "turnstileField: a script that fills the box never shows the load error, even after " +
      "the delay",
    pageId: "ui",
    run: async (page) => {
      await page.route(
        SCRIPT,
        (route) => route.fulfill({ contentType: "text/javascript", body: FILL }),
      )
      const { group, loadError } = await drawField(page)
      await group.getByRole("checkbox").waitFor()
      const hidden = await holdsFor(
        async () => !await loadError.isVisible(),
        FIELD_DELAY_MS + 1_000,
      )
      if (!hidden.held) {
        throw new Error(`the load error showed over a drawn widget after ${hidden.elapsedMs} ms`)
      }
    },
  },
  {
    name: "turnstileField: a script that loads after the delay shows the load error, then hides " +
      "it once the box fills",
    pageId: "ui",
    run: async (page) => {
      let release = () => {}
      const held = new Promise<void>((resolve) => release = resolve)
      await page.route(SCRIPT, async (route) => {
        await held
        await route.fulfill({ contentType: "text/javascript", body: FILL })
      })
      const { loadError } = await drawField(page)
      await loadError.waitFor({ timeout: FIELD_DELAY_MS * 3 })
      release()
      await loadError.waitFor({ state: "hidden" })
    },
  },
  {
    name: "turnstileField: sets data-callback on the box and receives the token when Cloudflare " +
      "calls it",
    pageId: "ui",
    run: async (page) => {
      await page.route(
        SCRIPT,
        (route) => route.fulfill({ contentType: "text/javascript", body: FILL }),
      )
      const token = card(page).locator(`[data-e2e="turnstile-field-token"]`)
      await token.filter({ hasText: "field token: none" }).waitFor()
      const { group } = await drawField(page)
      await group.getByRole("checkbox").waitFor()
      const callbackName = await page.evaluate(() => {
        const box = document.querySelector<HTMLElement>(
          `[data-e2e="turnstile-field"] .cf-turnstile`,
        )
        if (!box) throw new Error("missing .cf-turnstile box")
        const name = box.dataset.callback
        if (!name) throw new Error("missing data-callback on .cf-turnstile")
        const fn = Reflect.get(globalThis, name)
        if (typeof fn !== "function") throw new Error(`global ${name} is not a function`)
        fn("field-token")
        return name
      })
      if (callbackName !== "guideTurnstileFieldCallback") {
        throw new Error(`data-callback was ${callbackName}`)
      }
      await token.filter({ hasText: "field token: received" }).waitFor()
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
