/**
 * Holds the colour tokens to WCAG contrast in both palettes, from `tokens.css` as generated: text
 * at 4.5:1 and non-text (a focus ring, a control's edge) at 3:1 against the background the
 * components draw it on. The accent steps are the generated relative-colour scale in `tokens.css`,
 * evaluated here for the palette's accent, since that is what a browser renders. The browser
 * checks measure the rendered page too; this catches a token regression in `deno task test`
 * already.
 */
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { describe, it } from "@std/testing/bdd"
import { linearSrgb } from "./accent-scale.ts"
import { blockDeclarations } from "./auto-dark.ts"
import { INK_CSS } from "./ink-css.ts"
import { PRESET_CSS } from "./preset-css.ts"
import { guardFiles } from "./spacing-runner.ts"
import { TOKENS_CSS } from "./tokens-css.ts"

const LAYER = "@layer theme.preact-tokens"

/** A token's declarations, by name, from one block's `--name: value` lines. */
function tokensOf(declarations: string[]): Map<string, string> {
  return new Map(declarations.map((line) => {
    const colon = line.indexOf(":")
    return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()]
  }))
}

/** The CSS math functions the accent scale uses. Trig takes radians: `<n>deg` evaluates to them. */
const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  calc: (value) => value,
  min: Math.min,
  max: Math.max,
  cos: Math.cos,
  sin: Math.sin,
  pow: Math.pow,
  clamp: (low, value, high) => Math.min(Math.max(value, low), high),
}

/**
 * Evaluates the space-separated channel expressions of a relative colour (`oklch(from … L C H)`)
 * as a browser does: numbers, the source's channels by name (`l c h`, `r g b`, `alpha`), `+ - * /`,
 * parentheses, the functions above, and `<n>deg`. A recursive-descent parser; an unknown token,
 * an early end or a non-finite result throws.
 */
function evaluateChannels(text: string, channels: Record<string, number>): number[] {
  const tokens = text.match(/\d*\.?\d+(?:deg)?|[a-z]+|\S/g) ?? []
  let at = 0
  const take = (token: string) => {
    if (tokens[at++] !== token) throw new Error(`expected "${token}" in ${text}`)
  }
  const sum = (): number => {
    let value = product()
    while (tokens[at] === "+" || tokens[at] === "-") {
      value = tokens[at++] === "+" ? value + product() : value - product()
    }
    return value
  }
  const product = (): number => {
    let value = factor()
    while (tokens[at] === "*" || tokens[at] === "/") {
      value = tokens[at++] === "*" ? value * factor() : value / factor()
    }
    return value
  }
  const factor = (): number => {
    const token = tokens[at++]
    if (token === undefined) throw new Error(`${text} ends early`)
    if (token === "(") {
      const value = sum()
      take(")")
      return value
    }
    if (/^[\d.]/.test(token)) {
      return token.endsWith("deg") ? parseFloat(token) * Math.PI / 180 : Number(token)
    }
    if (Object.hasOwn(channels, token)) return channels[token]
    if (Object.hasOwn(FUNCTIONS, token) && tokens[at] === "(") {
      at++
      const args = [sum()]
      while (tokens[at] === ",") {
        at++
        args.push(sum())
      }
      take(")")
      return FUNCTIONS[token](...args)
    }
    throw new Error(`unknown token "${token}" in ${text}`)
  }
  const values: number[] = []
  while (at < tokens.length) values.push(sum())
  if (!values.every((value) => Number.isFinite(value))) throw new Error(`${text} is not finite`)
  return values
}

/** The `@supports` block between the `accent-scale` markers, which holds the generated scale. */
const SUPPORTS = TOKENS_CSS.match(/@supports [^{]+/)?.[0].trim()
if (!SUPPORTS) throw new Error("tokens.css has no @supports block for the accent scale")
const SCALE = tokensOf(blockDeclarations(TOKENS_CSS, ":root", [LAYER, SUPPORTS]))

/**
 * `--accent-label-probe`, the accent clamped to sRGB with an alpha of 1 when the dark label reads
 * better on it. Its channels are the accent's only while the clamp changes nothing, so an accent
 * outside sRGB throws rather than being measured wrongly.
 */
function labelProbe(accent: Record<string, number>): Record<string, number> {
  const probe = SCALE.get("--accent-label-probe")
    ?.match(/^color\(\s*from var\(--color-accent\) srgb (.*?) \/ (.*?)\s*\)$/)
  if (!probe) throw new Error(`--accent-label-probe is not a relative sRGB colour`)
  const [r, g, b] = linearSrgb(accent.l, accent.c, accent.h)
    .map((x) => x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)
  const clamped = evaluateChannels(probe[1], { r, g, b })
  if (`${clamped}` !== `${[r, g, b]}`) throw new Error("--color-accent is outside sRGB")
  return { ...accent, alpha: evaluateChannels(probe[2], { r, g, b })[0] }
}

/**
 * The generated scale as a browser renders it from the palette's `--color-accent`: every
 * relative step, from the accent or from the label probe, becomes a literal `oklch(L C H)`.
 */
function accentScale(tokens: Map<string, string>): Map<string, string> {
  const accent = oklchOf(tokens, "--color-accent")
  const sources: Record<string, Record<string, number>> = {
    "--color-accent": accent,
    "--accent-label-probe": labelProbe(accent),
  }
  return new Map([...SCALE].map(([name, value]) => {
    const relative = value.match(/^oklch\(\s*from var\((--[\w-]+)\) (.*?)(?: \/ 1)?\s*\)$/)
    if (!relative) return [name, value]
    const source = sources[relative[1]]
    if (!source) throw new Error(`${name} is relative to ${relative[1]}, which is not evaluated`)
    const channels = evaluateChannels(relative[2], source)
    if (channels.length !== 3) throw new Error(`${name} has ${channels.length} channels`)
    return [name, `oklch(${channels.join(" ")})`]
  }))
}

/** Each palette's tokens; the scale comes last, as it does in `tokens.css`, so it wins. */
function palette(tokens: Map<string, string>): Map<string, string> {
  return new Map([...tokens, ...accentScale(tokens)])
}

const LIGHT = tokensOf(blockDeclarations(TOKENS_CSS, ":root", [LAYER]))
const DARK = new Map([...LIGHT, ...tokensOf(blockDeclarations(TOKENS_CSS, ".dark", [LAYER]))])
const PALETTES = { light: palette(LIGHT), dark: palette(DARK) }
/** Ink overrides the dark palette; only the form edges below are measured in it. */
const INK = palette(
  new Map([...DARK, ...tokensOf(blockDeclarations(INK_CSS, `.dark[data-theme="ink"]`, []))]),
)

/** Follows `var()` until a literal `oklch(L C H)`, and returns its channels. */
function oklchOf(tokens: Map<string, string>, name: string): Record<string, number> {
  let value = tokens.get(name)
  for (let hops = 0; value?.startsWith("var("); hops++) {
    if (hops > 10) throw new Error(`${name} is a var() cycle`)
    value = tokens.get(value.slice(4, -1).trim())
  }
  const match = value?.match(/^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/)
  if (!match) throw new Error(`${name} is not an opaque oklch() colour: ${value}`)
  return { l: Number(match[1]), c: Number(match[2]), h: Number(match[3]) }
}

/** A token's WCAG relative luminance. */
function luminance(tokens: Map<string, string>, name: string): number {
  const { l, c, h } = oklchOf(tokens, name)
  const [r, g, b] = linearSrgb(l, c, h).map((channel) => Math.min(1, Math.max(0, channel)))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The WCAG contrast ratio of two tokens. */
function contrast(tokens: Map<string, string>, front: string, back: string): number {
  const [high, low] = [luminance(tokens, front), luminance(tokens, back)].sort((a, b) => b - a)
  return (high + 0.05) / (low + 0.05)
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
    {
      front: "--color-border-strong",
      back,
      minimum: NON_TEXT,
      use: "a field's, a radio's and a checkbox's edge",
    },
    { front: "--color-selected", back, minimum: NON_TEXT, use: "a checked control, an on switch" },
    { front: "--color-primary-fill", back, minimum: NON_TEXT, use: "the primary button's fill" },
  ]),
  {
    front: "--color-muted-foreground",
    back: "--color-hover",
    minimum: TEXT,
    use: "secondary text in a hovered row or a table's head",
  },
  {
    front: "--color-danger-on-hover",
    back: "--color-hover",
    minimum: TEXT,
    use: "`text-danger-on-hover`, a danger item in a hovered or focused row",
  },
  {
    front: "--color-primary-foreground",
    back: "--color-primary",
    minimum: TEXT,
    use: "the preset `.btn-primary` button's label",
  },
  {
    front: "--color-primary-fill-foreground",
    back: "--color-primary-fill",
    minimum: TEXT,
    use: "the primary button's label",
  },
  {
    front: "--color-primary-fill-foreground",
    back: "--color-primary-fill-hover",
    minimum: TEXT,
    use: "the primary button's label under the pointer",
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

  it("measures black on white as 21:1", () => {
    const tokens = new Map([["--a", "oklch(0 0 0)"], ["--b", "oklch(1 0 0)"]])
    expect(contrast(tokens, "--a", "--b")).toBeCloseTo(21, 2)
  })
})

describe("the accent scale the contrast test measures", () => {
  it("matches preset.css's purple fallbacks to within 0.002 per channel", () => {
    const presetSteps = new Map(
      [...PRESET_CSS.matchAll(/(--color-accent-\d+): var\(--color-accent-\d+, oklch\(([^)]*)\)\)/g)]
        .map(([, name, value]) => [name, value.split(" ").map(Number)]),
    )
    for (const [palette, tokens] of Object.entries(PALETTES)) {
      for (const step of [50, 100, 200, 300, 400, 500, 600, 700, 800, 950]) {
        const name = `--color-accent-${step}`
        const { l, c, h } = oklchOf(tokens, name)
        const off = [l, c, h].map((value, i) => Math.abs(value - presetSteps.get(name)![i]))
        expect({ palette, name, off: off.some((diff) => diff > 0.002) }, `${off}`)
          .toEqual({ palette, name, off: false })
      }
    }
  })

  it("evaluates every part of the CSS math it is written in", () => {
    const channels = { l: 0.5, c: 0.2, h: 90 }
    const cases: [string, number[]][] = [
      ["1 2.5 .5", [1, 2.5, 0.5]],
      ["l c h", [0.5, 0.2, 90]],
      ["1 + 2 - 4", [-1]],
      ["2 * 3 / 4", [1.5]],
      ["1 + 2 * 3", [7]],
      ["(1 + 2) * 3", [9]],
      ["calc(h + 1)", [91]],
      ["min(3, 1, 2) max(3, 1, 2)", [1, 3]],
      ["cos(180deg) sin(h * 1deg)", [-1, 1]],
      ["pow(2, 3)", [8]],
      ["clamp(0, 2, 1) clamp(0, 0 - 1, 1) clamp(0, 0.5, 1)", [1, 0, 0.5]],
    ]
    for (const [text, expected] of cases) {
      const values = evaluateChannels(text, channels).map((value) => Number(value.toFixed(9)))
      expect({ text, values }).toEqual({ text, values: expected })
    }
  })

  it("throws on an unknown token, unbalanced parentheses or a missing argument", () => {
    const channels = { l: 0.5, c: 0.2, h: 90 }
    expect(() => evaluateChannels("alpha", channels)).toThrow(`unknown token "alpha"`)
    expect(() => evaluateChannels("12px", channels)).toThrow(`unknown token "px"`)
    expect(() => evaluateChannels("calc(1 + 2", channels)).toThrow(`expected ")"`)
    expect(() => evaluateChannels("1 + 2)", channels)).toThrow(`unknown token ")"`)
    expect(() => evaluateChannels("1 +", channels)).toThrow("ends early")
    expect(() => evaluateChannels("pow(2)", channels)).toThrow("not finite")
  })
})

/**
 * The token a rule of `preset.css` draws its own border with: the `border-color: var(--token, …)`
 * at the rule's own indent, so a nested `&:focus` or `&[aria-invalid]` border does not count.
 */
function edgeToken(opening: string, indent: string): string | undefined {
  const start = PRESET_CSS.indexOf(opening)
  if (start < 0) throw new Error(`preset.css has no \`${opening}\``)
  const body = PRESET_CSS.slice(start, PRESET_CSS.indexOf(`\n${indent.slice(2)}}`, start))
  return body.match(new RegExp(`^${indent}border-color: var\\((--color-[\\w-]+),`, "m"))?.[1]
}

/** A person finds an empty control by its edge alone, so each one is drawn at 3:1. */
const CONTROL_EDGES = [
  { control: "pc-input", token: edgeToken("@utility pc-input {", "  ") },
  { control: "pc-textarea", token: edgeToken("@utility pc-textarea {", "  ") },
  { control: "pc-radio", token: edgeToken("@utility pc-radio {", "  ") },
  { control: "pc-checkbox", token: edgeToken("@utility pc-checkbox {", "  ") },
  {
    control: "a bare dark field under theme-base",
    token: edgeToken(`& [role="listbox"] {`, "        "),
  },
]

const REPO_ROOT = fromFileUrl(new URL("..", import.meta.url))

/**
 * Non-test files in `ui/`, `system/` and `crud/` that still carry `border-control` because the
 * edge is non-control chrome, a hover state, or a separate control outside this guard.
 */
const BORDER_CONTROL_ALLOWLIST: Record<string, string> = {
  "ui/billing.tsx": "interval switcher container frame, not a field edge",
  "ui/copy-block.tsx": "non-control copyable block container",
  "ui/file-input.tsx": "drop zone border, tracked separately from field edges",
  "ui/kbd-keys.tsx": "static keyboard shortcut cap",
  "ui/listbox-parts.tsx": "popup panel chrome with popover shadow",
  "ui/markdown-text.tsx": "static inline code and code block chrome",
  "ui/number-stepper.tsx": "stepper value box border, tracked separately from field edges",
  "ui/onboarding-checklist.tsx": "decorative aria-hidden incomplete step circle",
  "ui/palette-trigger.tsx": "hover border state on command palette trigger",
  "ui/plain-classes.ts": "BADGE_OUTLINE_GRAY non-control badge outline",
  "ui/run-steps.tsx": "decorative aria-hidden pending step circle",
  "ui/segmented-control.tsx": "segment button border, tracked separately from field edges",
  "ui/tabs.tsx": "hover underline on idle tab",
}

describe("form control edges", () => {
  it("draws every field, radio and checkbox edge in a token held to 3:1 on the surface and the canvas", () => {
    const held = (token: string | undefined) =>
      ON_PAGE.every((back) =>
        PAIRS.some((pair) =>
          pair.front === token && pair.back === back && pair.minimum === NON_TEXT
        )
      )
    expect(CONTROL_EDGES.filter(({ token }) => !held(token))).toEqual([])
  })

  it("keeps the strong edge at 3:1 in the ink palette too", () => {
    const ratios = ON_PAGE.map((back) => contrast(INK, "--color-border-strong", back))
    expect(ratios.filter((ratio) => ratio < NON_TEXT)).toEqual([])
  })

  it("keeps border-control out of non-test ui, system and crud sources outside the allow-list", async () => {
    const files = await guardFiles({
      root: REPO_ROOT,
      directories: ["ui", "system", "crud"],
      extensions: [".ts", ".tsx"],
    })
    const unexpected: string[] = []
    const seen = new Set<string>()
    for (const file of files) {
      const source = await Deno.readTextFile(`${REPO_ROOT}/${file}`)
      if (!/\bborder-control\b/.test(source)) continue
      if (Object.hasOwn(BORDER_CONTROL_ALLOWLIST, file)) seen.add(file)
      else unexpected.push(file)
    }
    const stale = Object.keys(BORDER_CONTROL_ALLOWLIST).filter((file) => !seen.has(file))
    expect(unexpected, `Unexpected border-control in: ${unexpected.join(", ")}`).toEqual([])
    expect(stale, `Stale BORDER_CONTROL_ALLOWLIST entries: ${stale.join(", ")}`).toEqual([])
  })
})
