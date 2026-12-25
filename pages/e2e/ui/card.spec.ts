import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

/**
 * Whether a computed `box-shadow` paints anything visible. Tailwind 4's `shadow-none` resets its
 * five `--tw-*` shadow layers to `0 0 #0000`, which computes to five transparent `0px` layers
 * rather than the keyword `none`.
 */
function hasVisibleShadow(boxShadow: string): boolean {
  if (boxShadow === "" || boxShadow === "none") return false
  return boxShadow
    .split(/,(?![^(]*\))/)
    .some((layer) => layer.trim() !== "rgba(0, 0, 0, 0) 0px 0px 0px 0px")
}

/** `Card` shadow and accessibility across the light, dark and ink palettes (#1727). */
export const specs: readonly Spec[] = [
  ...(["light", "dark", "ink"] as const).map((palette): Spec => ({
    name: `Card: draws the raised shadow in light and no shadow in dark, ${palette}; axe passes`,
    pageId: "ui",
    colorScheme: palette === "light" ? "light" : "dark",
    run: async (page) => {
      const card = page.locator("#demo-Card .pc-card").first()
      await card.waitFor()
      if (palette === "ink") {
        await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
        await page.locator(`html.dark[data-theme="ink"]`).waitFor({ state: "attached" })
      }
      const shadow = await card.evaluate((node) => getComputedStyle(node).boxShadow)
      if (palette === "light") {
        if (!hasVisibleShadow(shadow)) {
          throw new Error(`expected a raised shadow in light, got "${shadow}"`)
        }
      } else {
        if (hasVisibleShadow(shadow)) {
          throw new Error(`expected no shadow in ${palette}, got "${shadow}"`)
        }
      }
      await page.addStyleTag({ content: `[data-card-part="demo"] { background-image: none; }` })
      const axe = await axeCleanIn(page, ["#demo-Card"])
      return `box-shadow: ${shadow}; ${axe}`
    },
  })),
]
