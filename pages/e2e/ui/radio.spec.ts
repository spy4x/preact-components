import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { firstLineSpec } from "./shared.ts"

/** Each width the rows are measured at, with the least height a row must reach there. */
const ROW_HEIGHTS = [
  { width: 390, least: 44 },
  { width: 1024, least: 36 },
] as const

/** What {@link readLayout} measures on the guide page. */
interface Layout {
  /** One line per Checkbox, Radio and RadioGroup label: its text's offset and gap from the box. */
  rows: string[]
  /** The lines of `rows` that break the rule, plus the group line when it does. */
  bad: string[]
  /** The RadioGroup's legend-to-first-option space and the space between options. */
  group: string
  /** Each RadioGroup row's height, in px. */
  heights: number[]
  /** Each labelled Checkbox row's height on the Checkbox card, round boxes included, in px. */
  checkboxHeights: number[]
}

/**
 * Reads how Checkbox, Radio and RadioGroup lay out: each label's text centred on its control and
 * 8 px (the `sm` gap) from it, the group's first option 8 px under the legend, the options touching
 * (no gap, each row's padding spaces them), each group row at least `least` px tall, and each
 * one-line labelled Checkbox row exactly `least` px tall.
 */
function readLayout(page: Page, least: number): Promise<Layout> {
  return page.evaluate((least) => {
    const rows: string[] = []
    const bad: string[] = []
    for (
      const label of document.querySelectorAll(
        "#demo-Checkbox label, #demo-Radio label, #demo-RadioGroup label",
      )
    ) {
      const control = label.querySelector("input.pc-checkbox, input.pc-radio")
      // A wrapped label centres its control on its first line, not on all its lines:
      // `firstLineSpec` measures it.
      if (!control || !label.lastChild || control.matches("[data-e2e=wrapped-label]")) continue
      const range = document.createRange()
      range.setStartAfter(control)
      range.setEndAfter(label.lastChild)
      const text = range.getBoundingClientRect()
      const box = control.getBoundingClientRect()
      const offCentre = (text.top + text.height / 2) - (box.top + box.height / 2)
      const gap = text.left - box.right
      const row = `${label.closest("[id^=demo-]")?.id} ${label.textContent?.trim()}: ` +
        `centre ${offCentre.toFixed(1)}px, gap ${gap.toFixed(1)}px`
      rows.push(row)
      if (Math.abs(offCentre) > 1 || Math.abs(gap - 8) > 0.5) bad.push(row)
    }
    const fieldset = document.querySelector("#demo-RadioGroup fieldset")
    const legend = fieldset?.querySelector("legend")?.getBoundingClientRect()
    if (!fieldset || !legend) throw new Error("the RadioGroup card has no fieldset with a legend")
    const options = [...fieldset.querySelectorAll("label")].map((label) =>
      label.getBoundingClientRect()
    )
    const between = options.slice(1).map((option, index) => option.top - options[index].bottom)
    const first = options[0].top - legend.bottom
    const heights = options.map((option) => option.height)
    const group = `legend to first option ${first.toFixed(1)}px, between options ` +
      `${between.map((gap) => gap.toFixed(1)).join(", ")}px, rows ${heights.join(", ")}px`
    if (
      Math.abs(first - 8) > 0.5 || between.some((gap) => Math.abs(gap) > 0.5) ||
      heights.length !== 3 || heights.some((height) => height < least)
    ) bad.push(group)
    const checkboxHeights = [...document.querySelectorAll("#demo-Checkbox label")]
      .filter((label) =>
        label.querySelector("input[type=checkbox]:not([data-e2e=wrapped-label])") &&
        label.textContent?.trim()
      )
      .map((label) => label.getBoundingClientRect().height)
    // Exactly `least`: each demo label is one line, and a phone's 44 px padding kept past `sm`
    // would still pass an "at least 36 px" test.
    if (
      checkboxHeights.length !== 4 ||
      checkboxHeights.some((height) => Math.abs(height - least) > 0.5)
    ) {
      bad.push(`Checkbox rows ${checkboxHeights.join(", ")}px`)
    }
    return { rows, bad, group, heights, checkboxHeights }
  }, least)
}

/**
 * `RadioGroup` and its `Radio` rows, and the labelled `Checkbox` rows: every row is a tap target,
 * a radio row at least and a one-line Checkbox row exactly 44 px tall on a phone and 36 px from
 * `sm`, the radio rows touch with the first 8 px under
 * the legend, Checkbox and Radio centre their label on the control 8 px from it, a click on the
 * label text picks the choice, a click in a Checkbox row's bottom padding toggles it, and axe
 * passes on the RadioGroup card in both palettes.
 */
function radioSpecs(): Spec[] {
  const card = (page: Page) => page.locator("#demo-RadioGroup")
  return [
    ...ROW_HEIGHTS.map(({ width, least }): Spec => ({
      name:
        `RadioGroup and Checkbox: at ${width} px each RadioGroup row is at least ${least} px tall and each labelled Checkbox row exactly ${least} px, the radio rows touch 8 px under the legend, Checkbox and Radio centre their label 8 px from the control, a click on the radio label text picks it, and a click in a Checkbox row's bottom padding toggles it`,
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width, height: 900 })
        const group = card(page).getByRole("group", { name: "Notification method" })
        await group.getByRole("radio", { name: "Email", checked: true }).waitFor()
        const layout = await readLayout(page, least)
        if (layout.rows.length < 4 || layout.bad.length > 0) {
          throw new Error(layout.bad.join("; ") || `only ${layout.rows.length} labels found`)
        }

        await group.getByText("Phone (SMS)").click()
        await group.getByRole("radio", { name: "Phone (SMS)", checked: true }).waitFor()

        // 2 px above the row's bottom edge: inside the label's padding, below the text and the box.
        const checkboxCard = page.locator("#demo-Checkbox")
        const row = checkboxCard.locator("label", { hasText: "Show archived rows" })
        const rowBox = await row.boundingBox()
        if (!rowBox) throw new Error("the Checkbox card has no Show archived rows label")
        const box = checkboxCard.getByRole("checkbox", { name: "Show archived rows" })
        const before = await box.isChecked()
        await row.click({ position: { x: 40, y: rowBox.height - 2 } })
        await checkboxCard.getByRole("checkbox", { name: "Show archived rows", checked: !before })
          .waitFor()
        return `${layout.group}; Checkbox rows ${layout.checkboxHeights.join(", ")}px`
      },
    })),
    {
      name:
        "RadioGroup: an uncontrolled group keeps the visitor's pick while a sibling field re-renders the form, and the form posts it",
      pageId: "ui",
      run: async (page) => {
        const form = card(page).locator(`[data-e2e="radio-group-form"]`)
        const group = form.getByRole("group", { name: "Delivery speed" })
        await group.getByRole("radio", { name: "Standard", checked: true }).waitFor()
        await group.getByText("Express").click()
        await group.getByRole("radio", { name: "Express", checked: true }).waitFor()
        // Each keystroke writes the note's signal, which re-renders the form and the group in it.
        await form.getByLabel("Note for the courier").pressSequentially("Ring twice")
        const state = await form.evaluate((element) => ({
          checked: element.querySelector<HTMLInputElement>("input[type=radio]:checked")?.value,
          posted: new FormData(element as HTMLFormElement).get("guide-radio-speed"),
        }))
        if (state.checked !== "express" || state.posted !== "express") {
          throw new Error(
            `after typing, the checked radio is ${state.checked} and the form posts ${state.posted}`,
          )
        }
        await form.getByRole("button", { name: "Save" }).click()
        await form.getByText("posted speed: express").waitFor()
        return "Express stays checked and posted after 10 keystrokes"
      },
    },
    ...(["light", "dark"] as const).map((colorScheme): Spec => ({
      name:
        `RadioGroup: axe finds no violation on the card, text colour contrast included, ${colorScheme}`,
      pageId: "ui",
      colorScheme,
      run: async (page) => {
        await card(page).getByRole("radio", { name: "Email", checked: true }).waitFor()
        return await axeCleanIn(page, ["#demo-RadioGroup"])
      },
    })),
  ]
}

export const specs: readonly Spec[] = [
  ...radioSpecs(),
  // The Checkbox card is measured here too, as `readLayout` does: it shares the label layout.
  firstLineSpec("Radio"),
  firstLineSpec("Checkbox"),
]
