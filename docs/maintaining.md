# Maintaining

Rules and bookkeeping for people changing this repository, moved out of the
[README](../README.md): release status, how the screenshots are made, what each directory holds,
the rules every package follows, and how this repository relates to the others.

## Status

Beta, semver since 1.0.0 (2026-09-30): breaking changes still ship often, each one a major
version. Every package is published on JSR as `jsr:@spy4x/preact-<name>`,
released together from a `v*` tag by Woodpecker (#150) — see
[`docs/publishing.md`](./publishing.md).

No published file may name a private application; the known mentions left are tracked in
[#1928](https://github.com/spy4x/preact-components/issues/1928). `deno task private-names
<names-file>` checks every package's dry-run file list before each release tag is pushed — see
[`docs/pre-publish-checks.md`](./pre-publish-checks.md).

## Scope

| Directory     | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `theme/`      | CSS text (`TOKENS_CSS`, `PRESET_CSS`, opt-in dark `INK_CSS`, the opt-in theme-preview palettes `THEME_PREVIEW_CSS`), every class the components render (`COMPONENT_CLASSES`), the spacing scale (`SPACING_STEPS`, `SPACING_GAPS`, `findOffScaleSpacing`, `findPhysicalDirection`), the spacing guard an app registers as a test (`registerSpacingTests`, `guardFiles`, `guardRoot`, `DEFAULT_SKIPPED_DIRECTORIES`, `DEFAULT_SPACING_EXTENSIONS`), and Vite plugins (`preactThemeCss`, `requireComponentCss`, `npmSpecifiers`, `NpmVersionMismatchError`, `denoModuleIds`, `serviceWorker`, `buildIdOf`, `webManifest`, `buildWebManifest`), and a lint plugin for untranslated UI text (`TRANSLATED_ATTRIBUTES`, `rangeToLoc`, `default`) |
| `icons/`      | merged icon set: one component per glyph, all listed by the guide's icon gallery                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `ui/`         | `Stack`, `Cluster`, `Grid`, `Page`, `Section`, `Badge`, `Button`, `Table`, `DataTable`, `Dropdown`, `Combobox`, `Modal`, `Tooltip`, `Toastr` — and the rest                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `system/`     | `AccountMenu`, `AppShell`, `AuthForm`, `Calendar`, `ConflictChooser`, `InstallPrompt`, `MailedCodeStep`, `PushSettings`, `Rail`, `RailShell`, `SavedCopyNotice`, `SEOHead` + `head` store, `Shell`, `SiteFooter`, `SiteHeader`, `StateInit`, `SWUpdater`, `SyncStatus`, `UnsentChangesDialog`                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `charts/`     | server-rendered charts with browser tooltips (`LineChart`, `Bars`, `DonutChart`, `Kpi`), axis maths (`scales`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `cn/`         | `cn()` — class-name join + Tailwind conflict resolution; `join()` — the join alone                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `signals/`    | `buildModelStore`, `useUrlFilters`, `createThemeStore`, `createToastStore`, `patchSignal` — and the rest; no components                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `crud/`       | `CrudList`, `CrudEditor`, `AssociationEditor`, `DeletionValidation`, field rows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `map/`        | `LeafletMap` on Leaflet (`Map`, its deprecated alias) — its own package, so only an app that imports it resolves Leaflet; each language subpath of its catalog exports `default`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `ui-guide/`   | live component catalogue: an overview and one page per package behind a side navigation (`UIGuide`, `uiGuideRoute`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `server/`     | a website server with Fresh 2's API shape (`App`, `Context`, `HttpError`, `fsRoutes`, `staticFiles`, `Head`, `asset`), its browser half (`client`) and its Vite plugin (`vite`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `playwright/` | `playwrightBaseConfig()`, `expectNotCovered()`, `expectFitsInLanguages()` — the Playwright options and layout checks every app shares; imports nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `pages/`      | demo app (GitHub Pages site and the browser checks under `pages/checks/` and `pages/e2e/`), not published                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

## What belongs

Decisions already taken with the test in `AGENTS.md` ("What belongs in this library"):

- Kept: `Calendar`, the image lightbox, `SWUpdater`, `SEOHead` with its `head` store, and the theme
  logic in `signals/`.
- Removed as tied to one app: `TimeSlots` and `BookingSubmit` (its booking flow), `flattenRoutes`
  (its route table), and `Breadcrumb` (the breadcrumb data stayed in the `head` store; nothing
  generic was left in the visible component).
- Removed as a renamed copy of a generic component: `ConfidenceMeter`, which duplicated `Progress`.
- Removed because its implementation was not good enough to share: `CompareChart`.
- Brought back: the `ThemeToggle` button, now in `ui/` on top of `createThemeStore` from
  `signals/` (owner decision, 2026-10-02, #517). It had been removed while its logic stayed.

## Rules

- **Preact + Tailwind only.** No React.
- **No third-party component library.** No shadcn, Radix, Headless UI, Material, Chakra, Ark UI or
  React Aria — and no vendored copies of them. Components are implemented here, on our own stack,
  with roles, labels, keyboard handling and focus written by hand. Nothing mechanical enforces this;
  review does, and CI does not check it. Full policy, allowed set and the exact limits of the check:
  [`docs/no-third-party-components.md`](./no-third-party-components.md). What the policy rules
  out and why: [`docs/not-building.md`](./not-building.md).
- **Props and ports, not global stores.** Components take what they need; they do not import an
  app's state singleton.
- **One spacing scale.** Padding, margin and gap use only the steps `0 px 1 2 3 4 6 8 12 16`, no
  component carries an outer margin, and a page is laid out with `Page`, `Section`, `Stack`,
  `Cluster` and `Grid` and their named gaps: [`docs/spacing.md`](./spacing.md).
- **The icon gallery is the self-documenting piece** — a new icon appears in the catalogue with no
  maintenance.
- **Regenerate the class lists after a class change.** Every Tailwind class a package renders is
  listed in `theme/classes/<package>.ts`, one generated file per package, and
  `theme/component-classes.ts` joins them into `COMPONENT_CLASSES`. After adding or removing a class
  or a library import in any package, run `deno task --cwd theme generate`;
  `theme/component-classes.test.ts` names the package whose list is stale.
- **MIT.**

## Generated llms files

`llms/<package>.txt`, one committed file per published package, holds one tab-separated line per
export (name, kind, import specifier, summary), read from the exports, their first JSDoc sentences
and the README tables. Only `deno task release:bump` writes these files, and it deletes the file of
a package no longer published. They therefore list the exports of the last release, the ones an app
can install, and no other PR edits them or conflicts on them.

`infra/scripts/llms-txt.test.ts`, part of `check` and `guards`, builds the files in memory. It fails
on an export with no usable summary, on a search in `RECALL_SEARCHES` (`infra/scripts/llms-txt.ts`)
that finds nothing, and on a committed line without four fields. `deno task llms:check` runs the
first two alone.

The site build
(`pages/build.ts`) joins them with `readLlms` in `infra/scripts/llms-join.ts`: a header and every
package's lines become `<site>/llms.txt`, a header and every package README become
`<site>/llms-full.txt`. Neither joined file is committed. A package added since the last release has
no file in `llms/` yet, so the site serves its README and none of its exports until the next one.

## Component lists in the READMEs

`ui`, `system`, `crud`, `charts` and `map` list their components in their README, one line each,
between `<!-- generated:components:start -->` and `<!-- generated:components:end -->`. Parallel pull
requests that each add a line there would conflict, so a pull request that adds a component leaves
the list alone: `deno task release:bump` adds ``- `Name` (`subpath`):`` and the component's JSDoc
summary for each one missing, and changes nothing else. From then on the line is edited by hand: a
pull request that changes the props or notes of a listed component edits its line, and one that
removes a component removes its line.

`infra/scripts/export-lists.test.ts` fails on missing or repeated markers, a listed name that is not
a component of the package, and a wrong subpath, but not on a component the list leaves out.

## Relationship to other repos

- `spy4x/ts-libs` — framework-agnostic TypeScript, published on JSR as `@spy4x/*`. No workspace
  coupling: packages import `@spy4x/platform`, `@spy4x/time`, `@spy4x/validation`, `@spy4x/search`
  and `@spy4x/server` from JSR through one caret range each in the root `deno.jsonc`, so an app on
  a newer compatible ts-libs needs no new release of these packages.
- `spy4x/seed` — the SaaS app template, imports both.

## Naming policy

Three repos, not a monorepo. Third-party dependencies publish at the exact versions pinned here,
and the lockfile is committed. Sibling packages publish as caret ranges, which is why every package
is released at one version — see [`docs/publishing.md`](./publishing.md).

## Screenshots

Taken from a local build of the demo site by `deno task --cwd pages screenshots`, in the headless
Chromium the browser checks use, at 1280×800 and twice the pixel density.

![The UI package's page in the opt-in ink dark palette: the side navigation on the left, an On this page list of the page's sections and components on the right, and in the middle the Badge card, with its one-sentence description, its filled and outlined badges in every colour, and a props table below them.](screenshots/guide-ui-ink.png)

![The Charts package's page in the light palette: the Bars and DonutChart cards side by side, a bar chart of orders by plan and a donut of traffic sources, each with its description above and the Bars card's props table below, and an On this page list of the charts and their helpers on the right.](screenshots/guide-charts-light.png)
