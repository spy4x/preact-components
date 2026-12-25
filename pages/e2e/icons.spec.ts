/** Playwright specs for `icons/`, on the guide's icon gallery. */
import type { Page } from "playwright-core"
import type { Spec } from "./runner.ts"

/** The glyphs that point along the reading direction (#876); `icons/+index.test.ts` holds both lists. */
const MIRRORED = [
  "IconArrowLeft",
  "IconArrowRight",
  "IconArrowUpRight",
  "IconArrowUturnLeft",
  "IconArrowUturnRight",
  "IconChevronLeft",
  "IconChevronRight",
  "IconExternalLink",
  "IconList",
  "IconLogout",
].join()

/**
 * The gallery glyphs whose drawing points the other way once the browser has resolved every class:
 * a computed `transform` with a negative determinant. A spinner's rotation keeps it positive.
 */
function flippedGlyphs(page: Page): Promise<string[]> {
  return page.locator("#icons button[data-icon]").evaluateAll((cells) =>
    cells.filter((cell) => {
      const transform = getComputedStyle(cell.querySelector("svg")!).transform
      if (transform === "none") return false
      const { a, b, c, d } = new DOMMatrix(transform)
      return a * d - b * c < 0
    }).map((cell) => cell.getAttribute("data-icon")!).sort()
  )
}

export const specs: readonly Spec[] = [
  {
    name: "IconSpinner spins, and stops under reduced motion",
    pageId: "icons",
    run: async (page) => {
      const spinner = page.locator("#icons button[data-icon='IconSpinner'] svg")
      await spinner.waitFor()
      const animationName = () => spinner.evaluate((node) => getComputedStyle(node).animationName)

      const moving = await animationName()
      await page.emulateMedia({ reducedMotion: "reduce" })
      const reduced = await animationName()

      if (moving !== "spin") {
        throw new Error(`without reduced motion: animation "${moving}", expected "spin"`)
      }
      if (reduced !== "none") {
        throw new Error(`under reduced motion still runs "${reduced}"`)
      }
      return `${moving} -> ${reduced}`
    },
  },
  {
    // Replaces the "clicking an icon copies its JSX" check in `pages/checks/icons.ts`, which passed
    // whether or not the copy worked.
    name: "IconGallery copies an icon's JSX and announces it only when the clipboard took it",
    pageId: "icons",
    run: async (page) => {
      const gallery = page.locator("#icons")
      const status = gallery.locator("p[aria-live]")
      const cell = gallery.locator(`button[data-icon="IconSearch"]`)
      await cell.waitFor()
      // The guide's port is `copyToClipboard`: the Async Clipboard API, then `execCommand`. Both
      // are replaced, so the spec decides whether a copy works and counts the attempts.
      await page.evaluate(() => {
        const state = globalThis as {
          __copyWorks?: boolean
          __copyTries?: number
          __copied?: string
        }
        state.__copyWorks = true
        state.__copyTries = 0
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: {
            writeText: (text: string) => {
              state.__copyTries = (state.__copyTries ?? 0) + 1
              state.__copied = text
              return state.__copyWorks ? Promise.resolve() : Promise.reject(new Error("denied"))
            },
          },
        })
        document.execCommand = () => false
      })

      await cell.click()
      await status.filter({ hasText: "copied <IconSearch />" }).waitFor()
      const copied = await page.evaluate(() => (globalThis as { __copied?: string }).__copied)
      if (copied !== "<IconSearch />") {
        throw new Error(`the clipboard got ${JSON.stringify(copied)}`)
      }

      await page.evaluate(() => (globalThis as { __copyWorks?: boolean }).__copyWorks = false)
      await cell.click()
      await page.waitForFunction(() => (globalThis as { __copyTries?: number }).__copyTries === 2)
      // The rejection settles in microtasks after the attempt; one frame covers them and the
      // render that follows.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)))
      const text = await status.textContent()
      if (text?.includes("copied")) {
        throw new Error(`after a failed copy the status reads "${text}"`)
      }
      return `status "${text}"`
    },
  },
  {
    name: "Only the glyphs that point along the line flip, and only on a right-to-left page",
    pageId: "icons",
    run: async (page) => {
      const grid = page.locator("#icons button[data-icon]").first()
      await grid.waitFor()
      const ltr = await flippedGlyphs(page)
      if (ltr.length > 0) throw new Error(`left to right, flipped: ${ltr}`)

      await page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"))
      // The gallery's glyphs carry `transition-transform`, so the flip runs for 300 ms.
      await page.waitForFunction(() =>
        [...document.querySelectorAll("#icons button[data-icon] svg")].every((svg) =>
          svg.getAnimations().every((animation) => !(animation instanceof CSSTransition))
        )
      )
      const rtl = await flippedGlyphs(page)
      if (rtl.join() !== MIRRORED) throw new Error(`right to left, flipped [${rtl}]`)

      // The direction sample's `dir="ltr"` row sits inside the right-to-left page: the nearest
      // `dir` decides, so none of its glyphs flips, while the `dir="rtl"` row flips its five.
      const flips = (dir: string) =>
        page.locator(`[data-direction-sample] [data-dir="${dir}"] svg`).evaluateAll((svgs) =>
          svgs.filter((svg) => {
            const transform = getComputedStyle(svg).transform
            if (transform === "none") return false
            const { a, b, c, d } = new DOMMatrix(transform)
            return a * d - b * c < 0
          }).length
        )
      const nested = { ltr: await flips("ltr"), rtl: await flips("rtl") }
      if (nested.ltr !== 0 || nested.rtl !== 5) {
        throw new Error(`direction sample flipped ${nested.ltr} left to right, ${nested.rtl} of 5`)
      }

      return `${rtl.length} of ${await page.locator("#icons button[data-icon]").count()} flipped`
    },
  },
  {
    name: "An open code row's chevron points down on a right-to-left page too",
    pageId: "icons",
    run: async (page) => {
      const details = page.locator(`#icons [data-e2e="usage"] details`)
      await details.waitFor()
      await page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"))
      await details.locator("summary").click()
      // Where the chevron's tip ends up: its own `transform` (the flip) first, then `rotate`. The
      // rotation transitions, so the check waits for it to settle pointing down.
      const chevron = details.locator("summary svg")
      await page.waitForFunction(
        (svg) => {
          const style = getComputedStyle(svg!)
          const flip = style.transform === "none" ? new DOMMatrix() : new DOMMatrix(style.transform)
          const turn = new DOMMatrix().rotate(
            style.rotate === "none" ? 0 : parseFloat(style.rotate),
          )
          const tip = turn.multiply(flip).transformPoint({ x: 1, y: 0 })
          return Math.round(tip.x) === 0 && Math.round(tip.y) === 1
        },
        await chevron.elementHandle(),
        { timeout: 2000 },
      ).catch(async () => {
        const style = await chevron.evaluate((svg) => {
          const { rotate, transform } = getComputedStyle(svg)
          return `rotate ${rotate}, transform ${transform}`
        })
        throw new Error(`the open chevron does not point down: ${style}`)
      })
      return "points down"
    },
  },
  {
    name: "A caller's scale keeps a mirrored glyph flipped on a right-to-left page",
    pageId: "icons",
    run: async (page) => {
      // Every gallery glyph carries `group-hover:scale-125` (`ui-guide/icons.tsx`), which writes
      // CSS `scale` through `--tw-scale-x`. `MIRROR_CLASS` uses `transform: scaleX(-1)` instead of
      // `-scale-x-100` so hovering in `dir="rtl"` scales to 1.25 on both axes and still flips
      // (#1765).
      const selector = "#icons button[data-icon='IconArrowRight']"
      const cell = page.locator(selector)
      await cell.waitFor()
      await page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"))
      await cell.hover()
      // Both the flip and `group-hover:scale-125` run `transition-transform` for 300 ms. Wait until
      // the caller's vertical scale reaches 1.25 and every transition on the glyph has settled.
      await page.waitForFunction((sel) => {
        const svg = document.querySelector(`${sel} svg`)
        if (!svg) return false
        const { scale } = getComputedStyle(svg)
        if (scale === "none") return false
        const parts = scale.trim().split(/\s+/).map(Number)
        const sy = parts[1] ?? parts[0]
        return Math.abs(sy - 1.25) < 0.01 &&
          svg.getAnimations().every((animation) => !(animation instanceof CSSTransition))
      }, selector)

      const state = await cell.locator("svg").evaluate((svg) => {
        const { scale, transform } = getComputedStyle(svg)
        const parts = scale === "none" ? [1, 1] : scale.trim().split(/\s+/).map(Number)
        const sx = parts[0]
        const sy = parts[1] ?? parts[0]
        const flip = transform === "none" ? new DOMMatrix() : new DOMMatrix(transform)
        const matrix = new DOMMatrix().scale(sx, sy).multiply(flip)
        return { scale, transform, a: matrix.a, b: matrix.b, c: matrix.c, d: matrix.d }
      })
      if (
        Math.abs(state.a + 1.25) >= 0.01 || Math.abs(state.d - 1.25) >= 0.01 ||
        Math.abs(state.b) >= 0.01 || Math.abs(state.c) >= 0.01
      ) {
        throw new Error(
          `expected effective scale (-1.25, 1.25), got (${state.a}, ${state.d}) ` +
            `from scale "${state.scale}", transform "${state.transform}"`,
        )
      }
      return `scale ${state.scale}, transform ${state.transform}`
    },
  },
  {
    name: "The direction sample keeps each row's label and eight glyphs on one line at 390 px, " +
      "and its glyphs together at 360 px",
    pageId: "icons",
    run: async (page) => {
      // At 390 px the eighth glyph used to wrap onto a line of its own (#1769). At 360 px the row
      // is too narrow for the label and the glyphs, so the glyphs move under the label as one line.
      const found: string[] = []
      for (const width of [390, 360]) {
        await page.setViewportSize({ width, height: 844 })
        const rows = await page.locator("[data-direction-sample] [data-dir]").evaluateAll((rows) =>
          rows.map((row) => {
            const centre = (element: Element) => {
              const { top, bottom } = element.getBoundingClientRect()
              return Math.round((top + bottom) / 2)
            }
            const glyphs = [...row.querySelectorAll("svg")].map(centre)
            return {
              dir: row.getAttribute("data-dir"),
              label: centre(row.querySelector("code")!),
              glyphs,
            }
          })
        )
        if (rows.length !== 2) throw new Error(`found ${rows.length} direction rows, not 2`)
        for (const { dir, label, glyphs } of rows) {
          const lines = new Set(glyphs).size
          if (glyphs.length !== 8 || lines !== 1) {
            throw new Error(
              `at ${width} px the ${dir} row draws ${glyphs.length} glyphs on ${lines} lines`,
            )
          }
          const beside = Math.abs(label - glyphs[0]) <= 2
          if (width === 390 && !beside) {
            throw new Error(`at 390 px the ${dir} row's label is not on its glyphs' line`)
          }
          found.push(`${width} px ${dir}: label ${beside ? "beside" : "above"}`)
        }
      }
      return found.join(", ")
    },
  },
  {
    name: "The gallery's English sentences run left to right on a right-to-left page, " +
      "and its glyph grid stays right to left",
    pageId: "icons",
    run: async (page) => {
      // The guide's own sentences keep their full stop on the right (#1769); the grid is the demo.
      await page.goto(new URL("?dir=rtl#/icons", page.url()).href)
      await page.locator(`html[dir="rtl"][data-hydrated="true"]`).waitFor()
      const direction = (selector: string) =>
        page.locator(selector).first().evaluate((element) => getComputedStyle(element).direction)
      const found = {
        status: await direction(`#icons p[aria-live="polite"]`),
        "direction sample": await direction(`[data-direction-sample] > p`),
        deprecated: await direction(`[data-deprecated-icons]`),
        grid: await direction(`#icons button[data-icon]`),
        "no match": "",
      }
      await page.locator(`#icons input[name="icon-search"]`).fill("no-such-glyph")
      await page.locator(`#icons button[data-icon]`).first().waitFor({ state: "detached" })
      found["no match"] = await direction(`[data-direction-sample] + p`)
      const wrong = Object.entries(found).filter(([part, value]) =>
        value !== (part === "grid" ? "rtl" : "ltr")
      )
      if (wrong.length > 0) {
        throw new Error(wrong.map(([part, value]) => `${part} is ${value}`).join(", "))
      }
      return Object.entries(found).map(([part, value]) => `${part} ${value}`).join(", ")
    },
  },
]
