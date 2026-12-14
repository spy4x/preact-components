import type { Locator } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"

/**
 * A controlled `Combobox` keeps its query when it closes (#874), and every `EnhancedForm` demo keeps
 * a gap between its last field and its submit button.
 */
function comboboxAndFormGapSpecs(): Spec[] {
  return [
    {
      name:
        "Combobox: blurring a controlled search field leaves its query alone and fetches nothing",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-Combobox")
        const field = card.locator("#guide-combobox-fetch")
        const note = card.locator(`[data-e2e="combobox-fetch"]`)
        await field.click()
        await field.pressSequentially("B")
        await note.filter({ hasText: /^\d+ options · nothing selected · query "B"$/ }).waitFor()
        await field.press("Tab")
        await field.and(page.locator(`[aria-expanded="false"]`)).waitFor()
        // `onQueryChange` would be called inside the blur handler, so the render that closes the
        // list is the one that would show the call: no later read can see more.
        const calls = await countedCalls(card)
        if (calls !== 1) {
          throw new Error(`${calls} onQueryChange calls after one keystroke and a blur`)
        }
        const closed = (await note.textContent())?.replace(/\s+/g, " ").trim()
        if (closed?.includes("fetching") || !closed?.endsWith(`query "B"`)) {
          throw new Error(`after the blur the card reads "${closed}"`)
        }
      },
    },
    {
      name:
        "Combobox: the clear button calls a controlled caller's onQueryChange once, open or closed",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-Combobox")
        const field = card.locator("#guide-combobox-fetch")
        const list = card.locator("#guide-combobox-fetch-listbox")
        // The field's own clear button, beside the input: every field on the card has one.
        const clear = field.locator("xpath=..").getByRole("button", { name: "Clear selection" })
        const note = card.locator(`[data-e2e="combobox-fetch"]`)
        const cleared = async (expected: number, how: string) => {
          await note.filter({ hasText: /· nothing selected$/ }).waitFor()
          await field.and(page.locator(`[aria-expanded="false"]`)).waitFor()
          await list.waitFor({ state: "hidden" })
          const calls = await countedCalls(card)
          if (calls !== expected) throw new Error(`${calls} calls after clearing ${how}`)
        }

        await field.click()
        await field.pressSequentially("B")
        await note.filter({ hasText: `query "B"` }).waitFor()
        await clear.click()
        await cleared(2, "the open field")

        await field.click()
        await field.pressSequentially("B")
        await note.filter({ hasText: `query "B"` }).waitFor()
        await field.press("Tab")
        await field.and(page.locator(`[aria-expanded="false"]`)).waitFor()
        await clear.click()
        await cleared(4, "the closed field")
      },
    },
    {
      name: "Combobox: after Escape, the first typed character replaces the chosen item's label",
      pageId: "ui",
      run: async (page) => {
        const field = page.locator("#guide-combobox-coin")
        await field.click()
        await field.press("Escape")
        await field.and(page.locator(`[aria-expanded="false"]`)).waitFor()
        const closed = await field.inputValue()
        if (closed !== "BTC") throw new Error(`the closed field reads "${closed}", not "BTC"`)
        await field.pressSequentially("P")
        await field.and(page.locator(`[aria-expanded="true"]`)).waitFor()
        const typed = await field.inputValue()
        if (typed !== "P") throw new Error(`after Escape and "P" the field reads "${typed}"`)
      },
    },
    {
      name: "Combobox: the clear button leaves focus in the input, with the list closed",
      pageId: "ui",
      run: async (page) => {
        const field = page.locator("#guide-combobox-coin")
        const list = page.locator("#guide-combobox-coin-listbox")
        const clear = field.locator("xpath=..").getByRole("button", { name: "Clear selection" })
        const assertClosedAndFocused = async (when: string) => {
          // The button goes with the selection, so its leaving is the sign the click was handled.
          await clear.waitFor({ state: "detached" })
          const focused = await page.evaluate(() => document.activeElement?.id ?? "nothing")
          if (focused !== "guide-combobox-coin") {
            throw new Error(`after clearing ${when}, focus is on "${focused}"`)
          }
          await field.and(page.locator(`[aria-expanded="false"]`)).waitFor()
          await list.waitFor({ state: "hidden" })
        }

        // Clearing a closed field clears the selection without opening the list.
        await clear.click()
        await assertClosedAndFocused("while closed")

        // Clearing an open field closes the list and leaves it hidden.
        await field.click()
        await field.and(page.locator(`[aria-expanded="true"]`)).waitFor()
        await list.waitFor({ state: "visible" })
        await field.pressSequentially("E")
        await clear.waitFor()
        await clear.click()
        await assertClosedAndFocused("while open")
      },
    },
    {
      name: "Combobox: clicking an option in the open list selects it and closes the list",
      pageId: "ui",
      run: async (page) => {
        const field = page.locator("#guide-combobox-coin")
        const list = page.locator("#guide-combobox-coin-listbox")
        const note = page.locator(`#demo-Combobox [data-e2e="controlled-value"]`).first()
        await field.click()
        await field.and(page.locator(`[aria-expanded="true"]`)).waitFor()
        await list.waitFor({ state: "visible" })
        await list.getByRole("option", { name: "ETH", exact: true }).click()
        await list.waitFor({ state: "hidden" })
        await field.and(page.locator(`[aria-expanded="false"]`)).waitFor()
        const shown = await field.inputValue()
        if (shown !== "ETH") throw new Error(`the closed field reads "${shown}", not "ETH"`)
        await note.filter({ hasText: /^selected ETH$/ }).waitFor()
      },
    },
    {
      name: "Combobox: a query matching nothing shows its message in the list's panel",
      pageId: "ui",
      run: async (page) => {
        const field = page.locator("#guide-combobox-coin")
        await field.click()
        await field.pressSequentially("zzz")
        const message = page.locator("#guide-combobox-coin-status p")
          .filter({ hasText: "No coin matches “zzz”" })
        await message.waitFor()
        await page.locator("#guide-combobox-coin-listbox").waitFor({ state: "hidden" })
        const look = await message.evaluate((element) => {
          const style = getComputedStyle(element)
          return { position: style.position, border: style.borderTopWidth, shadow: style.boxShadow }
        })
        if (look.position !== "absolute" || look.border === "0px" || look.shadow === "none") {
          throw new Error(`the message is not drawn as a panel: ${JSON.stringify(look)}`)
        }
        return await axeCleanIn(page, `div:has(> div > #guide-combobox-coin)`)
      },
    },
    // The `EnhancedForm` demos whose submit row sits under a field, by their `data-e2e` hook.
    ...["enhanced-form", "contact-form", "controlled-form", "focus-demo"].map((hook): Spec => ({
      name: `EnhancedForm demo "${hook}": a gap separates the last field from the submit button`,
      pageId: "ui",
      run: async (page) => {
        const form = page.locator(`[data-e2e="${hook}"] form`).first()
        const gap = await form.evaluate((element) => {
          const row = element.querySelector(`button[type="submit"]`)?.parentElement
          let above = row?.previousElementSibling ?? null
          // The honeypot is positioned out of the flow; the gap is to the field a person sees.
          while (above !== null && getComputedStyle(above).position === "absolute") {
            above = above.previousElementSibling
          }
          if (row === undefined || row === null || above === null) return null
          return row.getBoundingClientRect().top - above.getBoundingClientRect().bottom
        })
        if (gap === null) throw new Error("no submit row with a field above it")
        if (gap < 12) throw new Error(`${gap} px between the last field and the submit row`)
        return `${gap} px`
      },
    })),
  ]
}

/**
 * How many times the Combobox card's fetching field has called `onQueryChange`, read off the
 * `data-query-calls` attribute of its wrapper.
 *
 * @param card The Combobox card.
 */
async function countedCalls(card: Locator): Promise<number> {
  const text = await card.locator(`[data-e2e="combobox-fetch-card"]`)
    .getAttribute("data-query-calls") ?? ""
  const calls = Number(text === "" ? Number.NaN : text)
  if (Number.isNaN(calls)) throw new Error(`the card reports no call count: "${text}"`)
  return calls
}

export const specs: readonly Spec[] = [
  ...comboboxAndFormGapSpecs(),
]
