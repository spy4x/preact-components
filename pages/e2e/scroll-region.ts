/** A spec shared by every package whose guide page has an area that scrolls inside the page. */
import type { GuidePageId } from "@spy4x/preact-ui-guide/registry"
import type { Locator } from "playwright-core"
import type { Spec } from "./runner.ts"

/** Compare both edges with the plain centre of a row above the graph's first boxes. */
export async function checkEdges(region: Locator, left: boolean, right: boolean) {
  // Keep the sampled row clear of the guide's sticky header.
  await region.evaluate((box) => box.scrollIntoView({ block: "center", behavior: "instant" }))
  const png = (await region.screenshot({ animations: "disabled" })).toString("base64")
  const differences = await region.page().evaluate(async (png) => {
    const image = new Image()
    image.src = "data:image/png;base64," + png
    await image.decode()
    const canvas = document.createElement("canvas")
    canvas.width = image.width
    canvas.height = 1
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("no canvas for the scroll region edges")
    ctx.drawImage(image, 0, -6)
    const row = ctx.getImageData(0, 0, image.width, 1).data
    const centre = Math.floor(image.width / 2) * 4
    return [2, image.width - 3].map((x) =>
      Math.max(...[0, 1, 2].map((c) => Math.abs(row[x * 4 + c] - row[centre + c])))
    )
  }, png)
  if ((differences[0] > 5) !== left || (differences[1] > 5) !== right) {
    throw new Error(`expected shade left=${left}, right=${right}, RGB differences ${differences}`)
  }
}

/** One area that scrolls inside its own box, and how a keyboard is expected to reach it. */
export interface ScrollRegion {
  /** What the area is, for the spec's name. */
  what: string
  /** The guide page it is on. */
  pageId: GuidePageId
  /** Selects the scrolling element itself. */
  selector: string
  /** Its accessible name. */
  name: string
  /** The arrow key that scrolls it, which also picks the axis that is read. */
  key: "ArrowRight" | "ArrowDown"
  /** Its role; `group` when left out. */
  role?: "group" | "region"
  /** The viewport's width in pixels, for an area that scrolls only on a narrow screen. */
  width?: number
  /** Selects a disclosure's `<summary>` clicked first, for an area inside a closed `<details>`. */
  open?: string
}

/**
 * A spec proving a keyboard can scroll one area: it is a named group or region, the Tab key lands
 * on it from the stop before it, and an arrow key then moves its content.
 *
 * @param region The area and what is expected of it.
 * @returns The spec.
 */
export function scrollRegionSpec(
  { what, pageId, selector, name, key, role = "group", width, open }: ScrollRegion,
): Spec {
  return {
    name: `${what}: Tab reaches the scrolling area, which is named, and an arrow key scrolls it`,
    pageId,
    run: async (page) => {
      if (width !== undefined) await page.setViewportSize({ width, height: 800 })
      if (open !== undefined) await page.locator(open).click()
      const region = page.locator(selector).and(page.getByRole(role, { name, exact: true }))
      await region.waitFor()
      const horizontal = key === "ArrowRight"
      const room = await region.evaluate(
        (node, horizontal) =>
          horizontal ? node.scrollWidth - node.clientWidth : node.scrollHeight - node.clientHeight,
        horizontal,
      )
      if (room <= 0) throw new Error("the area has nothing to scroll, so the spec proves nothing")

      // From the stop before it, so the area is proven to be in the Tab order and not merely
      // focusable from a script.
      await region.focus()
      await page.keyboard.press("Shift+Tab")
      await page.locator(":focus").and(page.locator(`:not(${selector})`)).waitFor()
      await page.keyboard.press("Tab")
      await region.and(page.locator(":focus")).waitFor()

      await page.keyboard.press(key)
      const moved = await page.waitForFunction(
        ({ selector, horizontal }) => {
          const node = document.querySelector(selector)
          return node ? (horizontal ? node.scrollLeft : node.scrollTop) : 0
        },
        { selector, horizontal },
      )
      return `scrolled ${await moved.jsonValue()}px of ${room}px`
    },
  }
}
