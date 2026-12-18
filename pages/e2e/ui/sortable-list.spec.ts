import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"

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
  return [{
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
        throw new Error(`the focused handle draws "${drawn.shadow}"; wanted "${gap}" and "${ring}"`)
      }
      return `ring ${drawn.shadow}; ${await axeCleanIn(page, ["#demo-SortableList"])}`
    },
  }, {
    name:
      "SortableList: ArrowDown on the last item and ArrowUp on the first keep each in place, and the drop reports no move",
    pageId: "ui",
    run: async (page) => {
      await carry(page, "post", "Post the parcel", ["ArrowDown"])
      await expectUnmoved(page, "Dropped Post the parcel at position 5 of 5.")
      await carry(page, "milk", "Buy milk", ["ArrowUp"])
      return await expectUnmoved(page, "Dropped Buy milk at position 1 of 5.")
    },
  }, {
    name:
      "SortableList: an item dropped where it was picked up, or carried down and back, reports no move",
    pageId: "ui",
    run: async (page) => {
      await carry(page, "bins", "Take the bins out", [])
      await expectUnmoved(page, "Dropped Take the bins out at position 3 of 5.")
      await carry(page, "bins", "Take the bins out", ["ArrowDown", "ArrowUp"])
      return await expectUnmoved(page, "Dropped Take the bins out at position 3 of 5.")
    },
  }]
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
