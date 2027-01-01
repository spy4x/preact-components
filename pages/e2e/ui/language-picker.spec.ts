import { AxeBuilder } from "@axe-core/playwright"
import type { Locator, Page } from "playwright-core"
import { axeCleanIn, axeCleanPassesIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

/**
 * Starts recording every row of the list inside `root` that becomes selected or busy, which is
 * what a choice does to the demo at once (its load takes 700 ms after). The returned function
 * waits two frames, so a render a key press set off has landed, and hands over the rows recorded
 * since the last call, in order.
 */
async function recordChoices(root: Locator): Promise<() => Promise<string[]>> {
  await root.evaluate((element) => {
    const log: string[] = []
    ;(element as HTMLElement & { choices?: string[] }).choices = log
    new MutationObserver((records) => {
      for (const { target } of records) {
        const row = target as HTMLElement
        if (row.getAttribute("aria-selected") === "true" || row.hasAttribute("aria-busy")) {
          log.push(row.dataset.value ?? "")
        }
      }
    }).observe(element, {
      subtree: true,
      attributeFilter: ["aria-selected", "aria-busy"],
    })
  })
  return () =>
    root.evaluate((element) =>
      new Promise<string[]>((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            resolve((element as HTMLElement & { choices: string[] }).choices.splice(0))
          )
        )
      )
    )
}

/** Throws unless the list chose nothing since the recording started or was last read. */
async function choseNothing(read: () => Promise<string[]>, after: string): Promise<void> {
  const chosen = await read()
  if (chosen.length > 0) throw new Error(`${after} chose ${chosen.join(", ")}`)
}

/**
 * `LanguageDialog` and `LanguagePicker`: a listbox with one tab stop in which the arrow keys move
 * focus only, wrapping at both ends, and Enter chooses; a page that switches language while the
 * dialog stays open with focus on the chosen row; a live region that says the new language in that
 * language; Left and Right swapped in Arabic; rows at least 44 px; and the offline and failure
 * states.
 */
function languagePickerSpecs(): Spec[] {
  /** The open dialog of the LanguageDialog card, and the parts a spec drives. */
  const openDialog = async (page: Page) => {
    const card = page.locator("#demo-LanguageDialog")
    const opener = card.locator(`[data-e2e="language-dialog-open"]`)
    await opener.scrollIntoViewIfNeeded()
    await opener.click()
    const dialog = page.locator(`dialog[data-e2e="language-dialog"]`)
    await dialog.waitFor()
    const focused = page.locator(":focus")
    return {
      opener,
      dialog,
      focused,
      /** The row named `name`, selected or not. */
      option: (name: string | RegExp, selected?: boolean) =>
        dialog.getByRole("option", { name, selected, exact: typeof name === "string" }),
      /** The "Automatic" row, whatever language its name is in. */
      automatic: dialog.locator(`[role="option"][data-value="automatic"]`),
    }
  }
  return [
    {
      name:
        "LanguageDialog: opens on the chosen row; ArrowDown three times moves focus and changes no language; Enter chooses the focused row and the dialog stays open in it with focus on that row; the live region says the language in itself",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        const { dialog, focused, option } = await openDialog(page)
        await option(/^Automatic: .+, like this device/, true).and(focused).waitFor()

        for (const row of await dialog.getByRole("option").all()) {
          const box = await row.boundingBox()
          if (box === null || box.height < 44) throw new Error(`a row is ${box?.height} px tall`)
        }

        const choices = await recordChoices(dialog)
        for (let press = 0; press < 3; press++) await page.keyboard.press("ArrowDown")
        await option("Español", false).and(focused).waitFor()
        await choseNothing(choices, "ArrowDown three times")
        await option(/^Automatic/, true).waitFor()
        await dialog.getByRole("heading", { name: "Language" }).waitFor()

        await page.keyboard.press("Enter")
        // Loading, then the whole card in Spanish, the dialog still open, focus still on the row.
        await dialog.getByRole("heading", { name: "Idioma" }).waitFor()
        await option("Español", true).and(focused).waitFor()
        await dialog.locator(`[role="status"] [lang="es"]`).filter({ hasText: "Español" }).waitFor()
        const chosen = await choices()
        if (chosen.some((row) => row !== "es")) throw new Error(`the list chose ${chosen}`)
        return "three ArrowDowns chose nothing; Enter chose Español"
      },
    },
    {
      name:
        "LanguageDialog: the arrow keys wrap from the first row to the last and back, and Home, End and Right in Arabic move focus without choosing; Tab leaves the list from the focused row and Shift+Tab returns to it; Escape returns focus to the opener",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        const { opener, dialog, focused, option, automatic } = await openDialog(page)
        await automatic.and(focused).waitFor()
        const choices = await recordChoices(dialog)

        // Up from the first row lands on the last; down from the last on the first.
        await page.keyboard.press("ArrowUp")
        await option("العربية", false).and(focused).waitFor()
        await page.keyboard.press("ArrowDown")
        await automatic.and(focused).waitFor()
        await page.keyboard.press("End")
        await option("العربية", false).and(focused).waitFor()
        await page.keyboard.press("Home")
        await automatic.and(focused).waitFor()
        await choseNothing(choices, "ArrowUp, ArrowDown, End and Home")
        await dialog.getByRole("heading", { name: "Language" }).waitFor()

        // Choose Arabic, then Right goes back up the list in a right-to-left page.
        await page.keyboard.press("End")
        await page.keyboard.press("Enter")
        await dialog.getByRole("heading", { name: "اللغة" }).waitFor()
        await option("العربية", true).and(focused).waitFor()
        const direction = await dialog.evaluate((element) => getComputedStyle(element).direction)
        if (direction !== "rtl") throw new Error(`the Arabic dialog runs ${direction}`)
        await choices()
        await page.keyboard.press("ArrowRight")
        await option(/^(简体中文|中文)/, false).and(focused).waitFor()
        await choseNothing(choices, "ArrowRight in Arabic")
        await option("العربية", true).waitFor()

        // The row focus moved to is the list's one tab stop.
        await page.keyboard.press("Tab")
        await dialog.locator(`[data-e2e="language-dialog-done"]`).and(focused).waitFor()
        await page.keyboard.press("Shift+Tab")
        await option(/^(简体中文|中文)/, false).and(focused).waitFor()

        await page.keyboard.press("Escape")
        await dialog.waitFor({ state: "detached" })
        await opener.and(focused).waitFor()
        return "Automatic ↔ العربية wrapped, Right in Arabic moved focus only, Escape back to the opener"
      },
    },
    ...(["light", "dark"] as const).map((colorScheme): Spec => ({
      name: `LanguageDialog: Tab reaches and leaves the fully unavailable list, ${colorScheme}`,
      pageId: "ui",
      colorScheme,
      run: async (page) => {
        const offline = page.locator("#demo-LanguageDialog").getByRole("button", {
          name: "Offline",
        })
        for (const name of ["Language", "اللغة"]) {
          if (name === "اللغة") {
            await offline.click()
            const { dialog, option } = await openDialog(page)
            await option("العربية").click()
            await dialog.getByRole("heading", { name }).waitFor()
            await page.keyboard.press("Escape")
          }
          await offline.click()
          for (const width of [360, 390]) {
            await page.setViewportSize({ width, height: 800 })
            const { dialog, focused, opener } = await openDialog(page)
            const list = dialog.getByRole("listbox", { name })
            const initiallyFocused = await list.and(focused).count()
            await dialog.locator('[data-e2e="language-dialog-done"]').focus()
            await page.keyboard.press("Shift+Tab")
            if (!await list.and(focused).count()) {
              throw new Error("Shift+Tab skipped the offline list")
            }
            if (!initiallyFocused) throw new Error("The offline list did not receive autofocus")
            if (await list.evaluate((element) => getComputedStyle(element).boxShadow === "none")) {
              throw new Error("The offline list has no focus ring")
            }
            if (
              await list.getAttribute("aria-disabled") !== "true" ||
              await list.locator('[role="option"]:disabled[aria-selected="false"]').count() !== 2
            ) {
              throw new Error("Expected a disabled list with two unavailable languages")
            }
            const choices = await recordChoices(list)
            for (const key of ["ArrowDown", "Enter", "Space"]) await page.keyboard.press(key)
            await choseNothing(choices, "Keys on the offline list")
            await axeCleanIn(page, ['dialog[data-e2e="language-dialog"]'])
            await page.keyboard.press("Tab")
            await dialog.locator('[data-e2e="language-dialog-done"]').and(focused).waitFor()
            await page.keyboard.press("Escape")
            await opener.and(focused).waitFor()
          }
        }
        return "The unavailable list is one tab stop in English and Arabic"
      },
    })),
    ...(["light", "dark"] as const).map((colorScheme): Spec => ({
      name:
        `LanguageDialog: axe finds no violation in the open dialog, in Arabic too, ${colorScheme}`,
      pageId: "ui",
      colorScheme,
      run: async (page) => {
        const { dialog, option } = await openDialog(page)
        const english = await axeCleanIn(page, [`dialog[data-e2e="language-dialog"]`])
        await option("العربية").click()
        await dialog.getByRole("heading", { name: "اللغة" }).waitFor()
        await axeCleanIn(page, [`dialog[data-e2e="language-dialog"]`])
        return english
      },
    })),
    {
      name:
        "LanguageButton: names the language in use in itself after a hidden title; Enter opens the dialog, a choice renames the button, Escape and Done return focus to it",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        const card = page.locator("#demo-LanguageButton")
        const focused = page.locator(":focus")
        const dialog = page.locator(`dialog[data-e2e="language-dialog"]`)
        const button = (name: string) =>
          card.getByRole("button", { name, exact: true }).and(
            card.locator(`[data-e2e="language-button"]`),
          )
        await card.scrollIntoViewIfNeeded()
        await button("Language English").locator(`[lang="en"].notranslate`).waitFor()

        await button("Language English").focus()
        await page.keyboard.press("Enter")
        await dialog.getByRole("option", { name: /^Automatic/, selected: true }).and(focused)
          .waitFor()
        await page.keyboard.press("ArrowDown")
        await page.keyboard.press("ArrowDown")
        await page.keyboard.press("Enter")
        await dialog.getByRole("heading", { name: "Sprache" }).waitFor()
        await page.keyboard.press("Escape")
        await dialog.waitFor({ state: "detached" })
        await button("Sprache Deutsch").and(focused).waitFor()

        await button("Sprache Deutsch").click()
        await dialog.getByRole("option", { name: "العربية" }).click()
        await dialog.getByRole("heading", { name: "اللغة" }).waitFor()
        await dialog.locator(`[data-e2e="language-dialog-done"]`).click()
        await dialog.waitFor({ state: "detached" })
        await button("اللغة العربية").and(focused).locator(`[lang="ar"][dir="rtl"]`).waitFor()
        return "Language English → Sprache Deutsch (Escape) → اللغة العربية (Done), focus back each time"
      },
    },
    {
      name:
        "LanguageButton in the page's top-level <header>: with its dialog open, axe (best-practice rules included) finds no nested banner or contentinfo landmark",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-LanguageButton")
        await card.scrollIntoViewIfNeeded()
        // Move the demo's row (the button and the dialog it renders) into a header at the top of
        // the body, as a signed-out page draws it: that header is the page's banner.
        await card.locator(`[data-e2e="language-button"]`).evaluate((button) => {
          const header = document.createElement("header")
          header.id = "e2e-language-header"
          header.append(button.parentElement!)
          document.body.prepend(header)
        })
        const header = page.locator("body > #e2e-language-header")
        await header.locator(`[data-e2e="language-button"]`).click()
        await header.locator(`dialog[data-e2e="language-dialog"]`).getByRole("heading").waitFor()
        const { violations, passes } = await new AxeBuilder({ page })
          .include("body > #e2e-language-header")
          .withTags(["wcag2a", "wcag2aa", "best-practice"])
          .analyze()
        if (violations.length > 0) {
          throw new Error(
            violations.map(({ id, nodes }) =>
              `${id}: ${nodes.map((node) => node.target.join(" ")).join(", ")}`
            ).join(" | "),
          )
        }
        return `${passes.length} rules pass with the dialog open inside the banner`
      },
    },
    ...(["light", "dark"] as const).map((colorScheme): Spec => ({
      name: `LanguageButton: axe finds no violation on the button, in Arabic too, ${colorScheme}`,
      pageId: "ui",
      colorScheme,
      run: async (page) => {
        const card = page.locator("#demo-LanguageButton")
        const opener = card.locator(`[data-e2e="language-button"]`)
        await card.scrollIntoViewIfNeeded()
        // Scan the whole card rather than the button alone: axe-core 4.13's icon-ligature check
        // renders a sole Arabic word left-aligned against its first letter and skips contrast
        // when fewer than three non-ligature nodes in the same font appear first.
        const english = await axeCleanIn(page, ["#demo-LanguageButton"])
        await opener.click()
        const dialog = page.locator(`dialog[data-e2e="language-dialog"]`)
        await dialog.getByRole("option", { name: "العربية" }).click()
        await dialog.getByRole("heading", { name: "اللغة" }).waitFor()
        await page.keyboard.press("Escape")
        await dialog.waitFor({ state: "detached" })
        const passes = await axeCleanPassesIn(page, ["#demo-LanguageButton"])
        const buttonContrast = passes
          .find((rule) => rule.id === "color-contrast")
          ?.nodes.some((node) => node.html.includes("العربية"))
        if (!buttonContrast) {
          throw new Error("axe did not measure colour contrast on the Arabic language button")
        }
        return english
      },
    })),
    {
      name:
        "LanguagePicker: offline, the arrow keys skip the languages that cannot load, both ways, and choose nothing; a failed load names the language in an alert, keeps the old one selected and leaves the live region empty",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-LanguagePicker")
        const focused = page.locator(":focus")
        const option = (name: string | RegExp, selected?: boolean) =>
          card.getByRole("option", { name, selected, exact: typeof name === "string" })
        await card.scrollIntoViewIfNeeded()
        await card.getByRole("button", { name: "Offline" }).click()
        await option(/^Español/).and(page.locator(":disabled")).waitFor()
        await card.getByText("Needs a connection").first().waitFor()

        // English loads on Enter, and the live region says so.
        await option(/^Automatic/, true).focus()
        await page.keyboard.press("ArrowDown")
        await option("English", false).and(focused).waitFor()
        await page.keyboard.press("Enter")
        await option("English", true).and(focused).waitFor()
        await card.locator(`[role="status"] [lang="en"]`).filter({ hasText: "English" }).waitFor()

        // Deutsch fails: an alert names it, English stays selected, focus stays on Deutsch.
        await card.getByRole("button", { name: "Loading fails" }).click()
        await option("English", true).focus()
        await page.keyboard.press("ArrowDown")
        await page.keyboard.press("Enter")
        await card.getByRole("alert").filter({
          hasText: "Couldn't load Deutsch. Check your connection, or reload the page.",
        }).waitFor()
        await option("English", true).waitFor()
        // The live region was cleared when Deutsch began to load, so "English" is not said again.
        await card.locator(`p[role="status"]:empty`).waitFor({ state: "attached" })
        await option("Deutsch", false).and(focused).waitFor()
        // The next row down is Русский and back up is Deutsch: Español and Português (Brasil) are
        // skipped, and neither step chooses.
        const choices = await recordChoices(card.getByRole("listbox"))
        await page.keyboard.press("ArrowDown")
        await option("Русский", false).and(focused).waitFor()
        await page.keyboard.press("ArrowUp")
        await option("Deutsch", false).and(focused).waitFor()
        await choseNothing(choices, "ArrowDown and ArrowUp past the offline rows")
        return "Español and Português (Brasil) skipped both ways; Deutsch failed and English stayed"
      },
    },
    {
      name:
        'LanguagePicker menu: the globe is named "Language: English"; Enter opens it on the first language, checked, Escape closes it and returns focus to the globe, a press outside closes it; rows are 44 px and the menu spans its ancestor less 16 px a side on a phone',
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        const card = page.locator("#demo-LanguagePicker")
        const focused = page.locator(":focus")
        const globe = card.getByRole("button", { name: "Language: English", exact: true })
        const menu = card.getByRole("menu", { name: "Language" })
        await globe.scrollIntoViewIfNeeded()

        await globe.focus()
        await page.keyboard.press("Enter")
        const english = menu.getByRole("menuitemradio", { name: "English", checked: true })
        await english.and(focused).waitFor()
        await menu.getByRole("menuitemradio", { name: "العربية", checked: false }).waitFor()
        const row = await english.boundingBox()
        if (!row || row.height < 44) throw new Error(`row is ${row?.height} px tall, under 44`)
        // On a phone the panel spans its positioned ancestor 16 px in from each side, never
        // shrinking to its text.
        const span = await menu.evaluate((panel) => ({
          panel: panel.getBoundingClientRect().width,
          // `clientWidth`: an absolute panel's `inset-x-4` is measured from the padding box.
          ancestor: (panel as HTMLElement).offsetParent?.clientWidth ?? 0,
        }))
        if (Math.abs(span.panel - (span.ancestor - 32)) > 1) {
          throw new Error(`panel is ${span.panel} px wide in a ${span.ancestor} px ancestor`)
        }

        await page.keyboard.press("Escape")
        await menu.waitFor({ state: "hidden" })
        await globe.and(focused).waitFor()

        await globe.click()
        await menu.waitFor()
        await page.mouse.click(5, 5)
        await menu.waitFor({ state: "hidden" })
        return `Escape back to the globe, outside press closed it, rows ${row.height} px, ` +
          `menu ${span.panel} px in ${span.ancestor} px`
      },
    },
    ...([390, 360] as const).flatMap((width): Spec[] => {
      /**
       * Prepares the phone viewport and returns a helper that places the globe at `top` px below
       * the viewport top, opens the menu and throws unless the page held still and the menu sits
       * on the side `up` names.
       */
      const prepare = async (page: Page, operation: (name: string) => void) => {
        operation("preparing the phone viewport and language picker")
        await page.setViewportSize({ width, height: 900 })
        const card = page.locator("#demo-LanguagePicker")
        const menu = card.getByRole("menu")
        const root = `#demo-LanguagePicker div:has(> [data-e2e="language-menu"])`
        await card.scrollIntoViewIfNeeded()
        const openAt = async (globe: Locator, top: number, up: boolean) => {
          const placed = await globe.evaluate((element, top) => {
            document.documentElement.style.scrollBehavior = "auto"
            scrollBy(0, element.getBoundingClientRect().top - top)
            return element.getBoundingClientRect().top
          }, top)
          if (Math.abs(placed - top) > 1) throw new Error(`globe at ${placed} px, not ${top}`)
          await globe.click()
          await menu.waitFor()
          const at = await menu.evaluate((element) => {
            const panel = element as HTMLElement
            const box = panel.getBoundingClientRect()
            const trigger = panel.previousElementSibling!.getBoundingClientRect()
            const ancestor = panel.offsetParent!.getBoundingClientRect()
            return {
              globe: trigger.top,
              marked: panel.hasAttribute("data-opens-up"),
              gap: box.top >= trigger.bottom ? box.top - trigger.bottom : trigger.top - box.bottom,
              below: box.top >= trigger.bottom,
              top: box.top,
              bottom: box.bottom,
              viewport: document.documentElement.clientHeight,
              start: box.left - ancestor.left,
              end: ancestor.right - box.right,
              translate: panel.style.translate,
            }
          })
          const where = JSON.stringify(at)
          if (Math.abs(at.globe - top) > 1) throw new Error(`opening scrolled the page: ${where}`)
          if (at.below === up || at.marked !== up || Math.abs(at.gap - 8) > 1) {
            throw new Error(`expected the menu 8 px ${up ? "above" : "below"} the globe: ${where}`)
          }
          if (at.top < 0 || at.bottom > at.viewport) throw new Error(`menu off screen: ${where}`)
          if (Math.abs(at.start - 16) > 1 || Math.abs(at.end - 16) > 1 || at.translate !== "") {
            throw new Error(`menu not 16 px in from each side, unshifted: ${where}`)
          }
        }
        // The globe's bottom 16 px above the viewport's: the menu fits only above it.
        const nearBottom = 900 - 44 - 16
        return { card, menu, root, openAt, nearBottom }
      }
      return [
        {
          name:
            `LanguagePicker menu on a ${width} px phone (#2156): in English opens 8 px above the globe near the bottom of the viewport and 8 px below it near the top, before and after, never scrolling the page; inside the viewport, 16 px in from each side of its ancestor`,
          pageId: "ui",
          run: async (page, operation) => {
            const { card, menu, root, openAt, nearBottom } = await prepare(page, operation)
            const close = async () => {
              operation("closing the English menu")
              await page.keyboard.press("Escape")
              await menu.waitFor({ state: "hidden" })
            }
            const english = card.getByRole("button", { name: "Language: English", exact: true })
            operation("opening the English menu near the top")
            await openAt(english, 200, false)
            await close()
            operation("opening the English menu near the bottom")
            await openAt(english, nearBottom, true)
            operation("axe on the English menu")
            const axe = await axeCleanIn(page, [root])
            await close()
            operation("reopening the English menu near the top")
            await openAt(english, 200, false)
            await close()
            return `down, up, down again; ${axe} with the menu open upward`
          },
        },
        {
          name:
            `LanguagePicker menu on a ${width} px phone (#2156): in Arabic opens 8 px above the globe near the bottom of the viewport, never scrolling the page; inside the viewport, 16 px in from each side of its ancestor`,
          pageId: "ui",
          run: async (page, operation) => {
            const { card, root, openAt, nearBottom } = await prepare(page, operation)
            operation("switching to Arabic")
            await card.getByRole("option", { name: "العربية" }).click()
            const arabic = card.getByRole("button", { name: "اللغة: العربية", exact: true })
            operation("opening the Arabic menu near the bottom")
            await openAt(arabic, nearBottom, true)
            operation("axe on the Arabic menu")
            const axe = await axeCleanIn(page, [root])
            return `up in Arabic; ${axe} with the menu open upward`
          },
        },
      ]
    }),
    {
      name:
        "LanguagePicker menu: at 320 px the open panel sits under its globe, inside the header bar around it",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 320, height: 900 })
        const card = page.locator("#demo-LanguagePicker")
        const globe = card.getByRole("button", { name: "Language: English", exact: true })
        const menu = card.getByRole("menu", { name: "Language" })
        await globe.scrollIntoViewIfNeeded()
        await globe.click()
        await menu.waitFor()
        const found = await menu.evaluate((panel, trigger) => {
          const box = (element: Element | null) => element?.getBoundingClientRect()
          const bar = box((panel as HTMLElement).offsetParent)
          const barIsMarked = (panel as HTMLElement).offsetParent?.matches(
            `[data-e2e="language-menu-bar"]`,
          )
          const globeBox = box(document.querySelector(trigger))
          const p = box(panel)
          const parent = (panel as HTMLElement).offsetParent
          return {
            barIsMarked,
            parent: parent &&
              `${parent.tagName} id=${parent.id} e2e=${parent.getAttribute("data-e2e")}`,
            bar,
            globe: globeBox,
            panel: p,
          }
        }, `#demo-LanguagePicker [data-e2e="language-menu"]`)
        const { bar, globe: g, panel } = found
        if (!found.barIsMarked || !bar || !g || !panel) {
          throw new Error(`the panel's offsetParent is ${found.parent}, not the language-menu-bar`)
        }
        if (panel.top < g.bottom - 1) {
          throw new Error(`panel top ${panel.top} is above globe bottom ${g.bottom}`)
        }
        if (panel.left < bar.left - 1 || panel.right > bar.right + 1) {
          throw new Error(
            `panel ${panel.left}..${panel.right} is outside the bar ${bar.left}..${bar.right}`,
          )
        }
        return `panel ${panel.left}..${panel.right} px in bar ${bar.left}..${bar.right}, top ${panel.top} under globe bottom ${g.bottom}`
      },
    },
    ...(["light", "dark"] as const).map((colorScheme): Spec => ({
      name:
        `LanguagePicker menu: axe finds no violation in the open menu, in Arabic too, where it lines up with the globe's left edge, ${colorScheme}`,
      pageId: "ui",
      colorScheme,
      run: async (page) => {
        const card = page.locator("#demo-LanguagePicker")
        const root = `#demo-LanguagePicker div:has(> [data-e2e="language-menu"])`
        const menu = card.getByRole("menu")
        await card.scrollIntoViewIfNeeded()
        await card.getByRole("button", { name: "Language: English", exact: true }).click()
        await menu.waitFor()
        const english = await axeCleanIn(page, [root])
        await page.keyboard.press("Escape")

        await card.getByRole("option", { name: "العربية" }).click()
        const globe = card.getByRole("button", { name: "اللغة: العربية", exact: true })
        await globe.click()
        await menu.getByRole("menuitemradio", { name: "العربية", checked: true }).waitFor()
        await axeCleanIn(page, [root])
        const [trigger, panel] = [await globe.boundingBox(), await menu.boundingBox()]
        if (!trigger || !panel || Math.abs(trigger.x - panel.x) > 1) {
          throw new Error(`panel starts at ${panel?.x}, globe at ${trigger?.x}`)
        }
        return english
      },
    })),
  ]
}

export const specs: readonly Spec[] = [
  ...languagePickerSpecs(),
]
