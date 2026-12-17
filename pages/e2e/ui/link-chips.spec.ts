import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { withoutScripts } from "./shared.ts"

/** Width of the inline-end fade mask (`2rem` at 16 px root) and focus-ring padding (`scroll-ps-1`). */
const FADE_PX = 32
const RING_PAD_PX = 4

/** Measures one chip's box against its row's padding box in viewport pixels. */
async function measureChip(page: Page, selector: string, index: number) {
  return await page.locator(selector).evaluate((element, idx) => {
    const row = element.querySelector("ul")!
    const link = row.querySelectorAll("a")[idx]
    const rowRect = row.getBoundingClientRect()
    const chipRect = link.getBoundingClientRect()
    const boxLeft = rowRect.left + row.clientLeft
    const boxRight = boxLeft + row.clientWidth
    const rtl = getComputedStyle(row).direction === "rtl"
    return {
      text: link.textContent?.trim(),
      rtl,
      scrollLeft: row.scrollLeft,
      focused: document.activeElement === link,
      focusVisible: link.matches(":focus-visible"),
      row: { left: boxLeft, right: boxRight, top: rowRect.top, bottom: rowRect.bottom },
      chip: {
        left: chipRect.left,
        right: chipRect.right,
        top: chipRect.top,
        bottom: chipRect.bottom,
      },
    }
  }, index)
}

/** Whether `chip` and its 4 px focus ring sit wholly clear of the start clip and inline-end fade. */
function isClearOfFade(measured: Awaited<ReturnType<typeof measureChip>>): boolean {
  const { row, chip, rtl } = measured
  const endClearance = FADE_PX + RING_PAD_PX
  const safeLeft = row.left + (rtl ? endClearance : RING_PAD_PX)
  const safeRight = row.right - (rtl ? RING_PAD_PX : endClearance)
  return chip.left >= safeLeft - 0.5 &&
    chip.right <= safeRight + 0.5 &&
    chip.top >= row.top + RING_PAD_PX - 0.5 &&
    chip.bottom <= row.bottom - RING_PAD_PX + 0.5
}

/** Whether `chip` overlaps the inline-end edge or its fade while still partly inside the row. */
function isPartlyHiddenAtEnd(measured: Awaited<ReturnType<typeof measureChip>>): boolean {
  const { row, chip, rtl } = measured
  if (rtl) return chip.right > row.left && chip.left < row.left + FADE_PX - 0.5
  return chip.left < row.right && chip.right > row.right - FADE_PX + 0.5
}

export const specs: readonly Spec[] = [
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name:
      `LinkChips: axe finds no violation on the topic links, text colour contrast included, ${colorScheme}`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      await page.locator(`#demo-LinkChips nav[aria-label="Topics"] a`).first().waitFor()
      return await axeCleanIn(page, ["#demo-LinkChips", "#demo-LinkChipsScroll"])
    },
  })),
  {
    name:
      "LinkChips: at 390 px the topics stay on one line, 44 px tall, scrolling inside the row and not the page",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const nav = page.locator(`#demo-LinkChips nav[aria-label="Topics"]`)
      const current = nav.getByRole("link", { name: "AI and MCP 9 posts" })
      await current.waitFor()
      const ariaCurrent = await current.getAttribute("aria-current")
      const fit = await nav.evaluate((element) => {
        const row = element.querySelector("ul")!
        const chips = [...row.querySelectorAll("a")].map((link) => {
          const r = link.getBoundingClientRect()
          return { text: link.textContent?.trim(), top: Math.round(r.top), height: r.height }
        })
        return {
          rowScroll: row.scrollWidth,
          rowClient: row.clientWidth,
          pageScroll: document.documentElement.scrollWidth,
          viewport: innerWidth,
          chips,
        }
      })
      const tops = new Set(fit.chips.map((chip) => chip.top))
      const short = fit.chips.filter((chip) => chip.height < 44)
      if (
        ariaCurrent !== "page" || fit.chips.length !== 7 || tops.size !== 1 || short.length > 0 ||
        fit.pageScroll > fit.viewport || fit.rowScroll <= fit.rowClient
      ) {
        throw new Error(`topic chips at 390 px: ${JSON.stringify({ ariaCurrent, ...fit })}`)
      }
      return `7 chips on one line, ${Math.min(...fit.chips.map((chip) => chip.height))} px high ` +
        `at least, the row scrolling ${fit.rowScroll} px in ${fit.rowClient} px, the page not`
    },
  },
  ...[
    { width: 390, dir: "ltr" as const, label: "English" },
    { width: 360, dir: "ltr" as const, label: "English" },
    { width: 390, dir: "rtl" as const, label: "Arabic" },
    { width: 360, dir: "rtl" as const, label: "Arabic" },
  ].map(({ width, dir, label }): Spec => ({
    name:
      `LinkChips (#1804): at ${width} px in ${label}, Tab onto a partly hidden chip scrolls it fully clear of the fade with its focus ring whole`,
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width, height: 844 })
      if (dir === "rtl") {
        await page.goto(new URL("?dir=rtl#/ui", page.url()).href, { waitUntil: "load" })
        await page.locator(`html[data-hydrated="true"]`).waitFor({ state: "attached" })
      }
      const selector = `#demo-LinkChips nav[aria-label="Topics"]`
      const nav = page.locator(selector)
      await nav.scrollIntoViewIfNeeded()
      const chips = nav.locator("a")
      const count = await chips.count()
      await chips.first().focus()
      let sawPartlyHidden = false
      for (let i = 1; i < count; i++) {
        const before = await measureChip(page, selector, i)
        if (isPartlyHiddenAtEnd(before)) sawPartlyHidden = true
        await page.keyboard.press("Tab")
        const after = await measureChip(page, selector, i)
        if (!after.focused || !after.focusVisible || !isClearOfFade(after)) {
          throw new Error(
            `Tab to chip ${i} at ${width} px (${dir}): ${JSON.stringify({ before, after })}`,
          )
        }
      }
      if (!sawPartlyHidden) {
        throw new Error(`no chip was partly hidden at ${width} px (${dir}), so this proves nothing`)
      }
      for (let i = count - 2; i >= 0; i--) {
        await page.keyboard.press("Shift+Tab")
        const after = await measureChip(page, selector, i)
        if (!after.focused || !after.focusVisible || !isClearOfFade(after)) {
          throw new Error(
            `Shift+Tab to chip ${i} at ${width} px (${dir}): ${JSON.stringify(after)}`,
          )
        }
      }
      return `${count} chips walked forward and back at ${width} px (${dir}), every focus ring clear`
    },
  })),
  ...[
    { width: 390, dir: "ltr" as const, label: "English" },
    { width: 360, dir: "ltr" as const, label: "English" },
    { width: 390, dir: "rtl" as const, label: "Arabic" },
    { width: 360, dir: "rtl" as const, label: "Arabic" },
  ].map(({ width, dir, label }): Spec => ({
    name:
      `LinkChips (#1804): at ${width} px in ${label}, a page whose current chip is beyond the first screen loads with it in view and the page unscrolled`,
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width, height: 844 })
      const targetUrl = dir === "rtl"
        ? new URL("?dir=rtl#/ui", page.url()).href
        : new URL("#/ui", page.url()).href
      await page.goto(targetUrl, { waitUntil: "load" })
      if (dir === "ltr") await page.reload({ waitUntil: "load" })
      await page.locator(`html[data-hydrated="true"]`).waitFor({ state: "attached" })
      const scrollY = await page.evaluate(() => globalThis.scrollY)
      if (scrollY !== 0) {
        throw new Error(`loading with an off-screen current chip scrolled the page to ${scrollY}`)
      }
      const selector = `#demo-LinkChipsScroll nav[aria-label="Topics with off-screen current"]`
      await page.locator(selector).scrollIntoViewIfNeeded()
      const current = await measureChip(page, selector, 5)
      if (!isClearOfFade(current) || current.scrollLeft === 0) {
        throw new Error(
          `current chip on load at ${width} px (${dir}): ${JSON.stringify(current)}`,
        )
      }
      const visibleNav = `#demo-LinkChips nav[aria-label="Topics"]`
      const visible = await measureChip(page, visibleNav, 1)
      if (visible.scrollLeft !== 0) {
        throw new Error(
          `already-visible current chip scrolled unnecessarily to ${visible.scrollLeft}`,
        )
      }
      return `current chip "${current.text}" in view at scrollLeft=${current.scrollLeft}, page scrollY=0`
    },
  })),
  {
    name: "LinkChips (#1804): without JavaScript the chips still work as plain links",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      return await withoutScripts(page, async (bare) => {
        const nav = bare.locator(`#demo-LinkChips nav[aria-label="Topics"]`)
        const target = nav.getByRole("link", { name: "Web standards 6 posts" })
        await target.waitFor()
        const scripts = await bare.locator("#demo-LinkChips script").count()
        if (scripts > 0) throw new Error(`found ${scripts} inline <script> inside #demo-LinkChips`)
        await target.click()
        const hash = await bare.evaluate(() => location.hash)
        if (hash !== "#demo-LinkChips-web") {
          throw new Error(`clicking link without JS gave hash ${JSON.stringify(hash)}`)
        }
        return `plain link navigated to ${hash} with scripts off`
      })
    },
  },
]
