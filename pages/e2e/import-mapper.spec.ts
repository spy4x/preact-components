/** Playwright specs for `ImportMapper`, on the guide's UI page (#1163). */
import type { Page } from "playwright-core"
import type { Spec } from "./runner.ts"
import { axeCleanIn } from "./axe-clean.ts"
import { holdTimer } from "./ui/shared.ts"

const CARD = "#demo-ImportMapper"

/** The ids Tab reaches, in order: the four file settings, then each field's select. */
const TAB_ORDER = [
  "guide-import-setting-separator",
  "guide-import-setting-header",
  "guide-import-setting-dateFormat",
  "guide-import-setting-decimal",
  "guide-import-date",
  "guide-import-description",
  "guide-import-amount",
  "guide-import-debit",
  "guide-import-credit",
  "guide-import-currency",
  "guide-import-reference",
] as const

/** The demo's last `onChange` call, as the card's readout shows it. */
function lastChange(page: Page) {
  return page.locator(`${CARD} [data-e2e="import-mapper-last"]`)
}

/** The id of the element that has focus. */
function focusedId(page: Page): Promise<string> {
  return page.evaluate(() => document.activeElement?.id ?? "")
}

export const specs: readonly Spec[] = [
  {
    name: "ImportMapper: Tab reaches the settings, then each field's select in order; an arrow " +
      "key chooses a column and calls onChange with its index, and Not in this file calls it " +
      "with null",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const first = page.locator(`#${TAB_ORDER[0]}`)
      await first.scrollIntoViewIfNeeded()
      await first.focus()
      const reached = [await focusedId(page)]
      for (let step = 1; step < TAB_ORDER.length; step++) {
        await page.keyboard.press("Tab")
        reached.push(await focusedId(page))
      }
      if (reached.join() !== TAB_ORDER.join()) {
        throw new Error(`Tab reached ${reached.join(", ")}`)
      }

      // Money out starts on Not in this file; the next option is the file's first column.
      await page.locator("#guide-import-debit").focus()
      await page.keyboard.press("ArrowDown")
      await lastChange(page).filter({ hasText: /^debit → 0$/ }).waitFor()
      await page.keyboard.press("Home")
      await lastChange(page).filter({ hasText: /^debit → null$/ }).waitFor()
      return `Tab order: ${reached.length} selects; onChange got 0, then null`
    },
  },
  {
    name:
      "ImportMapper: a problem's Line button moves focus to that row's line cell in the preview",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 800 })
      const button = page.locator(`${CARD} button`).filter({ hasText: /^Line \d+$/ }).first()
      await button.scrollIntoViewIfNeeded()
      const line = (await button.textContent())?.replace("Line ", "") ?? ""
      await button.focus()
      await page.keyboard.press("Enter")
      const cell = page.locator(`#guide-import-line-${line}`)
      await page.locator(`#guide-import-line-${line}:focus`).waitFor()
      const text = await cell.textContent()
      if (!text?.includes("Problem")) throw new Error(`the focused cell reads "${text}"`)
      // The page may scroll smoothly, so wait for the cell to arrive rather than measure once.
      // `block: "nearest"` can leave the cell's edge a fraction of a pixel past the viewport's
      // (800.14 of 800 in CI), so the check allows 1px.
      await cell.evaluate((node) =>
        new Promise<void>((resolve, reject) => {
          const started = performance.now()
          const look = () => {
            const { top, bottom } = node.getBoundingClientRect()
            if (top >= -1 && bottom <= innerHeight + 1) resolve()
            else if (performance.now() - started > 5000) {
              reject(new Error(`the focused cell is out of view: ${top}..${bottom}`))
            } else requestAnimationFrame(look)
          }
          look()
        })
      )
      return `focus on line ${line}: "${text}"`
    },
  },
  {
    name: "ImportMapper: a setting change marks the preview busy and announces the re-read, " +
      "draws skeleton bars while it lasts, then announces the updated preview",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const status = page.locator(`${CARD} [data-e2e="import-mapper-status"]`)
      const release = await holdTimer(page, 1500)
      await page.locator("#guide-import-setting-decimal").selectOption(".")
      await page.locator(`${CARD} [aria-busy="true"]`).waitFor()
      await status.filter({ hasText: "Reading the file again…" }).waitFor()
      await page.locator(`${CARD} tbody .animate-pulse`).first().waitFor()
      if (await page.locator(`${CARD} select:disabled`).count()) {
        throw new Error("a select is disabled while the file is read again")
      }
      await release()
      await status.filter({ hasText: "Preview updated." }).waitFor()
      await page.locator(`${CARD} [aria-busy="true"]`).waitFor({ state: "detached" })
      const bars = await page.locator(`${CARD} tbody .animate-pulse`).count()
      if (bars) throw new Error(`${bars} skeleton bars stay after the re-read`)
      return "busy, skeleton, then Preview updated."
    },
  },
  {
    name: "ImportMapper at 390 px: a problem quoting a long unbroken line wraps inside the " +
      "problem summary and inside the preview's note under its row",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 900 })
      // Comma on a semicolon file leaves one column, so every problem quotes a whole line.
      await page.locator("#guide-import-setting-separator").selectOption(",")
      await page.locator(`${CARD} [aria-busy="true"]`).waitFor({ state: "detached" })
      const summary = page.locator(`${CARD} section`).filter({ has: page.locator("ul li") })
      await summary.locator("li").first().waitFor()
      const faults = await page.locator(CARD).evaluate((card) => {
        const found: string[] = []
        const section = card.querySelector("section")!
        // A message's box fits; its text spilling past that box is what gets cut off.
        for (const span of section.querySelectorAll("li > span")) {
          if (span.scrollWidth > span.clientWidth + 1) {
            found.push(`a summary message spills ${span.scrollWidth - span.clientWidth}px`)
          }
        }
        for (const note of card.querySelectorAll("td > ul")) {
          const region = note.closest("table")!.parentElement!
          if (note.scrollWidth > note.clientWidth + 1 || note.clientWidth > region.clientWidth) {
            found.push(`a note is ${note.scrollWidth}px wide in a ${region.clientWidth}px region`)
          }
        }
        const notes = card.querySelectorAll("td > ul").length
        const messages = section.querySelectorAll("li > span").length
        if (!notes || !messages) found.push(`${messages} summary messages and ${notes} notes drawn`)
        return found
      })
      if (faults.length) throw new Error(faults.join(", "))
      return "every summary message and preview note wraps inside its box"
    },
  },
  {
    name: "ImportMapper at 390 px: with a preview wider than the screen, each problem note under " +
      "its row fits the visible part of the preview",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 900 })
      const note = page.locator(`${CARD} td > ul`).first()
      await note.scrollIntoViewIfNeeded()
      const faults = await page.locator(CARD).evaluate((card) => {
        const found: string[] = []
        const notes = [...card.querySelectorAll("td > ul")]
        const region = notes[0]?.closest("table")?.parentElement
        if (!region) return ["no problem note drawn"]
        // The note is sized to the preview's width, not the table's; a table that fits its
        // region cannot tell the two apart.
        if (region.scrollWidth <= region.clientWidth) {
          found.push(`the preview does not scroll sideways (${region.scrollWidth}px wide)`)
        }
        const visible = region.getBoundingClientRect()
        for (const ul of notes) {
          const box = ul.getBoundingClientRect()
          if (box.left < visible.left - 1 || box.right > visible.right + 1) {
            found.push(
              `a note spans ${Math.round(box.left)}..${Math.round(box.right)}px, the preview ` +
                `shows ${Math.round(visible.left)}..${Math.round(visible.right)}px`,
            )
          }
        }
        return found
      })
      if (faults.length) throw new Error(faults.join(", "))
      return "every problem note fits the visible part of the preview"
    },
  },
  {
    name: "ImportMapper at 390×844: with the separator on Comma and the preview scrolled to its " +
      "top, the separator's hint is in view, and its button moves focus to the separator",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.locator("#guide-import-setting-separator").selectOption(",")
      await page.locator(`${CARD} [aria-busy="true"]`).waitFor({ state: "detached" })
      const hint = page.locator(`${CARD} [data-e2e="import-mapper-setting-hint"]`)
      const box = await hint.evaluate((node) => {
        node.parentElement!.scrollIntoView({ block: "start", behavior: "instant" })
        const { top, bottom } = node.getBoundingClientRect()
        return { top: Math.round(top), bottom: Math.round(bottom), height: innerHeight }
      })
      if (box.top < 0 || box.bottom > box.height) {
        throw new Error(`the hint is at ${box.top}..${box.bottom} in a ${box.height}px viewport`)
      }
      await hint.getByRole("button", { name: "Change Separator" }).click()
      const select = page.locator("#guide-import-setting-separator:focus")
      await select.waitFor()
      // Smooth scrolling ends after the focus, so wait until the select's centre is on top.
      await page.waitForFunction(
        () => {
          const node = document.getElementById("guide-import-setting-separator")!
          const { left, top, width, height } = node.getBoundingClientRect()
          return document.elementFromPoint(left + width / 2, top + height / 2) === node
        },
        undefined,
        { timeout: 3000 },
      )
      return `hint at ${box.top}..${box.bottom} of ${box.height}px; focus on the separator`
    },
  },
  {
    name: "ImportMapper: a required field put on Not in this file is announced in the status " +
      "line as its name and its error",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const status = page.locator(`${CARD} [data-e2e="import-mapper-status"]`)
      await page.locator("#guide-import-description").selectOption({ value: "" })
      await status.filter({ hasText: /^Description: Choose the column that holds this\.$/ })
        .waitFor()
      if (await page.locator("#guide-import-description-error[aria-live]").count()) {
        throw new Error("the error paragraph is a live region of its own")
      }
      return `status: "${await status.textContent()}"`
    },
  },
  {
    name: "ImportMapper: with no problem left, a re-read keeps No problems for its first 300 ms, " +
      "hides it while placeholders show, and shows it again after",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const clean = page.locator(`${CARD} p`).filter({ hasText: /^No problems in these 6 rows\.$/ })
      // Value date reads every row's date, and Balance after every amount.
      await page.locator("#guide-import-date").selectOption("1")
      await page.locator("#guide-import-amount").selectOption({ value: "" })
      await page.locator("#guide-import-debit").selectOption("9")
      await page.locator("#guide-import-credit").selectOption("9")
      await clean.waitFor()
      // Two changes that end where they started: a re-read that finds the same file.
      // One observer sees every committed state, so a slow host cannot skip one between two reads.
      const states = await page.evaluate(() => {
        const card = document.querySelector("#demo-ImportMapper")!
        const seen: { at: number; busy: boolean; skeleton: boolean; clean: boolean }[] = []
        const snap = () => {
          seen.push({
            at: performance.now(),
            busy: !!card.querySelector('[aria-busy="true"]'),
            skeleton: !!card.querySelector("tbody .animate-pulse"),
            clean: [...card.querySelectorAll("p")]
              .some((p) => p.textContent === "No problems in these 6 rows."),
          })
        }
        return new Promise<typeof seen>((resolve, reject) => {
          const done = () => {
            const last = seen[seen.length - 1]
            return seen.some((s) => s.skeleton) && !last.busy && last.clean
          }
          const observer = new MutationObserver(() => {
            snap()
            if (done()) finish(resolve)
          })
          const finish = (settle: (value: typeof seen) => void) => {
            observer.disconnect()
            clearTimeout(timer)
            settle(seen)
          }
          const timer = setTimeout(() => {
            finish(() => reject(new Error(`no re-read ended: ${JSON.stringify(seen)}`)))
          }, 10_000)
          observer.observe(card, {
            subtree: true,
            childList: true,
            attributes: true,
            characterData: true,
          })
          const select = document.querySelector<HTMLSelectElement>(
            "#guide-import-setting-decimal",
          )!
          for (const value of [".", ","]) {
            select.value = value
            select.dispatchEvent(new Event("change", { bubbles: true }))
          }
          snap()
        })
      })
      const firstSkeleton = states.findIndex((s) => s.skeleton)
      if (firstSkeleton < 0) throw new Error("the placeholders never showed")
      const before = states.slice(0, firstSkeleton).filter((s) => s.busy)
      if (!before.length || before.some((s) => !s.clean)) {
        throw new Error(`No problems was gone before the placeholders: ${JSON.stringify(states)}`)
      }
      if (states.some((s) => s.skeleton && s.clean)) {
        throw new Error("No problems shows beside the placeholders")
      }
      const last = states[states.length - 1]
      if (last.busy || !last.clean) {
        throw new Error("No problems did not come back after the re-read")
      }
      // 290, not 300: a timer never fires early, but the clock rounds and the timer starts in an effect.
      const gap = states[firstSkeleton].at - states.find((s) => s.busy)!.at
      if (gap < 290) throw new Error(`placeholders came ${Math.round(gap)} ms after busy, not 300`)
      return `${states.length} states: ${before.length} busy with No problems for ${
        Math.round(gap)
      } ms, then placeholders, then back`
    },
  },
  {
    name: "ImportMapper at 390 px: every setting's chosen text fits its select, and a long " +
      "description runs to its full 32ch before it wraps",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.locator("#guide-import-reference").waitFor()
      const faults = await page.locator(CARD).evaluate((card) => {
        const found: string[] = []
        for (const select of card.querySelectorAll<HTMLSelectElement>('select[id*="-setting-"]')) {
          const probe = document.createElement("span")
          const style = getComputedStyle(select)
          probe.style.cssText = `font:${style.font};position:absolute;white-space:nowrap`
          probe.textContent = select.selectedOptions[0]?.text ?? ""
          document.body.append(probe)
          const room = select.clientWidth - parseFloat(style.paddingInlineStart) -
            parseFloat(style.paddingInlineEnd)
          if (probe.offsetWidth > room) {
            found.push(`"${probe.textContent}" is ${probe.offsetWidth}px in ${room}px`)
          }
          probe.remove()
        }
        const long = [...card.querySelectorAll("tbody bdi")]
          .find((bdi) => bdi.textContent?.startsWith("HARDWARE STORE"))!
        const full = parseFloat(getComputedStyle(long).maxWidth)
        if (long.clientWidth < full - 1) {
          found.push(`the description is ${long.clientWidth}px wide of its ${full}px`)
        }
        return found
      })
      if (faults.length) throw new Error(faults.join(", "))
      return "every setting's text fits; the long description is 32ch wide"
    },
  },
  ...(["light", "dark"] as const).flatMap((colorScheme) =>
    [390, 1440].map((width): Spec => ({
      name: `ImportMapper at ${width} px in ${colorScheme}: axe finds no violation`,
      pageId: "ui",
      colorScheme,
      run: async (page) => {
        await page.setViewportSize({ width, height: 900 })
        const card = page.locator(CARD)
        await card.scrollIntoViewIfNeeded()
        await page.locator("#guide-import-reference").waitFor()
        const sideways = await page.evaluate(() =>
          document.documentElement.scrollWidth - document.documentElement.clientWidth
        )
        // A guard only: the guide's card clips its overflow, so no mutation made the page scroll.
        if (sideways > 0) throw new Error(`the page scrolls ${sideways}px sideways`)
        return `${await axeCleanIn(page, CARD)}; the page scrolls ${sideways}px sideways`
      },
    }))
  ),
]
