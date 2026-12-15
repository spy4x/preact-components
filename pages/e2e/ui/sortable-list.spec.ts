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
  }]
}

export const specs: readonly Spec[] = [
  ...sortableListSpecs(),
]
