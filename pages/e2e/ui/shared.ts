import { AxeBuilder } from "@axe-core/playwright"
import type { Locator, Page } from "playwright-core"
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

/**
 * Throws with each violation's rule and targets when axe finds any in the given areas. Ignores
 * contrast axe could not decide; new specs call `axeCleanIn` (#2017 removes this).
 */
export async function axePasses(page: Page, selectors: readonly string[]): Promise<string> {
  let builder = new AxeBuilder({ page })
  for (const selector of selectors) builder = builder.include(selector)
  const { violations, passes } = await builder.analyze()
  if (violations.length > 0) {
    throw new Error(
      violations.map(({ id, nodes }) =>
        `${id}: ${nodes.map((node) => node.target.join(" ")).join(", ")}`
      ).join(" | "),
    )
  }
  return `${passes.length} rules pass`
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

/**
 * Throws when axe finds a violation inside the selected elements. Ignores contrast axe could not
 * decide; new specs call `axeCleanIn` (#2017 removes this).
 *
 * @param page The page.
 * @param selector What to scan.
 */
export async function axeClean(page: Page, selector: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).include(selector).analyze()
  if (violations.length > 0) {
    throw new Error(
      violations.map(({ id, nodes }) => `${id}: ${nodes.map((n) => n.target.join(" ")).join(", ")}`)
        .join(" | "),
    )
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
      return `${seen.join("; ")}; ${await axePasses(page, [`#demo-${card}`])}`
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
