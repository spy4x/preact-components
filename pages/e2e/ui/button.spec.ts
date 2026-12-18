import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { contrast, paintedRgb, RING_PALETTES } from "./shared.ts"

/** A `Button`'s edge, fill and label, and the two grounds it has to stand off. */
interface DrawnEdge {
  border: string
  borderWidth: string
  fill: string
  label: string
  behind: string
  surface: string
}

/**
 * Read a button's edge, fill and label, what is behind it, and `--color-surface`. A zero-width
 * border counts as no border: `transparent`.
 */
function drawnEdge(element: Element): DrawnEdge {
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
  return {
    border,
    borderWidth: style.borderTopWidth,
    fill: style.backgroundColor,
    label: style.color,
    behind,
    surface,
  }
}

/**
 * How far the stronger of a button's border and fill stands off the stage behind it and off
 * `--color-surface`, the card a button often sits on in an app. Colours go through a one-pixel
 * canvas, so an `oklch()` token is measured in sRGB as it is shown; a transparent border counts 1.
 */
async function edgeContrast(
  page: Page,
  drawn: DrawnEdge,
): Promise<{ onStage: number; onSurface: number }> {
  const [border, fill, behind, surface] = await paintedRgb(
    page,
    [drawn.border, drawn.fill, drawn.behind, drawn.surface].map((colour) => [colour]),
  )
  const best = (ground: number[]) => Math.max(contrast(border, ground), contrast(fill, ground))
  return { onStage: best(behind), onSurface: best(surface) }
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
      const { onStage, onSurface } = await edgeContrast(page, drawn)
      const evidence = `border ${drawn.borderWidth} ${drawn.border}, fill ${drawn.fill}: ` +
        `${onStage.toFixed(2)}:1 on ${drawn.behind}, ` +
        `${onSurface.toFixed(2)}:1 on ${drawn.surface}`
      if (onStage < 3 || onSurface < 3) throw new Error(`${evidence}; wanted 3:1`)
      return evidence
    },
  }
}

/** The variants that tint a pressed toggle, and whether each draws an edge. */
const PRESSABLE = [["secondary", true], ["outline", true], ["ghost", false], [
  "icon",
  false,
]] as const

/**
 * Specs proving a pressed secondary, outline, ghost or icon toggle looks pressed with the pointer
 * away (#1747): its fill differs from the same variant unpressed, and a bordered one's edge too;
 * its label stands 4.5:1 off the tint painted over the stage, and a bordered one's edge 3:1 off the
 * stage and a card's surface.
 *
 * @returns One spec per palette.
 */
function pressedSpecs(): Spec[] {
  return RING_PALETTES.map((palette) => ({
    name: `Button pressed: a neutral toggle stands apart from an unpressed one, ${palette}`,
    pageId: "ui",
    colorScheme: palette === "light" ? "light" : "dark",
    run: async (page) => {
      if (palette === "ink") {
        await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
        await page.locator(`html.dark[data-theme="ink"]`).waitFor({ state: "attached" })
      }
      await page.mouse.move(0, 0)
      const evidence = []
      for (const [variant, bordered] of PRESSABLE) {
        const pressed = page.locator(`#demo-Button button[title="${variant} pressed"]`)
        await pressed.and(page.locator(`[aria-pressed="true"]`)).waitFor()
        if (await pressed.evaluate((element) => element.matches(":hover"))) {
          throw new Error(`the pointer rests on "${variant} pressed"`)
        }
        const on = await pressed.evaluate(drawnEdge)
        const off = await page.locator(`#demo-Button button[title="${variant} md"]`)
          .evaluate(drawnEdge)
        const label = await pressed.evaluate((element) => getComputedStyle(element).color)
        // The tint is translucent in dark, so the label is measured on it over the stage and over
        // a card's surface, and the lower ratio counts.
        const [onStage, onSurface, text, border, behind, surface] = await paintedRgb(page, [
          [on.behind, on.fill],
          [on.surface, on.fill],
          [label],
          [on.border],
          [on.behind],
          [on.surface],
        ])
        const labelRatio = Math.min(contrast(text, onStage), contrast(text, onSurface))
        const facts = `${variant}: fill ${on.fill} (unpressed ${off.fill}), border ${on.border} ` +
          `(unpressed ${off.border}), label ${labelRatio.toFixed(2)}:1`
        if (on.fill === off.fill) throw new Error(`${facts}; the fill does not change`)
        if (labelRatio < 4.5) throw new Error(`${facts}; wanted the label at 4.5:1`)
        if (bordered) {
          const edge = Math.min(contrast(border, behind), contrast(border, surface))
          if (on.border === off.border) throw new Error(`${facts}; the edge does not change`)
          if (edge < 3) throw new Error(`${facts}, edge ${edge.toFixed(2)}:1; wanted 3:1`)
          evidence.push(`${facts}, edge ${edge.toFixed(2)}:1`)
        } else {
          evidence.push(facts)
        }
      }
      return evidence.join("; ")
    },
  }))
}

/** The text variants, bordered or not, that must share one height at each size (#825). */
const TEXT_VARIANTS = ["primary", "secondary", "outline", "ghost", "danger", "danger-ghost"]

/**
 * Specs proving every text variant is one height at each size: at least 44 px on a phone for
 * `md` and `lg`, and 32, 36 and 40 px for `sm`, `md` and `lg` from `sm` up, a secondary or outline
 * border included (#757, #825). The icon specs prove the `md` square.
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

/**
 * Specs proving the guide's primary `Button` fill stands 3:1 or more off the page and a card, and
 * its label stands 4.5:1 or more off the fill, in the light, dark and ink palettes (#1797).
 *
 * @returns One spec per palette.
 */
function primaryFillSpecs(): Spec[] {
  return RING_PALETTES.map((palette) => ({
    name: `Button primary: its fill stands 3:1 or more off the page and a card, ${palette}`,
    pageId: "ui",
    colorScheme: palette === "light" ? "light" : "dark",
    run: async (page) => {
      if (palette === "ink") {
        await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
        await page.locator(`html.dark[data-theme="ink"]`).waitFor({ state: "attached" })
      }
      const button = page.locator(`#demo-Button button[title="primary md"]`)
      const drawn = await button.evaluate(drawnEdge)
      const [fill, label, behind, surface] = await paintedRgb(
        page,
        [drawn.fill, drawn.label, drawn.behind, drawn.surface].map((colour) => [colour]),
      )
      const onStage = contrast(fill, behind)
      const onSurface = contrast(fill, surface)
      const labelRatio = contrast(label, fill)
      const evidence = `fill ${drawn.fill} (label ${drawn.label} ${labelRatio.toFixed(2)}:1): ` +
        `${onStage.toFixed(2)}:1 on ${drawn.behind}, ` +
        `${onSurface.toFixed(2)}:1 on ${drawn.surface}`
      if (onStage < 3 || onSurface < 3 || labelRatio < 4.5) {
        throw new Error(`${evidence}; wanted fill >= 3:1 and label >= 4.5:1`)
      }
      return evidence
    },
  }))
}

export const specs: readonly Spec[] = [
  ...edgeSpecs(),
  ...pressedSpecs(),
  ...primaryFillSpecs(),
  ...heightSpecs(),
]
