import { AxeBuilder } from "@axe-core/playwright"
import type { Locator, Page } from "playwright-core"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

type Direction = "ltr" | "rtl"

const DIRECTIONS: readonly Direction[] = ["ltr", "rtl"]

/** How a spec names a direction. */
function written(dir: Direction): string {
  return dir === "ltr" ? "left to right" : "right to left"
}

/** The guide's `Tabs` demo with `scroll`: six tabs in a box too narrow for them at 390px. */
async function scrollingRow(page: Page, dir: Direction): Promise<Locator> {
  await page.setViewportSize({ width: 390, height: 800 })
  const card = page.locator("#demo-Tabs")
  await card.evaluate((element, dir) => element.setAttribute("dir", dir), dir)
  const row = card.getByRole("tablist", { name: "Account sections" })
  await row.scrollIntoViewIfNeeded()
  const overflow = await row.evaluate((node) => node.scrollWidth - node.clientWidth)
  if (overflow < 1) {
    throw new Error("the row does not overflow at 390px, so the spec proves nothing")
  }
  return row
}

/** One tab of the scrolling demo. */
function tab(row: Locator, name: string): Locator {
  return row.getByRole("tab", { name, exact: true })
}

/** Where a tab sits against the row that clips it, in viewport pixels. */
interface Placement {
  /** The row's padding box, where a scroll container clips. */
  clip: { left: number; right: number; top: number; bottom: number }
  /** The tab's border box. */
  tab: { left: number; right: number; top: number; bottom: number }
  /** The next tab along the row, when there is one. */
  next?: { left: number; right: number }
  /** The row's `scrollLeft` and how far it can scroll. */
  scrollLeft: number
  overflow: number
  /** The row's `data-fade`. */
  fade?: string
  /** The page's `scrollY`. */
  pageY: number
}

/** Reads a {@link Placement} in the browser. */
function place(element: HTMLElement): Placement {
  const row = element.closest<HTMLElement>(`[role="tablist"]`)!
  const box = row.getBoundingClientRect()
  const left = box.left + row.clientLeft
  const top = box.top + row.clientTop
  const rect = element.getBoundingClientRect()
  const next = element.nextElementSibling?.getBoundingClientRect()
  return {
    clip: { left, right: left + row.clientWidth, top, bottom: top + row.clientHeight },
    tab: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
    next: next && { left: next.left, right: next.right },
    scrollLeft: row.scrollLeft,
    overflow: row.scrollWidth - row.clientWidth,
    fade: row.dataset.fade,
    pageY: scrollY,
  }
}

/** The 4px the focus ring (2px ring, 2px offset) reaches past the tab's border box. */
const RING = 4

/** Throws unless the tab's ring, `RING` px around it, lies whole inside the row's clip box. */
function assertRingInside(name: string, { clip, tab }: Placement): void {
  const cut = [
    tab.left - RING < clip.left - 0.5 && "left",
    tab.right + RING > clip.right + 0.5 && "right",
    tab.top - RING < clip.top - 0.5 && "top",
    tab.bottom + RING > clip.bottom + 0.5 && "bottom",
  ].filter(Boolean)
  if (cut.length > 0) {
    throw new Error(
      `${name}'s ring is cut at the ${cut.join(", ")}: tab ${JSON.stringify(tab)}, ` +
        `row clips at ${JSON.stringify(clip)}`,
    )
  }
}

/** Waits for the row's `data-fade` to read `fade`; on timeout, says what it reads and why. */
async function waitForFade(row: Locator, fade: string): Promise<void> {
  try {
    await row.and(row.page().locator(`[data-fade="${fade}"]`)).waitFor({ timeout: 5000 })
  } catch {
    const seen = await row.evaluate((node) =>
      `data-fade ${node.dataset.fade}, scrollLeft ${node.scrollLeft}, ` +
      `scrollWidth ${node.scrollWidth}, clientWidth ${node.clientWidth}`
    )
    throw new Error(`wanted data-fade ${fade}; the row has ${seen}`)
  }
}

/** The `data-fade` a row shows on its start side and on its end side, per direction. */
const FADE = {
  ltr: { start: "left", end: "right" },
  rtl: { start: "right", end: "left" },
} as const

/**
 * Selects a tab with a scripted click, which moves no focus, so the row moves only by the
 * component's own reveal and never by the browser scrolling a focused element into view.
 */
async function select(row: Locator, name: string): Promise<Placement> {
  const target = tab(row, name)
  await target.evaluate((element: HTMLElement) => element.click())
  await target.and(row.page().locator(`[aria-selected="true"]`)).waitFor()
  return await target.evaluate(place)
}

/**
 * Tabbing to the first and the last tab of a scrolling row draws each one's focus ring whole
 * inside the row: the padding the row keeps leaves room for it on both ends and below the
 * underline. Once left to right and once right to left.
 */
function ringSpecs(): Spec[] {
  return DIRECTIONS.map((dir): Spec => ({
    name: `Tabs with scroll at 390px, ${written(dir)}: the keyboard focus ring of the first and ` +
      `the last tab shows whole inside the row`,
    pageId: "ui",
    run: async (page) => {
      const row = await scrollingRow(page, dir)
      await tab(row, "Profile").focus()
      const seen: string[] = []
      for (const [key, name] of [["End", "Webhooks"], ["Home", "Profile"]] as const) {
        await page.keyboard.press(key)
        const focused = tab(row, name).and(page.locator(`[aria-selected="true"]:focus-visible`))
        await focused.waitFor()
        const shadow = await focused.evaluate((element) => getComputedStyle(element).boxShadow)
        if (!shadow.includes(`0px 0px 0px ${RING}px`)) {
          throw new Error(`${name} is focused but draws "${shadow}", not the 4px ring`)
        }
        assertRingInside(name, await focused.evaluate(place))
        seen.push(`${key} → ${name}`)
      }
      return `${seen.join(", ")}, both rings whole`
    },
  }))
}

/**
 * At 390px a scrolling row fades the edge that hides tabs, and the fade moves as the row
 * scrolls: the end side at the start, both sides in the middle, the start side at the end. The
 * sides are physical, so they swap right to left. axe finds no violation in the row.
 */
function fadeSpecs(): Spec[] {
  return DIRECTIONS.map((dir): Spec => ({
    name: `Tabs with scroll at 390px, ${written(dir)}: the edge that hides tabs fades, and the ` +
      `fade follows the row as it scrolls; axe finds no violation`,
    pageId: "ui",
    run: async (page) => {
      const row = await scrollingRow(page, dir)
      const sign = dir === "ltr" ? 1 : -1
      // The middle first: the row measures its fade on scroll, and the spec flipped `dir` after
      // the page drew the row, which no scroll or resize reports.
      const steps = [
        { at: 0.5, fade: "both" },
        { at: 0, fade: FADE[dir].end },
        { at: 1, fade: FADE[dir].start },
      ]
      for (const { at, fade } of steps) {
        await row.evaluate((node, scrollLeft) => {
          node.scrollLeft = scrollLeft * (node.scrollWidth - node.clientWidth)
        }, at * sign)
        await waitForFade(row, fade)
        const mask = await row.evaluate((node) => getComputedStyle(node).maskImage)
        if (!mask.includes("gradient")) {
          throw new Error(`data-fade is ${fade} but the row draws no fade: mask "${mask}"`)
        }
      }
      const { violations } = await new AxeBuilder({ page }).include(
        `#demo-Tabs [role="tablist"][aria-label="Account sections"]`,
      ).analyze()
      if (violations.length > 0) {
        throw new Error(violations.map(({ id, nodes }) => `${id} on ${nodes.length}`).join(" | "))
      }
      return steps.map(({ fade }) => fade).join(" → ")
    },
  }))
}

/** Throws unless `placed` is centred in the row and the next tab shows past it. */
function assertCentred(name: string, placed: Placement): void {
  const { clip, tab, next } = placed
  const offCentre = (tab.left + tab.right) / 2 - (clip.left + clip.right) / 2
  if (Math.abs(offCentre) > 1) {
    throw new Error(`${name} sits ${offCentre.toFixed(1)}px off the row's centre`)
  }
  if (!next || next.right <= clip.left || next.left >= clip.right) {
    throw new Error(`no neighbour shows past ${name}`)
  }
}

/**
 * The reveal rule, one spec per row of its table that needs a layout (the rest are in
 * `ui/reveal-in-row.test.ts`): a selected tab already clear of the fades leaves the row alone; one
 * under a fade or out of sight is centred, so a neighbour shows past it; the last tab takes the
 * row to its end, its ring whole and the fade on the other side only. The page never scrolls.
 */
function revealSpecs(): Spec[] {
  /** Throws unless the tab sits whole inside the row inset by the 2rem fade. */
  const clearOfFades = ({ clip, tab }: Placement) =>
    tab.left >= clip.left + 32 && tab.right <= clip.right - 32

  return [
    {
      name: "Tabs with scroll at 390px: selecting a tab already clear of the edge fades leaves " +
        "the row where it is",
      pageId: "ui",
      run: async (page) => {
        const row = await scrollingRow(page, "ltr")
        const before = await tab(row, "Members").evaluate(place)
        if (!clearOfFades(before)) {
          throw new Error("Members is under a fade, so this proves nothing")
        }
        const after = await select(row, "Members")
        if (after.scrollLeft !== before.scrollLeft) {
          throw new Error(`the row scrolled from ${before.scrollLeft} to ${after.scrollLeft}`)
        }
        return `row stays at ${after.scrollLeft}`
      },
    },
    {
      name:
        "Tabs with scroll at 390px: selecting a tab past the row's end edge or under its fade " +
        "centres it, a neighbour showing past it, and the page stays put",
      pageId: "ui",
      run: async (page) => {
        const row = await scrollingRow(page, "ltr")
        const before = await tab(row, "Invoices").evaluate(place)
        if (clearOfFades(before)) throw new Error("Invoices already shows, so this proves nothing")
        const after = await select(row, "Invoices")
        assertCentred("Invoices", after)
        if (after.pageY !== before.pageY) {
          throw new Error(`the page scrolled from ${before.pageY} to ${after.pageY}`)
        }
        return `row scrolled to ${after.scrollLeft}, page at ${after.pageY}`
      },
    },
    {
      name: "Tabs with scroll at 390px: selecting a tab past the row's start edge or under its " +
        "fade centres it, a neighbour showing past it",
      pageId: "ui",
      run: async (page) => {
        const row = await scrollingRow(page, "ltr")
        await row.evaluate((node) => node.scrollLeft = node.scrollWidth - node.clientWidth)
        await waitForFade(row, "left")
        const before = await tab(row, "Billing").evaluate(place)
        if (clearOfFades(before)) throw new Error("Billing already shows, so this proves nothing")
        const after = await select(row, "Billing")
        assertCentred("Billing", after)
        return `row scrolled from ${before.scrollLeft} to ${after.scrollLeft}`
      },
    },
    ...DIRECTIONS.map((dir): Spec => ({
      name: `Tabs with scroll at 390px, ${written(dir)}: selecting the last tab scrolls the row ` +
        `to its end, the tab's ring whole and the fade on the start side only`,
      pageId: "ui",
      run: async (page) => {
        const row = await scrollingRow(page, dir)
        const placed = await select(row, "Webhooks")
        if (Math.abs(Math.abs(placed.scrollLeft) - placed.overflow) > 1) {
          throw new Error(`the row is at ${placed.scrollLeft}, not its end ${placed.overflow}`)
        }
        assertRingInside("Webhooks", placed)
        await waitForFade(row, FADE[dir].start)
        return `row at ${placed.scrollLeft} of ${placed.overflow}, fade ${FADE[dir].start}`
      },
    })),
  ]
}

/**
 * Narrowing a row from wide enough to fit every tab down to 390px re-reveals the selected tab —
 * scrolling to the end for the last tab and centring a middle one — without scrolling the page
 * (which starts at the top, with the card off-screen) or moving focus from another control.
 * Covers spy4x/preact-components#1764, once left to right and once right to left.
 */
function resizeSpecs(): Spec[] {
  return DIRECTIONS.map((dir): Spec => ({
    name: `Tabs with scroll at 390px, ${written(dir)}: narrowing the viewport reveals the ` +
      `selected tab without scrolling the page or moving focus`,
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-Tabs")
      await card.evaluate((element, dir) => element.setAttribute("dir", dir), dir)
      const row = card.getByRole("tablist", { name: "Account sections" })
      const other = card.getByRole("tab", { name: "Overview" })
      const otherId = await other.getAttribute("id")
      if (!otherId) throw new Error("Overview tab has no id")

      // Lift the demo's max-w-xs cap so the row fits at 900px and starts overflowing at 390px.
      await row.evaluate((node) => {
        const root = node.closest<HTMLElement>(".max-w-xs")
        if (!root) throw new Error("Account sections demo no longer caps its width with max-w-xs")
        root.style.maxWidth = "none"
      })

      const checkOnNarrow = async (name: string, expectedFade: string): Promise<Placement> => {
        await page.setViewportSize({ width: 900, height: 800 })
        const wideOverflow = await row.evaluate((node) => node.scrollWidth - node.clientWidth)
        if (wideOverflow > 0) {
          throw new Error(
            `the row still overflows at 900px (${wideOverflow}px), so this proves nothing`,
          )
        }
        await select(row, name)
        // Put focus elsewhere without scrolling so #demo-Tabs stays off-screen at scrollY 0: any
        // `scrollIntoView` or `.focus()` call during resize would visibly move scrollY or focus.
        await other.evaluate((element: HTMLElement) => element.focus({ preventScroll: true }))
        const before = await page.evaluate(() => ({
          activeId: document.activeElement?.id ?? "",
          pageY: scrollY,
        }))
        if (before.activeId !== otherId) {
          throw new Error(`expected focus on "${otherId}" before resize, got "${before.activeId}"`)
        }
        if (before.pageY !== 0) {
          throw new Error(`expected page at top before resize, got scrollY ${before.pageY}`)
        }

        await page.setViewportSize({ width: 390, height: 800 })
        await waitForFade(row, expectedFade)
        const placed = await tab(row, name).evaluate(place)
        if (placed.overflow < 1) {
          throw new Error("the row does not overflow at 390px, so this proves nothing")
        }
        if (placed.pageY !== before.pageY) {
          throw new Error(`the page scrolled from ${before.pageY} to ${placed.pageY} on resize`)
        }
        const focusedId = await page.evaluate(() => document.activeElement?.id ?? "")
        if (focusedId !== otherId) {
          throw new Error(`focus moved from "${otherId}" to "${focusedId}" on resize`)
        }
        return placed
      }

      const last = await checkOnNarrow("Webhooks", FADE[dir].start)
      assertRingInside("Webhooks", last)

      const middle = await checkOnNarrow("Invoices", "both")
      assertCentred("Invoices", middle)

      return `Webhooks at ${last.scrollLeft}, Invoices at ${middle.scrollLeft}, page at 0, focus kept`
    },
  }))
}

/**
 * Alt+Right is the browser's Forward, so the tablist leaves it alone: the selection stays and the
 * key press is not prevented. A plain Right afterwards moves one tab, so the Alt press was seen
 * and ignored rather than lost.
 */
const altArrowSpec: Spec = {
  name: "Tabs: Alt+ArrowRight on a focused tab keeps the selection and is not prevented, so the " +
    "browser's Forward still works; a plain ArrowRight then selects the next tab (#1926)",
  pageId: "ui",
  run: async (page) => {
    const row = page.locator("#demo-Tabs").getByRole("tablist", { name: "Report views" })
    const tabs = row.getByRole("tab")
    const selected = page.locator(`[aria-selected="true"]`)
    await tabs.first().focus()
    await tabs.first().and(selected).waitFor()
    // Records what reached the window, then cancels it, so an unprevented Alt+Right cannot
    // navigate the page away in the middle of the spec.
    await page.evaluate(() => {
      const seen: boolean[] = []
      Object.assign(globalThis, { altArrowSeen: seen })
      addEventListener("keydown", (event) => {
        if (event.key !== "ArrowRight" || !event.altKey) return
        seen.push(event.defaultPrevented)
        event.preventDefault()
      })
    })
    await page.keyboard.press("Alt+ArrowRight")
    const seen = await page.evaluate(() =>
      (globalThis as unknown as { altArrowSeen: boolean[] }).altArrowSeen
    )
    if (JSON.stringify(seen) !== "[false]") {
      throw new Error(`Alt+ArrowRight reached the window prevented: ${JSON.stringify(seen)}`)
    }
    await page.keyboard.press("ArrowRight")
    await tabs.nth(1).and(selected).waitFor()
    return "Alt+ArrowRight passed through; ArrowRight moved to the second tab"
  },
}

export const specs: readonly Spec[] = [
  ...(["light", "dark"] as const).flatMap((colorScheme) =>
    [390, 1440].map((width): Spec => ({
      name:
        `Tabs show shortcuts on hover and keyboard focus until Escape (${width}px, ${colorScheme})`,
      pageId: "ui",
      colorScheme,
      run: async (page) => {
        await page.setViewportSize({ width, height: 800 })
        const row = page.getByRole("tablist", { name: "Report views" })
        const overview = tab(row, "Overview")
        const hint = row.locator('[role="tooltip"]:visible')
        await row.scrollIntoViewIfNeeded()
        if (await hint.count()) throw new Error("a shortcut is visible before interaction")
        if (await overview.locator("[data-hotkey-hint]").count()) {
          throw new Error("Overview has an inline shortcut")
        }
        await overview.hover()
        await hint.getByText("1", { exact: true }).waitFor()
        await page.keyboard.press("Escape")
        await hint.waitFor({ state: "hidden" })
        await page.mouse.move(0, 0)
        await overview.press("ArrowRight")
        await tab(row, "Detail").and(page.locator(":focus-visible")).waitFor()
        await hint.getByText("2", { exact: true }).waitFor()
        const result = await axeCleanIn(page, '#demo-Tabs [role="tablist"]')
        await page.keyboard.press("Escape")
        await hint.waitFor({ state: "hidden" })
        return result
      },
    }))
  ),
  {
    name: "Tabs lift the scroll fade while a shortcut is visible and restore it on Escape",
    pageId: "ui",
    colorScheme: "light",
    run: async (page) => {
      const row = await scrollingRow(page, "ltr")
      const profile = tab(row, "Profile")
      const hint = row.locator('[role="tooltip"]').getByText("5", { exact: true })
      await waitForFade(row, "right")
      const mask = () => row.evaluate((node) => getComputedStyle(node).maskImage)
      const fade = await mask()
      if (!fade.includes("linear-gradient")) throw new Error("missing initial scroll fade")
      for (const action of ["hover", "focus"] as const) {
        if (action === "hover") await profile.hover()
        else await tab(row, "Members").press("Home")
        await hint.waitFor()
        if (await mask() !== "none") throw new Error(`scroll fade masks the hint on ${action}`)
        await page.keyboard.press("Escape")
        await hint.waitFor({ state: "hidden" })
        if (await mask() !== fade) throw new Error(`missing fade after ${action} and Escape`)
        await page.mouse.move(0, 0)
      }
      return await axeCleanIn(page, '#demo-Tabs [role="tablist"]')
    },
  },
  ...ringSpecs(),
  ...fadeSpecs(),
  ...revealSpecs(),
  ...resizeSpecs(),
  altArrowSpec,
]
