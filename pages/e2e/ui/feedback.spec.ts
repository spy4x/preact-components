import { AxeBuilder } from "@axe-core/playwright"
import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { contrast, paintedRgb, skipTransientCatalogue } from "./shared.ts"

/** The bubble's horizontal edges and the viewport's width, for a `Tooltip` inside `selector`. */
function bubbleEdges(page: Page, selector: string) {
  return page.locator(`${selector} [role="tooltip"] > span`).evaluate((bubble) => {
    const box = bubble.getBoundingClientRect()
    return { left: box.left, right: box.right, width: document.documentElement.clientWidth }
  })
}

/**
 * Checks that `style-src 'self'` allows `Progress` fill widths either before hydration (scripts
 * off, measuring the prerendered catalogue) or after hydration (scripts on, skipping the transient
 * all-pages layout).
 */
function progressCspSpec(javaScriptEnabled: boolean): Spec {
  const phase = javaScriptEnabled ? "after hydration" : "before hydration"
  return {
    name: `Progress: style-src 'self' allows the fill widths ${phase}`,
    pageId: "ui",
    run: async (page, operation) => {
      const browser = page.context().browser()
      if (!browser) throw new Error("the page has no browser")
      operation(`opening a context with scripts ${javaScriptEnabled}`)
      const context = await browser.newContext({ javaScriptEnabled })
      try {
        const demo = await context.newPage()
        await demo.addInitScript(() => {
          document.addEventListener("securitypolicyviolation", ({ target }) => {
            if (
              target instanceof Element && target.closest("#demo-Progress [role=progressbar]")
            ) {
              document.documentElement.dataset.blockedProgress = "true"
            }
          })
        })
        await demo.route(page.url().split("#")[0], async (route) => {
          const response = await route.fetch()
          await route.fulfill({
            response,
            headers: { ...response.headers(), "content-security-policy": "style-src 'self'" },
          })
        })
        operation("loading the CSP page")
        const response = javaScriptEnabled
          ? await skipTransientCatalogue(demo, () => demo.goto(page.url()))
          : await demo.goto(page.url())
        if (response?.headers()["content-security-policy"] !== "style-src 'self'") {
          throw new Error("missing style policy on the guide")
        }
        if (javaScriptEnabled) {
          operation("waiting for hydration")
          await demo.locator('html[data-hydrated="true"]').waitFor()
          operation("waiting for the guide page effects")
          await demo.locator('html[data-shown-page="ui"]').waitFor({ state: "attached" })
        }
        operation("measuring Progress widths")
        const tracks = demo.locator("#demo-Progress [role=progressbar][aria-valuenow]")
        const widths = await tracks.evaluateAll((bars) =>
          bars.map((bar) => {
            const fill = bar.firstElementChild
            if (!fill) throw new Error("missing determinate fill")
            return Math.round(
              100 * fill.getBoundingClientRect().width / bar.getBoundingClientRect().width,
            )
          })
        )
        if (widths.join() !== "68,68,68,68,100,0,30") {
          throw new Error(`Progress widths with scripts ${javaScriptEnabled}: ${widths}`)
        }
        if (await demo.locator("html[data-blocked-progress]").count()) {
          throw new Error("a Progress style violated the policy")
        }
      } finally {
        await context.close()
      }
    },
  }
}

/**
 * `Tooltip`, `Progress`, `ZoomableImages` and `ErrorBoundary` give the feedback they promise
 * (#854): a hint stays on screen, a hint and a bar have their names, every image container zooms,
 * and the error screen goes away after a reload port that does not reload. The `focusable={false}`
 * spec replaces `groupTriggerNameCheck` from `pages/checks/ui.ts`, which read the hint off the
 * group.
 */
function feedbackComponentSpecs(): Spec[] {
  return [
    {
      name: "Tooltip: a long hint on a trigger at the left edge of a 390 px screen stays inside it",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 800 })
        const live = `#demo-Tooltip [data-e2e="tooltip-live"]`
        const trigger = page.locator(`${live} button`)
        // Pinned to the left edge of the screen, as a trigger in an app's first column would be.
        await trigger.evaluate((element) =>
          element.setAttribute("style", "position: fixed; left: 0; top: 200px")
        )
        const before = await bubbleEdges(page, live)
        await trigger.focus()
        try {
          await page.waitForFunction(
            (selector) => {
              const bubble = document.querySelector(`${selector} [role="tooltip"] > span`)
              const box = bubble?.getBoundingClientRect()
              const width = document.documentElement.clientWidth
              return box !== undefined && box.left >= 0 && box.right <= width
            },
            live,
            { timeout: 3_000 },
          )
        } catch {
          const after = await bubbleEdges(page, live)
          throw new Error(
            `the bubble spans ${after.left}…${after.right} px in a ${after.width} px viewport`,
          )
        }
        const after = await bubbleEdges(page, live)
        if (before.left >= 0) {
          throw new Error(`the pinned hint starts at ${before.left} px, so nothing needed clamping`)
        }
        return `bubble ${Math.round(before.left)}…${Math.round(before.right)} px moved to ` +
          `${Math.round(after.left)}…${Math.round(after.right)} px of ${after.width}`
      },
    },
    {
      name: "Tooltip: with focusable={false}, the focused control is described by the hint",
      pageId: "ui",
      run: async (page) => {
        const control = page.locator(`#demo-Tooltip [data-e2e="tooltip-group-control"]`)
        await control.focus()
        await control.and(page.locator(":focus")).waitFor()
        await control.and(page.locator("[aria-describedby]")).waitFor()
        const cdp = await page.context().newCDPSession(page)
        try {
          const { root } = await cdp.send("DOM.getDocument", { depth: 0 })
          const { nodeId } = await cdp.send("DOM.querySelector", {
            nodeId: root.nodeId,
            selector: `#demo-Tooltip [data-e2e="tooltip-group-control"]`,
          })
          const { nodes } = await cdp.send("Accessibility.getPartialAXTree", {
            nodeId,
            fetchRelatives: false,
          })
          const description = nodes[0]?.description?.value
          if (description !== "Keeps its own tab stop") {
            throw new Error(`the focused button's description is ${JSON.stringify(description)}`)
          }
          // The group around it keeps the name and adds no tab stop of its own.
          const group = await control.evaluate((button) => {
            const wrapper = button.closest('[role="group"]')
            return {
              name: wrapper?.getAttribute("aria-label") ?? null,
              tabindex: wrapper?.hasAttribute("tabindex") ?? true,
              buttons: wrapper?.querySelectorAll("button").length ?? 0,
            }
          })
          if (group.name !== "Archive the invoice" || group.tabindex || group.buttons !== 1) {
            throw new Error(`the group around the control: ${JSON.stringify(group)}`)
          }
          return `description "${description}", inside a group named "${group.name}"`
        } finally {
          await cdp.detach()
        }
      },
    },
    progressCspSpec(false),
    progressCspSpec(true),
    {
      name: "Progress: a bar with ariaLabel and no caption passes axe's aria-progressbar-name",
      pageId: "ui",
      run: async (page) => {
        // The one bar in the card with no caption to point at.
        const selector = `#demo-Progress [role="progressbar"]:not([aria-labelledby])`
        await page.locator(selector).waitFor()
        const { violations, passes } = await new AxeBuilder({ page })
          .include(selector)
          .withRules(["aria-progressbar-name"])
          .analyze()
        if (violations.length > 0) {
          throw new Error(violations.map(({ id, nodes }) => `${id} on ${nodes.length}`).join(", "))
        }
        if (passes.flatMap(({ nodes }) => nodes).length !== 1) {
          throw new Error("axe did not check the uncaptioned bar")
        }
      },
    },
    {
      name: "Progress: with reduced motion the fill does not animate its width",
      pageId: "ui",
      run: async (page) => {
        await page.emulateMedia({ reducedMotion: "reduce" })
        const fills = page.locator(`#demo-Progress [role="progressbar"] > div[data-fill]`)
        await fills.first().waitFor()
        // Tailwind's `transition-none` clears the property list and leaves the duration, so the
        // property is what says nothing animates.
        const properties = await fills.evaluateAll((elements) =>
          elements.map((element) => getComputedStyle(element).transitionProperty)
        )
        if (properties.length === 0 || properties.some((property) => property !== "none")) {
          throw new Error(`fill transition properties: ${properties.join(", ")}, wanted none`)
        }
      },
    },
    {
      name: "Progress: under ink the track stands at least 1.5:1 off its card and the primary " +
        "fill clears 3:1 on it",
      pageId: "ui",
      colorScheme: "dark",
      run: async (page) => {
        await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
        await page.locator(`html.dark[data-theme="ink"]`).waitFor({ state: "attached" })
        const drawn = await page.locator(`#demo-Progress [role="progressbar"]`).first().evaluate(
          (track) => {
            const card = track.closest("article")
            const fill = track.querySelector(".bg-primary")
            if (!card || !fill) throw new Error("the Progress demo card or primary fill is missing")
            return {
              card: getComputedStyle(card).backgroundColor,
              track: getComputedStyle(track).backgroundColor,
              fill: getComputedStyle(fill).backgroundColor,
            }
          },
        )
        const [cardRgb, trackRgb, fillRgb] = await paintedRgb(page, [
          [drawn.card],
          [drawn.track],
          [drawn.fill],
        ])
        const trackOnCard = contrast(trackRgb, cardRgb)
        const fillOnTrack = contrast(fillRgb, trackRgb)
        const evidence =
          `track ${drawn.track} on card ${drawn.card} ${trackOnCard.toFixed(2)}:1; ` +
          `fill ${drawn.fill} on track ${fillOnTrack.toFixed(2)}:1`
        if (trackOnCard < 1.5) throw new Error(`${evidence}; wanted track >= 1.5:1`)
        if (fillOnTrack < 3) throw new Error(`${evidence}; wanted fill >= 3:1`)
        return evidence
      },
    },
    {
      name:
        "Progress: indeterminate bar shows moving diagonal stripes distinct from 0% and 100%, static under reduced motion, mirrored in RTL",
      pageId: "ui",
      run: async (page) => {
        const readBar = (id: string) =>
          page.locator(`#${id}`).evaluate((track) => {
            const fill = track.firstElementChild as HTMLElement | null
            if (!fill) {
              return {
                hasFill: false,
                indeterminate: false,
                width: 0,
                trackWidth: track.getBoundingClientRect().width,
                maskImage: "none",
                animationName: "none",
                hasInlineStyle: track.hasAttribute("style"),
                hasValueNow: track.hasAttribute("aria-valuenow"),
                hasDataFill: false,
              }
            }
            const style = getComputedStyle(fill)
            return {
              hasFill: true,
              indeterminate: fill.hasAttribute("data-indeterminate"),
              width: fill.getBoundingClientRect().width,
              trackWidth: track.getBoundingClientRect().width,
              maskImage: style.maskImage,
              animationName: style.animationName,
              hasInlineStyle: track.hasAttribute("style") || fill.hasAttribute("style"),
              hasValueNow: track.hasAttribute("aria-valuenow"),
              hasDataFill: fill.hasAttribute("data-fill"),
            }
          })

        await page.emulateMedia({ reducedMotion: "no-preference" })
        const ind = await readBar("guide-progress-indeterminate")
        const zero = await readBar("guide-progress-zero")
        const full = await readBar("guide-progress-clamped")

        if (!ind.hasFill || !ind.indeterminate) {
          throw new Error(`indeterminate bar has no striped fill: ${JSON.stringify(ind)}`)
        }
        if (ind.hasValueNow || ind.hasDataFill || ind.hasInlineStyle) {
          throw new Error(`indeterminate bar attributes invalid: ${JSON.stringify(ind)}`)
        }
        if (Math.abs(ind.width - ind.trackWidth) > 1 || ind.width <= 0) {
          throw new Error(`indeterminate fill width ${ind.width} != track ${ind.trackWidth}`)
        }
        if (!ind.maskImage.includes("gradient")) {
          throw new Error(`indeterminate bar has no stripe mask: ${ind.maskImage}`)
        }
        if (ind.animationName === "none") {
          throw new Error("indeterminate bar does not animate under normal motion")
        }
        if (zero.width !== 0 || zero.indeterminate || zero.maskImage !== "none") {
          throw new Error(`0% bar is not empty/unmasked: ${JSON.stringify(zero)}`)
        }
        if (
          Math.abs(full.width - full.trackWidth) > 1 || full.indeterminate ||
          full.maskImage !== "none"
        ) {
          throw new Error(`100% bar is not solid/unmasked: ${JSON.stringify(full)}`)
        }

        await page.emulateMedia({ reducedMotion: "reduce" })
        const reduced = await readBar("guide-progress-indeterminate")
        if (reduced.animationName !== "none") {
          throw new Error(
            `indeterminate bar still animates under reduced motion: ${reduced.animationName}`,
          )
        }
        if (!reduced.maskImage.includes("gradient")) {
          throw new Error(
            `indeterminate bar lost its stripes under reduced motion: ${reduced.maskImage}`,
          )
        }

        await axeCleanIn(page, "#demo-Progress")
        await page.evaluate(() => document.documentElement.classList.add("dark"))
        await page.locator("html.dark").waitFor({ state: "attached" })
        await axeCleanIn(page, "#demo-Progress")
        await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
        await page.locator(`html.dark[data-theme="ink"]`).waitFor({ state: "attached" })
        await axeCleanIn(page, "#demo-Progress")

        await page.emulateMedia({ reducedMotion: "no-preference" })
        await page.goto(new URL("?dir=rtl#/ui", page.url()).href)
        await page.locator(`html[dir="rtl"][data-hydrated="true"]`).waitFor()
        const rtl = await readBar("guide-progress-indeterminate")
        if (rtl.maskImage === ind.maskImage || !rtl.maskImage.includes("gradient")) {
          throw new Error(
            `RTL stripe mask did not mirror: LTR=${ind.maskImage} RTL=${rtl.maskImage}`,
          )
        }
        if (rtl.animationName === "none" || rtl.animationName === ind.animationName) {
          throw new Error(
            `RTL drift animation did not mirror: LTR=${ind.animationName} RTL=${rtl.animationName}`,
          )
        }
        return `${ind.animationName} / ${rtl.animationName}`
      },
    },
    {
      name: "Progress: switching a mounted bar from a number to null clears the old width",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-Progress")
        const bar = card.locator("#guide-progress-indeterminate")
        const group = card.getByRole("group", { name: "Live reading" })
        const readBar = () =>
          bar.evaluate((track) => {
            const fill = track.firstElementChild as HTMLElement | null
            if (!fill) throw new Error("missing progress fill")
            return {
              indeterminate: fill.hasAttribute("data-indeterminate"),
              dataFill: fill.getAttribute("data-fill"),
              width: fill.getBoundingClientRect().width,
              trackWidth: track.getBoundingClientRect().width,
              hasInlineStyle: track.hasAttribute("style") || fill.hasAttribute("style"),
              hasValueNow: track.hasAttribute("aria-valuenow"),
            }
          })
        const expectFullIndeterminate = (
          state: Awaited<ReturnType<typeof readBar>>,
          from: string,
        ) => {
          if (!state.indeterminate) {
            throw new Error(
              `after ${from} -> null, missing data-indeterminate: ${JSON.stringify(state)}`,
            )
          }
          if (state.hasValueNow || state.dataFill !== null || state.hasInlineStyle) {
            throw new Error(
              `after ${from} -> null, stale attributes remain: ${JSON.stringify(state)}`,
            )
          }
          if (Math.abs(state.width - state.trackWidth) > 1 || state.width <= 0) {
            throw new Error(
              `after ${from} -> null, fill width ${state.width} != track ${state.trackWidth}`,
            )
          }
        }
        const expectThirtyPercent = (state: Awaited<ReturnType<typeof readBar>>, step: string) => {
          const ratio = state.trackWidth > 0 ? state.width / state.trackWidth : 0
          if (state.indeterminate || state.dataFill !== "30%" || Math.abs(ratio - 0.3) > 0.02) {
            throw new Error(
              `at ${step}, expected ~30% determinate fill: ${JSON.stringify(state)}`,
            )
          }
        }

        await group.getByText("30%", { exact: true }).click()
        await bar.and(page.locator(`[aria-valuenow="30"]`)).waitFor()
        expectThirtyPercent(await readBar(), "null -> 30%")

        await group.getByText("No reading", { exact: true }).click()
        await bar.locator("[data-indeterminate]").waitFor()
        expectFullIndeterminate(await readBar(), "30%")

        await group.getByText("0%", { exact: true }).click()
        await bar.and(page.locator(`[aria-valuenow="0"]`)).waitFor()
        const zero = await readBar()
        if (zero.indeterminate || zero.dataFill !== "0%" || zero.width !== 0) {
          throw new Error(`at 0%, expected empty determinate fill: ${JSON.stringify(zero)}`)
        }

        await group.getByText("No reading", { exact: true }).click()
        await bar.locator("[data-indeterminate]").waitFor()
        expectFullIndeterminate(await readBar(), "0%")

        await group.getByText("30%", { exact: true }).click()
        await bar.and(page.locator(`[aria-valuenow="30"]`)).waitFor()
        expectThirtyPercent(await readBar(), "null -> 30% again")

        await group.getByText("No reading", { exact: true }).click()
        await bar.locator("[data-indeterminate]").waitFor()
      },
    },
    {
      name: "ZoomableImages: a second [data-lightbox] container zooms, and a parent re-render " +
        "leaves the focused image focused and its marks untouched",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-ZoomableImages")
        const image = card.locator(`[data-e2e="lightbox-second-image"]`)
        const moves = card.locator(`[data-e2e="lightbox-focus-moves"]`)
        await image.and(page.locator(`[role="button"][tabindex="0"]`)).waitFor()
        await image.evaluate((element) => {
          const seen: string[] = []
          ;(globalThis as { __imageMutations?: string[] }).__imageMutations = seen
          new MutationObserver((records) => {
            for (const record of records) seen.push(record.attributeName ?? "")
          }).observe(element, {
            attributes: true,
            attributeFilter: ["role", "tabindex", "aria-label", "data-lightbox-zoom"],
          })
        })
        const movesBefore = Number(await moves.textContent())
        await image.focus()
        await moves.filter({ hasText: String(movesBefore + 1) }).waitFor()
        // The re-render's effects run after a frame; give them two before reading.
        await page.evaluate(() =>
          new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        )
        const after = await image.evaluate((element) => ({
          focused: document.activeElement === element,
          mutations: (globalThis as { __imageMutations?: string[] }).__imageMutations ?? [],
        }))
        if (!after.focused || after.mutations.length > 0) {
          throw new Error(
            `focused ${after.focused}; attributes rewritten: [${after.mutations.join(", ")}]`,
          )
        }

        await page.keyboard.press("Enter")
        const dialog = page.locator("dialog:modal")
        await dialog.getByText("A placeholder image in the second container").first().waitFor()
        await card.locator(`[data-e2e="lightbox-opened"]`).filter({ hasText: "1" }).waitFor()
        await page.keyboard.press("Escape")
        await dialog.waitFor({ state: "detached" })
        await image.and(page.locator(":focus")).waitFor()
      },
    },
    {
      name: "ErrorBoundary: an onReload that does not reload brings the children back",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-ErrorBoundary")
        const view = card.locator(`[data-e2e="error-boundary-break"]`)
        const alert = card.getByRole("alert")
        await view.click()
        await alert.waitFor()
        await alert.getByRole("button", { name: "Reload the page" }).click()
        await view.waitFor()
        await alert.waitFor({ state: "detached" })
        await card.locator(`[data-e2e="error-boundary-reloads"]`).filter({ hasText: "1" }).waitFor()
      },
    },
  ]
}

export const specs: readonly Spec[] = [
  ...feedbackComponentSpecs(),
]
