import type { Locator, Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { checkStrictCspParity } from "./shared.ts"

/** Where one chip sits: its left edge, width and top, in CSS pixels. */
interface ChipBox {
  text: string
  left: number
  width: number
  top: number
}

/** Every chip of a group, in DOM order. */
async function chipBoxes(group: Locator): Promise<ChipBox[]> {
  return await group.evaluate((element) =>
    [...element.querySelectorAll("button")].map((button) => {
      const r = button.getBoundingClientRect()
      return { text: button.textContent?.trim() ?? "", left: r.left, width: r.width, top: r.top }
    })
  )
}

/** Throws when any chip's left edge or width moved more than half a pixel. */
function assertStill(before: ChipBox[], after: ChipBox[], press: string): void {
  const moved = after.filter((chip, index) =>
    Math.abs(chip.left - before[index].left) > 0.5 ||
    Math.abs(chip.width - before[index].width) > 0.5
  )
  if (moved.length > 0) {
    throw new Error(
      `pressing ${press} moved ${JSON.stringify(moved)}; before: ${JSON.stringify(before)}`,
    )
  }
}

/** A group of the guide's card, the chip to press on and the chip to press off. */
const GROUPS = [
  { name: "Repeat on", on: "Tue", off: "Mon" },
  { name: "Coloured tags", on: "Ideas", off: "Urgent" },
] as const

export const specs: readonly Spec[] = [
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name:
      `ToggleChips: axe finds no violation on the chips, text colour contrast included, ${colorScheme}`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      const card = page.locator("#demo-ToggleChips")
      await card.getByRole("button", { name: "home", pressed: false }).waitFor()
      await card.getByRole("button", { name: "work", pressed: true }).waitFor()
      return await axeCleanIn(page, ["#demo-ToggleChips"])
    },
  })),
  ...([390, 1280] as const).flatMap((width) =>
    GROUPS.map((group): Spec => ({
      name:
        `ToggleChips: at ${width} px pressing a chip on and off moves no chip of "${group.name}"`,
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width, height: 900 })
        const chips = page.locator(
          `#demo-ToggleChips [role="group"][aria-label="${group.name}"]`,
        )
        await chips.getByRole("button", { name: group.off, pressed: true }).waitFor()
        const start = await chipBoxes(chips)
        await chips.getByRole("button", { name: group.on, pressed: false }).click()
        await chips.getByRole("button", { name: group.on, pressed: true }).waitFor()
        assertStill(start, await chipBoxes(chips), group.on)
        await chips.getByRole("button", { name: group.off, pressed: true }).click()
        await chips.getByRole("button", { name: group.off, pressed: false }).waitFor()
        assertStill(start, await chipBoxes(chips), group.off)
        return `${start.length} chips still after pressing ${group.on} on and ${group.off} off`
      },
    }))
  ),
  {
    name:
      "ToggleChips: at 375 px seven weekday chips wrap inside the card, each at least 44 px high and wide",
    pageId: "ui",
    run: async (page) => await weekdayFit(page, 375, false),
  },
  {
    name:
      "ToggleChips: at 390 px seven weekday chips fit one 358 px row, each at least 44 px high and wide",
    pageId: "ui",
    run: async (page) => await weekdayFit(page, 390, true),
  },
  {
    name:
      "ToggleChips and LinkChips: at 390 px every chip, a short one such as All included, is at least 44 px wide and high",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const toggles = page.locator(`#demo-ToggleChips [role="group"] button`)
      const links = page.locator(`#demo-LinkChips nav[aria-label="Topics"] a`)
      await toggles.first().waitFor()
      await links.first().waitFor()
      // The demo's "All 24" becomes "All", an option without a count: the shortest link chip.
      await links.first().evaluate((link) => link.textContent = "All")
      const sizes = [
        ...await toggles.evaluateAll(chipSizes),
        ...await links.evaluateAll(chipSizes),
      ]
      const small = sizes.filter((chip) => chip.width < 44 || chip.height < 44)
      if (sizes.length === 0 || small.length > 0) {
        throw new Error(`chips under 44 px at 390 px: ${JSON.stringify(small)}`)
      }
      const narrowest = sizes.reduce((min, chip) => chip.width < min.width ? chip : min)
      return `${sizes.length} chips, the narrowest "${narrowest.text}" ${narrowest.width} px wide`
    },
  },
  ...([false, true] as const).map((javaScriptEnabled): Spec => ({
    name:
      `ToggleChips: style-src 'self' keeps chip and dot colours matching unrestricted rendering ${
        javaScriptEnabled ? "after hydration" : "before hydration"
      }`,
    pageId: "ui",
    run: async (page, operation) =>
      await checkStrictCspParity(
        page,
        javaScriptEnabled,
        "#demo-ToggleChips",
        operation,
        async (demo) => {
          const chips = await demo.locator('#demo-ToggleChips [role="group"] button').evaluateAll(
            (buttons) =>
              buttons.map((button) => {
                const style = getComputedStyle(button)
                const dot = button.querySelector('span[aria-hidden="true"]') as HTMLElement | null
                const dotStyle = dot ? getComputedStyle(dot) : null
                return {
                  group: button.closest('[role="group"]')?.getAttribute("aria-label") ?? "",
                  label: button.textContent?.trim() ?? "",
                  pressed: button.getAttribute("aria-pressed"),
                  bg: style.backgroundColor,
                  color: style.color,
                  border: style.borderTopColor,
                  dotBg: dotStyle?.backgroundColor ?? null,
                  dotBorder: dotStyle?.borderTopColor ?? null,
                }
              }),
          )
          const urgent = chips.find((c) => c.group === "Coloured tags" && c.label === "Urgent")
          const ideas = chips.find((c) => c.group === "Coloured tags" && c.label === "Ideas")
          if (
            urgent?.bg !== "rgb(220, 38, 38)" || urgent.color !== "rgb(255, 255, 255)" ||
            urgent.border !== "rgb(220, 38, 38)" || urgent.dotBg !== "rgb(255, 255, 255)"
          ) {
            throw new Error(`unexpected pressed Urgent chip: ${JSON.stringify(urgent)}`)
          }
          if (ideas?.dotBg !== "rgb(253, 224, 71)") {
            throw new Error(`unexpected unpressed Ideas chip: ${JSON.stringify(ideas)}`)
          }
          return chips
        },
        async (demo) => {
          const group = demo.locator(
            '#demo-ToggleChips [role="group"][aria-label="Coloured tags"]',
          )
          const read = (label: string) =>
            group.getByRole("button", { name: label }).evaluate((button) => {
              const style = getComputedStyle(button)
              const dot = button.querySelector('span[aria-hidden="true"]') as HTMLElement
              const dotStyle = getComputedStyle(dot)
              return {
                pressed: button.getAttribute("aria-pressed"),
                bg: style.backgroundColor,
                color: style.color,
                border: style.borderTopColor,
                dotBg: dotStyle.backgroundColor,
                dotBorder: dotStyle.borderTopColor,
              }
            })

          const waitForColours = async (
            label: string,
            expected: {
              bg: string
              color: string
              border: string
              dotBg: string
              dotBorder?: string
            },
          ) => {
            await demo.mouse.move(0, 0)
            await demo.waitForFunction(
              ([lbl, exp]) => {
                const buttons = [
                  ...document.querySelectorAll(
                    '#demo-ToggleChips [role="group"][aria-label="Coloured tags"] button',
                  ),
                ]
                const button = buttons.find((b) => b.textContent?.trim() === lbl)
                if (!button) return false
                const style = getComputedStyle(button)
                const dot = button.querySelector('span[aria-hidden="true"]') as HTMLElement | null
                if (!dot) return false
                const dotStyle = getComputedStyle(dot)
                return style.backgroundColor === exp.bg &&
                  style.color === exp.color &&
                  style.borderTopColor === exp.border &&
                  dotStyle.backgroundColor === exp.dotBg &&
                  (exp.dotBorder === undefined || dotStyle.borderTopColor === exp.dotBorder)
              },
              [label, expected] as const,
            ).catch(async () => {
              throw new Error(
                `${label} did not settle to ${JSON.stringify(expected)}; got ${
                  JSON.stringify(await read(label))
                }`,
              )
            })
          }

          const ideasBefore = await read("Ideas")
          const strongBorder = ideasBefore.dotBorder
          const unpressedBg = ideasBefore.bg
          const unpressedColor = ideasBefore.color
          const unpressedBorder = ideasBefore.border

          await group.getByRole("button", { name: "Ideas", pressed: false }).click()
          await group.getByRole("button", { name: "Ideas", pressed: true }).waitFor()
          if (strongBorder === "rgb(253, 224, 71)") {
            throw new Error(`expected strongBorder distinct from #fde047, got ${strongBorder}`)
          }
          await waitForColours("Ideas", {
            bg: "rgb(253, 224, 71)",
            color: "rgb(0, 0, 0)",
            border: strongBorder,
            dotBg: "rgb(0, 0, 0)",
          })

          await group.getByRole("button", { name: "Urgent", pressed: true }).click()
          await group.getByRole("button", { name: "Urgent", pressed: false }).waitFor()
          await waitForColours("Urgent", {
            bg: unpressedBg,
            color: unpressedColor,
            border: unpressedBorder,
            dotBg: "rgb(220, 38, 38)",
            dotBorder: strongBorder,
          })

          await group.getByRole("button", { name: "Urgent", pressed: false }).click()
          await group.getByRole("button", { name: "Urgent", pressed: true }).waitFor()
          await waitForColours("Urgent", {
            bg: "rgb(220, 38, 38)",
            color: "rgb(255, 255, 255)",
            border: "rgb(220, 38, 38)",
            dotBg: "rgb(255, 255, 255)",
          })
        },
      ),
  })),
]

/** Each element's text and own box size in CSS pixels, whether or not its row scrolled it away. */
function chipSizes(elements: Element[]): { text: string; width: number; height: number }[] {
  return elements.map((element) => {
    const r = element.getBoundingClientRect()
    return { text: element.textContent?.trim() ?? "", width: r.width, height: r.height }
  })
}

/**
 * Measures the "Repeat on" chips at a phone width and throws when one is under 44 px either way
 * or lies outside its row. With `oneRow`, the row is first given 358 px, the content width of a
 * 390 px phone with 16 px page padding (the guide's card is narrower), and every chip must share
 * its top.
 */
async function weekdayFit(page: Page, width: number, oneRow: boolean): Promise<string> {
  await page.setViewportSize({ width, height: 844 })
  const group = page.locator(`#demo-ToggleChips [role="group"][aria-label="Repeat on"]`)
  await group.getByRole("button", { name: "Mon", pressed: true }).waitFor()
  const fit = await group.evaluate((element, oneRow) => {
    if (oneRow) element.style.width = "358px"
    const box = element.getBoundingClientRect()
    const chips = [...element.querySelectorAll("button")].map((button) => {
      const r = button.getBoundingClientRect()
      return {
        text: button.textContent?.trim(),
        top: r.top,
        width: r.width,
        height: r.height,
        right: r.right,
        outside: r.left < box.left || r.right > box.right || (!oneRow && r.right > innerWidth),
      }
    })
    const used = Math.round((Math.max(...chips.map((chip) => chip.right)) - box.left) * 10) / 10
    return { scroll: element.scrollWidth, client: element.clientWidth, used, chips }
  }, oneRow)
  const small = fit.chips.filter((chip) => chip.height < 44 || chip.width < 44)
  const outside = fit.chips.filter((chip) => chip.outside)
  const wrapped = fit.chips.filter((chip) => Math.abs(chip.top - fit.chips[0].top) > 0.5)
  if (
    fit.chips.length !== 7 || small.length > 0 || outside.length > 0 ||
    (oneRow && wrapped.length > 0) || fit.scroll > fit.client
  ) {
    throw new Error(`weekday chips at ${width} px: ${JSON.stringify(fit)}`)
  }
  const widths = fit.chips.map((chip) => Math.round(chip.width * 10) / 10)
  return `7 chips in a ${fit.client} px row, ${fit.used} px of it used, widths ${widths.join(", ")}`
}
