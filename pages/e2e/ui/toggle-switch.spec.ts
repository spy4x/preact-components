import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { contrast, paintedRgb } from "./shared.ts"

/** The accents the guide's header switch offers (`pages/src/accent-switch.tsx`). */
const ACCENTS = ["purple", "blue", "green", "rose"] as const

/** The fills of the guide's first on and first off switch, and how far each knob stands off its track. */
interface Knobs {
  onKnob: string
  onTrack: string
  offKnob: string
  /** `--color-foreground` as the card resolves it. */
  foreground: string
  /** The on knob against the on track. */
  onContrast: number
}

/**
 * Read the knobs and tracks of the ToggleSwitch card. Transitions are switched off first, so a
 * colour read right after an accent change is the final one. Colours go through a one-pixel
 * canvas, so an `oklch()` token is measured in sRGB as it is shown.
 */
async function readKnobs(page: Page): Promise<Knobs> {
  const card = page.locator("#demo-ToggleSwitch")
  await card.getByRole("switch", { name: "Notifications", checked: true }).waitFor()
  const fills = await card.evaluate((element) => {
    const fill = (node: Element | null | undefined) => {
      if (!node) throw new Error("the ToggleSwitch card lost a switch")
      return getComputedStyle(node).backgroundColor
    }
    const on = element.querySelector(`[role="switch"][aria-checked="true"]`)
    const off = element.querySelector(`[role="switch"][aria-checked="false"]:not(:disabled)`)
    const probe = document.createElement("span")
    probe.style.backgroundColor = "var(--color-foreground)"
    element.append(probe)
    const foreground = fill(probe)
    probe.remove()
    return [fill(on?.querySelector("span")), fill(on), fill(off?.querySelector("span")), foreground]
  })
  const [onKnob, onTrack, offKnob, foreground] = await paintedRgb(page, fills.map((c) => [c]))
  const bytes = (rgb: number[]) => rgb.slice(0, 3).join(",")
  return {
    onKnob: bytes(onKnob),
    onTrack: bytes(onTrack),
    offKnob: bytes(offKnob),
    foreground: bytes(foreground),
    onContrast: contrast(onKnob, onTrack),
  }
}

/** Switch off every transition, so a colour is read at its end value. */
async function stopTransitions(page: Page): Promise<void> {
  await page.addStyleTag({ content: `*, *::before, *::after { transition: none !important; }` })
}

/** What a tap one pixel inside the top and bottom edge of a box centred on a switch reaches. */
interface HitEdges {
  /** The drawn track's height. */
  track: number
  /** The hit area's height: the button's `::before` box, reported for the record. */
  hitArea: string
  /** `true` when the point one pixel inside the box's top edge lands on the switch, else what it hits. */
  top: true | string
  /** `true` when the point one pixel inside the box's bottom edge lands on the switch, else what it hits. */
  bottom: true | string
  /** The two points, in viewport pixels, for a mouse click. */
  points: { x: number; topY: number; bottomY: number }
}

/**
 * Hit-test the ToggleSwitch card's switch named `name` one pixel inside a `height` px box centred
 * on its track, with `document.elementFromPoint`: the browser's own answer to "what does a tap
 * here reach", which a class string cannot give.
 */
async function hitEdges(page: Page, name: string, height: number): Promise<HitEdges> {
  const control = page.locator("#demo-ToggleSwitch").getByRole("switch", { name })
  await control.scrollIntoViewIfNeeded()
  return await control.evaluate((element, height) => {
    const box = element.getBoundingClientRect()
    const x = box.left + box.width / 2
    const middle = box.top + box.height / 2
    const topY = middle - height / 2 + 1
    const bottomY = middle + height / 2 - 1
    // What a tap reaches: `true` on the switch, else the element it lands on, named for the error.
    const lands = (y: number) => {
      const hit = document.elementFromPoint(x, y)
      if (hit?.closest(`[role="switch"]`) === element) return true
      return `${hit?.tagName ?? "nothing"} "${hit?.getAttribute("aria-label") ?? ""}"`
    }
    return {
      track: box.height,
      hitArea: getComputedStyle(element, "::before").height,
      top: lands(topY),
      bottom: lands(bottomY),
      points: { x, topY, bottomY },
    }
  }, height)
}

/** Throws unless both edges of a `height` px box land on the switch and its track stays 24 px. */
function expectHitArea(edges: HitEdges, height: number): string {
  const missed = ([["top", edges.top], ["bottom", edges.bottom]] as const)
    .filter(([, hit]) => hit !== true)
    .map(([edge, hit]) => `the ${edge} lands on ${hit}`)
  if (missed.length > 0) {
    throw new Error(`a tap 1 px inside a ${height} px box misses: ${missed.join("; ")}`)
  }
  if (Math.abs(edges.track - 24) > 0.5) throw new Error(`the track is ${edges.track} px tall`)
  return `${height} px box hits at both edges, track ${edges.track} px, hit area ${edges.hitArea}`
}

/**
 * What a form holding the switch's row would post as `archived`. The guide renders the row outside
 * a form, so a clone of it goes into a fresh detached `<form>` and a real `FormData` reads it.
 */
async function postedArchived(
  control: ReturnType<Page["locator"]>,
): Promise<FormDataEntryValue | null> {
  return await control.evaluate((element) => {
    const row = element.parentElement
    if (!row) throw new Error("the switch has no parent row")
    const form = document.createElement("form")
    form.append(row.cloneNode(true))
    return new FormData(form).get("archived")
  })
}

export const specs: readonly Spec[] = [
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name:
      `ToggleSwitch: in ${colorScheme} mode the off track contrasts 3:1 with page, card and knob`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      await stopTransitions(page)
      const control = page.locator("#demo-ToggleSwitch").getByRole("switch", {
        name: "Show archived",
        checked: false,
      })
      const fills = await control.evaluate((button, expected) => {
        const scheme = getComputedStyle(document.documentElement).colorScheme
        if (scheme !== expected) throw new Error(`expected ${expected}, got ${scheme}`)
        const knob = button.querySelector("span")
        if (!knob) throw new Error("the off switch lost its knob")
        const card = button.closest("#demo-ToggleSwitch")!
        return [document.body, card, button, knob].map((
          node,
        ) => [getComputedStyle(node).backgroundColor])
      }, colorScheme)
      const [canvas, card, track, knob] = await paintedRgb(page, fills)
      const boundary = contrast(track, canvas)
      const surface = contrast(track, card)
      const inside = contrast(track, knob)
      const result = `track against page ${boundary.toFixed(2)}:1, card ${
        surface.toFixed(2)
      }:1, knob ${inside.toFixed(2)}:1`
      if (Math.min(boundary, surface, inside) < 3) throw new Error(result)
      return `${result}; axe: ${await axeCleanIn(page, ["#demo-ToggleSwitch"])}`
    },
  })),
  {
    name:
      "ToggleSwitch: at 390 px a tap at the top or bottom edge of a 44 px box around the 24 px track " +
      "lands on it and flips it",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const edges = await hitEdges(page, "Show archived", 44)
      const result = expectHitArea(edges, 44)
      const control = page.locator("#demo-ToggleSwitch").getByRole("switch", {
        name: "Show archived",
      })
      await page.mouse.click(edges.points.x, edges.points.topY)
      await control.and(page.locator(`[aria-checked="true"]`)).waitFor({ timeout: 2000 })
      return `${result}; a click at the top edge turned it on`
    },
  },
  {
    name:
      "ToggleSwitch: at 1280 px a tap at the top or bottom edge of a 36 px box around the 24 px " +
      "track lands on it",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      return expectHitArea(await hitEdges(page, "Show archived", 36), 36)
    },
  },
  {
    name:
      "ToggleSwitch: at 390 px a disabled switch takes a tap at the edges of its 44 px box but " +
      "does not flip",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const edges = await hitEdges(page, "Disabled", 44)
      const result = expectHitArea(edges, 44)
      const control = page.locator("#demo-ToggleSwitch").getByRole("switch", { name: "Disabled" })
      await page.mouse.click(edges.points.x, edges.points.topY)
      await page.mouse.click(edges.points.x, edges.points.bottomY)
      // A flip would re-render on the next task; read the state after a frame, not before it.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)))
      const checked = await control.getAttribute("aria-checked")
      if (checked !== "false") throw new Error(`the disabled switch flipped to ${checked}`)
      return `${result}; two clicks left it off`
    },
  },

  {
    name:
      "ToggleSwitch: in dark mode the knob of an on switch stands at least 3:1 off the track in every guide accent",
    pageId: "ui",
    colorScheme: "dark",
    run: async (page) => {
      await stopTransitions(page)
      const accent = page.locator(`[data-e2e="accent-switch"]`)
      const read: string[] = []
      const low: string[] = []
      for (const id of ACCENTS) {
        await accent.selectOption(id)
        const knobs = await readKnobs(page)
        const line = `${id} ${
          knobs.onContrast.toFixed(2)
        }:1 (knob ${knobs.onKnob} on ${knobs.onTrack})`
        read.push(line)
        if (knobs.onContrast < 3) low.push(line)
      }
      if (low.length > 0) throw new Error(`knob below 3:1 — ${low.join("; ")}`)
      const axe = await axeCleanIn(page, ["#demo-ToggleSwitch"])
      return `${read.join("; ")}; axe: ${axe}`
    },
  },
  {
    name: "ToggleSwitch: in the light palette the on and off knobs share one fill",
    pageId: "ui",
    run: async (page) => {
      await stopTransitions(page)
      const knobs = await readKnobs(page)
      if (knobs.onKnob !== knobs.offKnob) {
        throw new Error(`on knob ${knobs.onKnob}, off knob ${knobs.offKnob}`)
      }
      return `both knobs ${knobs.onKnob}`
    },
  },
  {
    // `ui/toggle-switch.tsx` keeps the off knob near-white in dark mode: the foreground colour.
    name: "ToggleSwitch: in dark mode the knob of an off switch is the foreground colour",
    pageId: "ui",
    colorScheme: "dark",
    run: async (page) => {
      await stopTransitions(page)
      const knobs = await readKnobs(page)
      if (knobs.offKnob !== knobs.foreground) {
        throw new Error(`off knob ${knobs.offKnob}, foreground ${knobs.foreground}`)
      }
      return `off knob ${knobs.offKnob}, the foreground colour`
    },
  },
  {
    // The repo has no DOM library for unit tests, so only a browser can build a real `FormData`.
    name: "ToggleSwitch: a named switch posts nothing while off and on once switched on",
    pageId: "ui",
    run: async (page) => {
      const archived = (checked: boolean) =>
        page.locator("#demo-ToggleSwitch").getByRole("switch", { name: "Show archived", checked })
      const off = await postedArchived(archived(false))
      if (off !== null) throw new Error(`off, the switch posts ${JSON.stringify(off)}`)
      await archived(false).click()
      await archived(true).waitFor({ timeout: 2000 })
      const on = await postedArchived(archived(true))
      if (on !== "on") throw new Error(`on, the switch posts ${JSON.stringify(on)}`)
      return `off posts null, on posts "on"`
    },
  },
  {
    name:
      "ToggleSwitch: with forced colours on and off switches differ in track, knob and position, and transitions stop under reduced motion",
    pageId: "ui",
    run: async (page) => {
      await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" })
      const card = page.locator("#demo-ToggleSwitch")
      const on = card.getByRole("switch", { name: "Notifications", checked: true })
      const off = card.getByRole("switch", { name: "Show archived", checked: false })
      await on.waitFor()
      await off.waitFor()
      const state = await card.evaluate((element) => {
        const probe = (color: string) => {
          const span = document.createElement("span")
          span.style.color = color
          element.append(span)
          const resolved = getComputedStyle(span).color
          span.remove()
          return resolved
        }
        const read = (selector: string) => {
          const button = element.querySelector(selector)
          const knob = button?.querySelector("span")
          if (!button || !knob) throw new Error(`missing switch ${selector}`)
          const trackStyle = getComputedStyle(button)
          const knobStyle = getComputedStyle(knob)
          return {
            trackBg: trackStyle.backgroundColor,
            trackBorder: trackStyle.borderTopColor,
            trackTransition: trackStyle.transitionProperty,
            knobBg: knobStyle.backgroundColor,
            knobOffset: Math.round(
              knob.getBoundingClientRect().left - button.getBoundingClientRect().left,
            ),
            knobTransition: knobStyle.transitionProperty,
          }
        }
        return {
          on: read(`[role="switch"][aria-checked="true"]`),
          off: read(`[role="switch"][aria-checked="false"]:not(:disabled)`),
          highlight: probe("Highlight"),
          highlightText: probe("HighlightText"),
          buttonFace: probe("ButtonFace"),
          buttonText: probe("ButtonText"),
          canvasText: probe("CanvasText"),
        }
      })
      for (
        const [label, property] of [
          ["on track", state.on.trackTransition],
          ["off track", state.off.trackTransition],
          ["on knob", state.on.knobTransition],
          ["off knob", state.off.knobTransition],
        ]
      ) {
        if (property !== "none") throw new Error(`${label} transitionProperty is ${property}`)
      }
      if (state.on.trackBg !== state.highlight) {
        throw new Error(`on track bg ${state.on.trackBg} != Highlight ${state.highlight}`)
      }
      if (state.on.trackBorder !== state.highlight) {
        throw new Error(`on track border ${state.on.trackBorder} != Highlight ${state.highlight}`)
      }
      if (state.off.trackBg !== state.buttonFace) {
        throw new Error(`off track bg ${state.off.trackBg} != ButtonFace ${state.buttonFace}`)
      }
      if (state.off.trackBg === state.on.trackBg) {
        throw new Error(`on and off tracks share bg ${state.on.trackBg}`)
      }
      if (state.off.trackBorder !== state.buttonText) {
        throw new Error(
          `off track border ${state.off.trackBorder} != ButtonText ${state.buttonText}`,
        )
      }
      if (state.on.knobBg !== state.highlightText) {
        throw new Error(`on knob bg ${state.on.knobBg} != HighlightText ${state.highlightText}`)
      }
      if (state.off.knobBg !== state.buttonText) {
        throw new Error(`off knob bg ${state.off.knobBg} != ButtonText ${state.buttonText}`)
      }
      if (state.on.knobOffset <= state.off.knobOffset) {
        throw new Error(
          `on knob offset ${state.on.knobOffset} px is not past off ${state.off.knobOffset} px`,
        )
      }
      await off.focus()
      await page.keyboard.press("Tab")
      const focusedOn = await page.evaluate(() => {
        const active = document.activeElement
        if (!active || active.getAttribute("role") !== "switch") {
          throw new Error(`Tab landed on ${active?.tagName ?? "nothing"}`)
        }
        const style = getComputedStyle(active)
        return {
          name: active.getAttribute("aria-label"),
          outlineStyle: style.outlineStyle,
          outlineWidth: style.outlineWidth,
          outlineColor: style.outlineColor,
        }
      })
      if (
        focusedOn.outlineStyle === "none" ||
        parseFloat(focusedOn.outlineWidth) <= 0 ||
        focusedOn.outlineColor !== state.canvasText
      ) {
        throw new Error(
          `focused switch ${focusedOn.name} outline is ${focusedOn.outlineStyle} ${focusedOn.outlineWidth} ${focusedOn.outlineColor} (expected ${state.canvasText})`,
        )
      }
      return `on ${state.on.trackBg}/${state.on.knobBg}, off ${state.off.trackBg}/${state.off.knobBg}, focus ${focusedOn.outlineStyle} ${focusedOn.outlineWidth} ${focusedOn.outlineColor}`
    },
  },
]
