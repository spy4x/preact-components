# @spy4x/preact-theme

The design-system CSS every component in this repo styles against: design tokens,
a Tailwind 4 preset, and the class names components render.

Tailwind 4, CSS-first — no `tailwind.config.ts` is shipped or required.

## Install

`tokens.css` and `preset.css` ship inside the published package as plain files, not as
`deno.json` `exports` entries — JSR refuses a CSS file as an export ("Expected a JavaScript or
TypeScript module, but identified a Css module"), so `@spy4x/preact-theme/tokens.css` is not
an importable specifier, from JSR or from the npm package JSR publishes alongside it. A `file:`
path does not exist either once the package comes from the registry: a module JSR serves resolves
its own `import.meta.url` to the registry's `https:` address, not to a location on disk, so there
is nothing on the installing machine to point a bundler's `@import` at.

What the package exports instead is each file's **text**, as `TOKENS_CSS` and `PRESET_CSS` string
constants — the two required files; `INK_CSS`, a third and optional one, is "Theming" → "Ink"
below. A build script — Deno or Node, the entry point every bundler already calls —
hands that text to Tailwind's own compiler through `loadStylesheet`, the same hook
[this repository's own `pages/build.ts`](../pages/build.ts) uses to resolve `@import "tailwindcss"`
itself:

```ts
// build.ts
import { PRESET_CSS, TOKENS_CSS } from "@spy4x/preact-theme"
import { fileURLToPath } from "node:url"
import { compile } from "tailwindcss"

// The two ids below name no real file — they are matched here and answered from the text this
// package exports. Anything else (`tailwindcss` itself) is a real npm package, resolved through
// the workspace/import map the way `pages/build.ts` resolves it.
const THEME_STYLESHEETS: Record<string, string> = {
  "@spy4x/preact-theme/tokens.css": TOKENS_CSS,
  "@spy4x/preact-theme/preset.css": PRESET_CSS,
}

const entry = `
  @import "tailwindcss";
  @import "@spy4x/preact-theme/tokens.css";
  @import "@spy4x/preact-theme/preset.css";
`

const compiler = await compile(entry, {
  async loadStylesheet(id, base) {
    const theme = THEME_STYLESHEETS[id]
    if (theme !== undefined) return { path: id, base: id, content: theme }

    const resolved = new URL(import.meta.resolve(id))
    const url = resolved.pathname.endsWith(".css")
      ? resolved
      : new URL(import.meta.resolve(`${id}/index.css`))
    return {
      path: fileURLToPath(url),
      base: fileURLToPath(url),
      content: await Deno.readTextFile(url),
    }
  },
})
```

This is the whole recipe — no `node_modules`, no network access and no read permission beyond
what resolving `tailwindcss` itself already needs. It has been run against this package served
from a local JSR-compatible registry, under its earlier name `@preact-components/theme` (the
package is now `jsr:@spy4x/preact-theme`): the compiled output contained both `.btn` and
`--color-primary`. That was a one-off run by hand; no check repeats it.
`compiler.build([...candidates])` (Tailwind's own scanner output, as `pages/build.ts` drives it) is
the compiled stylesheet with the design system in it.

An app that keeps its own vendored copy of `tokens.css`/`preset.css` — not installed, checked into
its own tree — can still `@import` those files by a relative path instead; that is plain
filesystem resolution and never goes through this package's `exports` at all. The exact line is
further down, past the cascade-layer notes below.

Then tell Tailwind which classes the library's components render, so it emits them. The package
exports them as `COMPONENT_CLASSES`, one string of class names separated by spaces, and the app adds
one line to the entry above:

```ts
import { COMPONENT_CLASSES } from "@spy4x/preact-theme"

const entry = `
  @import "tailwindcss";
  @import "@spy4x/preact-theme/tokens.css";
  @import "@spy4x/preact-theme/preset.css";
  @source inline("${COMPONENT_CLASSES}");
`
```

`@source inline` (Tailwind 4.1 and later) takes class names instead of files, so the app's build
never scans the library. The app's own files are still scanned as usual.

An app that builds with Vite and `@tailwindcss/vite` has no entry string in TypeScript. It imports
the plugins from `@spy4x/preact-theme/vite` instead:

```ts
// vite.config.ts
import deno from "@deno/vite-plugin"
import preact from "@preact/preset-vite"
import tailwindcss from "@tailwindcss/vite"
import {
  denoModuleIds,
  npmSpecifiers,
  preactThemeCss,
  requireComponentCss,
} from "@spy4x/preact-theme/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [
    denoModuleIds(),
    npmSpecifiers(),
    deno(),
    preact(),
    preactThemeCss(),
    tailwindcss(),
    requireComponentCss(),
  ],
})
```

and its `src/app.css` keeps the `@import` lines of the recipe above:

```css
@import "tailwindcss";
@import "@spy4x/preact-theme/tokens.css";
@import "@spy4x/preact-theme/preset.css";
```

- `preactThemeCss()` replaces the theme's `@import` lines in `src/app.css` with the text this
  package exports, and appends the `@source inline` line with `COMPONENT_CLASSES`. The `tokens.css`
  and `preset.css` lines are required and `ink.css` is optional. Another stylesheet is named with
  `preactThemeCss({ stylesheet: "/styles/main.css" })`. List it before `tailwindcss()`. With
  `imports` it adds only the classes of the components the app uses: see
  [Only the classes an app uses](#only-the-classes-an-app-uses).
- `requireComponentCss()` fails `vite build` when the built CSS lacks `.lg\:w-64` or
  `.focus\:not-sr-only`, two selectors only the library's components render. Tailwind exits 0
  when the class names never reached it, so without this check an app ships unstyled. `selectors`
  replaces the two defaults; never pass a plain class such as `.sr-only` there, because Tailwind
  scans `vite.config.ts` itself and emits it, so the guard could never fail.
- `npmSpecifiers()` resolves the `npm:` specifiers inside the library's modules, such as
  `npm:@preact/signals@^2.5.1`, to the app's own copy of that package. `@deno/vite-plugin` 1.0.6
  cuts a scoped name at its first `@` and drops a subpath, so without it the build fails
  (denoland/deno-vite-plugin#74); it goes away once that is fixed. It throws
  `NpmVersionMismatchError` when the app's copy is not the version the library asks for: a
  specifier with one exact version (`@2.5.1`) needs that version, and one with a range (`@^2.5.1`)
  needs a version inside it, and the error names the range. It reads the
  resolved package's `package.json` through `fs`, a `FileSystemPort` from
  `@spy4x/platform/server/ports`; without one it uses `runtimeFileSystem`, which reads the disk on
  Deno, Node and Bun. A test passes `memoryFileSystem()` from `@spy4x/platform/server/testing`.
  The old `readTextFile` option is deprecated; given, it wins over `fs`. List it before `deno()`.
- `denoModuleIds()` gives each module `@deno/vite-plugin` loads one id: its resolved URL, such
  as `https://jsr.io/@spy4x/preact-ui/19.0.0/format.tsx`. `@deno/vite-plugin` 2.0.4 names a module
  after the specifier that reached it, so one module imported as `jsr:@spy4x/preact-ui@^20.0.0/format`
  by the app and as `jsr:/@spy4x/preact-ui@20.0.0/format` or by its URL inside the library ran once
  per name. A context then split in two: the app's provider filled one copy and a screen read the
  other. List it first, before `npmSpecifiers()` and `deno()`, so it sees every id the Deno plugin
  gives; it needs no options.
- `serviceWorker({ entry, build, plugins, fs })` builds a service worker after the
  app build, because a browser cannot load a worker that imports a `jsr:` or `npm:` specifier. It
  writes `sw.js` (`fileName` changes it) into the output folder as one classic script, with
  `__BUILD_ID__` (`buildIdName` renames it) defined as a hash of every other built file. Name the
  worker's cache after it and a deploy changes both the worker's bytes, so browsers see an update,
  and the cache name, so the old cache is dropped. Pass Vite's `build` and `[deno()]` as
  `plugins`. It lists and reads the output folder through `fs` (`readDir` and `readBytes`),
  `runtimeFileSystem` when none is given; an `fs` without `readBytes` throws at once, and a file
  gone before it is read fails the build. The old `readDir` and `readFile` options are deprecated;
  given, each wins over `fs`. `buildIdOf(files)` is the hash, exported for a test.
  It runs in a `writeBundle` hook with `order: "post"`, after every plain `writeBundle`, so the
  manifest `webManifest` writes is in the hash whatever the plugin order. A plugin whose own
  `writeBundle` is `order: "post"` must run before it: list it before this one, without
  `enforce: "post"`, because Vite moves such a plugin after this one wherever it is listed. A plugin
  that runs later writes after the hash, and a change in its files alone does not change the build
  id. A failed app build, the CSS
  guard's included, builds no worker, so its own error is the one Vite reports. The dev server
  (`vite dev`) serves the same worker from memory at `/sw.js` (under Vite's `base`) with
  `Cache-Control: no-cache` and `__BUILD_ID__` set to `"dev"`, so push and end-to-end tests work
  there too. It rebuilds the worker on every request, which browsers make rarely, so an edit shows
  on the next fetch, and a broken worker answers 500 with the build error. `dev: false` turns this
  off. In an app with a client and a server build (Fresh), run it on the client build only:
  `{ ...serviceWorker(options), applyToEnvironment: (env) => env.name === "client" }`.
- `webManifest({ manifest, fs })` writes `manifest.webmanifest` (`fileName` changes
  it) into the output folder after the build, and serves the same file from the dev server. The
  manifest is a typed object: `name` and `icons` are yours, and what an installable app needs
  defaults: `display: "standalone"`, `start_url`, `scope` and `id` at Vite's `base`, `short_name`
  from `name`, and a white `background_color`. The other optional fields (`description`,
  `theme_color`, `lang`, `orientation`) are left out of the file when unset. `icons` must hold a
  192x192 icon, a 512x512 one and one with `purpose: "maskable"`, or the config fails to resolve,
  naming each one missing: without them a browser does not offer to install the app, or Android crops the icon.
  It writes through `fs` (`writeText`), `runtimeFileSystem` when none is given; the old
  `writeTextFile` option is deprecated and, given, wins over `fs`. Link the file from the page's
  `<head>`:
  `<link rel="manifest" href="/manifest.webmanifest">`, or `href="./manifest.webmanifest"` with a
  relative `base: "./"`, which the dev server answers at its root. `buildWebManifest(input, base)`
  is the same object with its defaults filled in, for a test or a server that writes the file
  itself. In an app with a client and a server build, run it on the client build only, as above.

The plugins are typed structurally, so this package does not depend on `vite`; an object they
return is accepted by Vite's `plugins` array as it is, with no cast.

#### Only the classes an app uses

By default the stylesheet carries every component's classes. `imports` cuts it down to the
components the app uses. List every `@spy4x/preact-*` specifier the app imports, on the server and in
the browser:

```ts
preactThemeCss({
  imports: ["@spy4x/preact-icons", "@spy4x/preact-ui/button", "@spy4x/preact-system/auth-form"],
})
```

- Each specifier brings the classes of its module and of every library module that one imports, in any
  package. A package root such as `@spy4x/preact-ui` brings everything its root export reaches,
  which leaves out the language files, so import subpaths.
- List each `@spy4x/preact-ui` language file the app loads, such as `@spy4x/preact-ui/i18n/de`: its
  text holds words that are also class names, so the check names it when it is missing.
- A specifier no `@spy4x/preact-*` package publishes throws, and the error names it.
- `vite build` fails when a client or server bundle contains a library module with classes that no
  entry reaches or a module missing from the theme's data. The error names the module. Keep package
  versions together because the check cannot detect changed classes at the same path. It recognises
  `jsr.io` URLs and linked packages by their `deno.json` names, even when the theme comes from JSR.
  The check skips the theme itself and JSR's npm copies (`@jsr/spy4x__preact-*`). The dev server
  does not check.
- `requireComponentCss()` looks for two classes of `Shell` by default. An app that does not list
  `@spy4x/preact-system/shell` passes it `selectors` of a component it does use.

Scanning the installed library does not work for a Deno app. JSR packages are not in
`node_modules`: Deno keeps them in its own cache under hashed file names. Pointing `@source` at
those cached files works on a glibc system but emits nothing inside the `denoland/deno:alpine-*`
images: there, Deno is a glibc program, while Tailwind's scanner loads the build it made for musl,
because it reads `/usr/bin/ldd` to decide. That build scans none of the named files, and the CSS
ships without the components' classes while the build still exits 0.

`COMPONENT_CLASSES` is generated from every published package's sources and lists only names that
compile to CSS against `tailwindcss` and this preset. Each package's list is its own file,
`theme/classes/<package>.ts`, which holds each module's classes and the library modules it imports,
and `component-classes.ts` joins them; `component-classes.test.ts` fails when one falls out of date and names the package. It carries every package's classes, used or not, so an app that renders only
some of the components still gets CSS for all of them unless it names its `imports`.

`@tailwindcss/forms` is optional: the preset's own form rules render without it,
so nothing in this package loads it, imports it or pins it. An app that wants
its glyphs adds the plugin itself (`npm:@tailwindcss/forms`, pinned to whatever
version that app chooses) and loads it with `@plugin`, not `@import` — it is a
JavaScript plugin, `main: src/index.js`, no style entry — **last**, after
`preset.css`. Both then end up in the same `@layer base`, so there is one
cascade layer and **source order decides inside it**: forms' own selectors —
`[type="text"]`, `select`, `textarea`, at (0,1,0) — are imported later and
therefore beat any of the preset's form rules that are wrapped in `:where()`,
whose gate contributes no specificity at all. Do not move forms above the preset.
That reasoning comes from the layer layout of the compiled sheet rather than from
a measured build: forms is not loaded by this repo's demo, so nothing here
exercises it end to end.

For dark mode, put `dark` on `<html>`. The preset defines the `dark` variant as
`&:where(.dark, .dark *)`, plus a `ThemePreview` frame's arms (see "Theme preview"), so no
`@custom-variant` is needed in the app.

### Dark mode without JavaScript

Only a script adds `.dark`, so a visitor whose browser runs none gets the light palette even on a
dark system. A page built to work without JavaScript renders `data-theme-auto` on `<html>`
(`THEME_AUTO_ATTRIBUTE` from `@spy4x/preact-signals/theme`). While the marker is there and the
system asks for dark, three things apply exactly as under `.dark`: the `dark` variant (the preset
defines it for both, the marker inside `@media (prefers-color-scheme: dark)`, and writes its own
dark rules with it: the focus ring of `.btn` and the `theme-base` chrome), `tokens.css`'s dark
tokens, and ink's, with `data-theme="ink"` beside the marker. `tokens.css`'s copy also sets
`color-scheme: dark`, which the script sets otherwise, so native controls draw dark too.

```html
<html lang="en" data-theme-auto>
```

`themeBootstrapScript` removes the marker as its first statement, and `createThemeStore`'s default
`apply` on every apply (a custom `apply` must remove it itself), so once a script runs the stored or chosen theme decides alone: a
visitor who chose light keeps light on a dark system. A page that does not render the marker sees
no change.

The copies are generated: `auto-dark.ts` writes the `auto-dark` regions of `tokens.css` and
`ink.css` from their `.dark` blocks (`deno task --cwd theme generate`), and `auto-dark.test.ts`
fails when they drift. An app that sets its own values on `.dark` sets them for the marker too, or
the page without scripts shows the library's dark values instead of the app's:

```css
.dark {
  --color-surface: oklch(0.25 0.02 40);
}
@media (prefers-color-scheme: dark) {
  [data-theme-auto] {
    --color-surface: oklch(0.25 0.02 40);
  }
}
```

Also put `theme-base` on `<body>`, and note that this is the only thing that
decides whether the preset's host-level rules apply at all: they do nothing until
`.theme-base` is present. With it, adding `.dark` paints form controls, the
OS-rendered `option` list and the table shell; without it, the preset leaves that
markup exactly as the app left it, no matter where `.dark` sits. That is the
guarantee this gate buys — scope, not appearance — and it is why the example above
is written the way it is. The two are wrapped differently, deliberately: the dark
chrome is `:where(.theme-base) { @variant dark { & select … } }`, while the document
rules are a plain `.theme-base { … }` — that block sets the light palette too, so it
cannot be scoped to `.dark`.

Which element carries which class is **not** interchangeable. The dark chrome
needs `.dark` (or the auto-dark marker) on the `theme-base` element or an
**ancestor** of it — `<html>` — and `.theme-base` on `<body>`. Put them the other
way round, `theme-base` above `.dark`, and the selector has nothing to match.

Vendored into the app's own tree rather than installed — a copy of `tokens.css`/`preset.css`
checked into the app's own repository — a bundler reaches them by an ordinary relative `@import`,
which is plain filesystem resolution and never goes through this package's `exports`:

```css
@import "../libs/preact-components/theme/tokens.css";
@import "../libs/preact-components/theme/preset.css";
```

`deno install --node-modules-dir` does **not** give a Deno app this same shortcut: it materialises
`node_modules` for this package's npm dependencies, not for `@spy4x/preact-theme` itself, so
there is no `node_modules/@spy4x/preact-theme/tokens.css` to import that way. Use the recipe
under "Install" instead.

## What it ships

| File                | Contents                                                                   |
| ------------------- | -------------------------------------------------------------------------- |
| `tokens.css`        | every design token as a custom property: light in `:root`, dark in `.dark` |
| `preset.css`        | base type, colour atoms, buttons, forms, surfaces, data display, map atoms |
| `ink.css`           | additional, opt-in dark palette: `.dark[data-theme="ink"]`                 |
| `theme-preview.css` | opt-in: both palettes declared on a `ThemePreview` frame alone             |

### Classes

A class named after a plain word carries the `pc-` prefix: `pc-input`, `pc-card`, `pc-link`,
`pc-h2` and the rest below. Tailwind builds a utility for every class name it finds in an app's
source, prose and comments included, so an unprefixed `card` or `link` was emitted, and painted
whatever carried it, as soon as the word appeared anywhere in the app.

**Moving to 2.0.0.** Until 2.0.0 these classes had no prefix. Rename each class where you use it;
nothing else about them changed.

| Before 2.0.0                                               | From 2.0.0                 |
| ---------------------------------------------------------- | -------------------------- |
| `h1` `h2` `h3` `h4` `h5`                                   | `pc-h1` … `pc-h5`          |
| `link`                                                     | `pc-link`                  |
| `input` `select` `textarea` `label` `checkbox` `radio`     | `pc-input` … `pc-radio`    |
| `card` `card-header` `card-body` `card-footer` `scrollbar` | `pc-card` … `pc-scrollbar` |
| `num` `kpi` `kpi-label` `kpi-value` `bar`                  | `pc-num` … `pc-bar`        |

`pc-select` still draws what `pc-input` draws, through `@apply`, without putting the `pc-input` rule
in the stylesheet. The `btn*`, colour, `list-ul`, `page-layout`, `theme-base`, `pb-safe*` and map
classes keep their names: no app writes them as ordinary words.

- **Colour atoms** — `text-primary`, `bg-primary`, `bg-primary-muted` (the accent as a fill,
  which stays visible in dark where `bg-primary` is near-black chrome), `border-primary`,
  `rounded-primary`, `text-muted`, `bg-canvas`, `bg-surface`, `border-subtle`,
  `border-strong` (the edge of a field, a radio and a checkbox, at 3:1 on the page and a card),
  `border-control` (a lighter hairline for chrome that is not a control: a table, a code block),
  `decoration-strong` (resting link underlines, at 3:1 on the page and a card),
  `decoration-control` (muted strike-throughs),
  `border-frame` (`WindowFrame`'s edge: `--color-border-frame`, none in light
  and the subtle border in dark, or the subtle border in every theme for an app that never sets
  the token), `bg-danger`, `bg-warning`, `bg-success` and the `text-*` status tones.
- **Type** — `pc-h1`–`pc-h5`, `pc-link`, `page-layout` (deprecated: use `Page` from
  `@spy4x/preact-ui/layout`), `list-ul`, `pc-prose` (an article's rendered Markdown, which
  `Prose` from `@spy4x/preact-ui` puts on its wrapper), plus `theme-base` for
  the document-level font, colour and canvas. Nothing is applied to the host
  page by importing the preset; `theme-base` is put on `<body>` when wanted, and
  every rule that would otherwise restyle the host is gated behind it — the
  document rules above and the `.dark` form, table and `option` chrome in the
  next bullet.
- **Buttons** — `btn` with `btn-primary`, `btn-danger`, `btn-warning`,
  `btn-success` and their `-outline` variants; `btn-icon`, `btn-link`,
  `btn-input-icon`, `btn-disabled`. `btn` carries its own `:disabled` styling.
- **Forms** — `pc-input`, `pc-select`, `pc-textarea`, `pc-label`, `pc-checkbox`, `pc-radio`. In
  dark mode the OS-rendered `option` list, the popup chrome and the table
  (`table`, `th`, `td` borders) are repainted by `dark` variant rules nested in
  `:where(.theme-base)`, so they apply only inside `theme-base`, and only while
  `.dark` or the auto-dark marker is on it or an ancestor. Components that already carry
  `.pc-input` / `.pc-select` / `.pc-textarea` are painted by those utilities; these rules are what
  covers the parts a class cannot reach. A `.pc-input`, `.pc-select` or
  `.pc-textarea` marked `aria-invalid="true"` draws its border in
  `--color-danger`, and focused its outline too instead of the focus ring, so a
  person scanning the form sees which field is wrong; `Field` marks the control
  and draws the message. `--color-danger` reads at least 5:1 against the
  surface and the canvas in the light, default dark and ink palettes.
  Under `.dark` the five control classes also set `color-scheme: dark`, so the
  browser draws a checkbox, a radio, a date picker's icon and a field's
  scrollbar dark instead of as a white box. The page's own scrollbar follows the
  root element's `color-scheme`, which the preset leaves to the app.
- **Surfaces** — `pc-card`, `pc-card-header`, `pc-card-body`, `pc-card-footer`, `pc-scrollbar`,
  `pc-focus-offset-surface`.
- **Data display** — `pc-num`, `pc-kpi`, `pc-kpi-label`, `pc-kpi-value`, `pc-bar`.
- **Print** — Tailwind's `print:hidden` on anything that means nothing on paper: navigation, menus,
  buttons. `SiteHeader` and `SiteFooter` carry it on their root, so a public page prints as its
  content alone; a page adds it to its own controls.
- **Map** — `map-marker` inside a `status-on` / `status-off` / `status-unknown` container, used by
  `@spy4x/preact-map`'s `Map` component and its plain-text list of markers.
- **Spacing** — `pb-safe` (bottom padding that clears a phone's home indicator), `pb-safe-3`
  (step 3 plus that inset), `pb-dock` (bottom padding that clears a `Dock`, by the
  `--pc-dock-height` it publishes; `RailShell`'s page carries it) and `ps-safe` (inline-start padding that clears a landscape phone's notch, from the left or right inset as `dir` says). The inset is the device's, not a step, so it gets a name here instead
  of an arbitrary value in a component. `pc-scroll-pb-tab-bar`, which `RailShell` puts on the root
  element below `md`, gives the scroll padding that keeps a focused control above its phone tab bar
  and sets the same room as `--pc-tab-bar-room`; anything sticky at the bottom of the window offsets
  by `var(--pc-tab-bar-room, 0px)`, as the live `Timeline`'s new-events button does.

## Spacing

Padding, margin, gap, `space-x`/`space-y` and scroll margin/padding use one fixed scale, which the
`@spy4x/preact-theme/spacing` subpath exports together with a checker. The rule itself — the steps,
the named gaps, the no-outer-margin rule and a page built from the layout components — is in
[`docs/spacing.md`](../docs/spacing.md).

| Export                          | What it is                                                                                                |
| ------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `SPACING_STEPS`                 | `0 px 1 2 3 4 6 8 12 16`: every step a spacing class may use                                              |
| `SPACING_GAPS`                  | the named gaps of the layout components: `none xs sm md lg xl 2xl` → `0 1 2 4 6 8 12`                     |
| `findOffScaleSpacing(source)`   | every off-scale or arbitrary spacing class, spacing arbitrary property and `--spacing()` call in `source` |
| `findPhysicalDirection(source)` | every class in `source` that names a physical side, with the logical class to write instead               |

`findOffScaleSpacing` returns one `{ line, column, className, reason }` per finding, with the
variant prefix and any `-` kept in `className` (`sm:-mt-4`). Besides spacing classes it reports an
arbitrary property that sets padding, margin or a gap (`[padding:…]`) and a `--spacing()` call whose
argument, without its sign, is not a numeric step. It cannot see a raw CSS declaration (`padding: 10px`), an inline
`style`, a class name built at run time or Tailwind's legacy `theme()` function, so it is a floor
that review builds on, not a proof. It reads any file's text — TypeScript, TSX,
CSS with `@apply`, HTML — and uses no Deno API, so an app can call it from its own test. This is
the whole test an app built from `spy4x/seed` needs, run with `--allow-read`:

```ts
// tests/spacing.test.ts
import { registerSpacingTests } from "@spy4x/preact-theme/spacing-runner"

registerSpacingTests({
  test: Deno.test,
  root: new URL("../", import.meta.url),
  directories: ["apps", "libs"],
  requiredFiles: ["apps/spa/src/app.tsx"],
})
```

The `@spy4x/preact-theme/spacing-runner` subpath holds that runner and the file walk under it. It
imports no test framework: you pass your own `test` function, and a failure is a thrown `Error`.
[`docs/app-checks.md`](../docs/app-checks.md) has every option.

- `registerSpacingTests(options)` registers one test that reads every source file in
  `options.directories` and fails with each finding as `file:line:column class — reason`. It fails
  too when a directory is missing or holds no file to check, so the guard cannot pass by walking
  nothing.
- `guardFiles(options)` is the walk on its own: the files under each directory with one of
  `extensions`, as sorted paths relative to the root. It leaves out test files and
  `skipDirectories`, and throws for an empty `directories` list, a missing or empty directory, a
  symbolic link or other special file whose name is not in `skipDirectories` (it never follows a
  link) and a file under `requiredFiles` it did not find.
- `guardRoot(root)` turns a path or a `file:` URL into a path with no trailing separator.
- `DEFAULT_SKIPPED_DIRECTORIES` is `node_modules`, `dist`, `build`, `.vite` and `_fresh`;
  `DEFAULT_SPACING_EXTENSIONS` is `.ts`, `.tsx`, `.css` and `.html`.
- `SpacingRunnerOptions` and `GuardWalkOptions` type the options, `GuardTest` the test function and
  `GuardFileSystem` the reader passed as `fs` (defaults to `runtimeFileSystem` from
  `@spy4x/platform/server/runtime-fs`, which works on Deno, Node and Bun).

### Logical sides

A class that names a left or right side stays there when the page is right to left (`dir="rtl"`,
for Arabic or Hebrew). Write the logical class instead; under `dir="ltr"` it draws exactly the same:

| Physical                                      | Logical                                |
| --------------------------------------------- | -------------------------------------- |
| `ml-` `mr-` `pl-` `pr-` (and `scroll-` forms) | `ms-` `me-` `ps-` `pe-`                |
| `left-` `right-`                              | `start-` `end-`                        |
| `text-left` `text-right`                      | `text-start` `text-end`                |
| `float-left`, `clear-right` and the like      | `float-start`, `clear-end`             |
| `rounded-l` `rounded-r` `rounded-tl` …        | `rounded-s` `rounded-e` `rounded-ss` … |
| `border-l` `border-r`                         | `border-s` `border-e`                  |

`findPhysicalDirection(source)` returns one `{ line, column, className, logical, reason }` per
physical class (`DirectionViolation`), reading text the way `findOffScaleSpacing` does. A class
behind an `rtl:` or `ltr:` variant is not reported: it already says which direction it is for.
`registerSpacingTests({ ..., logicalDirection: true })` registers a second test that fails on each
one; it is off by default, because an app that only ever renders left to right loses nothing.

This repository enforces logical sides in `infra/scripts/spacing-scale.test.ts`. Each exception
lists the exact classes that must stay fixed and explains why.

Leave test files out: they spell out classes to assert on. Comments are read, because Tailwind's
own scanner reads them and emits CSS for a class it finds there; a word counts only when it has the
exact shape of a spacing class, so "a gap-free layout" or "top-5 results" is never reported.

## Untranslated text

`@spy4x/preact-theme/lint` exports a `deno lint` and `oxlint` plugin as its `default`, named
`ui-text` (with `meta: { name: "ui-text" }` for ESLint-compatible runners), with one rule,
`no-literal`, for an app that translates its UI. It flags text a person reads or hears that is
written into the JSX instead of taken from the app's translations:

- JSX text with a letter in it, in any script (`<p>Saved</p>`), and a string or template literal
  written as a child (`<p>{"Saved"}</p>`);
- a literal `aria-label`, `title`, `placeholder`, `alt` or `label` attribute with a letter in it,
  on an element or a component (`<Field label="Email" />`). `TRANSLATED_ATTRIBUTES` lists them.

In both places the rule follows both results of a ternary and both sides of `+`, `??` and `||`,
even when nested. It skips conditions, function arguments, text without letters and code inside
`<style>` and `<script>`. A literal may stay in two cases only:

- **`translate={false}`** on the element or an ancestor, for a brand, code or key name.
  For example, use `<code translate={false}>src/file.ts</code>` in typed Preact JSX.
  The rule also accepts `translate="no"` and `translate={"no"}`.
- **An ignore comment** such as `// deno-lint-ignore ui-text/no-literal` on the line before.
  In JSX, `{/* deno-lint-ignore ui-text/no-literal */}` covers the rest of its line or,
  on a line by itself, the next line. The rule reports unused block comments.

An app lists the subpath under `lint.plugins` in its `deno.json`, at the version its import of
`@spy4x/preact-theme` uses. `deno lint` resolves a plugin by its full specifier and does not read
the import map, so the version is written out here:

```json
{
  "lint": {
    "plugins": ["jsr:@spy4x/preact-theme@^20.0.0/lint"]
  }
}
```

In `oxlint`, load the module under `jsPlugins` (no alias needed, because `meta.name` is `"ui-text"`)
and turn the rule on under `rules`:

```json
{
  "jsPlugins": ["@spy4x/preact-theme/lint"],
  "rules": {
    "ui-text/no-literal": "error"
  }
}
```

The JSR npm package maps `@spy4x/preact-theme/lint` to compiled `lint.js`, which matters because
`oxlint` loads plugins through Node and Node refuses to strip TypeScript types under
`node_modules`. If installed without the `@spy4x/preact-theme` alias, pass
`"./node_modules/@jsr/spy4x__preact-theme/lint.js"`.

A file the app has yet to translate starts with `// deno-lint-ignore-file ui-text/no-literal`.
That keeps every other lint rule on the file, unlike `lint.exclude`, and once the file has no
literal left, `deno lint` reports the comment as unused (`ban-unused-ignore`), so the list of
untranslated files can only shrink.

The plugin runs on `deno lint` with no flag; this repository checks it on Deno 2.9.7. This
repository does not turn it on for itself: the guide's demos and the tests spell out their sample
text in English on purpose.

`rangeToLoc(source, range)` converts a `[start, end]` UTF-16 offset range into a `LintLocation`
(`{ start, end }` of `LintPosition`, 1-based `line` and 0-based UTF-16 `column`), treating `\r\n` as
a single break and clamping offsets to `[0, source.length]`.

`DenoLintPlugin`, `DenoLintRuleContext` and `DenoLintNode` type the slice of Deno's lint API shared
by this plugin and `@spy4x/preact-system/boundary` (Deno declares the full API only in its unstable
library, which a published module may not reference). The older names `UiTextLintPlugin`,
`UiTextRuleContext` and `UiTextLintNode` stay exported as deprecated aliases.

## Theming

Every colour, radius and font in `preset.css` is read as
`var(--token, <default>)`, so an app restyles the library by setting custom
properties. No CSS fork, no `!important`:

```css
@import "tailwindcss";
@import "@spy4x/preact-theme/tokens.css";
@import "@spy4x/preact-theme/preset.css";

@theme {
  --color-primary: oklch(0.55 0.18 255);
  --radius-primary: 0.25rem;
}
```

`tokens.css` puts every token in the cascade layer `theme.preact-tokens`, a sublayer of Tailwind's
`theme` layer. A layer's own rules outrank its sublayers, and `theme` is the lowest layer of
all, so an app's own value always wins: in its `@theme` block as above, or in a plain `:root` rule,
before or after the imports. The same holds against `tokens.css`'s `.dark` rule, so a value an app
sets on `:root` applies to both palettes. The one token that ranks the other way is a name
Tailwind's own theme also declares, so `tokens.css` declares none of them ("Fonts" below).

(The two `@spy4x/preact-theme` ids are not real specifiers — see "Install" above for what
actually resolves them: the entry string a build script hands to `compile()`, matched by
`loadStylesheet` and answered from `TOKENS_CSS`/`PRESET_CSS`.)

`--color-primary` is purple (`purple-900`) because that is what the components
were designed against in the source applications they were extracted from; dark
mode swaps it for near-black chrome. The full list is in `tokens.css`, each with
the Tailwind palette value it came from.

### Accent

The components draw their accent — a primary `Button`'s fill, `LoadingSpinner`, `Calendar`'s
selected day, `Tabs`' current tab, `ToggleSwitch`, the accent `Badge`, `EmptyState`'s icon, the
accent `Kpi` and the components' focus rings — from an accent scale, not from Tailwind's
`purple-*`. So setting `--color-primary` on `:root` recolours them with the preset's own rules:

| Token                      | Light (`:root`)                  | Dark (`.dark`) |
| -------------------------- | -------------------------------- | -------------- |
| `--color-accent`           | `var(--color-primary)`           | purple-900     |
| `--color-accent-900`       | `var(--color-accent)`            | the same       |
| `--color-accent-50`…`-950` | worked out from `--color-accent` | the same       |

- `preset.css` maps the scale onto a Tailwind colour, `accent`, with `@theme inline reference`: a
  component writes `bg-accent-900`, `dark:text-accent-400`, `ring-accent-900` or
  `dark:bg-accent-900/30`, and the utility reads `var(--color-accent-900, <purple-900>)` at run
  time, so the app's cascade still wins. An app's own markup can use the same classes.
- Step 900 is the accent itself. Every other step is worked out from it through CSS relative
  colour syntax (`oklch(from var(--color-accent) …)`), in three parts:
  - **Lightness.** Tints (50–300) keep the lightness of Tailwind's purple step with the same
    number, so a tint stays a tint. Steps 400–950 scale the accent's own lightness by the purple
    step's ratio to purple-900's, with caps:
    - 400 and 500 are capped at 0.80 and 0.76. That keeps the scale in order for an accent about
      as dark as purple-900. For an accent lighter than about 0.5, capped steps come out of order;
      for example, step 700 is no longer lighter than step 900.
    - 600, 700 and 800 carry `--color-accent-foreground` (the light primary Button's hover is step
      800). Under a white label they are capped at 0.545, 0.50 and 0.545, where white text clears
      4.5:1 at every hue; step 600 gets 0.013 more near purple, so purple-600 stays exact. Under
      the dark label (below) they are the accent itself (700) or 0.05 lighter (600 and 800)
      instead, because a lighter fill only raises a dark label's contrast.
  - **Chroma.** A step takes the purple step's chroma ratio only near purple's own hue; any other
    accent keeps its own chroma on steps 400–800, and scales down on the tints and 950. The result
    is capped at an estimate of the most chroma sRGB can show at that lightness and hue: the
    triangle through the sRGB cusp, whose lightness and chroma are a 3-harmonic Fourier fit in
    the hue, scaled by 0.86. The cap matters because Chromium clips an out-of-gamut colour one
    channel at a time, and an uncapped warm accent rendered pure red.
  - **Hue.** The purple step's offset from purple-900's hue is added.

  Relative colour was chosen over `color-mix()` because it can reproduce the purple steps: with
  no token set, every step is Tailwind's own purple step to the third decimal, and an app that
  sets nothing renders the same colours as before. With any other accent, every step renders
  within 0.02 OKLab of the colour it names. The one exception is an accent within about 11° of
  purple: the allowance that keeps purple itself exact lets step 500 overshoot by up to about 0.025
  OKLab. `pages/checks/theme.ts` measures, in a browser, the purple steps, the gamut, and the
  primary Button's label contrast for four accents.
- **A light accent fills the `Button` from one token.** `--color-accent-foreground`, the label on
  an accent fill, is white or a near-black (`oklch(0.1 0 0)`), whichever reads better on the
  accent: an accent whose relative luminance is above 0.18 takes the near-black one. With that
  label every fill and hover the primary `Button` draws, in both palettes, holds 4.5:1. So an app
  with a bright brand colour sets that one token and nothing else, and deletes any steps it copied
  by hand:

  ```css
  @theme {
    --color-accent: #f97316; /* orange-500: a near-black label, in light and dark */
  }
  ```

  `pages/checks/theme.ts` reads that exact accent's label against all four fills, and sweeps
  accents of seven hues and eight lightnesses through steps 600–900. An app that wants its own
  label colour (a warm ink rather than the neutral near-black) still sets
  `--color-accent-foreground`, and so does one that supports a browser which skips the scale's
  `@supports` block (below): there the label stays white.

  What this does not cover is the accent used as a text colour on the page. In the light palette
  `--color-selected-text` (the current tab) is step 900 itself, and the accent `Badge` writes step
  600 on the surface and step 100 on step 900; orange-500 as text on a white surface is about 2.8:1.
  An app with a light accent points the `--color-selected-*` tokens (below) at its own text colours,
  and keeps the accent `Badge` for dark accents. For an accent lighter than about 0.5, the tints and
  steps 400 and 500 also come out of order.
- **Links and form-field borders follow the accent too.** `--color-primary-muted`, the link tone and
  the border of a focused form field, is derived from the accent in every palette. In dark it
  is step 400, as the components' rings are. In light it is step 600 at the lightness a white label
  takes, whatever label the accent takes, so it reads at 4.5:1 or better on white even for a light
  accent such as yellow, where step 600 itself is the accent or lighter. With no token set it is
  purple-600 in light and purple-400 in dark. An app that sets `--color-primary-muted` on `:root`
  keeps its own.
- The scale's block in `tokens.css` is written by `accent-scale.ts`, which holds the purple steps,
  the caps and the weights, and fits the cusp itself. `accent-scale.test.ts` fails when
  `tokens.css` differs from its output, and `deno task --cwd theme generate` runs it.
- In the dark palette `--color-primary` is near-black chrome, so `.dark` sets `--color-accent` to
  purple-900 itself, and the components keep their purple there. An app with a dark palette sets
  `--color-accent` as well — on `:root` or in its `@theme`, which covers both palettes, or in its
  own `.dark` rule. An app that sets `--color-primary` on `:root` or in its `@theme` also
  overrides `.dark`'s near-black `--color-primary`, because `tokens.css`'s layer ranks below the
  app's rule whatever the selectors. So in the dark palette the preset's `.btn-primary` takes the
  brand colour, while the components follow `--color-accent`.
- The scale is worked out once, on `:root`, and inherited as colours: set the tokens on `:root`,
  not on a subtree. The scale's `@supports` block tests the maths it uses (`calc()`, `min()`,
  `max()`, `cos()` and `sin()` on channel keywords). A browser that cannot evaluate them skips
  the block, and every step except 900 draws the literal purple fallback `preset.css` carries,
  which is also what an app that skips `tokens.css` gets. Step 900 is declared outside the block,
  so it still follows the accent. In such a browser a blue-branded app gets a blue fill with a
  purple hover, a purple dark fill, purple dark rings and purple links.
- The components' focus rings read `ring-accent-*`, not `--color-focus-ring`: that token moves the
  preset's own rings (below), and under ink the components' rings keep the accent.
- Ink sets no accent token, so under ink the components keep the default dark accent, as before.

```css
/* After tokens.css. */
:root {
  --color-primary: oklch(0.424 0.199 265.638); /* blue-800 */
  --color-accent: oklch(0.424 0.199 265.638); /* the same, for the dark palette */
}
```

The catalogue's header has an accent switch that does exactly this.

The light canvas is `gray-100`, one step below the white surface, so a card
stands off the page without a heavy border. Muted text is `gray-600`, which
keeps WCAG AA contrast (4.5:1) on that canvas as well as on a card; `gray-500`
does not (4.4:1).

Focus rings follow the accent. A focused `.pc-input`, `.pc-select` or `.pc-textarea` turns its
border `--color-primary-muted` and draws the components' ring around it, a 2px outline in
`--color-ring` with a 2px gap, as `Button` does. A focused `.btn` under `.dark` draws its outline in
`--color-primary-muted`; in the light palette a `.btn` draws `--color-ring`, the colour of a plain
link's ring under `.theme-base`, whose corners are rounded as `.pc-link`'s. To give the form fields' rings and the dark
`.btn` ring a colour of their own, set `--color-focus-ring`: every one of those rules reads it first. The tone buttons (`.btn-danger`, `.btn-warning`,
`.btn-success` and their `-outline` forms) draw their own tone's ring and read neither token.
A `.pc-checkbox` reached with the keyboard draws the components' ring instead, a 2px outline in
`--color-ring` with a 2px gap, as the round `Checkbox` does.

### Fonts

`tokens.css` declares no font token. Tailwind 4 defines `--font-sans`, `--font-serif` and
`--font-mono` in its own default theme, so the `font-*` utilities, a bare `<code>` element and
`.theme-base`'s body font already resolve to a system stack with no declaration from this package.
Tailwind's theme outranks `tokens.css`'s layer, so a font this file declared would never apply.
Until 2.0.0 it declared `--font-sans` as `"Poppins", ui-sans-serif, system-ui, sans-serif`, which
won over an app's own `@theme --font-sans`. An app that wants that font sets it itself:

```css
@theme {
  --font-sans: "Poppins", ui-sans-serif, system-ui, sans-serif;
}
```

**Arabic.** Under `:lang(ar)`, inside `.theme-base`, the preset sets letter-spacing to 0 (every
`tracking-*` step reads 0 there), gives each `text-*` size a line about a quarter rem taller and the
body 1.75, and keeps `em`, `i` and `italic` upright. The face is the app's to self-host, like
Geist: [`docs/design-language.md`](../docs/design-language.md) → "Type" has the `@font-face` with
its `unicode-range`, so a page without an Arabic letter never downloads it. The guide does the same
in `pages/styles.css`, and `pages/e2e/theme.spec.ts` checks it on `pages/src/type-page.ts`'s pages.

**Japanese.** Under `:lang(ja)`, inside `.theme-base`, the preset sets `word-break: auto-phrase`, so
a heading wraps between phrases, never inside a word. Chromium supports it; other browsers
ignore it and break between any two characters, as before.

### Headings, weights, shapes and shadows

- **Headings.** `--font-heading` is not declared: unset, a heading inherits its font like any other
  text, so a heading inside a `font-mono` wrapper stays mono. An app sets it, and `h1`-`h6` under
  `.theme-base`, the preset's `pc-h1`-`pc-h5` classes and the `font-heading` class draw in it:
  `--font-heading: "Literata", serif` gives serif headings. A heading that carries a font class of
  its own (`font-sans`) keeps it, because utilities sit above the preset's base layer; a heading in
  a `font-mono` wrapper takes the app's `--font-heading`, which is what setting it asks for.
  `pages/checks/theme.ts` reads all three cases in a browser.
- **Weights.** `font-medium` and `font-bold` read Tailwind's own `--font-weight-medium` and
  `--font-weight-bold` (500 and 700). An app whose fonts ship only 400 and 600 sets both to `600`
  in `:root`, after the preset, so no weight is faked. No token of this package is needed.
- **Radius.** `--radius-primary` (`rounded-primary`, 0.5rem) is the shape of a button and most
  controls; `--radius-control` (`rounded-control`, 0.375rem) is a small field or chip and
  `--radius-card` (`rounded-card`, 0.75rem) a card, `Card`, `.pc-card` and `.pc-kpi` included. An
  app whose controls use `rounded-lg` sets `--radius-control: 0.5rem`. Pills stay `rounded-full`.
- **Shadows.** `--shadow-raised` (`shadow-raised`) is a card's and `--shadow-popover`
  (`shadow-popover`) a menu's, dialog's or tooltip's. `none` gives flat chrome with hairline
  borders, or a popover-only shadow: set `--shadow-raised: none`.

### Selection and focus

The primary `Button` reads its own fill tokens, which follow the accent too:

| Token                             | Class                          | Light                            | Dark                      |
| --------------------------------- | ------------------------------ | -------------------------------- | ------------------------- |
| `--color-primary-fill`            | `bg-primary-fill`              | `var(--color-accent-900)`        | `var(--color-accent-500)` |
| `--color-primary-fill-hover`      | `bg-primary-fill-hover`        | `var(--color-accent-800)`        | `var(--color-accent-400)` |
| `--color-primary-fill-foreground` | `text-primary-fill-foreground` | `var(--color-accent-foreground)` | `oklch(0.1 0 0)`          |

In the dark palette `--color-primary-fill` is accent step 500, so a primary `Button` stands off a
card (`--color-surface`) as well as the page: with the default purple it reads 3.57:1 on the dark
surface and 4.31:1 on the dark canvas, where step 600 read only 2.65:1 on the surface. Its label
is the scale's near-black (`oklch(0.1 0 0)`), 5.00:1 on that fill, and its hover is step 400
(7.38:1). An accent under about OKLCH lightness 0.35 takes step 500 too dark for that near-black
label; such an app sets `--color-primary-fill-foreground` to white (`oklch(1 0 0)`) in `.dark`.

What is chosen or current reads its own tokens, which follow the accent until an app points them
elsewhere:

| Token                         | Class                              | For                                        |
| ----------------------------- | ---------------------------------- | ------------------------------------------ |
| `--color-selected`            | `bg-selected`                      | the chosen Calendar day, a checked control |
| `--color-selected-foreground` | `text-selected-foreground`         | text on that fill                          |
| `--color-selected-soft`       | `bg-selected-soft`                 | a selected row, a highlighted badge        |
| `--color-selected-hover`      | `bg-selected-hover`                | the chosen fill under the pointer          |
| `--color-selected-soft-hover` | `bg-selected-soft-hover`           | the quiet background under the pointer     |
| `--color-selected-text`       | `text-selected`, `border-selected` | the active tab, a current-item mark        |

The two hover tokens follow the accent, not `--color-selected`: the accent's hover step depends on
which label the accent takes, which a colour derived from `--color-selected` cannot know. An app
that repaints `--color-selected` or `--color-selected-soft` sets the matching hover token too.

In the dark palette `--color-selected` is accent step 500, so a checked control stands off a card
as well as the page: with the default purple it reads 3.56:1 on the dark surface and 4.31:1 on the
dark canvas. Step 600, the lightest step that holds a white label, read only 2.65:1 on the surface,
so the dark `--color-selected-foreground` is the scale's near-black (`oklch(0.1 0 0)`), 5.01:1 on
the fill, and `--color-selected-hover` is the lighter step 400, which only raises the label's
contrast. In the light palette the hover stays step 800.

That near-black label is fixed, so a dark accent takes it below 4.5:1: step 500 follows the
accent's lightness, and an accent under about OKLCH lightness 0.35 (0.33 to 0.36, by hue and
chroma) makes step 500 too dark for it. Such an app sets `--color-selected-foreground` to white
(`oklch(1 0 0)`) in `.dark`, which reaches 4.5:1 on step 500 from about the same lightness down.

Focus: `ring-2 ring-focus ring-offset-2 ring-offset-focus` draws a 2px ring in `--color-ring` (the
accent, which is what the primary `Button` draws today; step 400 in the dark palette, 6.36:1 on the
dark canvas) with a 2px gap in `--color-focus-offset` (the canvas). A container drawn in the
surface colour sets that gap to the surface, so a focused control on a card shows no band of page
colour around it: `.pc-card` does this itself, and `pc-focus-offset-surface` does it for any other
surface (the library's `Modal`, `DateRangePicker` panel, `EmptyState` and `Table` body carry it).
An app that paints its own surface adds `pc-focus-offset-surface` beside its `bg-surface`; it sets
`--color-focus-offset` on that element, so a value an app sets on `:root` no longer reaches the
controls inside. `--color-focus-ring` is the other token: it moves the preset's own `.pc-input`,
`.pc-select`, `.pc-textarea` and dark `.btn` rings, and ink sets it, so ink does not touch the
components' ring.

### Text on a fill

`--color-accent-foreground` is white (`oklch(1 0 0)`) or a near-black (OKLCH lightness 0.1),
whichever has the higher contrast on the accent: the accent's WCAG relative luminance, worked out
in CSS from its sRGB channels, decides at 0.18. The default purple takes white, so the primary
`Button` is what it was. The scale's label steps (600, 700, 800) follow the choice: for an accent
that takes the dark label they are the accent itself or a little lighter for the hovers, so a hover
never lowers the contrast; for one that takes white they are the caps in `accent-scale.ts`, as
before. What is proven, in `pages/checks/theme.ts`: for 56 accents (seven hues at chroma 0.3 and
eight lightnesses from 0.4 to 0.9, as the browser draws them) the label reads at 4.5:1 on steps 900,
800, 700 and 600, and the same holds for `#f97316`. An accent outside that sweep is not measured. An
app pins the label by setting `--color-accent-foreground`. The block needs `pow()` in CSS; a
browser without it keeps the previous rules (the literal purple steps and
`--color-primary-foreground`).

`.btn-danger` and the `Button`'s danger variant read `--color-danger-fill` (red-600 in light,
red-700 in dark), `--color-danger-fill-hover` (red-700 and red-600) and
`--color-danger-fill-foreground` (white, 4.76:1 in light and 6.42:1 in dark). `--color-danger`,
`--color-warning` and `--color-success` are text colours, each at 4.5:1 or better on the surface
and the canvas in both palettes, so `text-danger`, `text-warning` and `text-success` need no
`dark:` override: red-700, orange-700 and green-800 in light, red-400, orange-400 and green-400 in
dark. `bg-warning`, `bg-success`, `.btn-warning`, `.btn-success` and the on and off map markers read
`--color-warning-fill` and `--color-success-fill` instead: orange-600 and green-700 in both
palettes. An app that repaints `--color-danger`, `--color-warning` or `--color-success`, in either
palette, sets the matching fill tokens too (`--color-danger-fill` and `--color-danger-fill-hover`,
`--color-warning-fill`, `--color-success-fill`), or its fills keep the library's colours. A
repainted `--color-danger` also wants a matching `--color-danger-soft`, the background `ErrorState`
draws its message on.
`bg-danger`, `border-danger` and the unknown map marker read the danger text colour itself. A label
on `bg-danger` takes `--color-danger-foreground`: red-50 in light (5.88:1 on red-700) and red-950 in
dark (5.58:1 on red-400). Danger text on a hovered or focused row (a menu's delete item, a
table's row action) takes `text-danger-on-hover`, `--color-danger-on-hover`: red-700 in light
(5.8:1 on the gray-100 of `--color-hover`) and red-300 in dark (5.4:1 on its gray-700, where
red-400 reads 3.56:1). An app that repaints `--color-danger` or `--color-hover` sets it too.
`border-warning` and `border-success` read the warning and success text
colours, `--color-warning` and `--color-success`, for a box's outline. `--color-danger-soft`,
`--color-info-soft`, `--color-warning-soft` and `--color-success-soft` are the tinted backgrounds of an error or a
`Notice`: the 50 step of each hue in light, the text hue at 25–30% over the page in dark. A
repainted `--color-info`, `--color-warning` or `--color-success` wants its matching soft token too.

The warning fill carries a dark label: `--color-warning-foreground` is gray-950, 5.62:1 on the
orange-600 fill, where orange-50 read 3.37:1. `.btn-warning` and the `SWUpdater` bar draw it, and
`.btn-warning`'s hover goes a step lighter, to orange-500, so the dark label keeps its contrast.

### Replacing fixed colours

A class naming a Tailwind gray, slate, zinc, neutral or stone step, or `white` or `black`, ignores
the tokens (`infra/scripts/fixed-colours.test.ts` lists the files that still have one). Each token
below flips with `.dark` on its own, so a light/dark pair collapses to one class.

| Fixed class (light and dark)                                                                                                                                                                                                                                   | Token class                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `text-gray-900`, `-950`, `-800`, `-700`, `dark:text-gray-50`…`-200`, `text-black`                                                                                                                                                                              | `text-foreground`                                                                                                 |
| `text-gray-600`, `-500` (secondary text), `dark:text-gray-400`                                                                                                                                                                                                 | `text-muted`                                                                                                      |
| `text-gray-400`, `-500` (placeholder, idle icon)                                                                                                                                                                                                               | `text-placeholder`                                                                                                |
| `bg-white`, `dark:bg-gray-800`                                                                                                                                                                                                                                 | `bg-surface`                                                                                                      |
| `bg-gray-50`, `bg-gray-100` (page or recessed area), `dark:bg-gray-900`                                                                                                                                                                                        | `bg-canvas`                                                                                                       |
| `hover:bg-gray-50`, `-100`, `-200`, `dark:hover:bg-gray-700`                                                                                                                                                                                                   | `hover:bg-hover`                                                                                                  |
| `bg-gray-200`, `-300` (track, unfilled part), `dark:bg-gray-600`                                                                                                                                                                                               | `bg-track`                                                                                                        |
| `bg-gray-900`, `bg-black` (inverse chip, tooltip) with `text-white`                                                                                                                                                                                            | `bg-foreground` with `text-canvas`; a tooltip that was gray-700 in dark adds `dark:bg-hover dark:text-foreground` |
| `bg-black/50` (backdrop), `text-white` drawn on it                                                                                                                                                                                                             | `bg-scrim`, `text-scrim-foreground`                                                                               |
| `text-white` on `bg-accent-*` (primary button)                                                                                                                                                                                                                 | `text-accent-foreground`                                                                                          |
| `text-white` on `bg-red-*`                                                                                                                                                                                                                                     | `text-danger-fill-foreground` on `bg-danger-fill`                                                                 |
| `text-white` on a chosen day or checked control                                                                                                                                                                                                                | `text-selected-foreground` on `bg-selected`                                                                       |
| `border-gray-100`, `-200`, `dark:border-gray-700` (chrome)                                                                                                                                                                                                     | `border-subtle`                                                                                                   |
| `border-gray-300`, `dark:border-gray-600` (a hairline on a table or a code block)                                                                                                                                                                              | `border-control`                                                                                                  |
| `divide-gray-*`                                                                                                                                                                                                                                                | `divide-subtle`                                                                                                   |
| `ring-gray-200`, `-300`, `dark:ring-gray-*`                                                                                                                                                                                                                    | `ring-subtle`, `ring-control`                                                                                     |
| `shadow-sm`, `shadow-xs`, `shadow-md`                                                                                                                                                                                                                          | `shadow-raised`                                                                                                   |
| `shadow-lg`, `shadow-xl`                                                                                                                                                                                                                                       | `shadow-popover`                                                                                                  |
| `bg-accent-50`, `dark:bg-accent-900/30` (selected row, active tab background)                                                                                                                                                                                  | `bg-selected-soft`                                                                                                |
| `text-accent-900`, `dark:text-accent-400` (active tab text)                                                                                                                                                                                                    | `text-selected`                                                                                                   |
| `hover:bg-accent-800` on a chosen day, `hover:bg-accent-100`, `dark:hover:bg-accent-900/50` on today                                                                                                                                                           | `hover:bg-selected-hover`, `hover:bg-selected-soft-hover`                                                         |
| `bg-accent-900` on a chosen day, checked box, switch on                                                                                                                                                                                                        | `bg-selected` with `text-selected-foreground`                                                                     |
| `bg-white/80`, `bg-white/85`, `bg-gray-900/80`, `bg-gray-900/85` (panel over content)                                                                                                                                                                          | `bg-surface-overlay`                                                                                              |
| `bg-gray-900/25`, `dark:bg-gray-900/*` (tint over the canvas, not a backdrop: see the drawer row below)                                                                                                                                                        | `bg-hover`                                                                                                        |
| `bg-black/80`, `bg-black/95` (lightbox backdrop)                                                                                                                                                                                                               | `bg-scrim-strong`                                                                                                 |
| `bg-white/10`, `bg-white/20` (marks drawn on a scrim)                                                                                                                                                                                                          | `bg-on-scrim`, `bg-on-scrim-strong`                                                                               |
| `border-white/10`                                                                                                                                                                                                                                              | `border-on-scrim`                                                                                                 |
| `text-white/70`, `text-white/80`                                                                                                                                                                                                                               | `text-on-scrim-muted`                                                                                             |
| `text-white/90`, `text-white` on a scrim                                                                                                                                                                                                                       | `text-scrim-foreground`                                                                                           |
| `border-gray-300`, `-400`, `-500` on a field, a radio or a checkbox; a strong hairline                                                                                                                                                                         | `border-strong`                                                                                                   |
| `decoration-gray-300`, `decoration-gray-500`, `decoration-gray-600` (resting link underlines)                                                                                                                                                                  | `decoration-strong`                                                                                               |
| `decoration-gray-300`, `decoration-gray-500`, `decoration-gray-600` (muted strike-throughs)                                                                                                                                                                    | `decoration-control`                                                                                              |
| `ring-black/5`, `ring-gray-900/5` (popover hairline)                                                                                                                                                                                                           | `ring-1 ring-subtle`                                                                                              |
| `ring-white`, `dark:ring-gray-800` (cutout ring)                                                                                                                                                                                                               | `ring-surface`                                                                                                    |
| `ring-offset-gray-800`, `ring-offset-white`                                                                                                                                                                                                                    | `ring-offset-surface`                                                                                             |
| `border-white`, `border-gray-800` (edge in the surface colour)                                                                                                                                                                                                 | `border-surface`                                                                                                  |
| `bg-gray-950`, `bg-gray-900` (inverse block; flips light in dark)                                                                                                                                                                                              | `bg-foreground` with `text-canvas`                                                                                |
| `bg-gray-950` with `text-gray-100` (code block that stays dark in both palettes)                                                                                                                                                                               | `bg-scrim-strong` with `text-scrim-foreground`                                                                    |
| `text-gray-700`, `dark:text-gray-300` (body copy)                                                                                                                                                                                                              | `text-foreground`; use `text-muted` where the copy is meant to be secondary                                       |
| `bg-gray-100`, `dark:bg-gray-700/60` (inline code chip on a surface)                                                                                                                                                                                           | `bg-hover`                                                                                                        |
| `rounded-xl` (card)                                                                                                                                                                                                                                            | `rounded-card`                                                                                                    |
| `rounded-md` (field, chip), `rounded-lg` (control)                                                                                                                                                                                                             | `rounded-control`, `rounded-primary`                                                                              |
| `text-gray-300`, `dark:text-gray-600` (a day outside the month)                                                                                                                                                                                                | `text-placeholder` (a fainter one reads below 4.5:1)                                                              |
| `bg-gray-900/25` (drawer backdrop over the page, unlike the tint row above)                                                                                                                                                                                    | `bg-scrim opacity-50` (`bg-hover` is opaque and would hide the page)                                              |
| `backdrop:bg-black/40` (`<dialog>` backdrop)                                                                                                                                                                                                                   | `backdrop:bg-scrim backdrop:opacity-80`                                                                           |
| `bg-white`, `text-gray-900` chip on a coloured bar that stays white in dark                                                                                                                                                                                    | `bg-(--color-scrim-foreground,oklch(1_0_0))`, `text-foreground dark:text-canvas`                                  |
| `dark:bg-gray-900` where the light side is `bg-white` (a bar or drawer)                                                                                                                                                                                        | `bg-surface dark:bg-canvas`, which keeps both shades                                                              |
| `bg-gray-100 hover:bg-gray-200`, `dark:bg-gray-700 dark:hover:bg-gray-600` (secondary button)                                                                                                                                                                  | `border border-button bg-hover hover:bg-track`                                                                    |
| `bg-gray-100`, `dark:bg-gray-700` (a chip, an avatar, a pressed toolbar button)                                                                                                                                                                                | `bg-hover`                                                                                                        |
| `bg-gray-200 dark:bg-gray-700` (progress track, where the fill must keep 3:1)                                                                                                                                                                                  | `bg-track dark:bg-hover`                                                                                          |
| `bg-white dark:bg-gray-200` (switch knob, light in both palettes)                                                                                                                                                                                              | `bg-surface dark:bg-foreground`                                                                                   |
| `bg-gray-200 text-gray-600` (filled gray badge, no dark classes)                                                                                                                                                                                               | `bg-track text-foreground` (`text-muted` is 2.9:1 on the dark track)                                              |
| `bg-blue-50 text-blue-700` (chosen list option)                                                                                                                                                                                                                | `bg-selected-soft text-selected`                                                                                  |
| `border-accent-200 bg-accent-50 text-accent-700` (icon tile)                                                                                                                                                                                                   | `border-subtle bg-selected-soft text-selected`                                                                    |
| `border-accent-900 bg-accent-900 text-accent-50` (highlighted badge)                                                                                                                                                                                           | `border-transparent bg-selected text-selected-foreground`                                                         |
| `hover:text-accent-900`, `dark:hover:text-accent-400` (sortable header)                                                                                                                                                                                        | `hover:text-selected`                                                                                             |
| `focus-visible:ring-accent-900` (focus ring)                                                                                                                                                                                                                   | `focus-visible:ring-focus`                                                                                        |
| `border-blue-500 bg-blue-50` (drop target)                                                                                                                                                                                                                     | `border-info bg-info-soft`                                                                                        |
| `ring-white` on a scrim (focus ring)                                                                                                                                                                                                                           | `ring-(--color-scrim-foreground)` (`ring-scrim-foreground` generates no CSS)                                      |
| `ring-accent-900 dark:ring-accent-400`, `bg-accent-900 dark:bg-accent-400` (a lifted card's ring, a drop indicator)                                                                                                                                            | `ring-(--color-selected-text)`, `bg-(--color-selected-text)` (no utility exists)                                  |
| `text-white` on a status fill that stays fixed (toast info `bg-blue-700`: its token pair is lighter and would read worse; success and warning use their pairs, `bg-success text-(--color-success-foreground)`, `bg-warning text-(--color-warning-foreground)`) | `text-scrim-foreground`                                                                                           |
| `text-red-*`, `bg-red-*` (error text, danger tint)                                                                                                                                                                                                             | `text-danger`, `bg-danger-soft` (`text-info`, `bg-info-soft` for blue)                                            |

Where the token's dark value is a different shade from what a component used (for example a
`dark:` step a shade off), the lane that converts the file checks the result in the browser.

### Ink

`INK_CSS` is a second, additional palette — dark-only, opt-in, and it changes nothing about
the default Eirene palette above. Importing it is the one extra line past the "Install" recipe:

```ts
// build.ts
import { INK_CSS, PRESET_CSS, TOKENS_CSS } from "@spy4x/preact-theme"

const THEME_STYLESHEETS: Record<string, string> = {
  "@spy4x/preact-theme/tokens.css": TOKENS_CSS,
  "@spy4x/preact-theme/ink.css": INK_CSS,
  "@spy4x/preact-theme/preset.css": PRESET_CSS,
}

const entry = `
  @import "tailwindcss";
  @import "@spy4x/preact-theme/tokens.css";
  @import "@spy4x/preact-theme/ink.css";
  @import "@spy4x/preact-theme/preset.css";
`
```

`ink.css`'s position among the three imports does not matter: `.dark[data-theme="ink"]` is more
specific than `:root` and `.dark`, so its declarations win wherever both match. It repaints the
same custom properties `tokens.css` declares, so `preset.css`'s rules pick the ink values up
through their `var(--token, <default>)` reads; the three focus rules and the table header fill
noted below are the only preset changes. An app that skips importing `ink.css` gets the default palette only, exactly as
before this file existed.

Ink applies to an element carrying **both** `.dark` and `data-theme="ink"` — the selector is
`.dark[data-theme="ink"]`, because the palette has no light variant:

```html
<html class="dark" data-theme="ink">
```

Ink paints no brand colour of its own: it leaves `--color-primary`, `--color-primary-foreground` and
`--color-accent` to the app's `:root` (or, when the app sets none, to the default dark palette), so
an app on ink keeps its brand hue in dark mode: ink follows the app's accent. It sets no accent
token at all. `--color-primary-muted`, the link and heading tone, is the default dark palette's:
step 400 of the app's accent, derived from the accent as in every palette. So under ink a
link and a `.btn-primary` render in the same hue.

Beyond repainting `--color-surface`, `--color-canvas` and the rest of the neutral tokens above, ink
adds a handful its own: a four-step surface scale for a navigation rail
(`--color-surface-page`, `--color-surface-rail`, `--color-surface-card`, `--color-surface-active`),
a hairline rule colour (`--color-hairline`), two named text tones (`--color-text`,
`--color-text-muted`), and — the reason ink exists as a second selector rather than a copy of the
default dark palette — `--color-nav-active` and `--color-focus-ring`, split off `--color-primary`
so the preset's own focus rings and a rail's current item do not use the accent (the components'
rings, `ring-focus`, keep it). `--color-nav-active` is a
**foreground/indicator** colour: a rail draws its current item's icon or text in it, not its
background — the background a rail paints behind its current item is `--color-surface-active`
above, a separate token. A hovered row or ghost button takes that same surface: ink sets
`--color-hover` to `--color-surface-active`, where its muted text reads 4.73:1 (on the default dark
palette's gray-700 it read 3.58:1). So does a plain `<thead>` under `.theme-base`: ink sets
`--color-table-header`, which only that fill reads, to `--color-surface-active`, where muted header
text reads 4.73:1 (on `--color-border-subtle`, the default dark fill, it read 4.08:1).
`--color-focus-ring` is read by three focus rules in `preset.css`:
`.btn`'s ring under any `.dark`, and the `.pc-input`/`.pc-select`/`.pc-textarea` border and outline.
Each falls back to the accent where the token is not set, which is everywhere but ink: the fields'
outline to `--color-ring`, the components' ring, and the rest to `--color-primary-muted`. So a
focused field draws the ring `Button` draws, and a focused `.btn` in default dark draws the accent's
step 400 (purple-400 by default) instead of the browser's near-black ring. The default palette's `--color-primary` stays
documented as covering buttons, links, focus rings and active nav all at once — ink is the one
palette that splits focus rings and a rail's active indicator off it, onto their own tokens. Everything else that reads
`--color-primary` or `--color-primary-muted` in `preset.css` still carries the accent under ink:
`.btn-primary`'s fill, links (`.btn-link`, `.text-primary`, `.border-primary`), `bg-primary`,
checkboxes, radios, `.btn-primary-outline` and `.pc-bar`. That is narrower than #257 asked (the accent
on the primary action alone); moving those is left for a later change.

Two consequences of the design worth knowing:

- **Tokens are runtime custom properties, not a Tailwind `@theme` block.**
  Tailwind resolves `@theme` at build time, so a variable declared in both an
  app's `@theme` and the library's would fold into whichever declaration the
  compiler saw last — the app could not reliably win. `var()` is resolved by CSS
  at runtime, so the cascade decides. Set the tokens in `:root`, or inline on any
  element, and they win.
- **`tokens.css` is optional.** The defaults are inlined as the `var()`
  fallbacks, so an app that imports only `preset.css` still renders in the
  library palette. Import `tokens.css` to get the palette, to use
  `var(--color-primary)` in the app's own CSS, and to have one place to restyle.

### Theme preview

`THEME_PREVIEW_CSS` (`theme-preview.css`) is what `ThemePreview` from `@spy4x/preact-ui` needs: a
frame that shows components in the library's dark or light palette, switched by a native radio with
no script. While a radio is checked, `:has()` declares that palette on the frame alone: the light
frame gets every `:root` token, the dark frame the same followed by the `.dark` block, and both
redeclare the accent scale and set `color-scheme`. The page around the frame is never repainted.
Import it after `tokens.css`, the same way as `ink.css`:

```css
@import "@spy4x/preact-theme/tokens.css";
@import "@spy4x/preact-theme/theme-preview.css";
@import "@spy4x/preact-theme/preset.css";
```

The preset's `dark` variant follows the frame as well: it matches inside a dark frame on any page,
and never inside a light frame, even under `.dark` or the auto-dark marker. So `dark:` utilities
and the preset's own classes in the frame take its palette, apart from the cases below. The
variant reads the frame through `:where()`, so its specificity is unchanged. It does make every
compiled dark rule longer: the UI guide's stylesheet grew from 204,309 to 221,333 bytes (27,130 to
27,565 gzipped), before `theme-preview.css` itself is imported.

Four cases still follow something other than the frame you see:

- `dark:` classes on the frame element itself (through `frameClass`) follow the page, because the
  variant matches only the frame's descendants. Style the frame with tokens, as its default classes
  do.
- A dark frame nested inside a light frame has its `dark:` utilities off: its descendants are inside
  the outer light frame too, and that exclusion wins. Its tokens are still the dark ones.
- The preset's dark rules for plain form controls and tables (`:where(.theme-base)`, see "Forms"
  above) match `dark` on the `theme-base` element, usually `<body>`, so the page decides whether
  they apply. On a dark page a plain `<thead>` in a light frame gets a fill it has on no light page,
  and on a light page one in a dark frame gets none. The colours they read are the
  frame's, except on an ink page (the next case).
- The tokens only ink sets, such as `--color-focus-ring` and `--color-table-header`, are not among
  those the frame redeclares, so on an ink page they reach into it. In a light frame there, a
  focused `pc-input` keeps ink's light ring and a plain `<thead>` ink's dark fill; `.btn`'s ring
  follows the light frame. In a dark frame all three draw ink's colours.

The frame shows the library's own palette, not the app's: the copies sit in the tokens' layer, so
an app that wants its brand inside sets its tokens on `[data-preview-frame]`, unlayered.
`theme-preview.ts` writes the file from `tokens.css` (`deno task --cwd theme generate`), and
`theme-preview.test.ts` fails when the two drift.

## Not carried over from the sources

Both classes had zero usages in the product they were extracted from — only its
`ui-guide` referenced them, which is how they survived:

- `.h6` — use `text-base font-medium`.
- `.btn-sm` — use `h-9 px-4` on the button.

`card-header` (now `pc-card-header`) and `btn-disabled` were added back from another source
application, where both are in use (`btn-disabled` replaces that app's
`fieldset[disabled] .btn`).

## Tests

The workspace `test` task runs this suite with the rest of the repo:

```bash
deno task check          # from the repository root, what CI runs
deno task --cwd theme test   # this package alone
```

`integration/` compiles the shipped CSS with the real Tailwind 4 compiler and
asserts the output: every class is emitted with declarations, atoms read tokens,
the dark variant is class-scoped, an app's token override is still reachable
after the preset, `tokens.css` ranks below an app's own `@theme` tokens, and the preset still works
when `tokens.css` is skipped. The
Deno-side `@import` reader the compile needs is covered there too.

That compile reads `HOME`, the preset and the Deno npm cache, so the root `test`
task grants `--allow-read --allow-env`. Those are repo-wide only because
`deno test` discovers every member's suite in one process; nothing in the
workspace needs `net`, `run` or `write` to test. `component-classes.test.ts` runs
in a second process with `--allow-ffi` added, because it runs Tailwind's class
scanner, a native addon; no other test gets that grant.

`component-classes.test.ts` holds `COMPONENT_CLASSES` to the packages' sources: it fails when a
component gains or loses a class or a library import and its package's list in
`theme/classes/<package>.ts` was not regenerated, and names that package. It also fails on a list left behind for a removed package.
The same `deno task --cwd theme generate` below rewrites the lists, deletes a removed package's
list and rewrites `component-classes.ts`, which joins them and changes only when a package joins
or leaves. A class change in one package touches that package's list alone, so two pull requests
that change classes in different packages do not conflict.

`infra/scripts/fixed-colours.test.ts` (with `fixed-colours.ts`, its checker) fails on a fixed gray,
slate, zinc, neutral, stone, white or black colour class in a component's source, except in the
files its allow-list names; the list may only shrink.

`css-text.test.ts` guards the other half: that `TOKENS_CSS`, `PRESET_CSS`, `INK_CSS` and
`THEME_PREVIEW_CSS`, which `+index.ts` exports, match `tokens.css`, `preset.css`, `ink.css` and
`theme-preview.css` byte for byte. All four constants are in generated files (`tokens-css.ts` and so
on), written by `generate.ts` and never hand-edited; run it after changing any of those CSS files:

```bash
deno task --cwd theme generate
```

The test is what actually stops the export and the file from drifting apart — nothing else in
`deno task check` or in any package's `deno publish --dry-run` reads those files
against their source, so both stay green even if `generate.ts` is forgotten.
