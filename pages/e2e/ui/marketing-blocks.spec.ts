import { AxeBuilder } from "@axe-core/playwright"
import type { Spec } from "../runner.ts"
import { scrollRegionSpec } from "../scroll-region.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { luminance, paintedRgb } from "./shared.ts"

/**
 * `BrandMark`, `PageHero`, `FaqList`, `FeatureCard`, `Steps` and `WindowFrame`: the blocks of a
 * public page, which need no JavaScript.
 */
function marketingBlockSpecs(): Spec[] {
  const cards = [
    "#demo-BrandMark",
    "#demo-PageHero",
    "#demo-FaqList",
    "#demo-FeatureCard",
    "#demo-Steps",
    "#demo-WindowFrame",
  ] as const
  return [
    {
      name:
        "FaqList: a click on a question opens it, and opening another closes it, as one named group",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-FaqList")
        const first = card.locator("details").nth(0)
        const second = card.locator("details").nth(1)
        await first.locator("summary").click()
        await first.and(page.locator("details[open]")).waitFor()
        await second.locator("summary").click()
        await second.and(page.locator("details[open]")).waitFor()
        await first.and(page.locator("details:not([open])")).waitFor()
      },
    },
    {
      name: "WindowFrame: the terminal is dark on a light page",
      pageId: "ui",
      colorScheme: "light",
      run: async (page) => {
        const terminal = page.locator(`#demo-WindowFrame figure:has([role="group"]) > div`).first()
        await terminal.waitFor()
        const fill = await terminal.evaluate((node) => getComputedStyle(node).backgroundColor)
        const [rgb] = await paintedRgb(page, [[fill]])
        const dark = luminance(rgb)
        if (dark > 0.05) throw new Error(`terminal background luminance ${dark}`)
      },
    },
    scrollRegionSpec({
      what: "WindowFrame terminal",
      pageId: "ui",
      selector: `#demo-WindowFrame div[role="group"][tabindex="0"]`,
      name: "Install",
      key: "ArrowRight",
    }),
    {
      name:
        "WindowFrame terminal at 390 px: fades only the side that overflows, and drops the fade when content fits",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 800 })
        const scroller = page.locator(`#demo-WindowFrame div[role="group"][tabindex="0"]`).first()
        await scroller.waitFor()
        const waitForFade = async (fade: string) => {
          await scroller.and(page.locator(`[data-fade="${fade}"]`)).waitFor({ timeout: 5000 })
          const mask = await scroller.evaluate((node) => getComputedStyle(node).maskImage)
          if (!mask.includes("gradient")) {
            throw new Error(`data-fade="${fade}" drew no mask gradient: "${mask}"`)
          }
        }
        await waitForFade("right")
        await scroller.evaluate((node) => {
          node.scrollLeft = Math.round((node.scrollWidth - node.clientWidth) / 2)
        })
        await waitForFade("both")
        await scroller.evaluate((node) => {
          node.scrollLeft = node.scrollWidth - node.clientWidth
        })
        await waitForFade("left")
        // Shorten the text so it fits without scrolling; the edge fade must disappear.
        await scroller.evaluate((node) => {
          node.textContent = "$ ls"
          node.scrollLeft = 0
        })
        await scroller.and(page.locator(`:not([data-fade])`)).waitFor({ timeout: 5000 })
        const maskAfter = await scroller.evaluate((node) => getComputedStyle(node).maskImage)
        if (maskAfter !== "none") {
          throw new Error(`expected no mask when content fits, got "${maskAfter}"`)
        }
        return "right → both → left → none"
      },
    },
    ...(["light", "dark", "ink"] as const).map((palette): Spec => ({
      name: `BrandMark, PageHero, FaqList, FeatureCard, Steps and WindowFrame: axe finds no ` +
        `violation, their text's contrast included, ${palette}`,
      pageId: "ui",
      colorScheme: palette === "light" ? "light" : "dark",
      run: async (page) => {
        await page.locator(cards[0]).waitFor()
        if (palette === "ink") {
          // The guide bundles ink.css; it paints once `data-theme="ink"` joins `.dark` on <html>.
          await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
          await page.locator(`html.dark[data-theme="ink"]`).waitFor({ state: "attached" })
        }
        // The guide's dotted stage is a gradient, over which axe leaves every text's contrast
        // unmeasured. Flat, it measures the blocks' own text against the surface under them.
        await page.addStyleTag({ content: `[data-card-part="demo"] { background-image: none; }` })
        const mark = await new AxeBuilder({ page }).include(`[data-e2e="brand-mark"]`)
          .withRules(["color-contrast"]).analyze()
        if (mark.passes.length === 0 && mark.violations.length === 0) {
          throw new Error("axe did not measure the BrandMark's contrast")
        }
        return await axeCleanIn(page, cards)
      },
    })),
  ]
}

export const specs: readonly Spec[] = [
  ...marketingBlockSpecs(),
]
