import { AxeBuilder } from "@axe-core/playwright"
import type { Locator, Page } from "playwright-core"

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

/** Throws with each violation's rule and targets when axe finds any in the given areas. */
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

/**
 * Throws unless a box that scrolls sideways carries `pc-scroll-shadow`: two covers that scroll with
 * its content (`local`) over two shades held at its edges (`scroll`), the covers in the colour of
 * the nearest ancestor that paints one, so they hide the shades without drawing a band.
 *
 * @param region The scrolling box.
 * @returns How far it scrolls and the cover colour, for the check's result.
 */
export async function expectScrollShade(region: Locator): Promise<string> {
  const seen = await region.evaluate((node) => {
    let behind = "none"
    for (let up = node.parentElement; up; up = up.parentElement) {
      const colour = getComputedStyle(up).backgroundColor
      if (colour !== "rgba(0, 0, 0, 0)" && colour !== "transparent") {
        behind = colour
        break
      }
    }
    const style = getComputedStyle(node)
    return {
      room: node.scrollWidth - node.clientWidth,
      attachment: style.backgroundAttachment,
      image: style.backgroundImage,
      behind,
    }
  })
  if (seen.room <= 0) throw new Error("the box has nothing to scroll, so the check proves nothing")
  if (seen.attachment !== "local, local, scroll, scroll") {
    throw new Error(`its background layers scroll as "${seen.attachment}"`)
  }
  const covers = [
    `linear-gradient(to right, ${seen.behind} 50%`,
    `linear-gradient(to left, ${seen.behind} 50%`,
  ]
  if (!covers.every((cover) => seen.image.includes(cover))) {
    throw new Error(`its covers are not ${seen.behind}, the colour behind it: ${seen.image}`)
  }
  return `scrolls ${seen.room}px, covers ${seen.behind}`
}

/** The palettes a focus ring has to hold 3:1 in. */
export const RING_PALETTES = ["light", "dark", "ink"] as const

/** The parts of the `FilterBar` card a spec drives. */
export function filterBarCard(page: Page) {
  const card = page.locator("#demo-FilterBar")
  const state = card.locator(`[data-e2e="filter-bar-state"]`)
  return {
    card,
    search: card.locator(`[data-e2e="filter-search"]`),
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
 * Throws when axe finds a violation inside the selected elements.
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
