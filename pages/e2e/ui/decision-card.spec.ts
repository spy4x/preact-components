import type { Locator, Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { beforeAndAfterHydration, holdTimer } from "./shared.ts"

/** A key press to send: the character it types, the physical key and the modifiers held. */
interface Press {
  key: string
  code: string
  ctrlKey?: boolean
  altKey?: boolean
  metaKey?: boolean
  shiftKey?: boolean
}

/**
 * Sends a `keydown` the way a press of `key` on the physical key `code` arrives: on the page, or
 * on a fresh field of the given kind. A synthesised event, because Playwright's keyboard types
 * the key's own character and cannot send a Cyrillic character on the Latin key.
 */
async function dispatchKey(
  page: Page,
  init: Press,
  target: "document" | "input" | "textarea" | "editable" = "document",
): Promise<void> {
  await page.evaluate(({ init, target }) => {
    const element = target === "document"
      ? document.body
      : target === "editable"
      ? Object.assign(document.createElement("div"), { contentEditable: "true" })
      : document.createElement(target)
    if (target !== "document") document.body.append(element)
    element.dispatchEvent(
      new KeyboardEvent("keydown", { ...init, bubbles: true, cancelable: true }),
    )
    if (target !== "document") element.remove()
  }, { init, target })
}

/** Leaves focus on nothing, so a key press lands on the page rather than a control. */
async function blur(page: Page): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
}

/**
 * Throws unless the readout still says `text`. Read at once, not waited for: Preact draws a
 * signal's change in a microtask, which has run by the time the key press returns.
 */
async function readoutIs(readout: Locator, text: string): Promise<void> {
  const shown = await readout.textContent()
  if (shown !== text) throw new Error(`the readout says "${shown}", not "${text}"`)
}

/** The parts of the `DecisionCard` guide card a spec drives. */
function decisionCard(page: Page) {
  const card = page.locator("#demo-DecisionCard")
  const dialog = page.locator(`[data-e2e="decision-card-dialog"]`)
  return {
    card,
    panel: card.locator(`[data-e2e="decision-card"]`),
    draft: card.locator(`[data-e2e="decision-card-draft"]`),
    draftSaved: card.locator(`[data-e2e="decision-card-draft-saved"]`),
    top: card.locator(`[data-e2e="decision-card-top"]`),
    topOpen: card.locator(`[data-e2e="decision-card-top-open"]`),
    topLast: card.locator(`[data-e2e="decision-card-top-last"]`),
    topDialog: page.locator(`[data-e2e="decision-card-top-dialog"]`),
    dialog,
    open: card.locator(`[data-e2e="decision-card-open"]`),
    last: card.locator(`[data-e2e="decision-card-last"]`),
    pending: card.locator(`[data-e2e="decision-card-pending"]`),
    /** The dialog's question heading while it holds focus, with the given text. */
    focusedHeading: (text: string) => dialog.locator("h2:focus").filter({ hasText: text }),
  }
}

export const specs: readonly Spec[] = [
  {
    name: "DecisionCard at 390 px: hover and Tab reveal shortcuts, one Escape closes the " +
      "dialog with a hint shown, and axe passes",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const { open, dialog, focusedHeading } = decisionCard(page)
      await open.click()
      await focusedHeading("Release the billing fix today?").waitFor()
      const first = dialog.getByRole("button", {
        name: "Release today Recommended Goes out at 18:00.",
        exact: true,
      })
      const hint = dialog.getByRole("tooltip")
      await first.hover()
      await hint.filter({ hasText: /^1$/ }).waitFor()
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
      await page.mouse.move(0, 0)

      await open.click()
      await focusedHeading("Release the billing fix today?").waitFor()
      await dialog.getByRole("button", { name: "More", exact: true }).focus()
      await page.keyboard.press("Tab")
      await first.and(page.locator(":focus")).waitFor()
      await hint.filter({ hasText: /^1$/ }).waitFor()
      const axe = await axeCleanIn(page, [`[data-e2e="decision-card-dialog"]`])
      await page.keyboard.press("Tab")
      await dialog.getByRole("button", { name: /^Wait a week/ }).and(page.locator(":focus"))
        .waitFor()
      await hint.filter({ hasText: /^2$/ }).waitFor()
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
      return axe
    },
  },
  {
    name:
      "DecisionCard: in a Modal the question takes focus on open; 1 to 9, n and e work by the " +
      "physical key (AZERTY's & on Digit1, Cyrillic т and у on N and E), a modifier or a press in " +
      "a field does nothing, each answer moves focus to the next item's question, pending blocks " +
      "the keys, the card on the page binds none, and axe passes in the dialog",
    pageId: "ui",
    run: async (page) => {
      const { card, dialog, open, last, pending, focusedHeading } = decisionCard(page)
      await card.scrollIntoViewIfNeeded()

      await blur(page)
      await page.keyboard.press("1")
      await readoutIs(last, "No answer yet.")

      // While the caller saves, the keys press nothing.
      await pending.check()
      await open.click()
      await focusedHeading("Release the billing fix today?").waitFor()
      await page.keyboard.press("1")
      await page.keyboard.press("n")
      await readoutIs(last, "No answer yet.")
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
      await pending.uncheck()

      await open.click()
      await focusedHeading("Release the billing fix today?").waitFor()
      for (const init of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
        await dispatchKey(page, { key: "1", code: "Digit1", ...init })
      }
      await dispatchKey(page, { key: "!", code: "Digit1", shiftKey: true })
      for (const target of ["input", "textarea", "editable"] as const) {
        await dispatchKey(page, { key: "1", code: "Digit1" }, target)
      }
      await readoutIs(last, "No answer yet.")
      const axe = await axeCleanIn(page, [`[data-e2e="decision-card-dialog"]`])

      // n on the Russian layout types т; it opens the note and puts the caret in it.
      await dispatchKey(page, { key: "т", code: "KeyN" })
      const note = dialog.getByRole("textbox", { name: "Note or your own answer", exact: true })
      await note.and(page.locator(":focus")).waitFor()
      // Typed in the note, 1 and e are text, not answers.
      await page.keyboard.type("ok1e")
      await readoutIs(last, "No answer yet.")

      // The recommended option is drawn first, so it is the one 1 chooses.
      await blur(page)
      await dispatchKey(page, { key: "&", code: "Digit1" })
      await last.getByText("Last answer: Release today (ok1e)", { exact: true }).waitFor()
      await focusedHeading("Which region should the new server run in?").waitFor()

      // The question's answer field is open; n moves the caret into it from the heading.
      await dispatchKey(page, { key: "т", code: "KeyN" })
      const answer = dialog.getByRole("textbox", { name: "Your answer", exact: true })
      await answer.and(page.locator(":focus")).waitFor()
      await page.keyboard.type("Falkenstein")
      await page.keyboard.press("ControlOrMeta+Enter")
      await last.getByText(`Last answer: "Falkenstein"`, { exact: true }).waitFor()
      await focusedHeading("Renew the domain before it lapses").waitFor()

      // e on the Russian layout types у.
      await dispatchKey(page, { key: "у", code: "KeyE" })
      await last.getByText("Last answer: Marked done", { exact: true }).waitFor()
      await focusedHeading("Release the billing fix today?").waitFor()

      await page.keyboard.press("3")
      await last.getByText("Last answer: Drop the fix", { exact: true }).waitFor()
      // The dialog hears Escape, and focus sits on the page until the next question takes it.
      await focusedHeading("Which region should the new server run in?").waitFor()
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
      return axe
    },
  },
  {
    name: "DecisionCard at 390 px: a notice function rereads the trimmed note as it is typed and " +
      "cleared, in a decision's note and in a question's answer field",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const { card, panel } = decisionCard(page)
      await card.scrollIntoViewIfNeeded()
      const empty = panel.getByText("Answers stay in this demo; nothing is sent.", { exact: true })
      const typed = panel.getByText("Your note stays in this demo too.", { exact: true })
      async function checkNotice(line: Locator, action: string) {
        await line.waitFor()
        const id = await line.getAttribute("id")
        const button = panel.getByRole("button", { name: action, exact: true })
        if (!id || await button.getAttribute("aria-describedby") !== id) {
          throw new Error(`${action} must refer to the current notice`)
        }
      }
      await empty.waitFor()
      await panel.getByRole("button", { name: "Add a note or your own answer" }).click()
      const note = panel.getByRole("textbox", { name: "Note or your own answer", exact: true })
      await note.fill("   ")
      await empty.waitFor()
      await note.fill("  remark  ")
      await checkNotice(typed, "Send own answer")
      await note.fill("")
      await checkNotice(empty, "Send own answer")

      await panel.getByRole("button", { name: /^Wait a week/ }).click()
      const answer = panel.getByRole("textbox", { name: "Your answer", exact: true })
      await empty.waitFor()
      await answer.fill("Falkenstein")
      await checkNotice(typed, "Send answer")
      await answer.fill("")
      await checkNotice(empty, "Send answer")
    },
  },
  {
    name: "DecisionCard at 390 px (dark): a long context folds behind More and unfolds to Less, " +
      "every option and toggle is at least 44 px tall, and axe passes",
    pageId: "ui",
    colorScheme: "dark",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const { card, panel } = decisionCard(page)
      await card.scrollIntoViewIfNeeded()
      const context = panel.locator("p[data-folded]")
      const more = panel.getByRole("button", { name: "More", exact: true })
      await more.and(page.locator(`[aria-expanded="false"]`)).waitFor()
      const folded = await context.evaluate((element) => element.clientHeight)
      const targets = panel.locator(`[role="group"] button, button[aria-expanded]`)
      const heights = await targets.evaluateAll((all) =>
        all.map((element) => element.getBoundingClientRect().height)
      )
      if (heights.length < 5 || heights.some((height) => height < 44)) {
        throw new Error(`the options and toggles are ${heights.join(", ")} px tall`)
      }
      await more.click()
      const less = panel.getByRole("button", { name: "Less", exact: true })
      await less.and(page.locator(`[aria-expanded="true"]`)).waitFor()
      const open = await panel.locator("p[id$='-context']").evaluate((element) =>
        element.clientHeight
      )
      if (open <= folded) throw new Error(`unfolded, the context is ${open} px, folded ${folded}`)
      const axe = await axeCleanIn(page, ["#demo-DecisionCard"])
      await less.click()
      await more.waitFor()
      return axe
    },
  },
  {
    name: "DecisionCard: defaultNote and onNote keep an untrimmed draft across unmount/remount, " +
      "keep whitespace-only open with send disabled, close when cleared, send trimmed, and do " +
      "not fire onNote on mount or twice per edit",
    pageId: "ui",
    run: async (page) => {
      const { card, panel, draft, draftSaved, dialog, open, last, focusedHeading } = decisionCard(
        page,
      )
      await card.scrollIntoViewIfNeeded()

      const assertCalls = async (target: Locator, expected: string) => {
        const calls = await target.getAttribute("data-note-calls")
        if (calls !== expected) {
          throw new Error(`expected data-note-calls "${expected}", got "${calls}"`)
        }
      }
      await assertCalls(panel, "0")
      await assertCalls(draft, "0")

      // Normal edits on the draft card call onNote once each, untrimmed, including clearing.
      const draftField = draft.getByRole("textbox", { name: "Your answer", exact: true })
      await draftField.fill("  abc  ")
      await readoutIs(draftSaved, `Saved draft: "  abc  "`)
      await assertCalls(draft, "1")
      await draftField.fill("")
      await readoutIs(draftSaved, "No draft saved.")
      await assertCalls(draft, "2")

      // Type on the page card, then open the dialog to mount a fresh DecisionCard with defaultNote.
      await panel.getByRole("button", { name: "Add a note or your own answer" }).click()
      await panel.getByRole("textbox", { name: "Note or your own answer", exact: true }).fill(
        "  keep me  ",
      )
      await assertCalls(panel, "1")
      await open.click()
      await focusedHeading("Release the billing fix today?").waitFor()
      const dialogNote = dialog.getByRole("textbox", {
        name: "Note or your own answer",
        exact: true,
      })
      if (await dialogNote.inputValue() !== "  keep me  ") {
        throw new Error(`expected "  keep me  ", got "${await dialogNote.inputValue()}"`)
      }
      await dialog.getByText("Your note stays in this demo too.", { exact: true }).waitFor()
      const sendOwn = dialog.getByRole("button", { name: "Send own answer", exact: true })
      if (await sendOwn.isDisabled()) throw new Error("Send own answer must be enabled")
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })

      // Reopening keeps the draft; whitespace-only stays open with send disabled and empty notice.
      await open.click()
      await focusedHeading("Release the billing fix today?").waitFor()
      await dialogNote.fill("   ")
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
      await open.click()
      await focusedHeading("Release the billing fix today?").waitFor()
      if (await dialogNote.inputValue() !== "   ") {
        throw new Error(`expected "   ", got "${await dialogNote.inputValue()}"`)
      }
      if (!await sendOwn.isDisabled()) throw new Error("Send own answer must stay disabled")
      await dialog.getByText("Answers stay in this demo; nothing is sent.", { exact: true })
        .waitFor()

      // Clearing closes the disclosure on remount.
      await dialogNote.fill("")
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
      await open.click()
      await focusedHeading("Release the billing fix today?").waitFor()
      await dialog.getByRole("button", { name: "Add a note or your own answer" })
        .and(page.locator(`[aria-expanded="false"]`))
        .waitFor()

      // Answering sends trimmed text and clears the draft when the queue cycles back.
      await dialog.getByRole("button", { name: "Add a note or your own answer" }).click()
      await dialogNote.fill("  ship it  ")
      await dialog.getByRole("button", { name: /^Release today/ }).click()
      await last.getByText("Last answer: Release today (ship it)", { exact: true }).waitFor()
      await focusedHeading("Which region should the new server run in?").waitFor()
      await dialog.getByRole("textbox", { name: "Your answer", exact: true }).fill("  Frankfurt  ")
      await dialog.getByRole("button", { name: "Send answer", exact: true }).click()
      await last.getByText(`Last answer: "Frankfurt"`, { exact: true }).waitFor()
      await focusedHeading("Renew the domain before it lapses").waitFor()
      await dialog.getByRole("button", { name: "Add a note", exact: true }).click()
      await dialog.getByRole("textbox", { name: "Note", exact: true }).fill("  renewed  ")
      await dialog.getByRole("button", { name: "Mark done", exact: true }).click()
      await last.getByText("Last answer: Marked done (renewed)", { exact: true }).waitFor()
      await focusedHeading("Release the billing fix today?").waitFor()
      await dialog.getByRole("button", { name: "Add a note or your own answer" })
        .and(page.locator(`[aria-expanded="false"]`))
        .waitFor()
    },
  },
  ...["  Frankfurt  ", ""].map((typed): Spec => ({
    name: `DecisionCard: pre-hydration ${
      typed === "" ? "clear" : "edit"
    } is picked up and reported once to onNote`,
    pageId: "ui",
    run: async (page) => {
      const { draft, draftSaved } = decisionCard(page)
      const field = draft.getByRole("textbox", { name: "Your answer", exact: true })
      let edited = false
      await beforeAndAfterHydration(page, async () => {
        if (edited) return
        edited = true
        await field.fill(typed)
      })
      await page.evaluate(() =>
        new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      )
      if (await field.inputValue() !== typed) {
        throw new Error(`expected "${typed}" after hydration, got "${await field.inputValue()}"`)
      }
      await readoutIs(
        draftSaved,
        typed === "" ? "No draft saved." : `Saved draft: "${typed}"`,
      )
      const calls = await draft.getAttribute("data-note-calls")
      if (calls !== "1") throw new Error(`expected data-note-calls "1", got "${calls}"`)
      const send = draft.getByRole("button", { name: "Send answer", exact: true })
      if (typed === "") {
        if (!await send.isDisabled()) throw new Error("Send answer must be disabled when cleared")
      } else {
        await send.click()
        await readoutIs(draftSaved, `Sent: "${typed.trim()}"`)
      }
    },
  })),
  {
    name: 'DecisionCard at 390 px: actionsPlacement="top" keeps Add a note and Mark done above ' +
      "the heading without moving Mark done, keeps 44 px targets, ignores mod+enter when hotkeys " +
      "is false, and axe passes",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const { top, topLast } = decisionCard(page)
      await top.scrollIntoViewIfNeeded()

      const heading = top.locator("h2")
      const toggle = top.getByRole("button", { name: "Add a note", exact: true })
      const done = top.getByRole("button", { name: "Mark done", exact: true })
      const more = top.getByRole("button", { name: "More", exact: true })
      await more.waitFor()

      const headingBox = (await heading.boundingBox())!
      const toggleBox = (await toggle.boundingBox())!
      const doneBox = (await done.boundingBox())!
      if (doneBox.y + doneBox.height > headingBox.y + 1) {
        throw new Error(
          `Mark done (${doneBox.y}..${
            doneBox.y + doneBox.height
          }) must sit above h2 (${headingBox.y})`,
        )
      }
      if (toggleBox.height < 44 || doneBox.height < 44) {
        throw new Error(
          `top actions must be at least 44 px tall (got ${toggleBox.height}, ${doneBox.height})`,
        )
      }
      const doneY = doneBox.y

      await toggle.click()
      const note = top.getByRole("textbox", { name: "Note", exact: true })
      await note.waitFor()
      const contextBox = (await top.locator("p[id$='-context']").boundingBox())!
      const noteBox = (await note.boundingBox())!
      if (noteBox.y < contextBox.y + contextBox.height - 1) {
        throw new Error(
          `note field (${noteBox.y}) must open below context (${contextBox.y + contextBox.height})`,
        )
      }
      const afterNoteY = (await done.boundingBox())!.y
      if (Math.abs(afterNoteY - doneY) > 0.5) {
        throw new Error(`Mark done moved from ${doneY} to ${afterNoteY} when opening note`)
      }

      await more.click()
      await top.getByRole("button", { name: "Less", exact: true }).waitFor()
      const afterUnfoldY = (await done.boundingBox())!.y
      if (Math.abs(afterUnfoldY - doneY) > 0.5) {
        throw new Error(`Mark done moved from ${doneY} to ${afterUnfoldY} when unfolding context`)
      }

      // Page card sets hotkeys={false}, so mod+enter in the open note must do nothing.
      await note.fill("  ignored  ")
      await page.keyboard.press("ControlOrMeta+Enter")
      await readoutIs(topLast, "No answer yet.")

      const axe = await axeCleanIn(page, [`[data-e2e="decision-card-top"]`])
      await top.getByRole("button", { name: "Less", exact: true }).click()
      await toggle.click()
      return axe
    },
  },
  {
    name: 'DecisionCard at 1440 px: actionsPlacement="top" shares the first line with kind ' +
      "and position and keeps Mark done still when opening the note or unfolding context",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const { top } = decisionCard(page)
      await top.scrollIntoViewIfNeeded()

      const badge = top.locator("header").getByText("To-do", { exact: true })
      const toggle = top.getByRole("button", { name: "Add a note", exact: true })
      const done = top.getByRole("button", { name: "Mark done", exact: true })
      const heading = top.locator("h2")
      const more = top.getByRole("button", { name: "More", exact: true })
      await more.waitFor()

      const badgeBox = (await badge.boundingBox())!
      const toggleBox = (await toggle.boundingBox())!
      const doneBox = (await done.boundingBox())!
      const headingBox = (await heading.boundingBox())!
      const badgeMid = badgeBox.y + badgeBox.height / 2
      const doneMid = doneBox.y + doneBox.height / 2
      if (Math.abs(badgeMid - doneMid) > 6) {
        throw new Error(`Mark done mid ${doneMid} must align with badge mid ${badgeMid}`)
      }
      if (doneBox.x <= toggleBox.x) {
        throw new Error(`Mark done (${doneBox.x}) must sit after Add a note (${toggleBox.x})`)
      }
      if (doneBox.y + doneBox.height > headingBox.y + 1) {
        throw new Error(`Mark done must sit above h2 (${headingBox.y})`)
      }
      const doneY = doneBox.y
      await toggle.click()
      await more.click()
      await top.getByRole("button", { name: "Less", exact: true }).waitFor()
      const afterY = (await done.boundingBox())!.y
      if (Math.abs(afterY - doneY) > 0.5) {
        throw new Error(`Mark done moved from ${doneY} to ${afterY}`)
      }
    },
  },
  {
    name: "DecisionCard: wrapped context shows More before paint, guardMs ignores click and " +
      "hotkeys (e, 1, mod+enter) until elapsed while n and More work, clears its timer on " +
      "unmount, and mod+enter submits the trimmed note on a to-do unless pending",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const { topOpen, topLast, topDialog, pending } = decisionCard(page)

      const releaseTodoGuard = await holdTimer(page, 350)
      await topOpen.click()
      await topDialog.locator("h2:focus").filter({ hasText: "Renew the domain before it lapses" })
        .waitFor()

      const done = topDialog.getByRole("button", { name: "Mark done", exact: true })
      if (await done.isDisabled()) throw new Error("Mark done must not be disabled during guardMs")

      // During the guard, clicks and answer hotkeys are ignored; n and More still work.
      await done.click()
      await page.keyboard.press("e")
      await readoutIs(topLast, "No answer yet.")
      await page.keyboard.press("n")
      const note = topDialog.getByRole("textbox", { name: "Note", exact: true })
      await note.and(page.locator(":focus")).waitFor()
      await note.fill("  checked  ")
      await page.keyboard.press("ControlOrMeta+Enter")
      await readoutIs(topLast, "No answer yet.")
      await topDialog.getByRole("button", { name: "More", exact: true }).click()
      await topDialog.getByRole("button", { name: "Less", exact: true }).waitFor()

      await releaseTodoGuard()
      // Watch item 2 mount inside the already-open dialog and confirm More renders before paint.
      await page.evaluate(() => {
        const state = globalThis as { e2eMoreBeforePaint?: boolean }
        delete state.e2eMoreBeforePaint
        const observer = new MutationObserver(() => {
          const dialog = document.querySelector(`[data-e2e="decision-card-top-dialog"]`)
          const paragraph = dialog?.querySelector("p[data-folded]")
          if (!dialog || !paragraph?.textContent?.includes("second charge")) return
          observer.disconnect()
          requestAnimationFrame(() => {
            state.e2eMoreBeforePaint = Array.from(dialog.querySelectorAll("button"))
              .some((button) => button.textContent?.trim() === "More")
          })
        })
        observer.observe(document.body, { childList: true, subtree: true })
      })
      const releaseDecisionGuard = await holdTimer(page, 350)
      await note.focus()
      await page.keyboard.press("ControlOrMeta+Enter")
      await topLast.getByText("Last answer: Marked done (checked)", { exact: true }).waitFor()
      await topDialog.locator("h2:focus").filter({ hasText: "Release the billing fix today?" })
        .waitFor()
      const moreBeforePaint = await page.evaluate(() =>
        new Promise<boolean | undefined>((resolve) =>
          requestAnimationFrame(() =>
            resolve((globalThis as { e2eMoreBeforePaint?: boolean }).e2eMoreBeforePaint)
          )
        )
      )
      if (moreBeforePaint !== true) {
        throw new Error(`expected More before first paint, got ${moreBeforePaint}`)
      }

      // Guard also blocks option clicks and number hotkeys on a decision card.
      await blur(page)
      await page.keyboard.press("1")
      await topDialog.getByRole("button", { name: /^Release today/ }).click()
      await readoutIs(topLast, "Last answer: Marked done (checked)")

      await releaseDecisionGuard()
      await blur(page)
      await page.keyboard.press("1")
      await topLast.getByText("Last answer: Release today", { exact: true }).waitFor()
      await topDialog.locator("h2:focus").filter({ hasText: "Renew the domain before it lapses" })
        .waitFor()
      await page.keyboard.press("Escape")
      await topDialog.waitFor({ state: "detached" })

      // Unmounting during guardMs clears the scheduled timer.
      await page.evaluate(() => {
        const state = globalThis as {
          e2eTimerCleared?: boolean
          e2eRestoreTimers?: () => void
        }
        state.e2eTimerCleared = false
        const realSet = globalThis.setTimeout
        const realClear = globalThis.clearTimeout
        const sentinel = 987654
        globalThis.setTimeout = ((handler: TimerHandler, ms?: number, ...rest: unknown[]) =>
          ms === 350 && typeof handler === "function"
            ? sentinel
            : realSet(handler, ms, ...rest)) as typeof globalThis.setTimeout
        globalThis.clearTimeout = ((id?: number) => {
          if (id === sentinel) {
            state.e2eTimerCleared = true
          }
          return realClear(id)
        }) as typeof globalThis.clearTimeout
        state.e2eRestoreTimers = () => {
          globalThis.setTimeout = realSet
          globalThis.clearTimeout = realClear
        }
      })
      try {
        await topOpen.click()
        await topDialog.locator("h2:focus").waitFor()
        await page.keyboard.press("Escape")
        await topDialog.waitFor({ state: "detached" })
        const cleared = await page.evaluate(() =>
          (globalThis as { e2eTimerCleared?: boolean }).e2eTimerCleared
        )
        if (cleared !== true) throw new Error("guardMs timer must be cleared on unmount")
      } finally {
        await page.evaluate(() =>
          (globalThis as { e2eRestoreTimers?: () => void }).e2eRestoreTimers?.()
        )
      }

      // While pending, mod+enter on a to-do with an open note is ignored.
      await pending.check()
      const releasePendingGuard = await holdTimer(page, 350)
      await topOpen.click()
      await topDialog.locator("h2:focus").waitFor()
      await releasePendingGuard()
      await page.keyboard.press("n")
      const pendingNote = topDialog.getByRole("textbox", { name: "Note", exact: true })
      await pendingNote.and(page.locator(":focus")).waitFor()
      await pendingNote.fill("blocked")
      await page.keyboard.press("ControlOrMeta+Enter")
      await readoutIs(topLast, "Last answer: Release today")
      await page.keyboard.press("Escape")
      await topDialog.waitFor({ state: "detached" })
      await pending.uncheck()
    },
  },
]
