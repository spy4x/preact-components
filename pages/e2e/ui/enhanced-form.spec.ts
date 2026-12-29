import en from "@spy4x/preact-ui/i18n/en"
import type { Locator, Page } from "playwright-core"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"
import { focusTrail, holdTimer } from "./shared.ts"

const DEMO = `[data-e2e="required-enhanced-form"]`
const RETRY_DEMO = `[data-e2e="retry-form"]`

/** The `EnhancedForm` card's required-fields demo, and each control in it. */
function requiredDemo(page: Page) {
  const demo = page.locator(DEMO)
  return {
    demo,
    email: demo.locator("#guide-required-enhanced-email"),
    free: demo.getByRole("radio", { name: "Free", exact: true }),
    team: demo.getByRole("radio", { name: "Team", exact: true }),
    size: demo.locator("#guide-required-enhanced-size"),
    tags: demo.locator("#guide-required-enhanced-tags"),
    terms: demo.locator(`[data-e2e="required-enhanced-terms"]`),
    submit: demo.getByRole("button", { name: "Create account", exact: true }),
    submits: demo.locator(`[data-e2e="required-enhanced-submits"]`),
  }
}

/** The control's `validationMessage`, and whether a script set it. */
function validity(control: Locator) {
  return control.evaluate((node) => {
    const field = node as HTMLInputElement
    return { message: field.validationMessage, custom: field.validity.customError }
  })
}

/** Throws unless `control`'s `validationMessage` reads `expected`. */
async function says(control: Locator, what: string, expected: string) {
  const { message } = await validity(control)
  if (message !== expected) throw new Error(`${what} says "${message}", not "${expected}"`)
}

/** Throws unless the count under the demo reads `submits: <count>`. */
async function submitted(submits: Locator, count: number) {
  const text = (await submits.textContent())?.trim()
  if (text !== `submits: ${count}`) throw new Error(`the count reads "${text}"`)
}

/** A card's form, its status line and the wrapper of its shown slot. */
function formParts(page: Page, card: string) {
  const form = page.locator(`#demo-EnhancedForm [data-e2e="${card}"] form`)
  return {
    form,
    submit: form.locator(`button[type="submit"]`),
    region: form.locator(`[role="status"]`),
    slot: form.locator(`div[tabindex="-1"]`),
  }
}

/** Each spec has its own browser context. Keep the actual objects to inspect non-enumerable data. */
function captureReports(page: Page, sink: string) {
  return page.evaluateHandle((sink) => {
    const seen: unknown[] = []
    globalThis.addEventListener("error", (event) => seen.push(event.error))
    if (sink === "console") {
      Object.defineProperty(globalThis, "reportError", { value: undefined })
    }
    console.error = (...args) => {
      if (sink !== "console") seen.push("unexpected console fallback")
      seen.push(...args)
    }
    return seen
  }, sink)
}

/** Focus after a submit settles lands on text a sighted visitor can see (#1542). */
const focusSpecs: Spec[] = [
  {
    name:
      "EnhancedForm with a sending slot: focus goes to the slot, never the hidden status line, and stays on it once the done slot replaces it",
    pageId: "ui",
    run: async (page) => {
      const { form, submit, slot } = formParts(page, "enhanced-form")
      const trail = await focusTrail(form)
      await submit.click()
      await slot.filter({ hasText: "Done." }).and(page.locator(":focus")).waitFor()
      const seen = (await trail()).join(" → ")
      if (seen !== "button → slot: Sending your note…") throw new Error(`focus went ${seen}`)
    },
  },
  {
    name:
      "EnhancedForm failing after a sending slot: focus moves from the vanished slot to the failure line shown in its place",
    pageId: "ui",
    run: async (page) => {
      const { form, submit, region } = formParts(page, "enhanced-form")
      await page.locator(`[data-e2e="enhanced-form-fail-toggle"]`).check()
      await submit.click()
      await form.locator("fieldset:not([disabled]):not([hidden])").waitFor()
      await region.and(page.locator(":focus")).waitFor()
      const line = await region.boundingBox()
      if (!line || line.width <= 1 || line.height <= 1) {
        throw new Error("the focused line is hidden")
      }
    },
  },
  {
    name:
      "EnhancedForm with no sending slot: focus goes to the visible status line, then to the done slot once it hides that line",
    pageId: "ui",
    run: async (page) => {
      const { form, submit, slot } = formParts(page, "contact-form")
      await form.locator("#guide-contact-name").fill("Ada")
      await form.locator("#guide-contact-email").fill("ada@example.com")
      await form.locator("#guide-contact-message").fill("Hello")
      const trail = await focusTrail(form)
      await submit.click()
      await slot.filter({ hasText: "Thanks" }).and(page.locator(":focus")).waitFor()
      const seen = (await trail()).filter((step) => step !== "button").map((step) =>
        step.split(":")[0]
      ).join(" → ")
      if (seen !== "region → slot") throw new Error(`focus went ${seen}`)
    },
  },
  {
    name:
      "EnhancedForm: a visitor who blurs to the page after focus went to the status line is not pulled back once the result shows",
    pageId: "ui",
    run: async (page) => {
      const { form, submit, region, slot } = formParts(page, "contact-form")
      await form.locator("#guide-contact-name").fill("Ada")
      await form.locator("#guide-contact-email").fill("ada@example.com")
      await form.locator("#guide-contact-message").fill("Hello")
      const release = await holdTimer(page, 200)
      await submit.click()
      await region.and(page.locator(":focus")).waitFor()
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await release()
      await slot.filter({ hasText: "Thanks" }).waitFor()
      const focused = await page.evaluate(() => document.activeElement?.tagName)
      if (focused !== "BODY") throw new Error(`the result moved focus to ${focused}`)
    },
  },
  {
    name:
      "EnhancedForm controlled by its caller: moving from done to failed does not pull back focus the visitor moved to the page",
    pageId: "ui",
    run: async (page) => {
      const { form, submit, slot } = formParts(page, "status-form")
      // A script click changes the caller's status without moving focus.
      const pick = (status: string) =>
        page.locator(`[data-e2e="status-form"] input[type="radio"][value="${status}"]`).evaluate((
          node,
        ) => (node as HTMLInputElement).click())
      await submit.click()
      await slot.filter({ hasText: "Saving" }).and(page.locator(":focus")).waitFor()
      await pick("done")
      await slot.filter({ hasText: "Saved." }).waitFor()
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await pick("failed")
      await form.getByText("Not saved.").waitFor()
      const focused = await page.evaluate(() => document.activeElement?.tagName)
      if (focused !== "BODY") throw new Error(`the failed status moved focus to ${focused}`)
    },
  },
  {
    name:
      "EnhancedForm controlled with empty labels: submitting with a failing request does not focus the empty status region",
    pageId: "ui",
    run: async (page) => {
      const cardSelector = `#demo-EnhancedForm [data-e2e="controlled-form"]`
      const card = page.locator(cardSelector)
      const { form, submit, region } = formParts(page, "controlled-form")
      const fieldset = form.locator("fieldset")
      const message = card.locator(`[data-e2e="controlled-form-message"]`)
      await card.locator(`[data-e2e="controlled-form-fail-toggle"]`).check()
      const release = await holdTimer(page, 600)
      await submit.click()
      await message.getByText("Saving your note…", { exact: true }).waitFor()
      await fieldset.and(page.locator("[disabled]")).waitFor()
      // Let Preact's focus effect run after the disabled fieldset drops focus to <body>.
      await page.evaluate(() =>
        new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done()))
        )
      )
      const regionText = (await region.textContent()) ?? ""
      if (regionText !== "") {
        throw new Error(`the form's status region says "${regionText}" while sending`)
      }
      const box = await region.boundingBox()
      if (!box || box.height > 1) {
        throw new Error(`the empty status region has height ${box?.height}`)
      }
      const focusedDuring = await region.evaluate((node) => document.activeElement === node)
      if (focusedDuring) {
        throw new Error("the empty status region took focus while sending")
      }
      await release()
      await message.getByText("The server said no. Try again.", { exact: true }).waitFor()
      await form.locator("fieldset:not([disabled])").waitFor()
      await page.evaluate(() =>
        new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done()))
        )
      )
      const afterText = (await region.textContent()) ?? ""
      if (afterText !== "") {
        throw new Error(`the form's status region says "${afterText}" after failure`)
      }
      const focusedAfter = await region.evaluate((node) => document.activeElement === node)
      if (focusedAfter) {
        throw new Error("the empty status region took focus after failure")
      }
      await axeCleanIn(page, cardSelector)
    },
  },
]

/** Exercise the listener without relying on the browser admitting the guide to its cache. */
async function pageShow(page: Page, persisted: boolean) {
  await page.evaluate((persisted) => {
    globalThis.dispatchEvent(new PageTransitionEvent("pageshow", { persisted }))
  }, persisted)
}

const restoreSpecs: Spec[] = ["confirmation", "error and retry"].map((result) => ({
  name: `EnhancedForm: page restore releases a pending submit and keeps the retry's ${result}`,
  pageId: "ui",
  run: async (page) => {
    const { form, submit, slot, region } = formParts(page, "enhanced-form")
    const fail = page.locator('[data-e2e="enhanced-form-fail-toggle"]')
    const note = form.locator("#guide-enhanced-form-note")
    const draft = "Please call me tomorrow before you send the revised booking confirmation."
    const failed = result === "error and retry"
    await fail.setChecked(failed)
    await note.fill(draft)
    await pageShow(page, true)
    const release = await holdTimer(page, 200)
    await submit.focus()
    await page.keyboard.press("Enter")
    await slot.and(page.locator(":focus")).waitFor()
    await pageShow(page, false)
    if (!await slot.and(page.locator(":focus")).isVisible()) {
      throw new Error("ordinary pageshow interrupted the submit")
    }
    await pageShow(page, true)
    if (
      !await submit.isEnabled() || !await submit.isVisible() || await note.inputValue() !== draft
    ) {
      throw new Error("restore did not reopen the pending draft for retry")
    }

    if (!await submit.and(page.locator(":focus")).isVisible()) {
      throw new Error("restore lost focus on Submit")
    }
    await page.keyboard.press("Enter")
    await submitted(page.locator('[data-e2e="enhanced-form-submits"]'), 2)
    const outcome = failed
      ? region.filter({ hasText: en["EnhancedForm.failed"] })
      : slot.filter({ hasText: "Done." })
    await outcome.waitFor()
    // The demo reads the checkbox when the held request finishes. Give it the opposite result.
    await fail.setChecked(!failed)
    await release()
    if (!await outcome.isVisible()) throw new Error(`late submit replaced the retry's ${result}`)
    await pageShow(page, true)
    if (!await outcome.isVisible()) throw new Error(`restore lost the retry's ${result}`)
    if (
      failed &&
      (!await submit.isEnabled() || !await submit.isVisible() || await note.inputValue() !== draft)
    ) {
      throw new Error("restore lost the retry button or draft")
    }
    await submitted(page.locator('[data-e2e="enhanced-form-submits"]'), 2)
    await axeCleanIn(page, '#demo-EnhancedForm [data-e2e="enhanced-form"]')
  },
}))

/** Start a contact submission that stays pending with focus on the default status line. */
async function sendContact(page: Page) {
  const { form, submit, region } = formParts(page, "contact-form")
  const outside = page.locator('[data-e2e="contact-form-hang-toggle"]')
  await outside.check()
  await form.locator("#guide-contact-name").fill("Ada")
  await form.locator("#guide-contact-email").fill("ada@example.com")
  const message = form.locator("#guide-contact-message")
  const draft = "Please call me tomorrow."
  await message.fill(draft)
  await submit.focus()
  await page.keyboard.press("Enter")
  await region.and(page.locator(":focus")).waitFor()
  return { submit, region, outside, message, draft }
}

export const specs: Spec[] = [
  ...focusSpecs,
  ...restoreSpecs,
  {
    name: "EnhancedForm: page restore returns focus from the status line for an Enter retry",
    pageId: "ui",
    run: async (page) => {
      const { submit, message, draft } = await sendContact(page)
      await pageShow(page, true)
      if (!await submit.and(page.locator(":focus")).isVisible()) {
        throw new Error("restore lost focus on Submit after the status line cleared")
      }
      if (await message.inputValue() !== draft) throw new Error("restore lost the contact draft")
      await page.keyboard.press("Enter")
      const leads = await page.locator('[data-e2e="contact-form-leads"]').textContent()
      if (leads?.trim() !== "leads: 2") throw new Error(`Enter retry left the count at "${leads}"`)
      await axeCleanIn(page, '#demo-EnhancedForm [data-e2e="contact-form"]')
    },
  },
  ...["outside", "body"].map((target): Spec => ({
    name: `EnhancedForm: page restore leaves focus on ${target} after leaving the status line`,
    pageId: "ui",
    run: async (page) => {
      const { submit, region, outside } = await sendContact(page)
      if (target === "outside") await outside.focus()
      else await region.blur()
      await pageShow(page, true)
      if (!await submit.isEnabled() || !await submit.isVisible()) {
        throw new Error("restore left Submit unavailable")
      }
      const expected = target === "outside" ? outside : page.locator("body")
      if (!await expected.evaluate((node) => node === document.activeElement)) {
        throw new Error(`restore took focus from ${target}`)
      }
      await axeCleanIn(page, '#demo-EnhancedForm [data-e2e="contact-form"]')
    },
  })),
  ...["outside", "body"].map((target): Spec => ({
    name: `EnhancedForm: page restore leaves focus on ${target} after leaving the sending slot`,
    pageId: "ui",
    run: async (page) => {
      const { submit, slot } = formParts(page, "enhanced-form")
      const outside = page.locator('[data-e2e="enhanced-form-fail-toggle"]')
      const release = await holdTimer(page, 200)
      await submit.click()
      await slot.and(page.locator(":focus")).waitFor()
      if (target === "outside") await outside.focus()
      else await slot.blur()
      await pageShow(page, true)
      if (!await submit.isEnabled() || !await submit.isVisible()) {
        throw new Error("restore left Submit unavailable")
      }
      const expected = target === "outside" ? outside : page.locator("body")
      if (!await expected.evaluate((node) => node === document.activeElement)) {
        throw new Error(`restore took focus from ${target}`)
      }
      await release()
    },
  })),
  ...["listener", "console"].flatMap((sink) =>
    ["throw-sync", "fail"].map((toggle): Spec => ({
      name:
        `EnhancedForm diagnostic: ${toggle} gives ${sink} only a fresh generic error and allows retry`,
      pageId: "ui",
      run: async (page) => {
        const { submit, region, slot } = formParts(page, "enhanced-form")
        const failure = page.locator(`[data-e2e="enhanced-form-${toggle}-toggle"]`)
        await failure.check()
        const reports = await captureReports(page, sink)
        await submit.click()
        await region.filter({ hasText: "Something went wrong. Try again." }).waitFor()
        await submit.click()
        await region.filter({ hasText: "Something went wrong. Try again." }).waitFor()
        await reports.evaluate((seen) => {
          if (seen.length !== 2 || seen[0] === seen[1]) throw new Error("expected two fresh errors")
          for (const error of seen) {
            if (
              !(error instanceof Error) ||
              error.message !== "EnhancedForm submission failed" ||
              Reflect.ownKeys(error).some((key) => key !== "message" && key !== "stack") ||
              error.stack?.includes("simulated")
            ) throw new Error("expected only a generic EnhancedForm error without callback data")
          }
        })
        await failure.uncheck()
        await submit.click()
        await slot.filter({ hasText: "Done." }).waitFor()
        if (await reports.evaluate((seen) => seen.length) !== 2) {
          throw new Error("the successful retry reported an error")
        }
      },
    }))
  ),
  {
    name:
      "EnhancedForm diagnostic: a rejection after pageshow leaves the next submit busy and silent",
    pageId: "ui",
    run: async (page) => {
      const { form, submit, slot } = formParts(page, "enhanced-form")
      const failure = page.locator('[data-e2e="enhanced-form-fail-toggle"]')
      await failure.check()
      const reports = await captureReports(page, "listener")
      await page.clock.install()
      await page.clock.pauseAt(Date.now() + 60_000)
      await submit.click()
      // The demo checks its failure toggle after 200 ms. Stagger the attempts by 100 ms.
      await page.clock.runFor(100)
      await page.evaluate(() => {
        globalThis.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }))
      })
      await submit.click()
      await page.clock.runFor(100)
      if (await reports.evaluate((seen) => seen.length)) {
        throw new Error("the retired submit reported a failure")
      }
      if (await form.locator("fieldset[disabled]").count() !== 1) {
        throw new Error("the retired submit released the next submit's busy state")
      }
      await failure.uncheck()
      await page.clock.runFor(100)
      await slot.filter({ hasText: "Done." }).waitFor()
    },
  },
  // An empty required control says what it needs in the app's words, not the browser's (#1256).
  {
    name:
      "EnhancedForm: an empty required field, checkbox, radio group and select each get the catalog's message, and TagInput keeps its own",
    pageId: "ui",
    run: async (page) => {
      const form = requiredDemo(page)
      await form.submit.click()
      await form.email.and(page.locator(":invalid:focus")).waitFor()
      await says(form.email, "the empty email field", en["EnhancedForm.requiredField"])
      await says(form.terms, "the unticked checkbox", en["EnhancedForm.requiredCheckbox"])
      await says(form.free, "the first radio", en["EnhancedForm.requiredChoice"])
      await says(form.team, "the second radio", en["EnhancedForm.requiredChoice"])
      await says(form.size, "the empty select", en["EnhancedForm.requiredChoice"])
      await says(form.tags, "the empty TagInput", "Add at least one tag")
      await submitted(form.submits, 0)
      await axeCleanIn(page, DEMO)
    },
  },
  {
    name:
      "EnhancedForm: onSubmit's data holds the pressed submit button, and Enter takes the first",
    pageId: "ui",
    run: async (page) => {
      const demo = page.locator(`[data-e2e="submitter-form"]`)
      const last = demo.locator(`[data-e2e="submitter-form-last"]`)
      await demo.getByRole("button", { name: "Publish", exact: true }).click()
      await last.getByText("last: publish", { exact: true }).waitFor()
      await demo.getByRole("button", { name: "Save draft", exact: true }).click()
      await last.getByText("last: draft", { exact: true }).waitFor()
      await demo.getByRole("button", { name: "Publish", exact: true }).click()
      await last.getByText("last: publish", { exact: true }).waitFor()
      await demo.getByRole("textbox", { name: "Title" }).press("Enter")
      await last.getByText("last: draft", { exact: true }).waitFor()
    },
  },
  {
    name: "EnhancedForm: a required field holding a wrong value keeps the browser's own message",
    pageId: "ui",
    run: async (page) => {
      const form = requiredDemo(page)
      await form.email.fill("nope")
      await form.submit.click()
      await form.email.and(page.locator(":invalid:focus")).waitFor()
      const { message, custom } = await validity(form.email)
      if (custom || message === "" || message === en["EnhancedForm.requiredField"]) {
        throw new Error(`"nope" in the email field says "${message}" (set by script: ${custom})`)
      }
    },
  },
  {
    name: "EnhancedForm: an empty required field whose own code set a message keeps that message",
    pageId: "ui",
    run: async (page) => {
      const form = requiredDemo(page)
      // What an app's own check, or a component with native `required`, does to an empty field.
      await form.email.evaluate((node) =>
        (node as HTMLInputElement).setCustomValidity("This address is taken.")
      )
      await form.submit.click()
      await form.email.and(page.locator(":invalid:focus")).waitFor()
      await says(form.email, "the email field with its own message", "This address is taken.")
    },
  },
  {
    name:
      "EnhancedForm: typing clears every required message the form set, picking one radio releases its sibling, and the filled form submits",
    pageId: "ui",
    run: async (page) => {
      const form = requiredDemo(page)
      await form.submit.click()
      await form.email.and(page.locator(":invalid:focus")).waitFor()
      await form.email.fill("someone@example.com")
      for (const [what, control] of [["checkbox", form.terms], ["radio", form.free]] as const) {
        const { custom } = await validity(control)
        if (custom) throw new Error(`typing in the email field left the ${what}'s message set`)
      }
      await form.size.selectOption("small")
      await form.tags.pressSequentially("work,")
      await form.demo.getByRole("button", { name: "Remove tag work", exact: true }).waitFor()
      await form.terms.check()
      await form.submit.click()
      await says(form.free, "the first radio", en["EnhancedForm.requiredChoice"])
      await submitted(form.submits, 0)
      await form.team.check()
      if ((await validity(form.free)).custom) {
        throw new Error(`picking Team left Free's message set`)
      }
      await form.submit.click()
      await form.submits.getByText("submits: 1", { exact: true }).waitFor()
    },
  },
  {
    name:
      "EnhancedForm: a value set by code after a refused submit, with no event, does not keep the form's message blocking the next submit",
    pageId: "ui",
    run: async (page) => {
      const form = requiredDemo(page)
      await form.email.fill("someone@example.com")
      await form.free.check()
      await form.size.selectOption("small")
      await form.tags.pressSequentially("work,")
      await form.demo.getByRole("button", { name: "Remove tag work", exact: true }).waitFor()
      await form.submit.click()
      await says(form.terms, "the unticked checkbox", en["EnhancedForm.requiredCheckbox"])
      // What FileInput's drop does to its input: a value written in code, which fires no event.
      await form.terms.evaluate((node) => (node as HTMLInputElement).checked = true)
      await form.submit.click()
      await form.submits.getByText("submits: 1", { exact: true }).waitFor()
    },
  },
  {
    name:
      "EnhancedForm: with a failed slot and the caller's status, Try again brings the field back holding what was typed, with focus on it",
    pageId: "ui",
    run: async (page) => {
      const demo = page.locator(RETRY_DEMO)
      const note = demo.locator("#guide-retry-form-note")
      await note.fill("Call the bank")
      await demo.getByRole("button", { name: "Save", exact: true }).click()
      await demo.locator("p:not([role=status])", { hasText: "Your note was not saved." }).waitFor()
      await demo.getByRole("status").filter({ hasText: "Your note was not saved." }).waitFor({
        state: "attached",
      })
      const retry = demo.getByRole("button", { name: "Try again", exact: true })
      await retry.and(page.locator(":focus")).waitFor()
      await axeCleanIn(page, RETRY_DEMO)
      await retry.click()
      await note.and(page.locator(":focus")).waitFor()
      const value = await note.inputValue()
      if (value !== "Call the bank") {
        throw new Error(`after "Try again" the note holds "${value}", not "Call the bank"`)
      }
    },
  },
]
