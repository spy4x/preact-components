import { AxeBuilder } from "@axe-core/playwright"
import type { Locator, Page } from "playwright-core"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

/** One guide demo: the notice, the first and last blocks of its text, and its action. */
interface NoticeDemo {
  name: string
  notice: (page: Page) => Locator
  /** The title, or the body when there is none. */
  first: string
  /** The body. */
  last: string
  action: { role: "button" | "link"; name: string }
}

/** The guide's three notices with an action: two with a title, one without and dismissible. */
const demos: readonly NoticeDemo[] = [
  {
    name: "warning, with a title",
    notice: (page) => page.locator(`#demo-Notice [data-tone="warning"]`),
    first: "Your trial ends in 3 days",
    last: "Add a payment method to keep your data.",
    action: { role: "button", name: "Add a payment method" },
  },
  {
    name: "danger, with a title and a link action",
    notice: (page) => page.locator(`#demo-Notice [data-tone="danger"]`),
    first: "Payment failed",
    last: "Your card was declined, so the plan renews on the free tier.",
    action: { role: "link", name: "Update card" },
  },
  {
    name: "dismissible, no title",
    notice: (page) => page.locator(`[data-e2e="notice-dismissible"]`),
    first: "This account lives only in this browser. Add a sign-in method to keep it.",
    last: "This account lives only in this browser. Add a sign-in method to keep it.",
    action: { role: "button", name: "Keep your account" },
  },
]

interface Box {
  top: number
  bottom: number
  left: number
  right: number
}

/** The element's box in page pixels; throws when it is not drawn. */
async function box(locator: Locator): Promise<Box> {
  const found = await locator.boundingBox()
  if (found === null) throw new Error(`${locator} is not drawn`)
  return {
    top: found.y,
    bottom: found.y + found.height,
    left: found.x,
    right: found.x + found.width,
  }
}

/** Throws unless the page is no wider than its window, so nothing scrolls sideways. */
async function noSidewaysScroll(page: Page) {
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }))
  if (scroll > client) throw new Error(`the page is ${scroll} px wide in a ${client} px window`)
}

/**
 * The demo's text, as one box from its first block's top to its last block's bottom, and its
 * action, scrolled into view.
 */
async function parts(page: Page, demo: NoticeDemo) {
  const notice = demo.notice(page)
  await notice.scrollIntoViewIfNeeded()
  const first = await box(notice.getByText(demo.first, { exact: true }))
  const last = await box(notice.getByText(demo.last, { exact: true }))
  const action = notice.getByRole(demo.action.role, { name: demo.action.name, exact: true })
  return { notice, text: { ...first, bottom: last.bottom }, action: await box(action) }
}

/** Throws unless the action sits under the text, its start edge on the text's start edge. */
async function stacked(page: Page, demo: NoticeDemo, dir: "ltr" | "rtl") {
  const { text, action } = await parts(page, demo)
  if (action.top < text.bottom) {
    throw new Error(
      `${demo.name} (${dir}): the action's top ${action.top} < the text's ${text.bottom}`,
    )
  }
  const [actionStart, textStart] = dir === "ltr"
    ? [action.left, text.left]
    : [action.right, text.right]
  if (Math.abs(actionStart - textStart) > 1) {
    throw new Error(
      `${demo.name} (${dir}): the action starts at ${actionStart}, the text at ${textStart}`,
    )
  }
}

/** The drawn boxes of a guide notice's glyph, its body text and its action button. */
async function noticeBoxes(page: Page, e2e: string, body: string) {
  const notice = page.locator(`[data-e2e="${e2e}"]`)
  await notice.scrollIntoViewIfNeeded()
  const [glyph, text, action] = await Promise.all([
    notice.locator("svg").first().boundingBox(),
    notice.getByText(body).boundingBox(),
    notice.getByRole("button").first().boundingBox(),
  ])
  if (glyph === null || text === null || action === null) {
    throw new Error(`${e2e}: the glyph, the text or the action is not drawn`)
  }
  await axeCleanIn(page, `[data-e2e="${e2e}"]`)
  return { glyph, text, action }
}

/** The vertical middle of a box. */
const middle = (box: { y: number; height: number }) => box.y + box.height / 2

interface LateWatch {
  el: HTMLElement
  changes: number
}

type LateWatchWindow = Window & { __noticeLate?: LateWatch }

/** Throws unless the locator's box fits inside 1×1 px, the size `sr-only` takes. */
async function assertSrOnlyBox(locator: Locator, state: string) {
  const found = await locator.boundingBox()
  if (found === null) throw new Error(`notice-late (${state}) has no bounding box`)
  if (found.width > 1 || found.height > 1) {
    throw new Error(
      `notice-late (${state}) is ${found.width}x${found.height} px, expected <= 1x1 px`,
    )
  }
}

export const specs: readonly Spec[] = [
  {
    name: "Notice at 1440 px: a one-line body is centred on its action within 2 px, and passes axe",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const { glyph, text, action } = await noticeBoxes(
        page,
        "notice-one-line",
        "Two invoices are waiting",
      )
      if (text.height > action.height) {
        throw new Error(`the body wraps: it is ${text.height} px tall, the action ${action.height}`)
      }
      const off = Math.abs(middle(text) - middle(action))
      if (off > 2) throw new Error(`the text's middle is ${off} px from the action's middle`)
      const glyphOff = Math.abs(middle(glyph) - middle(text))
      if (glyphOff > 2) throw new Error(`the glyph is ${glyphOff} px off the text's middle`)
    },
  },
  {
    name: "Notice at 1440 px: a body taller than its action keeps the glyph on its first line " +
      "and the action at the top, and passes axe",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const { glyph, text, action } = await noticeBoxes(
        page,
        "notice-long",
        "The sync of your workspace paused",
      )
      if (text.height < 3 * glyph.height) {
        throw new Error(`the body is ${text.height} px tall, under three lines`)
      }
      if (Math.abs(glyph.y - text.y) > 2) {
        throw new Error(`the glyph sits ${glyph.y - text.y} px off the first line's top`)
      }
      if (Math.abs(action.y - text.y) > 2) {
        throw new Error(`the action sits ${action.y - text.y} px off the text's top`)
      }
    },
  },
  {
    name: "Notice with onDismiss: at 390 px the close button is a named 44 px target in the " +
      "top corner, passes axe, and pressing it calls the caller, which hides the notice",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 800 })
      const notice = page.locator(`[data-e2e="notice-dismissible"]`)
      const close = notice.getByRole("button", { name: "Hide this message", exact: true })
      await close.scrollIntoViewIfNeeded()
      const box = await close.boundingBox()
      const root = await notice.boundingBox()
      if (box === null || root === null) {
        throw new Error("the notice or its close button is not drawn")
      }
      if (box.width < 44 || box.height < 44) {
        throw new Error(`the close button is ${box.width}x${box.height} px, under 44 px`)
      }
      if (box.y - root.y > 8) throw new Error(`the close button sits ${box.y - root.y} px down`)
      const { violations } = await new AxeBuilder({ page })
        .include(`[data-e2e="notice-dismissible"]`).analyze()
      if (violations.length > 0) {
        throw new Error(violations.map((v) => `${v.id}: ${v.help}`).join("; "))
      }
      await close.click()
      await notice.waitFor({ state: "detached" })
      await page.locator(`[data-e2e="notice-show-again"]`).click()
      await notice.waitFor()
    },
  },
  {
    name: "Notice with an action: at 390 px the action sits under the text, its start edge on " +
      "the text's, left to right and right to left, the text clear of the close button, and " +
      "nothing scrolls sideways",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 800 })
      for (const dir of ["ltr", "rtl"] as const) {
        if (dir === "rtl") {
          await page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"))
          await page.locator(`html[dir="rtl"]`).waitFor({ state: "attached" })
        }
        for (const demo of demos) await stacked(page, demo, dir)
        const dismissible = demos[2]
        const { notice, text } = await parts(page, dismissible)
        const close = await box(notice.getByRole("button", { name: "Hide this message" }))
        // Half a pixel of slack: the text column ends exactly where the button starts.
        const clear = dir === "ltr"
          ? text.right <= close.left + 0.5
          : text.left >= close.right - 0.5
        if (!clear) {
          throw new Error(
            `${dir}: the text ${text.left}–${text.right} runs under the close button ` +
              `${close.left}–${close.right}`,
          )
        }
        await noSidewaysScroll(page)
      }
    },
  },
  {
    name: "Notice with an action: at 1024 px the action sits beside the text, at the row's end",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1024, height: 800 })
      const demo = demos[0]
      const { notice, text, action } = await parts(page, demo)
      if (action.top >= text.bottom) {
        throw new Error(`the action's top ${action.top} is under the text's bottom ${text.bottom}`)
      }
      if (action.left < text.right) {
        throw new Error(`the action starts at ${action.left}, inside the text ending ${text.right}`)
      }
      // The root's 16 px padding is all that separates the action from the notice's end edge.
      const root = await box(notice)
      if (Math.abs(root.right - 16 - action.right) > 1) {
        throw new Error(`the action ends at ${action.right}, the notice's content at ${root.right}`)
      }
    },
  },
  {
    name: "Notice with keepRegion: at 390 px the empty live region is attached before its text " +
      "arrives, receives the text in the same element, passes axe without sideways scroll, and " +
      "stays attached as sr-only when dismissed",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 800 })
      const notice = page.locator(`[data-e2e="notice-late"]`)
      const show = page.locator(`[data-e2e="notice-late-show"]`)
      await show.scrollIntoViewIfNeeded()

      const initialCount = await notice.count()
      if (initialCount !== 1) {
        throw new Error(
          `expected [data-e2e="notice-late"] to be attached while empty, found ${initialCount}`,
        )
      }
      const initial = await notice.evaluate((el) => ({
        empty: el.matches(":empty"),
        role: el.getAttribute("role"),
        live: el.getAttribute("aria-live"),
        atomic: el.getAttribute("aria-atomic"),
      }))
      if (
        !initial.empty || initial.role !== "status" || initial.live !== "polite" ||
        initial.atomic !== "true"
      ) {
        throw new Error(`unexpected initial notice-late state: ${JSON.stringify(initial)}`)
      }
      await assertSrOnlyBox(notice, "initial")

      await page.evaluate(() => {
        const el = document.querySelector(`[data-e2e="notice-late"]`)
        if (!(el instanceof HTMLElement)) throw new Error("notice-late missing before observer")
        const state: LateWatch = { el, changes: 0 }
        new MutationObserver((records) => {
          state.changes += records.length
        }).observe(el, { childList: true, characterData: true, subtree: true })
        ;(window as LateWatchWindow).__noticeLate = state
      })

      await show.click()
      await notice.filter({ hasText: "Changes saved to this device." }).waitFor()
      const shown = await page.evaluate(() => {
        const state = (window as LateWatchWindow).__noticeLate
        const current = document.querySelector(`[data-e2e="notice-late"]`)
        return { sameElement: state !== undefined && current === state.el, changes: state?.changes }
      })
      if (!shown.sameElement) throw new Error("notice-late was replaced when its text arrived")
      if (!shown.changes || shown.changes < 1) {
        throw new Error(`MutationObserver saw ${shown.changes ?? 0} changes when text arrived`)
      }
      const shownBox = await notice.boundingBox()
      if (shownBox === null || shownBox.width < 100 || shownBox.height < 20) {
        throw new Error(`shown notice-late box is ${JSON.stringify(shownBox)}`)
      }
      await axeCleanIn(page, `[data-e2e="notice-late"]`)
      await noSidewaysScroll(page)

      await notice.getByRole("button", { name: "Dismiss", exact: true }).click()
      await notice.and(page.locator(":empty")).waitFor({ state: "attached" })
      const dismissed = await page.evaluate(() => {
        const state = (window as LateWatchWindow).__noticeLate
        const current = document.querySelector(`[data-e2e="notice-late"]`)
        const trigger = document.querySelector(`[data-e2e="notice-late-show"]`)
        return {
          sameElement: state !== undefined && current === state.el,
          focusReturned: document.activeElement === trigger,
          buttons: current?.querySelectorAll("button").length ?? -1,
          svgs: current?.querySelectorAll("svg").length ?? -1,
          role: current?.getAttribute("role"),
          live: current?.getAttribute("aria-live"),
          atomic: current?.getAttribute("aria-atomic"),
        }
      })
      if (!dismissed.sameElement) throw new Error("notice-late was replaced when dismissed")
      if (!dismissed.focusReturned) {
        throw new Error("dismissing notice-late did not return focus to notice-late-show")
      }
      if (dismissed.buttons !== 0 || dismissed.svgs !== 0) {
        throw new Error(
          `dismissed notice-late kept ${dismissed.buttons} buttons and ${dismissed.svgs} svgs`,
        )
      }
      if (
        dismissed.role !== "status" || dismissed.live !== "polite" || dismissed.atomic !== "true"
      ) {
        throw new Error(`unexpected dismissed live attrs: ${JSON.stringify(dismissed)}`)
      }
      await assertSrOnlyBox(notice, "dismissed")
    },
  },
]
