import type { Page } from "playwright-core"
import { AxeBuilder } from "@axe-core/playwright"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

/** The `HelpPopover` card's trigger and panel, by the `data-e2e` the guide demo gives them. */
function parts(page: Page) {
  return {
    trigger: page.locator(`button[data-e2e="help-popover-demo"]`),
    panel: page.locator(`[data-e2e="help-popover-demo-panel"]`),
    heading: page.locator(`#guide-help-popover-title`),
    close: page.locator(`[data-e2e="help-popover-demo-panel"] button[popovertargetaction="hide"]`),
  }
}

/**
 * Waits until the panel `id` (the card's by default) is open (`open`) or closed, by the platform's
 * own `:popover-open`.
 */
async function waitOpen(page: Page, open: boolean, id = "guide-help-popover") {
  await page.waitForFunction(
    ([want, panel]) => document.getElementById(panel)?.matches(":popover-open") === want,
    [open, id] as const,
  )
}

/** Waits until the element matching `selector` has focus, and throws naming what has it instead. */
async function waitFocus(page: Page, selector: string, what: string) {
  const ok = await page.waitForFunction(
    (wanted) => document.activeElement?.matches(wanted) === true,
    selector,
    { timeout: 5_000 },
  ).then(() => true, () => false)
  if (!ok) {
    const actual = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120))
    throw new Error(`${what} does not have focus; ${actual} does`)
  }
}

/**
 * Opens and closes the panel every way a person can, in a page that may have no script at all:
 * the trigger opens it and moves focus to its heading, Tab reaches the close button, Escape
 * closes it and returns focus to the trigger, the close button closes it, and a click outside
 * closes it.
 */
async function openAndCloseEveryWay(page: Page): Promise<string> {
  const { trigger, panel, close } = parts(page)
  await trigger.scrollIntoViewIfNeeded()

  await trigger.click()
  await waitOpen(page, true)
  await waitFocus(page, "#guide-help-popover-title", "the heading")
  await page.keyboard.press("Tab")
  await waitFocus(page, `#guide-help-popover button[popovertargetaction="hide"]`, "close button")

  await page.keyboard.press("Escape")
  await waitOpen(page, false)
  await waitFocus(page, `button[data-e2e="help-popover-demo"]`, "the trigger")

  await trigger.click()
  await waitOpen(page, true)
  await close.click()
  await waitOpen(page, false)

  await trigger.click()
  await waitOpen(page, true)
  await page.mouse.click(4, 4)
  await waitOpen(page, false)
  await panel.waitFor({ state: "hidden" })
  return "trigger, Tab, Escape, close button and click outside"
}

/** Throws when the open panel is wider than the viewport less 16 px each side, or sits outside. */
async function fitsTheViewport(page: Page): Promise<string> {
  const { trigger, panel } = parts(page)
  await trigger.scrollIntoViewIfNeeded()
  await trigger.click()
  await waitOpen(page, true)
  const box = await panel.boundingBox()
  const width = page.viewportSize()?.width ?? 0
  if (!box || box.x < 16 || box.x + box.width > width - 16 + 0.5) {
    throw new Error(`panel at ${JSON.stringify(box)} in a ${width} px viewport`)
  }
  return `${Math.round(box.width)} px wide in ${width} px`
}

/** Opens the guide page again in a context of its own with scripts off, at `width`. */
async function withoutScripts<T>(
  page: Page,
  width: number,
  run: (bare: Page) => Promise<T>,
): Promise<T> {
  const browser = page.context().browser()
  if (browser === null) throw new Error("the spec's page has no browser to open a context in")
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width, height: 844 },
  })
  try {
    const bare = await context.newPage()
    await bare.goto(page.url())
    if (await bare.evaluate(() => document.documentElement.dataset.hydrated === "true")) {
      throw new Error("the page hydrated with scripts off")
    }
    return await run(bare)
  } finally {
    await context.close()
  }
}

/** Waits for hydration, then opens the panel from its trigger and waits for focus on the heading. */
async function openHydrated(page: Page) {
  const { trigger } = parts(page)
  await page.waitForFunction(() => document.documentElement.dataset.hydrated === "true")
  await trigger.scrollIntoViewIfNeeded()
  await trigger.click()
  await waitOpen(page, true)
  await waitFocus(page, "#guide-help-popover-title", "the heading")
}

const CLOSE = `#guide-help-popover button[popovertargetaction="hide"]`
const BODY = `#guide-help-popover [role="region"]`

/** Throws unless the panel is still open a moment after the last key, when a hide would land. */
async function staysOpen(page: Page, after: string) {
  await page.waitForTimeout(100)
  if (!await page.locator(`#guide-help-popover`).evaluate((el) => el.matches(":popover-open"))) {
    throw new Error(`the panel closed after ${after}`)
  }
}

/** Presses `key` and waits until the element matching `selector` has focus. */
async function pressTo(page: Page, key: string, selector: string, what: string) {
  await page.keyboard.press(key)
  await waitFocus(page, selector, `after ${key}, ${what}`)
}

/**
 * Once hydrated, Tab and Shift+Tab wrap inside the open panel like a modal: Tab from the heading
 * reaches the close button, Tab from the body (the last stop) wraps to the close button, and
 * Shift+Tab from the close button or the heading wraps to the body, with the panel open
 * throughout. Once closed, Tab from the trigger stays out of the panel.
 */
async function tabStaysInside(page: Page): Promise<string> {
  await openHydrated(page)
  for (let round = 0; round < 3; round++) {
    await pressTo(page, "Tab", CLOSE, "the close button")
    await pressTo(page, "Tab", BODY, "the scrolling body")
  }
  await pressTo(page, "Shift+Tab", CLOSE, "the close button")
  await pressTo(page, "Shift+Tab", BODY, "the scrolling body, wrapped from the close button")
  await staysOpen(page, "Tab past Close and the body")

  await page.keyboard.press("Escape")
  await waitOpen(page, false)
  await openHydrated(page)
  await pressTo(page, "Shift+Tab", BODY, "the scrolling body, wrapped from the heading")
  await staysOpen(page, "Shift+Tab from the heading")

  await page.keyboard.press("Escape")
  await waitOpen(page, false)
  await waitFocus(page, `button[data-e2e="help-popover-demo"]`, "the trigger")
  await page.keyboard.press("Tab")
  await page.waitForTimeout(100)
  if (
    await page.evaluate(() =>
      document.querySelector("#guide-help-popover")?.matches(":focus-within")
    )
  ) {
    throw new Error("Tab from the trigger of a closed panel went into the panel")
  }
  await waitOpen(page, false)
  return "Tab wraps from the body, Shift+Tab from Close and the heading, the panel stays open"
}

/**
 * Once hydrated, with a link, a disabled button and a hidden button added to the body: Tab and
 * Shift+Tab between the stops follow the page's own order, the wrap skips the disabled and the
 * hidden button, and keys other than Tab leave focus where it is.
 */
async function childrenKeepOrder(page: Page): Promise<string> {
  await page.locator(BODY).evaluate((body) =>
    body.insertAdjacentHTML(
      "beforeend",
      `<a href="#guide-help-popover-title" data-e2e="help-link">Sorting rules</a>` +
        `<button type="button" disabled>Off</button><button type="button" hidden>Gone</button>`,
    )
  )
  const link = `#guide-help-popover [data-e2e="help-link"]`
  await openHydrated(page)
  await pressTo(page, "Tab", CLOSE, "the close button")
  await pressTo(page, "Tab", BODY, "the scrolling body")
  await pressTo(page, "Tab", link, "the link in the body")
  for (const key of ["j", "ArrowDown"]) await pressTo(page, key, link, "the link still")
  await pressTo(page, "Tab", CLOSE, "the close button, wrapped from the link")
  await pressTo(page, "Shift+Tab", link, "the link, wrapped from the close button")
  await pressTo(page, "Shift+Tab", BODY, "the scrolling body")
  await staysOpen(page, "Tab and Shift+Tab through the children")
  return "children keep their order, the wrap skips disabled and hidden, other keys do nothing"
}

/**
 * Once hydrated, a click on plain text inside the panel keeps it open, and a mouse click on the
 * visible trigger closes it and leaves it closed.
 */
async function mouseKeepsToggling(page: Page): Promise<string> {
  const { trigger, panel } = parts(page)
  await openHydrated(page)
  const box = await panel.boundingBox()
  if (!box) throw new Error("the open panel has no box")
  // The header's padding: plain, unfocusable surface, so focus leaves for the document body.
  await page.mouse.click(box.x + 6, box.y + 6)
  await page.waitForTimeout(100)
  if (!await panel.evaluate((el) => el.matches(":popover-open"))) {
    throw new Error("a click inside the panel closed it")
  }
  await page.keyboard.press("Escape")
  await waitOpen(page, false)

  await trigger.click()
  await waitOpen(page, true)
  await panel.evaluate((el) => (el as HTMLElement).style.translate = "0 -60vh")
  // Held as a person holds it: the focus that mousedown moves to the trigger settles before the
  // click, which a click in one step would let land first and so hide a reopened panel.
  await trigger.hover()
  await page.mouse.down()
  await page.waitForTimeout(150)
  await page.mouse.up()
  await page.waitForTimeout(100)
  await waitOpen(page, false)
  return "click inside stays open, trigger click closes"
}

/**
 * The open panel with far more text than the screen holds: its body scrolls and axe finds no
 * scrollable region a keyboard cannot reach.
 */
async function longBodyIsReachable(page: Page): Promise<string> {
  await page.setViewportSize({ width: 390, height: 600 })
  const { trigger } = parts(page)
  await trigger.scrollIntoViewIfNeeded()
  await trigger.click()
  await waitOpen(page, true)
  const overflows = await page.evaluate(() => {
    const body = document.querySelector(`#guide-help-popover [role="region"]`)
    if (!body?.firstElementChild) throw new Error("the panel has no body region with content")
    for (let i = 0; i < 30; i++) body.append(body.firstElementChild.cloneNode(true))
    return body.scrollHeight > body.clientHeight
  })
  if (!overflows) throw new Error("the long body does not scroll, so the spec proves nothing")
  // Only this rule: the text scrolled out of view has no contrast axe can measure, and the
  // palette specs below already measure it on the short body.
  const { violations } = await new AxeBuilder({ page }).include("#guide-help-popover")
    .withRules(["scrollable-region-focusable"]).analyze()
  if (violations.length > 0) {
    throw new Error(violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`).join("; "))
  }
  return "the scrolling body is reachable by keyboard"
}

/**
 * Inside the Modal card's form dialog, the first Escape closes only the open help panel and puts
 * focus back on its trigger, with the dialog still open; the second Escape closes the dialog.
 */
async function escapeInsideModal(page: Page): Promise<string> {
  await page.locator(`#demo-Modal [data-e2e="modal-form-open"]`).click()
  const dialog = page.locator(`dialog[data-e2e="guide-modal-form"]`)
  await dialog.and(page.locator(":modal")).waitFor()
  await dialog.locator(`button[data-e2e="guide-modal-form-help"]`).click()
  await waitOpen(page, true, "guide-modal-form-help")
  await waitFocus(page, "#guide-modal-form-help-title", "the help panel's heading")

  await page.keyboard.press("Escape")
  // Read off the page two frames on, so a close the press set off has had its render.
  const open = await page.evaluate(async () => {
    for (let k = 0; k < 2; k++) await new Promise((resolve) => requestAnimationFrame(resolve))
    return document.querySelector(`dialog[data-e2e="guide-modal-form"]`)?.matches(":modal")
  })
  if (!open) throw new Error("the Escape that closed the help panel closed the dialog too")
  await waitOpen(page, false, "guide-modal-form-help")
  await waitFocus(page, `button[data-e2e="guide-modal-form-help"]`, "the help trigger")

  await page.keyboard.press("Escape")
  await dialog.waitFor({ state: "detached" })
  return "first Escape closes the panel, second the dialog"
}

/** One axe spec per palette: the card with the panel closed, then the open panel. */
function axeSpecs(): Spec[] {
  return (["light", "dark"] as const).map((colorScheme) => ({
    name:
      `HelpPopover: the card and the open panel have no axe violation in the ${colorScheme} palette`,
    pageId: "ui",
    colorScheme,
    run: async (page: Page) => {
      const { trigger } = parts(page)
      await trigger.scrollIntoViewIfNeeded()
      const card = await axeCleanIn(page, "#demo-HelpPopover")
      await trigger.click()
      await waitOpen(page, true)
      // axe orders what is under a point by z-index and knows nothing of the top layer, so the
      // guide's cards beneath the open panel read as covering part of its text, and it cannot
      // decide that text's contrast. The page is hidden from it, still laid out; the panel and
      // its own background are measured as drawn.
      await page.addStyleTag({
        content: `body * { visibility: hidden !important; } ` +
          `#guide-help-popover, #guide-help-popover * { visibility: visible !important; }`,
      })
      const panel = await axeCleanIn(page, "#guide-help-popover")
      return `panel ${panel}, card ${card}`
    },
  }))
}

export const specs: readonly Spec[] = [
  {
    name: "HelpPopover: without JavaScript the trigger opens it, and Escape, the close button " +
      "and a click outside close it, with focus moved in and back",
    pageId: "ui",
    run: (page) => withoutScripts(page, 1440, openAndCloseEveryWay),
  },
  {
    name: "HelpPopover: once hydrated it opens and closes the same way",
    pageId: "ui",
    run: openAndCloseEveryWay,
  },
  {
    name: "HelpPopover: at 390 px without JavaScript the open panel fits inside the screen",
    pageId: "ui",
    run: (page) => withoutScripts(page, 390, fitsTheViewport),
  },
  {
    name: "HelpPopover: once hydrated, Tab and Shift+Tab wrap inside the open panel",
    pageId: "ui",
    run: tabStaysInside,
  },
  {
    name: "HelpPopover: once hydrated, the panel's children keep their Tab order inside the wrap",
    pageId: "ui",
    run: childrenKeepOrder,
  },
  {
    name: "HelpPopover: once hydrated, a click inside keeps it open and a trigger click closes it",
    pageId: "ui",
    run: mouseKeepsToggling,
  },
  {
    name:
      "HelpPopover: at 390 px a body longer than the screen scrolls and is reachable by keyboard",
    pageId: "ui",
    run: longBodyIsReachable,
  },
  {
    name: "HelpPopover inside a Modal: the first Escape closes only the panel, the second closes " +
      "the dialog",
    pageId: "ui",
    run: escapeInsideModal,
  },
  ...axeSpecs(),
]
