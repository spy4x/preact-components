import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { beforeAndAfterHydration } from "./shared.ts"

/**
 * `IconPicker`: the card's picker in English and, after the language chips, in Russian. The search
 * finds the car by its Russian name and by "car", every tile is named in the reader's language,
 * Enter in the search box chooses and never submits the form, ArrowDown moves to the checked tile,
 * Escape empties the box, none of those keys acts while text is being composed, text typed before
 * hydration is kept and filters the tiles (#1954), a search with no match offers Clear search, the
 * form submits the chosen icon (or None) exactly once whether or not a search hides its tile, and
 * axe passes in both palettes at 390 and 1440 px with a tile's name bubble showing.
 */
function iconPickerSpecs(): Spec[] {
  const card = (page: Page) => page.locator("#demo-IconPicker")
  const search = (page: Page) => card(page).locator(`[data-e2e="icon-picker-search"]`)
  const stored = (page: Page, text: string) =>
    card(page).locator(`[data-e2e="icon-picker-value"]`).getByText(text).waitFor()
  return [
    {
      name: "IconPicker: a focused tile is described by the hint, not only its group",
      pageId: "ui",
      run: async (page) => {
        const tile = card(page).getByRole("group", { name: "Icon", exact: true }).getByRole("radio")
          .first()
        await tile.focus()
        const hint = "Shown next to the category in lists and reports."
        const described = await tile.evaluate((element) =>
          (element.getAttribute("aria-describedby") ?? "").split(" ")
            .map((id) => document.getElementById(id)?.textContent ?? "").join(" ")
        )
        if (!described.includes(hint)) {
          throw new Error(
            `expected the focused tile to be described by the hint, got "${described}"`,
          )
        }
      },
    },
    {
      name:
        "IconPicker: in Russian the search finds the car by машина and by car, and each tile is named in Russian",
      pageId: "ui",
      run: async (page) => {
        await card(page).getByText("Русский", { exact: true }).click()
        await card(page).getByRole("radio", { name: "Русский", checked: true }).waitFor()
        const group = card(page).getByRole("group", { name: "Значок", exact: true })
        await group.getByRole("radio", { name: "Машина", exact: true, checked: true }).waitFor()
        await group.getByRole("radio", { name: "Дом", exact: true }).waitFor()
        for (const query of ["машина", "car"]) {
          await search(page).fill(query)
          await group.getByRole("radio", { name: "Машина", exact: true }).waitFor()
          const count = await group.getByRole("radio").count()
          if (count > 6) throw new Error(`"${query}" left ${count} icons`)
        }
        await card(page).getByRole("status").getByText(/значк/).waitFor()
      },
    },
    {
      name:
        "IconPicker: in Arabic the picker switches to RTL, names tiles in Arabic, and finds smartphone by موبايل",
      pageId: "ui",
      run: async (page) => {
        await card(page).getByText("العربية", { exact: true }).click()
        await card(page).getByRole("radio", { name: "العربية", checked: true }).waitFor()
        const dir = await card(page).locator(`[data-e2e="icon-picker"]`).evaluate((element) =>
          element.closest("[dir]")?.getAttribute("dir")
        )
        if (dir !== "rtl") throw new Error(`expected dir="rtl" for Arabic, got "${dir}"`)
        const group = card(page).getByRole("group", { name: "أيقونة", exact: true })
        await group.getByRole("radio", { name: "سيارة", exact: true, checked: true }).waitFor()
        await search(page).fill("موبايل")
        const phone = group.getByRole("radio", { name: "هاتف", exact: true })
        await phone.waitFor()
        const value = await phone.getAttribute("value")
        if (value !== "smartphone") {
          throw new Error(`expected "smartphone" for موبايل, got "${value}"`)
        }
        const count = await group.getByRole("radio").count()
        if (count > 6) throw new Error(`"موبايل" left ${count} icons`)
      },
    },
    {
      name: "IconPicker: a tile's name bubble stays below the search box at 390 and 1440 px",
      pageId: "ui",
      run: async (page) => {
        for (const width of [390, 1440]) {
          await page.setViewportSize({ width, height: 900 })
          const firstTile = card(page).locator("label").filter({
            has: page.locator(`[data-e2e="icon-picker-tile"]`),
          }).first()
          await firstTile.hover()
          const hint = firstTile.locator("[data-icon-hint]")
          await hint.waitFor({ state: "visible" })
          const searchBox = await search(page).boundingBox()
          const hintBox = await hint.boundingBox()
          if (!searchBox || !hintBox) {
            throw new Error(`missing bounding box at ${width} px`)
          }
          if (hintBox.y < searchBox.y + searchBox.height) {
            throw new Error(
              `at ${width} px the bubble starts at ${hintBox.y}, overlapping the search box ending at ${
                searchBox.y + searchBox.height
              }`,
            )
          }
        }
      },
    },
    {
      name:
        "IconPicker: Enter in the search chooses the first icon without submitting the form, ArrowDown moves to the checked tile, Escape empties the box",
      pageId: "ui",
      run: async (page) => {
        await search(page).fill("coffee")
        await search(page).press("Enter")
        await stored(page, "coffee")
        await card(page).locator(`[data-e2e="icon-picker-value"]`).getByText("saves: 0").waitFor()
        await search(page).press("ArrowDown")
        const focused = await page.evaluate(() => {
          const element = document.activeElement as HTMLInputElement | null
          return element?.type === "radio" && element.checked ? element.value : null
        })
        if (focused !== "coffee") throw new Error(`ArrowDown focused ${focused}`)
        await search(page).fill("tea")
        await search(page).press("Escape")
        const left = await search(page).inputValue()
        if (left !== "") throw new Error(`Escape left "${left}" in the search box`)
      },
    },
    {
      name:
        "IconPicker: Enter and Escape in the search change nothing while text is being composed, and a plain Enter still chooses",
      pageId: "ui",
      run: async (page) => {
        const note = card(page).locator(`[data-e2e="icon-picker-value"]`)
        const frames = () =>
          page.evaluate(() =>
            new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
          )
        // A composing press cannot be typed from here; a dispatched one reaches the same handler.
        const press = (key: string, init: KeyboardEventInit) =>
          search(page).evaluate((input, [key, init]) => {
            input.dispatchEvent(
              new KeyboardEvent("keydown", {
                key: key as string,
                ...init as KeyboardEventInit,
                bubbles: true,
                cancelable: true,
              }),
            )
          }, [key, init])
        await search(page).fill("coffee")
        const before = (await note.textContent())?.trim()
        for (
          const [key, init] of [
            ["Enter", { isComposing: true }],
            ["Enter", { isComposing: false, keyCode: 229 }],
            ["Escape", { isComposing: true }],
          ] as const
        ) {
          await press(key, init)
          await frames()
          const left = await search(page).inputValue()
          if (left !== "coffee") throw new Error(`composing ${key} left "${left}" in the box`)
          const after = (await note.textContent())?.trim()
          if (after !== before) {
            throw new Error(`composing ${key} changed "${before}" to "${after}"`)
          }
        }
        await search(page).press("Enter")
        await stored(page, "coffee")
      },
    },
    {
      name: "IconPicker: text typed before hydration is kept and filters the tiles",
      pageId: "ui",
      run: async (page) => {
        let typed = false
        await beforeAndAfterHydration(page, async () => {
          if (typed) return
          typed = true
          await search(page).fill("coffee")
        })
        // Two frames: the mount effect and the render it causes have run, so what follows is read.
        await page.evaluate(() =>
          new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        )
        const value = await search(page).inputValue()
        if (value !== "coffee") throw new Error(`the box reads "${value}" after hydration`)
        const names = await card(page).getByRole("radio").evaluateAll((radios) =>
          radios.map((radio) => (radio as HTMLInputElement).value)
        )
        if (!names.includes("coffee") || names.includes("car") || names.length > 6) {
          throw new Error(`the tiles after hydration are ${JSON.stringify(names)}`)
        }
      },
    },
    {
      name: "IconPicker: a search with no match says so and Clear search brings every icon back",
      pageId: "ui",
      run: async (page) => {
        await search(page).fill("zzz")
        // The visible message, not the live region that says the same words.
        await card(page).locator("p:not([role=status])", { hasText: "No icon matches “zzz”." })
          .waitFor()
        await card(page).getByRole("button", { name: "Clear search", exact: true }).last().click()
        await card(page).getByRole("radio", { name: "Car", exact: true }).waitFor()
        const count = await card(page).locator(`[data-e2e="icon-picker-tile"]`).count()
        if (count !== 43) throw new Error(`${count} tiles after clearing, not 43`)
      },
    },
    {
      name:
        "IconPicker: the form submits the chosen icon, or None, while a search hides its tile, and once while it shows",
      pageId: "ui",
      run: async (page) => {
        const posted = () =>
          card(page).locator("form").evaluate((form) =>
            new FormData(form as HTMLFormElement).getAll("icon")
          )
        const radio = (name: string) => card(page).getByRole("radio", { name, exact: true })
        const noMatch = card(page).locator("p:not([role=status])", { hasText: "No icon matches" })
        /** Types `query`, waits until `rendered` shows the result, then reads what the form posts. */
        const expectPosted = async (
          query: string,
          rendered: () => Promise<void>,
          expected: string[],
        ) => {
          await search(page).fill(query)
          await rendered()
          const got = JSON.stringify(await posted())
          if (got !== JSON.stringify(expected)) {
            throw new Error(`searching "${query}" posts ${got}, not ${JSON.stringify(expected)}`)
          }
        }
        await card(page).getByRole("radio", { name: "Car", exact: true, checked: true }).waitFor()
        await expectPosted("coffee", () => radio("Car").waitFor({ state: "detached" }), ["car"])
        await expectPosted("zzz", () => noMatch.waitFor(), ["car"])
        await expectPosted("car", () => radio("Car").waitFor(), ["car"])
        await search(page).fill("")
        await card(page).locator("label").filter({
          has: page.getByRole("radio", { name: "No icon", exact: true }),
        }).click()
        await stored(page, "none")
        await expectPosted("coffee", () => radio("No icon").waitFor({ state: "detached" }), [
          "None",
        ])
      },
    },
    ...(["light", "dark"] as const).flatMap((colorScheme) =>
      [390, 1440].map((width): Spec => ({
        name:
          `IconPicker: axe finds no violation with a tile's name showing at ${width} px, ${colorScheme}`,
        pageId: "ui",
        colorScheme,
        run: async (page) => {
          const start = performance.now()
          const trace = (step: string) => {
            const ms = Math.round(performance.now() - start)
            console.info(`IconPicker: axe ${width}px ${colorScheme} +${ms}ms ${step}`)
          }
          trace("set viewport")
          await page.setViewportSize({ width, height: 900 })
          trace("focus search")
          await search(page).focus()
          trace("press ArrowDown")
          await search(page).press("ArrowDown")
          trace("wait for the focused tile's name")
          await card(page).locator("input:focus ~ [data-icon-hint]").waitFor()
          trace("run axe")
          const result = await axeCleanIn(page, ["#demo-IconPicker"])
          trace("finished")
          return result
        },
      }))
    ),
  ]
}

export const specs: readonly Spec[] = [
  ...iconPickerSpecs(),
]
