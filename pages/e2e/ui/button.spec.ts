import { expectFitsInLanguages, expectNotCovered } from "@spy4x/preact-playwright"
import type { Locator, Page } from "playwright-core"
import { hold, requireCentreInView } from "../../checks/harness.ts"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"
import { contrast, paintedRgb, RING_PALETTES } from "./shared.ts"

/** A `Button`'s edge, fill and label, and the two grounds it has to stand off. */
interface DrawnEdge {
  border: string
  borderWidth: string
  fill: string
  label: string
  behind: string
  surface: string
}

/**
 * Read a button's edge, fill and label, what is behind it, and `--color-surface`. A zero-width
 * border counts as no border: `transparent`.
 */
function drawnEdge(element: Element): DrawnEdge {
  let behind = "rgb(255, 255, 255)"
  for (let node = element.parentElement; node; node = node.parentElement) {
    const color = getComputedStyle(node).backgroundColor
    if (color !== "rgba(0, 0, 0, 0)" && color !== "transparent") {
      behind = color
      break
    }
  }
  const probe = document.createElement("span")
  probe.style.color = "var(--color-surface)"
  element.after(probe)
  const surface = getComputedStyle(probe).color
  probe.remove()
  const style = getComputedStyle(element)
  const border = parseFloat(style.borderTopWidth) > 0 ? style.borderTopColor : "transparent"
  return {
    border,
    borderWidth: style.borderTopWidth,
    fill: style.backgroundColor,
    label: style.color,
    behind,
    surface,
  }
}

/**
 * How far the stronger of a button's border and fill stands off the stage behind it and off
 * `--color-surface`, the card a button often sits on in an app. Colours go through a one-pixel
 * canvas, so an `oklch()` token is measured in sRGB as it is shown; a transparent border counts 1.
 */
async function edgeContrast(
  page: Page,
  drawn: DrawnEdge,
): Promise<{ onStage: number; onSurface: number }> {
  const [border, fill, behind, surface] = await paintedRgb(
    page,
    [drawn.border, drawn.fill, drawn.behind, drawn.surface].map((colour) => [colour]),
  )
  const best = (ground: number[]) => Math.max(contrast(border, ground), contrast(fill, ground))
  return { onStage: best(behind), onSurface: best(surface) }
}

/**
 * Specs proving the guide's secondary and outline `Button`s show where they end, in the light,
 * dark and ink palettes: the border or the fill stands 3:1 or more off the stage behind it and off
 * a card's surface (WCAG 1.4.11, spy4x/seed#172, #825). axe has no rule for a control's boundary,
 * so the spec measures it.
 *
 * @returns One spec per variant and palette.
 */
function edgeSpecs(): Spec[] {
  return (["secondary", "outline"] as const).flatMap((variant) =>
    RING_PALETTES.map((palette) => edgeSpec(variant, palette))
  )
}

/**
 * The spec for one bordered variant in one palette; see {@link edgeSpecs}.
 *
 * @param variant The bordered `Button` variant measured.
 * @param palette The palette the guide is drawn in.
 * @returns The spec.
 */
function edgeSpec(
  variant: "secondary" | "outline",
  palette: (typeof RING_PALETTES)[number],
): Spec {
  return {
    name: `Button ${variant}: its edge stands 3:1 or more off the page and a card, ${palette}`,
    pageId: "ui",
    colorScheme: palette === "light" ? "light" : "dark",
    run: async (page) => {
      if (palette === "ink") {
        await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
        await page.locator(`html.dark[data-theme="ink"]`).waitFor({ state: "attached" })
      }
      const button = page.locator(`#demo-Button button[title="${variant} md"]`)
      const drawn = await button.evaluate(drawnEdge)
      const { onStage, onSurface } = await edgeContrast(page, drawn)
      const evidence = `border ${drawn.borderWidth} ${drawn.border}, fill ${drawn.fill}: ` +
        `${onStage.toFixed(2)}:1 on ${drawn.behind}, ` +
        `${onSurface.toFixed(2)}:1 on ${drawn.surface}`
      if (onStage < 3 || onSurface < 3) throw new Error(`${evidence}; wanted 3:1`)
      return evidence
    },
  }
}

/** Check the outline toggle's fill, edge and label at rest and under the pointer (#1747). */
function pressedSpecs(): Spec[] {
  return RING_PALETTES.map((palette) => ({
    name: `Button pressed: an outline toggle shows its state at rest and on hover, ${palette}`,
    pageId: "ui",
    colorScheme: palette === "light" ? "light" : "dark",
    run: async (page) => {
      if (palette === "ink") {
        await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
        await page.locator(`html.dark[data-theme="ink"]`).waitFor({ state: "attached" })
      }
      const toggle = page.locator('#demo-Button button[title="outline toggle"]')
      await toggle.and(page.locator('[aria-pressed="true"]')).waitFor()
      await toggle.evaluate((button) => button.style.transition = "none")
      await page.mouse.move(0, 0)
      const rest = await toggle.evaluate(drawnEdge)
      await toggle.hover()
      const hover = await toggle.evaluate(drawnEdge)
      await toggle.click()
      await toggle.and(page.locator('[aria-pressed="false"]')).waitFor()
      const offHover = await toggle.evaluate(drawnEdge)
      await page.mouse.move(0, 0)
      const offRest = await toggle.evaluate(drawnEdge)
      const evidence = []
      for (
        const [state, on, off] of [["rest", rest, offRest], ["hover", hover, offHover]] as const
      ) {
        // The tint is translucent in dark. Measure it over both the stage and a card.
        const [onStage, onSurface, text, border, behind, surface] = await paintedRgb(page, [
          [on.behind, on.fill],
          [on.surface, on.fill],
          [on.label],
          [on.border],
          [on.behind],
          [on.surface],
        ])
        const label = Math.min(contrast(text, onStage), contrast(text, onSurface))
        const edge = Math.min(contrast(border, behind), contrast(border, surface))
        const facts = `${state}: label ${label.toFixed(2)}:1, edge ${edge.toFixed(2)}:1`
        if (on.fill === off.fill) throw new Error(`${facts}; the fill does not change`)
        if (on.border === off.border) throw new Error(`${facts}; the edge does not change`)
        if (label < 4.5 || edge < 3) throw new Error(`${facts}; wanted 4.5:1 and 3:1`)
        evidence.push(facts)
      }
      return evidence.join("; ")
    },
  }))
}

/** The text variants, bordered or not, that must share one height at each size (#825). */
const TEXT_VARIANTS = ["primary", "secondary", "outline", "ghost", "danger", "danger-ghost"]

/**
 * Specs proving every text variant is one height at each size: at least 44 px on a phone, and 32,
 * 36 and 40 px for `sm`, `md` and `lg` from `sm` up, a secondary or outline border included (#757,
 * #825). The icon specs prove the `sm` and `md` squares.
 *
 * @returns One spec per kind and width.
 */
function heightSpecs(): Spec[] {
  const box = async (page: Page, title: string) => {
    const box = await page.locator(`#demo-Button button[title="${title}"]`).boundingBox()
    if (box === null) throw new Error(`the "${title}" button is not drawn`)
    return box
  }
  return [
    {
      name: "Button md and lg at 390 px: every text variant is at least 44 px tall",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        const heights = []
        for (const size of ["md", "lg"]) {
          for (const variant of TEXT_VARIANTS) {
            const title = `${variant} ${size}`
            const { height } = await box(page, title)
            if (height < 44) throw new Error(`"${title}" is ${height} px tall; wanted 44 or more`)
            heights.push(`${title} ${height} px`)
          }
        }
        return heights.join(", ")
      },
    },
    {
      name: "Button sm at 390 px: every variant, a one-letter label too, is at least 44 by 44 px",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        await page.locator(`#demo-Button button[title="ghost sm"]`)
          .evaluate((button) => button.textContent = "A")
        const boxes = []
        for (const variant of [...TEXT_VARIANTS, "icon"]) {
          const title = `${variant} sm`
          const { width, height } = await box(page, title)
          if (width < 44 || height < 44) {
            throw new Error(`"${title}" is ${width} by ${height} px; wanted 44 by 44 or more`)
          }
          boxes.push(`${title} ${width} by ${height} px`)
        }
        return boxes.join(", ")
      },
    },
    {
      name: "Button sm at 1024 px: an icon button is 32 by 32 px",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1024, height: 900 })
        const { width, height } = await box(page, "icon sm")
        if (width !== 32 || height !== 32) throw new Error(`"icon sm" is ${width} by ${height} px`)
        return `icon sm ${width} by ${height} px`
      },
    },
    {
      name: "Button at 1024 px: every text variant is 32, 36 and 40 px tall at sm, md and lg",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1024, height: 900 })
        const heights = []
        for (const [size, wanted] of [["sm", 32], ["md", 36], ["lg", 40]] as const) {
          for (const variant of TEXT_VARIANTS) {
            const title = `${variant} ${size}`
            const { height } = await box(page, title)
            if (height !== wanted) throw new Error(`"${title}" is ${height} px; wanted ${wanted}`)
          }
          heights.push(`${size} ${wanted} px for ${TEXT_VARIANTS.length} variants`)
        }
        return heights.join(", ")
      },
    },
    {
      name: "Button md at 390 px: an icon button is at least 44 by 44 px",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        const { width, height } = await box(page, "icon md")
        if (width < 44 || height < 44) throw new Error(`"icon md" is ${width} by ${height} px`)
        return `icon md ${width} by ${height} px`
      },
    },
    {
      name: "Button md at 1024 px: an icon button is 36 by 36 px",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1024, height: 900 })
        const { width, height } = await box(page, "icon md")
        if (width !== 36 || height !== 36) throw new Error(`"icon md" is ${width} by ${height} px`)
        return `icon md ${width} by ${height} px`
      },
    },
  ]
}

/**
 * Specs proving the guide's primary `Button` fill stands 3:1 or more off the page and a card, and
 * its label stands 4.5:1 or more off the fill, in the light, dark and ink palettes (#1797).
 *
 * @returns One spec per palette.
 */
function primaryFillSpecs(): Spec[] {
  return RING_PALETTES.map((palette) => ({
    name: `Button primary: its fill stands 3:1 or more off the page and a card, ${palette}`,
    pageId: "ui",
    colorScheme: palette === "light" ? "light" : "dark",
    run: async (page) => {
      if (palette === "ink") {
        await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
        await page.locator(`html.dark[data-theme="ink"]`).waitFor({ state: "attached" })
      }
      const button = page.locator(`#demo-Button button[title="primary md"]`)
      const drawn = await button.evaluate(drawnEdge)
      const [fill, label, behind, surface] = await paintedRgb(
        page,
        [drawn.fill, drawn.label, drawn.behind, drawn.surface].map((colour) => [colour]),
      )
      const onStage = contrast(fill, behind)
      const onSurface = contrast(fill, surface)
      const labelRatio = contrast(label, fill)
      const evidence = `fill ${drawn.fill} (label ${drawn.label} ${labelRatio.toFixed(2)}:1): ` +
        `${onStage.toFixed(2)}:1 on ${drawn.behind}, ` +
        `${onSurface.toFixed(2)}:1 on ${drawn.surface}`
      if (onStage < 3 || onSurface < 3 || labelRatio < 4.5) {
        throw new Error(`${evidence}; wanted fill >= 3:1 and label >= 4.5:1`)
      }
      return evidence
    },
  }))
}

/** A hotkey's tooltip wrapper has no box, so its button sits where a button without one would. */
function hotkeyLayoutSpecs(): Spec[] {
  return [390, 1440].map<Spec>((width) => ({
    name: `Button: a hotkey's tooltip changes no button's box, ${width}px`,
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width, height: 900 })
      await page.locator('#demo-Button [data-e2e="shown-key-save"]').waitFor()
      const { count, moved } = await page.evaluate(() => {
        const hinted = [...document.querySelectorAll("span.contents > button")].filter((button) =>
          button.parentElement!.querySelector('[role="tooltip"] [data-hotkey-hint]') &&
          button.getClientRects().length > 0
        )
        const box = (element: Element) => {
          const { x, y, width, height } = element.getBoundingClientRect()
          return [x, y, width, height].map(Math.round).join()
        }
        const moved: string[] = []
        for (const button of hinted) {
          const wrapper = button.parentElement!
          const drawn = box(button)
          wrapper.replaceWith(button)
          if (box(button) !== drawn) moved.push(`${button.textContent}: ${drawn} → ${box(button)}`)
          button.replaceWith(wrapper)
          wrapper.prepend(button)
        }
        return { count: hinted.length, moved }
      })
      if (count === 0) throw new Error("no button with a hotkey tooltip on the page")
      if (moved.length > 0) throw new Error(`the tooltip wrapper moved ${moved.join("; ")}`)
      return `${count} buttons keep their box without the wrapper`
    },
  }))
}

/** A button's shortcut shows in its tooltip, on hover and on focus, with a fine pointer only. */
function shortcutSpecs(): Spec[] {
  return (["light", "dark"] as const).flatMap((colorScheme) =>
    ["fine", "coarse"].flatMap((pointer) =>
      [360, 390, 640, 1440].map<Spec>((width) => ({
        name:
          `Button: Ctrl + S in English and Arabic, ${colorScheme}, ${pointer} pointer, ${width}px`,
        pageId: "ui",
        colorScheme,
        run: async (page) => {
          const selectors = [
            '#demo-Button [data-e2e="shown-key-save"]',
            '#demo-Button [data-e2e="shown-key-save-ar"]',
          ]
          if (pointer === "coarse") {
            const session = await page.context().newCDPSession(page)
            await session.send("Emulation.setTouchEmulationEnabled", { enabled: true })
          }
          if (!await page.evaluate((type) => matchMedia(`(pointer: ${type})`).matches, pointer)) {
            throw new Error(`expected a ${pointer} pointer`)
          }
          await page.setViewportSize({ width, height: 900 })
          const fine = pointer === "fine"
          for (const selector of selectors) {
            const button = page.locator(`${selector}[aria-keyshortcuts="Control+S"]`)
            const bubble = button.locator("xpath=following-sibling::span[@role='tooltip']")
            const hint = bubble.locator("[data-hotkey-hint]")
            await button.scrollIntoViewIfNeeded()
            await hint.waitFor({ state: "attached" })
            if (await button.locator("kbd, [data-hotkey-hint]").count() !== 0) {
              throw new Error(`${selector}: the key is printed inside the button`)
            }
            if (await bubble.isVisible()) throw new Error(`${selector}: shown before any hover`)
            await button.hover()
            if (!fine) {
              if (await bubble.isVisible()) throw new Error(`${selector}: shown on a touch screen`)
              continue
            }
            await hint.waitFor()
            const drawn = await bubble.evaluate((surface) => {
              const box = surface.firstElementChild!.getBoundingClientRect()
              const control = surface.previousElementSibling!.getBoundingClientRect()
              const text = surface.querySelector("[data-hotkey-hint]")!
              return {
                text: text.textContent,
                direction: getComputedStyle(text).direction,
                above: box.bottom <= control.top,
                onScreen: box.left >= 0 && box.right <= document.documentElement.clientWidth,
              }
            })
            if (
              drawn.text !== "Ctrl+S" || drawn.direction !== "ltr" || !drawn.above ||
              !drawn.onScreen
            ) throw new Error(`${selector}: ${JSON.stringify(drawn)}`)
            await axeCleanIn(page, selectors)
            await page.mouse.move(0, 0)
            await bubble.waitFor({ state: "hidden" })
            // At the top edge there is no room above, so keyboard focus draws it below.
            await button.evaluate((control) => scrollBy(0, control.getBoundingClientRect().top - 2))
            await button.focus()
            await hint.waitFor()
            const below = await bubble.evaluate((surface) =>
              surface.firstElementChild!.getBoundingClientRect().top >=
                surface.previousElementSibling!.getBoundingClientRect().bottom
            )
            if (!below) throw new Error(`${selector}: not below a button at the top edge`)
            await page.keyboard.press("Escape")
            await bubble.waitFor({ state: "hidden" })
            await button.blur()
          }
          await axeCleanIn(page, selectors)
          return fine
            ? "Ctrl + S shows in a tooltip on hover and focus, left to right"
            : "Ctrl + S stays announced with no tooltip"
        },
      }))
    )
  )
}

/**
 * The queue's `Modal` from the DecisionCard demo, opened: its options are stacked hinted buttons,
 * and its body scrolls on a short screen.
 */
async function hintedModal(page: Page, height = 844) {
  await page.setViewportSize({ width: 390, height })
  const card = page.locator("#demo-DecisionCard")
  await card.locator('[data-e2e="decision-card-open"]').click()
  const dialog = page.locator('[data-e2e="decision-card-dialog"]')
  await dialog.locator("h2:focus").waitFor()
  const option = (name: RegExp) => dialog.getByRole("button", { name })
  const first = option(/^Release today/)
  return {
    dialog,
    body: dialog.locator(".overflow-y-auto", { hasText: "Release today" }),
    first,
    second: option(/^Wait a week/),
    last: card.locator('[data-e2e="decision-card-last"]'),
    hintOf: (button: Locator) =>
      button.locator("xpath=following-sibling::span[@role='tooltip']/span"),
    tabToFirst: async () => {
      await dialog.getByRole("button", { name: "More", exact: true }).focus()
      await page.keyboard.press("Tab")
      await first.and(page.locator(":focus")).waitFor()
    },
  }
}

/** Waits two frames, so a scroll event the last step caused has reached its listeners. */
function twoFrames(page: Page): Promise<void> {
  return page.evaluate(() =>
    new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
  )
}

/** Runs `act` and waits for the end of the scroll it causes, of `box` or of the page. */
async function throughScroll(page: Page, act: () => Promise<unknown>, box?: Locator) {
  const armed = await page.evaluateHandle(
    (box) => ({
      ended: new Promise<void>((done) =>
        (box ?? document).addEventListener("scrollend", () => done(), { once: true })
      ),
    }),
    await box?.elementHandle(),
  )
  await act()
  await armed.evaluate(({ ended }) => ended)
  await armed.dispose()
}

/**
 * Records, on every frame from now on, how `button`'s hint is drawn: `hidden`, `beside` the part of
 * the button that is in view, or `detached` from it. A smooth scroll moves the button one frame
 * before the browser sends its `scroll` event, so a frame the page was not told about is left out.
 *
 * @returns Waits until the hint rests in a state, throws if it was ever `detached`, and returns the
 * distinct states so far, in order.
 */
async function watchHint(page: Page, button: Locator) {
  const states = await button.evaluateHandle((button) => {
    let box = button.parentElement!
    while (box.parentElement && getComputedStyle(box).overflowY !== "auto") box = box.parentElement
    const states: string[] = []
    let told = box.scrollTop
    document.addEventListener("scroll", () => told = box.scrollTop, true)
    const sample = () => {
      requestAnimationFrame(sample)
      if (box.scrollTop !== told) return
      const surface = button.nextElementSibling!
      const hint = surface.firstElementChild!.getBoundingClientRect()
      const control = button.getBoundingClientRect()
      const view = box.getBoundingClientRect()
      const top = Math.max(control.top, view.top, 0)
      const bottom = Math.min(control.bottom, view.bottom, innerHeight)
      const gap = hint.top < top ? top - hint.bottom : hint.top - bottom
      const state = surface.getClientRects().length === 0
        ? "hidden"
        : top < bottom && Math.abs(gap - 8) <= 2
        ? "beside"
        : "detached"
      if (states.at(-1) !== state) states.push(state)
    }
    sample()
    return states
  })
  return async (state: "beside" | "hidden"): Promise<string> => {
    // A hint that comes back when it should not has had time to.
    await twoFrames(page)
    const rested = await page.waitForFunction(
      ([states, state]) => states.at(-1) === state,
      [states, state] as const,
      { timeout: 5000 },
    ).then(() => true, () => false)
    const seen = await states.evaluate((states) => states.join())
    if (!rested || seen.includes("detached")) {
      throw new Error(`the hint was ${seen}; wanted ${state} in the end and never detached`)
    }
    return seen
  }
}

/** Check actual text bounds, since the passive bubble allows clicks through it. */
async function expectLabelClear(
  button: Locator,
  bubble: NonNullable<Awaited<ReturnType<Locator["boundingBox"]>>>,
) {
  const covered = await button.evaluate((button, bubble) => {
    const text = document.createRange()
    const nodes = document.createTreeWalker(button, NodeFilter.SHOW_TEXT)
    while (nodes.nextNode()) {
      text.selectNodeContents(nodes.currentNode)
      for (const rect of text.getClientRects()) {
        if (
          rect.left < bubble.x + bubble.width && rect.right > bubble.x &&
          rect.top < bubble.y + bubble.height && rect.bottom > bubble.y
        ) return nodes.currentNode.textContent
      }
    }
  }, bubble)
  if (covered) throw new Error(`key covers ${covered}`)
}

/** A key hint never takes a key press, a click or attention from what the person is doing. */
function passiveHintSpecs(): Spec[] {
  const spec = (name: string, run: (page: Page) => Promise<void>): Spec => ({
    name: `Button hint: ${name}`,
    pageId: "ui",
    run: async (page) => {
      await run(page)
      return name
    },
  })
  return [
    spec("hover lifts the shortcut above a clipped card at 390px", async (page) => {
      const selector = '#demo-Button [data-e2e="shown-key-save"]'
      await page.setViewportSize({ width: 390, height: 844 })
      await requireCentreInView(page, `document.querySelector('${selector}')`)
      await page.locator(selector).evaluate((button) => {
        button.parentElement!.parentElement!.style.cssText =
          "overflow:hidden;transform:translateY(12px)"
      })
      let button = page.locator(selector)
      await expectFitsInLanguages(page, {
        languages: ["en", "ar"],
        open: async (language) => {
          button = page.locator(
            language === "en" ? selector : '#demo-Button [data-e2e="shown-key-save-ar"]',
          )
          await button.hover()
          await twoFrames(page)
          const gap = await button.evaluate((control) =>
            control.getBoundingClientRect().top -
            control.nextElementSibling!.firstElementChild!.getBoundingClientRect().bottom
          )
          if (Math.abs(gap - 8) > 1) throw new Error(`clipped card gap ${gap}px, wanted 8`)
          await expectNotCovered(button)
          const ratio = await button.evaluate((control) =>
            new Promise<number>((resolve) => {
              const observer = new IntersectionObserver(([entry]) => {
                observer.disconnect()
                resolve(entry.intersectionRatio)
              })
              observer.observe(control.nextElementSibling!.firstElementChild!)
            })
          )
          if (ratio < 0.99) throw new Error(`only ${ratio} of the key is visible`)
          await axeCleanIn(page, [selector, '#demo-Button [data-e2e="shown-key-save-ar"]'])
        },
        target: () => button.locator("xpath=following-sibling::span/span"),
      })
    }),
    ...["banner", "resize", "wheel steps"].map((change) =>
      spec(`keyboard hint follows ${change}`, async (page) => {
        const selector = '#demo-Button [data-e2e="shown-key-save"]'
        await page.setViewportSize({ width: 390, height: 844 })
        await requireCentreInView(page, `document.querySelector('${selector}')`)
        const button = page.locator(selector)
        if (change === "resize") {
          // Isolate horizontal movement from the guide's responsive reflow and scroll anchoring.
          await button.evaluate((control) => {
            document.documentElement.style.overflowAnchor = "none"
            control.style.cssText = "position:fixed;top:300px;left:50vw"
          })
        }
        await button.focus()
        await page.keyboard.press("Shift+Tab")
        await page.keyboard.press("Tab")
        await button.and(page.locator(":focus-visible")).waitFor()
        await twoFrames(page)
        if (change === "wheel steps") {
          const rests = await watchHint(page, button)
          for (const step of [12, 16]) {
            await throughScroll(page, () => page.mouse.wheel(0, step))
            const states = await rests("beside")
            if (states !== "beside") throw new Error(`wheel hint was ${states}`)
          }
          return
        }
        if (change === "resize") {
          const before = (await button.boundingBox())!
          await page.setViewportSize({ width: 700, height: 844 })
          const moved = (await button.boundingBox())!.x - before.x
          if (moved !== 155) throw new Error(`button moved ${moved}px, wanted 155`)
        } else {
          await button.evaluate((control) => {
            const banner = document.createElement("div")
            banner.style.height = "60px"
            document.documentElement.style.overflowAnchor = "none"
            control.parentElement!.parentElement!.before(banner)
          })
        }
        await twoFrames(page)
        const { gap, offset } = await button.evaluate((control) => {
          const hint = control.nextElementSibling!.firstElementChild!.getBoundingClientRect()
          const box = control.getBoundingClientRect()
          return {
            gap: box.top - hint.bottom,
            offset: box.x + box.width / 2 - hint.x - hint.width / 2,
          }
        })
        if (Math.abs(gap - 8) > 1 || Math.abs(offset) > 1) {
          throw new Error(`${change} left gap ${gap}, offset ${offset}`)
        }
      })
    ),
    spec("a mouse click leaves no hint once the pointer moves away", async (page) => {
      const button = page.locator('#demo-Button [data-e2e="shown-key-save"]')
      const bubble = button.locator("xpath=following-sibling::span[@role='tooltip']")
      await button.click()
      await page.mouse.move(0, 0)
      await button.and(page.locator(":focus")).waitFor()
      await bubble.waitFor({ state: "hidden" })
    }),
    spec("after a click in a Modal, one Escape closes it", async (page) => {
      const { dialog, hintOf } = await hintedModal(page)
      const toggle = dialog.locator("button[aria-expanded][aria-keyshortcuts]")
      // Opened and closed again, so the toggle keeps mouse focus; the pointer comes back to it.
      await toggle.click()
      await toggle.click()
      await toggle.and(page.locator(":focus")).waitFor()
      await page.mouse.move(0, 0)
      await toggle.hover()
      await hintOf(toggle).waitFor()
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
    }),
    spec("Tab shows it, and one Escape closes the Modal", async (page) => {
      const { dialog, first, hintOf, tabToFirst } = await hintedModal(page)
      await tabToFirst()
      await hintOf(first).waitFor()
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
    }),
    spec("Tab to a button out of view scrolls to it and shows it", async (page) => {
      const { second, hintOf, tabToFirst } = await hintedModal(page, 360)
      await tabToFirst()
      await page.keyboard.press("Tab")
      await second.and(page.locator(":focus")).waitFor()
      await twoFrames(page)
      await hintOf(second).waitFor({ timeout: 2000 })
    }),
    spec("a flipped hint leaves the lower title readable", async (page) => {
      const { first, second, dialog, hintOf } = await hintedModal(page)
      await first.evaluate((button) => button.style.textAlign = "end")
      const third = dialog.getByRole("button", { name: /^Drop the fix/ })
      await third.getByText("Drop the fix").evaluate((title) => {
        title.textContent = "Postpone until the next release"
      })
      await second.hover()
      await hintOf(second).waitFor()
      await expectLabelClear(
        dialog.getByRole("button", { name: /^Postpone/ }),
        (await hintOf(second).boundingBox())!,
      )
    }),
    spec("a focused button behind a scroll border hides its hint", async (page) => {
      const selector = '#demo-Button [data-e2e="shown-key-save"]'
      await page.setViewportSize({ width: 390, height: 844 })
      await requireCentreInView(page, `document.querySelector('${selector}')`)
      const button = page.locator(selector)
      await button.evaluate((control) => {
        const box = control.parentElement!.parentElement!
        box.style.cssText =
          "border:2px solid blue;overflow:auto;height:80px;display:block;padding:0"
        const spacer = document.createElement("div")
        spacer.style.height = "300px"
        box.append(spacer)
      })
      await button.focus()
      const hint = button.locator("xpath=following-sibling::span/span")
      await hint.waitFor()
      await button.evaluate((control) => {
        const box = control.parentElement!.parentElement!
        const top = box.getBoundingClientRect().top
        box.scrollTop += control.getBoundingClientRect().bottom - top - 1
        const bottom = control.getBoundingClientRect().bottom
        if (bottom <= top || bottom >= top + box.clientTop) {
          throw new Error("button did not stop behind the border")
        }
      })
      await twoFrames(page)
      await button.and(page.locator(":focus")).waitFor()
      if (await hint.isVisible()) throw new Error("key visible behind scroll border")
    }),
    spec("it flips below when the upper label fills the trailing edge", async (page) => {
      const { first, second, hintOf, tabToFirst } = await hintedModal(page)
      await first.evaluate((button) => button.style.textAlign = "end")
      await tabToFirst()
      await page.keyboard.press("Tab")
      await second.and(page.locator(":focus-visible")).waitFor()
      await hintOf(second).waitFor()
      const button = (await second.boundingBox())!
      const hint = (await hintOf(second).boundingBox())!
      const gap = hint.y - button.y - button.height
      if (Math.abs(gap - 8) > 1) throw new Error(`gap below was ${gap}px, wanted 8`)
    }),
    spec("it never takes the click of the button stacked above", async (page) => {
      const { first, second, last, hintOf } = await hintedModal(page)
      await first.evaluate((button) => button.style.textAlign = "center")
      await second.hover()
      await hintOf(second).waitFor()
      const above = (await first.boundingBox())!
      const bubble = (await hintOf(second).boundingBox())!
      await expectLabelClear(first, bubble)
      await expectNotCovered(first)
      await expectNotCovered(second)
      const x = bubble.x + bubble.width / 2
      const y = bubble.y + bubble.height / 2
      if (y <= above.y || y >= above.y + above.height) {
        throw new Error(`the hint at ${y} does not lie over the button above`)
      }
      await page.mouse.move(x, y)
      await hintOf(second).waitFor({ state: "hidden", timeout: 2000 })
      await page.mouse.down()
      await page.mouse.up()
      await last.filter({ hasNotText: "No answer yet." }).waitFor({ timeout: 2000 })
    }),
    ...([["Tab", 390, "hotkey-send"], ["Shift+Tab", 1440, "shown-key-sequence"]] as const).map(
      ([key, width, name]) =>
        spec(
          `${key} to a button off a smooth-scrolling page shows it, ${width}px`,
          async (page) => {
            await page.setViewportSize({ width, height: 844 })
            const selector = `#demo-Button [data-e2e="${name}"]`
            const button = page.locator(selector)
            await requireCentreInView(page, `document.querySelector('${selector}')`)
            await button.focus()
            await page.keyboard.press(key === "Tab" ? "Shift+Tab" : "Tab")
            await throughScroll(page, () =>
              button.evaluate((button, below) => {
                const { top, bottom } = button.getBoundingClientRect()
                scrollBy({ top: below ? top - innerHeight - 9 : bottom + 9, behavior: "instant" })
              }, key === "Tab"))
            const start = await button.evaluate((button) => {
              const { top, bottom } = button.getBoundingClientRect()
              const smooth = getComputedStyle(document.documentElement).scrollBehavior
              return `${smooth}, ${bottom < 0 || top > innerHeight ? "out of view" : "in view"}`
            })
            if (start !== "smooth, out of view") throw new Error(`the button starts ${start}`)
            const hintRests = await watchHint(page, button)
            // The browser still tells the test when scrolling ends, but the component never hears it.
            const end = await page.evaluateHandle(() => ({
              done: new Promise<void>((resolve) => {
                globalThis.addEventListener("scrollend", (event) => {
                  event.stopPropagation()
                  resolve()
                }, { capture: true, once: true })
              }),
            }))
            await page.keyboard.press(key)
            await end.evaluate(({ done }) => done)
            await button.and(page.locator(":focus-visible")).waitFor()
            await hintRests("beside")
          },
        ),
    ),
    spec("Tab to a button out of view in a smooth-scrolling container shows it", async (page) => {
      const { body, first, second, tabToFirst } = await hintedModal(page, 360)
      await tabToFirst()
      await throughScroll(page, () => body.evaluate((body) => body.scrollTop = 0), body)
      const [box, start] = [(await body.boundingBox())!, (await second.boundingBox())!]
      if (start.y < box.y + box.height) throw new Error("the second choice starts in view")
      await body.evaluate((body) => body.style.scrollBehavior = "smooth")
      const hintRests = await watchHint(page, second)
      await throughScroll(page, () => page.keyboard.press("Tab"), body)
      await second.and(page.locator(":focus-visible")).waitFor()
      await hintRests("beside")
      await (await watchHint(page, first))("hidden")
    }),
    spec("a scroll elsewhere on the page leaves it shown", async (page) => {
      const button = page.locator('#demo-Button [data-e2e="shown-key-save"]')
      await page.evaluate(() => {
        const log = document.createElement("div")
        log.dataset.e2e = "live-log"
        log.style.cssText = "position: fixed; inset: 0 auto auto 0; height: 40px; overflow: auto"
        log.innerHTML = `<div style="height: 400px">Log</div>`
        document.body.append(log)
      })
      await button.hover()
      await (await watchHint(page, button))("beside")
      const hintRests = await watchHint(page, button)
      const log = page.locator('[data-e2e="live-log"]')
      await throughScroll(page, () => log.evaluate((log) => log.scrollTop = 99), log)
      const states = await hintRests("beside")
      if (states !== "beside") throw new Error(`the hint was ${states}, wanted beside throughout`)
    }),
    spec("a scrolled container brings it back at the button's new place", async (page) => {
      const { body, first } = await hintedModal(page, 500)
      await first.hover()
      const hintRests = await watchHint(page, first)
      await hintRests("beside")
      const before = (await first.boundingBox())!.y
      await throughScroll(
        page,
        () => body.evaluate((body) => body.scrollBy({ top: 12, behavior: "smooth" })),
        body,
      )
      const moved = before - (await first.boundingBox())!.y
      if (moved !== 12) throw new Error(`the button moved ${moved}px, not 12`)
      await hintRests("beside")
      await page.mouse.move(0, 0)
      await hintRests("hidden")
      await throughScroll(page, () => body.evaluate((body) => body.scrollTop = 0), body)
      await first.hover()
      await hintRests("beside")
    }),
    spec("a button scrolled out of view shows it only once back in view", async (page) => {
      const { body, first, tabToFirst } = await hintedModal(page, 360)
      await tabToFirst()
      const hintRests = await watchHint(page, first)
      await hintRests("beside")
      const top = await body.evaluate((body) => body.scrollTop)
      await throughScroll(page, () =>
        first.evaluate((button) => {
          const body = button.closest(".overflow-y-auto")!
          body.scrollTop += button.getBoundingClientRect().top - body.getBoundingClientRect().bottom
        }), body)
      await hintRests("hidden")
      await throughScroll(page, () => body.evaluate((body, top) => body.scrollTop = top, top), body)
      await hintRests("beside")
    }),
    spec("with a coarse pointer, one Escape closes the Modal", async (page) => {
      const session = await page.context().newCDPSession(page)
      await session.send("Emulation.setTouchEmulationEnabled", { enabled: true })
      const { dialog, tabToFirst } = await hintedModal(page)
      await tabToFirst()
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
    }),
  ]
}

/**
 * Runs `enable` and waits until `document` has the `keydown` listener it turns on: the hook adds it
 * in a layout effect of the render that follows.
 */
async function turnKeyOn(page: Page, enable: () => Promise<void>): Promise<void> {
  const listener = await page.evaluateHandle(() => {
    const state = { added: false }
    const original = document.addEventListener
    document.addEventListener = function (this: Document, ...args: Parameters<typeof original>) {
      original.apply(this, args)
      if (args[0] !== "keydown") return
      document.addEventListener = original
      state.added = true
    }
    return state
  })
  await enable()
  await page.waitForFunction((state) => state.added, listener)
  await listener.dispose()
}

/** A `Button` drops `aria-keyshortcuts` while its hotkey does nothing: disabled, then busy. */
function unavailableSpecs(): Spec[] {
  return [
    {
      name:
        "Button: a disabled button announces no shortcut and N does nothing until it is enabled",
      pageId: "ui",
      run: async (page) => {
        const selector = '#demo-Button [data-e2e="hotkey-button"]'
        const noteSelector = '#demo-Button [data-e2e="hotkey-count"]'
        const announced = page.locator(`${selector}[aria-keyshortcuts="N"]`)
        const note = page.locator(noteSelector)
        const toggle = page.locator('#demo-Button [data-e2e="hotkey-disable"]')
        await announced.scrollIntoViewIfNeeded()
        await toggle.check()
        await page.locator(`${selector}:disabled:not([aria-keyshortcuts])`).waitFor()
        await axeCleanIn(page, [selector, noteSelector])
        const before = await note.innerText()
        await page.keyboard.press("n")
        await hold(200)
        const after = await note.innerText()
        if (after !== before) throw new Error(`N on a disabled button: "${before}" → "${after}"`)
        await turnKeyOn(page, () => toggle.uncheck())
        await announced.waitFor()
        await page.keyboard.press("n")
        await note.filter({ hasText: /^1 note,/ }).waitFor()
        return "N is announced and counts only while the button is enabled"
      },
    },
    {
      name: "Button: a busy button announces no shortcut and Shift+B does nothing until it is idle",
      pageId: "ui",
      run: async (page) => {
        const selector = '#demo-Button [data-e2e="busy-confirm"]'
        const finish = '#demo-Button [data-e2e="busy-finish"]'
        const announced = page.locator(`${selector}[aria-keyshortcuts="Shift+B"]`)
        const demo = page.locator("#demo-Button")
        const once = demo.getByText("confirmed 1 time", { exact: true })
        await announced.click()
        await once.waitFor()
        await page.locator(`${selector}[aria-busy="true"]:not([aria-keyshortcuts])`).waitFor()
        await axeCleanIn(page, [selector, finish])
        await page.keyboard.press("Shift+B")
        await hold(200)
        if (!await once.isVisible()) throw new Error("Shift+B on a busy button counted again")
        await turnKeyOn(page, () => page.locator(finish).click())
        await announced.waitFor()
        await page.keyboard.press("Shift+B")
        await demo.getByText("confirmed 2 times", { exact: true }).waitFor()
        return "Shift+B is announced and counts only while the button is idle"
      },
    },
  ]
}

const PRIMARY_SM = '#demo-Button button[title="primary sm"]'

/**
 * Wait for the dark guide, disable transitions on the primary `sm` button so only end colours are
 * measured, and park the pointer off it.
 */
async function preparePrimaryButton(page: Page) {
  await page.locator("html.dark").waitFor({ state: "attached" })
  // Measure the end colours, never an intermediate frame of a theme or hover transition.
  await page.addStyleTag({ content: `${PRIMARY_SM} { transition: none !important; }` })
  await page.mouse.move(0, 0)
  return page.locator(PRIMARY_SM)
}

/**
 * Read the primary `sm` button's fill, label, `:hover` match, and surrounding theme tokens, then
 * assert its label stands at least 4.5:1 off the fill.
 */
async function measurePrimaryButton(page: Page, state: string, hovered: boolean) {
  const drawn = await page.locator(PRIMARY_SM).evaluate((element) => {
    const probe = document.createElement("span")
    element.after(probe)
    const token = (name: string) => {
      probe.style.backgroundColor = `var(--color-${name})`
      return getComputedStyle(probe).backgroundColor
    }
    const canvas = token("canvas")
    const surface = token("surface")
    const accent = token("accent-900")
    probe.remove()
    const style = getComputedStyle(element)
    return {
      canvas,
      surface,
      accent,
      fill: style.backgroundColor,
      label: style.color,
      hovered: element.matches(":hover"),
    }
  })
  if (drawn.hovered !== hovered) throw new Error(`${state}: :hover was ${drawn.hovered}`)
  const [fill, label, canvas, surface] = await paintedRgb(page, [
    [drawn.fill],
    [drawn.fill, drawn.label],
    [drawn.canvas],
    [drawn.surface],
  ])
  const ratio = contrast(label, fill)
  if (ratio < 4.5) {
    throw new Error(`${state}: label ${ratio}:1 on ${drawn.fill}, wanted 4.5:1`)
  }
  return { ...drawn, onCanvas: contrast(fill, canvas), onSurface: contrast(fill, surface) }
}

/**
 * Specs proving the primary `sm` button keeps 3:1 fill contrast in dark rest, changes fill on dark
 * hover, and returns to accent 900 in light. Split into one `axeCleanIn` scan per spec so each
 * stays within the 120 s spec deadline under CI load (#2383).
 */
function primaryHoverContrastSpecs(): Spec[] {
  return [
    {
      name: "Button primary contrast: dark rest stands 3:1 off canvas and surface",
      pageId: "ui",
      colorScheme: "dark",
      run: async (page) => {
        await preparePrimaryButton(page)
        const rest = await measurePrimaryButton(page, "dark", false)
        if (rest.onCanvas < 3 || rest.onSurface < 3) {
          throw new Error(
            `dark: ${rest.onCanvas}:1 on canvas, ${rest.onSurface}:1 on surface, wanted 3:1`,
          )
        }
        await axeCleanIn(page, PRIMARY_SM)
        return `dark ${rest.fill}`
      },
    },
    {
      name: "Button primary contrast: dark hover changes fill",
      pageId: "ui",
      colorScheme: "dark",
      run: async (page) => {
        const button = await preparePrimaryButton(page)
        const rest = await measurePrimaryButton(page, "dark", false)
        await button.hover()
        const hover = await measurePrimaryButton(page, "dark hover", true)
        if (hover.fill === rest.fill) {
          throw new Error(`dark hover kept the resting fill ${rest.fill}`)
        }
        await axeCleanIn(page, PRIMARY_SM)
        return `dark ${rest.fill}, hover ${hover.fill}`
      },
    },
    {
      name: "Button primary contrast: returns to accent 900 in light",
      pageId: "ui",
      colorScheme: "dark",
      run: async (page) => {
        await preparePrimaryButton(page)
        await page.emulateMedia({ colorScheme: "light" })
        await page.locator("html:not(.dark)").waitFor({ state: "attached" })
        const light = await measurePrimaryButton(page, "light", false)
        if (light.fill !== light.accent) {
          throw new Error(`light: fill ${light.fill}, wanted accent 900 ${light.accent}`)
        }
        await axeCleanIn(page, PRIMARY_SM)
        return `light ${light.fill}`
      },
    },
  ]
}

export const specs: readonly Spec[] = [
  ...hotkeyLayoutSpecs(),
  ...shortcutSpecs(),
  ...passiveHintSpecs(),
  ...unavailableSpecs(),
  ...edgeSpecs(),
  ...pressedSpecs(),
  ...primaryFillSpecs(),
  ...primaryHoverContrastSpecs(),
  ...heightSpecs(),
]
