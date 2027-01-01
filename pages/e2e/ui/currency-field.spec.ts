import type { Locator, Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"

const DIALOG = `dialog[data-e2e="guide-currency-dialog"]`

/** Resolves after two frames, so a render a focus or a key set off has been painted. */
const twoFrames = (page: Page) =>
  page.evaluate(() =>
    new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
  )

/**
 * Opens the CurrencyField card's dialog, on a phone held sideways unless told otherwise, waits for
 * `autofocus` to put focus on its field, and returns the field.
 */
async function openCurrencyDialog(
  page: Page,
  viewport = { width: 640, height: 360 },
): Promise<{ dialog: Locator; field: Locator }> {
  await page.setViewportSize(viewport)
  const opener = page.locator(`#demo-CurrencyField [data-e2e="currency-dialog-open"]`)
  await opener.scrollIntoViewIfNeeded()
  await opener.click()
  const dialog = page.locator(DIALOG)
  await dialog.waitFor()
  const field = dialog.getByRole("combobox", { name: "Default currency" })
  await page.waitForFunction(
    (selector) =>
      document.activeElement?.getAttribute("role") === "combobox" &&
      document.activeElement.closest(selector) !== null,
    DIALOG,
  )
  await twoFrames(page)
  return { dialog, field }
}

/** Waits until `field` says its list is open. */
const listOpens = (page: Page, field: Locator) =>
  field.and(page.locator(`[aria-expanded="true"]`)).waitFor()

/** Focus on the field opened nothing, read after two frames so a pending render has shown. */
async function staysClosed(page: Page, field: Locator) {
  await field.and(page.locator(":focus")).waitFor()
  await twoFrames(page)
  const expanded = await field.getAttribute("aria-expanded")
  if (expanded !== "false") throw new Error(`focus opened the list (aria-expanded ${expanded})`)
}

/** Scroll positions of the modal body, the page and the field's popup, with the popup's active row. */
function scrolls(page: Page) {
  return page.evaluate((selector) => {
    const dialog = document.querySelector(selector)!
    const body = dialog.querySelector(":scope > div")!
    const input = dialog.querySelector(`[role="combobox"]`)!
    const list = document.getElementById(input.getAttribute("aria-controls")!)!
    const active = document.getElementById(input.getAttribute("aria-activedescendant") ?? "")
    const box = list.getBoundingClientRect()
    const row = active?.getBoundingClientRect()
    const shownTop = body.getBoundingClientRect().top + body.clientTop
    const shownBottom = shownTop + body.clientHeight
    return {
      dialogTop: body.scrollTop,
      dialogScrolls: body.scrollHeight > body.clientHeight,
      pageY: globalThis.scrollY,
      listTop: list.scrollTop,
      rowHeight: row?.height ?? 0,
      listHeight: list.clientHeight,
      rowInList: row !== undefined && row.top >= box.top - 1 && row.bottom <= box.bottom + 1,
      rowInDialog: row !== undefined && row.top >= shownTop - 1 && row.bottom <= shownBottom + 1,
      row: row ? `${Math.round(row.top)}–${Math.round(row.bottom)}` : "none",
      shown: `${Math.round(shownTop)}–${Math.round(shownBottom)}`,
    }
  }, DIALOG)
}

/**
 * `CurrencyField` with `autoFocus` in a `Modal`: the focus the dialog gives it on open leaves the
 * list closed and the dialog where it was; typing, ArrowDown or a click opens the list, and so does
 * a later Tab back in. Opening the list scrolls neither the dialog nor the page; arrowing through
 * it scrolls the popup, and the dialog just enough to show the highlighted row.
 */
function dialogSpecs(): Spec[] {
  const shownInDialog = (viewport: { width: number; height: number }, presses: number): Spec => ({
    name: `CurrencyField in a Modal at ${viewport.width}×${viewport.height}: ${presses} ` +
      `ArrowDowns in the open list scroll the dialog to keep the highlighted row inside it`,
    pageId: "ui",
    run: async (page) => {
      const { field } = await openCurrencyDialog(page, viewport)
      await field.press("ArrowDown")
      await listOpens(page, field)
      await twoFrames(page)
      for (let press = 0; press < presses; press++) await field.press("ArrowDown")
      await twoFrames(page)
      const walked = await scrolls(page)
      const wrong = [
        !walked.rowInList && "the highlighted row is outside the popup",
        !walked.rowInDialog && `the row at ${walked.row}px is outside the dialog's ${walked.shown}`,
      ].filter(Boolean)
      if (wrong.length) throw new Error(wrong.join("; "))
      return `row ${walked.row}px in dialog ${walked.shown}, dialog at ${walked.dialogTop}px`
    },
  })
  const opensOn = (how: string, act: (field: Locator) => Promise<void>): Spec => ({
    name: `CurrencyField with autoFocus in a Modal: ${how} opens the list the dialog opened closed`,
    pageId: "ui",
    run: async (page) => {
      const { field } = await openCurrencyDialog(page)
      await act(field)
      await listOpens(page, field)
    },
  })
  return [
    {
      name: "CurrencyField with autoFocus in a Modal: the dialog opens with the field focused, " +
        "its list closed and the dialog unscrolled, and axe finds no violation in it",
      pageId: "ui",
      run: async (page) => {
        const { field } = await openCurrencyDialog(page)
        const expanded = await field.getAttribute("aria-expanded")
        if (expanded !== "false") throw new Error(`the list opened on focus (${expanded})`)
        const { dialogTop } = await scrolls(page)
        if (dialogTop !== 0) throw new Error(`the dialog scrolled to ${dialogTop}px on open`)
        return await axeCleanIn(page, DIALOG)
      },
    },
    opensOn("ArrowDown", (field) => field.press("ArrowDown")),
    opensOn("a click on the input", (field) => field.click()),
    {
      name: "CurrencyField with autoFocus in a Modal: typing opens the list the dialog opened " +
        "closed, filtered to the query",
      pageId: "ui",
      run: async (page) => {
        const { dialog, field } = await openCurrencyDialog(page)
        await field.pressSequentially("bitc")
        await listOpens(page, field)
        await dialog.getByRole("option").first().filter({ hasText: "Bitcoin" }).waitFor()
        const count = await dialog.getByRole("option").count()
        if (count !== 1) throw new Error(`"bitc" left ${count} options, not 1`)
      },
    },
    {
      name: "CurrencyField with autoFocus in a Modal: Tab back into the field after leaving it " +
        "leaves the list closed, like every focus",
      pageId: "ui",
      run: async (page) => {
        const { dialog, field } = await openCurrencyDialog(page)
        await field.press("Shift+Tab")
        await dialog.getByRole("button", { name: "Close" }).and(page.locator(":focus")).waitFor()
        await page.keyboard.press("Tab")
        await staysClosed(page, field)
      },
    },
    {
      name: "CurrencyField in a scrollable Modal: ArrowUp opens the list on its last row, which " +
        "the popup scrolls to while the dialog stays where it was, though the row is below it",
      pageId: "ui",
      run: async (page) => {
        const { field } = await openCurrencyDialog(page)
        const before = await scrolls(page)
        await field.press("ArrowUp")
        await listOpens(page, field)
        await twoFrames(page)
        const opened = await scrolls(page)
        const wrong = [
          opened.dialogTop !== before.dialogTop &&
          `the dialog scrolled on open, ${before.dialogTop} to ${opened.dialogTop}px`,
          opened.listTop === 0 && "the popup did not scroll to its last row",
          !opened.rowInList && "the highlighted row is outside the popup",
          opened.rowInDialog &&
          `the row at ${opened.row}px fits the dialog, so this proves nothing`,
        ].filter(Boolean)
        if (wrong.length) throw new Error(wrong.join("; "))
        return `popup at ${opened.listTop}px, row ${opened.row}px below the dialog's ${opened.shown}`
      },
    },
    shownInDialog({ width: 390, height: 844 }, 9),
    shownInDialog({ width: 640, height: 360 }, 2),
    {
      name: "CurrencyField in a scrollable Modal: ArrowDown past the popup's bottom scrolls the " +
        "popup to keep the row in view, the dialog did not scroll on open, and the page never does",
      pageId: "ui",
      run: async (page) => {
        const { field } = await openCurrencyDialog(page)
        const before = await scrolls(page)
        await field.press("ArrowDown")
        await listOpens(page, field)
        await twoFrames(page)
        const opened = await scrolls(page)
        if (!opened.dialogScrolls) {
          throw new Error(
            "the open list does not make the dialog scrollable, so this proves nothing",
          )
        }
        const steps = Math.ceil(opened.listHeight / opened.rowHeight) + 2
        for (let step = 0; step < steps; step++) await field.press("ArrowDown")
        await twoFrames(page)
        const walked = await scrolls(page)
        const moved = [
          opened.dialogTop !== before.dialogTop && `the dialog scrolled on open, ` +
            `${before.dialogTop} to ${opened.dialogTop}px`,
          !walked.rowInDialog &&
          `the row at ${walked.row}px is outside the dialog's ${walked.shown}`,
          walked.pageY !== before.pageY && `the page scrolled ${before.pageY} to ${walked.pageY}px`,
          walked.listTop <= opened.listTop && `the popup stayed at ${walked.listTop}px`,
          !walked.rowInList && "the highlighted row is outside the popup",
        ].filter(Boolean)
        if (moved.length) throw new Error(moved.join("; "))
        return `popup ${opened.listTop} to ${walked.listTop}px after ${steps} presses`
      },
    },
  ]
}

/** The element's visible characters, ordered by where they are painted from left to right. */
function paintedText(element: Element): string {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  const characters: { character: string; left: number }[] = []
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const value = node.textContent ?? ""
    for (let index = 0; index < value.length; index++) {
      const character = value[index]
      if (/[\u200e\u200f\u2068\u2069]/.test(character)) continue
      range.setStart(node, index)
      range.setEnd(node, index + 1)
      characters.push({ character, left: range.getBoundingClientRect().left })
    }
  }
  return characters.sort((a, b) => a.left - b.left).map(({ character }) => character).join("")
    .replaceAll("\u00a0", " ")
}

/**
 * `CurrencyField` finds a currency by its name, its code or its symbol and Enter picks the
 * highlighted match (the unit tests prove the order); `MoneyInput` reads a coin's own decimals and
 * refuses one decimal too many; `MoneyDisplay`'s signed amounts pass axe's contrast check in both
 * palettes, on a phone and on a desktop, and its Arabic dollar amounts keep `US$` whole.
 */
function currencySpecs(): Spec[] {
  const rewards = (width: number, colorScheme: "light" | "dark"): Spec => ({
    name: `CurrencyField rewards at ${width} px: the long code fits and clearing requires a choice`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      await page.setViewportSize({ width, height: 844 })
      const card = page.locator("#demo-CurrencyField")
      const field = card.getByRole("combobox", { name: "Rewards currency" })
      const selected = "Reward points (REWARDPTS)"
      const missing = [
        !await field.and(page.locator(`[aria-required="true"]`)).count() && "required field",
        !await field.isVisible() || await field.inputValue() !== selected ? selected : null,
      ].filter(Boolean)
      if (missing.length) throw new Error(`Missing ${missing.join(", ")}`)
      if (await field.evaluate((input) => input.scrollWidth > input.clientWidth)) {
        throw new Error(`The closed field clips ${selected}`)
      }
      await card.getByRole("button", { name: "Clear currency" }).click()
      await field.and(page.locator(":invalid")).waitFor()
      await field.press("ArrowDown")
      const first = card.getByRole("option").first()
      await first.waitFor()
      const code = await first.getByText("REWARDPTS", { exact: true }).boundingBox()
      const name = await first.getByText("Reward points", { exact: true }).boundingBox()
      if (!code || !name || code.x + code.width > name.x || name.x + name.width > width) {
        throw new Error("Reward points and its code must fit side by side")
      }
      await field.press("Enter")
      await field.and(page.locator(":valid")).waitFor()
      if (await field.inputValue() !== selected) throw new Error("Enter did not select points")
      await card.getByText("code: (none)", { exact: true }).waitFor()
      return await axeCleanIn(page, "#demo-CurrencyField")
    },
  })
  const pick = (query: string, name = "Euro", code = "EUR"): Spec => ({
    name: `CurrencyField: typing "${query}" finds ${name} and Enter picks it`,
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-CurrencyField")
      const field = card.getByRole("combobox", { name: "Account currency" })
      await field.fill(query)
      await card.getByRole("option").first().filter({ hasText: name }).waitFor()
      await field.press("Enter")
      await card.getByText(`code: ${code}`, { exact: true }).waitFor()
      const shown = await field.inputValue()
      const expected = `${name} (${code})`
      if (shown !== expected) throw new Error(`the field reads "${shown}", not "${expected}"`)
    },
  })
  const contrast = (colorScheme: "light" | "dark", width: number): Spec => ({
    name: `MoneyDisplay at ${width} px in the ${colorScheme} palette: axe finds no violation in ` +
      "the signed and negative amounts, text colour contrast included",
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      await page.setViewportSize({ width, height: 900 })
      const table = page.locator(`[data-e2e="money-display-table"]`)
      await table.scrollIntoViewIfNeeded()
      const signed = await table.locator(".text-success, .text-danger").count()
      if (signed !== 6) throw new Error(`${signed} toned amounts, not 6`)
      return await axeCleanIn(page, `[data-e2e="money-display-table"]`)
    },
  })
  return [
    {
      name: "CurrencyField on a right-to-left page at 390 px: the AUD row paints A$ and the BRL " +
        "row R$, letter first, not $A and $R",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        // What `?dir=rtl` does on load (`pages/src/+main.tsx`), on a page that is already hydrated.
        await page.evaluate(() => document.documentElement.dir = "rtl")
        const card = page.locator("#demo-CurrencyField")
        const field = card.getByRole("combobox", { name: "Account currency" })
        const painted: string[] = []
        for (const [query, code, symbol] of [["aud", "AUD", "A$"], ["brl", "BRL", "R$"]]) {
          await field.fill(query)
          const row = card.getByRole("option").first().filter({ hasText: code })
          await row.waitFor()
          const shown = await row.locator(`[aria-hidden="true"]`).last().evaluate(paintedText)
          if (shown !== symbol) throw new Error(`${code} paints "${shown}", not "${symbol}"`)
          painted.push(`${code} ${shown}`)
        }
        return painted.join(", ")
      },
    },
    {
      name: "MoneyDisplay in Arabic at 390 px: US$ is painted whole, with the sign on the number",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        const selector = `[data-e2e="money-display-arabic"]`
        const amounts = page.locator(`${selector} > span`)
        await amounts.first().waitFor()
        const painted: string[] = []
        for (const amount of await amounts.all()) painted.push(await amount.evaluate(paintedText))
        const shown = painted.join(", ")
        const expected = "US$ 1,234.50, US$ -54.20, US$ +54.20"
        if (shown !== expected) throw new Error(`painted "${shown}", not "${expected}"`)
        const axe = await axeCleanIn(page, selector)
        await amounts.first().evaluate((element) => {
          element.append(" · 12%")
          element.normalize()
        })
        const beside = await amounts.first().evaluate(paintedText)
        if (beside !== "12% · US$ 1,234.50") throw new Error(`with text after it: "${beside}"`)
        return `${shown}; ${beside}; axe: ${axe}`
      },
    },
    {
      name: "MoneyDisplay in mixed direction at 390 px: -€84.20 keeps its minus on the left on " +
        "an RTL page and Arabic EGP keeps trailing text on the right on an LTR page",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        const egp = page.locator(`[data-e2e="money-display-egp-ltr"]`)
        await egp.waitFor()
        const egpShown = await egp.evaluate(paintedText)
        if (!egpShown.endsWith("· 12%")) {
          throw new Error(`Arabic EGP on LTR page paints "${egpShown}", not ending with "· 12%"`)
        }
        const axe = await axeCleanIn(page, `[data-e2e="money-display-egp-ltr"]`)
        const eurCell = page.locator(`[data-e2e="money-display-table"] tbody tr`)
          .filter({ has: page.locator("th", { hasText: "signed −" }) })
          .locator("td").last().locator("span")
        await eurCell.scrollIntoViewIfNeeded()
        let eurShown: string
        await page.evaluate(() => document.documentElement.dir = "rtl")
        try {
          await twoFrames(page)
          eurShown = await eurCell.evaluate(paintedText)
        } finally {
          await page.evaluate(() => document.documentElement.dir = "ltr")
        }
        if (eurShown !== "-€84.20") {
          throw new Error(`-€84.20 on RTL page paints "${eurShown}", not "-€84.20"`)
        }
        return `${eurShown}; ${egpShown}; axe: ${axe}`
      },
    },
    rewards(390, "light"),
    rewards(1440, "dark"),
    pick("euro"),
    pick("eur"),
    pick("€"),
    pick("R$", "Brazilian Real", "BRL"),
    {
      name: "CurrencyField in a Field: the input is named by the Field's label, with no aria-label",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-CurrencyField")
        const field = card.getByRole("combobox", { name: "Account currency", exact: true })
        await field.waitFor()
        const own = await field.getAttribute("aria-label")
        if (own !== null) throw new Error(`the input carries aria-label="${own}"`)
      },
    },
    {
      name: "CurrencyField: with nothing typed, the recent codes come first in their order",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-CurrencyField")
        const field = card.getByRole("combobox", { name: "Account currency" })
        await field.focus()
        await field.press("ArrowDown")
        const options = card.getByRole("option")
        await options.first().waitFor()
        const first = await options.evaluateAll((rows) =>
          rows.slice(0, 3).map((row) => row.textContent?.slice(0, 3))
        )
        if (first.join() !== "EUR,USD,THB") throw new Error(`the list starts ${first.join()}`)
      },
    },
    {
      name: "CurrencyField: shows a Recent group for empty queries and keeps search results flat",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-CurrencyField")
        const field = card.getByRole("combobox", { name: "Account currency" })
        await field.focus()
        await field.press("ArrowDown")
        const listbox = card.getByRole("listbox")
        const group = listbox.getByRole("group", { name: "Recent" })
        await group.waitFor()
        const groupCount = await listbox.getByRole("group").count()
        if (groupCount !== 1) throw new Error(`expected 1 group, saw ${groupCount}`)
        const recentCodes = await group.getByRole("option").evaluateAll((rows) =>
          rows.map((row) => row.textContent?.slice(0, 3))
        )
        if (recentCodes.join() !== "EUR,USD,THB") {
          throw new Error(`Recent group has ${recentCodes.join()}, not EUR,USD,THB`)
        }
        const total = await listbox.getByRole("option").count()
        if (total <= recentCodes.length) {
          throw new Error(`expected ungrouped options outside Recent, saw ${total} total`)
        }
        await field.fill("eur")
        await listbox.getByRole("option").first().filter({ hasText: "Euro" }).waitFor()
        const searchGroups = await listbox.getByRole("group").count()
        if (searchGroups !== 0) {
          throw new Error(`search kept ${searchGroups} group(s), expected a flat list`)
        }
        const headingWhileSearching = await listbox.getByRole("presentation")
          .filter({ hasText: "Recent" }).count()
        if (headingWhileSearching !== 0) {
          throw new Error(`search still showed ${headingWhileSearching} Recent heading(s)`)
        }
        await field.fill("")
        await group.waitFor()
      },
    },
    {
      name: "CurrencyField: ArrowDown, ArrowUp and Enter skip the Recent heading and keep the " +
        "closed field free of it",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-CurrencyField")
        const field = card.getByRole("combobox", { name: "Account currency" })
        await field.focus()
        await field.press("ArrowDown")
        await card.getByRole("group", { name: "Recent" }).waitFor()
        const activeCode = () =>
          field.evaluate((input) => {
            const active = document.getElementById(
              input.getAttribute("aria-activedescendant") ?? "",
            )
            return active
              ? { role: active.getAttribute("role"), code: active.textContent?.slice(0, 3) }
              : null
          })
        const first = await activeCode()
        if (first?.role !== "option" || first.code !== "EUR") {
          throw new Error(`first ArrowDown activated ${JSON.stringify(first)}, not option EUR`)
        }
        await field.press("ArrowDown")
        const second = await activeCode()
        if (second?.role !== "option" || second.code !== "USD") {
          throw new Error(`second ArrowDown activated ${JSON.stringify(second)}, not option USD`)
        }
        await field.press("ArrowUp")
        const back = await activeCode()
        if (back?.role !== "option" || back.code !== "EUR") {
          throw new Error(`ArrowUp activated ${JSON.stringify(back)}, not option EUR`)
        }
        await field.press("Enter")
        await card.getByText("code: EUR", { exact: true }).waitFor()
        const shown = await field.inputValue()
        if (shown !== "Euro (EUR)") {
          throw new Error(`the closed field reads "${shown}", not "Euro (EUR)"`)
        }
      },
    },
    {
      name:
        "CurrencyField at 390 px: the open Recent group passes axe with no horizontal overflow " +
        "in LTR and RTL",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        const card = page.locator("#demo-CurrencyField")
        const field = card.getByRole("combobox", { name: "Account currency" })
        await field.scrollIntoViewIfNeeded()
        await field.click()
        await card.getByRole("group", { name: "Recent" }).waitFor()
        await twoFrames(page)
        await page.addStyleTag({
          content: `[class*="bg-[radial-gradient(var(--color-border-subtle)_1px"] ` +
            `{ background-image: none !important; }`,
        })
        const checkOverflow = async (dir: "ltr" | "rtl") => {
          const overflow = await field.evaluate((input) => {
            const list = document.getElementById(input.getAttribute("aria-controls")!)!
            return {
              list: list.scrollWidth > list.clientWidth + 1,
              page: document.documentElement.scrollWidth > globalThis.innerWidth + 1,
            }
          })
          if (overflow.list || overflow.page) {
            throw new Error(`horizontal overflow in ${dir}: ${JSON.stringify(overflow)}`)
          }
        }
        await checkOverflow("ltr")
        const ltr = await axeCleanIn(page, [
          "#guide-currency",
          '#guide-currency-listbox [role="group"]',
        ])
        await page.evaluate(() => document.documentElement.dir = "rtl")
        await twoFrames(page)
        await checkOverflow("rtl")
        // In RTL, headless Chromium's classic left-side scrollbar (`clientLeft === 16`) causes
        // axe-core to report the listbox group heading and codes as partially obscured; LTR above
        // already verifies full axe + colour contrast on the open Recent group, and RTL checks
        // overflow plus axe on the input.
        const rtl = await axeCleanIn(page, "#guide-currency")
        return `LTR ${ltr}, RTL ${rtl}`
      },
    },
    {
      name: "CurrencyField: a word only in an option's note finds nothing, though the note shows",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-CurrencyField")
        const field = card.getByRole("combobox", { name: "Account currency" })
        await field.fill("bitcoin")
        await card.getByRole("option").filter({ hasText: "No exchange rate" }).waitFor()
        await field.fill("exchange")
        await card.getByText("No currency matches “exchange”", { exact: false }).waitFor()
        const left = await card.getByRole("option").count()
        if (left !== 0) throw new Error(`"exchange" left ${left} options, not 0`)
      },
    },
    {
      name: "CurrencyField without autoFocus: Tab into the field leaves its list closed",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-CurrencyField")
        const field = card.getByRole("combobox", { name: "Account currency" })
        await card.locator(`[data-e2e="currency-value"]`).click()
        await card.getByRole("combobox", { name: "Rewards currency" }).focus()
        await page.keyboard.press("Shift+Tab")
        await field.and(page.locator(":focus")).waitFor()
        await staysClosed(page, field)
      },
    },
    {
      name: "MoneyInput: BTC with 8 decimals shows one satoshi, names BTC in the field, and " +
        "refuses a ninth decimal with its own message",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-MoneyInput")
        const coin = card.locator("#guide-money-btc")
        const shown = await coin.inputValue()
        if (!/^0[.,]00000001$/.test(shown)) throw new Error(`the field reads "${shown}"`)
        await card.locator("#guide-money-btc-currency").getByText("BTC").waitFor()
        const decimal = shown[1]
        await coin.fill(`0${decimal}000000001`)
        await card.getByText("BTC takes up to 8 decimal places", { exact: true }).waitFor()
        if (await coin.getAttribute("aria-invalid") !== "true") {
          throw new Error(`the field is not marked invalid`)
        }
      },
    },
    {
      name: "MoneyInput: a yen amount with decimals says JPY takes whole amounts only",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-MoneyInput")
        await card.locator("#guide-money-jpy").fill("0.5")
        await card.getByText("JPY takes whole amounts only", { exact: true }).waitFor()
      },
    },
    contrast("light", 390),
    contrast("light", 1440),
    contrast("dark", 390),
    contrast("dark", 1440),
  ]
}

export const specs: readonly Spec[] = [
  ...currencySpecs(),
  ...dialogSpecs(),
]
