import type { Page } from "playwright-core"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

/** The `Kbd` card's comparison: the element holding each written combination and its two faces. */
const COMPARISON = "#demo-Kbd div:has(> code)"

/**
 * Lists the combinations whose text or keys overlap another's, or leave the comparison's own box.
 * Each combination has three boxes: the written text, and each face with every keycap in it.
 */
function measure(grid: Element): { combos: string[]; faults: string[] } {
  const codes = [...grid.querySelectorAll(":scope > code")]
  const boxes = codes.flatMap((code) => {
    const text = document.createRange()
    text.selectNodeContents(code)
    const faces = [code.nextElementSibling!, code.nextElementSibling!.nextElementSibling!]
    return [
      { name: `${code.textContent} text`, rects: [text.getBoundingClientRect()] },
      ...faces.map((face, index) => ({
        name: `${code.textContent} ${index === 0 ? "Ctrl" : "Apple"} keys`,
        rects: [...face.querySelectorAll("kbd")].map((key) => key.getBoundingClientRect()),
      })),
    ]
  }).map(({ name, rects }) => ({
    name,
    left: Math.min(...rects.map((rect) => rect.left)),
    right: Math.max(...rects.map((rect) => rect.right)),
    top: Math.min(...rects.map((rect) => rect.top)),
    bottom: Math.max(...rects.map((rect) => rect.bottom)),
  }))
  const own = grid.getBoundingClientRect()
  const said = (box: typeof boxes[number]) =>
    `${box.name} [${Math.round(box.left)}..${Math.round(box.right)} x ` +
    `${Math.round(box.top)}..${Math.round(box.bottom)}]`
  const faults: string[] = []
  boxes.forEach((box, index) => {
    if (
      box.left < own.left - 0.5 || box.right > own.right + 0.5 ||
      box.top < own.top - 0.5 || box.bottom > own.bottom + 0.5
    ) {
      faults.push(`${said(box)} leaves [${Math.round(own.left)}..${Math.round(own.right)}]`)
    }
    for (const other of boxes.slice(index + 1)) {
      if (
        Math.min(box.right, other.right) - Math.max(box.left, other.left) > 0.5 &&
        Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) > 0.5
      ) faults.push(`${said(box)} overlaps ${said(other)}`)
    }
  })
  return { combos: codes.map((code) => code.textContent!), faults }
}

/** Both faces of every combination stay readable in full, from a phone to a desktop. */
function comparisonSpec(palette: "light" | "dark" | "ink"): Spec {
  return {
    name: `Kbd: no combination of the card's comparison overlaps another, ${palette}`,
    pageId: "ui",
    colorScheme: palette === "light" ? "light" : "dark",
    run: async (page) => {
      if (palette === "ink") {
        await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
        await page.locator(`html.dark[data-theme="ink"]`).waitFor({ state: "attached" })
      }
      const grid = page.locator(COMPARISON)
      const faults: string[] = []
      let count = 0
      for (const width of [320, 360, 390, 1440]) {
        await page.setViewportSize({ width, height: 900 })
        const measured = await grid.evaluate(measure)
        if (!measured.combos.includes("mod+shift+p")) {
          throw new Error(`mod+shift+p was not measured at ${width}px`)
        }
        count = measured.combos.length
        faults.push(...measured.faults.map((fault) => `${width}px: ${fault}`))
      }
      if (faults.length > 0) throw new Error(faults.join("; "))
      const axe = await axeCleanIn(page, COMPARISON)
      return `${count} combinations apart at 320, 360, 390 and 1440px; axe ${axe}`
    },
  }
}

/** Checks each glyph apart from other glyphs, so a passing one cannot stand in for an unmeasured one. */
async function checkGlyphs(
  page: Page,
  glyphs: readonly (readonly [name: string, glyph: string])[],
): Promise<void> {
  for (const [name, glyph] of glyphs) {
    // Every cap of this one key inside a combination on the card: axe fails the scan if it
    // cannot judge any of them.
    const selector = `#demo-Kbd kbd > [title="${name}"] [aria-hidden="true"]`
    const cap = page.locator(selector).filter({ hasText: glyph }).first()
    await cap.waitFor()
    const spoken = await cap.locator("xpath=following-sibling::*").textContent()
    if (spoken !== name) throw new Error(`${glyph} is named "${spoken}", not "${name}"`)
    await axeCleanIn(page, selector)
  }
}

/** Check each glyph apart from other glyphs, so a passing one cannot stand in for an unmeasured one. */
export const specs: readonly Spec[] = [
  {
    name: "Kbd: axe measures both arrow hints in the desktop command palette",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1280, height: 800 })
      await page.locator('[data-e2e="palette-forgiving-open"]').click()
      for (const [name, glyph] of [["Up arrow", "↑"], ["Down arrow", "↓"]]) {
        const selector =
          `[data-e2e="palette-forgiving-keys"] kbd[title="${name}"] [aria-hidden="true"]`
        await page.locator(selector).filter({ hasText: glyph }).waitFor()
        await axeCleanIn(page, selector)
      }
    },
  },
  {
    name: "Kbd: axe measures Command and Shift glyphs, each named and in order",
    pageId: "ui",
    run: async (page) => {
      await checkGlyphs(page, [
        ["Command", "⌘"],
        ["Shift", "⇧"],
      ])
      const read = await page.locator(
        '#demo-Kbd kbd:has(> kbd[title="Shift"]):has(> kbd[title="Command"])',
      ).evaluate((group) =>
        [...group.children].map((key) => (key.querySelector(".sr-only") ?? key).textContent)
      )
      if (read.join() !== "Shift,Command,P") throw new Error(`mod+shift+p reads ${read.join()}`)
    },
  },
  {
    name: "Kbd: axe measures Option and Control glyphs, each named",
    pageId: "ui",
    run: async (page) => {
      await checkGlyphs(page, [
        ["Option", "⌥"],
        ["Control", "⌃"],
      ])
    },
  },
  {
    name: "Kbd: axe measures both sideways arrow glyphs, each named",
    pageId: "ui",
    run: async (page) => {
      await checkGlyphs(page, [
        ["Left arrow", "←"],
        ["Right arrow", "→"],
      ])
    },
  },
  ...(["light", "dark", "ink"] as const).map(comparisonSpec),
]
