import { expectFitsInLanguages, expectNotCovered } from "@spy4x/preact-playwright"
import type { Locator, Page } from "playwright-core"
import { hold } from "../../checks/harness.ts"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

const TOAST_CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"] as const
const TOAST_STACK_SELECTOR = '[data-e2e="guide-toastr"]'
const CORNER_SELECTORS: Record<typeof TOAST_CORNERS[number] | "default", string> = {
  "default": `${TOAST_STACK_SELECTOR}:not([class~="static!"]):not([class~="start-4!"])` +
    '[class~="sm:bottom-auto"]',
  "top-left": `${TOAST_STACK_SELECTOR}:not([class~="static!"])[class~="top-(--toastr-gap)"]` +
    '[class~="start-(--toastr-gap)"]',
  "top-right": `${TOAST_STACK_SELECTOR}:not([class~="static!"])[class~="top-(--toastr-gap)"]` +
    '[class~="end-(--toastr-gap)"]',
  "bottom-left": `${TOAST_STACK_SELECTOR}:not([class~="static!"]):not([class~="sm:bottom-auto"])` +
    ':not([class~="top-(--toastr-gap)"])[class~="start-(--toastr-gap)"]',
  "bottom-right": `${TOAST_STACK_SELECTOR}:not([class~="static!"]):not([class~="sm:bottom-auto"])` +
    ':not([class~="top-(--toastr-gap)"])[class~="end-(--toastr-gap)"]',
}

/** The `Toastr` card at a window 800 px tall and as wide as asked, with its stack and its picker. */
async function toastrCard(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 })
  const card = page.locator("#demo-Toastr")
  const stack = page.locator(`[data-e2e="guide-toastr"]`)
  const toast = stack.locator(`[data-e2e="guide-toast-info"]`)
  return {
    stack,
    toast,
    dismiss: toast.getByRole("button", { name: "Dismiss" }),
    /** Pushes the card's info toast and waits until its slide has ended, so its box is final. */
    push: async () => {
      await card.locator(`[data-e2e="toast-info"]`).click()
      await toast.waitFor()
      await toast.evaluate((element) =>
        Promise.all(element.getAnimations().map((animation) => animation.finished))
      )
    },
    /**
     * Pushes the card's info toast and reads its horizontal `translate` the moment it is in the
     * document, which is where its slide starts: negative from the left, positive from the right,
     * 0 with no slide.
     */
    pushAndReadStart: async (): Promise<number> => {
      // The observer is in place before the click: this call returns once it watches the stack.
      const start = await stack.evaluateHandle((element) => ({
        translate: new Promise<string>((done) => {
          new MutationObserver((records, observer) => {
            const added = records.flatMap((record) => [...record.addedNodes])
              .find((node) => node instanceof HTMLElement)
            if (!added) return
            observer.disconnect()
            done(getComputedStyle(added as HTMLElement).translate)
          }).observe(element, { childList: true })
        }),
      }))
      await card.locator(`[data-e2e="toast-info"]`).click()
      return parseFloat((await start.evaluate((held) => held.translate)).split(" ")[0]) || 0
    },
    /** Empties the stack. A dispatched click, as for the picker below. */
    clear: async () => {
      await card.locator(`[data-e2e="toast-clear"]`).dispatchEvent("click")
      await toast.waitFor({ state: "detached" })
    },
    /** Puts the stack in a corner. A dispatched click: a toast may lie over the radio by now. */
    moveTo: async (corner: typeof TOAST_CORNERS[number] | "default") => {
      await card.locator(`input[name="guide-toastr-corner"][value="${corner}"]`)
        .dispatchEvent("click")
      // An empty stack has no height, so it is attached and never "visible".
      await page.locator(CORNER_SELECTORS[corner]).waitFor({ state: "attached" })
    },
    /** The window's width without the page's own scrollbar, which a desktop browser draws. */
    innerWidth: () => page.evaluate(() => document.documentElement.clientWidth),
  }
}

/**
 * The card's auto-dismiss toast, pushed with a real click so the page has had one and a scripted
 * `focus()` fires focus events, and focused on its Dismiss button, which pauses its timer. The
 * page's clock is paused, so no timer time passes while the host is slow: `settle` moves it on a
 * little, enough to run Preact's effects, which wait for a frame. The pointer is left on the push
 * button, outside the stack.
 *
 * The stack is pinned to the window's top right: in the card's page flow, a scroll or a layout
 * shift moves it under a still pointer, and the hover that should hold the toast is lost.
 */
async function pushAutoToastFocused(page: Page) {
  const { stack, moveTo } = await toastrCard(page, 1440)
  await moveTo("top-right")
  await page.clock.install()
  await page.clock.pauseAt(Date.now() + 60_000)
  const settle = () => page.clock.runFor(100)
  const card = page.locator("#demo-Toastr")
  const pushButton = card.locator(`[data-e2e="toast-auto"]`)
  const duration = Number(await pushButton.getAttribute("data-duration"))
  if (!(duration > 0)) throw new Error(`the auto-dismiss button names no duration`)
  await pushButton.click()
  await settle()
  const toast = stack.locator(`[role="status"]`)
  const dismiss = toast.getByRole("button", { name: "Dismiss" })
  // Mid-slide the toast can move out from under the pointer (#1833).
  await toast.evaluate((element) =>
    Promise.all(element.getAnimations().map((animation) => animation.finished))
  )
  await dismiss.focus()
  await settle()
  const hovered = () => stack.evaluate((element) => element.matches(":hover"))
  const focused = () => stack.evaluate((element) => element.contains(document.activeElement))
  return { stack, toast, dismiss, pushButton, duration, hovered, focused, settle }
}

/** Throws unless the toast is still in the document once the page's clock ran `ms`: it held. */
async function heldFor(page: Page, toast: Locator, ms: number, why: string) {
  await page.clock.runFor(ms)
  if (await toast.count() === 0) throw new Error(`the toast left within ${ms}ms ${why}`)
}

/** Throws if the toast is still in the document once the page's clock ran `ms`: it never resumed. */
async function goneAfter(page: Page, toast: Locator, ms: number, why: string) {
  await page.clock.runFor(ms)
  if (await toast.count() !== 0) throw new Error(`the toast stayed ${ms}ms ${why}`)
}

/** A locator's box, or an error naming what had none. */
async function boxOf(locator: Locator, what: string) {
  const box = await locator.boundingBox()
  if (!box) throw new Error(`${what} has no box`)
  return box
}

/** A spec that a toast's slide starts on its corner's side at the given window width. */
function toastSlideSpec(width: number): Spec {
  return {
    name:
      `Toastr: at ${width} px wide a toast slides in from the left in a left corner and from the right in a right one`,
    pageId: "ui",
    run: async (page) => {
      const { moveTo, pushAndReadStart, clear } = await toastrCard(page, width)
      const starts: string[] = []
      for (const corner of TOAST_CORNERS) {
        await moveTo(corner)
        const x = await pushAndReadStart()
        if (corner.endsWith("left") ? x >= 0 : x <= 0) {
          throw new Error(`${corner}: the slide starts at translate x ${x}px`)
        }
        starts.push(`${corner} ${x}px`)
        await clear()
      }
      return starts.join(", ")
    },
  }
}

/** Switches the document direction and rewrites the guide toast to match `language`. */
function setToastLanguage(toast: Locator, language: string) {
  return toast.evaluate((element, lang) => {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr"
    const [title, body] = element.querySelectorAll("p")
    title.textContent = lang === "ar" ? "معلومات" : "Info"
    body.textContent = lang === "ar"
      ? "تم حفظ جميع التغييرات في قائمة المهام المشتركة."
      : "All changes to the shared task list have been saved."
  }, language)
}

/**
 * `Toastr` on a phone and from `sm` up: where the stack sits in each corner, which side a toast
 * slides in from, and how large the dismiss button is.
 */
function toastrSpecs(): Spec[] {
  return [
    {
      name: "Toastr: the default on phones leaves the header usable",
      pageId: "ui",
      run: async (page, operation) => {
        operation("pushing the default toast")
        const { stack, toast, push, moveTo } = await toastrCard(page, 390)
        await moveTo("default")
        await push()
        const card = page.locator("#demo-PageHeader")
        const action = card.getByRole("button", { name: "New task", exact: true })
        const title = card.locator('[data-e2e="page-header-long-title"]')
        for (const width of [390, 360]) {
          operation(`checking the default toast at ${width} px`)
          await page.setViewportSize({ width, height: 800 })
          await expectFitsInLanguages(page, {
            width,
            languages: ["en", "ar"],
            target: () => toast,
            open: async (language) => {
              await setToastLanguage(toast, language)
              const box = await boxOf(stack, "default stack")
              await title.evaluate((node) => {
                // Leave the guide's own fixed toolbar above the page title.
                node.style.scrollMarginTop = "64px"
                node.scrollIntoView({ block: "start", behavior: "instant" })
              })
              const heading = await boxOf(title, "page title")
              if (box.y < heading.y + heading.height) {
                throw new Error(
                  `${width} ${language}: toast at ${box.y} covers title ending at ${
                    heading.y + heading.height
                  }`,
                )
              }
              if (Math.abs(800 - box.y - box.height - 16) > 1) {
                throw new Error(
                  `${width} ${language}: unexpected toast bottom ${box.y + box.height}`,
                )
              }
              await expectNotCovered(action)
              await action.click()
            },
          })
        }
        operation("running axe on the default toast")
        await axeCleanIn(page, '[data-e2e="guide-toastr"]')
      },
    },
    {
      name: "Toastr: the default moves to the top end from sm",
      pageId: "ui",
      run: async (page, operation) => {
        operation("pushing the default toast")
        const { stack, toast, push, moveTo, innerWidth } = await toastrCard(page, 640)
        await moveTo("default")
        await push()
        for (const width of [640, 1440]) {
          operation(`checking the default toast at ${width} px`)
          await page.setViewportSize({ width, height: 800 })
          await expectFitsInLanguages(page, {
            width,
            languages: ["en", "ar"],
            target: () => toast,
            open: async (language) => {
              await setToastLanguage(toast, language)
              const box = await boxOf(stack, "default stack")
              const end = language === "ar" ? box.x : await innerWidth() - box.x - box.width
              if (Math.abs(box.y - 32) > 1 || Math.abs(end - 32) > 1) {
                throw new Error(`${width} ${language}: default gaps top ${box.y}, end ${end}`)
              }
            },
          })
        }
      },
    },
    ...([320, 414] as const).map((width): Spec => ({
      name:
        `Toastr: at ${width} px wide, in each of the four corners, a toast is inside the window, 16 px from the left, the right and the corner's top or bottom edge`,
      pageId: "ui",
      run: async (page) => {
        const { toast, push, moveTo, innerWidth } = await toastrCard(page, width)
        await push()
        const inner = await innerWidth()
        for (const corner of TOAST_CORNERS) {
          await moveTo(corner)
          const box = await boxOf(toast, `the toast in ${corner}`)
          const [left, right] = [box.x, inner - box.x - box.width]
          const edge = corner.startsWith("top") ? box.y : 800 - box.y - box.height
          if ([left, right, edge].some((gap) => Math.abs(gap - 16) > 0.5)) {
            throw new Error(
              `${corner}: ${left}px to the left, ${right}px to the right, ${edge}px from its edge`,
            )
          }
        }
      },
    })),
    {
      name: "Toastr: start-4! end-auto! keeps both 16 px gutters at 320 px even with long text",
      pageId: "ui",
      run: async (page) => {
        const { toast, push, innerWidth } = await toastrCard(page, 320)
        await push()
        await page.locator('input[name="guide-toastr-corner"][value="custom"]')
          .dispatchEvent("click")
        await page.locator(`${TOAST_STACK_SELECTOR}[class~="start-4!"][class~="end-auto!"]`)
          .waitFor()
        const body = toast.locator("p").last()
        const inner = await innerWidth()
        await body.evaluate((node) => node.textContent = "A long notification. ".repeat(8))
        const long = await boxOf(toast, "long toast")
        const right = inner - long.x - long.width
        if (Math.abs(long.x - 16) > 0.5 || Math.abs(right - 16) > 0.5) {
          throw new Error(`long toast: ${long.x}px to the left and ${right}px to the right`)
        }
        // A short toast shrinks only if end-auto! actually releases the far edge.
        await body.evaluate((node) => node.textContent = "Saved")
        const short = await boxOf(toast, "short toast")
        if (Math.abs(short.x - 16) > 0.5 || short.width >= long.width) {
          throw new Error(`short toast: ${short.x}px to the left and ${short.width}px wide`)
        }
        await axeCleanIn(page, '[data-e2e="guide-toastr"]')
      },
    },
    {
      name:
        "Toastr at 320 px: a 60-letter title and body stay inside the toast with Dismiss in LTR and RTL",
      pageId: "ui",
      run: async (page) => {
        const titleWord = "T".repeat(60)
        const bodyWord = "B".repeat(60)
        for (const dir of ["ltr", "rtl"] as const) {
          if (dir === "rtl") {
            const url = new URL(page.url())
            url.searchParams.set("dir", "rtl")
            await page.goto(url.href)
            await page.locator(`html[dir="rtl"][data-hydrated="true"]`).waitFor()
            await page.locator(`html[data-shown-page="ui"]`).waitFor({ state: "attached" })
          }
          const { toast, push, clear } = await toastrCard(page, 320)
          await push()
          await toast.evaluate((element, [title, body]) => {
            const paragraphs = element.querySelectorAll("p")
            paragraphs[0].textContent = title
            paragraphs[1].textContent = body
          }, [titleWord, bodyWord] as const)
          const fit = await toast.evaluate((element) => {
            const box = element.getBoundingClientRect()
            const paragraphs = [...element.querySelectorAll("p")].map((p) => {
              const r = p.getBoundingClientRect()
              return {
                overflow: p.scrollWidth > p.clientWidth + 0.5,
                outside: r.left < box.left - 0.5 || r.right > box.right + 0.5,
              }
            })
            const dismiss = element.querySelector<HTMLButtonElement>("button[aria-label]")!
            const dRect = dismiss.getBoundingClientRect()
            return {
              toastOverflow: element.scrollWidth > element.clientWidth + 0.5,
              onScreen: box.left >= 0 && box.right <= document.documentElement.clientWidth + 0.5,
              paragraphs,
              dismissOutside: dRect.left < box.left - 0.5 || dRect.right > box.right + 0.5 ||
                dRect.top < box.top - 0.5 || dRect.bottom > box.bottom + 0.5,
            }
          })
          if (
            fit.toastOverflow || !fit.onScreen || fit.dismissOutside ||
            fit.paragraphs.some((p) => p.overflow || p.outside)
          ) {
            throw new Error(`Toastr overflow at 320 px ${dir}: ${JSON.stringify(fit)}`)
          }
          await axeCleanIn(page, '[data-e2e="guide-toastr"]')
          await clear()
        }
      },
    },
    {
      name:
        "Toastr: at 320 px wide the dismiss button is at least 44 px each way inside its toast, and Enter on it closes the toast",
      pageId: "ui",
      run: async (page) => {
        const { toast, dismiss, push, moveTo } = await toastrCard(page, 320)
        await push()
        await moveTo("top-right")
        const frame = await boxOf(toast, "the toast")
        const box = await boxOf(dismiss, "the dismiss button")
        if (box.width < 44 || box.height < 44) {
          throw new Error(`the dismiss button is ${box.width} × ${box.height} px`)
        }
        if (
          box.x < frame.x || box.y < frame.y || box.x + box.width > frame.x + frame.width + 0.5 ||
          box.y + box.height > frame.y + frame.height + 0.5
        ) {
          throw new Error(
            `the button leaves its toast: ${JSON.stringify(box)} in ${JSON.stringify(frame)}`,
          )
        }
        await dismiss.focus()
        await page.keyboard.press("Enter")
        await toast.waitFor({ state: "detached" })
        return `${box.width} × ${box.height} px`
      },
    },
    ...([[640, 320], [1440, 384]] as const).map(([width, stackWidth]): Spec => ({
      name:
        `Toastr: at ${width} px wide the stack is ${stackWidth} px wide, 32 px from both edges of its corner, and the dismiss button is at least 36 px each way`,
      pageId: "ui",
      run: async (page) => {
        const { stack, dismiss, push, moveTo, innerWidth } = await toastrCard(page, width)
        await push()
        const inner = await innerWidth()
        for (const corner of TOAST_CORNERS) {
          await moveTo(corner)
          const box = await boxOf(stack, `the stack in ${corner}`)
          const side = corner.endsWith("left") ? box.x : inner - box.x - box.width
          const edge = corner.startsWith("top") ? box.y : 800 - box.y - box.height
          if (
            Math.abs(box.width - stackWidth) > 0.5 || Math.abs(side - 32) > 0.5 ||
            Math.abs(edge - 32) > 0.5
          ) {
            throw new Error(
              `${corner}: ${box.width}px wide, ${side}px and ${edge}px from its edges`,
            )
          }
        }
        const button = await boxOf(dismiss, "the dismiss button")
        if (button.width < 36 || button.height < 36) {
          throw new Error(`the dismiss button is ${button.width} × ${button.height} px`)
        }
      },
    })),
    {
      name:
        "Toastr: the dismiss button adds no height: at 414 and 1440 px a toast is as tall as its text plus 16 px above and below",
      pageId: "ui",
      run: async (page) => {
        const heights: string[] = []
        // At 414 px the title and a one-line body are 40 px, less than the 44 px button.
        for (const width of [414, 1440]) {
          const { toast, push, moveTo, clear } = await toastrCard(page, width)
          await push()
          await moveTo("top-right")
          const box = await boxOf(toast, "the toast")
          const first = await boxOf(toast.locator("p").first(), "the toast's first line")
          const last = await boxOf(toast.locator("p").last(), "the toast's last line")
          const text = last.y + last.height - first.y
          if (Math.abs(box.height - text - 32) > 0.5) {
            throw new Error(
              `at ${width} px the toast is ${box.height}px tall around ${text}px of text`,
            )
          }
          heights.push(`${width}: ${box.height}px around ${text}px`)
          await clear()
        }
        return heights.join(", ")
      },
    },
    {
      name:
        "Toastr: a caller's own offsets place the stack from 640 px up: the mini-app's toast sits 17 px from the bottom and the right of its frame, and its empty stack has no height",
      pageId: "overview",
      run: async (page) => {
        const frame = page.locator(`[data-e2e="mini-app"]`)
        const stack = frame.locator(`[data-e2e="mini-app-toasts"]`)
        const toast = stack.locator(`[role="status"]`)
        const gaps: string[] = []
        for (const width of [640, 768, 1440]) {
          await page.setViewportSize({ width, height: 800 })
          const empty = await stack.evaluate((element) => element.getBoundingClientRect().height)
          if (empty !== 0) throw new Error(`at ${width} px the empty stack is ${empty}px tall`)
          await frame.locator(`[data-e2e="mini-app-toast"]`).click()
          await toast.waitFor()
          await toast.evaluate((element) =>
            Promise.all(element.getAnimations().map((animation) => animation.finished))
          )
          const outer = await boxOf(frame, "the mini-app's frame")
          const box = await boxOf(toast, "the mini-app's toast")
          const bottom = outer.y + outer.height - box.y - box.height
          const right = outer.x + outer.width - box.x - box.width
          if (Math.abs(bottom - 17) > 1 || Math.abs(right - 17) > 1) {
            throw new Error(
              `at ${width} px the toast is ${bottom}px from the bottom and ${right}px from the right`,
            )
          }
          gaps.push(`${width}: ${bottom}px, ${right}px`)
          await toast.getByRole("button", { name: "Dismiss" }).click()
          await toast.waitFor({ state: "detached" })
        }
        return gaps.join("; ")
      },
    },
    toastSlideSpec(320),
    toastSlideSpec(1440),
    {
      name: "Toastr: with reduced motion requested, a toast does not slide in, left or right",
      pageId: "ui",
      run: async (page) => {
        await page.emulateMedia({ reducedMotion: "reduce" })
        const { moveTo, pushAndReadStart, clear } = await toastrCard(page, 1440)
        for (const corner of ["top-left", "top-right"] as const) {
          await moveTo(corner)
          const x = await pushAndReadStart()
          if (x !== 0) throw new Error(`${corner}: the toast starts at translate x ${x}px`)
          await clear()
        }
      },
    },
    {
      name:
        "Toastr: hovering Undo holds the toast without changing its text or children, and leaving resumes the timer",
      pageId: "ui",
      run: async (page) => {
        const { stack } = await toastrCard(page, 1440)
        await page.clock.install()
        await page.clock.pauseAt(Date.now() + 60_000)
        const push = page.locator('#demo-Toastr [data-e2e="toast-undo"]')
        const duration = Number(await push.getAttribute("data-duration"))
        const label = await push.getAttribute("data-label")
        if (!Number.isFinite(duration) || duration <= 0 || !label?.trim()) {
          throw new Error("the Undo button needs a positive duration and an action label")
        }
        await push.click()
        await page.clock.runFor(100)
        const toast = stack.locator('[data-e2e="guide-toast-undo"]:only-child')
        const original = await toast.evaluateHandle((element) => {
          const state = { element, changes: 0 }
          new MutationObserver((records) => state.changes += records.length)
            .observe(element, { childList: true, characterData: true, subtree: true })
          return state
        })
        // Mid-slide the action can move out from under the pointer (#1833).
        await toast.evaluate((element) =>
          Promise.all(element.getAnimations().map((animation) => animation.finished))
        )
        const action = toast.getByRole("button", { name: label, exact: true })
        await action.hover()
        await action.and(page.locator(":hover")).waitFor()
        if (await stack.evaluate((element) => element.contains(document.activeElement))) {
          throw new Error("focus inside the stack would pause the timer on its own")
        }
        await heldFor(page, toast, Math.round(duration * 1.5), "with the pointer on Undo")
        // Let axe run its timers while the pointer still holds the toast.
        await page.clock.resume()
        await axeCleanIn(page, '[data-e2e="guide-toastr"]')
        await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 60_000)
        if (!await toast.evaluate((element, state) => element === state.element, original)) {
          throw new Error("the original Undo toast left the stack")
        }
        const changes = await original.evaluate((state) => state.changes)
        if (changes) {
          throw new Error(`the hovered toast's text or children changed ${changes} times`)
        }
        await push.hover()
        await page.locator(`${TOAST_STACK_SELECTOR}:not(:hover)`).waitFor()
        await page.clock.runFor(duration * 3)
        if (await original.evaluate((state) => state.element.isConnected)) {
          throw new Error(`the Undo toast remained ${duration * 3}ms after the pointer left`)
        }
      },
    },
    {
      name:
        "Toastr: with focus inside the stack, the pointer passing over and leaving does not resume the timer; focus leaving does",
      pageId: "ui",
      run: async (page) => {
        const { toast, pushButton, duration, focused, settle } = await pushAutoToastFocused(
          page,
        )
        await toast.hover()
        await page.locator(`${TOAST_STACK_SELECTOR}:hover`).waitFor()
        await settle()
        await pushButton.hover()
        await page.locator(`${TOAST_STACK_SELECTOR}:not(:hover)`).waitFor()
        if (!await focused()) throw new Error(`focus is not inside the stack`)
        const hold = Math.round(duration * 2.5)
        await settle()
        await heldFor(
          page,
          toast,
          hold,
          `of the pointer leaving, with focus still inside the stack`,
        )
        await pushButton.focus()
        await goneAfter(page, toast, duration * 2, `of focus leaving, with the pointer gone`)
        return `a ${duration}ms toast held ${hold}ms after the pointer left, and went once focus did`
      },
    },
    {
      name:
        "Toastr: with the pointer over the stack, focus entering and leaving does not resume the timer; the pointer leaving does",
      pageId: "ui",
      run: async (page) => {
        const { toast, pushButton, duration, hovered, focused, settle } =
          await pushAutoToastFocused(page)
        await toast.hover()
        await page.locator(`${TOAST_STACK_SELECTOR}:hover`).waitFor()
        await settle()
        await pushButton.focus()
        await settle()
        if (await focused()) throw new Error(`focus did not leave the stack`)
        if (!await hovered()) throw new Error(`the pointer is not over the stack`)
        const hold = Math.round(duration * 2.5)
        await heldFor(page, toast, hold, `of focus leaving, with the pointer still over the stack`)
        await pushButton.hover()
        await page.locator(`${TOAST_STACK_SELECTOR}:not(:hover)`).waitFor()
        await goneAfter(page, toast, duration * 2, `of the pointer leaving, with focus gone`)
        return `a ${duration}ms toast held ${hold}ms after focus left, and went once the pointer did`
      },
    },
  ]
}

/**
 * The `Toastr` card driven from the keyboard alone, so no pointer rests on the stack and holds its
 * timers: its buttons, its toasts, and the last key press the page saw.
 */
async function keyboardCard(page: Page) {
  const card = page.locator("#demo-Toastr")
  const stack = page.locator(`[data-e2e="guide-toastr"]`)
  // Records, after the stack's own `document` listener, which key arrived and whether it was
  // cancelled: the stack cancels Alt+T and Escape only when it moved focus.
  await page.evaluate(() =>
    addEventListener("keydown", (event) => {
      document.body.dataset.lastKey = `${event.code}:${event.defaultPrevented}`
    })
  )
  return {
    stack,
    undo: card.locator(`[data-e2e="toast-undo"]`),
    undoLong: card.locator(`[data-e2e="toast-undo-long"]`),
    info: card.locator(`[data-e2e="toast-info"]`),
    undoToast: stack.locator(`[data-e2e="guide-toast-undo"]`),
    undoLongToast: stack.locator(`[data-e2e="guide-toast-undo-long"]`),
    infoToast: stack.locator(`[data-e2e="guide-toast-info"]`),
    /** Activates one of the card's buttons with Enter, which leaves focus on it. */
    pressButton: async (button: Locator) => {
      await button.focus()
      await page.keyboard.press("Enter")
    },
    /** Throws unless `locator` holds focus now. */
    expectFocus: async (locator: Locator, what: string) => {
      if (!(await locator.evaluate((element) => element === document.activeElement))) {
        const at = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120))
        throw new Error(`focus is not on ${what} but on ${at}`)
      }
    },
    /** Throws unless the last key press was `code` and was cancelled or not, as `prevented` says. */
    expectLastKey: async (code: string, prevented: boolean) => {
      const last = await page.evaluate(() => document.body.dataset.lastKey)
      if (last !== `${code}:${prevented}`) {
        throw new Error(
          `expected ${code} ${prevented ? "" : "not "}cancelled, the page saw ${last}`,
        )
      }
    },
  }
}

/** Alt+T into the stack, Escape back out, and the presses the stack leaves alone (#2030). */
function toastrKeyboardSpecs(): Spec[] {
  return [
    {
      name: "Toastr: modal dialogs hold a new Undo until the last dialog closes",
      pageId: "ui",
      run: async (page) => {
        const { undo, undoToast, expectFocus } = await keyboardCard(page)
        const duration = Number(await undo.getAttribute("data-duration"))
        await page.clock.install()
        await page.clock.pauseAt(Date.now() + 60_000)
        await undo.focus()
        const outer = await page.evaluateHandle(() => {
          const dialog = document.createElement("dialog")
          document.body.append(dialog)
          dialog.showModal()
          return dialog
        })
        const inner = await outer.evaluateHandle((dialog) => {
          const child = document.createElement("dialog")
          dialog.append(child)
          child.showModal()
          return child
        })
        await undo.dispatchEvent("click")
        await heldFor(page, undoToast, duration * 2, "behind two modal dialogs")
        await inner.evaluate((dialog) => dialog.close())
        await heldFor(page, undoToast, duration * 2, "behind the outer modal dialog")
        await outer.evaluate((dialog) => dialog.close())
        await heldFor(page, undoToast, duration * 0.8, "after both dialogs closed")
        await expectFocus(undo, "the button focused before the dialogs opened")
        await page.keyboard.press("Alt+t")
        await expectFocus(undoToast.getByRole("button", { name: "Undo" }), "Undo")
        await page.clock.resume()
        await axeCleanIn(page, TOAST_STACK_SELECTOR)
        await page.keyboard.press("Enter")
        if (await page.locator('[data-e2e="toast-undo-count"]').textContent() !== "1") {
          throw new Error("Undo did not run exactly once after the dialogs closed")
        }
      },
    },
    {
      name: "Toastr: modal removal resumes the remaining time even with a nonmodal dialog open",
      pageId: "ui",
      run: async (page) => {
        const { undo, undoToast } = await keyboardCard(page)
        const duration = Number(await undo.getAttribute("data-duration"))
        await page.clock.install()
        await page.clock.pauseAt(Date.now() + 60_000)
        await undo.dispatchEvent("click")
        await heldFor(page, undoToast, duration / 2, "before opening a modal dialog")
        const modal = await page.evaluateHandle(() => {
          const dialog = document.createElement("dialog")
          const modeless = document.createElement("dialog")
          document.body.append(dialog, modeless)
          modeless.show()
          dialog.showModal()
          return dialog
        })
        await heldFor(page, undoToast, duration * 2, "while a modal blocked an existing toast")
        await modal.evaluate((dialog) => dialog.remove())
        await heldFor(page, undoToast, duration / 4, "just after modal removal")
        await goneAfter(page, undoToast, duration / 2, "after the remaining time elapsed")
      },
    },
    {
      name: "Toastr: modal dialogs leave a stack inside the active dialog running",
      pageId: "ui",
      run: async (page) => {
        const { undo, undoToast } = await keyboardCard(page)
        const duration = Number(await undo.getAttribute("data-duration"))
        await page.clock.install()
        await page.clock.pauseAt(Date.now() + 60_000)
        await page.locator("#demo-Toastr").evaluate((card) => {
          const dialog = document.createElement("dialog")
          card.before(dialog)
          dialog.append(card)
          dialog.showModal()
        })
        await undo.dispatchEvent("click")
        await heldFor(page, undoToast, duration / 2, "inside the active dialog")
        await goneAfter(page, undoToast, duration, "inside the active dialog")
      },
    },
    {
      name: "Toastr: touch and focus reach older actions in an overflowing phone stack",
      pageId: "ui",
      run: async (page) => {
        const { stack, moveTo } = await toastrCard(page, 390)
        await page.setViewportSize({ width: 390, height: 667 })
        await page.emulateMedia({ reducedMotion: "reduce" })
        await moveTo("default")
        const { undoLong, undoLongToast, expectFocus } = await keyboardCard(page)
        await undoLong.focus()
        await stack.evaluate((node) => {
          node.style.setProperty("--pc-tab-bar-room", "48px")
          node.style.setProperty("--pc-dock-height", "64px")
        })
        const actions = undoLongToast.getByRole("button", {
          name: "Restore the twelve deleted tasks",
        })
        for (let i = 0; i < 10; i++) await undoLong.dispatchEvent("click")
        await actions.nth(9).waitFor()
        const box = await boxOf(stack, "overflowing stack")
        if (box.y < 16 || Math.abs(box.y + box.height - 539) > 1) {
          throw new Error(`stack crosses phone gutters or navigation: ${JSON.stringify(box)}`)
        }
        await expectNotCovered(actions.last())
        const first = actions.first()
        if ((await boxOf(first, "oldest action")).y >= 0) {
          throw new Error("the oldest action was already on screen before scrolling")
        }
        const session = await page.context().newCDPSession(page)
        for (let i = 0; i < 3; i++) {
          await session.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [{ x: 190, y: 100 }],
          })
          for (const y of [200, 300, 400, 500]) {
            await session.send("Input.dispatchTouchEvent", {
              type: "touchMove",
              touchPoints: [{ x: 190, y }],
            })
          }
          await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
        }
        await session.detach()
        await expectNotCovered(first)
        await undoLong.dispatchEvent("click")
        await actions.nth(10).waitFor()
        await expectNotCovered(first)
        await page.keyboard.press("Alt+t")
        await expectFocus(actions.last(), "newest action")
        await expectNotCovered(actions.last())
        await first.evaluate((button) => (button as HTMLElement).focus())
        await expectFocus(first, "oldest action")
        await expectNotCovered(first)
        await page.keyboard.press("Escape")
        await expectFocus(undoLong, "the button that pushed the notices")
        await axeCleanIn(page, TOAST_STACK_SELECTOR)
      },
    },
    {
      name: "Toastr: Alt+T skips Details, reaches Undo once, then Dismiss and the previous toast",
      pageId: "ui",
      run: async (page) => {
        const { stack, undoLong, undoLongToast, pressButton, expectFocus } = await keyboardCard(
          page,
        )
        const push = page.locator('[data-e2e="toast-deferred"]')
        await pressButton(undoLong)
        await pressButton(push)
        const newest = stack.locator('[data-e2e="guide-toast-deferred"]')
        const undo = newest.getByRole("button", { name: "Undo", exact: true })
        const details = newest.getByRole("button", { name: "Details" })
        await details.waitFor()
        await page.keyboard.press("Alt+t")
        await expectFocus(undo, "Undo after Details")
        await page.keyboard.press("Enter")
        await expectFocus(push, "the button that pushed the toast")
        if (await details.getAttribute("aria-expanded") !== "false") {
          throw new Error("Undo also opened Details")
        }
        if (await page.locator('[data-e2e="toast-undo-count"]').textContent() !== "1") {
          throw new Error("Undo did not run exactly once")
        }
        if (!await undo.isDisabled()) throw new Error("Undo stayed enabled after use")
        await page.keyboard.press("Alt+t")
        await expectFocus(newest.getByRole("button", { name: "Dismiss" }), "Dismiss after Undo")
        await axeCleanIn(page, '[data-e2e="guide-toastr"]')
        await page.keyboard.press("Enter")
        await newest.waitFor({ state: "detached" })
        await page.keyboard.press("Alt+t")
        await expectFocus(
          undoLongToast.getByRole("button", { name: "Restore the twelve deleted tasks" }),
          "the previous toast's action",
        )
      },
    },
    {
      name:
        "Toastr: Alt+T moves focus to the newest toast's Undo and holds its timer past its duration, and Escape returns focus to the button that pushed it, after which the toast times out",
      pageId: "ui",
      run: async (page) => {
        const { undo, undoToast, pressButton, expectFocus, expectLastKey } = await keyboardCard(
          page,
        )
        const ms = Number(await undo.getAttribute("data-duration"))
        if (!(ms > 0)) throw new Error(`the Undo button's data-duration is ${ms}`)
        await pressButton(undo)
        await undoToast.waitFor()
        await page.keyboard.press("Alt+KeyT")
        await expectFocus(undoToast.getByRole("button", { name: "Undo" }), "the toast's Undo")
        await expectLastKey("KeyT", true)
        await hold(ms + 1000)
        if (await undoToast.count() !== 1) {
          throw new Error(`the toast left within ${ms + 1000} ms while its Undo held focus`)
        }
        await axeCleanIn(page, `[data-e2e="guide-toastr"]`)
        await page.keyboard.press("Escape")
        await expectFocus(undo, "the card's Undo button")
        await expectLastKey("Escape", true)
        await undoToast.waitFor({ state: "detached" })
      },
    },
    {
      name: "Toastr: Alt+T with an empty stack leaves focus where it was and the key to the page",
      pageId: "ui",
      run: async (page) => {
        const { stack, undo, expectFocus, expectLastKey } = await keyboardCard(page)
        await undo.focus()
        const toasts = await stack.locator(":scope > *").count()
        if (toasts !== 0) throw new Error(`the stack holds ${toasts} toasts before any push`)
        await page.keyboard.press("Alt+KeyT")
        await expectFocus(undo, "the card's Undo button")
        await expectLastKey("KeyT", false)
      },
    },
    {
      name:
        "Toastr: Alt+T focuses the newest toast, and the dismiss button of one without an action",
      pageId: "ui",
      run: async (page) => {
        const { undoLong, info, undoLongToast, infoToast, pressButton, expectFocus } =
          await keyboardCard(page)
        // Both stay until dismissed, so no timer races the presses.
        await pressButton(undoLong)
        await undoLongToast.waitFor()
        await pressButton(info)
        await infoToast.waitFor()
        await page.keyboard.press("Alt+KeyT")
        await expectFocus(
          infoToast.getByRole("button", { name: "Dismiss" }),
          "the newest toast's dismiss button",
        )
      },
    },
    {
      name: "Toastr: Ctrl+Alt+T, Alt+Shift+T and Meta+Alt+T leave focus where it was",
      pageId: "ui",
      run: async (page) => {
        const { info, infoToast, pressButton, expectFocus, expectLastKey } = await keyboardCard(
          page,
        )
        await pressButton(info)
        await infoToast.waitFor()
        for (const keys of ["Control+Alt+KeyT", "Alt+Shift+KeyT", "Meta+Alt+KeyT"]) {
          await page.keyboard.press(keys)
          await expectFocus(info, `the card's info button after ${keys}`)
          await expectLastKey("KeyT", false)
        }
      },
    },
    {
      name:
        "Toastr: Alt+T does nothing when a page handler cancelled it first or while text is being composed",
      pageId: "ui",
      run: async (page) => {
        const { info, infoToast, pressButton, expectFocus } = await keyboardCard(page)
        await pressButton(info)
        await infoToast.waitFor()
        // A composing press cannot be typed from here; a dispatched one reaches the same listener.
        await page.evaluate(() =>
          document.activeElement?.dispatchEvent(
            new KeyboardEvent("keydown", {
              code: "KeyT",
              key: "t",
              altKey: true,
              isComposing: true,
              bubbles: true,
              cancelable: true,
            }),
          )
        )
        await expectFocus(info, "the card's info button after a composing Alt+T")
        await page.evaluate(() =>
          addEventListener("keydown", (event) => {
            if (event.code === "KeyT") event.preventDefault()
          }, { capture: true })
        )
        await page.keyboard.press("Alt+KeyT")
        await expectFocus(info, "the card's info button after a cancelled Alt+T")
      },
    },
    {
      name:
        "Toastr: Escape in a toast that focus entered from nowhere leaves focus there and the key to the page",
      pageId: "ui",
      run: async (page) => {
        const { info, infoToast, pressButton, expectFocus, expectLastKey } = await keyboardCard(
          page,
        )
        await pressButton(info)
        await infoToast.waitFor()
        const dismiss = infoToast.getByRole("button", { name: "Dismiss" })
        // Focus leaves for the body first, so it enters the stack from no element.
        await info.blur()
        await dismiss.focus()
        await page.keyboard.press("Escape")
        await expectFocus(dismiss, "the toast's dismiss button")
        await expectLastKey("Escape", false)
      },
    },
  ]
}

export const specs: readonly Spec[] = [
  ...toastrSpecs(),
  ...toastrKeyboardSpecs(),
]
