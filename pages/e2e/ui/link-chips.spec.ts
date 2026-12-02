import type { Spec } from "../runner.ts"
import { axePasses } from "./shared.ts"

export const specs: readonly Spec[] = [
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name:
      `LinkChips: axe finds no violation on the topic links, text colour contrast included, ${colorScheme}`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      await page.locator(`#demo-LinkChips nav[aria-label="Topics"] a`).first().waitFor()
      return await axePasses(page, ["#demo-LinkChips"])
    },
  })),
  {
    name:
      "LinkChips: at 390 px the topics stay on one line, 44 px tall, scrolling inside the row and not the page",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const nav = page.locator(`#demo-LinkChips nav[aria-label="Topics"]`)
      const current = nav.getByRole("link", { name: "AI and MCP 9 posts" })
      await current.waitFor()
      const ariaCurrent = await current.getAttribute("aria-current")
      const fit = await nav.evaluate((element) => {
        const row = element.querySelector("ul")!
        const chips = [...row.querySelectorAll("a")].map((link) => {
          const r = link.getBoundingClientRect()
          return { text: link.textContent?.trim(), top: Math.round(r.top), height: r.height }
        })
        return {
          rowScroll: row.scrollWidth,
          rowClient: row.clientWidth,
          pageScroll: document.documentElement.scrollWidth,
          viewport: innerWidth,
          chips,
        }
      })
      const tops = new Set(fit.chips.map((chip) => chip.top))
      const short = fit.chips.filter((chip) => chip.height < 44)
      if (
        ariaCurrent !== "page" || fit.chips.length !== 7 || tops.size !== 1 || short.length > 0 ||
        fit.pageScroll > fit.viewport || fit.rowScroll <= fit.rowClient
      ) {
        throw new Error(`topic chips at 390 px: ${JSON.stringify({ ariaCurrent, ...fit })}`)
      }
      return `7 chips on one line, ${Math.min(...fit.chips.map((chip) => chip.height))} px high ` +
        `at least, the row scrolling ${fit.rowScroll} px in ${fit.rowClient} px, the page not`
    },
  },
]
