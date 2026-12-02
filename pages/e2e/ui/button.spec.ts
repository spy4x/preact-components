import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { RING_PALETTES } from "./shared.ts"

/** A secondary `Button`'s edge and fill, and how far the stronger one stands off two grounds. */
interface DrawnEdge {
  border: string
  borderWidth: string
  fill: string
  behind: string
  surface: string
  /** The better of the border and the fill against the stage the button sits on. */
  onStage: number
  /** The same against `--color-surface`, the card a button often sits on in an app. */
  onSurface: number
}

/**
 * Read a button's edge and fill and measure the stronger of the two against what is behind it and
 * against `--color-surface`. A transparent or zero-width border counts as no border. Colours go
 * through a one-pixel canvas, so an `oklch()` token is measured in sRGB as it is shown.
 */
function drawnEdge(element: Element): DrawnEdge {
  const luminance = (color: string) => {
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = 1
    const context = canvas.getContext("2d")!
    context.fillStyle = color
    context.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data
    if (a === 0) return Number.NaN
    const channel = (value: number) => {
      const c = value / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
  }
  const contrast = (a: string, b: string) => {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
    const value = (light + 0.05) / (dark + 0.05)
    return Number.isNaN(value) ? 1 : value
  }
  let behind = "rgb(255, 255, 255)"
  for (let node = element.parentElement; node; node = node.parentElement) {
    const color = getComputedStyle(node).backgroundColor
    if (color !== "rgba(0, 0, 0, 0)" && color !== "transparent") {
      behind = color
      break
    }
  }
  const probe = document.createElement("span")
  probe.style.color = "var(--color-surface)"
  element.after(probe)
  const surface = getComputedStyle(probe).color
  probe.remove()
  const style = getComputedStyle(element)
  const border = parseFloat(style.borderTopWidth) > 0 ? style.borderTopColor : "transparent"
  const fill = style.backgroundColor
  const best = (ground: string) => Math.max(contrast(border, ground), contrast(fill, ground))
  return {
    border,
    borderWidth: style.borderTopWidth,
    fill,
    behind,
    surface,
    onStage: best(behind),
    onSurface: best(surface),
  }
}

/**
 * Specs proving the guide's secondary and outline `Button`s show where they end, in the light,
 * dark and ink palettes: the border or the fill stands 3:1 or more off the stage behind it and off
 * a card's surface (WCAG 1.4.11, spy4x/seed#172, #825). axe has no rule for a control's boundary,
 * so the spec measures it.
 *
 * @returns One spec per variant and palette.
 */
function edgeSpecs(): Spec[] {
  return (["secondary", "outline"] as const).flatMap((variant) =>
    RING_PALETTES.map((palette) => edgeSpec(variant, palette))
  )
}

/**
 * The spec for one bordered variant in one palette; see {@link edgeSpecs}.
 *
 * @param variant The bordered `Button` variant measured.
 * @param palette The palette the guide is drawn in.
 * @returns The spec.
 */
function edgeSpec(
  variant: "secondary" | "outline",
  palette: (typeof RING_PALETTES)[number],
): Spec {
  return {
    name: `Button ${variant}: its edge stands 3:1 or more off the page and a card, ${palette}`,
    pageId: "ui",
    colorScheme: palette === "light" ? "light" : "dark",
    run: async (page) => {
      if (palette === "ink") {
        await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
        await page.locator(`html.dark[data-theme="ink"]`).waitFor({ state: "attached" })
      }
      const button = page.locator(`#demo-Button button[title="${variant} md"]`)
      const drawn = await button.evaluate(drawnEdge)
      const evidence = `border ${drawn.borderWidth} ${drawn.border}, fill ${drawn.fill}: ` +
        `${drawn.onStage.toFixed(2)}:1 on ${drawn.behind}, ` +
        `${drawn.onSurface.toFixed(2)}:1 on ${drawn.surface}`
      if (drawn.onStage < 3 || drawn.onSurface < 3) throw new Error(`${evidence}; wanted 3:1`)
      return evidence
    },
  }
}

/** The text variants, bordered or not, that must share one height at each size (#825). */
const TEXT_VARIANTS = ["primary", "secondary", "outline", "ghost", "danger", "danger-ghost"]

/**
 * Specs proving every text variant is one height at each size: at least 44 px on a phone for
 * `md` and `lg`, and 32, 36 and 40 px for `sm`, `md` and `lg` from `sm` up, a transparent border
 * matching a secondary or outline one (#757, #825). The icon specs prove the `md` square.
 *
 * @returns One spec per kind and width.
 */
function heightSpecs(): Spec[] {
  const box = async (page: Page, title: string) => {
    const box = await page.locator(`#demo-Button button[title="${title}"]`).boundingBox()
    if (box === null) throw new Error(`the "${title}" button is not drawn`)
    return box
  }
  return [
    {
      name: "Button md and lg at 390 px: every text variant is at least 44 px tall",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        const heights = []
        for (const size of ["md", "lg"]) {
          for (const variant of TEXT_VARIANTS) {
            const title = `${variant} ${size}`
            const { height } = await box(page, title)
            if (height < 44) throw new Error(`"${title}" is ${height} px tall; wanted 44 or more`)
            heights.push(`${title} ${height} px`)
          }
        }
        return heights.join(", ")
      },
    },
    {
      name: "Button at 1024 px: every text variant is 32, 36 and 40 px tall at sm, md and lg",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1024, height: 900 })
        const heights = []
        for (const [size, wanted] of [["sm", 32], ["md", 36], ["lg", 40]] as const) {
          for (const variant of TEXT_VARIANTS) {
            const title = `${variant} ${size}`
            const { height } = await box(page, title)
            if (height !== wanted) throw new Error(`"${title}" is ${height} px; wanted ${wanted}`)
          }
          heights.push(`${size} ${wanted} px for ${TEXT_VARIANTS.length} variants`)
        }
        return heights.join(", ")
      },
    },
    {
      name: "Button md at 390 px: an icon button is at least 44 by 44 px",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        const { width, height } = await box(page, "icon md")
        if (width < 44 || height < 44) throw new Error(`"icon md" is ${width} by ${height} px`)
        return `icon md ${width} by ${height} px`
      },
    },
    {
      name: "Button md at 1024 px: an icon button is 36 by 36 px",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1024, height: 900 })
        const { width, height } = await box(page, "icon md")
        if (width !== 36 || height !== 36) throw new Error(`"icon md" is ${width} by ${height} px`)
        return `icon md ${width} by ${height} px`
      },
    },
  ]
}

export const specs: readonly Spec[] = [
  ...edgeSpecs(),
  ...heightSpecs(),
]
