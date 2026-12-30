import { expectNotCovered } from "@spy4x/preact-playwright"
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

/** Put the guide's top example in a cell too short to contain its hint. */
async function scrollingCell(page: Page): Promise<string> {
  const live = page.locator(LIVE)
  await live.evaluate((stack) => {
    stack.setAttribute(
      "style",
      "position:fixed;top:150px;left:32px;height:150px;overflow:auto;z-index:9999",
    )
    stack.insertAdjacentHTML(
      "afterbegin",
      '<button>Previous</button><div style="min-height:350px"></div>',
    )
  })
  await live.getByText("Previous").press("Tab")
  const control = live.locator("button").last()
  await control.evaluate(async (el) => {
    for (let i = 0; i < 3; i++) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    }
    if (!el.matches(":focus-visible") || !el.parentElement!.scrollTop) {
      throw new Error("Tab did not scroll the trigger into view")
    }
    if (el.querySelector(":popover-open")?.id !== el.getAttribute("aria-describedby")) {
      throw new Error("The scroll caused by Tab dismissed the hint")
    }
    const gap = el.querySelector(":popover-open")!.getBoundingClientRect().top -
      el.getBoundingClientRect().bottom
    if (Math.abs(gap) > 1) {
      throw new Error("Tab left the hint behind its trigger")
    }
  })
  await control.blur()
  // Leave room below the trigger so lifting the hint cannot move it under the pointer.
  await live.evaluate((stack) => {
    stack.insertAdjacentHTML("beforeend", '<div style="min-height:150px"></div>')
  })
  await control.hover()
  await shows(page, "hovering the scrolled trigger")
  const point = await control.locator("[role=tooltip]").evaluate((el) => {
    const box = el.getBoundingClientRect()
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  })
  await page.mouse.move(point.x, point.y)
  await hold(300)
  if (!await hintShown(page)) throw new Error("The live hint faded under the pointer")
  await page.mouse.move(0, 0)
  await live.evaluate((stack) => stack.remove())
  const trigger = page.locator("#demo-Tooltip [data-e2e=tooltip-placement] button").first()
  await trigger.evaluate((button) => {
    const table = document.createElement("table")
    table.id = "hint-table"
    table.style.cssText =
      "position:fixed;top:350px;left:32px;width:290px;table-layout:fixed;z-index:9999"
    const cell = table.insertRow().insertCell()
    cell.style.cssText = "overflow:auto;text-align:center"
    table.tabIndex = -1
    document.body.append(table)
    cell.append(button)
    const wide = document.createElement("div")
    wide.style.width = "600px"
    cell.append(wide)
  })
  const button = page.locator("#hint-table button")
  const hint = button.getByRole("tooltip")
  const cell = page.locator("#hint-table td")
  const row = page.locator("#hint-table tr")
  for (const width of [390, 360, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    for (const dir of ["ltr", "rtl"]) {
      await cell.evaluate((td, dir) => {
        td.setAttribute("dir", dir)
        td.querySelector("[role=tooltip] > span")!.textContent = dir === "rtl"
          ? "وقت التسليم المتوقع لطلب Alex Morgan يوم الأربعاء"
          : "Estimated delivery for Alex Morgan on Wednesday"
      }, dir)
      const height = await row.evaluate((tr) => tr.getBoundingClientRect().height)
      await button.hover()
      if (!await hint.evaluate((el) => el.matches(":popover-open"))) {
        throw new Error("The scrolling cell's hint is outside the top layer")
      }
      await expectNotCovered(button)
      await expectNotCovered(hint)
      if (
        !await hint.evaluate((el) => {
          const box = el.getBoundingClientRect()
          return Math.abs(box.bottom - el.parentElement!.getBoundingClientRect().top) <= 1 &&
            box.left >= 7 && box.right <= innerWidth - 7
        })
      ) throw new Error("The hint missed the top edge of its trigger or left the viewport")
      if (await row.evaluate((tr) => tr.getBoundingClientRect().height) !== height) {
        throw new Error("The hint changed the row height")
      }
      await hint.hover()
      if (!await hint.evaluate((el) => el.matches(":popover-open"))) {
        throw new Error("The hint closed when the pointer reached it")
      }
      await page.mouse.move(0, 0)
      await page.locator("#hint-table").press("Tab")
      await button.evaluate((el) => {
        const hint = el.querySelector("[role=tooltip]")!
        if (!hint.matches(":popover-open") || el.getAttribute("aria-describedby") !== hint.id) {
          throw new Error("Keyboard focus lost the hint or description")
        }
      })
      await button.press("Escape")
      if (
        await button.evaluate((el) =>
          !!el.querySelector(":popover-open") || el.hasAttribute("aria-describedby") ||
          !el.matches(":focus")
        )
      ) throw new Error("Escape left the hint or description, or moved focus")
      await button.blur()
      await button.focus()
      if (
        !await button.evaluate((el) =>
          el.querySelector(":popover-open")?.id ===
            el.getAttribute("aria-describedby")
        )
      ) throw new Error("Refocus lost the description")
      await cell.evaluate(async (td) => {
        for (const x of [td.matches(":dir(rtl)") ? -60 : 60, 0]) {
          td.scrollLeft = x
          if (td.scrollLeft !== x) throw new Error("The test cell did not scroll")
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
        }
      })
      if (await button.locator(":popover-open").count()) throw new Error("Scroll left a popup")
      await button.blur()
      await button.focus()
      if (!await button.locator(":popover-open").count()) throw new Error("No hint before removal")
      const removed = await row.evaluateHandle((tr) => {
        tr.remove()
        return tr
      })
      if (await removed.evaluate((tr) => !!tr.querySelector(":popover-open"))) {
        throw new Error("Detached row kept its hint open")
      }
      if (await page.locator("[role=tooltip]:popover-open").count()) {
        throw new Error("Detached hint")
      }
      await page.locator("#hint-table tbody").evaluate((body, tr) => body.append(tr), removed)
      await removed.dispose()
    }
  }
  const axe = await axeCleanIn(page, "#hint-table")
  return `top layer, steady row, hover, focus, Escape, scroll and removal, axe ${axe}`
}

export const specs: readonly Spec[] = [
  {
    name: "Tooltip: a scrolling cell shows its hint above the row without resizing it",
    pageId: "ui",
    run: scrollingCell,
  },
  {
    name: "Tooltip: inside a caller's .group, hovering or focusing a sibling leaves the hint " +
      "hidden, and its own trigger still shows it",
    pageId: "ui",
    run: ignoresOuterGroup,
  },
]
