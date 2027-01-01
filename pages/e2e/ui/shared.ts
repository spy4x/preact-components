import { axeCleanIn } from "../axe-clean.ts"
import type { Locator, Page } from "playwright-core"
import { expectNotCovered } from "@spy4x/preact-playwright"
import type { Spec } from "../runner.ts"

/** The parts of the `UnsavedGuard` card a spec drives, with a change already typed in its field. */
export async function unsavedGuardWithAChange(page: Page) {
  const card = page.locator("#demo-UnsavedGuard")
  const draft = card.locator(`[data-e2e="unsaved-draft"]`)
  const dialog = page.getByRole("alertdialog", { name: "Leave without saving?" })
  const outcome = card.locator(`[data-e2e="unsaved-outcome"]`)
  await draft.fill("An unsaved change")
  await card.getByRole("checkbox", { name: "Unsaved changes", checked: true }).waitFor()
  return {
    card,
    draft,
    dialog,
    // By hook, as the specs find every dialog's footer buttons.
    stay: dialog.locator(`[data-e2e="confirm-dialog-cancel"]`),
    leave: dialog.locator(`[data-e2e="confirm-dialog-confirm"]`),
    lists: card.locator(`[data-e2e="unsaved-go-lists"]`),
    /** Waits for the card to report one outcome, word for word. */
    outcomeIs: (text: string) => outcome.getByText(`Outcome: ${text}`, { exact: true }).waitFor(),
    /** Waits for the card to have counted this many navigations started from code. */
    callsAre: (count: number) =>
      card.locator(`[data-e2e="unsaved-calls"]`)
        .getByText(`Navigations from code: ${count}`, { exact: true }).waitFor(),
    /** Waits for the focus to be on one element. */
    focusIsOn: (target: Locator) => target.and(page.locator(":focus")).waitFor(),
  }
}

/**
 * Holds back the page's next `setTimeout` of exactly `delay` milliseconds, such as a demo's
 * simulated slow save, so a spec can assert what shows while it runs however slow the machine is.
 * The timer is held only once; every other timer runs as usual.
 *
 * @returns `release`, which waits until the page has set that timer, then fires it.
 */
export async function holdTimer(page: Page, delay: number): Promise<() => Promise<void>> {
  type Held = typeof globalThis & { e2eHeldTimer?: () => void }
  await page.evaluate((delay) => {
    const realSet = globalThis.setTimeout
    globalThis.setTimeout = ((handler: TimerHandler, ms?: number, ...rest: unknown[]) => {
      if (ms !== delay || typeof handler !== "function") return realSet(handler, ms, ...rest)
      globalThis.setTimeout = realSet
      ;(globalThis as Held).e2eHeldTimer = () => handler(...rest)
      return 0
    }) as typeof globalThis.setTimeout
  }, delay)
  return async () => {
    await page.waitForFunction(() => (globalThis as Held).e2eHeldTimer !== undefined)
    await page.evaluate(() => {
      const fire = (globalThis as Held).e2eHeldTimer
      delete (globalThis as Held).e2eHeldTimer
      fire?.()
    })
  }
}

/**
 * Hides the prerendered `[data-guide-page="all"]` shell while a JS-enabled guide navigation or
 * reload runs, matching `runner.ts` so specs do not lay out the full catalogue before hydration
 * replaces it. Never use this with `javaScriptEnabled: false` or when asserting on the
 * prerendered all-pages layout.
 */
export async function skipTransientCatalogue<T>(
  page: Page,
  navigate: () => Promise<T>,
): Promise<T> {
  const setup = await page.addInitScript(() => {
    if (globalThis.self !== globalThis.top) return
    const sheet = new CSSStyleSheet()
    sheet.replaceSync('[data-guide-page="all"] { display: none !important }')
    document.adoptedStyleSheets.push(sheet)
  })
  try {
    return await navigate()
  } finally {
    await setup.dispose()
  }
}

/**
 * Reloads the page with its scripts held back, runs `measure` on the prerendered markup once its
 * stylesheets and fonts are in, lets the scripts through, waits for hydration, and runs `measure`
 * again. A spec compares the two to prove that hydrating moves nothing.
 */
export async function beforeAndAfterHydration<T>(
  page: Page,
  measure: () => Promise<T>,
): Promise<{ before: T; after: T }> {
  let release = () => {}
  const gate = new Promise<void>((resolve) => release = resolve)
  await page.route(/\.js(\?.*)?$/, async (route) => {
    await gate
    await route.continue()
  })
  // The held module script delays `DOMContentLoaded` and `load`, so wait for the response only.
  await page.reload({ waitUntil: "commit" })
  await page.waitForFunction(() =>
    document.readyState !== "loading" &&
    [...document.querySelectorAll<HTMLLinkElement>(`link[rel="stylesheet"]`)].every((link) =>
      link.sheet !== null
    )
  )
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  if (await page.locator(`html[data-hydrated="true"]`).count() > 0) {
    throw new Error("the page hydrated before its scripts were let through")
  }
  const before = await measure()
  release()
  await page.locator(`html[data-hydrated="true"]`).waitFor({ state: "attached" })
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  return { before, after: await measure() }
}

/** Opens the page's address again with JavaScript off, hands the page to `use`, then closes it. */
export async function withoutScripts<T>(page: Page, use: (bare: Page) => Promise<T>): Promise<T> {
  const browser = page.context().browser()
  if (browser === null) throw new Error("the page has no browser")
  const context = await browser.newContext({ javaScriptEnabled: false })
  try {
    const bare = await context.newPage()
    await bare.setViewportSize(page.viewportSize() ?? { width: 1280, height: 800 })
    await bare.goto(page.url(), { waitUntil: "load" })
    return await use(bare)
  } finally {
    await context.close()
  }
}

/** The palettes a focus ring has to hold 3:1 in. */
export const RING_PALETTES = ["light", "dark", "ink"] as const

/** The parts of the `FilterBar` card a spec drives. */
export function filterBarCard(page: Page) {
  const card = page.locator("#demo-FilterBar")
  const state = card.locator(`[data-e2e="filter-bar-state"]`)
  return {
    card,
    search: card.getByRole("searchbox", { name: "Search notes" }),
    tags: card.locator(`[data-e2e="filter-tags"]`),
    author: card.locator(`[data-e2e="filter-author"]`),
    sort: card.locator(`[data-e2e="filter-sort"]`),
    tagsMenu: page.getByRole("menu", { name: "Tags" }),
    /** Waits for the card's readout to include this text, word for word. */
    stateHas: (text: string) => state.filter({ hasText: text }).waitFor(),
    /** Waits for the focus to be on one element. */
    focusIsOn: (target: Locator) => target.and(page.locator(":focus")).waitFor(),
  }
}

/** What one read of the `KanbanBoard` demo sees. */
interface KanbanRead {
  /** Each column's card ids, in the order shown. */
  columns: Record<string, string[]>
  /** The column that shows the drop line, if any. */
  indicator: string | null
  live: string
  lastMove: string
  opened: string
  /** The board's sideways scroll, and the page's own, in pixels. */
  boardScroll: number
  pageScroll: number
}

/** The `KanbanBoard` demo's parts a spec drives, back at its first cards. */
export async function kanbanDemo(page: Page) {
  const card = page.locator("#demo-KanbanBoard")
  const board = card.locator("ul[aria-label]").first()
  await card.locator(`[data-e2e="kanban-reset"]`).click()
  await card.getByText("Last move through onMove: none yet", { exact: true }).waitFor()
  await board.evaluate((element) => element.scrollLeft = 0)
  await board.scrollIntoViewIfNeeded()
  const handle = (id: string) => card.locator(`[data-kanban-item="${id}"] [data-kanban-handle]`)
  return {
    card,
    board,
    handle,
    /** A column's drop-target list. */
    list: (column: string) => card.locator(`[data-kanban-column="${column}"] [data-kanban-list]`),
    /** The middle of an element, in viewport pixels. */
    middle: async (locator: Locator) => {
      const box = await locator.boundingBox()
      if (box === null) throw new Error("the element is not drawn")
      return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) }
    },
    /** Waits until the live region says this, word for word. */
    liveIs: (text: string) =>
      card.locator("[data-kanban-live]").getByText(text, { exact: true }).waitFor(),
    /** Waits until `onMove` has reported this move. */
    movedTo: (move: string) =>
      card.getByText(`Last move through onMove: ${move}`, { exact: true }).waitFor(),
    /**
     * Changes the demo's columns (by id, in order), removes an item or moves one to another
     * column, as a live update would, without moving focus.
     */
    change: (
      detail: {
        columns?: string[]
        removeItem?: string
        moveItem?: { id: string; column: string }
      },
    ) =>
      card.evaluate((root, detail) => {
        root.dispatchEvent(new CustomEvent("kanban-demo-change", { detail, bubbles: true }))
      }, detail),
    read: () =>
      card.evaluate((root): KanbanRead => {
        const columns: Record<string, string[]> = {}
        for (const column of root.querySelectorAll<HTMLElement>("[data-kanban-column]")) {
          columns[column.dataset.kanbanColumn ?? ""] = [
            ...column.querySelectorAll<HTMLElement>("[data-kanban-item]"),
          ].map((item) => item.dataset.kanbanItem ?? "")
        }
        const note = (hook: string) =>
          root.querySelector(`[data-e2e="${hook}"]`)?.textContent?.trim() ?? ""
        return {
          columns,
          indicator: root.querySelector("[data-kanban-indicator]")
            ?.closest<HTMLElement>("[data-kanban-column]")?.dataset.kanbanColumn ?? null,
          live: root.querySelector("[data-kanban-live]")?.textContent?.trim() ?? "",
          lastMove: note("kanban-last-move"),
          opened: note("kanban-opened"),
          boardScroll: root.querySelector("ul[aria-label]")?.scrollLeft ?? -1,
          pageScroll: document.scrollingElement?.scrollTop ?? -1,
        }
      }),
  }
}

/**
 * A spec that the wrapped label on the `card` guide card (the one whose input carries
 * `data-e2e="wrapped-label"`) runs to two lines or more and keeps its control centred on the first
 * of them, at 390 and 360 px, left to right and right to left, and that axe passes on the card.
 */
export function firstLineSpec(card: "Checkbox" | "Radio"): Spec {
  return {
    name:
      `${card}: a wrapped label keeps the control centred on its first line at 390 and 360 px, left to right and right to left, and axe finds no violation on the card`,
    pageId: "ui",
    run: async (page) => {
      const root = page.locator(`#demo-${card}`)
      const label = root.locator("label").filter({
        has: page.locator("input[data-e2e=wrapped-label]"),
      })
      await label.waitFor()
      const seen: string[] = []
      for (const width of [390, 360]) {
        for (const dir of ["ltr", "rtl"]) {
          await page.setViewportSize({ width, height: 900 })
          await root.evaluate((element, dir) => element.setAttribute("dir", dir), dir)
          const { offset, lines } = await label.evaluate((element) => {
            const control = element.querySelector("input")
            // One rect per line of each text node, so their distinct tops count the lines.
            const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
            const lineRects: DOMRect[] = []
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              if (!node.textContent?.trim()) continue
              const range = document.createRange()
              range.selectNodeContents(node)
              lineRects.push(...range.getClientRects())
            }
            const line = lineRects[0]
            if (!control || !line) throw new Error("the label has no input or no text")
            const tops = new Set(lineRects.map((rect) => Math.round(rect.top)))
            const box = control.getBoundingClientRect()
            return {
              offset: (box.top + box.height / 2) - (line.top + line.height / 2),
              lines: tops.size,
            }
          })
          const result = `${width} px ${dir}: ${lines} lines, the control's centre ${
            offset.toFixed(1)
          } px off the first line's`
          if (lines < 2 || Math.abs(offset) > 1) throw new Error(result)
          seen.push(result)
        }
      }
      await root.evaluate((element) => element.removeAttribute("dir"))
      return `${seen.join("; ")}; ${await axeCleanIn(page, [`#demo-${card}`])}`
    },
  }
}

/**
 * Starts noting every element that takes focus inside one `EnhancedForm`, so a spec can tell what
 * held focus during a state too short to catch live.
 *
 * @returns A reader of the trail so far: `"region"` for the status line, `"slot: <text>"` for the
 * wrapper of a shown slot, else the element's tag name.
 */
export async function focusTrail(form: Locator): Promise<() => Promise<string[]>> {
  type Noted = typeof globalThis & { e2eFocusTrail?: string[] }
  await form.evaluate((node) => {
    const trail: string[] = []
    ;(globalThis as Noted).e2eFocusTrail = trail
    node.addEventListener("focusin", (event) => {
      const target = event.target as HTMLElement
      trail.push(
        target.getAttribute("role") === "status"
          ? "region"
          : target.tagName === "DIV" && target.tabIndex === -1
          ? `slot: ${target.textContent?.trim()}`
          : target.tagName.toLowerCase(),
      )
    })
  })
  return () => form.page().evaluate(() => (globalThis as Noted).e2eFocusTrail ?? [])
}

/** One layer to paint: a CSS colour, or a colour and the opacity it is painted at. */
export type Layer = string | readonly [colour: string, alpha: number]

/**
 * Paint each stack of layers, bottom first, on a one-pixel canvas in the page and read the pixel
 * back as sRGB bytes `[red, green, blue, alpha]`. The browser resolves every colour syntax, an
 * `oklch()` token included, and blends layers as it does on screen, which Node cannot. A page
 * callback cannot reach a function imported here, so only colour strings cross into the page.
 */
export function paintedRgb(
  page: Page,
  stacks: readonly (readonly Layer[])[],
): Promise<number[][]> {
  return page.evaluate((stacks) => {
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = 1
    const context = canvas.getContext("2d", { willReadFrequently: true })
    if (!context) throw new Error("no 2D canvas to resolve colours with")
    return stacks.map((layers) => {
      context.clearRect(0, 0, 1, 1)
      for (const layer of layers) {
        const [colour, alpha] = typeof layer === "string" ? [layer, 1] : layer
        context.globalAlpha = alpha
        context.fillStyle = colour
        context.fillRect(0, 0, 1, 1)
      }
      context.globalAlpha = 1
      return [...context.getImageData(0, 0, 1, 1).data]
    })
  }, stacks)
}

/** The relative luminance of sRGB bytes, from 0 (black) to 1 (white), as WCAG defines it. */
export function luminance(rgb: readonly number[]): number {
  const [r, g, b] = rgb.slice(0, 3).map((byte) => {
    const c = byte / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/**
 * The WCAG contrast ratio of two sRGB byte colours, from 1 to 21. A colour whose alpha byte is 0
 * draws nothing, so it stands nothing off: 1.
 */
export function contrast(a: readonly number[], b: readonly number[]): number {
  if (a[3] === 0 || b[3] === 0) return 1
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

/**
 * Reloads the current guide page with `?dir=rtl` and waits for the card's demo stage to switch to
 * Arabic, which it does after hydration (`ui-guide/arabic-stage.tsx`). Returns that stage.
 */
export async function showArabic(page: Page, card: string): Promise<Locator> {
  const url = new URL(page.url())
  url.searchParams.set("dir", "rtl")
  await page.goto(url.href)
  await page.locator(`html[dir="rtl"][data-hydrated="true"]`).waitFor()
  const stage = page.locator(`${card} [data-card-part="demo"][lang="ar"]`)
  await stage.waitFor()
  return stage
}

/**
 * The `Tour` card's parts, in a 1280x900 window unless told otherwise, with the tour started by
 * Enter on Start.
 */
export async function startedTour(page: Page, width = 1280, height = 900) {
  await page.setViewportSize({ width, height })
  const card = page.locator("#demo-Tour")
  const step = card.locator("[data-coachmark-mode]")
  const start = card.locator(`[data-e2e="tour-start"]`)
  const search = card.locator(`[data-e2e="tour-search"]`)
  // Let Playwright scroll to the stable target before Enter can start a competing focus scroll.
  await search.click({ trial: true })
  const target = await search.boundingBox()
  if (!target || target.y < 0 || target.y + target.height > height) {
    throw new Error(`Search is outside the viewport before Start: ${JSON.stringify(target)}`)
  }
  await start.press("Enter")
  await step.and(page.locator(":popover-open")).getByRole("heading", { name: "Search everything" })
    .waitFor()
  return {
    step,
    search,
    newProject: card.locator(`[data-e2e="tour-new"]`),
    help: card.locator(`[data-e2e="tour-help"]`),
    helpCompact: card.locator(`[data-e2e="tour-help-compact"]`),
    next: step.getByRole("button", { name: "Next", exact: true }),
    skip: step.getByRole("button", { name: "Skip tour", exact: true }),
  }
}

/**
 * Compares `measure` on `cardSelector` between an unrestricted load and one served with
 * `content-security-policy: style-src 'self'`, with scripts off or on, and fails on any
 * `securitypolicyviolation` originating inside `cardSelector`. When scripts are on, `afterCsp`
 * exercises post-hydration updates under the same policy before checking recorded violations.
 */
export async function checkStrictCspParity<T>(
  page: Page,
  javaScriptEnabled: boolean,
  cardSelector: string,
  operation: (step: string) => void,
  measure: (demo: Page) => Promise<T>,
  afterCsp?: (demo: Page) => Promise<void>,
): Promise<string> {
  const browser = page.context().browser()
  if (!browser) throw new Error("the page has no browser")
  const open = async (strict: boolean) => {
    const context = await browser.newContext({ javaScriptEnabled })
    const demo = await context.newPage()
    if (strict) {
      await demo.addInitScript((selector) => {
        document.addEventListener("securitypolicyviolation", (event) => {
          if (event.target instanceof Element && event.target.closest(selector)) {
            const list = document.documentElement.dataset.cspViolations
            const entry = `${event.target.tagName}:${event.violatedDirective}`
            document.documentElement.dataset.cspViolations = list ? `${list},${entry}` : entry
          }
        })
      }, cardSelector)
      await demo.route(page.url().split("#")[0], async (route) => {
        const response = await route.fetch()
        await route.fulfill({
          response,
          headers: { ...response.headers(), "content-security-policy": "style-src 'self'" },
        })
      })
    }
    const response = javaScriptEnabled
      ? await skipTransientCatalogue(demo, () => demo.goto(page.url()))
      : await demo.goto(page.url())
    if (strict && response?.headers()["content-security-policy"] !== "style-src 'self'") {
      await context.close()
      throw new Error("missing style policy on the guide")
    }
    if (javaScriptEnabled) {
      await demo.locator('html[data-hydrated="true"]').waitFor()
      await demo.locator('html[data-shown-page="ui"]').waitFor({ state: "attached" })
    }
    return { context, demo }
  }

  operation(`measuring ${cardSelector} without CSP (scripts ${javaScriptEnabled})`)
  const plain = await open(false)
  let expected: T
  try {
    expected = await measure(plain.demo)
  } finally {
    await plain.context.close()
  }

  operation(`measuring ${cardSelector} under style-src 'self' (scripts ${javaScriptEnabled})`)
  const strict = await open(true)
  try {
    const actual = await measure(strict.demo)
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw new Error(
        `${cardSelector} under style-src 'self' (scripts ${javaScriptEnabled}) differs from ` +
          `unrestricted:\nactual:   ${JSON.stringify(actual)}\nexpected: ${
            JSON.stringify(expected)
          }`,
      )
    }
    if (javaScriptEnabled && afterCsp) {
      operation(`exercising ${cardSelector} after hydration under style-src 'self'`)
      await afterCsp(strict.demo)
    }
    const violations = await strict.demo.evaluate(() =>
      document.documentElement.dataset.cspViolations ?? ""
    )
    if (violations) {
      throw new Error(`CSP violations in ${cardSelector}: ${violations}`)
    }
    return JSON.stringify(actual)
  } finally {
    await strict.context.close()
  }
}

/**
 * Walks an open phone menu by keyboard at 320 and 390 px, and fails unless it closes when focus
 * leaves it at either end and stays open until then. Focus must stay where Tab put it.
 *
 * @param menu The closed `<details>`.
 * @param before The control Shift+Tab reaches from the menu button.
 * @param after The control Tab reaches from the menu's last link; the open menu must cover it.
 */
export async function expectClosesWhenFocusLeaves(
  page: Page,
  { menu, before, after }: { menu: Locator; before: Locator; after: Locator },
): Promise<void> {
  const button = menu.locator(":scope > summary")
  const links = menu.locator("a")
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    const expectMenu = async (open: boolean, focused: Locator, when: string) => {
      const where = `at ${width} px, after ${when}`
      if (await menu.evaluate((node) => (node as HTMLDetailsElement).open) !== open) {
        throw new Error(`${where}: expected the menu ${open ? "open" : "closed"}`)
      }
      if (!await focused.evaluate((node) => node === document.activeElement)) {
        throw new Error(`${where}: focus is not on ${focused}`)
      }
    }

    await button.press("Enter")
    await page.keyboard.press("Tab")
    await expectMenu(true, links.first(), "Tab from the button to the first link")
    await page.keyboard.press("Shift+Tab")
    await expectMenu(true, button, "Shift+Tab from the first link to the button")
    await page.keyboard.press("Shift+Tab")
    await expectMenu(false, before, "Shift+Tab from the button")

    await button.press("Enter")
    if (await expectNotCovered(after).then(() => true, () => false)) {
      throw new Error(`at ${width} px the open menu does not cover ${after}`)
    }
    await links.last().focus()
    // The same event as when the window loses focus: it names no element that focus moves to.
    await links.last().evaluate((link) => link.blur())
    await expectMenu(true, page.locator("body"), "the last link lost focus to nothing")
    await links.last().focus()
    await page.keyboard.press("Tab")
    await expectMenu(false, after, "Tab from the last link")
    await expectNotCovered(after)
  }
}
