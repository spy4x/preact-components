/**
 * Playwright specs for the guide as a whole: axe-core on every page, in both default palettes, with
 * the contrast rule in a spec of its own, which runs in the ink palette too; and the contrast rule on
 * every hovered row and item, in the light, dark and ink palettes.
 *
 * Each page is scanned as it loads, with its hovered rows forced on. Nothing that opens is scanned:
 * no dialog, menu, popover, error state or toast. A green scan says nothing about those; a
 * package's own spec runs axe on an open state (`new AxeBuilder({ page }).include(selector)`).
 *
 * @module
 */
import { AxeBuilder } from "@axe-core/playwright"
import type { Page } from "playwright-core"
import ar from "@spy4x/preact-ui/i18n/ar"
import en from "@spy4x/preact-ui/i18n/en"
import { type GuidePageId, guidePageIds } from "@spy4x/preact-ui-guide/registry"
import { pageHref } from "@spy4x/preact-ui-guide/routes"
import {
  type KnownCount,
  knownIn,
  type Palette,
  partSelectors,
  restExcludes,
  restKnown,
} from "./page-parts.ts"
import { CONTRAST_HELPERS } from "../checks/harness.ts"
import { skipTransientCatalogue } from "./ui/shared.ts"
import { CONTRAST, CONTRAST_PARTS, GLYPH, OBSCURED, OVERLAPPED, SHORT } from "./ui-guide-parts.ts"
import { abortedResource, type Spec } from "./runner.ts"
import { axeCleanIn } from "./axe-clean.ts"
import { scrollRegionSpec } from "./scroll-region.ts"

/**
 * How many elements break each axe rule on each page today, per palette. They were found when axe
 * first ran (#667); each entry that is left says beside it why it stays (#674).
 *
 * The count is exact. One more failing element fails the page's spec, and so does one fewer, so a
 * fix lowers its number in the same change and the list can only shrink. A rule that is not
 * listed for a page allows no failing element there.
 */
const KNOWN_VIOLATIONS: Record<GuidePageId, Readonly<Record<string, KnownCount>>> = {
  overview: {},
  ui: {},
  icons: {},
  // The `bg-scrim` swatch draws its label on the scrim over the light canvas, at 4.28:1. No
  // component puts text on that scrim: the Lightbox's labels sit on `bg-scrim-strong`.
  theme: { "color-contrast": [1, 0] },
  charts: {},
  map: {},
  // All three come from the page showing whole-page components several times inside one page,
  // which an app does not do. `Shell`, `RailShell`, `Rail` and `AppShell` each own the page's
  // `<main>`, correct on an app's page, and their cards put four more inside the guide's own: all
  // nested, and five in all. The components are right, and a card cannot take a landmark off what
  // it mounts, so these stay until the owner decides whether the shells may render a `div` in
  // place of `<main>`.
  system: {
    "landmark-main-is-top-level": [4, 4],
    "landmark-no-duplicate-main": [1, 1],
    // The unnamed `<main>` regions as one group.
    "landmark-unique": [1, 1],
  },
  crud: {},
}

/**
 * How many elements axe could not decide on, per page, rule and reason, and per palette. The reason
 * is axe's own `messageKey` (or the check's id when it gives none). The count is a ceiling: one
 * more undecided element fails the page's spec, and a pair that is not listed allows none. One
 * fewer does not fail, unlike `KNOWN_VIOLATIONS`, because whether axe can decide on an element
 * hangs on font metrics: CI's browser decides on the header's version pill, which this machine's
 * leaves undecided on every page. The spec's result names each pair held below its ceiling.
 *
 * The guide's dotted stage is scanned without its dots (`STAGE_DOTS`), so the text on it is
 * decided before these are counted.
 */
const KNOWN_INCOMPLETE: Record<GuidePageId, Readonly<Record<string, KnownCount>>> = {
  // On every page: the version pill in the guide's header.
  overview: { [OBSCURED]: [1, 1] },
  ui: {
    // The header's version pill, the install command in its scroll region, three captions of a
    // scroll-snap row, and the last column of the `Prose` demo's wide table in its scroll region.
    [OBSCURED]: [9, 9],
    // Key symbols in `Kbd` (Command, Shift, Option, the arrows).
    [GLYPH]: [6, 6],
    // A one-character `Kbd` key that axe leaves undecided for its short text, with no ratio
    // measured (#776). Its colours read 18.3:1 in light, 17.0:1 in dark and 16.0:1 in ink.
    [SHORT]: [1, 1],
    // The `LoopVideo` card's two silent loops (button over and below the clip), which have no
    // `<track kind="captions">`: a clip with no sound has nothing to caption, and its
    // `aria-label` is its text alternative.
    "video-caption: caption": [2, 2],
  },
  icons: { [OBSCURED]: [1, 1] },
  // The header's version pill and eight months of the `.pc-scrollbar` card's scrolling row.
  theme: { [OBSCURED]: [9, 9] },
  // The header's version pill, and a `LineChart` reference line's label.
  charts: { [OBSCURED]: [1, 1], [OVERLAPPED]: [1, 1] },
  // The header's version pill; seven pieces of the Map card's text that axe finds another element
  // over; and the zoom control's minus sign.
  map: { [OBSCURED]: [1, 1], [OVERLAPPED]: [7, 7], [GLYPH]: [1, 1] },
  // The header's version pill, seven pieces of text at the end of the `RailShell` demo's scrolling
  // page and a code block in its scroll region.
  system: { [OBSCURED]: [9, 9] },
  crud: { [OBSCURED]: [1, 1] },
}

/**
 * The guide's demo stage, whose 1px dots are a `radial-gradient` background. axe cannot read a
 * colour under a gradient, so with the dots on it decided no text drawn on the stage: over 400
 * elements on the `ui` page alone. The dots are decoration a reader does not read text against, so
 * the scans take them off and measure the text on the stage's own colour. An undecided
 * `bgGradient` result left after that is a real gradient, and is counted like any other.
 */
const STAGE_DOTS = `[class*="bg-[radial-gradient(var(--color-border-subtle)_1px"]`

/** Why axe could not decide on one element: its `messageKey`, or the check's id without one. */
type AxeNode = Awaited<ReturnType<AxeBuilder["analyze"]>>["incomplete"][number]["nodes"][number]
function undecidedReason(node: AxeNode): string {
  const checks = [...node.any, ...node.all, ...node.none]
  const keyed = checks.find((check) => typeof check.data?.messageKey === "string")
  return keyed ? keyed.data.messageKey : checks[0]?.id ?? "unknown"
}

/**
 * What a page draws after hydration, which axe has to wait for: scanned too early, the page has
 * less on it, or has it half drawn. A page with no entry is complete once it has hydrated.
 */
const READY: Partial<Record<GuidePageId, (page: Page) => Promise<unknown>>> = {
  // The Map mounts Leaflet in an effect and fades each tile in. `verify` points it at a local
  // tile on the preview server, so the tiles load with no network.
  map: (page) =>
    page.waitForFunction(() => {
      const tiles = [...document.querySelectorAll("#demo-LeafletMap img.leaflet-tile")]
      return tiles.length > 0 && tiles.every((tile) =>
        tile.classList.contains("leaflet-tile-loaded") && getComputedStyle(tile).opacity === "1"
      )
    }),
}

/**
 * An element whose contrast another spec measures, so the page's contrast scan leaves it out. A
 * page with no entry is scanned whole.
 */
const CONTRAST_ELSEWHERE: Partial<Record<GuidePageId, string>> = {
  // The Map's credit line is opaque and lies over tiles Leaflet blends with `plus-lighter`. axe
  // 4.13 has no formula for that blend mode: it throws on this one element and then reports no
  // contrast for the whole page. `map.spec.ts` measures the line with the tiles kept away.
  map: '#demo-LeafletMap [data-e2e="map-attribution"]',
}

/**
 * A share of axe's rules that one spec runs on one page: `rules` alone, or, without `rules`, every
 * rule no other share of that page runs. A page's scan is split into shares that run in parallel,
 * each in a spec of its own, so none comes near a spec's 120-second limit (#696).
 */
interface RuleShare {
  /** What the spec's name says it finds none of, such as "region violation". */
  what: string
  rules?: readonly string[]
  /** Scan only these elements, and what is inside them. */
  include?: readonly string[]
  /** Leave these elements, and what is inside them, out of the scan. */
  exclude?: readonly string[]
  /** The share's own known counts, in place of the page's, when it scans only part of the page. */
  known?: Readonly<Record<string, KnownCount>>
}

const CONTRAST_SHARE: RuleShare = { what: "colour-contrast violation", rules: [CONTRAST] }
const REST_SHARE: RuleShare = { what: "violation of another rule" }

/**
 * The `aria-*` rules by id: most of axe's `cat.aria` category, plus `aria-hidden-focus`.
 * `presentation-role-conflict` stays in the other share. `aria-roledescription` is off by default
 * in axe, so naming it here makes the ui page run it as well. A rule axe adds later runs in the
 * page's other share until it is listed here, so it is never left out.
 */
const ARIA_RULES = [
  "aria-allowed-attr",
  "aria-allowed-role",
  "aria-braille-equivalent",
  "aria-command-name",
  "aria-conditional-attr",
  "aria-deprecated-role",
  "aria-dialog-name",
  "aria-hidden-body",
  "aria-hidden-focus",
  "aria-input-field-name",
  "aria-meter-name",
  "aria-progressbar-name",
  "aria-prohibited-attr",
  "aria-required-attr",
  "aria-required-children",
  "aria-required-parent",
  "aria-roledescription",
  "aria-roles",
  "aria-tab-name",
  "aria-text",
  "aria-toggle-field-name",
  "aria-tooltip-name",
  "aria-treeitem-name",
  "aria-valid-attr-value",
  "aria-valid-attr",
]

/**
 * Pages whose rules besides contrast are split further. The ui page holds about 12,000 elements,
 * and its scan without contrast took 15 seconds alone on a 16-core workstation, 22 beside three
 * other specs, and ran past 60 in CI's shard 2/4. `region`, which checks every element for a
 * landmark around it, was 6 of those 15 seconds and looks at the whole page, so it cannot be split
 * by part of the page: it gets a spec of its own, and so do the ARIA rules.
 */
const SPLIT_FURTHER: Partial<Record<GuidePageId, readonly RuleShare[]>> = {
  ui: [{ what: "region violation", rules: ["region"] }, {
    what: "violation of an ARIA rule",
    rules: ARIA_RULES,
  }],
}

/** The contrast shares of a page: the whole page, or one per part and one for the rest of it. */
function contrastShares(pageId: GuidePageId): readonly RuleShare[] {
  const parts = CONTRAST_PARTS[pageId]
  if (!parts) return [CONTRAST_SHARE]
  const page = Object.fromEntries(
    [...Object.entries(KNOWN_VIOLATIONS[pageId]), ...Object.entries(KNOWN_INCOMPLETE[pageId])]
      .filter(([key]) => key === CONTRAST || key.startsWith(`${CONTRAST}: `)),
  )
  return [
    ...parts.map((part) => ({
      what: `${CONTRAST_SHARE.what} in ${part.what}`,
      rules: CONTRAST_SHARE.rules,
      include: partSelectors(part),
      known: part.known ?? {},
    })),
    {
      what: `${CONTRAST_SHARE.what} in the rest of the page`,
      rules: CONTRAST_SHARE.rules,
      exclude: restExcludes(parts),
      known: restKnown(page, parts),
    },
  ]
}

/** Every share of a page's rules, one spec each; together they run each rule exactly once. */
function ruleShares(pageId: GuidePageId): readonly RuleShare[] {
  return [...SPLIT_FURTHER[pageId] ?? [], REST_SHARE, ...contrastShares(pageId)]
}

/**
 * Checks the page's `.dark` class matches `palette`, and for `ink` sets `data-theme="ink"` and
 * confirms it changed `--color-canvas` from the default dark palette.
 */
async function applyPalette(page: Page, palette: Palette): Promise<void> {
  const colorScheme = palette === "light" ? "light" : "dark"
  // The guide follows the system palette; without this a dark run could scan the light page.
  const state = await page.evaluate((ink) => {
    const root = document.documentElement
    const dark = root.classList.contains("dark")
    const canvasBefore = getComputedStyle(root).getPropertyValue("--color-canvas").trim()
    if (ink) root.setAttribute("data-theme", "ink")
    const canvasAfter = getComputedStyle(root).getPropertyValue("--color-canvas").trim()
    return { dark, theme: root.getAttribute("data-theme"), canvasBefore, canvasAfter }
  }, palette === "ink")
  if (state.dark !== (colorScheme === "dark")) {
    throw new Error(`the page is drawn ${state.dark ? "dark" : "light"}, not ${colorScheme}`)
  }
  if (palette === "ink") {
    if (state.theme !== "ink") {
      throw new Error(`expected data-theme="ink", got ${JSON.stringify(state.theme)}`)
    }
    if (!state.canvasAfter || state.canvasAfter === state.canvasBefore) {
      throw new Error(
        `data-theme="ink" did not change --color-canvas (${JSON.stringify(state.canvasAfter)})`,
      )
    }
  }
}

/**
 * One page in one palette, for one share of axe's rules: each rule fails on exactly as many
 * elements as is known, and on none when the rule is not listed; and axe leaves no more elements
 * undecided, per rule and reason, than `KNOWN_INCOMPLETE` lists for that share.
 */
function axeSpec(pageId: GuidePageId, palette: Palette, share: RuleShare): Spec {
  const named = ruleShares(pageId).flatMap((other) => other.rules ?? [])
  const inShare = (rule: string) => share.rules ? share.rules.includes(rule) : !named.includes(rule)
  const contrast = share.rules?.includes(CONTRAST) ?? false
  const colorScheme = palette === "light" ? "light" : "dark"
  return {
    name: `axe: the ${pageId} page has no new and no fixed ${share.what} and no new undecided ` +
      `result in the ${palette} palette`,
    pageId,
    colorScheme,
    run: async (page) => {
      await applyPalette(page, palette)
      await READY[pageId]?.(page)
      await page.addStyleTag({ content: `${STAGE_DOTS} { background-image: none !important; }` })

      const apart = CONTRAST_ELSEWHERE[pageId]
      const builder = new AxeBuilder({ page })
      for (const selector of share.include ?? []) builder.include(selector)
      for (const selector of share.exclude ?? []) builder.exclude(selector)
      // By default axe hands every passing element, with its selector, to a second page to merge,
      // which made most of the ui page's `region` scan: 34 seconds at a fourfold CPU throttle, past
      // 120 in CI (#2077). One `axe.run` that keeps a single passing element per rule took 5.5.
      // Same-origin frames are still scanned. Contrast shares count every element they measured.
      if (!contrast) builder.setLegacyMode().options({ resultTypes: ["violations", "incomplete"] })
      const { passes, incomplete, violations } =
        await (share.rules
          ? (contrast && apart ? builder.exclude(apart) : builder).withRules([...share.rules])
          : builder.disableRules(named)).analyze()
      const known = Object.fromEntries(
        Object.entries(share.known ?? KNOWN_VIOLATIONS[pageId]).filter(([rule]) =>
          inShare(rule) && !rule.includes(": ")
        ),
      )
      const expected = (rule: string) => knownIn(known[rule], palette)
      const found = new Map(violations.map(({ id, nodes }) => [id, nodes]))

      const problems: string[] = []
      for (const [rule, nodes] of found) {
        if (nodes.length > expected(rule)) {
          problems.push(
            `${rule} fails on ${nodes.length}, known ${expected(rule)}: ` +
              nodes.map((node) => node.target.join(" ")).join(", "),
          )
        }
      }
      for (const rule of Object.keys(known)) {
        const now = found.get(rule)?.length ?? 0
        if (now < expected(rule)) {
          problems.push(
            `${rule} fails on ${now}, known ${expected(rule)}: lower it in KNOWN_VIOLATIONS`,
          )
        }
      }
      // A rule axe could not run comes back as "incomplete" too, with this check on the element
      // it stopped at. It measured nothing, so it must not pass as "nothing found".
      const knownUndecided = Object.fromEntries(
        Object.entries(share.known ?? KNOWN_INCOMPLETE[pageId])
          .filter(([key]) => key.includes(": ") && inShare(key.slice(0, key.indexOf(": ")))),
      )
      const expectedUndecided = (key: string) => knownIn(knownUndecided[key], palette)
      const undecided = new Map<string, string[]>()
      for (const { id, nodes } of incomplete) {
        for (const node of nodes) {
          const crash = [...node.any, ...node.all, ...node.none]
            .find((check) => check.id === "error-occurred")
          if (crash) {
            problems.push(
              `${id} did not run, at ${node.target.join(" ")}: ${JSON.stringify(crash.data)}`,
            )
            continue
          }
          const key = `${id}: ${undecidedReason(node)}`
          undecided.set(key, [...undecided.get(key) ?? [], node.target.join(" ")])
        }
      }
      for (const [key, targets] of undecided) {
        if (targets.length > expectedUndecided(key)) {
          problems.push(
            `undecided ${key} on ${targets.length}, known ${expectedUndecided(key)}: ` +
              targets.join(", "),
          )
        }
      }
      const below = Object.keys(knownUndecided)
        .filter((key) => (undecided.get(key)?.length ?? 0) < expectedUndecided(key))
        .map((key) => `${key} ${undecided.get(key)?.length ?? 0} of ${expectedUndecided(key)}`)
      // Every page has text on it, so a contrast scan that measured none had the rule switched off.
      const measured = passes.find(({ id }) => id === CONTRAST)?.nodes.length ?? 0
      if (contrast && measured === 0) {
        problems.push("axe measured the contrast of no element")
      }
      // Every page has a landmark and ARIA attributes, so a share that tested no element ran no
      // rule of its own.
      const tested = [...passes, ...violations, ...incomplete]
        .filter(({ id }) => inShare(id)).reduce((sum, { nodes }) => sum + nodes.length, 0)
      if (share.rules && !contrast && tested === 0) {
        problems.push(`axe tested no element for ${share.what}`)
      }
      if (problems.length > 0) throw new Error(problems.join(" | "))

      const unsettled = [...undecided.values()].reduce((sum, targets) => sum + targets.length, 0)
      const listed = Object.keys(known).filter((rule) => expected(rule) > 0)
        .map((rule) => `${rule} ×${expected(rule)}`)
      return (contrast
        ? `contrast passes on ${measured} elements`
        : `${passes.length} rules pass`) +
        `, ${unsettled} known undecided` +
        (listed.length > 0 ? `; known and not held: ${listed.join(", ")}` : "") +
        (below.length > 0 ? `; undecided below the ceiling: ${below.join(", ")}` : "")
    },
  }
}

/**
 * How many elements on a page's hovered rows axe could not decide on, per reason, as
 * `[light, dark, ink]`. Exact, both ways, unlike `KNOWN_INCOMPLETE`: the only reason listed is a
 * glyph outside the basic plane, which no font metric changes. A page with no entry allows none.
 */
const KNOWN_HOVER_INCOMPLETE: Partial<
  Record<GuidePageId, Readonly<Record<string, readonly [light: number, dark: number, ink: number]>>>
> = {}

/** What a pointer can rest on: an element with a hover background, and every table body row. */
const HOVERED = `[class*="hover:bg-"], tbody tr`

/**
 * One page in one palette with every row and item that has a hover background drawn hovered: axe
 * finds no text on them below its contrast ratio, and decides on every one.
 *
 * The rows are hovered all at once, through Chromium's forced `:hover` state, because one real
 * pointer move and one scan per row took minutes a page. A forced row is hovered without its
 * children; the colours a row's own hover sets are what is measured. `ink` is the opt-in dark
 * palette, drawn by putting `data-theme="ink"` on the dark page.
 */
function hoverSpec(pageId: GuidePageId, palette: "light" | "dark" | "ink"): Spec {
  return {
    name: `axe: hovered rows on the ${pageId} page keep their text at its contrast ratio in the ` +
      `${palette} palette`,
    pageId,
    colorScheme: palette === "light" ? "light" : "dark",
    run: async (page) => {
      await READY[pageId]?.(page)
      await applyPalette(page, palette)
      await page.addStyleTag({
        content: `${STAGE_DOTS} { background-image: none !important; } ` +
          // A transition would leave a forced row between its two colours when axe reads it.
          `*, *::before, *::after { transition: none !important; }`,
      })
      const before = await page.evaluate((selector) => {
        const rows = [...document.querySelectorAll<HTMLElement>(selector)].filter((row) =>
          row.checkVisibility({ visibilityProperty: true }) &&
          row.getBoundingClientRect().width > 0
        )
        rows.forEach((row, index) => row.setAttribute("data-e2e-hovered", String(index)))
        return rows.map((row) => {
          const style = getComputedStyle(row)
          return `${style.backgroundColor} ${style.color}`
        })
      }, HOVERED)
      if (before.length === 0) throw new Error(`no visible element matches ${HOVERED}`)

      const session = await page.context().newCDPSession(page)
      await session.send("DOM.enable")
      await session.send("CSS.enable")
      const { root } = await session.send("DOM.getDocument", { depth: 0 })
      const { nodeIds } = await session.send("DOM.querySelectorAll", {
        nodeId: root.nodeId,
        selector: "[data-e2e-hovered]",
      })
      await Promise.all(
        nodeIds.map((nodeId) =>
          session.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: ["hover"] })
        ),
      )
      // Only a row whose hover repaints it can read differently from the page scan, so the rest is
      // left out of this one. Without a hover-capable pointer, Tailwind's `hover:` rules do not
      // apply and nothing repaints.
      const changed = await page.evaluate((colours) => {
        let count = 0
        for (const row of document.querySelectorAll<HTMLElement>("[data-e2e-hovered]")) {
          const style = getComputedStyle(row)
          if (
            `${style.backgroundColor} ${style.color}` === colours[Number(row.dataset.e2eHovered)]
          ) {
            continue
          }
          row.setAttribute("data-e2e-repainted", "")
          count++
        }
        return count
      }, before)
      if (changed === 0) {
        throw new Error(`forcing :hover repainted none of ${before.length} rows`)
      }

      const scan = await new AxeBuilder({ page }).withRules(["color-contrast"]).include(
        "[data-e2e-repainted]",
      )
        .analyze()
      const problems = scan.violations.flatMap(({ nodes }) =>
        nodes.map((node) => `${node.target.join(" ")}: ${node.failureSummary ?? ""}`)
      )
      const undecided = new Map<string, string[]>()
      for (const node of scan.incomplete.flatMap(({ nodes }) => nodes)) {
        const reason = undecidedReason(node)
        undecided.set(reason, [...undecided.get(reason) ?? [], node.target.join(" ")])
      }
      const known = KNOWN_HOVER_INCOMPLETE[pageId] ?? {}
      const slot = palette === "light" ? 0 : palette === "dark" ? 1 : 2
      for (const reason of new Set([...undecided.keys(), ...Object.keys(known)])) {
        const targets = undecided.get(reason) ?? []
        const expected = known[reason]?.[slot] ?? 0
        if (targets.length !== expected) {
          problems.push(
            `undecided ${reason} on ${targets.length}, known ${expected} in ` +
              `KNOWN_HOVER_INCOMPLETE: ${targets.join(", ")}`,
          )
        }
      }
      if (problems.length > 0) throw new Error(problems.join(" | "))

      const measured = scan.passes.find(({ id }) => id === CONTRAST)?.nodes.length ?? 0
      if (measured === 0) {
        throw new Error("axe measured the contrast of no hovered element")
      }
      return `${before.length} rows hovered, ${changed} repainted, contrast holds on ` +
        `${measured} elements`
    },
  }
}

export const specs: readonly Spec[] = [
  ...[375, 1024].map((width): Spec => ({
    name:
      `every props summary fits its card at ${width}px, with narrow sentences full width and long names leaving 40% for types`,
    pageId: "overview",
    run: async (page) => {
      await page.setViewportSize({ width, height: 812 })
      let measured = 0
      let stacked = 0
      for (const id of guidePageIds) {
        await page.goto(new URL(pageHref(id), page.url()).href)
        const found = await page.locator(`html[data-shown-page="${id}"]`).evaluate(measureSummaries)
        if (found.wide.length) throw new Error(`${id}: ${found.wide.join(", ")}`)
        measured += found.count
        stacked += found.stacked
      }
      if (!measured || !stacked) {
        throw new Error(`Measured ${measured} summaries, ${stacked} narrow`)
      }
      return `${measured} summaries across ${guidePageIds.length} pages, ${stacked} narrow`
    },
  })),
  {
    name:
      "props summary measurement ignores an overflowing captioned demo and catches real overflow",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-Kbd")
      await card.locator('[data-card-part="demo"]').evaluate((demo) => {
        demo.innerHTML =
          '<div class="@container" style="width:100px"><table style="width:600px"><caption>Example</caption><tbody><tr><td>Demo</td></tr></tbody></table></div>'
      })
      const found = await card.evaluate(measureSummaries)
      if (found.count !== 1 || found.wide.length) {
        throw new Error(`Expected one fitting summary, got ${JSON.stringify(found)}`)
      }
      const summary = '#demo-Kbd [data-card-part="props-summary"]'
      const axe = await axeCleanIn(page, summary)
      await page.locator(summary).evaluate((box) => {
        box.querySelector("table")!.style.minWidth = "200%"
      })
      const overflow = await card.evaluate(measureSummaries)
      if (!overflow.wide.some((fault) => fault.startsWith("demo-Kbd scrolls by "))) {
        throw new Error("Missed a props summary twice as wide as its card")
      }
      return axe
    },
  },
  ...(["light", "dark"] as const).flatMap((palette) =>
    guidePageIds.flatMap((pageId) =>
      ruleShares(pageId).map((share) => axeSpec(pageId, palette, share))
    )
  ),
  // Ink repaints colours only, so its scan runs the contrast shares alone.
  ...guidePageIds.flatMap((pageId) =>
    contrastShares(pageId).map((share) => axeSpec(pageId, "ink", share))
  ),
  ...(["light", "dark", "ink"] as const).flatMap((palette) =>
    guidePageIds.map((pageId) => hoverSpec(pageId, palette))
  ),
  // The darker canvas can leave grey guide text below AA (#358). Demos have their own checks.
  ...guidePageIds.map((pageId): Spec => ({
    name: `${pageId}: canvas contrast reaches 4.5:1 for the guide's own text in the light palette`,
    pageId,
    run: async (page) => {
      // Include the grey labels in both side columns, hidden on narrower screens.
      await page.setViewportSize({ width: 1440, height: 900 })
      const { lines, failures } = await page.evaluate<{ lines: number; failures: string[] }>(
        `(async () => {
          ${CONTRAST_HELPERS}
          // A spinner or a skeleton pulse runs forever; only a finite transition can be waited out.
          const finite = document.getAnimations()
            .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
          await Promise.all(finite.map((animation) => animation.finished.catch(() => {})))
          if (document.documentElement.classList.contains("dark")) {
            throw new Error("${pageId}: expected light palette, found dark")
          }
          const failures = []
          let lines = 0
          for (const element of document.querySelectorAll(".ui-guide *")) {
            const own = [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim())
            if (!own || !element.checkVisibility()) continue
            if (element.closest('[data-card-part="demo"], pre, .sr-only')) continue
            lines++
            // Every translucent layer (a scrim, an overlay), a translucent text colour and any opacity
            // are laid over what is behind them before the text is measured.
            const shown = seenRatio(element)
            if (shown < 4.5 && failures.length < 12) {
              failures.push('"' + element.textContent.trim().slice(0, 30) + '" ' + shown.toFixed(2) + ":1")
            }
          }
          return { lines, failures }
        })()`,
      )
      if (!lines) throw new Error(`${pageId}: no visible guide text measured`)
      if (failures.length) throw new Error(`${pageId}: ${failures.join(", ")}`)
      return `${lines} lines checked`
    },
  })),
  ...guidePageIds.map((pageId) => scrollableAt390Spec(pageId)),
  drawerNavigationFocusSpec(),
  searchPickOtherPageSpec(),
  searchPickSamePageSpec(),
  searchPickSameRouteSpec(),
  searchPickPageSpec(),
  routeWithoutPickSpec(),
  codeToggleFocusSpec(),
  cardRowHeightsSpec(),
  headerNameSpec(),
  headerTapTargetsSpec(),
  lazyRetrySpec(),
  englishProseOnRtlPageSpec(),
  arabicDemoOnRtlPageSpec(),
  scrollRegionSpec({
    what: "A card's code at 390 px",
    pageId: "ui",
    selector: `#demo-Button [data-e2e="usage"] pre`,
    name: "<Button /> snippet",
    key: "ArrowRight",
    width: 390,
    open: `#demo-Button [data-e2e="usage"] summary`,
  }),
  scrollRegionSpec({
    what: "The overview's usage snippet at 360 px",
    pageId: "overview",
    selector: `[data-e2e="ui-guide-usage"] pre`,
    name: "Usage example",
    key: "ArrowRight",
    width: 360,
  }),
]

/**
 * On a right-to-left guide (`?dir=rtl`) the guide's own English prose still runs left to right, so
 * a sentence ends with its full stop on the right (#1769): the page and section blurbs, a card's
 * title and summary, a props-table sentence and a demo's `DemoNote`. The demo stage itself stays
 * right to left, so the components are still shown mirrored. Each part takes its own direction, so
 * an Arabic summary under a Latin title still runs right to left.
 */
function englishProseOnRtlPageSpec(): Spec {
  return {
    name: "Guide text: on a right-to-left page the guide's English prose runs left to right and " +
      "the demo stays right to left",
    pageId: "ui",
    run: async (page) => {
      await page.goto(new URL("?dir=rtl#/display/kbd", page.url()).href)
      await page.locator(`html[dir="rtl"][data-hydrated="true"]`).waitFor()
      await page.locator(`#demo-Kbd`).waitFor()
      const directions = await page.evaluate(() => {
        const card = document.getElementById("demo-Kbd")!
        const parts: Record<string, Element | null | undefined> = {
          "page blurb": document.querySelector("h1")?.nextElementSibling,
          "section blurb": card.closest("section")?.querySelector(":scope > div > p"),
          "card title": card.querySelector(`[data-card-part="header"] > :first-child`),
          "card summary": card.querySelector(`[data-card-part="header"] > div`),
          "props sentence": card.querySelector("tbody td:last-child"),
          "demo note": [...card.querySelectorAll(`[data-card-part="demo"] p`)]
            .find((note) => note.textContent === "On this device:"),
          "demo stage": card.querySelector(`[data-card-part="demo"]`),
        }
        const measured = Object.entries(parts).map(([part, element]) =>
          [part, element ? getComputedStyle(element).direction : "missing"] as const
        )
        // A translated summary: Arabic text under the Latin title "Kbd" resolves right to left.
        const summary = parts["card summary"]
        if (summary) summary.textContent = "مفتاح على لوحة المفاتيح."
        return [
          ...measured,
          ["arabic summary", summary ? getComputedStyle(summary).direction : "missing"] as const,
        ]
      })
      const wrong = directions.filter(([part, direction]) =>
        direction !== (part === "demo stage" || part === "arabic summary" ? "rtl" : "ltr")
      )
      if (wrong.length > 0) {
        throw new Error(wrong.map(([part, direction]) => `${part} is ${direction}`).join(", "))
      }
      return directions.map(([part, direction]) => `${part} ${direction}`).join(", ")
    },
  }
}

/**
 * On a right-to-left guide (`?dir=rtl`) every demo's component text is Arabic, not only the demos
 * that once had a switch: Pagination's Next button reads from the `ui` catalog. The card's title
 * and `<html lang>` stay English, and a left-to-right guide has no Arabic stage.
 */
function arabicDemoOnRtlPageSpec(): Spec {
  return {
    name: "Guide text: on a right-to-left page a demo's component text is Arabic while the card " +
      "title and the page's language stay English, and a left-to-right page has no Arabic stage",
    pageId: "ui",
    run: async (page) => {
      const card = "#demo-Pagination"
      const next = (label: string) =>
        page.locator(`${card} [data-card-part="demo"]`).getByText(label, { exact: true }).first()
      const guide = new URL("#/display/pagination", page.url())
      await page.goto(guide.href)
      await page.locator(`html[data-hydrated="true"]`).waitFor()
      await next(en["Pagination.nextLabel"]).waitFor()
      const stages = await page.locator(`[data-card-part="demo"][lang="ar"]`).count()
      if (stages !== 0) throw new Error(`${stages} stage(s) are Arabic on a left-to-right page`)

      guide.searchParams.set("dir", "rtl")
      await page.goto(guide.href)
      await page.locator(`html[dir="rtl"][data-hydrated="true"]`).waitFor()
      await page.locator(`${card} [data-card-part="demo"][lang="ar"]`).waitFor()
      await next(ar["Pagination.nextLabel"]).waitFor()
      const english = await page.locator(`${card} [data-card-part="demo"]`)
        .getByText(en["Pagination.nextLabel"], { exact: true }).count()
      const title = (await page.locator(`${card} [data-card-part="header"] > :first-child`)
        .textContent())?.trim()
      const lang = await page.evaluate(() => document.documentElement.lang)
      if (english !== 0 || title !== "Pagination" || lang !== "en") {
        throw new Error(`English Next ${english}, card title "${title}", html lang "${lang}"`)
      }
      return await axeCleanIn(page, card)
    },
  }
}

/**
 * A lazily loaded card whose module failed to load says so plainly, keeps the error's own text off
 * the page, and "Try again" reloads the page, which fetches it again (#700). The map page's Map card
 * is the one lazily loaded card: its package arrives as the bundle's split `+index-*.js` chunk,
 * refused here once.
 */
function lazyRetrySpec(): Spec {
  const chunk = /\/assets\/\+index-[A-Z0-9]+\.js$/
  return {
    name:
      "Guide lazy slot: a card whose module failed to load says so without the raw error, and Try again loads it",
    pageId: "map",
    // Chromium reports the abort and lazyModule logs the rejected import.
    expectedConsoleError: (message) =>
      abortedResource(message, chunk) ||
      (message.text().includes("Failed to fetch dynamically imported module: ") &&
        chunk.test(message.text())),
    run: async (page) => {
      await page.route(chunk, (route) => route.abort())
      await skipTransientCatalogue(page, () => page.reload())
      await page.locator(`html[data-hydrated="true"]`).waitFor()
      const failed = page.locator(`#demo-LeafletMap [data-e2e="map-failed"]`)
      await failed.waitFor()
      // The browser's own words for the refused chunk name the fetch or the import.
      const text = await failed.innerText()
      if (!text.includes("the map package did not load.") || /fetch|import/i.test(text)) {
        throw new Error(`the failure line reads "${text}"`)
      }
      await page.unroute(chunk)
      await skipTransientCatalogue(
        page,
        () =>
          Promise.all([
            page.waitForEvent("load", { timeout: 30_000 }),
            failed.locator(`[data-e2e="map-retry"]`).click(),
          ]),
      )
      await page.locator(`html[data-hydrated="true"]`).waitFor()
      await page.locator("#demo-LeafletMap .leaflet-container").waitFor()
      await failed.waitFor({ state: "detached" })
    },
  }
}

/**
 * The header shows the package's whole name at every width the issue measured (#990): no ellipsis,
 * no letter under the controls beside it, and every line inside the bar. A name that does not fit
 * on one line wraps at its hyphen instead of being cut short. The author link, where it shows, stays
 * on one line.
 */
function headerNameSpec(): Spec {
  return {
    name: "Guide shell: the header shows the full package name at 390, 640, 900, 1000 and 1280 px",
    pageId: "overview",
    run: async (page) => {
      for (const width of [390, 640, 900, 1000, 1280]) {
        await page.setViewportSize({ width, height: 800 })
        const problem = await page.locator(`[data-e2e="ui-guide-title"]`).evaluate((title) => {
          const name = title.firstElementChild as HTMLElement
          const header = title.closest("header")!.getBoundingClientRect()
          const controls = title.nextElementSibling!.getBoundingClientRect()
          const range = document.createRange()
          range.selectNodeContents(name)
          const lines = [...range.getClientRects()]
          if (name.scrollWidth > name.clientWidth + 0.5) return "the name is cut short"
          if (getComputedStyle(name).textOverflow === "ellipsis") {
            return "the name ends in an ellipsis"
          }
          const right = Math.max(...lines.map((line) => line.right))
          if (right > controls.left) {
            return `the name runs ${right - controls.left}px under the controls`
          }
          const outside = lines.find((line) => line.top < header.top || line.bottom > header.bottom)
          if (outside) return `a line of the name leaves the bar: ${JSON.stringify(outside)}`
          const author = document.querySelector(`[data-e2e="ui-guide-author"]`) as
            | HTMLElement
            | null
          if (author && author.offsetParent !== null && author.getClientRects().length > 1) {
            return "the author link wraps"
          }
          return null
        })
        if (problem) throw new Error(`at ${width}px ${problem}`)
      }
    },
  }
}

/**
 * Every control in the guide's header, and the phone drawer's close button, is at least 44 × 44 px
 * at 390 px, the tap target the guide itself teaches
 * (https://github.com/spy4x/preact-components/issues/1488). The controls are the buttons, the
 * selects and the icon links; the title link is text and is not measured. From `sm` up the header
 * keeps its look: the theme toggle is still 36 px tall at 1280 px.
 */
function headerTapTargetsSpec(): Spec {
  return {
    name: "Guide shell: every header control and the drawer's close button is 44 px on a phone",
    pageId: "overview",
    run: async (page) => {
      /** Each visible control under `root`, named by its `data-e2e` or its label, and its size. */
      const measure = (root: string) =>
        page.locator(root).evaluate((element) =>
          [...element.querySelectorAll<HTMLElement>(
            `button, select, a[href]:not([data-e2e="ui-guide-title"])`,
          )]
            .filter((control) => control.checkVisibility())
            .map((control) => {
              const { width, height } = control.getBoundingClientRect()
              const name = control.dataset.e2e ?? control.getAttribute("aria-label") ??
                control.outerHTML.slice(0, 80)
              return { name, width: Math.round(width), height: Math.round(height) }
            })
        )

      await page.setViewportSize({ width: 390, height: 800 })
      const controls = await measure(".ui-guide > header")
      await page.locator(`[data-e2e="ui-guide-nav-open"]`).click()
      const dialog = `dialog[data-e2e="ui-guide-nav-dialog"]`
      await page.locator(dialog).and(page.locator(":modal")).waitFor()
      controls.push(...await measure(`${dialog} > div:first-child`))
      // A control that is not drawn at all would pass the size test unseen.
      const expected = [
        "ui-guide-nav-open",
        "ui-guide-search-open",
        "ui-guide-repository",
        "theme-toggle",
        "accent-switch",
        "Close the guide navigation",
      ]
      const missing = expected.filter((name) => !controls.some((control) => control.name === name))
      if (missing.length > 0) throw new Error(`at 390px no visible ${missing.join(", ")}`)
      const problems = controls
        .filter(({ width, height }) => width < 44 || height < 44)
        .map(({ name, width, height }) => `${name} is ${width} × ${height} px`)
      if (problems.length > 0) throw new Error(`at 390px ${problems.join(", ")}`)
      await page.keyboard.press("Escape")
      await page.locator(dialog).and(page.locator(":modal")).waitFor({ state: "detached" })

      await page.setViewportSize({ width: 1280, height: 800 })
      const box = await page.locator(`.ui-guide > header [data-e2e="theme-toggle"]`).boundingBox()
      const height = Math.round(box?.height ?? 0)
      if (height !== 36) throw new Error(`at 1280px the theme toggle is ${height} px tall, not 36`)
    },
  }
}

/**
 * A page picked in the phone navigation drawer takes focus to the content column, as the skip link
 * does, so the next Tab goes into that page instead of back through the header (#854). It replaces
 * the followed-link check in `pages/checks/ui-guide.ts`, which expected focus on the menu button.
 */
function drawerNavigationFocusSpec(): Spec {
  return {
    name: "Guide shell: a page picked in the phone drawer opens, the drawer closes, and focus " +
      "moves to the content, not the menu button",
    pageId: "overview",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 800 })
      const contentId = (await page.locator(`[data-e2e="ui-guide-skip"]`).getAttribute("href"))
        ?.slice(1)
      if (!contentId) throw new Error("the skip link names no content column")
      await page.locator(`[data-e2e="ui-guide-nav-open"]`).click()
      const dialog = page.locator(`dialog[data-e2e="ui-guide-nav-dialog"]`)
      await dialog.and(page.locator(":modal")).waitFor()
      await dialog.getByRole("link", { name: "Icons", exact: true }).first().click()
      await page.locator(`[data-guide-page="icons"]`).waitFor()
      await dialog.and(page.locator(":modal")).waitFor({ state: "detached" })
      try {
        await page.locator(`[id="${contentId}"]:focus`).waitFor({ timeout: 3_000 })
      } catch {
        const focused = await page.evaluate(() =>
          document.activeElement?.outerHTML.slice(0, 120) ?? "nothing"
        )
        throw new Error(`after the drawer closed, focus is on ${focused}`)
      }
    },
  }
}

/**
 * Open the header's search, type `query` and press Enter on the first result once it reads
 * `label`. `beforeEnter` runs just before the key press.
 */
async function pickSearchResult(
  page: Page,
  query: string,
  label: string,
  beforeEnter?: () => Promise<void>,
): Promise<void> {
  await page.locator(`[data-e2e="ui-guide-search-open"]`).click()
  const field = page.locator(`[data-e2e="ui-guide-search"] [role="combobox"]`)
  await field.and(page.locator(":focus")).waitFor()
  await page.keyboard.type(query)
  await page.locator(`[data-e2e="ui-guide-search"] [role="option"]`).first()
    .filter({ hasText: label }).waitFor()
  await beforeEnter?.()
  await page.keyboard.press("Enter")
}

/** What focus is on, for a failure message. */
const focusedElement = (page: Page) =>
  page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120) ?? "nothing")

/** Wait until focus is on or inside `selector`, or throw naming what has it. */
async function focusWithin(page: Page, selector: string, after: string): Promise<void> {
  try {
    await page.locator(`${selector}:focus-within`).waitFor({ timeout: 5_000 })
  } catch {
    throw new Error(`${after}, focus is on ${await focusedElement(page)}`)
  }
}

/** One animation frame of a pick: the page showing, and where the picked card is drawn. */
interface PickFrame {
  page: string | null
  scrollY: number
  top: number
  bottom: number
  height: number
}

/**
 * Record, on every animation frame from now, which page shows and where the card `cardId` is,
 * until the page is `pageId` and the scroll has stood still for 30 frames (or 1,200 frames pass).
 * Read the frames with {@link pickFrames}.
 */
function recordPickFrames(page: Page, cardId: string, pageId: GuidePageId): Promise<void> {
  return page.evaluate(([cardId, pageId, header]) => {
    const frames: PickFrame[] = []
    const store = globalThis as { pickFrames?: Promise<PickFrame[]> }
    store.pickFrames = new Promise((resolve) => {
      let still = 0
      const tick = () => {
        const rect = document.getElementById(cardId)?.getBoundingClientRect()
        const frame = {
          page: document.querySelector("[data-guide-page]")?.getAttribute("data-guide-page") ??
            null,
          scrollY: Math.round(scrollY),
          top: Math.round(rect?.top ?? Number.NaN),
          bottom: Math.round(rect?.bottom ?? Number.NaN),
          height: innerHeight,
        }
        const last = frames.at(-1)
        const inView = frame.top < innerHeight && frame.bottom > header
        still = frame.page === pageId && inView && last?.scrollY === frame.scrollY ? still + 1 : 0
        frames.push(frame)
        if (still >= 30 || frames.length >= 1_200) resolve(frames)
        else requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
  }, [cardId, pageId, HEADER] as const)
}

/** The frames {@link recordPickFrames} recorded, once it has stopped. */
const pickFrames = (page: Page) =>
  page.evaluate(() => (globalThis as { pickFrames?: Promise<PickFrame[]> }).pickFrames ?? [])

/** The header's height: a card under it is not in view. */
const HEADER = 56

/**
 * A card picked in the header's search on another page shows at once, with no other part of that
 * page drawn first, and takes focus, so the next Tab goes on from the card rather than from the
 * header (#1431). Every frame that draws the new page draws the picked card inside the viewport.
 */
function searchPickOtherPageSpec(): Spec {
  return {
    name: "Guide search: a card picked on another page shows at once, with no other section " +
      "first, and takes focus",
    pageId: "overview",
    run: async (page) => {
      await page.setViewportSize({ width: 1280, height: 800 })
      await pickSearchResult(
        page,
        "RankedBars",
        "RankedBars",
        () => recordPickFrames(page, "demo-RankedBars", "charts"),
      )
      await page.locator(`[data-guide-page="charts"]`).waitFor()
      const frames = await pickFrames(page)
      const shown = frames.filter((frame) => frame.page === "charts")
      const elsewhere = shown.filter((frame) =>
        !(frame.top < frame.height && frame.bottom > HEADER)
      )
      if (shown.length === 0 || elsewhere.length > 0) {
        throw new Error(
          `${elsewhere.length} of ${shown.length} frames of the charts page drew RankedBars out ` +
            `of view: ${JSON.stringify(elsewhere.slice(0, 5))}`,
        )
      }
      await focusWithin(page, "#demo-RankedBars", "after the pick")
      // The card fills the content column, which clips anything drawn outside it, so its focus ring
      // is an outline inside its edge: one outside showed only as a line along the top, and an
      // inset box-shadow was hidden under the preview's background.
      const ring = await page.locator("#demo-RankedBars").evaluate((card) => {
        const style = getComputedStyle(card)
        const ringColour = getComputedStyle(document.documentElement)
          .getPropertyValue("--color-ring").trim()
        return {
          style: style.outlineStyle,
          offset: style.outlineOffset,
          colour: style.outlineColor,
          // The token resolved the way the outline's colour is, for comparison.
          expected: (() => {
            const probe = document.createElement("span")
            probe.style.color = ringColour
            document.body.append(probe)
            const colour = getComputedStyle(probe).color
            probe.remove()
            return colour
          })(),
        }
      })
      if (ring.style !== "solid" || ring.offset !== "-2px" || ring.colour !== ring.expected) {
        throw new Error(
          `the focused card's ring is not the inner focus outline: ` +
            JSON.stringify(ring),
        )
      }
      const scan = await new AxeBuilder({ page }).include("#demo-RankedBars").analyze()
      if (scan.violations.length > 0) {
        throw new Error(`axe on the focused card: ${scan.violations.map((v) => v.id).join(", ")}`)
      }
      return `${shown.length} frames of the charts page, the card in view in each`
    },
  }
}

/** A card picked in the search on the page already showing is scrolled to and takes focus. */
function searchPickSamePageSpec(): Spec {
  return {
    name: "Guide search: a card picked on the page showing is scrolled into view and takes focus",
    pageId: "charts",
    run: async (page) => {
      await page.setViewportSize({ width: 1280, height: 800 })
      await pickSearchResult(
        page,
        "RankedBars",
        "RankedBars",
        () => recordPickFrames(page, "demo-RankedBars", "charts"),
      )
      await focusWithin(page, "#demo-RankedBars", "after the pick")
      const last = (await pickFrames(page)).at(-1)
      if (!last || !(last.top < last.height && last.bottom > HEADER)) {
        throw new Error(`the scroll ended with the card out of view: ${JSON.stringify(last)}`)
      }
    },
  }
}

/**
 * A card picked while the address already names it changes no address, so no route runs; the pick
 * still takes focus to the card.
 */
function searchPickSameRouteSpec(): Spec {
  return {
    name: "Guide search: a card picked while the address already names it takes focus",
    pageId: "charts",
    run: async (page) => {
      await page.setViewportSize({ width: 1280, height: 800 })
      await page.evaluate(() => {
        location.hash = "#/charts/ranked-bars"
      })
      await page.locator("#demo-RankedBars[data-deep-link]").waitFor()
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }))
      await pickSearchResult(page, "RankedBars", "RankedBars")
      await focusWithin(page, "#demo-RankedBars", "after the pick")
    },
  }
}

/** A page picked in the search opens at its top with focus on the content column, as the drawer. */
function searchPickPageSpec(): Spec {
  return {
    name: "Guide search: a page picked opens at its top with focus on the content column",
    pageId: "charts",
    run: async (page) => {
      await page.setViewportSize({ width: 1280, height: 800 })
      const contentId = (await page.locator(`[data-e2e="ui-guide-skip"]`).getAttribute("href"))
        ?.slice(1)
      if (!contentId) throw new Error("the skip link names no content column")
      await page.locator("#demo-RankedBars").evaluate((card) => card.scrollIntoView())
      await pickSearchResult(page, "Icons", "Icons")
      await page.locator(`[data-guide-page="icons"]`).waitFor()
      await focusWithin(page, `[id="${contentId}"]`, "after the pick")
      const y = await page.evaluate(() => scrollY)
      if (y !== 0) throw new Error(`the icons page opened at scrollY ${y}, not its top`)
    },
  }
}

/**
 * Only a search pick moves focus: a route reached any other way, by a changed address or a link
 * in the side navigation, leaves focus where it was.
 */
function routeWithoutPickSpec(): Spec {
  return {
    name: "Guide search: a route reached without a pick, by its address or a navigation link, " +
      "leaves focus where it was",
    pageId: "overview",
    run: async (page) => {
      await page.setViewportSize({ width: 1280, height: 800 })
      await page.evaluate(() => {
        location.hash = "#/charts/ranked-bars"
      })
      await page.locator("#demo-RankedBars[data-deep-link]").waitFor()
      const onAddress = await focusedElement(page)
      if (!onAddress.startsWith("<body")) {
        throw new Error(`after the address changed, focus is on ${onAddress}`)
      }
      const link = page.locator(`aside a[href="#/icons"]`).first()
      await link.click()
      await page.locator(`[data-guide-page="icons"]`).waitFor()
      if (!(await link.evaluate((element) => element === document.activeElement))) {
        throw new Error(`after the link, focus is on ${await focusedElement(page)}`)
      }
    },
  }
}

/**
 * A card's Code toggle, reached with Tab, shows the components' focus ring (#1552): a solid 2 px
 * outline in the ring colour, drawn inside its edge so it stays within the card's border.
 */
function codeToggleFocusSpec(): Spec {
  const usage = `#demo-Button [data-e2e="usage"]`
  return {
    name: "Guide card: the Code toggle reached with Tab shows the ring colour inside its edge",
    pageId: "ui",
    run: async (page) => {
      const summary = page.locator(`${usage} summary`)
      // From the stop before it, so the ring is the one a keyboard sees, not a scripted focus.
      await summary.focus()
      await page.keyboard.press("Shift+Tab")
      await page.locator(":focus").and(page.locator(`:not(${usage} summary)`)).waitFor()
      await page.keyboard.press("Tab")
      await summary.and(page.locator(":focus-visible")).waitFor()
      const ring = await summary.evaluate((element) => {
        const probe = document.createElement("span")
        probe.style.color = "var(--color-ring)"
        element.append(probe)
        const expected = getComputedStyle(probe).color
        probe.remove()
        const style = getComputedStyle(element)
        return {
          expected,
          color: style.outlineColor,
          style: style.outlineStyle,
          width: style.outlineWidth,
          offset: style.outlineOffset,
        }
      })
      if (
        ring.color !== ring.expected || ring.style !== "solid" || ring.width !== "2px" ||
        ring.offset !== "-2px"
      ) {
        throw new Error(`the focused Code toggle's outline is ${JSON.stringify(ring)}`)
      }
      return `${ring.style} ${ring.width} ${ring.color}, offset ${ring.offset}; ` +
        await axeCleanIn(page, usage)
    },
  }
}

/**
 * Two cards side by side in the guide's grid are drawn at one height, so a short demo next to a
 * tall one leaves no ragged edge. It replaces the string check in `ui-guide/shell.test.tsx`, which
 * only proved the grid had no `items-start` class. It runs on the `ui` page, whose dozens of
 * half-width cards always leave some pair in one row, however its cards are added or reordered: on
 * the `charts` page one wide card between two half cards left no pair at all (#1005).
 */
function cardRowHeightsSpec(): Spec {
  return {
    name: "Guide shell: the cards of one grid row are drawn at the same height",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const boxes = await page.locator(`article[id^="demo-"]`)
        .evaluateAll((cards) =>
          cards.map((card) => {
            const { top, height } = card.getBoundingClientRect()
            return { id: card.id, top: Math.round(top), height: Math.round(height) }
          })
        )
      const rows = new Map<number, typeof boxes>()
      for (const box of boxes) rows.set(box.top, [...(rows.get(box.top) ?? []), box])
      const shared = [...rows.values()].filter((row) => row.length > 1)
      if (shared.length === 0) {
        throw new Error(`no two cards share a row at 1440 px: ${JSON.stringify(boxes)}`)
      }
      for (const row of shared) {
        if (new Set(row.map((box) => box.height)).size > 1) {
          throw new Error(`cards in one row differ in height: ${JSON.stringify(row)}`)
        }
      }
      return `${shared.length} rows of two cards, each drawn at one height`
    },
  }
}

/** Measure the scrolling box itself, since the page can fit while the summary overflows. */
function measureSummaries(root: Element) {
  const boxes = root.querySelectorAll('[data-card-part="props-summary"]')
  const wide: string[] = []
  let stacked = 0
  const md = 28 * parseFloat(getComputedStyle(document.documentElement).fontSize)
  for (const box of boxes) {
    const card = box.closest("article")!.id
    if (box.scrollWidth > box.clientWidth + 1) {
      wide.push(`${card} scrolls by ${box.scrollWidth - box.clientWidth}px`)
    }
    const table = box.querySelector("table")!.getBoundingClientRect().width
    if (table >= md) continue
    stacked++
    for (const cell of box.querySelectorAll("tbody td:last-child")) {
      const share = cell.getBoundingClientRect().width / table
      if (share < 0.9) wide.push(`${card} squeezes a sentence to ${Math.round(share * 100)}%`)
    }
    // Borrow a row to check how much space a long name leaves its type.
    const body = box.querySelector("tbody")!
    const row = body.rows[0].cloneNode(true) as HTMLTableRowElement
    row.cells[0].textContent = "onSelectionChangeWithModifiersAndAVeryLongNameIndeed"
    row.cells[1].textContent = "(event: SelectionChangeEvent<RowModel>) => void"
    body.append(row)
    const typeShare = row.cells[1].getBoundingClientRect().width / table
    const scrolls = box.scrollWidth > box.clientWidth + 1
    row.remove()
    if (typeShare < 0.4 || scrolls) {
      wide.push(`${card} gives a long name's type ${Math.round(typeShare * 100)}%`)
    }
  }
  return { count: boxes.length, stacked, wide }
}

/**
 * Every scrolling region on a guide page at 390 px — demo stages, props tables and every expanded
 * card code snippet — passes axe's `scrollable-region-focusable` rule (#1803). The desktop axe
 * scans run at 1280 px with code snippets closed, so a snippet or narrow-screen scroll box that
 * lost its Tab stop would not be caught there.
 */
function scrollableAt390Spec(pageId: GuidePageId): Spec {
  return {
    name: `axe: the ${pageId} page has no scrollable-region-focusable violation at 390 px`,
    pageId,
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await READY[pageId]?.(page)
      await page.evaluate(() => {
        for (
          const details of document.querySelectorAll<HTMLDetailsElement>(
            `[data-e2e="usage"] details`,
          )
        ) {
          details.open = true
        }
      })
      const { passes, incomplete, violations } = await new AxeBuilder({ page })
        .withRules(["scrollable-region-focusable"])
        .analyze()
      const problems: string[] = []
      for (const { id, nodes } of violations) {
        problems.push(
          `${id} fails on ${nodes.length}: ${
            nodes.map((node) => node.target.join(" ")).join(", ")
          }`,
        )
      }
      for (const { id, nodes } of incomplete) {
        for (const node of nodes) {
          const crash = [...node.any, ...node.all, ...node.none]
            .find((check) => check.id === "error-occurred")
          if (crash) {
            problems.push(
              `${id} did not run, at ${node.target.join(" ")}: ${JSON.stringify(crash.data)}`,
            )
          }
        }
      }
      const checked = passes.find(({ id }) => id === "scrollable-region-focusable")?.nodes.length ??
        0
      if (problems.length === 0 && checked === 0) {
        problems.push("axe evaluated no scrolling region at 390 px")
      }
      if (problems.length > 0) throw new Error(problems.join(" | "))
      return `scrollable-region-focusable passes on ${checked} regions`
    },
  }
}
