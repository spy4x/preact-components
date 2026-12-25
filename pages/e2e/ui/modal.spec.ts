import type { Locator, Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"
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
    name: "A focused Tooltip button",
    trigger: (dialog) => dialog.getByRole("button", { name: "About Escape" }),
    focus: (dialog) => dialog.getByRole("button", { name: "About Escape" }).focus(),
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
      await hintSurface(trigger, true).waitFor()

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
        return globalThis.scrollY
      })
      if (scrollAfterClose !== scrollBefore) {
        throw new Error(
          `closing Modal moved scrollY from ${scrollBefore} to ${scrollAfterClose}`,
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

export const specs: readonly Spec[] = [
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
  phoneLayoutSpec,
  desktopCloseSpec,
  nestedDialogSpec,
  nestedConfirmFocusSpec,
  fullHeightScrollLockSpec,
  overflowXBothScrollLockSpec,
  mobileOverflowScrollLockSpec,
]
