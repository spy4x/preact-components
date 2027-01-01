import type { Locator, Page } from "playwright-core"
import { expectNotCovered } from "@spy4x/preact-playwright"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { beforeAndAfterHydration, holdTimer } from "./shared.ts"

/**
 * A controlled `Combobox` keeps its query when it closes (#874), and every `EnhancedForm` demo keeps
 * a gap between its last field and its submit button.
 */
function comboboxAndFormGapSpecs(): Spec[] {
  return [
    {
      name: "Combobox: disabling during Create ignores a late success or failure",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-Combobox")
        const field = card.locator("#guide-combobox-category")
        const toggle = card.getByRole("checkbox", { name: "Disable category" })
        const fail = card.getByRole("checkbox", { name: "Make the next create fail" })
        const selected = await field.inputValue()
        for (const name of ["Gym", "Travel"]) {
          if (name === "Travel") await fail.check()
          await field.fill(name)
          const finish = await holdTimer(page, 800)
          await field.press("Enter")
          await card.locator('[role="option"][aria-busy="true"]').waitFor()
          await toggle.check()
          await field.and(page.locator(":disabled")).waitFor()
          await toggle.uncheck()
          await field.and(page.locator(":enabled")).waitFor()
          await finish()
          if (await field.inputValue() !== selected || await field.getAttribute("aria-invalid")) {
            throw new Error(`The canceled Create for ${name} changed the field`)
          }
        }
      },
    },
    ...lateCreateSpecs(),
    {
      name: "Combobox: Tab skips a disabled field and disabling a search restores the selection",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-Combobox")
        const toggle = card.getByRole("checkbox", { name: "Disable the field" })
        const field = card.getByRole("combobox", { name: "Settlement coin" })
        const example = "div:has(> div > div > #guide-combobox-disabled)"
        const note = card.locator(`${example} [data-e2e="controlled-value"]`)
        const icon = field.locator("xpath=..").locator(":scope > span[aria-hidden=true]")
        await field.and(page.locator(":disabled")).waitFor()
        await icon.waitFor()
        const clear = card.locator("#guide-combobox-coin").locator("xpath=..").getByRole("button")
        await clear.press("Tab")
        await toggle.and(page.locator(":focus")).waitFor()
        await toggle.press("Space")
        await field.click({ position: { x: 16, y: 16 } })
        await icon.waitFor({ state: "detached" })
        await field.press("ArrowDown")
        await field.press("Enter")
        await icon.waitFor()
        if (await field.inputValue() !== "ETH") throw new Error("ArrowDown did not pick ETH")
        await field.fill("EUR")
        await field.and(page.locator('[aria-expanded="true"]')).waitFor()
        await note.filter({ hasText: /^selected ETH · query "EUR"$/ }).waitFor()
        // A pointer press would dismiss the list before the disabled prop changes.
        await toggle.evaluate((box) => (box as HTMLInputElement).click())
        await field.and(page.locator(':disabled[aria-expanded="false"]')).waitFor()
        await icon.waitFor()
        if (
          await field.inputValue() !== "ETH" || await field.getAttribute("aria-activedescendant")
        ) {
          throw new Error("Disabling left a search or active option in the field")
        }
        const locked = await note.textContent()
        if (locked !== "selected ETH") throw new Error(`Disabled coin note read "${locked}"`)
        const report = await axeCleanIn(page, example)
        await toggle.press("Space")
        await field.and(page.locator(':enabled[aria-expanded="false"]')).waitFor()
        const unlocked = await note.textContent()
        if (unlocked !== "selected ETH") throw new Error(`Re-enabled coin note read "${unlocked}"`)
        await field.fill("SOL")
        await note.filter({ hasText: /^selected ETH · query "SOL"$/ }).waitFor()
        return report
      },
    },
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
        const listbox = card.locator("#guide-combobox-fetch-listbox")
        // The field's own clear button, beside the input: every field on the card has one.
        const clear = field.locator("xpath=..").getByRole("button", { name: "Clear selection" })
        const note = card.locator(`[data-e2e="combobox-fetch"]`)
        const cleared = async (expected: number, how: string) => {
          // Wait until options finish loading so an open list cannot stay hidden as an empty panel.
          await note.filter({ hasText: /^\d+ options · nothing selected$/ }).waitFor()
          const calls = await countedCalls(card)
          if (calls !== expected) throw new Error(`${calls} calls after clearing ${how}`)
          await assertClosed(field, listbox, `clearing ${how}`)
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
    ...openingSpecs(),
    {
      name: "Combobox: the clear button leaves focus in the input, with the list closed",
      pageId: "ui",
      run: async (page) => {
        const field = page.locator("#guide-combobox-coin")
        const listbox = page.locator("#guide-combobox-coin-listbox")
        const clear = field.locator("xpath=..").getByRole("button", { name: "Clear selection" })
        await clear.click()
        // The button goes with the selection, so its leaving is the sign the click was handled.
        await clear.waitFor({ state: "detached" })
        const focusedClosed = await page.evaluate(() => document.activeElement?.id ?? "nothing")
        if (focusedClosed !== "guide-combobox-coin") {
          throw new Error(`clearing the closed field left focus on "${focusedClosed}"`)
        }
        await assertClosed(field, listbox, "clearing the closed field")

        // Pick with the keyboard so this spec stays independent of option-row clicks.
        await field.press("ArrowDown")
        await field.press("Enter")
        await field.and(page.locator(`[aria-expanded="false"]`)).waitFor()
        await field.click()
        await field.and(page.locator(`[aria-expanded="true"]`)).waitFor()
        await listbox.waitFor({ state: "visible" })
        await clear.click()
        await clear.waitFor({ state: "detached" })
        const focusedOpen = await page.evaluate(() => document.activeElement?.id ?? "nothing")
        if (focusedOpen !== "guide-combobox-coin") {
          throw new Error(`clearing the open field left focus on "${focusedOpen}"`)
        }
        await assertClosed(field, listbox, "clearing the open field")
      },
    },
    {
      name: "Combobox: clicking an option picks it and closes the list",
      pageId: "ui",
      run: async (page) => {
        const field = page.locator("#guide-combobox-coin")
        const listbox = page.locator("#guide-combobox-coin-listbox")
        await field.click()
        await listbox.waitFor({ state: "visible" })
        await listbox.getByRole("option", { name: "ETH", exact: true }).click()
        await page.evaluate(() =>
          new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        )
        const value = await field.inputValue()
        if (value !== "ETH") {
          throw new Error(`clicking ETH left input value "${value}", expected "ETH"`)
        }
        await assertClosed(field, listbox, "clicking ETH")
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
 * Waits two animation frames so a promise continuation and any render it triggers have settled.
 */
async function flushFrames(page: Page): Promise<void> {
  await page.evaluate(() =>
    new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  )
}

/**
 * Picking an item, clearing or typing while `onCreate` is pending cancels it so a late resolve or
 * reject cannot override the field, and a second create started after typing still applies.
 */
function lateCreateSpecs(): Spec[] {
  const category = (page: Page) => {
    const card = page.locator("#demo-Combobox")
    const field = card.locator("#guide-combobox-category")
    const list = card.locator("#guide-combobox-category-listbox")
    return {
      card,
      field,
      list,
      clear: field.locator("xpath=..").getByRole("button", { name: "Clear selection" }),
      fail: card.getByRole("checkbox", { name: "Make the next create fail" }),
      note: card.locator(`[data-e2e="controlled-value"]`, { hasText: /^category: / }),
    }
  }
  const waitSettle = async (
    list: Locator,
    note: Locator,
    fail: Locator,
    name: string,
    shouldFail: boolean,
  ) => {
    if (shouldFail) await fail.and(fail.page().locator(":not(:checked)")).waitFor()
    else await note.filter({ hasText: `created: ${name}` }).waitFor()
    await flushFrames(list.page())
    if (await list.locator('[role="option"][aria-busy="true"]').count() !== 0) {
      throw new Error(`Create for ${name} stayed busy after settling`)
    }
  }
  return [
    {
      name: "Combobox: picking an item during Create ignores a late success or failure",
      pageId: "ui",
      run: async (page) => {
        const { field, list, fail, note } = category(page)
        for (
          const { name, match, shouldFail } of [
            { name: "Gi", match: "Gifts", shouldFail: false },
            { name: "Ch", match: "Charity", shouldFail: true },
          ]
        ) {
          if (shouldFail) await fail.check()
          await field.fill(name)
          const finish = await holdTimer(page, 800)
          await list.locator('[role="option"]', { hasText: `Create “${name}”` }).click()
          await list.locator('[role="option"][aria-busy="true"]').waitFor()
          await list.locator('[role="option"]', { hasText: match }).click()
          await note.filter({ hasText: new RegExp(`^category: ${match}\\b`) }).waitFor()
          await finish()
          await waitSettle(list, note, fail, name, shouldFail)
          const expected = `${match} (Other)`
          if (await field.inputValue() !== expected || await field.getAttribute("aria-invalid")) {
            throw new Error(
              `Late Create for ${name} overrode picked "${expected}" with "${await field
                .inputValue()}"`,
            )
          }
          const text = (await note.textContent())?.trim() ?? ""
          if (!text.startsWith(`category: ${match}`)) {
            throw new Error(`Late Create for ${name} changed note to "${text}"`)
          }
        }
      },
    },
    {
      name: "Combobox: clearing during Create ignores a late success or failure",
      pageId: "ui",
      run: async (page) => {
        const { field, list, clear, fail, note } = category(page)
        for (
          const { name, shouldFail } of [
            { name: "Gym", shouldFail: false },
            { name: "Travel", shouldFail: true },
          ]
        ) {
          if (shouldFail) await fail.check()
          await field.fill(name)
          const finish = await holdTimer(page, 800)
          await field.press("Enter")
          await list.locator('[role="option"][aria-busy="true"]').waitFor()
          await clear.click()
          await clear.waitFor({ state: "detached" })
          await note.filter({ hasText: /^category: \(none\)/ }).waitFor()
          await finish()
          await waitSettle(list, note, fail, name, shouldFail)
          if (await field.inputValue() !== "" || await field.getAttribute("aria-invalid")) {
            throw new Error(
              `Late Create for ${name} overrode clear with "${await field.inputValue()}"`,
            )
          }
          const text = (await note.textContent())?.trim() ?? ""
          if (!text.startsWith("category: (none)")) {
            throw new Error(`Late Create for ${name} changed note to "${text}"`)
          }
        }
      },
    },
    {
      name:
        "Combobox: typing during Create ignores a late success or failure, and a second Create wins",
      pageId: "ui",
      run: async (page) => {
        const { field, list, fail, note } = category(page)
        const selected = (await note.textContent())?.trim() ?? ""
        for (
          const { name, typed, shouldFail } of [
            { name: "Pilates", typed: "Yoga", shouldFail: false },
            { name: "Boxing", typed: "Swimming", shouldFail: true },
          ]
        ) {
          if (shouldFail) {
            await field.press("Escape")
            await field.and(page.locator(`[aria-expanded="false"]`)).waitFor()
            await fail.check()
          }
          await field.fill(name)
          const finish = await holdTimer(page, 800)
          await field.press("Enter")
          await list.locator('[role="option"][aria-busy="true"]').waitFor()
          await field.fill(typed)
          await finish()
          await waitSettle(list, note, fail, name, shouldFail)
          if (await field.inputValue() !== typed || await field.getAttribute("aria-invalid")) {
            throw new Error(
              `Late Create for ${name} overrode typing "${typed}" with "${await field
                .inputValue()}"`,
            )
          }
          const text = (await note.textContent())?.trim() ?? ""
          if (!text.startsWith(selected)) {
            throw new Error(`Late Create for ${name} changed note to "${text}"`)
          }
        }

        // Queue two 800 ms timers so the first create resolves while the second is still pending.
        type Queued = typeof globalThis & { e2eTimerQueue?: Array<() => void> }
        await page.evaluate(() => {
          const queue: Array<() => void> = []
          const realSet = globalThis.setTimeout
          ;(globalThis as Queued).e2eTimerQueue = queue
          globalThis.setTimeout = ((handler: TimerHandler, ms?: number, ...rest: unknown[]) => {
            if (ms !== 800 || typeof handler !== "function") return realSet(handler, ms, ...rest)
            queue.push(() => handler(...rest))
            if (queue.length >= 2) globalThis.setTimeout = realSet
            return 0
          }) as typeof globalThis.setTimeout
        })
        await field.fill("Rowing")
        await field.press("Enter")
        await page.waitForFunction(() => ((globalThis as Queued).e2eTimerQueue?.length ?? 0) >= 1)
        await field.fill("Cycling")
        await field.press("Enter")
        await page.waitForFunction(() => ((globalThis as Queued).e2eTimerQueue?.length ?? 0) >= 2)
        await page.evaluate(() => (globalThis as Queued).e2eTimerQueue?.[0]())
        await note.filter({ hasText: "created: Rowing" }).waitFor()
        await flushFrames(page)
        if (await field.inputValue() !== "Cycling") {
          throw new Error(`First create replaced "Cycling" with "${await field.inputValue()}"`)
        }
        await page.evaluate(() => {
          const fire = (globalThis as Queued).e2eTimerQueue?.[1]
          delete (globalThis as Queued).e2eTimerQueue
          fire?.()
        })
        await note.filter({ hasText: /^category: Cycling, created: Cycling$/ }).waitFor()
      },
    },
  ]
}

/**
 * Focus alone never opens a Combobox's list (#1184): a form that focuses an invalid field after a
 * refused save must not cover the error with the list or empty the field. A click, typing or an
 * arrow key is the request that opens it. The coin field starts with "BTC" selected.
 */
function openingSpecs(): Spec[] {
  const coin = (page: Page) => page.locator("#guide-combobox-coin")
  const closedWithBtc = async (field: Locator, how: string) => {
    await field.and(field.page().locator(`[aria-expanded="false"]`)).waitFor()
    const focused = await field.evaluate((element) => element === document.activeElement)
    if (!focused) throw new Error(`${how} left focus off the field`)
    const value = await field.inputValue()
    if (value !== "BTC") throw new Error(`${how} left the field reading "${value}", not "BTC"`)
    // `waitFor` passes on the state before any render; two frames give a pending render its turn.
    await field.evaluate(() =>
      new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    )
    const expanded = await field.getAttribute("aria-expanded")
    if (expanded !== "false") throw new Error(`${how} opened the list (aria-expanded ${expanded})`)
  }
  return [
    {
      name: "Combobox: focus from code leaves the list closed and the selection in the field",
      pageId: "ui",
      run: async (page) => {
        const field = coin(page)
        await field.focus()
        await closedWithBtc(field, "focus from code")
        return await axeCleanIn(page, `div:has(> div > #guide-combobox-coin)`)
      },
    },
    {
      name: "Combobox: tabbing into the field leaves the list closed and the selection in it",
      pageId: "ui",
      run: async (page) => {
        const field = coin(page)
        await field.focus()
        await field.press("Shift+Tab")
        await page.keyboard.press("Tab")
        await closedWithBtc(field, "Tab into the field")
      },
    },
    {
      name: "Combobox: a click opens the list, and a second click opens it again after Escape",
      pageId: "ui",
      run: async (page) => {
        const field = coin(page)
        await field.click()
        await field.and(page.locator(`[aria-expanded="true"]`)).waitFor()
        await field.press("Escape")
        await field.and(page.locator(`[aria-expanded="false"]`)).waitFor()
        await field.click()
        await field.and(page.locator(`[aria-expanded="true"]`)).waitFor()
      },
    },
    {
      name: "Combobox: typing after focus from code opens the list, filtered",
      pageId: "ui",
      run: async (page) => {
        const field = coin(page)
        await field.focus()
        await field.press("E")
        await field.and(page.locator(`[aria-expanded="true"]`)).waitFor()
        const options = page.locator("#guide-combobox-coin-listbox [role=option]")
        await options.filter({ hasText: "BTC" }).waitFor({ state: "detached" })
        const shown = await options.allTextContents()
        if (shown.some((text) => !text.includes("E"))) {
          throw new Error(`"E" left options that do not match it: ${shown.join(", ")}`)
        }
      },
    },
    {
      name: "Combobox: ArrowDown after focus from code opens the list on its first option",
      pageId: "ui",
      run: async (page) => {
        const field = coin(page)
        await field.focus()
        await field.press("ArrowDown")
        await field.and(page.locator(`[aria-expanded="true"]`)).waitFor()
        const active = await field.getAttribute("aria-activedescendant")
        if (active !== "guide-combobox-coin-option-0") {
          throw new Error(`ArrowDown made "${active}" active, not the first option`)
        }
      },
    },
    {
      // Opening drops the draft query, widening the list back to every item. The highlight used to
      // be placed against the narrow list the query had left, so it landed on whichever row now
      // sat at that index: pick far down, search for something else, leave, come back.
      name: "Combobox: reopening highlights its selection, not a row the abandoned query chose",
      pageId: "ui",
      run: async (page) => {
        const field = coin(page)
        const options = page.locator("#guide-combobox-coin-listbox [role=option]")
        await field.click()
        const all = await options.count()
        const chosen = (await options.last().textContent())?.trim() ?? ""
        await options.last().click()
        await field.and(page.locator(`[aria-expanded="false"]`)).waitFor()
        if ((await field.inputValue()) !== chosen) throw new Error(`"${chosen}" was not chosen`)

        await field.click()
        await field.press("E")
        await field.and(page.locator(`[aria-expanded="true"]`)).waitFor()
        const narrow = await options.count()
        if (narrow === 0 || narrow >= all) throw new Error(`"E" left ${narrow} of ${all} rows`)
        // Tab lands on the clear button, a leave: the list closes and the query stays abandoned.
        await field.press("Tab")
        await field.and(page.locator(`[aria-expanded="false"]`)).waitFor()

        await field.click()
        await field.and(page.locator(`[aria-expanded="true"]`)).waitFor()
        const reopened = await options.count()
        if (reopened !== all) throw new Error(`reopening showed ${reopened} of ${all} rows`)
        const active = await field.getAttribute("aria-activedescendant")
        const text = active === null ? "" : (await page.locator(`#${active}`).textContent())?.trim()
        if (text !== chosen) throw new Error(`reopening highlighted "${text}", not "${chosen}"`)
      },
    },
  ]
}

/**
 * Fails immediately when a combobox still reports `aria-expanded` other than `"false"` or leaves
 * its listbox visible.
 */
async function assertClosed(field: Locator, listbox: Locator, how: string): Promise<void> {
  const problems: string[] = []
  const expanded = await field.getAttribute("aria-expanded")
  if (expanded !== "false") problems.push(`aria-expanded="${expanded}"`)
  if (await listbox.isVisible()) problems.push("listbox visible")
  if (problems.length > 0) throw new Error(`${how} left the list open (${problems.join(", ")})`)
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

/**
 * The keyboard never highlights or chooses an option the app marked disabled (#1913). The city
 * card's list, with no query, is Paris, Tokyo, São Paulo, New York, Berlin and the disabled Lisbon.
 */
function disabledOptionSpecs(): Spec[] {
  return [{
    name: "Combobox: the keys skip a disabled option, and Enter never chooses it",
    pageId: "ui",
    run: async (page) => {
      const field = page.locator("#guide-combobox-city")
      const note = page.locator(
        `div:has(> div > div > #guide-combobox-city) [data-e2e="controlled-value"]`,
      )
      const option = (index: number) => `guide-combobox-city-option-${index}`
      const lisbon = page.locator(`#${option(5)}`)
      const activeIs = (index: number) =>
        field.and(page.locator(`[aria-activedescendant="${option(index)}"]`)).waitFor()

      await field.click()
      await lisbon.and(page.locator(`[aria-disabled="true"]`)).filter({ hasText: "Lisbon" })
        .waitFor()
      await field.press("Home")
      await activeIs(0)
      for (let index = 1; index <= 4; index++) {
        await field.press("ArrowDown")
        await activeIs(index)
      }
      await field.press("ArrowDown")
      await activeIs(0)
      await field.press("ArrowUp")
      await activeIs(4)
      await field.press("End")
      await activeIs(4)

      await field.press("Escape")
      await field.pressSequentially("Lisbon")
      await note.filter({ hasText: /^nothing selected · query "Lisbon"$/ }).waitFor()
      await field.press("ArrowDown")
      const active = await field.getAttribute("aria-activedescendant")
      if (active !== null) {
        throw new Error(`ArrowDown highlighted "${active}" in a disabled-only list`)
      }
      await field.press("Enter")
      // Escape closes the list, so once it reads closed the Enter before it has rendered.
      await field.press("Escape")
      await field.and(page.locator(`[aria-expanded="false"]`)).waitFor()
      const chosen = (await note.textContent())?.trim()
      if (chosen !== "nothing selected") throw new Error(`after Enter the card reads "${chosen}"`)
      return await axeCleanIn(page, `div:has(> div > div > #guide-combobox-city)`)
    },
  }]
}

/**
 * Text typed before the bundle hydrates is read from the field on mount: it filters the list and
 * reaches `onQueryChange`, instead of being lost (#1953).
 */
function prehydrationTextSpecs(): Spec[] {
  const card = `div:has(> div > div > #guide-combobox-city)`
  return [true, false].map((focused) => ({
    name: `Combobox: text typed before hydration is kept and ${
      focused ? "filters the open list" : "stays as the query, with the list closed, once blurred"
    }`,
    pageId: "ui",
    run: async (page) => {
      const field = page.locator("#guide-combobox-city")
      const note = page.locator(`${card} [data-e2e="controlled-value"]`)
      let typed = false
      await beforeAndAfterHydration(page, async () => {
        if (typed) return
        typed = true
        await field.fill("Ber")
        if (!focused) await field.evaluate((input) => (input as HTMLInputElement).blur())
      })
      // Two frames: the mount effect and the render it causes have run, so what follows is read, not
      // waited for.
      await page.evaluate(() =>
        new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      )
      const read = (await note.textContent())?.trim()
      if (read !== `nothing selected · query "Ber"`) throw new Error(`the card reads "${read}"`)
      const value = await field.inputValue()
      if (value !== "Ber") throw new Error(`the field reads "${value}" after hydration`)
      const expanded = await field.getAttribute("aria-expanded")
      if (expanded !== String(focused)) throw new Error(`aria-expanded is ${expanded}`)
      if (focused) {
        const options = await page.locator(`[id^="guide-combobox-city-option-"]`).allTextContents()
        if (options.length !== 1 || !options[0].includes("Berlin")) {
          throw new Error(`the list shows ${JSON.stringify(options)}`)
        }
      }
    },
  }))
}

/**
 * Checks that the clear button and chevron sit inside the input's inline-end padding and border
 * zone without overlapping the text content box or each other. Returns the chevron's distance from
 * the input's inline-end outer edge.
 */
async function assertTrailingControls(
  field: Locator,
  clear: Locator,
  chevron: Locator,
  rtl: boolean,
  state: string,
): Promise<number> {
  const layout = await field.evaluate((input, { clearEl, chevronEl }) => {
    const style = getComputedStyle(input)
    return {
      input: input.getBoundingClientRect().toJSON(),
      clear: clearEl.getBoundingClientRect().toJSON(),
      chevron: chevronEl.getBoundingClientRect().toJSON(),
      paddingLeft: Number.parseFloat(style.paddingLeft),
      paddingRight: Number.parseFloat(style.paddingRight),
      borderLeft: Number.parseFloat(style.borderLeftWidth),
      borderRight: Number.parseFloat(style.borderRightWidth),
    }
  }, {
    clearEl: await clear.elementHandle() ?? (() => {
      throw new Error(`${state}: missing clear button`)
    })(),
    chevronEl: await chevron.elementHandle() ?? (() => {
      throw new Error(`${state}: missing chevron`)
    })(),
  })

  if (rtl) {
    const textEnd = layout.input.left + layout.borderLeft + layout.paddingLeft
    if (layout.clear.right > textEnd) {
      throw new Error(
        `${state}: clear button (${layout.clear.right}) enters RTL text box (end ${textEnd})`,
      )
    }
    if (layout.chevron.right > layout.clear.left) {
      throw new Error(
        `${state}: chevron (${layout.chevron.right}) overlaps clear (${layout.clear.left})`,
      )
    }
    if (layout.chevron.left < layout.input.left) {
      throw new Error(
        `${state}: chevron (${layout.chevron.left}) leaves input edge (${layout.input.left})`,
      )
    }
    return layout.chevron.left - layout.input.left
  }

  const textEnd = layout.input.right - layout.borderRight - layout.paddingRight
  if (layout.clear.left < textEnd) {
    throw new Error(
      `${state}: clear button (${layout.clear.left}) enters LTR text box (end ${textEnd})`,
    )
  }
  if (layout.clear.right > layout.chevron.left) {
    throw new Error(
      `${state}: clear button (${layout.clear.right}) overlaps chevron (${layout.chevron.left})`,
    )
  }
  if (layout.chevron.right > layout.input.right) {
    throw new Error(
      `${state}: chevron (${layout.chevron.right}) leaves input edge (${layout.input.right})`,
    )
  }
  return layout.input.right - layout.chevron.right
}

/**
 * Checks that the clear button meets touch-target sizes on mobile and desktop and keeps both
 * trailing controls clear of the text box and clickable through to the input in LTR and RTL.
 */
function clearTargetSpecs(): Spec[] {
  return [{
    name:
      "Combobox: clear button is 44 px on mobile and 36 px on desktop, clear of text in LTR and RTL",
    pageId: "ui",
    run: async (page) => {
      const checkDirection = async (rtl: boolean) => {
        const dir = rtl ? "RTL" : "LTR"
        if (rtl) {
          await page.goto(new URL("?dir=rtl#/ui", page.url()).href)
          await page.locator(`html[dir="rtl"][data-hydrated="true"]`).waitFor()
        }
        const field = page.locator("#guide-combobox-coin")
        const wrapper = field.locator("xpath=..")
        const clear = wrapper.getByRole("button")
        const chevron = wrapper.locator("svg[aria-hidden='true']").last()

        const assertChevronOpens = async (widthLabel: string) => {
          await field.and(page.locator(`[aria-expanded="false"]`)).waitFor()
          const chevronBox = await chevron.boundingBox()
          if (!chevronBox) throw new Error(`${dir} ${widthLabel}: chevron has no box`)
          await page.mouse.click(
            chevronBox.x + chevronBox.width / 2,
            chevronBox.y + chevronBox.height / 2,
          )
          await field.and(page.locator(`[aria-expanded="true"]`)).waitFor()
        }

        await page.setViewportSize({ width: 1440, height: 900 })
        await field.scrollIntoViewIfNeeded()
        const desktopBox = await clear.boundingBox()
        if (!desktopBox || desktopBox.width < 36 || desktopBox.height < 36) {
          throw new Error(`${dir} 1440 px: clear button is ${JSON.stringify(desktopBox)}`)
        }
        await assertTrailingControls(field, clear, chevron, rtl, `${dir} 1440 px selected`)
        await assertChevronOpens("1440 px")
        await field.press("Escape")
        await field.and(page.locator(`[aria-expanded="false"]`)).waitFor()

        for (const width of [390, 360]) {
          await page.setViewportSize({ width, height: 844 })
          await field.scrollIntoViewIfNeeded()
          const mobileBox = await clear.boundingBox()
          if (!mobileBox || mobileBox.width < 44 || mobileBox.height < 44) {
            throw new Error(`${dir} ${width} px: clear button is ${JSON.stringify(mobileBox)}`)
          }
          await assertTrailingControls(field, clear, chevron, rtl, `${dir} ${width} px selected`)
        }

        await page.setViewportSize({ width: 390, height: 844 })
        await field.scrollIntoViewIfNeeded()
        const filledOffset = await assertTrailingControls(
          field,
          clear,
          chevron,
          rtl,
          `${dir} 390 px filled`,
        )

        const longQuery = rtl
          ? "بيتكوين إيثيريوم سولانا كاردانو بولكادوت أفالانش تشينلينك"
          : "Bitcoin Ethereum Solana Cardano Polkadot Avalanche Chainlink"
        await field.fill(longQuery)
        await field.and(page.locator(`[aria-expanded="true"]`)).waitFor()
        await assertTrailingControls(field, clear, chevron, rtl, `${dir} 390 px long query`)

        await field.press("Escape")
        await assertChevronOpens("390 px")

        await clear.click()
        await clear.waitFor({ state: "detached" })
        const focused = await page.evaluate(() => document.activeElement?.id ?? "nothing")
        if (focused !== "guide-combobox-coin") {
          throw new Error(`${dir} 390 px: clear left focus on "${focused}"`)
        }
        await field.and(page.locator(`[aria-expanded="false"]`)).waitFor()

        const emptyOffset = await field.evaluate(
          (input, chevronEl) => {
            const inputRect = input.getBoundingClientRect()
            const chevronRect = chevronEl.getBoundingClientRect()
            return getComputedStyle(input).direction === "rtl"
              ? chevronRect.left - inputRect.left
              : inputRect.right - chevronRect.right
          },
          await chevron.elementHandle() ?? (() => {
            throw new Error(`${dir} 390 px: missing chevron after clear`)
          })(),
        )
        if (Math.abs(emptyOffset - filledOffset) > 0.5) {
          throw new Error(
            `${dir} 390 px: chevron moved from ${filledOffset} px to ${emptyOffset} px after clear`,
          )
        }
      }

      await checkDirection(false)
      await checkDirection(true)
      return await axeCleanIn(page, `div:has(> div > #guide-combobox-coin)`)
    },
  }]
}

/**
 * Checks that `Combobox` flips its listbox and empty-message panel upward near the bottom of a
 * 390×844 phone viewport (in LTR and RTL) and reopens downward once scrolled to a roomier spot.
 */
function flipUpSpecs(): Spec[] {
  return [{
    name:
      "Combobox at 390×844: flips upward near the bottom in LTR and RTL, reopens downward with room, and flips its empty message panel upward too",
    pageId: "ui",
    run: async (page) => {
      const checkDirection = async (rtl: boolean) => {
        const dir = rtl ? "RTL" : "LTR"
        if (rtl) {
          await page.goto(new URL("?dir=rtl#/ui", page.url()).href)
          await page.locator(`html[dir="rtl"][data-hydrated="true"]`).waitFor()
        }
        await page.setViewportSize({ width: 390, height: 844 })
        const field = page.locator("#guide-combobox-coin")
        const wrapper = field.locator("xpath=..")
        const list = page.locator("#guide-combobox-coin-listbox")
        const emptyMessage = page.locator("#guide-combobox-coin-status p")
          .filter({ hasText: "No coin matches “zzz”" })
        await page.evaluate(async () => {
          document.documentElement.style.scrollBehavior = "auto"
          await document.fonts.ready
        })

        const placeAt = async (up: boolean) => {
          await field.scrollIntoViewIfNeeded()
          return await wrapper.evaluate(async (el, up) => {
            const viewport = document.documentElement.clientHeight
            const rect = el.getBoundingClientRect()
            globalThis.scrollBy({
              top: up ? rect.bottom - viewport + 16 : rect.top - 120,
              behavior: "instant",
            })
            await new Promise((resolve) => requestAnimationFrame(resolve))
            const placed = el.getBoundingClientRect()
            return { top: placed.top, bottom: placed.bottom, viewport }
          }, up)
        }

        const assertPlaced = async (
          panel: Locator,
          up: boolean,
          label: string,
        ) => {
          await panel.waitFor()
          const result = await panel.evaluate((el, fieldEl) => {
            if (!fieldEl) throw new Error("missing field wrapper")
            const p = el.getBoundingClientRect()
            const t = fieldEl.getBoundingClientRect()
            return {
              hasAttr: el.hasAttribute("data-opens-up"),
              panelTop: p.top,
              panelBottom: p.bottom,
              panelHeight: p.height,
              triggerTop: t.top,
              triggerBottom: t.bottom,
              viewport: document.documentElement.clientHeight,
            }
          }, await wrapper.elementHandle())
          const needed = result.panelHeight + 8
          const below = result.viewport - result.triggerBottom
          const precondition = up ? below < needed && result.triggerTop >= needed : below >= needed
          const placed = up
            ? result.hasAttr && result.panelBottom <= result.triggerTop
            : !result.hasAttr && result.panelTop >= result.triggerBottom
          const onScreen = result.panelTop >= 0 && result.panelBottom <= result.viewport
          if (!precondition || !placed || !onScreen) {
            throw new Error(
              `${dir} ${label}: expected ${up ? "up" : "down"} on screen, got ${
                JSON.stringify(result)
              }`,
            )
          }
        }

        await placeAt(true)
        await field.click()
        await assertPlaced(list, true, "listbox near bottom")
        if (!rtl) await axeCleanIn(page, `div:has(> div > #guide-combobox-coin)`)

        // Narrow to zero matches near the bottom: the message panel flips upward too.
        await field.pressSequentially("zzz")
        await assertPlaced(emptyMessage, true, "empty message near bottom")

        await field.press("Escape")
        await emptyMessage.waitFor({ state: "detached" })
        await list.waitFor({ state: "hidden" })

        await placeAt(false)
        await field.click()
        await assertPlaced(list, false, "listbox with room below")
        await field.press("Escape")
        await list.waitFor({ state: "hidden" })
      }

      await checkDirection(false)
      await checkDirection(true)
    },
  }]
}

export const specs: readonly Spec[] = [
  ...[390, 1440].flatMap((width) =>
    ["ltr", "rtl"].map((dir): Spec => ({
      name:
        `Combobox in a scrolling cell at ${width}px ${dir} keeps results and messages reachable`,
      pageId: "ui",
      colorScheme: dir === "ltr" ? "light" : "dark",
      run: async (page) => {
        await page.setViewportSize({ width, height: 820 })
        const field = page.locator("#guide-combobox-fetch")
        const list = page.locator("#guide-combobox-fetch-listbox")
        const height = await field.evaluate(async (input, { dir, width }) => {
          await document.fonts.ready
          const root = input.parentElement!.parentElement!
          const table = document.createElement("table")
          table.dir = dir
          table.style.cssText = "position:fixed;left:32px;width:290px;table-layout:fixed;z-index:99"
          table.style.top = width === 390 ? "350px" : "760px"
          root.before(table)
          const cell = table.insertRow().insertCell()
          cell.style.overflow = "auto"
          cell.append(root)
          return cell.offsetHeight
        }, { dir, width })
        const checkPanel = async (panel: Locator, above = width === 1440) => {
          const layout = await panel.evaluate((node) => {
            const cell = node.closest("td")!
            const input = cell.querySelector("input")!
            const anchor = input.getBoundingClientRect()
            const box = node.getBoundingClientRect()
            return {
              height: cell.offsetHeight,
              layered: node.matches(":popover-open"),
              focused: input.matches(":focus"),
              aligned: Math.abs(anchor.left - box.left) < 1 &&
                Math.abs(anchor.right - box.right) < 1,
              above: box.bottom <= anchor.top && box.top >= 0,
              below: box.top >= anchor.bottom && box.bottom <= innerHeight,
            }
          })
          if (
            layout.height !== height || !layout.layered || !layout.focused || !layout.aligned ||
            !(above ? layout.above : layout.below)
          ) throw new Error(`Unreachable cell popup: ${JSON.stringify(layout)}`)
          await expectNotCovered(panel)
        }
        await field.press("ArrowDown")
        await checkPanel(list)
        await axeCleanIn(page, "#guide-combobox-fetch-listbox")
        await field.press("Escape")
        await field.and(page.locator(':focus[aria-expanded="false"]')).waitFor()
        const finish = await holdTimer(page, 900)
        await page.keyboard.type("Z")
        const status = page.locator("#demo-Combobox td [role=status]")
        await checkPanel(status.getByText("Searching tickers…"))
        await finish()
        await checkPanel(status.getByText("No matches"))
        await field.fill("E")
        await list.getByRole("option", { name: "ETH" }).waitFor()
        await checkPanel(list)
        await field.press("ArrowDown")
        const active = await field.getAttribute("aria-activedescendant")
        if (active !== await list.getByRole("option", { name: "EUR" }).getAttribute("id")) {
          throw new Error("ArrowDown did not highlight EUR")
        }
        await field.press("Enter")
        if (
          await field.inputValue() !== "EUR" || !await field.evaluate((e) => e.matches(":focus"))
        ) {
          throw new Error("Enter did not select EUR and keep input focus")
        }
        await field.press("ArrowDown")
        await field.evaluate(async (input) => {
          const cell = input.closest("td")!
          cell.appendChild(document.createElement("div")).style.width = "500px"
          cell.scrollLeft = getComputedStyle(cell).direction === "rtl" ? -20 : 20
          if (!cell.scrollLeft) throw new Error("The cell did not scroll")
          await new Promise(requestAnimationFrame)
          await new Promise(requestAnimationFrame)
        })
        if (
          await list.evaluate((node) =>
            !node.hasAttribute("hidden") || node.hasAttribute("popover") || node.style.cssText
          )
        ) {
          throw new Error("Scrolling left a detached panel or its positioning behind")
        }
        await page.setViewportSize({ width, height: 340 })
        const coin = page.locator("#guide-combobox-coin")
        await coin.evaluate((input) => {
          const table = document.querySelector("#guide-combobox-fetch")!.closest("table")!
          table.style.top = "180px"
          table.querySelector("td")!.replaceChildren(input.parentElement!.parentElement!)
        })
        await coin.press("ArrowDown")
        const popup = page.locator("#guide-combobox-coin-listbox")
        for (let i = 0; i < 4; i++) await coin.press("ArrowDown")
        await checkPanel(popup, true)
        // The panel's rounded corner clips the last option's outermost pixels.
        const last = popup.getByRole("option", { name: "SOL" })
        if (
          !await last.evaluate((option) => {
            const box = option.getBoundingClientRect()
            return option.closest("ul")!.scrollTop > 0 &&
              option.contains(
                document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
              )
          })
        ) throw new Error("ArrowDown did not scroll SOL into reach")
        await page.setViewportSize({ width, height: 245 })
        await page.evaluate(async () => {
          await new Promise(requestAnimationFrame)
          await new Promise(requestAnimationFrame)
        })
        if (await popup.isVisible()) throw new Error("Resize left a detached popup")
        await coin.press("ArrowDown")
        await coin.fill("no match")
        await coin.fill("no match ".repeat(30))
        const message = status.getByText(/No coin matches/)
        await checkPanel(message, true)
        await coin.press("Tab")
        if (!await page.locator("#guide-combobox-coin-status p:focus").count()) {
          throw new Error("Tab did not reach the overflowing message")
        }
        await axeCleanIn(page, "#guide-combobox-coin-status p")
        const ring = await message.evaluate((node) => {
          const { outlineWidth, outlineOffset } = getComputedStyle(node)
          return [outlineWidth, outlineOffset].join(" ")
        })
        if (ring !== "2px -4px") throw new Error(`Message focus outline: ${ring}`)
        await page.keyboard.press("Shift+Tab")
        await checkPanel(message, true)
        await coin.press("Tab")
        await page.keyboard.press("PageDown")
        await page.waitForFunction(() =>
          document.querySelector("#guide-combobox-coin-status p:focus")!.scrollTop > 0
        )
        await page.keyboard.press("Escape")
        await coin.and(page.locator(':focus[aria-expanded="false"]')).waitFor()
        await coin.fill("")
        if (
          await popup.evaluate((node) => {
            if (!node.matches(":popover-open")) throw new Error("The popup did not reopen")
            node.closest("tr")!.remove()
            return node.matches(":popover-open") || node.getClientRects().length
          })
        ) throw new Error("Removing the row left its popup open")
      },
    }))
  ),
  ...comboboxAndFormGapSpecs(),
  ...disabledOptionSpecs(),
  ...prehydrationTextSpecs(),
  ...clearTargetSpecs(),
  ...flipUpSpecs(),
  {
    name: "Combobox: the clear button reached by Tab shows the house focus ring, not an outline",
    pageId: "ui",
    colorScheme: "dark",
    run: async (page) => {
      const field = page.locator("#guide-combobox-coin")
      const clear = field.locator("xpath=..").getByRole("button", { name: "Clear selection" })
      await field.click()
      await field.press("Tab")
      await clear.and(page.locator(":focus-visible")).waitFor()
      const look = await clear.evaluate((element) => {
        const style = getComputedStyle(element)
        return { ring: style.boxShadow, outline: style.outlineStyle }
      })
      if (look.ring === "none") throw new Error(`the focused clear button shows no ring`)
      if (look.outline !== "none") {
        throw new Error(`the clear button shows a ${look.outline} outline`)
      }
      return look.ring
    },
  },
  {
    name: "Combobox: Shift+Home and Shift+End select text instead of moving the highlight (#2457)",
    pageId: "ui",
    run: async (page) => {
      const field = page.locator("#guide-combobox-coin")
      await field.click()
      await field.fill("E")
      await field.and(page.locator(`[aria-expanded="true"]`)).waitFor()
      const options = page.locator("#guide-combobox-coin-listbox [role='option']")
      if (await options.count() < 2) throw new Error("expected at least two coin matches for E")

      await field.press("ArrowDown")
      const afterDown = await field.getAttribute("aria-activedescendant")
      await field.evaluate((el: HTMLInputElement) => el.setSelectionRange(1, 1))
      await field.press("Shift+Home")
      const home = await field.evaluate((el: HTMLInputElement) => ({
        start: el.selectionStart,
        end: el.selectionEnd,
        active: el.getAttribute("aria-activedescendant"),
      }))
      if (home.start !== 0 || home.end !== 1 || home.active !== afterDown) {
        throw new Error(`Shift+Home failed: ${JSON.stringify({ home, afterDown })}`)
      }

      await field.press("ArrowUp")
      const afterUp = await field.getAttribute("aria-activedescendant")
      await field.evaluate((el: HTMLInputElement) => el.setSelectionRange(0, 0))
      await field.press("Shift+End")
      const end = await field.evaluate((el: HTMLInputElement) => ({
        start: el.selectionStart,
        end: el.selectionEnd,
        active: el.getAttribute("aria-activedescendant"),
      }))
      if (end.start !== 0 || end.end !== 1 || end.active !== afterUp) {
        throw new Error(`Shift+End failed: ${JSON.stringify({ end, afterUp })}`)
      }
      await field.press("Escape")
    },
  },
]
