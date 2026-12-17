import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"

/**
 * `RadioChips`: native radios drawn as chips. Arrow keys move the choice within one tab stop and
 * skip the disabled chip, the page's own `:has(#id:checked)` CSS follows the choice, the checked
 * chip shows the accent fill and the focus ring, the hint describes the group, a controlled group
 * calls `onChange` with the picked value, and axe passes in the light, dark and ink palettes.
 */
function radioChipsSpecs(): Spec[] {
  const card = (page: Page) => page.locator("#demo-RadioChips")
  return [
    {
      name:
        "RadioChips: arrow keys move the one checked chip within one tab stop, skip the disabled chip, page CSS follows it, and the chip shows the fill and the focus ring",
      pageId: "ui",
      run: async (page) => {
        const group = card(page).getByRole("group", { name: "Which tools the server offers" })
        const radio = (name: string, checked: boolean) =>
          group.getByRole("radio", { name, checked })
        const focused = page.locator(":focus")
        const deleteTool = card(page).locator(`[data-tool="delete"]`)
        await radio("All tools", true).waitFor()
        await deleteTool.waitFor({ state: "visible" })

        await radio("All tools", true).focus()
        await page.keyboard.press("ArrowRight")
        await radio("Read only", true).and(focused).waitFor()
        await radio("All tools", false).waitFor()
        await deleteTool.waitFor({ state: "hidden" })

        await page.keyboard.press("ArrowRight")
        await radio("All tools", true).and(focused).waitFor()
        await deleteTool.waitFor({ state: "visible" })

        // `has` is matched inside each label, so it takes a locator from the page, not the group.
        const chipOf = (name: string, checked: boolean) =>
          card(page).locator("label").filter({ has: page.getByRole("radio", { name, checked }) })
        const look = (name: string, checked: boolean) =>
          chipOf(name, checked).evaluate((label) => {
            const style = getComputedStyle(label)
            return { ring: style.boxShadow, fill: style.backgroundColor }
          })

        await page.keyboard.press("Tab")
        const left = await group.evaluate((element) => !element.contains(document.activeElement))
        if (!left) throw new Error("Tab stayed inside the group: more than one tab stop")
        const resting = await look("All tools", true)

        await page.keyboard.press("Shift+Tab")
        await radio("All tools", true).and(focused).waitFor()
        const focusedChip = await look("All tools", true)
        const unchecked = await look("Read only", false)
        if (focusedChip.ring === resting.ring || resting.fill === unchecked.fill) {
          throw new Error(
            `focused ${JSON.stringify(focusedChip)}, resting ${JSON.stringify(resting)}, ` +
              `unchecked ${JSON.stringify(unchecked)}`,
          )
        }
        return `checked fill ${resting.fill}, focus ring ${focusedChip.ring}`
      },
    },
    {
      name: "RadioChips: the browser describes the group by its hint",
      pageId: "ui",
      run: async (page) => {
        await card(page).getByRole("group", { name: "Which tools the server offers" }).waitFor()
        // `playwright-core` has no `expect`, so the description is read from Chromium's own
        // accessibility tree, the same one a screen reader gets.
        const cdp = await page.context().newCDPSession(page)
        try {
          const { root } = await cdp.send("DOM.getDocument", { depth: 0 })
          const { nodeId } = await cdp.send("DOM.querySelector", {
            nodeId: root.nodeId,
            selector: "#demo-RadioChips fieldset",
          })
          const { nodes } = await cdp.send("Accessibility.getPartialAXTree", {
            nodeId,
            fetchRelatives: false,
          })
          const description = nodes[0]?.description?.value
          if (description !== "Read only hides the tools that change data.") {
            throw new Error(`the group's description is ${JSON.stringify(description)}`)
          }
          return `description "${description}"`
        } finally {
          await cdp.detach()
        }
      },
    },
    {
      name: "RadioChips: hideLegend keeps the legend for screen readers while hiding it visually",
      pageId: "ui",
      run: async (page) => {
        const group = card(page).getByRole("group", { name: "Billing period" })
        const radio = (name: string, checked: boolean) =>
          group.getByRole("radio", { name, checked })
        await radio("Monthly", true).waitFor()

        const legendBox = await group.locator("legend").evaluate((element) => {
          const rect = element.getBoundingClientRect()
          return { width: rect.width, height: rect.height, text: element.textContent }
        })
        if (legendBox.width > 1 || legendBox.height > 1) {
          throw new Error(`hidden legend is visible: ${JSON.stringify(legendBox)}`)
        }

        await radio("Monthly", true).focus()
        await page.keyboard.press("ArrowRight")
        await radio("Yearly", true).and(page.locator(":focus")).waitFor()
        return `legend "${legendBox.text}" clipped to ${legendBox.width}×${legendBox.height}px`
      },
    },
    {
      name:
        "RadioChips: a click and an arrow key call a controlled group's onChange with the picked value, and a group with no onChange picks without an error",
      pageId: "ui",
      run: async (page) => {
        const errors: string[] = []
        page.on("pageerror", (error) => errors.push(error.message))
        // The I18nContext card owns its language through `value` and `onChange`: the words under
        // the chips change language only when `onChange` carries that language's value.
        const i18n = page.locator("#demo-I18nContext")
        const group = i18n.getByRole("group", { name: "Language" })
        const words = (language: string) => i18n.locator(`div[lang="${language}"]`)
        await group.getByRole("radio", { name: "Deutsch", checked: true }).waitFor()
        await words("de").waitFor()

        await group.getByText("العربية", { exact: true }).click()
        await words("ar").waitFor()
        await group.getByRole("radio", { name: "العربية", checked: true }).focus()
        await page.keyboard.press("ArrowLeft")
        await words("de").waitFor()

        // The RadioChips card passes no `onChange`, so its radios must carry no handler to call.
        await card(page).getByText("Read only", { exact: true }).click()
        await card(page).getByRole("radio", { name: "Read only", checked: true }).waitFor()
        if (errors.length > 0) throw new Error(`the page threw: ${errors.join(" | ")}`)
        return "click to ar, ArrowLeft to de, uncontrolled pick with no error"
      },
    },
    ...(["light", "dark", "ink"] as const).map((palette): Spec => ({
      name:
        `RadioChips: axe finds no violation on the chips, text colour contrast included, ${palette}`,
      pageId: "ui",
      colorScheme: palette === "light" ? "light" : "dark",
      run: async (page) => {
        if (palette === "ink") {
          await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
          await page.locator(`html.dark[data-theme="ink"]`).waitFor({ state: "attached" })
        }
        await card(page).getByRole("radio", { name: "All tools", checked: true }).waitFor()
        return await axeCleanIn(page, ["#demo-RadioChips"])
      },
    })),
  ]
}

export const specs: readonly Spec[] = [
  ...radioChipsSpecs(),
]
