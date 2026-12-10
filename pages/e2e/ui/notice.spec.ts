import { AxeBuilder } from "@axe-core/playwright"
import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"

/** The drawn boxes of a guide notice's glyph, its body text and its action button. */
async function noticeBoxes(page: Page, e2e: string, body: string) {
  const notice = page.locator(`[data-e2e="${e2e}"]`)
  await notice.scrollIntoViewIfNeeded()
  const [glyph, text, action] = await Promise.all([
    notice.locator("svg").first().boundingBox(),
    notice.getByText(body).boundingBox(),
    notice.getByRole("button").first().boundingBox(),
  ])
  if (glyph === null || text === null || action === null) {
    throw new Error(`${e2e}: the glyph, the text or the action is not drawn`)
  }
  const { violations } = await new AxeBuilder({ page }).include(`[data-e2e="${e2e}"]`).analyze()
  if (violations.length > 0) {
    throw new Error(violations.map((v) => `${v.id}: ${v.help}`).join("; "))
  }
  return { glyph, text, action }
}

/** The vertical middle of a box. */
const middle = (box: { y: number; height: number }) => box.y + box.height / 2

export const specs: readonly Spec[] = [
  {
    name: "Notice at 1440 px: a one-line body is centred on its action within 2 px, and passes axe",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const { glyph, text, action } = await noticeBoxes(
        page,
        "notice-one-line",
        "Two invoices are waiting",
      )
      if (text.height > action.height) {
        throw new Error(`the body wraps: it is ${text.height} px tall, the action ${action.height}`)
      }
      const off = Math.abs(middle(text) - middle(action))
      if (off > 2) throw new Error(`the text's middle is ${off} px from the action's middle`)
      const glyphOff = Math.abs(middle(glyph) - middle(text))
      if (glyphOff > 2) throw new Error(`the glyph is ${glyphOff} px off the text's middle`)
    },
  },
  {
    name: "Notice at 1440 px: a body taller than its action keeps the glyph on its first line " +
      "and the action at the top, and passes axe",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const { glyph, text, action } = await noticeBoxes(
        page,
        "notice-long",
        "The sync of your workspace paused",
      )
      if (text.height < 3 * glyph.height) {
        throw new Error(`the body is ${text.height} px tall, under three lines`)
      }
      if (Math.abs(glyph.y - text.y) > 2) {
        throw new Error(`the glyph sits ${glyph.y - text.y} px off the first line's top`)
      }
      if (Math.abs(action.y - text.y) > 2) {
        throw new Error(`the action sits ${action.y - text.y} px off the text's top`)
      }
    },
  },
  {
    name: "Notice with onDismiss: at 390 px the close button is a named 44 px target in the " +
      "top corner, passes axe, and pressing it calls the caller, which hides the notice",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 800 })
      const notice = page.locator(`[data-e2e="notice-dismissible"]`)
      const close = notice.getByRole("button", { name: "Hide this message", exact: true })
      await close.scrollIntoViewIfNeeded()
      const box = await close.boundingBox()
      const root = await notice.boundingBox()
      if (box === null || root === null) {
        throw new Error("the notice or its close button is not drawn")
      }
      if (box.width < 44 || box.height < 44) {
        throw new Error(`the close button is ${box.width}x${box.height} px, under 44 px`)
      }
      if (box.y - root.y > 8) throw new Error(`the close button sits ${box.y - root.y} px down`)
      const { violations } = await new AxeBuilder({ page })
        .include(`[data-e2e="notice-dismissible"]`).analyze()
      if (violations.length > 0) {
        throw new Error(violations.map((v) => `${v.id}: ${v.help}`).join("; "))
      }
      await close.click()
      await notice.waitFor({ state: "detached" })
      await page.locator(`[data-e2e="notice-show-again"]`).click()
      await notice.waitFor()
    },
  },
]
