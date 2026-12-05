/**
 * Holds the colour tokens to WCAG contrast in both palettes, from `tokens.css` as generated: text
 * at 4.5:1 and non-text (a focus ring, a control's edge) at 3:1 against the background the
 * components draw it on. The browser checks measure the rendered page too; this catches a token
 * regression in `deno task test` already.
 */
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { linearSrgb } from "./accent-scale.ts"
import { blockDeclarations } from "./auto-dark.ts"
import { PRESET_CSS } from "./preset-css.ts"
import { TOKENS_CSS } from "./tokens-css.ts"

const LAYER = "@layer theme.preact-tokens"

/** A token's declarations, by name, from one block's `--name: value` lines. */
function tokensOf(declarations: string[]): Map<string, string> {
  return new Map(declarations.map((line) => {
    const colon = line.indexOf(":")
    return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()]
  }))
}

/**
 * The accent steps as the default purple accent renders them: `preset.css`'s fallbacks, which
 * `tokens.css` says the relative-colour scale matches to the third decimal.
 */
const ACCENT_STEPS = new Map(
  [...PRESET_CSS.matchAll(/(--color-accent-\d+): var\(--color-accent-\d+, (oklch\([^)]*\))\)/g)]
    .filter(([, name]) => name !== "--color-accent-900")
    .map(([, name, value]) => [name, value]),
)

const LIGHT = tokensOf(blockDeclarations(TOKENS_CSS, ":root", [LAYER]))
const PALETTES = {
  light: LIGHT,
  dark: new Map([...LIGHT, ...tokensOf(blockDeclarations(TOKENS_CSS, ".dark", [LAYER]))]),
}

/** Follows `var()` until a literal `oklch(L C H)`, and returns its WCAG relative luminance. */
function luminance(tokens: Map<string, string>, name: string): number {
  let value = tokens.get(name) ?? ACCENT_STEPS.get(name)
  for (let hops = 0; value?.startsWith("var("); hops++) {
    if (hops > 10) throw new Error(`${name} is a var() cycle`)
    const next = value.slice(4, -1).trim()
    value = tokens.get(next) ?? ACCENT_STEPS.get(next)
  }
  const match = value?.match(/^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/)
  if (!match) throw new Error(`${name} is not an opaque oklch() colour: ${value}`)
  const [r, g, b] = linearSrgb(Number(match[1]), Number(match[2]), Number(match[3]))
    .map((channel) => Math.min(1, Math.max(0, channel)))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The WCAG contrast ratio of two tokens. */
function contrast(tokens: Map<string, string>, front: string, back: string): number {
  const [high, low] = [luminance(tokens, front), luminance(tokens, back)].sort((a, b) => b - a)
  return (high + 0.05) / (low + 0.05)
}

/** A `@utility`'s declarations, by property, as `preset.css` writes them. */
function utility(name: string): Record<string, string> {
  const body = PRESET_CSS.match(new RegExp(`@utility ${name} \\{([^}]*)\\}`))?.[1]
  if (body === undefined) throw new Error(`preset.css has no @utility ${name}`)
  return Object.fromEntries(
    [
      ...body.replace(/\/\*[^]*?\*\//g, "").replace(/\s+/g, " ").replace(/\( /g, "(")
        .replace(/ \)/g, ")").matchAll(/([\w-]+): ([^;]+);/g),
    ].map(([, property, value]) => [property, value]),
  )
}

/** `.btn-primary`'s declarations. */
const BTN_PRIMARY = utility("btn-primary")

/**
 * A CSS value as one palette draws it: each `var(--name, fallback)` is replaced by the token's
 * value, or by the fallback where the palette does not set the token.
 */
function resolve(tokens: Map<string, string>, value: string): string {
  const match = value.match(/^var\((--[\w-]+)(?:, (.*))?\)$/)
  if (!match) return value
  const [, name, fallback] = match
  const own = tokens.get(name) ?? ACCENT_STEPS.get(name) ?? fallback
  if (own === undefined) throw new Error(`${name} is not set and has no fallback`)
  return resolve(tokens, own)
}

const TEXT = 4.5
const NON_TEXT = 3

/** A token drawn on another, the minimum it needs, and where the components draw it. */
interface Pair {
  front: string
  back: string
  minimum: number
  use: string
}

const ON_PAGE = ["--color-surface", "--color-canvas"]

const PAIRS: Pair[] = [
  ...ON_PAGE.flatMap((back): Pair[] => [
    { front: "--color-foreground", back, minimum: TEXT, use: "body text" },
    { front: "--color-muted-foreground", back, minimum: TEXT, use: "secondary text" },
    { front: "--color-placeholder", back, minimum: TEXT, use: "a field's placeholder" },
    { front: "--color-danger", back, minimum: TEXT, use: "`text-danger`, a field's error" },
    { front: "--color-warning", back, minimum: TEXT, use: "`text-warning`" },
    { front: "--color-success", back, minimum: TEXT, use: "`text-success`" },
    { front: "--color-info", back, minimum: TEXT, use: "`text-info`" },
    { front: "--color-selected-text", back, minimum: TEXT, use: "the active tab's text" },
    { front: "--color-ring", back, minimum: NON_TEXT, use: "`ring-focus`, the focus ring" },
    {
      front: "--color-border-button",
      back,
      minimum: NON_TEXT,
      use: "a secondary button's edge, an EmptyState's dashed edge",
    },
    { front: "--color-selected", back, minimum: NON_TEXT, use: "a checked control, an on switch" },
  ]),
  {
    front: "--color-muted-foreground",
    back: "--color-hover",
    minimum: TEXT,
    use: "secondary text in a hovered row or a table's head",
  },
  {
    front: "--color-primary-foreground",
    back: "--color-primary",
    minimum: TEXT,
    use: "the primary button's label",
  },
  {
    front: "--color-selected-foreground",
    back: "--color-selected",
    minimum: TEXT,
    use: "a chosen Calendar day's number",
  },
  { front: "--color-danger-foreground", back: "--color-danger", minimum: TEXT, use: "`bg-danger`" },
  {
    front: "--color-danger-fill-foreground",
    back: "--color-danger-fill",
    minimum: TEXT,
    use: "the danger button's label",
  },
  {
    front: "--color-warning-foreground",
    back: "--color-warning-fill",
    minimum: TEXT,
    use: "`bg-warning`, the warning button",
  },
  {
    front: "--color-success-foreground",
    back: "--color-success-fill",
    minimum: TEXT,
    use: "`bg-success`, the success button",
  },
  { front: "--color-info-foreground", back: "--color-info", minimum: TEXT, use: "`bg-info`" },
]

/**
 * Pairs that fail on `main` today, as `palette front on back`. The test checks this list exactly,
 * so fixing one or breaking another both turn it red.
 */
const KNOWN_FAILURES: string[] = []

describe("colour token contrast", () => {
  it("holds every listed pair to its minimum in both palettes, apart from the known failures", () => {
    const measured = Object.entries(PALETTES).flatMap(([palette, tokens]) =>
      PAIRS.map(({ front, back, minimum }) => ({
        pair: `${palette} ${front} on ${back}`,
        ratio: contrast(tokens, front, back),
        minimum,
      }))
    )
    const failing = measured.filter(({ ratio, minimum }) => ratio < minimum)
    const report = failing.map(({ pair, ratio, minimum }) =>
      `${pair}: ${ratio.toFixed(2)}:1, needs ${minimum}:1`
    ).join("\n")
    expect(failing.map(({ pair }) => pair), report).toEqual(KNOWN_FAILURES)
  })

  it("draws the dark primary button's fill at 3:1 on the surface and the canvas, and its label at 4.5:1", () => {
    const tokens = PALETTES.dark
    const drawn = new Map([
      ...tokens,
      ["--fill", resolve(tokens, BTN_PRIMARY["background-color"])],
      ["--label", resolve(tokens, BTN_PRIMARY.color)],
    ])
    const ratios = {
      surface: contrast(drawn, "--fill", "--color-surface"),
      canvas: contrast(drawn, "--fill", "--color-canvas"),
      label: contrast(drawn, "--label", "--fill"),
    }
    const report = JSON.stringify(ratios)
    expect(ratios.surface, report).toBeGreaterThanOrEqual(NON_TEXT)
    expect(ratios.canvas, report).toBeGreaterThanOrEqual(NON_TEXT)
    expect(ratios.label, report).toBeGreaterThanOrEqual(TEXT)
  })

  it("draws the dark Button primary in .btn-primary's fill and label, and its step 400 hover keeps the label at 4.5:1", () => {
    const tokens = PALETTES.dark
    const fill = resolve(tokens, utility("bg-primary-fill")["background-color"])
    const label = resolve(tokens, utility("text-primary-fill-foreground").color)
    expect(fill).toBe(resolve(tokens, BTN_PRIMARY["background-color"]))
    expect(label).toBe(resolve(tokens, BTN_PRIMARY.color))
    const drawn = new Map([
      ...tokens,
      ["--fill", fill],
      // `dark:hover:bg-accent-400`, a theme colour rather than a `@utility`.
      ["--hover", resolve(tokens, "var(--color-accent-400)")],
      ["--label", label],
    ])
    const ratios = {
      surface: contrast(drawn, "--fill", "--color-surface"),
      canvas: contrast(drawn, "--fill", "--color-canvas"),
      label: contrast(drawn, "--label", "--fill"),
      hoverLabel: contrast(drawn, "--label", "--hover"),
    }
    const report = JSON.stringify(ratios)
    expect(ratios.surface, report).toBeGreaterThanOrEqual(NON_TEXT)
    expect(ratios.canvas, report).toBeGreaterThanOrEqual(NON_TEXT)
    expect(ratios.label, report).toBeGreaterThanOrEqual(TEXT)
    expect(ratios.hoverLabel, report).toBeGreaterThanOrEqual(TEXT)
  })

  it("keeps the light primary button on --color-primary and --color-primary-foreground", () => {
    const tokens = PALETTES.light
    expect(resolve(tokens, BTN_PRIMARY["background-color"]))
      .toBe(resolve(tokens, "var(--color-primary)"))
    expect(resolve(tokens, BTN_PRIMARY.color))
      .toBe(resolve(tokens, "var(--color-primary-foreground)"))
  })

  it("measures black on white as 21:1", () => {
    const tokens = new Map([["--a", "oklch(0 0 0)"], ["--b", "oklch(1 0 0)"]])
    expect(contrast(tokens, "--a", "--b")).toBeCloseTo(21, 2)
  })
})
