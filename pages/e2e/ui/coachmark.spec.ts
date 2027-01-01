import type { Locator, Page } from "playwright-core"
import { hold } from "../../checks/harness.ts"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"
import { startedTour } from "./shared.ts"

/** Where a coachmark spec pins the demo's target: CSS insets from the viewport's edges. */
interface CoachmarkCorner {
  name: string
  style: string
}

/** The least room, in pixels, a coachmark keeps from every edge of the viewport. */
const COACHMARK_MARGIN = 8

/** The `Coachmark` card's parts, in a window of the given size. */
async function coachmarkCard(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height })
  const card = page.locator("#demo-Coachmark")
  const target = card.locator(`[data-e2e="coachmark-target"]`)
  const surface = card.locator("[data-coachmark-mode]")
  await card.scrollIntoViewIfNeeded()
  return {
    target,
    surface,
    toggle: card.locator(`[data-e2e="coachmark-toggle"]`),
    close: surface.getByRole("button", { name: "Close", exact: true }),
    /** Pins the target to the viewport with these insets. */
    pin: (style: string) =>
      target.evaluate(
        (element, insets) => element.setAttribute("style", `position: fixed; ${insets}`),
        style,
      ),
    /** Opens the coachmark on one side and waits until it is placed beside the target. */
    open: async (side: string) => {
      await card.locator(`[data-e2e="coachmark-placement"]`).selectOption(side)
      // Dispatched, not clicked: a pinned target may cover the button.
      await card.locator(`[data-e2e="coachmark-toggle"]`).dispatchEvent("click")
      await surface.and(page.locator(`:popover-open:not([data-coachmark-mode="sheet"])`)).waitFor()
    },
    /** Waits until the coachmark is closed. */
    closed: () => surface.and(page.locator(":popover-open")).waitFor({ state: "detached" }),
  }
}

/** Two boxes as text, for a failure message. */
async function describeBoxes(surface: Locator, target: Locator): Promise<string> {
  const text = (box: { x: number; y: number; width: number; height: number } | null) =>
    box === null ? "no box" : `x ${Math.round(box.x)} to ${Math.round(box.x + box.width)}, ` +
      `y ${Math.round(box.y)} to ${Math.round(box.y + box.height)}`
  return `coachmark ${text(await surface.boundingBox())}, target ${
    text(await target.boundingBox())
  }`
}

/**
 * A `Coachmark` beside a target pinned near an edge of the viewport, on each side in turn: the
 * whole surface is inside the viewport with a margin, it does not cover its target, and a real
 * click on × closes it. In every case here the asked side or the opposite one has room.
 *
 * @param width The viewport's width.
 * @param height The viewport's height.
 * @param corners Where the target is pinned, one case per corner and side.
 */
function coachmarkInViewportSpec(
  width: number,
  height: number,
  corners: readonly CoachmarkCorner[],
): Spec {
  return {
    name: `Coachmark: in a ${width}x${height} window, beside a target near the ` +
      `${corners.map((corner) => corner.name).join(", ")}, on every side, the whole coachmark ` +
      `is inside the window and off its target, and × can be clicked`,
    pageId: "ui",
    run: async (page) => {
      const { target, surface, close, pin, open, closed } = await coachmarkCard(page, width, height)
      const wrong: string[] = []
      const seen: string[] = []
      for (const corner of corners) {
        for (const side of ["right", "bottom", "left", "top"]) {
          const at = `${corner.name}, ${side}`
          await pin(corner.style)
          await open(side)
          // A trial click waits until the button has stopped moving and can take a click.
          const reachable = await close.click({ trial: true, timeout: 3000 }).then(
            () => true,
            () => false,
          )
          const box = await surface.boundingBox()
          const on = await target.boundingBox()
          if (box === null || on === null) throw new Error(`${at}: a box is missing`)
          const inside = box.x >= COACHMARK_MARGIN && box.y >= COACHMARK_MARGIN &&
            box.x + box.width <= width - COACHMARK_MARGIN &&
            box.y + box.height <= height - COACHMARK_MARGIN
          const covers = box.x < on.x + on.width && box.x + box.width > on.x &&
            box.y < on.y + on.height && box.y + box.height > on.y
          const where = `x ${Math.round(box.x)} to ${Math.round(box.x + box.width)}, ` +
            `y ${Math.round(box.y)} to ${Math.round(box.y + box.height)}`
          seen.push(`${at}: ${where}`)
          if (!inside) wrong.push(`${at}: outside the window, ${where}`)
          if (covers) wrong.push(`${at}: over its target, ${where}`)
          if (!reachable) wrong.push(`${at}: × cannot be clicked`)
          if (reachable) await close.click()
          else await page.keyboard.press("Escape")
          await closed()
        }
      }
      if (wrong.length > 0) throw new Error(wrong.join("; "))
      return seen.join("; ")
    },
  }
}

/** What {@link coachmarkSpecs}' scroll trace counts, one sample per drawn frame. */
interface ScrollTrace {
  /** Frames with the coachmark below its target, above it, and drawn as a sheet. */
  below: number
  above: number
  sheet: number
  /** Frames with the coachmark outside the window, or over its target while a side had room. */
  wrong: string[]
}

/** `Coachmark` and `Tour`: where the step is drawn while the page, its target or its text change. */
function coachmarkSpecs(): Spec[] {
  return [
    ...(["light", "dark"] as const).map((palette): Spec => ({
      name:
        `Coachmark (${palette}): start and end follow the target's inherited direction while open`,
      pageId: "ui",
      colorScheme: palette,
      run: async (page) => {
        const { target, surface, pin, open, close, closed } = await coachmarkCard(page, 1440, 900)
        await pin("top: 400px; left: 50%; transform: translateX(-50%)")
        for (const side of ["start", "end"]) {
          await open(side)
          for (const dir of ["ltr", "rtl"]) {
            await target.evaluate((node, dir) => node.parentElement!.dir = dir, dir)
            await page.waitForFunction(({ right, gap }) => {
              const card = document.querySelector("#demo-Coachmark")!
              const box = card.querySelector("[data-coachmark-mode]")!.getBoundingClientRect()
              const on = card.querySelector('[data-e2e="coachmark-target"]')!
                .getBoundingClientRect()
              return Math.abs((right ? box.left - on.right : on.left - box.right) - gap) <= 1
            }, { right: dir === "ltr" ? side === "end" : side === "start", gap: COACHMARK_MARGIN })
              .catch(async () => {
                throw new Error(`${side} in ${dir}: ${await describeBoxes(surface, target)}`)
              })
          }
          if (side === "start") {
            await close.press("Enter")
            await closed()
          }
        }
        return await axeCleanIn(page, ["#demo-Coachmark [data-coachmark-mode]"])
      },
    })),
    coachmarkInViewportSpec(1280, 900, [
      { name: "top left", style: "top: 12px; left: 12px" },
      { name: "top right", style: "top: 12px; right: 12px" },
      { name: "bottom left", style: "bottom: 12px; left: 12px" },
      { name: "bottom right", style: "bottom: 12px; right: 12px" },
    ]),
    coachmarkInViewportSpec(700, 900, [{ name: "right edge", style: "top: 120px; right: 12px" }]),
    {
      name: "Coachmark: while the page scrolls its target out through the top edge, back and out " +
        "through the bottom edge, no frame shows the coachmark outside the window, off the centre " +
        "of its target, or over its target while a side has room",
      pageId: "ui",
      run: async (page) => {
        const { target, open } = await coachmarkCard(page, 1280, 900)
        await target.evaluate((element) =>
          element.scrollIntoView({ block: "center", behavior: "instant" })
        )
        await open("bottom")
        const trace = await page.evaluate((margin) =>
          new Promise<ScrollTrace>((resolve) => {
            const card = document.querySelector("#demo-Coachmark")!
            const surface = card.querySelector<HTMLElement>("[data-coachmark-mode]")!
            const target = card.querySelector(`[data-e2e="coachmark-target"]`)!
            // 30 px a frame: 900 px down, 1800 px up, 900 px down again.
            const steps = [...Array(30).fill(30), ...Array(60).fill(-30), ...Array(30).fill(30)]
            const trace: ScrollTrace = { below: 0, above: 0, sheet: 0, wrong: [] }
            let frame = 0
            const tick = () => {
              // A task after the frame's own callbacks: what this frame draws.
              setTimeout(() => {
                const box = surface.getBoundingClientRect()
                const on = target.getBoundingClientRect()
                const bottom = innerHeight - margin
                if (surface.dataset.coachmarkMode === "sheet") trace.sheet++
                else {
                  if (box.top >= on.bottom) trace.below++
                  if (box.bottom <= on.top) trace.above++
                  const outside = box.top < margin || box.bottom > bottom || box.left < margin ||
                    box.right > document.documentElement.clientWidth - margin
                  const room = on.top - margin - box.height >= margin ||
                    on.bottom + margin + box.height <= bottom
                  const covers = box.top < on.bottom && box.bottom > on.top
                  // The target is in the middle of the window, so nothing shifts the coachmark.
                  const aside = Math.abs(box.left + box.right - on.left - on.right) > 2
                  if (outside || aside || (covers && room)) {
                    const what = outside
                      ? "outside the window"
                      : aside
                      ? "off the centre of its target"
                      : "over its target"
                    trace.wrong.push(
                      `frame ${frame}: ${what}, coachmark x ${Math.round(box.left)} to ` +
                        `${Math.round(box.right)}, y ${Math.round(box.top)} to ` +
                        `${Math.round(box.bottom)}, target x ${Math.round(on.left)} to ` +
                        `${Math.round(on.right)}, y ${Math.round(on.top)} to ${
                          Math.round(on.bottom)
                        }`,
                    )
                  }
                }
                if (frame === steps.length) return resolve(trace)
                // Between frames, as a wheel does: the next frame is drawn after this scroll.
                scrollBy({ top: steps[frame++], behavior: "instant" })
                requestAnimationFrame(tick)
              }, 0)
            }
            requestAnimationFrame(tick)
          }), COACHMARK_MARGIN)
        await page.keyboard.press("Escape")
        const counts = `${trace.below} frames below the target, ${trace.above} above it, ` +
          `${trace.sheet} as a sheet`
        if (trace.wrong.length > 0) {
          throw new Error(`${trace.wrong.length} frames: ${trace.wrong.slice(0, 6).join("; ")}`)
        }
        if (trace.below === 0 || trace.above === 0 || trace.sheet === 0) {
          throw new Error(`the scroll did not show every case: ${counts}`)
        }
        return counts
      },
    },
    {
      name: "Coachmark: a target that moves from a corner to the middle of the window, with no " +
        "scroll and no resize, takes the coachmark with it",
      pageId: "ui",
      run: async (page) => {
        const { target, surface, pin, open } = await coachmarkCard(page, 1280, 900)
        await pin("top: 12px; left: 12px")
        await open("bottom")
        await pin("top: 400px; left: 600px")
        await page.waitForFunction((gap) => {
          const card = document.querySelector("#demo-Coachmark")!
          const box = card.querySelector("[data-coachmark-mode]")!.getBoundingClientRect()
          const on = card.querySelector(`[data-e2e="coachmark-target"]`)!.getBoundingClientRect()
          return on.top === 400 && Math.abs(box.top - on.bottom - gap) <= 1 &&
            Math.abs(box.left + box.width / 2 - on.left - on.width / 2) <= 1
        }, COACHMARK_MARGIN).catch(async () => {
          throw new Error(`not below its target: ${await describeBoxes(surface, target)}`)
        })
        return describeBoxes(surface, target)
      },
    },
    {
      name: "Coachmark: a coachmark that grows by 200 px beside a target in the bottom left " +
        "corner stays inside the window",
      pageId: "ui",
      run: async (page) => {
        const { target, surface, pin, open } = await coachmarkCard(page, 1280, 900)
        await pin("bottom: 12px; left: 12px")
        await open("right")
        const before = await surface.boundingBox()
        if (before === null) throw new Error("the coachmark has no box")
        await surface.locator(`[id$="-body"]`).evaluate((body) => {
          body.style.paddingBottom = "200px"
        })
        await page.waitForFunction(({ height, margin }) => {
          const box = document.querySelector("#demo-Coachmark [data-coachmark-mode]")!
            .getBoundingClientRect()
          return box.height >= height + 200 && box.top >= margin &&
            box.bottom <= innerHeight - margin
        }, { height: before.height, margin: COACHMARK_MARGIN }).catch(async () => {
          throw new Error(
            `${Math.round(before.height)} px tall before; after 200 px more: ` +
              await describeBoxes(surface, target),
          )
        })
        return describeBoxes(surface, target)
      },
    },
    ...[390, 360].map((width): Spec => ({
      name: `Coachmark: at ${width} px × is at least 44 by 44 px, level with a one-line title, ` +
        "in a header no taller than on a desktop, and its focus ring stays inside the surface",
      pageId: "ui",
      run: async (page) => {
        const { surface, toggle, close } = await coachmarkCard(page, width, 800)
        await toggle.press("Enter")
        await surface.and(page.locator(":popover-open")).waitFor()
        const seen = await close.evaluate((button) => {
          const header = button.parentElement!
          const surface = button.closest("[data-coachmark-mode]")!.getBoundingClientRect()
          const title = header.querySelector("h2")!.getBoundingClientRect()
          const box = button.getBoundingClientRect()
          return {
            width: box.width,
            height: box.height,
            headerHeight: header.getBoundingClientRect().height,
            offTitle: Math.abs((box.top + box.bottom - title.top - title.bottom) / 2),
            room: Math.min(box.top - surface.top, surface.right - box.right),
          }
        })
        const facts = JSON.stringify(seen)
        if (seen.width < 44 || seen.height < 44) throw new Error(`× is under 44 px: ${facts}`)
        // On a desktop the header is 32 px and × sits 4 px below the title's middle.
        if (seen.headerHeight > 32 || seen.offTitle > 4) {
          throw new Error(`× is off its title or makes the header taller: ${facts}`)
        }
        // The ring and its gap take 4 px around the button.
        if (seen.room < 4) throw new Error(`× has no room for its focus ring: ${facts}`)
        return facts
      },
    })),
    ...[390, 360].map((width): Spec => ({
      name: `Coachmark: at ${width} px with a wrapped title, × stays at least 44 by 44 px`,
      pageId: "ui",
      run: async (page) => {
        const { surface, toggle, close } = await coachmarkCard(page, width, 800)
        await toggle.press("Enter")
        await surface.and(page.locator(":popover-open")).waitFor()
        const seen = await close.evaluate((button) => {
          const heading = button.parentElement!.querySelector("h2")!
          heading.textContent =
            "A much longer coachmark heading that wraps onto multiple lines on a phone screen"
          const box = button.getBoundingClientRect()
          const lineHeight = parseFloat(getComputedStyle(heading).lineHeight) || 24
          return {
            width: box.width,
            height: box.height,
            titleHeight: heading.getBoundingClientRect().height,
            lineHeight,
          }
        })
        const facts = JSON.stringify(seen)
        if (seen.titleHeight <= seen.lineHeight * 1.5) {
          throw new Error(`title did not wrap onto multiple lines: ${facts}`)
        }
        if (seen.width < 44 || seen.height < 44) {
          throw new Error(`× was squeezed under 44 px: ${facts}`)
        }
        return facts
      },
    })),
    {
      name: "Coachmark: a ref target gets the hint on its right; × closes it and focus goes " +
        "back to its opener",
      pageId: "ui",
      run: async (page) => {
        const { target, surface, toggle, close, closed, pin } = await coachmarkCard(page, 1280, 800)
        // Pinned near the left edge, so the hint has room on its right whichever grid column the
        // card sits in (#1005). Enter reaches the toggle even if the pinned target covers it.
        await pin("top: 120px; left: 12px")
        await toggle.press("Enter")
        await surface.and(page.locator(`:popover-open:not([data-coachmark-mode="sheet"])`))
          .waitFor()
        await page.waitForFunction((gap) => {
          const card = document.querySelector("#demo-Coachmark")!
          const box = card.querySelector("[data-coachmark-mode]")!.getBoundingClientRect()
          const on = card.querySelector(`[data-e2e="coachmark-target"]`)!.getBoundingClientRect()
          return Math.abs(box.left - on.right - gap) <= 1
        }, COACHMARK_MARGIN).catch(async () => {
          throw new Error(`not on its right: ${await describeBoxes(surface, target)}`)
        })
        const where = await describeBoxes(surface, target)
        await close.press("Enter")
        await closed()
        await toggle.and(page.locator(":focus")).waitFor()
        return where
      },
    },
    ...[
      { where: "on a page control outside it", stays: true },
      { where: "on its target", stays: false },
      { where: "nowhere", stays: false },
    ].map(({ where, stays }): Spec => ({
      name: `Coachmark: closed by Escape with focus ${where}, focus ${
        stays ? "stays on that control" : "goes back to its opener"
      }`,
      pageId: "ui",
      run: async (page) => {
        const { surface, toggle, closed } = await coachmarkCard(page, 1280, 800)
        const side = page.locator(`#demo-Coachmark [data-e2e="coachmark-placement"]`)
        await toggle.press("Enter")
        await surface.and(page.locator(":popover-open")).waitFor()
        if (where.startsWith("on a page")) await side.focus()
        else if (where.startsWith("on its target")) {
          // The demo's target cannot take focus, and Go to now closes the coachmark, so the
          // spec makes it focusable itself, as a page whose target is a control would be.
          const target = page.locator(`#demo-Coachmark [data-e2e="coachmark-target"]`)
          await target.evaluate((element: HTMLElement) => {
            element.tabIndex = -1
            element.focus()
          })
          await target.and(page.locator(":focus")).waitFor()
        } else await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
        await page.keyboard.press("Escape")
        await closed()
        const focused = () =>
          page.evaluate(() =>
            document.activeElement?.getAttribute("data-e2e") ?? document.activeElement?.tagName
          )
        await (stays ? side : toggle).and(page.locator(":focus")).waitFor({ timeout: 3000 })
          .catch(async () => {
            throw new Error(`focus is on ${await focused()}`)
          })
        return `focus on ${await focused()}`
      },
    })),
    {
      name: "Coachmark: repeating Go to cannot activate a newly exposed button, but a moved " +
        "click, Enter and a later click can",
      pageId: "ui",
      run: async (page) => {
        const { target, surface, open, closed } = await coachmarkCard(page, 1280, 800)
        await open("bottom")
        const go = surface.getByRole("button", { name: /^Go to/ })
        const box = await go.boundingBox()
        if (!box) throw new Error("Go to has no box")
        const x = Math.floor(box.x + box.width / 2)
        const y = Math.floor(box.y + box.height / 2)
        await target.evaluate((element, { x, y }) => {
          element.addEventListener("click", () => {
            const action = document.createElement("button")
            action.textContent = "Exposed action"
            action.style.cssText = "position: fixed; z-index: 9999; width: 120px; height: 40px;" +
              `left: ${x - 40}px; top: ${y - 20}px`
            action.dataset.clicks = "0"
            action.onclick = () => action.dataset.clicks = String(Number(action.dataset.clicks) + 1)
            document.body.append(action)
          })
        }, { x, y })
        await page.clock.install()
        await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000))
        await page.mouse.click(x, y)
        await closed()
        const action = page.getByRole("button", { name: "Exposed action" })
        const expectClicks = async (count: number) => {
          const clicks = await action.getAttribute("data-clicks")
          if (clicks !== String(count)) throw new Error(`Expected ${count} clicks, got ${clicks}`)
        }
        for (const offset of [0, 3]) {
          await page.clock.runFor(150)
          await page.mouse.click(x + offset, y)
          await expectClicks(0)
          if (!await target.evaluate((node) => node === document.activeElement)) {
            throw new Error("Repeat moved focus off the target")
          }
        }
        await action.dispatchEvent("click", { detail: 0, clientX: x, clientY: y })
        await expectClicks(1)
        await page.mouse.click(x + 30, y)
        await expectClicks(2)
        await action.press("Enter")
        await expectClicks(3)
        await page.clock.runFor(250)
        await page.mouse.click(x, y)
        await expectClicks(4)
        return "Only the rapid pointer repeats were blocked"
      },
    },
    {
      name: "Coachmark: Go to on a target that cannot take focus clicks it once, asks to close " +
        "with goto, keeps focus on it instead of the opener, and takes its tabindex away after",
      pageId: "ui",
      run: async (page) => {
        const { target, surface, toggle, closed } = await coachmarkCard(page, 1280, 800)
        await target.evaluate((element) => {
          element.addEventListener("click", () => {
            element.dataset.clicks = `${Number(element.dataset.clicks ?? 0) + 1}`
          })
        })
        await toggle.press("Enter")
        await surface.and(page.locator(":popover-open")).waitFor()
        await surface.getByRole("button", { name: /^Go to/ }).press("Enter")
        await closed()
        const read = () =>
          target.evaluate((element) => ({
            clicks: element.dataset.clicks ?? "0",
            focused: document.activeElement === element,
            active: document.activeElement?.getAttribute("data-e2e") ??
              document.activeElement?.tagName,
            tabIndex: element.getAttribute("tabindex"),
          }))
        const said = page.locator(`#demo-Coachmark [data-e2e="coachmark-closed"]`)
        await said.getByText("onClose last said: goto.").waitFor({ timeout: 3000 }).catch(
          async () => {
            throw new Error(`the demo says "${await said.textContent()}"`)
          },
        )
        const wentTo = await read()
        if (wentTo.clicks !== "1" || !wentTo.focused) throw new Error(JSON.stringify(wentTo))
        await target.blur()
        const after = await read()
        if (after.tabIndex !== null) throw new Error(`after blur: ${JSON.stringify(after)}`)
        return `${JSON.stringify(wentTo)}; after blur ${JSON.stringify(after)}`
      },
    },
    {
      name: "Tour: Go to on a step whose target is a button clicks it once, so its dialog opens, " +
        "and the tour asks to close with goto",
      pageId: "ui",
      run: async (page) => {
        const { step, newProject, next } = await startedTour(page)
        await newProject.evaluate((element) => {
          element.addEventListener("click", () => {
            element.dataset.clicks = `${Number(element.dataset.clicks ?? 0) + 1}`
          })
        })
        await next.click()
        await step.getByRole("heading", { name: "Start a project" }).waitFor()
        await step.getByRole("button", { name: "Go to New project", exact: true }).click()
        await page.locator(`[data-e2e="tour-modal"]`).and(page.locator(":modal")).waitFor()
        await step.and(page.locator(":popover-open")).waitFor({ state: "detached" })
        const clicks = await newProject.getAttribute("data-clicks")
        const said = await page.locator(`[data-e2e="tour-closed"]`).textContent()
        if (clicks !== "1" || !said?.includes("said: goto.")) {
          throw new Error(`clicks ${clicks}, the demo says "${said}"`)
        }
        await page.keyboard.press("Escape")
        return `clicks ${clicks}, the demo says "${said}"`
      },
    },
    {
      name: "Tour: Start opens the first step below its target, centred on it, with focus on " +
        "its heading",
      pageId: "ui",
      run: async (page) => {
        const { step, search, skip } = await startedTour(page)
        await step.and(page.locator(`:popover-open[data-coachmark-mode="measured"]`))
          .getByRole("heading", { name: "Search everything" }).and(page.locator(":focus"))
          .waitFor()
        await step.getByText("Step 1 of 4", { exact: true }).waitFor()
        await page.waitForFunction((gap) => {
          const card = document.querySelector("#demo-Tour")!
          const box = card.querySelector("[data-coachmark-mode]")!.getBoundingClientRect()
          const on = card.querySelector(`[data-e2e="tour-search"]`)!.getBoundingClientRect()
          return Math.abs(box.top - on.bottom - gap) <= 1 &&
            Math.abs(box.left + box.width / 2 - on.left - on.width / 2) <= 1
        }, COACHMARK_MARGIN).catch(async () => {
          throw new Error(`not below its target: ${await describeBoxes(step, search)}`)
        })
        const where = await describeBoxes(step, search)
        await skip.click()
        return where
      },
    },
    {
      name: "Tour: Start scrolls an offscreen first target into view and opens the step beside it",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 900 })
        const card = page.locator("#demo-Tour")
        const start = card.locator(`[data-e2e="tour-start"]`)
        const search = card.locator(`[data-e2e="tour-search"]`)
        const step = card.locator("[data-coachmark-mode]")
        // Start sits flush with the bottom edge, which leaves Search, in the row below, outside.
        await start.evaluate((element) => {
          element.focus({ preventScroll: true })
          element.scrollIntoView({ block: "end", behavior: "instant" })
        })
        const from = await start.boundingBox()
        const before = await search.boundingBox()
        // 901: the scroll position is rounded, so Start can end a fraction of a pixel past 900.
        if (!from || !before || from.y < 0 || from.y + from.height > 901 || before.y < 900) {
          throw new Error(
            `Search is not offscreen under a visible Start: ${JSON.stringify({ from, before })}`,
          )
        }
        // Not `start.press`, which may scroll on its own.
        await page.keyboard.press("Enter")
        await step.and(page.locator(":popover-open"))
          .getByRole("heading", { name: "Search everything" }).waitFor()
        const after = await search.boundingBox()
        if (!after || after.y < 0 || after.y + after.height > 900) {
          throw new Error(`Search is not in view after Start: ${JSON.stringify({ before, after })}`)
        }
        await step.and(page.locator(`[data-coachmark-mode="measured"]`)).waitFor()
        await step.getByRole("button", { name: "Skip tour", exact: true }).click()
        return `Search before ${JSON.stringify(before)}, after ${JSON.stringify(after)}`
      },
    },
    {
      name: "Tour: the step's target gets an outline and the step's text as a description " +
        "after the app's own, and keeps the app's anchor-name as it is",
      pageId: "ui",
      run: async (page) => {
        const { step, search, skip } = await startedTour(page)
        const bodyId = await step.locator(`[id$="-body"]`).getAttribute("id")
        const read = await search.evaluate((element) => ({
          describedBy: element.getAttribute("aria-describedby"),
          anchorName: element.style.getPropertyValue("anchor-name"),
          outline: `${getComputedStyle(element).outlineStyle} ${
            getComputedStyle(element).outlineWidth
          }`,
        }))
        const found = JSON.stringify(read)
        if (
          bodyId === null || read.describedBy !== `tour-search-hint ${bodyId}` ||
          read.anchorName !== "--demo-search" || read.outline !== "solid 2px"
        ) throw new Error(`${found}, the step's text is #${bodyId}`)
        await skip.click()
        return found
      },
    },
    {
      name: "Tour: on a scrolled page, Next from the first step draws the second step inside " +
        "the window, beside its target, and its Next takes a mouse click",
      pageId: "ui",
      run: async (page) => {
        const { step, newProject, next, skip } = await startedTour(page)
        const scrolled = await page.evaluate(() => Math.round(scrollY))
        if (scrolled < 900) throw new Error(`the page is scrolled by only ${scrolled} px`)
        await next.click()
        await step.getByRole("heading", { name: "Start a project" }).waitFor()
        const reachable = await next.click({ trial: true, timeout: 3000 }).then(
          () => true,
          () => false,
        )
        const where = `${await describeBoxes(step, newProject)}, page scrolled ${scrolled} px`
        const box = await step.boundingBox()
        const on = await newProject.boundingBox()
        if (box === null || on === null) throw new Error("a box is missing")
        const inside = box.x >= COACHMARK_MARGIN && box.y >= COACHMARK_MARGIN &&
          box.x + box.width <= 1280 - COACHMARK_MARGIN &&
          box.y + box.height <= 900 - COACHMARK_MARGIN
        const beside = box.x >= on.x + on.width || box.x + box.width <= on.x
        if (!inside || !beside || !reachable) {
          throw new Error(
            `inside the window ${inside}, beside its target ${beside}, Next can be clicked ` +
              `${reachable}: ${where}`,
          )
        }
        await next.click()
        await step.getByRole("heading", { name: "A step with no target" }).waitFor()
        await skip.click()
        return where
      },
    },
    ...[390, 700].map((width): Spec => ({
      name: `Tour: in a ${width} px wide window, a step whose selector matches a hidden and a ` +
        "visible link in a nav outlines the visible one and describes it, and Go to follows " +
        "that link, closes the tour with goto and leaves focus on it",
      pageId: "ui",
      run: async (page) => {
        const { step, help, helpCompact, next } = await startedTour(page, width, 800)
        for (const title of ["Start a project", "A step with no target", "Ask for help"]) {
          await next.click()
          await step.getByRole("heading", { name: title }).waitFor()
        }
        // The first match in the page is the wide screen's button, which is not drawn here.
        await help.waitFor({ state: "hidden" })
        const bodyId = await step.locator(`[id$="-body"]`).getAttribute("id")
        const outlined = page.locator(`[style*="outline"][aria-describedby="${bodyId}"]`)
        await helpCompact.and(outlined).waitFor().catch(async () => {
          const found = await page.locator("#demo-Tour [data-tour]").evaluateAll((elements) =>
            elements.map((element) =>
              `${element.getAttribute("data-e2e")}: outline "${
                (element as HTMLElement).style.outline
              }", described by ${element.getAttribute("aria-describedby")}`
            ).join("; ")
          )
          throw new Error(`the visible Help button is not the step's target: ${found}`)
        })
        // Below 640 px every step is a sheet; above it this one must sit beside its target.
        const mode = await step.getAttribute("data-coachmark-mode")
        if (width >= 640) {
          await step.and(page.locator(`:not([data-coachmark-mode="sheet"])`)).waitFor()
        }
        const before = page.url()
        await step.getByRole("button", { name: "Go to Help", exact: true }).click()
        await page.waitForURL((url) => url.hash === "#tour-demo-help", { timeout: 3000 }).catch(
          () => {
            throw new Error(`the address stayed ${before}`)
          },
        )
        await step.and(page.locator(":popover-open")).waitFor({ state: "detached" })
        await helpCompact.and(page.locator(`nav a:focus`)).waitFor({ timeout: 3000 }).catch(
          async () => {
            throw new Error(
              `focus is on ${await page.evaluate(() =>
                document.activeElement?.getAttribute("data-e2e") ?? document.activeElement?.tagName
              )}`,
            )
          },
        )
        const said = await page.locator(`[data-e2e="tour-closed"]`).textContent()
        if (!said?.includes("said: goto.")) throw new Error(`the demo says "${said}"`)
        return `the step is drawn as ${mode}; ${new URL(page.url()).hash}; ${said}`
      },
    })),
    {
      name: "Tour: a step whose only shown match is under visibility: hidden outlines nothing, " +
        "offers no Go to and is a sheet",
      pageId: "ui",
      run: async (page) => {
        const { step, help, next, skip } = await startedTour(page)
        await help.evaluate((element) => element.style.visibility = "hidden")
        for (const title of ["Start a project", "A step with no target", "Ask for help"]) {
          await next.click()
          await step.getByRole("heading", { name: title }).waitFor()
        }
        await step.and(page.locator(`[data-coachmark-mode="sheet"]`)).waitFor()
        const read = await help.evaluate((element) => ({
          outline: element.style.outline,
          describedBy: element.getAttribute("aria-describedby"),
        }))
        const goTo = await step.getByRole("button", { name: /^Go to/ }).count()
        const found = `${JSON.stringify(read)}, Go to buttons ${goTo}`
        if (read.outline !== "" || read.describedBy !== null || goTo !== 0) throw new Error(found)
        await skip.click()
        return found
      },
    },
    ...(["light", "dark"] as const).map((palette): Spec => ({
      name: `Tour at 1440 px (${palette}): Go to has a clear bordered button style and axe passes`,
      pageId: "ui",
      colorScheme: palette,
      run: async (page) => {
        const { step, skip } = await startedTour(page, 1440, 900)
        const goTo = step.getByRole("button", { name: "Go to Search", exact: true })
        await goTo.waitFor()
        const box = await goTo.evaluate((node) => {
          const style = getComputedStyle(node)
          return {
            borderStyle: style.borderTopStyle,
            borderWidth: parseFloat(style.borderTopWidth) || 0,
            borderColor: style.borderTopColor,
          }
        })
        if (box.borderStyle === "none" || box.borderWidth < 1) {
          throw new Error(`Go to reads as borderless text: ${JSON.stringify(box)}`)
        }
        // Hide the page behind the opaque top-layer popover so axe's rect-stack check across
        // wrapped lines of the body does not collide with differing elements beneath it.
        const isolation = await page.addStyleTag({
          content: "body { visibility: hidden !important; } " +
            "#demo-Tour [data-coachmark-mode] { visibility: visible !important; }",
        })
        let axe: string
        try {
          axe = await axeCleanIn(page, ["#demo-Tour [data-coachmark-mode]"])
        } finally {
          await isolation.evaluate((el) => el.parentNode?.removeChild(el))
        }
        await skip.click()
        return `border ${box.borderWidth}px ${box.borderStyle} ${box.borderColor}; ${axe}`
      },
    })),
    {
      name: "Coachmark: Escape from an input method leaves the coachmark open (#2457)",
      pageId: "ui",
      run: async (page) => {
        const { surface, open, closed } = await coachmarkCard(page, 1440, 900)
        await open("bottom")
        await page.evaluate(() => {
          document.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "Escape",
              isComposing: true,
              bubbles: true,
              cancelable: true,
            }),
          )
          document.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "Escape",
              keyCode: 229,
              bubbles: true,
              cancelable: true,
            }),
          )
        })
        await hold(300)
        await surface.and(page.locator(":popover-open")).waitFor()
        await page.keyboard.press("Escape")
        await closed()
      },
    },
  ]
}

export const specs: readonly Spec[] = [
  ...coachmarkSpecs(),
]
