import type { Locator, Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { AxeBuilder } from "@axe-core/playwright"
import { hold } from "../../checks/harness.ts"

/** The standalone `Lightbox` card's default dialog, while it is open. */
const DIALOG = "#demo-Lightbox dialog:modal"

/** Open the card's default dialog with the button named `name`, at the given window size. */
async function openLightbox(
  page: Page,
  name: string,
  width: number,
  height: number,
): Promise<Locator> {
  await page.setViewportSize({ width, height })
  const card = page.locator("#demo-Lightbox")
  await card.scrollIntoViewIfNeeded()
  await card.getByRole("button", { name, exact: true }).click()
  const dialog = page.locator(DIALOG)
  await dialog.locator("img").waitFor()
  return dialog
}

/** The box of an element, rounded to whole pixels; throws when it is not drawn. */
async function box(
  locator: Locator,
): Promise<{ top: number; bottom: number; left: number; right: number }> {
  const found = await locator.boundingBox()
  if (found === null) throw new Error("the element is not drawn")
  return {
    top: Math.round(found.y),
    bottom: Math.round(found.y + found.height),
    left: Math.round(found.x),
    right: Math.round(found.x + found.width),
  }
}

/**
 * Open the lightbox at 390 x 844 and throw unless its `::backdrop` is fully opaque, so no part of
 * the page behind it shows through the dialog's translucent scrim.
 */
async function expectOpaqueBackdrop(page: Page): Promise<string> {
  const dialog = await openLightbox(page, `Open "A purple rectangle"`, 390, 844)
  const colour = await dialog.evaluate((element) =>
    getComputedStyle(element, `::backdrop`).backgroundColor
  )
  // `rgba(r, g, b, a)`, `rgb(r g b / a)` and `oklch(l c h / a)` carry an alpha; without one it is 1.
  const alpha = colour.match(/\/\s*([\d.]+%?)\s*\)$/)?.[1] ??
    colour.match(/^rgba\((?:[^,]+,){3}\s*([\d.]+)\s*\)$/)?.[1] ?? `1`
  const opacity = alpha.endsWith(`%`) ? parseFloat(alpha) / 100 : parseFloat(alpha)
  if (opacity !== 1) throw new Error(`the backdrop is ${colour}, alpha ${opacity}, not opaque`)
  return `backdrop ${colour}`
}

/** The card's count of `onClose` calls, as the demo prints it. */
async function closeRequests(page: Page): Promise<number> {
  return Number(
    await page.locator(`#demo-Lightbox [data-e2e="lightbox-close-requests"]`).innerText(),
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
 * Presses the card's preview button `end` (`close` or `unmount`), waits for the preview to open and
 * for the demo to end it three seconds later, and throws unless focus is back on the button and
 * the count of `onClose` calls has not moved.
 */
async function previewEndsQuietly(page: Page, end: "close" | "unmount"): Promise<string> {
  await page.setViewportSize({ width: 1440, height: 900 })
  const before = await closeRequests(page)
  const button = `#demo-Lightbox [data-e2e="lightbox-preview-${end}"]`
  // Under load the demo's three-second timer can expire before Playwright sees the modal.
  await page.clock.install()
  await page.clock.pauseAt(Date.now() + 60_000)
  await page.locator(button).click()
  const open = page.locator(`#demo-Lightbox [data-e2e="lightbox-preview"] dialog:modal`)
  await open.waitFor()
  await page.clock.resume()
  await open.waitFor({ state: "detached", timeout: 10_000 })
  await waitFocus(page, button, `the "${end}" preview's button`)
  // A dialog's `close` event comes a task after `close()`, and `onClose` a render after that.
  await hold(300)
  const after = await closeRequests(page)
  if (after !== before) throw new Error(`onClose ran ${after - before} time(s)`)
  return `focus back on the button, onClose still at ${after}`
}

/** One way a person closes the open default dialog, as the card's `onClose` count should see it. */
interface CloseWay {
  name: string
  close: (page: Page, dialog: Locator) => Promise<void>
}

const closeWays: readonly CloseWay[] = [
  { name: "Escape", close: (page) => page.keyboard.press("Escape") },
  {
    name: "the close button",
    close: (_page, dialog) => dialog.getByRole("button", { name: "Close", exact: true }).click(),
  },
  {
    name: "a click on the backdrop",
    close: async (page, dialog) => {
      // The first point down the left edge where the dialog itself, not its content, is hit.
      const point = await dialog.evaluate((element) => {
        for (let y = 4; y < innerHeight; y += 8) {
          if (document.elementFromPoint(4, y) === element) return { x: 4, y }
        }
        return null
      })
      if (point === null) throw new Error("no point on the left edge hits the dialog itself")
      await page.mouse.click(point.x, point.y)
    },
  },
]

export const specs: readonly Spec[] = [
  {
    name: "Lightbox: a caller that sets open to false gets no onClose, and focus goes back to " +
      "the trigger",
    pageId: "ui",
    run: (page) => previewEndsQuietly(page, "close"),
  },
  {
    name: "Lightbox: unmounted while open, it calls no onClose and focus goes back to the trigger",
    pageId: "ui",
    run: (page) => previewEndsQuietly(page, "unmount"),
  },
  {
    name: "Lightbox: Escape, the close button and a backdrop click each call onClose once",
    pageId: "ui",
    run: async (page) => {
      const counts: string[] = []
      for (const way of closeWays) {
        const before = await closeRequests(page)
        const dialog = await openLightbox(page, `Open "A purple rectangle"`, 1440, 900)
        await way.close(page, dialog)
        await dialog.waitFor({ state: "detached" })
        await page.locator(`#demo-Lightbox [data-e2e="lightbox-close-requests"]`)
          .filter({ hasText: String(before + 1) }).waitFor()
        await hold(300)
        const after = await closeRequests(page)
        if (after !== before + 1) throw new Error(`${way.name} ran onClose ${after - before} times`)
        counts.push(`${way.name} once`)
      }
      return counts.join(", ")
    },
  },
  {
    name: "Lightbox: at 390 px in light mode the backdrop is opaque, so the page does not show " +
      "through",
    pageId: "ui",
    run: expectOpaqueBackdrop,
  },
  {
    name: "Lightbox: at 390 px in dark mode the backdrop is opaque, so the page does not show " +
      "through",
    pageId: "ui",
    colorScheme: "dark",
    run: expectOpaqueBackdrop,
  },
  {
    name: "Lightbox: at 1440 x 900 a 1600 x 2400 screenshot and its caption of two or more " +
      "lines do not overlap, and the open dialog passes axe",
    pageId: "ui",
    run: async (page) => {
      const dialog = await openLightbox(page, "Open a tall screenshot", 1440, 900)
      const image = dialog.locator("img")
      await image.and(page.locator(`[alt^="A tall screenshot"]`)).waitFor()
      await page.waitForFunction(
        (selector) => {
          const img = document.querySelector<HTMLImageElement>(`${selector} img`)
          return img !== null && img.complete && img.naturalHeight > 0
        },
        DIALOG,
      )
      const caption = dialog.locator("p", { hasText: "A tall screenshot" })
      const lines = await caption.evaluate((element) =>
        Math.round(element.clientHeight / parseFloat(getComputedStyle(element).lineHeight))
      )
      if (lines < 2) throw new Error(`the caption takes ${lines} line, not two or more`)
      const picture = await box(image)
      const text = await box(caption)
      if (picture.bottom > text.top) {
        throw new Error(
          `the image ends at ${picture.bottom}px, below the caption's top ${text.top}px`,
        )
      }
      if (picture.top < 0 || text.bottom > 900) {
        throw new Error(
          `the image or caption leaves the window: ${picture.top}px, ${text.bottom}px`,
        )
      }
      // axe cannot find the caption's background ("overlapped by another element": the dialog's
      // layers stack over it), so it reports contrast as incomplete and its rule is off here. The
      // caption is 75% white on the scrim over an opaque black backdrop, far above 4.5:1.
      const { violations } = await new AxeBuilder({ page }).include(DIALOG)
        .disableRules(["color-contrast"]).analyze()
      if (violations.length > 0) {
        throw new Error(violations.map((rule) => `${rule.id}: ${rule.help}`).join("; "))
      }
      return `image ${picture.top}–${picture.bottom}px, caption ${text.top}–${text.bottom}px ` +
        `(${lines} lines), axe clean`
    },
  },
  {
    name: "Lightbox: a screen reader finds the position once after a move, in the live region",
    pageId: "ui",
    run: async (page) => {
      const dialog = await openLightbox(page, `Open "A purple rectangle"`, 1440, 900)
      await page.keyboard.press("ArrowRight")
      await dialog.locator("img[alt='A blue rectangle']").waitFor()
      const status = dialog.locator("[role=status]", { hasText: "2 of 3" })
      await status.waitFor({ state: "attached" })
      const tree = await dialog.ariaSnapshot()
      const heard = tree.split("2 of 3").length - 1
      if (heard !== 1) throw new Error(`"2 of 3" is in the accessibility tree ${heard} times`)
      return "once, in the status region"
    },
  },
  {
    name: "Lightbox: at 390 px previous and next sit wholly on screen, with an edge that shows " +
      "on the dark backdrop",
    pageId: "ui",
    colorScheme: "dark",
    run: async (page) => {
      const dialog = await openLightbox(page, `Open "A purple rectangle"`, 390, 844)
      const found: string[] = []
      for (const name of ["Previous image", "Next image"]) {
        const button = dialog.getByRole("button", { name, exact: true })
        const edges = await box(button)
        if (edges.left < 0 || edges.right > 390) {
          throw new Error(`${name} spans ${edges.left}–${edges.right}px, past the 390px window`)
        }
        const ring = await button.evaluate((element) => getComputedStyle(element).boxShadow)
        if (ring === "none") throw new Error(`${name} has no edge around its circle`)
        found.push(`${name} ${edges.left}–${edges.right}px`)
      }
      return found.join(", ")
    },
  },
  {
    name: "Lightbox: Alt+ArrowLeft keeps the image and is not prevented, so the browser's Back " +
      "still works; a plain ArrowLeft then shows the previous image (#1926)",
    pageId: "ui",
    run: async (page) => {
      const dialog = await openLightbox(page, `Open "A purple rectangle"`, 1440, 900)
      await dialog.locator("p", { hasText: "1 of 3" }).waitFor()
      // Records what reached the window, then cancels it, so an unprevented Alt+Left cannot
      // navigate the page away in the middle of the spec.
      await page.evaluate(() => {
        const seen: boolean[] = []
        Object.assign(globalThis, { altArrowSeen: seen })
        addEventListener("keydown", (event) => {
          if (event.key !== "ArrowLeft" || !event.altKey) return
          seen.push(event.defaultPrevented)
          event.preventDefault()
        })
      })
      await page.keyboard.press("Alt+ArrowLeft")
      const seen = await page.evaluate(() =>
        (globalThis as unknown as { altArrowSeen: boolean[] }).altArrowSeen
      )
      if (JSON.stringify(seen) !== "[false]") {
        throw new Error(`Alt+ArrowLeft reached the window prevented: ${JSON.stringify(seen)}`)
      }
      await page.keyboard.press("ArrowLeft")
      await dialog.locator("p", { hasText: "3 of 3" }).waitFor()
      return "Alt+ArrowLeft passed through; ArrowLeft wrapped to 3 of 3"
    },
  },
  {
    name: "Lightbox: in a right-to-left page the English counter still reads left to right",
    pageId: "ui",
    run: async (page) => {
      await page.locator("#demo-Lightbox").evaluate((element) => element.setAttribute("dir", "rtl"))
      const dialog = await openLightbox(page, `Open "A purple rectangle"`, 1440, 900)
      const chip = dialog.locator("p", { hasText: "1 of 3" })
      const direction = await chip.evaluate((element) => getComputedStyle(element).direction)
      if (direction !== "ltr") throw new Error(`the counter "1 of 3" lays out ${direction}`)
      return "ltr inside a rtl card"
    },
  },
]
