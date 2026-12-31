import type { Locator, Page } from "playwright-core"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"
import { expectClosesWhenFocusLeaves } from "./shared.ts"

/** The card's header, hydrated, with `MenuEscape` mounted beside it. */
const CARD = `#demo-MenuEscape [data-e2e="menu-escape"]`

/** The two menus of the header: each one's summary, or button once hydrated. */
const TRIGGERS = {
  language: `[data-e2e="language-menu"]`,
  phone: `[data-e2e="site-header-menu-button"]`,
} as const

/**
 * Appends the header as the server rendered it, taken from the page's own prerendered HTML, at
 * 390 px. No component ever owns that copy, so only `MenuEscape` can close its menus.
 */
async function serverHeader(page: Page): Promise<Locator> {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(async () => {
    const html = await (await fetch(location.href)).text()
    const parsed = new DOMParser().parseFromString(html, "text/html")
    const header = parsed.querySelector<HTMLElement>(`[data-e2e="menu-escape"]`)
    if (header === null) throw new Error("the prerendered page holds no MenuEscape card")
    header.dataset.e2e = "server-header"
    document.body.append(document.adoptNode(header))
  })
  return page.locator(`[data-e2e="server-header"]`)
}

/** Clicks one of the header's summaries and returns it with its `<details>`, now open. */
async function openMenu(header: Locator, menu: keyof typeof TRIGGERS) {
  const summary = header.locator(`summary${TRIGGERS[menu]}`)
  const details = summary.locator("..")
  await summary.click()
  await expectOpen(details, true, `the ${menu} menu after a click`)
  return { summary, details }
}

async function expectOpen(element: Locator, open: boolean, what: string): Promise<void> {
  const actual = await element.evaluate((node) =>
    (node as HTMLDetailsElement | HTMLDialogElement).open
  )
  if (actual !== open) throw new Error(`${what}: expected ${open ? "open" : "closed"}`)
}

async function expectFocused(element: Locator, what: string): Promise<void> {
  if (!await element.evaluate((node) => node === document.activeElement)) {
    throw new Error(`${what} does not have focus`)
  }
}

export const specs: readonly Spec[] = [
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name: `MenuEscape: axe finds no violation on the card, ${colorScheme}`,
    pageId: "ui",
    colorScheme,
    run: (page) => axeCleanIn(page, "#demo-MenuEscape"),
  })),
  {
    name: "MenuEscape at 390 px: Escape closes a server-rendered language menu and phone menu, " +
      "from an item and from the summary, and focuses that menu's summary",
    pageId: "ui",
    run: async (page) => {
      const header = await serverHeader(page)
      for (const menu of ["language", "phone"] as const) {
        for (const from of ["item", "summary"] as const) {
          const { summary, details } = await openMenu(header, menu)
          const start = from === "item" ? details.locator("a").first() : summary
          await start.focus()
          await expectFocused(start, `the ${menu} menu's ${from}`)
          await page.keyboard.press("Escape")
          await expectOpen(details, false, `the ${menu} menu after Escape on its ${from}`)
          await expectFocused(summary, `the ${menu} menu's summary after Escape on its ${from}`)
        }
      }
      return "both menus closed from an item and from the summary"
    },
  },
  {
    name: "MenuEscape at 320 and 390 px: a server-rendered phone menu closes when Tab or " +
      "Shift+Tab leaves it, and a language menu when Tab does",
    pageId: "ui",
    run: async (page) => {
      const header = await serverHeader(page)
      await header.evaluate((element) => {
        const next = document.createElement("button")
        next.textContent = "After the header"
        element.append(next)
      })
      const language = header.locator(`summary${TRIGGERS.language}`)
      const phone = header.locator(`summary${TRIGGERS.phone}`)
      await expectClosesWhenFocusLeaves(page, {
        menu: phone.locator(".."),
        before: language,
        after: header.getByRole("button", { name: "After the header", exact: true }),
      })

      const { details } = await openMenu(header, "language")
      await details.locator("a").last().focus()
      await page.keyboard.press("Tab")
      await expectOpen(details, false, "the language menu after Tab from its last item")
      await expectFocused(phone, "the control after the language menu")
      return "both menus closed as focus left"
    },
  },
  {
    name: "MenuEscape: Escape with focus outside the open server-rendered menu leaves it open",
    pageId: "ui",
    run: async (page) => {
      const header = await serverHeader(page)
      const details = header.locator(`summary${TRIGGERS.language}`).locator("..")
      const outside = header.locator(`summary${TRIGGERS.phone}`)
      await outside.focus()
      // Opened by script: focus leaving an open menu would close it.
      await details.evaluate((menu) => (menu as HTMLDetailsElement).open = true)
      await page.keyboard.press("Escape")
      await expectOpen(details, true, "the language menu")
      await expectFocused(outside, "the control outside the menu")
      return "stayed open"
    },
  },
  ...(["outside", "inside"] as const).map((place): Spec => ({
    name: `MenuEscape: Escape in a modal dialog ${place} an open server-rendered menu closes ` +
      "the dialog and leaves the menu open",
    pageId: "ui",
    run: async (page) => {
      const header = await serverHeader(page)
      const { details } = await openMenu(header, "language")
      await details.evaluate((menu, inside) => {
        const dialog = document.createElement("dialog")
        dialog.dataset.e2e = "layer"
        dialog.innerHTML = "<button>In the dialog</button>"
        ;(inside ? menu : document.body).append(dialog)
        dialog.showModal()
      }, place === "inside")
      const dialog = page.locator(`dialog[data-e2e="layer"]`)
      await expectFocused(dialog.locator("button"), "the dialog's button")
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "hidden" })
      await expectOpen(details, true, "the menu under the dialog")
      return "only the dialog closed"
    },
  })),
  {
    name: "MenuEscape: an Escape a handler inside the server-rendered menu took leaves it open",
    pageId: "ui",
    run: async (page) => {
      const { summary, details } = await openMenu(await serverHeader(page), "language")
      await details.evaluate((menu) =>
        menu.addEventListener("keydown", (event) => event.preventDefault())
      )
      await summary.focus()
      await page.keyboard.press("Escape")
      await expectOpen(details, true, "the menu")
      return "stayed open"
    },
  },
  {
    name: "MenuEscape: Escape in a disclosure inside the server-rendered menu closes the menu " +
      "only, and leaves a disclosure outside the menu group open",
    pageId: "ui",
    run: async (page) => {
      const { summary, details } = await openMenu(await serverHeader(page), "language")
      await details.evaluate((menu) => {
        for (const [parent, name] of [[menu, "nested"], [document.body, "unrelated"]] as const) {
          const disclosure = document.createElement("details")
          disclosure.dataset.e2e = name
          disclosure.open = true
          disclosure.innerHTML = "<summary>More</summary>"
          parent.append(disclosure)
        }
      })
      const nested = page.locator(`details[data-e2e="nested"]`)
      const unrelated = page.locator(`details[data-e2e="unrelated"]`)
      await unrelated.locator("summary").focus()
      // Focus leaving the menu closed it, so a script opens it again.
      await details.evaluate((menu) => (menu as HTMLDetailsElement).open = true)
      await page.keyboard.press("Escape")
      await expectOpen(unrelated, true, "the disclosure outside the group")
      await expectOpen(details, true, "the menu after Escape in another disclosure")
      await nested.locator("summary").focus()
      await page.keyboard.press("Escape")
      await expectOpen(details, false, "the menu after Escape in its disclosure")
      await expectOpen(nested, true, "the disclosure inside the menu")
      await expectOpen(unrelated, true, "the disclosure outside the group after focus left it")
      await expectFocused(summary, "the menu's own summary")
      return "only the menu closed"
    },
  },
  {
    name: "MenuEscape beside hydrated menus at 390 px: SiteHeader's phone menu and the language " +
      "menu close on Escape with focus on their triggers, and a menu nested in an open " +
      "server-rendered one closes alone",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const card = page.locator(CARD)
      const { summary, details } = await openMenu(card, "phone")
      await details.locator("a").first().focus()
      await page.keyboard.press("Escape")
      await expectOpen(details, false, "the hydrated phone menu")
      await expectFocused(summary, "the hydrated phone menu's summary")

      const trigger = card.locator(`button${TRIGGERS.language}`)
      const menu = card.getByRole("menu")
      await trigger.click()
      await menu.waitFor()
      await page.keyboard.press("Escape")
      await menu.waitFor({ state: "hidden" })
      await expectFocused(trigger, "the hydrated language menu's trigger")

      await trigger.evaluate((button) => {
        const root = button.parentElement
        if (!root) throw new Error("the trigger has no dropdown root")
        const host = document.createElement("details")
        host.name = "pc-menu"
        host.dataset.e2e = "host-menu"
        host.innerHTML = "<summary>Host menu</summary>"
        root.before(host)
        host.append(root)
        host.open = true
      })
      const host = page.locator(`details[data-e2e="host-menu"]`)
      await trigger.click()
      await menu.waitFor()
      await page.keyboard.press("Escape")
      await menu.waitFor({ state: "hidden" })
      await expectOpen(host, true, "the menu around the hydrated one")
      await page.keyboard.press("Escape")
      await expectOpen(host, false, "the menu around it after a second Escape")
      return "each press closed one menu"
    },
  },
]
