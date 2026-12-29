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
    ...(["ltr", "rtl"] as const).map((dir): Spec => ({
      name: `FeatureCard: the arrow follows the last word on short and wrapped ${dir} links`,
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 800 })
        const link = page.locator("#demo-FeatureCard [data-e2e=feature-card] a").first()
        await link.evaluate(async (node, dir) => {
          await document.fonts.ready
          if (!(node instanceof HTMLAnchorElement)) throw new Error("Missing FeatureCard link")
          node.dir = dir
          const text = document.createTreeWalker(node, NodeFilter.SHOW_TEXT).nextNode()
          const arrow = node.querySelector("svg")
          if (!text || !arrow) throw new Error("Missing link text or arrow")
          const range = document.createRange()
          const short = dir === "ltr" ? "Learn more" : "اعرف المزيد"
          const long = dir === "ltr"
            ? "Read more about working offline on all your devices"
            : "اقرأ المزيد عن العمل دون اتصال على جميع أجهزتك"
          for (const [label, width] of [[short, 180], [long, 180], [short, 0]] as const) {
            text.textContent = label
            range.selectNodeContents(text)
            // In the last case the words alone fit, but the arrow needs another line.
            node.style.width = width ? `${width}px` : "max-content"
            if (!width) node.style.width = `${Math.ceil(range.getBoundingClientRect().width)}px`
            const lines = range.getClientRects()
            const last = lines[lines.length - 1]
            const icon = arrow.getBoundingClientRect()
            const gap = dir === "ltr" ? icon.left - last.right : last.left - icon.right
            const offset = icon.y + icon.height / 2 - last.y - last.height / 2
            if (
              (lines.length > 1) !== (label === long || !width) || Math.abs(gap - 4) > 1 ||
              Math.abs(offset) > 2
            ) {
              throw new Error(
                `${dir} ${label}: ${lines.length} lines, gap ${gap}px, offset ${offset}px`,
              )
            }
          }
        }, dir)
      },
    })),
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
        await axeCleanIn(page, `[data-e2e="brand-mark"]`)
        return await axeCleanIn(page, cards)
      },
    })),
  ]
}

export const specs: readonly Spec[] = [
  ...marketingBlockSpecs(),
]
