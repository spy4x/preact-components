import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { beforeAndAfterHydration, withoutScripts } from "./shared.ts"

/**
 * #958: `Slider` keeps the native range input's keyboard, and `Explorable` turns its controls on
 * once hydrated. Both read the guide's demos: the "Yearly rate" slider (0 to 10, step 0.5, starting
 * at 4) and the fee figure, whose "Years" slider runs from 5 to 40.
 */
function explorableSpecs(): Spec[] {
  return [
    {
      name: "Slider: the arrow keys move one step, Home and End go to the ends, Page Up and Page " +
        "Down jump further, and the printed value and aria-valuetext follow each move",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-Slider")
        const input = card.locator("#slider-rate")
        const printed = card.locator(`span[aria-hidden="true"].pc-num`).first()
        const at = async (value: string) => {
          await input.and(page.locator(`[aria-valuetext="${value} percent a year"]`)).waitFor()
          await printed.filter({ hasText: new RegExp(`^${value.replace(".", "\\.")}%$`) })
            .waitFor()
        }
        const read = async () => Number(await input.inputValue())
        await at("4.0")
        await input.focus()
        await page.keyboard.press("ArrowRight")
        await at("4.5")
        await page.keyboard.press("ArrowLeft")
        await page.keyboard.press("ArrowLeft")
        await at("3.5")
        await page.keyboard.press("PageUp")
        await input.and(page.locator(`:not([aria-valuetext="3.5 percent a year"])`)).waitFor()
        const up = await read()
        if (!(up > 4)) throw new Error(`Page Up from 3.5 went to ${up}, not past one step`)
        await page.keyboard.press("End")
        await at("10.0")
        await page.keyboard.press("PageDown")
        await input.and(page.locator(`:not([aria-valuetext="10.0 percent a year"])`)).waitFor()
        const down = await read()
        if (!(down < 9.5)) throw new Error(`Page Down from 10 went to ${down}, not past one step`)
        await page.keyboard.press("Home")
        await at("0.0")
        return `4 → 4.5 → 3.5 → Page Up ${up} → End 10 → Page Down ${down} → Home 0`
      },
    },
    {
      // Chromium has typed attr(), so its fill shows without these writes; Safari needs them.
      name: "Slider: once hydrated, it sets the fill and each mark's offset through CSSOM, for " +
        "browsers without typed attr(), and moves the fill with the value",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-Slider")
        const input = card.locator("#slider-rate")
        const fill = () => input.evaluate((node) => node.style.getPropertyValue("--pc-slider-fill"))
        await input.and(page.locator(`[style*="--pc-slider-fill"]`)).waitFor()
        const before = await fill()
        if (!/\*\s*0\.4\)$/.test(before)) throw new Error(`at 4 of 10 the fill is "${before}"`)
        await input.focus()
        await page.keyboard.press("ArrowRight")
        await input.and(page.locator(`[data-fill="0.45"]`)).waitFor()
        const after = await fill()
        if (!/\*\s*0\.45\)$/.test(after)) throw new Error(`at 4.5 of 10 the fill is "${after}"`)
        const marks = await card.locator("#slider-rate-marks > span").evaluateAll((nodes) =>
          nodes.map((node) => (node as HTMLElement).style.insetInlineStart)
        )
        if (!marks.length || marks.some((offset) => !offset)) {
          throw new Error(`a mark has no offset set through CSSOM: ${JSON.stringify(marks)}`)
        }
        return `fill "${before}" → "${after}", marks at ${marks.join(", ")}`
      },
    },
    {
      name:
        "Explorable: once hydrated, the Interactive line shows, the controls are enabled, and " +
        "a control changes the result",
      pageId: "ui",
      run: async (page) => {
        const figure = page.locator(`#explorable-fee[data-live="true"]`)
        await figure.waitFor()
        await figure.locator("[data-explorable-badge]").filter({ hasText: "Interactive" })
          .waitFor({ state: "visible" })
        await figure.locator("fieldset:not([disabled])").waitFor()
        const years = figure.getByRole("slider", { name: "Years" })
        await years.focus()
        await page.keyboard.press("End")
        await figure.getByText(/over 40 years\./).waitFor()
        return "live, enabled, and End on Years shows 40 years"
      },
    },
  ]
}

/** Where the fee figure's title sits inside the figure, its height, and how its badge is drawn. */
function figureLayout(page: Page) {
  return page.locator("#explorable-fee").evaluate((figure) => {
    const badge = figure.querySelector("[data-explorable-badge]")
    const title = figure.querySelector(`#${figure.getAttribute("aria-labelledby")}`)
    if (!badge || !title) throw new Error("the figure has no Interactive line or no title")
    const box = figure.getBoundingClientRect()
    const style = getComputedStyle(badge)
    return {
      titleTop: Math.round(title.getBoundingClientRect().top - box.top),
      height: Math.round(box.height),
      visibility: style.visibility,
      display: style.display,
    }
  })
}

/** #982: the Interactive line keeps its room until the figure is live, and none without scripts. */
function noShiftSpecs(): Spec[] {
  return [
    {
      name: "Explorable at 390 px: the title and the figure's height stay put when the figure " +
        "hydrates, and the Interactive line is invisible and unread until then",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        const figure = page.locator("#explorable-fee")
        let unread = ""
        const { before, after } = await beforeAndAfterHydration(page, async () => {
          if (unread === "") unread = await figure.ariaSnapshot()
          return await figureLayout(page)
        })
        await page.locator(`#explorable-fee[data-live="true"]`).waitFor()
        const now = await figureLayout(page)
        for (const seen of [after, now]) {
          if (seen.titleTop !== before.titleTop || seen.height !== before.height) {
            throw new Error(
              `the title moved from ${before.titleTop} to ${seen.titleTop} px and the figure ` +
                `from ${before.height} to ${seen.height} px tall`,
            )
          }
        }
        if (before.visibility !== "hidden") {
          throw new Error(`before hydration the Interactive line is ${before.visibility}`)
        }
        if (unread.includes("Interactive")) {
          throw new Error(`before hydration a screen reader reads the line: ${unread}`)
        }
        if (now.visibility !== "visible") throw new Error(`live, the line is ${now.visibility}`)
        return `title ${before.titleTop} px down, figure ${before.height} px tall, before and after`
      },
    },
    {
      name: "Explorable with JavaScript off: the Interactive line takes no room",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        const seen = await withoutScripts(page, figureLayout)
        if (seen.display !== "none") throw new Error(`the line is drawn as ${seen.display}`)
        return `title ${seen.titleTop} px down, line not drawn`
      },
    },
  ]
}

export const specs: readonly Spec[] = [
  ...explorableSpecs(),
  ...noShiftSpecs(),
]
