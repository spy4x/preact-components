import type { Page } from "playwright-core"
import { expectNotCovered } from "@spy4x/preact-playwright"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { hold } from "../../checks/harness.ts"
import { beforeAndAfterHydration, filterBarCard, holdTimer } from "./shared.ts"

/**
 * A highlighted danger `DropdownItem` uses `--color-danger-on-hover` and keeps its text at 4.5:1,
 * in each palette: the row under the pointer, then the row with keyboard focus. In the dark
 * palette, `--color-danger-on-hover` must differ from `--color-danger` so the colour check cannot
 * pass vacuously.
 */
function dangerItemContrastSpecs(): Spec[] {
  return (["light", "dark"] as const).map((colorScheme) => ({
    name: `DropdownItem danger in the ${colorScheme} palette: its text uses ` +
      "--color-danger-on-hover and passes axe's contrast check while hovered and while focused",
    pageId: "ui",
    colorScheme,
    run: async (page: Page) => {
      const item = page.locator(`[data-e2e="dropdown-item-danger"]`)
      const checkColor = async (state: string) => {
        const colors = await item.evaluate((element) => {
          const host = element.parentElement ?? document.body
          const probe = host.appendChild(document.createElement("span"))
          try {
            probe.style.color = "var(--color-danger-on-hover)"
            const onHover = getComputedStyle(probe).color
            probe.style.color = "var(--color-danger)"
            const danger = getComputedStyle(probe).color
            return { actual: getComputedStyle(element).color, onHover, danger }
          } finally {
            probe.remove()
          }
        })
        if (colorScheme === "dark" && colors.onHover === colors.danger) {
          throw new Error(
            `${state}: --color-danger-on-hover equals --color-danger (${colors.onHover})`,
          )
        }
        if (colors.actual !== colors.onHover) {
          throw new Error(
            `${state}: expected colour ${colors.onHover} (--color-danger-on-hover), ` +
              `got ${colors.actual}`,
          )
        }
      }
      const contrast = async (state: string) => {
        try {
          await axeCleanIn(page, `[data-e2e="dropdown-item-danger"]`)
        } catch (error) {
          throw new Error(`${state}: ${error instanceof Error ? error.message : String(error)}`, {
            cause: error,
          })
        }
      }
      await item.hover()
      await checkColor("hovered")
      await contrast("hovered")
      await page.mouse.move(0, 0)
      await item.focus()
      await item.and(page.locator(":focus")).waitFor()
      await checkColor("focused")
      await contrast("focused")
    },
  }))
}

/**
 * A `DropdownItem` focused with the keyboard draws the house ring, 2 px of `--color-ring` inside
 * its row, whether it is a link or a button, in each palette. The ring's box stays inside the menu,
 * and its corners take the menu's own radius, so a row at the menu's rounded corner keeps its ring
 * inside that curve.
 */
function itemFocusRingSpecs(): Spec[] {
  return (["light", "dark"] as const).map((colorScheme) => ({
    name: `DropdownItem focused with the keyboard in the ${colorScheme} palette: a link item and ` +
      "a button item draw the same 2 px --color-ring ring inside the menu",
    pageId: "ui",
    colorScheme,
    run: async (page: Page) => {
      const card = page.locator("#demo-Dropdown")
      await card.getByRole("button", { name: "Row actions", exact: true }).first().focus()
      await page.keyboard.press("Enter")
      const menu = card.getByRole("menu", { name: "Row actions", exact: true })
      const ring = async (name: string) => {
        const item = menu.getByRole("menuitem", { name, exact: true })
        await item.and(page.locator(":focus-visible")).waitFor()
        return await item.evaluate((element) => {
          const panel = element.closest('[role="menu"]')!
          const probe = panel.appendChild(document.createElement("span"))
          probe.style.color = "var(--color-ring)"
          const expectedColor = getComputedStyle(probe).color
          probe.remove()
          const style = getComputedStyle(element)
          const reach = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset)
          const row = element.getBoundingClientRect()
          const box = panel.getBoundingClientRect()
          return {
            tag: element.tagName.toLowerCase(),
            ring: {
              style: style.outlineStyle,
              width: style.outlineWidth,
              offset: style.outlineOffset,
              color: style.outlineColor,
              radius: style.borderRadius,
            },
            expectedColor,
            panelRadius: getComputedStyle(panel).borderRadius,
            inside: row.left - reach >= box.left && row.right + reach <= box.right &&
              row.top - reach >= box.top && row.bottom + reach <= box.bottom,
          }
        })
      }
      const link = await ring("View profile")
      await page.keyboard.press("ArrowDown")
      await page.keyboard.press("ArrowDown")
      const button = await ring("Delete")
      await axeCleanIn(page, `#demo-Dropdown [role="menu"][aria-label="Row actions"]`)
      const seen = JSON.stringify({ link, button })
      for (const item of [link, button]) {
        const { style, width, offset, color, radius } = item.ring
        if (
          style !== "solid" || width !== "2px" || offset !== "-2px" ||
          color !== item.expectedColor || radius !== item.panelRadius || !item.inside
        ) throw new Error(`the ${item.tag} item's ring: ${seen}`)
      }
      if (link.tag !== "a" || button.tag !== "button") throw new Error(`item kinds: ${seen}`)
      if (JSON.stringify(link.ring) !== JSON.stringify(button.ring)) {
        throw new Error(`the two items draw different rings: ${seen}`)
      }
      return `both items: ${JSON.stringify(link.ring)}`
    },
  }))
}

/**
 * A Dropdown sheet whose items overflow it: at 390 by 480 px the FilterBar's Tags sheet, capped at
 * 70% of the window's height, scrolls (#967). Throws when it does not, so a taller sheet cannot
 * turn the specs below into checks of a menu that never scrolls.
 */
async function openScrollingTagsSheet(page: Page) {
  await page.setViewportSize({ width: 390, height: 480 })
  const bar = filterBarCard(page)
  await bar.search.scrollIntoViewIfNeeded()
  await bar.tags.focus()
  await page.keyboard.press("Enter")
  await bar.tagsMenu.waitFor()
  const size = await bar.tagsMenu.evaluate((menu) => ({
    content: menu.scrollHeight,
    box: menu.clientHeight,
    overflow: getComputedStyle(menu).overflowY,
  }))
  if (size.content <= size.box || size.overflow !== "auto") {
    throw new Error(`the Tags sheet does not scroll: ${JSON.stringify(size)}`)
  }
  /**
   * The items in the tab order, by name: the roving tab stop leaves exactly one. Found by CSS, as
   * a role locator does not match the menu once it is closed and hidden.
   */
  const tabStops = () =>
    page.locator(`#demo-FilterBar [role="menu"][aria-label="Tags"]`).evaluate((menu) =>
      Array.from(menu.querySelectorAll<HTMLElement>(`[tabindex="0"]`)).map((item) =>
        item.textContent?.trim()
      )
    )
  return { ...bar, size, tabStops }
}

/** Check the room at Enter, before focusing an item can scroll the previous placement into view. */
const autoDirectionSpec: Spec = {
  name: "Dropdown opens up near the bottom and reopens down near the top with Enter",
  pageId: "ui",
  run: async (page) => {
    await page.setViewportSize({ width: 1280, height: 493 })
    const selector = `#demo-Dropdown [role="menu"][aria-label="Bulk actions"]`
    const menu = page.locator(selector)
    const trigger = menu.locator("..").locator("button[aria-haspopup]")
    await page.evaluate(async () => {
      // Let the menu's own revealBelow finish synchronously if focus scrolls the page.
      document.documentElement.style.scrollBehavior = "auto"
      await document.fonts.ready
    })
    await trigger.evaluate((button) => button.focus({ preventScroll: true }))

    for (const up of [true, false]) {
      const before = await trigger.evaluate(async (button, up) => {
        const viewport = document.documentElement.clientHeight
        let box = button.getBoundingClientRect()
        const offset = up ? box.bottom - viewport + 16 : box.top - 120
        globalThis.scrollBy({ top: offset, behavior: "instant" })
        // Check the actual trigger, including focus restored by Escape on the second pass.
        for (let frame = 0; frame < 2; frame++) {
          await new Promise((resolve) => requestAnimationFrame(resolve))
          box = button.getBoundingClientRect()
          const gap = up ? viewport - box.bottom : box.top
          if (!button.matches(":focus") || Math.abs(gap - (up ? 16 : 120)) > 1) {
            throw new Error(
              `Expected focus and ${up ? "16px below" : "120px above"}, got ` +
                `focus ${button.matches(":focus")}, gap ${gap}px in ${viewport}px`,
            )
          }
        }
        return { above: box.top, below: viewport - box.bottom }
      }, up)
      await page.keyboard.press("Enter")
      await menu.locator('[role="menuitem"]:focus').waitFor()
      const after = await menu.evaluate((panel) => {
        const button = panel.parentElement?.querySelector("button[aria-haspopup]")
        if (!button) throw new Error("The open menu lost its trigger")
        const trigger = button.getBoundingClientRect()
        const { top, bottom, height } = panel.getBoundingClientRect()
        return {
          expanded: button.getAttribute("aria-expanded"),
          triggerTop: trigger.top,
          triggerBottom: trigger.bottom,
          top,
          bottom,
          height,
          viewport: document.documentElement.clientHeight,
        }
      })
      const needed = after.height + 8
      const below = after.viewport - after.triggerBottom
      const room = up
        ? before.below < needed && before.above >= needed && below < needed
        : before.below >= needed && below >= needed
      const placed = up ? after.bottom <= after.triggerTop : after.top >= after.triggerBottom
      if (
        !room || !placed || after.expanded !== "true" || after.height <= 0 ||
        after.top < 0 || after.bottom > after.viewport
      ) {
        throw new Error(
          `Expected menu to open ${up ? "up" : "down"}: ${JSON.stringify({ before, after })}`,
        )
      }
      await axeCleanIn(page, selector)
      await page.keyboard.press("Escape")
      await menu.waitFor({ state: "hidden" })
    }
  },
}

/**
 * Dropdown in a short window: a menu that fits neither below nor above its trigger, with more room
 * above, opens down and scrolls the page to show itself instead of running off the top of the
 * window over what sits above it, such as the page's header.
 */
const opensDownSpec: Spec = {
  name: "Dropdown at 1280 by 400 px, its trigger mid-window with more room above than below and " +
    "the menu fitting neither way: the menu opens down and the page scrolls to show all of it",
  pageId: "ui",
  run: async (page) => {
    await page.setViewportSize({ width: 1280, height: 400 })
    const bar = filterBarCard(page)
    await bar.tags.scrollIntoViewIfNeeded()
    await bar.tags.evaluate((trigger) => {
      const top = globalThis.scrollY + trigger.getBoundingClientRect().top - 200
      globalThis.scrollTo({ top, behavior: "instant" })
    })
    const before = await bar.tags.boundingBox()
    if (!before) throw new Error("the trigger is not drawn")
    const below = 400 - (before.y + before.height)
    if (before.y <= below) {
      throw new Error(`the trigger at y ${before.y} has no more room above than below`)
    }
    await bar.tags.click()
    await bar.tagsMenu.waitFor()
    // The page scrolls smoothly to show the menu. Two separate reads can straddle a scroll step
    // and put the menu above the trigger (#1267), so wait until both boxes stay still for two
    // frames, and read both in that same frame.
    const menuElement = await bar.tagsMenu.elementHandle()
    const { trigger, menu } = await page.evaluate(async ([triggerEl, menuEl]) => {
      if (!triggerEl || !menuEl) throw new Error("the trigger or the menu is not drawn")
      const read = () => {
        const t = triggerEl.getBoundingClientRect()
        const m = menuEl.getBoundingClientRect()
        return { trigger: { y: t.y, height: t.height }, menu: { y: m.y, height: m.height } }
      }
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      const deadline = performance.now() + 5_000
      let last = ""
      let still = 0
      while (performance.now() < deadline) {
        await frame()
        const now = read()
        const key = JSON.stringify(now)
        still = key === last ? still + 1 : 0
        last = key
        if (still >= 2) return now
      }
      throw new Error(`the trigger and the menu never stopped moving: ${last}`)
    }, [await bar.tags.elementHandle(), menuElement] as const)
    if (menu.height + 8 <= below || menu.height + 8 <= before.y) {
      throw new Error(
        `the ${menu.height} px menu fits on one side (above ${before.y}, below ${below}), ` +
          "so this proves nothing",
      )
    }
    if (menu.y < trigger.y + trigger.height) {
      throw new Error(`the menu opened up: trigger at y ${trigger.y}, menu at y ${menu.y}`)
    }
    // The scroll has settled, so the menu's bottom must already be in the window.
    await page.waitForFunction(
      (el) => el !== null && el.getBoundingClientRect().bottom <= globalThis.innerHeight + 1,
      menuElement,
      { timeout: 5_000 },
    ).catch(async () => {
      throw new Error(
        `the menu runs past the window: ${JSON.stringify(await bar.tagsMenu.boundingBox())}`,
      )
    })
  },
}

/**
 * Dropdown on a phone (#1146): a start-aligned menu whose trigger ends its row would open past the
 * right edge of a 320 px screen. Once hydrated it moves back onto the screen; reopened where it
 * fits, it lines up with its trigger again, with no shift left over from the last open.
 */
const fitsPhoneSpec: Spec = {
  name: "Dropdown at 320 by 640 px, a start-aligned menu whose trigger ends its row: the menu is " +
    "capped at the screen less 32 px, opens fully on screen, and reopened where it fits lines up " +
    "with its trigger with no shift left over",
  pageId: "ui",
  run: async (page) => {
    await page.setViewportSize({ width: 320, height: 640 })
    const card = page.locator("#demo-Dropdown")
    const trigger = card.getByRole("button", { name: "Start-anchored actions", exact: true })
    const menu = card.locator(`[role="menu"][aria-label="Start-anchored actions"]`)
    const boxes = () =>
      menu.evaluate((panel) => {
        const m = panel.getBoundingClientRect()
        const t = panel.parentElement?.querySelector("button")?.getBoundingClientRect()
        return {
          left: m.left,
          right: m.right,
          screen: document.documentElement.clientWidth,
          triggerLeft: t?.left,
          translate: panel.style.translate,
        }
      })

    await trigger.scrollIntoViewIfNeeded()
    await trigger.click()
    await menu.waitFor()
    const shifted = await boxes()
    if (shifted.left < 0 || shifted.right > shifted.screen) {
      throw new Error(`the menu runs off the screen: ${JSON.stringify(shifted)}`)
    }

    await page.keyboard.press("Escape")
    await menu.waitFor({ state: "hidden" })
    // The trigger moves to the start of its row, where the menu fits as it is.
    await trigger.evaluate((button) => {
      const row = button.parentElement?.parentElement
      if (!row) throw new Error("the trigger has no row")
      row.style.flexDirection = "row-reverse"
    })
    await trigger.click()
    await menu.waitFor()
    const reopened = await boxes()
    if (
      reopened.translate !== "" || reopened.triggerLeft === undefined ||
      Math.abs(reopened.left - reopened.triggerLeft) > 1
    ) {
      throw new Error(`the reopened menu kept a shift: ${JSON.stringify(reopened)}`)
    }
    // The cap is what holds the width without JavaScript, where nothing can move the menu.
    const maxWidth = await menu.evaluate((panel) => getComputedStyle(panel).maxWidth)
    if (maxWidth !== "288px") throw new Error(`the menu's max-width is ${maxWidth}, not 288px`)
    return `shifted ${JSON.stringify(shifted)}, reopened ${JSON.stringify(reopened)}`
  },
}

const flipsUpSpec: Spec = {
  name: "Dropdown at 1280 by 520 px, its trigger low enough that the menu fits above but not " +
    "below, with page left to scroll: the menu flips up without scrolling the page",
  pageId: "ui",
  run: async (page) => {
    await page.setViewportSize({ width: 1280, height: 520 })
    const bar = filterBarCard(page)
    await bar.tags.scrollIntoViewIfNeeded()
    await bar.tags.evaluate((trigger) => {
      const top = globalThis.scrollY + trigger.getBoundingClientRect().top - 300
      globalThis.scrollTo({ top, behavior: "instant" })
    })
    const before = await bar.tags.boundingBox()
    const scrollY = await page.evaluate(() => globalThis.scrollY)
    if (!before) throw new Error("the trigger is not drawn")
    const room = await page.evaluate(() =>
      document.documentElement.scrollHeight - globalThis.scrollY - globalThis.innerHeight
    )
    if (room < 300) {
      throw new Error(`only ${room} px of page below the window, so this proves nothing`)
    }
    await bar.tags.click()
    await bar.tagsMenu.waitFor()
    const menu = await bar.tagsMenu.boundingBox()
    if (!menu) throw new Error("the menu is not drawn")
    const below = 520 - (before.y + before.height)
    if (menu.height + 8 <= below || menu.height + 8 > before.y) {
      throw new Error(
        `the ${menu.height} px menu does not fit above only (above ${before.y}, below ${below}), ` +
          "so this proves nothing",
      )
    }
    // The page scrolls smoothly, so give a scroll the time to show before reading the result.
    const moved = await page.waitForFunction((start) => globalThis.scrollY !== start, scrollY, {
      timeout: 1_000,
    }).then(() => true, () => false)
    const after = await bar.tagsMenu.boundingBox()
    if (moved || !after || after.y < 0) {
      throw new Error(
        `the page scrolled from y ${scrollY} to ${await page.evaluate(() =>
          globalThis.scrollY
        )}, ` +
          `menu at y ${after?.y}`,
      )
    }
  },
}

/** Dropdown: a menu shown as a phone sheet that scrolls passes axe and keeps its keys (#967). */
function dropdownSheetSpecs(): Spec[] {
  return [
    ...([1440, 390] as const).map((width): Spec => ({
      name: `Dropdown at ${width} px: with the menu open, Shift+Tab from an item reaches the ` +
        `trigger and Tab from the trigger goes back to that item, the menu still open, as in ` +
        `ARIA's menu pattern`,
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width, height: 900 })
        const bar = filterBarCard(page)
        await bar.search.scrollIntoViewIfNeeded()
        await bar.tags.focus()
        await page.keyboard.press("Enter")
        const all = bar.tagsMenu.getByRole("menuitemradio", { name: "All of these tags" })
        await bar.tagsMenu.getByRole("menuitemradio", { name: "Any of these tags" })
          .and(page.locator(":focus")).waitFor()
        await page.keyboard.press("ArrowDown")
        await bar.focusIsOn(all)
        await page.keyboard.press("Shift+Tab")
        await bar.focusIsOn(bar.tags)
        await page.keyboard.press("Tab")
        await bar.focusIsOn(all)
        await bar.tagsMenu.waitFor()
      },
    })),
    ...(["light", "dark"] as const).map((colorScheme): Spec => ({
      name: `Dropdown at 390 px, ${colorScheme}: a sheet whose items scroll passes axe, ` +
        `scrollable-region-focusable included`,
      pageId: "ui",
      colorScheme,
      run: async (page) => {
        const sheet = await openScrollingTagsSheet(page)
        await axeCleanIn(page, `#demo-FilterBar [role="search"]`)
        return `${sheet.size.content} px of items in a ${sheet.size.box} px sheet`
      },
    })),
    {
      name: "Dropdown at 390 px, as a sheet: a tap on the backdrop above the sheet closes the " +
        "menu and hands focus back to its trigger (#1926)",
      pageId: "ui",
      run: async (page) => {
        const sheet = await openScrollingTagsSheet(page)
        // The sheet sits at the bottom of the window, so the backdrop's top edge is uncovered.
        // Playwright refuses the click when another element would receive it there.
        await page.locator("[data-dropdown-scrim]").click({ position: { x: 195, y: 10 } })
        await sheet.tagsMenu.waitFor({ state: "hidden" })
        await sheet.focusIsOn(sheet.tags)
      },
    },
    {
      name: "Dropdown at 390 px, in a sheet that scrolls: the focused item is the one tab stop; " +
        "the arrow keys, Home and End move it, Shift+Tab reaches the trigger with the menu " +
        "open, Escape hands focus back and leaves no tab stop, and Tab leaves and closes the menu",
      pageId: "ui",
      run: async (page) => {
        const sheet = await openScrollingTagsSheet(page)
        const item = (role: "menuitem" | "menuitemradio" | "menuitemcheckbox", name: string) =>
          sheet.tagsMenu.getByRole(role, { name, exact: true })
        const stopIs = async (name: string) => {
          const stops = await sheet.tabStops()
          if (stops.length !== 1 || stops[0] !== name) {
            throw new Error(`tab stops ${JSON.stringify(stops)}, expected only "${name}"`)
          }
        }
        const any = item("menuitemradio", "Any of these tags")
        await sheet.focusIsOn(any)
        await stopIs("Any of these tags")
        await page.keyboard.press("ArrowDown")
        await sheet.focusIsOn(item("menuitemradio", "All of these tags"))
        await stopIs("All of these tags")
        await page.keyboard.press("End")
        const done = item("menuitem", "Done")
        await sheet.focusIsOn(done)
        await stopIs("Done")
        const scrolled = await sheet.tagsMenu.evaluate((menu) => menu.scrollTop)
        if (scrolled <= 0) throw new Error("End left the sheet scrolled to the top")
        await page.keyboard.press("Home")
        await sheet.focusIsOn(any)
        await stopIs("Any of these tags")

        await page.keyboard.press("Shift+Tab")
        await sheet.focusIsOn(sheet.tags)
        await sheet.tagsMenu.waitFor()
        // Back into the menu, so Escape has focus to hand back from an item.
        await page.keyboard.press("ArrowDown")
        await sheet.focusIsOn(any)
        await page.keyboard.press("Escape")
        await sheet.tagsMenu.waitFor({ state: "hidden" })
        await sheet.focusIsOn(sheet.tags)
        const closedStops = await sheet.tabStops()
        if (closedStops.length > 0) {
          throw new Error(`the closed menu kept tab stops ${JSON.stringify(closedStops)}`)
        }

        await page.keyboard.press("Enter")
        await sheet.focusIsOn(any)
        await page.keyboard.press("Tab")
        await sheet.tagsMenu.waitFor({ state: "hidden" })
        const outside = await page.evaluate(() => {
          const active = document.activeElement
          const menu = document.querySelector(`[role="menu"][aria-label="Tags"]`)
          return active !== null && active !== document.body &&
            !(menu?.parentElement?.contains(active) ?? true)
        })
        if (!outside) throw new Error("Tab left focus inside the dropdown")
        return `scrolled ${scrolled} px to reach Done`
      },
    },
  ]
}

/**
 * Where an opening menu puts focus (#1417), one spec per case. The switcher demo starts with its
 * first group, "Family", checked; each case first rewrites the closed menu's items in the DOM,
 * which is what the opening menu reads, and the demo's render leaves alone, as its props did not
 * change. A menu with no radio items is the item hotkeys demo; a later checked choice is the
 * switcher spec below, which reopens the menu on "Work".
 */
function openFocusSpecs(): Spec[] {
  const switcher = (
    name: string,
    // Runs on the closed menu's radio items, in their order: Family, Work, Book club.
    rewrite: (items: HTMLElement[]) => void,
    expected: string,
  ): Spec => ({
    name,
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-DropdownItem")
      await card.locator(`[role="menu"][aria-label="Switch group"] [role="menuitemradio"]`)
        .evaluateAll(rewrite)
      await card.locator(`[data-e2e="dropdown-checked-trigger"]`).click()
      const menu = card.getByRole("menu", { name: "Switch group", exact: true })
      await menu.locator(`[role^="menuitem"]`).filter({ hasText: expected })
        .and(page.locator(":focus")).waitFor()
      return `focus on "${expected}"`
    },
  })
  return [
    {
      name: "Dropdown: a menu with no radio items opens on its first item",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-DropdownItem")
        await card.locator(`[data-e2e="dropdown-hotkey-trigger"]`).click()
        await card.getByRole("menu", { name: "Item hotkeys", exact: true })
          .getByRole("menuitem", { name: "Count a choice" }).and(page.locator(":focus")).waitFor()
        return `focus on "Count a choice"`
      },
    },
    switcher(
      "Dropdown: a radio group with none checked opens on its first item",
      (items) => items.forEach((item) => item.setAttribute("aria-checked", "false")),
      "Family",
    ),
    switcher(
      "Dropdown: a radio group whose checked item is not drawn at this width opens on its first " +
        "drawn item",
      ([family]) => family.style.display = "none",
      "Work",
    ),
    switcher(
      "Dropdown: a menu whose only checked item is a menuitemcheckbox opens on its first item",
      ([family, work]) => {
        family.setAttribute("aria-checked", "false")
        work.setAttribute("role", "menuitemcheckbox")
        work.setAttribute("aria-checked", "true")
      },
      "Family",
    ),
  ]
}

/**
 * A menu row is a 44 px touch target on a phone and keeps its 36 px from `sm` up (#1417), measured
 * on the switcher demo's one-line rows at 390 px and at 1280 px. Not the item hotkeys demo: a key
 * hint's box makes its rows 40 px at any width.
 */
const rowHeightSpec: Spec = {
  name: "DropdownItem: a row is at least 44 px tall at 390 px and 36 px at 1280 px",
  pageId: "ui",
  run: async (page) => {
    const card = page.locator("#demo-DropdownItem")
    const trigger = card.locator(`[data-e2e="dropdown-checked-trigger"]`)
    const menu = card.getByRole("menu", { name: "Switch group", exact: true })
    const heights = async (width: number) => {
      await page.setViewportSize({ width, height: 800 })
      await trigger.click()
      await menu.waitFor()
      const seen = await menu.locator(`[role="menuitemradio"]`).evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().height)
      )
      await page.keyboard.press("Escape")
      await menu.waitFor({ state: "hidden" })
      return seen
    }
    const phone = await heights(390)
    const desktop = await heights(1280)
    if (
      phone.length === 0 || phone.some((height) => height < 44) ||
      desktop.length === 0 || desktop.some((height) => Math.round(height) !== 36)
    ) {
      throw new Error(`row heights at 390 px ${phone}, at 1280 px ${desktop}`)
    }
    return `rows ${phone.map(Math.round)} px at 390 px, ${desktop.map(Math.round)} px at 1280 px`
  },
}

/**
 * Escape pressed with no wait after the click that opens the menu, before the effect that moves
 * focus into it has run, still hands focus back to the trigger (#1399).
 *
 * Whether real input lands before that effect hangs on the machine's speed: on a busy one every
 * press came after it and the bug never showed. So the first try clicks and presses Escape in one
 * task of the page, which always comes before the effect; the untrusted key event still reaches
 * the menu's own listener. Then 40 tries with real input, as a person would press.
 *
 * It drives `AppShell`'s account menu, where the bug was found. On the `ui` page's Dropdown cards
 * focus was already inside the menu one microtask after the click, before any Escape could arrive:
 * a second render in the same flush ran the pending focus effect at once.
 */
const earlyEscapeSpec: Spec = {
  name: "Dropdown: Escape straight after the click that opens the menu closes it and leaves " +
    "focus on its trigger, in one page task and in 40 tries with real input",
  pageId: "system",
  run: async (page) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const card = page.locator("#demo-AppShell")
    const trigger = card.locator(`[data-e2e="account-menu-button"]`)
    // The first row of the menu, shown only while it is open.
    const menuHeader = card.locator(`[data-e2e="account-menu-header"]`)
    await trigger.scrollIntoViewIfNeeded()
    const focusOnTrigger = async (how: string) => {
      await menuHeader.waitFor({ state: "hidden" })
      const active = await trigger.evaluate((element) =>
        element === document.activeElement ? "" : document.activeElement?.tagName ?? "nothing"
      )
      if (active) throw new Error(`${how}: focus went to ${active}, not the trigger`)
    }

    // Escape goes in once the render has shown the menu, a microtask after the click, while the
    // effect that moves focus into it still waits for a frame.
    const atEscape = await trigger.evaluate(async (element: HTMLElement) => {
      element.focus()
      element.click()
      for (let i = 0; i < 20 && element.getAttribute("aria-expanded") !== "true"; i++) {
        await Promise.resolve()
      }
      const state = `expanded ${element.getAttribute("aria-expanded")}, focus on ` +
        (document.activeElement === element ? "the trigger" : document.activeElement?.tagName)
      element.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
      return state
    })
    if (atEscape !== "expanded true, focus on the trigger") {
      throw new Error(`the one-task try did not press Escape before the focus move: ${atEscape}`)
    }
    await focusOnTrigger("click and Escape in one page task")

    const tries = 40
    for (let i = 1; i <= tries; i++) {
      await trigger.focus()
      await trigger.click()
      await page.keyboard.press("Escape")
      await focusOnTrigger(`real input, try ${i} of ${tries}`)
    }
    return `focus on the trigger after the one-task try and ${tries} of ${tries} real tries`
  },
}

/** The busy demo's Sign out works this long; `holdTimer` keeps it busy until a spec releases it. */
const SIGN_OUT_MS = 3000

/** Waits for the next frame, so a press that got through has drawn its count. */
const nextFrame = (page: Page) =>
  page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())))

/**
 * The busy demo's Account menu, opened, with Sign out pressed by Enter and held busy. Throws
 * unless Sign out turned busy with focus and the menu open.
 */
async function busySignOut(page: Page) {
  const card = page.locator("#demo-DropdownItem")
  const menu = card.getByRole("menu", { name: "Account", exact: true })
  const item = card.locator(`[data-e2e="dropdown-busy-item"]`)
  const status = card.locator(`[data-e2e="dropdown-busy-status"]`)
  const focused = page.locator(":focus")
  const release = await holdTimer(page, SIGN_OUT_MS)
  await card.locator(`[data-e2e="dropdown-busy-trigger"]`).click()
  await menu.getByRole("menuitem", { name: "Profile" }).and(focused).waitFor()
  await page.keyboard.press("ArrowDown")
  await item.and(focused).waitFor()
  await page.keyboard.press("Enter")
  await item.and(page.locator(`[aria-busy="true"]`)).and(focused).waitFor()
  await item.locator("svg.animate-spin").waitFor()
  if (!await menu.isVisible()) throw new Error("the press that started the work closed the menu")
  return { card, menu, item, status, focused, release }
}

/**
 * `DropdownItem`'s `busy` (#1112): a busy item keeps focus and the menu, ignores presses in each
 * form and its hotkey, the arrow keys move on from it, and axe passes on a menu holding one.
 */
function busySpecs(): Spec[] {
  return [
    {
      name: "DropdownItem busy: Sign out keeps focus and the menu open while busy; a click, " +
        "Enter and its hotkey then run nothing, and focus stays on it when busy ends",
      pageId: "ui",
      run: async (page) => {
        const { menu, item, status, focused, release } = await busySignOut(page)
        // `force`: Playwright waits for an `aria-disabled` element to turn enabled before a click.
        await item.click({ force: true })
        await page.keyboard.press("Enter")
        await page.keyboard.press("Shift+Q")
        await nextFrame(page)
        const runs = await status.textContent()
        if (runs !== "Sign out runs: 1") throw new Error(`presses while busy got through: ${runs}`)
        if (!await menu.isVisible()) throw new Error("a press while busy closed the menu")
        await item.and(page.locator(`[aria-busy="true"]`)).and(focused).waitFor()
        await release()
        await item.and(page.locator(`:not([aria-busy])`)).and(focused).waitFor()
        if (!await menu.isVisible()) throw new Error("the menu closed when busy ended")
        return runs
      },
    },
    {
      name: "DropdownItem busy: from the focused busy Sign out, Arrow Down moves to Help, Arrow " +
        "Up back onto Sign out, and Arrow Up again to Profile",
      pageId: "ui",
      run: async (page) => {
        const { menu, item, focused } = await busySignOut(page)
        await page.keyboard.press("ArrowDown")
        await menu.getByRole("menuitem", { name: "Help" }).and(focused).waitFor()
        await page.keyboard.press("ArrowUp")
        await item.and(focused).waitFor()
        await page.keyboard.press("ArrowUp")
        await menu.getByRole("menuitem", { name: "Profile" }).and(focused).waitFor()
      },
    },
    ...(["light", "dark"] as const).map((colorScheme): Spec => ({
      name: `DropdownItem busy in the ${colorScheme} palette: the open menu with a busy item ` +
        "passes axe",
      pageId: "ui",
      colorScheme,
      run: async (page) => {
        await busySignOut(page)
        await axeCleanIn(page, `#demo-DropdownItem [role="menu"][aria-label="Account"]`)
      },
    })),
    {
      name: "DropdownItem busy, each form without keepOpen: a click on the busy button, link " +
        "and submit item runs nothing, routes and posts nothing, and leaves the menu open",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-DropdownItem")
        const menu = card.getByRole("menu", { name: "Busy items", exact: true })
        const status = card.locator(`[data-e2e="dropdown-busy-forms-status"]`)
        const url = page.url()
        await card.locator(`[data-e2e="dropdown-busy-forms-trigger"]`).click()
        await menu.waitFor()
        for (const name of ["A busy button", "A busy link", "A busy submit button"]) {
          await menu.getByRole("menuitem", { name, exact: true }).click({ force: true })
          await nextFrame(page)
          if (!await menu.isVisible()) throw new Error(`a click on "${name}" closed the menu`)
        }
        const counts = await status.textContent()
        if (counts !== "pressed 0, routed 0, posted 0" || page.url() !== url) {
          throw new Error(`${counts}, at ${page.url()} (was ${url})`)
        }
        return counts
      },
    },
  ]
}

/**
 * Once hydrated, opening a menu closes an unrelated open `MENU_GROUP` member but not one that holds
 * it, such as `SiteHeader`'s mobile menu; the spec builds both members around the guide's
 * start-anchored menu. The fallback's side, no group name when nested, is a server-render test.
 */
const nestedSpecs: Spec[] = [
  {
    name:
      "Dropdown once hydrated: opening it closes an unrelated open pc-menu details but leaves " +
      "an open pc-menu details around it open",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-Dropdown")
      const trigger = card.getByRole("button", { name: "Start-anchored actions", exact: true })
      const menu = card.getByRole("menu", { name: "Start-anchored actions", exact: true })
      await page.evaluate(() => {
        const other = document.createElement("details")
        other.name = "pc-menu"
        other.dataset.e2e = "unrelated-member"
        other.innerHTML = "<summary>Other menu</summary>"
        document.body.append(other)
        other.open = true
      })
      await trigger.click()
      await menu.waitFor()
      await page.locator(`[data-e2e="unrelated-member"]:not([open])`).waitFor({ state: "attached" })
      await page.keyboard.press("Escape")
      await menu.waitFor({ state: "hidden" })

      await trigger.evaluate((button) => {
        const root = button.parentElement
        if (!root) throw new Error("the trigger has no dropdown root")
        const host = document.createElement("details")
        host.name = "pc-menu"
        host.dataset.e2e = "ancestor-member"
        host.innerHTML = "<summary>Host menu</summary>"
        root.before(host)
        host.append(root)
        host.open = true
      })
      await trigger.click()
      await menu.waitFor()
      await hold(300)
      const hostOpen = await page.locator(`[data-e2e="ancestor-member"]`).evaluate((host) =>
        (host as HTMLDetailsElement).open
      )
      if (!hostOpen) throw new Error("opening the menu closed the details around it")
      return "unrelated member closed, ancestor stayed open"
    },
  },
]

/**
 * Dropdown in a shell with a fixed bottom tab bar (`pc-scroll-pb-tab-bar` on `:root` and a `z-10`
 * bottom bar matching `rail-shell-dock`): covers upward flip above the bar, downward placement
 * when there is room above the bar, and `revealBelow` scrolling clear of the bar (#2560).
 */
function bottomTabBarSpecs(): Spec[] {
  const withBottomBar = async (
    page: Page,
    viewport: { width: number; height: number },
    run: (ctx: {
      trigger: ReturnType<Page["locator"]>
      menu: ReturnType<Page["locator"]>
      barHeight: number
      barTop: number
      panelHeight: number
    }) => Promise<void>,
  ) => {
    await page.setViewportSize(viewport)
    const card = page.locator("#demo-Dropdown")
    const trigger = card.getByRole("button", { name: "Row actions", exact: true }).first()
    const menu = card.getByRole("menu", { name: "Row actions", exact: true })
    const setup = await page.evaluate(async () => {
      const root = document.documentElement
      const hadClass = root.classList.contains("pc-scroll-pb-tab-bar")
      const prevScrollBehavior = root.style.scrollBehavior
      root.classList.add("pc-scroll-pb-tab-bar")
      root.style.scrollBehavior = "auto"
      await document.fonts.ready
      const barHeight = parseFloat(getComputedStyle(root).scrollPaddingBottom) || 0
      const bar = document.createElement("div")
      bar.setAttribute("data-e2e", "test-bottom-tab-bar")
      bar.setAttribute("aria-hidden", "true")
      bar.style.cssText =
        `position:fixed;bottom:0;left:0;right:0;height:${barHeight}px;z-index:10;` +
        "background:var(--color-surface,#fff);border-top:1px solid var(--color-border,#ccc)"
      document.body.appendChild(bar)
      return { hadClass, prevScrollBehavior, barHeight, barTop: bar.getBoundingClientRect().top }
    })
    try {
      if (setup.barHeight <= 0) {
        throw new Error(`expected positive scroll-padding-bottom, got ${setup.barHeight}px`)
      }
      await trigger.evaluate((button) => {
        const offset = button.getBoundingClientRect().top - 40
        globalThis.scrollBy({ top: offset, behavior: "instant" })
      })
      await trigger.click()
      await menu.waitFor()
      const measured = await menu.boundingBox()
      if (!measured || measured.height <= 0) throw new Error("the Row actions menu is not drawn")
      await page.keyboard.press("Escape")
      await menu.waitFor({ state: "hidden" })
      await run({
        trigger,
        menu,
        barHeight: setup.barHeight,
        barTop: setup.barTop,
        panelHeight: measured.height,
      })
    } finally {
      await page.evaluate(({ hadClass, prevScrollBehavior }) => {
        document.querySelector(`[data-e2e="test-bottom-tab-bar"]`)?.remove()
        const root = document.documentElement
        if (!hadClass) root.classList.remove("pc-scroll-pb-tab-bar")
        root.style.scrollBehavior = prevScrollBehavior
      }, setup)
    }
  }

  return [
    {
      name:
        "Dropdown with bottom tab bar: a row just above the bar opens upward and every item can be tapped",
      pageId: "ui",
      run: async (page) => {
        await withBottomBar(page, { width: 390, height: 844 }, async ({
          trigger,
          menu,
          barTop,
          panelHeight,
        }) => {
          const needed = Math.ceil(panelHeight) + 8
          const targetBottom = 844 - needed - 2
          await trigger.evaluate((button, bottom) => {
            const offset = button.getBoundingClientRect().bottom - bottom
            globalThis.scrollBy({ top: offset, behavior: "instant" })
          }, targetBottom)
          const triggerBox = await trigger.boundingBox()
          if (!triggerBox) throw new Error("the trigger is not drawn")
          const bottom = triggerBox.y + triggerBox.height
          if (
            bottom > barTop || 844 - bottom < needed || barTop - bottom >= needed ||
            triggerBox.y < needed
          ) {
            throw new Error(
              `invalid precondition: ${JSON.stringify({ triggerBox, barTop, needed })}`,
            )
          }
          await trigger.click()
          await menu.waitFor()
          const state = await menu.evaluate((panel) => {
            const button = panel.parentElement?.querySelector("button[aria-haspopup]")
            const m = panel.getBoundingClientRect()
            const t = button?.getBoundingClientRect()
            const items = Array.from(panel.querySelectorAll<HTMLElement>(`[role="menuitem"]`)).map(
              (item) => ({
                label: item.textContent?.trim() ?? "",
                bottom: item.getBoundingClientRect().bottom,
              }),
            )
            return {
              opensUp: panel.hasAttribute("data-opens-up"),
              menuBottom: m.bottom,
              triggerTop: t?.top ?? -1,
              items,
            }
          })
          if (!state.opensUp || state.menuBottom > state.triggerTop || state.menuBottom > barTop) {
            throw new Error(
              `expected menu to open upward above the bar (barTop ${barTop}): ${
                JSON.stringify(state)
              }`,
            )
          }
          if (state.items.some((item) => item.bottom > barTop)) {
            throw new Error(
              `menu item sits behind the bottom bar (barTop ${barTop}): ${JSON.stringify(state)}`,
            )
          }
          await axeCleanIn(page, `#demo-Dropdown [role="menu"][aria-label="Row actions"]`)
          for (const label of ["View profile", "Settings", "Delete"]) {
            await menu.getByRole("menuitem", { name: label, exact: true }).waitFor({
              state: "visible",
            })
          }
          await menu.getByRole("menuitem", { name: "Delete", exact: true }).click()
          await menu.waitFor({ state: "hidden" })
        })
      },
    },
    {
      name: "Dropdown with bottom tab bar: a menu with room above the bar still opens downward",
      pageId: "ui",
      run: async (page) => {
        await withBottomBar(page, { width: 390, height: 844 }, async ({
          trigger,
          menu,
          barTop,
          panelHeight,
        }) => {
          await trigger.evaluate((button) => {
            const offset = button.getBoundingClientRect().top - 120
            globalThis.scrollBy({ top: offset, behavior: "instant" })
          })
          const triggerBox = await trigger.boundingBox()
          if (!triggerBox) throw new Error("the trigger is not drawn")
          const needed = Math.ceil(panelHeight) + 8
          if (barTop - (triggerBox.y + triggerBox.height) < needed) {
            throw new Error(
              `invalid precondition: no room above bar ${
                JSON.stringify({ triggerBox, barTop, needed })
              }`,
            )
          }
          await trigger.click()
          await menu.waitFor()
          const state = await menu.evaluate((panel) => {
            const button = panel.parentElement?.querySelector("button[aria-haspopup]")
            const m = panel.getBoundingClientRect()
            const t = button?.getBoundingClientRect()
            return {
              opensUp: panel.hasAttribute("data-opens-up"),
              menuTop: m.top,
              menuBottom: m.bottom,
              triggerBottom: t?.bottom ?? -1,
            }
          })
          if (state.opensUp || state.menuTop < state.triggerBottom || state.menuBottom > barTop) {
            throw new Error(
              `expected menu to open downward above the bar (barTop ${barTop}): ${
                JSON.stringify(state)
              }`,
            )
          }
        })
      },
    },
    {
      name:
        "Dropdown with bottom tab bar: a menu fitting neither way above the bar opens downward and scrolls clear of the bar",
      pageId: "ui",
      run: async (page) => {
        await withBottomBar(page, { width: 390, height: 400 }, async ({
          trigger,
          menu,
          barTop,
          panelHeight,
        }) => {
          const needed = Math.ceil(panelHeight) + 8
          const targetTop = needed - 20
          await trigger.evaluate((button, top) => {
            const offset = button.getBoundingClientRect().top - top
            globalThis.scrollBy({ top: offset, behavior: "instant" })
          }, targetTop)
          const triggerBox = await trigger.boundingBox()
          if (!triggerBox) throw new Error("the trigger is not drawn")
          const bottom = triggerBox.y + triggerBox.height
          if (triggerBox.y >= needed || barTop - bottom >= needed || 400 - bottom < needed) {
            throw new Error(
              `invalid precondition: ${JSON.stringify({ triggerBox, barTop, needed })}`,
            )
          }
          await trigger.click()
          await menu.waitFor()
          const state = await menu.evaluate(async (panel) => {
            await new Promise((resolve) => requestAnimationFrame(resolve))
            await new Promise((resolve) => requestAnimationFrame(resolve))
            const button = panel.parentElement?.querySelector("button[aria-haspopup]")
            const m = panel.getBoundingClientRect()
            const t = button?.getBoundingClientRect()
            return {
              opensUp: panel.hasAttribute("data-opens-up"),
              menuTop: m.top,
              menuBottom: m.bottom,
              triggerBottom: t?.bottom ?? -1,
            }
          })
          if (
            state.opensUp || state.menuTop < state.triggerBottom || state.menuBottom > barTop + 1
          ) {
            throw new Error(
              `expected downward menu scrolled clear of barTop ${barTop}: ${JSON.stringify(state)}`,
            )
          }
        })
      },
    },
  ]
}

export const specs: readonly Spec[] = [
  ...[390, 1440].flatMap((width) =>
    ["ltr", "rtl"].map((dir): Spec => ({
      name: `Dropdown above a scrolling cell at ${width}px ${dir}: all actions stay reachable`,
      pageId: "ui",
      colorScheme: dir === "ltr" ? "light" : "dark",
      run: async (page) => {
        await page.setViewportSize({ width, height: 820 })
        const card = page.locator("#demo-Dropdown")
        const trigger = card.locator('button[aria-label="Row actions"]')
        const height = await trigger.evaluate(async (button, { dir, width }) => {
          await document.fonts.ready
          const root = button.parentElement!
          const table = document.createElement("table")
          table.dir = dir
          table.style.cssText = "position:fixed;left:32px;width:290px;table-layout:fixed;z-index:99"
          table.style.top = width === 390 ? "350px" : "740px"
          root.before(table)
          const cell = table.insertRow().insertCell()
          cell.style.cssText = "overflow:auto;text-align:center"
          cell.append(root)
          return cell.offsetHeight
        }, { dir, width })
        const menu = card.getByRole("menu", { name: "Row actions", exact: true })
        const last = menu.getByRole("menuitem", { name: "Delete" })
        await trigger.click()
        await menu.locator(":focus").waitFor()
        const layout = await menu.evaluate((panel) => {
          const cell = panel.closest("td")!
          const box = panel.getBoundingClientRect()
          const root = panel.parentElement!.getBoundingClientRect()
          return {
            height: cell.offsetHeight,
            scroll: cell.scrollTop,
            layered: panel.matches(":popover-open"),
            gap: Math.max(root.top - box.bottom, box.top - root.bottom),
            end: getComputedStyle(cell).direction === "rtl"
              ? root.left - box.left
              : root.right - box.right,
            up: box.bottom < root.top,
          }
        })
        if (
          !layout.layered || layout.height !== height || layout.scroll ||
          Math.abs(layout.end) > 1 ||
          layout.up !== (width === 1440) || Math.abs(layout.gap - 8) > 1
        ) {
          throw new Error(`Menu out of place above the ${height}px cell: ${JSON.stringify(layout)}`)
        }
        await expectNotCovered(trigger)
        await expectNotCovered(last)
        await axeCleanIn(page, '#demo-Dropdown [role="menu"][aria-label="Row actions"]')
        await page.keyboard.press("ArrowUp")
        if (!await last.evaluate((item) => item.matches(":focus"))) {
          throw new Error("ArrowUp missed Delete")
        }
        await page.keyboard.press("Escape")
        if (!await trigger.evaluate((button) => button.matches(":focus"))) {
          throw new Error("Escape lost focus")
        }
        await trigger.click()
        await last.click()
        if (await menu.isVisible()) throw new Error("Delete left the menu open")
        if (width === 390) {
          await page.setViewportSize({ width, height: 270 })
          const up = dir === "ltr"
          await trigger.evaluate((button, up) => {
            button.closest("table")!.style.top = up ? "120px" : "76px"
            document.documentElement.style.scrollPaddingBottom = up ? "0px" : "32px"
          }, up)
          await trigger.press("Enter")
          await menu.locator(":focus").waitFor()
          await axeCleanIn(page, '#demo-Dropdown [role="menu"][aria-label="Row actions"]')
          await page.keyboard.press("ArrowUp")
          const short = await last.evaluate((item) => {
            const panel = item.closest('[role="menu"]')!
            const box = panel.getBoundingClientRect()
            const root = panel.parentElement!.getBoundingClientRect()
            return {
              top: box.top,
              bottom: box.bottom,
              gap: Math.max(root.top - box.bottom, box.top - root.bottom),
              focused: item.matches(":focus"),
              scroll: panel.scrollTop,
              cell: panel.closest("td")!.scrollTop,
            }
          })
          if (
            !short.focused || !short.scroll || short.cell || Math.abs(short.gap - 8) > 1 ||
            (up ? short.top !== 0 : short.bottom !== 238)
          ) throw new Error(`Short menu missed the available space: ${JSON.stringify(short)}`)
          await expectNotCovered(trigger)
          await expectNotCovered(last)
          await last.click()
          if (await menu.isVisible()) throw new Error("Delete left the short menu open")
        }
        await trigger.click()
        await menu.locator(":focus").waitFor()
        await trigger.evaluate(async (button) => {
          const cell = button.closest("td")!
          cell.appendChild(document.createElement("div")).style.width = "500px"
          cell.scrollLeft = getComputedStyle(cell).direction === "rtl" ? -20 : 20
          if (!cell.scrollLeft) throw new Error("The test cell did not scroll")
          await new Promise(requestAnimationFrame)
          await new Promise(requestAnimationFrame)
        })
        if (await menu.isVisible()) throw new Error("Scrolling left the menu behind")
        await trigger.click()
        await menu.locator(":focus").waitFor()
        if (
          await menu.evaluate((panel) => {
            panel.closest("tr")!.remove()
            return panel.matches(":popover-open") || panel.getClientRects().length > 0
          })
        ) throw new Error("Removing the row left the menu behind")
      },
    }))
  ),
  {
    name: "Dropdown above a scrolling cell keeps panelClasses overflow-y-auto scrollable",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const trigger = page.locator('#demo-FilterBar button[data-e2e="filter-event"]')
      await trigger.evaluate((button) => {
        const root = button.parentElement!
        const table = document.createElement("table")
        table.style.cssText =
          "position:fixed;top:120px;left:32px;width:290px;table-layout:fixed;z-index:99"
        root.before(table)
        const cell = table.insertRow().insertCell()
        cell.style.cssText = "overflow:auto"
        cell.append(root)
      })
      await trigger.click()
      const menu = page.locator('#demo-FilterBar [role="menu"][aria-label="Event"]')
      await menu.waitFor()
      const state = await menu.evaluate((inner) => {
        const node = inner.parentElement!
        node.scrollTop = node.scrollHeight
        return {
          layered: node.matches(":popover-open"),
          overflowY: getComputedStyle(node).overflowY,
          scrollHeight: node.scrollHeight,
          clientHeight: node.clientHeight,
          scrollTop: node.scrollTop,
        }
      })
      if (
        !state.layered || state.overflowY !== "auto" ||
        state.scrollHeight <= state.clientHeight || state.scrollTop <= 0
      ) {
        throw new Error(
          `Scrollable dropdown panel lost overflow scrolling: ${JSON.stringify(state)}`,
        )
      }
      await page.keyboard.press("Escape")
    },
  },
  ...nestedSpecs,
  ...dropdownSheetSpecs(),
  ...bottomTabBarSpecs(),
  earlyEscapeSpec,
  ...openFocusSpecs(),
  ...busySpecs(),
  rowHeightSpec,
  autoDirectionSpec,
  opensDownSpec,
  flipsUpSpec,
  fitsPhoneSpec,
  ...dangerItemContrastSpecs(),
  ...itemFocusRingSpecs(),
  ...[true, false].map((open): Spec => ({
    name: open
      ? "Dropdown opened before hydration focuses its first item until Escape returns focus to " +
        "the trigger and leaves a named vertical menu with its items out of the tab order"
      : "Dropdown trigger focused before hydration keeps focus as a menu button",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-Dropdown")
      const summary = 'summary[aria-label="Row actions"]'
      let acted = false
      await beforeAndAfterHydration(page, async () => {
        if (acted) return
        acted = true
        if (open) {
          await card.locator(summary).click()
          await card.locator(`details[open] > ${summary} + div`).waitFor()
        } else {
          await card.locator(summary).focus()
          await card.locator(`${summary}:focus`).waitFor()
        }
      })

      const trigger = 'button[aria-haspopup="menu"][aria-label="Row actions"]'
      const collapsed = card.locator(`${trigger}[aria-expanded="false"]:focus`)
      if (!open) return await collapsed.waitFor()

      const panel = `#demo-Dropdown ${trigger} + div[role="menu"][aria-label="Row actions"]`
      await card.locator(`${trigger}[aria-expanded="true"]`).waitFor()
      await page.locator(panel).locator("a, button").first().and(
        page.locator('[role="menuitem"]:focus'),
      ).waitFor()
      await axeCleanIn(page, panel)
      await page.keyboard.press("Escape")
      await collapsed.waitFor()
      const menu = page.locator(`${panel}[aria-orientation="vertical"]`)
      await menu.waitFor({ state: "attached" })
      await menu.waitFor({ state: "hidden" })
      const items = menu.locator("a, button")
      const total = await items.count()
      const correct = await items.and(page.locator('[role="menuitem"][tabindex="-1"]')).count()
      if (total !== 3 || correct !== total) {
        throw new Error(
          `${correct} of ${total} items are menuitems out of the tab order, expected 3`,
        )
      }
    },
  })),
  {
    name: "DropdownItem newTab: the link is a menu item that opens in a new tab, is announced " +
      "as doing so, and the menu passes axe",
    pageId: "ui",
    run: async (page) => {
      const menu = page.locator(`#demo-DropdownItem [role="menu"][aria-label="Item shapes"]`)
      const item = menu.getByRole("menuitem", { name: /opens in a new tab/ })
      await item.waitFor()
      const seen = await item.evaluate((element) => ({
        e2e: element.getAttribute("data-e2e"),
        target: element.getAttribute("target"),
        rel: element.getAttribute("rel"),
      }))
      if (
        seen.e2e !== "dropdown-item-new-tab" || seen.target !== "_blank" ||
        !seen.rel?.includes("noopener")
      ) {
        throw new Error(`the new-tab item: ${JSON.stringify(seen)}`)
      }
      await axeCleanIn(page, `#demo-DropdownItem [role="menu"][aria-label="Item shapes"]`)
      return JSON.stringify(seen)
    },
  },
  {
    name:
      "DropdownItem: in a menu capped at 240 px a 30-character label wraps onto a second line " +
      "and its two-key hint stays whole inside the menu",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-DropdownItem")
      await card.locator(`[data-e2e="dropdown-long-label-trigger"]`).click()
      const menu = card.getByRole("menu", { name: "Long label", exact: true })
      const item = menu.locator(`[data-e2e="dropdown-long-label-item"]`)
      await item.waitFor()
      const seen = await item.evaluate((element) => {
        const box = (node: Element) => node.getBoundingClientRect().toJSON() as DOMRect
        const hint = element.querySelector("[data-hotkey-hint]")
        const lineHeight = parseFloat(getComputedStyle(element).lineHeight)
        return {
          panel: box(element.closest('[role="menu"]')!),
          hint: hint === null ? null : box(hint),
          hintText: hint?.textContent,
          item: box(element),
          lineHeight,
        }
      })
      const { panel, hint, item: row, lineHeight } = seen
      const inside = hint !== null && hint.width > 0 && hint.left >= panel.left &&
        hint.right <= panel.right && hint.top >= panel.top && hint.bottom <= panel.bottom
      // One line of text plus the row's padding is under two line heights; a wrapped label is over.
      const wrapped = row.height > 2 * lineHeight
      if (Math.round(panel.width) !== 240 || !inside || !wrapped) {
        throw new Error(`menu, hint and item boxes: ${JSON.stringify(seen)}`)
      }
      return `hint "${seen.hintText}" ends ${Math.round(panel.right - hint.right)} px inside ` +
        `the menu; item ${Math.round(row.height)} px tall`
    },
  },
  {
    name:
      "Dropdown: a menu with no width cap opened from an icon trigger keeps every item on one " +
      "line",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-Dropdown")
      await card.getByRole("button", { name: "Row actions", exact: true }).first().click()
      const menu = card.getByRole("menu", { name: "Row actions", exact: true })
      await menu.getByRole("menuitem").first().waitFor()
      const rows = await menu.getByRole("menuitem").evaluateAll((items) =>
        items.map((element) => ({
          text: element.textContent?.trim(),
          height: element.getBoundingClientRect().height,
          lineHeight: parseFloat(getComputedStyle(element).lineHeight),
        }))
      )
      const wrapped = rows.filter((row) => row.height > 2 * row.lineHeight)
      if (rows.length === 0 || wrapped.length > 0) {
        throw new Error(`wrapped items: ${JSON.stringify(wrapped.length ? wrapped : rows)}`)
      }
      return `${rows.length} items, each on one line`
    },
  },
  {
    name:
      "DropdownItem: the arrow keys reach an unchecked group of a switcher, Enter chooses it, " +
      "the check moves to it, the menu closes with focus on its trigger and reopens on it",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-DropdownItem")
      const trigger = card.locator(`[data-e2e="dropdown-checked-trigger"]`)
      const menu = card.getByRole("menu", { name: "Switch group", exact: true })
      const choice = (name: string, checked: boolean) =>
        menu.getByRole("menuitemradio", { name, exact: true, checked })
      const focused = page.locator(":focus")

      await trigger.click()
      await choice("Family", true).and(focused).waitFor()
      await choice("Work", false).waitFor()
      await page.keyboard.press("ArrowDown")
      await choice("Work", false).and(focused).waitFor()
      await page.keyboard.press("Enter")
      await card.locator(`[data-e2e="dropdown-checked-status"]`)
        .getByText("Group: Work", { exact: true }).waitFor()
      await trigger.and(page.locator(`[aria-expanded="false"]`)).and(focused).waitFor()

      await trigger.press("Enter")
      await choice("Work", true).and(focused).waitFor()
      await choice("Family", false).waitFor()
      const marks = await menu.getByRole("menuitemradio").evaluateAll((items) =>
        items.map((item) => [
          item.textContent?.trim(),
          item.querySelector("svg") !== null,
          item.firstElementChild?.getBoundingClientRect().width,
        ])
      )
      const widths = new Set(marks.map(([, , width]) => width))
      const checks = marks.filter(([, hasCheck]) => hasCheck).map(([name]) => name)
      if (checks.join() !== "Work" || widths.size !== 1) {
        throw new Error(`items (name, check, slot width): ${JSON.stringify(marks)}`)
      }
      return `slot ${[...widths][0]} px on every item`
    },
  },
  {
    // `LanguagePicker`'s menu is the guide's dropdown of checked links.
    name: 'DropdownItem: a checked link says aria-current="page" in the prerendered markup and ' +
      'aria-checked="true" once hydrated, where it no longer says aria-current',
    pageId: "ui",
    run: async (page) => {
      const read = () =>
        page.evaluate(() => {
          const trigger = document.querySelector(`#demo-LanguagePicker [data-e2e="language-menu"]`)
          const attributes = (tag: string) => {
            const link = trigger?.parentElement?.querySelector(`a[hreflang="${tag}"]`)
            if (!link) throw new Error(`the language menu has no ${tag} link`)
            return ["role", "aria-current", "aria-checked"].map((name) =>
              `${name}=${link.getAttribute(name)}`
            ).join(" ")
          }
          return { checked: attributes("en"), unchecked: attributes("de") }
        })
      const { before, after } = await beforeAndAfterHydration(page, read)
      const wanted = {
        before: {
          checked: "role=null aria-current=page aria-checked=null",
          unchecked: "role=null aria-current=false aria-checked=null",
        },
        after: {
          checked: "role=menuitemradio aria-current=null aria-checked=true",
          unchecked: "role=menuitemradio aria-current=null aria-checked=false",
        },
      }
      const got = JSON.stringify({ before, after })
      if (got !== JSON.stringify(wanted)) throw new Error(got)
      return `English: ${before.checked}, then ${after.checked}`
    },
  },
  {
    name: "Dropdown: Escape and ArrowDown from an input method leave the menu open (#2457)",
    pageId: "ui",
    run: async (page) => {
      const menu = page.locator(`#demo-Dropdown [role="menu"][aria-label="Bulk actions"]`)
      const trigger = menu.locator("..").locator("button[aria-haspopup]")
      await trigger.click()
      const focused = menu.locator(`[role="menuitem"]:focus`)
      await focused.waitFor()
      const firstLabel = await focused.textContent()
      const prevented = await focused.evaluate((item) => {
        const send = (init: KeyboardEventInit) =>
          !item.dispatchEvent(
            new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }),
          )
        return {
          escapeComposing: send({ key: "Escape", isComposing: true }),
          escape229: send({ key: "Escape", keyCode: 229 }),
          arrowComposing: send({ key: "ArrowDown", isComposing: true }),
        }
      })
      await hold(300)
      if (prevented.escapeComposing || prevented.escape229 || prevented.arrowComposing) {
        throw new Error(`IME key press was prevented: ${JSON.stringify(prevented)}`)
      }
      if (await trigger.getAttribute("aria-expanded") !== "true") {
        throw new Error("IME Escape closed the dropdown")
      }
      if (await focused.textContent() !== firstLabel) {
        throw new Error("IME ArrowDown moved focus in the dropdown")
      }
      await page.keyboard.press("Escape")
      await menu.waitFor({ state: "hidden" })
    },
  },
  {
    name: "DropdownItem demo: Tab reaches the danger item and skips disabled items (#2500)",
    pageId: "ui",
    run: async (page) => {
      const menu = page.locator(`#demo-DropdownItem [role="menu"][aria-label="Item shapes"]`)
      const first = menu.locator(`[role="menuitem"]`).first()
      await first.scrollIntoViewIfNeeded()
      await first.focus()
      await first.and(page.locator(":focus")).waitFor()
      const seen: string[] = []
      let reachedDanger = false
      for (let step = 0; step < 20; step++) {
        await page.keyboard.press("Tab")
        const state = await menu.evaluate((root) => {
          const active = document.activeElement
          return {
            inside: active !== null && root.contains(active),
            e2e: active?.getAttribute("data-e2e") ?? null,
          }
        })
        if (!state.inside) break
        if (state.e2e !== null) seen.push(state.e2e)
        if (state.e2e === "dropdown-item-danger") reachedDanger = true
        if (
          state.e2e === "dropdown-item-disabled" ||
          state.e2e === "dropdown-item-disabled-danger"
        ) {
          throw new Error(`Tab focused disabled item ${state.e2e}`)
        }
      }
      if (!reachedDanger) {
        throw new Error(`Tab did not reach dropdown-item-danger (saw: ${seen.join(", ")})`)
      }
      return `reached danger; skipped disabled (${seen.join(", ")})`
    },
  },
]
