import type { Page } from "playwright-core"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

/** Measures a multi-line `SettingRow` in `#demo-SettingRow` at `width` in `dir`. */
async function checkSettingRowAt(
  page: Page,
  width: number,
  dir: "ltr" | "rtl",
): Promise<string> {
  await page.setViewportSize({ width, height: 800 })
  const card = page.locator("#demo-SettingRow")
  await card.scrollIntoViewIfNeeded()
  const result = await card.evaluate((element) => {
    const row = element.querySelector<HTMLElement>('[data-card-part="demo"] dl > div')
    const label = row?.querySelector<HTMLElement>("dt")
    const cells = row?.querySelectorAll<HTMLElement>("dd")
    const value = cells?.[0]
    const action = cells?.[1]
    if (!row || !label || !value || !action) {
      throw new Error("SettingRow demo is missing its row, label, value or action")
    }
    const lineHeight = parseFloat(getComputedStyle(value).lineHeight)
    const rowRect = row.getBoundingClientRect()
    const labelRect = label.getBoundingClientRect()
    const valueRect = value.getBoundingClientRect()
    const actionRect = action.getBoundingClientRect()
    return {
      lines: Math.round(valueRect.height / lineHeight),
      topDelta: Math.round((actionRect.top - labelRect.top) * 10) / 10,
      actionOutside: actionRect.left < rowRect.left - 0.5 ||
        actionRect.right > rowRect.right + 0.5 ||
        actionRect.top < rowRect.top - 0.5 ||
        actionRect.bottom > rowRect.bottom + 0.5,
      rowOverflow: row.scrollWidth > row.clientWidth + 0.5,
    }
  })
  if (result.lines < 2) {
    throw new Error(`${width} px ${dir}: expected multi-line value, saw ${result.lines} line`)
  }
  if (Math.abs(result.topDelta) > 1) {
    throw new Error(
      `${width} px ${dir}: action top is ${result.topDelta} px from label top, wanted <= 1 px`,
    )
  }
  if (result.actionOutside || result.rowOverflow) {
    throw new Error(`${width} px ${dir}: action outside row: ${JSON.stringify(result)}`)
  }
  return `${width} ${dir}: ${result.lines} lines, delta ${result.topDelta}px`
}

/** Builds one `SettingRow` alignment spec for the given colour scheme. */
function settingRowSpec(colorScheme: "light" | "dark"): Spec {
  return {
    name:
      `SettingRow (${colorScheme}): a multi-line row aligns its action with the label's top at ` +
      `320, 390 and 1440 px in LTR and RTL, and passes axe`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      const seen: string[] = []
      const multiLineValue =
        "Europe/Lisbon, which is where the calendar shows every event, including recurring " +
        "meetings, billing reminders, daylight saving changes and shared team deadlines across " +
        "every calendar subscribed by members of this workspace."
      for (const dir of ["ltr", "rtl"] as const) {
        if (dir === "rtl") {
          const url = new URL(page.url())
          url.searchParams.set("dir", "rtl")
          await page.goto(url.href)
          await page.locator(`html[dir="rtl"][data-hydrated="true"]`).waitFor()
          await page.locator(`html[data-shown-page="ui"]`).waitFor({ state: "attached" })
        }
        await page.locator('#demo-SettingRow [data-card-part="demo"] dl > div dd').first()
          .evaluate((value, text) => {
            value.textContent = text
          }, multiLineValue)
        for (const width of [320, 390, 1440]) {
          seen.push(await checkSettingRowAt(page, width, dir))
        }
        await axeCleanIn(page, "#demo-SettingRow")
      }
      return seen.join("; ")
    },
  }
}

export const specs: readonly Spec[] = [
  settingRowSpec("light"),
  settingRowSpec("dark"),
]
