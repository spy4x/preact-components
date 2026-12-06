import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"

/** The card's demos, by their `data-e2e` names. */
const ANSWER = `[data-e2e="markdown-text-answer"]`
const HOSTILE = `[data-e2e="markdown-text-hostile"]`
const ARABIC = `[data-e2e="markdown-text-arabic"]`

export const specs: readonly Spec[] = (["light", "dark"] as const).flatMap((palette) =>
  [390, 360].map((width): Spec => ({
    name: `MarkdownText at ${width} px, ${palette}: the page never scrolls sideways, a long ` +
      "address wraps, the code block scrolls inside itself, hostile tags and links stay text, " +
      "an Arabic list puts its markers on the right, and axe finds nothing",
    pageId: "ui",
    colorScheme: palette,
    run: async (page) => {
      await page.setViewportSize({ width, height: 844 })
      const card = page.locator("#demo-MarkdownText")
      await card.locator(ANSWER).scrollIntoViewIfNeeded()
      const seen = await card.evaluate((node, selectors) => {
        const answer = node.querySelector(selectors.answer)
        const hostile = node.querySelector(selectors.hostile)
        const arabic = node.querySelector(selectors.arabic)
        const pre = answer?.querySelector("pre")
        const last = answer?.querySelector(":scope > div > p:last-child")
        const item = arabic?.querySelector("li")
        if (!answer || !hostile || !pre || !last || !item) return null
        const root = document.documentElement
        return {
          pageScrolls: root.scrollWidth > root.clientWidth,
          addressFits: last.scrollWidth <= last.clientWidth,
          preScrolls: pre.scrollWidth > pre.clientWidth,
          preDirection: getComputedStyle(pre).direction,
          elements: hostile.querySelectorAll("script, img, a").length,
          hostileText: hostile.textContent ?? "",
          itemDirection: getComputedStyle(item).direction,
          itemMarginRight: getComputedStyle(item).marginRight,
        }
      }, { answer: ANSWER, hostile: HOSTILE, arabic: ARABIC })
      if (!seen) {
        throw new Error("the card lacks a demo, its code block, its last paragraph or a list")
      }
      if (seen.pageScrolls) throw new Error("the page scrolls sideways")
      if (!seen.addressFits) throw new Error("the long address widens its paragraph")
      if (!seen.preScrolls) throw new Error("the long code line does not scroll inside its block")
      if (seen.preDirection !== "ltr") throw new Error(`the code block reads ${seen.preDirection}`)
      if (seen.elements > 0 || !seen.hostileText.includes("<script>alert(1)</script>")) {
        throw new Error(`hostile input made ${seen.elements} elements: ${seen.hostileText}`)
      }
      if (seen.itemDirection !== "rtl" || seen.itemMarginRight !== "24px") {
        throw new Error(
          `the Arabic item reads ${seen.itemDirection} with ${seen.itemMarginRight} on the right`,
        )
      }
      await axeCleanIn(page, "#demo-MarkdownText")
      return "no sideways page scroll, address wrapped, block scrolls, hostile input is text, " +
        "Arabic markers on the right"
    },
  }))
)
