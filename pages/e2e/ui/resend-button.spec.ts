import { AxeBuilder } from "@axe-core/playwright"
import type { Spec } from "../runner.ts"

export const specs: readonly Spec[] = [
  {
    name: "ResendButton: a 44 px button sends by keyboard, keeps focus while busy, hands focus " +
      "to the sent line, then the countdown ticks in a sentence no live region announces until " +
      "the button comes back",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 800 })
      const card = page.locator(`[data-e2e="resend-button-demo"]`)
      const send = card.getByRole("button", { name: "Send a new link", exact: true })
      await send.scrollIntoViewIfNeeded()
      const box = await send.boundingBox()
      if (box === null || box.height < 44) throw new Error(`the button is ${box?.height} px tall`)
      const { violations } = await new AxeBuilder({ page })
        .include(`[data-e2e="resend-button-demo"]`).analyze()
      if (violations.length > 0) {
        throw new Error(violations.map((v) => `${v.id}: ${v.help}`).join("; "))
      }

      await send.focus()
      await page.keyboard.press("Enter")
      await card.locator(`[aria-busy="true"]:focus`).filter({ hasText: "Sending…" }).waitFor()
      const sent = card.locator(`[data-e2e="resend-button-sent"]:focus`)
      await sent.filter({ hasText: "A new link is on its way." }).waitFor()

      const waiting = card.locator(`[data-e2e="resend-button-waiting"]`)
      const first = await waiting.textContent()
      await waiting.filter({ hasNotText: first ?? "" }).filter({ hasText: "seconds" }).waitFor()
      const live = await waiting.evaluate((element) =>
        element.getAttribute("aria-live") === "off" &&
        element.parentElement?.closest("[aria-live], [role=status], [role=alert]") === null
      )
      if (!live) throw new Error("the countdown is not kept out of every live region")
      if (await card.locator(`[data-e2e="resend-button"]`).getByRole("button").count() > 0) {
        throw new Error("a button is drawn while the cooldown runs")
      }
      await send.waitFor()
      await card.locator(`[data-e2e="resend-button-demo-count"]`).filter({ hasText: "1" })
        .waitFor()
    },
  },
  {
    name: "ResendButton: a failed resend says nothing was sent, keeps the button, and a cooldown " +
      "the caller restarts later without a press shows no sent line and takes no focus",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 800 })
      const card = page.locator(`[data-e2e="resend-button-demo"]`)
      const send = card.getByRole("button", { name: "Send a new link", exact: true })
      const sent = card.locator(`[data-e2e="resend-button-sent"]`)
      await send.scrollIntoViewIfNeeded()
      await card.getByRole("checkbox", { name: "Make resends fail" }).check()

      await send.click()
      await card.locator(`[data-e2e="resend-button-demo-failures"]`).filter({ hasText: "1" })
        .waitFor()
      await card.getByRole("alert").filter({ hasText: "We could not send a new link." }).waitFor()
      await send.waitFor()
      if (await sent.textContent() !== "") {
        throw new Error(`a failed resend shows "${await sent.textContent()}"`)
      }

      await card.getByRole("button", { name: "Restart the cooldown", exact: true }).click()
      const waiting = card.locator(`[data-e2e="resend-button-waiting"]`)
      const first = await waiting.textContent()
      // One tick later every effect of the new readyAt has run.
      await waiting.filter({ hasNotText: first ?? "" }).filter({ hasText: "seconds" }).waitFor()
      if (await sent.textContent() !== "") {
        throw new Error(`a restarted cooldown after a failure shows "${await sent.textContent()}"`)
      }
      if (await sent.evaluate((element) => element === document.activeElement)) {
        throw new Error("the empty sent line took focus")
      }
    },
  },
  {
    name: "ResendButton: a countdown that starts mid-second ticks when the shown second changes, " +
      "not a whole second after mount",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator(`[data-e2e="resend-button-demo"]`)
      const restart = card.getByRole("button", { name: "Restart the cooldown", exact: true })
      await restart.scrollIntoViewIfNeeded()
      // The page's clock, paused, drives the countdown and the effects that start it.
      await page.clock.install()
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000))

      // The demo sets readyAt 4.5 seconds ahead, so the shown second changes 500 ms in.
      await restart.click()
      const waiting = card.locator(`[data-e2e="resend-button-waiting"]`)
      const first = await waiting.textContent()
      if (!first?.includes("in 5 seconds")) throw new Error(`the countdown starts at "${first}"`)
      await page.clock.runFor(600)
      const next = await waiting.textContent()
      if (!next?.includes("in 4 seconds")) {
        throw new Error(`600 ms in, 3.9 seconds are left and the countdown says "${next}"`)
      }
    },
  },
  {
    name: "ResendButton: a caller that never sets busy gets no busy button, and the sent line " +
      "takes focus once readyAt moves into the future",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator(`[data-e2e="resend-button-demo"]`)
      const send = card.getByRole("button", { name: "Send a new link", exact: true })
      await send.scrollIntoViewIfNeeded()
      await card.getByRole("checkbox", { name: "Leave busy unset" }).check()

      await send.focus()
      await page.keyboard.press("Enter")
      if (await card.locator(`[aria-busy="true"]`).count() > 0) {
        throw new Error("the button went busy though the caller never set busy")
      }
      await card.locator(`[data-e2e="resend-button-sent"]:focus`)
        .filter({ hasText: "A new link is on its way." }).waitFor()
      await card.locator(`[data-e2e="resend-button-demo-count"]`).filter({ hasText: "1" })
        .waitFor()
    },
  },
]
