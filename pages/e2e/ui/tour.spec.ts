/**
 * `Tour`, on its catalogue card. The tour's four steps point at a Search field that carries the
 * app's own `anchor-name` and `aria-describedby`, at a New project button that opens a `Modal`, at
 * an element the page does not have, and at a Help link. Where the first step opens, what it adds to
 * its target, and Go to are in `coachmark.spec.ts`.
 */
import type { Locator, Page } from "playwright-core"
import { expectFitsInLanguages, expectNotCovered } from "@spy4x/preact-playwright"
import { CONTRAST_HELPERS, hold } from "../../checks/harness.ts"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"
import { showArabic, startedTour } from "./shared.ts"

/** Waits until one element has focus. */
function focused(target: Locator): Promise<void> {
  return target.and(target.page().locator(":focus")).waitFor()
}

/** Waits for the open step with this title to have focus on its heading. */
function onStep(step: Locator, title: string): Promise<void> {
  return focused(
    step.and(step.page().locator(":popover-open")).getByRole("heading", { name: title }),
  )
}

/** Waits until the tour is closed, the demo has this `onClose` reason, and focus is on `back`. */
async function closedWith(step: Locator, reason: string, back: Locator): Promise<void> {
  const page = step.page()
  await step.and(page.locator(":popover-open")).waitFor({ state: "detached" })
  await page.locator(`#demo-Tour [data-e2e="tour-closed"]`)
    .getByText(`onClose last said: ${reason}.`, { exact: true }).waitFor()
  await focused(back)
}

/** Waits two animation frames, so a layout or a close scheduled for the next frame has run. */
function twoFrames(page: Page): Promise<void> {
  return page.evaluate(() =>
    new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
  )
}

/** The open step's box and buttons, two frames on. */
async function stepLayout(page: Page) {
  await twoFrames(page)
  return page.evaluate(() => {
    const surface = document.querySelector("#demo-Tour [data-coachmark-mode]")!
    const box = surface.getBoundingClientRect()
    const bodyId = surface.querySelector(`[id$="-body"]`)!.id
    return {
      open: surface.matches(":popover-open"),
      mode: surface.getAttribute("data-coachmark-mode"),
      bottom: Math.round(box.bottom),
      left: Math.round(box.left),
      width: Math.round(box.width),
      view: { width: document.documentElement.clientWidth, height: innerHeight },
      goTo: [...surface.querySelectorAll("button")].map((button) => button.textContent!.trim())
        .find((text) => text.startsWith("Go to")) ?? null,
      describedByBody: [...document.querySelectorAll("[aria-describedby]")].filter((element) =>
        element !== surface &&
        element.getAttribute("aria-describedby")!.split(" ").includes(bodyId)
      ).length,
    }
  })
}

/** Whether a {@link stepLayout} is a full-width sheet on the viewport's bottom edge. */
function isBottomSheet(layout: Awaited<ReturnType<typeof stepLayout>>): boolean {
  return layout.open && layout.mode === "sheet" && layout.bottom === layout.view.height &&
    layout.left === 0 && layout.width === layout.view.width
}

/** Whether a dialog and the tour are open, and what the demo last heard, two frames on. */
async function tourUnderModal(page: Page) {
  await twoFrames(page)
  return page.evaluate(() => {
    const card = document.querySelector("#demo-Tour")!
    const surface = card.querySelector("[data-coachmark-mode]")!
    return {
      modal: document.querySelector("dialog:modal") !== null,
      open: surface.matches(":popover-open"),
      title: surface.querySelector("h2")?.textContent?.trim(),
      closed: card.querySelector(`[data-e2e="tour-closed"]`)!.textContent!.trim(),
    }
  })
}

export const specs: Spec[] = [
  ...[360, 390, 1280, 1440].map((width): Spec => ({
    name: `Tour: Search tips reveals Search and refocuses the heading on each step at ${width}px`,
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width, height: 800 })
      const card = page.locator("#demo-Tour")
      const start = card.getByRole("button", { name: "Search tips" })
      const search = card.locator('[data-e2e="tour-search"]')
      const searchExposed = () =>
        search.evaluate((el) => {
          const { x, y, width, height } = el.getBoundingClientRect()
          return document.elementFromPoint(x + width / 2, y + height / 2) === el
        })
      const step = card.locator("[data-coachmark-mode]")
      await card.scrollIntoViewIfNeeded()
      await start.focus()
      await page.evaluate(() => document.fonts.ready.then(() => undefined))
      // The guide can shift after the first scroll at a new width.
      for (let pass = 0; pass < 2; pass++) {
        await twoFrames(page)
        await search.evaluate((el) =>
          scrollBy({ top: el.getBoundingClientRect().top - 710, behavior: "instant" })
        )
      }
      const top = await search.evaluate((el) => el.getBoundingClientRect().top)
      if (Math.abs(top - 710) > 1) throw new Error(`Search started at ${top}`)
      await page.keyboard.press("Enter")
      for (
        const [action, text] of [
          ["Search tips", "Type a name"],
          ["Next", "Search looks"],
          ["Back", "Type a name"],
        ]
      ) {
        if (action !== "Search tips") {
          await page.mouse.move(10, 100)
          // PageDown leaves Search in the viewport but behind the sticky header.
          const pageDown = width === 1440 && action === "Next"
          const scrolled = page.evaluate(
            (event) =>
              new Promise<void>((done) =>
                document.addEventListener(event, () => done(), { once: true })
              ),
            pageDown ? "scrollend" : "scroll",
          )
          if (pageDown) await page.keyboard.press("PageDown")
          else await page.mouse.wheel(0, 920)
          await scrolled
          await twoFrames(page)
          if (pageDown) {
            const y = await search.evaluate((el) => el.getBoundingClientRect().top)
            if (y < 0 || y >= 710 || await searchExposed()) {
              throw new Error(`PageDown did not leave Search behind the header at ${y}`)
            }
          } else if (await search.evaluate((el) => el.getBoundingClientRect().bottom >= 0)) {
            throw new Error(`Manual scroll undone before ${action}`)
          }
          await step.getByRole("button", { name: action, exact: true }).press("Enter")
        }
        await step.getByText(text).waitFor()
        await twoFrames(page)
        const field = await search.boundingBox()
        const panel = await step.boundingBox()
        if (
          !field || !panel || field.y < 0 || field.y + field.height > (width < 640 ? panel.y : 800)
        ) {
          throw new Error(`${action} hid Search: ${JSON.stringify({ field, panel })}`)
        }
        if (!await searchExposed()) throw new Error(`${action} left Search covered`)
        // The helper centres the field. Keep it at 710 for PageDown.
        if (width !== 1440 || action !== "Search tips") await expectNotCovered(search)
        const state = await step.evaluate((el) => ({
          focused: el.querySelector("h2:focus")?.textContent === "Search everything",
          description: el.getAttribute("aria-describedby")?.split(" ")
            .map((id) => document.getElementById(id)?.textContent).join(" "),
        }))
        if (!state.focused || !state.description?.includes(text)) {
          throw new Error(`${action} missed the step: ${JSON.stringify(state)}`)
        }
      }
      await page.keyboard.press("Escape")
      await twoFrames(page)
      if (!await start.evaluate((el) => el === document.activeElement)) {
        throw new Error("Search tips did not regain focus")
      }
      return "Both steps focused and described, opener restored"
    },
  })),
  {
    name: "Tour: Go to waits for New project to be enabled and activates it once",
    pageId: "ui",
    run: async (page) => {
      const { step, next, newProject } = await startedTour(page)
      await next.press("Enter")
      const go = step.getByRole("button", { name: "Go to New project" })
      await go.evaluate((button) => {
        const target = document.querySelector<HTMLButtonElement>('[data-e2e="tour-new"]')!
        target.disabled = true
        target.dataset.clicks = "0"
        target.addEventListener(
          "click",
          () => target.dataset.clicks = String(Number(target.dataset.clicks) + 1),
        )
        if (!(button instanceof HTMLButtonElement)) throw new Error("Expected a Go to button")
        button.click()
      })
      await twoFrames(page)
      if (!await step.isVisible() || !await go.isDisabled()) {
        throw new Error("Disabled New project must keep the step open with Go to disabled")
      }
      await newProject.evaluate((target) => {
        const group = document.createElement("fieldset")
        group.disabled = true
        target.before(group)
        group.append(target)
        target.removeAttribute("disabled")
      })
      await twoFrames(page)
      if (!await go.isDisabled()) throw new Error("Disabled fieldset enabled Go to")
      await newProject.evaluate((target) => target.parentElement!.removeAttribute("disabled"))
      await twoFrames(page)
      if (!await go.isEnabled()) throw new Error("Go to stayed disabled")
      await go.press("Enter")
      await twoFrames(page)
      if (await newProject.getAttribute("data-clicks") !== "1" || await step.isVisible()) {
        throw new Error("Go to must activate New project once and close")
      }
      return "Only the enabled button was clicked"
    },
  },
  {
    name: "Tour: at fixed width Go to follows highlighted Help despite an earlier match",
    pageId: "ui",
    run: async (page) => {
      const { step, next, help } = await startedTour(page, 1440)
      for (let i = 0; i < 3; i++) await next.press("Enter")
      await onStep(step, "Ask for help")
      await help.evaluate((link) => {
        const other = document.createElement("a")
        other.dataset.tour = "help"
        other.href = "#other"
        other.textContent = "Other"
        link.before(other)
      })
      await twoFrames(page)
      if (!await help.evaluate((link) => link.style.outline)) {
        throw new Error("Help lost its outline")
      }
      await step.getByRole("button", { name: "Go to Help" }).press("Enter")
      await twoFrames(page)
      if (new URL(page.url()).hash !== "#tour-demo-help") {
        throw new Error("Go to followed a different link from highlighted Help")
      }
      return "Go to followed the highlighted link"
    },
  },
  {
    name: "Tour: Help avoids a clipped link, follows coverage and checks again at activation",
    pageId: "ui",
    run: async (page) => {
      const { step, next, help } = await startedTour(page)
      await help.evaluate((link) => {
        const clip = document.createElement("div")
        clip.style.cssText = "position:fixed;top:150px;left:200px;width:0;overflow:hidden"
        const other = document.createElement("a")
        other.href = "#other"
        other.dataset.tour = "help"
        other.textContent = "Other"
        clip.append(other)
        link.before(clip)
        link.style.cssText = "position:fixed;top:150px;left:400px;border-radius:0"
      })
      for (let i = 0; i < 3; i++) await next.press("Enter")
      await onStep(step, "Ask for help")
      const body = await help.getAttribute("aria-describedby")
      if (!body) throw new Error("Help highlighted a clipped link")
      await help.evaluate((link) => {
        link.previousElementSibling!.setAttribute("style", "position:fixed;top:150px;left:200px")
        const cover = document.createElement("div")
        cover.id = "cover"
        cover.style.cssText =
          "position:fixed;top:140px;left:390px;width:150px;height:100px;z-index:100;background:white"
        cover.style.width = `${10 + link.getBoundingClientRect().width * 0.75}px`
        document.body.append(cover)
      })
      await twoFrames(page)
      if (await help.getAttribute("aria-describedby") !== body) {
        throw new Error("Partly covered Help lost its highlight")
      }
      await page.locator("#cover").evaluate((cover) => cover.style.width = "150px")
      await twoFrames(page)
      const other = page.locator('[href="#other"][data-tour="help"]')
      if (
        await other.getAttribute("aria-describedby") !== body ||
        await help.getAttribute("aria-describedby") || await help.evaluate((el) => el.style.outline)
      ) throw new Error("Help did not transfer its highlight away from the cover")
      await step.getByRole("button", { name: "Go to Other" }).evaluate((button) => {
        document.getElementById("cover")!.remove()
        document.querySelector<HTMLElement>('[href="#other"][data-tour="help"]')!.style.clipPath =
          "inset(100%)"
        if (!(button instanceof HTMLButtonElement)) throw new Error("Expected a Go to button")
        button.click()
      })
      await twoFrames(page)
      if (new URL(page.url()).hash !== "#tour-demo-help") {
        throw new Error("Go to activated a newly clipped link")
      }
      return "Help followed the exposed link"
    },
  },
  ...[390, 360].map((width): Spec => ({
    name: `Tour: at ${width}px losing focused Go to returns focus to the heading until Escape`,
    pageId: "ui",
    run: async (page) => {
      if (width === 360) await showArabic(page, "#demo-Tour")
      await page.setViewportSize({ width, height: 800 })
      const card = page.locator("#demo-Tour")
      const start = card.locator('[data-e2e="tour-start"]')
      const search = card.locator('[data-e2e="tour-search"]')
      const step = card.locator("[data-coachmark-mode]")
      await start.press("Enter")
      const go = step.getByRole("button", { name: /Search/ })
      await go.focus()
      await search.evaluate((el) => el.style.display = "none")
      await twoFrames(page)
      if (
        await go.isVisible() ||
        !await step.evaluate((el) => el.querySelector("h2") === document.activeElement)
      ) {
        throw new Error("Losing Go to did not focus the heading")
      }
      // As in coachmark.spec.ts, isolate the opaque sheet so axe can measure wrapped lines.
      const isolation = await page.addStyleTag({
        content: "body { visibility: hidden !important; } " +
          "#demo-Tour [data-coachmark-mode] { visibility: visible !important; }",
      })
      let axe: string
      try {
        axe = await axeCleanIn(page, "#demo-Tour [data-coachmark-mode]")
      } finally {
        await isolation.evaluate((el) => el.parentNode?.removeChild(el))
      }
      const next = step.getByRole("button", { name: width === 360 ? "التالي" : "Next" })
      await next.focus()
      await search.evaluate((el) => el.style.display = "")
      await go.waitFor()
      if (!await next.evaluate((el) => el === document.activeElement)) {
        throw new Error("Restoring Go to took focus from Next")
      }
      await page.keyboard.press("Escape")
      await closedWith(step, "escape", start)
      return axe
    },
  })),
  {
    name: "Tour: at fixed width New project returns after a gap, even as a replacement",
    pageId: "ui",
    run: async (page) => {
      const { step, next, newProject } = await startedTour(page)
      await next.press("Enter")
      const go = step.getByRole("button", { name: "Go to New project" })
      await go.waitFor()
      const body = await newProject.getAttribute("aria-describedby")
      await next.focus()
      for (const replace of [false, true]) {
        await newProject.evaluate((el) => el.style.display = "none")
        await twoFrames(page)
        if (await go.isVisible() || await newProject.getAttribute("aria-describedby")) {
          throw new Error("Hidden New project kept Go to or its description")
        }
        if (!await next.evaluate((el) => el === document.activeElement)) {
          throw new Error("Removing Go to took focus from Next")
        }
        await newProject.evaluate((el, replace) => {
          el.style.display = ""
          if (replace) el.replaceWith(el.cloneNode(true))
        }, replace)
        await twoFrames(page)
        if (
          !await go.isVisible() || !await newProject.evaluate((el) => el.style.outline) ||
          !body || await newProject.getAttribute("aria-describedby") !== body
        ) {
          throw new Error("New project did not regain Go to, outline and description")
        }
      }
      return "Both the original and replacement recovered"
    },
  },
  {
    name: "Tour: resizing transfers Help to the compact link without moving heading focus",
    pageId: "ui",
    run: async (page) => {
      const url = page.url()
      const card = page.locator("#demo-Tour")
      const step = card.locator("[data-coachmark-mode]")
      const help = card.locator('[data-e2e="tour-help"]')
      const helpCompact = card.locator('[data-e2e="tour-help-compact"]')
      const go = step.getByRole("button", { name: /Help/ })
      await page.setViewportSize({ width: 390, height: 800 })
      await expectFitsInLanguages(page, {
        languages: ["ar", "en"],
        target: () => go,
        open: async (language) => {
          await page.setViewportSize({ width: 1280, height: 800 })
          if (language === "ar") await showArabic(page, "#demo-Tour")
          else {
            await page.goto(url)
            await page.locator("html[data-hydrated=true]").waitFor()
          }
          await card.locator('[data-e2e="tour-start"]').press("Enter")
          const next = step.getByRole("button", { name: language === "ar" ? "التالي" : "Next" })
          for (let i = 0; i < 3; i++) await next.press("Enter")
          await onStep(step, "Ask for help")
          const body = await help.getAttribute("aria-describedby")
          await page.setViewportSize({ width: 390, height: 800 })
          await twoFrames(page)
          if (
            !body || await help.getAttribute("aria-describedby") ||
            await help.evaluate((el) => el.style.outline) ||
            await helpCompact.getAttribute("aria-describedby") !== body ||
            !await helpCompact.evaluate((el) => el.style.outline) ||
            !await step.evaluate((el) => el.querySelector("h2") === document.activeElement)
          ) {
            throw new Error(
              "Help did not transfer its outline and description while keeping heading focus",
            )
          }
          await expectNotCovered(go)
        },
      })
      await go.press("Enter")
      await twoFrames(page)
      if (
        !await helpCompact.evaluate((el) =>
          el === document.activeElement && !el.style.outline && !el.hasAttribute("aria-describedby")
        ) ||
        new URL(page.url()).hash !== "#tour-demo-help"
      ) {
        throw new Error("Go to did not focus, follow and restore compact Help")
      }
      return "Help moved to the compact link"
    },
  },
  {
    name: "Tour: a screen reader hears the step's text and count, Tab leaves the open step, and " +
      "Next moves focus to the next heading beside its target, handing the first target back",
    pageId: "ui",
    run: async (page) => {
      const { step, next, newProject } = await startedTour(page)
      await onStep(step, "Search everything")

      const session = await page.context().newCDPSession(page)
      await session.send("Accessibility.enable")
      const { root } = await session.send("DOM.getDocument", { depth: 1 })
      const { nodeId } = await session.send("DOM.querySelector", {
        nodeId: root.nodeId,
        selector: "#demo-Tour [data-coachmark-mode]",
      })
      const { nodes: [node] } = await session.send("Accessibility.getPartialAXTree", {
        nodeId,
        fetchRelatives: false,
      })
      const description = String(node?.description?.value)
      if (
        node?.role?.value !== "dialog" || node.name?.value !== "Search everything" ||
        !description.includes("Type a name to find a project") ||
        !description.includes("Step 1 of 4")
      ) {
        throw new Error(
          `the step is a ${node?.role?.value} named "${node?.name?.value}", ` +
            `described as "${description}"`,
        )
      }

      for (const name of ["Close", "Skip tour", "Next", "Go to Search"]) {
        await page.keyboard.press("Tab")
        await focused(step.getByRole("button", { name, exact: true }))
      }
      await page.keyboard.press("Tab")
      await page.waitForFunction(() =>
        !document.querySelector("#demo-Tour [data-coachmark-mode]")!
          .contains(document.activeElement)
      )
      await step.and(page.locator(":popover-open")).waitFor()

      await next.press("Enter")
      await onStep(step, "Start a project")
      await step.getByText("Step 2 of 4", { exact: true }).waitFor()
      await page.waitForFunction(() => {
        const card = document.querySelector("#demo-Tour")!
        const box = card.querySelector("[data-coachmark-mode]")!.getBoundingClientRect()
        const target = card.querySelector(`[data-e2e="tour-new"]`)!
        const on = target.getBoundingClientRect()
        const ring = getComputedStyle(target)
        return ring.outlineStyle !== "none" && parseFloat(ring.outlineWidth) > 0 &&
          (box.left >= on.right || box.right <= on.left)
      }).catch(async () => {
        throw new Error(
          `step 2 is not beside an outlined New project: ${
            JSON.stringify([await step.boundingBox(), await newProject.boundingBox()])
          }`,
        )
      })
      await page.waitForFunction(() => {
        const search = document.querySelector<HTMLElement>(`#demo-Tour [data-e2e="tour-search"]`)!
        return search.style.getPropertyValue("anchor-name") === "--demo-search" &&
          search.getAttribute("aria-describedby") === "tour-search-hint" &&
          search.style.outline === ""
      }).catch(() => {
        throw new Error("Search did not get its anchor-name, description and outline back")
      })
    },
  },
  ...(["light", "dark"] as const).map((palette): Spec => ({
    name: `Tour: in the ${palette} palette the step's text and count pass axe and the target's ` +
      "outline is 3:1 or more against the page",
    pageId: "ui",
    colorScheme: palette,
    run: async (page) => {
      const { step, next } = await startedTour(page)
      await onStep(step, "Search everything")
      await next.press("Enter")
      await onStep(step, "Start a project")
      await step.getByText("Step 2 of 4", { exact: true }).waitFor()
      await page.waitForFunction(
        (dark) => document.documentElement.classList.contains("dark") === dark,
        palette === "dark",
      )
      // The target is a Button, whose colour transition covers its outline: read once every finite
      // transition has finished.
      await twoFrames(page)
      await page.waitForFunction(() =>
        document.getAnimations().every((animation) =>
          animation.playState !== "running" ||
          animation.effect?.getComputedTiming().endTime === Infinity
        )
      )
      const axe = await axeCleanIn(page, "#demo-Tour [data-coachmark-mode]")
      const ratio = await page.evaluate<number>(`(() => {
        ${CONTRAST_HELPERS}
        const target = document.querySelector('#demo-Tour [data-e2e="tour-new"]')
        return seenRatio(target, getComputedStyle(target).outlineColor, { outside: true })
      })()`)
      if (!(ratio >= 3)) throw new Error(`outline against the page: ${ratio.toFixed(2)}:1`)
      return `${axe}; outline ${ratio.toFixed(2)}:1`
    },
  })),
  {
    name:
      "Tour: Escape for a modal dialog the step opened, from inside it or from the page body, " +
      "leaves the tour open",
    pageId: "ui",
    run: async (page) => {
      const { step, next, newProject } = await startedTour(page)
      await onStep(step, "Search everything")
      await next.press("Enter")
      await onStep(step, "Start a project")
      const modal = page.locator("dialog:modal")
      const kept = {
        open: true,
        title: "Start a project",
        closed: "onClose last said: nothing yet.",
      }

      await newProject.press("Enter")
      await modal.waitFor()
      await page.keyboard.press("Escape")
      await modal.waitFor({ state: "detached" })
      const inside = await tourUnderModal(page)
      if (JSON.stringify(inside) !== JSON.stringify({ modal: false, ...kept })) {
        throw new Error(`Escape inside the dialog: ${JSON.stringify(inside)}`)
      }

      await newProject.press("Enter")
      await modal.waitFor()
      const onBody = await page.evaluate(() => {
        ;(document.activeElement as HTMLElement | null)?.blur()
        return document.activeElement === document.body
      })
      if (!onBody) throw new Error("focus did not move to the page body")
      await page.keyboard.press("Escape")
      await modal.waitFor({ state: "detached" })
      const outside = await tourUnderModal(page)
      if (JSON.stringify(outside) !== JSON.stringify({ modal: false, ...kept })) {
        throw new Error(`Escape with focus on the body: ${JSON.stringify(outside)}`)
      }
    },
  },
  {
    name: "Tour: a step whose target is missing is a full-width bottom sheet with no Go to, and " +
      "Done closes the tour and puts focus back on Start",
    pageId: "ui",
    run: async (page) => {
      const { step, next } = await startedTour(page)
      await onStep(step, "Search everything")
      await next.press("Enter")
      await onStep(step, "Start a project")
      await next.press("Enter")
      await onStep(step, "A step with no target")
      const missing = await stepLayout(page)
      if (!isBottomSheet(missing) || missing.goTo !== null || missing.describedByBody !== 0) {
        throw new Error(`the step with no target: ${JSON.stringify(missing)}`)
      }
      await next.press("Enter")
      await onStep(step, "Ask for help")
      await step.getByRole("button", { name: "Done", exact: true }).press("Enter")
      await closedWith(step, "done", page.locator(`#demo-Tour [data-e2e="tour-start"]`))
    },
  },
  {
    name: "Tour: Escape closes the tour with the reason escape and puts focus back on Start",
    pageId: "ui",
    run: async (page) => {
      const { step } = await startedTour(page)
      await onStep(step, "Search everything")
      await page.keyboard.press("Escape")
      await closedWith(step, "escape", page.locator(`#demo-Tour [data-e2e="tour-start"]`))
    },
  },
  {
    name: "Tour: closing a tour that opened with nothing focused puts focus on the step's target",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-Tour")
      const step = card.locator("[data-coachmark-mode]")
      const search = card.locator(`[data-e2e="tour-search"]`)
      await search.click({ trial: true })
      await card.locator(`[data-e2e="tour-start"]`).evaluate((start: HTMLElement) => {
        ;(document.activeElement as HTMLElement | null)?.blur()
        start.click()
      })
      await onStep(step, "Search everything")
      await step.getByRole("button", { name: "Close", exact: true }).press("Enter")
      await closedWith(step, "skip", search)
    },
  },
  {
    name: "Tour: the step is measured into place 8 px below its target, and follows it on scroll",
    pageId: "ui",
    run: async (page) => {
      const { step, search } = await startedTour(page)
      await onStep(step, "Search everything")
      /** Waits for the measured step 8 px below a Search whose top is not `movedFrom`. */
      const below = (movedFrom: number | null) =>
        page.waitForFunction((from) => {
          const card = document.querySelector("#demo-Tour")!
          const surface = card.querySelector("[data-coachmark-mode]")!
          const on = card.querySelector(`[data-e2e="tour-search"]`)!.getBoundingClientRect()
          return surface.getAttribute("data-coachmark-mode") === "measured" &&
            Math.round(surface.getBoundingClientRect().top) - Math.round(on.bottom) === 8 &&
            Math.round(on.top) !== from
        }, movedFrom).catch(async () => {
          throw new Error(
            `not measured 8 px below Search ${movedFrom === null ? "" : "after a scroll"}: ` +
              JSON.stringify([await step.boundingBox(), await search.boundingBox()]),
          )
        })
      await below(null)
      const top = await search.evaluate((on) => Math.round(on.getBoundingClientRect().top))
      await page.evaluate(() => scrollBy({ top: 40, behavior: "instant" }))
      await below(top)
    },
  },
  {
    name: "Tour: on a 375 px screen the step is a full-width sheet on the bottom edge with Go to",
    pageId: "ui",
    run: async (page) => {
      const { step } = await startedTour(page, 375, 812)
      await onStep(step, "Search everything")
      const phone = await stepLayout(page)
      if (!isBottomSheet(phone) || phone.goTo !== "Go to Search") {
        throw new Error(`the step on a phone: ${JSON.stringify(phone)}`)
      }
    },
  },
  {
    name: "Tour: a step opened during a smooth scroll ends beside its target once the glide stops",
    pageId: "ui",
    run: async (page) => {
      const { step } = await startedTour(page)
      await onStep(step, "Search everything")
      await page.evaluate(() => {
        const card = document.querySelector("#demo-Tour")!
        const next = [...card.querySelectorAll("button")].find((button) =>
          button.textContent?.trim() === "Next"
        )
        if (!next) throw new Error("Next button not found")
        const startY = scrollY
        const maxY = document.documentElement.scrollHeight - innerHeight
        const targetY = maxY >= startY + 1800 ? startY + 1800 : Math.max(0, startY - 1800)
        return new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("smooth scroll did not end")), 10_000)
          document.addEventListener("scrollend", () => {
            clearTimeout(timer)
            resolve()
          }, { once: true, capture: true })
          scrollTo({ top: targetY, behavior: "smooth" })
          // Open step 2 while its target is still in view and the smooth scroll is underway.
          next.click()
        })
      })
      await onStep(step, "Start a project")
      await twoFrames(page)
      const state = await page.evaluate(() => {
        const surface = document.querySelector("#demo-Tour [data-coachmark-mode]")!
        const box = document.querySelector(`#demo-Tour [data-e2e="tour-new"]`)!
          .getBoundingClientRect()
        return {
          mode: surface.getAttribute("data-coachmark-mode"),
          inView: box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth,
          top: Math.round(box.top),
          bottom: Math.round(box.bottom),
          height: innerHeight,
          scrollY: Math.round(scrollY),
        }
      })
      if (state.mode !== "measured" || !state.inView) {
        throw new Error(
          `step 2 did not end beside its target after the glide: ${JSON.stringify(state)}`,
        )
      }
      return JSON.stringify(state)
    },
  },
  {
    name: "Tour: scrolling away by hand after a step opens leaves the target off-screen as a sheet",
    pageId: "ui",
    run: async (page) => {
      const { step } = await startedTour(page)
      await onStep(step, "Search everything")
      await step.and(page.locator(`[data-coachmark-mode="measured"]`)).waitFor()
      const deltaY = await page.evaluate(() =>
        document.documentElement.scrollHeight - innerHeight >= scrollY + 1500 ? 1500 : -1500
      )
      const settled = page.evaluate(() =>
        new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("wheel scroll did not end")), 10_000)
          document.addEventListener("scrollend", () => {
            clearTimeout(timer)
            resolve()
          }, { once: true, capture: true })
        })
      )
      await page.mouse.wheel(0, deltaY)
      await settled
      await twoFrames(page)
      await hold(250)
      const state = await page.evaluate(() => {
        const surface = document.querySelector("#demo-Tour [data-coachmark-mode]")!
        const box = document.querySelector(`#demo-Tour [data-e2e="tour-search"]`)!
          .getBoundingClientRect()
        return {
          mode: surface.getAttribute("data-coachmark-mode"),
          inView: box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth,
          top: Math.round(box.top),
          bottom: Math.round(box.bottom),
        }
      })
      if (state.mode !== "sheet" || state.inView) {
        throw new Error(
          `manual scroll snapped back instead of leaving a sheet: ${JSON.stringify(state)}`,
        )
      }
      return JSON.stringify(state)
    },
  },
  {
    name: "Tour: user scroll input during a page glide stops the step from pulling the target back",
    pageId: "ui",
    run: async (page) => {
      const { step } = await startedTour(page)
      await onStep(step, "Search everything")
      const sawInputBeforeEnd = await page.evaluate(() => {
        const card = document.querySelector("#demo-Tour")!
        const next = [...card.querySelectorAll("button")].find((button) =>
          button.textContent?.trim() === "Next"
        )
        if (!next) throw new Error("Next button not found")
        const startY = scrollY
        const maxY = document.documentElement.scrollHeight - innerHeight
        const targetY = maxY >= startY + 1800 ? startY + 1800 : Math.max(0, startY - 1800)
        let ended = false
        let sentBeforeEnd = false
        return new Promise<boolean>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("smooth scroll did not end")), 10_000)
          document.addEventListener("scroll", () => {
            if (!ended) {
              sentBeforeEnd = true
              globalThis.dispatchEvent(
                new WheelEvent("wheel", { bubbles: true, cancelable: true }),
              )
            }
          }, { once: true, capture: true })
          document.addEventListener("scrollend", () => {
            ended = true
            clearTimeout(timer)
            resolve(sentBeforeEnd)
          }, { once: true, capture: true })
          scrollTo({ top: targetY, behavior: "smooth" })
          next.click()
        })
      })
      if (!sawInputBeforeEnd) throw new Error("wheel input arrived after scrollend")
      await onStep(step, "Start a project")
      await twoFrames(page)
      await hold(250)
      const state = await page.evaluate(() => {
        const surface = document.querySelector("#demo-Tour [data-coachmark-mode]")!
        const box = document.querySelector(`#demo-Tour [data-e2e="tour-new"]`)!
          .getBoundingClientRect()
        return {
          mode: surface.getAttribute("data-coachmark-mode"),
          inView: box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth,
          top: Math.round(box.top),
          bottom: Math.round(box.bottom),
        }
      })
      if (state.mode !== "sheet" || state.inView) {
        throw new Error(
          `wheel input during a glide did not prevent snap-back: ${JSON.stringify(state)}`,
        )
      }
      return JSON.stringify(state)
    },
  },
]
