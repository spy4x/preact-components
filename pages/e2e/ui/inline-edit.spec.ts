import type { Locator, Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { holdTimer } from "./shared.ts"

/** How long the card's first demo takes to save, in milliseconds. */
const SAVE_MS = 400

/**
 * One of the `InlineEdit` card's two demos: `ok`, whose save takes {@link SAVE_MS} and then
 * changes the card's echo, or `fail`, whose save always rejects.
 */
function inlineEdit(page: Page, which: "ok" | "fail") {
  const card = page.locator("#demo-InlineEdit")
  const root = card.locator(`[data-e2e="inline-edit-${which}"]`)
  const field = root.locator("input")
  const button = root.getByRole("button")
  /** Waits for the focus to be on one element. */
  const focused = (target: Locator) => target.and(page.locator(":focus")).waitFor()
  return {
    card,
    field,
    button,
    focused,
    echo: card.locator(`[data-e2e="inline-edit-saved"]`),
    opened: card.locator(`[data-e2e="inline-edit-opened"]`),
    failOpened: card.locator(`[data-e2e="inline-edit-fail-opened"]`),
    failValue: card.locator(`[data-e2e="inline-edit-fail-value"]`),
    failExternal: card.locator(`[data-e2e="inline-edit-fail-external"]`),
    external: card.locator(`[data-e2e="inline-edit-external"]`),
    pad: card.locator(`[data-e2e="inline-edit-pad"]`),
    /** Presses Enter on the value's button and waits for the field to open with the focus. */
    open: async () => {
      await button.press("Enter")
      await focused(field)
    },
    /**
     * Waits for the field to be closed, with the value's button showing `text` and holding the
     * focus: the component moves the focus in an effect after the render that closes the field.
     */
    closedOnButton: async (text: string) => {
      await field.waitFor({ state: "detached" })
      await focused(button.filter({ hasText: text }))
    },
  }
}

/** The trimmed text of `locator`, or `"(absent)"` when it is not mounted. */
async function echoText(locator: Locator): Promise<string> {
  return await locator.count() === 0 ? "(absent)" : (await locator.textContent() ?? "").trim()
}

type Counted = typeof globalThis & { e2eSaveTimers?: number }

/**
 * Counts how many `setTimeout` calls use `SAVE_MS`. A save starts its timer synchronously inside
 * the key press or blur that asks for it, so zero once the field closes proves no save started.
 */
async function countSaveTimers(page: Page): Promise<() => Promise<number>> {
  await page.evaluate((delay) => {
    const realSet = globalThis.setTimeout
    ;(globalThis as Counted).e2eSaveTimers = 0
    globalThis.setTimeout = ((handler: TimerHandler, ms?: number, ...rest: unknown[]) => {
      if (ms === delay) (globalThis as Counted).e2eSaveTimers! += 1
      return realSet(handler, ms, ...rest)
    }) as typeof globalThis.setTimeout
  }, SAVE_MS)
  return async () => await page.evaluate(() => (globalThis as Counted).e2eSaveTimers ?? -1)
}

/**
 * Changes the first demo's value from outside using a scripted click, so focus stays inside the
 * open input as it would on a live update, and waits until the demo re-renders with `expected`.
 */
async function changeExternally(edit: ReturnType<typeof inlineEdit>, expected: string) {
  await edit.external.evaluate((element) => (element as HTMLButtonElement).click())
  await edit.echo.getByText(`saved: ${expected}, saves: 0`, { exact: true }).waitFor()
}

/**
 * `InlineEdit`'s keyboard and focus contract, driven with real key presses on the card's two demos,
 * each spec on a fresh page. Enter on the value's button opens the field with the whole value
 * selected; Escape closes it with the old value back and focus on the button; Enter saves, shows
 * the busy state while the save runs, then closes with the new value and focus on the button; an
 * empty text closes without saving; Tab away saves without pulling focus back; a save that
 * rejects keeps the field open with the typed text and an alert; and comparisons and the second
 * `onSave` argument use the value the field was opened with. A string render sees none of this:
 * every step is an effect, a key press or a focus move.
 */
export const specs: readonly Spec[] = [
  {
    name: "InlineEdit: Enter on its value opens the field focused with the whole value selected",
    pageId: "ui",
    run: async (page) => {
      const edit = inlineEdit(page, "ok")
      const before = (await edit.button.textContent() ?? "").trim()
      await edit.open()
      const opened = await edit.field.evaluate((element) => {
        const field = element as HTMLInputElement
        return {
          text: field.value,
          allSelected: field.value.length > 0 && field.selectionStart === 0 &&
            field.selectionEnd === field.value.length,
        }
      })
      if (opened.text !== before || !opened.allSelected) {
        throw new Error(`"${before}" → "${opened.text}", all selected ${opened.allSelected}`)
      }
    },
  },
  {
    name: "InlineEdit: Escape cancels: the old value is back and focus returns to its button",
    pageId: "ui",
    run: async (page) => {
      const edit = inlineEdit(page, "ok")
      const before = (await edit.button.textContent() ?? "").trim()
      const echo = await echoText(edit.echo)
      await edit.open()
      await page.keyboard.insertText("Shopping")
      const typed = await edit.field.inputValue()
      if (typed !== "Shopping") throw new Error(`the field reads "${typed}" after typing`)
      await page.keyboard.press("Escape")
      await edit.closedOnButton(before)
      const after = await echoText(edit.echo)
      if (after !== echo) throw new Error(`Escape saved: "${echo}" → "${after}"`)
    },
  },
  {
    name:
      "InlineEdit: Enter saves: busy while the save runs, then the new value and focus on its button",
    pageId: "ui",
    run: async (page) => {
      const edit = inlineEdit(page, "ok")
      await edit.open()
      await page.keyboard.insertText("Shopping")
      // The demo's save is held until the busy field is seen, so a slow machine cannot finish it
      // first.
      const save = await holdTimer(page, SAVE_MS)
      await page.keyboard.press("Enter")
      await edit.focused(
        edit.field.and(page.locator(`[aria-busy="true"][readonly]`)),
      )
      await save()
      await edit.closedOnButton("Shopping")
      await edit.echo.getByText("saved: Shopping, saves: 1", { exact: true }).waitFor()
    },
  },
  {
    name: "InlineEdit: Enter on a blank field closes it without saving",
    pageId: "ui",
    run: async (page) => {
      const edit = inlineEdit(page, "ok")
      const before = (await edit.button.textContent() ?? "").trim()
      const echo = await echoText(edit.echo)
      await edit.open()
      await edit.field.fill("   ")
      const timers = await countSaveTimers(page)
      await page.keyboard.press("Enter")
      await edit.closedOnButton(before)
      const count = await timers()
      const after = await echoText(edit.echo)
      if (count !== 0 || after !== echo) {
        throw new Error(`${count} save(s) started; echo "${echo}" → "${after}"`)
      }
    },
  },
  {
    name: "InlineEdit: Tab away saves it and leaves focus where Tab moved it",
    pageId: "ui",
    run: async (page) => {
      const edit = inlineEdit(page, "ok")
      await edit.open()
      await page.keyboard.insertText("Errands")
      await page.keyboard.press("Tab")
      await edit.field.waitFor({ state: "detached" })
      await edit.button.filter({ hasText: "Errands" }).waitFor()
      await edit.echo.getByText("saved: Errands, saves: 1", { exact: true }).waitFor()
      await edit.focused(edit.card.locator(`[data-e2e="inline-edit-remove"]`))
    },
  },
  {
    name: "InlineEdit: a rejected save keeps the field open with the typed text, focused, and an " +
      "alert; Escape then restores the old value and focuses its button",
    pageId: "ui",
    run: async (page) => {
      const edit = inlineEdit(page, "fail")
      const before = (await edit.button.textContent() ?? "").trim()
      await edit.open()
      await page.keyboard.insertText("Old things")
      await page.keyboard.press("Enter")
      await edit.card.locator(`[data-e2e="inline-edit-fail"] [role="alert"]`)
        .filter({ hasText: /\S/ }).waitFor()
      // Settled: no longer busy, editable again, and still focused.
      await edit.focused(edit.field.and(page.locator(`:not([aria-busy]):not([readonly])`)))
      const text = await edit.field.inputValue()
      if (text !== "Old things") throw new Error(`the field reads "${text}" after the rejection`)
      await page.keyboard.press("Escape")
      await edit.closedOnButton(before)
    },
  },
  {
    name:
      "InlineEdit: an external value change while open closes without saving on blur and shows the new value",
    pageId: "ui",
    run: async (page) => {
      const edit = inlineEdit(page, "ok")
      await edit.open()
      await changeExternally(edit, "Pantry")
      const timers = await countSaveTimers(page)
      await page.keyboard.press("Tab")
      await edit.field.waitFor({ state: "detached" })
      await edit.focused(edit.card.locator(`[data-e2e="inline-edit-remove"]`))
      const count = await timers()
      const shown = await echoText(edit.button)
      const after = await echoText(edit.echo)
      if (count !== 0 || shown !== "Pantry" || after !== "saved: Pantry, saves: 0") {
        throw new Error(`${count} save(s) started; button "${shown}"; echo "${after}"`)
      }
    },
  },
  {
    name:
      "InlineEdit: an external value change while open closes without saving on Enter and shows the new value",
    pageId: "ui",
    run: async (page) => {
      const edit = inlineEdit(page, "ok")
      await edit.open()
      await changeExternally(edit, "Pantry")
      const timers = await countSaveTimers(page)
      await page.keyboard.press("Enter")
      await edit.field.waitFor({ state: "detached" })
      await edit.focused(edit.button)
      const count = await timers()
      const shown = await echoText(edit.button)
      const after = await echoText(edit.echo)
      if (count !== 0 || shown !== "Pantry" || after !== "saved: Pantry, saves: 0") {
        throw new Error(`${count} save(s) started; button "${shown}"; echo "${after}"`)
      }
    },
  },
  {
    name:
      "InlineEdit: a typed change after an external update passes the opening value as the second argument",
    pageId: "ui",
    run: async (page) => {
      const edit = inlineEdit(page, "ok")
      await edit.open()
      await changeExternally(edit, "Pantry")
      await page.keyboard.insertText("Market")
      await page.keyboard.press("Enter")
      await edit.closedOnButton("Market")
      await edit.echo.getByText("saved: Market, saves: 1", { exact: true }).waitFor()
      const opened = await echoText(edit.opened)
      if (opened !== "opened as: Groceries") {
        throw new Error(`expected "opened as: Groceries", got "${opened}"`)
      }
    },
  },
  {
    name:
      "InlineEdit: typing the live value while the opening value differs still calls onSave with the opening value",
    pageId: "ui",
    run: async (page) => {
      const edit = inlineEdit(page, "ok")
      await edit.open()
      await changeExternally(edit, "Pantry")
      const timers = await countSaveTimers(page)
      await page.keyboard.insertText("Pantry")
      await page.keyboard.press("Enter")
      await edit.closedOnButton("Pantry")
      const count = await timers()
      if (count !== 1) {
        throw new Error(
          `expected 1 save when typing live value over a different opening value, got ${count}`,
        )
      }
      await edit.echo.getByText("saved: Pantry, saves: 1", { exact: true }).waitFor()
      const opened = await echoText(edit.opened)
      if (opened !== "opened as: Groceries") {
        throw new Error(`expected "opened as: Groceries", got "${opened}"`)
      }
    },
  },
  {
    name: "InlineEdit: a second edit after an external update starts from the value shown then",
    pageId: "ui",
    run: async (page) => {
      const edit = inlineEdit(page, "ok")
      await edit.open()
      await changeExternally(edit, "Pantry")
      await page.keyboard.press("Escape")
      await edit.closedOnButton("Pantry")
      await edit.open()
      const initial = await edit.field.inputValue()
      if (initial !== "Pantry") throw new Error(`second edit opened with "${initial}"`)
      const timers = await countSaveTimers(page)
      await page.keyboard.press("Tab")
      await edit.field.waitFor({ state: "detached" })
      await edit.focused(edit.card.locator(`[data-e2e="inline-edit-remove"]`))
      const count = await timers()
      const after = await echoText(edit.echo)
      if (count !== 0 || after !== "saved: Pantry, saves: 0") {
        throw new Error(`unchanged second edit started ${count} save(s); echo "${after}"`)
      }
      await edit.open()
      await page.keyboard.insertText("Groceries")
      await page.keyboard.press("Enter")
      await edit.closedOnButton("Groceries")
      await edit.echo.getByText("saved: Groceries, saves: 1", { exact: true }).waitFor()
      const opened = await echoText(edit.opened)
      if (opened !== "opened as: Pantry") {
        throw new Error(`expected "opened as: Pantry", got "${opened}"`)
      }
    },
  },
  {
    name: "InlineEdit: retrying after a rejected save keeps the first opening value",
    pageId: "ui",
    run: async (page) => {
      const edit = inlineEdit(page, "fail")
      await edit.open()
      await page.keyboard.insertText("Old things")
      await page.keyboard.press("Enter")
      await edit.card.locator(`[data-e2e="inline-edit-fail"] [role="alert"]`)
        .filter({ hasText: /\S/ }).waitFor()
      await edit.focused(edit.field.and(page.locator(`:not([aria-busy]):not([readonly])`)))
      const first = await echoText(edit.failOpened)
      if (first !== "opened as: Archive, attempts: 1") {
        throw new Error(`first attempt saw "${first}"`)
      }
      await edit.failExternal.evaluate((element) => (element as HTMLButtonElement).click())
      await edit.failValue.getByText("value: Moved", { exact: true }).waitFor()
      await edit.field.fill("Newer things")
      await page.keyboard.press("Enter")
      await edit.failOpened.filter({ hasText: "attempts: 2" }).waitFor()
      await edit.focused(edit.field.and(page.locator(`:not([aria-busy]):not([readonly])`)))
      const second = await echoText(edit.failOpened)
      const text = await edit.field.inputValue()
      if (second !== "opened as: Archive, attempts: 2" || text !== "Newer things") {
        throw new Error(`retry saw "${second}" with field "${text}"`)
      }
      await page.keyboard.press("Escape")
      await edit.closedOnButton("Moved")
    },
  },
  {
    name:
      "InlineEdit: opening a padded value, changing it from outside, and blurring untouched does not save",
    pageId: "ui",
    run: async (page) => {
      const edit = inlineEdit(page, "ok")
      await edit.pad.click()
      await edit.button.and(page.locator(`[aria-label="Edit  Groceries "]`)).waitFor()
      await edit.open()
      const initial = await edit.field.inputValue()
      if (initial !== " Groceries ") {
        throw new Error(`expected padded field value " Groceries ", got "${initial}"`)
      }
      await changeExternally(edit, "Pantry")
      const timers = await countSaveTimers(page)
      await page.keyboard.press("Tab")
      await edit.field.waitFor({ state: "detached" })
      await edit.focused(edit.card.locator(`[data-e2e="inline-edit-remove"]`))
      const count = await timers()
      const shown = await echoText(edit.button)
      const after = await echoText(edit.echo)
      if (count !== 0 || shown !== "Pantry" || after !== "saved: Pantry, saves: 0") {
        throw new Error(`${count} save(s) started; button "${shown}"; echo "${after}"`)
      }
    },
  },
]
