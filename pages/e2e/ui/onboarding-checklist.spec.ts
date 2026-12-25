import { holdMs } from "../../checks/harness.ts"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

/** `OnboardingChecklist`: what an app reaches through its ports. */
const onboardingChecklistSpecs: readonly Spec[] = [
  {
    name: "OnboardingChecklist: scripted completion preserves focus and scroll after clicking away",
    pageId: "ui",
    run: async (page) => {
      const selector = '#demo-OnboardingChecklist [role="region"]'
      const card = page.locator(selector)
      await card.getByRole("heading", { name: "Get started", exact: true }).click()
      await page.keyboard.press("Tab")
      await page.keyboard.press("Tab")
      const invite = card.getByRole("button", { name: "Invite a teammate", exact: true })
      await invite.and(page.locator(":focus")).waitFor()
      await card.locator(".pc-card-body > p").click()
      await card.evaluate(async (region, holdFor) => {
        if (document.activeElement !== document.body) {
          throw new Error("Clicking the description did not return focus to the page")
        }
        scrollTo({ top: 0, behavior: "instant" })
        await new Promise((done) => requestAnimationFrame(done))
        if (scrollY !== 0 || region.getBoundingClientRect().top <= innerHeight) {
          throw new Error(`Expected the checklist below the viewport at scrollY 0, got ${scrollY}`)
        }
        const progress = () =>
          region.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")
        const primary = () => region.querySelector(".pc-card-footer :is(button, a)")
        const button = primary()
        if (progress() !== "2" || !(button instanceof HTMLButtonElement)) {
          throw new Error(`Expected 2/BUTTON before click, got ${progress()}/${button?.tagName}`)
        }
        // Watch from the click itself so a temporary focus move or scroll cannot pass unnoticed.
        let focused = ""
        let moved = 0
        const controller = new AbortController()
        const { signal } = controller
        document.addEventListener("focusin", (event) => {
          if (event.target instanceof Element) focused = event.target.tagName
        }, { signal })
        document.addEventListener("scroll", () => {
          moved ||= scrollY
        }, { signal })
        button.click()
        await new Promise((done) => setTimeout(done, holdFor))
        controller.abort()
        if (progress() !== "3" || primary()?.tagName !== "A") {
          throw new Error(`Expected 3/A after completion, got ${progress()}/${primary()?.tagName}`)
        }
        if (focused || document.activeElement !== document.body) {
          throw new Error(`Focus moved to ${focused || document.activeElement?.tagName}`)
        }
        if (moved || scrollY !== 0) throw new Error(`Page scrolled to ${moved || scrollY}`)
      }, holdMs(1000))
      await axeCleanIn(page, selector)
    },
  },
  {
    name: "OnboardingChecklist: headingRef points at the heading, so after Dismiss and Show " +
      "again the demo puts focus on Get started",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-OnboardingChecklist")
      await card.getByRole("button", { name: "Dismiss", exact: true }).press("Enter")
      const showAgain = card.locator(`[data-e2e="onboarding-show-again"]`)
      await showAgain.and(page.locator(":focus")).waitFor()
      await showAgain.press("Enter")
      await card.getByRole("heading", { name: "Get started", exact: true })
        .and(page.locator(":focus")).waitFor()
    },
  },
]

export const specs: readonly Spec[] = [
  ...onboardingChecklistSpecs,
]
