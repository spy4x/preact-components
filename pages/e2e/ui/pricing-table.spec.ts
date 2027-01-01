import type { Page } from "playwright-core"
import { expectFitsInLanguages, expectNotCovered } from "@spy4x/preact-playwright"
import { hold } from "../../checks/harness.ts"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"
import { beforeAndAfterHydration } from "./shared.ts"

const DEMO = "#demo-PricingTable"
const SWITCH = `${DEMO} fieldset:has([data-pricing-interval])`
const FAILED = "Something went wrong. Try again."

/** Plan A and plan B of the demo: two monthly plans, both on screen by default. */
const A = "pro-month"
const B = "business-month"

/** One plan's live region showing the failure, or `shown: false` for one that does not. */
function failure(page: Page, plan: string, shown: boolean) {
  const region = page.locator(`${DEMO} li[data-plan="${plan}"] [role="status"]`)
  return shown ? region.filter({ hasText: FAILED }) : region.filter({ hasNotText: FAILED })
}

/** Presses one plan's "Choose", with the demo's `onChoose` set to fail or not. */
async function choose(page: Page, plan: string, fails: boolean): Promise<void> {
  await page.locator(`${DEMO} [data-e2e="pricing-fail-toggle"]`).setChecked(fails)
  await page.locator(`${DEMO} li[data-plan="${plan}"] button[type="submit"]`).click()
  // A choice that resolves marks the table pending; "Clear pending" stands in for that work ending.
  // Waiting for it to be disabled again waits for the render that ends `pending`.
  if (fails) return
  const clear = page.locator(`${DEMO} [data-e2e="pricing-clear-pending"]`)
  await clear.click()
  await clear.and(page.locator(":disabled")).waitFor()
}

/** Waits for plan A's and plan B's forms to show the failure or not, naming the step on a miss. */
async function expectFailures(page: Page, step: string, a: boolean, b: boolean): Promise<void> {
  for (const [plan, shown] of [[A, a], [B, b]] as const) {
    await failure(page, plan, shown).waitFor().catch(() => {
      throw new Error(`${step}: plan ${plan}'s form should ${shown ? "" : "not "}show "${FAILED}"`)
    })
  }
}

/** Specs for the billing switch and where a choice failure shows. */
export const specs: readonly Spec[] = [
  {
    name: "PricingTable: a failed billing callback clears on Business Monthly Enter retry, " +
      "a failure shows only under the plan whose Choose was pressed last, " +
      "and the table passes axe",
    pageId: "ui",
    expectedPageError: "The demo's onChoose failed on purpose",
    run: async (page) => {
      const demo = page.locator(DEMO)
      await demo.scrollIntoViewIfNeeded()
      const toggle = demo.locator("[data-e2e=pricing-fail-toggle]")
      const calls = demo.locator("[data-e2e=pricing-calls]")
      const plan = `${DEMO} [data-plan="${B}"]`
      const button = page.locator(`${plan} button[type=submit]`)
      const region = page.locator(`${plan} form [role=status]`)
      await toggle.check()
      await button.press("Enter")
      await region.waitFor()
      const message = await region.textContent()
      const box = await region.boundingBox()
      if (
        message !== `\u2068Business\u2069 (Monthly) — ${FAILED}` ||
        !box || box.height <= 1
      ) throw new Error(`Expected a visible Business (Monthly) failure, got "${message}"`)
      if (!await button.isEnabled() || !await button.evaluate((el) => el.matches(":focus"))) {
        throw new Error("Choose should stay enabled and focused after failure")
      }
      await axeCleanIn(page, plan)
      const count = await calls.textContent()
      const errors = await page.pageErrors()
      if (count !== "1" || errors.length !== 1) {
        throw new Error(`Expected one onChoose and one error, got ${count} and ${errors.length}`)
      }
      await toggle.uncheck()
      const pending = demo.locator("[data-e2e=pricing-pending-toggle]")
      await pending.uncheck()
      await button.press("Enter")
      if (
        await calls.textContent() !== "2" || await region.textContent() !== "" ||
        ((await region.boundingBox())?.height ?? 0) > 1
      ) throw new Error("Enter should choose again and clear and hide the failure")
      await pending.check()
      await choose(page, A, true)
      await expectFailures(page, "A rejected", true, false)
      await choose(page, B, false)
      await expectFailures(page, "A failed, then B resolved", false, false)
      await choose(page, A, true)
      await expectFailures(page, "A rejected again", true, false)
      await choose(page, B, true)
      await expectFailures(page, "A failed, then B rejected", false, true)
      await axeCleanIn(page, `${DEMO} ul`)
      await choose(page, A, true)
      await expectFailures(page, "A rejected once more", true, false)
      await choose(page, A, false)
      await expectFailures(page, "A failed, then A resolved", false, false)
      if (await page.locator(`${DEMO} button[aria-description]`).count()) {
        throw new Error("A successful retry should clear the button description")
      }
      return "A rejected, then B resolved, B rejected and A resolved each show the failure " +
        "under the last choice only"
    },
  },
  {
    name: "PricingTable: the billing switch's outer radius equals its inner option radius plus " +
      "padding, and it passes axe",
    pageId: "ui",
    run: async (page) => {
      const fieldset = page.locator(SWITCH)
      await fieldset.scrollIntoViewIfNeeded()
      const geometry = await fieldset.evaluate((element) => {
        const frame = element.querySelector<HTMLElement>(":scope > div")
        const labels = [...element.querySelectorAll<HTMLElement>("label")]
        if (!frame || labels.length < 2) {
          throw new Error("the PricingTable billing switch is missing its frame or options")
        }
        const frameStyle = getComputedStyle(frame)
        const outerRadius = parseFloat(frameStyle.borderTopLeftRadius)
        const padding = parseFloat(frameStyle.paddingTop)
        const innerRadii = labels.map((label) =>
          parseFloat(getComputedStyle(label).borderTopLeftRadius)
        )
        return { outerRadius, padding, innerRadii }
      })
      const evidence = `outer ${geometry.outerRadius} px, padding ${geometry.padding} px, ` +
        `inner [${geometry.innerRadii.join(", ")}] px`
      if (geometry.innerRadii.some((radius) => radius <= 0)) {
        throw new Error(`inner options must be rounded: ${evidence}`)
      }
      if (
        geometry.innerRadii.some(
          (radius) => Math.abs(geometry.outerRadius - (radius + geometry.padding)) > 0.5,
        )
      ) {
        throw new Error(`outer radius does not equal inner radius + padding: ${evidence}`)
      }
      await axeCleanIn(page, SWITCH)
      return evidence
    },
  },
  {
    name: "PricingTable: a yearly choice before hydration survives a parent render",
    pageId: "ui",
    run: async (page) => {
      const demo = page.locator(DEMO)
      let before = true
      await beforeAndAfterHydration(page, async () => {
        if (before) {
          await demo.locator("label:has([data-pricing-interval=year])").click()
        } else {
          await demo.locator("[data-e2e=pricing-fail-toggle]").check()
        }
        if (
          !await demo.locator("[data-pricing-interval=year]").isChecked() ||
          !await demo.locator("[data-plan=pro-year]").isVisible() ||
          await demo.locator("[data-plan=pro-month]").isVisible()
        ) {
          const step = before ? "Before hydration" : "After the parent render"
          throw new Error(`${step}: expected Yearly checked and only the yearly Pro price visible`)
        }
        before = false
      })
      if (await demo.locator("[data-e2e=pricing-calls]").textContent() !== "0") {
        throw new Error("Changing the billing period should not choose a plan")
      }
      await axeCleanIn(page, `${DEMO} ul`)
      return "Yearly stays checked with the yearly Pro price and no plan chosen"
    },
  },
  {
    name: "PricingTable: a delayed failure names the choice inline or after switching periods",
    pageId: "ui",
    expectedPageError: "The demo's onChoose failed on purpose",
    run: async (page) => {
      const demo = page.locator(DEMO)
      const month = demo.locator("[data-pricing-interval=month]")
      const year = demo.locator("[data-pricing-interval=year]")
      const delay = demo.locator("[data-e2e=pricing-delay]")
      const reject = async () => {
        const reported = page.waitForEvent("pageerror")
        // Complete the request without moving keyboard focus away from the switch.
        await delay.evaluate((input: HTMLInputElement) => input.click())
        await reported
      }
      let before = true
      await beforeAndAfterHydration(page, async () => {
        if (before) await month.press("ArrowRight")
        if (!await year.isChecked()) {
          throw new Error("Yearly should stay selected through hydration")
        }
        before = false
      })
      await delay.check()
      await demo.locator("[data-e2e=pricing-fail-toggle]").check()
      await demo.locator("[data-plan=pro-year] button").press("Enter")
      if (await demo.locator("[data-e2e=pricing-chosen]").textContent() !== "pro-year") {
        throw new Error("Expected the yearly Pro plan id")
      }
      const failures = demo.locator('[role="status"]').filter({ hasText: FAILED })
      const selector = `${DEMO} [data-plan=pro-year] button`
      const button = page.locator(selector)
      const message = `\u2068Pro\u2069 (Yearly) — ${FAILED}`
      await year.focus()
      await reject()
      const inline = failure(page, "pro-year", true)
      if (await failures.count() !== 1 || !await inline.isVisible()) {
        throw new Error("Expected one visible failure under the yearly Pro button")
      }
      if (await inline.textContent() !== message) {
        throw new Error("The inline failure should name Pro (Yearly)")
      }
      if (!await year.isChecked() || !await year.evaluate((input) => input.matches(":focus"))) {
        throw new Error("Yearly should stay checked and focused after rejection")
      }
      const cdp = await page.context().newCDPSession(page)
      try {
        const { root } = await cdp.send("DOM.getDocument", { depth: 0 })
        const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector })
        const { nodes } = await cdp.send("Accessibility.getPartialAXTree", {
          nodeId,
          fetchRelatives: false,
        })
        if (
          nodes[0]?.description?.value !== message ||
          await demo.locator("button[aria-description]").count() !== 1
        ) throw new Error("Only the yearly Pro button should describe the inline failure")
      } finally {
        await cdp.detach()
      }
      await axeCleanIn(page, `${DEMO} [data-plan=pro-year]`)
      await delay.check()
      await button.press("Enter")
      if (await failures.count() || await button.getAttribute("aria-description")) {
        throw new Error("Retry should clear the failure and button description before settlement")
      }
      await year.press("ArrowLeft")
      await reject()
      if (await failures.count() !== 1 || !await failures.isVisible()) {
        throw new Error("Expected one visible failure after switching to monthly")
      }
      if (
        !await month.isChecked() || !await month.evaluate((input) => input.matches(":focus")) ||
        await failures.textContent() !== message
      ) throw new Error("Expected focus on Monthly and a failure naming Pro (Yearly)")
      await axeCleanIn(page, `${SWITCH} + [role=status]`)
      await choose(page, A, false)
      if (await failures.count()) throw new Error("A successful retry should clear the failure")
      await delay.check()
      await choose(page, A, true)
      await choose(page, "free", true)
      await month.press("ArrowRight")
      await reject()
      if (
        await failures.count() !== 1 || !await failure(page, "free", true).isVisible() ||
        await failures.textContent() !== `\u2068Free\u2069 — ${FAILED}`
      ) {
        throw new Error("A late rejection should leave only the newer Free failure inline")
      }
      return "One yearly Pro failure, focus on Monthly, cleared by a monthly retry"
    },
  },
  {
    name: "PricingTable: only the latest choice recovers dropped focus after a failed choice",
    pageId: "ui",
    expectedPageError: "The demo's onChoose failed on purpose",
    run: async (page) => {
      const demo = page.locator(DEMO)
      const fail = demo.locator("[data-e2e=pricing-fail-toggle]")
      await fail.check()
      await demo.locator("[data-plan=free] button").press("Enter")
      await failure(page, "free", true).waitFor()
      await fail.uncheck()
      await demo.locator("[data-pricing-interval=month]").press("ArrowRight")
      const pro = demo.locator("[data-plan=pro-year] button")
      const clear = demo.locator("[data-e2e=pricing-clear-pending]")
      for (const moved of [false, true]) {
        await pro.press("Enter")
        await pro.and(page.locator(":disabled")).waitFor()
        await page.waitForFunction(() => document.activeElement === document.body)
        if (moved) await fail.focus()
        // Settle without focusing the demo control, then allow the focus effect to run.
        await clear.evaluate((button: HTMLButtonElement) => button.click())
        await pro.and(page.locator(":enabled")).waitFor()
        await hold(200)
        if (!await (moved ? fail : pro).evaluate((el) => el.matches(":focus"))) {
          throw new Error(moved ? "Focus left the checkbox" : "Focus did not return to yearly Pro")
        }
      }
      await axeCleanIn(page, `${DEMO} [data-plan=pro-year]`)
      return "Yearly Pro recovered dropped focus and left the focused checkbox alone"
    },
  },
  {
    name: "PricingTable: each immediate Free failure updates the same live region",
    pageId: "ui",
    expectedPageError: "The demo's onChoose failed on purpose",
    run: async (page) => {
      const demo = page.locator(DEMO)
      await demo.locator("[data-e2e=pricing-fail-toggle]").check()
      const free = demo.locator("[data-plan=free]")
      const changes = await free.locator("[role=status]").evaluateHandle((region) => {
        const messages: string[] = []
        new MutationObserver(() => messages.push(region.textContent ?? "")).observe(region, {
          childList: true,
          characterData: true,
          subtree: true,
        })
        return messages
      })
      for (const attempt of [1, 2]) {
        const reported = page.waitForEvent("pageerror")
        await free.locator("button").press("Enter")
        await reported
        await failure(page, "free", true).waitFor()
        const messages = await changes.evaluate((list) => list.splice(0))
        if (!messages.includes(`\u2068Free\u2069 — ${FAILED}`)) {
          throw new Error(`Free failure ${attempt} did not update the live region`)
        }
      }
      await axeCleanIn(page, `${DEMO} [data-plan=free]`)
      return "Both attempts updated Free's live region"
    },
  },
  {
    name: "PricingTable: both billing labels fit at 320 px and switch plans by tap and keyboard",
    pageId: "ui",
    run: async (page) => {
      const session = await page.context().newCDPSession(page)
      await session.send("Emulation.setTouchEmulationEnabled", { enabled: true })
      await page.setViewportSize({ width: 320, height: 812 })
      const fieldset = page.locator(SWITCH)
      const frame = fieldset.locator(":scope > div")

      await expectFitsInLanguages(page, {
        width: 320,
        languages: ["en", "de", "nl"],
        target: () => frame,
        open: async (language) => {
          await fieldset.evaluate((group, language) => {
            const options = Array.from(group.querySelectorAll("label"))
            if (language !== "en") {
              const words = language === "de"
                ? ["Monatliche Abrechnung", "Jährliche Abrechnung"]
                : ["Maandabonnement", "Jaarabonnement"]
              options.forEach((node, i) => {
                node.style.fontSize = "28px"
                const text = node.lastChild
                if (!(text instanceof Text)) throw new Error("Missing period text")
                text.data = words[i]
              })
            }
            const [first, second] = options.map((node) => node.getBoundingClientRect())
            const bounds = group.getBoundingClientRect()
            if (document.documentElement.scrollWidth > 320) throw new Error("Page scrolls sideways")
            if (language === "en") {
              const left = first.left - bounds.left
              const right = bounds.right - second.right
              if (first.top !== second.top || left <= 5 || Math.abs(left - right) > 1) {
                throw new Error("Short labels should share a compact centered row")
              }
            } else if (second.top < first.bottom || first.width !== second.width) {
              throw new Error("Long labels should wrap onto equal rows")
            }
          }, language)
          for (const action of ["top", "bottom", "keyboard"]) {
            for (const period of ["year", "month"]) {
              const label = fieldset.locator(`label:has([data-pricing-interval=${period}])`)
              const radio = label.locator("input")
              if (await radio.isChecked()) throw new Error(`${period} was already selected`)
              await expectNotCovered(label)
              const box = await label.boundingBox()
              if (!box || box.height < 44 || box.width < 44) {
                throw new Error(`${period} needs a 44 px target`)
              }
              if (action === "keyboard") {
                await fieldset.locator(":checked").press(
                  period === "year" ? "ArrowRight" : "ArrowLeft",
                )
              } else {
                const x = box.x + box.width / 2
                const y = box.y + (action === "top" ? 1 : box.height - 1)
                await session.send("Input.dispatchTouchEvent", {
                  type: "touchStart",
                  touchPoints: [{ x, y }],
                })
                await session.send("Input.dispatchTouchEvent", {
                  type: "touchEnd",
                  touchPoints: [],
                })
              }
              const other = period === "year" ? "month" : "year"
              if (
                !await radio.isChecked() ||
                !await page.locator(`${DEMO} [data-plan=pro-${period}]`).isVisible() ||
                await page.locator(`${DEMO} [data-plan=pro-${other}]`).isVisible()
              ) {
                throw new Error(`${action} should select only the ${period} Pro price`)
              }
              if (action === "keyboard") {
                const focused = await label.boundingBox()
                const bounds = await frame.boundingBox()
                if (
                  !focused || !bounds || focused.x - 4 < bounds.x ||
                  focused.x + focused.width + 4 > bounds.x + bounds.width ||
                  !await radio.evaluate((node) => node.matches(":focus-visible")) ||
                  (await label.locator("svg").boundingBox())?.width !== 16
                ) {
                  throw new Error(`${period} needs room for its focus ring and checkmark`)
                }
              }
            }
          }
        },
      })
      await axeCleanIn(page, SWITCH)
      return "Short and enlarged translated labels fit and switch plans by taps and arrows"
    },
  },
]
