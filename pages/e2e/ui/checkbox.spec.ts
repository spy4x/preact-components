import type { Locator, Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { contrast, paintedRgb, RING_PALETTES } from "./shared.ts"

/** The colours a round box draws, as CSS colour strings read off its computed style. */
interface RoundBoxColours {
  /** The tick, and the accent fill it sits on, while the box is ticked. */
  tick: string
  fill: string
  /** The empty ring, and the empty box's fill. */
  ring: string
  emptyFill: string
  /** The palette's `--color-border-strong`. */
  token: string
  /** The border colour the theme's `.pc-checkbox` rule declares. */
  square: string
}

/** The round box the colour specs read, and the square one the card draws above it. */
function boxes(page: Page): { round: Locator; square: Locator } {
  const card = page.locator("#demo-Checkbox")
  return {
    round: card.locator(`[data-e2e="round-check"]`),
    square: card.locator(`[data-e2e="ref-target"]`),
  }
}

/**
 * Read a round box's colours once its animations end. The box is ticked for the tick's reading
 * and put back. The square border comes from the theme's `.pc-checkbox` rule: without
 * `@tailwindcss/forms` the guide's square box is drawn natively, so its computed border is not
 * what an app with forms paints.
 */
function readRoundBox(round: Locator): Promise<RoundBoxColours> {
  return round.evaluate(async (box: HTMLInputElement) => {
    await Promise.all(box.getAnimations().map((animation) => animation.finished.catch(() => {})))
    const findRule = (rules: CSSRuleList): CSSStyleRule | null => {
      for (const rule of rules) {
        if (rule instanceof CSSStyleRule && rule.selectorText === ".pc-checkbox") return rule
        const inner = "cssRules" in rule && findRule(rule.cssRules as CSSRuleList)
        if (inner) return inner
      }
      return null
    }
    const rule = [...document.styleSheets].map((sheet) => findRule(sheet.cssRules)).find(Boolean)
    if (!rule) throw new Error("no .pc-checkbox rule in the page's style sheets")
    const resolve = (value: string) => {
      const probe = document.createElement("div")
      probe.style.borderStyle = "solid"
      probe.style.borderColor = value
      box.parentElement?.appendChild(probe)
      const colour = getComputedStyle(probe).borderTopColor
      probe.remove()
      return colour
    }
    const wasChecked = box.checked
    box.checked = true
    const fill = getComputedStyle(box).backgroundColor
    const tick = getComputedStyle(box, "::after").borderRightColor
    box.checked = false
    const ring = getComputedStyle(box).borderTopColor
    const emptyFill = getComputedStyle(box).backgroundColor
    box.checked = wasChecked
    return {
      tick,
      fill,
      ring,
      emptyFill,
      token: resolve("var(--color-border-strong)"),
      square: resolve(rule.style.borderColor),
    }
  })
}

/**
 * In each palette, a round `Checkbox`'s tick clears 3:1 against its fill, and its empty ring is
 * drawn in `--color-border-strong` and clears 3:1 against the empty box's fill, the floor for a
 * control's edge. In light, the theme's square box's border clears 3:1 too. Each colour is painted
 * on white, as a token is.
 */
function roundBoxColourSpec(palette: typeof RING_PALETTES[number]): Spec {
  return {
    name: `Checkbox: in the ${palette} palette a round box's tick clears 3:1 against its fill, ` +
      `and its empty ring is drawn in --color-border-strong and clears 3:1` +
      (palette === "light" ? `, as the square box's border does` : ""),
    pageId: "ui",
    colorScheme: palette === "light" ? "light" : "dark",
    run: async (page) => {
      if (palette === "ink") {
        await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
        await page.locator(`html.dark[data-theme="ink"]`).waitFor({ state: "attached" })
      }
      const { round, square } = boxes(page)
      await square.waitFor()
      const read = await readRoundBox(round)
      const [tick, fill, ring, emptyFill, token, squareBorder] = await paintedRgb(page, [
        ["white", read.tick],
        ["white", read.fill],
        ["white", read.ring],
        ["white", read.emptyFill],
        ["white", read.token],
        ["white", read.square],
      ])
      const ratios = {
        tick: contrast(tick, fill),
        ring: contrast(ring, emptyFill),
        square: contrast(squareBorder, emptyFill),
      }
      const evidence = `tick ${ratios.tick.toFixed(2)}:1, ring ${ratios.ring.toFixed(2)}:1` +
        (palette === "light" ? `, square ${ratios.square.toFixed(2)}:1` : "") +
        ` — ${JSON.stringify(read)}`
      const ringIsToken = ring.every((channel, index) => channel === token[index])
      if (ratios.tick < 3) throw new Error(`the tick is under 3:1: ${evidence}`)
      if (!ringIsToken) throw new Error(`the ring is not --color-border-strong: ${evidence}`)
      if (ratios.ring < 3) throw new Error(`the ring is under 3:1: ${evidence}`)
      if (palette === "light" && ratios.square < 3) {
        throw new Error(`the square box's border is under 3:1: ${evidence}`)
      }
      return evidence
    },
  }
}

export const specs: readonly Spec[] = [
  ...RING_PALETTES.map(roundBoxColourSpec),
  {
    name: "Checkbox: with forced colours a round box draws its tick in the system text colour",
    pageId: "ui",
    run: async (page) => {
      await page.emulateMedia({ forcedColors: "active" })
      const forced = await boxes(page).round.evaluate(async (box: HTMLInputElement) => {
        await Promise.all(
          box.getAnimations().map((animation) => animation.finished.catch(() => {})),
        )
        const wasChecked = box.checked
        box.checked = true
        const tick = getComputedStyle(box, "::after").borderRightColor
        box.checked = wasChecked
        const probe = document.createElement("div")
        probe.style.color = "CanvasText"
        document.body.appendChild(probe)
        const text = getComputedStyle(probe).color
        probe.remove()
        return { tick, text }
      })
      if (forced.tick !== forced.text) {
        throw new Error(`the tick is ${forced.tick}, the system text colour ${forced.text}`)
      }
      return `tick ${forced.tick}`
    },
  },
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name: `Checkbox: axe finds no violation on the card, colour contrast included, ${colorScheme}`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      await page.locator("#demo-Checkbox").getByRole("checkbox").first().waitFor()
      return await axeCleanIn(page, ["#demo-Checkbox"])
    },
  })),
  {
    name: "Checkbox: Space on the focused box ticks it and Space again clears it",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-Checkbox")
      const box = (checked: boolean) =>
        card.getByRole("checkbox", { name: "Show archived rows", exact: true, checked })
      const value = (text: string) =>
        card.locator(`[data-e2e="controlled-value"]`).getByText(text).waitFor()
      await box(false).focus()
      await page.keyboard.press("Space")
      await box(true).and(page.locator(":focus")).waitFor()
      await value("archived: on")
      await page.keyboard.press("Space")
      await box(false).waitFor()
      await value("archived: off")
      return "Space ticked it, then cleared it, and the card's value followed"
    },
  },
  {
    name: "Checkbox: a click on the label's text ticks the round box and a second clears it",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-Checkbox")
      const box = (checked: boolean) =>
        card.getByRole("checkbox", { name: "Water the plants", exact: true, checked })
      const text = card.getByText("Water the plants", { exact: true })
      const value = (state: string) =>
        card.locator(`[data-e2e="controlled-value"]`).getByText(state).waitFor()
      await box(false).waitFor()
      await text.click()
      await box(true).waitFor()
      await value("plants: done")
      await text.click()
      await box(false).waitFor()
      await value("plants: to do")
      return "the label's text ticked the box, then cleared it, and the card's value followed"
    },
  },
]
