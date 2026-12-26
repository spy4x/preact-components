import type { Locator, Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { beforeAndAfterHydration, filterBarCard } from "./shared.ts"

/** FilterBar: each control's onChange, the menus' keys, the chips' focus, the phone layout, axe. */
function filterBarSpecs(): Spec[] {
  const axeSpec = (colorScheme: "light" | "dark"): Spec => ({
    name: `FilterBar: the bar and its open Tags menu pass axe, ${colorScheme}`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      const bar = filterBarCard(page)
      await bar.tags.click()
      await bar.tagsMenu.waitFor()
      await axeCleanIn(page, `#demo-FilterBar [role="search"]`)
    },
  })
  return [
    {
      name: "FilterBar: delayed search keeps and sends text typed before hydration once",
      pageId: "ui",
      run: async (page) => {
        const bar = filterBarCard(page)
        let typed = false
        await beforeAndAfterHydration(page, async () => {
          if (typed) return
          typed = true
          await bar.search.fill("plan ")
        })
        await bar.stateHas("q: plan ·")
        if (await bar.search.inputValue() !== "plan ") throw new Error("early text changed")
        await bar.card.locator('[data-searches="1"]').waitFor()
        // Composition may already have started when the listeners attached.
        await bar.search.evaluate((el) => {
          const input = el as HTMLInputElement
          input.value = "東京"
          el.dispatchEvent(new CompositionEvent("compositionend"))
        })
        await bar.stateHas("q: 東京 ·")
      },
    },
    ...[true, false].map((delayed): Spec => ({
      name: `FilterBar: ${
        delayed ? "delayed" : "immediate"
      } search sends only the finished word once`,
      pageId: "ui",
      run: async (page) => {
        const bar = filterBarCard(page)
        const field = page.getByRole("searchbox", {
          name: delayed ? "Search notes" : "Search activity",
        })
        const count = bar.card.locator("[data-searches]").filter({ has: field })
        const input = bar.card.locator("input").and(field)
        await page.clock.install()
        await page.clock.pauseAt(Date.now() + 60_000)
        try {
          // Even without a start event, composing input must stay local until cancellation.
          await input.evaluate((el) => {
            const field = el as HTMLInputElement
            field.value = "k"
            field.dispatchEvent(new InputEvent("input", { isComposing: true }))
          })
          await page.clock.runFor(301)
          if (await count.getAttribute("data-searches") !== "0") throw new Error("sent a fragment")
          await input.evaluate((el) => {
            const field = el as HTMLInputElement
            field.value = ""
            field.dispatchEvent(new CompositionEvent("compositionend"))
          })
          if (delayed) await input.fill("pending")
          await input.dispatchEvent("compositionstart")
          await page.clock.runFor(301)
          await input.evaluate((el) => {
            const field = el as HTMLInputElement
            field.value = "ka"
            field.dispatchEvent(new InputEvent("input"))
          })
          await input.press("Enter")
          await page.clock.runFor(301)
          if (await input.inputValue() !== "ka") throw new Error("composition draft lost")
          if (await count.getAttribute("data-searches") !== "0") throw new Error("sent a draft")
          await input.evaluate((el) => {
            const field = el as HTMLInputElement
            field.value = "か"
            field.dispatchEvent(new CompositionEvent("compositionend"))
          })
          await input.dispatchEvent("input")
          if (delayed) {
            await input.dispatchEvent("keydown", { key: "Enter", keyCode: 229 })
            await input.dispatchEvent("keydown", { key: "Enter", isComposing: true })
            await page.clock.runFor(299)
            if (await count.getAttribute("data-searches") !== "0") {
              throw new Error("IME Enter flushed")
            }
            await page.clock.runFor(1)
          }
          await (delayed ? bar : activityBar(page)).stateHas("q: か ·")
          await page.clock.runFor(301)
          if (await count.getAttribute("data-searches") !== "1") throw new Error("duplicate search")
        } finally {
          await page.clock.resume()
        }
      },
    })),
    {
      name:
        "FilterBar: a search with a delay keeps the typed text and its trailing space, sends it once the " +
        "typing pauses, and at once on Enter",
      pageId: "ui",
      run: async (page) => {
        // A paused clock: the delay's timer fires only when the spec moves the time on.
        await page.clock.install()
        await page.clock.pauseAt(Date.now() + 60_000)
        // The page is shared with the next specs, so the clock runs again whatever happens.
        try {
          await page.setViewportSize({ width: 1280, height: 900 })
          const bar = filterBarCard(page)
          // A trailing space: the demo trims the query, and the field must keep the space.
          await bar.search.pressSequentially("pla ")
          await page.clock.runFor(299)
          await bar.stateHas("q: (empty) ·")
          if (await bar.search.inputValue() !== "pla ") throw new Error("the typed text was lost")
          await page.clock.runFor(1)
          await bar.stateHas("q: pla ·")
          const kept = await bar.search.inputValue()
          if (kept !== "pla ") throw new Error(`the trimmed echo replaced the text: "${kept}"`)
          await bar.search.press("n")
          await bar.search.press("Enter")
          await bar.stateHas("q: pla n ·")
        } finally {
          await page.clock.resume()
        }
      },
    },
    {
      name: "FilterBar at 390 px, dark: the sheet passes axe with its Done item focused",
      pageId: "ui",
      colorScheme: "dark",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        const bar = filterBarCard(page)
        await bar.search.scrollIntoViewIfNeeded()
        await bar.tags.click()
        await bar.tagsMenu.waitFor()
        await bar.tagsMenu.getByRole("menuitem", { name: "Done" }).focus()
        await axeCleanIn(page, `#demo-FilterBar [role="search"]`)
      },
    },
    {
      name: "FilterBar: search, the Tags menu's boxes (checked and unchecked), a toggle and the " +
        "sort each reach their onChange, and a box leaves the menu open",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 900 })
        const bar = filterBarCard(page)
        await bar.search.fill("plan")
        await bar.stateHas("q: plan ·")

        await bar.tags.click()
        const plans = bar.tagsMenu.getByRole("menuitemcheckbox", { name: "Plans" })
        await plans.click()
        await bar.stateHas("tags: design, plans (any)")
        await plans.and(page.locator(`[aria-checked="true"]`)).waitFor()
        await bar.tagsMenu.waitFor()
        await bar.tags.and(page.locator(`[aria-label="Tags: 2"]`)).waitFor()
        // Unchecking a box takes its value out and leaves the others.
        const design = bar.tagsMenu.getByRole("menuitemcheckbox", { name: "Design" })
        await design.click()
        await bar.stateHas("tags: plans (any)")
        await design.and(page.locator(`[aria-checked="false"]`)).waitFor()
        await page.keyboard.press("Escape")
        await bar.tagsMenu.waitFor({ state: "hidden" })
        await bar.tags.and(page.locator(`[aria-label="Tags: Plans"]`)).waitFor()

        await bar.card.getByRole("button", { name: "Created by me" }).click()
        await bar.stateHas("mine: on")

        // An order and its direction in one visit: the menu stays open between the two picks.
        await bar.sort.click()
        const sortMenu = page.getByRole("menu", { name: "Sort by" })
        await sortMenu.getByRole("menuitemradio", { name: "Title" }).click()
        await bar.stateHas("sort: title asc")
        await sortMenu.waitFor()
        await sortMenu.getByRole("group", { name: "Order" })
          .getByRole("menuitemradio", { name: "Z–A" }).click()
        await bar.stateHas("sort: title desc")
        await bar.sort.filter({ hasText: "Z–A" }).waitFor()
        await page.keyboard.press("Escape")
        await sortMenu.waitFor({ state: "hidden" })
      },
    },
    {
      name: "FilterBar: the arrow keys reach the mode switch and the boxes, Space checks a box " +
        "with the menu left open, End skips the phone-only Done item, and Escape hands focus " +
        "back to the trigger",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 900 })
        const bar = filterBarCard(page)
        await bar.tags.focus()
        await page.keyboard.press("Enter")
        const any = bar.tagsMenu.getByRole("menuitemradio", { name: "Any of these tags" })
        await bar.focusIsOn(any)
        await page.keyboard.press("ArrowDown")
        const all = bar.tagsMenu.getByRole("menuitemradio", { name: "All of these tags" })
        await bar.focusIsOn(all)
        await page.keyboard.press("Enter")
        await bar.stateHas("(all)")
        await bar.focusIsOn(all)
        await page.keyboard.press("ArrowDown")
        await page.keyboard.press("ArrowDown")
        const plans = bar.tagsMenu.getByRole("menuitemcheckbox", { name: "Plans" })
        await bar.focusIsOn(plans)
        await page.keyboard.press(" ")
        await bar.stateHas("tags: design, plans (all)")
        await bar.focusIsOn(plans)
        await page.keyboard.press("End")
        await bar.focusIsOn(bar.tagsMenu.getByRole("menuitemcheckbox", { name: "Hiring" }))
        await page.keyboard.press("Escape")
        await bar.focusIsOn(bar.tags)
      },
    },
    {
      name: "FilterBar: a chip's remove button takes one filter away and focuses the next chip; " +
        "Clear filters clears the rest and focuses the search field",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 900 })
        const bar = filterBarCard(page)
        await bar.author.click()
        await page.getByRole("menuitemradio", { name: "Maya Chen" }).click()
        await bar.stateHas("author: maya")

        await bar.card.getByRole("button", { name: "Remove the Design filter" }).click()
        await bar.stateHas("tags: (none)")
        await bar.stateHas("author: maya")
        await bar.focusIsOn(bar.card.getByRole("button", { name: "Remove the Maya Chen filter" }))

        await bar.search.fill("kept")
        await bar.card.getByRole("button", { name: "Clear filters" }).click()
        await bar.stateHas("author: (anyone)")
        await bar.stateHas("q: kept ·")
        await bar.focusIsOn(bar.search)
        const chips = await bar.card.getByRole("list", { name: "Active filters" }).count()
        if (chips !== 0) throw new Error("the chips row is still drawn after Clear filters")
      },
    },
    {
      // On a slow device Preact runs a render's effects late, and at the latest just before the
      // next render. A paused clock holds them back the same way: they wait for a frame or a timer.
      name: "FilterBar: Clear filters clicked right after typing, before the typing's render has " +
        "run its effects, still focuses the search field",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 900 })
        const bar = filterBarCard(page)
        await bar.author.click()
        await page.getByRole("menuitemradio", { name: "Maya Chen" }).click()
        await bar.stateHas("author: maya")
        await page.clock.install()
        await page.clock.pauseAt(Date.now() + 60_000)
        await bar.search.fill("kept")
        await bar.card.getByRole("button", { name: "Clear filters" }).click()
        await page.clock.runFor(1_000)
        await bar.stateHas("author: (anyone)")
        await bar.focusIsOn(bar.search)
      },
    },
    {
      // The demo keeps tags, author and mine in one state object, each `onChange` spreading the
      // object its render saw, so clearing all three in one go would keep only the last change.
      name: "FilterBar: Clear filters clears every filter when the caller keeps them in one " +
        "state object",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 900 })
        const bar = filterBarCard(page)
        await bar.author.click()
        await page.getByRole("menuitemradio", { name: "Maya Chen" }).click()
        await bar.stateHas("author: maya")
        await bar.card.getByRole("button", { name: "Created by me" }).click()
        await bar.stateHas("tags: design (any) · author: maya · mine: on")

        await bar.card.getByRole("button", { name: "Clear filters" }).click()
        await bar.stateHas("tags: (none) (any) · author: (anyone) · mine: off")
        const chips = await bar.card.getByRole("list", { name: "Active filters" }).count()
        if (chips !== 0) throw new Error("the chips row is still drawn after Clear filters")
      },
    },
    {
      name: "FilterBar: Clear search empties the field and hands it focus",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 900 })
        const bar = filterBarCard(page)
        await bar.search.fill("welcome")
        await bar.stateHas("q: welcome ·")
        await bar.card.getByRole("button", { name: "Clear search" }).click()
        await bar.stateHas("q: (empty) ·")
        await bar.focusIsOn(bar.search)
      },
    },
    {
      name: "FilterBar: a search with maxLength 40 keeps the first 40 of 41 typed characters",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 900 })
        const bar = filterBarCard(page)
        const typed = "abcdefghij".repeat(4) + "k"
        await bar.search.pressSequentially(typed)
        const kept = await bar.search.inputValue()
        if (kept !== typed.slice(0, 40)) throw new Error(`the field took "${kept}"`)
      },
    },
    {
      name: "FilterBar at 390 px: nothing overflows the page, the controls row scrolls on its " +
        "own, and a menu opens as a sheet along the bottom of the screen, every item 44 px tall, " +
        "closed by its Done item",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        const bar = filterBarCard(page)
        await bar.search.scrollIntoViewIfNeeded()
        // The card's first bar; the activity bar under it has a controls row too.
        const row = bar.card.locator("[data-filter-controls]").first()
        const widths = await page.evaluate(() => ({
          page: document.documentElement.scrollWidth,
          viewport: document.documentElement.clientWidth,
        }))
        if (widths.page > widths.viewport) {
          throw new Error(`the page is ${widths.page} px wide in a ${widths.viewport} px viewport`)
        }
        const scrolls = await row.evaluate((el) => el.scrollWidth > el.clientWidth)
        if (!scrolls) throw new Error("the controls row does not overflow on its own at 390 px")

        await bar.tags.click()
        await bar.tagsMenu.waitFor()
        const box = await bar.tagsMenu.boundingBox()
        const height = await page.evaluate(() => globalThis.innerHeight)
        const flush = box !== null && box.x === 0 && box.width === widths.viewport &&
          Math.round(box.y + box.height) === height
        if (!flush) {
          throw new Error(`the menu is not a bottom sheet: ${JSON.stringify(box)}`)
        }
        const short = await bar.tagsMenu.locator(`[role^="menuitem"]`).evaluateAll((items) =>
          items.map((item) => [item.textContent, item.getBoundingClientRect().height] as const)
            .filter(([, height]) => height < 44)
        )
        if (short.length > 0) throw new Error(`items under 44 px: ${JSON.stringify(short)}`)
        await bar.tagsMenu.getByRole("menuitem", { name: "Done" }).click()
        await bar.tagsMenu.waitFor({ state: "hidden" })
      },
    },
    {
      name:
        "FilterBar at 390 px: a tap on the dimmed page closes the sheet and activates nothing " +
        "(#1818)",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        const bar = filterBarCard(page)
        await bar.search.evaluate((el) => {
          const top = globalThis.scrollY + el.getBoundingClientRect().top - 80
          globalThis.scrollTo({ top, behavior: "instant" })
        })
        await bar.stateHas("tags: design (any)")
        const clear = bar.card.getByRole("button", { name: "Clear filters" })
        const sortMenu = page.getByRole("menu", { name: "Sort by" })

        for (const [trigger, menu] of [[bar.tags, bar.tagsMenu], [bar.sort, sortMenu]] as const) {
          await trigger.click()
          await menu.waitFor()
          const [target, sheet] = await Promise.all([clear.boundingBox(), menu.boundingBox()])
          if (!target || !sheet) throw new Error("the target or the sheet is not drawn")
          if (target.y < 0 || target.y + target.height >= sheet.y) {
            throw new Error(
              `Clear filters (${JSON.stringify(target)}) is not in the dimmed area above the ` +
                `sheet (${JSON.stringify(sheet)})`,
            )
          }
          const cx = target.x + target.width / 2
          const cy = target.y + target.height / 2
          const scrimBg = await page.evaluate(([x, y]) => {
            const hit = document.elementFromPoint(x, y)
            return hit ? getComputedStyle(hit).backgroundColor : ""
          }, [cx, cy] as const)
          if (scrimBg === "" || scrimBg === "rgba(0, 0, 0, 0)" || scrimBg === "transparent") {
            throw new Error(`the scrim at (${cx}, ${cy}) draws no dimming colour: "${scrimBg}"`)
          }
          await page.mouse.click(cx, cy)
          await menu.waitFor({ state: "hidden" })
          const state = await bar.card.locator(`[data-e2e="filter-bar-state"]`).textContent() ?? ""
          if (!state.includes("tags: design (any)")) {
            throw new Error(`tapping the scrim activated Clear filters behind it: ${state}`)
          }
        }
      },
    },
    {
      name: "FilterBar at 640 px (sm): a press outside closes the menu and reaches its target " +
        "(#1818)",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 640, height: 900 })
        const bar = filterBarCard(page)
        await bar.search.scrollIntoViewIfNeeded()
        await bar.stateHas("mine: off")
        await bar.tags.click()
        await bar.tagsMenu.waitFor()
        const toggle = bar.card.getByRole("button", { name: "Created by me", exact: true })
        const [target, menu] = await Promise.all([toggle.boundingBox(), bar.tagsMenu.boundingBox()])
        if (!target || !menu) throw new Error("the target or the menu is not drawn")
        const cx = target.x + target.width / 2
        const cy = target.y + target.height / 2
        const inside = cx >= menu.x && cx <= menu.x + menu.width &&
          cy >= menu.y && cy <= menu.y + menu.height
        if (inside) {
          throw new Error(
            `the target (${cx}, ${cy}) sits under the open menu (${JSON.stringify(menu)})`,
          )
        }
        await page.mouse.click(cx, cy)
        await bar.tagsMenu.waitFor({ state: "hidden" })
        await bar.stateHas("mine: on")
      },
    },
    {
      name: "FilterBar at 768 px with the controls wrapping: the search field sits on the first " +
        "line, level with the first control",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 768, height: 900 })
        const bar = filterBarCard(page)
        await bar.tags.click()
        await bar.tagsMenu.getByRole("menuitemcheckbox", { name: "Plans" }).click()
        await page.keyboard.press("Escape")
        await bar.author.click()
        await page.getByRole("menuitemradio", { name: "Maya Chen" }).click()
        await bar.card.getByRole("button", { name: "Created by me", exact: true }).click()
        await bar.stateHas("mine: on")
        const [search, tags, sort] = await Promise.all(
          [bar.search, bar.tags, bar.sort].map((control) => control.boundingBox()),
        )
        if (!search || !tags || !sort) throw new Error("a control is not drawn")
        if (Math.abs(search.y - tags.y) > 1) {
          throw new Error(`the search field is at y ${search.y}, the Tags menu at y ${tags.y}`)
        }
        if (sort.y <= tags.y) {
          throw new Error("the controls do not wrap at 768 px, so this proves nothing")
        }
      },
    },
    {
      name:
        "FilterBar at 1440 px with two filters on: each active trigger keeps its label with a " +
        "count, names the choice, takes no accent fill, and Sort stays on the trigger row's line",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1440, height: 900 })
        const bar = filterBarCard(page)
        await bar.tags.click()
        await bar.tagsMenu.getByRole("menuitemcheckbox", { name: "Plans" }).click()
        await page.keyboard.press("Escape")
        await bar.author.click()
        await page.getByRole("menuitemradio", { name: "Maya Chen" }).click()
        await bar.stateHas("tags: design, plans (any) · author: maya")
        await bar.card.getByRole("button", { name: "Tags: 2", exact: true }).waitFor()
        await bar.card.getByRole("button", { name: "Author: Maya Chen", exact: true }).waitFor()
        await bar.tags.filter({ hasText: /^Tags$/ }).locator(`[data-count="2"]`).waitFor()
        const digit = await bar.tags.locator("[data-count]").evaluate((badge) =>
          getComputedStyle(badge, "::after").content
        )
        if (digit !== `"2"`) throw new Error(`the count badge draws ${digit}, not "2"`)

        const [tags, sort] = await Promise.all([bar.tags, bar.sort].map((c) => c.boundingBox()))
        if (!tags || !sort) throw new Error("a control is not drawn")
        if (Math.abs(sort.y - tags.y) > 1) {
          throw new Error(`Sort wrapped: the Tags menu is at y ${tags.y}, Sort at y ${sort.y}`)
        }
        // The accent fill, read from a probe with the class, against every trigger's background.
        const filled = await bar.card.evaluate((card) => {
          const probe = document.createElement("span")
          probe.className = "bg-selected"
          card.append(probe)
          const accent = getComputedStyle(probe).backgroundColor
          probe.remove()
          return Array.from(card.querySelectorAll<HTMLElement>(`[data-e2e^="filter-"]`))
            .filter((el) => el.tagName === "BUTTON")
            .filter((el) => getComputedStyle(el).backgroundColor === accent)
            .map((el) => el.dataset.e2e)
        })
        if (filled.length > 0) throw new Error(`triggers with the accent fill: ${filled}`)
      },
    },
    {
      name: "FilterBar at 390 px with five filters on: the chips sit on one line that scrolls, " +
        "the hidden edge fades, focusing a hidden chip scrolls it into view, and the controls " +
        "row drops its fade while a menu's sheet is open",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 900 })
        const bar = filterBarCard(page)
        await bar.tags.click()
        for (const tag of ["Plans", "Launch"]) {
          await bar.tagsMenu.getByRole("menuitemcheckbox", { name: tag }).click()
        }
        await page.keyboard.press("Escape")
        await bar.author.click()
        await page.getByRole("menuitemradio", { name: "Maya Chen" }).click()
        await bar.card.getByRole("button", { name: "Created by me", exact: true }).click()
        await bar.stateHas("mine: on")

        await page.setViewportSize({ width: 390, height: 844 })
        const list = bar.card.locator("[data-filter-chips]")
        await list.scrollIntoViewIfNeeded()
        const tops = await list.locator("li").evaluateAll((items) =>
          items.map((item) => (item as HTMLElement).offsetTop)
        )
        if (tops.length !== 5 || new Set(tops).size !== 1) {
          throw new Error(`the chips are not on one line: offsetTop ${tops}`)
        }
        const scrolls = await list.evaluate((el) => el.scrollWidth > el.clientWidth)
        if (!scrolls) throw new Error("the chips row does not overflow, so this proves nothing")
        await list.and(page.locator(`[data-fade="right"]`)).waitFor()
        const mask = await list.evaluate((el) => getComputedStyle(el).maskImage)
        if (!mask.includes("gradient")) throw new Error(`the chips row draws no fade: ${mask}`)
        await bar.card.locator("[data-filter-controls]").first().and(
          page.locator(`[data-fade="right"]`),
        ).waitFor()

        const last = bar.card.getByRole("button", { name: "Remove the Created by me filter" })
        await last.focus()
        await bar.focusIsOn(last)
        await list.and(page.locator(`[data-fade="left"]`)).waitFor()
        const shown = await last.evaluate((button) => {
          const row = button.closest("ul")!.getBoundingClientRect()
          const box = button.getBoundingClientRect()
          return box.left >= row.left && box.right <= row.right + 1
        })
        if (!shown) throw new Error("the focused chip is still scrolled out of the row")

        // A mask paints over the fixed sheet too, so the controls row drops its fade while open.
        const controls = bar.card.locator("[data-filter-controls]").first()
        await bar.tags.click()
        await bar.tagsMenu.waitFor()
        const open = await controls.evaluate((el) => getComputedStyle(el).maskImage)
        if (open !== "none") throw new Error(`the open sheet sits under the row's fade: ${open}`)
      },
    },
    axeSpec("light"),
    axeSpec("dark"),
    ...activitySpecs(),
  ]
}

/** Every event of the activity bar's demo, in menu order. */
const EVENT_NAMES = [
  "Signed in",
  "Signed out",
  "Password changed",
  "Two-step sign-in turned on",
  "Invite sent",
  "Invite accepted",
  "Role changed",
  "Member removed",
  "Export downloaded",
  "Résumé uploaded",
]

/** The activity filters on the FilterBar card: two searchable menus and a date range. */
function activityBar(page: Page) {
  const { card, focusIsOn } = filterBarCard(page)
  const root = card.getByRole("search", { name: "Activity filters" })
  const eventMenu = page.getByRole("menu", { name: "Event" })
  return {
    root,
    focusIsOn,
    event: root.locator(`[data-e2e="filter-event"]`),
    project: root.locator(`[data-e2e="filter-project"]`),
    dates: root.locator(`[data-e2e="filter-dates"]`),
    eventMenu,
    eventField: root.getByRole("searchbox", { name: "Search events" }),
    /** Waits for the bar's readout to include this text, word for word. */
    stateHas: (text: string) =>
      card.locator(`[data-e2e="activity-bar-state"]`).filter({ hasText: text }).waitFor(),
    /** Throws unless the Event menu draws exactly these items, in this order. */
    eventsAre: async (names: string[]) => {
      const shown = await eventMenu.getByRole("menuitemradio").allInnerTexts()
      if (shown.join("|") !== names.join("|")) {
        throw new Error(`the menu shows ${JSON.stringify(shown)}, not ${JSON.stringify(names)}`)
      }
    },
    /** Picks 2 to 5 March 2026 in the Dates panel and applies it. */
    pickMarch: async () => {
      await root.locator(`[data-e2e="filter-dates"]`).click()
      await root.locator(`[data-e2e="date-range-from"]`).fill("2026-03-02")
      await root.locator(`[data-e2e="date-range-to"]`).fill("2026-03-05")
      await root.locator(`[data-e2e="date-range-apply"]`).click()
      await card.locator(`[data-e2e="activity-bar-state"]`)
        .filter({ hasText: "dates: 2026-03-02–2026-03-05" }).waitFor()
    },
  }
}

/** Throws unless `sheet` spans the viewport's width, scrollbar left out, and sits on its bottom. */
async function sheetAtBottom(page: Page, sheet: Locator): Promise<void> {
  const { width, height } = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    height: globalThis.innerHeight,
  }))
  const box = await sheet.boundingBox()
  if (!box) throw new Error("the sheet is not drawn")
  if (Math.abs(box.x) > 1 || Math.abs(box.width - width) > 1) {
    throw new Error(`the sheet spans x ${box.x} to ${box.x + box.width} in a ${width} px viewport`)
  }
  if (Math.abs(box.y + box.height - height) > 1) {
    throw new Error(`the sheet ends at y ${box.y + box.height}, not at the bottom (${height})`)
  }
}

/** The searchable menus and the date range, on the card's activity bar. */
function activitySpecs(): Spec[] {
  return [
    {
      name: "FilterBar: a searchable menu keeps Every event when empty or blank, hides it while " +
        "typing so Arrow Down and Enter pick the first match, keeps Home and End in the field, " +
        "restores Every event when cleared or reopened, and Escape hands focus back to the trigger",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 900 })
        const bar = activityBar(page)
        await bar.event.focus()
        await page.keyboard.press("Enter")
        await bar.focusIsOn(bar.eventField)
        await bar.eventsAre(["Every event", ...EVENT_NAMES])
        await page.keyboard.press("ArrowDown")
        await bar.focusIsOn(bar.eventMenu.getByRole("menuitemradio", { name: "Every event" }))

        await bar.eventField.fill("   ")
        await bar.eventsAre(["Every event", ...EVENT_NAMES])
        await page.keyboard.press("ArrowDown")
        await bar.focusIsOn(bar.eventMenu.getByRole("menuitemradio", { name: "Every event" }))

        await bar.eventField.fill("")
        await bar.eventField.focus()
        await page.keyboard.type("resume")
        await bar.eventsAre(["Résumé uploaded"])
        await bar.focusIsOn(bar.eventField)
        await page.keyboard.press("Home")
        await bar.focusIsOn(bar.eventField)
        await page.keyboard.press("End")
        await bar.focusIsOn(bar.eventField)
        await bar.eventMenu.waitFor()

        await page.keyboard.press("ArrowDown")
        await bar.focusIsOn(bar.eventMenu.getByRole("menuitemradio", { name: "Résumé uploaded" }))
        await bar.eventField.fill("")
        await bar.eventsAre(["Every event", ...EVENT_NAMES])
        await bar.eventField.focus()
        await page.keyboard.press("Escape")
        await bar.eventMenu.waitFor({ state: "hidden" })
        await bar.focusIsOn(bar.event)

        await page.keyboard.press("Enter")
        await bar.focusIsOn(bar.eventField)
        const kept = await bar.eventField.inputValue()
        if (kept !== "") throw new Error(`the query outlived the menu: "${kept}"`)
        await bar.eventsAre(["Every event", ...EVENT_NAMES])

        await page.keyboard.type("invite")
        await bar.eventsAre(["Invite sent", "Invite accepted"])
        await page.keyboard.press("ArrowDown")
        await bar.focusIsOn(bar.eventMenu.getByRole("menuitemradio", { name: "Invite sent" }))
        await page.keyboard.press("Enter")
        await bar.eventMenu.waitFor({ state: "hidden" })
        await bar.stateHas("event: invite-sent")
      },
    },
    {
      name: "FilterBar: a query that matches nothing draws no option and announces No matches, " +
        "Arrow Down stays in the field, and the open menu passes axe",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 900 })
        const bar = activityBar(page)
        await bar.event.click()
        await bar.eventField.fill("zzzz")
        await bar.eventsAre([])
        const status = bar.root.getByRole("status").filter({ hasText: "No matches" })
        await status.waitFor()
        await page.keyboard.press("ArrowDown")
        await bar.focusIsOn(bar.eventField)
        await axeCleanIn(page, `#demo-FilterBar [role="search"]`)
        await bar.eventField.fill("invite")
        await bar.eventsAre(["Invite sent", "Invite accepted"])
        await status.waitFor({ state: "detached" })
      },
    },
    {
      name: "FilterBar: a single menu closes on a choice made after filtering, and the choice " +
        "still names the trigger and its chip while a later query hides it",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 900 })
        const bar = activityBar(page)
        await bar.event.click()
        await bar.eventField.fill("role")
        await bar.eventMenu.getByRole("menuitemradio", { name: "Role changed" }).click()
        await bar.eventMenu.waitFor({ state: "hidden" })
        await bar.stateHas("event: role")

        await bar.event.click()
        await bar.eventField.fill("invite")
        await bar.eventsAre(["Invite sent", "Invite accepted"])
        await bar.event.and(page.locator(`[aria-label="Event: Role changed"]`)).waitFor()
        await bar.root.getByRole("button", { name: "Remove the Role changed filter" }).waitFor()
      },
    },
    {
      name: "FilterBar: a multiple menu stays open with its query after a box checked from a " +
        "filtered list",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 900 })
        const bar = activityBar(page)
        const menu = page.getByRole("menu", { name: "Project" })
        await bar.project.click()
        const field = bar.root.getByRole("searchbox", { name: "Search", exact: true })
        await field.fill("cafe")
        const shown = await menu.getByRole("menuitemcheckbox").allInnerTexts()
        if (shown.join("|") !== "Café relaunch") throw new Error(`"cafe" shows ${shown}`)
        await menu.getByRole("menuitemcheckbox", { name: "Café relaunch" }).click()
        await bar.stateHas("projects: cafe")
        await menu.waitFor()
        const kept = await field.inputValue()
        if (kept !== "cafe") throw new Error(`the query changed after a check: "${kept}"`)
      },
    },
    {
      name: "FilterBar: a set date range tints its trigger under its panel and adds a chip whose " +
        "remove clears it, and Clear filters clears it with the menus",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 900 })
        const bar = activityBar(page)
        await bar.dates.click()
        const panel = page.locator(`#${await bar.dates.getAttribute("aria-controls")}`)
        const [trigger, box] = await Promise.all([bar.dates.boundingBox(), panel.boundingBox()])
        if (!trigger || !box) throw new Error("the trigger or its panel is not drawn")
        if (box.y < trigger.y + trigger.height) {
          throw new Error(`the panel starts at y ${box.y}, over its trigger (${trigger.y})`)
        }
        await page.keyboard.press("Escape")

        await bar.pickMarch()
        await bar.dates.and(page.locator(".bg-selected-soft")).waitFor()
        // The range sits in a first-strong isolate (U+2068 … U+2069), so it reads whole in Arabic.
        const range = "⁨2026-03-02 → 2026-03-05⁩"
        await bar.root.getByText(`Dates: ${range}`).waitFor()
        await bar.root.getByRole("button", { name: `Remove the Dates: ${range} filter` }).click()
        await bar.stateHas("dates: (any day)")

        await bar.event.click()
        await bar.eventMenu.getByRole("menuitemradio", { name: "Signed in" }).click()
        await bar.pickMarch()
        await bar.root.getByRole("button", { name: "Clear filters" }).click()
        await bar.stateHas("event: (every) · projects: (all) · dates: (any day)")
      },
    },
    {
      name: "FilterBar at 390 px: a searchable menu opens as a sheet with its title above a " +
        "44 px field, and the date range opens as a sheet too, with 44 px From and To fields, " +
        "closed by a tap on its scrim that reaches nothing behind it",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        const bar = activityBar(page)
        await bar.root.scrollIntoViewIfNeeded()
        await bar.event.click()
        await bar.focusIsOn(bar.eventField)
        // With a search field the menu is a box inside the sheet, under the field.
        const sheet = bar.eventMenu.locator("xpath=..")
        await sheetAtBottom(page, sheet)
        const title = sheet.getByText("Event", { exact: true })
        const [titleBox, fieldBox] = await Promise.all([
          title.boundingBox(),
          bar.eventField.boundingBox(),
        ])
        if (!titleBox || !fieldBox) throw new Error("the title or the field is not drawn")
        if (titleBox.y >= fieldBox.y) throw new Error("the sheet's title is not above its field")
        if (fieldBox.height < 44) throw new Error(`the field is ${fieldBox.height} px tall`)
        await page.keyboard.press("Escape")

        await bar.root.evaluate((el) => {
          const top = globalThis.scrollY + el.getBoundingClientRect().top - 80
          globalThis.scrollTo({ top, behavior: "instant" })
        })
        await bar.dates.click()
        const datePanel = page.locator(`#${await bar.dates.getAttribute("aria-controls")}`)
        await sheetAtBottom(page, datePanel)
        for (const field of ["date-range-from", "date-range-to"]) {
          const box = await bar.root.locator(`[data-e2e="${field}"]`).boundingBox()
          if (!box || box.height < 44) throw new Error(`${field} is ${box?.height} px tall`)
        }

        // A tap on the dimmed page above the date sheet lands on its scrim: the sheet closes and
        // the Event chip under the scrim does not open.
        const [target, sheetBox] = await Promise.all([
          bar.event.boundingBox(),
          datePanel.boundingBox(),
        ])
        if (!target || !sheetBox) throw new Error("the Event chip or the date sheet is not drawn")
        if (target.y < 0 || target.y + target.height >= sheetBox.y) {
          throw new Error(`the Event chip is not in the dimmed area above the date sheet`)
        }
        const cx = target.x + target.width / 2
        const cy = target.y + target.height / 2
        const hitsScrim = await page.evaluate(
          ([x, y]) => document.elementFromPoint(x, y)?.hasAttribute("data-date-range-scrim"),
          [cx, cy] as const,
        )
        if (!hitsScrim) throw new Error(`no scrim covers the page at (${cx}, ${cy})`)
        await page.mouse.click(cx, cy)
        await datePanel.waitFor({ state: "hidden" })
        if (await bar.eventMenu.isVisible()) {
          throw new Error("tapping the scrim opened the Event menu behind it")
        }
      },
    },
  ]
}

export const specs: readonly Spec[] = [
  ...filterBarSpecs(),
]
