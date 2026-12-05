import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { axePasses, beforeAndAfterHydration, expectScrollShade, withoutScripts } from "./shared.ts"

/** The first copyable code block's height and top padding, and whether its button is hidden. */
function codeBlock(page: Page) {
  return page.locator(`[data-e2e="prose-code-copy"] [data-prose-code]`).first().evaluate(
    (wrap) => {
      const pre = wrap.querySelector("pre")
      const button = wrap.querySelector("[data-prose-copy]")
      if (!pre || !button) throw new Error("the copy demo has no code block or no button")
      return {
        height: Math.round(pre.getBoundingClientRect().height),
        paddingTop: getComputedStyle(pre).paddingTop,
        hidden: button.hasAttribute("hidden"),
        display: getComputedStyle(button).display,
      }
    },
  )
}

/** #982: a code block keeps its room for the copy button whenever scripts run, and none without. */
const noGrowthSpecs: Spec[] = [
  {
    name: "Prose with copyCode at 390 px: a code block keeps its height when its copy button " +
      "hydrates",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const { before } = await beforeAndAfterHydration(page, () => codeBlock(page))
      if (!before.hidden) throw new Error("the copy button showed before hydration")
      await page.locator(`[data-e2e="prose-code-copy"] [data-prose-copy]:not([hidden])`).first()
        .waitFor()
      const after = await codeBlock(page)
      if (after.height !== before.height || after.paddingTop !== before.paddingTop) {
        throw new Error(
          `the block went from ${before.height} px (top padding ${before.paddingTop}) to ` +
            `${after.height} px (${after.paddingTop}) when the button showed`,
        )
      }
      return `${before.height} px tall with ${before.paddingTop} on top, before and after`
    },
  },
  {
    name: "Prose with copyCode and JavaScript off: the copy button stays hidden and the code " +
      "block keeps its usual top padding",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const seen = await withoutScripts(page, codeBlock)
      if (seen.display !== "none") throw new Error(`the button is drawn as ${seen.display}`)
      if (seen.paddingTop !== "16px") {
        throw new Error(`the block's top padding is ${seen.paddingTop}`)
      }
      return `button not drawn, top padding ${seen.paddingTop}`
    },
  },
]

export const specs: readonly Spec[] = [
  ...noGrowthSpecs,
  ...(["light", "dark"] as const).map((palette): Spec => ({
    name: `Prose at 1280 px, ${palette}: a table wider than its region shades the side with ` +
      "hidden columns, under covers in the colour behind it, and axe finds no violation",
    pageId: "ui",
    colorScheme: palette,
    run: async (page) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      const region = page.locator(`#demo-Prose [data-prose-table]`)
        .and(page.getByRole("region", { name: "Limits", exact: true }))
      await region.waitFor()
      const seen = await expectScrollShade(region)
      return `${seen}; ${await axePasses(page, [`#demo-Prose [data-prose-table]`])}`
    },
  })),
  ...(["light", "dark"] as const).map((palette): Spec => ({
    name: `Prose on a 390 px phone, ${palette}: a long code line keeps its words whole and ` +
      "scrolls inside the block, inline code and the block stand off the canvas, and axe finds " +
      "nothing",
    pageId: "ui",
    colorScheme: palette,
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const article = page.locator("#demo-Prose .pc-prose").first()
      const block = article.locator("pre").first()
      const inline = article.locator("p > code").first()
      await block.scrollIntoViewIfNeeded()
      const seen = await article.evaluate((node) => {
        const pre = node.querySelector("pre")
        const code = node.querySelector("p > code")
        if (!pre || !code) return null
        const probe = document.createElement("span")
        probe.style.backgroundColor = "var(--color-canvas)"
        node.append(probe)
        const canvas = getComputedStyle(probe).backgroundColor
        probe.remove()
        const style = getComputedStyle(pre)
        const content = pre.clientHeight - parseFloat(style.paddingTop) -
          parseFloat(style.paddingBottom)
        return {
          canvas,
          whiteSpace: style.whiteSpace,
          scrolls: pre.scrollWidth > pre.clientWidth,
          lines: Math.round(content / parseFloat(style.lineHeight)),
          block: style.backgroundColor,
          chip: getComputedStyle(code).backgroundColor,
          chipBorder: getComputedStyle(code).borderTopWidth,
        }
      })
      if (!seen) throw new Error("the Prose demo has no code block or no inline code")
      if (seen.whiteSpace !== "pre" || seen.lines !== 1) {
        throw new Error(
          `the one-line block wraps: white-space ${seen.whiteSpace}, ${seen.lines} lines`,
        )
      }
      if (!seen.scrolls) throw new Error("the long line does not scroll inside its block")
      if (seen.block === seen.canvas) {
        throw new Error(`the block is the canvas colour ${seen.canvas}`)
      }
      if (seen.chip === seen.canvas || seen.chipBorder === "0px") {
        throw new Error(
          `inline code is ${seen.chip} with a ${seen.chipBorder} border on ${seen.canvas}`,
        )
      }
      await inline.waitFor()
      // The article without its tables: at this width their far cells sit scrolled out of their
      // region, where axe cannot read a colour; the table regions have their own specs.
      await axeCleanIn(page, "#demo-Prose .pc-prose > :not([data-prose-table])")
      return `block ${seen.block}, chip ${seen.chip}, canvas ${seen.canvas}, one line that scrolls`
    },
  })),
  ...(["light", "dark"] as const).map((palette): Spec => ({
    name: `Prose with copyCode, ${palette}: Tab goes from a code block to its named copy button, ` +
      "which shows a focus ring, copies the block's text without its final newline and " +
      "announces it, and a long line scrolls inside the block",
    pageId: "ui",
    colorScheme: palette,
    run: async (page) => {
      const card = page.locator(`[data-e2e="prose-code-copy"]`)
      const block = card.locator("pre")
      const button = card.getByRole("button", { name: "Copy", exact: true })
      const status = card.locator("[data-prose-copy-status]")
      // The guide's two commands, without the newline the Markdown renderer ends a block with,
      // so a pasted command waits for Enter.
      const text = "deno add jsr:@spy4x/preact-ui\n" +
        "deno task dev --port=8000 --watch=static/,routes/ --env-file=.env.local"
      // The clipboard is replaced, so the spec reads what reached it and decides whether it works.
      await page.evaluate(() => {
        const state = globalThis as { __copyWorks?: boolean; __copied?: string[] }
        state.__copyWorks = true
        state.__copied = []
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: {
            writeText: (copied: string) => {
              state.__copied?.push(copied)
              return state.__copyWorks ? Promise.resolve() : Promise.reject(new Error("denied"))
            },
          },
        })
        document.execCommand = () => false
      })
      await button.waitFor()

      const wide = await block.evaluate((pre) => {
        const style = getComputedStyle(pre)
        const content = pre.clientHeight - parseFloat(style.paddingTop) -
          parseFloat(style.paddingBottom)
        return {
          scrolls: pre.scrollWidth > pre.clientWidth,
          lines: Math.round(content / parseFloat(style.lineHeight)),
        }
      })
      if (!wide.scrolls) throw new Error("the long line does not scroll inside its block")
      if (wide.lines !== 2) throw new Error(`two commands take ${wide.lines} lines: one wrapped`)
      // The first line starts below the button, so the text that scrolls under its corner is
      // never covered.
      const gap = await card.evaluate((node) => {
        const pre = node.querySelector("pre")
        const control = node.querySelector("[data-prose-copy]")
        if (!pre || !control) return Number.NaN
        const line = document.createRange()
        line.selectNodeContents(pre)
        return line.getClientRects()[0].top - control.getBoundingClientRect().bottom
      })
      if (!(gap >= 0)) throw new Error(`the copy button covers the first line by ${-gap} px`)

      await block.focus()
      await page.keyboard.press("Tab")
      await button.and(page.locator(":focus")).waitFor()
      const ring = await button.evaluate((element) => getComputedStyle(element).boxShadow)
      if (ring === "none") throw new Error("the copy button shows no focus ring")

      await page.keyboard.press("Enter")
      await status.filter({ hasText: /^Copied$/ }).waitFor()
      const copied = await page.evaluate(() => (globalThis as { __copied?: string[] }).__copied)
      if (JSON.stringify(copied) !== JSON.stringify([text])) {
        throw new Error(`the clipboard got ${JSON.stringify(copied)}`)
      }

      await page.evaluate(() => (globalThis as { __copyWorks?: boolean }).__copyWorks = false)
      await page.keyboard.press("Enter")
      await status.filter({ hasText: /^Couldn't copy$/ }).waitFor()
      await axeCleanIn(page, `[data-e2e="prose-code-copy"]`)
      return `ring ${ring}, ${wide.lines} lines tall, first line ${gap} px below the button`
    },
  })),
]
