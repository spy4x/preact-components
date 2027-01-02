/** Playwright specs for `system/` components, on the guide's system page. */
import { AxeBuilder } from "@axe-core/playwright"
import type { Locator, Page } from "playwright-core"
import { expectFitsInLanguages, expectNotCovered } from "@spy4x/preact-playwright"
import { hold } from "../checks/harness.ts"
import { axeCleanIn } from "./axe-clean.ts"
import type { Spec } from "./runner.ts"
import { scrollRegionSpec } from "./scroll-region.ts"
import {
  contrast,
  expectClosesWhenFocusLeaves,
  holdTimer,
  paintedRgb,
  showArabic,
} from "./ui/shared.ts"

/** The `InstallPrompt` card, and the words its cases show when an action failed. */
const INSTALL_DEMO = "#demo-InstallPrompt"
const INSTALL_FAILED = "That didn't work. Try again."
const INSTALL_GONE =
  "The install didn't open. You can install the app later from your browser's menu."

/** What an install card shows: its status line, its buttons, and where focus is. */
const readInstallCard = (card: Locator) =>
  card.evaluate((element) => ({
    status: element.querySelector('[role="status"]')?.textContent,
    buttons: [...element.querySelectorAll("button")].map((button) => button.textContent).join("|"),
    focus: document.activeElement?.textContent?.trim(),
    inCard: element.contains(document.activeElement),
  }))

/**
 * Fires the prompt case's event whose dialog fails to open, presses Install with Enter and waits
 * for the card to say the offer has ended. Returns the card.
 */
async function failInstallDialog(page: Page): Promise<Locator> {
  const part = page.locator(`${INSTALL_DEMO} [data-e2e="install-prompt"]`)
  await part.locator('[data-e2e="install-offer-broken"]').click()
  const card = part.getByRole("region", { name: "Install this app in your browser" })
  await card.getByRole("button", { name: "Install" }).press("Enter")
  await card.locator(".text-danger", { hasText: INSTALL_GONE }).waitFor()
  await part.locator('[data-e2e="install-mode"]', { hasText: "mode: unavailable" }).waitFor()
  return card
}

/** The `ConflictChooser` card, its inline chooser, and the words a failed choice shows. */
const CONFLICT_DEMO = "#demo-ConflictChooser"
const CONFLICT_INLINE = `${CONFLICT_DEMO} [data-e2e="conflict-inline"] > section`
const CONFLICT_FAILED = "Couldn't save your choice. Try again."

/** The button labelled `label` in conflict `id` of `chooser`. */
const conflictButton = (chooser: Locator, id: string, label: string) =>
  chooser.locator(`[data-conflict-id="${id}"]`).getByRole("button", { name: label, exact: true })

/** The focused conflict button as `<item id>:<label>`, or the focused element's tag name. */
function focusedConflictButton(page: Page): Promise<string> {
  return page.evaluate(() => {
    const active = document.activeElement
    const item = active?.closest("[data-conflict-id]")
    return item
      ? `${item.getAttribute("data-conflict-id")}:${active?.textContent?.trim()}`
      : active?.tagName ?? ""
  })
}

/** The `SyncStatus` card. */
const SYNC_DEMO = "#demo-SyncStatus"

/** The mounted `SyncStatus`'s Retry button. */
const syncRetry = (page: Page) =>
  page.locator(`${SYNC_DEMO} [data-e2e="sync-mount"] > [data-sync-state] > button`)

/** Waits for the mounted `SyncStatus` to show one state. */
const syncStateIs = (page: Page, state: string) =>
  page.locator(`${SYNC_DEMO} [data-e2e="sync-mount"] > [data-sync-state="${state}"]`).waitFor()

/**
 * Fails unless each of `count` buttons is at least 44 px tall at a 390 px phone width and at least
 * 36 px tall at 1280 px, the sizes `TOUCH_TARGET` gives. Returns the heights it measured.
 */
async function touchTargets(page: Page, buttons: Locator, count: number): Promise<string> {
  const seen: string[] = []
  for (const [width, least] of [[390, 44], [1280, 36]]) {
    await page.setViewportSize({ width, height: 844 })
    await buttons.nth(count - 1).waitFor()
    const heights = await buttons.evaluateAll((all) =>
      all.map((button) => button.getBoundingClientRect().height)
    )
    if (heights.length !== count || heights.some((height) => height < least)) {
      throw new Error(`at ${width} px the buttons are ${heights.join(", ")} px tall; want ${least}`)
    }
    seen.push(`${width} px: ${heights.join(", ")}`)
  }
  return seen.join("; ")
}

/** The `SavedCopyNotice` card and the live region of the notice mounted in it. */
const SAVED_COPY = "#demo-SavedCopyNotice"
const SAVED_COPY_REGION = `${SAVED_COPY} [role="status"][data-e2e="saved-copy-notice"]`

/**
 * How many times the text inside the region changed since the last call, counting from the first.
 *
 * A screen reader announces a polite region when its text changes, so a change is an announcement
 * and no change is silence. The first call starts the count; attributes are not counted.
 *
 * @param region The live region.
 * @returns The changes seen since the call before this one.
 */
function textChanges(region: Locator): Promise<number> {
  return region.evaluate((element) => {
    const watched = element as HTMLElement & { textChanges?: number }
    if (watched.textChanges === undefined) {
      watched.textChanges = 0
      new MutationObserver((records) => {
        watched.textChanges = (watched.textChanges ?? 0) + records.length
      }).observe(element, { childList: true, characterData: true, subtree: true })
    }
    const seen = watched.textChanges
    watched.textChanges = 0
    return seen
  })
}

/** The `RailShell` card, and one element in it by its `data-e2e`. */
const RAIL = "#demo-RailShell"
const rail = (page: Page, e2e: string) => page.locator(`${RAIL} [data-e2e="${e2e}"]`)

/** The tooltip `Rail` draws beside `entry`, inside the entry's cell. */
const tipOf = (entry: Locator) => entry.locator(`xpath=../*[@data-e2e="rail-shell-tooltip"]`)

/**
 * Hover `trigger` and measure, inside the page, how long `tip` took to show after the pointer
 * entered. Both times come from the page's own clock, so a slow round trip between Playwright and
 * the browser on a loaded host cannot make the delay look shorter than it was.
 *
 * @returns Milliseconds from the pointer entering to the tooltip first showing, or `null` when it
 *   had not shown 10 seconds after the hover. The delay is timed in the page, so a long wait on a
 *   loaded host cannot make it look shorter.
 */
async function firstHoverDelay(page: Page, trigger: Locator, tip: Locator): Promise<number | null> {
  await tip.evaluate((element, target) => {
    const state = { enteredAt: -1, shownAt: -1 }
    ;(globalThis as Record<string, unknown>).__e2eHover = state
    target.addEventListener("pointerenter", () => {
      if (state.enteredAt < 0) state.enteredAt = performance.now()
    }, { once: true })
    const watch = () => {
      const shown = getComputedStyle(element).visibility === "visible" &&
        element.checkVisibility()
      if (shown && state.enteredAt >= 0) state.shownAt = performance.now()
      else requestAnimationFrame(watch)
    }
    requestAnimationFrame(watch)
  }, await trigger.elementHandle())
  await trigger.hover()
  await page.waitForFunction(
    () => ((globalThis as Record<string, unknown>).__e2eHover as { shownAt: number }).shownAt >= 0,
    undefined,
    { timeout: 10_000 },
  ).catch(() => undefined)
  return await page.evaluate(() => {
    const state = (globalThis as Record<string, unknown>).__e2eHover as {
      enteredAt: number
      shownAt: number
    }
    return state.shownAt < 0 ? null : state.shownAt - state.enteredAt
  })
}

/** Throw unless `locator` is drawn, or unless it is not, naming it by `what`. */
async function expectVisible(locator: Locator, visible: boolean, what: string): Promise<void> {
  if (await locator.isVisible() !== visible) {
    throw new Error(`${what} is ${visible ? "not drawn" : "drawn"}`)
  }
}

/** The `Rail` and `AppShell` cards, and one element in either by its `data-e2e`. */
const RAIL_CARD = "#demo-Rail"
const APP = "#demo-AppShell"
const inCard = (page: Page, card: string, e2e: string) =>
  page.locator(`${card} [data-e2e="${e2e}"]`)

/**
 * Make a card's demo frame the whole page, as an app draws its shell: the body's only child, with
 * the frame's own height, scroll box and scroll padding taken off, so the window scrolls the shell
 * and axe sees one `<main>` at the top level.
 */
async function demoFrameAlone(page: Page, card: string): Promise<Locator> {
  await page.locator(`${card} [data-e2e$="-demo"]`).first().evaluate((frame: HTMLElement) => {
    frame.className = ""
    frame.id = "e2e-demo-frame"
    document.body.replaceChildren(frame)
  })
  return page.locator("body > #e2e-demo-frame")
}

/**
 * Switch the `AppShell` card to its admin panel with the connection reconnecting, so the column
 * holds every cell it can draw: the connection, the bell and the tagged account.
 */
async function appShellAdmin(page: Page): Promise<void> {
  await inCard(page, APP, "app-shell-demo-admin").check()
  await inCard(page, APP, "app-shell-demo-connection").selectOption("reconnecting")
  await inCard(page, APP, "app-shell-connection").waitFor({ state: "attached" })
}

/** A name longer than any account menu is wide. */
const LONG_NAME = "Maximiliana Konstantinopolskaya-Vandenberghe of Northumberland"

/** The `AppShell` demo's e-mail, too long for the menu's or the phone sheet's header. */
const LONG_EMAIL = "uma.lee.konstantinopoulou@accounts.northwindtraders.example.com"

/** What {@link measureAccountMenu} reads off the open menu, in CSS pixels. */
interface AccountMenuWidths {
  panel: number
  name: number
  /** Whether the name is cut off, and so drawn as wide as the row lets it. */
  truncated: boolean
  /** Whether the panel lies inside the window, and the key hint, if any, inside the panel. */
  contained: boolean
  hint: boolean
}

async function openAccountMenu(page: Page): Promise<Locator> {
  const trigger = inCard(page, APP, "account-menu-button")
  await trigger.scrollIntoViewIfNeeded()
  await trigger.click()
  const header = inCard(page, APP, "account-menu-header")
  await header.waitFor({ state: "visible" })
  return header
}

/** Measure the given name without the admin badge so only the key hint competes for space. */
async function measureAccountMenu(header: Locator, name = LONG_NAME): Promise<AccountMenuWidths> {
  return await header.evaluate((row, name) => {
    const panel = row.closest(`[role="menu"]`)
    const label = row.querySelector<HTMLElement>("span.truncate")
    if (panel === null || label === null) throw new Error("the account header is not drawn")
    label.textContent = name
    const badge = label.nextElementSibling as HTMLElement | null
    if (badge !== null) badge.style.display = "none"
    const box = panel.getBoundingClientRect()
    const hint = row.querySelector("[data-hotkey-hint]")?.getBoundingClientRect()
    const inside = (left: number, right: number, start: number, end: number) =>
      left >= start && right <= end
    return {
      panel: box.width,
      name: label.getBoundingClientRect().width,
      truncated: label.scrollWidth > label.clientWidth,
      contained: inside(box.left, box.right, 0, innerWidth) &&
        (hint === undefined || inside(hint.left, hint.right, box.left, box.right)),
      hint: hint !== undefined,
    }
  }, name)
}

/** Close the open account menu with Escape and wait for focus back on the account button. */
async function closeAccountMenu(page: Page): Promise<void> {
  await page.keyboard.press("Escape")
  await inCard(page, APP, "account-menu-header").waitFor({ state: "hidden" })
  await inCard(page, APP, "account-menu-button").and(page.locator(":focus")).waitFor()
}

/** The four frames {@link frameAxeSpecs} measures: a card, and how its demo is set before. */
const AXE_FRAMES = [
  { card: RAIL_CARD, label: "Rail labels" },
  { card: RAIL_CARD, label: "Rail icons", icons: true },
  { card: APP, label: "AppShell product" },
  { card: APP, label: "AppShell admin, reconnecting", admin: true },
] as const

/**
 * One spec per frame of {@link AXE_FRAMES} in `colorScheme`: the card's demo made the whole page,
 * then axe over it at 390 and 1440 px. Both widths are measured before the check fails, so a
 * failure names each width it holds in.
 *
 * Each spec measures one frame on the page the runner loaded and never reloads it, because eight
 * loads of the guide page in one spec overran its 60 seconds on a loaded CI agent (#1050).
 */
function frameAxeSpecs(colorScheme: "light" | "dark"): Spec[] {
  return AXE_FRAMES.map((frame) => ({
    name: `${frame.label} as the page frame passes axe at 390 and 1440 px in ${colorScheme}, ` +
      "colour contrast and landmarks included",
    pageId: "system",
    colorScheme,
    run: async (page: Page) => {
      if ("icons" in frame) await inCard(page, frame.card, "rail-demo-variant-icons").check()
      if ("admin" in frame) await appShellAdmin(page)
      await demoFrameAlone(page, frame.card)
      const results: string[] = []
      const failures: string[] = []
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 900 })
        try {
          results.push(`${width} px: ${await expectPageAxeClean(page)}`)
        } catch (error) {
          failures.push(`${width} px: ${error instanceof Error ? error.message : error}`)
        }
      }
      if (failures.length > 0) throw new Error(failures.join(" | "))
      return results.join("; ")
    },
  }))
}

/** The `useRouteAnnouncer` demo's page region, its heading, and the tab title it sets. */
const ROUTE_PAGE = `[data-e2e="route-demo-page"]`
const ROUTE_HEADING = `${ROUTE_PAGE} h1`

/**
 * Click `item` (with `modifiers`, if any) and report whether the page had cancelled the browser's
 * own navigation by the time the click reached the item's last listener. The listener added here
 * runs after the component's own, records `defaultPrevented`, then cancels the click itself, so a
 * modifier click opens no tab and a link left to the browser does not move the guide page.
 */
async function clickCancelled(item: Locator, modifiers: ("Control" | "Meta")[] = []) {
  // Kept on `window`, since choosing an item closes the menu and hides the item before it is read.
  type Watched = typeof globalThis & { e2eClickCancelled?: boolean }
  await item.evaluate((element) => {
    delete (globalThis as Watched).e2eClickCancelled
    element.addEventListener("click", (event) => {
      ;(globalThis as Watched).e2eClickCancelled = event.defaultPrevented
      event.preventDefault()
    }, { once: true })
  })
  await item.click({ modifiers })
  const cancelled = await item.page().evaluate(() => (globalThis as Watched).e2eClickCancelled)
  if (cancelled === undefined) throw new Error("the click never reached the item")
  return cancelled
}

/**
 * Make the `RailShell` card's frame the whole page: the body's only child, full width, and return
 * its locator. The guide draws the card inside its own `<main>` and a padded card, where every node
 * is in a landmark and the bar is narrower than the window; an app draws the shell as the page
 * itself, which is what the checks that call this need to see.
 */
async function railFrameAlone(page: Page): Promise<Locator> {
  await rail(page, "rail-shell-column").evaluate((column) => {
    const frame = column.parentElement
    if (!frame) throw new Error("the column has no frame around it")
    frame.id = "e2e-rail-frame"
    document.body.replaceChildren(frame)
  })
  return page.locator("body > #e2e-rail-frame")
}

/**
 * Widen the window by its scrollbar, which takes its width off the page where a phone's overlay
 * scrollbar does not, so the page itself is `width` px wide, and fail when it is not.
 */
async function pageOfWidth(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 844 })
  const scrollbar = await page.evaluate(() => innerWidth - document.documentElement.clientWidth)
  await page.setViewportSize({ width: width + scrollbar, height: 844 })
  const pageWidth = await page.evaluate(() => document.documentElement.clientWidth)
  if (pageWidth !== width) throw new Error(`the page is ${pageWidth} px, not ${width}`)
}

/**
 * Measure a 320 px tab bar whose first tab holds a 200-letter label, and fail unless the first tab
 * takes at most 2/5 of the bar, every other target keeps 44 px, the page does not scroll sideways
 * and the last tab's badge, too wide for its narrow tab, moves just inside its slot: its ring ends
 * at most 2.5 px before the slot's end, so it covers no more of its icon than it must.
 */
async function lastTabBeside200Letters(page: Page): Promise<string> {
  const sizes = await page.evaluate(() => {
    const list = document.querySelector(`[data-e2e="rail-shell-tabbar"] ul`)
    const slot = list?.lastElementChild
    const badge = slot?.querySelector(`[data-e2e="rail-shell-counter"]`)
    if (!list || !slot || !badge) throw new Error("the tab bar has no list, last slot or badge")
    return {
      bar: list.clientWidth,
      slots: [...list.children].map((slot) => slot.getBoundingClientRect().width),
      targets: [...list.querySelectorAll(":scope > li > :is(a, button)")]
        .map((target) => target.getBoundingClientRect().width),
      // The badge's 2 px ring counts: it is drawn, though it adds nothing to `scrollWidth`.
      badgePast: badge.getBoundingClientRect().right + 2 - slot.getBoundingClientRect().right,
      badge: `a ${badge.getBoundingClientRect().width} px "${badge.textContent}" badge`,
      scroll: document.documentElement.scrollWidth,
    }
  })
  const report = `tabs ${sizes.slots.map(Math.round).join(", ")} of a ${sizes.bar} px bar, ` +
    `targets ${sizes.targets.map((width) => width.toFixed(1)).join(", ")}, ` +
    `${sizes.badge} ${sizes.badgePast} px past its slot, page ${sizes.scroll} px wide`
  if (
    sizes.slots[0] > sizes.bar * 2 / 5 + 0.5 || sizes.targets.slice(1).some((w) => w < 44) ||
    sizes.badgePast > 0.5 || sizes.badgePast < -2.5 || sizes.scroll > 320
  ) throw new Error(report)
  return report
}

/** A palette of the rail checks: ink is the opt-in dark palette, `data-theme="ink"` with `.dark`. */
type RailPalette = "light" | "dark" | "ink"

/**
 * Draw the page in `palette` the way an app that toggles the class itself does: `.dark` on the
 * root (and `data-theme="ink"` for ink), with the root's `color-scheme` left light. The browser
 * then draws its own focus ring near-black, as it does in an app whose person chose Dark while
 * the system is light, so a ring that relies on the browser's colour shows here.
 */
async function drawRailPalette(page: Page, palette: RailPalette): Promise<void> {
  await page.evaluate((palette) => {
    const root = document.documentElement
    root.classList.toggle("dark", palette !== "light")
    if (palette === "ink") root.setAttribute("data-theme", "ink")
    else root.removeAttribute("data-theme")
    root.style.colorScheme = "light"
  }, palette)
}

/**
 * The contrast of each `[element, property, pseudo]` colour against the background of `against`,
 * composited the way the eye sees it: each colour over the one under it. Rounded to two decimals.
 */
async function contrastsAgainst(
  against: Locator,
  colours: Record<string, [selector: string, property: string, pseudo?: string]>,
): Promise<Record<string, number>> {
  const { backdrop, drawn } = await against.evaluate((base, colours) => {
    /**
     * The colour `property` names. `focus-ring` is the ring a focused control draws: its outline
     * when it draws one, else the outermost layer of its box-shadow ring, the one the rail meets.
     */
    const colourOf = (style: CSSStyleDeclaration, property: string, name: string): string => {
      if (property !== "focus-ring") return style.getPropertyValue(property)
      if (style.outlineStyle !== "none") return style.outlineColor
      const layers = style.boxShadow.split(/,(?![^(]*\))/).map((layer) => {
        const colour = layer.match(/^\s*((?:rgb|oklch|oklab|lab|color)a?\([^)]*\)|#\w+)/)?.[1]
        const lengths = layer.replace(colour ?? "", "").trim().split(/\s+/).map(parseFloat)
        return { colour, spread: lengths[3] ?? 0 }
      }).filter((layer) => layer.colour && layer.spread > 0)
      if (layers.length === 0) throw new Error(`${name}: the focused control draws no ring`)
      return layers.sort((a, b) => b.spread - a.spread)[0].colour as string
    }
    const drawn: Record<string, string> = {}
    for (const [name, [selector, property, pseudo]] of Object.entries(colours)) {
      const element = selector === ":focus" ? document.activeElement : base.querySelector(selector)
      if (!element) throw new Error(`${name}: nothing matches ${selector}`)
      const style = getComputedStyle(element, pseudo)
      if (pseudo && style.content === "none") throw new Error(`${name}: ${pseudo} is not drawn`)
      drawn[name] = colourOf(style, property, name)
    }
    return { backdrop: getComputedStyle(base).backgroundColor, drawn }
  }, colours)
  const page = against.page()
  // The backdrop counts as opaque, and each colour is painted over it.
  const [[r, g, b]] = await paintedRgb(page, [[backdrop]])
  const ground = `rgb(${r} ${g} ${b})`
  const painted = await paintedRgb(page, Object.values(drawn).map((colour) => [ground, colour]))
  return Object.fromEntries(
    Object.keys(drawn).map((name, index) => [
      name,
      Math.round(contrast(painted[index], [r, g, b, 255]) * 100) / 100,
    ]),
  )
}

/** Throw unless every measured contrast is `minimum` or more, naming the ones that are not. */
function expectContrast(measured: Record<string, number>, minimum: number, where: string): void {
  const low = Object.entries(measured).filter(([, value]) => value < minimum)
  if (low.length > 0) {
    throw new Error(
      `${where}: ${low.map(([name, value]) => `${name} ${value}:1`).join(", ")} below ${minimum}:1`,
    )
  }
}

/**
 * Run axe over the whole page and throw on any violation, or when the page-level `region` rule
 * (content outside every landmark) or colour contrast was not measured. `region` runs only over a
 * whole page, never over an `include`d part, so {@link axeCleanIn} cannot catch it.
 */
async function expectPageAxeClean(page: Page): Promise<string> {
  // The page's own heading is the caller's content, and the demo's page has none of level one.
  const skipped = ["page-has-heading-one"]
  // Direct, not `axeCleanIn`: that scans an `include`d part, where `region` never runs.
  const { violations, passes, incomplete } = await new AxeBuilder({ page })
    .disableRules(skipped).analyze()
  if (violations.length > 0) {
    throw new Error(
      violations.map((rule) =>
        `${rule.id}: ${rule.help} (${rule.nodes.map((node) => node.target.join(" ")).join(", ")})`
      ).join("; "),
    )
  }
  const unsure = incomplete.find((rule) => rule.id === "color-contrast")
  if (unsure) {
    throw new Error(
      `axe could not decide colour contrast on ` +
        unsure.nodes.map((node) => node.target.join(" ")).join(", "),
    )
  }
  for (const rule of ["region", "color-contrast"]) {
    if (!passes.some((passed) => passed.id === rule)) throw new Error(`axe did not run ${rule}`)
  }
  return `${passes.length} axe rules passed`
}

/** Press one of the route demo's controls. */
const routeControl = (page: Page, name: string) => page.locator(`[data-e2e="route-demo-${name}"]`)

/** Start a list of every element that takes focus from now on: `heading`, `page`, or its hook. */
function recordFocus(page: Page): Promise<void> {
  return page.evaluate((region) => {
    const scope = globalThis as { focusLog?: string[] }
    const log: string[] = scope.focusLog = []
    document.addEventListener("focusin", (event) => {
      const target = event.target as HTMLElement
      log.push(
        target.matches(`${region} h1`)
          ? "heading"
          : target.matches(region)
          ? "page"
          : target.getAttribute("data-e2e") ?? target.tagName,
      )
    })
  }, ROUTE_PAGE)
}

/** Wait for the tab title, which the hook writes just before it decides on focus. */
async function routeShown(page: Page, title: string): Promise<string[]> {
  await page.waitForFunction((wanted) => document.title === wanted, title)
  return page.evaluate(() => (globalThis as { focusLog?: string[] }).focusLog ?? [])
}

/** The `UnsentChangesDialog` card, one element in it, and the open dialog by its `data-e2e`. */
const UNSENT = `[data-e2e="unsent-demo"]`
const unsentDemo = (page: Page, e2e: string) => page.locator(`${UNSENT} [data-e2e="${e2e}"]`)
const unsentDialog = (page: Page, e2e = "unsent-dialog") =>
  page.locator(
    `dialog[data-e2e="unsent-dialog"]${e2e === "unsent-dialog" ? "" : ` [data-e2e="${e2e}"]`}`,
  )

/**
 * Submit the AuthForm round-trip demo with a `late` login from its submit button and wait until
 * `busy` has ended and focus is back on that button, before the error comes. Throws when the error
 * is already there, since then the late hand-off was never exercised.
 */
async function lateAnswer(page: Page, value: string) {
  const demo = page.locator(`[data-e2e="auth-form-round-trip"]`)
  const login = demo.locator(`[data-e2e="auth-form-login"]`)
  const submit = demo.locator(`[data-e2e="auth-form-submit"]`)
  const message = demo.locator(`[data-e2e="auth-form-error"]`)
  await login.scrollIntoViewIfNeeded()
  await login.fill(value)
  await demo.locator(`[data-e2e="auth-form-password"]`).fill("hunter2")
  await submit.focus()
  await page.keyboard.press("Enter")
  await submit.and(page.locator(":disabled")).waitFor()
  await submit.and(page.locator(":enabled:focus")).waitFor()
  if (await message.count() !== 0) throw new Error(`the error came with busy ending (${value})`)
  return { login, message }
}

/** Open the card's dialog from its Sign out button, with or without a change that needs a choice. */
async function openUnsentDialog(page: Page, withConflict = false): Promise<Locator> {
  const trigger = unsentDemo(page, "unsent-demo-sign-out")
  await trigger.scrollIntoViewIfNeeded()
  if (withConflict) await unsentDemo(page, "unsent-demo-conflict").click()
  await trigger.click()
  await unsentDialog(page).waitFor()
  return trigger
}

/** Throw unless the element with `data-e2e="<e2e>"` inside the open dialog has focus. */
async function expectUnsentFocus(page: Page, e2e: string): Promise<void> {
  const focused = await page.evaluate(() => document.activeElement?.getAttribute("data-e2e"))
  if (focused !== e2e) throw new Error(`focus is on ${focused ?? "nothing named"}, not ${e2e}`)
}

/**
 * Record every distinct text the dialog's live region shows from now on, in order, so a spec can
 * read back what a screen reader was told.
 */
function recordUnsentStatus(page: Page): Promise<void> {
  return unsentDialog(page, "unsent-status").evaluate((element) => {
    const seen: string[] = []
    ;(globalThis as typeof globalThis & { unsentSeen?: string[] }).unsentSeen = seen
    new MutationObserver(() => {
      const text = element.textContent ?? ""
      if (text !== seen.at(-1)) seen.push(text)
    }).observe(element, { childList: true, characterData: true, subtree: true })
  })
}

/**
 * Each of the `Shell` card's two sign-out form items as `"<role> <tabindex>"`, sign out first.
 *
 * @param page A page on the system guide.
 */
function shellFormItems(page: Page): Promise<string> {
  return page.locator(`#demo-Shell [data-e2e="shell-demo"]`).evaluate((shell) =>
    [`signout`, `signout-everywhere`].map((hook) => {
      const item = shell.querySelector(`[data-e2e="${hook}"]`)
      return `${item?.getAttribute("role")} ${item?.getAttribute("tabindex")}`
    }).join(", ")
  )
}

/** The card's second header: a `LanguagePicker` menu, then a button, then the links' menu. */
const LANGUAGE_HEADER = `#demo-SiteHeader [data-e2e="site-header-language-demo"]`

/**
 * Reuses the runner's hydrated page when `javaScriptEnabled` is true, or opens the system page in
 * a separate context with JavaScript off, at a phone's width, laid out in `dir`, and scrolls the
 * language header into view. The caller awaits `close` in `finally`.
 */
async function openLanguageHeader(
  page: Page,
  javaScriptEnabled: boolean,
  dir: "ltr" | "rtl",
  operation: (name: string) => void,
) {
  const mode = javaScriptEnabled ? "with JavaScript" : "without JavaScript"
  let tab = page
  let close = () => Promise.resolve()
  if (javaScriptEnabled) {
    operation(`setting phone viewport ${mode}`)
    await tab.setViewportSize({ width: 390, height: 844 })
  } else {
    const browser = page.context().browser()
    if (browser === null) throw new Error("the spec's page has no browser to open a context in")
    operation(`opening context ${mode}`)
    const context = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 390, height: 844 },
    })
    close = () => context.close()
    try {
      tab = await context.newPage()
      operation(`loading system page ${mode}`)
      await tab.goto(page.url())
    } catch (error) {
      await context.close()
      throw error
    }
  }
  try {
    operation(`setting ${dir} direction ${mode}`)
    await tab.evaluate((value) => document.documentElement.dir = value, dir)
    const header = tab.locator(LANGUAGE_HEADER)
    operation(`scrolling language header into view ${mode}`)
    await header.scrollIntoViewIfNeeded()
    return {
      close,
      tab,
      header,
      globe: header.locator(`[data-e2e="language-menu"]`),
      // The panel follows the trigger in both forms: the `<summary>` and the hydrated button.
      languages: header.locator(`[data-e2e="language-menu"] + div`),
      menuButton: header.locator(`[data-e2e="site-header-menu-button"]`),
      links: header.locator(`[data-e2e="site-header-panel"]`),
    }
  } catch (error) {
    await close()
    throw error
  }
}

/** The `MailedCodeStep` demo, opened: "Email me a code" pressed and the code field focused. */
async function openMailedCodeStep(page: Page) {
  const demo = page.locator(`[data-e2e="mailed-code-step-demo"]`)
  await demo.getByRole("button", { name: "Email me a code", exact: true }).click()
  const field = demo.locator(`[data-e2e="mailed-code-step-code"]`)
  await field.and(page.locator(":focus")).waitFor()
  const received = demo.locator(`[data-e2e="mailed-code-step-demo-received"]`)
  return { demo, field, received }
}

/**
 * Pastes `text` into `field` over its selection, as the browser does: the selected text replaced
 * and an `input` event whose `inputType` is `insertFromPaste`. Playwright has no paste of its own
 * that does not depend on the system clipboard, and this is the event the step reads.
 */
function paste(field: Locator, text: string): Promise<void> {
  return field.evaluate((element: HTMLInputElement, value: string) => {
    element.setRangeText(value, element.selectionStart ?? 0, element.selectionEnd ?? 0, "end")
    element.dispatchEvent(
      new InputEvent("input", { inputType: "insertFromPaste", data: value, bubbles: true }),
    )
  }, text)
}

/**
 * Puts `text` in `field` at once, as an autofill does: the value replaced, then an `input` event.
 * By default it is an `InputEvent` whose `inputType` is `insertReplacementText`, a picked
 * suggestion; with `plain`, a bare `Event` with no `inputType`, as some browsers send an autofill.
 */
function autofill(field: Locator, text: string, plain = false): Promise<void> {
  return field.evaluate((element: HTMLInputElement, [value, plain]: [string, boolean]) => {
    element.value = value
    element.dispatchEvent(
      plain ? new Event("input", { bubbles: true }) : new InputEvent("input", {
        inputType: "insertReplacementText",
        data: value,
        bubbles: true,
      }),
    )
  }, [text, plain] as [string, boolean])
}

/** True when `field` has focus and its whole value is selected. */
function focusedAndSelected(field: Locator): Promise<boolean> {
  return field.evaluate((element: HTMLInputElement) =>
    document.activeElement === element && element.value.length > 0 &&
    element.selectionStart === 0 && element.selectionEnd === element.value.length
  )
}

/** One month arrow as drawn: its tag, its size, and the edges its header row must keep apart. */
interface ArrowBox {
  kind: string
  width: number
  height: number
  left: number
  right: number
  headingRight: number
  cardRight: number
}

/**
 * Measures every month arrow of the guide's Calendar card: the link, button and inert ones of all
 * its demos. Throws when the card draws fewer than eight, so a renamed header cannot pass empty.
 */
async function calendarArrowBoxes(page: Page): Promise<ArrowBox[]> {
  const arrows = page.locator(`#demo-Calendar h3[id$="-month"] + div > *`)
  await arrows.nth(7).waitFor()
  return await arrows.evaluateAll((elements) =>
    elements.map((element) => {
      const box = element.getBoundingClientRect()
      const row = element.parentElement!.parentElement!
      return {
        kind: element.tagName.toLowerCase(),
        width: box.width,
        height: box.height,
        left: box.left,
        right: box.right,
        headingRight: row.querySelector("h3")!.getBoundingClientRect().right,
        cardRight: row.getBoundingClientRect().right,
      }
    })
  )
}

export const specs: readonly Spec[] = [
  {
    name: "AuthForm: the login starts as defaultLogin, onLoginInput reports each value typed " +
      "into the login, and typing the password reports nothing",
    pageId: "system",
    run: async (page) => {
      const demo = page.locator(`[data-e2e="auth-form-login-input-demo"]`)
      const login = demo.locator(`[data-e2e="auth-form-login"]`)
      const value = demo.locator(`[data-e2e="auth-form-login-input-value"]`)
      const reports = demo.locator(`[data-e2e="auth-form-login-input-reports"]`)
      await login.scrollIntoViewIfNeeded()
      if (await login.inputValue() !== "ana@example.com") {
        throw new Error(`the login starts as "${await login.inputValue()}"`)
      }
      await login.fill("")
      await login.pressSequentially("bo@x.io")
      await value.filter({ hasText: /^bo@x\.io$/ }).waitFor()
      await reports.filter({ hasText: /^8$/ }).waitFor()
      await demo.locator(`[data-e2e="auth-form-password"]`).pressSequentially("hunter2")
      await demo.locator(`[data-e2e="auth-form-password"]`).blur()
      const after = `${await value.textContent()} ${await reports.textContent()}`
      if (after !== "bo@x.io 8") throw new Error(`after typing the password: ${after}`)
    },
  },
  {
    name: "AuthForm: when busy ends after a pressed submit, focus moves to the form-level " +
      "message, or to the login a field error names",
    pageId: "system",
    run: async (page) => {
      const demo = page.locator(`[data-e2e="auth-form-round-trip"]`)
      const login = demo.locator(`[data-e2e="auth-form-login"]`)
      const submit = demo.locator(`[data-e2e="auth-form-submit"]`)
      await login.scrollIntoViewIfNeeded()
      await login.fill("ana@example.com")
      await demo.locator(`[data-e2e="auth-form-password"]`).fill("hunter2")
      await submit.focus()
      await page.keyboard.press("Enter")
      await demo.locator(`[data-e2e="auth-form-error"]`).and(page.locator(":focus")).waitFor()
      await login.fill("nobody")
      await submit.focus()
      await page.keyboard.press("Enter")
      await login.and(page.locator(":focus")).waitFor()
    },
  },
  {
    name: "AuthForm: a form mounted not busy moves no focus on its first render",
    pageId: "system",
    run: async (page) => {
      await page.locator(`[data-e2e="auth-form-interactive"] [data-e2e="auth-form"]`).waitFor()
      const focused = await page.evaluate(async () => {
        // Two frames and a task: past the point Preact runs the mount effects.
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        await new Promise((done) => setTimeout(done))
        const active = document.activeElement
        return { inForm: !!active?.closest(`[data-e2e="auth-form"]`), at: active?.outerHTML ?? "" }
      })
      const at = focused.at.slice(0, 80)
      if (focused.inForm) throw new Error(`focus is inside an AuthForm on load: ${at}`)
      return `focus on load: ${at}`
    },
  },
  {
    name: "AuthForm: when busy ends while focus is on a control outside the form, focus stays " +
      "there, even with a form-level error to show",
    pageId: "system",
    run: async (page) => {
      const demo = page.locator(`[data-e2e="auth-form-interactive"]`)
      const toggle = demo.locator(`[data-e2e="auth-form-toggle-busy"]`)
      await toggle.scrollIntoViewIfNeeded()
      await toggle.focus()
      await toggle.click()
      await toggle.filter({ hasText: "(on)" }).waitFor()
      await demo.locator(`[data-e2e="auth-form-set-form-error"]`).click()
      await demo.locator(`[data-e2e="auth-form-error"]`).waitFor()
      await toggle.focus()
      await toggle.click()
      await toggle.filter({ hasText: "(off)" }).waitFor()
      const focused = await page.evaluate(async () => {
        // Two frames and a task: past the point Preact runs the busy effect.
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        await new Promise((done) => setTimeout(done))
        return document.activeElement?.getAttribute("data-e2e") ?? document.activeElement?.tagName
      })
      // Back to the demo's starting state: busy is already off; the error goes.
      await demo.locator(`[data-e2e="auth-form-clear-error"]`).click()
      await demo.locator(`[data-e2e="auth-form-error"]`).waitFor({ state: "detached" })
      if (focused !== "auth-form-toggle-busy") {
        throw new Error(`after busy ended, focus is on ${focused}`)
      }
    },
  },
  {
    name: "AuthForm: when the error comes a render after busy ends, focus moves on from the " +
      "submit button to the form-level message, or to the login a field error names",
    pageId: "system",
    run: async (page) => {
      const { login, message } = await lateAnswer(page, "late@example.com")
      await message.and(page.locator(":focus")).waitFor()
      await lateAnswer(page, "late-nobody")
      await message.filter({ hasText: "No account with that login" }).waitFor({ state: "attached" })
      await login.and(page.locator(":focus")).waitFor()
    },
  },
  {
    name: "AuthForm: when the reader moves focus to the login after busy ends, an error that " +
      "comes a render later leaves it there",
    pageId: "system",
    run: async (page) => {
      const { login, message } = await lateAnswer(page, "late@example.com")
      await login.focus()
      if (await message.count() !== 0) throw new Error("the error came before focus moved")
      await message.waitFor()
      // Preact runs effects after the frame that painted the message; let that frame pass, then
      // hold long enough for a late focus move to land.
      await page.evaluate(() =>
        new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)))
      )
      await hold(50)
      if (!await login.evaluate((el) => el === document.activeElement)) {
        throw new Error("the late error took the focus from the login")
      }
    },
  },
  {
    name: "AuthForm: a refused sign-in with a login error prints the message once, under the " +
      "login, and puts focus on the login",
    pageId: "system",
    run: async (page) => {
      const demo = page.locator(`[data-e2e="auth-form-round-trip"]`)
      const login = demo.locator(`[data-e2e="auth-form-login"]`)
      await login.scrollIntoViewIfNeeded()
      await login.fill("nobody")
      await demo.locator(`[data-e2e="auth-form-password"]`).fill("hunter2")
      await demo.locator(`[data-e2e="auth-form-submit"]`).focus()
      await page.keyboard.press("Enter")
      await login.and(page.locator(":focus")).waitFor()
      // Playwright counts a 1×1 `sr-only` box as visible, so "printed" is judged by size here.
      const printed = await demo.getByText("No account with that login", { exact: true })
        .evaluateAll((all) =>
          all.filter((el) => {
            const box = el.getBoundingClientRect()
            return box.width > 1 && box.height > 1
          }).map((el) => el.id)
        )
      const describedBy = (await login.getAttribute("aria-describedby")) ?? ""
      if (printed.length !== 1 || !printed[0] || !describedBy.split(" ").includes(printed[0])) {
        throw new Error(
          `printed copies (ids): ${JSON.stringify(printed)}, login describedby: ${describedBy}`,
        )
      }
    },
  },
  {
    name: "AuthForm: moving between credentials and one-time-code clears fields and focuses the " +
      "first field of the new step, while switching mode keeps the login (#2449)",
    pageId: "system",
    run: async (page) => {
      const demo = page.locator(`[data-e2e="auth-form-interactive"]`)
      const login = demo.locator(`[data-e2e="auth-form-login"]`)
      const code = demo.locator(`[data-e2e="auth-form-code"]`)
      const modeSwitch = demo.locator(`[data-e2e="auth-form-mode-switch"]`)
      const toCode = demo.locator(`[data-e2e="auth-form-step-code"]`)
      const toCredentials = demo.locator(`[data-e2e="auth-form-step-credentials"]`)
      const submit = demo.locator(`[data-e2e="auth-form-submit"]`)
      const settle = () =>
        page.evaluate(async () => {
          // Two frames and a task: past the point Preact runs the step effect.
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
          await new Promise((done) => setTimeout(done))
        })
      const problems: string[] = []

      await login.scrollIntoViewIfNeeded()
      await login.fill("ana@example.com")
      await login.evaluate((el) => {
        el.dataset.stepProbe = "login"
      })
      await modeSwitch.click()
      await submit.filter({ hasText: /^Sign up$/ }).waitFor()
      await settle()
      const afterMode = await login.evaluate((el) => ({
        value: (el as HTMLInputElement).value,
        sameNode: el.dataset.stepProbe === "login",
        focused: document.activeElement === el,
      }))
      if (afterMode.value !== "ana@example.com" || !afterMode.sameNode || afterMode.focused) {
        problems.push(
          `after mode switch: value=${JSON.stringify(afterMode.value)}, ` +
            `sameNode=${afterMode.sameNode}, focused=${afterMode.focused}`,
        )
      }
      await modeSwitch.click()
      await submit.filter({ hasText: /^Sign in$/ }).waitFor()

      await toCode.click()
      await code.waitFor()
      await settle()
      const onCode = await code.evaluate((el) => ({
        value: (el as HTMLInputElement).value,
        focused: document.activeElement === el,
        sameNode: el.dataset.stepProbe === "login",
      }))
      if (onCode.value !== "") {
        problems.push(`code field started with ${JSON.stringify(onCode.value)}, expected ""`)
      }
      if (!onCode.focused) problems.push("code field did not receive focus")
      if (onCode.sameNode) problems.push("code field reused the login input node")
      await axeCleanIn(page, `[data-e2e="auth-form-interactive"]`)

      await code.fill("654321")
      await toCredentials.click()
      await login.waitFor()
      await settle()
      const onLogin = await login.evaluate((el) => ({
        value: (el as HTMLInputElement).value,
        focused: document.activeElement === el,
      }))
      if (onLogin.value !== "") {
        problems.push(`login field started with ${JSON.stringify(onLogin.value)}, expected ""`)
      }
      if (!onLogin.focused) problems.push("login field did not receive focus")

      await login.fill("")
      await login.evaluate((el) => {
        delete el.dataset.stepProbe
      })
      if (problems.length > 0) throw new Error(problems.join("; "))
    },
  },
  {
    name: "AuthForm: when busy ends in the same render as a step change, an error hand-off wins " +
      "over the new step's first field, and without an error focus moves to that field (#2490)",
    pageId: "system",
    run: async (page) => {
      const demo = page.locator(`[data-e2e="auth-form-round-trip"]`)
      const login = demo.locator(`[data-e2e="auth-form-login"]`)
      const password = demo.locator(`[data-e2e="auth-form-password"]`)
      const code = demo.locator(`[data-e2e="auth-form-code"]`)
      const submit = demo.locator(`[data-e2e="auth-form-submit"]`)
      const error = demo.locator(`[data-e2e="auth-form-error"]`)
      const settle = () =>
        page.evaluate(async () => {
          // Two frames and a task: past the point Preact runs the focus effect.
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
          await new Promise((done) => setTimeout(done))
        })
      const activeE2E = () =>
        page.evaluate(() =>
          document.activeElement?.getAttribute("data-e2e") ??
            document.activeElement?.tagName ?? "none"
        )
      const problems: string[] = []

      const toCodeStep = async () => {
        await login.scrollIntoViewIfNeeded()
        await login.fill("code")
        await password.fill("hunter2")
        await submit.focus()
        await page.keyboard.press("Enter")
        await code.waitFor()
        await submit.and(page.locator(":enabled")).waitFor()
        await error.waitFor({ state: "detached" })
        await settle()
      }

      const cases = [
        {
          label: "form-level error",
          value: "123456",
          message: "That code expired. Sign in again.",
          expected: "auth-form-error",
        },
        {
          label: "password field error",
          value: "000000",
          message: "Session expired — re-enter your password.",
          expected: "auth-form-password",
        },
        {
          label: "code field error absent on credentials",
          value: "111111",
          message: "That code expired. Sign in again.",
          expected: "auth-form-error",
        },
      ]

      for (const entry of cases) {
        await toCodeStep()
        if (entry === cases[0]) {
          const onCode = await activeE2E()
          if (onCode !== "auth-form-code") {
            problems.push(`credentials -> one-time-code without error focused ${onCode}`)
          }
        }
        await code.fill(entry.value)
        await submit.focus()
        await page.keyboard.press("Enter")
        await login.waitFor()
        await submit.and(page.locator(":enabled")).waitFor()
        await error.filter({ hasText: entry.message }).waitFor({ state: "attached" })
        await settle()
        const after = await activeE2E()
        if (after !== entry.expected) {
          problems.push(
            `one-time-code -> credentials with ${entry.label}: ` +
              `focused ${after}, expected ${entry.expected}`,
          )
        }
      }

      if (problems.length > 0) throw new Error(problems.join("; "))
      await axeCleanIn(page, `[data-e2e="auth-form-round-trip"]`)
    },
  },
  {
    name:
      "MailedCodeStep: opens with focus in the field and passes axe; a typed code with spaces " +
      "reaches onSubmit without them, dashes and underscores kept, only on Continue; a refused code puts focus back " +
      "in the field with its text selected",
    pageId: "system",
    run: async (page) => {
      const { field, received } = await openMailedCodeStep(page)
      await axeCleanIn(page, `[data-e2e="mailed-code-step"]`)
      await field.pressSequentially("k_q - 2xm")
      if (await received.textContent() !== "onSubmit received: nothing yet") {
        throw new Error(`typing submitted by itself: ${await received.textContent()}`)
      }
      await page.locator(`[data-e2e="mailed-code-step-submit"]`).click()
      await received.filter({ hasText: /^onSubmit received: k_q-2xm$/ }).waitFor()
      await page.locator(`[data-e2e="mailed-code-step"]`)
        .getByText("That code is wrong or has expired.").waitFor()
      await field.and(page.locator(":focus")).waitFor()
      if (!await focusedAndSelected(field)) throw new Error("the refused code is not selected")
    },
  },
  {
    name: "MailedCodeStep: text typed the moment a refusal appears replaces the refused code",
    pageId: "system",
    run: async (page) => {
      const { demo, field } = await openMailedCodeStep(page)
      await field.pressSequentially("AAA-BBB")
      // An observer runs right after the render that draws the error, before any later task or
      // frame, so this is the earliest a person could type.
      await demo.evaluate((element) => {
        const observer = new MutationObserver(() => {
          if (!element.textContent?.includes("That code is wrong or has expired.")) return
          observer.disconnect()
          document.execCommand("insertText", false, "K")
        })
        observer.observe(element, { childList: true, characterData: true, subtree: true })
      })
      await page.keyboard.press("Enter")
      await demo.getByText("That code is wrong or has expired.").waitFor()
      const value = await field.inputValue()
      if (value !== "K") throw new Error(`the refused code was not replaced: ${value}`)
    },
  },
  {
    name: "MailedCodeStep: a paste that makes a whole code submits by itself, spaces removed; " +
      "one that does not waits, and Enter then shows the pattern error without calling onSubmit",
    pageId: "system",
    run: async (page) => {
      const { demo, field, received } = await openMailedCodeStep(page)
      await page.keyboard.insertText("nope")
      await page.keyboard.press("Enter")
      await demo.getByText("That doesn't look like the code we sent. Check it and try again.")
        .waitFor()
      if (!await focusedAndSelected(field)) throw new Error("the refused code is not selected")
      if (await received.textContent() !== "onSubmit received: nothing yet") {
        throw new Error(
          `a code the pattern refuses reached onSubmit: ${await received.textContent()}`,
        )
      }
      await paste(field, " K7Q - 2XM ")
      await received.filter({ hasText: /^Accepted\. onSubmit received: K7Q-2XM$/ }).waitFor()
    },
  },
  {
    name: "MailedCodeStep: a paste over a refused code's selected text submits by itself, though " +
      "the new code is just as long",
    pageId: "system",
    run: async (page) => {
      const { demo, field, received } = await openMailedCodeStep(page)
      await field.pressSequentially("AAA-BBB")
      await page.keyboard.press("Enter")
      await demo.getByText("That code is wrong or has expired.").waitFor()
      if (!await focusedAndSelected(field)) throw new Error("the refused code is not selected")
      await paste(field, "K7Q-2XM")
      await received.filter({ hasText: /^Accepted\. onSubmit received: AAA-BBB, K7Q-2XM$/ })
        .waitFor()
    },
  },
  {
    name: "MailedCodeStep: while a code is being checked, a pasted whole code is not submitted " +
      "a second time",
    pageId: "system",
    run: async (page) => {
      // The page's clock, paused from Enter on, holds the demo's 300 ms answer back: on a busy
      // machine the select and paste below outlast 300 ms, busy has ended by then, and the
      // pasted code is rightly submitted. Installed in the open page, no reload: the demo looks
      // its timers up when it sets them.
      const { demo, field, received } = await openMailedCodeStep(page)
      await page.clock.install()
      await field.pressSequentially("AAA-BBB")
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000))
      await page.keyboard.press("Enter")
      await demo.locator(`[data-e2e="mailed-code-step-submit"][aria-busy="true"]`).waitFor()
      await field.selectText()
      await paste(field, "K7Q-2XM")
      if (await received.textContent() !== "onSubmit received: AAA-BBB") {
        throw new Error(`a second code went out while busy: ${await received.textContent()}`)
      }
      await page.clock.runFor(1_000)
      await demo.getByText("That code is wrong or has expired.").waitFor()
      if (await received.textContent() !== "onSubmit received: AAA-BBB") {
        throw new Error(`a second code went out while busy: ${await received.textContent()}`)
      }
    },
  },
  {
    name: "MailedCodeStep: an autofilled whole code submits by itself, both as a picked " +
      "suggestion (insertReplacementText) and as an input event with no inputType",
    pageId: "system",
    run: async (page) => {
      // The demo keeps every received code, so the second case waits on a line only it can make.
      const { demo, field, received } = await openMailedCodeStep(page)
      await autofill(field, "K7Q-2XM")
      await received.filter({ hasText: /^Accepted\. onSubmit received: K7Q-2XM$/ }).waitFor()
      await demo.locator(`[data-e2e="mailed-code-step-change-email"]`).click()
      const reopened = await openMailedCodeStep(page)
      await autofill(reopened.field, "K7Q-2XM", true)
      await received.filter({ hasText: /^Accepted\. onSubmit received: K7Q-2XM, K7Q-2XM$/ })
        .waitFor()
    },
  },
  {
    name: "MailedCodeStep: after Send a new code, the on-its-way line is in the status region " +
      "and focus is back in the code field",
    pageId: "system",
    run: async (page) => {
      const { demo, field } = await openMailedCodeStep(page)
      await demo.getByRole("button", { name: "Send a new code", exact: true }).click()
      await demo.locator(`[role="status"][data-e2e="resend-button-sent"]`)
        .filter({ hasText: "A new code is on its way." }).waitFor()
      await demo.locator(`[data-e2e="resend-button-waiting"]`).waitFor()
      await field.and(page.locator(":focus")).waitFor()
    },
  },
  {
    name:
      "MailedCodeStep: a pattern error goes away when a new code is sent, and Use a different " +
      "one closes the step with focus back on the button that opened it",
    pageId: "system",
    run: async (page) => {
      const { demo, field } = await openMailedCodeStep(page)
      await field.pressSequentially("nope")
      await page.keyboard.press("Enter")
      const invalid = demo.getByText(
        "That doesn't look like the code we sent. Check it and try again.",
      )
      await invalid.waitFor()
      await demo.getByRole("button", { name: "Send a new code", exact: true }).click()
      await demo.locator(`[data-e2e="resend-button-waiting"]`).waitFor()
      await invalid.waitFor({ state: "detached" })
      await demo.locator(`[data-e2e="mailed-code-step-change-email"]`).click()
      await demo.getByRole("button", { name: "Email me a code", exact: true })
        .and(page.locator(":focus")).waitFor()
    },
  },
  {
    name: "Shell: after hydration its form items are menu items, and only the focused one is in " +
      "the tab order, the roving tab stop of Dropdown (#535, #967)",
    pageId: "system",
    run: async (page) => {
      const shell = page.locator(`#demo-Shell [data-e2e="shell-demo"]`)
      await shell.locator(`[data-e2e="shell-user-menu-button"]`).click()
      await shell.locator(`[role="menuitem"]`).first().and(page.locator(":focus")).waitFor()
      for (
        const [hook, expected] of [
          ["signout", "menuitem 0, menuitem -1"],
          ["signout-everywhere", "menuitem -1, menuitem 0"],
        ] as const
      ) {
        await page.keyboard.press("ArrowDown")
        await shell.locator(`[data-e2e="${hook}"]`).and(page.locator(":focus")).waitFor()
        const items = await shellFormItems(page)
        if (items !== expected) {
          throw new Error(`role and tabindex of sign out, sign out everywhere: ${items}`)
        }
      }
      return "sign out, then sign out everywhere, each the one tab stop in turn"
    },
  },
  {
    name: "useRouteAnnouncer with keepPageFocus: a page that focuses its own field as it opens " +
      "keeps focus there, the heading never takes focus, and the tab title is still set",
    pageId: "system",
    run: async (page) => {
      await routeControl(page, "keep-page-focus").check()
      await recordFocus(page)
      await routeControl(page, "go-search").click()
      const log = await routeShown(page, "Search — route demo")
      await routeControl(page, "search").and(page.locator(":focus")).waitFor()
      if (!log.includes("route-demo-search")) throw new Error(`the field never took focus: ${log}`)
      if (log.includes("heading") || log.includes("page")) {
        throw new Error(`focus went through the heading: ${log}`)
      }
      await page.locator(`${ROUTE_HEADING}:not([tabindex])`).waitFor()
      return `focus went to ${log.join(", ")}`
    },
  },
  {
    name: "useRouteAnnouncer without keepPageFocus: a page that focuses its own field as it " +
      "opens loses focus to the heading, and the tab title is set",
    pageId: "system",
    run: async (page) => {
      await recordFocus(page)
      await routeControl(page, "go-search").click()
      const log = await routeShown(page, "Search — route demo")
      await page.locator(ROUTE_HEADING).and(page.locator(":focus")).waitFor()
      if (log.join() !== "route-demo-go-search,route-demo-search,heading") {
        throw new Error(`focus went to ${log}`)
      }
      return `focus went to ${log.join(", ")}`
    },
  },
  {
    name: "useRouteAnnouncer with keepPageFocus: focus that stayed on a control inside the page " +
      "through the route change goes to the new page's heading",
    pageId: "system",
    run: async (page) => {
      await routeControl(page, "keep-page-focus").check()
      await routeControl(page, "go-settings").click()
      await page.locator(ROUTE_PAGE).and(page.locator(":focus")).waitFor()
      await recordFocus(page)
      await routeControl(page, "in-page").click()
      const log = await routeShown(page, "Inbox — route demo")
      await page.locator(ROUTE_HEADING).and(page.locator(":focus")).waitFor()
      if (log.join() !== "route-demo-in-page,heading") throw new Error(`focus went to ${log}`)
      return `focus went to ${log.join(", ")}`
    },
  },
  {
    name: "useRouteAnnouncer with keepPageFocus: focus put on the page region itself during the " +
      "route change goes to the new page's heading",
    pageId: "system",
    run: async (page) => {
      await routeControl(page, "keep-page-focus").check()
      await routeControl(page, "go-settings").click()
      await page.locator(ROUTE_PAGE).and(page.locator(":focus")).waitFor()
      // The page shows its new path before the hook's effect runs, so this stands in for a page
      // that focuses its own region as it opens.
      await page.locator(ROUTE_PAGE).evaluate((region) => {
        new MutationObserver(() => (region as HTMLElement).focus()).observe(region, {
          childList: true,
          characterData: true,
          subtree: true,
        })
      })
      await recordFocus(page)
      await routeControl(page, "go-inbox").click()
      const log = await routeShown(page, "Inbox — route demo")
      await page.locator(ROUTE_HEADING).and(page.locator(":focus")).waitFor()
      if (log.join() !== "route-demo-go-inbox,page,heading") {
        throw new Error(`focus went to ${log}`)
      }
      return `focus went to ${log.join(", ")}`
    },
  },
  scrollRegionSpec({
    what: "the SEOHead card's list of tags",
    pageId: "system",
    selector: `#demo-SEOHead [data-e2e="seo-head-tags"]`,
    name: "The tags SEOHead renders",
    key: "ArrowDown",
  }),
  {
    name: "SavedCopyNotice: the live region is in the page before the copy, its text changes " +
      "when the copy arrives, not when the notice renders again, and again for a newer copy",
    pageId: "system",
    run: async (page) => {
      const region = page.locator(SAVED_COPY_REGION)
      const press = (name: string) =>
        page.locator(`${SAVED_COPY} [data-e2e="saved-copy-${name}"]`).click()
      // In the page and empty before any copy: a region that arrives with its text is often silent.
      await region.and(page.locator(":empty")).waitFor({ state: "attached" })
      await textChanges(region)

      await press("lose")
      await region.filter({ hasText: "saved on this device at 14:05." }).waitFor()
      const arrived = await textChanges(region)
      if (arrived === 0) throw new Error("the region's text did not change when the copy arrived")

      // The demo words the same time differently on every later render.
      await press("render")
      await press("render")
      await page.locator(`${SAVED_COPY} [data-e2e="saved-copy-renders"]`)
        .filter({ hasText: "Rendered again 2 times" }).waitFor()
      const rerendered = await textChanges(region)
      const said = await region.innerText()
      if (rerendered !== 0 || !said.includes("saved on this device at 14:05.")) {
        throw new Error(`rendering again changed the region ${rerendered} times, to "${said}"`)
      }

      await press("newer")
      await region.filter({ hasText: "saved on this device at 14:07, render 2." }).waitFor()
      if (await textChanges(region) === 0) throw new Error("a newer copy changed no text")

      await press("reach")
      await region.and(page.locator(":empty")).waitFor({ state: "attached" })
      return `${arrived} text change(s) on arrival, 0 on two more renders`
    },
  },
  {
    name: "SavedCopyNotice: the shown notice passes axe, colour contrast included",
    pageId: "system",
    run: async (page) => {
      await page.locator(`${SAVED_COPY} [data-e2e="saved-copy-lose"]`).click()
      await page.locator(SAVED_COPY_REGION).filter({ hasText: "Saved copy" }).waitFor()
      await axeCleanIn(page, SAVED_COPY_REGION)
    },
  },
  {
    name: "Calendar: a month shows its own days and no date of a neighbouring month; the cells " +
      "before the 1st and after the last day are blank",
    pageId: "system",
    run: async (page) => {
      // The guide pins this calendar to March 2026: 31 days in a grid of 42 cells.
      const grid = page.locator(`#demo-Calendar [data-e2e="calendar-interactive"] [role="grid"]`)
      await grid.locator(`[data-calendar-date="2026-03-01"]`).waitFor()
      const cells = await grid.locator(`[role="gridcell"]`).evaluateAll((all) =>
        all.map((cell) => ({
          text: (cell as HTMLElement).innerText.trim(),
          date: cell.querySelector("[data-calendar-date]")?.getAttribute("data-calendar-date"),
        }))
      )
      const shown = cells.filter((cell) => cell.text !== "")
      const strays = shown.filter((cell) => !cell.date?.startsWith("2026-03-"))
      if (strays.length > 0) {
        throw new Error(`cells outside March show ${strays.map((cell) => cell.text).join(", ")}`)
      }
      const numbers = shown.map((cell) => Number(cell.text.slice(0, 2))).join(" ")
      const march = Array.from({ length: 31 }, (_, day) => day + 1).join(" ")
      if (cells.length !== 42 || numbers !== march) {
        throw new Error(`${cells.length} cells, showing ${numbers}`)
      }
      return `${shown.length} days shown, ${cells.length - shown.length} cells blank`
    },
  },
  {
    name: "pageHeading: focus goes to the first h1 inside main and not to an h1 outside it, a " +
      "tabindex the heading has is kept, and without an h1 focus goes to main",
    pageId: "system",
    run: async (page) => {
      const button = page.locator(`[data-e2e="route-demo-page-heading"]`)
      const heading = page.locator("main h1").first()
      const focused = page.locator(":focus")
      await page.evaluate(() => {
        const outside = document.createElement("h1")
        outside.id = "outside-main"
        document.body.prepend(outside)
      })

      await button.click()
      await heading.and(focused).and(page.locator(`[tabindex="-1"]`)).waitFor()
      await page.locator("#outside-main:not([tabindex])").waitFor({ state: "attached" })
      const name = await heading.innerText()

      await heading.evaluate((element) => element.setAttribute("tabindex", "0"))
      await button.focus()
      await button.click()
      await heading.and(focused).and(page.locator(`[tabindex="0"]`)).waitFor()

      await page.evaluate(() => {
        document.querySelectorAll("main h1").forEach((element) => element.remove())
        document.querySelector("main")?.removeAttribute("tabindex")
      })
      await button.click()
      await page.locator("main").first().and(focused).and(page.locator(`[tabindex="-1"]`)).waitFor()
      return `focused the heading "${name}", then main`
    },
  },
  {
    name:
      "RailShell below md: a control tabbed to near the bottom of the window scrolls into view " +
      "above the sticky tab bar instead of staying hidden behind it",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const bar = page.locator(`#demo-RailShell [data-e2e="rail-shell-tabbar"]`)
      const target = page.locator(`[data-e2e="rail-shell-demo-focus-target"]`)
      const before = page.locator(`[data-e2e="rail-shell-demo-focus-before"]`)
      // Bounded demo frames clear the root's scroll padding via pages/styles.css below md.
      const bounded = await page.evaluate(() =>
        getComputedStyle(document.documentElement).scrollPaddingBottom
      )
      if (bounded !== "0px") {
        throw new Error(
          `below md with bounded demo frames the root keeps scroll padding ${bounded}`,
        )
      }
      // The demo scrolls inside a 600 px box; an app's shell scrolls the window. Lift the box's
      // bounds so the window scrolls the shell, and add the last control of the page after its
      // last line, as a form's last button or a "Danger zone" would sit, with a control right
      // before it to Tab from.
      await page.evaluate(() => {
        const frame = document.querySelector<HTMLElement>(`[data-e2e="rail-shell-demo"]`)
        if (!frame) throw new Error("the RailShell demo frame is missing")
        // Dropping `overflow-y-auto` stops pages/styles.css from clearing the root's scroll
        // padding, giving the root back the padding an app's shell gets.
        frame.className = ""
        // The Rail and AppShell cards' frames trigger the same pages/styles.css override while
        // bounded; remove `overflow-y-auto` there too, or they keep clearing the root's padding.
        for (
          const other of document.querySelectorAll(
            `[data-e2e="rail-demo"], [data-e2e="app-shell-demo"]`,
          )
        ) {
          other.classList.remove("overflow-y-auto")
        }
        // The guide scrolls smoothly; an instant scroll lets the box be read right after focus.
        document.documentElement.style.scrollBehavior = "auto"
        const button = document.createElement("button")
        button.type = "button"
        button.textContent = "Last control"
        button.setAttribute("data-e2e", "rail-shell-demo-focus-target")
        const previous = document.createElement("button")
        previous.type = "button"
        previous.textContent = "Previous control"
        previous.setAttribute("data-e2e", "rail-shell-demo-focus-before")
        document.querySelector(`[data-e2e="rail-shell-demo-last-line"]`)?.after(previous, button)
      })
      await before.focus()
      // Scroll the window so the control's bottom edge sits 10 px above the window's, which is
      // behind the 65 px bar, then reach it with Tab from the control before it, as a keyboard
      // user would.
      await target.evaluate((element) => {
        const { bottom } = element.getBoundingClientRect()
        globalThis.scrollBy({ top: bottom - (globalThis.innerHeight - 10), behavior: "instant" })
      })
      await page.keyboard.press("Tab")
      await target.and(page.locator(":focus")).waitFor()
      const [box, barBox] = await Promise.all([target.boundingBox(), bar.boundingBox()])
      if (!box || !barBox) throw new Error("the control or the tab bar is not drawn")
      if (box.y + box.height > barBox.y) {
        throw new Error(
          `the focused control ends at y ${
            box.y + box.height
          }, under the tab bar from y ${barBox.y}`,
        )
      }
      await page.setViewportSize({ width: 1280, height: 844 })
      const wide = await page.evaluate(() =>
        getComputedStyle(document.documentElement).scrollPaddingBottom
      )
      if (wide !== "auto") throw new Error(`from md up the root keeps scroll padding ${wide}`)
      return `focused control ends at y ${box.y + box.height}, bar starts at y ${barBox.y}`
    },
  },
  {
    name: "RailShell below md: a text link half under the dock's top edge passes axe's " +
      "target-size, because the fade band keeps every tab 24 px from that edge",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      // Lift the demo's 600 px box, as the scroll-padding check above does, so the dock sticks to
      // the window, and add a text link after the page's last line.
      await page.evaluate(() => {
        const frame = document.querySelector<HTMLElement>(`[data-e2e="rail-shell-demo"]`)
        if (!frame) throw new Error("the RailShell demo frame is missing")
        frame.className = ""
        document.documentElement.style.scrollBehavior = "auto"
        const link = document.createElement("a")
        link.href = "#half-covered"
        link.textContent = "Half-covered link"
        link.setAttribute("data-e2e", "rail-shell-demo-half-covered")
        // Page under the link, so the dock can stick over it instead of sitting after it.
        const rest = document.createElement("div")
        rest.style.height = "400px"
        document.querySelector(`[data-e2e="rail-shell-demo-last-line"]`)?.after(link, rest)
      })
      const link = page.locator(`[data-e2e="rail-shell-demo-half-covered"]`)
      // The link's top 10 px above the fade band's, so the band covers its lower half.
      await link.evaluate((element) => {
        const band = document.querySelector(`#demo-RailShell [data-e2e="rail-shell-dock-fade"]`)
        if (!band) throw new Error("the RailShell dock has no fade band")
        const top = element.getBoundingClientRect().top + globalThis.scrollY
        // Bring the link to mid-window first, so the dock is stuck where it is measured.
        globalThis.scrollTo({ top: top - globalThis.innerHeight / 2, behavior: "instant" })
        const wanted = band.getBoundingClientRect().top - 10
        globalThis.scrollTo({ top: top - wanted, behavior: "instant" })
      })
      const [box, band] = await Promise.all([
        link.boundingBox(),
        page.locator(`#demo-RailShell [data-e2e="rail-shell-dock-fade"]`).boundingBox(),
      ])
      if (!box || !band) throw new Error("the link or the fade band is not drawn")
      if (!(box.y < band.y && box.y + box.height > band.y)) {
        throw new Error(`the link spans y ${box.y}–${box.y + box.height}, not the band's top edge`)
      }
      // Direct, not `axeCleanIn`: one rule on purpose, the target size of a half-covered link; this
      // spec injects the link and no scan measures its colour contrast.
      const { violations, passes } = await new AxeBuilder({ page })
        .include(`[data-e2e="rail-shell-demo-half-covered"]`)
        .withRules(["target-size"])
        .analyze()
      if (violations.length > 0) {
        const messages = violations.flatMap((rule) =>
          rule.nodes.map((node) => node.failureSummary ?? rule.help)
        )
        throw new Error(`link at y ${box.y}: ${messages.join("; ")}`)
      }
      if (!passes.some((rule) => rule.id === "target-size")) {
        throw new Error("axe did not measure the link's target size")
      }
      return `link at y ${box.y}–${box.y + box.height}, band from y ${band.y}`
    },
  },
  {
    name:
      "RailShell below md: an open listbox in the page's last row hangs past the frame's foot, " +
      "and its last option can be scrolled to and tapped, because the frame clips nothing",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      // A popup positioned like Listbox's, Combobox's and DateRangePicker's: absolute, under its
      // trigger, in the last row of the page, so its options hang below the frame's foot.
      await page.evaluate(() => {
        const frame = document.querySelector<HTMLElement>(`[data-e2e="rail-shell-demo"]`)
        if (!frame) throw new Error("the RailShell demo frame is missing")
        frame.className = ""
        document.documentElement.style.scrollBehavior = "auto"
        const row = document.createElement("div")
        row.style.position = "relative"
        const list = document.createElement("ul")
        list.setAttribute("role", "listbox")
        list.setAttribute("aria-label", "Status")
        Object.assign(list.style, { position: "absolute", top: "100%", zIndex: "20" })
        for (let index = 1; index <= 12; index++) {
          const option = document.createElement("li")
          option.setAttribute("role", "option")
          option.setAttribute("data-e2e", `rail-shell-demo-option-${index}`)
          option.textContent = `Option ${index}`
          option.style.height = "40px"
          option.addEventListener("click", () => option.setAttribute("aria-selected", "true"))
          list.append(option)
        }
        row.append("Last row", list)
        const content = document.querySelector(`#demo-RailShell [data-e2e="rail-shell-content"]`)
        if (!content) throw new Error("the RailShell demo has no content")
        content.append(row)
      })
      const last = page.locator(`[data-e2e="rail-shell-demo-option-12"]`)
      await last.evaluate((element) => element.scrollIntoView({ block: "center" }))
      const hit = await last.evaluate((element) => {
        const box = element.getBoundingClientRect()
        const found = document.elementFromPoint(box.left + 10, box.top + box.height / 2)
        return found === element ? "" : `${found?.tagName}.${found?.className}`.slice(0, 120)
      })
      if (hit) throw new Error(`the last option's centre hits ${hit}, not the option`)
      await last.click()
      if (await last.getAttribute("aria-selected") !== "true") {
        throw new Error("tapping the last option did not reach it")
      }
      return "the last option is on screen and takes the tap"
    },
  },
  {
    name: "Rail: reveal a clipped entry on mount and selection without moving the page or focus",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      // Start with the second entry (Dashboard) partly below the list's edge.
      await page.addInitScript(() => {
        const sheet = new CSSStyleSheet()
        sheet.replaceSync(
          '#demo-RailShell [data-e2e="rail-shell-rail"] { flex: none; height: 90px }',
        )
        document.adoptedStyleSheets.push(sheet)
      })
      await page.reload()
      await page.locator('html[data-hydrated="true"]').waitFor()
      const list = rail(page, "rail-shell-rail")
      const entries = list.locator('[data-e2e="rail-shell-entry"]')
      const inside = (entry: Locator) =>
        entry.evaluate((control) => {
          const box = control.getBoundingClientRect()
          const nav = control.closest("nav")!.getBoundingClientRect()
          return box.top >= nav.top && box.bottom <= nav.bottom
        })
      if (!await inside(entries.nth(1)) || await list.evaluate((nav) => nav.scrollTop) === 0) {
        throw new Error("the initial selection was not revealed")
      }
      await list.scrollIntoViewIfNeeded()
      const first = entries.first()
      await first.focus()
      const y = await page.evaluate(() => scrollY)
      for (const entry of [entries.last(), first]) {
        await entry.evaluate((control: HTMLElement) => control.click())
        await entry.and(page.locator('[aria-current="page"]')).waitFor()
        if (!await inside(entry)) throw new Error("the selected entry is still clipped")
        if (
          await page.evaluate(() => scrollY) !== y ||
          !await first.evaluate((e) => e.matches(":focus"))
        ) {
          throw new Error("selecting an entry moved the page or focus")
        }
      }
      return "initial selection and both ends revealed in the list alone"
    },
  },
  {
    name: "RailShell at 1440 px: the 72 px column with sidebarTop above the items, " +
      "sidebarBottom at its foot, and an item's counter spoken in its name",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const column = rail(page, "rail-shell-column")
      await column.scrollIntoViewIfNeeded()
      const box = await column.boundingBox()
      if (!box || Math.abs(box.width - 72) > 1) throw new Error(`the column is ${box?.width} wide`)
      await expectVisible(rail(page, "rail-shell-demo-top-rail"), true, "the rail brand link")
      const [top, nav, bottom, frame] = await Promise.all([
        rail(page, "rail-shell-demo-top-rail").boundingBox(),
        rail(page, "rail-shell-rail").boundingBox(),
        rail(page, "rail-shell-demo-account-menu-rail").boundingBox(),
        rail(page, "rail-shell-demo").boundingBox(),
      ])
      if (!top || !nav || !bottom || !frame) throw new Error("a slot or the list is not drawn")
      if (top.y + top.height > nav.y) throw new Error("the top slot is not above the items")
      if (bottom.y < nav.y + nav.height) throw new Error("the bottom slot is not below the items")
      if (frame.y + frame.height - (bottom.y + bottom.height) > 16) {
        throw new Error(
          `the bottom slot ends ${frame.y + frame.height - (bottom.y + bottom.height)} px above ` +
            `the column's foot`,
        )
      }
      // The tab bar and the closed overlay are not drawn at this width, so the rail's is the one.
      const notes = rail(page, "rail-shell-rail").getByRole("link", { name: "Notes, 5 unread" })
      await notes.waitFor({ state: "visible" })
      return `column ${box.width} px; slots at y ${top.y} and ${bottom.y}`
    },
  },
  {
    name: "RailShell from md: a 72 px icon rail whose label shows as a tooltip 8 px past the " +
      "column on focus and hides on Escape, each slot in its rail form, and the list scrolling " +
      "above the bottom slot",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 900, height: 900 })
      const column = rail(page, "rail-shell-column")
      await column.scrollIntoViewIfNeeded()
      const box = await column.boundingBox()
      if (!box || Math.abs(box.width - 72) > 1) throw new Error(`the rail is ${box?.width} wide`)
      await expectVisible(rail(page, "rail-shell-demo-top-rail"), true, "the rail brand link")
      await expectVisible(
        rail(page, "rail-shell-demo-account-menu-rail"),
        true,
        "the avatar account menu",
      )
      // A 420 px frame is shorter than the rail's entries, as a phone held sideways is: the list
      // scrolls between the slots instead of running under the bottom one.
      await rail(page, "rail-shell-demo").evaluate((frame) => {
        frame.style.height = "420px"
        frame.style.setProperty("--rail-height", "420px")
      })
      const [list, foot] = await Promise.all([
        rail(page, "rail-shell-rail").boundingBox(),
        rail(page, "rail-shell-bottom").boundingBox(),
      ])
      if (!list || !foot || list.y + list.height > foot.y + 1) {
        throw new Error(`the list ends at y ${list && list.y + list.height}, below ${foot?.y}`)
      }
      // The last entry, scrolled to, ends above the bottom slot instead of under it.
      const last = rail(page, "rail-shell-rail").locator(`[data-e2e="rail-shell-entry"]`).last()
      await last.scrollIntoViewIfNeeded()
      const [lastBox, footNow] = await Promise.all([
        last.boundingBox(),
        rail(page, "rail-shell-bottom").boundingBox(),
      ])
      if (!lastBox || !footNow || lastBox.y + lastBox.height > footNow.y + 1) {
        throw new Error(
          `the last entry ends at y ${lastBox && lastBox.y + lastBox.height}, under the bottom ` +
            `slot at ${footNow?.y}`,
        )
      }
      const notes = page.locator(`${RAIL} [data-e2e="rail-shell-rail"]`).getByRole("link", {
        name: "Notes, 5 unread",
        exact: true,
      })
      const tip = tipOf(notes)
      await expectVisible(tip, false, "the tooltip before focus")
      await notes.focus()
      await page.keyboard.press("Shift+Tab")
      await page.keyboard.press("Tab")
      await tip.waitFor({ state: "visible" })
      const [tipBox, entryBox, columnBox] = await Promise.all([
        tip.boundingBox(),
        notes.boundingBox(),
        column.boundingBox(),
      ])
      if (!tipBox || !entryBox || !columnBox) {
        throw new Error("the tooltip or its entry is not drawn")
      }
      const tipMiddle = tipBox.y + tipBox.height / 2
      const entryMiddle = entryBox.y + entryBox.height / 2
      if (
        Math.abs(tipBox.x - (columnBox.x + columnBox.width + 8)) > 1 ||
        Math.abs(tipMiddle - entryMiddle) > 1
      ) {
        throw new Error(
          `the tooltip is at ${tipBox.x},${tipMiddle}, not 8 px past the column's right edge ` +
            `${columnBox.x + columnBox.width} beside the entry's middle ${entryMiddle}`,
        )
      }
      await page.keyboard.press("Escape")
      await tip.waitFor({ state: "hidden" })
      await page.keyboard.press("Tab")
      const next = page.locator(`${RAIL} [data-e2e="rail-shell-rail"] :focus`)
      await tipOf(next).waitFor({ state: "visible" })
      return `rail ${box.width} px; tooltip at x ${tipBox.x}`
    },
  },
  {
    name: "RailShell below md: the last tab, an avatar named with its count, opens an overlay " +
      "holding both slots, and closing it returns focus to the tab",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const more = page.locator(RAIL).getByRole("button", { name: "Account, 3 unread" })
      await more.scrollIntoViewIfNeeded()
      await more.click()
      const dialog = rail(page, "rail-shell-dialog")
      await dialog.waitFor({ state: "visible" })
      await expectVisible(
        rail(page, "rail-shell-demo-top-overlay"),
        true,
        "the brand link in the overlay",
      )
      await rail(page, "rail-shell-demo-top-overlay").and(
        page.getByRole("link", { name: "Acme", exact: true }),
      ).waitFor()
      await expectVisible(
        rail(page, "rail-shell-demo-account-menu-overlay"),
        true,
        "the account menu in the overlay",
      )
      await rail(page, "rail-shell-demo-account-menu-overlay").and(
        page.getByRole("button", { name: "Account: Uma Lee", exact: true }),
      ).waitFor()
      await expectVisible(
        rail(page, "rail-shell-demo-notifications-overlay"),
        true,
        "notifications in the overlay",
      )
      await rail(page, "rail-shell-demo-notifications-overlay").and(
        page.getByRole("link", { name: "Notifications, 3 unread", exact: true }),
      ).waitFor()
      const [top, list, bottom] = await Promise.all([
        rail(page, "rail-shell-overlay-top").boundingBox(),
        dialog.getByRole("link", { name: "Settings" }).boundingBox(),
        rail(page, "rail-shell-overlay-bottom").boundingBox(),
      ])
      if (!top || !list || !bottom || !(top.y < list.y && list.y < bottom.y)) {
        throw new Error("the overlay is not top slot, overflow items, bottom slot in that order")
      }
      const axe = await axeCleanIn(page, `${RAIL} [data-e2e="rail-shell-dialog"]`)
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "hidden" })
      await more.and(page.locator(":focus")).waitFor()
      return `slots shown and named in the overlay; focus back on the last tab; ${axe}`
    },
  },
  {
    name: "RailShell demo: the notifications link in the rail and the brand link in the " +
      "overlay, reached with Tab, draw the components' focus ring (#1427)",
    pageId: "system",
    run: async (page) => {
      // Without `.theme-base` the preset rings no plain link, so only the demo's classes can.
      await page.evaluate(() => document.body.classList.remove("theme-base"))
      const drawn: string[] = []
      for (const [width, e2e] of [[900, "notifications-rail"], [390, "top-overlay"]] as const) {
        await page.setViewportSize({ width, height: 844 })
        if (width === 390) {
          const more = page.locator(RAIL).getByRole("button", { name: "Account, 3 unread" })
          await more.scrollIntoViewIfNeeded()
          await more.click()
          await rail(page, "rail-shell-dialog").waitFor({ state: "visible" })
        }
        const control = rail(page, `rail-shell-demo-${e2e}`)
        await control.scrollIntoViewIfNeeded()
        await control.focus()
        await page.keyboard.press("Tab")
        await page.keyboard.press("Shift+Tab")
        await control.and(page.locator(":focus-visible")).waitFor()
        const { style, colour, ring } = await control.evaluate((element) => {
          const probe = document.createElement("span")
          probe.style.color = "var(--color-ring)"
          element.after(probe)
          const ring = getComputedStyle(probe).color
          probe.remove()
          const style = getComputedStyle(element)
          return { style: style.outlineStyle, colour: style.outlineColor, ring }
        })
        if (style !== "solid" || colour !== ring) {
          throw new Error(`the ${e2e} focused draws a ${style} ${colour} outline, not ${ring}`)
        }
        drawn.push(`${e2e} ${style} ${colour}`)
      }
      return drawn.join("; ")
    },
  },
  {
    name: "RailShell: AccountMenu theme items keep unique data-e2e names across the rail and " +
      "the overlay (#1801)",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const trigger = rail(page, "rail-shell-demo-account-menu-rail")
      await trigger.scrollIntoViewIfNeeded()
      await trigger.click()
      for (const place of ["rail", "overlay"]) {
        for (const theme of ["system", "light", "dark"]) {
          const count = await rail(page, `rail-shell-demo-account-menu-${place}-theme-${theme}`)
            .count()
          if (count !== 1) {
            throw new Error(
              `expected 1 rail-shell-demo-account-menu-${place}-theme-${theme}, found ${count}`,
            )
          }
        }
      }
      if (await rail(page, "account-menu-theme-dark").count() !== 0) {
        throw new Error("unscoped account-menu-theme-dark appeared inside RailShell")
      }
      const dark = rail(page, "rail-shell-demo-account-menu-rail-theme-dark")
      await dark.click()
      await trigger.click()
      if (await dark.getAttribute("aria-checked") !== "true") {
        throw new Error("Dark is not checked after clicking its scoped data-e2e hook")
      }
      // The open menu, not the whole column: the menu half-covers the notification badge, where
      // axe can read no background. Other specs scan the column with the menu closed.
      await axeCleanIn(page, `${RAIL} [role="menu"]`)
      await page.keyboard.press("Escape")
      return "each theme item data-e2e unique; rail Dark item clicked and checked"
    },
  },
  {
    name: "RailShell: the column with its slots passes axe at 1440 px, colour contrast included",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      return await axeCleanIn(page, `${RAIL} [data-e2e="rail-shell-column"]`)
    },
  },
  {
    name:
      "RailShell as the page frame: no content of the sidebar's slots sits outside a landmark, " +
      "at 1440 and 900 px and in the phone overlay",
    pageId: "system",
    run: async (page) => {
      const frame = await railFrameAlone(page)
      const results: string[] = []
      const failures: string[] = []
      // Every place is measured before the check fails, so a failure names each place it holds in.
      const measure = async (place: string) => {
        try {
          results.push(`${place}: ${await expectPageAxeClean(page)}`)
        } catch (error) {
          failures.push(`${place}: ${error instanceof Error ? error.message : error}`)
        }
      }
      for (const width of [1440, 900]) {
        await page.setViewportSize({ width, height: 900 })
        await measure(`${width} px`)
      }
      await page.setViewportSize({ width: 390, height: 844 })
      await frame.locator(`[data-e2e="rail-shell-more"]`).click()
      await frame.locator(`[data-e2e="rail-shell-dialog"]`).waitFor({ state: "visible" })
      await measure("overlay")
      if (failures.length > 0) throw new Error(failures.join(" | "))
      return results.join("; ")
    },
  },
  {
    name: "RailShell below md: a nine-letter tab label fits its tab at 390 and 375 px, " +
      "and every tab stays a 44 px target",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const bar = (await railFrameAlone(page)).locator(`[data-e2e="rail-shell-tabbar"]`)
      await bar.scrollIntoViewIfNeeded()
      // The window's scrollbar takes its width off the page, so the bar is a little narrower than
      // 390 px here than on a phone, whose scrollbar overlays the page: a stricter test, not a
      // looser one. It must still span the whole page, not a card inside it.
      const barWidth = (await bar.boundingBox())?.width
      const pageWidth = await page.evaluate(() => document.documentElement.clientWidth)
      if (barWidth !== pageWidth || pageWidth > 390) {
        throw new Error(`the bar is ${barWidth} px wide on a page of ${pageWidth} px`)
      }
      const label = bar.getByRole("link", { name: "Dashboard" }).getByText("Dashboard")
      const fit = await label.evaluate((element) => ({
        scroll: element.scrollWidth,
        client: element.clientWidth,
      }))
      if (fit.scroll > fit.client) {
        throw new Error(`"Dashboard" is clipped: ${fit.scroll} px of text in ${fit.client} px`)
      }
      const targets = bar.locator(`a, button`)
      const count = await targets.count()
      if (count !== 5) throw new Error(`the bar holds ${count} tabs, not five`)
      for (let index = 0; index < count; index++) {
        const box = await targets.nth(index).boundingBox()
        if (!box || box.width < 44 || box.height < 44) {
          throw new Error(`tab ${index + 1} is ${box?.width} by ${box?.height} px`)
        }
      }
      // The focus ring sits 2 px outside a tab and is 2 px wide, so the outer tabs keep 4 px from
      // the page's edges, or their ring is cut off there.
      const first = await targets.first().boundingBox()
      const last = await targets.last().boundingBox()
      if (!first || !last || first.x < 4 || last.x + last.width > pageWidth - 4) {
        throw new Error(
          `the outer tabs leave no room for their focus ring: ${first?.x} px on the ` +
            `left, ${last ? pageWidth - last.x - last.width : undefined} px on the right`,
        )
      }
      await page.setViewportSize({ width: 375, height: 844 })
      const narrow = await label.evaluate((element) => element.scrollWidth - element.clientWidth)
      if (narrow > 0) throw new Error(`"Dashboard" is clipped by ${narrow} px at 375 px (#1427)`)
      return `"Dashboard" needs ${fit.scroll} px and has ${fit.client} px; five tabs of 44 px or more`
    },
  },
  {
    name: "RailShell below md: a long tab label widens its tab at 360 px, tabs stay equal at " +
      "390 px, and no tab takes more than 2/5 of a five-tab bar",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 360, height: 844 })
      const bar = (await railFrameAlone(page)).locator(`[data-e2e="rail-shell-tabbar"]`)
      await bar.scrollIntoViewIfNeeded()
      // The window's scrollbar takes about 15 px off the page, which a phone's overlay scrollbar
      // does not: "Transactions" fits an equal fifth of a full 360 px bar with no pixel to spare,
      // so only the narrower page shows whether a tab can grow past its fifth.
      const pageWidth = await page.evaluate(() => document.documentElement.clientWidth)
      if (pageWidth >= 360) throw new Error(`the page is ${pageWidth} px, with no scrollbar`)
      const list = bar.locator(`ul`)
      const slots = list.locator(`:scope > li`)
      // The first tab is an outer one, whose 4 px edge leaves its label the least room.
      const label = bar.getByRole("link", { name: "Dashboard" }).getByText("Dashboard")
      const measure = () =>
        page.evaluate(() => {
          const list = document.querySelector(`[data-e2e="rail-shell-tabbar"] ul`)
          if (!list) throw new Error("the tab bar has no list")
          const span = list.querySelector("[data-e2e-long-label]")
          return {
            bar: list.clientWidth,
            // The last tab's end past the bar's: its badge may poke out, so not `scrollWidth`.
            overflow: (list.lastElementChild?.getBoundingClientRect().right ?? 0) -
              list.getBoundingClientRect().right,
            label: { scroll: span?.scrollWidth ?? 0, client: span?.clientWidth ?? 0 },
            slots: [...list.children].map((slot) => slot.getBoundingClientRect().width),
            targets: [...list.querySelectorAll(":scope > li > :is(a, button)")]
              .map((target) => target.getBoundingClientRect().width),
          }
        })
      if (await slots.count() !== 5) throw new Error(`the bar holds ${await slots.count()} tabs`)

      await label.evaluate((span) => {
        span.textContent = "Transactions"
        span.setAttribute("data-e2e-long-label", "")
      })
      const narrow = await measure()
      if (narrow.label.scroll > narrow.label.client) {
        throw new Error(
          `"Transactions" is clipped at 360 px: ${narrow.label.scroll} px of text in ` +
            `${narrow.label.client} px`,
        )
      }
      if (narrow.targets.some((width) => width < 44)) {
        throw new Error(`a tab is under 44 px at 360 px: ${narrow.targets.join(", ")}`)
      }

      await page.setViewportSize({ width: 390, height: 844 })
      const wide = await measure()
      // The outer `<li>`s are 3 px wider for their focus ring's edge, so the tabs inside compare.
      if (Math.max(...wide.targets) - Math.min(...wide.targets) > 1) {
        throw new Error(`the tabs are unequal at 390 px: ${wide.targets.join(", ")}`)
      }

      // The other four tabs never shrink below their own words, about 170 px in this demo, so
      // beside a tab capped at 2/5 of the bar they fit a bar of 285 px or more, as this 375 px one.
      await bar.locator(`[data-e2e-long-label]`).evaluate((span) =>
        span.textContent = "W".repeat(200)
      )
      const worst = await measure()
      if (worst.slots[0] > worst.bar * 2 / 5 + 0.5 || worst.overflow > 0.5) {
        throw new Error(
          `a 200-letter label takes ${worst.slots[0]} px of a ${worst.bar} px bar, ` +
            `${worst.overflow} px past its end`,
        )
      }
      if (worst.label.scroll <= worst.label.client) {
        throw new Error("a 200-letter label is not truncated")
      }
      return `360 px: "Transactions" ${narrow.label.scroll}/${narrow.label.client} px, tabs ` +
        `${narrow.slots.map(Math.round).join(", ")}; 390 px: tabs ` +
        `${wide.slots.map(Math.round).join(", ")}; 200 letters: ${Math.round(worst.slots[0])} ` +
        `of ${worst.bar} px, others ${worst.slots.slice(1).map(Math.round).join(", ")}`
    },
  },
  {
    name: "RailShell below md: beside a 200-letter tab label on a 320 px page, every other tab " +
      "stays a 44 px target and a one-digit or 99+ badge on the last tab moves just inside it, " +
      "scrolling nothing",
    pageId: "system",
    run: async (page) => {
      const bar = (await railFrameAlone(page)).locator(`[data-e2e="rail-shell-tabbar"]`)
      await pageOfWidth(page, 320)
      await bar.scrollIntoViewIfNeeded()
      const slots = bar.locator(`ul > li`)
      if (await slots.count() !== 5) throw new Error(`the bar holds ${await slots.count()} tabs`)
      await bar.getByRole("link", { name: "Dashboard" }).getByText("Dashboard").evaluate((span) =>
        span.textContent = "W".repeat(200)
      )
      const reports = [await lastTabBeside200Letters(page)]
      // The demo's More tab counts 3. For "99+", the widest text a badge shows, swap in the text
      // and the class `CounterBadge` draws for a count above 99 (`system/rail.test.tsx` holds it).
      await bar.locator(`[data-e2e="rail-shell-more"] [data-e2e="rail-shell-counter"]`).evaluate(
        (badge) => {
          badge.textContent = "99+"
          badge.classList.replace(
            "[li:last-child>*>&]:start-[min(50%,100%_-_1.75rem)]",
            "[li:last-child>*>&]:start-[min(50%,100%_-_2.25rem)]",
          )
        },
      )
      reports.push(await lastTabBeside200Letters(page))
      return reports.join("; ")
    },
  },
  {
    name: "RailShell below md: a counter badge on a tab before the last sits 8 px past its " +
      "tab's centre, on its icon's corner, at 360 and 320 px and on a 44 px tab",
    pageId: "system",
    run: async (page) => {
      const bar = (await railFrameAlone(page)).locator(`[data-e2e="rail-shell-tabbar"]`)
      const reports: string[] = []
      // The last pass narrows Notes to a 44 px target with a 200-letter label in the first tab.
      for (const [width, long] of [[360, false], [320, false], [320, true]] as const) {
        await pageOfWidth(page, width)
        await bar.scrollIntoViewIfNeeded()
        if (long) {
          await bar.getByRole("link", { name: "Dashboard" }).getByText("Dashboard").evaluate(
            (span) => span.textContent = "W".repeat(200),
          )
        }
        // The demo's Notes tab, the fourth of five, counts 5.
        const notes = bar.getByRole("link", { name: "Notes, 5" })
        const tab = await notes.boundingBox()
        const badge = await notes.locator(`[data-e2e="rail-shell-counter"]`).boundingBox()
        if (!tab || !badge) throw new Error("the Notes tab or its badge is not drawn")
        const past = badge.x - (tab.x + tab.width / 2)
        const report = `at ${width} px${long ? " beside 200 letters" : ""} the badge starts ` +
          `${past} px past its ${tab.width} px tab's centre`
        if (Math.abs(past - 8) > 0.5) throw new Error(report)
        reports.push(report)
      }
      return reports.join("; ")
    },
  },
  {
    name: 'RailShell below md: "Dashboard" beside "Subscriptions" on a 320 px page keep a ' +
      "visible gap between their words",
    pageId: "system",
    run: async (page) => {
      const bar = (await railFrameAlone(page)).locator(`[data-e2e="rail-shell-tabbar"]`)
      // At 320 px both tabs shrink to their own word, so the gap is only what keeps them apart.
      // On a wider page "Dashboard" gets a share with room to spare, which widens the gap anyway.
      await pageOfWidth(page, 320)
      await bar.scrollIntoViewIfNeeded()
      await bar.getByRole("link", { name: "Projects" }).getByText("Projects").evaluate((span) =>
        span.textContent = "Subscriptions"
      )
      // The text's own extent, through a Range, not the label's box, whose padding is the gap.
      const words = await page.evaluate(() =>
        [...document.querySelectorAll(`[data-e2e="rail-shell-tabbar"] li:nth-child(-n+2) a span`)]
          .filter((span) => span.childElementCount === 0 && span.textContent?.trim())
          .map((span) => {
            const range = document.createRange()
            range.selectNodeContents(span)
            const text = range.getBoundingClientRect()
            return {
              text: span.textContent,
              left: text.left,
              right: text.right,
              clipped: span.scrollWidth > span.clientWidth,
            }
          })
      )
      if (words.length !== 2) throw new Error(`found ${JSON.stringify(words)}, not two labels`)
      const gap = words[1].left - words[0].right
      const report = `${words.map((word) => word.text).join(" and ")} sit ${gap} px apart`
      if (words.some((word) => word.clipped)) throw new Error(`a label truncates: ${report}`)
      // 1 px of each `<li>` and 1 px of each label: 4 px, with half a pixel for rounding.
      if (gap < 3.5) throw new Error(report)
      return report
    },
  },
  {
    name: "RailShell: the icon rail with its slots passes axe in dark mode",
    pageId: "system",
    colorScheme: "dark",
    run: async (page) => {
      await page.setViewportSize({ width: 900, height: 900 })
      return await axeCleanIn(page, `${RAIL} [data-e2e="rail-shell-column"]`)
    },
  },
  {
    name: "RailShell: the focus ring of an entry and of the account menu's trigger stands 3:1 or " +
      "more off the rail, as do the primary action's edge, a counter badge and the demo's " +
      "notifications badge (#1427), in light, dark and ink at 900 and 1440 px, and axe passes there",
    pageId: "system",
    run: async (page) => {
      // Entries ease their colours, the ring's among them; without motion every colour read below
      // is the one that stays, not a step of the transition.
      await page.emulateMedia({ reducedMotion: "reduce" })
      const column = rail(page, "rail-shell-column")
      const failures: string[] = []
      const results: string[] = []
      for (const palette of ["light", "dark", "ink"] as const) {
        await drawRailPalette(page, palette)
        for (const width of [900, 1440]) {
          const where = `${palette} ${width} px`
          await page.setViewportSize({ width, height: 900 })
          await column.scrollIntoViewIfNeeded()
          // Keyboard focus, so `:focus-visible` holds: onto Projects, the first entry not current.
          const entries = column.locator(`[data-e2e="rail-shell-entry"]`)
          await entries.nth(1).focus()
          await page.keyboard.press("Tab")
          const ring = await contrastsAgainst(column, { "entry ring": [":focus", "focus-ring"] })
          await column.locator(`[data-e2e="rail-shell-demo-account-menu-rail"]`).focus()
          await page.keyboard.press("Shift+Tab")
          await page.keyboard.press("Tab")
          const accountRing = await contrastsAgainst(column, {
            "account ring": [":focus", "focus-ring"],
          })
          // The primary action is the first entry. Its edge is its fill, or its border where one is
          // drawn; a border of no width has a colour too, so only a drawn one counts.
          const fills = await contrastsAgainst(column, {
            "primary fill": [`[data-e2e="rail-shell-entry"]`, "background-color"],
            "primary border": [`[data-e2e="rail-shell-entry"]`, "border-top-color"],
            "badge": [`[data-e2e="rail-shell-counter"]`, "background-color"],
            "notifications badge": [
              `[data-e2e="rail-shell-demo-notifications-rail"] > span:last-child`,
              "background-color",
            ],
          })
          const borderWidth = await entries.first().evaluate((element) =>
            parseFloat(getComputedStyle(element).borderTopWidth)
          )
          const measured = {
            ...ring,
            ...accountRing,
            badge: fills.badge,
            "notifications badge": fills["notifications badge"],
            "primary edge": Math.max(
              fills["primary fill"],
              borderWidth >= 1 ? fills["primary border"] : 1,
            ),
          }
          try {
            expectContrast(measured, 3, where)
            await axeCleanIn(page, `${RAIL} [data-e2e="rail-shell-column"]`)
          } catch (error) {
            failures.push(error instanceof Error ? error.message : String(error))
          }
          results.push(
            `${where}: ${Object.entries(measured).map(([k, v]) => `${k} ${v}`).join(", ")}`,
          )
        }
      }
      if (failures.length > 0) throw new Error(failures.join(" | "))
      return results.join("; ")
    },
  },
  {
    name: "RailShell in the 72 px rail: the current entry is a filled cell with no bar, in a " +
      "different text colour and fill from a hovered entry, each fill unlike the rail's, in " +
      "light, dark and ink; under forced colours an outline marks it",
    pageId: "system",
    run: async (page) => {
      // The hovered fill eases in; without motion it is read at its end, not on its way there.
      await page.emulateMedia({ reducedMotion: "reduce" })
      await page.setViewportSize({ width: 900, height: 900 })
      const column = rail(page, "rail-shell-column")
      const results: string[] = []
      const current = column.locator(`[aria-current="page"]`)
      for (const palette of ["light", "dark", "ink"] as const) {
        await drawRailPalette(page, palette)
        await column.scrollIntoViewIfNeeded()
        const idle = column.getByRole("link", { name: "Stats", exact: true })
        await idle.hover()
        const look = (entry: Locator) =>
          entry.evaluate((element) => {
            const style = getComputedStyle(element)
            return `${style.backgroundColor} / ${style.color}`
          })
        const [hovered, chosen] = await Promise.all([look(idle), look(current)])
        const [hoveredFill, hoveredText] = hovered.split(" / ")
        const [chosenFill, chosenText] = chosen.split(" / ")
        if (hoveredFill === chosenFill || hoveredText === chosenText) {
          throw new Error(`${palette}: the hovered entry (${hovered}) looks like the current one`)
        }
        // Each fill must stand apart from the rail itself, or the cell does not show at all.
        const railFill = await column.evaluate((element) =>
          getComputedStyle(element).backgroundColor
        )
        for (const [what, fill] of [["hovered", hoveredFill], ["current", chosenFill]]) {
          if (fill === railFill) throw new Error(`${palette}: the ${what} fill is the rail's`)
        }
        const bar = await current.evaluate((element) =>
          getComputedStyle(element, "::before").content
        )
        if (bar !== "none" && bar !== "normal") {
          throw new Error(`${palette}: a bar is drawn: ${bar}`)
        }
        results.push(`${palette}: current ${chosen}, hovered ${hovered}`)
      }
      const plain = await current.evaluate((element) => getComputedStyle(element).outlineStyle)
      await page.emulateMedia({ forcedColors: "active" })
      const forced = await current.evaluate((element) => {
        const style = getComputedStyle(element)
        return { style: style.outlineStyle, width: style.outlineWidth }
      })
      if (plain !== "none" || forced.style !== "solid" || forced.width !== "2px") {
        throw new Error(`outline ${plain} normally, ${forced.style} ${forced.width} when forced`)
      }
      results.push(`forced colours: a ${forced.width} ${forced.style} outline`)
      return results.join("; ")
    },
  },
  {
    name: "RailShell in the 72 px rail: after Escape hides a hovered entry's tooltip, hovering " +
      "another entry shows that entry's tooltip",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 900, height: 900 })
      const column = rail(page, "rail-shell-column")
      await column.scrollIntoViewIfNeeded()
      const projects = column.getByRole("link", { name: "Projects", exact: true })
      const stats = column.getByRole("link", { name: "Stats", exact: true })
      const tip = tipOf
      await projects.hover()
      await tip(projects).waitFor({ state: "visible" })
      await page.keyboard.press("Escape")
      await tip(projects).waitFor({ state: "hidden" })
      await stats.hover()
      await tip(stats).waitFor({ state: "visible" })
      return "Stats' tooltip shown after Escape hid Projects'"
    },
  },
  {
    name: "Rail: a tooltip waits 300 ms under a resting pointer and none on keyboard focus, " +
      "Escape hides it, and moving on brings the next one back",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await inCard(page, RAIL_CARD, "rail-demo-variant-icons").check()
      const column = inCard(page, RAIL_CARD, "rail-shell-column")
      await column.scrollIntoViewIfNeeded()
      const tools = column.getByRole("link", { name: "Tools", exact: true })
      const writing = column.getByRole("link", { name: "Writing", exact: true })
      const delay = (entry: Locator) =>
        tipOf(entry).evaluate((tip) => getComputedStyle(tip).transitionDelay)
      await tools.hover()
      await tipOf(tools).waitFor({ state: "visible" })
      const hoverDelay = await delay(tools)
      if (!hoverDelay.split(", ").every((value) => value === "0.3s")) {
        throw new Error(`a hovered cell's tooltip waits ${hoverDelay}, not 0.3s`)
      }
      await page.keyboard.press("Escape")
      await tipOf(tools).waitFor({ state: "hidden" })
      await page.mouse.move(1200, 10)
      await writing.focus()
      await page.keyboard.press("Shift+Tab")
      await page.keyboard.press("Tab")
      await tipOf(writing).waitFor({ state: "visible" })
      const focusDelay = await delay(writing)
      if (!focusDelay.split(", ").every((value) => value === "0s")) {
        throw new Error(`a focused cell's tooltip waits ${focusDelay}, not 0s`)
      }
      await tools.hover()
      await tipOf(tools).waitFor({ state: "visible" })
      await expectVisible(tipOf(writing), false, "the previously focused hint")
      await tipOf(tools).hover()
      await expectVisible(tipOf(tools), true, "the hint under the pointer")
      await page.keyboard.press("Shift+Tab")
      await page.keyboard.press("Tab")
      await tipOf(writing).waitFor({ state: "visible" })
      await expectVisible(tipOf(tools), false, "the previously hovered hint")
      await page.keyboard.press("Escape")
      await tipOf(writing).waitFor({ state: "hidden" })
      if (!(await writing.evaluate((element) => element === document.activeElement))) {
        throw new Error("Escape moved focus off the cell")
      }
      await page.keyboard.press("Shift+Tab")
      const before = column.locator(`[data-e2e="rail-shell-entry"]:focus`)
      await tipOf(before).waitFor({ state: "visible" })
      return `hover waits ${hoverDelay}, focus ${focusDelay}`
    },
  },
  {
    name: "Rail: a tooltip disappears at once when the pointer leaves its cell, with no fade out",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await inCard(page, RAIL_CARD, "rail-demo-variant-icons").check()
      const column = inCard(page, RAIL_CARD, "rail-shell-column")
      await column.scrollIntoViewIfNeeded()
      const tools = column.getByRole("link", { name: "Tools", exact: true })
      await tools.hover()
      await tipOf(tools).waitFor({ state: "visible" })
      // Let the 150 ms fade in end, so the leave starts from a fully shown tooltip.
      await page.waitForFunction(
        (tip) => getComputedStyle(tip).opacity === "1" && tip.getAnimations().length === 0,
        await tipOf(tools).elementHandle(),
      )
      await page.mouse.move(1200, 10)
      // A fade out would still show it here, or run as an animation, or at least have a duration:
      // the duration does not depend on how fast this read arrives.
      const left = await tipOf(tools).evaluate((tip) => {
        const style = getComputedStyle(tip)
        const fades = tip.getAnimations().length
        return `${style.visibility} ${style.opacity}, ${fades} fades, ${style.transitionDuration}`
      })
      if (left !== "hidden 0, 0 fades, 0s") throw new Error(`right after the pointer left: ${left}`)
      return `right after the pointer left: ${left}`
    },
  },
  {
    name: "Rail: an entry's focus ring shows in its final colour at once, not after a fade",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await inCard(page, RAIL_CARD, "rail-demo-variant-icons").check()
      const column = inCard(page, RAIL_CARD, "rail-shell-column")
      await column.scrollIntoViewIfNeeded()
      const entries = column.locator(`[data-e2e="rail-shell-entry"]`)
      await entries.nth(1).focus()
      await page.keyboard.press("Tab")
      const focused = column.locator(`[data-e2e="rail-shell-entry"]:focus`)
      // A fade would show as a running animation or a transition on the outline with a duration,
      // and either would leave the colour short of the ring's: no wait decides any of it.
      const seen = await focused.evaluate((element) => {
        const probe = element.appendChild(document.createElement("span"))
        probe.style.color = "var(--color-ring)"
        const ring = getComputedStyle(probe).color
        probe.remove()
        const style = getComputedStyle(element)
        const durations = style.transitionDuration.split(", ")
        const fades = style.transitionProperty.split(", ").filter((property, index) =>
          ["all", "outline", "outline-color"].includes(property) &&
          parseFloat(durations[index % durations.length]) > 0
        )
        return {
          outline: style.outlineColor,
          ring,
          animations: element.getAnimations().length,
          fades,
        }
      })
      const text = `outline ${seen.outline}, ring ${seen.ring}, ${seen.animations} animations, ` +
        `outline transitions [${seen.fades.join(", ")}]`
      if (seen.outline !== seen.ring || seen.animations > 0 || seen.fades.length > 0) {
        throw new Error(`right after focus: ${text}`)
      }
      return `right after focus: ${text}`
    },
  },
  {
    name: "Rail: an entry with a key shortcut announces it and shows it in its tooltip, and the " +
      "key the demo binds goes there",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await inCard(page, RAIL_CARD, "rail-demo-variant-icons").check()
      const column = inCard(page, RAIL_CARD, "rail-shell-column")
      await column.scrollIntoViewIfNeeded()
      const writing = column.getByRole("link", { name: "Writing", exact: true })
      const shortcuts = await writing.getAttribute("aria-keyshortcuts")
      if (shortcuts !== "W") throw new Error(`Writing announces ${shortcuts}, not W`)
      const work = column.getByRole("link", { name: "Work", exact: true })
      if (await work.getAttribute("aria-keyshortcuts") !== null) {
        throw new Error("Work announces a shortcut it does not have")
      }
      await writing.hover()
      await tipOf(writing).waitFor({ state: "visible" })
      const tip = (await tipOf(writing).textContent())?.trim()
      if (tip !== "Writing (W)") throw new Error(`Writing's tooltip reads ${tip}`)
      await page.mouse.move(1200, 10)
      await page.keyboard.press("w")
      await column.locator(`a[aria-current="page"]`).filter({ hasText: "Writing" }).waitFor()
      return `aria-keyshortcuts ${shortcuts}, tooltip ${tip}`
    },
  },
  {
    name: "Rail demo: W goes to Writing only while focus is inside the example",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      type Watched = typeof globalThis & { railDemoPresses: boolean[] }
      // On `window`, in the bubbling phase: it runs after every listener on the page.
      await page.evaluate(() => {
        const presses: boolean[] = []
        ;(globalThis as Watched).railDemoPresses = presses
        addEventListener("keydown", (event) => {
          if (event.key === "w") presses.push(event.defaultPrevented)
        })
      })
      const current = inCard(page, RAIL_CARD, "rail-demo-current")
      const pressW = async (where: string, taken: boolean, goesTo: string) => {
        await page.keyboard.press("w")
        const presses = await page.evaluate(() => (globalThis as Watched).railDemoPresses.splice(0))
        if (presses.length !== 1 || presses[0] !== taken) {
          throw new Error(`${where}: defaultPrevented per W keydown [${presses}], not [${taken}]`)
        }
        if (!taken) await hold(100)
        await current.filter({ hasText: new RegExp(`^${goesTo}$`) }).waitFor()
      }

      const outside = inCard(page, "#demo-RailShell", "rail-shell-demo-add-event")
      await outside.focus()
      const isOutside = await outside.evaluate((element) =>
        element === document.activeElement && !element.closest('#demo-Rail, [data-e2e="rail-demo"]')
      )
      if (!isOutside) throw new Error("the RailShell card's button is not focused outside the demo")
      await pressW("on a button outside the example", false, "work")
      await outside.blur()
      if (!(await page.evaluate(() => document.activeElement === document.body))) {
        throw new Error("something still has focus after the blur")
      }
      await pressW("with nothing focused", false, "work")

      await inCard(page, RAIL_CARD, "rail-demo-variant-labels").focus()
      await pressW("on the demo's radio", true, "writing")
      const work = inCard(page, RAIL_CARD, "rail-shell-column")
        .getByRole("link", { name: "Work", exact: true })
      await work.click()
      await current.filter({ hasText: /^work$/ }).waitFor()
      await work.focus()
      await pressW("on a rail link", true, "writing")
      return "outside and unfocused presses left alone; radio and rail link presses go to writing"
    },
  },
  {
    name: "Rail labels: an entry's key shortcut shows under its label inside the cell on a fine " +
      "pointer, keeps contrast on the current entry, and hides on a coarse pointer",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await inCard(page, RAIL_CARD, "rail-demo-variant-labels").check()
      const column = inCard(page, RAIL_CARD, "rail-shell-column")
      await column.scrollIntoViewIfNeeded()
      const writing = column.getByRole("link", { name: "Writing", exact: true })
      const hint = writing.locator("[data-rail-key-hint]")
      if (!(await page.evaluate(() => matchMedia("(pointer: fine)").matches))) {
        throw new Error("the browser's main pointer is not fine")
      }
      // Current, so the hint sits on the selected fill, where its contrast is closest.
      await writing.click()
      await column.locator(`a[aria-current="page"]`).filter({ hasText: "Writing" }).waitFor()
      await hint.waitFor({ state: "visible" })
      const text = (await hint.textContent())?.trim()
      if (text !== "W") throw new Error(`the hint reads ${text}, not W`)
      const [cell, label, key] = await Promise.all([
        writing.boundingBox(),
        writing.getByText("Writing", { exact: true }).boundingBox(),
        hint.locator("kbd").boundingBox(),
      ])
      if (!cell || !label || !key) throw new Error("the cell, label or hint has no box")
      if (key.y < label.y + label.height) throw new Error("the hint is not under the label")
      if (key.x < cell.x || key.x + key.width > cell.x + cell.width) {
        throw new Error(`the hint spans x ${key.x}–${key.x + key.width}, past the cell`)
      }
      const axe = await axeCleanIn(page, `${RAIL_CARD} [data-e2e="rail-shell-column"]`)
      const session = await page.context().newCDPSession(page)
      await session.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 })
      if (!(await page.evaluate(() => matchMedia("(pointer: coarse)").matches))) {
        throw new Error("touch emulation did not make the pointer coarse")
      }
      await hint.waitFor({ state: "hidden" })
      return `hint "${text}" under the label inside the cell; ${axe}; hidden on a coarse pointer`
    },
  },
  {
    name: "Rail: a backdrop tap closes the sheet with no script, through closedby alone",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      // A clone carries the server-rendered attributes and none of the component's listeners, so
      // only the platform can close it.
      await inCard(page, RAIL_CARD, "rail-shell-dialog").evaluate((sheet: HTMLDialogElement) => {
        const clone = sheet.cloneNode(true) as HTMLDialogElement
        clone.id = "e2e-sheet-clone"
        document.body.append(clone)
        clone.showModal()
      })
      const clone = page.locator("#e2e-sheet-clone")
      if (!(await clone.evaluate((sheet: HTMLDialogElement) => sheet.open))) {
        throw new Error("the cloned sheet did not open")
      }
      // The sheet sits at the bottom; the window's top-left corner is backdrop.
      await page.mouse.click(8, 8)
      const open = await clone.evaluate((sheet: HTMLDialogElement) => {
        const open = sheet.open
        sheet.remove()
        return open
      })
      if (open) throw new Error("a backdrop tap left the script-free sheet open")
      return "the script-free sheet closed on a backdrop tap"
    },
  },
  {
    name: "AppShell: the first hover on a cell waits 300 ms too — its tooltip shows no sooner " +
      "than 250 ms after the pointer enters",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const column = inCard(page, APP, "rail-shell-column")
      await column.scrollIntoViewIfNeeded()
      const projects = column.getByRole("link", { name: "Projects", exact: true })
      // Never hovered before in this page: the tooltip has not been shown once.
      const delay = await firstHoverDelay(page, projects, tipOf(projects))
      if (delay === null) throw new Error("the first hover never showed the tooltip")
      if (delay < 250) {
        throw new Error(`the first hover showed the tooltip after ${Math.round(delay)} ms`)
      }
      return `shown ${Math.round(delay)} ms after the pointer entered`
    },
  },
  {
    name: "AppShell: a switcher in a RailCell gets an entry's tooltip — after 300 ms on a first " +
      "hover, at once on keyboard focus, in the same place, bubble and focus ring",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const column = inCard(page, APP, "rail-shell-column")
      const state = inCard(page, APP, "app-shell-demo-switcher-state")
      await state.selectOption("loading")
      await inCard(page, APP, "app-shell-demo-switcher-cell").waitFor({ state: "detached" })
      await state.selectOption("ready")
      await column.scrollIntoViewIfNeeded()
      const cell = inCard(page, APP, "app-shell-demo-switcher-cell")
      const trigger = inCard(page, APP, "app-shell-demo-switcher")
      const tip = cell.locator(`[data-e2e="rail-shell-tooltip"]`)
      // Never hovered before in this page: the tooltip has not been shown once.
      const delay = await firstHoverDelay(page, trigger, tip)
      if (delay === null) throw new Error("the switcher's first hover never showed its tooltip")
      if (delay < 250) {
        throw new Error(
          `the switcher's first hover showed its tooltip after ${Math.round(delay)} ms`,
        )
      }
      await page.keyboard.press("Escape")
      await tip.waitFor({ state: "hidden" })
      await page.mouse.move(1400, 10)

      const look = (locator: Locator) =>
        locator.evaluate((element) => {
          const box = element.getBoundingClientRect()
          const bubble = getComputedStyle(element.firstElementChild as Element)
          return {
            x: box.x,
            delay: getComputedStyle(element).transitionDelay,
            bubble: [
              bubble.backgroundColor,
              bubble.color,
              bubble.fontWeight,
              bubble.boxShadow,
            ].join(" / "),
          }
        })
      const ring = (locator: Locator) =>
        locator.evaluate((element) => {
          const style = getComputedStyle(element)
          return `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`
        })
      // An entry eases its colours, its ring's among them, so without motion the rings are read at
      // their end rather than on their way there.
      await page.emulateMedia({ reducedMotion: "reduce" })
      // Keyboard focus, so `:focus-visible` holds, on the switcher and then on the first entry.
      const entry = column.locator(`[data-e2e="rail-shell-entry"]`).first()
      await trigger.focus()
      await page.keyboard.press("Tab")
      await page.keyboard.press("Shift+Tab")
      await tip.waitFor({ state: "visible" })
      const [switcher, switcherRing] = await Promise.all([look(tip), ring(trigger)])
      await page.keyboard.press("Tab")
      const entryTip = tipOf(entry)
      await entryTip.waitFor({ state: "visible" })
      const [entryLook, entryRing] = await Promise.all([look(entryTip), ring(entry)])
      if (!switcher.delay.split(", ").every((value) => value === "0s")) {
        throw new Error(`the focused switcher's tooltip waits ${switcher.delay}, not 0s`)
      }
      if (Math.abs(switcher.x - entryLook.x) > 0.5) {
        throw new Error(
          `the switcher's tooltip starts at x ${switcher.x}, an entry's ${entryLook.x}`,
        )
      }
      if (switcher.bubble !== entryLook.bubble) {
        throw new Error(
          `the switcher's bubble is ${switcher.bubble}, an entry's ${entryLook.bubble}`,
        )
      }
      if (switcherRing !== entryRing || !switcherRing.startsWith("solid 2px")) {
        throw new Error(`the switcher's focus ring is ${switcherRing}, an entry's ${entryRing}`)
      }
      return `tooltip at x ${switcher.x}, ${switcher.bubble}; ring ${switcherRing}`
    },
  },
  {
    name: "AppShell on a touch screen at 1024 px: a label wraps only between words, and " +
      '"Notifications" and the connection\'s "Reconnecting…" never break between two letters and ' +
      "fit centred inside the column, cut with an ellipsis where they cannot be hyphenated; at " +
      "390 px the strip above the tab bar holds the whole word",
    pageId: "system",
    run: async (page) => {
      const session = await page.context().newCDPSession(page)
      await session.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 })
      await page.setViewportSize({ width: 1024, height: 900 })
      if (!(await page.evaluate(() => matchMedia("(hover: none)").matches))) {
        throw new Error("touch emulation did not make the screen (hover: none)")
      }
      await inCard(page, APP, "app-shell-demo-connection").selectOption("reconnecting")
      await inCard(page, APP, "app-shell-connection").waitFor({ state: "attached" })
      const column = inCard(page, APP, "rail-shell-column")
      await column.scrollIntoViewIfNeeded()
      const projects = column.getByRole("link", { name: "Projects", exact: true })
      await projects.focus()
      await page.keyboard.press("Shift+Tab")
      await page.keyboard.press("Tab")
      await projects.and(page.locator(":focus-visible")).waitFor()
      await expectVisible(tipOf(projects), false, "a keyboard hint on a touch screen")
      const labels = column.locator("[data-rail-cell] span").filter({ hasNotText: /\s/ })
      const words = await labels.evaluateAll((spans) =>
        spans.filter((span) =>
          span.childElementCount === 0 && span.checkVisibility({ visibilityProperty: true })
        ).map((span) => {
          const text = span.textContent ?? ""
          const tops = new Set<number>()
          for (let index = 0; index < text.length; index++) {
            const range = document.createRange()
            range.setStart(span.firstChild!, index)
            range.setEnd(span.firstChild!, index + 1)
            const rect = range.getClientRects()[0]
            if (rect) tops.add(Math.round(rect.top))
          }
          const style = getComputedStyle(span)
          // Only hyphenation may break a word: no overflow-wrap or word-break that splits it bare.
          const hyphenOnly = style.hyphens === "auto" && style.overflowWrap === "normal" &&
            style.wordBreak === "normal"
          return { text, lines: tops.size, hyphenOnly }
        })
      )
      const fits: string[] = []
      for (const label of ["Notifications", "Reconnecting…"]) {
        if (!words.some((word) => word.text === label)) {
          throw new Error(`no visible "${label}" label among ${words.length}`)
        }
        // The word must sit inside the column, centred on its cell, not run into the border. A
        // word wider than the label, where the browser has no dictionary to hyphenate it, is cut
        // by the label's box and ends in an ellipsis.
        // `first()`: the connection's tooltip repeats its word, after the label.
        const fit = await column.getByText(label, { exact: true }).first().evaluate((span) => {
          const range = document.createRange()
          range.selectNodeContents(span)
          const text = range.getBoundingClientRect()
          const box = span.getBoundingClientRect()
          const style = getComputedStyle(span)
          const cut = text.width > box.width + 0.5
          const shown = cut ? box : text
          const cell = span.parentElement!.getBoundingClientRect()
          const edge = span.closest("aside")!.getBoundingClientRect()
          const offCentre = Math.abs((shown.left + shown.right) / 2 - (cell.left + cell.right) / 2)
          return {
            inside: shown.left >= edge.left && shown.right <= edge.right - 1,
            ellipsis: !cut || (style.overflowX === "hidden" && style.textOverflow === "ellipsis"),
            offCentre: Math.round(offCentre * 10) / 10,
            seen: `${cut ? "cut " : ""}text ${shown.left}–${shown.right}, ` +
              `column ${edge.left}–${edge.right}`,
          }
        })
        if (!fit.inside || !fit.ellipsis || fit.offCentre > 1) {
          throw new Error(`"${label}" does not fit: ${fit.seen}, ${fit.offCentre} px off centre`)
        }
        fits.push(`${label}: ${fit.seen}`)
      }
      const split = words.filter((word) => word.lines > 1 && !word.hyphenOnly)
      if (split.length > 0) {
        throw new Error(
          `split between letters with no hyphen: ${split.map((word) => word.text).join(", ")}`,
        )
      }
      // Below md the column is hidden and the connection is a strip above the tab bar.
      await page.setViewportSize({ width: 390, height: 844 })
      const strip = inCard(page, APP, "app-shell-offline-strip")
      await strip.scrollIntoViewIfNeeded()
      const phone = await strip.evaluate((element) => {
        const range = document.createRange()
        range.selectNodeContents(element)
        const text = range.getBoundingClientRect()
        const box = element.getBoundingClientRect()
        return {
          inside: element.textContent === "Reconnecting…" && text.left >= box.left &&
            text.right <= box.right && box.right <= innerWidth,
          seen:
            `"${element.textContent}" ${text.left}–${text.right}, strip ${box.left}–${box.right}`,
        }
      })
      if (!phone.inside) throw new Error(`the phone strip does not hold the word: ${phone.seen}`)
      return words.map((word) => `${word.text} on ${word.lines} line(s)`).join(", ") +
        `; ${fits.join("; ")}; at 390 px ${phone.seen}`
    },
  },
  {
    name: "AppShell offline strip at 390 px: opaque bg-surface backing blocks scrolling content " +
      "and keeps 4.5:1 contrast in light, dark and ink",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await inCard(page, APP, "app-shell-demo-connection").selectOption("reconnecting")
      const demo = inCard(page, APP, "app-shell-demo")
      const strip = inCard(page, APP, "app-shell-offline-strip")
      await strip.waitFor()
      await demo.scrollIntoViewIfNeeded()
      await demo.evaluate((container) => {
        const content = container.querySelector('[data-e2e="app-shell-content"]')
        if (!content) throw new Error("missing app-shell-content")
        const probe = document.createElement("div")
        probe.setAttribute("data-e2e", "scroll-probe")
        probe.style.fontSize = "24px"
        probe.style.fontWeight = "700"
        probe.style.lineHeight = "1.4"
        probe.textContent = Array.from(
          { length: 30 },
          (_, index) => `Scrolling content line ${index + 1} `.repeat(2),
        ).join(" ")
        content.append(probe)
        container.scrollTop = Math.floor(container.scrollHeight / 2)
      })
      await strip.evaluate((element) => {
        const box = element.getBoundingClientRect()
        const hit = document.elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        if (!hit.includes(element)) throw new Error("offline strip is not hit-testable")
        if (!hit.some((node) => node.getAttribute("data-e2e") === "scroll-probe")) {
          throw new Error("scrolling probe text is not behind the offline strip")
        }
      })
      const failures: string[] = []
      const results: string[] = []
      for (const palette of ["light", "dark", "ink"] as const) {
        await drawRailPalette(page, palette)
        await demo.evaluate((container, isLight) => {
          const probe = container.querySelector<HTMLElement>('[data-e2e="scroll-probe"]')
          if (probe) probe.style.color = isLight ? "#000000" : "#ffffff"
        }, palette === "light")
        const read = await strip.evaluate((element) => {
          const dock = element.closest('[data-e2e="rail-shell-dock"]')
          if (!dock) throw new Error("offline strip is outside rail-shell-dock")
          const tabBar = dock.querySelector('[data-e2e="rail-shell-tabbar"]')
          if (!tabBar) throw new Error("missing rail-shell-tabbar")
          const backgrounds: string[] = []
          let node: Element | null = element
          while (node) {
            backgrounds.push(getComputedStyle(node).backgroundColor)
            if (node === dock) break
            node = node.parentElement
          }
          backgrounds.reverse()
          const wrapper = element.parentElement && element.parentElement !== dock
            ? getComputedStyle(element.parentElement).backgroundColor
            : "rgba(0, 0, 0, 0)"
          return {
            backgrounds,
            stripColor: getComputedStyle(element).color,
            tabBarBg: getComputedStyle(tabBar).backgroundColor,
            wrapperBg: wrapper,
          }
        })
        const [backing, text, tabBarRgb, wrapperRgb, overWhite, overBlack] = await paintedRgb(
          page,
          [
            read.backgrounds,
            [...read.backgrounds, read.stripColor],
            [read.tabBarBg],
            [read.wrapperBg],
            ["#ffffff", ...read.backgrounds],
            ["#000000", ...read.backgrounds],
          ],
        )
        const ratio = Math.round(contrast(text, backing) * 100) / 100
        const sameOverBoth = overWhite[0] === overBlack[0] &&
          overWhite[1] === overBlack[1] &&
          overWhite[2] === overBlack[2]
        const matchesTabBar = wrapperRgb[3] === 255 &&
          wrapperRgb[0] === tabBarRgb[0] &&
          wrapperRgb[1] === tabBarRgb[1] &&
          wrapperRgb[2] === tabBarRgb[2]
        if (backing[3] !== 255) {
          failures.push(`${palette}: backing alpha is ${backing[3]}/255, expected 255`)
        }
        if (!sameOverBoth) {
          failures.push(
            `${palette}: scrolling content bleeds through ` +
              `(over white ${overWhite.slice(0, 3)}, over black ${overBlack.slice(0, 3)})`,
          )
        }
        if (!matchesTabBar) {
          failures.push(
            `${palette}: wrapper rgba(${wrapperRgb}) does not match tab bar surface ` +
              `rgba(${tabBarRgb})`,
          )
        }
        if (ratio < 4.5) {
          failures.push(`${palette}: strip text contrast ${ratio}:1 below 4.5:1`)
        }
        results.push(`${palette}: alpha ${backing[3]}/255, contrast ${ratio}:1`)
      }
      if (failures.length > 0) throw new Error(failures.join(" | "))
      return results.join("; ")
    },
  },
  {
    name: "Rail labels: the 88 px column, where every cell prints its label under its icon and " +
      "draws no tooltip",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const column = inCard(page, RAIL_CARD, "rail-shell-column")
      await column.scrollIntoViewIfNeeded()
      const box = await column.boundingBox()
      if (!box || Math.abs(box.width - 88) > 1) throw new Error(`the column is ${box?.width} wide`)
      const work = column.getByRole("link", { name: "Work", exact: true })
      const [icon, label] = await Promise.all([
        work.locator("svg").boundingBox(),
        work.getByText("Work", { exact: true }).boundingBox(),
      ])
      if (!icon || !label || label.y < icon.y + icon.height) {
        throw new Error("the label is not drawn under the icon")
      }
      await work.hover()
      const tips = await column.locator(`[data-e2e="rail-shell-tooltip"]`).count()
      if (tips !== 0) throw new Error(`the labels variant draws ${tips} tooltips`)
      return `label at y ${label.y}, icon ends at y ${icon.y + icon.height}`
    },
  },
  // #955: a personal site's navigation carries no primary action, so the centre slot is checked
  // on the app's rail, which has one.
  ...([
    [
      "Rail below md: the primary action takes the tab bar's centre slot and More the last",
      RAIL,
      ["Dashboard", "Projects", "Write", "Notes, 5 unread", "Account, 3 unread"],
    ],
    [
      "Rail below md: a personal site's tab bar holds four destinations and More last, with no " +
      "primary action",
      RAIL_CARD,
      ["Work", "Services", "Tools", "Writing", "More"],
    ],
  ] as const).map(([name, card, wanted]): Spec => ({
    name,
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const bar = inCard(page, card, "rail-shell-tabbar")
      await bar.scrollIntoViewIfNeeded()
      const names = await bar.locator(`li > :is(a, button)`).evaluateAll((tabs) =>
        tabs.map((tab) => tab.getAttribute("aria-label") ?? tab.textContent?.trim() ?? "")
      )
      if (JSON.stringify(names) !== JSON.stringify(wanted)) {
        throw new Error(`the bar is ${JSON.stringify(names)}, not ${JSON.stringify(wanted)}`)
      }
      return names.join(", ")
    },
  })),
  {
    name: 'AppShell: a destination\'s own page is aria-current="page", and a page inside its ' +
      'section makes it aria-current="true" without claiming the page',
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const column = inCard(page, APP, "rail-shell-column")
      await column.scrollIntoViewIfNeeded()
      const notes = column.getByRole("link", { name: "Notes", exact: true })
      await notes.click()
      const state = () => notes.getAttribute("aria-current")
      if (await state() !== "page") throw new Error(`Notes is ${await state()} on its own page`)
      await inCard(page, APP, "app-shell-demo-inside").click()
      await inCard(page, APP, "app-shell-demo-current").getByText("#app-notes/42").waitFor()
      const pages = await column.locator(`[aria-current="page"]`).count()
      if (await state() !== "true" || pages !== 0) {
        throw new Error(`inside the section Notes is ${await state()}, with ${pages} pages`)
      }
      return 'Notes: "page" on #app-notes, "true" on #app-notes/42'
    },
  },
  {
    name: "AppShell below md: closing the account sheet with its close button, Escape or a " +
      "backdrop tap returns focus to the account tab",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const tab = page.locator(APP).getByRole("button", { name: "Account, 3 unread" })
      const dialog = inCard(page, APP, "rail-shell-dialog")
      await tab.scrollIntoViewIfNeeded()
      for (const how of ["close button", "Escape", "backdrop tap"] as const) {
        await tab.click()
        await dialog.waitFor({ state: "visible" })
        if (how === "Escape") await page.keyboard.press("Escape")
        // The sheet sits at the bottom; the window's top-left corner is backdrop.
        else if (how === "backdrop tap") await page.mouse.click(8, 8)
        else await inCard(page, APP, "rail-shell-close").click()
        await dialog.waitFor({ state: "hidden" })
        await tab.and(page.locator(":focus")).waitFor()
      }
      return "focus back on the account tab after the close button, Escape and a backdrop tap"
    },
  },
  {
    name: "Rail below md on a touch screen: a tap on the sheet's backdrop closes it and returns " +
      "focus to More",
    pageId: "system",
    run: async (page) => {
      const browser = page.context().browser()
      if (browser === null) throw new Error("the spec's page has no browser to open a context in")
      const context = await browser.newContext({
        hasTouch: true,
        viewport: { width: 390, height: 844 },
      })
      try {
        const tab = await context.newPage()
        await tab.goto(page.url())
        await tab.locator(`html[data-hydrated="true"]`).waitFor()
        const more = inCard(tab, RAIL_CARD, "rail-shell-more")
        const sheet = inCard(tab, RAIL_CARD, "rail-shell-dialog")
        if (await sheet.getAttribute("closedby") !== "any") {
          throw new Error(`the sheet's closedby is ${await sheet.getAttribute("closedby")}`)
        }
        await more.scrollIntoViewIfNeeded()
        await more.tap()
        await sheet.waitFor({ state: "visible" })
        // Settles a task after the `close` event, once every close listener, the sheet's own
        // included, has run: focus is read where it ends, not where the dialog first restored it.
        // Armed before the tap, so the listener is in place when the sheet closes.
        await sheet.evaluate((dialog: Element & { e2eClosed?: Promise<void> }) => {
          dialog.e2eClosed = new Promise<void>((resolve) =>
            dialog.addEventListener("close", () => setTimeout(resolve), { once: true })
          )
        })
        // The sheet sits at the bottom; the window's top-left corner is backdrop.
        await tab.touchscreen.tap(8, 8)
        await sheet.evaluate((dialog: Element & { e2eClosed?: Promise<void> }) => dialog.e2eClosed)
        const focused = await tab.evaluate(() => document.activeElement?.outerHTML.slice(0, 80))
        if (!(await more.evaluate((button) => button === document.activeElement))) {
          throw new Error(`after a backdrop tap focus is on ${focused}, not More`)
        }
        return "a backdrop tap closed the sheet and focus is on More"
      } finally {
        await context.close()
      }
    },
  },
  {
    name:
      "AppShell and RailShell: the first cell sits 12 px below the column's top whether it is " +
      "the switcher or, in the admin with none, a destination, and the first destination under " +
      "a switcher sits at 76 px",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      // The y of the first top-zone control and of the first destination, from the column's top.
      const offsets = (column: Locator) =>
        column.evaluate((aside) => {
          const top = aside.getBoundingClientRect().top
          const y = (selector: string) => {
            const cell = aside.querySelector(selector)
            return cell ? cell.getBoundingClientRect().top - top : null
          }
          return {
            tile: y(`[data-e2e="rail-shell-top"] :is(a, button)`),
            nav: y(`[data-e2e="rail-shell-rail"] :is(a, button)`),
          }
        })
      const column = inCard(page, APP, "rail-shell-column")
      await column.scrollIntoViewIfNeeded()
      const product = await offsets(column)
      await inCard(page, APP, "app-shell-demo-admin").check()
      await inCard(page, APP, "rail-shell-top").waitFor({ state: "detached" })
      const admin = await offsets(column)
      const railShell = await offsets(rail(page, "rail-shell-column"))
      const seen = `product ${JSON.stringify(product)}, admin ${JSON.stringify(admin)}, ` +
        `RailShell ${JSON.stringify(railShell)}`
      // 12 px of column padding; then a 48 px switcher and its 16 px margin: 76 px.
      if (
        product.tile !== 12 || admin.tile !== null || admin.nav !== 12 || product.nav !== 76 ||
        railShell.tile !== 12 || railShell.nav !== 76
      ) throw new Error(`the first cells are off: ${seen}`)
      return seen
    },
  },
  {
    name: "AppShell below md: the sheet's Language row names the language in use, closes the " +
      "sheet and opens LanguageDialog; Escape returns focus to the account tab, and the row then " +
      "reads in the new language; axe passes on the sheet in Arabic",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const tab = inCard(page, APP, "rail-shell-more")
      const sheet = inCard(page, APP, "rail-shell-dialog")
      const row = inCard(page, APP, "app-shell-sheet-language")
      const dialog = page.locator(`dialog[data-e2e="language-dialog"]`)
      const focused = page.locator(":focus")
      await tab.scrollIntoViewIfNeeded()
      await tab.click()
      await sheet.waitFor({ state: "visible" })
      await row.filter({ hasText: "Language" }).locator(`[lang="en"].notranslate`)
        .filter({ hasText: "English" }).waitFor()
      const box = await row.boundingBox()
      if (box === null || box.height < 44) throw new Error(`the row is ${box?.height} px tall`)
      await row.click()
      await sheet.waitFor({ state: "hidden" })
      await dialog.getByRole("option", { name: /^Automatic/, selected: true }).and(focused)
        .waitFor()
      await dialog.getByRole("option", { name: "Deutsch", exact: true }).click()
      await dialog.getByRole("heading", { name: "Sprache" }).waitFor()
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
      await tab.and(focused).waitFor()

      await tab.click()
      await sheet.waitFor({ state: "visible" })
      await row.filter({ hasText: "Sprache" }).locator(`[lang="de"]`).filter({ hasText: "Deutsch" })
        .waitFor()
      await row.click()
      await dialog.getByRole("option", { name: "العربية", exact: true }).click()
      await dialog.getByRole("heading", { name: "اللغة" }).waitFor()
      await dialog.locator(`[data-e2e="language-dialog-done"]`).click()
      await dialog.waitFor({ state: "detached" })
      await tab.and(focused).waitFor()
      await tab.click()
      await sheet.waitFor({ state: "visible" })
      await row.locator(`[lang="ar"][dir="rtl"]`).filter({ hasText: "العربية" }).waitFor()
      const axe = await axeCleanIn(page, `${APP} [data-e2e="rail-shell-dialog"]`)
      return `English → Deutsch (Escape) → العربية (Done), focus back on the tab; ${axe}`
    },
  },
  {
    name: "AppShell at 1440 px: the rail's account menu carries the Language item from " +
      "account.language, and closing its dialog returns focus to the account button",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const trigger = inCard(page, APP, "account-menu-button")
      const item = inCard(page, APP, "account-menu-language")
      const dialog = page.locator(`dialog[data-e2e="language-dialog"]`)
      const focused = page.locator(":focus")
      await trigger.scrollIntoViewIfNeeded()
      await trigger.click()
      await item.filter({ hasText: "Language" }).locator(`[lang="en"]`)
        .filter({ hasText: "English" }).waitFor()
      await item.click()
      await dialog.getByRole("option", { name: "Deutsch", exact: true }).click()
      await dialog.getByRole("heading", { name: "Sprache" }).waitFor()
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
      await trigger.and(focused).waitFor()
      await trigger.click()
      await item.filter({ hasText: "Sprache" }).locator(`[lang="de"]`)
        .filter({ hasText: "Deutsch" }).waitFor()
      return "English → Deutsch from the rail's menu, focus back on the account button"
    },
  },
  {
    name: "AppShell at 1440 px: header keys grow the account menu to 448 px, so a long name has " +
      "at least its room without keys, in English and Arabic; the menu without keys grows to its " +
      "320 px cap, and shows a 30-character name whole; axe passes on the menu with keys",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const results: string[] = []
      for (const language of ["English", "Arabic"] as const) {
        await inCard(page, APP, "app-shell-demo-product").check()
        if (language === "Arabic") {
          await inCard(page, APP, "account-menu-button").click()
          await inCard(page, APP, "account-menu-language").click()
          const dialog = page.locator(`dialog[data-e2e="language-dialog"]`)
          await dialog.getByRole("option", { name: "العربية", exact: true }).click()
          await dialog.getByRole("heading", { name: "اللغة" }).waitFor()
          await dialog.locator(`[data-e2e="language-dialog-done"]`).click()
          await dialog.waitFor({ state: "detached" })
          await inCard(page, APP, "account-menu-button").and(page.locator(":focus")).waitFor()
          await page.locator(`${APP} [lang="ar"][dir="rtl"] [data-e2e="app-shell-demo"]`).waitFor()
        }
        const header = await openAccountMenu(page)
        // Scan the demo name before the layout test replaces it with clipped text.
        const axe = await axeCleanIn(page, `${APP} [role="menu"]`)
        const keys = await measureAccountMenu(header)
        await closeAccountMenu(page)
        await inCard(page, APP, "app-shell-demo-admin").check()
        const plain = await measureAccountMenu(await openAccountMenu(page))
        await closeAccountMenu(page)
        const short = await measureAccountMenu(
          await openAccountMenu(page),
          "Maximiliana Konstantinopolskay",
        )
        await closeAccountMenu(page)
        const seen = `${language}: panel ${keys.panel} px and name ${keys.name} px with keys, ` +
          `panel ${plain.panel} px and name ${plain.name} px without; ` +
          `a 30-character name in a ${short.panel} px panel; ${axe}`
        if (!keys.hint || plain.hint) throw new Error(`the key hint is misplaced. ${seen}`)
        if (!keys.truncated || !plain.truncated) throw new Error(`the name fits. ${seen}`)
        if (!keys.contained || !plain.contained) throw new Error(`something overflows. ${seen}`)
        if (plain.panel !== 320) throw new Error(`the plain menu is not 320 px. ${seen}`)
        if (short.truncated || !short.contained) {
          throw new Error(`the 30-character name is cut or overflows. ${seen}`)
        }
        if (keys.panel !== 448) throw new Error(`the menu with keys is not 448 px. ${seen}`)
        if (keys.name < plain.name) throw new Error(`the keys cost the name room. ${seen}`)
        results.push(seen)
      }
      return results.join(" | ")
    },
  },
  {
    name: 'AppShell admin: a neutral "Admin" badge under the avatar, spoken in the account ' +
      "button's name and printed as the phone's last tab",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await appShellAdmin(page)
      const column = inCard(page, APP, "rail-shell-column")
      await column.scrollIntoViewIfNeeded()
      const account = column.getByRole("button", {
        name: `Account: Uma Lee (${LONG_EMAIL}), Admin`,
        exact: true,
      })
      const badge = account.getByText("Admin", { exact: true })
      const [button, tag] = await Promise.all([account.boundingBox(), badge.boundingBox()])
      if (!button || !tag || tag.y < button.y + button.height / 2) {
        throw new Error("the badge is not under the avatar")
      }
      const fill = await badge.evaluate((element) => getComputedStyle(element).backgroundColor)
      const chroma = await badge.evaluate((element) => {
        const canvas = document.createElement("canvas")
        canvas.width = canvas.height = 1
        const context = canvas.getContext("2d")
        if (!context) return -1
        context.fillStyle = getComputedStyle(element).backgroundColor
        context.fillRect(0, 0, 1, 1)
        const [r, g, b] = context.getImageData(0, 0, 1, 1).data
        return Math.max(r, g, b) - Math.min(r, g, b)
      })
      if (chroma < 0 || chroma > 16) {
        throw new Error(`the badge's fill ${fill} is not a neutral gray (spread ${chroma})`)
      }
      await page.setViewportSize({ width: 390, height: 844 })
      const tab = inCard(page, APP, "rail-shell-more")
      await tab.scrollIntoViewIfNeeded()
      // The tab draws the avatar, whose initials are text too, above its word.
      const words = (await tab.locator("span.truncate").innerText()).trim()
      if (words !== "Admin") throw new Error(`the last tab reads "${words}"`)
      return `badge ${fill}, channel spread ${chroma}; last tab "${words}"`
    },
  },
  ...frameAxeSpecs("light"),
  ...frameAxeSpecs("dark"),
  {
    name: "AccountMenu: the menu opens upward, marks the current theme as a checked radio item, " +
      "announces and shows an item's key, and choosing another theme reports it",
    pageId: "system",
    run: async (page) => {
      const card = page.locator(`[data-e2e="account-menu-demo"]`)
      const trigger = card.locator(`[data-e2e="account-menu-button"]`)
      await trigger.scrollIntoViewIfNeeded()
      await trigger.click()
      const menu = card.getByRole("menu")
      await menu.waitFor({ state: "visible" })
      const [menuBox, triggerBox] = await Promise.all([menu.boundingBox(), trigger.boundingBox()])
      if (!menuBox || !triggerBox || menuBox.y + menuBox.height > triggerBox.y + 1) {
        throw new Error("the menu does not open above its trigger")
      }
      const radio = (name: string) => menu.getByRole("menuitemradio", { name, exact: true })
      if (await radio("System").getAttribute("aria-checked") !== "true") {
        throw new Error("System is not the checked theme")
      }
      if (await radio("Dark").getAttribute("aria-checked") !== "false") {
        throw new Error("Dark is checked before it was chosen")
      }
      const shortcuts = menu.getByRole("menuitem", { name: "Keyboard shortcuts", exact: true })
      if (await shortcuts.getAttribute("aria-keyshortcuts") !== "?") {
        throw new Error("Keyboard shortcuts does not announce ? in aria-keyshortcuts")
      }
      await shortcuts.locator("[data-hotkey-hint] kbd").filter({ hasText: "?" }).waitFor()
      await axeCleanIn(page, `[data-e2e="account-menu-demo"]`)
      await radio("Dark").click()
      await menu.waitFor({ state: "hidden" })
      await card.locator(`[data-e2e="account-menu-demo-theme"]`).filter({ hasText: "dark" })
        .waitFor()
      await trigger.click()
      if (await radio("Dark").getAttribute("aria-checked") !== "true") {
        throw new Error("Dark is not checked after it was chosen")
      }
      return "opened upward; ? announced and shown; Dark chosen and checked"
    },
  },
  {
    name: "AccountMenu: the Language item names the language in use and opens LanguageDialog on " +
      "the chosen row; a choice there switches the menu's words, and Done returns focus to the " +
      "trigger",
    pageId: "system",
    run: async (page) => {
      const card = page.locator(`[data-e2e="account-menu-demo"]`)
      const trigger = card.locator(`[data-e2e="account-menu-button"]`)
      const item = card.locator(`[data-e2e="account-menu-language"]`)
      const focused = page.locator(":focus")
      await trigger.scrollIntoViewIfNeeded()
      await trigger.click()
      await item.filter({ hasText: "Language" }).locator(`[lang="en"]`)
        .filter({ hasText: "English" }).waitFor()
      await item.click()
      const dialog = page.locator(`dialog[data-e2e="language-dialog"]`)
      await dialog.getByRole("option", { name: /^Automatic/, selected: true }).and(focused)
        .waitFor()
      await dialog.getByRole("option", { name: "Deutsch", exact: true }).click()
      await dialog.getByRole("heading", { name: "Sprache" }).waitFor()
      await dialog.getByRole("option", { name: "Deutsch", selected: true, exact: true }).and(
        focused,
      )
        .waitFor()
      await dialog.locator(`[data-e2e="language-dialog-done"]`).click()
      await dialog.waitFor({ state: "detached" })
      await trigger.and(focused).waitFor()
      await trigger.click()
      await item.filter({ hasText: "Sprache" }).locator(`[lang="de"]`)
        .filter({ hasText: "Deutsch" }).waitFor()
      await card.getByRole("group", { name: "Design" }).waitFor()
      await axeCleanIn(page, `[data-e2e="account-menu-demo"]`)
      return "English → Deutsch; the menu reads Sprache and Design; focus back on the trigger"
    },
  },
  {
    name:
      "AccountMenu: a plain click on a link item calls navigate instead of following the link, " +
      "and a Ctrl-click leaves the link to the browser",
    pageId: "system",
    run: async (page) => {
      const card = page.locator(`[data-e2e="account-menu-demo"]`)
      const trigger = card.locator(`[data-e2e="account-menu-button"]`)
      const route = card.locator(`[data-e2e="account-menu-demo-route"]`)
      const profile = card.getByRole("menuitem", { name: "Profile", exact: true })
      await trigger.scrollIntoViewIfNeeded()
      await trigger.click()
      if (await clickCancelled(profile, ["Control"])) {
        throw new Error("a Ctrl-click on Profile cancelled the browser's own navigation")
      }
      if (await route.textContent() !== "none") {
        throw new Error(`a Ctrl-click on Profile called navigate: ${await route.textContent()}`)
      }
      if (!await profile.isVisible()) await trigger.click()
      const before = page.url()
      if (!await clickCancelled(profile)) {
        throw new Error("a plain click on Profile left the browser to follow the link")
      }
      await route.filter({ hasText: "#account-profile" }).waitFor()
      if (page.url() !== before) throw new Error(`the page moved to ${page.url()}`)
      return "Ctrl-click left to the browser; plain click routed to #account-profile"
    },
  },
  {
    name: "Shell: a plain click on a user-menu link goes through navigate",
    pageId: "system",
    run: async (page) => {
      const shell = page.locator(`[data-e2e="shell-demo"]`)
      const trigger = shell.locator(`[data-e2e="shell-user-menu-button"]`)
      // Centred, so the menu has room to open down inside the demo: near the window's bottom edge
      // it opens up, out of the demo's clipped frame, and nothing in it can be clicked. Instantly:
      // the page's own smooth scroll could still be under way when the click lands, with the
      // trigger near the edge. The click waits until the trigger stands in the window's middle
      // half, so a late shift of the page cannot send the menu up either.
      await trigger.evaluate((element) =>
        element.scrollIntoView({ block: "center", behavior: "instant" })
      )
      await page.waitForFunction((element) => {
        const { top, bottom } = element.getBoundingClientRect()
        return top > innerHeight / 4 && bottom < innerHeight * 3 / 4
      }, await trigger.elementHandle())
      await trigger.click()
      const profile = shell.getByRole("menuitem", { name: "Your profile", exact: true })
      if (!await clickCancelled(profile)) {
        throw new Error("a plain click on Your profile left the browser to follow the link")
      }
      await shell.locator(`[data-e2e="shell-demo-path"]`).filter({ hasText: /^\/profile$/ })
        .waitFor()
      return "Your profile routed to /profile"
    },
  },
  {
    name: "AccountMenu and Shell: logical alignment mirrors in ltr and rtl",
    pageId: "system",
    run: async (page) => {
      const shellSel = `#demo-Shell [data-e2e="shell-demo"]`
      const shellHeaderSel = `${shellSel} [data-e2e="shell-header"]`
      const shell = page.locator(shellSel)
      const shellTrigger = shell.locator(`[data-e2e="shell-user-menu-button"]`)
      const shellMenu = shell.getByRole("menu")
      const accountSel = `[data-e2e="account-menu-demo"]`
      const account = page.locator(accountSel)
      const accountTrigger = account.locator(`[data-e2e="account-menu-button"]`)
      const accountMenu = account.getByRole("menu")
      const openMenu = async (trigger: Locator, menu: Locator) => {
        await trigger.evaluate((element) =>
          element.scrollIntoView({ block: "center", behavior: "instant" })
        )
        await page.waitForFunction((element) => {
          const { top, bottom } = element.getBoundingClientRect()
          return top > innerHeight / 4 && bottom < innerHeight * 3 / 4
        }, await trigger.elementHandle())
        await trigger.click()
        await menu.waitFor({ state: "visible" })
        const [menuBox, triggerBox] = await Promise.all([menu.boundingBox(), trigger.boundingBox()])
        if (!menuBox || !triggerBox) throw new Error("missing menu or trigger bounding box")
        const offsets = await menu.evaluate((element) => {
          const style = getComputedStyle(element)
          return { left: style.left, right: style.right }
        })
        return { menuBox, triggerBox, offsets }
      }
      const closeMenu = async (menu: Locator) => {
        await page.keyboard.press("Escape")
        await menu.waitFor({ state: "hidden" })
      }
      const setDir = (container: Locator, dir: string | null) =>
        container.evaluate((element, value) => {
          if (value === null) element.removeAttribute("dir")
          else element.setAttribute("dir", value)
        }, dir)
      const shellOrigDir = await shell.getAttribute("dir")
      try {
        const ltr = await openMenu(shellTrigger, shellMenu)
        if (
          Math.abs(
              (ltr.menuBox.x + ltr.menuBox.width) - (ltr.triggerBox.x + ltr.triggerBox.width),
            ) >
            1 ||
          ltr.menuBox.x >= ltr.triggerBox.x
        ) {
          throw new Error(
            `Shell ltr end alignment failed: menu=${JSON.stringify(ltr.menuBox)} ` +
              `trigger=${JSON.stringify(ltr.triggerBox)}`,
          )
        }
        await closeMenu(shellMenu)
        await setDir(shell, "rtl")
        const rtl = await openMenu(shellTrigger, shellMenu)
        if (
          Math.abs(rtl.menuBox.x - rtl.triggerBox.x) > 1 ||
          rtl.menuBox.x + rtl.menuBox.width <= rtl.triggerBox.x + rtl.triggerBox.width
        ) {
          throw new Error(
            `Shell rtl end alignment failed: menu=${JSON.stringify(rtl.menuBox)} ` +
              `trigger=${JSON.stringify(rtl.triggerBox)}`,
          )
        }
        await closeMenu(shellMenu)
      } finally {
        await setDir(shell, shellOrigDir)
      }
      await axeCleanIn(page, shellHeaderSel)

      // `InDemoLanguage` wraps `AccountMenu` in its own `<div lang dir>`, so flip `dir` there.
      const accountDir = account.locator(`:scope > [dir]`)
      const accountOrigDir = await accountDir.getAttribute("dir")
      try {
        const ltr = await openMenu(accountTrigger, accountMenu)
        if (
          Math.abs(ltr.menuBox.x - ltr.triggerBox.x) > 1 ||
          ltr.offsets.left !== "0px"
        ) {
          throw new Error(
            `AccountMenu ltr start alignment failed: menu=${JSON.stringify(ltr.menuBox)} ` +
              `trigger=${JSON.stringify(ltr.triggerBox)} offsets=${JSON.stringify(ltr.offsets)}`,
          )
        }
        await closeMenu(accountMenu)
        await setDir(accountDir, "rtl")
        const rtl = await openMenu(accountTrigger, accountMenu)
        if (
          Math.abs(
              (rtl.menuBox.x + rtl.menuBox.width) - (rtl.triggerBox.x + rtl.triggerBox.width),
            ) > 1 ||
          rtl.offsets.right !== "0px"
        ) {
          throw new Error(
            `AccountMenu rtl start alignment failed: menu=${JSON.stringify(rtl.menuBox)} ` +
              `trigger=${JSON.stringify(rtl.triggerBox)} offsets=${JSON.stringify(rtl.offsets)}`,
          )
        }
        await closeMenu(accountMenu)
      } finally {
        await setDir(accountDir, accountOrigDir)
      }
      await axeCleanIn(page, accountSel)
      return "Shell end and AccountMenu start mirrored in ltr and rtl; axe clean"
    },
  },
  {
    name: "UnsentChangesDialog: opens with focus on Send, then sign out; Escape cancels it and " +
      "returns focus to the trigger",
    pageId: "system",
    run: async (page) => {
      const trigger = await openUnsentDialog(page)
      await expectUnsentFocus(page, "unsent-wait")
      await page.keyboard.press("Escape")
      await unsentDialog(page).waitFor({ state: "detached" })
      await unsentDemo(page, "unsent-demo-log").filter({ hasText: "cancelled" }).waitFor()
      if (!await trigger.evaluate((element) => element === document.activeElement)) {
        throw new Error("focus did not return to the Sign out trigger")
      }
      return "focus on the primary, Escape called onCancel, focus back on the trigger"
    },
  },
  {
    name: "UnsentChangesDialog: while sending, the primary keeps focus as an aria-disabled busy " +
      "button, the status line counts the sent changes up in order, and the dialog closes " +
      "when none is left",
    pageId: "system",
    run: async (page) => {
      await openUnsentDialog(page)
      await recordUnsentStatus(page)
      const primary = unsentDialog(page, "unsent-wait")
      await primary.press("Enter")
      await primary.and(page.locator(`[aria-disabled="true"][aria-busy="true"]`)).waitFor()
      await expectUnsentFocus(page, "unsent-wait")
      await primary.press("Enter")
      await unsentDialog(page).waitFor({ state: "detached" })
      await unsentDemo(page, "unsent-demo-log").filter({ hasText: "signed out after sending" })
        .waitFor()
      const seen = await page.evaluate(() =>
        (globalThis as typeof globalThis & { unsentSeen?: string[] }).unsentSeen ?? []
      )
      const expected = [0, 1, 2].map((sent) => `Sending changes…${sent} of 3 sent`)
      if (JSON.stringify(seen.slice(0, 3)) !== JSON.stringify(expected)) {
        throw new Error(`the status line said ${JSON.stringify(seen)}`)
      }
      return `status line: ${seen.join(" | ")}`
    },
  },
  {
    name: "UnsentChangesDialog: once only a change that needs a choice is left, the focused " +
      "primary turns into Review changes in place and keeps focus",
    pageId: "system",
    run: async (page) => {
      await openUnsentDialog(page, true)
      await unsentDialog(page, "unsent-wait").press("Enter")
      const review = unsentDialog(page, "unsent-review")
      await review.waitFor()
      if (await review.getAttribute("aria-disabled") !== null) {
        throw new Error("Review changes is still aria-disabled")
      }
      await expectUnsentFocus(page, "unsent-review")
      await unsentDialog(page).getByRole("heading", { name: "1 change needs your choice" })
        .waitFor()
      await review.press("Enter")
      await unsentDemo(page, "unsent-demo-log").filter({ hasText: "review" }).waitFor()
      return "the same button became Review changes with focus on it, and called onReview"
    },
  },
  ...[
    ["unsent-cancel", "cancelled"],
    ["unsent-sign-out-anyway", "signed out anyway"],
  ].map(([button, outcome]): Spec => ({
    name: `UnsentChangesDialog: offline sign-out decision: ${outcome}`,
    pageId: "system",
    run: async (page) => {
      await unsentDemo(page, "unsent-demo-offline").click()
      await openUnsentDialog(page)
      await unsentDialog(page, "unsent-wait").click()
      await unsentDialog(page).getByRole("progressbar").waitFor()
      await unsentDialog(page, button).click()
      const result = await unsentDemo(page, "unsent-demo-log").textContent()
      if (result !== outcome) throw new Error(`${button}: expected ${outcome}, got ${result}`)
      return outcome
    },
  })),
  {
    name: "UnsentChangesDialog: at 390 px the buttons stack full width in Tab order, primary last",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await openUnsentDialog(page)
      const boxes = await Promise.all(
        ["unsent-wait", "unsent-sign-out-anyway", "unsent-cancel"].map((e2e) =>
          unsentDialog(page, e2e).boundingBox()
        ),
      )
      const [send, signOut, cancel] = boxes.map((box) => {
        if (!box) throw new Error("a footer button is not drawn")
        return box
      })
      if (!(cancel.y < signOut.y && signOut.y < send.y)) {
        throw new Error(`the buttons are not stacked Cancel first: ${JSON.stringify(boxes)}`)
      }
      if (new Set([send.width, signOut.width, cancel.width]).size !== 1) {
        throw new Error(`the buttons differ in width: ${JSON.stringify(boxes)}`)
      }
      await expectUnsentFocus(page, "unsent-wait")
      await unsentDialog(page).getByRole("button", { name: "Close" }).focus()
      for (const button of ["unsent-cancel", "unsent-sign-out-anyway", "unsent-wait"]) {
        await page.keyboard.press("Tab")
        await expectUnsentFocus(page, button)
      }
      return `${send.width} px wide, stacked in Tab order`
    },
  },
  {
    name: "UnsentChangesDialog at 1440 px: the three buttons sit in one row, primary last",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await openUnsentDialog(page)
      const boxes = await Promise.all(
        ["unsent-cancel", "unsent-sign-out-anyway", "unsent-wait"].map((e2e) =>
          unsentDialog(page, e2e).boundingBox()
        ),
      )
      const ys = new Set(boxes.map((box) => Math.round(box?.y ?? -1)))
      const xs = boxes.map((box) => box?.x ?? -1)
      if (ys.size !== 1 || !(xs[0] < xs[1] && xs[1] < xs[2])) {
        throw new Error(`the buttons are not in one row: ${JSON.stringify(boxes)}`)
      }
      return "one row: Cancel, Sign out anyway, Send, then sign out"
    },
  },
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name: `UnsentChangesDialog: the dialog, asking and sending, passes axe in ${colorScheme} mode`,
    pageId: "system",
    colorScheme,
    run: async (page) => {
      await unsentDemo(page, "unsent-demo-offline").scrollIntoViewIfNeeded()
      await unsentDemo(page, "unsent-demo-offline").click()
      const scan = async (state: string) => {
        try {
          await axeCleanIn(page, `dialog[data-e2e="unsent-dialog"]`)
        } catch (error) {
          throw new Error(`${state}: ${error instanceof Error ? error.message : String(error)}`, {
            cause: error,
          })
        }
      }
      await openUnsentDialog(page)
      await scan("asking")
      await unsentDialog(page, "unsent-wait").click()
      await unsentDialog(page, "unsent-status").filter({ hasText: "You're offline." }).waitFor()
      const bar = unsentDialog(page).getByRole("progressbar")
      const muted = await bar.evaluate((track) => {
        const body = track.closest("dialog")?.querySelector("p")
        return body && track.firstElementChild &&
          getComputedStyle(track.firstElementChild).backgroundColor === getComputedStyle(body).color
      })
      if (!muted) throw new Error("the offline fill does not match the muted body text")
      await scan("offline")
      return "asking and offline: no violations"
    },
  })),
  // #857: the phone sheet leaves a modified click to the browser, and its theme choice is the
  // desktop menu's radio set.
  {
    name: "Rail and AppShell below md: a Ctrl-click on a link row in the sheet is left to the " +
      "browser and leaves the sheet open",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const rows = [
        [RAIL_CARD, "More", "Home"],
        [APP, "Account, 3 unread", "Profile"],
      ] as const
      const results: string[] = []
      for (const [card, tabName, rowName] of rows) {
        const tab = page.locator(card).getByRole("button", { name: tabName, exact: true })
        const dialog = inCard(page, card, "rail-shell-dialog")
        await tab.scrollIntoViewIfNeeded()
        await tab.click()
        await dialog.waitFor({ state: "visible" })
        const row = dialog.getByRole("link", { name: rowName, exact: true })
        if (await clickCancelled(row, ["Control"])) {
          throw new Error(`the ${card} sheet cancelled a Ctrl-click on "${rowName}"`)
        }
        if (!await dialog.evaluate((element: HTMLDialogElement) => element.open)) {
          throw new Error(`the ${card} sheet closed on a Ctrl-click on "${rowName}"`)
        }
        await inCard(page, card, "rail-shell-close").click()
        await dialog.waitFor({ state: "hidden" })
        results.push(`${card} "${rowName}": left to the browser, sheet still open`)
      }
      return results.join("; ")
    },
  },
  {
    name: "AppShell: the phone sheet breaks a long e-mail only after the @ or before a dot, and " +
      "heads the switcher with Workspace",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const tab = page.locator(APP).getByRole("button", { name: "Account, 3 unread" })
      await tab.scrollIntoViewIfNeeded()
      await tab.click()
      const dialog = inCard(page, APP, "rail-shell-dialog")
      await dialog.getByRole("group", { name: "Workspace", exact: true }).waitFor()
      const email = inCard(page, APP, "app-shell-sheet-account-header")
        .getByText(LONG_EMAIL, { exact: true })
      // Each drawn line of the address, read from where each of its characters lands.
      const lines = await email.evaluate((span) => {
        const lines: string[] = []
        let top = -Infinity
        const walker = document.createTreeWalker(span, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const text = node.textContent ?? ""
          for (let index = 0; index < text.length; index++) {
            const range = document.createRange()
            range.setStart(node, index)
            range.setEnd(node, index + 1)
            const { top: charTop } = range.getBoundingClientRect()
            if (charTop > top + 1) lines.push("")
            top = Math.max(top, charTop)
            lines[lines.length - 1] += text[index]
          }
        }
        return lines
      })
      const seen = lines.join(" | ")
      if (lines.length < 2 || lines.join("") !== LONG_EMAIL) {
        throw new Error(`the e-mail is not drawn on several lines: ${seen}`)
      }
      const misplaced = lines.slice(0, -1)
        .filter((line, index) => !line.endsWith("@") && !lines[index + 1].startsWith("."))
      if (misplaced.length > 0) throw new Error(`a line ends mid-part: ${seen}`)
      const axe = await axeCleanIn(page, `${APP} [data-e2e="rail-shell-dialog"]`)
      return `${seen}; ${axe}`
    },
  },
  {
    name: "AppShell: the theme choice in the phone sheet and in the desktop menu are the same " +
      "radio set with the same checked item, before and after a choice",
    pageId: "system",
    run: async (page) => {
      const sheetTheme = inCard(page, APP, "app-shell-sheet-theme")
      const menuTheme = inCard(page, APP, "account-menu-theme")
      // The roles differ only as a menu's radio items differ from a dialog's radios.
      const shape = (snapshot: string) =>
        snapshot.replace(/menuitemradio/g, "radio").replace(/- group /, "- radiogroup ")
          .split("\n").filter((line) => !line.trim().startsWith("- text:")).join("\n")
      const tab = page.locator(APP).getByRole("button", { name: "Account, 3 unread" })
      const openSheet = async () => {
        await page.setViewportSize({ width: 390, height: 844 })
        await tab.scrollIntoViewIfNeeded()
        await tab.click()
      }
      const closeSheet = async () => {
        await page.keyboard.press("Escape")
        await inCard(page, APP, "rail-shell-dialog").waitFor({ state: "hidden" })
      }
      const read = async (checked: "System" | "Dark") => {
        await openSheet()
        await sheetTheme.getByRole("radio", { name: checked, checked: true }).waitFor()
        const sheet = await sheetTheme.ariaSnapshot()
        await closeSheet()
        await page.setViewportSize({ width: 1440, height: 900 })
        const trigger = inCard(page, APP, "rail-shell-column")
          .getByRole("button", { name: `Account: Uma Lee (${LONG_EMAIL})`, exact: true })
        await trigger.scrollIntoViewIfNeeded()
        await trigger.click()
        await menuTheme.getByRole("menuitemradio", { name: checked, checked: true }).waitFor()
        const menu = await menuTheme.ariaSnapshot()
        await page.keyboard.press("Escape")
        if (!/^- radiogroup "Theme"/.test(sheet) || !/^- group "Theme"/.test(menu)) {
          throw new Error(`unexpected containers:\n${sheet}\n---\n${menu}`)
        }
        if (shape(sheet) !== shape(menu)) {
          throw new Error(`the sheet and the menu differ:\n${sheet}\n---\n${menu}`)
        }
        return shape(sheet).replace(/\n\s*/g, " ")
      }
      const before = await read("System")
      await openSheet()
      await sheetTheme.getByRole("radio", { name: "Dark" }).click()
      await closeSheet()
      const after = await read("Dark")
      return `before: ${before}; after choosing Dark in the sheet: ${after}`
    },
  },
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name: `AppShell below md: each theme segment in the sheet takes its own click and shows its ` +
      `word in ${colorScheme} mode`,
    pageId: "system",
    colorScheme,
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const tab = page.locator(APP).getByRole("button", { name: "Account, 3 unread" })
      await tab.scrollIntoViewIfNeeded()
      await tab.click()
      const radios = inCard(page, APP, "app-shell-sheet-theme").getByRole("radio")
      await radios.first().waitFor()
      // The radio lies over its word, so the word shows only while the radio paints nothing.
      const seen = await radios.evaluateAll((inputs) =>
        inputs.map((input) => {
          const box = input.getBoundingClientRect()
          const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
          return {
            word: input.parentElement?.textContent?.trim(),
            onTop: top === input,
            fill: getComputedStyle(input).backgroundColor,
          }
        })
      )
      const wrong = seen.filter(({ onTop, fill }) => !onTop || fill !== "rgba(0, 0, 0, 0)")
      if (seen.length !== 3 || wrong.length > 0) {
        throw new Error(`segments: ${JSON.stringify(seen)}`)
      }
      return seen.map(({ word }) => word).join(", ") + ": each radio on top, painting nothing"
    },
  })),
  {
    name:
      "InstallPrompt mounted hidden, shown later and then unmounted by its caller with focus on " +
      "Not now hands focus to returnFocus",
    pageId: "system",
    run: async (page) => {
      const part = page.locator('#demo-InstallPrompt [data-e2e="install-unmount"]')
      await part.scrollIntoViewIfNeeded()
      const card = part.getByRole("region", {
        name: "Install this app, then let the caller unmount it",
      })
      const hiddenAtMount = await card.count()
      await part.locator('[data-e2e="install-offer"]').click()
      const notNow = card.getByRole("button", { name: "Not now" })
      await notNow.focus()
      await page.keyboard.press("u")
      await card.waitFor({ state: "detached" })
      const focused = await page.evaluate(() => document.activeElement?.getAttribute("data-e2e"))
      if (hiddenAtMount !== 0 || focused !== "install-mode") {
        throw new Error(`card at mount: ${hiddenAtMount}; focus after unmount: ${focused}`)
      }
      return "card absent at mount; after the unmount, focus is on the returnFocus line"
    },
  },
  {
    name: "Rail: a plain click on a link goes through navigate and onSelect, and the page's " +
      "address stays",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const column = inCard(page, RAIL_CARD, "rail-shell-column")
      await column.scrollIntoViewIfNeeded()
      const current = inCard(page, RAIL_CARD, "rail-demo-current")
      const before = page.url()
      await column.getByRole("link", { name: "Services", exact: true }).click()
      await current.filter({ hasText: /^services$/ }).waitFor()
      await column.getByRole("link", { name: "Contact", exact: true }).click()
      await current.filter({ hasText: /^contact$/ }).waitFor()
      if (page.url() !== before) {
        throw new Error(`the address moved from ${before} to ${page.url()}`)
      }
      return "Services, then Contact, chosen through onSelect; the address stayed"
    },
  },
  {
    name: "InstallPrompt: when the install dialog fails to open and the offer ends, the card " +
      "stays and says to install from the browser's menu, with no Install button to retry, " +
      "focus on Not now, nothing uncaught, and an axe-clean demo",
    pageId: "system",
    run: async (page) => {
      const errors: string[] = []
      page.on("pageerror", (error) => errors.push(error.message))
      const card = await failInstallDialog(page)
      const seen = await readInstallCard(card)
      if (seen.status !== INSTALL_GONE || seen.buttons !== "Not now" || seen.focus !== "Not now") {
        throw new Error(`after the failed dialog: ${JSON.stringify(seen)}`)
      }
      if (errors.length > 0) throw new Error(`uncaught: ${errors.join("; ")}`)
      const axe = await axeCleanIn(page, INSTALL_DEMO)
      return `card kept with "${seen.status}", only Not now, focused; the demo's axe: ${axe}`
    },
  },
  {
    name: "InstallPrompt: on 390 and 360 px phones, the ended offer's sentence wraps inside the " +
      "card and Not now stays 44 px tall",
    pageId: "system",
    run: async (page) => {
      const seen = []
      await page.setViewportSize({ width: 390, height: 800 })
      const card = await failInstallDialog(page)
      for (const width of [390, 360]) {
        await page.setViewportSize({ width, height: 800 })
        const fit = await card.evaluate((element) => {
          const box = element.getBoundingClientRect()
          const sentence = element.querySelector(".text-danger") as HTMLElement
          const line = parseFloat(getComputedStyle(sentence).lineHeight)
          const words = sentence.getBoundingClientRect()
          const notNow = element.querySelector("button") as HTMLElement
          return {
            inside: words.left >= box.left && words.right <= box.right &&
              box.right <= document.documentElement.clientWidth,
            lines: Math.round(words.height / line),
            notNow: notNow.getBoundingClientRect().height,
          }
        })
        if (!fit.inside || fit.lines < 2 || fit.notNow < 44) {
          throw new Error(`at ${width} px: ${JSON.stringify(fit)}`)
        }
        seen.push(`${width} px: ${fit.lines} lines, Not now ${fit.notNow} px`)
      }
      return seen.join("; ")
    },
  },
  {
    name: "InstallPrompt: Not now on a card whose install dialog failed hides it, stores the " +
      "dismissal, and hands focus to returnFocus",
    pageId: "system",
    run: async (page) => {
      const card = await failInstallDialog(page)
      await card.getByRole("button", { name: "Not now" }).press("Enter")
      await card.waitFor({ state: "detached" })
      const part = page.locator(`${INSTALL_DEMO} [data-e2e="install-prompt"]`)
      const state = await part.locator('[data-e2e="install-mode"]').textContent()
      const focused = await page.evaluate(() => document.activeElement?.getAttribute("data-e2e"))
      if (focused !== "install-mode" || state !== "mode: unavailable, dismissed: true") {
        throw new Error(`after Not now: focus on ${focused}, ${state}`)
      }
      return `card gone, ${state}, focus on the returnFocus line`
    },
  },
  {
    name: "InstallPrompt: a caller's Install that fails while the offer stays says try again and " +
      "keeps Install, and the pressed toggle looks pressed",
    pageId: "system",
    run: async (page) => {
      const part = page.locator(`${INSTALL_DEMO} [data-e2e="install-caller"]`)
      await part.scrollIntoViewIfNeeded()
      const toggle = part.locator('[data-e2e="install-keep-offer"]')
      const fill = () => toggle.evaluate((element) => getComputedStyle(element).backgroundColor)
      const off = await fill()
      await toggle.click()
      await page.mouse.move(0, 0)
      await part.locator('[data-e2e="install-keep-offer"][aria-pressed="true"]').waitFor()
      const on = await fill()
      const card = part.getByRole("region", { name: "Install this app from your own store" })
      await card.getByRole("button", { name: "Install" }).press("Enter")
      await card.locator(".text-danger", { hasText: INSTALL_FAILED }).waitFor()
      const seen = await readInstallCard(card)
      const state = await part.locator('[data-e2e="install-mode"]').textContent()
      if (
        seen.status !== INSTALL_FAILED || seen.buttons !== "Install|Not now" ||
        state !== "mode: prompt" || off === on
      ) {
        throw new Error(`after a kept offer failed: ${JSON.stringify({ seen, state, off, on })}`)
      }
      return `"${seen.status}" with Install and Not now, ${state}; toggle ${off} → ${on}`
    },
  },
  {
    name: "InstallPrompt: a caller's Install that resolves unavailable and ends the offer keeps " +
      "the card, says to install from the browser's menu, and drops Install",
    pageId: "system",
    run: async (page) => {
      const part = page.locator(`${INSTALL_DEMO} [data-e2e="install-caller"]`)
      await part.scrollIntoViewIfNeeded()
      const card = part.getByRole("region", { name: "Install this app from your own store" })
      await card.getByRole("button", { name: "Install" }).press("Enter")
      await card.locator(".text-danger", { hasText: INSTALL_GONE }).waitFor()
      const seen = await readInstallCard(card)
      const state = await part.locator('[data-e2e="install-mode"]').textContent()
      if (
        seen.status !== INSTALL_GONE || seen.buttons !== "Not now" || !seen.inCard ||
        state !== "mode: unavailable"
      ) {
        throw new Error(`after "unavailable": ${JSON.stringify({ seen, state })}`)
      }
      return `card kept with "${seen.status}", only Not now, focus in the card, ${state}`
    },
  },
  {
    name: "InstallPrompt: a Not now whose stored flag throws at once keeps the steps and says it " +
      "did not work, with nothing uncaught",
    pageId: "system",
    run: async (page) => {
      const errors: string[] = []
      page.on("pageerror", (error) => errors.push(error.message))
      const part = page.locator(`${INSTALL_DEMO} [data-e2e="install-ios"]`)
      await part.locator('[data-e2e="install-throw-next"]').click()
      const card = part.getByRole("region", { name: "Install this app on your iPhone" })
      await card.getByRole("button", { name: "Not now" }).press("Enter")
      await card.locator(".text-danger", { hasText: INSTALL_FAILED }).waitFor()
      const state = await part.locator('[data-e2e="install-mode"]').textContent()
      if (state !== "mode: ios, dismissed: false") throw new Error(`state line: ${state}`)
      if (errors.length > 0) throw new Error(`uncaught: ${errors.join("; ")}`)
      return `the steps stay with "${INSTALL_FAILED}", ${state}`
    },
  },
  {
    name: "InstallPrompt in an iOS in-app browser asks to open Safari first, with no Share steps " +
      "or Install button, and Not now hides it and hands focus to returnFocus",
    pageId: "system",
    run: async (page) => {
      const part = page.locator(`${INSTALL_DEMO} [data-e2e="install-ios-in-app"]`)
      await part.scrollIntoViewIfNeeded()
      const card = part.getByRole("region", { name: "Install this app" })
      await card.getByText("Open this page in Safari first", { exact: false }).waitFor()
      const seen = await card.evaluate((element) => ({
        share: element.querySelector('[aria-label="Share"]') !== null,
        buttons: [...element.querySelectorAll("button")].map((button) => button.textContent),
      }))
      if (seen.share || seen.buttons.join() !== "Not now") {
        throw new Error(`in-app card: ${JSON.stringify(seen)}`)
      }
      const axe = await axeCleanIn(page, `${INSTALL_DEMO} [data-e2e="install-ios-in-app"] section`)
      await card.getByRole("button", { name: "Not now" }).press("Enter")
      await card.waitFor({ state: "detached" })
      const focused = await page.evaluate(() => document.activeElement?.getAttribute("data-e2e"))
      const state = await part.locator('[data-e2e="install-mode"]').textContent()
      if (focused !== "install-mode" || state !== "mode: ios-in-app, dismissed: true") {
        throw new Error(`after Not now: focus on ${focused}, ${state}`)
      }
      return `Safari sentence, Not now only; hidden after Not now, focus on returnFocus; axe: ${axe}`
    },
  },
  {
    name: "InstallPrompt: Not now finishing while Install is still pending leaves Install busy " +
      "until Install settles",
    pageId: "system",
    run: async (page) => {
      const part = page.locator(`${INSTALL_DEMO} [data-e2e="install-caller"]`)
      await part.scrollIntoViewIfNeeded()
      await part.locator('[data-e2e="install-hold"]').click()
      const card = part.getByRole("region", { name: "Install this app from your own store" })
      const install = card.getByRole("button", { name: "Install" })
      await install.press("Enter")
      await install.and(page.locator('[aria-busy="true"][aria-disabled="true"]')).waitFor()
      await card.getByRole("button", { name: "Not now" }).press("Enter")
      await part.locator('[data-e2e="install-dismiss-settled"]').waitFor()
      const busyAfterDismiss = await install.evaluate((button) => ({
        busy: button.getAttribute("aria-busy"),
        disabled: button.getAttribute("aria-disabled"),
      }))
      if (busyAfterDismiss.busy !== "true" || busyAfterDismiss.disabled !== "true") {
        throw new Error(`after Not now finished: ${JSON.stringify(busyAfterDismiss)}`)
      }
      const axe = await axeCleanIn(page, `${INSTALL_DEMO} [data-e2e="install-caller"]`)
      await part.locator('[data-e2e="install-finish"]').click()
      await install.and(page.locator(':not([aria-busy="true"])')).waitFor()
      return `Install stayed busy until Install finished; axe: ${axe}`
    },
  },
  {
    name: "ConflictChooser: when the page hands over a new list while Keep mine saves, focus " +
      "still moves to the next conflict once the item leaves",
    pageId: "system",
    run: async (page) => {
      const chooser = page.locator(CONFLICT_INLINE)
      await page.locator(`${CONFLICT_DEMO} [data-e2e="conflict-slow-next"]`).click()
      await conflictButton(chooser, "1", "Keep mine").press("Enter")
      await chooser.locator('[data-conflict-id="1"]').waitFor({ state: "detached" })
      const focus = await focusedConflictButton(page)
      if (focus !== "2:Discard mine") throw new Error(`focus after the slow save: ${focus}`)
      const axe = await axeCleanIn(page, CONFLICT_INLINE)
      return `focus on ${focus}; axe: ${axe}`
    },
  },
  {
    name: "ConflictChooser: a failed choice keeps the item and says so under it, and a second " +
      "item's failure puts new text in the live region, led by that item's label",
    pageId: "system",
    run: async (page) => {
      const errors: string[] = []
      page.on("pageerror", (error) => errors.push(error.message))
      const chooser = page.locator(CONFLICT_INLINE)
      const region = chooser.locator('[role="status"]')
      const failNext = page.locator(`${CONFLICT_DEMO} [data-e2e="conflict-fail-next"]`)
      const said: string[] = []
      for (
        const [id, button, label] of [
          ["1", "Keep mine", "Buy milk"],
          ["2", "Discard mine", "Call the plumber"],
        ]
      ) {
        await failNext.click()
        await conflictButton(chooser, id, button).press("Enter")
        const under = chooser.locator(`[data-conflict-id="${id}"] .text-danger`)
        await under.filter({ hasText: CONFLICT_FAILED }).waitFor()
        await region.filter({ hasText: `${label}: ${CONFLICT_FAILED}` }).waitFor()
        said.push(await region.textContent() ?? "")
        const focus = await focusedConflictButton(page)
        if (focus !== `${id}:${button}`) throw new Error(`focus after failing ${id}: ${focus}`)
      }
      const items = await chooser.locator("[data-conflict-id]").count()
      const messages = await chooser.locator("[data-conflict-id] .text-danger").count()
      if (items !== 3 || messages !== 2 || said[0] === said[1]) {
        throw new Error(`items ${items}, messages ${messages}, said ${JSON.stringify(said)}`)
      }
      if (errors.length > 0) throw new Error(`uncaught: ${errors.join("; ")}`)
      const axe = await axeCleanIn(page, CONFLICT_INLINE)
      await conflictButton(chooser, "1", "Keep mine").press("Enter")
      await chooser.locator('[data-conflict-id="1"]').waitFor({ state: "detached" })
      const remainingMessages = await chooser.locator("[data-conflict-id] .text-danger").count()
      const itemTwoMessage = await chooser.locator('[data-conflict-id="2"] .text-danger').count()
      if (remainingMessages !== 1 || itemTwoMessage !== 1) {
        throw new Error(
          `after retrying 1: remaining ${remainingMessages}, item 2 ${itemTwoMessage}`,
        )
      }
      return `the region said ${JSON.stringify(said)}; axe: ${axe}`
    },
  },
  {
    name: "ConflictChooser: a choice that throws synchronously keeps the item, shows the " +
      "failure alongside earlier failures, and leaves nothing uncaught",
    pageId: "system",
    run: async (page) => {
      const errors: string[] = []
      page.on("pageerror", (error) => errors.push(error.message))
      const chooser = page.locator(CONFLICT_INLINE)
      const region = chooser.locator('[role="status"]')
      await page.locator(`${CONFLICT_DEMO} [data-e2e="conflict-fail-next"]`).click()
      await conflictButton(chooser, "1", "Keep mine").press("Enter")
      await chooser.locator('[data-conflict-id="1"] .text-danger')
        .filter({ hasText: CONFLICT_FAILED }).waitFor()
      await page.locator(`${CONFLICT_DEMO} [data-e2e="conflict-throw-next"]`).click()
      await conflictButton(chooser, "2", "Discard mine").press("Enter")
      if (errors.length > 0) throw new Error(`uncaught: ${errors.join("; ")}`)
      await chooser.locator('[data-conflict-id="2"] .text-danger')
        .filter({ hasText: CONFLICT_FAILED }).waitFor()
      await region.filter({ hasText: `Call the plumber: ${CONFLICT_FAILED}` }).waitFor()
      const focus = await focusedConflictButton(page)
      const items = await chooser.locator("[data-conflict-id]").count()
      const messages = await chooser.locator("[data-conflict-id] .text-danger").count()
      if (items !== 3 || messages !== 2 || focus !== "2:Discard mine") {
        throw new Error(`items ${items}, messages ${messages}, focus ${focus}`)
      }
      const axe = await axeCleanIn(page, CONFLICT_INLINE)
      return `both failures shown with zero pageerrors; axe: ${axe}`
    },
  },
  {
    name: "Calendar: PageDown then ArrowRight before redraw leaves April 12 focused and tabbable",
    pageId: "system",
    run: async (page) => {
      const card = `#demo-Calendar [data-e2e="calendar-interactive"]`
      const grid = page.locator(`${card} [role="grid"]`)
      await grid.locator('[data-calendar-date="2026-03-11"]').focus()
      // Dispatch both keys before Preact can redraw, following focus as it moves to the grid.
      await page.evaluate(() => {
        for (const key of ["PageDown", "ArrowRight"]) {
          document.activeElement!.dispatchEvent(
            new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
          )
        }
      })
      await grid.locator('[data-calendar-date="2026-04-01"]').waitFor()
      const { focused, stops } = await grid.evaluate((grid) => ({
        focused: document.activeElement?.getAttribute("data-calendar-date"),
        stops: Array.from(
          grid.querySelectorAll('[tabindex="0"]'),
          (day) => day.getAttribute("data-calendar-date"),
        ),
      }))
      if (focused !== "2026-04-12" || stops.length !== 1 || stops[0] !== focused) {
        throw new Error(
          `expected April 12 focused and sole Tab stop, got ${focused} and [${stops}]`,
        )
      }
      return await axeCleanIn(page, card)
    },
  },
  {
    name: "Calendar right to left: ArrowLeft moves to the next day and ArrowRight to the day " +
      "before, as the grid's columns run",
    pageId: "system",
    run: async (page) => {
      const stage = await showArabic(page, "#demo-Calendar")
      const grid = stage.locator(`[data-e2e="calendar-interactive"] [role="grid"]`)
      const day = (date: string) => grid.locator(`[data-calendar-date="${date}"]`)
      const focusedDay = () =>
        page.evaluate(() => document.activeElement?.getAttribute("data-calendar-date"))
      await day("2026-03-11").focus()
      await page.keyboard.press("ArrowLeft")
      const left = await focusedDay()
      await page.keyboard.press("ArrowRight")
      await page.keyboard.press("ArrowRight")
      const right = await focusedDay()
      if (left !== "2026-03-12" || right !== "2026-03-10") {
        throw new Error(`from 11 March, ArrowLeft reached ${left} and two ArrowRights ${right}`)
      }
      return `ArrowLeft → ${left}, then ArrowRight twice → ${right}`
    },
  },
  {
    name: "Calendar with firstWeekday 7 in en-GB: Sunday is the first column, and from " +
      "Wednesday 5 August Home and End go to Sunday 2 and Saturday 8 August",
    pageId: "system",
    run: async (page) => {
      const card = `#demo-Calendar [data-e2e="calendar-first-weekday"]`
      const grid = page.locator(`${card} [role="grid"]`)
      const first = (await grid.locator(`[role="columnheader"]`).first().textContent())?.trim()
      const focusedDay = () =>
        page.evaluate(() => document.activeElement?.getAttribute("data-calendar-date"))
      await grid.locator(`[data-calendar-date="2026-08-05"]`).focus()
      await page.keyboard.press("Home")
      const home = await focusedDay()
      await page.keyboard.press("End")
      const end = await focusedDay()
      if (first !== "Sun" || home !== "2026-08-02" || end !== "2026-08-08") {
        throw new Error(`first column ${first}; from 5 August Home reached ${home}, End ${end}`)
      }
      const axe = await axeCleanIn(page, card)
      return `first column ${first}; Home → ${home}, End → ${end}; ${axe}`
    },
  },
  {
    name: "Calendar in Arabic: at 390 px each weekday header shows its one-letter name, at " +
      "1440 px the full name",
    pageId: "system",
    run: async (page) => {
      const card = page.locator(`#demo-Calendar`)
      await card.locator(`[data-e2e="calendar-locale-ar-EG"]`).first().click()
      const row = card.locator(`[role="row"][lang="ar-EG"]`).first()
      await row.waitFor()
      const read = () =>
        row.evaluate((element) =>
          [...element.children].map((header) => {
            const shown = [...header.children].filter((span) =>
              (span as HTMLElement).checkVisibility()
            )
            return {
              shown: shown.map((span) => span.textContent ?? ``),
              spans: header.children.length,
            }
          })
        )
      await page.setViewportSize({ width: 390, height: 900 })
      const phone = await read()
      const axe = await axeCleanIn(page, `#demo-Calendar`)
      await page.setViewportSize({ width: 1440, height: 900 })
      const desktop = await read()
      const letters = phone.map((header) => header.shown[0])
      if (
        phone.length !== 7 ||
        phone.some((header) => header.shown.length !== 1 || [...header.shown[0]].length !== 1) ||
        new Set(letters).size !== 7 ||
        desktop.some((header) =>
          header.spans !== 2 || header.shown.length !== 1 || [...header.shown[0]].length < 2
        )
      ) {
        throw new Error(`390 px: ${JSON.stringify(phone)}; 1440 px: ${JSON.stringify(desktop)}`)
      }
      return `390 px: ${letters.join(" ")}; 1440 px: ${
        desktop.map((h) => h.shown[0]).join(" ")
      }; ${axe}`
    },
  },
  {
    name:
      "Calendar month arrows at 390 px: every arrow, button, link or inert, is at least 44 by " +
      "44 px, the month name still fits beside them, and axe finds nothing",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 900 })
      const boxes = await calendarArrowBoxes(page)
      const small = boxes.filter((box) => box.width < 44 || box.height < 44)
      if (small.length > 0) throw new Error(`arrows under 44 px: ${JSON.stringify(small)}`)
      const crowded = boxes.filter((box) =>
        box.headingRight > box.left || box.cardRight < box.right
      )
      if (crowded.length > 0) throw new Error(`header row overflows: ${JSON.stringify(crowded)}`)
      const axe = await axeCleanIn(page, "#demo-Calendar")
      return `${boxes.length} arrows, ${boxes.map((box) => box.kind).join(" ")}, all 44 px or ` +
        `more; ${axe}`
    },
  },
  {
    name: "Calendar month arrows at 640 and 1024 px: every arrow is 36 by 36 px",
    pageId: "system",
    run: async (page) => {
      for (const width of [640, 1024]) {
        await page.setViewportSize({ width, height: 900 })
        const boxes = await calendarArrowBoxes(page)
        const wrong = boxes.filter((box) => box.width !== 36 || box.height !== 36)
        if (wrong.length > 0) {
          throw new Error(`at ${width} px, arrows not 36 by 36 px: ${JSON.stringify(wrong)}`)
        }
      }
      return "All arrows are 36 by 36 px at both widths"
    },
  },
  {
    name: "Calendar: with forced colours the chosen day uses Highlight fill, today has a border, " +
      "and focus stays visible",
    pageId: "system",
    run: async (page) => {
      await page.emulateMedia({ forcedColors: "active", colorScheme: "light" })
      const card = page.locator("#demo-Calendar")
      const readSystemColors = () =>
        card.evaluate((element) => {
          const probe = (color: string) => {
            const span = document.createElement("span")
            span.style.color = color
            element.append(span)
            const resolved = getComputedStyle(span).color
            span.remove()
            return resolved
          }
          return {
            highlight: probe("Highlight"),
            highlightText: probe("HighlightText"),
            canvasText: probe("CanvasText"),
          }
        })
      type SystemColors = Awaited<ReturnType<typeof readSystemColors>>
      const lightColors = await readSystemColors()
      const read = async (locator: Locator) => {
        // `cellBase` uses `transition-colors`, which transitions `outline-color` in Tailwind v4;
        // wait for CSS transitions on the cell to settle before reading computed colours.
        const handle = await locator.elementHandle()
        if (!handle) throw new Error(`element not found for ${locator}`)
        try {
          await page.waitForFunction(
            (element) =>
              element.getAnimations().every((animation) => !(animation instanceof CSSTransition)),
            handle,
          )
          return await handle.evaluate((element) => {
            const style = getComputedStyle(element)
            const rect = element.getBoundingClientRect()
            const sides = ["Top", "Right", "Bottom", "Left"] as const
            return {
              bg: style.backgroundColor,
              fg: style.color,
              borders: sides.map((side) => ({
                style: style[`border${side}Style`],
                width: style[`border${side}Width`],
                color: style[`border${side}Color`],
              })),
              outlineStyle: style.outlineStyle,
              outlineWidth: style.outlineWidth,
              outlineOffset: style.outlineOffset,
              outlineColor: style.outlineColor,
              boxShadow: style.boxShadow,
              width: Math.round(rect.width * 100) / 100,
              height: Math.round(rect.height * 100) / 100,
            }
          })
        } finally {
          await handle.dispose()
        }
      }
      type CellStyle = Awaited<ReturnType<typeof read>>
      const isChosen = (s: CellStyle, c: SystemColors) =>
        s.bg === c.highlight && s.fg === c.highlightText
      const hasBorder = (s: CellStyle, c: SystemColors) =>
        s.borders.every((b) => b.style === "solid" && b.width === "1px" && b.color === c.canvasText)
      const noBorder = (s: CellStyle) =>
        s.borders.every((b) => b.style === "none" || b.width === "0px")
      const isTransparent = (value: string) =>
        value === "transparent" || value === "rgba(0, 0, 0, 0)"
      const hasChosenFocusOutline = (s: CellStyle, c: SystemColors) =>
        s.outlineStyle === "solid" && s.outlineWidth === "2px" && s.outlineOffset === "-4px" &&
        s.outlineColor === c.highlightText && s.boxShadow === "none"
      const hasVisibleFocusOutline = (s: CellStyle) =>
        s.outlineStyle === "solid" && s.outlineWidth === "2px" && s.outlineOffset === "-2px" &&
        !isTransparent(s.outlineColor) && s.outlineColor !== s.bg
      const unhover = async (locator: Locator) => {
        await page.mouse.move(0, 0)
        await locator.and(page.locator(":not(:hover)")).waitFor()
      }

      const localeDemo = card.locator(`[data-e2e="calendar-locale"]`)
      const chosenLink = localeDemo.locator(`[data-calendar-date="2026-03-12"]`)
      const todayLink = localeDemo.locator(`[data-calendar-date="2026-03-10"]`)
      const ordinaryLink = localeDemo.locator(`[data-calendar-date="2026-03-11"]`)
      const disabledLink = localeDemo.locator(`[data-calendar-date="2026-03-13"]`)
      await chosenLink.waitFor()
      await unhover(chosenLink)
      const chosenLinkRest = await read(chosenLink)
      const todayLinkRest = await read(todayLink)
      const ordinaryLinkRest = await read(ordinaryLink)
      const disabledLinkRest = await read(disabledLink)
      if (
        !isChosen(chosenLinkRest, lightColors) ||
        chosenLinkRest.bg === todayLinkRest.bg ||
        chosenLinkRest.bg === ordinaryLinkRest.bg
      ) {
        throw new Error(
          `link chosen day is ${chosenLinkRest.bg}/${chosenLinkRest.fg}, expected ` +
            `${lightColors.highlight}/${lightColors.highlightText} distinct from today ` +
            `(${todayLinkRest.bg}) and ordinary (${ordinaryLinkRest.bg})`,
        )
      }
      if (
        todayLinkRest.bg === lightColors.highlight ||
        !hasBorder(todayLinkRest, lightColors) ||
        todayLinkRest.width !== ordinaryLinkRest.width ||
        todayLinkRest.height !== ordinaryLinkRest.height
      ) {
        throw new Error(
          `link today is ${JSON.stringify(todayLinkRest)}, ordinary is ` +
            `${
              JSON.stringify(ordinaryLinkRest)
            }, expected 1px solid ${lightColors.canvasText} border`,
        )
      }
      if (ordinaryLinkRest.bg === lightColors.highlight || !noBorder(ordinaryLinkRest)) {
        throw new Error(`link ordinary day is ${JSON.stringify(ordinaryLinkRest)}`)
      }
      if (disabledLinkRest.bg === lightColors.highlight || !noBorder(disabledLinkRest)) {
        throw new Error(`link disabled day is ${JSON.stringify(disabledLinkRest)}`)
      }
      await chosenLink.hover()
      await chosenLink.and(page.locator(":hover")).waitFor()
      const chosenLinkHovered = await read(chosenLink)
      if (!isChosen(chosenLinkHovered, lightColors)) {
        throw new Error(`link chosen hovered is ${chosenLinkHovered.bg}/${chosenLinkHovered.fg}`)
      }
      await unhover(chosenLink)
      await ordinaryLink.focus()
      await page.keyboard.press("ArrowRight")
      await chosenLink.and(page.locator(":focus-visible")).waitFor()
      const chosenLinkFocused = await read(chosenLink)
      if (
        !isChosen(chosenLinkFocused, lightColors) ||
        !hasChosenFocusOutline(chosenLinkFocused, lightColors)
      ) {
        throw new Error(
          `link chosen focused is ${JSON.stringify(chosenLinkFocused)}, expected ` +
            `${lightColors.highlight}/${lightColors.highlightText}, 2px solid ` +
            `${lightColors.highlightText} at -4px, and box-shadow none`,
        )
      }
      await page.keyboard.press("ArrowLeft")
      await ordinaryLink.and(page.locator(":focus-visible")).waitFor()
      const ordinaryLinkFocused = await read(ordinaryLink)
      if (!noBorder(ordinaryLinkFocused) || !hasVisibleFocusOutline(ordinaryLinkFocused)) {
        throw new Error(
          `link ordinary focused is ${JSON.stringify(ordinaryLinkFocused)}, expected no border ` +
            `and a visible 2px solid outline at -2px`,
        )
      }
      await page.keyboard.press("ArrowLeft")
      await todayLink.and(page.locator(":focus-visible")).waitFor()
      const todayLinkFocused = await read(todayLink)
      if (!hasBorder(todayLinkFocused, lightColors) || !hasVisibleFocusOutline(todayLinkFocused)) {
        throw new Error(
          `link today focused is ${JSON.stringify(todayLinkFocused)}, expected 1px border and ` +
            `a visible 2px solid outline at -2px`,
        )
      }

      const interactiveDemo = card.locator(`[data-e2e="calendar-interactive"]`)
      const chosenButton = interactiveDemo.locator(`[data-calendar-date="2026-03-12"]`)
      const ordinaryButton = interactiveDemo.locator(`[data-calendar-date="2026-03-11"]`)
      const disabledTodayButton = interactiveDemo.locator(`[data-calendar-date="2026-03-10"]`)
      await chosenButton.click()
      await interactiveDemo.locator(`[data-e2e="calendar-picked"]`, { hasText: "2026-03-12" })
        .waitFor()
      await unhover(chosenButton)
      const chosenButtonRest = await read(chosenButton)
      const ordinaryButtonRest = await read(ordinaryButton)
      const disabledTodayRest = await read(disabledTodayButton)
      if (!isChosen(chosenButtonRest, lightColors)) {
        throw new Error(`button chosen day is ${chosenButtonRest.bg}/${chosenButtonRest.fg}`)
      }
      if (ordinaryButtonRest.bg === lightColors.highlight || !noBorder(ordinaryButtonRest)) {
        throw new Error(`button ordinary day is ${JSON.stringify(ordinaryButtonRest)}`)
      }
      if (disabledTodayRest.bg === lightColors.highlight || !noBorder(disabledTodayRest)) {
        throw new Error(`button disabled today is ${JSON.stringify(disabledTodayRest)}`)
      }
      await chosenButton.hover()
      await chosenButton.and(page.locator(":hover")).waitFor()
      const chosenButtonHovered = await read(chosenButton)
      if (!isChosen(chosenButtonHovered, lightColors)) {
        throw new Error(
          `button chosen hovered is ${chosenButtonHovered.bg}/${chosenButtonHovered.fg}`,
        )
      }
      await unhover(chosenButton)
      await ordinaryButton.focus()
      await page.keyboard.press("ArrowRight")
      await chosenButton.and(page.locator(":focus-visible")).waitFor()
      const chosenButtonFocused = await read(chosenButton)
      if (
        !isChosen(chosenButtonFocused, lightColors) ||
        !hasChosenFocusOutline(chosenButtonFocused, lightColors)
      ) {
        throw new Error(
          `button chosen focused is ${JSON.stringify(chosenButtonFocused)}, expected ` +
            `${lightColors.highlight}/${lightColors.highlightText}, 2px solid ` +
            `${lightColors.highlightText} at -4px, and box-shadow none`,
        )
      }
      await page.keyboard.press("ArrowLeft")
      await ordinaryButton.and(page.locator(":focus-visible")).waitFor()
      const ordinaryButtonFocused = await read(ordinaryButton)
      if (!noBorder(ordinaryButtonFocused) || !hasVisibleFocusOutline(ordinaryButtonFocused)) {
        throw new Error(
          `button ordinary focused is ${JSON.stringify(ordinaryButtonFocused)}, expected no ` +
            `border and a visible 2px solid outline at -2px`,
        )
      }

      const firstWeekdayDemo = card.locator(`[data-e2e="calendar-first-weekday"]`)
      const todayAndChosen = firstWeekdayDemo.locator(`[data-calendar-date="2026-08-05"]`)
      await unhover(todayAndChosen)
      const todayBeforeClick = await read(todayAndChosen)
      if (
        todayBeforeClick.bg === lightColors.highlight || !hasBorder(todayBeforeClick, lightColors)
      ) {
        throw new Error(`button today before click is ${JSON.stringify(todayBeforeClick)}`)
      }
      await todayAndChosen.click()
      await firstWeekdayDemo.locator(`[role="gridcell"][aria-selected="true"]`)
        .locator(`[data-calendar-date="2026-08-05"]`).waitFor()
      await unhover(todayAndChosen)
      const todayAfterClick = await read(todayAndChosen)
      if (!isChosen(todayAfterClick, lightColors)) {
        throw new Error(`chosen === today is ${todayAfterClick.bg}/${todayAfterClick.fg}`)
      }

      await page.emulateMedia({ forcedColors: "active", colorScheme: "dark" })
      const darkColors = await readSystemColors()
      await unhover(chosenLink)
      const darkChosenRest = await read(chosenLink)
      if (!isChosen(darkChosenRest, darkColors)) {
        throw new Error(
          `dark link chosen day is ${darkChosenRest.bg}/${darkChosenRest.fg}, expected ` +
            `${darkColors.highlight}/${darkColors.highlightText}`,
        )
      }
      await ordinaryLink.focus()
      await page.keyboard.press("ArrowRight")
      await chosenLink.and(page.locator(":focus-visible")).waitFor()
      const darkChosenFocused = await read(chosenLink)
      if (
        !isChosen(darkChosenFocused, darkColors) ||
        !hasChosenFocusOutline(darkChosenFocused, darkColors)
      ) {
        throw new Error(
          `dark link chosen focused is ${JSON.stringify(darkChosenFocused)}, expected ` +
            `${darkColors.highlight}/${darkColors.highlightText}, 2px solid ` +
            `${darkColors.highlightText} at -4px, and box-shadow none`,
        )
      }
      await page.keyboard.press("ArrowLeft")
      await ordinaryLink.and(page.locator(":focus-visible")).waitFor()
      const darkOrdinaryFocused = await read(ordinaryLink)
      if (!noBorder(darkOrdinaryFocused) || !hasVisibleFocusOutline(darkOrdinaryFocused)) {
        throw new Error(
          `dark link ordinary focused is ${JSON.stringify(darkOrdinaryFocused)}, expected no ` +
            `border and a visible 2px solid outline at -2px`,
        )
      }

      await page.emulateMedia({ forcedColors: "none", colorScheme: "no-preference" })
      await unhover(todayLink)
      const normalChosen = await read(chosenLink)
      const normalToday = await read(todayLink)
      if (!noBorder(normalToday) || normalChosen.bg === normalToday.bg) {
        throw new Error(
          `normal mode today ${JSON.stringify(normalToday)} vs chosen ${normalChosen.bg}`,
        )
      }
      const axe = await axeCleanIn(page, "#demo-Calendar")
      return `light chosen ${chosenLinkRest.bg}/${chosenLinkRest.fg}, today border 1px ` +
        `${lightColors.canvasText}, chosen focus ${chosenLinkFocused.outlineWidth} ` +
        `${chosenLinkFocused.outlineStyle} ${chosenLinkFocused.outlineColor} at ` +
        `${chosenLinkFocused.outlineOffset} (boxShadow ${chosenLinkFocused.boxShadow}), ` +
        `dark chosen ${darkChosenFocused.bg}/${darkChosenFocused.fg} focus ` +
        `${darkChosenFocused.outlineColor} at ${darkChosenFocused.outlineOffset}, neighbour at ` +
        `${darkOrdinaryFocused.outlineOffset}; ${axe}`
    },
  },
  {
    name: "Rail cuts a long label at its own end, English or Arabic, in an English and an Arabic " +
      "shell, and a short sheet label stays beside its icon",
    pageId: "system",
    run: async (page) => {
      const words = { English: "Internationalisation".repeat(5), Arabic: "المستندات".repeat(12) }
      const label = (entry: Locator) => entry.locator("> span:not([aria-hidden])").first()
      const checkCut = async (entry: Locator, where: string) => {
        for (const [language, word] of Object.entries(words)) {
          const seen = await label(entry).evaluate((span, text) => {
            span.textContent = text
            const box = span.getBoundingClientRect()
            const inside = (index: number) => {
              const range = document.createRange()
              range.setStart(span.firstChild!, index)
              range.setEnd(span.firstChild!, index + 1)
              const letter = range.getBoundingClientRect()
              return letter.width > 0 && letter.left >= box.left - 1 &&
                letter.right <= box.right + 1 && letter.top >= box.top - 1 &&
                letter.bottom <= box.bottom + 1
            }
            return {
              overflows: span.scrollWidth > span.clientWidth ||
                span.scrollHeight > span.clientHeight,
              first: inside(0),
              last: inside(text.length - 1),
            }
          }, word)
          if (!seen.overflows || !seen.first || seen.last) {
            throw new Error(
              `${where}, ${language} label: overflows ${seen.overflows}, first letter inside ` +
                `${seen.first}, last letter inside ${seen.last}; expected true, true, false`,
            )
          }
        }
      }
      const checkShell = async (shell: string) => {
        await page.setViewportSize({ width: 1024, height: 900 })
        const cell = inCard(page, RAIL_CARD, "rail-shell-rail")
          .locator(`[data-e2e="rail-shell-entry"]`).first()
        await cell.waitFor({ state: "visible" })
        await checkCut(cell, `${shell} shell, labels column`)
        await page.setViewportSize({ width: 390, height: 844 })
        const more = inCard(page, RAIL_CARD, "rail-shell-more")
        await more.scrollIntoViewIfNeeded()
        const tab = inCard(page, RAIL_CARD, "rail-shell-tabbar")
          .locator(`[data-e2e="rail-shell-entry"]`).first()
        await checkCut(tab, `${shell} shell, tab`)
        await checkCut(more, `${shell} shell, More tab`)
        await more.click()
        const rows = inCard(page, RAIL_CARD, "rail-shell-dialog")
          .locator(`[data-e2e="rail-shell-entry"]`)
        await rows.first().waitFor({ state: "visible" })
        await checkCut(rows.first(), `${shell} shell, sheet row`)
        return rows.nth(1)
      }
      await checkShell("English")
      await showArabic(page, RAIL_CARD)
      const short = await checkShell("Arabic")
      const gap = await label(short).evaluate((span) => {
        const text = document.createRange()
        text.selectNodeContents(span)
        const icon = span.previousElementSibling!.getBoundingClientRect()
        return icon.left - text.getBoundingClientRect().right
      })
      if (Math.abs(gap - 12) > 1) {
        throw new Error(`a short sheet label is ${gap} px from its icon, not 12`)
      }
      return `each of 16 long labels keeps its first letter; a short one is ${gap} px from its icon`
    },
  },
  {
    name: "RailShell right to left from md: the column stands on the right edge, its tooltip " +
      "opens 8 px to its left, and the skip link shows at the right",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1024, height: 900 })
      const stage = await showArabic(page, "#demo-RailShell")
      const frame = stage.locator(`[data-e2e="rail-shell-demo"]`)
      const column = frame.locator(`[data-e2e="rail-shell-column"]`)
      await column.scrollIntoViewIfNeeded()
      const entry = frame.locator(`[data-e2e="rail-shell-rail"] [data-e2e="rail-shell-entry"]`)
        .first()
      const tip = tipOf(entry)
      await entry.focus()
      await page.keyboard.press("Shift+Tab")
      await page.keyboard.press("Tab")
      await tip.waitFor({ state: "visible" })
      const skip = frame.locator(`[data-e2e="rail-shell-skip-link"]`)
      await skip.focus()
      const [columnBox, tipBox, skipBox, frameBox] = await Promise.all([
        column.boundingBox(),
        tip.boundingBox(),
        skip.boundingBox(),
        frame.boundingBox(),
      ])
      if (!columnBox || !tipBox || !skipBox || !frameBox) throw new Error("a box is not drawn")
      const frameEnd = frameBox.x + frameBox.width
      const columnEnd = columnBox.x + columnBox.width
      const tipEnd = tipBox.x + tipBox.width
      // The skip link is `fixed`, so its `end-4` is measured from the layout viewport, which stops
      // short of a classic scrollbar: `clientWidth`, not the window's width.
      const viewport = await page.evaluate(() => document.documentElement.clientWidth)
      if (
        Math.abs(columnEnd - frameEnd) > 1 || Math.abs(tipEnd - (columnBox.x - 8)) > 1 ||
        Math.abs(skipBox.x + skipBox.width - (viewport - 16)) > 1
      ) {
        throw new Error(
          `column ${columnBox.x}–${columnEnd} in a frame ending at ${frameEnd}; tooltip ends at ` +
            `${tipEnd}, column starts at ${columnBox.x}; skip link ends at ` +
            `${skipBox.x + skipBox.width} of ${viewport}`,
        )
      }
      return `column ends at ${columnEnd}; tooltip ends at ${tipEnd}; skip link ends at ` +
        `${skipBox.x + skipBox.width}`
    },
  },
  {
    name: "RailShell from md pads the column's start side by that side's safe-area inset: the " +
      "left inset on the left left to right, the right inset on the right right to left",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1024, height: 900 })
      const session = await page.context().newCDPSession(page)
      // Two different insets, so a column padded by the wrong side's inset shows it too.
      await session.send("Emulation.setSafeAreaInsetsOverride", {
        insets: { left: 20, right: 36, top: 0, bottom: 0 },
      })
      const padding = async () => {
        const column = page.locator(`#demo-RailShell [data-e2e="rail-shell-column"]`)
        await column.scrollIntoViewIfNeeded()
        return await column.evaluate((element) => {
          const style = getComputedStyle(element)
          return `${style.direction} left ${style.paddingLeft} right ${style.paddingRight}`
        })
      }
      try {
        const ltr = await padding()
        await showArabic(page, "#demo-RailShell")
        const rtl = await padding()
        if (ltr !== "ltr left 20px right 0px" || rtl !== "rtl left 0px right 36px") {
          throw new Error(`left to right: ${ltr}; right to left: ${rtl}`)
        }
        return `${ltr}; ${rtl}`
      } finally {
        await session.send("Emulation.setSafeAreaInsetsOverride", {
          insets: { left: 0, right: 0, top: 0, bottom: 0 },
        })
        await session.detach()
      }
    },
  },
  {
    name: "AuthForm right to left: the password box stays left to right with its toggle inside " +
      "the right padding, before and after the password is shown",
    pageId: "system",
    run: async (page) => {
      const frame = await showArabic(page, "#demo-AuthForm")
      const password = frame.locator(`[data-e2e="auth-form-password"]`).first()
      const toggle = frame.locator(`[data-e2e="auth-form-password-toggle"]`).first()
      await password.scrollIntoViewIfNeeded()
      const measure = async () => {
        const [box, toggleBox, direction, padding] = await Promise.all([
          password.boundingBox(),
          toggle.boundingBox(),
          password.evaluate((input) => getComputedStyle(input).direction),
          password.evaluate((input) => parseFloat(getComputedStyle(input).paddingRight)),
        ])
        if (!box || !toggleBox) throw new Error("the password box is not drawn")
        return { direction, padding, toggleStart: toggleBox.x - (box.x + box.width - padding) }
      }
      const hidden = await measure()
      await toggle.click()
      await password.and(page.locator(`[type="text"]`)).waitFor()
      const shown = await measure()
      for (const state of [hidden, shown]) {
        if (state.direction !== "ltr" || state.padding < 40 || state.toggleStart < 0) {
          throw new Error(`hidden ${JSON.stringify(hidden)}; shown ${JSON.stringify(shown)}`)
        }
      }
      return `ltr both times; the toggle starts ${hidden.toggleStart} px into the right padding`
    },
  },
  {
    name: "SiteHeader at 320 × 568 without scripts: Tab reaches every page and language link " +
      "in both directions without sideways scrolling",
    pageId: "system",
    run: async (page) => {
      const browser = page.context().browser()
      if (!browser) throw new Error("no browser for the script-free phone menu")
      const context = await browser.newContext({
        javaScriptEnabled: false,
        viewport: { width: 320, height: 568 },
      })
      try {
        const tab = await context.newPage()
        await tab.goto(page.url())
        for (const dir of ["ltr", "rtl"]) {
          const selector = `#demo-SiteHeader [data-e2e="phone-languages"][dir="${dir}"]`
          const header = tab.locator(selector)
          if (await header.count() !== 1) throw new Error(`missing ${dir} phone language demo`)
          await header.evaluate((el) => el.scrollIntoView({ block: "start", behavior: "instant" }))
          const action = await header.locator("button").boundingBox()
          if (!action || action.width < 44 || action.height < 44) {
            throw new Error(`${dir} phone header action must be at least 44 × 44 px`)
          }
          await header.locator("summary").press("Enter")
          const panel = header.locator('[data-e2e="site-header-panel"]')
          if (!await panel.locator("a[hreflang]").count()) {
            throw new Error(`no ${dir} language links in the open panel`)
          }
          const fits = await panel.evaluate((el) =>
            el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth &&
            el.getBoundingClientRect().bottom <= innerHeight + 1 &&
            document.documentElement.scrollWidth <= innerWidth
          )
          if (!fits) throw new Error(`${dir} panel must scroll vertically and fit the phone`)
          for (const link of await panel.locator("a").all()) {
            await tab.keyboard.press("Tab")
            if (!await link.evaluate((el) => el.matches(":focus-visible"))) {
              throw new Error(`Tab missed ${await link.textContent()} in ${dir}`)
            }
            await expectNotCovered(link)
          }
        }
      } finally {
        await context.close()
      }
      const demo = '#demo-SiteHeader [data-e2e="phone-languages"]'
      await expectFitsInLanguages(page, {
        width: 360,
        languages: ["ar", "en"],
        open: async (language) => {
          await page.locator(`${demo}[lang="${language}"] summary`).press("Enter")
        },
        target: () => page.locator(`${demo} details[open] nav:has(a[hreflang])`),
      })
      await page.setViewportSize({ width: 390, height: 844 })
      return await axeCleanIn(page, `${demo}[lang="en"]`)
    },
  },
  {
    name: "SiteHeader without links, at 390 and 1280 px: the brand and the action show, with no " +
      "navigation and no menu button, and axe passes",
    pageId: "system",
    run: async (page) => {
      const bare = `#demo-SiteHeader [data-e2e="site-header-bare-demo"]`
      const header = page.locator(bare)
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 844 })
        await header.scrollIntoViewIfNeeded()
        const shown = await Promise.all([
          header.locator(`[data-e2e="site-header-bare-brand"]`).isVisible(),
          header.locator(`[data-e2e="site-header-bare-cta"]`).isVisible(),
        ])
        const navs = await header.locator("nav").count()
        const menus = await header.locator(`[data-e2e="site-header-menu-button"], details`).count()
        if (shown.includes(false) || navs > 0 || menus > 0) {
          throw new Error(
            `at ${width} px: brand and action shown ${shown}, ${navs} nav, ${menus} menu`,
          )
        }
      }
      return await axeCleanIn(page, bare)
    },
  },
  ...([true, false] as const).map((javaScriptEnabled): Spec => {
    const mode = javaScriptEnabled ? "with JavaScript" : "without JavaScript"
    return {
      name: "SiteHeader with a LanguagePicker menu, at 320 and 390 px: the open language panel " +
        "stays 16 px inside both edges of the bar and of the screen, left to right and right to " +
        `left, ${mode}`,
      pageId: "system",
      run: async (page, operation) => {
        const seen: string[] = []
        const { close, tab, header, globe, languages } = await openLanguageHeader(
          page,
          javaScriptEnabled,
          "ltr",
          operation,
        )
        try {
          for (const dir of ["ltr", "rtl"] as const) {
            if (dir === "rtl") {
              operation(`switching to ${dir} at 390 px (${mode})`)
              await tab.setViewportSize({ width: 390, height: 844 })
              await tab.evaluate((value) => document.documentElement.dir = value, dir)
            }
            operation(`opening language panel (${dir}, ${mode})`)
            await globe.click()
            await languages.waitFor()
            for (const width of [390, 320]) {
              operation(`measuring language panel at ${width} px (${dir}, ${mode})`)
              await tab.setViewportSize({ width, height: 844 })
              const [box, bar] = [await languages.boundingBox(), await header.boundingBox()]
              const where = `${width} px, ${dir}, JavaScript ${javaScriptEnabled ? "on" : "off"}`
              if (!box || !bar) throw new Error(`no language panel or bar at ${where}`)
              const [start, end] = [Math.round(box.x), Math.round(box.x + box.width)]
              const [barStart, barEnd] = [Math.round(bar.x), Math.round(bar.x + bar.width)]
              if (start < Math.max(16, barStart + 16) || end > Math.min(width, barEnd) - 16) {
                throw new Error(
                  `the panel spans ${start} to ${end} px, the bar ${barStart} to ${barEnd}, at ${where}`,
                )
              }
              seen.push(`${start}-${end} in ${barStart}-${barEnd}`)
            }
            operation(`closing language panel (${dir}, ${mode})`)
            await globe.click()
            await languages.waitFor({ state: "hidden" })
          }
        } finally {
          await close()
        }
        return `panel spans ${seen.join(", ")} px`
      },
    }
  }),
  {
    name: "SiteHeader with a LanguagePicker menu at 390 px: opening the language menu closes " +
      "the links' menu and opening the links' menu closes the language menu, with JavaScript " +
      "and without",
    pageId: "system",
    run: async (page, operation) => {
      for (const javaScriptEnabled of [true, false]) {
        const { close, globe, languages, menuButton, links } = await openLanguageHeader(
          page,
          javaScriptEnabled,
          "ltr",
          operation,
        )
        const mode = `JavaScript ${javaScriptEnabled ? "on" : "off"}`
        try {
          operation(`opening links' menu (${mode})`)
          await menuButton.click()
          await links.waitFor()
          operation(`opening language menu (${mode})`)
          await globe.click()
          await languages.waitFor()
          await links.waitFor({ state: "hidden" }).catch(() => {
            throw new Error(`the links' menu stayed open under the language menu, ${mode}`)
          })
          operation(`reopening links' menu (${mode})`)
          await menuButton.click()
          await links.waitFor()
          await languages.waitFor({ state: "hidden" }).catch(() => {
            throw new Error(`the language menu stayed open under the links' menu, ${mode}`)
          })
        } finally {
          await close()
        }
      }
      return "each menu closed the other, with JavaScript and without"
    },
  },
  {
    name: "SiteHeader at 390 px: a Ctrl-click or Shift-click on a link in the phone panel leaves " +
      "the panel open, and a plain click closes it",
    pageId: "system",
    run: async (page, operation) => {
      const { close, menuButton, links } = await openLanguageHeader(page, true, "ltr", operation)
      try {
        await menuButton.click()
        await links.waitFor()
        const link = links.getByRole("link", { name: "Product", exact: true })
        // Keep every click on this page: the check is about the panel, not where the link goes.
        await link.evaluate((element) =>
          element.addEventListener("click", (event) => event.preventDefault())
        )
        for (const modifier of ["Control", "Shift"] as const) {
          await link.click({ modifiers: [modifier] })
          if (!await links.isVisible()) {
            throw new Error(`a ${modifier}-click on a panel link closed the panel`)
          }
        }
        await link.click()
        await links.waitFor({ state: "hidden" }).catch(() => {
          throw new Error(`a plain click on a panel link left the panel open`)
        })
      } finally {
        await close()
      }
      return "modified clicks left the panel open, a plain click closed it"
    },
  },
  {
    name: "SiteHeader at 320 and 390 px: the phone menu closes when Tab or Shift+Tab leaves it, " +
      "and the control Tab reaches is not covered",
    pageId: "system",
    run: async (page) => {
      const header = page.locator(LANGUAGE_HEADER)
      await expectClosesWhenFocusLeaves(page, {
        menu: header.locator("details"),
        before: header.getByRole("button", { name: "Try demo", exact: true }),
        after: page.locator(`#demo-SiteHeader [data-e2e="site-header-bare-cta"]`),
      })
      return "closed at both ends, open in between"
    },
  },
  {
    name: "SiteHeader at 390 px: Escape in a modal dialog opened from the phone menu closes only " +
      "the dialog, and focus returns to the control that opened it",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const header = page.locator(LANGUAGE_HEADER)
      await header.locator(`[data-e2e="site-header-menu-button"]`).click()
      await header.locator(`[data-e2e="site-header-panel"]`).evaluate((panel) => {
        const trigger = document.createElement("button")
        trigger.textContent = "Open a dialog"
        const dialog = document.createElement("dialog")
        dialog.dataset.e2e = "above-menu"
        dialog.innerHTML = "<button>In the dialog</button>"
        trigger.addEventListener("click", () => dialog.showModal())
        panel.append(trigger)
        document.body.append(dialog)
      })
      const trigger = header.getByRole("button", { name: "Open a dialog", exact: true })
      const dialog = page.locator(`dialog[data-e2e="above-menu"]`)
      await trigger.click()
      await dialog.and(page.locator(":modal")).waitFor()
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "hidden" })
      if (!await header.locator("details").evaluate((menu) => (menu as HTMLDetailsElement).open)) {
        throw new Error("the menu behind the dialog closed too")
      }
      if (!await trigger.evaluate((node) => node === document.activeElement)) {
        throw new Error("focus is not on the control that opened the dialog")
      }
      return "only the dialog closed"
    },
  },
  {
    name: "SiteFooter at 390 px: an external link with a 60-character label keeps its icon at " +
      "16 px",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const link = page.locator(`[data-e2e="site-footer-demo"] a[href="https://github.com/"]`)
      await link.scrollIntoViewIfNeeded()
      await link.evaluate((element) => {
        const label = [...element.childNodes].find((node) => node.nodeType === Node.TEXT_NODE)
        if (!label) throw new Error(`the external link has no text node`)
        label.textContent = `A`.repeat(60)
      })
      const box = await link.locator(`svg`).boundingBox()
      if (!box) throw new Error(`the external link shows no icon`)
      if (box.width !== 16 || box.height !== 16) {
        throw new Error(`the icon is ${box.width}×${box.height} px`)
      }
      const axe = await axeCleanIn(page, `[data-e2e="site-footer-demo"]`)
      return `icon 16×16 px; ${axe}`
    },
  },
  {
    name: "SiteFooter at 1440 px: columns size to their content with a steady gap (#1729)",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const demo = page.locator('[data-e2e="site-footer-demo"]')
      await demo.scrollIntoViewIfNeeded()
      const columns = await demo.locator("footer nav").evaluateAll((elements) =>
        elements.map((element) => {
          const rect = element.getBoundingClientRect()
          const range = document.createRange()
          let contentWidth = 0
          for (const item of element.querySelectorAll("h2, a")) {
            range.selectNodeContents(item)
            contentWidth = Math.max(contentWidth, range.getBoundingClientRect().width)
          }
          return {
            label: element.getAttribute("aria-label") ?? "",
            left: rect.left,
            right: rect.right,
            top: rect.top,
            width: rect.width,
            contentWidth,
          }
        })
      )
      if (columns.length < 3) {
        throw new Error(`expected at least 3 footer columns, got ${columns.length}`)
      }
      for (const column of columns) {
        if (Math.abs(column.top - columns[0].top) > 1) {
          throw new Error(
            `${column.label} wrapped onto another row (top ${column.top} vs ${columns[0].top})`,
          )
        }
        if (column.width > column.contentWidth + 12) {
          throw new Error(
            `${column.label} is ${Math.round(column.width)} px wide for ${
              Math.round(column.contentWidth)
            } px of content`,
          )
        }
      }
      if (!(columns[0].width < columns[2].width)) {
        throw new Error(
          `short first column (${columns[0].label}, ${Math.round(columns[0].width)} px) is not ` +
            `narrower than wider column (${columns[2].label}, ${Math.round(columns[2].width)} px)`,
        )
      }
      const gap1 = columns[1].left - columns[0].right
      const gap2 = columns[2].left - columns[1].right
      if (Math.abs(gap1 - 48) > 1 || Math.abs(gap2 - 48) > 1) {
        throw new Error(
          `column gaps are ${Math.round(gap1)} px and ${Math.round(gap2)} px; wanted steady 48 px`,
        )
      }
      const axe = await axeCleanIn(page, '[data-e2e="site-footer-demo"]')
      return `${columns.map((c) => `${c.label} ${Math.round(c.width)}px`).join(", ")}; gaps ${
        Math.round(gap1)
      }px, ${Math.round(gap2)}px; ${axe}`
    },
  },
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name: `SiteFooter links reached with Tab draw the house focus ring in ${colorScheme} (#1729)`,
    pageId: "system",
    colorScheme,
    run: async (page) => {
      const links = page.locator('[data-e2e="site-footer-demo"] footer nav a')
      const count = await links.count()
      if (count === 0) throw new Error("SiteFooter demo has no links")
      const readOutline = (locator: ReturnType<typeof links.nth>) =>
        locator.evaluate((element) => {
          const probe = document.createElement("span")
          probe.style.color = "var(--color-ring)"
          element.after(probe)
          const ringToken = getComputedStyle(probe).color
          probe.remove()
          const style = getComputedStyle(element)
          return {
            style: style.outlineStyle,
            width: style.outlineWidth,
            offset: style.outlineOffset,
            color: style.outlineColor,
            radius: style.borderTopLeftRadius,
            ringToken,
          }
        })

      for (let i = 0; i < count; i++) {
        const link = links.nth(i)
        await link.scrollIntoViewIfNeeded()
        const before = await readOutline(link)
        if (before.style !== "none") {
          throw new Error(`link ${i} draws a ${before.style} outline before focus`)
        }
        await link.focus()
        await page.keyboard.press("Shift+Tab")
        await page.keyboard.press("Tab")
        await link.and(page.locator(":focus-visible")).waitFor()
        const focused = await readOutline(link)
        if (
          focused.style !== "solid" || focused.width !== "2px" || focused.offset !== "2px" ||
          focused.color !== focused.ringToken || focused.radius === "0px"
        ) {
          throw new Error(
            `link ${i} focused draws ${focused.width} ${focused.style} ${focused.color} ` +
              `(offset ${focused.offset}, radius ${focused.radius}); ` +
              `wanted 2px solid ${focused.ringToken}, offset 2px, rounded`,
          )
        }
      }

      // Also verify the ring holds without `.theme-base` on <body>.
      const first = links.first()
      await page.evaluate(() => document.body.classList.remove("theme-base"))
      try {
        await first.focus()
        await page.keyboard.press("Shift+Tab")
        await page.keyboard.press("Tab")
        await first.and(page.locator(":focus-visible")).waitFor()
        const withoutBase = await readOutline(first)
        if (
          withoutBase.style !== "solid" || withoutBase.width !== "2px" ||
          withoutBase.offset !== "2px" || withoutBase.color !== withoutBase.ringToken
        ) {
          throw new Error(
            `without .theme-base, focused link draws ${withoutBase.width} ${withoutBase.style} ` +
              `${withoutBase.color} (offset ${withoutBase.offset}); ` +
              `wanted 2px solid ${withoutBase.ringToken}, offset 2px`,
          )
        }
      } finally {
        await page.evaluate(() => document.body.classList.add("theme-base"))
      }

      const axe = await axeCleanIn(page, '[data-e2e="site-footer-demo"]')
      return `${count} links in ${colorScheme}, with and without .theme-base; ${axe}`
    },
  })),
  ...[false, true].map((disabled): Spec => ({
    name: disabled
      ? "SWUpdater Dismiss focuses the status when the previous button is disabled"
      : "SWUpdater Dismiss returns focus to the button before the bar (#2110)",
    pageId: "system",
    run: async (page) => {
      const quiet = `#demo-SWUpdater [data-e2e="sw-quiet"]`
      await page.locator(`${quiet} [data-e2e="sw-quiet-announce"]`).click()
      const previous = page.locator(`${quiet} [data-e2e="sw-quiet-repeat"]`)
      const status = page.locator(`${quiet} [role="status"]`)
      const dismiss = status.getByRole("button", { name: "Dismiss" })
      await dismiss.waitFor()
      await previous.press("Tab")
      await page.keyboard.press("Tab")
      if (!await dismiss.evaluate((el) => el.matches(":focus"))) {
        throw new Error("Tab did not reach Dismiss")
      }
      if (disabled) await previous.evaluate((el) => el.setAttribute("disabled", ""))
      await page.keyboard.press("Enter")
      await dismiss.waitFor({ state: "detached" })
      if (!await (disabled ? status : previous).evaluate((el) => el.matches(":focus"))) {
        throw new Error(
          `Dismiss left focus on ${await page.evaluate(() => document.activeElement?.tagName)}`,
        )
      }
      if (disabled) {
        const outline = await status.evaluate((el) => {
          const style = getComputedStyle(el)
          return [style.outlineStyle, style.outlineWidth, style.outlineOffset].join(" ")
        })
        if (outline !== "solid 2px 2px") {
          throw new Error(`Expected a visible outline around the empty status, got ${outline}`)
        }
      }
      return await axeCleanIn(page, quiet)
    },
  })),
  {
    name: "SWUpdater under an Arabic translator: the bar's buttons read the system catalog's " +
      "Arabic words",
    pageId: "system",
    run: async (page) => {
      await showArabic(page, "#demo-SWUpdater")
      // The quiet demo sets only `labels.message`, so both buttons fall back to the translator.
      const quiet = `#demo-SWUpdater [data-card-part="demo"][lang="ar"] [data-e2e="sw-quiet"]`
      await page.locator(`${quiet} [data-e2e="sw-quiet-announce"]`).click()
      const buttons = page.locator(`${quiet} [role="status"] button`)
      await buttons.first().waitFor()
      const said = (await buttons.allTextContents()).map((text) => text.trim())
      const expected = ["إعادة التحميل", "إخفاء"]
      if (JSON.stringify(said) !== JSON.stringify(expected)) {
        throw new Error(`the bar's buttons read ${JSON.stringify(said)}`)
      }
      const axe = await axeCleanIn(page, quiet)
      return `buttons ${JSON.stringify(said)}; ${axe}`
    },
  },
  ...(["onUpdate", "onError"] as const).map((port): Spec => ({
    name:
      `SWUpdater calls the ${port} it was last given, not the one from its first render (#1880)`,
    pageId: "system",
    run: async (page) => {
      const demo = page.locator(`#demo-SWUpdater [data-e2e="sw-handlers"]`)
      await demo.locator(`[data-e2e="sw-handlers-swap"]`).click()
      await demo.locator(`[data-e2e="sw-handlers-swap"][aria-pressed="true"]`).waitFor()
      const press = port === "onUpdate" ? "sw-handlers-succeed" : "sw-handlers-fail"
      await demo.locator(`[data-e2e="${press}"]`).click()
      const ran = demo.locator(`[data-e2e="sw-handlers-ran"]`)
      await ran.getByText(`${port}: `).waitFor()
      const said = (await ran.textContent())?.trim()
      if (said !== `${port}: second`) throw new Error(`the demo's line reads "${said}"`)
      const axe = await axeCleanIn(page, `#demo-SWUpdater [data-e2e="sw-handlers"]`)
      return `${said}; ${axe}`
    },
  })),
  {
    name: "SWUpdater's Reload and Dismiss are at least 44 px tall on a phone and 36 px from sm " +
      "up (#1880)",
    pageId: "system",
    run: async (page) => {
      const quiet = `#demo-SWUpdater [data-e2e="sw-quiet"]`
      await page.locator(`${quiet} [data-e2e="sw-quiet-announce"]`).click()
      const buttons = page.locator(`${quiet} [role="status"] button`)
      return await touchTargets(page, buttons, 2)
    },
  },
  {
    name: "SyncStatus's Retry is at least 44 px tall on a phone and 36 px from sm up (#1880)",
    pageId: "system",
    run: async (page) => {
      await page.locator(`${SYNC_DEMO} [data-e2e="sync-fail"]`).click()
      return await touchTargets(page, syncRetry(page), 1)
    },
  },
  {
    name: "SyncStatus: a Retry that leaves the sync failed is not busy, and a later automatic " +
      "sync shows no busy Retry (#1880)",
    pageId: "system",
    run: async (page) => {
      await page.locator(`${SYNC_DEMO} [data-e2e="sync-fail"]`).click()
      await page.locator(`${SYNC_DEMO} [data-e2e="sync-retry-stuck"]`).click()
      await syncRetry(page).click()
      await syncStateIs(page, "failed")
      await syncRetry(page).and(page.locator(`:not([aria-busy="true"])`)).waitFor()
      await page.locator(`${SYNC_DEMO} [data-e2e="sync-start"]`).click()
      await syncStateIs(page, "syncing")
      const left = await syncRetry(page).count()
      if (left !== 0) throw new Error(`an automatic sync shows ${left} Retry button`)
      return await axeCleanIn(page, SYNC_DEMO)
    },
  },
  {
    name: "SyncStatus: an automatic sync after a failure shows no Retry while it runs (#1880)",
    pageId: "system",
    run: async (page) => {
      await page.locator(`${SYNC_DEMO} [data-e2e="sync-fail"]`).click()
      await syncRetry(page).waitFor()
      await page.locator(`${SYNC_DEMO} [data-e2e="sync-start"]`).click()
      await syncStateIs(page, "syncing")
      const left = await syncRetry(page).count()
      if (left !== 0) throw new Error(`an automatic sync shows ${left} Retry button`)
      return "no Retry while syncing"
    },
  },
  {
    name: "SyncStatus: a Retry whose sync fails again comes back as a Retry that is not busy " +
      "(#1880)",
    pageId: "system",
    run: async (page) => {
      await page.locator(`${SYNC_DEMO} [data-e2e="sync-fail"]`).click()
      await syncRetry(page).click()
      await syncStateIs(page, "syncing")
      await syncRetry(page).and(page.locator(`[aria-busy="true"]`)).waitFor()
      await page.locator(`${SYNC_DEMO} [data-e2e="sync-fail"]`).click()
      await syncStateIs(page, "failed")
      await syncRetry(page).and(page.locator(`:not([aria-busy="true"])`)).waitFor()
      return "Retry back and not busy"
    },
  },
  ...busySignOutSpecs(),
  {
    name: "RailShell demo: compact notifications cell is 48 px wide and avatar focus ring " +
      "matches --color-ring (#2500)",
    pageId: "system",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const notifications = rail(page, "rail-shell-demo-notifications-rail")
      await notifications.scrollIntoViewIfNeeded()
      const box = await notifications.boundingBox()
      if (box === null || box.width < 44 || box.height < 44) {
        throw new Error(
          `compact notifications link box is ${JSON.stringify(box)}; wanted at least 44x44`,
        )
      }
      const account = rail(page, "rail-shell-demo-account-menu-rail")
      for (const width of [1440, 900]) {
        await page.setViewportSize({ width, height: 900 })
        await account.scrollIntoViewIfNeeded()
        await account.focus()
        await page.keyboard.press("Shift+Tab")
        await page.keyboard.press("Tab")
        await account.and(page.locator(":focus-visible")).waitFor()
        const drawn = await account.evaluate((element) => {
          const probe = document.createElement("span")
          probe.style.color = "var(--color-ring)"
          element.after(probe)
          const ring = getComputedStyle(probe).color
          probe.remove()
          const style = getComputedStyle(element)
          return { style: style.outlineStyle, colour: style.outlineColor, ring }
        })
        if (drawn.style !== "solid" || drawn.colour !== drawn.ring) {
          throw new Error(
            `compact account trigger drew ${drawn.style} ${drawn.colour}; wanted solid ${drawn.ring}`,
          )
        }
      }
      return "notifications fit and the avatar ring matches at 1440 and 900 px"
    },
  },
]

/** The guide's busy Sign out works this long; `holdTimer` keeps it busy until a spec releases it. */
const SIGN_OUT_MS = 3000

/** Time for a press that got through to count a run or close its menu, before `hold` scales it. */
const BUSY_PRESS_SETTLE_MS = 300

/**
 * Press `signOut` once with the pointer, with the demo's timer held, then wait until it is busy,
 * focused and still in its open `container`. A second click and Enter follow while it is busy;
 * throws unless they added no run to `runs` and left it busy, focused and open, and unless it
 * stays focused and open once the work ends. `beforeRelease` runs while it is busy.
 */
async function pressBusySignOut(
  page: Page,
  { container, signOut, runs }: { container: Locator; signOut: Locator; runs: Locator },
  beforeRelease: () => Promise<unknown> = async () => {},
): Promise<string> {
  const focused = page.locator(":focus")
  const busy = signOut.and(page.locator(`[aria-busy="true"][aria-disabled="true"]`)).and(focused)
  const release = await holdTimer(page, SIGN_OUT_MS)
  await signOut.click()
  await busy.waitFor()
  await signOut.locator("svg.animate-spin").waitFor()
  // `force`: Playwright waits for an `aria-disabled` element to turn enabled before a click.
  await signOut.click({ force: true })
  await page.keyboard.press("Enter")
  await hold(BUSY_PRESS_SETTLE_MS)
  const counted = await runs.textContent()
  if (counted !== "1") throw new Error(`presses while busy got through: ${counted} runs`)
  if (!await container.isVisible()) throw new Error("a press closed what holds Sign out")
  await busy.waitFor()
  await beforeRelease()
  await release()
  await signOut.and(page.locator(":not([aria-busy])")).and(focused).waitFor()
  if (!await container.isVisible()) throw new Error("what holds Sign out closed when busy ended")
  return `1 run; busy, focused and open throughout`
}

/**
 * `AccountMenuItem.busy` (#1731): the guide's Sign out keeps its menu, or the phone sheet, open
 * and focused while busy, its name unchanged, and ignores a click and Enter meanwhile.
 */
function busySignOutSpecs(): Spec[] {
  return [
    {
      name: "AccountMenu busy: a pressed Sign out keeps the menu open and focus on it, named " +
        "Sign out; a click and Enter while busy add no run; axe passes with it busy",
      pageId: "system",
      run: async (page) => {
        const card = page.locator(`[data-e2e="account-menu-demo"]`)
        const trigger = card.locator(`[data-e2e="account-menu-button"]`)
        const menu = card.getByRole("menu")
        await trigger.scrollIntoViewIfNeeded()
        await trigger.click()
        await menu.waitFor()
        return await pressBusySignOut(page, {
          container: menu,
          signOut: menu.getByRole("menuitem", { name: "Sign out", exact: true }),
          runs: card.locator(`[data-e2e="account-menu-demo-sign-outs"]`),
        }, () => axeCleanIn(page, `[data-e2e="account-menu-demo"]`))
      },
    },
    {
      name: "AppShell below md busy: a pressed Sign out in the phone sheet keeps the sheet open " +
        "and focus on it, named Sign out; a click and Enter while busy add no run",
      pageId: "system",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        const tab = inCard(page, APP, "rail-shell-more")
        const sheet = inCard(page, APP, "rail-shell-dialog")
        await tab.scrollIntoViewIfNeeded()
        await tab.click()
        await sheet.waitFor({ state: "visible" })
        return await pressBusySignOut(page, {
          container: sheet,
          signOut: inCard(page, APP, "app-shell-sheet-account")
            .getByRole("button", { name: "Sign out", exact: true }),
          runs: inCard(page, APP, "app-shell-demo-sign-outs"),
        })
      },
    },
  ]
}
