import type { Page } from "playwright-core"
import { hold } from "../../checks/harness.ts"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

/** The guide demo's open and close delays, from `ui/hover-card.tsx`. */
const OPEN_DELAY = 400
const CLOSE_DELAY = 300
/** Slack under a delay for a timer that fires a little early by the page's clock. */
const SLACK = 20

/** One card opening or closing, as `beforetoggle` reports it, on the page's clock. */
interface Toggle {
  card: string
  state: string
  at: number
}

/** What the page records for a spec: card toggles and the times of pointer movements. */
interface Log {
  toggles: Toggle[]
  moves: number[]
}

/** How long before `toggle` the pointer last moved, ignoring any move the browser made after. */
function sinceMove({ moves }: Log, toggle: Toggle): number {
  const before = moves.filter((at) => at <= toggle.at)
  if (before.length === 0) throw new Error(`no pointer movement before ${toggle.card} toggled`)
  return toggle.at - before[before.length - 1]
}

/** The demo's card and trigger for a project (`website`, `app`, `report`) on the page or dialog. */
function parts(page: Page, project: string, place = "page") {
  const id = `hover-card-${place}-${project}`
  return {
    id,
    card: page.locator(`[data-e2e="${id}"]`),
    trigger: page.locator(`[data-e2e="${id}-trigger"]`),
  }
}

/**
 * Waits for hydration, then starts recording every card's `beforetoggle`, which fires inside
 * `showPopover` and `hidePopover`, and the time of the last pointer movement.
 */
async function record(page: Page) {
  await page.waitForFunction(() => document.documentElement.dataset.hydrated === "true")
  await page.evaluate(() => {
    const log: Log = { toggles: [], moves: [] }
    ;(globalThis as unknown as { hoverLog: Log }).hoverLog = log
    document.addEventListener("beforetoggle", (event) => {
      const target = event.target as HTMLElement
      if (!target.matches("[data-hover-card]")) return
      log.toggles.push({
        card: target.dataset.e2e ?? "",
        state: (event as ToggleEvent).newState,
        at: performance.now(),
      })
    }, true)
    document.addEventListener("pointermove", () => log.moves.push(performance.now()), true)
  })
}

/** The page's log so far. */
function log(page: Page): Promise<Log> {
  return page.evaluate(() => (globalThis as unknown as { hoverLog: Log }).hoverLog)
}

/**
 * Scrolls the demo table to the middle of the viewport and waits until it rests there: the first
 * name inside the viewport, at the same place on two reads 100 ms apart. The guide scrolls
 * smoothly, and on a loaded host its own scroll after the load can still move the page after an
 * instant scroll here, so a box read too early points the mouse at nothing. Scrolls again on each
 * read that finds the name outside the viewport.
 */
async function centre(page: Page, place = "page") {
  const trigger = parts(page, "website", place).trigger
  let previous = ""
  for (let read = 0; read < 50; read++) {
    const at = await trigger.evaluate((el) => {
      const { top, bottom } = el.getBoundingClientRect()
      if (top < 0 || bottom > document.documentElement.clientHeight) {
        el.scrollIntoView({ block: "center", behavior: "instant" })
        return ""
      }
      return `${Math.round(top)}/${Math.round(scrollY)}`
    })
    if (at !== "" && at === previous) return
    previous = at
    await hold(100)
  }
  throw new Error(`the ${place} demo table never came to rest in the viewport`)
}

/** Waits until a card is open (`true`) or closed, by the platform's `:popover-open`. */
async function waitOpen(page: Page, id: string, open: boolean) {
  await page.waitForFunction(
    ([selector, want]) => document.querySelector(selector)?.matches(":popover-open") === want,
    [`[data-e2e="${id}"]`, open] as const,
  )
}

/** Throws when a card is open now, after `ms` of quiet. */
async function staysClosed(page: Page, id: string, ms: number, after: string) {
  await hold(ms)
  const open = await page.locator(`[data-e2e="${id}"]`).evaluate((el) =>
    el.matches(":popover-open")
  )
  if (open) throw new Error(`${id} is open after ${after}`)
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
 * Moves the mouse in one step to the centre of a trigger's first line, and returns the trigger's
 * whole box. A name can wrap onto two lines in its narrow column, as it does with the CI image's
 * fonts, and the centre of the whole box then falls between the lines, on the table cell.
 */
async function pointAt(page: Page, project: string, place = "page") {
  const trigger = parts(page, project, place).trigger
  const box = await trigger.boundingBox()
  const line = await trigger.evaluate((el) => {
    const first = el.getClientRects()[0]
    return first && { x: first.x + first.width / 2, y: first.y + first.height / 2 }
  })
  if (!box || !line) throw new Error(`the ${project} trigger has no box`)
  await page.mouse.move(line.x, line.y)
  return box
}

/** Parks the mouse in the top-left corner, away from every trigger and card. */
async function park(page: Page) {
  await page.mouse.move(2, 2)
}

/**
 * Opens a card by resting the mouse on its trigger. A scroll cancels a pending open, and the page
 * can still move under a resting pointer on a loaded host, so each try aims at the trigger's box
 * as it is then, from off it, and the third try's wait is the action timeout.
 */
async function hoverOpen(page: Page, project: string) {
  const { id } = parts(page, project)
  for (let attempt = 1; attempt < 3; attempt++) {
    await pointAt(page, project)
    const opened = await page.waitForFunction(
      (selector) => document.querySelector(selector)?.matches(":popover-open") === true,
      `[data-e2e="${id}"]`,
      { timeout: 3_000 },
    ).then(() => true, () => false)
    if (opened) return
    await park(page)
  }
  await pointAt(page, project)
  await waitOpen(page, id, true)
}

/**
 * Focuses the first trigger the way a keyboard does: a click on the Due header, which is not
 * focusable, then Tab until the first name in the table has focus.
 */
async function tabToFirstTrigger(page: Page, place = "page") {
  const scope = place === "page" ? page.locator("#demo-HoverCard") : page.locator("dialog[open]")
  await scope.getByRole("columnheader", { name: "Due" }).click()
  const { id } = parts(page, "website", place)
  const trigger = `[data-e2e="${id}-trigger"]`
  // In the dialog the click can leave the Tab start on the dialog's own controls before the table,
  // so Tab goes on until the name has focus, as a person tabbing to it would.
  for (let press = 0; press < 5; press++) {
    await page.keyboard.press("Tab")
    if (await page.evaluate((wanted) => document.activeElement?.matches(wanted), trigger)) return
  }
  await waitFocus(page, trigger, "the first trigger")
}

async function restOpens(page: Page): Promise<string> {
  await record(page)
  await centre(page)
  await hoverOpen(page, "website")
  const recorded = await log(page)
  const opened = recorded.toggles.find((t) => t.state === "open")
  if (!opened) throw new Error("no card reported opening")
  const rest = sinceMove(recorded, opened)
  if (rest < OPEN_DELAY - SLACK) throw new Error(`the card opened after ${rest} ms of rest`)
  return `opened after ${Math.round(rest)} ms of rest`
}

async function sweepOpensNothing(page: Page): Promise<string> {
  await record(page)
  await centre(page)
  const first = await parts(page, "website").trigger.boundingBox()
  const last = await parts(page, "report").trigger.boundingBox()
  if (!first || !last) throw new Error("a trigger has no box")
  const x = first.x + 8
  await page.mouse.move(x, first.y - 40)
  await page.mouse.move(x, last.y + last.height + 120, { steps: 12 })
  await park(page)
  await hold(OPEN_DELAY + 200)
  const opened = (await log(page)).toggles.filter((t) => t.state === "open")
  if (opened.length > 0) throw new Error(`the sweep opened ${opened.map((t) => t.card)}`)
  return "a sweep across three names opened no card"
}

async function bridgeKeepsOpen(page: Page): Promise<string> {
  await record(page)
  await centre(page)
  await hoverOpen(page, "website")
  const box = await parts(page, "website").trigger.boundingBox()
  if (!box) throw new Error("the website trigger has no box")
  const card = await parts(page, "website").card.boundingBox()
  if (!card) throw new Error("the open card has no box")
  // Straight down from the trigger, across the bridge, to the middle of the panel.
  await page.mouse.move(box.x + 4, card.y + card.height / 2, { steps: 10 })
  await hold(CLOSE_DELAY + 200)
  const closed = (await log(page)).toggles.filter((t) => t.state === "closed")
  if (closed.length > 0) throw new Error("the card closed on the way to it")
  return "the pointer reached the card and it stayed open"
}

async function leavingCloses(page: Page): Promise<string> {
  await record(page)
  await centre(page)
  await hoverOpen(page, "website")
  await park(page)
  const { id } = parts(page, "website")
  await waitOpen(page, id, false)
  const recorded = await log(page)
  const closed = recorded.toggles.find((t) => t.state === "closed")
  if (!closed) throw new Error("no card reported closing")
  const away = sinceMove(recorded, closed)
  if (away < CLOSE_DELAY - SLACK) throw new Error(`the card closed ${away} ms after leaving`)
  return `closed ${Math.round(away)} ms after the pointer left`
}

async function oneAtATime(page: Page): Promise<string> {
  await record(page)
  await centre(page)
  await hoverOpen(page, "app")
  // The middle row's card can flip above its name. Move to the row on the uncovered side.
  const app = parts(page, "app")
  const card = await app.card.boundingBox()
  const trigger = await app.trigger.boundingBox()
  if (!card || !trigger) throw new Error("the open app card or its trigger has no box")
  const next = card.y < trigger.y ? "report" : "website"
  const before = (await log(page)).toggles.length
  await pointAt(page, next)
  await waitOpen(page, parts(page, next).id, true)
  await waitOpen(page, app.id, false)
  const recorded = await log(page)
  const opened = recorded.toggles.slice(before).find((t) => t.state === "open")
  if (!opened) throw new Error("the second card did not report opening")
  const wait = sinceMove(recorded, opened)
  if (wait >= OPEN_DELAY - SLACK) throw new Error(`the second card waited ${wait} ms`)
  return `the second card opened ${Math.round(wait)} ms after the move, the first closed`
}

async function touchNeverOpens(page: Page): Promise<string> {
  const browser = page.context().browser()
  if (browser === null) throw new Error("the spec's page has no browser to open a context in")
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  })
  try {
    const touch = await context.newPage()
    await touch.goto(page.url())
    await record(touch)
    await centre(touch)
    await touch.evaluate(() =>
      document.addEventListener("click", (event) => {
        document.documentElement.dataset.followed = String(!event.defaultPrevented)
        event.preventDefault()
      })
    )
    await parts(touch, "website").trigger.tap()
    await hold(OPEN_DELAY + 200)
    const opened = (await log(touch)).toggles.filter((t) => t.state === "open")
    if (opened.length > 0) throw new Error("a tap opened the card")
    const followed = await touch.evaluate(() => document.documentElement.dataset.followed)
    if (followed !== "true") throw new Error(`the tap's link was not followed (${followed})`)
    // A tap sends no pointermove, so this reaches the touch check a tap never does: a finger
    // sliding over the name with no button held.
    await parts(touch, "website").trigger.dispatchEvent("pointermove", {
      pointerType: "touch",
      buttons: 0,
      bubbles: true,
    })
    await hold(OPEN_DELAY + 200)
    const moved = (await log(touch)).toggles.filter((t) => t.state === "open")
    if (moved.length > 0) throw new Error("a touch movement opened the card")
    return "a tap followed the link, and neither it nor a touch movement opened a card"
  } finally {
    await context.close()
  }
}

async function focusAloneOpensNothing(page: Page): Promise<string> {
  await record(page)
  await centre(page)
  await park(page)
  await tabToFirstTrigger(page)
  await staysClosed(page, parts(page, "website").id, OPEN_DELAY + 200, "Tab onto its trigger")
  return "Tab onto a name opened nothing"
}

async function iOpens(page: Page): Promise<string> {
  await record(page)
  await centre(page)
  await park(page)
  await tabToFirstTrigger(page)
  await page.keyboard.press("i")
  const { id } = parts(page, "website")
  await waitOpen(page, id, true)
  await waitFocus(page, `[data-e2e="${id}"] button`, "the card's first action")
  const shortcut = await parts(page, "website").trigger.getAttribute("aria-keyshortcuts")
  if (shortcut !== "i") throw new Error(`the trigger's aria-keyshortcuts is ${shortcut}`)
  return "i opened the card with focus on Open"
}

async function otherKeysOpenNothing(page: Page): Promise<string> {
  await record(page)
  await centre(page)
  await park(page)
  await tabToFirstTrigger(page)
  await page.keyboard.press("Control+i")
  await parts(page, "website").trigger.evaluate((el) =>
    el.dispatchEvent(
      new KeyboardEvent("keydown", { key: "i", isComposing: true, bubbles: true }),
    )
  )
  await staysClosed(page, parts(page, "website").id, 200, "Ctrl+i and i during composition")
  return "Ctrl+i and a composing i opened nothing"
}

async function escapeInDialog(page: Page): Promise<string> {
  await record(page)
  await centre(page)
  await park(page)
  await page.locator(`[data-e2e="hover-card-dialog-open"]`).click()
  const dialog = page.locator("dialog[open]")
  await dialog.waitFor()
  await tabToFirstTrigger(page, "dialog")
  await page.keyboard.press("i")
  const { id } = parts(page, "website", "dialog")
  await waitOpen(page, id, true)
  await waitFocus(page, `[data-e2e="${id}"] button`, "the card's first action")
  await page.keyboard.press("Escape")
  await waitOpen(page, id, false)
  await waitFocus(page, `[data-e2e="${id}-trigger"]`, "the trigger")
  await hold(100)
  if (!await dialog.isVisible()) throw new Error("Escape in the card closed the dialog too")
  await page.keyboard.press("Escape")
  await dialog.waitFor({ state: "hidden" })
  return "Escape closed the card only, focus back on its name"
}

async function tabPastLastCloses(page: Page): Promise<string> {
  await record(page)
  await centre(page)
  await park(page)
  await tabToFirstTrigger(page)
  await page.keyboard.press("i")
  const { id } = parts(page, "website")
  await waitOpen(page, id, true)
  for (let i = 0; i < 3; i++) await page.keyboard.press("Tab")
  await waitOpen(page, id, false)
  await waitFocus(page, `button[aria-label="Actions for Website redesign"]`, "the row's menu")
  return "Tab past Copy link closed the card and reached the row's menu"
}

async function scrollCloses(page: Page): Promise<string> {
  await record(page)
  await centre(page)
  await hoverOpen(page, "website")
  await page.evaluate(() => scrollBy({ top: 40, behavior: "instant" }))
  await waitOpen(page, parts(page, "website").id, false)
  return "a scroll closed the open card"
}

async function flipsUp(page: Page): Promise<string> {
  await record(page)
  await parts(page, "report").trigger.evaluate((el) =>
    el.scrollIntoView({ block: "end", behavior: "instant" })
  )
  await page.evaluate(() =>
    new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  )
  const box = await pointAt(page, "report")
  await waitOpen(page, parts(page, "report").id, true)
  const card = await parts(page, "report").card.boundingBox()
  if (!card) throw new Error("the open card has no box")
  if (card.y + card.height > box.y + 1) {
    throw new Error(`the card ends at ${card.y + card.height}, below the trigger's top ${box.y}`)
  }
  return "with no room below, the card opened above its name"
}

async function escapesScroller(page: Page): Promise<string> {
  await record(page)
  await centre(page)
  // Narrow the table's scroller so the card, start-aligned with the name, runs past its edge.
  await parts(page, "website").trigger.evaluate((el) => {
    const scroller = el.closest(".overflow-x-auto") as HTMLElement | null
    if (!scroller) throw new Error("the demo table has no sideways scroller")
    scroller.style.width = "140px"
  })
  await page.evaluate(() =>
    new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  )
  await hoverOpen(page, "website")
  const { id, card } = parts(page, "website")
  const box = await card.boundingBox()
  const width = page.viewportSize()?.width ?? 0
  if (!box || box.x < 0 || box.x + box.width > width) {
    throw new Error(`card at ${JSON.stringify(box)} in a ${width} px viewport`)
  }
  // The panel's far corner is drawn, not clipped by the 140 px scroller.
  const hit = await page.evaluate(
    ([selector, x, y]) =>
      document.querySelector(selector as string)?.contains(
        document.elementFromPoint(x as number, y as number),
      ) === true,
    [`[data-e2e="${id}"]`, box.x + box.width - 12, box.y + box.height - 16] as const,
  )
  if (!hit) throw new Error("the card's far corner is hidden by the table's scroller")
  return `the card shows whole, ${Math.round(box.width)} px wide, past a 140 px scroller`
}

/** One axe spec per palette: the card opened from the keyboard, the page around it hidden. */
function axeSpecs(): Spec[] {
  return (["light", "dark"] as const).map((colorScheme) => ({
    name: `HoverCard: the open card has no axe violation in the ${colorScheme} palette`,
    pageId: "ui",
    colorScheme,
    run: async (page: Page) => {
      await record(page)
      await centre(page)
      await park(page)
      const demo = await axeCleanIn(page, "#demo-HoverCard")
      await tabToFirstTrigger(page)
      await page.keyboard.press("i")
      const { id } = parts(page, "website")
      await waitOpen(page, id, true)
      // axe knows nothing of the top layer (see help-popover.spec.ts): hide the page, keep the
      // card as drawn.
      await page.addStyleTag({
        content: `body * { visibility: hidden !important; } ` +
          `[data-e2e="${id}"], [data-e2e="${id}"] * { visibility: visible !important; }`,
      })
      const card = await axeCleanIn(page, `[data-e2e="${id}"]`)
      return `card ${card}, demo ${demo}`
    },
  }))
}

/** A spec on the guide's UI page, in the light palette. */
const spec = (name: string, run: (page: Page) => Promise<string>): Spec => ({
  name: `HoverCard: ${name}`,
  pageId: "ui",
  run,
})

export const specs: readonly Spec[] = [
  spec("a mouse resting 400 ms on a name opens its card, not before", restOpens),
  spec("a mouse sweeping across names opens no card", sweepOpensNothing),
  spec(
    "the pointer crosses the bridge from the name to the card and it stays open",
    bridgeKeepsOpen,
  ),
  spec("leaving the name and the card closes it 300 ms later", leavingCloses),
  spec("with one card open, another name opens its card at once and the first closes", oneAtATime),
  spec("a touch tap follows the link and opens no card", touchNeverOpens),
  spec("Tab onto a name opens nothing", focusAloneOpensNothing),
  spec("i on a focused name opens the card with focus on its first action", iOpens),
  spec("Ctrl+i and i during IME composition open nothing", otherKeysOpenNothing),
  spec(
    "Escape in a card inside a Modal closes the card only and refocuses the name",
    escapeInDialog,
  ),
  spec(
    "Tab past the last action closes the card and moves on to the row's menu",
    tabPastLastCloses,
  ),
  spec("a scroll closes the open card", scrollCloses),
  spec("with little room below the name, the card opens above it", flipsUp),
  spec("a card in a narrow sideways-scrolling table shows whole", escapesScroller),
  ...axeSpecs(),
]
