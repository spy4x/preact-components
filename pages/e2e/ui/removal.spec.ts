import { AxeBuilder } from "@axe-core/playwright"
import type { Locator, Page } from "playwright-core"
import type { Spec } from "../runner.ts"

/** The parts of the `ErrorState` card's removal demo a spec drives. */
function removalDemo(page: Page) {
  const demo = page.locator(`#demo-ErrorState [data-e2e="removal-demo"]`)
  const dialog = page.locator(`[data-e2e="removal-dialog"]`)
  const error = dialog.locator(`[data-e2e="removal-error"]`)
  const open = (name: string) => demo.getByRole("button", { name: `Remove ${name}`, exact: true })
  const controls = demo.locator(`[data-e2e="removal-test-controls"]`)
  return {
    controls,
    /**
     * Opens the collapsed "Test controls" disclosure, unless it is open already. Every control
     * below except "Refuse the next removal" and "Bring everyone back" lives inside it.
     */
    showTestControls: async () => {
      if (await controls.evaluate((details) => (details as HTMLDetailsElement).open)) return
      await controls.locator("summary").click()
      await controls.and(page.locator("details[open]")).waitFor()
    },
    dialog,
    error,
    open,
    reset: demo.locator(`[data-e2e="removal-reset"]`),
    keep: dialog.locator(`[data-e2e="confirm-dialog-cancel"]`),
    /** The button that takes Grace off the list with no removal running. */
    leave: demo.locator(`[data-e2e="removal-leave"]`),
    /** The button that ends a request left running by "Take the row at once". */
    end: demo.locator(`[data-e2e="removal-end"]`),
    /** Ticks one of the demo's checkboxes; one under "Test controls" needs them shown first. */
    tick: (name: string) => demo.getByRole("checkbox", { name }).check(),
    /** Picks what each row starts with. Needs the test controls shown first. */
    startRowsWith: (name: string) => demo.getByRole("radio", { name }).check(),
    /**
     * Waits for the demo's last line to read this. The demo writes it from an effect that runs
     * after the hook's, so once it shows, the hook has done all it does for that state. Needs the
     * test controls shown first.
     */
    settledIs: (text: string) =>
      demo.locator(`[data-e2e="removal-settled"]`).getByText(text, { exact: true }).waitFor(),
    /** Waits for the focus to be on one element. */
    focusIsOn: (target: Locator) => target.and(page.locator(":focus")).waitFor(),
    /**
     * Opens a row's dialog and confirms the removal. The row's button is pressed with Enter, as a
     * keyboard user does, so the press does not depend on where the pointer lands: a click whose
     * release lands off the button, because the page scrolled or moved after the press, activates
     * nothing, and the dialog never opens.
     */
    confirm: async (name: string) => {
      await open(name).press("Enter")
      await dialog.locator(`[data-e2e="confirm-dialog-confirm"]`).click()
    },
    /** Waits for the dialog to be gone with its row, and for the focus to be on one element. */
    removedWithFocusOn: async (target: Locator) => {
      await dialog.waitFor({ state: "detached" })
      await target.and(page.locator(":focus")).waitFor()
    },
  }
}

/** `ErrorState` with `focusOnAppear`, `useFreshError` and `useFocusAfterRemoval`, on one list. */
function removalSpecs(): Spec[] {
  return [
    {
      name:
        "ErrorState card: the test controls start folded away, with the refusal checkbox and the fallback button in view",
      pageId: "ui",
      run: async (page) => {
        const { controls, reset, showTestControls } = removalDemo(page)
        const demo = page.locator(`#demo-ErrorState [data-e2e="removal-demo"]`)
        await demo.getByRole("checkbox", { name: "Refuse the next removal" }).waitFor()
        await reset.waitFor()
        if (await controls.evaluate((details) => (details as HTMLDetailsElement).open)) {
          throw new Error("the test controls are open on load")
        }
        const skip = demo.getByRole("checkbox", { name: "Skip earlier rows" })
        await skip.waitFor({ state: "hidden" })
        await showTestControls()
        await skip.waitFor()
      },
    },
    {
      name:
        "ErrorState with focusOnAppear: a refusal that appears in the dialog that asked takes focus, and axe passes the dialog",
      pageId: "ui",
      run: async (page) => {
        const { error, tick, confirm } = removalDemo(page)
        await tick("Refuse the next removal")
        await confirm("Ada")
        await error.filter({ hasText: "Ada could not be removed." }).and(page.locator(":focus"))
          .waitFor()
        const { violations } = await new AxeBuilder({ page }).include("dialog[open]").analyze()
        if (violations.length > 0) {
          throw new Error(`axe on the open dialog: ${violations.map(({ id }) => id).join(", ")}`)
        }
      },
    },
    {
      name: "ErrorState with focusOnAppear: a second refusal with another text takes focus again",
      pageId: "ui",
      run: async (page) => {
        const { dialog, error, tick, confirm, focusIsOn } = removalDemo(page)
        const again = dialog.locator(`[data-e2e="confirm-dialog-confirm"]`)
        await tick("Refuse the next removal")
        await confirm("Ada")
        await focusIsOn(error.filter({ hasText: "Ada could not be removed." }))
        // The first refusal stays on the page while the second attempt runs, so the alert never
        // disappears: only its text changes.
        await again.click()
        await focusIsOn(error.filter({ hasText: "Ada still could not be removed." }))
      },
    },
    {
      name:
        "useFreshError: a dialog opened again does not show the last refusal, and shows the next one although its text is the same",
      pageId: "ui",
      run: async (page) => {
        const { dialog, error, open, keep, tick, confirm } = removalDemo(page)
        await tick("Refuse the next removal")
        await confirm("Ada")
        await error.waitFor()
        await keep.click()
        await dialog.waitFor({ state: "detached" })

        await open("Ada").click()
        await dialog.waitFor()
        // The dialog and its error come from one render, so an error that is shown is there now.
        if (await error.count() !== 0) throw new Error("the dialog opened on the last refusal")

        await dialog.locator(`[data-e2e="confirm-dialog-confirm"]`).click()
        await error.filter({ hasText: "Ada could not be removed." }).waitFor()
      },
    },
    {
      name:
        "useFocusAfterRemoval: a removed row hands focus to the row that took its place, the last row to the one before it, and the only row to the fallback",
      pageId: "ui",
      run: async (page) => {
        const { open, reset, confirm, removedWithFocusOn } = removalDemo(page)
        await confirm("Grace")
        await removedWithFocusOn(open("Linus"))
        await confirm("Linus")
        await removedWithFocusOn(open("Ada"))
        await confirm("Ada")
        await removedWithFocusOn(reset)
      },
    },
    {
      name:
        "useFocusAfterRemoval with earlier off: the last of several rows hands focus to the fallback, past the rows before it",
      pageId: "ui",
      run: async (page) => {
        const { reset, showTestControls, tick, confirm, removedWithFocusOn } = removalDemo(page)
        await showTestControls()
        await tick("Skip earlier rows")
        await confirm("Linus")
        await removedWithFocusOn(reset)
      },
    },
    {
      name:
        "useFocusAfterRemoval: a row taken off the list while its request still runs hands focus on at once, and the end of the request moves nothing more",
      pageId: "ui",
      run: async (page) => {
        const {
          open,
          end,
          showTestControls,
          tick,
          confirm,
          removedWithFocusOn,
          settledIs,
          focusIsOn,
        } = removalDemo(page)
        await showTestControls()
        await tick("Take the row at once")
        await confirm("Grace")
        await removedWithFocusOn(open("Linus"))
        await settledIs("on the list: Ada, Linus · removing Grace")
        // The person moves on: the click puts focus on this button, and there it must stay.
        await end.click()
        await settledIs("on the list: Ada, Linus · removing nobody")
        await focusIsOn(end)
      },
    },
    {
      name:
        "useFocusAfterRemoval: a person who moved on to another control while the request ran keeps focus there when the row leaves",
      pageId: "ui",
      run: async (page) => {
        const { dialog, end, open, showTestControls, tick, confirm, settledIs, focusIsOn } =
          removalDemo(page)
        await showTestControls()
        await tick("Close the dialog and hold the request")
        await confirm("Grace")
        await dialog.waitFor({ state: "detached" })
        await focusIsOn(open("Grace"))
        await tick("Take the row at once")
        await open("Grace").press("Enter")
        if (await dialog.count()) throw new Error("Grace’s pending removal reopened the dialog")
        // The person moves on: the click puts focus on this button, and there it must stay.
        await end.click()
        await settledIs("on the list: Ada, Linus · removing nobody")
        await focusIsOn(end)
      },
    },
    {
      name:
        "useFocusAfterRemoval: a row that leaves by itself, after its removal was refused, moves nothing",
      pageId: "ui",
      run: async (page) => {
        const {
          dialog,
          error,
          keep,
          leave,
          showTestControls,
          tick,
          confirm,
          settledIs,
          focusIsOn,
        } = removalDemo(page)
        await showTestControls()
        await tick("Refuse the next removal")
        await confirm("Grace")
        await error.waitFor()
        await keep.click()
        await dialog.waitFor({ state: "detached" })
        await leave.click()
        await settledIs("on the list: Ada, Linus · removing nobody")
        await focusIsOn(leave)
      },
    },
    {
      name:
        "useFocusAfterRemoval with a target: the control the caller picks takes focus, not the link the row starts with",
      pageId: "ui",
      run: async (page) => {
        const { open, showTestControls, startRowsWith, confirm, removedWithFocusOn } = removalDemo(
          page,
        )
        await showTestControls()
        await startRowsWith("A link")
        await confirm("Grace")
        await removedWithFocusOn(open("Linus"))
      },
    },
    {
      name:
        "useFocusAfterRemoval: a hidden field at the start of a row is passed over for the row's button",
      pageId: "ui",
      run: async (page) => {
        const { open, showTestControls, startRowsWith, confirm, removedWithFocusOn } = removalDemo(
          page,
        )
        await showTestControls()
        await startRowsWith("A hidden field")
        await confirm("Grace")
        await removedWithFocusOn(open("Linus"))
      },
    },
    {
      name:
        "useFocusAfterRemoval: a row whose control does not take focus is passed over for another row, and for the fallback when no row is left",
      pageId: "ui",
      run: async (page) => {
        const { open, reset, showTestControls, startRowsWith, confirm, removedWithFocusOn } =
          removalDemo(page)
        await showTestControls()
        // Linus's row starts with a button that is not shown, which the default target picks.
        await startRowsWith("A button that is not shown")
        await confirm("Grace")
        await removedWithFocusOn(open("Ada"))
        await confirm("Ada")
        await removedWithFocusOn(reset)
      },
    },
    {
      name:
        "useFocusAfterRemoval: a disabled button at the start of a row is passed over for the row's enabled button",
      pageId: "ui",
      run: async (page) => {
        const { open, showTestControls, startRowsWith, confirm, removedWithFocusOn } = removalDemo(
          page,
        )
        await showTestControls()
        await startRowsWith("A button that cannot be pressed")
        await confirm("Grace")
        await removedWithFocusOn(open("Linus"))
      },
    },
  ]
}

export const specs: readonly Spec[] = [
  ...removalSpecs(),
]
