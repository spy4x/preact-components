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

export const specs: readonly Spec[] = [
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
