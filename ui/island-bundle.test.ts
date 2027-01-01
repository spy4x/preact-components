/**
 * What a browser bundle of a library component carries (#471).
 *
 * `tailwind-merge` is about 28 KB minified, and `cn` brings it into every bundle that imports it.
 * `ImageGallery`, `Lightbox` (#471), `PricingTable` (#523), `DemoVideo`, `LoopVideo`,
 * `YouTubeVideo`, `RadioChips`, `ScreenTour`, `CommandPalette`, `Combobox`, `Modal` and `Toastr`
 * (#943) compose their own classes with `join` instead, so an island that renders only them must
 * not carry it. `Button`, `Input`, `Textarea`, `Select` and `EnhancedForm` merge a caller's `class`
 * through `cn` since #861 (the owner's pick: a caller's class always wins, and islands carry
 * `tailwind-merge`), so every island that renders one of them — `Field` and `PricingTable`, through
 * `Button` or `Input` — carries it, under a ceiling of its own. `buttonClassesJoined` (#1367)
 * composes `Button`'s classes with `join`, so an island that styles a link as a button through it
 * carries neither `tailwind-merge` nor `Button`'s own code; `ImageGallery`, `ScreenTour` and
 * `Modal`'s close button use it since #1477, so they, `Lightbox` (through `Modal`) and the modal
 * over a combobox carry neither. `Kbd`, `Card` and `TagInput` join their classes too (#1715), so
 * they carry no `tailwind-merge`. `CopyButton` renders `Button`'s markup with its classes joined
 * (#1490), so an island that renders only it carries none either. `CopyBlock` keeps `cn` for its
 * own classes, so its island carries `tailwind-merge`, under a ceiling of its own. Each fixture
 * under `testdata/` is such an island, and is bundled here the way an app's build bundles one:
 * `deno bundle --platform browser --minify`.
 *
 * `tailwind-merge`'s minified code keeps its class-group names as strings, so its presence is read
 * from one of them. The control fixture calls `cn` and must contain that string: if a
 * `tailwind-merge` upgrade ever drops it, the control fails instead of every other case passing for
 * the wrong reason.
 *
 * `Prose` writes its copy button's icons as a string without `preact-render-to-string` (#1174), so
 * an SPA that renders it does not ship a server renderer. The renderer is read from the start of
 * an error message it carries, with a control fixture that renders to a string.
 *
 * Every ceiling here is a tripwire, not a budget (#1340): it sits a few hundred bytes to about
 * 3.5 KB over the size measured when it was last set, the shared {@link ISLAND_CEILING_BYTES} over
 * the largest island under it. That headroom is only for the drift a dependency or `deno bundle`
 * update brings, so growth past it fails the test. Raising a ceiling needs a comment line beside it
 * naming what grew, the island's measured size and the issue or PR.
 *
 * Runs on its own in the root `test` task, with `--allow-run=deno`: no other test gets that grant.
 */

import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { fromFileUrl } from "@std/path"

/** A string `tailwind-merge`'s minified code carries: one of its Tailwind class-group names. */
const TAILWIND_MERGE_MARKER = "oldstyle-nums"

/**
 * A string only `Button`'s hotkey code carries: the selector `ui/hotkeys.ts` finds a hotkey scope
 * by. Not `aria-keyshortcuts`, which `Toastr` writes for its own Alt+T (#2030).
 */
const BUTTON_HOTKEY_MARKER = "[data-hotkey-scope]"

/** A string only `preact-render-to-string` carries: part of its error for a bad tag name. */
const RENDER_TO_STRING_MARKER = " is not a valid HTML tag name in "

/**
 * A ceiling on each island that does not merge, well under the ~28 KB `tailwind-merge` alone would
 * add on top of it. `Button`'s `hotkey` prop (#610) put Preact's hooks, the hotkey parser and the
 * key faces of `Kbd` into every island that renders a `Button`, about 9.8 KB minified (3.8 KB
 * gzipped): the `Button` island went from 13.7 KB to 23.5 KB, and the others that render one to
 * about 29.5 KB.
 */
const ISLAND_CEILING_BYTES = 31_000

/** Islands without `tailwind-merge` allowed more than {@link ISLAND_CEILING_BYTES}, with reasons. */
const ISLAND_CEILINGS: Readonly<Record<string, number>> = {
  // A palette and a toaster, the forgiving matcher and the hotkeys included: 50.8 KB (#943, #524).
  // Command rows (icon, state badge, keys, disabled and kept-open commands): 52.6 KB (#878).
  // The alternative pick, PageUp/PageDown, submenus, the text mode and ">": 55.8 KB (#1234).
  // Recent picks, the best match, the result count and the key hints: 58.1 KB (#1235).
  // The icon trigger's tooltip, `Tooltip`'s behaviour without tailwind-merge, and the link the
  // trigger is until hydration: 61.6 KB (#940).
  // Early answers through `show`, the highlight they keep, and a failure beside the field: 62.1 KB
  // (#1298).
  // The trigger drawn by a component of its own, which `SiteSearch` draws before its palette
  // loads: 63.1 KB (#1403).
  // `Toastr` pausing on hover and on focus as two separate holds: 64.1 KB (#1875).
  // `matchEntry` from `@spy4x/platform` 1.146 returning label runs and a corrected query: 65.9 KB
  // (#1970).
  // Each row's matched runs drawn as marks, and a line naming a corrected query: 66.6 KB (#1237).
  // A text mode's notice drawn under the field and said again on each empty Enter: 68.2 KB (#2091).
  // `PaletteTrigger`'s optional `busyIcon` prop for `SiteSearch` takes the bundle from 69.0 KB to
  // 69.1 KB (#2422).
  // Scroll-lock quirks-mode clamping and `body.scrollTo` (#2549) plus `Translator.has` in i18n
  // (#2551) bring the bundle from 69,843 B to 70,047 B (#2554).
  // `TooltipCore`, which the icon trigger uses, now also places `Button`'s key hint: 70,778 B on
  // main to 71,496 B with this merged (#2704).
  // One report per completed search, `onSearched`: 71,741 B on main to 72,180 B (#2755).
  "island-command-palette.tsx": 73_000,
  // `Button`'s hotkey hint moved into `TooltipCore`, which brings signals and the hint bubble:
  // 29.6 KB to 40.3 KB (#2704).
  "island-copy-button.tsx": 42_000,
  // `Modal`, `JoinedButton` (with hotkeys and `TooltipCore`), and signals, without
  // `tailwind-merge`: 51,846 B (#2133).
  "island-confirm-dialog.tsx": 54_000,
  // Theme store, `JoinedButton` (with hotkeys and `TooltipCore`), and signals, without
  // `tailwind-merge`: 44,279 B (#2133).
  "island-theme-toggle.tsx": 46_500,
  // Icon registry, `searchEntries`, signals, and `buttonClassesJoined`, without `Button` or
  // `tailwind-merge`: 50,563 B (#2133).
  "island-icon-picker.tsx": 53_000,
  // An article figure: `Explorable`, a `Slider`, stacked `Bars` and a `DotPlot`: 36.0 KB (#958, #524).
  // Eight series colours instead of five, in the chart's palette class: 36.2 KB (#957).
  "island-explorable-bars.tsx": 37_000,
  // Below the default: a docs page's only island, Preact and the clipboard helper alone. 14.1 KB.
  "island-prose-code-copy.tsx": 16_000,
  // Below the default: a server-rendered blog index's tiny island, Preact hooks alone.
  "island-link-chips-scroll.tsx": 16_000,
  // Below the default: Preact hooks and two listeners, 13,458 bytes. Importing `MENU_GROUP` from
  // `dropdown.tsx` instead of `menu-group.ts` makes it 23,022 (#2806).
  "island-menu-escape.tsx": 16_000,
  // Lightbox reaches 32,731 bytes with full-size controls, icons and focus handling (#1674).
  "island-lightbox.tsx": 33_500,
  // ImageGallery includes the same Lightbox controls and reaches 39,497 bytes (#1674).
  "island-image-gallery.tsx": 40_000,
  // ScreenTour includes the same Lightbox controls and reaches 42,512 bytes (#1674).
  "island-screen-tour.tsx": 43_000,
  // Chips, a listbox of suggestions and the combobox behaviour they share, after `join`: 36.1 KB.
  // `matchEntry` from `@spy4x/platform` 1.140 returning label runs and a corrected query: 37.6 KB
  // (#1970, #1237).
  // Upward-flip placement via `dropdownOpensUp` brings the bundle from 38,963 B to 39,588 B,
  // still without `tailwind-merge` (#1709, #2475).
  "island-tag-input.tsx": 40_500,
  // A modal around a combobox, after the modal's close button stopped rendering `Button`: 44.0 KB
  // (#1477).
  // `matchEntry` from `@spy4x/platform` 1.146 returning label runs and a corrected query: 46.6 KB
  // (#1970).
  // Focusing the modal's first field on open brings the bundle to 47.4 KB (#1815).
  // Wrapping Tab inside an open modal with edge guards (including media, contentEditable,
  // scrolling areas, and radio groups) brings the bundle to 50,159 bytes (#1996).
  // Upward-flip placement in Combobox (#1709, #2475) and main's Modal/Combobox updates bring the
  // bundle to 51,180 B, still without `tailwind-merge`.
  // Listening for Escape on document with a modal stack and syncing tabindex/region attributes on
  // an overflowing body with ResizeObserver + MutationObserver brings the bundle to 52,710 bytes
  // (#2530).
  // Subtracting `scroll-padding-bottom` via `viewportBottom` in `dropdownOpensUp` callers (#2560)
  // brings the bundle to 54,044 bytes (still without `tailwind-merge`).
  "island-modal-combobox.tsx": 55_000,
  // A dashboard: a `KpiGrid` of two `Kpi` cards, a `LineChart` and a `DonutChart`, their
  // tooltips and i18n labels included: 41.4 KB (#983).
  // Strict CSP (`#2466`) brought it to 42,939 bytes; isolating `LineChart`'s hover layer
  // (`#2523` / `#2531`) brings it to 43,780 bytes.
  "island-dashboard-charts.tsx": 45_000,
}

/**
 * Islands whose own buttons once reached `cn` through `Button` (#1477), each of them a component
 * an app renders on a light page: none may carry `Button`'s code again, which brings
 * `tailwind-merge` along with it.
 */
const JOINED_BUTTON_ISLANDS = [
  // 26.6 KB.
  "island-image-gallery.tsx",
  // 20.3 KB, the modal's helpers included.
  "island-lightbox.tsx",
  "island-screen-tour.tsx",
  // 20.0 KB, its close button shown.
  "island-modal.tsx",
  "island-modal-combobox.tsx",
  // #2133: neither reaches `button.tsx` or `cn`.
  "island-icon-picker.tsx",
  "island-order-bar.tsx",
]

/**
 * Islands that carry `tailwind-merge` since #861. The original ceilings were about 3 KB above
 * each island's size after `tailwind-merge` added ~27.5 KB. Measured when #861
 * merged: `Button` 53.5 KB, `Field` 41.6 KB, `EnhancedForm` 44.8 KB and `PricingTable` 64.8 KB.
 * `PricingTable` has grown since with the `@spy4x/*` libraries it bundles: 66.7 KB on their
 * 1.127.0 and 67.2 KB on 1.139.0, and 67.5 KB in December 2026. It renders an `EnhancedForm`, so
 * #1542's focus move to the shown slot takes it to 68.1 KB, past the old 68 KB ceiling.
 */
const MERGING_ISLAND_CEILINGS: Readonly<Record<string, number>> = {
  // `Button`'s hotkey hint bundles `Kbd`'s key names: 55.9 KB, and 56.0 KB once `Kbd` named the
  // page and menu keys (#2121).
  // The hint moved into `TooltipCore`, which brings signals and the hint bubble: 66.6 KB (#2704).
  "island-button.tsx": 68_000,
  "island-field.tsx": 45_000,
  // `EnhancedForm` now uses `useSignal` for its own status. With signals, the bundle is about 54 KB.
  "island-enhanced-form.tsx": 55_000,
  // The standalone table with signals for the billing choice and form state measures 77.0 KB.
  // `Button`'s tooltip hint adds `TooltipCore` and the hint bubble: 79.9 KB (#2704).
  // `EnhancedForm` restoring focus on Back brings main to 80,981 bytes (#2665). The tab shortcut
  // tooltip makes it 81,036 (#2777), the dark tooltip edge alone 81,051 (#2782), and both together
  // 81,106.
  "island-pricing-table.tsx": 83_000,
  // 67.4 KB; 67.6 KB once `CopyButton` joined its classes (#1490). `CopyBlock` merges its own
  // classes through `cn`, so it carries `tailwind-merge` whatever `CopyButton` does.
  // `Button`'s tooltip hint adds `TooltipCore` and the hint bubble: 70.2 KB (#2704).
  "island-copy-block.tsx": 72_000,
}

/**
 * A string arktype's minified code carries: the property its nodes and errors are tagged with.
 * arktype is about 150 KB minified, so a component that checks a colour or an amount imports the
 * `color-core` or `money-core` subpath, never the arktype modules beside them (#1198).
 */
const ARKTYPE_MARKER = "arkKind"

/**
 * Islands that must carry no arktype, each with a ceiling about 3 KB over its size when #1198
 * moved them to `color-core`: `ColorField` 58.3 KB (212 KB with arktype) and `ToggleChips` 44.9
 * KB (199 KB). Both carry `tailwind-merge`.
 */
const ARKTYPE_FREE_ISLAND_CEILINGS: Readonly<Record<string, number>> = {
  // 61.0 KB once `Field` passed its label target to the control through context (#2034).
  "island-color-field.tsx": 62_000,
  "island-toggle-chips.tsx": 48_000,
}

const REPOSITORY_ROOT = fromFileUrl(new URL("../", import.meta.url))

/**
 * Bundle one fixture for the browser, minified, and return the JavaScript.
 *
 * @param fixture A file name under `ui/testdata/`.
 * @returns The bundle's text.
 * @throws When `deno bundle` fails, with its error output.
 */
async function bundle(fixture: string): Promise<string> {
  const { success, stdout, stderr } = await new Deno.Command("deno", {
    args: ["bundle", "--platform", "browser", "--minify", `ui/testdata/${fixture}`],
    cwd: REPOSITORY_ROOT,
    stdout: "piped",
    stderr: "piped",
  }).output()
  if (!success) {
    throw new Error(`deno bundle ${fixture} failed:\n${new TextDecoder().decode(stderr)}`)
  }
  return new TextDecoder().decode(stdout)
}

describe("a browser bundle of a library component", () => {
  it("carries tailwind-merge when it calls cn, so the marker is real", async () => {
    expect(await bundle("island-cn.tsx")).toContain(TAILWIND_MERGE_MARKER)
  })

  for (const [fixture, ceiling] of Object.entries(MERGING_ISLAND_CEILINGS)) {
    it(`carries tailwind-merge, and stays under its ceiling, for ${fixture}`, async () => {
      const code = await bundle(fixture)
      expect(code).toContain(TAILWIND_MERGE_MARKER)
      expect(new TextEncoder().encode(code).length).toBeLessThan(ceiling)
    })
  }

  for (
    const fixture of [
      "island-demo-video.tsx",
      "island-loop-video.tsx",
      "island-youtube-video.tsx",
      "island-radio-chips.tsx",
      "island-command-palette.tsx",
      "island-toastr.tsx",
      "island-explorable-bars.tsx",
      "island-prose-code-copy.tsx",
      "island-link-chips-scroll.tsx",
      "island-menu-escape.tsx",
      "island-kbd.tsx",
      "island-card.tsx",
      "island-tag-input.tsx",
      // A copy button with a hotkey, after it stopped rendering `Button`: 29.6 KB (#1490).
      "island-copy-button.tsx",
      // Join-only `Button` users (#2133).
      "island-confirm-dialog.tsx",
      "island-theme-toggle.tsx",
      // An article with copy buttons, its icons written without a server renderer: 17.2 KB (#1174).
      "island-prose.tsx",
      // A link styled as a button: 12.1 KB, Preact and the class tables alone (#1367).
      "island-button-classes-joined.tsx",
      ...JOINED_BUTTON_ISLANDS,
      // `cn`'s module imported but `cn` never called: its merge function is built on first call, so
      // the bundler drops it (#1471 built it at load time, which kept it in every importer).
      "island-cn-unused.tsx",
      "island-dashboard-charts.tsx",
      // Helpers from modules whose components call `cn`, with no component rendered: none of those
      // modules may call `cn` while it loads (#2132).
      "island-helpers.ts",
    ]
  ) {
    it(`carries no tailwind-merge, and stays under the ceiling, for ${fixture}`, async () => {
      const code = await bundle(fixture)
      expect(code).not.toContain(TAILWIND_MERGE_MARKER)
      expect(new TextEncoder().encode(code).length).toBeLessThan(
        ISLAND_CEILINGS[fixture] ?? ISLAND_CEILING_BYTES,
      )
    })
  }

  it("carries arktype when it imports an arktype module, so the marker is real", async () => {
    expect(await bundle("island-arktype.ts")).toContain(ARKTYPE_MARKER)
  })

  for (const [fixture, ceiling] of Object.entries(ARKTYPE_FREE_ISLAND_CEILINGS)) {
    it(`carries no arktype, and stays under its ceiling, for ${fixture}`, async () => {
      const code = await bundle(fixture)
      expect(code).not.toContain(ARKTYPE_MARKER)
      expect(new TextEncoder().encode(code).length).toBeLessThan(ceiling)
    })
  }

  it("carries Button's hotkey code when it renders Button, so the marker is real", async () => {
    expect(await bundle("island-button.tsx")).toContain(BUTTON_HOTKEY_MARKER)
  })

  it("carries none of Button's hotkey code for an island that renders only Toastr", async () => {
    // `Button`'s hotkeys are what find a hotkey scope; the selector in this bundle means `Toastr`
    // imported something that imports `Button`, which once cost 19 KB minified for one class-name
    // constant (#671).
    expect(await bundle("island-toastr.tsx")).not.toContain(BUTTON_HOTKEY_MARKER)
  })

  it("carries none of Button's code for the island that wires Prose's copy buttons", async () => {
    // The island copies through the shared clipboard helper, not through `CopyButton`, whose
    // module renders `Button`'s markup and hotkeys: a docs page that ships only this island stays
    // small.
    expect(await bundle("island-prose-code-copy.tsx")).not.toContain(BUTTON_HOTKEY_MARKER)
  })

  it("carries preact-render-to-string when it renders to a string, so the marker is real", async () => {
    expect(await bundle("island-render-to-string.tsx")).toContain(RENDER_TO_STRING_MARKER)
  })

  it("carries no preact-render-to-string for an island that renders Prose with copy buttons", async () => {
    // `Prose` writes its three copy glyphs through `element-markup.ts`; importing the renderer for
    // them shipped the whole server renderer to every SPA that renders an article (#1174).
    expect(await bundle("island-prose.tsx")).not.toContain(RENDER_TO_STRING_MARKER)
  })

  it("carries none of Button's code for an island that styles a link with buttonClassesJoined", async () => {
    // `button-classes.ts` holds the class tables alone; reaching `button.tsx` would bring its
    // hotkeys and, through `cn`, `tailwind-merge` (#1367).
    expect(await bundle("island-button-classes-joined.tsx")).not.toContain(BUTTON_HOTKEY_MARKER)
  })

  for (const fixture of JOINED_BUTTON_ISLANDS) {
    it(`carries none of Button's code for ${fixture}, whose buttons join their classes`, async () => {
      // The component styles its own buttons through `buttonClassesJoined` (#1477); importing
      // `button.tsx` again would bring its hotkeys and, through `cn`, `tailwind-merge`.
      expect(await bundle(fixture)).not.toContain(BUTTON_HOTKEY_MARKER)
    })
  }

  it("carries none of the theme's class data for an app that reads one stylesheet's text", async () => {
    // `classes/ui.ts` names each module by its path. It is about 170 KB minified with the other
    // packages' data, and `component-classes.ts` marks what it joins as pure so that it drops.
    const code = await bundle("theme-ink.ts")
    expect(code).toContain(`data-theme="ink"`)
    expect(code).not.toContain("ui/button.tsx")
  })
})
