import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { showArabic } from "./shared.ts"

/** The ring a handle draws, and the two tokens it should draw it from. */
interface HandleRing {
  shadow: string
  ring: string
  offset: string
}

/**
 * `SortableList`: a handle reached with Tab draws Button's ring, 2 px of `--color-ring` set 2 px
 * off the handle by a band of `--color-focus-offset`, and axe passes on the card (#928).
 */
function sortableListSpecs(): Spec[] {
  const moveButton = (card: ReturnType<Page["locator"]>, id: string) =>
    card.locator(`[data-sortable-item="${id}"] [data-sortable-move] button[aria-haspopup="menu"]`)
  const openMoveMenu = async (
    page: Page,
    card: ReturnType<Page["locator"]>,
    id: string,
  ) => {
    const trigger = moveButton(card, id)
    await trigger.scrollIntoViewIfNeeded()
    await trigger.click()
    const menu = card.locator(`[data-sortable-item="${id}"] [data-sortable-move] [role="menu"]`)
    await menu.waitFor()
    await page.evaluate(() =>
      new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    )
    return menu
  }
  const resetDemo = async (card: ReturnType<Page["locator"]>) => {
    await card.locator(`[data-e2e="sortable-reset"]`).click()
    await card.locator(`[data-e2e="sortable-last-move"]`)
      .filter({ hasText: "0, the last none yet" }).waitFor()
  }

  return [
    {
      name:
        "SortableList: a handle reached with Tab draws Button's ring, 2 px wide with a 2 px gap, and axe passes",
      pageId: "ui",
      run: async (page) => {
        const handle = page.locator("#demo-SortableList [data-sortable-handle]").first()
        await handle.focus()
        await page.keyboard.press("Shift+Tab")
        await page.keyboard.press("Tab")
        await handle.and(page.locator(":focus-visible")).waitFor()

        const drawn = await handle.evaluate((element): HandleRing => {
          const resolve = (value: string) => {
            const probe = document.createElement("span")
            probe.style.color = value
            element.after(probe)
            const color = getComputedStyle(probe).color
            probe.remove()
            return color
          }
          return {
            shadow: getComputedStyle(element).boxShadow,
            ring: resolve("var(--color-ring)"),
            offset: resolve("var(--color-focus-offset)"),
          }
        })
        // Tailwind draws the gap as a 2 px shadow in the offset colour and the ring as a 4 px one
        // under it, so 2 px of ring show beyond the gap.
        const gap = `${drawn.offset} 0px 0px 0px 2px`
        const ring = `${drawn.ring} 0px 0px 0px 4px`
        if (!drawn.shadow.includes(gap) || !drawn.shadow.includes(ring)) {
          throw new Error(
            `the focused handle draws "${drawn.shadow}"; wanted "${gap}" and "${ring}"`,
          )
        }
        return `ring ${drawn.shadow}; ${await axeCleanIn(page, ["#demo-SortableList"])}`
      },
    },
    {
      name:
        "SortableList: ArrowDown on the last item and ArrowUp on the first keep each in place, and the drop reports no move",
      pageId: "ui",
      run: async (page) => {
        await carry(page, "post", "Post the parcel", ["ArrowDown"])
        await expectUnmoved(page, "Dropped Post the parcel at position 5 of 5.")
        await carry(page, "milk", "Buy milk", ["ArrowUp"])
        return await expectUnmoved(page, "Dropped Buy milk at position 1 of 5.")
      },
    },
    {
      name: "SortableList: an item picked up with Space and dropped where it was reports no move",
      pageId: "ui",
      run: async (page) => {
        await carry(page, "bins", "Take the bins out", [])
        return await expectUnmoved(page, "Dropped Take the bins out at position 3 of 5.")
      },
    },
    {
      name:
        "SortableList: the Move menu reorders rows without dragging, disables boundary items, announces moves, and keeps focus on the Move trigger",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-SortableList")
        const live = card.locator("[data-sortable-live]")
        const lastMove = card.locator(`[data-e2e="sortable-last-move"]`)
        await resetDemo(card)

        // First item: Move up disabled, Move down enabled.
        let menu = await openMoveMenu(page, card, "milk")
        if (!(await menu.getByRole("menuitem", { name: "Move up", exact: true }).isDisabled())) {
          throw new Error("Move up is enabled on the first item")
        }
        if (await menu.getByRole("menuitem", { name: "Move down", exact: true }).isDisabled()) {
          throw new Error("Move down is disabled on the first item")
        }
        await menu.getByRole("menuitem", { name: "Move down", exact: true }).click()
        await lastMove.filter({ hasText: "1, the last 0 to 1" }).waitFor()
        await live.filter({ hasText: "Moved Buy milk to position 2 of 5." }).waitFor()
        await moveButton(card, "milk").and(page.locator(":focus")).waitFor()

        // Move it back up to index 0 and confirm focus stays on the Move trigger at the boundary.
        menu = await openMoveMenu(page, card, "milk")
        await menu.getByRole("menuitem", { name: "Move up", exact: true }).click()
        await lastMove.filter({ hasText: "2, the last 1 to 0" }).waitFor()
        await live.filter({ hasText: "Moved Buy milk to position 1 of 5." }).waitFor()
        await moveButton(card, "milk").and(page.locator(":focus")).waitFor()

        // Last item: Move down disabled, Move up enabled; Escape restores focus to its Move trigger.
        menu = await openMoveMenu(page, card, "post")
        if (!(await menu.getByRole("menuitem", { name: "Move down", exact: true }).isDisabled())) {
          throw new Error("Move down is enabled on the last item")
        }
        if (await menu.getByRole("menuitem", { name: "Move up", exact: true }).isDisabled()) {
          throw new Error("Move up is disabled on the last item")
        }
        await page.keyboard.press("Escape")
        await moveButton(card, "post").and(page.locator(":focus")).waitFor()

        // Opening another row's Move menu blurs and cancels a keyboard-held item before reordering.
        const heldHandle = card.locator(`[data-sortable-item="bins"] [data-sortable-handle]`)
        await heldHandle.press("Space")
        await live.filter({ hasText: "Picked up Take the bins out" }).waitFor()
        menu = await openMoveMenu(page, card, "milk")
        await menu.getByRole("menuitem", { name: "Move down", exact: true }).click()
        await lastMove.filter({ hasText: "3, the last 0 to 1" }).waitFor()
        await live.filter({ hasText: "Moved Buy milk to position 2 of 5." }).waitFor()
        if ((await heldHandle.getAttribute("aria-pressed")) !== "false") {
          throw new Error("aria-pressed stayed true after a Move menu reorder")
        }

        // Clicking outside the Move menu forgets the kept focus target so a re-render won't pull it.
        await lastMove.click()
        await page.evaluate(() =>
          new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        )
        await card.locator(`[data-e2e="sortable-reset"]`).evaluate((el: HTMLElement) => el.click())
        await lastMove.filter({ hasText: "0, the last none yet" }).waitFor()
        await page.evaluate(() =>
          new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        )
        const activeTag = await page.evaluate(() => document.activeElement?.tagName ?? "")
        if (activeTag !== "BODY") {
          throw new Error(`after blank-space click and reset, focus was on: ${activeTag}`)
        }
        return "boundary disabled, focus kept, live announcements and hold clearing verified"
      },
    },
    ...(["light", "dark"] as const).map((colorScheme): Spec => ({
      name:
        `SortableList Move menu (${colorScheme}): target size, no overflow, and axe-clean at 360 and 390 px`,
      pageId: "ui",
      colorScheme,
      run: async (page) => {
        if (colorScheme === "dark") {
          await page.locator("html.dark").waitFor({ state: "attached" })
        }
        const notes: string[] = []
        const card = page.locator("#demo-SortableList")
        for (const width of [360, 390, 1440]) {
          await page.setViewportSize({ width, height: 844 })
          const trigger = moveButton(card, "milk")
          await trigger.scrollIntoViewIfNeeded()
          const box = await trigger.boundingBox()
          const minSize = width < 640 ? 44 : 36
          if (box === null || box.width < minSize || box.height < minSize) {
            throw new Error(
              `${colorScheme} ${width}px: Move button box ${
                JSON.stringify(box)
              }, wanted >= ${minSize}`,
            )
          }
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          )
          if (overflow > 0) {
            throw new Error(`${colorScheme} ${width}px: page overflows by ${overflow} px`)
          }
          if (width === 390) {
            const closed = await axeCleanIn(page, "#demo-SortableList")
            await openMoveMenu(page, card, "milk")
            const open = await axeCleanIn(
              page,
              `#demo-SortableList [data-sortable-item="milk"] [data-sortable-move] [role="menu"]`,
            )
            await page.keyboard.press("Escape")
            notes.push(`390px: ${closed}/${open}`)
          } else {
            notes.push(`${width}px: ${Math.round(box.width)}x${Math.round(box.height)}`)
          }
        }
        return notes.join("; ")
      },
    })),
    {
      name:
        "SortableList Move menu (RTL): target size, no overflow, and axe-clean at 360 and 390 px",
      pageId: "ui",
      run: async (page) => {
        await showArabic(page, "#demo-SortableList")
        const card = page.locator("#demo-SortableList")
        const notes: string[] = []
        for (const width of [360, 390]) {
          await page.setViewportSize({ width, height: 844 })
          const trigger = moveButton(card, "milk")
          await trigger.scrollIntoViewIfNeeded()
          const box = await trigger.boundingBox()
          if (box === null || box.width < 44 || box.height < 44) {
            throw new Error(`RTL ${width}px: Move button box ${JSON.stringify(box)}, wanted >= 44`)
          }
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          )
          if (overflow > 0) {
            throw new Error(`RTL ${width}px: page overflows by ${overflow} px`)
          }
          if (width === 390) {
            notes.push(`390px: ${await axeCleanIn(page, "#demo-SortableList")}`)
          } else {
            notes.push(`360px: ${Math.round(box.width)}x${Math.round(box.height)}`)
          }
        }
        return notes.join("; ")
      },
    },
  ]
}

/** The demo's first order. */
const FIRST_ORDER = "milk,call,bins,plants,post"

/**
 * Picks the item up with Space on its handle, presses `keys` and drops it with Space, waiting for
 * the live region to announce the pick-up and the drop.
 */
async function carry(page: Page, id: string, title: string, keys: string[]): Promise<void> {
  const card = page.locator("#demo-SortableList")
  const handle = card.locator(`[data-sortable-item="${id}"] [data-sortable-handle]`)
  const live = card.locator("[data-sortable-live]")
  await handle.press("Space")
  await live.filter({ hasText: `Picked up ${title}` }).waitFor()
  for (const key of keys) await handle.press(key)
  await handle.press("Space")
  await live.filter({ hasText: `Dropped ${title}` }).waitFor()
}

/**
 * Throws unless the live region says `dropped`, the demo keeps its first order and its readout
 * shows no `onMove` call.
 */
async function expectUnmoved(page: Page, dropped: string): Promise<string> {
  const state = await page.locator("#demo-SortableList").evaluate((card) => ({
    order: [...card.querySelectorAll<HTMLElement>("[data-sortable-item]")]
      .map((row) => row.dataset.sortableItem).join(","),
    live: card.querySelector("[data-sortable-live]")?.textContent?.trim(),
    lastMove: card.querySelector('[data-e2e="sortable-last-move"]')?.textContent?.trim(),
  }))
  if (
    state.live !== dropped || state.order !== FIRST_ORDER ||
    !state.lastMove?.endsWith("0, the last none yet")
  ) {
    throw new Error(
      `wanted "${dropped}", order ${FIRST_ORDER} and no onMove; got "${state.live}", order ` +
        `${state.order} and "${state.lastMove}"`,
    )
  }
  return `${state.live} ${state.lastMove}`
}

export const specs: readonly Spec[] = [
  ...sortableListSpecs(),
]
