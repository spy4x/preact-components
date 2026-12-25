import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"

/**
 * The week presets of `DateRangePicker` (#1162): a Sunday-start "This week" is the week from that
 * Sunday and stays pressed.
 */
function dateRangePickerWeekSpecs(): Spec[] {
  return [
    {
      name: "DateRangePicker: with firstWeekday 7, This week on Sunday 15 February 2026 is " +
        "15 to 21 February and stays pressed",
      pageId: "ui",
      run: async (page) => {
        const trigger = page.locator(`[data-e2e="guide-date-range-week"]`)
        const picker = trigger.locator("xpath=..")
        await trigger.scrollIntoViewIfNeeded()
        await trigger.click()
        await picker.getByRole("button", { name: "This week" }).click()
        await page.locator(`[data-e2e="week-value"]`)
          .filter({ hasText: "2026-02-15 … 2026-02-21" }).waitFor()
        if (!await picker.getByRole("button", { name: "This week" }).isVisible()) {
          await trigger.click()
        }
        await picker.locator(`button[aria-pressed="true"]`, { hasText: "This week" }).waitFor()
        return "This week → 2026-02-15 … 2026-02-21, pressed"
      },
    },
  ]
}

/**
 * Checks that `DateRangePicker` flips upward near the bottom at 390×844, reopens downward when
 * there is room below, and inside `FilterBar` flips upward on desktop while staying a bottom sheet
 * on a phone.
 */
function dateRangePickerFlipSpecs(): Spec[] {
  const placeAndAssert = async (
    page: Parameters<Spec["run"]>[0],
    triggerSelector: string,
    viewport: { width: number; height: number },
    up: boolean,
    label: string,
  ) => {
    await page.setViewportSize(viewport)
    const trigger = page.locator(triggerSelector)
    const panel = trigger.locator("xpath=..").locator(`[role="group"]`)
    await page.evaluate(async () => {
      document.documentElement.style.scrollBehavior = "auto"
      await document.fonts.ready
    })
    await trigger.scrollIntoViewIfNeeded()
    await trigger.evaluate(async (el, up) => {
      const view = document.documentElement.clientHeight
      const rect = el.getBoundingClientRect()
      globalThis.scrollBy({
        top: up ? rect.bottom - view + 16 : rect.top - 120,
        behavior: "instant",
      })
      await new Promise((resolve) => requestAnimationFrame(resolve))
    }, up)
    await trigger.click()
    await panel.waitFor()
    const result = await panel.evaluate((el, triggerEl) => {
      if (!triggerEl) throw new Error("missing trigger")
      const p = el.getBoundingClientRect()
      const t = triggerEl.getBoundingClientRect()
      return {
        hasAttr: el.hasAttribute("data-opens-up"),
        panelTop: p.top,
        panelBottom: p.bottom,
        panelHeight: p.height,
        triggerTop: t.top,
        triggerBottom: t.bottom,
        viewport: document.documentElement.clientHeight,
      }
    }, await trigger.elementHandle())
    const needed = result.panelHeight + 8
    const below = result.viewport - result.triggerBottom
    const precondition = up ? below < needed && result.triggerTop >= needed : below >= needed
    const placed = up
      ? result.hasAttr && result.panelBottom <= result.triggerTop
      : !result.hasAttr && Math.abs(result.panelTop - (result.triggerBottom + 8)) <= 1
    const onScreen = result.panelTop >= 0 && result.panelBottom <= result.viewport
    if (!precondition || !placed || !onScreen) {
      throw new Error(
        `${label}: expected ${up ? "up" : "down"} on screen, got ${JSON.stringify(result)}`,
      )
    }
    return { trigger, panel }
  }

  return [
    {
      name:
        "DateRangePicker at 390×844: flips upward near the bottom and reopens downward with room",
      pageId: "ui",
      run: async (page) => {
        const up = await placeAndAssert(
          page,
          `[data-e2e="guide-date-range"]`,
          { width: 390, height: 844 },
          true,
          "standalone near bottom",
        )
        const panelId = await up.panel.getAttribute("id")
        if (!panelId) throw new Error("DateRangePicker panel has no id")
        // Scan the panel itself: flipped up, it overlaps the heading behind it.
        await axeCleanIn(page, `#${panelId}`)
        await page.keyboard.press("Escape")
        await up.panel.waitFor({ state: "hidden" })

        const down = await placeAndAssert(
          page,
          `[data-e2e="guide-date-range"]`,
          { width: 390, height: 844 },
          false,
          "standalone with room below",
        )
        await page.keyboard.press("Escape")
        await down.panel.waitFor({ state: "hidden" })
      },
    },
    {
      name:
        "DateRangePicker at 390×844: documented phone sheet stays flush and bottom-full keeps height",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        const trigger = page.locator(`[data-e2e="guide-date-range"]`)
        const panel = trigger.locator("xpath=..").locator(`[role="group"]`)
        await page.evaluate(async () => {
          document.documentElement.style.scrollBehavior = "auto"
          await document.fonts.ready
        })

        const measure = async (scroll: { edge: "top" | "bottom"; offset: number }) => {
          await trigger.scrollIntoViewIfNeeded()
          await trigger.evaluate(async (el, pos) => {
            const view = document.documentElement.clientHeight
            const rect = el.getBoundingClientRect()
            globalThis.scrollBy({
              top: pos.edge === "bottom" ? rect.bottom - view + pos.offset : rect.top - pos.offset,
              behavior: "instant",
            })
            await new Promise((resolve) => requestAnimationFrame(resolve))
          }, scroll)
          await trigger.click()
          await panel.waitFor()
          return await panel.evaluate((el, triggerEl) => {
            if (!triggerEl) throw new Error("missing trigger")
            const p = el.getBoundingClientRect()
            const t = triggerEl.getBoundingClientRect()
            return {
              position: getComputedStyle(el).position,
              hasAttr: el.hasAttribute("data-opens-up"),
              panelTop: p.top,
              panelBottom: p.bottom,
              panelHeight: p.height,
              triggerTop: t.top,
              triggerBottom: t.bottom,
              viewport: document.documentElement.clientHeight,
            }
          }, await trigger.elementHandle())
        }

        const panelId = await panel.getAttribute("id")
        if (!panelId) throw new Error("DateRangePicker panel has no id")
        // Use a stylesheet rule instead of `classList.add`: when `panelPlacement` switches to
        // `"fixed"`, Preact rewrites `class` and would drop classes added directly to the node.
        const styleEl = await page.addStyleTag({
          content:
            `@media (width < 40rem) { #${panelId} { position: fixed; inset-inline: 0; bottom: 0; width: auto; } }`,
        })
        try {
          for (
            const [label, scroll] of [
              ["near top", { edge: "top", offset: 120 }],
              ["near bottom", { edge: "bottom", offset: 16 }],
            ] as const
          ) {
            const res = await measure(scroll)
            const ok = res.position === "fixed" &&
              !res.hasAttr &&
              res.panelTop >= 0 &&
              Math.abs(res.panelBottom - res.viewport) <= 1 &&
              res.panelHeight > 150
            await page.keyboard.press("Escape")
            await panel.waitFor({ state: "hidden" })
            if (!ok) {
              throw new Error(`phone sheet (${label}) mispositioned: ${JSON.stringify(res)}`)
            }
          }
        } finally {
          await styleEl.evaluate((el) => el.parentNode?.removeChild(el))
        }

        // A caller setting its own `bottom` (such as `bottom-full mb-2` or `sm:bottom-full`) keeps
        // full height and stays above the trigger without `top-full` collapsing it.
        const bottomStyle = await page.addStyleTag({
          content: `#${panelId} { bottom: 100%; margin-bottom: 0.5rem; }`,
        })
        try {
          const res = await measure({ edge: "top", offset: 400 })
          const ok = !res.hasAttr &&
            res.panelHeight > 150 &&
            res.panelBottom <= res.triggerTop
          await page.keyboard.press("Escape")
          await panel.waitFor({ state: "hidden" })
          if (!ok) {
            throw new Error(`forced bottom-full panel broken: ${JSON.stringify(res)}`)
          }
        } finally {
          await bottomStyle.evaluate((el) => el.parentNode?.removeChild(el))
        }

        // A caller setting its own `top` (such as `top-full start-0`) near the bottom must not get
        // `bottom-full` added beside it, which would collapse the panel to padding height.
        const topStyle = await page.addStyleTag({
          content: `#${panelId} { top: 100%; }`,
        })
        try {
          const res = await measure({ edge: "bottom", offset: 16 })
          const ok = !res.hasAttr && res.panelHeight > 150
          await page.keyboard.press("Escape")
          await panel.waitFor({ state: "hidden" })
          if (!ok) {
            throw new Error(`forced top-full panel near bottom collapsed: ${JSON.stringify(res)}`)
          }
        } finally {
          await topStyle.evaluate((el) => el.parentNode?.removeChild(el))
        }
      },
    },
    {
      name:
        "DateRangePicker in FilterBar: flips upward on desktop and stays a bottom sheet at 390×844",
      pageId: "ui",
      run: async (page) => {
        const desktopUp = await placeAndAssert(
          page,
          `[data-e2e="filter-dates"]`,
          { width: 1280, height: 520 },
          true,
          "FilterBar desktop near bottom",
        )
        await page.keyboard.press("Escape")
        await desktopUp.panel.waitFor({ state: "hidden" })

        await page.setViewportSize({ width: 390, height: 844 })
        const trigger = page.locator(`[data-e2e="filter-dates"]`)
        const panel = trigger.locator("xpath=..").locator(`[role="group"]`)
        await trigger.scrollIntoViewIfNeeded()
        await trigger.click()
        await panel.waitFor()
        const sheet = await panel.evaluate((el) => {
          const rect = el.getBoundingClientRect()
          return { bottom: rect.bottom, viewport: document.documentElement.clientHeight }
        })
        if (Math.abs(sheet.bottom - sheet.viewport) > 1) {
          throw new Error(`FilterBar phone sheet is not pinned to bottom: ${JSON.stringify(sheet)}`)
        }
        await page.keyboard.press("Escape")
        await panel.waitFor({ state: "hidden" })
      },
    },
  ]
}

export const specs: readonly Spec[] = [
  ...dateRangePickerWeekSpecs(),
  ...dateRangePickerFlipSpecs(),
  {
    name: "DateRangePicker: From and To inputs are at least 44 px tall on a 390 px phone",
    pageId: "ui",
    run: async (page) => {
      const previous = page.viewportSize()
      const trigger = page.locator(`[data-e2e="guide-date-range"]`)
      const picker = trigger.locator("xpath=..")
      try {
        await page.setViewportSize({ width: 390, height: 844 })
        await trigger.scrollIntoViewIfNeeded()
        await trigger.click()
        const heights: Record<string, number> = {}
        for (const hook of ["date-range-from", "date-range-to"]) {
          const input = picker.locator(`[data-e2e="${hook}"]`)
          await input.waitFor()
          const box = await input.boundingBox()
          if (box === null) throw new Error(`${hook} has no bounding box`)
          if (box.height < 44) {
            throw new Error(`expected ${hook} height >= 44 px at 390 px, got ${box.height}`)
          }
          heights[hook] = box.height
        }
        return `From ${heights["date-range-from"]} px, To ${heights["date-range-to"]} px`
      } finally {
        if (previous !== null) await page.setViewportSize(previous)
      }
    },
  },
]
