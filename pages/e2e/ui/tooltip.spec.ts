import type { Page } from "playwright-core"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"
import { hold } from "../../checks/harness.ts"

/** The Tooltip card's live demo, whose hint shows only on hover or focus. */
const LIVE = `#demo-Tooltip [data-e2e="tooltip-live"]`
const TRIGGER = `${LIVE} button[aria-describedby]`
const SIBLING = `${LIVE} [data-e2e="tooltip-outer-sibling"]`

/** In the page: whether the hint under `selector` is drawn, visible and fully opaque. */
function drawn(selector: string): boolean {
  const surface = document.querySelector(`${selector} [role="tooltip"]`)
  if (!surface) throw new Error("the live demo has no tooltip surface")
  const style = getComputedStyle(surface)
  return style.visibility === "visible" && style.opacity === "1"
}

/** Whether the live demo's hint is drawn now. */
function hintShown(page: Page): Promise<boolean> {
  return page.evaluate(drawn, LIVE)
}

/** Throws unless the hint is still hidden once its 150 ms fade would have ended. */
async function staysHidden(page: Page, after: string) {
  await hold(300)
  if (await hintShown(page)) throw new Error(`the hint showed after ${after}`)
}

/** Waits until the hint is drawn, and throws naming `after` when it never is. */
async function shows(page: Page, after: string) {
  const ok = await page.waitForFunction(drawn, LIVE, { timeout: 5_000 })
    .then(() => true, () => false)
  if (!ok) throw new Error(`the hint did not show after ${after}`)
}

/**
 * The live hint, put inside a `.group` of the caller's own with a button beside it: hovering or
 * focusing that button leaves the hint hidden, and hovering or focusing the hint's own trigger
 * still shows it. The demo with the outer group has no axe violation.
 */
async function ignoresOuterGroup(page: Page): Promise<string> {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator(LIVE).evaluate((stack) => {
    stack.classList.add("group")
    // Above the trigger, clear of the hint, which opens below it.
    stack.insertAdjacentHTML(
      "afterbegin",
      `<button type="button" data-e2e="tooltip-outer-sibling">Beside the hint</button>`,
    )
  })
  await page.locator(LIVE).scrollIntoViewIfNeeded()
  if (await hintShown(page)) throw new Error("the hint is shown before anything is hovered")
  // Scanned before the hint shows: over the page, axe cannot tell the bubble's background.
  const axe = await axeCleanIn(page, LIVE)

  await page.locator(SIBLING).hover()
  await staysHidden(page, "hovering a button in the outer group")
  await page.locator(SIBLING).focus()
  await staysHidden(page, "focusing a button in the outer group")
  await page.locator(SIBLING).blur()

  await page.locator(TRIGGER).hover()
  await shows(page, "hovering its own trigger")
  await page.mouse.move(0, 0)
  await page.locator(SIBLING).press("Tab")
  await page.locator(TRIGGER + ":focus").waitFor()
  await shows(page, "focusing its own trigger")
  return `hidden for the outer group, shown for its trigger, axe ${axe}`
}

export const specs: readonly Spec[] = [
  {
    name: "Tooltip: inside a caller's .group, hovering or focusing a sibling leaves the hint " +
      "hidden, and its own trigger still shows it",
    pageId: "ui",
    run: ignoresOuterGroup,
  },
]
