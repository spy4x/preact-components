import { Buffer } from "node:buffer"
import type { Locator, Page } from "playwright-core"
import { CONTRAST_HELPERS } from "../../checks/harness.ts"
import { REPAINTED_DANGER } from "../../checks/ui/shared.ts"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

/** One required control of the Field card's order form, and how a spec fills it. */
interface RequiredControl {
  /** The control's name in the spec's own name. */
  name: string
  /** `id` of the element the browser focuses when it refuses the submit for this control. */
  focusId: string
  /** Gives the control a value. */
  fill: (form: Locator) => Promise<void>
}

const REQUIRED_CONTROLS: readonly RequiredControl[] = [
  {
    name: "MoneyInput",
    focusId: "guide-required-price",
    fill: (form) => form.locator("#guide-required-price").fill("12"),
  },
  {
    name: "TagInput",
    focusId: "guide-required-tags",
    // A comma ends the tag, so the text field is empty again while the field holds a chip.
    fill: async (form) => {
      await form.locator("#guide-required-tags").pressSequentially("work,")
      await form.getByRole("button", { name: "Remove tag work", exact: true }).waitFor()
    },
  },
  {
    name: "Combobox",
    focusId: "guide-required-city",
    fill: async (form) => {
      await form.locator("#guide-required-city").click()
      await form.getByRole("option", { name: "Lisbon", exact: true }).click()
    },
  },
  {
    name: "RadioGroup",
    focusId: "guide-required-plan-0",
    fill: (form) => form.getByRole("radio", { name: "Express", exact: true }).check(),
  },
]

/** A required `Field` around each control that enforces `required` in its own way. */
function requiredFieldSpecs(): Spec[] {
  const blocked = REQUIRED_CONTROLS.map((control): Spec => ({
    name:
      `Field required around ${control.name}: a submit with only that field empty is refused and focus goes to it, and the same submit goes through once it has a value`,
    pageId: "ui",
    run: async (page) => {
      const form = page.locator(`[data-e2e="required-form"]`)
      const submits = form.locator(`[data-e2e="required-submits"]`)
      const submit = form.locator(`[data-e2e="required-submit"]`)
      await form.locator(`[data-e2e="required-reset"]`).click()
      for (const other of REQUIRED_CONTROLS) {
        if (other !== control) await other.fill(form)
      }
      await submit.click()
      // The browser focuses the first control it refuses, and only an invalid one.
      await form.locator(`#${control.focusId}:invalid:focus`).waitFor()
      const refused = (await submits.textContent())?.trim()
      if (refused !== "submits: 0") throw new Error(`a refused submit left "${refused}"`)
      await control.fill(form)
      await submit.click()
      await submits.getByText("submits: 1", { exact: true }).waitFor()
    },
  }))
  /** The form of required fields, reset, with every control but `empty` filled. */
  const formWithOneEmpty = async (page: Page, empty: string) => {
    const form = page.locator(`[data-e2e="required-form"]`)
    await form.locator(`[data-e2e="required-reset"]`).click()
    for (const other of REQUIRED_CONTROLS) {
      if (other.name !== empty) await other.fill(form)
    }
    const control = form.locator(
      `#${REQUIRED_CONTROLS.find(({ name }) => name === empty)!.focusId}`,
    )
    /** The browser refused the submit at the control, and the count of submits is still `count`. */
    const refusedAt = async (count: number) => {
      await control.and(form.locator(":invalid:focus")).waitFor()
      const text = (await form.locator(`[data-e2e="required-submits"]`).textContent())?.trim()
      if (text !== `submits: ${count}`) throw new Error(`a refused submit left "${text}"`)
    }
    const submittedTimes = (count: number) =>
      form.locator(`[data-e2e="required-submits"]`)
        .getByText(`submits: ${count}`, { exact: true }).waitFor()
    return {
      form,
      control,
      refusedAt,
      submittedTimes,
      submit: form.locator(`[data-e2e="required-submit"]`),
      // A submit that takes focus nowhere, so the text typed in the control is still there when
      // the browser validates: a click on the button would blur the control first.
      submitInPlace: () => form.evaluate((node) => (node as HTMLFormElement).requestSubmit()),
    }
  }
  return [
    ...blocked,
    {
      name:
        "Field required around MoneyInput: Enter in a field that holds only spaces submits nothing",
      pageId: "ui",
      run: async (page) => {
        const { control, refusedAt, submittedTimes } = await formWithOneEmpty(page, "MoneyInput")
        await control.pressSequentially("   ")
        await control.press("Enter")
        await refusedAt(0)
        // A second submit proves the first one counted nothing, even if it was slow to show.
        await control.pressSequentially("12")
        await control.press("Enter")
        await submittedTimes(1)
      },
    },
    {
      name:
        "Field required around TagInput: whitespace-only text is refused, typed text commits on submit, and a submit after the last tag is removed is refused",
      pageId: "ui",
      run: async (page) => {
        const { form, control, refusedAt, submittedTimes, submit, submitInPlace } =
          await formWithOneEmpty(page, "TagInput")
        await control.pressSequentially("   ")
        await submitInPlace()
        await refusedAt(0)
        await control.fill("")
        await control.pressSequentially("draft")
        await submitInPlace()
        const remove = form.getByRole("button", { name: "Remove tag draft", exact: true })
        await remove.waitFor()
        await submittedTimes(1)
        await remove.click()
        await remove.waitFor({ state: "detached" })
        await submit.click()
        await refusedAt(1)
      },
    },
    {
      name:
        "Field required around Combobox: a typed query that chose nothing is refused, and so is a submit after the selection is cleared",
      pageId: "ui",
      run: async (page) => {
        const { form, control, refusedAt, submittedTimes, submit, submitInPlace } =
          await formWithOneEmpty(page, "Combobox")
        await control.pressSequentially("Lis")
        await submitInPlace()
        await refusedAt(0)
        await form.getByRole("option", { name: "Lisbon", exact: true }).click()
        await submit.click()
        await submittedTimes(1)
        await form.getByRole("button", { name: "Clear selection", exact: true }).click()
        await submit.click()
        await refusedAt(1)
      },
    },
    {
      name:
        "Field around Combobox: an error under it marks the input invalid and describes it, and axe passes the form of required fields",
      pageId: "ui",
      run: async (page) => {
        const form = page.locator(`[data-e2e="required-form"]`)
        const city = form.locator("#guide-required-city")
        await city.click()
        await form.getByRole("option", { name: "Atlantis", exact: true }).click()
        await form.locator("#guide-required-city-error")
          .getByText("We do not ship to Atlantis", { exact: true }).waitFor()
        await city.and(
          page.locator(`[aria-invalid="true"][aria-describedby~="guide-required-city-error"]`),
        ).waitFor()
        await axeCleanIn(page, `[data-e2e="required-form"]`)
      },
    },
  ]
}

export const specs: readonly Spec[] = [
  {
    name: "Field: the required marker follows the last word of a wrapped label",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 360, height: 800 })
      const label = page.locator('label[for="guide-email"]')
      await label.evaluate(async (node) => {
        const text = document.createTreeWalker(node, NodeFilter.SHOW_TEXT).nextNode()
        const marker = node.querySelector('[aria-hidden="true"]')
        if (!text || marker?.textContent !== "*") {
          throw new Error("Missing label or required marker")
        }
        text.textContent = "Электронная почта для нового приглашения в команду"
        await document.fonts.ready
        const range = document.createRange()
        range.selectNodeContents(text)
        const lines = range.getClientRects()
        if (lines.length < 2) throw new Error("The label did not wrap")
        const last = lines[lines.length - 1]
        const star = marker.getBoundingClientRect()
        const gap = star.left - last.right
        if (Math.abs(star.top - last.top) > 1 || gap <= 0 || gap > 6) {
          throw new Error(
            `Required marker is ${gap}px after and ${star.top - last.top}px below the last line`,
          )
        }
      })
      await axeCleanIn(page, "#demo-Field")
    },
  },
  {
    name: "Field: error messages follow --color-danger and reach 4.5:1 in light, dark and ink",
    pageId: "ui",
    run: async (page, operation) => {
      await page.locator("#guide-email").fill("not-an-address")
      await page.locator("#guide-email-error").filter({ hasText: /\S/ }).waitFor()
      const edit = page.locator('#demo-InlineEdit [data-e2e="inline-edit-fail"]')
      await edit.getByRole("button").press("Enter")
      await edit.locator("input").fill("Contrast")
      await edit.locator("input").press("Enter")
      await edit.getByRole("alert").filter({ hasText: /\S/ }).waitFor()
      await page.mouse.move(0, 0)
      await axeCleanIn(page, "#demo-Field")
      // An empty rejection region carries no error class, so refuse a file before measuring it.
      await page.locator("#guide-file-input").setInputFiles({
        name: "notes.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("notes"),
      })
      await page.locator("#guide-file-input-rejection").filter({ hasText: /\S/ }).waitFor()

      // One style change per browser round trip. The runner closes this isolated context
      // even if a palette fails, so no subsequent check inherits the repaint or invalid email.
      for (const palette of ["light", "dark", "ink", "repainted dark", "repainted light"]) {
        operation(`measuring ${palette} error messages`)
        const repaint = palette.startsWith("repainted")
        await page.evaluate(`(async () => {
          ${CONTRAST_HELPERS}
          const root = document.documentElement
          root.classList.toggle("dark", ${!palette.endsWith("light")})
          if (${palette === "ink"}) root.setAttribute("data-theme", "ink")
          else root.removeAttribute("data-theme")
          if (${repaint}) root.style.setProperty("--color-danger", "${REPAINTED_DANGER}")

          const messages = [
            "#guide-email-error",
            "#guide-toggle-error-error",
            // FileInput's rejection region carries the same classes as its error paragraph.
            "#guide-file-input-rejection",
            '#demo-InlineEdit [data-e2e="inline-edit-fail"] [role="alert"]',
          ].map((selector) => {
            const element = document.querySelector(selector)
            if (!element) throw new Error("Missing error message " + selector)
            return element
          })
          await Promise.all(messages.flatMap((element) =>
            element.getAnimations().map((animation) => animation.finished.catch(() => {}))
          ))
          const token = (name) => {
            const probe = document.createElement("div")
            probe.style.backgroundColor = "var(" + name + ")"
            document.body.append(probe)
            const color = paint(getComputedStyle(probe).backgroundColor)
            probe.remove()
            return color
          }
          const danger = ${repaint ? `paint("${REPAINTED_DANGER}")` : 'token("--color-danger")'}
          const surfaces = ["--color-canvas", "--color-surface"]
          if (${palette === "ink"}) surfaces.push("--color-surface-rail", "--color-surface-active")
          for (const element of messages) {
            const color = getComputedStyle(element).color
            const text = paint(color)
            const label = "${palette} " + (element.id || "InlineEdit") + " " + color
            if (!text.every((channel, i) => channel === danger[i])) {
              throw new Error(label + " does not follow --color-danger")
            }
            if (${repaint}) continue
            const ratios = [seenRatio(element), ...surfaces.map((name) => ratio(text, token(name)))]
            if (!(Math.min(...ratios) >= 4.5)) {
              throw new Error(label + " below 4.5:1 against backdrop/" + surfaces.join("/") +
                ": " + ratios.join("/"))
            }
          }
        })()`)
      }
      await edit.locator("input").press("Escape")
      await edit.getByRole("button").waitFor()
    },
  },
  {
    name: "Field: a required field's control is required to the browser, and no other is",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-Field")
      // The demo's `Input` carries no `required` of its own: only its `Field` does.
      const email = card.locator("#guide-email")
      await email.and(page.locator(":required")).waitFor()
      await card.locator("#guide-name").and(page.locator(":optional")).waitFor()
      await email.fill("")
      if (!await email.evaluate((input: HTMLInputElement) => input.validity.valueMissing)) {
        throw new Error("the browser accepts the required field left empty")
      }
    },
  },
  {
    // #2039: a live region added together with its text is commonly not announced, so the error
    // must arrive in a region that was already on the page.
    name:
      "Field: an error that appears is written into the live region that was already on the page, and only then describes the control",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-Field")
      const email = card.locator("#guide-email")
      await email.fill("ada@example.com")
      await email.and(page.locator(`[aria-describedby="guide-email-hint"]`)).waitFor()
      // The Field's own error region: a child of the Field's root, next to the control's block.
      const region = await email
        .locator(`xpath=ancestor::div[p[@aria-live="polite"]][1]/p[@aria-live="polite"]`)
        .elementHandle()
      const state = await region.evaluate((found) => `id="${found.id}" text="${found.textContent}"`)
      if (state !== `id="" text=""`) {
        throw new Error(
          `without an error the Field's live region should be empty with no id: ${state}`,
        )
      }

      await email.fill("not-an-address")
      const error = card.locator("#guide-email-error")
      await error.getByText("Enter a valid address", { exact: true }).waitFor()
      await email.and(page.locator(`[aria-describedby~="guide-email-error"]`)).waitFor()
      if (!await error.evaluate((found, before) => found === before, region)) {
        throw new Error("the error arrived in a new element, not in the region already on the page")
      }
    },
  },
  ...requiredFieldSpecs(),
]
