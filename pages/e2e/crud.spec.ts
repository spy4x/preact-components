/** Playwright specs for `crud/` components, on the guide's CRUD page. */
import type { Locator, Page } from "playwright-core"
import { settledScroll } from "../checks/harness.ts"
import { axeCleanIn } from "./axe-clean.ts"
import type { Spec } from "./runner.ts"
import { beforeAndAfterHydration, contrast, paintedRgb, showArabic } from "./ui/shared.ts"

/** The list's visually hidden live region that says what a search or a status change left. */
function resultRegion(card: Locator): Locator {
  return card.locator(`p.sr-only[role="status"][aria-live="polite"]`)
}

/** The body rows of the demo list's own table, not of the other tables on its card. */
function teamRows(card: Locator): Locator {
  return card.locator("table")
    .filter({ has: card.page().getByRole("columnheader", { name: "Members", exact: true }) })
    .locator("tbody tr")
}

/** The whole of the region's English text for `count` rows, so "3 results" never matches "13". */
function resultsText(count: number): RegExp {
  return new RegExp(`^${count} ${count === 1 ? "result" : "results"}$`)
}

/** Wait until an input shows `value`: Preact sets the property, so no attribute selector sees it. */
async function waitForValue(page: Page, input: Locator, value: string): Promise<void> {
  const element = await input.elementHandle()
  await page.waitForFunction(
    ({ element, value }) => (element as HTMLInputElement | null)?.value === value,
    { element, value },
    { timeout: 10_000 },
  )
}

export const specs: readonly Spec[] = [
  {
    name: "CrudList: text typed before hydration filters the rows without another keystroke",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-CrudList")
      const field = card.getByPlaceholder("Search")
      const rows = teamRows(card)
      let typed = false
      await beforeAndAfterHydration(page, async () => {
        if (typed) return
        typed = true
        await field.fill("Supp ")
        await field.evaluate((input: HTMLInputElement) => input.setSelectionRange(2, 2))
      })
      await rows.filter({ hasText: "Design" }).waitFor({ state: "detached" }).catch(() => {
        throw new Error("Design still appears after typing Supp before hydration")
      })
      if (await rows.count() !== 1 || !await rows.filter({ hasText: "Support" }).count()) {
        throw new Error("the early search should leave only Support")
      }
      if (await field.inputValue() !== "Supp ") throw new Error("the early draft changed")
      const keptCaret = await field.evaluate((input: HTMLInputElement) =>
        input === document.activeElement && input.selectionStart === 2 && input.selectionEnd === 2
      )
      if (!keptCaret) throw new Error("the early search lost focus or moved the caret")
      await resultRegion(card).filter({ hasText: resultsText(1) }).waitFor()
      return await axeCleanIn(page, "#demo-CrudList")
    },
  },
  {
    name: "CrudList: the Search button searches at once, without waiting for the typing pause",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-CrudList")
      const rows = card.locator("tbody tr")

      // A one-minute pause, so nothing but the button can have filtered the rows.
      await card.locator(`[data-e2e="patient-search"]`).click()
      await card.locator(`[data-e2e="patient-search"][aria-pressed="true"]`).waitFor()
      await rows.filter({ hasText: "Design" }).waitFor()

      // The demo names the button through `searchLabel`.
      await card.getByPlaceholder("Search").fill("Supp")
      await card.getByRole("button", { name: "Search teams", exact: true }).click()
      await rows.filter({ hasText: "Design" }).waitFor({ state: "detached" })
      await rows.filter({ hasText: "Support" }).waitFor()
    },
  },
  {
    name: "CrudEditor: a save the store refuses is shown in an alert, and the next save clears it",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-CrudEditor")
      const form = card.locator("form").first()
      const refuse = card.locator(`[data-e2e="refuse-saves"]`)
      const save = form.getByRole("button", { name: "Save" })
      const alert = form.getByRole("alert")

      await refuse.click()
      await refuse.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await form.getByLabel("Name", { exact: true }).fill("Night shift")
      await page.keyboard.press("Tab")
      await save.click()
      await alert.filter({ hasText: "The team was not saved: the server refused the row" })
        .waitFor()

      await refuse.click()
      await refuse.and(page.locator(`[aria-pressed="false"]`)).waitFor()
      await save.click()
      await alert.waitFor({ state: "detached" })
      await card.locator(`[data-e2e="model"]`)
        .filter({ hasText: `onCreated received: #100 "Night shift"` }).waitFor()
    },
  },
  {
    name:
      "CrudEditor: a create that answers after the editor left add mode does not call onCreated",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-CrudEditor")
      const form = card.locator("form").first()
      const name = form.getByLabel("Name", { exact: true })
      const model = card.locator(`[data-e2e="model"]`)
      const hold = card.locator(`[data-e2e="hold-create"]`)

      await hold.click()
      await hold.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await name.fill("Night shift")
      await page.keyboard.press("Tab")
      await form.getByRole("button", { name: "Save" }).click()
      await card.locator(`[data-e2e="edit-instead"]`).click()
      await waitForValue(page, name, "Design")

      // The create's answer arrives while team #1 is on screen.
      await hold.click()
      await model.filter({ hasText: `the create port logged: create #100 "Night shift"` })
        .waitFor()
      // Two frames: time for an `onCreated` call and the render it causes, had there been one.
      await page.evaluate(() =>
        new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      )
      const said = (await model.locator("p").first().textContent())?.trim()
      if (said !== "onCreated received: nothing created yet") {
        throw new Error(`the demo said ${said}`)
      }
      await waitForValue(page, name, "Design")

      // Repeat the save, this time returning to Add before the answer arrives.
      const edit = card.locator(`[data-e2e="edit-instead"]`)
      await edit.click()
      await waitForValue(page, name, "")
      await hold.click()
      await hold.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await name.fill("Weekend")
      await form.getByRole("button", { name: "Save" }).click()
      await form.and(page.locator(`[aria-busy="true"]`)).waitFor()
      await edit.click()
      await waitForValue(page, name, "Design")
      await edit.click()
      await waitForValue(page, name, "")
      await name.fill("Fresh draft")
      await hold.click()
      await model.filter({ hasText: `create #101 "Weekend"` }).waitFor()
      if ((await model.locator("p").first().textContent())?.trim() !== said) {
        throw new Error("the earlier create called onCreated on a fresh Add form")
      }
      if (await name.inputValue() !== "Fresh draft") throw new Error("lost the new Add draft")
      return await axeCleanIn(page, `#demo-CrudEditor [data-e2e="add-demo"]`)
    },
  },
  {
    name: "CrudEditor: a create that answers after the editor unmounts does not call onCreated",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-CrudEditor")
      const form = card.locator(`[data-e2e="add-demo"] form`)
      const name = form.getByLabel("Name", { exact: true })
      const model = card.locator(`[data-e2e="model"]`)
      const hold = card.locator(`[data-e2e="hold-create"]`)

      await hold.click()
      await hold.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await name.fill("Night shift")
      await page.keyboard.press("Tab")
      await form.getByRole("button", { name: "Save" }).click()
      await card.locator(`[data-e2e="unmount-editor"]`).click()
      await form.waitFor({ state: "detached" })

      await hold.click()
      await model.filter({ hasText: `the create port logged: create #100 "Night shift"` })
        .waitFor()
      await page.evaluate(() =>
        new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      )
      const said = (await model.locator("p").first().textContent())?.trim()
      if (said !== "onCreated received: nothing created yet") {
        throw new Error(`the demo said ${said}`)
      }
      return said
    },
  },
  {
    name:
      "CrudEditor: text typed while a create is in flight stays in the edit form and reaches onCreated",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-CrudEditor")
      const demo = card.locator(`[data-e2e="add-demo"]`)
      const form = demo.locator("form")
      const name = form.getByLabel("Name", { exact: true })
      const model = card.locator(`[data-e2e="model"]`)
      const hold = card.locator(`[data-e2e="hold-create"]`)
      const switchCreated = card.locator(`[data-e2e="switch-to-created"]`)

      await hold.click()
      await hold.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await switchCreated.click()
      await switchCreated.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await name.fill("Night shift")
      // Enter cannot submit until validation enables the form's default button.
      await form.getByRole("button", { name: "Save", disabled: false }).waitFor()
      await name.press("Enter")
      await form.and(page.locator(`[aria-busy="true"]`)).waitFor()
      await name.fill("Night shift v2")

      await hold.dispatchEvent("click")
      await model.filter({
        hasText: `onCreated received: #100 "Night shift" (draft: "Night shift v2")`,
      }).waitFor()
      await demo.getByRole("heading", { name: "Edit a team", level: 4 }).waitFor()
      await waitForValue(page, name, "Night shift v2")
      await page.evaluate(() =>
        new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      )
      await waitForValue(page, name, "Night shift v2")
    },
  },
  {
    name:
      "CrudEditor: ticking Archived before children load blocks Save when they arrive, and archiving the last child unblocks it",
    pageId: "crud",
    run: async (page) => {
      const demo = page.locator(`#demo-CrudEditor [data-e2e="archive-demo"]`)
      const save = demo.getByRole("button", { name: "Save the team" })
      const loadingChildren = demo.locator(`[data-e2e="children-loading"]`)
      const block = demo.getByRole("alert")

      await waitForValue(page, demo.getByLabel("Name", { exact: true }), "Design")
      await loadingChildren.click()
      await loadingChildren.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await demo.getByRole("checkbox").check()
      await save.and(page.locator(":enabled")).waitFor()

      await loadingChildren.click()
      await save.and(page.locator(":disabled")).waitFor()
      await block.filter({ hasText: "Archive these first, then you can archive this Team:" })
        .filter({ hasText: "Support" }).waitFor()

      await demo.locator(`[data-e2e="archive-child"]`).click()
      await save.and(page.locator(":enabled")).waitFor()
      await block.filter({ hasText: "Support" }).waitFor({ state: "detached" })
    },
  },
  {
    name:
      "AssociationEditor: moving from record A to record B closes A's dialog, and a late answer to A's delete or restore never changes B's form",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-AssociationEditor")
      const rows = card.locator(`[data-e2e="association-rows"]`)
      const hold = card.locator(`[data-e2e="hold-answers"]`)
      const other = card.locator(`[data-e2e="other-association"]`)
      const field = card.getByLabel("Supplier name")
      const remove = card.getByRole("button", { name: "Delete", exact: true })
      const restore = card.getByRole("button", { name: "Restore", exact: true })
      const deleteDialog = page.getByRole("alertdialog", { name: "Detach this supplier?" })
      const restoreDialog = page.getByRole("alertdialog", { name: "Attach this supplier again?" })

      // Start deleting row 102 (Print supplier), then move to row 101 (Paper supplier).
      await card.locator(`[data-e2e="edit-association"]`).click()
      await waitForValue(page, field, "Print supplier")
      await hold.click()
      await hold.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await remove.click()
      await deleteDialog.locator(`[data-e2e="confirm-dialog-confirm"]`).click()
      await deleteDialog.locator(`[aria-busy="true"]`).waitFor()

      await other.dispatchEvent("click")
      await deleteDialog.waitFor({ state: "detached" })
      await waitForValue(page, field, "Paper supplier")
      await hold.dispatchEvent("click")
      await rows.filter({ hasText: "2 of them removed" }).waitFor()
      await page.evaluate(() =>
        new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      )
      await remove.waitFor()
      if (await card.getByText(/^Detached /).count() !== 0) {
        throw new Error("row 102's late delete changed row 101's form")
      }

      // Remove row 101, switch back to the removed row 102, start restoring 102, then return to 101.
      await remove.click()
      await deleteDialog.locator(`[data-e2e="confirm-dialog-confirm"]`).click()
      await rows.filter({ hasText: "3 of them removed" }).waitFor()
      await restore.waitFor()

      await other.click()
      await waitForValue(page, field, "Print supplier")
      await hold.click()
      await hold.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await restore.click()
      await restoreDialog.locator(`[data-e2e="confirm-dialog-confirm"]`).click()
      await restoreDialog.locator(`[aria-busy="true"]`).waitFor()

      await other.dispatchEvent("click")
      await restoreDialog.waitFor({ state: "detached" })
      await waitForValue(page, field, "Paper supplier")
      await hold.dispatchEvent("click")
      await rows.filter({ hasText: "2 of them removed" }).waitFor()
      await page.evaluate(() =>
        new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      )
      await restore.waitFor()
    },
  },
  {
    name: "AssociationEditor demo: held rename keeps a deleted supplier detached after reopening",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-AssociationEditor")
      const field = card.getByLabel("Supplier name")
      const hold = card.locator('[data-e2e="hold-association-saves"]')
      const other = card.locator('[data-e2e="other-association"]')
      await card.locator('[data-e2e="edit-association"]').click()
      await hold.click()
      await field.fill("Print workshop")
      await card.getByRole("button", { name: "Save", exact: true }).click()
      await card.getByRole("button", { name: "Delete", exact: true }).click()
      await page.locator('[data-e2e="confirm-dialog-confirm"]').click()
      await page.getByRole("alertdialog").waitFor({ state: "hidden" })
      await hold.click()
      await other.click()
      await waitForValue(page, field, "Paper supplier")
      await other.click()
      await waitForValue(page, field, "Print workshop")
      if (!await card.getByRole("button", { name: "Restore", exact: true }).isVisible()) {
        throw new Error("Releasing the rename reattached the deleted supplier")
      }
      await axeCleanIn(page, "#demo-AssociationEditor form")
    },
  },
  {
    name: "AssociationEditor demo: held refusals stay visible until each supplier saves",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-AssociationEditor")
      const field = card.getByLabel("Supplier name")
      const save = card.getByRole("button", { name: "Save", exact: true })
      const hold = card.locator('[data-e2e="hold-association-saves"]')
      const other = card.locator('[data-e2e="other-association"]')
      const refuse = card.locator('[data-e2e="refuse-association-saves"]')
      const log = card.locator('[data-e2e="association-save-error"]')
      await card.locator('[data-e2e="edit-association"]').click()
      await hold.click()
      await field.fill("Print workshop")
      await save.click()
      await other.click()
      await field.fill("Paper workshop")
      await save.click()
      await other.click()
      await refuse.click()
      await hold.click()
      await log.filter({ hasText: '#101 "Paper workshop"' }).waitFor()
      if (!(await log.innerText()).includes('#102 "Print workshop"')) {
        throw new Error("The second refusal erased the first supplier's name")
      }
      await axeCleanIn(page, '#demo-AssociationEditor [data-e2e="association-save-error"]')
      await field.fill("Print workshop")
      await save.click()
      await card.getByRole("alert").filter({ hasText: "the server refused the change" }).waitFor()
      if (!(await log.innerText()).includes("Print workshop")) {
        throw new Error("A failed retry cleared the refused name")
      }
      await refuse.click()
      await save.click()
      await other.click()
      await waitForValue(page, field, "Paper supplier")
      const remaining = await log.innerText()
      if (remaining.includes("Print workshop") || !remaining.includes('#101 "Paper workshop"')) {
        throw new Error(`Expected only the paper supplier's refusal after retry, got ${remaining}`)
      }
    },
  },
  {
    name: "AssociationEditor: a held correction after refusal saves once and survives reopening",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-AssociationEditor")
      const form = card.locator("form").first()
      const field = form.getByLabel("Supplier name")
      const save = form.getByRole("button", { name: "Save" })
      const hold = card.locator('[data-e2e="hold-association-saves"]')
      const refuse = card.locator('[data-e2e="refuse-association-saves"]')
      const other = card.locator('[data-e2e="other-association"]')

      await card.locator('[data-e2e="edit-association"]').click()
      await waitForValue(page, field, "Print supplier")
      await refuse.click()
      await field.fill("Print works")
      await save.click()
      await form.getByRole("alert").filter({ hasText: "the server refused the change" }).waitFor()
      await refuse.click()
      await hold.click()
      await field.fill("Print and binding")
      await save.focus()
      await page.keyboard.press("Enter")
      await page.keyboard.press("Enter")
      if (await form.getAttribute("aria-busy") !== "true") {
        throw new Error("The held correction left the supplier form idle")
      }
      if (!await save.and(page.locator(':focus[aria-busy="true"][aria-disabled="true"]')).count()) {
        throw new Error("Save lost focus or did not announce the pending update")
      }
      const queued = await hold.getAttribute("data-pending")
      if (queued !== "1") throw new Error(`Expected one held correction, got ${queued}`)
      if (await form.getByRole("alert").count()) throw new Error("Retry kept the refusal visible")
      await axeCleanIn(page, "#demo-AssociationEditor form")

      await other.click()
      await waitForValue(page, field, "Paper supplier")
      await field.fill("Paper mill")
      await save.click()
      if (await hold.getAttribute("data-pending") !== "2") {
        throw new Error("The second supplier's save was not held alongside the first")
      }
      await other.click()
      await waitForValue(page, field, "Print supplier")
      if (await form.getAttribute("aria-busy") !== "true") {
        throw new Error("Holding another supplier's save cleared the first supplier's busy state")
      }
      await hold.click()
      await form.and(page.locator(":not([aria-busy])")).waitFor()
      await other.click()
      await waitForValue(page, field, "Paper mill")
      await other.click()
      // The editor clears the previous draft before loading the selected row.
      await page.waitForFunction(
        (input) => input instanceof HTMLInputElement && input.value && input.value !== "Paper mill",
        await field.elementHandle(),
      )
      const reopened = await field.inputValue()
      if (reopened !== "Print and binding") throw new Error(`Reopened supplier: ${reopened}`)
    },
  },
  {
    name: "AssociationEditor: switching suppliers clears a visible save refusal",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-AssociationEditor")
      const form = card.locator("form").first()
      const field = form.getByLabel("Supplier name")
      await card.locator('[data-e2e="edit-association"]').click()
      await waitForValue(page, field, "Print supplier")
      await card.locator('[data-e2e="refuse-association-saves"]').click()
      await form.getByRole("button", { name: "Save" }).click()
      await form.getByRole("alert").filter({ hasText: "the server refused the change" }).waitFor()
      await card.locator('[data-e2e="other-association"]').click()
      await waitForValue(page, field, "Paper supplier")
      if (await form.getByRole("alert").count()) {
        throw new Error("The second supplier shows the first supplier's refusal")
      }
    },
  },
  {
    name:
      "AssociationEditor: a save refused after switching rows reaches onSaveError, not the new row's form",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-AssociationEditor")
      const form = card.locator("form").first()
      const field = form.getByLabel("Supplier name")
      const hold = card.locator(`[data-e2e="hold-association-saves"]`)
      const refuse = card.locator(`[data-e2e="refuse-association-saves"]`)
      const log = card.locator(`[data-e2e="association-save-error"]`)

      await card.locator(`[data-e2e="edit-association"]`).click()
      await waitForValue(page, field, "Print supplier")
      await hold.click()
      await hold.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await refuse.click()
      await refuse.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await form.getByRole("button", { name: "Save" }).click()
      await card.locator(`[data-e2e="other-association"]`).click()
      await waitForValue(page, field, "Paper supplier")

      await hold.click()
      await log.filter({
        hasText: `onSaveError received: #102 "Print supplier" — the server refused the change`,
      }).waitFor()
      const alerts = await form.getByRole("alert").count()
      if (alerts !== 0) throw new Error(`row 101's form shows ${alerts} error alert(s)`)
      await waitForValue(page, field, "Paper supplier")
    },
  },
  {
    name:
      "CrudEditor: a create refused after the editor left add mode reaches onSaveError, not the form",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-CrudEditor")
      const form = card.locator("form").first()
      const name = form.getByLabel("Name", { exact: true })
      const model = card.locator(`[data-e2e="model"]`)
      const hold = card.locator(`[data-e2e="hold-create"]`)
      const refuse = card.locator(`[data-e2e="refuse-saves"]`)

      await hold.click()
      await hold.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await refuse.click()
      await refuse.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await name.fill("Night shift")
      await page.keyboard.press("Tab")
      await form.getByRole("button", { name: "Save" }).click()
      await card.locator(`[data-e2e="edit-instead"]`).click()
      await waitForValue(page, name, "Design")

      // The refusal arrives while team #1 is on screen.
      await hold.click()
      await model.filter({ hasText: `onSaveError received: "Night shift"` }).waitFor()
      // The port and the form's error are written in the same task, so the alert would be there now.
      const alerts = await form.getByRole("alert").count()
      if (alerts !== 0) throw new Error(`team #1's form shows ${alerts} error alert(s)`)
      await waitForValue(page, name, "Design")
      return (await model.locator("p").nth(1).textContent())?.trim()
    },
  },
  {
    name:
      "CrudEditor: a read-only viewer keeps Cancel, which leads back, and loses Save and archive",
    pageId: "crud",
    run: async (page) => {
      const demo = page.locator(`#demo-CrudEditor [data-e2e="archive-demo"]`)
      const save = demo.getByRole("button", { name: "Save the team", exact: true })
      const archive = demo.getByRole("checkbox")
      const cancel = demo.getByRole("link", { name: "Cancel" })

      await save.waitFor()
      await archive.waitFor()
      await demo.locator(`[data-e2e="read-only"]`).click()
      await save.waitFor({ state: "detached" })
      await archive.waitFor({ state: "detached" })

      await cancel.focus()
      await page.keyboard.press("Enter")
      await page.waitForURL((url) => url.hash === "#crud")
    },
  },
  {
    name:
      "AssociationEditor: Delete asks in a dialog worded by the app; the keyboard cancels it, then confirms the removal",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-AssociationEditor")
      const rows = card.locator(`[data-e2e="association-rows"]`)
      const remove = card.getByRole("button", { name: "Delete", exact: true })
      const dialog = page.getByRole("alertdialog", { name: "Detach this supplier?" })
      const focused = page.locator(":focus")

      await card.locator(`[data-e2e="edit-association"]`).click()
      await rows.filter({ hasText: "1 of them removed" }).waitFor()

      // Cancel: the dialog opens with its question, and leaving it removes nothing. The edit form
      // keeps its fieldset disabled until the row is loaded into it, and a disabled Delete ignores
      // `focus()`, so the Enter after it would land nowhere: wait for the loaded, enabled button.
      await remove.and(page.locator(":enabled")).waitFor()
      await remove.focus()
      await remove.and(focused).waitFor()
      await page.keyboard.press("Enter")
      await dialog.filter({ hasText: "It can be attached again later." }).waitFor()
      await dialog.locator(`[data-e2e="confirm-dialog-cancel"]`).and(focused)
        .and(page.getByRole("button", { name: "Keep it as it is", exact: true })).waitFor()
      await page.keyboard.press("Enter")
      await dialog.waitFor({ state: "detached" })
      await remove.and(focused).waitFor()
      await rows.filter({ hasText: "1 of them removed" }).waitFor()

      // Escape cancels too.
      await page.keyboard.press("Enter")
      await dialog.waitFor()
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
      await rows.filter({ hasText: "1 of them removed" }).waitFor()

      // Confirm: the row is removed, and the dialog goes.
      await remove.and(focused).waitFor()
      await page.keyboard.press("Enter")
      await dialog.waitFor()
      await page.keyboard.press("Tab")
      await dialog.locator(`[data-e2e="confirm-dialog-confirm"]`).and(focused).waitFor()
      await page.keyboard.press("Enter")
      await rows.filter({ hasText: "2 of them removed" }).waitFor()
      await dialog.waitFor({ state: "detached" })
    },
  },
  {
    name:
      "AssociationEditor: Restore on a removed association asks in a dialog worded by the app; cancelling keeps it removed, confirming brings it back",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-AssociationEditor")
      const rows = card.locator(`[data-e2e="association-rows"]`)
      const edit = card.locator(`[data-e2e="edit-association"]`)
      const restore = card.getByRole("button", { name: "Restore", exact: true })
      const dialog = page.getByRole("alertdialog", { name: "Attach this supplier again?" })

      // Remove the row being edited, then open its form again: the footer now offers Restore.
      await edit.click()
      await card.getByRole("button", { name: "Delete", exact: true }).click()
      await page.locator(`[data-e2e="confirm-dialog-confirm"]`).click()
      await rows.filter({ hasText: "2 of them removed" }).waitFor()
      await edit.click()
      await edit.and(page.locator(`[aria-pressed="false"]`)).waitFor()
      await edit.click()

      await restore.click()
      await dialog.filter({ hasText: "It comes back as it was." }).waitFor()
      await dialog.locator(`[data-e2e="confirm-dialog-cancel"]`).filter({
        hasText: "Keep it as it is",
      })
        .click()
      await dialog.waitFor({ state: "detached" })
      await rows.filter({ hasText: "2 of them removed" }).waitFor()

      await restore.click()
      await dialog.locator(`[data-e2e="confirm-dialog-confirm"]`).click()
      await rows.filter({ hasText: "1 of them removed" }).waitFor()
      await dialog.waitFor({ state: "detached" })
    },
  },
  {
    name:
      "AssociationEditor: Restore on a removed duplicate asks in a dialog with the default wording; cancelling keeps it removed, confirming brings it back",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-AssociationEditor")
      const rows = card.locator(`[data-e2e="association-rows"]`)
      const restore = card.getByRole("button", { name: "Restore", exact: true })
      const dialog = page.getByRole("alertdialog", { name: "Restore supplier association?" })

      await card.getByLabel("Supplier name").fill("Ink supplier")
      await page.keyboard.press("Tab")
      await rows.filter({ hasText: "1 of them removed" }).waitFor()

      await restore.click()
      await dialog
        .filter({ hasText: "This supplier association comes back as it was." })
        .waitFor()
      await dialog.locator(`[data-e2e="confirm-dialog-cancel"]`).filter({ hasText: "Cancel" })
        .click()
      await dialog.waitFor({ state: "detached" })
      await rows.filter({ hasText: "1 of them removed" }).waitFor()

      await restore.click()
      await dialog.locator(`[data-e2e="confirm-dialog-confirm"]`).click()
      await rows.filter({ hasText: "0 of them removed" }).waitFor()
      await dialog.waitFor({ state: "detached" })
    },
  },
  {
    name:
      "AssociationEditor: while the store has not answered, the dialog's confirm button is busy, a second press and Escape do nothing, and the store is asked once",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-AssociationEditor")
      const rows = card.locator(`[data-e2e="association-rows"]`)
      const calls = card.locator(`[data-e2e="association-calls"]`)
      const hold = card.locator(`[data-e2e="hold-answers"]`)
      const dialog = page.getByRole("alertdialog", { name: "Detach this supplier?" })
      const confirm = dialog.locator(`[data-e2e="confirm-dialog-confirm"]`)

      await card.locator(`[data-e2e="edit-association"]`).click()
      await hold.click()
      await hold.and(page.locator(`[aria-pressed="true"]`)).waitFor()

      await card.getByRole("button", { name: "Delete", exact: true }).click()
      await confirm.click()
      await confirm.and(page.locator(`[aria-busy="true"]`)).waitFor()
      await calls.filter({ hasText: "asked to delete 1 times" }).waitFor()

      // A second press, by key and by a click the page cannot refuse, and an attempt to leave.
      await page.keyboard.press("Enter")
      await confirm.dispatchEvent("click")
      await page.keyboard.press("Escape")
      await dialog.locator(`[data-e2e="confirm-dialog-cancel"]`).and(page.locator(":disabled"))
        .waitFor()
      await confirm.and(page.locator(`[aria-busy="true"]`)).waitFor()
      await rows.filter({ hasText: "1 of them removed" }).waitFor()

      // The store answers. The open dialog keeps the rest of the page out of reach of a real
      // click, so the hold is released by a dispatched one.
      await hold.dispatchEvent("click")
      await dialog.waitFor({ state: "detached" })
      await rows.filter({ hasText: "2 of them removed" }).waitFor()
      await calls.filter({ hasText: "asked to delete 1 times and to restore 0 times" }).waitFor()
    },
  },
  {
    name:
      "AssociationEditor demo: a held store answer arrives by itself, so the waiting dialog lets the visitor go",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-AssociationEditor")
      const hold = card.locator(`[data-e2e="hold-answers"]`)
      const dialog = page.getByRole("alertdialog", { name: "Detach this supplier?" })
      const confirm = dialog.locator(`[data-e2e="confirm-dialog-confirm"]`)

      await card.locator(`[data-e2e="edit-association"]`).click()
      await hold.click()
      await card.getByRole("button", { name: "Delete", exact: true }).click()
      await confirm.click()
      await confirm.and(page.locator(`[aria-busy="true"]`)).waitFor()

      // Nothing releases the hold: the dialog covers the switch, as it does for a visitor.
      await dialog.waitFor({ state: "detached", timeout: 20_000 })
      await card.locator(`[data-e2e="association-rows"]`).filter({ hasText: "2 of them removed" })
        .waitFor()
    },
  },
  {
    name:
      "CrudList: a search that matches nothing shows an empty state in place of the blank table, and the table comes back with the rows",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-CrudList")
      // The empty state is the status with a heading; the result region says the same title too.
      const empty = card.getByRole("status").filter({ hasText: "No team has that name" })
        .filter({ has: page.getByRole("heading") })

      await card.locator("table.min-w-full").waitFor()
      await card.getByPlaceholder("Search").fill("zzz")
      await card.getByRole("button", { name: "Search teams", exact: true }).click()
      await empty.filter({ hasText: "Search for part of a team's name." }).waitFor()
      await empty.getByRole("heading", { name: "No team has that name", level: 4 }).waitFor()
      await card.locator("table.min-w-full").waitFor({
        state: "detached",
      })

      await card.getByPlaceholder("Search").fill("Des")
      await card.getByRole("button", { name: "Search teams", exact: true }).click()
      await card.locator("tbody tr").filter({ hasText: "Design" }).waitFor()
      await empty.waitFor({ state: "detached" })
    },
  },
  {
    name:
      "CrudList: the result region says nothing on load, then how many rows a search or a search cleared from outside leaves",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-CrudList")
      const rows = teamRows(card)
      const region = resultRegion(card)

      await rows.filter({ hasText: "Platform" }).waitFor()
      await region.and(page.locator(":empty")).waitFor()

      await card.getByPlaceholder("Search").fill("Supp")
      await card.getByRole("button", { name: "Search teams", exact: true }).click()
      await rows.filter({ hasText: "Design" }).waitFor({ state: "detached" })
      await region.filter({ hasText: resultsText(await rows.count()) }).waitFor()

      await card.locator(`[data-e2e="clear-search"]`).click()
      await rows.filter({ hasText: "Design" }).waitFor()
      await region.filter({ hasText: resultsText(await rows.count()) }).waitFor()
      return await axeCleanIn(page, "#demo-CrudList")
    },
  },
  {
    name:
      "CrudList: a search that matches nothing puts the no-match title into the result region, which outlives the table's swap for the empty state",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-CrudList")
      const region = resultRegion(card)

      await card.locator("table.min-w-full").waitFor()
      const before = await region.elementHandle()
      await card.getByPlaceholder("Search").fill("zzz")
      await card.getByRole("button", { name: "Search teams", exact: true }).click()
      await region.filter({ hasText: /^No team has that name$/ }).waitFor()
      // The same element, not a new one: a region created together with its text says nothing.
      if (!await before?.evaluate((element) => element.isConnected)) {
        throw new Error(`the table's swap for the empty state replaced the result region`)
      }
    },
  },
  {
    name:
      "CrudList: switching Active and Archived puts the count of every matching row into the result region, not the rows of one page",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-CrudList")
      const rows = teamRows(card)
      const region = resultRegion(card)
      const status = card.getByLabel("Status")

      // Two rows a page, so the three active teams fill two pages.
      await card.locator(`[data-e2e="page-rows"]`).click()
      await card.getByRole("navigation", { name: "Pages of teams" }).waitFor()
      await region.and(page.locator(":empty")).waitFor()

      await status.selectOption("archived")
      await rows.filter({ hasText: "Research" }).waitFor()
      await region.filter({ hasText: resultsText(1) }).waitFor()

      await status.selectOption("active")
      await rows.filter({ hasText: "Design" }).waitFor()
      const onPage = await rows.count()
      if (onPage !== 2) throw new Error(`page 1 shows ${onPage} rows, not 2`)
      await region.filter({ hasText: resultsText(3) }).waitFor()
    },
  },
  {
    name:
      "CrudList: the search field has a name of its own, and shows a search that was changed from outside the list",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-CrudList")
      const rows = card.locator("tbody tr")
      const field = card.getByRole("textbox", { name: "Team name", exact: true })

      await field.fill("Supp")
      await card.getByRole("button", { name: "Search teams", exact: true }).click()
      await rows.filter({ hasText: "Design" }).waitFor({ state: "detached" })

      // The page clears the search, as Back does when the address owns it: the rows come back,
      // and the field no longer shows the old term (an empty field shows its placeholder).
      await card.locator(`[data-e2e="clear-search"]`).click()
      await rows.filter({ hasText: "Design" }).waitFor()
      await field.and(page.locator(":placeholder-shown")).waitFor()
    },
  },
  {
    name:
      "CrudList: a term typed right after a search, before the page paints again, stays in the field and is what the next search looks for",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-CrudList")
      const field = card.getByRole("textbox", { name: "Team name", exact: true })

      await card.locator("table.min-w-full").waitFor()
      await field.fill("zzz")
      // The search and the next keystroke land in one task, so no paint falls between them: the
      // search's render runs in a microtask, and the keystroke comes after it, as it does on a
      // busy machine where the next frame is late.
      const searched = await card.evaluate(async (root) => {
        const input = root.querySelector<HTMLInputElement>(`input[aria-label="Team name"]`)
        const button = root.querySelector<HTMLButtonElement>(`button[title="Search teams"]`)
        if (input === null || button === null) throw new Error(`the search box is not there`)
        button.click()
        for (let i = 0; i < 10; i++) await Promise.resolve()
        const rendered = root.querySelector("table.min-w-full") === null
        input.value = "Des"
        input.dispatchEvent(new Event("input", { bubbles: true }))
        return rendered
      })
      if (!searched) throw new Error(`the search for "zzz" had not rendered before the keystroke`)

      await card.getByRole("button", { name: "Search teams", exact: true }).click()
      await card.locator("tbody tr").filter({ hasText: "Design" }).waitFor()
      const now = await field.inputValue()
      if (now !== "Des") throw new Error(`the field shows "${now}", not the typed "Des"`)
    },
  },
  {
    name:
      "CrudList: a typing pause that ends after the search was cleared from outside does not bring the old term back",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-CrudList")
      const rows = card.locator("tbody tr")
      const field = card.getByRole("textbox", { name: "Team name", exact: true })

      await rows.filter({ hasText: "Design" }).waitFor()
      // The typing pause's timer is held back and fired by hand, right after the page clears the
      // search and before the page paints again: the moment a slow machine can reach by itself.
      await card.evaluate(async (root) => {
        const input = root.querySelector<HTMLInputElement>(`input[aria-label="Team name"]`)
        const button = root.querySelector<HTMLButtonElement>(`button[title="Search teams"]`)
        const clear = root.querySelector<HTMLButtonElement>(`[data-e2e="clear-search"]`)
        if (input === null || button === null || clear === null) {
          throw new Error(`the search box or the clear button is not there`)
        }
        const realSet = globalThis.setTimeout
        const realClear = globalThis.clearTimeout
        const held = new Map<number, () => void>()
        let next = -1
        globalThis.setTimeout = ((handler: TimerHandler, delay?: number, ...rest: unknown[]) => {
          if (delay !== 300 || typeof handler !== "function") {
            return realSet(handler, delay, ...rest)
          }
          const id = next--
          held.set(id, () => handler(...rest))
          return id
        }) as typeof globalThis.setTimeout
        globalThis.clearTimeout = ((id?: number) => {
          if (id !== undefined && held.delete(id)) return
          realClear(id)
        }) as typeof globalThis.clearTimeout
        try {
          input.value = "Supp"
          input.dispatchEvent(new Event("input", { bubbles: true }))
          const until = performance.now() + 5_000
          while (held.size === 0) {
            if (performance.now() > until) throw new Error(`the typing pause never started`)
            await new Promise((done) => realSet(done, 10))
          }
          button.click()
          for (let i = 0; i < 10; i++) await Promise.resolve()
          clear.click()
          for (let i = 0; i < 10; i++) await Promise.resolve()
          for (const fire of [...held.values()]) fire()
          held.clear()
        } finally {
          globalThis.setTimeout = realSet
          globalThis.clearTimeout = realClear
        }
      })

      await rows.filter({ hasText: "Design" }).waitFor()
      await field.and(page.locator(":placeholder-shown")).waitFor()
      await rows.filter({ hasText: "Platform" }).waitFor()
    },
  },
  {
    name:
      "CrudList: with a page size the rows are paged by Pagination, and a new status starts again at page 1",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-CrudList")
      const rows = card.locator("tbody tr")
      const pager = card.getByRole("navigation", { name: "Pages of teams" })
      const status = card.getByLabel("Status")

      // Without a page size every row is there and there is no pager.
      await rows.filter({ hasText: "Platform" }).waitFor()
      await pager.waitFor({ state: "detached" })

      await card.locator(`[data-e2e="page-rows"]`).click()
      await pager.waitFor()
      await rows.filter({ hasText: "Design" }).waitFor()
      await rows.filter({ hasText: "Support" }).waitFor()
      await rows.filter({ hasText: "Platform" }).waitFor({ state: "detached" })

      await pager.getByRole("button", { name: "Page 2", exact: true }).click()
      await rows.filter({ hasText: "Platform" }).waitFor()
      await rows.filter({ hasText: "Design" }).waitFor({ state: "detached" })
      await pager.locator(`[aria-current="page"]`).filter({ hasText: "2" }).waitFor()

      // One archived row fits on one page, so the pager goes; back on Active it is page 1 again.
      await status.selectOption("archived")
      await rows.filter({ hasText: "Research" }).waitFor()
      await pager.waitFor({ state: "detached" })
      await status.selectOption("active")
      await rows.filter({ hasText: "Design" }).waitFor()
      await rows.filter({ hasText: "Platform" }).waitFor({ state: "detached" })
      await pager.locator(`[aria-current="page"]`).filter({ hasText: "1" }).waitFor()
    },
  },
  {
    name:
      "CrudList, CrudEditor and AssociationEditor head themselves at the level the page asks for, with no second h1",
    pageId: "crud",
    run: async (page) => {
      for (
        const [card, title] of [
          ["#demo-CrudList", "Teams"],
          ["#demo-CrudEditor", "Add a team"],
          ["#demo-CrudEditor", "Edit a team"],
          ["#demo-AssociationEditor", "Add a supplier"],
        ]
      ) {
        await page.locator(card).getByRole("heading", { name: title, level: 4 }).waitFor()
      }
      const stray = await page.locator(
        "#demo-CrudList h1, #demo-CrudEditor h1, #demo-AssociationEditor h1",
      ).count()
      if (stray !== 0) throw new Error(`${stray} crud demo titles are still an <h1>`)
    },
  },
  {
    name:
      "AssociationEditor: a Delete the store refuses stays in its dialog as an alert that takes focus; the next try goes through and the footer then offers Restore",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-AssociationEditor")
      const rows = card.locator(`[data-e2e="association-rows"]`)
      const refuse = card.locator(`[data-e2e="refuse-endings"]`)
      const remove = card.getByRole("button", { name: "Delete", exact: true })
      const restore = card.getByRole("button", { name: "Restore", exact: true })
      const dialog = page.getByRole("alertdialog", { name: "Detach this supplier?" })
      const confirm = dialog.locator(`[data-e2e="confirm-dialog-confirm"]`)
      const focused = page.locator(":focus")

      await card.locator(`[data-e2e="edit-association"]`).click()
      await refuse.click()
      await refuse.and(page.locator(`[aria-pressed="true"]`)).waitFor()

      await remove.click()
      await confirm.click()
      const alert = dialog.getByRole("alert")
      await alert.and(focused).waitFor()
      if (await alert.textContent() !== "Couldn't delete: the server refused the change") {
        throw new Error("Delete did not show the store's refusal")
      }
      await dialog.filter({ hasText: "It can be attached again later." }).waitFor()
      await rows.filter({ hasText: "1 of them removed" }).waitFor()

      // The open dialog keeps the switch out of reach of a real click.
      await refuse.dispatchEvent("click")
      await refuse.and(page.locator(`[aria-pressed="false"]`)).waitFor()
      await confirm.click()
      await dialog.waitFor({ state: "detached" })
      await rows.filter({ hasText: "2 of them removed" }).waitFor()

      // The form shows the removal without being opened again, and focus is on the new action.
      await restore.and(focused).waitFor()
      await remove.waitFor({ state: "detached" })
      await card.getByText(/^Detached .+ ago$/).waitFor()
    },
  },
  {
    name:
      "AssociationEditor: the Delete and the Restore dialogs both name their cancel and corner " +
      "close actions in the app's words",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-AssociationEditor")
      const restore = card.getByRole("button", { name: "Restore", exact: true })

      await card.locator(`[data-e2e="edit-association"]`).click()
      for (
        const [action, title] of [
          ["Delete", "Detach this supplier?"],
          ["Restore", "Attach this supplier again?"],
        ]
      ) {
        if (action === "Restore") {
          // The Restore dialog belongs to a removed row: remove it first.
          await card.getByRole("button", { name: "Delete", exact: true }).click()
          await page.locator(`[data-e2e="confirm-dialog-confirm"]`).click()
          await restore.waitFor()
        }
        await card.getByRole("button", { name: action, exact: true }).click()
        const dialog = page.getByRole("alertdialog", { name: title })
        await dialog.getByRole("button", { name: "Keep it as it is", exact: true }).waitFor()
        await dialog.getByRole("button", { name: "Close the question", exact: true }).click()
        await dialog.waitFor({ state: "detached" })
      }
    },
  },
  {
    name:
      "AssociationEditor: a Restore the store refuses is shown in its dialog in the app's words",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-AssociationEditor")
      const rows = card.locator(`[data-e2e="association-rows"]`)
      const refuse = card.locator(`[data-e2e="refuse-endings"]`)
      const restore = card.getByRole("button", { name: "Restore", exact: true })
      const dialog = page.getByRole("alertdialog", { name: "Attach this supplier again?" })
      const focused = page.locator(":focus")

      await card.locator(`[data-e2e="edit-association"]`).click()
      await card.getByRole("button", { name: "Delete", exact: true }).click()
      await page.locator(`[data-e2e="confirm-dialog-confirm"]`).click()
      await restore.waitFor()
      await refuse.click()
      await refuse.and(page.locator(`[aria-pressed="true"]`)).waitFor()

      await restore.click()
      await dialog.locator(`[data-e2e="confirm-dialog-confirm"]`).click()
      await dialog.getByRole("alert")
        .filter({
          hasText: "The supplier was not attached again: the server refused the change",
        })
        .and(focused).waitFor()

      await dialog.locator(`[data-e2e="confirm-dialog-cancel"]`).click()
      await dialog.waitFor({ state: "detached" })
      await restore.and(focused).waitFor()
      await rows.filter({ hasText: "2 of them removed" }).waitFor()
    },
  },
  {
    name:
      "AssociationEditor: a refused Restore of a removed duplicate says so in the default words; once it goes through, focus moves to the field the duplicate is reported on",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-AssociationEditor")
      const rows = card.locator(`[data-e2e="association-rows"]`)
      const refuse = card.locator(`[data-e2e="refuse-endings"]`)
      const field = card.getByLabel("Supplier name")
      const restore = card.getByRole("button", { name: "Restore", exact: true })
      const dialog = page.getByRole("alertdialog", { name: "Restore supplier association?" })
      const confirm = dialog.locator(`[data-e2e="confirm-dialog-confirm"]`)
      const focused = page.locator(":focus")

      await field.fill("Ink supplier")
      await page.keyboard.press("Tab")
      await card.getByText(
        "Restore it to bring back the original instead of adding a copy.",
      ).waitFor()
      await refuse.click()
      await refuse.and(page.locator(`[aria-pressed="true"]`)).waitFor()

      await restore.click()
      await confirm.click()
      await dialog.getByRole("alert")
        .filter({ hasText: "Couldn't restore: the server refused the change" })
        .and(focused).waitFor()
      await rows.filter({ hasText: "1 of them removed" }).waitFor()

      await refuse.dispatchEvent("click")
      await refuse.and(page.locator(`[aria-pressed="false"]`)).waitFor()
      await confirm.click()
      await dialog.waitFor({ state: "detached" })
      await rows.filter({ hasText: "0 of them removed" }).waitFor()

      // The offer, and the button that had focus, are gone; the person is on the field to change.
      await restore.waitFor({ state: "detached" })
      await field.and(focused).waitFor()
    },
  },
  {
    name:
      "CrudList: an address that names a search and a page shows that page when opened, reloaded and reached with Back, and is left as it is; one search from the list adds one history entry",
    pageId: "crud",
    run: async (page) => {
      const live = page.locator(`[data-e2e="crud-list-url-live"]`)
      const rows = live.locator("tbody tr")
      const pager = live.getByRole("navigation", { name: "Pages of addressed teams" })
      const hydrated = page.locator(`html[data-hydrated="true"]`)
      const search = () => page.evaluate(() => location.search)

      // "a" leaves five teams, two a page: page 2 is Sales and Marketing.
      const showsPageTwo = async (step: string) => {
        await hydrated.waitFor()
        await rows.filter({ hasText: "Sales" }).waitFor()
        await rows.filter({ hasText: "Marketing" }).waitFor()
        await pager.locator(`[aria-current="page"]`).filter({ hasText: "2" }).waitFor()
        if (await field.inputValue() !== "a") throw new Error(`${step}: the field should show "a"`)
        const now = await search()
        if (now !== "?q=a&page=2") throw new Error(`${step}: the address became "${now}"`)
      }

      // Every step below is counted against the history as it was before the address was opened,
      // so a write the list makes by itself at any point shows up as an entry too many.
      const before = await page.evaluate(() => history.length)
      const entries = async (expected: number, step: string) => {
        const now = await page.evaluate(() => history.length)
        if (now !== before + expected) {
          throw new Error(`${step}: ${now - before} history entries, expected ${expected}`)
        }
      }
      const field = live.getByRole("textbox", { name: "Team name in the address" })

      const address = new URL(page.url())
      address.search = "?q=a&page=2"
      await page.goto(address.href)
      await showsPageTwo("opened")
      await page.reload()
      await showsPageTwo("reloaded")

      // Enter with the term as it is searches again: nothing changed, so the page stays. The
      // pager's own press is then the second entry, not the third.
      await field.press("Enter")
      await pager.getByRole("button", { name: "Page 3", exact: true }).click()
      await rows.filter({ hasText: "Legal" }).waitFor()
      await page.waitForFunction(() => location.search === "?q=a&page=3")
      await entries(2, "after Enter and a press on Page 3")

      // The list's own search goes back to page 1, as one step of the history.
      await field.fill("e")
      await live.getByRole("button", { name: "Search the addressed teams", exact: true }).click()
      await rows.filter({ hasText: "Design" }).waitFor()
      await pager.locator(`[aria-current="page"]`).filter({ hasText: "1" }).waitFor()
      await page.waitForFunction(() => location.search === "?q=e")
      await entries(3, "after one search")

      await page.goBack()
      await page.waitForFunction(() => location.search === "?q=a&page=3")
      await rows.filter({ hasText: "Legal" }).waitFor()
      await page.goBack()
      await showsPageTwo("after Back")
      // Forward is still there: nothing was written on the way back.
      await page.goForward()
      await page.goForward()
      await page.waitForFunction(() => location.search === "?q=e")
      await rows.filter({ hasText: "Design" }).waitFor()
      await entries(3, "after Back and Forward")
    },
  },
  {
    name: "CrudList: a row keeps its own table row when a search moves it up the table",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-CrudList")
      const rows = card.locator("tbody tr")

      // Support is the second row. Marked in the page, not through Preact, so only the same
      // element can still carry the mark once the search has taken the first row away.
      await rows.filter({ hasText: "Design" }).waitFor()
      await rows.filter({ hasText: "Support" })
        .evaluate((row) => row.setAttribute("data-kept", "yes"))
      await card.getByRole("textbox", { name: "Team name", exact: true }).fill("Supp")
      await card.getByRole("button", { name: "Search teams", exact: true }).click()
      await rows.filter({ hasText: "Design" }).waitFor({ state: "detached" })
      await card.locator(`tbody tr[data-kept="yes"]`).filter({ hasText: "Support" }).waitFor()
    },
  },
  {
    name: "AssociationEditor: a second refusal in a row is a new alert that takes focus again",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-AssociationEditor")
      const calls = card.locator(`[data-e2e="association-calls"]`)
      const refuse = card.locator(`[data-e2e="refuse-endings"]`)
      const dialog = page.getByRole("alertdialog", { name: "Detach this supplier?" })
      const confirm = dialog.locator(`[data-e2e="confirm-dialog-confirm"]`)
      const refusal = dialog.getByRole("alert")
        .filter({ hasText: "Couldn't delete: the server refused the change" })
        .and(page.locator(":focus"))

      await card.locator(`[data-e2e="edit-association"]`).click()
      await refuse.click()
      await refuse.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await card.getByRole("button", { name: "Delete", exact: true }).click()
      await confirm.click()
      await refusal.waitFor()
      await calls.filter({ hasText: "asked to delete 1 times" }).waitFor()

      // The click moves focus to the button; the same words again have to take it back.
      await confirm.click()
      await calls.filter({ hasText: "asked to delete 2 times" }).waitFor()
      await refusal.waitFor()
    },
  },
  ...(["Delete", "Restore", "Restore duplicate"] as const).map((operation): Spec => ({
    name:
      `AssociationEditor: a store that throws on ${operation} shows only the failure label and allows recovery`,
    pageId: "crud",
    expectedConsoleError: (message) =>
      message.args().length === 2 &&
      (operation === "Delete"
        ? /^Delete failed Error: the connection dropped(?:\n\s+at |$)/.test(message.text())
        : message.text() === "Restore failed the connection dropped"),
    run: async (page) => {
      const card = page.locator("#demo-AssociationEditor")
      const rows = card.locator(`[data-e2e="association-rows"]`)
      const throwing = card.locator(`[data-e2e="throw-endings"]`)
      const dialog = page.getByRole("alertdialog")
      const confirm = dialog.locator(`[data-e2e="confirm-dialog-confirm"]`)
      const remove = card.getByRole("button", { name: "Delete", exact: true })
      const action = operation === "Delete"
        ? remove
        : card.getByRole("button", { name: "Restore", exact: true })

      if (operation === "Restore duplicate") {
        await card.getByLabel("Supplier name").fill("Ink supplier")
        await page.keyboard.press("Tab")
      } else {
        await card.locator(`[data-e2e="edit-association"]`).click()
        if (operation === "Restore") {
          await remove.click()
          await confirm.click()
          await action.waitFor()
        }
      }
      await throwing.click()
      await throwing.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await action.click()
      await confirm.click()
      const alert = dialog.getByRole("alert")
      await alert.and(page.locator(":focus")).waitFor()
      const label = {
        Delete: "Couldn't delete",
        Restore: "The supplier was not attached again",
        "Restore duplicate": "Couldn't restore",
      }[operation]
      const message = await alert.textContent()
      if (message !== label) throw new Error(`Expected "${label}", got "${message}"`)
      const calls = card.locator(`[data-e2e="association-calls"]`)
      await calls.filter({
        hasText: operation === "Delete" ? "asked to delete 1 times" : "to restore 1 times",
      }).waitFor()
      if (!await confirm.isEnabled()) throw new Error("Retry is disabled")
      const cancel = dialog.locator(`[data-e2e="confirm-dialog-cancel"]`)
      if (!await cancel.isEnabled()) throw new Error("Cancel is disabled")
      await axeCleanIn(page, `[role="alertdialog"]`)
      await rows.filter({
        hasText: operation === "Restore" ? "2 of them removed" : "1 of them removed",
      }).waitFor()
      if (operation === "Delete") {
        await throwing.dispatchEvent("click")
        await throwing.and(page.locator(`[aria-pressed="false"]`)).waitFor()
        await confirm.click()
        await rows.filter({ hasText: "2 of them removed" }).waitFor()
      } else {
        await cancel.click()
        await action.and(page.locator(":focus")).waitFor()
      }
      await dialog.waitFor({ state: "detached" })
    },
  })),
  {
    name:
      "CrudEditor: the sentence above what blocks an archive is the app's own when it gives one, " +
      "and heads the block one level under the editor's title",
    pageId: "crud",
    run: async (page) => {
      const demo = page.locator(`#demo-CrudEditor [data-e2e="archive-demo"]`)
      const block = demo.getByRole("alert")

      await demo.getByRole("checkbox").check()
      // The demo heads the editor at level 4.
      await block.getByRole("heading", {
        name: "Archive these first, then you can archive this Team:",
        level: 5,
      }).waitFor()

      await demo.locator(`[data-e2e="word-block"]`).click()
      await block.filter({ hasText: "Move these out of the team first:" }).waitFor()
      await block.filter({ hasText: "Archive these first" }).waitFor({ state: "detached" })
    },
  },
  {
    name: "CrudEditor: an edit of a row the store does not hold says so in the words the app gives",
    pageId: "crud",
    run: async (page) => {
      const demo = page.locator(`#demo-CrudEditor [data-e2e="archive-demo"]`)

      await demo.getByRole("button", { name: "Save the team" }).waitFor()
      await demo.locator(`[data-e2e="missing-row"]`).click()
      await demo.getByText("That team is no longer here", { exact: true }).waitFor()
      await demo.getByText("Team not found").waitFor({ state: "detached" })
    },
  },
  {
    name:
      "CrudEditor: a new editId on the same mounted editor loads that row, and Save keeps its own values",
    pageId: "crud",
    run: async (page) => {
      const demo = page.locator(`#demo-CrudEditor [data-e2e="archive-demo"]`)
      const name = demo.getByLabel("Name", { exact: true })
      const stored = demo.locator(`[data-e2e="stored"]`)

      await waitForValue(page, name, "Design")
      await demo.locator(`[data-e2e="other-row"]`).click()
      await stored.filter({ hasText: `team #2 in the store: "Support", 0 members` }).waitFor()
      await waitForValue(page, name, "Support")
      await waitForValue(page, demo.getByLabel("Members", { exact: true }), "0")

      await demo.getByRole("button", { name: "Save the team" }).click()
      await stored.filter({ hasText: `update #2 ("Support" → "Support")` }).waitFor()
      await stored.filter({ hasText: `team #2 in the store: "Support", 0 members` }).waitFor()
    },
  },
  {
    name:
      "CrudEditor: a save that answers after the row was switched leaves the new row's form and values alone",
    pageId: "crud",
    run: async (page) => {
      const demo = page.locator(`#demo-CrudEditor [data-e2e="archive-demo"]`)
      const name = demo.getByLabel("Name", { exact: true })
      const stored = demo.locator(`[data-e2e="stored"]`)
      const hold = demo.locator(`[data-e2e="hold-save"]`)
      const save = demo.getByRole("button", { name: "Save the team" })

      await waitForValue(page, name, "Design")
      await hold.click()
      await hold.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await save.click()
      await demo.locator(`[data-e2e="other-row"]`).click()
      await waitForValue(page, name, "Support")

      // Row 1's answer arrives while row 2 is on screen.
      await hold.click()
      await stored.filter({ hasText: `update #1 ("Design" → "Design")` }).waitFor()
      await waitForValue(page, name, "Support")
      await waitForValue(page, demo.getByLabel("Members", { exact: true }), "0")

      await save.click()
      await stored.filter({ hasText: `update #2 ("Support" → "Support")` }).waitFor()
      await stored.filter({ hasText: `team #2 in the store: "Support", 0 members` }).waitFor()
    },
  },
  {
    name: "CrudEditor: Enter in a field saves the value just typed",
    pageId: "crud",
    run: async (page) => {
      const demo = page.locator(`#demo-CrudEditor [data-e2e="archive-demo"]`)
      const name = demo.getByLabel("Name", { exact: true })
      const stored = demo.locator(`[data-e2e="stored"]`)

      await waitForValue(page, name, "Design")
      await name.fill("Design v2")
      await name.press("Enter")
      await stored.filter({ hasText: `update #1 ("Design" → "Design v2")` }).waitFor()
      await stored.filter({ hasText: `team #1 in the store: "Design v2", 4 members` }).waitFor()
      await waitForValue(page, name, "Design v2")
    },
  },
  ...(["Enter", "Space"] as const).map((key): Spec => ({
    name:
      `CrudEditor: ${key} on Save keeps focus on the busy Save until the store answers, and a second press saves nothing more`,
    pageId: "crud",
    run: async (page) => {
      const demo = page.locator(`#demo-CrudEditor [data-e2e="archive-demo"]`)
      const stored = demo.locator(`[data-e2e="stored"]`)
      const hold = demo.locator(`[data-e2e="hold-save"]`)
      const save = demo.getByRole("button", { name: "Save the team" })
      const focused = page.locator(":focus")

      await waitForValue(page, demo.getByLabel("Name", { exact: true }), "Design")
      await hold.click()
      await hold.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await save.focus()
      await save.and(focused).waitFor()
      await page.keyboard.press(key)
      await save.and(page.locator(`[aria-busy="true"][aria-disabled="true"]`)).waitFor()
      await save.and(focused).waitFor()
      await page.keyboard.press(key)

      // Released by a dispatched click, which moves no focus, unlike a pointer click on the toggle.
      await hold.dispatchEvent("click")
      await stored.filter({ hasText: `update #1 ("Design" → "Design")` }).waitFor()
      await save.and(page.locator(":not([aria-busy])")).waitFor()
      await save.and(focused).waitFor()
      const updates = (await stored.textContent() ?? "").split("update #").length - 1
      if (updates !== 1) throw new Error(`the store logged ${updates} updates for one save`)
    },
  })),
  {
    name: "CrudEditor: Enter in a field keeps focus in that field while the save is in flight",
    pageId: "crud",
    run: async (page) => {
      const demo = page.locator(`#demo-CrudEditor [data-e2e="archive-demo"]`)
      const form = demo.locator("form").first()
      const name = demo.getByLabel("Name", { exact: true })
      const stored = demo.locator(`[data-e2e="stored"]`)
      const hold = demo.locator(`[data-e2e="hold-save"]`)

      await waitForValue(page, name, "Design")
      await hold.click()
      await hold.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await name.fill("Design v2")
      await name.press("Enter")
      await form.and(page.locator(`[aria-busy="true"]`)).waitFor()
      await name.and(page.locator(":focus")).waitFor()

      await hold.dispatchEvent("click")
      await stored.filter({ hasText: `update #1 ("Design" → "Design v2")` }).waitFor()
      await name.and(page.locator(":focus")).waitFor()
    },
  },
  {
    name: "CrudEditor: text typed while a save is in flight stays in the form after the save",
    pageId: "crud",
    run: async (page) => {
      const demo = page.locator(`#demo-CrudEditor [data-e2e="archive-demo"]`)
      const form = demo.locator("form").first()
      const name = demo.getByLabel("Name", { exact: true })
      const stored = demo.locator(`[data-e2e="stored"]`)
      const hold = demo.locator(`[data-e2e="hold-save"]`)

      await waitForValue(page, name, "Design")
      await hold.click()
      await hold.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await name.fill("Design v2")
      await name.press("Enter")
      await form.and(page.locator(`[aria-busy="true"]`)).waitFor()
      await name.fill("Design v3")

      await hold.dispatchEvent("click")
      await stored.filter({ hasText: `update #1 ("Design" → "Design v2")` }).waitFor()
      await form.and(page.locator(`:not([aria-busy])`)).waitFor()
      await waitForValue(page, name, "Design v3")

      await name.press("Enter")
      await stored.filter({ hasText: `team #1 in the store: "Design v3"` }).waitFor()
    },
  },
  {
    name: "CrudEditor: a new schema re-validates the form at once, without a change to a field",
    pageId: "crud",
    run: async (page) => {
      const demo = page.locator(`#demo-CrudEditor [data-e2e="archive-demo"]`)
      const strict = demo.locator(`[data-e2e="strict-schema"]`)
      const save = demo.getByRole("button", { name: "Save the team" })
      const issue = demo.getByText("A team needs more than 10 members")

      await waitForValue(page, demo.getByLabel("Name", { exact: true }), "Design")
      await save.and(page.locator(":enabled")).waitFor()
      await strict.click()
      await issue.waitFor()
      await save.and(page.locator(":disabled")).waitFor()

      await strict.click()
      await issue.waitFor({ state: "detached" })
      await save.and(page.locator(":enabled")).waitFor()
    },
  },
  {
    name: "CrudEditor: in add mode Save is enabled while the last field still has focus",
    pageId: "crud",
    run: async (page) => {
      const form = page.locator("#demo-CrudEditor form").first()
      const name = form.getByLabel("Name", { exact: true })
      const save = form.getByRole("button", { name: "Save" })

      await save.and(page.locator(":disabled")).waitFor()
      await name.fill("Night shift")
      await name.and(page.locator(":focus")).waitFor()
      await save.and(page.locator(":enabled")).waitFor()
    },
  },
  {
    name: "CrudEditor: retry stays focused after another failure and respects Tab while waiting",
    pageId: "crud",
    colorScheme: "light",
    run: async (page) => {
      const selector = '#demo-CrudEditor [data-e2e="archive-demo"]'
      const demo = page.locator(selector)
      const fail = demo.locator('[data-e2e="fail-load"]')
      const hold = demo.locator('[data-e2e="hold-list"]')
      const retry = demo.getByRole("button", { name: "Try loading the team again" })
      const name = demo.getByLabel("Name", { exact: true })
      await page.setViewportSize({ width: 390, height: 844 })
      await demo.evaluate((root) => root.setAttribute("dir", "rtl"))
      await waitForValue(page, name, "Design")
      await fail.click()
      await hold.click()
      await retry.press("Enter")
      await demo.locator('form[aria-busy="true"]').waitFor()
      await fail.dispatchEvent("click")
      await demo.getByText("Couldn't load this record.").waitFor()
      if (!await retry.isEnabled() || !await retry.evaluate((n) => n.matches(":focus-visible"))) {
        throw new Error("Another failure left Retry without visible focus or disabled")
      }
      await page.keyboard.press("Enter")
      await demo.locator('form[aria-busy="true"]').waitFor()
      await page.keyboard.press("Tab")
      const cancel = demo.getByRole("link", { name: "Cancel" })
      if (!await cancel.evaluate((n) => n.matches(":focus-visible"))) {
        throw new Error("Tab from pending Retry did not reach Cancel")
      }
      await fail.dispatchEvent("click")
      await demo.getByText("Couldn't load this record.").waitFor()
      if (!await cancel.evaluate((n) => n.matches(":focus-visible"))) {
        throw new Error("Another failure lost visible focus on Cancel")
      }
      await page.keyboard.press("Shift+Tab")
      if (!await retry.evaluate((n) => n.matches(":focus-visible"))) {
        throw new Error("Shift+Tab from Cancel did not return to Retry")
      }
      await page.keyboard.press("Enter")
      await demo.locator('form[aria-busy="true"]').waitFor()
      await page.keyboard.press("Tab")
      await hold.focus()
      await fail.dispatchEvent("click")
      await demo.getByText("Couldn't load this record.").waitFor()
      if (!await hold.evaluate((n) => n.matches(":focus"))) {
        throw new Error("Another failure took focus from outside the editor")
      }
      await retry.press("Enter")
      await demo.locator('form[aria-busy="true"]').waitFor()
      await page.keyboard.press("Tab")
      // Release the load with Cancel at the bottom before the delayed skeleton moves it.
      await demo.evaluate((root) => {
        const link = root.querySelector("a:focus-visible")
        if (!link) throw new Error("Cancel lost focus before the retry succeeded")
        link.scrollIntoView({ block: "end", behavior: "instant" })
        const rect = link.getBoundingClientRect()
        if (rect.top < 0 || rect.bottom > innerHeight) throw new Error("Cancel is out of view")
        root.querySelector<HTMLButtonElement>('[data-e2e="hold-list"]')!.click()
      })
      await waitForValue(page, name, "Support")
      if (!await cancel.evaluate((n) => n.matches(":focus-visible"))) {
        throw new Error("The delayed retry took focus from Cancel")
      }
      if (!await settledScroll(page)) throw new Error("The retry scroll did not settle")
      const box = await cancel.boundingBox()
      if (!box || box.y < 0 || box.y + box.height > 844) {
        throw new Error("The delayed retry pushed focused Cancel out of view")
      }
      await axeCleanIn(page, selector + " form")
      await fail.click()
      await hold.click()
      await retry.press("Enter")
      await demo.locator('form[aria-busy="true"]').waitFor()
      await page.keyboard.press("Tab")
      await demo.locator('[data-e2e="other-row"]').dispatchEvent("click")
      await fail.dispatchEvent("click")
      await demo.getByText("Couldn't load this record.").waitFor()
      if (await cancel.evaluate((n) => n.matches(":focus"))) {
        throw new Error("Cancel took focus for a different record")
      }
    },
  },
  {
    name:
      "CrudEditor: retry a failed load, keep an unavailable draft and recover from a save exception",
    pageId: "crud",
    run: async (page) => {
      const selector = '#demo-CrudEditor [data-e2e="archive-demo"]'
      const demo = page.locator(selector)
      const name = demo.getByLabel("Name", { exact: true })
      const save = demo.getByRole("button", { name: "Save the team" })
      const hold = demo.locator('[data-e2e="hold-list"]')
      await waitForValue(page, name, "Design")
      await demo.locator('[data-e2e="missing-row"]').click()
      await demo.getByText("That team is no longer here").waitFor()
      await demo.locator('[data-e2e="fail-load"]').click()
      const stored = demo.locator('[data-e2e="stored"]')
      await stored.filter({ hasText: 'team #2 in the store: "Support"' }).waitFor()
      await demo.locator("form").waitFor({ state: "detached" })
      if (!(await demo.innerText()).includes("Couldn't load this record.")) {
        throw new Error("failed load did not explain that the record could not load")
      }
      const retry = demo.getByRole("button", { name: "Try loading the team again" })
      for (const width of [360, 390, 1440]) {
        await page.setViewportSize({ width, height: 844 })
        for (const dir of ["ltr", "rtl"]) {
          await demo.evaluate((root, dir) => root.setAttribute("dir", dir), dir)
          for (const item of [retry, demo.getByText("Couldn't load this record.")]) {
            const clipped = await item.evaluate((node) => {
              const rect = node.getBoundingClientRect()
              return rect.left < 0 || rect.right > innerWidth ||
                node.scrollWidth > node.clientWidth ||
                node.scrollHeight > node.clientHeight
            })
            if (clipped) throw new Error(`Clipped recovery controls at ${width}px in ${dir}`)
          }
        }
      }
      await demo.evaluate((root) => root.removeAttribute("dir"))
      await axeCleanIn(page, selector + " section")
      await retry.press("Enter")
      await waitForValue(page, name, "Support")
      if (!await name.isEditable()) throw new Error("Support is still read-only after retry")
      if (!await name.evaluate((node) => node.matches(":focus-visible"))) {
        throw new Error("Name lost visible focus after keyboard retry")
      }
      await page.keyboard.press("Tab")
      if (!await demo.getByLabel("Members", { exact: true }).evaluate((n) => n.matches(":focus"))) {
        throw new Error("Tab from Name did not reach Members")
      }
      await axeCleanIn(page, selector + " form")
      await name.fill("Support draft")
      await hold.click()
      await demo.getByText(/Copy your changes/).waitFor()
      if (!await save.isDisabled() || !await name.isEditable()) {
        throw new Error("an unavailable row needs a copyable draft and disabled Save")
      }
      await name.press("Enter")
      await demo.locator("form").evaluate((form: HTMLFormElement) => form.requestSubmit())
      if (!(await stored.innerText()).includes("nothing yet")) throw new Error("saved absent row")
      await hold.click()
      await waitForValue(page, name, "Support draft")
      const fail = demo.locator('[data-e2e="throw-save"]')
      await fail.click()
      await save.click()
      await demo.getByRole("alert").filter({ hasText: "Couldn't save: Try again." }).waitFor()
      if ((await demo.innerText()).includes("internal details")) {
        throw new Error("exposed exception")
      }
      await axeCleanIn(page, selector + " form")
      await fail.click()
      await save.click()
      await stored.filter({ hasText: 'team #2 in the store: "Support draft"' }).waitFor()
      await stored.getByText('the update port logged: update #2 ("Support" → "Support draft")', {
        exact: true,
      }).waitFor()
    },
  },
  {
    name: "CrudEditor: an edit link opened while the list loads says nothing is missing",
    pageId: "crud",
    run: async (page) => {
      const demo = page.locator(`#demo-CrudEditor [data-e2e="archive-demo"]`)
      const name = demo.getByLabel("Name", { exact: true })
      const notFound = demo.getByText("Team not found")

      await waitForValue(page, name, "Design")
      await demo.locator(`[data-e2e="hold-list"]`).click()
      await demo.locator(`[data-e2e="other-row"]`).click()
      // The form drops row 1 in the same render that would say "not found"; its fields give way to
      // the loading skeleton.
      await name.waitFor({ state: "detached" })
      const shown = await notFound.count()
      if (shown !== 0) throw new Error(`"Team not found" shown while the list loads (${shown})`)

      await demo.locator(`[data-e2e="hold-list"]`).click()
      await waitForValue(page, name, "Support")
      if (await notFound.count() !== 0) throw new Error(`"Team not found" shown after the load`)
    },
  },
  {
    name:
      "CrudEditor: remote changes update untouched fields, preserve remote archive, and warn on conflicts without replacing typed text",
    pageId: "crud",
    run: async (page) => {
      const demo = page.locator(`#demo-CrudEditor [data-e2e="archive-demo"]`)
      const name = demo.getByLabel("Name", { exact: true })
      const notes = demo.getByLabel("Notes", { exact: true })
      const stored = demo.locator(`[data-e2e="stored"]`)
      const save = demo.getByRole("button", { name: "Save the team" })
      const notice = demo.getByRole("alert").filter({
        hasText: "This record was changed elsewhere. Your edits were kept.",
      })

      await waitForValue(page, name, "Design")
      await waitForValue(page, notes, "Owns the design system.")

      await name.fill("Design local")
      await demo.locator(`[data-e2e="remote-notes"]`).click()
      await waitForValue(page, notes, "Updated by a colleague.")
      await waitForValue(page, name, "Design local")
      if (await notice.count() !== 0) {
        throw new Error("conflict notice appeared for an untouched field change")
      }
      await save.click()
      await stored.filter({
        hasText:
          `team #1 in the store: "Design local", 4 members, notes "Updated by a colleague.", active`,
      }).waitFor()

      await demo.locator(`[data-e2e="remote-archive"]`).click()
      await stored.filter({ hasText: ", archived" }).waitFor()
      await demo.getByRole("checkbox").and(page.locator(":checked")).waitFor()
      await name.fill("Design archived")
      await save.click()
      await stored.filter({
        hasText:
          `team #1 in the store: "Design archived", 4 members, notes "Updated by a colleague.", archived`,
      }).waitFor()

      await name.fill("Design mine")
      await demo.locator(`[data-e2e="remote-name"]`).click()
      await stored.filter({ hasText: `team #1 in the store: "Renamed elsewhere"` }).waitFor()
      await notice.waitFor()
      await waitForValue(page, name, "Design mine")
      const violations = await axeCleanIn(page, "#demo-CrudEditor")

      await demo.locator(`[data-e2e="word-conflict"]`).click()
      await demo.getByRole("alert").filter({
        hasText: "Another person edited this team. Your draft stays here.",
      }).waitFor()
      await notice.waitFor({ state: "detached" })

      await save.click()
      await stored.filter({
        hasText:
          `team #1 in the store: "Design mine", 4 members, notes "Updated by a colleague.", archived`,
      }).waitFor()
      await demo.getByRole("alert").filter({
        hasText: "Another person edited this team. Your draft stays here.",
      }).waitFor({ state: "detached" })

      return violations
    },
  },
  {
    name:
      "CrudEditor: remote changes during an in-flight save keep continued edits, reverted edits, and unticked archive without a warning",
    pageId: "crud",
    run: async (page) => {
      const demo = page.locator(`#demo-CrudEditor [data-e2e="archive-demo"]`)
      const form = demo.locator("form").first()
      const name = demo.getByLabel("Name", { exact: true })
      const archive = demo.getByRole("checkbox")
      const stored = demo.locator(`[data-e2e="stored"]`)
      const hold = demo.locator(`[data-e2e="hold-save"]`)
      const save = demo.getByRole("button", { name: "Save the team" })
      const waitFrames = () =>
        page.evaluate(() =>
          new Promise((done) =>
            setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(done)), 0)
          )
        )
      const expectNoAlert = async (step: string) => {
        const count = await form.getByRole("alert").count()
        if (count !== 0) throw new Error(`${step}: expected no alert, saw ${count}`)
      }

      // 1. Continue typing while a save is in flight: keep "Draft 2" with no false warning.
      await waitForValue(page, name, "Design")
      await name.fill("Draft 1")
      await hold.click()
      await hold.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await save.click()
      await form.and(page.locator(`[aria-busy="true"]`)).waitFor()
      await name.fill("Draft 2")
      await hold.dispatchEvent("click")
      await stored.filter({ hasText: `update #1 ("Design" → "Draft 1")` }).waitFor()
      await form.and(page.locator(`:not([aria-busy])`)).waitFor()
      await waitFrames()
      await waitForValue(page, name, "Draft 2")
      await expectNoAlert("continued typing mid-save")

      // Commit "Draft 2" so the next case starts with store and baseline both at "Draft 2".
      await save.click()
      await stored.filter({ hasText: `team #1 in the store: "Draft 2"` }).waitFor()

      // 2. Undo a text edit while a save is in flight: keep "Draft 2" instead of reverting to "Temp".
      await hold.click()
      await hold.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await name.fill("Temp")
      await save.click()
      await form.and(page.locator(`[aria-busy="true"]`)).waitFor()
      await name.fill("Draft 2")
      await hold.dispatchEvent("click")
      await stored.filter({ hasText: `update #1 ("Draft 2" → "Temp")` }).waitFor()
      await form.and(page.locator(`:not([aria-busy])`)).waitFor()
      await waitFrames()
      await waitForValue(page, name, "Draft 2")
      await expectNoAlert("reverted text edit mid-save")

      // 3. Switch to Support (#2, no archive blockers), tick Archive, save, then untick mid-save.
      await demo.locator(`[data-e2e="other-row"]`).click()
      await waitForValue(page, name, "Support")
      await archive.check()
      await archive.and(page.locator(":checked")).waitFor()
      await hold.click()
      await hold.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await save.click()
      await form.and(page.locator(`[aria-busy="true"]`)).waitFor()
      await archive.uncheck()
      await hold.dispatchEvent("click")
      await stored.filter({ hasText: `team #2 in the store: "Support"` }).filter({
        hasText: ", archived",
      }).waitFor()
      await form.and(page.locator(`:not([aria-busy])`)).waitFor()
      await waitFrames()
      if (await archive.isChecked()) {
        throw new Error("unticked archive mid-save: checkbox was re-ticked after save resolved")
      }
      await expectNoAlert("unticked archive mid-save")

      // 4. Leave the row and come back before a held save settles: the fresh load adopts the
      // saved Name once the save resolves, so a follow-up Notes edit does not revert it.
      const other = demo.locator(`[data-e2e="other-row"]`)
      const notes = demo.getByLabel("Notes", { exact: true })
      await other.click()
      await waitForValue(page, name, "Temp")
      await hold.click()
      await hold.and(page.locator(`[aria-pressed="true"]`)).waitFor()
      await name.fill("Returned")
      await save.click()
      await form.and(page.locator(`[aria-busy="true"]`)).waitFor()
      await other.click()
      await waitForValue(page, name, "Support")
      await other.click()
      await waitForValue(page, name, "Temp")
      await hold.dispatchEvent("click")
      await stored.filter({ hasText: `update #1 ("Temp" → "Returned")` }).waitFor()
      await waitFrames()
      await waitForValue(page, name, "Returned")
      await notes.fill("After return")
      await save.click()
      await stored.filter({ hasText: `team #1 in the store: "Returned"` }).filter({
        hasText: `notes "After return"`,
      }).waitFor()
      await expectNoAlert("leave and return mid-save")
    },
  },
  ...loadingAndNarrowSpecs(),
  ...stringIdAndNumberSpecs(),
  {
    name: "DeletionValidation: jumps into view under reduced motion, scrolls smoothly otherwise, " +
      "and skips unrelated re-renders",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-DeletionValidation")
      const alert = card.getByRole("alert")
      const restore = card.getByRole("button", { name: "Restore the dependency list" })
      const empty = card.getByRole("button", { name: "Empty the dependency list" })
      const rerender = card.getByRole("button", { name: "Re-render for an unrelated reason" })

      const installSpy = () =>
        page.evaluate(() => {
          const probe = globalThis as {
            e2eDeletionScrolls?: string[]
            e2eRealScrollIntoView?: typeof Element.prototype.scrollIntoView
          }
          if (!probe.e2eRealScrollIntoView) {
            probe.e2eRealScrollIntoView = Element.prototype.scrollIntoView
            Element.prototype.scrollIntoView = function (
              options?: boolean | ScrollIntoViewOptions,
            ) {
              if (
                this.closest("#demo-DeletionValidation") && this.getAttribute("role") === "alert"
              ) {
                probe.e2eDeletionScrolls?.push(
                  typeof options === "object" ? options.behavior ?? "" : "",
                )
              }
              return probe.e2eRealScrollIntoView!.call(this, options)
            }
          }
          probe.e2eDeletionScrolls = []
        })

      const readScrolls = () =>
        page.evaluate(() =>
          (globalThis as { e2eDeletionScrolls?: string[] }).e2eDeletionScrolls ?? []
        )

      const waitForScroll = () =>
        page.waitForFunction(
          () =>
            ((globalThis as { e2eDeletionScrolls?: string[] }).e2eDeletionScrolls?.length ?? 0) > 0,
          undefined,
          { timeout: 10_000 },
        )

      const assertScrolls = (label: string, got: string[], expected: string[]) => {
        if (JSON.stringify(got) !== JSON.stringify(expected)) {
          throw new Error(
            `${label}: got ${JSON.stringify(got)}, expected ${JSON.stringify(expected)}`,
          )
        }
      }

      try {
        await page.emulateMedia({ reducedMotion: "reduce" })
        await restore.waitFor()
        await installSpy()
        await page.evaluate(() => globalThis.scrollTo({ top: 0, behavior: "instant" }))
        await restore.dispatchEvent("click")
        await alert.filter({ hasText: "Archive these first" }).waitFor()
        await waitForScroll()
        assertScrolls(
          "scrollIntoView behavior under reduced motion",
          await readScrolls(),
          ["instant"],
        )
        const rect = await alert.evaluate((el) => {
          const box = el.getBoundingClientRect()
          return { top: box.top, bottom: box.bottom, innerHeight: globalThis.innerHeight }
        })
        if (!(rect.top >= 0 && rect.bottom <= rect.innerHeight)) {
          throw new Error(
            `expected alert to be in the viewport immediately, ` +
              `got top=${rect.top} bottom=${rect.bottom} height=${rect.innerHeight}`,
          )
        }
        const axe = await axeCleanIn(page, "#demo-DeletionValidation")

        await rerender.dispatchEvent("click")
        await card.getByText("Re-rendered 1 time for an unrelated reason.").waitFor()
        await page.evaluate(() =>
          new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        )
        assertScrolls(
          "scrollIntoView behavior after unrelated re-render",
          await readScrolls(),
          ["instant"],
        )

        await page.emulateMedia({ reducedMotion: "no-preference" })
        await empty.dispatchEvent("click")
        await alert.and(page.locator(":empty")).waitFor({ state: "attached" })
        await installSpy()
        await page.evaluate(() => globalThis.scrollTo({ top: 0, behavior: "instant" }))
        await restore.dispatchEvent("click")
        await alert.filter({ hasText: "Archive these first" }).waitFor()
        await waitForScroll()
        assertScrolls(
          "scrollIntoView behavior without reduced motion",
          await readScrolls(),
          ["smooth"],
        )
        return axe
      } finally {
        await page.evaluate(() => {
          const probe = globalThis as {
            e2eDeletionScrolls?: string[]
            e2eRealScrollIntoView?: typeof Element.prototype.scrollIntoView
          }
          if (probe.e2eRealScrollIntoView) {
            Element.prototype.scrollIntoView = probe.e2eRealScrollIntoView
            delete probe.e2eRealScrollIntoView
          }
          delete probe.e2eDeletionScrolls
        })
      }
    },
  },
  {
    name: "CrudList right to left: the Search button sits at the search box's left end, inside " +
      "its padding",
    pageId: "crud",
    run: async (page) => {
      const card = await showArabic(page, "#demo-CrudList")
      const form = card.locator(`form:has(button[type="submit"] svg)`).first()
      const input = form.locator(`input.pc-input`)
      const button = form.locator(`button[type="submit"]`)
      await input.scrollIntoViewIfNeeded()
      const [inputBox, buttonBox, padding] = await Promise.all([
        input.boundingBox(),
        button.boundingBox(),
        input.evaluate((element) => parseFloat(getComputedStyle(element).paddingLeft)),
      ])
      if (!inputBox || !buttonBox) throw new Error("the search box is not drawn")
      const buttonEnd = buttonBox.x + buttonBox.width
      if (padding < 40 || buttonBox.x < inputBox.x || buttonEnd > inputBox.x + padding) {
        throw new Error(
          `the button spans ${buttonBox.x}–${buttonEnd}; the box starts at ${inputBox.x} with ` +
            `${padding} px of left padding`,
        )
      }
      return `button at ${buttonBox.x}–${buttonEnd}, inside ${padding} px of left padding`
    },
  },
  {
    name: "CrudList: the Status label sits the list's gap below the header, as other blocks do",
    pageId: "crud",
    run: async (page) => {
      const card = page.locator("#demo-CrudList")
      const header = card.locator("header").filter({
        // The heading's name ends in the row count badge.
        has: page.getByRole("heading", { name: /^Teams\s*\d*$/ }),
      })
      const label = card.locator("label").filter({ hasText: /^Status$/ })
      const search = card.getByRole("textbox", { name: "Team name", exact: true })
      const select = card.getByLabel("Status", { exact: true })
      await label.scrollIntoViewIfNeeded()
      const [headerBox, labelBox, searchBox, selectBox, gap] = await Promise.all([
        header.boundingBox(),
        label.boundingBox(),
        search.boundingBox(),
        select.boundingBox(),
        // The list's Stack, whose gap spaces the header from the next block.
        header.evaluate((element) => parseFloat(getComputedStyle(element.parentElement!).rowGap)),
      ])
      if (!headerBox || !labelBox || !searchBox || !selectBox) {
        throw new Error("the header, the Status label or the toolbar is not drawn")
      }
      const labelGap = labelBox.y - (headerBox.y + headerBox.height)
      if (Math.abs(labelGap - gap) > 1) {
        throw new Error(`the Status label is ${labelGap} px below the header; the gap is ${gap} px`)
      }
      // The search box and the select still line up on one row.
      const offset = searchBox.y + searchBox.height - (selectBox.y + selectBox.height)
      if (Math.abs(offset) > 1) {
        throw new Error(`the search box's bottom is ${offset} px off the select's`)
      }
      await page.setViewportSize({ width: 320, height: 800 })
      const [field, status] = await Promise.all([search.boundingBox(), label.boundingBox()])
      if (!field || !status || status.y <= field.y + field.height) {
        throw new Error("at 320 px the Status label needs space below the search box")
      }
      return `the label is ${labelGap} px below the header, the gap ${gap} px`
    },
  },
  ...(["dark", "light"] as const).map((colorScheme): Spec => ({
    name: `CrudEditor: Save contrasts with the card and its label in ${colorScheme} mode`,
    pageId: "crud",
    colorScheme,
    run: async (page) => {
      const selector = `#demo-CrudEditor [data-e2e="archive-demo"] button[type="submit"]:enabled`
      const save = page.locator(selector)
      await save.scrollIntoViewIfNeeded()
      const [card, fill, label] = await save.evaluate((button) => [
        getComputedStyle(button.closest("form")!).backgroundColor,
        getComputedStyle(button).backgroundColor,
        getComputedStyle(button).color,
      ])
      const [surface, background, text] = await paintedRgb(page, [
        [card],
        [card, fill],
        [card, fill, label],
      ])
      const edge = contrast(background, surface)
      const ink = contrast(text, background)
      const evidence = `Save on card ${edge.toFixed(2)}:1, label on Save ${ink.toFixed(2)}:1`
      if (edge < 3 || ink < 4.5) throw new Error(evidence)
      await axeCleanIn(page, selector)
      return evidence
    },
  })),
  {
    name: "CrudEditor footer: at 375 px Cancel sits above a full-width Save on the last row, " +
      "each at least 44 px tall; from sm up they share one row",
    pageId: "crud",
    run: async (page) => {
      const demo = page.locator(`#demo-CrudEditor [data-e2e="archive-demo"]`)
      const save = demo.getByRole("button", { name: "Save the team", exact: true })
      const cancel = demo.getByRole("link", { name: "Cancel" })
      const archive = demo.locator("label").filter({ has: page.getByRole("checkbox") })
      const footer = save.locator("xpath=..")

      /** The boxes of the footer's parts, and the footer's content box. */
      const measure = async () => {
        await save.scrollIntoViewIfNeeded()
        const [saveBox, cancelBox, archiveBox, content] = await Promise.all([
          save.boundingBox(),
          cancel.boundingBox(),
          archive.boundingBox(),
          footer.evaluate((element) => {
            const box = element.getBoundingClientRect()
            const style = getComputedStyle(element)
            return {
              left: box.left + parseFloat(style.paddingLeft),
              right: box.right - parseFloat(style.paddingRight),
            }
          }),
        ])
        if (!saveBox || !cancelBox || !archiveBox) throw new Error("the footer is not drawn")
        return { save: saveBox, cancel: cancelBox, archive: archiveBox, content }
      }

      await page.setViewportSize({ width: 375, height: 800 })
      await save.waitFor()
      const phone = await measure()
      const problems: string[] = []
      if (phone.archive.y + phone.archive.height > phone.cancel.y + 1) {
        problems.push("the archive checkbox is not on a row above Cancel")
      }
      if (phone.cancel.y + phone.cancel.height > phone.save.y + 1) {
        problems.push("Cancel is not on a row above Save")
      }
      const saveWidth = phone.content.right - phone.content.left
      if (Math.abs(phone.save.width - saveWidth) > 1) {
        problems.push(`Save is ${phone.save.width} px wide in a ${saveWidth} px footer`)
      }
      for (const [name, box] of Object.entries(phone).filter(([name]) => name !== "content")) {
        const height = (box as { height: number }).height
        if (height < 44) problems.push(`${name} is ${height} px tall at 375 px`)
      }

      await page.setViewportSize({ width: 1280, height: 800 })
      const desktop = await measure()
      if (Math.abs(desktop.save.y - desktop.cancel.y) > 1 || desktop.save.x < desktop.cancel.x) {
        problems.push("from sm up, Save does not follow Cancel on one row")
      }
      if (Math.abs(desktop.save.x + desktop.save.width - desktop.content.right) > 1) {
        problems.push("from sm up, Save is not at the footer's end")
      }
      if (problems.length > 0) throw new Error(problems.join("; "))
      return `at 375 px Save is ${phone.save.width} px wide, ${phone.save.height} px tall`
    },
  },
]

/**
 * A `CrudEditor` whose list is still loading shows a skeleton and takes no input, one whose row is
 * missing shows an alert and Cancel in place of the form, and a `CrudList` toolbar rendered without JavaScript on a 390 px
 * screen keeps its Status select readable (#874).
 */
function loadingAndNarrowSpecs(): Spec[] {
  return [
    {
      name:
        "CrudEditor: while the list loads, a card-less skeleton with one bar per field stands " +
        "in for the fields, the form is busy and takes no input, and the loaded row's fields take " +
        "input",
      pageId: "crud",
      run: async (page) => {
        const demo = page.locator(`#demo-CrudEditor [data-e2e="archive-demo"]`)
        const form = demo.locator("form").first()
        const name = demo.getByLabel("Name", { exact: true })
        const skeleton = form.locator(`[aria-hidden="true"]:has(.animate-pulse)`)

        await waitForValue(page, name, "Design")
        await demo.locator(`[data-e2e="hold-list"]`).click()
        await demo.locator(`[data-e2e="other-row"]`).click()
        await name.waitFor({ state: "detached" })
        await skeleton.first().waitFor()
        await form.locator("fieldset[disabled]").first().waitFor()
        await form.and(page.locator(`[aria-busy="true"]`)).waitFor()
        const fields = await form.locator("input:not([type=checkbox]), select, textarea").count()
        if (fields !== 0) throw new Error(`${fields} fields are on the loading form`)
        // Shaped like the form it stands in for: one field bar per field row (Name, Members and
        // Notes), and no card of its own inside the form's card.
        const bars = await skeleton.first().locator(".h-12").count()
        if (bars !== 3) throw new Error(`the skeleton draws ${bars} field bars for 3 fields`)
        const boxes = await skeleton.first().locator("[class*=border]").count()
        if (boxes !== 0) {
          throw new Error(`the skeleton draws ${boxes} bordered boxes inside the card`)
        }

        await demo.locator(`[data-e2e="hold-list"]`).click()
        await waitForValue(page, name, "Support")
        await skeleton.first().waitFor({ state: "detached" })
        await form.and(page.locator(":not([aria-busy])")).waitFor()
        if (!await name.isEditable()) throw new Error("the loaded form's Name field takes no input")
      },
    },
    {
      name:
        "CrudEditor at 390 px: a row the store does not hold is announced in an alert, with no " +
        "form under it, and Cancel on screen as the way back",
      pageId: "crud",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        const demo = page.locator(`#demo-CrudEditor [data-e2e="archive-demo"]`)
        const name = demo.getByLabel("Name", { exact: true })

        await waitForValue(page, name, "Design")
        await demo.locator(`[data-e2e="missing-row"]`).click()
        // The demo words "not found" through `notFoundLabel`.
        await demo.getByRole("alert").filter({ hasText: "That team is no longer here" }).waitFor()
        await demo.locator("form").waitFor({ state: "detached" })
        const cancel = demo.getByRole("link", { name: "Cancel", exact: true })
        if (await cancel.getAttribute("href") !== "#crud") {
          throw new Error("Cancel does not lead back to where the demo's cancelHref points")
        }
        const box = await cancel.boundingBox()
        if (box === null || box.x < 0 || box.x + box.width > 390) {
          throw new Error(`Cancel is not on the 390 px screen: ${JSON.stringify(box)}`)
        }
      },
    },
    {
      name:
        "CrudList without JavaScript at 390 px: the Status select is wide enough for its options",
      pageId: "crud",
      run: async (page) => {
        const browser = page.context().browser()
        if (browser === null) throw new Error("the spec's page has no browser to open a context in")
        const context = await browser.newContext({
          javaScriptEnabled: false,
          viewport: { width: 390, height: 844 },
        })
        try {
          const noScript = await context.newPage()
          await noScript.goto(page.url().split("#")[0])
          const select = noScript.locator("#demo-CrudList select").first()
          const room = await select.evaluate((element) => {
            const field = element as HTMLSelectElement
            // The widest option's text, set in the select's own font, plus its arrow's padding.
            const probe = document.createElement("span")
            probe.style.font = getComputedStyle(field).font
            probe.style.position = "absolute"
            probe.style.whiteSpace = "nowrap"
            document.body.append(probe)
            const widest = Math.max(...[...field.options].map((option) => {
              probe.textContent = option.text
              return probe.getBoundingClientRect().width
            }))
            probe.remove()
            return { box: field.getBoundingClientRect().width, widest }
          })
          if (room.box < room.widest) {
            throw new Error(
              `the select is ${room.box} px wide, its widest option ${room.widest} px`,
            )
          }
          return `select ${Math.round(room.box)} px, widest option ${Math.round(room.widest)} px`
        } finally {
          await context.close()
        }
      },
    },
  ]
}

/**
 * `CrudList` and `CrudEditor` over a real `buildModelStore` keyed by UUID v7 strings, and a
 * `NumberField` that saves the number typed and clears to `null` (#861, #863).
 */
function stringIdAndNumberSpecs(): Spec[] {
  return [
    {
      name:
        "CrudList and CrudEditor: rows keyed by UUID strings load, switch, save on Enter as the number typed",
      pageId: "crud",
      run: async (page) => {
        const demo = page.locator(`#demo-CrudEditor [data-e2e="uuid-demo"]`)
        const rows = demo.locator("tbody tr")
        const form = demo.locator("form")
        const name = form.getByLabel("Name", { exact: true })
        const members = form.getByLabel("Members", { exact: true })

        await rows.filter({ hasText: "019a1f2e-6c00-7a10-8b2c-3d4e5f607181" }).waitFor()
        await waitForValue(page, name, "Billing")

        // Switching rows by a string id loads that row, not the previous one.
        await demo.getByRole("button", { name: "Edit Payroll" }).click()
        await waitForValue(page, name, "Payroll")
        await waitForValue(page, members, "5")

        // "1e3" never reads back unchanged, so no keystroke commits it; Enter must.
        await members.fill("1e3")
        await members.press("Enter")
        await rows.filter({ hasText: "Payroll" }).filter({ hasText: "1000" }).waitFor()
        await waitForValue(page, members, "1000")
        await rows.filter({ hasText: "Billing" }).filter({ hasText: "3" }).waitFor()
      },
    },
    {
      name: "NumberField: an emptied box puts null in the model, not 0",
      pageId: "crud",
      run: async (page) => {
        const card = page.locator("#demo-NumberField")
        const box = card.getByLabel("Members", { exact: true })
        const model = card.locator(`[data-e2e="model"]`)

        await model.filter({ hasText: "members in the model: 4" }).waitFor()
        await box.fill("")
        await box.blur()
        await model.filter({ hasText: "members in the model: null" }).waitFor()
        await box.fill("007")
        await box.press("Enter")
        await model.filter({ hasText: "members in the model: 7" }).waitFor()
      },
    },
  ]
}
