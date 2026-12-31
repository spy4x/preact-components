import type { Locator, Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn, axeCleanPassesIn } from "../axe-clean.ts"
/** A field in the Modal card's form dialog that opens a popup, and how a spec opens it. */
interface PopupField {
  /** The component, in the spec's name. */
  name: string
  /** The popup, in the spec's name. */
  popup: string
  /** The control whose `aria-expanded` says whether the popup is open. */
  control: (dialog: Locator) => Locator
  /** Opens the popup from the keyboard, leaving focus inside the field. */
  open: (control: Locator) => Promise<void>
  /** The `Tooltip focusable={false}` group around the field, when it has one. */
  hint?: (dialog: Locator) => Locator
}

const popupFields: readonly PopupField[] = [
  {
    name: "Combobox",
    popup: "list",
    control: (dialog) => dialog.getByRole("combobox", { name: "City" }),
    open: async (control) => {
      await control.focus()
      await control.press("ArrowDown")
    },
    hint: (dialog) => dialog.getByRole("group", { name: "City" }),
  },
  {
    name: "TagInput",
    popup: "suggestion list",
    control: (dialog) => dialog.getByRole("combobox", { name: "Tags" }),
    open: async (control) => {
      await control.focus()
      await control.press("ArrowDown")
    },
    hint: (dialog) => dialog.getByRole("group", { name: "Tags" }),
  },
  {
    name: "DateRangePicker",
    popup: "panel",
    control: (dialog) => dialog.locator(`button[data-e2e="guide-modal-form-dates"]`),
    // A click, as a person opens it; the picker then moves focus into its panel.
    open: (control) => control.click(),
  },
]

/** Opens the Modal card's form dialog and returns it. */
async function openFormDialog(page: Page): Promise<Locator> {
  await page.locator(`#demo-Modal [data-e2e="modal-form-open"]`).click()
  const dialog = page.locator(`dialog[data-e2e="guide-modal-form"]`)
  await dialog.waitFor()
  return dialog
}

/**
 * Throws unless the dialog is still open two frames after a press, so a close the press set off
 * has had its render.
 */
async function expectStillOpen(dialog: Locator, cause: string): Promise<void> {
  // Read off the page, not the locator: a locator would wait for a dialog that has already gone.
  const open = await dialog.page().evaluate(async () => {
    for (let k = 0; k < 2; k++) await new Promise((resolve) => requestAnimationFrame(resolve))
    return document.querySelector(`dialog[data-e2e="guide-modal-form"]`)?.matches(":modal")
  })
  if (!open) throw new Error(`${cause} closed the dialog`)
}

/** The tooltip surface inside a trigger, shown (`true`) or dismissed with `hidden` (`false`). */
function hintSurface(trigger: Locator, shown: boolean): Locator {
  return trigger.locator(shown ? `[role="tooltip"]:not([hidden])` : `[role="tooltip"][hidden]`)
}

/**
 * Inside a `Modal`, the first Escape closes only the field's popup and the dialog with its form
 * stays open; the second Escape closes the dialog. One spec per field of the Modal card's form
 * dialog, each pressing the real key. A field wrapped in a `Tooltip` loses its shown hint on that
 * first Escape too, although the field stops the press before it reaches `document`.
 */
function escapeInsideModalSpecs(): Spec[] {
  return popupFields.map((field) => ({
    name: `${field.name} inside a Modal: the first Escape closes only its ${field.popup}` +
      (field.hint ? " and its hint" : "") + ", the second closes the dialog",
    pageId: "ui",
    run: async (page: Page) => {
      const dialog = await openFormDialog(page)
      const control = field.control(dialog)
      await field.open(control)
      await control.and(page.locator(`[aria-expanded="true"]`)).waitFor()
      const hint = field.hint?.(dialog)
      if (hint) await hintSurface(hint, true).waitFor()

      await page.keyboard.press("Escape")
      await control.and(page.locator(`[aria-expanded="false"]`)).waitFor()
      if (hint) await hintSurface(hint, false).waitFor({ state: "attached" })
      await expectStillOpen(dialog, `the first Escape, closing the ${field.popup},`)

      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
    },
  }))
}

/** A hint the trigger holds by focus, inside a `Modal`: one Escape hides it, the next closes. */
interface FocusedHint {
  /** The trigger, in the spec's name. */
  name: string
  /** The element holding the hint: the `Tooltip` button or `role="group"`. */
  trigger: (dialog: Locator) => Locator
  /** Moves focus onto or into the trigger, with any popup it has left closed. */
  focus: (dialog: Locator) => Promise<void>
}

const focusedHints: readonly FocusedHint[] = [
  {
    name: "A Tooltip button reached with Shift+Tab",
    trigger: (dialog) => dialog.getByRole("button", { name: "About Escape" }),
    focus: (dialog) => dialog.getByRole("button", { name: "City help" }).press("Shift+Tab"),
  },
  {
    name: "A Tooltip around a Combobox with its list closed",
    trigger: (dialog) => dialog.getByRole("group", { name: "City" }),
    // ArrowDown opens the list and Enter picks, which closes it and leaves focus, and the hint, on
    // the field.
    focus: async (dialog) => {
      const control = dialog.getByRole("combobox", { name: "City" })
      await control.focus()
      await control.press("ArrowDown")
      await control.press("Enter")
      await control.and(dialog.page().locator(`[aria-expanded="false"]`)).waitFor()
    },
  },
]

/**
 * The first Escape on a shown hint hides it and the dialog stays open; the second, with the hint
 * gone, closes the dialog.
 */
function focusedHintSpecs(): Spec[] {
  return focusedHints.map((target) => ({
    name: `${target.name} inside a Modal: the first Escape hides only the hint, ` +
      "the second closes the dialog",
    pageId: "ui",
    run: async (page: Page) => {
      const dialog = await openFormDialog(page)
      const trigger = target.trigger(dialog)
      await target.focus(dialog)
      if (!await hintSurface(trigger, true).isVisible()) {
        throw new Error("keyboard focus did not reveal the hint immediately")
      }

      await page.keyboard.press("Escape")
      await expectStillOpen(dialog, "the Escape that hid the hint")
      await hintSurface(trigger, false).waitFor({ state: "attached" })

      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
    },
  }))
}

/**
 * A hint held only by the pointer, with focus on another control, does not claim the press: the
 * Escape belongs to the focused control, and here it closes the dialog.
 */
const pointerOnlyHintSpec: Spec = {
  name: "A hovered Tooltip inside a Modal, with focus elsewhere, lets Escape close the dialog",
  pageId: "ui",
  run: async (page: Page) => {
    const dialog = await openFormDialog(page)
    await dialog.locator(`button[data-e2e="guide-modal-form-dates"]`).focus()
    const trigger = dialog.getByRole("button", { name: "About Escape" })
    await trigger.hover()
    await hintSurface(trigger, true).waitFor()

    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
  },
}

/**
 * On a 390 px phone the dialog keeps a 16 px gutter on each side and its header close button is a
 * 44 px target, even beside a title that wraps, which closes the dialog and hands focus back to
 * the opener.
 */
const phoneLayoutSpec: Spec = {
  name: "Modal at 390 px: a 16 px gutter each side, a 44 px close button that returns focus",
  pageId: "ui",
  run: async (page: Page) => {
    await page.setViewportSize({ width: 390, height: 800 })
    const dialog = await openFormDialog(page)
    const box = await dialog.evaluate((element) => {
      const rect = element.getBoundingClientRect()
      return { left: rect.left, right: rect.right }
    })
    if (box.left < 16 || box.right > 374) {
      throw new Error(`the dialog spans ${box.left}…${box.right}, wanted 16…374`)
    }
    // A title long enough to wrap: the close button must keep its full square beside it.
    await dialog.getByRole("heading", { name: "Plan a trip" }).evaluate((element) => {
      element.textContent = "Delete invoice INV-0007 and every payment record attached to it?"
    })
    const close = dialog.getByRole("button", { name: "Close", exact: true })
    const size = await close.evaluate((element) => {
      const rect = element.getBoundingClientRect()
      return { width: rect.width, height: rect.height }
    })
    if (size.width < 44 || size.height < 44) {
      throw new Error(`the close button is ${size.width}×${size.height}, wanted at least 44×44`)
    }
    await close.click()
    await dialog.waitFor({ state: "detached" })
    await page.locator(`#demo-Modal [data-e2e="modal-form-open"]:focus`).waitFor()
  },
}

/** From the `sm` breakpoint the close button is the 36 px icon size, even beside a wrapped title. */
const desktopCloseSpec: Spec = {
  name: "Modal at 1024 px: the close button is 36 px",
  pageId: "ui",
  run: async (page: Page) => {
    await page.setViewportSize({ width: 1024, height: 800 })
    const dialog = await openFormDialog(page)
    await dialog.getByRole("heading", { name: "Plan a trip" }).evaluate((element) => {
      element.textContent = "Delete invoice INV-0007 and every payment record attached to it, " +
        "including the refunds issued since the first of the month?"
    })
    const size = await dialog.getByRole("button", { name: "Close", exact: true })
      .evaluate((element) => {
        const rect = element.getBoundingClientRect()
        return { width: rect.width, height: rect.height }
      })
    if (size.width !== 36 || size.height !== 36) {
      throw new Error(`the close button is ${size.width}×${size.height}, wanted 36×36`)
    }
  },
}

/**
 * https://github.com/spy4x/preact-components/issues/1337: Escape in a `ConfirmDialog` nested inside
 * a `Modal` closes only the question, so the form behind it survives; the next Escape closes the
 * `Modal`.
 */
const nestedDialogSpec: Spec = {
  name: "A ConfirmDialog inside a Modal: the first Escape closes only it, the second the Modal",
  pageId: "ui",
  run: async (page: Page) => {
    const dialog = await openFormDialog(page)
    await dialog.getByRole("button", { name: "Discard trip", exact: true }).click()
    const confirm = page.locator(`dialog[data-e2e="guide-modal-form-discard"]`)
    // Focus in the question, where `showModal()` put it, so Escape starts from the nested dialog.
    await page.locator(`dialog[data-e2e="guide-modal-form-discard"]:focus-within`).waitFor()
    await axeCleanIn(page, `dialog[data-e2e="guide-modal-form-discard"]`)

    await page.keyboard.press("Escape")
    await confirm.waitFor({ state: "detached" })
    await expectStillOpen(dialog, "the Escape that closed the nested ConfirmDialog")

    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
  },
}

/**
 * https://github.com/spy4x/preact-components/issues/2114: confirming a `ConfirmDialog` that closes
 * the `Modal` around it unmounts both in one render, and focus goes back to the button that opened
 * the `Modal`, not to the page.
 */
const nestedConfirmFocusSpec: Spec = {
  name: "A ConfirmDialog that closes its Modal: focus returns to the Modal's opener",
  pageId: "ui",
  run: async (page: Page) => {
    const dialog = await openFormDialog(page)
    await dialog.getByRole("button", { name: "Discard trip", exact: true }).click()
    const confirm = page.locator(`dialog[data-e2e="guide-modal-form-discard"]`)
    await page.locator(`dialog[data-e2e="guide-modal-form-discard"]:focus-within`).waitFor()

    await confirm.getByRole("button", { name: "Discard trip", exact: true }).press("Enter")
    await confirm.waitFor({ state: "detached" })
    await dialog.waitFor({ state: "detached" })
    const focused = await page.evaluate(() => {
      const active = document.activeElement
      if (active?.matches(`#demo-Modal [data-e2e="modal-form-open"]`)) return null
      return active?.getAttribute("data-e2e") ?? active?.tagName ?? "nothing"
    })
    if (focused !== null) {
      throw new Error(`focus went to ${focused}, not to the button that opened the Modal`)
    }
  },
}

/**
 * https://github.com/spy4x/preact-components/issues/2420: on a full-height body (`html, body {
 * height: 100% }`), opening and closing a `Modal` keeps the scroll position and locks the page
 * behind it.
 */
const fullHeightScrollLockSpec: Spec = {
  name: "Modal on a full-height body: keeps the scroll position and locks the page behind",
  pageId: "ui",
  run: async (page: Page) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.evaluate(() => {
      const style = document.createElement("style")
      style.id = "e2e-full-height-body"
      style.textContent = "html, body { height: 100% }"
      document.head.append(style)
    })
    try {
      const trigger = page.locator(`#demo-Modal [data-e2e="modal-form-open"]`)
      await trigger.evaluate((element) =>
        element.scrollIntoView({ behavior: "instant", block: "center" })
      )
      const scrollBefore = await page.evaluate(async () => {
        for (let i = 0; i < 3; i++) await new Promise((done) => requestAnimationFrame(done))
        return globalThis.scrollY
      })
      if (scrollBefore < 200) {
        throw new Error(`expected scrollY >= 200 before opening Modal, got ${scrollBefore}`)
      }
      await trigger.click()
      const dialog = page.locator(`dialog[data-e2e="guide-modal-form"]`)
      await dialog.and(page.locator(":modal")).waitFor()
      const openState = await page.evaluate(async () => {
        for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done))
        return {
          scrollY: globalThis.scrollY,
          overflow: getComputedStyle(document.scrollingElement!).overflowY,
          bodyOverflow: document.body.style.overflow,
        }
      })
      if (openState.scrollY !== scrollBefore) {
        throw new Error(
          `opening Modal moved scrollY from ${scrollBefore} to ${openState.scrollY}`,
        )
      }
      if (openState.overflow !== "hidden") {
        throw new Error(`scrollingElement overflowY while open is "${openState.overflow}"`)
      }
      if (openState.bodyOverflow !== "") {
        throw new Error(`expected body.style.overflow untouched, got "${openState.bodyOverflow}"`)
      }
      await page.mouse.move(8, 700)
      await page.mouse.wheel(0, -600)
      const scrollAfterWheel = await page.evaluate(async () => {
        for (let i = 0; i < 4; i++) await new Promise((done) => requestAnimationFrame(done))
        return globalThis.scrollY
      })
      if (scrollAfterWheel !== scrollBefore) {
        throw new Error(
          `wheel while Modal open moved scrollY from ${scrollBefore} to ${scrollAfterWheel}`,
        )
      }
      await dialog.getByRole("button", { name: "Close" }).click()
      await dialog.waitFor({ state: "detached" })
      const scrollAfterClose = await page.evaluate(async () => {
        for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done))
        return {
          scrollY: globalThis.scrollY,
          htmlInlineOverflow: document.documentElement.style.overflow,
        }
      })
      if (scrollAfterClose.scrollY !== scrollBefore) {
        throw new Error(
          `closing Modal moved scrollY from ${scrollBefore} to ${scrollAfterClose.scrollY}`,
        )
      }
      if (scrollAfterClose.htmlInlineOverflow !== "") {
        throw new Error(
          `expected html.style.overflow released after closing Modal, got "${scrollAfterClose.htmlInlineOverflow}"`,
        )
      }
      // Viewport-propagated body overflow: `body { overflow-x: hidden }` computes `overflow-y:
      // auto`, so locking `html` would collapse the viewport scroll position. `position: relative`
      // on `body` keeps the guide's own `.sr-only` (`position: absolute`) nodes inside `body` so
      // they do not mask the collapse by holding `documentElement.scrollHeight` open.
      await page.evaluate(() => {
        const style = document.getElementById("e2e-full-height-body") as HTMLStyleElement
        style.textContent =
          "html, body { height: 100%; scroll-behavior: auto !important } body { overflow-x: hidden; position: relative }"
      })
      await trigger.evaluate((element) =>
        element.scrollIntoView({ behavior: "instant", block: "center" })
      )
      const hiddenBefore = await page.evaluate(async () => {
        for (let i = 0; i < 3; i++) await new Promise((done) => requestAnimationFrame(done))
        return globalThis.scrollY
      })
      if (hiddenBefore < 200) {
        throw new Error(
          `expected scrollY >= 200 with body { overflow-x: hidden }, got ${hiddenBefore}`,
        )
      }
      await trigger.click()
      await dialog.and(page.locator(":modal")).waitFor()
      const hiddenOpen = await page.evaluate(async () => {
        for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done))
        return {
          scrollY: globalThis.scrollY,
          bodyOverflow: getComputedStyle(document.body).overflowY,
          htmlInlineOverflow: document.documentElement.style.overflow,
        }
      })
      if (hiddenOpen.scrollY !== hiddenBefore) {
        throw new Error(
          `opening Modal with body { overflow-x: hidden } moved scrollY from ${hiddenBefore} to ${hiddenOpen.scrollY}`,
        )
      }
      if (hiddenOpen.bodyOverflow !== "hidden") {
        throw new Error(
          `body overflowY with body { overflow-x: hidden } while open is "${hiddenOpen.bodyOverflow}"`,
        )
      }
      if (hiddenOpen.htmlInlineOverflow !== "") {
        throw new Error(
          `expected html.style.overflow untouched with body { overflow-x: hidden }, got "${hiddenOpen.htmlInlineOverflow}"`,
        )
      }
      await page.mouse.move(8, 700)
      await page.mouse.wheel(0, -600)
      const hiddenAfterWheel = await page.evaluate(async () => {
        for (let i = 0; i < 4; i++) await new Promise((done) => requestAnimationFrame(done))
        return globalThis.scrollY
      })
      if (hiddenAfterWheel !== hiddenBefore) {
        throw new Error(
          `wheel with body { overflow-x: hidden } moved scrollY from ${hiddenBefore} to ${hiddenAfterWheel}`,
        )
      }
      await dialog.getByRole("button", { name: "Close" }).click()
      await dialog.waitFor({ state: "detached" })
      const hiddenAfterClose = await page.evaluate(async () => {
        for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done))
        return {
          scrollY: globalThis.scrollY,
          bodyInlineOverflow: document.body.style.overflow,
          bodyOverflow: getComputedStyle(document.body).overflowY,
        }
      })
      if (
        hiddenAfterClose.scrollY !== hiddenBefore ||
        hiddenAfterClose.bodyInlineOverflow !== "" ||
        hiddenAfterClose.bodyOverflow !== "auto"
      ) {
        throw new Error(
          `closing Modal with body { overflow-x: hidden } gave ${
            JSON.stringify(hiddenAfterClose)
          }, wanted ${hiddenBefore} / "" / auto`,
        )
      }
      // Body-scrolling layout: `html` hides overflow and `body` scrolls itself.
      await page.evaluate(() => {
        const style = document.getElementById("e2e-full-height-body") as HTMLStyleElement
        style.textContent =
          "html { height: 100%; overflow: hidden } body { height: 100%; overflow-y: auto }"
      })
      await trigger.evaluate((element) =>
        element.scrollIntoView({ behavior: "instant", block: "center" })
      )
      const bodyBefore = await page.evaluate(async () => {
        for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done))
        return document.body.scrollTop
      })
      if (bodyBefore < 200) {
        throw new Error(`expected body.scrollTop >= 200 before opening Modal, got ${bodyBefore}`)
      }
      await trigger.click()
      await dialog.and(page.locator(":modal")).waitFor()
      const bodyOpen = await page.evaluate(async () => {
        for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done))
        return {
          scrollTop: document.body.scrollTop,
          overflow: getComputedStyle(document.body).overflowY,
        }
      })
      if (bodyOpen.scrollTop !== bodyBefore) {
        throw new Error(
          `opening Modal on body scroller moved scrollTop from ${bodyBefore} to ${bodyOpen.scrollTop}`,
        )
      }
      if (bodyOpen.overflow !== "hidden") {
        throw new Error(`body overflowY while open is "${bodyOpen.overflow}"`)
      }
      await page.mouse.move(8, 700)
      await page.mouse.wheel(0, -600)
      const bodyAfterWheel = await page.evaluate(async () => {
        for (let i = 0; i < 4; i++) await new Promise((done) => requestAnimationFrame(done))
        return document.body.scrollTop
      })
      if (bodyAfterWheel !== bodyBefore) {
        throw new Error(
          `wheel on body scroller moved scrollTop from ${bodyBefore} to ${bodyAfterWheel}`,
        )
      }
      await dialog.getByRole("button", { name: "Close" }).click()
      await dialog.waitFor({ state: "detached" })
      const bodyAfterClose = await page.evaluate(async () => {
        for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done))
        return {
          scrollTop: document.body.scrollTop,
          overflow: getComputedStyle(document.body).overflowY,
        }
      })
      if (bodyAfterClose.scrollTop !== bodyBefore || bodyAfterClose.overflow !== "auto") {
        throw new Error(
          `closing Modal on body scroller gave ${
            JSON.stringify(bodyAfterClose)
          }, wanted ${bodyBefore} / auto`,
        )
      }
    } finally {
      await page.evaluate(() => document.getElementById("e2e-full-height-body")?.remove())
    }
  },
}

/**
 * https://github.com/spy4x/preact-components/issues/2420: when both `html` and `body` set
 * `overflow-x: hidden` without a fixed height, both compute `overflow-y: auto` while the viewport
 * owns the scrollbar, so locking must still compensate for the viewport scrollbar width.
 */
const overflowXBothScrollLockSpec: Spec = {
  name: "Modal with html and body overflow-x: hidden keeps content width and scroll position",
  pageId: "ui",
  run: async (page: Page) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.evaluate(() => {
      const style = document.createElement("style")
      style.id = "e2e-overflow-x-both"
      style.textContent = "html, body { overflow-x: hidden; scroll-behavior: auto !important }"
      document.head.append(style)
    })
    try {
      const trigger = page.locator(`#demo-Modal [data-e2e="modal-form-open"]`)
      await trigger.evaluate((element) =>
        element.scrollIntoView({ behavior: "instant", block: "center" })
      )
      const before = await page.evaluate(async () => {
        for (let i = 0; i < 3; i++) await new Promise((done) => requestAnimationFrame(done))
        const probe = document.createElement("div")
        probe.id = "e2e-width-probe"
        probe.style.width = "100%"
        document.body.append(probe)
        return { scrollY: globalThis.scrollY, width: probe.getBoundingClientRect().width }
      })
      if (before.scrollY < 200) {
        throw new Error(`expected scrollY >= 200 before opening Modal, got ${before.scrollY}`)
      }
      await trigger.click()
      const dialog = page.locator(`dialog[data-e2e="guide-modal-form"]`)
      await dialog.and(page.locator(":modal")).waitFor()
      const openState = await page.evaluate(async () => {
        for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done))
        const probe = document.getElementById("e2e-width-probe")!
        return {
          scrollY: globalThis.scrollY,
          width: probe.getBoundingClientRect().width,
          paddingRight: document.body.style.paddingRight,
        }
      })
      if (Math.abs(openState.width - before.width) > 1) {
        throw new Error(
          `opening Modal widened content from ${before.width} to ${openState.width} (paddingRight="${openState.paddingRight}")`,
        )
      }
      if (openState.scrollY !== before.scrollY) {
        throw new Error(
          `opening Modal moved scrollY from ${before.scrollY} to ${openState.scrollY}`,
        )
      }
      await dialog.getByRole("button", { name: "Close", exact: true }).click()
      await dialog.waitFor({ state: "detached" })
      const afterClose = await page.evaluate(async () => {
        for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done))
        const probe = document.getElementById("e2e-width-probe")!
        return {
          scrollY: globalThis.scrollY,
          width: probe.getBoundingClientRect().width,
          paddingRight: document.body.style.paddingRight,
        }
      })
      if (
        Math.abs(afterClose.width - before.width) > 1 ||
        afterClose.scrollY !== before.scrollY ||
        afterClose.paddingRight !== ""
      ) {
        throw new Error(
          `closing Modal gave ${
            JSON.stringify(afterClose)
          }, wanted width=${before.width}, scrollY=${before.scrollY}, paddingRight=""`,
        )
      }
    } finally {
      await page.evaluate(() => {
        document.getElementById("e2e-width-probe")?.remove()
        document.getElementById("e2e-overflow-x-both")?.remove()
      })
    }
  },
}

/**
 * At 320 px, a 60-letter word without spaces in a `Modal` title stays inside the dialog box and
 * does not push Close outside, in both LTR and RTL.
 */
const longTitleWrapSpec: Spec = {
  name: "Modal at 320 px: a 60-letter title word stays inside the dialog with Close in LTR and RTL",
  pageId: "ui",
  run: async (page: Page) => {
    await page.setViewportSize({ width: 320, height: 800 })
    const word = "M".repeat(60)
    for (const dir of ["ltr", "rtl"] as const) {
      if (dir === "rtl") {
        const url = new URL(page.url())
        url.searchParams.set("dir", "rtl")
        await page.goto(url.href)
        await page.locator(`html[dir="rtl"][data-hydrated="true"]`).waitFor()
        await page.locator(`html[data-shown-page="ui"]`).waitFor({ state: "attached" })
      }
      await page.locator("#demo-Modal").getByRole("button", { name: "default dialog" }).click()
      const dialog = page.locator(`dialog[data-e2e="guide-modal"]`)
      await dialog.waitFor()
      await dialog.locator("h2").evaluate((heading, text) => {
        heading.textContent = text
      }, word)
      const fit = await dialog.evaluate((element) => {
        const box = element.getBoundingClientRect()
        const heading = element.querySelector("h2")!
        const hRect = heading.getBoundingClientRect()
        const close = element.querySelector<HTMLButtonElement>("header button")!
        const cRect = close.getBoundingClientRect()
        return {
          dialogOverflow: element.scrollWidth > element.clientWidth + 0.5,
          headingOverflow: heading.scrollWidth > heading.clientWidth + 0.5,
          headingOutside: hRect.left < box.left - 0.5 || hRect.right > box.right + 0.5,
          closeOutside: cRect.left < box.left - 0.5 || cRect.right > box.right + 0.5 ||
            cRect.top < box.top - 0.5 || cRect.bottom > box.bottom + 0.5,
        }
      })
      if (fit.dialogOverflow || fit.headingOverflow || fit.headingOutside || fit.closeOutside) {
        throw new Error(`Modal title overflow at 320 px ${dir}: ${JSON.stringify(fit)}`)
      }
      await dialog.getByRole("button", { name: "Close", exact: true }).click()
      await dialog.waitFor({ state: "detached" })
    }
  },
}

/**
 * https://github.com/spy4x/preact-components/issues/2420: on a 390 px mobile viewport with a
 * 600 px overflowing child, `innerWidth` grows to the overflowing width while `clientWidth` stays
 * 390 px, so measuring against `innerWidth` squeezes the page with 210 px of padding.
 */
const mobileOverflowScrollLockSpec: Spec = {
  name: "Modal at 390 px mobile viewport with 600 px overflow writes 0 px padding",
  pageId: "ui",
  run: async (page: Page) => {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 800,
      deviceScaleFactor: 2,
      mobile: true,
    })
    await page.evaluate(() => {
      const wide = document.createElement("div")
      wide.id = "e2e-wide-overflow"
      wide.style.width = "600px"
      wide.style.height = "1px"
      document.body.append(wide)
      const probe = document.createElement("div")
      probe.id = "e2e-mobile-probe"
      probe.style.width = "100%"
      document.body.append(probe)
    })
    try {
      const before = await page.evaluate(async () => {
        for (let i = 0; i < 3; i++) await new Promise((done) => requestAnimationFrame(done))
        const probe = document.getElementById("e2e-mobile-probe")!
        return {
          innerWidth: globalThis.innerWidth,
          clientWidth: document.documentElement.clientWidth,
          width: probe.getBoundingClientRect().width,
        }
      })
      const trigger = page.locator(`#demo-Modal [data-e2e="modal-form-open"]`)
      await trigger.scrollIntoViewIfNeeded()
      await trigger.click()
      const dialog = page.locator(`dialog[data-e2e="guide-modal-form"]`)
      await dialog.and(page.locator(":modal")).waitFor()
      const openState = await page.evaluate(async () => {
        for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done))
        const probe = document.getElementById("e2e-mobile-probe")!
        return {
          paddingRight: document.body.style.paddingRight,
          width: probe.getBoundingClientRect().width,
        }
      })
      if (openState.paddingRight !== "0px") {
        throw new Error(
          `expected 0px paddingRight on 390px mobile viewport with 600px overflow (innerWidth=${before.innerWidth}, clientWidth=${before.clientWidth}), got "${openState.paddingRight}" (content width ${before.width} -> ${openState.width})`,
        )
      }
      if (Math.abs(openState.width - before.width) > 1) {
        throw new Error(
          `opening Modal changed content width from ${before.width} to ${openState.width}`,
        )
      }
    } finally {
      await page.evaluate(() => {
        document.getElementById("e2e-mobile-probe")?.remove()
        document.getElementById("e2e-wide-overflow")?.remove()
      })
      await cdp.send("Emulation.clearDeviceMetricsOverride").catch(() => {})
      await cdp.detach().catch(() => {})
    }
  },
}

/**
 * https://github.com/spy4x/preact-components/issues/2111: where `closedby` is ignored (Safari), a
 * closed `Combobox` or `TagInput` calls `preventDefault()` without `stopPropagation()` on Escape so
 * Safari does not clear the input, which stops the platform's `cancel` event. Chromium stands in
 * for that engine by removing `closedBy` from `HTMLDialogElement.prototype` before opening the
 * dialog and removing `closedby` from the open element.
 */
function escapeWithoutClosedBySpecs(): Spec[] {
  return popupFields
    .filter((field) => field.name === "Combobox" || field.name === "TagInput")
    .map((field) => ({
      name: `${field.name} inside a Modal without closedby: the first Escape closes only its ` +
        `${field.popup} and its hint, the second closes the dialog`,
      pageId: "ui",
      run: async (page: Page) => {
        const hidden = await page.evaluate(() => {
          const proto = HTMLDialogElement.prototype
          const descriptor = Object.getOwnPropertyDescriptor(proto, "closedBy")
          if (descriptor === undefined) return false
          Object.assign(globalThis, { e2eClosedBy: descriptor })
          delete (proto as Partial<HTMLDialogElement>).closedBy
          return !("closedBy" in proto)
        })
        if (!hidden) throw new Error("HTMLDialogElement.prototype has no closedBy to take away")
        try {
          const dialog = await openFormDialog(page)
          await dialog.evaluate((element) => {
            const probe = { cancelCount: 0, escapePrevented: null as boolean | null }
            Object.assign(globalThis, { e2eEscapeProbe: probe })
            element.removeAttribute("closedby")
            element.addEventListener("cancel", () => {
              probe.cancelCount++
            })
            element.addEventListener("keydown", (event) => {
              if (event instanceof KeyboardEvent && event.key === "Escape") {
                probe.escapePrevented = event.defaultPrevented
              }
            })
          })

          const control = field.control(dialog)
          await field.open(control)
          await control.and(page.locator(`[aria-expanded="true"]`)).waitFor()
          const hint = field.hint!(dialog)
          await hintSurface(hint, true).waitFor()

          await page.keyboard.press("Escape")
          await control.and(page.locator(`[aria-expanded="false"]`)).waitFor()
          await hintSurface(hint, false).waitFor({ state: "attached" })
          await expectStillOpen(dialog, `the first Escape, closing the ${field.popup},`)

          await page.keyboard.press("Escape")
          const seen = await page.evaluate(async () => {
            const probe = (globalThis as {
              e2eEscapeProbe?: { cancelCount: number; escapePrevented: boolean | null }
            }).e2eEscapeProbe
            for (let k = 0; k < 2; k++) {
              await new Promise((resolve) => requestAnimationFrame(resolve))
            }
            return {
              open: document.querySelector(`dialog[data-e2e="guide-modal-form"]`)
                ?.matches(":modal") ?? false,
              cancelCount: probe?.cancelCount ?? -1,
              escapePrevented: probe?.escapePrevented ?? null,
            }
          })
          if (seen.escapePrevented !== true || seen.cancelCount !== 0) {
            throw new Error(
              `expected a defaultPrevented Escape with no cancel event, got ${
                JSON.stringify(seen)
              }`,
            )
          }
          if (seen.open) {
            throw new Error(`the second Escape from a closed ${field.name} left the Modal open`)
          }
          await dialog.waitFor({ state: "detached" })
        } finally {
          await page.evaluate(() => {
            const stored = globalThis as {
              e2eClosedBy?: PropertyDescriptor
              e2eEscapeProbe?: unknown
            }
            if (stored.e2eClosedBy) {
              Object.defineProperty(HTMLDialogElement.prototype, "closedBy", stored.e2eClosedBy)
              delete stored.e2eClosedBy
            }
            delete stored.e2eEscapeProbe
          })
        }
      },
    }))
}

const dismissals = [
  "click",
  "Escape",
  "Enter",
  "Close",
  "Escape after clicking text",
  "Escape after selecting text",
]

export const specs: readonly Spec[] = [
  {
    name: "Keyboard focus wraps in the outer Modal after the nested opener disappears",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 800 })
      const dialog = await openFormDialog(page)
      await dialog.getByRole("combobox", { name: "City" }).and(page.locator(":focus")).waitFor()
      // Keep a hover hint from covering City during the contrast scan.
      await page.mouse.move(0, 0)
      const trigger = dialog.getByRole("button", { name: "City help" })
      await trigger.press("Enter")
      const back = page.getByRole("button", { name: "Back to trip" })
      await page.locator('dialog[data-e2e="guide-modal-city-help"]:focus-within').waitFor()
      await trigger.evaluate((button) => button.remove())
      await back.press("Enter")
      await back.waitFor({ state: "hidden" })

      const expectFocus = async (name: string, step: string) => {
        const button = dialog.getByRole("button", { name, exact: true })
        const visible = await button.and(page.locator(":enabled:focus-visible")).evaluateAll(
          ([focused]) => {
            if (!focused) return false
            const rect = focused.getBoundingClientRect()
            return rect.width > 0 && rect.height > 0 &&
              rect.top >= 0 && rect.bottom <= innerHeight &&
              rect.left >= 0 && rect.right <= innerWidth
          },
        )
        if (!visible) throw new Error(`${step}: expected visible keyboard focus on ${name}`)
      }
      await expectFocus("Close", "Back to trip")
      await page.keyboard.press("Shift+Tab")
      await expectFocus("Save", "Shift+Tab")
      await page.keyboard.press("Tab")
      await expectFocus("Close", "Tab")
      await axeCleanIn(page, 'dialog[data-e2e="guide-modal-form"]')
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
      if (!await page.locator('#demo-Modal [data-e2e="modal-form-open"]:focus').count()) {
        throw new Error("Escape: expected focus on the button that opened the form")
      }
    },
  },
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name: `Modal accepts immediate typing after a controlled nested Modal closes (${colorScheme})`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      const dialog = await openFormDialog(page)
      const city = dialog.getByRole("combobox", { name: "City" })
      await city.focus()
      await dialog.getByRole("button", { name: "City help" })
        .evaluate((button) => (button as HTMLButtonElement).click())
      const help = 'dialog[data-e2e="guide-modal-city-help"]'
      await page.locator(help).and(page.locator(":focus-within")).waitFor()
      await axeCleanIn(page, help)
      // Keep the next paint from racing the first keystroke on a busy machine.
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000))
      try {
        await page.getByRole("button", { name: "Back to trip" }).click()
        await page.keyboard.type("Paris")
        const value = await city.inputValue()
        if (value !== "Paris") throw new Error(`City received "${value}" instead of "Paris"`)
      } finally {
        await page.clock.resume()
      }
    },
  })),
  ...dismissals.map((action): Spec => ({
    name: `Modal accepts typing after dismissing a nested confirmation with ${action}`,
    pageId: "ui",
    run: async (page) => {
      const dialog = await openFormDialog(page)
      const city = dialog.getByRole("combobox", { name: "City" })
      await city.focus()
      // Open the question without moving focus from City to the discard button.
      await dialog.getByRole("button", { name: "Discard trip", exact: true })
        .evaluate((button) => (button as HTMLButtonElement).click())
      const question = 'dialog[data-e2e="guide-modal-form-discard"]'
      const confirm = page.locator(question)
      await confirm.and(page.locator(":focus-within")).waitFor()
      await axeCleanIn(page, question)
      const keep = confirm.getByRole("button", { name: "Keep editing" })
      if (action === "click") await keep.click()
      else if (action === "Close") await confirm.getByRole("button", { name: "Close" }).click()
      else if (action === "Escape" || action === "Enter") await keep.press(action)
      else {
        const message = confirm.getByText("Your trip plan will be lost.")
        if (action === "Escape after clicking text") await message.click()
        else {
          await message.selectText()
          if (await page.evaluate(() => !getSelection()?.toString())) {
            throw new Error("The confirmation text was not selected")
          }
        }
        await page.keyboard.press("Escape")
      }
      await confirm.waitFor({ state: "detached" })
      if (!await city.evaluate((field) => field.matches(":focus"))) {
        throw new Error("City did not regain focus")
      }
      await page.keyboard.type("Pa")
      if (await city.inputValue() !== "Pa") throw new Error("City missed the first keystrokes")
    },
  })),
  {
    name: "Modal opens with focus on City and its list closed",
    pageId: "ui",
    run: async (page) => {
      const dialog = await openFormDialog(page)
      const city = dialog.getByRole("combobox", { name: "City" })
      if (!await city.evaluate((field) => field.matches(":focus"))) {
        throw new Error("City did not receive focus when the form opened")
      }
      if (await city.getAttribute("aria-expanded") !== "false") {
        throw new Error("Focusing City opened its list")
      }
      await page.keyboard.type("Pa")
      if (await city.inputValue() !== "Pa") throw new Error("City missed the first keystrokes")
    },
  },
  {
    name: "Modal opens with focus past unavailable fields and respects autofocus on reopen",
    pageId: "ui",
    run: async (page) => {
      // Supply fields before the browser chooses focus, without adding test controls to the guide.
      await page.evaluate(() => {
        const show = HTMLDialogElement.prototype.showModal
        let reopen = false
        HTMLDialogElement.prototype.showModal = function () {
          const city = this.querySelector("input[role=combobox]")
          if (!city) throw new Error("No City field in the form")
          if (reopen) {
            city.insertAdjacentHTML(
              "afterend",
              `<textarea autofocus aria-label="Notes"></textarea>`,
            )
          } else {
            city.insertAdjacentHTML(
              "beforebegin",
              `<input hidden><input type="hidden"><input disabled><input readonly><div inert><input></div>
               <div class="sr-only" aria-hidden="true"><input type="text" tabindex="-1"></div>
               <div aria-hidden="true"><input type="text"></div>
               <input type="text" tabindex="-1"><dialog open><input></dialog>
               <input type="button"><input type="submit"><input type="reset"><input type="image" alt="Go">
               <div contenteditable="false" tabindex="0"></div>`,
            )
          }
          reopen = true
          show.call(this)
        }
      })
      const dialog = await openFormDialog(page)
      const city = dialog.getByRole("combobox", { name: "City" })
      if (!await city.evaluate((field) => field.matches(":focus"))) {
        throw new Error("An unavailable field took focus before City")
      }
      await dialog.getByRole("button", { name: "Close", exact: true }).click()
      await dialog.waitFor({ state: "detached" })
      await openFormDialog(page)
      if (!await dialog.locator("textarea").evaluate((field) => field.matches(":focus"))) {
        throw new Error("The later field with autofocus lost focus to City")
      }
    },
  },
  // Test cases injected into the form dialog before showModal() picks initial focus. One spec per
  // group, so each group has its own time limit; each reopen runs the group's next case.
  ...Object.entries({
    "which radio is checked": [
      {
        label: "middle radio checked",
        html: `<form><input type="radio" name="role" value="viewer" aria-label="Viewer">` +
          `<input type="radio" name="role" value="supervisor" aria-label="Supervisor" checked>` +
          `<input type="radio" name="role" value="admin" aria-label="Admin"></form>`,
        expected: "Supervisor",
      },
      {
        label: "first radio checked",
        html: `<form><input type="radio" name="role" value="viewer" aria-label="Viewer" checked>` +
          `<input type="radio" name="role" value="supervisor" aria-label="Supervisor"></form>`,
        expected: "Viewer",
      },
      {
        label: "last radio checked",
        html: `<form><input type="radio" name="role" value="viewer" aria-label="Viewer">` +
          `<input type="radio" name="role" value="supervisor" aria-label="Supervisor">` +
          `<input type="radio" name="role" value="admin" aria-label="Admin" checked></form>`,
        expected: "Admin",
      },
      {
        label: "none checked",
        html: `<form><input type="radio" name="role" value="viewer" aria-label="Viewer">` +
          `<input type="radio" name="role" value="supervisor" aria-label="Supervisor"></form>`,
        expected: "Viewer",
      },
    ],
    "a checked radio that is unavailable": [
      {
        label: "checked radio disabled",
        html: `<form><input type="radio" name="role" value="viewer" aria-label="Viewer">` +
          `<input type="radio" name="role" value="supervisor" aria-label="Supervisor" checked disabled></form>`,
        expected: "Viewer",
      },
      {
        label: "checked radio hidden",
        html: `<form><input type="radio" name="role" value="viewer" aria-label="Viewer">` +
          `<input type="radio" name="role" value="supervisor" aria-label="Supervisor" checked hidden></form>`,
        expected: "Viewer",
      },
      {
        label: "checked radio inert",
        html: `<form><input type="radio" name="role" value="viewer" aria-label="Viewer">` +
          `<span inert><input type="radio" name="role" value="supervisor" aria-label="Supervisor" checked></span></form>`,
        expected: "Viewer",
      },
      {
        label: "checked radio aria-hidden",
        html: `<form><input type="radio" name="role" value="viewer" aria-label="Viewer">` +
          `<span aria-hidden="true"><input type="radio" name="role" value="supervisor" aria-label="Supervisor" checked></span></form>`,
        expected: "Viewer",
      },
    ],
    "a checked radio that is out of reach": [
      {
        label: "checked radio tabindex -1",
        html: `<form><input type="radio" name="role" value="viewer" aria-label="Viewer">` +
          `<input type="radio" name="role" value="supervisor" aria-label="Supervisor" checked tabindex="-1"></form>`,
        expected: "Viewer",
      },
      {
        label: "checked radio in nested dialog",
        html: `<form><input type="radio" name="role" value="viewer" aria-label="Viewer">` +
          `<dialog open><input type="radio" name="role" value="supervisor" aria-label="Supervisor" checked></dialog></form>`,
        expected: "Viewer",
      },
      {
        label: "checked radio display none refuses focus",
        html: `<form><input type="radio" name="role" value="viewer" aria-label="Viewer">` +
          `<input type="radio" name="role" value="supervisor" aria-label="Supervisor" checked style="display:none"></form>`,
        expected: "Viewer",
      },
    ],
    "radio group scope": [
      {
        label: "unnamed radios do not jump",
        html: `<form><input type="radio" value="a" aria-label="Unnamed A">` +
          `<input type="radio" value="b" aria-label="Unnamed B" checked></form>`,
        expected: "Unnamed A",
      },
      {
        label: "same name in separate forms",
        html: `<form><input type="radio" name="role" value="viewer" aria-label="Form A Viewer">` +
          `<input type="radio" name="role" value="editor" aria-label="Form A Editor"></form>` +
          `<form><input type="radio" name="role" value="viewer" aria-label="Form B Viewer" checked></form>`,
        expected: "Form A Viewer",
      },
      {
        label: "formless radio does not match form radio",
        html: `<input type="radio" name="role" value="loose" aria-label="Loose Viewer">` +
          `<form><input type="radio" name="role" value="scoped" aria-label="Form Admin" checked></form>`,
        expected: "Loose Viewer",
      },
      {
        label: "different radio names in same form",
        html: `<form><input type="radio" name="role" value="viewer" aria-label="Role Viewer">` +
          `<input type="radio" name="plan" value="pro" aria-label="Plan Pro" checked></form>`,
        expected: "Role Viewer",
      },
    ],
    "other fields and autofocus": [
      {
        label: "non-radio field before checked radio",
        html: `<input type="text" aria-label="Name">` +
          `<form><input type="radio" name="role" value="viewer" aria-label="Viewer">` +
          `<input type="radio" name="role" value="supervisor" aria-label="Supervisor" checked></form>`,
        expected: "Name",
      },
      {
        label: "unfocusable non-radio field before checked radio",
        html: `<input type="text" disabled aria-label="Locked">` +
          `<form><input type="radio" name="role" value="viewer" aria-label="Viewer">` +
          `<input type="radio" name="role" value="supervisor" aria-label="Supervisor" checked></form>`,
        expected: "Supervisor",
      },
      {
        label: "autofocus on unselected radio wins",
        html:
          `<form><input type="radio" name="role" value="viewer" aria-label="Viewer" autofocus>` +
          `<input type="radio" name="role" value="supervisor" aria-label="Supervisor" checked></form>`,
        expected: "Viewer",
      },
      {
        label: "autofocus on later field wins",
        html: `<form><input type="radio" name="role" value="viewer" aria-label="Viewer">` +
          `<input type="radio" name="role" value="supervisor" aria-label="Supervisor" checked></form>` +
          `<textarea autofocus aria-label="Notes"></textarea>`,
        expected: "Notes",
      },
    ],
  }).map(([group, cases]): Spec => ({
    name: `Modal opens with focus on the selected radio: ${group}`,
    pageId: "ui",
    run: async (page, operation) => {
      await page.evaluate((allCases) => {
        const show = HTMLDialogElement.prototype.showModal
        let index = 0
        HTMLDialogElement.prototype.showModal = function () {
          const city = this.querySelector("input[role=combobox]")
          if (!city) throw new Error("No City field in the form")
          const item = allCases[index++]
          if (!item) throw new Error(`Unexpected dialog open #${index}`)
          city.insertAdjacentHTML("beforebegin", item.html)
          show.call(this)
        }
      }, cases)

      for (const item of cases) {
        operation(item.label)
        const dialog = await openFormDialog(page)
        const actual = await page.evaluate(() => {
          const el = document.activeElement
          return el?.getAttribute("aria-label") || el?.textContent?.trim() || el?.tagName ||
            "nothing"
        })
        if (actual !== item.expected) {
          throw new Error(
            `focus landed on "${actual}", expected "${item.expected}"`,
          )
        }
        await dialog.getByRole("button", { name: "Close", exact: true }).click()
        await dialog.waitFor({ state: "detached" })
      }
      operation("")
    },
  })),
  {
    name: "Modal opens with focus on Close when it has no fields",
    pageId: "ui",
    run: async (page) => {
      await page.locator("#demo-Modal").getByRole("button", { name: "default dialog" }).click()
      const dialog = page.locator(`dialog[data-e2e="guide-modal"]`)
      await dialog.waitFor()
      const close = dialog.getByRole("button", { name: "Close", exact: true })
      if (!await close.evaluate((button) => button.matches(":focus"))) {
        throw new Error("Close did not receive focus when the fieldless dialog opened")
      }
    },
  },
  ...escapeInsideModalSpecs(),
  ...focusedHintSpecs(),
  pointerOnlyHintSpec,
  {
    name: "A tapped Tooltip button shows its hint until blur or Escape",
    pageId: "ui",
    run: async (page: Page) => {
      const browser = page.context().browser()
      if (!browser) throw new Error("the spec's page has no browser to open a context in")
      const context = await browser.newContext({
        hasTouch: true,
        isMobile: true,
        viewport: { width: 390, height: 844 },
      })
      try {
        const touch = await context.newPage()
        await touch.goto(page.url())
        await touch.locator(`html[data-hydrated="true"]`).waitFor()
        const dialog = await openFormDialog(touch)
        const trigger = dialog.getByRole("button", { name: "About Escape" })
        await trigger.tap()
        await trigger.and(touch.locator(":focus")).waitFor()
        if (!await hintSurface(trigger, true).isVisible()) {
          throw new Error("the tapped button received focus without showing its hint")
        }
        await axeCleanIn(
          touch,
          'dialog[data-e2e="guide-modal-form"] button[aria-label="About Escape"]',
        )
        await dialog.getByRole("combobox", { name: "City" }).tap()
        await hintSurface(trigger, true).waitFor({ state: "hidden" })
        await trigger.tap()
        await hintSurface(trigger, true).waitFor()
        await touch.keyboard.press("Escape")
        await expectStillOpen(dialog, "the Escape that hid the tapped hint")
        await hintSurface(trigger, false).waitFor({ state: "attached" })
        await touch.keyboard.press("Escape")
        await dialog.waitFor({ state: "detached" })
      } finally {
        await context.close()
      }
    },
  },
  {
    name: "A clicked Tooltip button stays focused but loses its hint when the pointer leaves",
    pageId: "ui",
    run: async (page: Page) => {
      await page.setViewportSize({ width: 360, height: 800 })
      const dialog = await openFormDialog(page)
      const trigger = dialog.getByRole("button", { name: "About Escape" })
      await trigger.click()
      await hintSurface(trigger, true).waitFor()
      await page.mouse.move(0, 0)
      await trigger.and(page.locator(":focus")).waitFor()
      if (await hintSurface(trigger, true).isVisible()) {
        throw new Error("the clicked button kept its hint after the pointer left")
      }
    },
  },
  ...[true, false].map((leave) => ({
    name: `A clicked Tooltip button ${leave ? "after pointer leave" : "still hovered"} ` +
      "lets one Escape close the Modal",
    pageId: "ui" as const,
    run: async (page: Page) => {
      await page.setViewportSize({ width: 390, height: 800 })
      const dialog = await openFormDialog(page)
      const trigger = dialog.getByRole("button", { name: "About Escape" })
      await dialog.getByRole("button", { name: "City help" }).press("Shift+Tab")
      await hintSurface(trigger, true).waitFor()
      await trigger.click()
      if (leave) await page.mouse.move(0, 0)
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
      await page.locator(`#demo-Modal [data-e2e="modal-form-open"]:focus`).waitFor()
    },
  })),
  phoneLayoutSpec,
  desktopCloseSpec,
  nestedDialogSpec,
  nestedConfirmFocusSpec,
  fullHeightScrollLockSpec,
  overflowXBothScrollLockSpec,
  mobileOverflowScrollLockSpec,
  longTitleWrapSpec,
  ...escapeWithoutClosedBySpecs(),
  {
    name: "Tab wraps inside a Modal and Escape closes after wrapping",
    pageId: "ui",
    run: async (page) => {
      const openDefault = async () => {
        await page.locator("#demo-Modal").getByRole("button", { name: "default dialog" }).click()
        const dialog = page.locator(`dialog[data-e2e="guide-modal"]`)
        await dialog.waitFor()
        return dialog
      }
      const focusName = () =>
        page.evaluate(() => {
          const el = document.activeElement
          if (!el) return "nothing"
          if (el === document.body || el === document.documentElement) return el.tagName
          return el.getAttribute("aria-label") || el.textContent?.trim() || el.tagName
        })
      const expectFocus = async (wanted: string, step: string) => {
        const actual = await focusName()
        if (actual !== wanted) {
          throw new Error(`${step}: focus went to "${actual}", wanted "${wanted}"`)
        }
      }

      // Forward Tab across every control, then wrap from Save past unavailable controls to Close.
      const dialog = await openDefault()
      await expectFocus("Close", "opening default modal")
      await dialog.getByRole("button", { name: "Save", exact: true }).evaluate((save) => {
        save.insertAdjacentHTML(
          "afterend",
          `<button type="button" disabled>Disabled</button>` +
            `<button type="button" tabindex="-1">Skip</button>` +
            `<button type="button" hidden>Hidden</button>` +
            `<button type="button" style="visibility: hidden">Ghost</button>` +
            `<div inert><button type="button">Inert</button></div>` +
            `<dialog><button type="button">Closed nested</button></dialog>`,
        )
      })
      await page.keyboard.press("Tab")
      await expectFocus("advance to step 2", "Tab from Close")
      await page.keyboard.press("Tab")
      await expectFocus("Cancel", "Tab from advance to step 2")
      await page.keyboard.press("Tab")
      await expectFocus("Save", "Tab from Cancel")
      await page.keyboard.press("Tab")
      await expectFocus("Close", "Tab from Save")
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })

      // Backward Shift+Tab from Close wraps to Save, and Escape closes after wrapping.
      const reopened = await openDefault()
      await expectFocus("Close", "reopening default modal")
      await page.keyboard.press("Shift+Tab")
      await expectFocus("Save", "Shift+Tab from Close")
      await page.keyboard.press("Escape")
      await reopened.waitFor({ state: "detached" })
    },
  },
  {
    name: "Tab and Shift+Tab keep focus on Close in a single-control Modal",
    pageId: "ui",
    run: async (page) => {
      await page.locator(`#demo-Modal [data-e2e="modal-uncontrolled-open"]`).click()
      const dialog = page.locator(`dialog[data-e2e="guide-modal-uncontrolled"]`)
      await dialog.waitFor()
      const close = dialog.getByRole("button", { name: "Close", exact: true })
      if (!await close.evaluate((el) => el.matches(":focus"))) {
        throw new Error("Close did not start focused in the single-control Modal")
      }
      await page.keyboard.press("Tab")
      const afterTab = await page.evaluate(() =>
        document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName ??
          "nothing"
      )
      if (afterTab !== "Close") {
        throw new Error(`Tab in single-control Modal moved focus to "${afterTab}", wanted "Close"`)
      }
      await page.keyboard.press("Shift+Tab")
      const afterShiftTab = await page.evaluate(() =>
        document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName ??
          "nothing"
      )
      if (afterShiftTab !== "Close") {
        throw new Error(
          `Shift+Tab in single-control Modal moved focus to "${afterShiftTab}", wanted "Close"`,
        )
      }
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
    },
  },
  {
    name: "Tab wraps inside a nested ConfirmDialog without leaving it for the outer Modal",
    pageId: "ui",
    run: async (page) => {
      const dialog = await openFormDialog(page)
      await dialog.getByRole("button", { name: "Discard trip", exact: true }).click()
      const confirm = page.locator(`dialog[data-e2e="guide-modal-form-discard"]`)
      await page.locator(`dialog[data-e2e="guide-modal-form-discard"]:focus-within`).waitFor()
      const focusState = () =>
        page.evaluate(() => {
          const nested = document.querySelector(`dialog[data-e2e="guide-modal-form-discard"]`)
          const el = document.activeElement
          const name = !el
            ? "nothing"
            : el === document.body || el === document.documentElement
            ? el.tagName
            : el.getAttribute("aria-label") || el.textContent?.trim() || el.tagName
          return { name, inConfirm: nested?.contains(el) ?? false }
        })
      const expectConfirmFocus = async (wanted: string, step: string) => {
        const state = await focusState()
        if (!state.inConfirm || state.name !== wanted) {
          throw new Error(
            `${step}: focus went to "${state.name}" (inConfirm=${state.inConfirm}), ` +
              `wanted "${wanted}" inside ConfirmDialog`,
          )
        }
      }

      // Stops in guide-modal-form-discard are Close (header X), Keep editing, Discard trip.
      await confirm.getByRole("button", { name: "Discard trip", exact: true }).focus()
      await page.keyboard.press("Tab")
      await expectConfirmFocus("Close", "Tab from Discard trip in nested ConfirmDialog")
      await page.keyboard.press("Tab")
      await expectConfirmFocus("Keep editing", "Tab from Close in nested ConfirmDialog")
      await page.keyboard.press("Shift+Tab")
      await expectConfirmFocus("Close", "Shift+Tab from Keep editing in nested ConfirmDialog")
      await page.keyboard.press("Shift+Tab")
      await expectConfirmFocus("Discard trip", "Shift+Tab from Close in nested ConfirmDialog")
      await page.keyboard.press("Escape")
      await confirm.waitFor({ state: "detached" })
      await expectStillOpen(dialog, "Escape in nested ConfirmDialog")
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
    },
  },
  {
    name: "Tab inside an open HelpPopover in a Modal stays in the popover",
    pageId: "ui",
    run: async (page) => {
      const dialog = await openFormDialog(page)
      await dialog.locator(`[data-e2e="guide-modal-form-help"]`).click()
      const panel = dialog.locator(`[data-e2e="guide-modal-form-help-panel"]:popover-open`)
      await panel.waitFor()
      const inside = () =>
        page.evaluate(() => {
          const open = document.querySelector(`[data-e2e="guide-modal-form-help-panel"]`)
          return {
            inPanel: open?.contains(document.activeElement) ?? false,
            active: document.activeElement?.getAttribute("aria-label") ||
              document.activeElement?.getAttribute("role") ||
              document.activeElement?.tagName || "nothing",
          }
        })
      // Heading -> Close -> region -> wraps back to Close, all inside the popover panel.
      for (const step of ["heading to Close", "Close to region", "region back to Close"]) {
        await page.keyboard.press("Tab")
        const state = await inside()
        if (!state.inPanel) {
          throw new Error(
            `Tab (${step}) left HelpPopover for "${state.active}" inside the outer Modal`,
          )
        }
      }
      await page.keyboard.press("Escape")
      await panel.waitFor({ state: "hidden" })
      await expectStillOpen(dialog, "Escape closing HelpPopover")
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
    },
  },
  {
    name: "Tab reaches trailing iframe, video controls, contentEditable, and scroller in a Modal",
    pageId: "ui",
    run: async (page) => {
      const cases: readonly { label: string; html: string; wanted: string }[] = [
        {
          label: "iframe",
          html: `<iframe aria-label="Frame" title="Frame" src="about:blank"></iframe>`,
          wanted: "Frame",
        },
        {
          label: "video controls",
          html: `<video aria-label="Clip" controls width="200" height="40"></video>`,
          wanted: "Clip",
        },
        {
          label: "audio controls",
          html: `<audio aria-label="Audio" controls></audio>`,
          wanted: "Audio",
        },
        {
          label: "contentEditable",
          html: `<div contenteditable="true" aria-label="Editable">Note</div>`,
          wanted: "Editable",
        },
        {
          label: "scrolling area",
          html:
            `<div aria-label="Scroller" style="height: 40px; overflow-y: auto"><p style="height: 120px">Long scrolling content</p></div>`,
          wanted: "Scroller",
        },
      ]
      const focusName = () =>
        page.evaluate(() => {
          const el = document.activeElement
          if (!el) return "nothing"
          if (el === document.body || el === document.documentElement) return el.tagName
          return el.getAttribute("aria-label") || el.textContent?.trim() || el.tagName
        })
      const expectFocus = async (wanted: string, step: string) => {
        const actual = await focusName()
        if (actual !== wanted) {
          throw new Error(`${step}: focus went to "${actual}", wanted "${wanted}"`)
        }
      }

      for (const item of cases) {
        await page.locator(`#demo-Modal [data-e2e="modal-uncontrolled-open"]`).click()
        const dialog = page.locator(`dialog[data-e2e="guide-modal-uncontrolled"]`)
        await dialog.waitFor()
        await dialog.evaluate((el, markup) => {
          el.querySelector("div")?.insertAdjacentHTML("beforeend", markup)
        }, item.html)
        await expectFocus("Close", `opening Modal with ${item.label}`)
        await page.keyboard.press("Tab")
        await expectFocus(item.wanted, `Tab from Close to ${item.label}`)
        if (item.label === "video controls" || item.label === "audio controls") {
          // Chromium exposes multiple built-in stops inside media controls even without a source.
          let stepped = 0
          while (stepped < 15) {
            await page.keyboard.press("Tab")
            const actual = await focusName()
            if (actual === "Close") break
            if (actual !== item.wanted) {
              throw new Error(
                `Tab from ${item.label}: focus went to "${actual}", wanted "${item.wanted}" or "Close"`,
              )
            }
            stepped++
          }
          await expectFocus("Close", `Tab from ${item.label} back to Close`)
        } else {
          await page.keyboard.press("Tab")
          await expectFocus("Close", `Tab from ${item.label} back to Close`)
        }
        await page.keyboard.press("Shift+Tab")
        await expectFocus(item.wanted, `Shift+Tab from Close to ${item.label}`)
        // Keydown inside an iframe never bubbles to the outer dialog, so tab back to Close first.
        if (item.label === "iframe") {
          await page.keyboard.press("Tab")
          await expectFocus("Close", "Tab from iframe back to Close before Escape")
        }
        await page.keyboard.press("Escape")
        await dialog.waitFor({ state: "detached" })
      }
    },
  },
  {
    name: "Tab wraps around a trailing radio group in a Modal and Escape closes after wrapping",
    pageId: "ui",
    run: async (page) => {
      const focusName = () =>
        page.evaluate(() => {
          const el = document.activeElement
          if (!el) return "nothing"
          if (el === document.body || el === document.documentElement) return el.tagName
          return el.getAttribute("aria-label") || el.textContent?.trim() || el.tagName
        })
      const expectFocus = async (wanted: string, step: string) => {
        const actual = await focusName()
        if (actual !== wanted) {
          throw new Error(`${step}: focus went to "${actual}", wanted "${wanted}"`)
        }
      }

      await page.locator(`#demo-Modal [data-e2e="modal-uncontrolled-open"]`).click()
      const dialog = page.locator(`dialog[data-e2e="guide-modal-uncontrolled"]`)
      await dialog.waitFor()
      await dialog.evaluate((el) => {
        el.querySelector("div")?.insertAdjacentHTML(
          "beforeend",
          `<form>` +
            `<input type="radio" name="plan" value="a" aria-label="Plan A" checked>` +
            `<input type="radio" name="plan" value="b" aria-label="Plan B">` +
            `<input type="radio" name="plan" value="c" aria-label="Plan C">` +
            `</form>`,
        )
      })
      await expectFocus("Close", "opening Modal with radio group")
      await page.keyboard.press("Shift+Tab")
      await expectFocus("Plan A", "Shift+Tab from Close to checked radio")
      await page.keyboard.press("Tab")
      await expectFocus("Close", "Tab from checked radio back to Close")
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
    },
  },
  {
    name: "Tab steps through a trailing date input in a Modal before wrapping",
    pageId: "ui",
    run: async (page) => {
      const focusName = () =>
        page.evaluate(() => {
          const el = document.activeElement
          if (!el) return "nothing"
          if (el === document.body || el === document.documentElement) return el.tagName
          return el.getAttribute("aria-label") || el.textContent?.trim() || el.tagName
        })
      const expectFocus = async (wanted: string, step: string) => {
        const actual = await focusName()
        if (actual !== wanted) {
          throw new Error(`${step}: focus went to "${actual}", wanted "${wanted}"`)
        }
      }
      await page.locator(`#demo-Modal [data-e2e="modal-uncontrolled-open"]`).click()
      const dateDialog = page.locator(`dialog[data-e2e="guide-modal-uncontrolled"]`)
      await dateDialog.waitFor()
      await dateDialog.evaluate((el) => {
        el.querySelector("div")?.insertAdjacentHTML(
          "beforeend",
          `<input type="date" aria-label="Trip date">`,
        )
      })
      await expectFocus("Close", "opening Modal with trailing date input")
      for (const part of ["month", "day", "year", "calendar button"]) {
        await page.keyboard.press("Tab")
        await expectFocus("Trip date", `Tab into trailing date input (${part})`)
      }
      await page.keyboard.press("Tab")
      await expectFocus("Close", "Tab past trailing date input calendar button")
      await page.keyboard.press("Escape")
      await dateDialog.waitFor({ state: "detached" })
    },
  },
  {
    name: "Tab steps through playable video and audio controls in a Modal before wrapping",
    pageId: "ui",
    run: async (page) => {
      const focusName = () =>
        page.evaluate(() => {
          const el = document.activeElement
          if (!el) return "nothing"
          if (el === document.body || el === document.documentElement) return el.tagName
          return el.getAttribute("aria-label") || el.textContent?.trim() || el.tagName
        })
      const expectFocus = async (wanted: string, step: string) => {
        const actual = await focusName()
        if (actual !== wanted) {
          throw new Error(`${step}: focus went to "${actual}", wanted "${wanted}"`)
        }
      }
      const audioSrc = await page.evaluate(() => {
        const sampleRate = 8000
        const samples = sampleRate
        const buffer = new ArrayBuffer(44 + samples)
        const view = new DataView(buffer)
        const write = (offset: number, text: string) => {
          for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
        }
        write(0, "RIFF")
        view.setUint32(4, 36 + samples, true)
        write(8, "WAVE")
        write(12, "fmt ")
        view.setUint32(16, 16, true)
        view.setUint16(20, 1, true)
        view.setUint16(22, 1, true)
        view.setUint32(24, sampleRate, true)
        view.setUint32(28, sampleRate, true)
        view.setUint16(32, 1, true)
        view.setUint16(34, 8, true)
        write(36, "data")
        view.setUint32(40, samples, true)
        const bytes = new Uint8Array(buffer)
        bytes.fill(128, 44)
        let binary = ""
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
        return `data:audio/wav;base64,${btoa(binary)}`
      })
      const mediaCases = [
        {
          label: "playable video",
          tag: "video",
          wanted: "Playable clip",
          html:
            `<video aria-label="Playable clip" controls width="320" height="180" preload="metadata" src="video-demo/clip.webm"></video>`,
        },
        {
          label: "playable audio",
          tag: "audio",
          wanted: "Playable audio",
          html:
            `<audio aria-label="Playable audio" controls preload="metadata" src="${audioSrc}"></audio>`,
        },
      ] as const
      for (const media of mediaCases) {
        await page.locator(`#demo-Modal [data-e2e="modal-uncontrolled-open"]`).click()
        const dialog = page.locator(`dialog[data-e2e="guide-modal-uncontrolled"]`)
        await dialog.waitFor()
        await dialog.evaluate((el, markup) => {
          el.querySelector("div")?.insertAdjacentHTML("beforeend", markup)
        }, media.html)
        const loaded = await dialog.locator(media.tag).evaluate(async (el) => {
          const element = el as HTMLMediaElement
          if (element.readyState < 1) {
            await new Promise<void>((resolve, reject) => {
              const timer = setTimeout(() => reject(new Error("timed out loading metadata")), 5000)
              element.addEventListener("loadedmetadata", () => {
                clearTimeout(timer)
                resolve()
              }, { once: true })
              element.addEventListener("error", () => {
                clearTimeout(timer)
                reject(new Error(`media error ${element.error?.code ?? "unknown"}`))
              }, { once: true })
            })
          }
          // Let Chromium's ResizeObserver lay out built-in media controls and clear their initial
          // inline `display: none`, or Tab skips straight past them (#2477).
          for (let k = 0; k < 2; k++) await new Promise((resolve) => requestAnimationFrame(resolve))
          return { readyState: element.readyState, duration: element.duration }
        })
        if (loaded.readyState < 1 || !Number.isFinite(loaded.duration) || loaded.duration <= 0) {
          throw new Error(
            `${media.label} did not load playable metadata: ${JSON.stringify(loaded)}`,
          )
        }
        await expectFocus("Close", `opening Modal with ${media.label}`)
        await page.keyboard.press("Tab")
        await expectFocus(media.wanted, `Tab from Close into ${media.label}`)
        let innerStops = 1
        while (innerStops < 15) {
          await page.keyboard.press("Tab")
          const actual = await focusName()
          if (actual === "Close") break
          if (actual !== media.wanted) {
            throw new Error(
              `Tab ${
                innerStops + 1
              } in ${media.label}: focus went to "${actual}", wanted "${media.wanted}" or "Close"`,
            )
          }
          innerStops++
        }
        if (innerStops <= 1) {
          throw new Error(
            `${media.label} wrapped after ${innerStops} Tab stop, skipping built-in controls`,
          )
        }
        await expectFocus("Close", `Tab past last control of ${media.label}`)
        await page.keyboard.press("Escape")
        await dialog.waitFor({ state: "detached" })
      }
    },
  },
  {
    name: "Tab and Shift+Tab step through a leading date input in a Modal before wrapping",
    pageId: "ui",
    run: async (page) => {
      const focusName = () =>
        page.evaluate(() => {
          const el = document.activeElement
          if (!el) return "nothing"
          if (el === document.body || el === document.documentElement) return el.tagName
          return el.getAttribute("aria-label") || el.textContent?.trim() || el.tagName
        })
      const expectFocus = async (wanted: string, step: string) => {
        const actual = await focusName()
        if (actual !== wanted) {
          throw new Error(`${step}: focus went to "${actual}", wanted "${wanted}"`)
        }
      }
      await page.locator(`#demo-Modal [data-e2e="modal-uncontrolled-open"]`).click()
      const leadingDialog = page.locator(`dialog[data-e2e="guide-modal-uncontrolled"]`)
      await leadingDialog.waitFor()
      await leadingDialog.evaluate((el) => {
        el.querySelector("header button")?.remove()
        const body = el.querySelector("div")
        body?.insertAdjacentHTML(
          "afterbegin",
          `<input type="date" aria-label="Start date"><button type="button">Done</button>`,
        )
        ;(body?.querySelector("input") as HTMLInputElement | null)?.focus()
      })
      await expectFocus("Start date", "focusing leading date input (month)")
      await page.keyboard.press("Tab")
      await expectFocus("Start date", "Tab from month to day")
      await page.keyboard.press("Tab")
      await expectFocus("Start date", "Tab from day to year")
      await page.keyboard.press("Shift+Tab")
      await expectFocus("Start date", "Shift+Tab from year to day")
      await page.keyboard.press("Shift+Tab")
      await expectFocus("Start date", "Shift+Tab from day to month")
      await page.keyboard.press("Shift+Tab")
      await expectFocus("Done", "Shift+Tab from month wrapping to Done")
      await page.keyboard.press("Escape")
      await leadingDialog.waitFor({ state: "detached" })
    },
  },
  ...(["light", "dark"] as const).flatMap((colorScheme) =>
    (["ltr", "rtl"] as const).map((dir): Spec => ({
      name:
        `Modal at 375x500: tall body scrolls alone while header and footer stay in view (${colorScheme}, ${dir})`,
      pageId: "ui",
      colorScheme,
      run: async (page, operation) => {
        await page.setViewportSize({ width: 375, height: 500 })
        if (colorScheme === "dark") {
          await page.locator("html.dark").waitFor({ state: "attached" })
        }
        if (dir === "rtl") {
          operation("reloading in rtl")
          const url = new URL(page.url())
          url.searchParams.set("dir", "rtl")
          await page.goto(url.href)
          await page.locator(`html[dir="rtl"][data-hydrated="true"]`).waitFor()
          await page.locator(`html[data-shown-page="ui"]`).waitFor({ state: "attached" })
          if (colorScheme === "dark") {
            await page.locator("html.dark").waitFor({ state: "attached" })
          }
          operation("")
        }
        await page.locator("#demo-Modal").getByRole("button", { name: "default dialog" }).click()
        const dialog = page.locator(`dialog[data-e2e="guide-modal"]`)
        await dialog.waitFor()

        const shortCheck = await dialog.evaluate((el) => {
          const body = el.querySelector<HTMLElement>(":scope > div")!
          return {
            bodyOverflow: body.scrollHeight > body.clientHeight + 0.5,
            dialogOverflow: el.scrollHeight > el.clientHeight + 0.5,
            colorScheme: getComputedStyle(el).colorScheme,
          }
        })
        if (shortCheck.bodyOverflow || shortCheck.dialogOverflow) {
          throw new Error(
            `short Modal overflowed at 375x500 (${colorScheme}, ${dir}): ` +
              JSON.stringify(shortCheck),
          )
        }
        if (colorScheme === "dark" && shortCheck.colorScheme !== "dark") {
          throw new Error(
            `Modal colorScheme in dark mode (${dir}) was "${shortCheck.colorScheme}", wanted "dark"`,
          )
        }
        operation("scanning the short dialog")
        await axeCleanIn(page, `dialog[data-e2e="guide-modal"]`)
        operation("")

        const before = await dialog.evaluate((el) => {
          const body = el.querySelector<HTMLElement>(":scope > div")!
          for (let i = 1; i <= 20; i++) {
            const p = document.createElement("p")
            p.textContent =
              `Paragraph ${i}: long scrolling content inside the modal body so it exceeds a short phone screen.`
            body.append(p)
          }
          const header = el.querySelector<HTMLElement>(":scope > header")!
          const footer = el.querySelector<HTMLElement>(":scope > footer")!
          const box = (node: Element) => {
            const r = node.getBoundingClientRect()
            return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
          }
          const buttons = [...footer.querySelectorAll("button")].map((button) => {
            const r = button.getBoundingClientRect()
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
            return {
              label: button.textContent?.trim() ?? button.tagName,
              top: r.top,
              bottom: r.bottom,
              hitInside: hit !== null && button.contains(hit),
            }
          })
          return {
            dialog: box(el),
            header: box(header),
            footer: box(footer),
            buttons,
            bodyScrollHeight: body.scrollHeight,
            bodyClientHeight: body.clientHeight,
          }
        })

        const context = `375x500 (${colorScheme}, ${dir})`
        if (
          Math.abs(before.dialog.top - 16) > 1 || Math.abs(before.dialog.bottom - 484) > 1
        ) {
          throw new Error(
            `dialog rect ${before.dialog.top}…${before.dialog.bottom} did not fill the 16…484 viewport cap at ${context}`,
          )
        }
        if (before.header.top < 16 - 0.5 || before.header.bottom > 484 + 0.5) {
          throw new Error(
            `header rect ${before.header.top}…${before.header.bottom} fell outside 16…484 at ${context}`,
          )
        }
        if (before.footer.top < 16 - 0.5 || before.footer.bottom > 484 + 0.5) {
          throw new Error(
            `footer rect ${before.footer.top}…${before.footer.bottom} fell outside 16…484 at ${context}`,
          )
        }
        for (const button of before.buttons) {
          if (
            button.top < before.footer.top - 0.5 || button.bottom > before.footer.bottom + 0.5 ||
            button.top < 16 - 0.5 || button.bottom > 484 + 0.5 || !button.hitInside
          ) {
            throw new Error(
              `footer button "${button.label}" is not wholly visible without scrolling at ${context}: ` +
                JSON.stringify(button),
            )
          }
        }
        if (before.bodyScrollHeight <= before.bodyClientHeight) {
          throw new Error(
            `tall Modal body did not overflow (${before.bodyScrollHeight} <= ${before.bodyClientHeight}) at ${context}`,
          )
        }

        const after = await dialog.evaluate((el) => {
          const body = el.querySelector<HTMLElement>(":scope > div")!
          const header = el.querySelector<HTMLElement>(":scope > header")!
          const footer = el.querySelector<HTMLElement>(":scope > footer")!
          body.scrollTop = body.scrollHeight
          return {
            bodyScrollTop: body.scrollTop,
            dialogScrollTop: el.scrollTop,
            headerTop: header.getBoundingClientRect().top,
            footerTop: footer.getBoundingClientRect().top,
          }
        })
        if (after.bodyScrollTop <= 0) {
          throw new Error(
            `tall Modal body did not scroll (scrollTop=${after.bodyScrollTop}) at ${context}`,
          )
        }
        if (after.dialogScrollTop !== 0) {
          throw new Error(`dialog scrolled (scrollTop=${after.dialogScrollTop}) at ${context}`)
        }
        if (
          Math.abs(after.headerTop - before.header.top) > 0.5 ||
          Math.abs(after.footerTop - before.footer.top) > 0.5
        ) {
          throw new Error(
            `header/footer moved on body scroll at ${context}: ` +
              JSON.stringify({
                beforeHeaderTop: before.header.top,
                beforeFooterTop: before.footer.top,
                after,
              }),
          )
        }
        // Scan header and footer separately while scrolled: axe leaves paragraphs clipped across
        // an `overflow-y-auto` edge as `incomplete` for `color-contrast`, while the whole short
        // dialog was scanned above.
        operation("scanning the tall dialog's header and footer")
        await axeCleanIn(page, [
          `dialog[data-e2e="guide-modal"] > header`,
          `dialog[data-e2e="guide-modal"] > footer`,
        ])
        operation("")

        await dialog.getByRole("button", { name: "Close", exact: true }).click()
        await dialog.waitFor({ state: "detached" })
      },
    }))
  ),
  {
    name:
      "Modal opened on a loading placeholder closes on Escape and returns focus after content loads",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1280, height: 500 })
      await page.clock.install()
      await page.clock.pauseAt(Date.now() + 60_000)
      const trigger = page.locator(`#demo-Modal [data-e2e="modal-loading-open"]`)
      await trigger.click()
      const dialog = page.locator(`dialog[data-e2e="guide-modal-loading"]`)
      // Preact schedules `useEffect` on rAF, so step past one frame without firing the 250 ms swap.
      await page.clock.runFor(50)
      await dialog.waitFor()
      await dialog.getByText("Loading items…").waitFor()
      const whileLoading = await page.evaluate(() => {
        const el = document.activeElement
        const body = document.querySelector(`dialog[data-e2e="guide-modal-loading"] > div`)
        const heading = document.querySelector(`dialog[data-e2e="guide-modal-loading"] header h2`)
        return {
          activeTag: el?.tagName ?? "none",
          activeIsBodyDiv: el === body,
          overflows: body ? body.scrollHeight > body.clientHeight : false,
          tabIndex: body?.getAttribute("tabindex") ?? null,
          role: body?.getAttribute("role") ?? null,
          labelledBy: body?.getAttribute("aria-labelledby") ?? null,
          headingId: heading?.id ?? null,
        }
      })
      if (
        !whileLoading.overflows || whileLoading.tabIndex !== "0" ||
        whileLoading.role !== "region" || whileLoading.labelledBy === null ||
        whileLoading.labelledBy !== whileLoading.headingId
      ) {
        throw new Error(
          `loading scrolling dialog body missing keyboard/region attrs: ${
            JSON.stringify(whileLoading)
          }`,
        )
      }
      await page.clock.resume()
      await dialog.getByText("Content loaded. Press Escape to close.").waitFor()
      const beforeEscape = await page.evaluate(() => {
        const el = document.activeElement
        const body = document.querySelector(`dialog[data-e2e="guide-modal-loading"] > div`)
        return {
          activeTag: el?.tagName ?? "none",
          onBody: el === document.body,
          bodyTabIndex: body?.getAttribute("tabindex") ?? null,
          bodyRole: body?.getAttribute("role") ?? null,
          bodyLabelledBy: body?.getAttribute("aria-labelledby") ?? null,
        }
      })
      if (
        !beforeEscape.onBody || beforeEscape.bodyTabIndex !== null ||
        beforeEscape.bodyRole !== null || beforeEscape.bodyLabelledBy !== null
      ) {
        throw new Error(
          `loaded short dialog body kept scroll attributes or did not drop focus to body: ${
            JSON.stringify(beforeEscape)
          }`,
        )
      }
      await page.keyboard.press("Escape")
      const stillOpen = await page.evaluate(async () => {
        for (let k = 0; k < 2; k++) await new Promise((resolve) => requestAnimationFrame(resolve))
        return document.querySelector(`dialog[data-e2e="guide-modal-loading"]`)
          ?.matches(":modal") ?? false
      })
      if (stillOpen) {
        throw new Error(
          `Escape left the loaded dialog open (whileLoading=${JSON.stringify(whileLoading)}, ` +
            `beforeEscape=${JSON.stringify(beforeEscape)})`,
        )
      }
      await dialog.waitFor({ state: "detached" })
      await page.locator(`#demo-Modal [data-e2e="modal-loading-open"]:focus`).waitFor()
      return `whileLoading=${
        JSON.stringify(whileLoading)
      }, activeBeforeEscape=${beforeEscape.activeTag}, onBody=${beforeEscape.onBody}`
    },
  },
  {
    name: "A nested ConfirmDialog closes alone on Escape when focus falls to document.body",
    pageId: "ui",
    run: async (page) => {
      const dialog = await openFormDialog(page)
      await dialog.getByRole("button", { name: "Discard trip", exact: true }).click()
      const confirm = page.locator(`dialog[data-e2e="guide-modal-form-discard"]`)
      await page.locator(`dialog[data-e2e="guide-modal-form-discard"]:focus-within`).waitFor()
      const activeTag = await page.evaluate(() => {
        ;(document.activeElement as HTMLElement | null)?.blur()
        return document.activeElement?.tagName ?? "none"
      })
      if (activeTag !== "BODY") {
        throw new Error(`expected focus on BODY after blur, got ${activeTag}`)
      }
      await page.keyboard.press("Escape")
      await confirm.waitFor({ state: "detached" })
      await expectStillOpen(dialog, "Escape from document.body closing nested ConfirmDialog")
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
    },
  },
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name: `Modal with a long plain list and only a footer control passes axe-core (${colorScheme})`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      await page.setViewportSize({ width: 1280, height: 500 })
      if (colorScheme === "dark") {
        await page.locator("html.dark").waitFor({ state: "attached" })
      }
      await page.locator(`#demo-Modal [data-e2e="modal-list-open"]`).click()
      const dialog = page.locator(`dialog[data-e2e="guide-modal-list"]`)
      await dialog.waitFor()
      const state = await dialog.evaluate((el) => {
        const body = el.querySelector<HTMLElement>(":scope > div")!
        const heading = el.querySelector<HTMLElement>("header h2")
        return {
          overflows: body.scrollHeight > body.clientHeight,
          focusableInBody: body.querySelectorAll(
            "a[href], button, input, select, textarea, summary, iframe, [tabindex]",
          ).length,
          tabIndex: body.getAttribute("tabindex"),
          role: body.getAttribute("role"),
          labelledBy: body.getAttribute("aria-labelledby"),
          headingId: heading?.id ?? null,
        }
      })
      if (!state.overflows) {
        throw new Error(`list dialog body did not overflow: ${JSON.stringify(state)}`)
      }
      if (state.focusableInBody !== 0) {
        throw new Error(`expected no focusable elements in list body: ${JSON.stringify(state)}`)
      }
      await dialog.getByRole("switch", { name: "Show hints" }).waitFor()
      const passes = await axeCleanPassesIn(page, `dialog[data-e2e="guide-modal-list"]`)
      if (!passes.some((rule) => rule.id === "scrollable-region-focusable")) {
        throw new Error(
          `axe did not pass scrollable-region-focusable on guide-modal-list (${colorScheme})`,
        )
      }
      if (
        state.tabIndex !== "0" || state.role !== "region" ||
        state.labelledBy === null || state.labelledBy !== state.headingId
      ) {
        throw new Error(
          `scrolling list body missing keyboard/region attrs: ${JSON.stringify(state)}`,
        )
      }
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
    },
  })),
  {
    name: "Modal that does not scroll adds no tab stop to its body",
    pageId: "ui",
    run: async (page) => {
      await page.locator(`#demo-Modal [data-e2e="modal-uncontrolled-open"]`).click()
      const dialog = page.locator(`dialog[data-e2e="guide-modal-uncontrolled"]`)
      await dialog.waitFor()
      const bodyAttrs = await dialog.evaluate((el) => {
        const body = el.querySelector<HTMLElement>(":scope > div")!
        return {
          overflows: body.scrollHeight > body.clientHeight || body.scrollWidth > body.clientWidth,
          tabIndex: body.getAttribute("tabindex"),
          role: body.getAttribute("role"),
          labelledBy: body.getAttribute("aria-labelledby"),
          label: body.getAttribute("aria-label"),
        }
      })
      if (
        bodyAttrs.overflows || bodyAttrs.tabIndex !== null || bodyAttrs.role !== null ||
        bodyAttrs.labelledBy !== null || bodyAttrs.label !== null
      ) {
        throw new Error(
          `non-scrolling dialog body got unexpected attrs: ${JSON.stringify(bodyAttrs)}`,
        )
      }
      await page.keyboard.press("Tab")
      const focused = await page.evaluate(() =>
        document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName
      )
      if (focused !== "Close") {
        throw new Error(`Tab in non-scrolling dialog moved focus to "${focused}", wanted "Close"`)
      }
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
    },
  },
]
