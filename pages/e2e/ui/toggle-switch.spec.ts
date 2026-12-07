import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axePasses } from "./shared.ts"

/** The accents the guide's header switch offers (`pages/src/accent-switch.tsx`). */
const ACCENTS = ["purple", "blue", "green", "rose"] as const

/** The fills of the guide's first on and first off switch, and how far each knob stands off its track. */
interface Knobs {
  onKnob: string
  onTrack: string
  offKnob: string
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
  return await card.evaluate((element) => {
    const sRgb = (color: string) => {
      const canvas = document.createElement("canvas")
      canvas.width = canvas.height = 1
      const context = canvas.getContext("2d")!
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
      return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)]
    }
    const luminance = (color: string) => {
      const [r, g, b] = sRgb(color).map((value) => {
        const c = value / 255
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const fill = (node: Element | null | undefined) => {
      if (!node) throw new Error("the ToggleSwitch card lost a switch")
      return getComputedStyle(node).backgroundColor
    }
    const on = element.querySelector(`[role="switch"][aria-checked="true"]`)
    const off = element.querySelector(`[role="switch"][aria-checked="false"]:not(:disabled)`)
    const onKnob = fill(on?.querySelector("span"))
    const onTrack = fill(on)
    const [light, dark] = [luminance(onKnob), luminance(onTrack)].sort((x, y) => y - x)
    return {
      onKnob: sRgb(onKnob).join(","),
      onTrack: sRgb(onTrack).join(","),
      offKnob: sRgb(fill(off?.querySelector("span"))).join(","),
      onContrast: (light + 0.05) / (dark + 0.05),
    }
  })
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

export const specs: readonly Spec[] = [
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
      const axe = await axePasses(page, ["#demo-ToggleSwitch"])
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
]
