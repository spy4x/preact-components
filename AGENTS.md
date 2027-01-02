# AGENTS.md — preact-components

Reusable Preact + Tailwind components, design tokens, icons and signals helpers, published on JSR
as `@spy4x/preact-<directory>`. A Deno workspace: one package per top-level directory. What each
package holds: the "Scope" table in [`docs/maintaining.md`](./docs/maintaining.md). `pages/` is the
demo site and the browser checks, and is not published.

**UI work:** read [`docs/design-rules.md`](./docs/design-rules.md) and
[`docs/choose-a-component.md`](./docs/choose-a-component.md) first. Open
`docs/design-language.md` only at the section they point to.

## Commands

```bash
deno task check   # check:all (fmt:check, lint, ts:check, test:run) in a heavy.sh slot; all must pass
deno task guards  # the repo-wide guards (sleeps, generated files, issue numbers), ~10 s; before review
deno task fix     # lint --fix, then fmt
deno test --no-prompt --allow-read --allow-env ui/button.test.tsx   # one test file
deno task llms:check   # every export has a usable summary; also in `check` and `guards`
deno task --cwd pages build && deno task --cwd pages verify --only=ui   # one package's browser checks
deno task --cwd pages verify --component=<name>   # one ui component's browser checks and specs
```

A few test files need more permissions; the `test:run` task in `deno.jsonc` lists them.

**Mutations.** Prove each `Mutation:` line with the narrowest run that guards it. A unit-tested
decision: the one-file command above, no build (about 2 s). A browser-checked one: one `build` per
mutated source file, then the narrowest of these, never the full `verify`. `--component=<name>`
covers `ui/` components only and takes the lowercase file name (`tag-input`): its checks in
`pages/checks/ui/` and its specs in `pages/e2e/ui/`. `--grep="<spec name>"` selects e2e specs only,
so it serves a `system/` component's specs. Any other check in `pages/checks/` runs only under its
package block: `--only=<package>`, such as `--only=system`. A mutation in `pages/e2e/`,
`pages/checks/`, `pages/verify.ts` or `playwright/` needs no rebuild: the build fingerprint skips
them. Run the full `deno task check` once, at the end.

## What belongs here

A component belongs here when a future project can reuse it, even if one app uses it today.
Business wording, one app's data model, or a renamed copy of something generic disqualifies it
(worked examples: `docs/maintaining.md`, "What belongs").

- Removing an export breaks apps: move every app that imports it onto a replacement first.
- This is a public repository: no private application's code, paths, file lists or vocabulary,
  and never a raw production URL.
  Known mentions are tracked in [#1928](https://github.com/spy4x/preact-components/issues/1928); do
  not remove one in an
  unrelated change. A project deleted before its components were extracted is not a source; do not
  name it.

## Adding a package

- A member joins or leaves `"workspace"` in `deno.jsonc` in the same change as its
  `<pkg>/deno.json`, never ahead of it. `name` is `@spy4x/preact-<directory>`; `exports` lists
  exactly the entry points that exist.
- An `imports` block only for a specifier the root import map lacks. Today `theme`, `system`, `map`
  and `pages` have one.
- Add the directory to `packageIds` or `helperPackageIds` (`ui-guide/registry-ids.ts`), or to
  `EXCLUDED_PACKAGES` (`ui-guide/coverage.ts`) with a reason, to `PUBLISHED_PACKAGES`
  (`infra/scripts/private-names.ts`), to the `jsr` list in `.ringmaster/release.json` (its test
  checks it against `PUBLISHED_PACKAGES`) and to `WORKSPACE_DIRECTORIES`
  (`pages/build-fingerprint.ts`; its test checks it against `deno.jsonc`).
- Add a row to the "Scope" table in `docs/maintaining.md`, a `deno add` line in `docs/usage.md`, a
  link in the README's "Packages" table and, for a package in `packageIds`, a "Components" section
  with empty list markers in its own README (as in `map/README.md`);
  `infra/scripts/export-lists.test.ts` checks all four.
- Every component (a PascalCase function) needs a card under `ui-guide/sections/`, or an entry in
  `COMPONENTS_WITHOUT_CARD` with a sentence saying why, which review challenges. Every helper is
  named in code in the package README (`` `clampProgress(value, max)` ``) with a line on what it
  does.

## Pull requests

One package per PR, plus the generated files and guide cards that package's change forces. Never
reformat or edit a directory another agent owns. Update the PR body after every significant change
with the decisions you made.

Branch types: `feat/`, `fix/`, `refactor/`, `chore/`, `docs/`, `style/`, `perf/`, `ci/`. A commit's
scope is the package directory or `deps`, omitted when repo-wide; its summary is lowercase.

Filing issues follows the global rule alone: one piece of work per issue, additions in a comment,
no list of proposed issues. One addition: findings that wait on the owner's answer go together in
one `needs-decision` issue, so they do not hold back the rest of their area.

## Checks

- Only `deno task release:bump` writes `llms/<package>.txt`, so parallel PRs never conflict on it.
  Any other PR leaves `llms/` alone, a new or removed package included; a branch that changed it
  restores it with `git checkout origin/main -- llms/`. Every export needs a JSDoc summary
  sentence: a test builds the files in memory and fails without one (`docs/maintaining.md`,
  "Generated llms files"). `release:bump` also adds new components to the README component lists: a
  PR that adds one leaves the list alone; one that changes or removes one edits or removes its line.
  `release:bump` also writes `CHANGELOG.md` from conventional commit subjects since the last `v*`
  tag and any `changelog.d/<slug>.md` notes, deleting the notes it used last. Other PRs leave
  `CHANGELOG.md` alone and add a `changelog.d/<slug>.md` file of "- " bullets (with no `#` heading)
  only when a commit subject is not enough, such as a breaking change or upgrade step;
  `infra/scripts/changelog.test.ts` rejects malformed note files.
- `publish:dry` refuses a dirty tree, so it is not in `check`; CI runs it after `check`.
- Heavy tasks (`check`, `pages` `verify` and `screenshots`, `demo-video`) go through
  `infra/scripts/heavy.sh`: they wait for a slot of the machine-wide limiter when the machine has
  one, and run plainly elsewhere (CI).
- `check`, `fmt` and `fmt:check` run on the Deno version CI pins (`infra/scripts/pinned-deno.sh`),
  downloaded once into `~/.cache/deno-pinned/<version>/`, because another `deno fmt` version
  formats some files differently.
- **Behaviour needs a browser check.** String-render tests never run an effect, a ref, a key press,
  a focus change or a timer. A new browser check, or one you edit, is a Playwright spec with
  axe-core in `pages/e2e/<package>.spec.ts`, or in `pages/e2e/ui/<component>.spec.ts` for a `ui`
  component; untouched ones stay in `pages/checks/`. Read
  [`pages/README.md`](./pages/README.md), "Writing a browser check", first. `build` before
  `verify` after any change outside the verify-only files ("Mutations" above); `--static` and
  `--only` are not full runs. On a busy machine run the full run in parts
  (same file, "Running a full run in parts").
- CI: Woodpecker (`.woodpecker/woodpecker.yml`) runs `check` and `publish:dry` on every ready PR
  and every push to `main`, and scans a ready PR's commits for secrets; a `[WIP]` title prefix runs
  only `check` (`.woodpecker/wip.yml`). GitHub Actions (`.github/workflows/browser.yml`) reports the
  one check `browser`. It runs the build and the browser checks (`verify-ui`, `e2e` in eight shards
  and `verify-rest`) only on a PR, `[WIP]` included, that changes sign-in, payment or migration
  code (`infra/scripts/browser-plan.ts`), so run an ordinary PR's browser specs locally
  (`pages/README.md`). A `v*` tag runs all ten parts, and the tag build publishes only after that
  run passed. A push to `main` runs all ten parts; a running run finishes, and only the newest
  waiting one is kept, so a commit replaced while waiting ends as `cancelled` and is not tested.
  Woodpecker's `nightly` and `hourly` crons run the other checks on `main`.
  A separate cron (`.woodpecker/nightly-check.yml`, `infra/scripts/nightly-check.ts`)
  checks the latest `nightly` run from outside the pipeline and alerts on ntfy if it failed, was
  killed, is missing, or is older than 26 hours, and alerts the same way when GitHub's browser run
  of `main` is red or missing. GitHub Actions deploys to Pages a `main` commit that
  passed both, daily or by hand (`pages/README.md`, "Deploy").

## Releases

Every package is published at the same version, together, so a sibling's caret range resolves to
the set published with it. A change that can break an app bumps the major. Steps:
[`docs/publishing.md`](./docs/publishing.md). Before the tag, run `deno task private-names` with
`private-names.txt` from the owner's private memory repository
([`docs/pre-publish-checks.md`](./docs/pre-publish-checks.md)).

## Code style

The global TS style applies, with two overrides: double quotes, backticks only for interpolated or
multi-line strings; and an explicit `throw` on any missing required value, not only env. A new
dependency needs a reason in the PR.

## Component rules

**Props and ports, not global state.** A component gets everything through props or a port (a
callback or interface) from the caller. It never imports an app's state singleton, a module-level
`signal()` holding app data, or ambient context the host did not hand over.

- Local, purely visual state (open/closed, hover, input draft) may live inside the component.
- Application state arrives as props or as a signal the caller created and passed in.
- Persistence, routing and auth are ports: `onSubmit`, `navigate`, `currentUser`.
- Stay server-renderable: touch `document`/`window` only in an effect or event handler.

**Local state is `useSignal`, not `useState`.** Convert existing `useState` only in a change that
already touches that component. `useRef` stays for DOM handles and timers, `useEffect` for DOM
lifecycle work. Never write a signal during a render: reading `.value` subscribes, so the write
re-renders forever. Write it in a handler, an effect, or a callback one of them set up.

**An input that keeps its own state reads the field on mount.** Preact keeps the text a person typed
before hydration and fires no `input` event for it, so state that starts empty misses that text.

**Spacing.** Padding, margin and gap use only `0 px 1 2 3 4 6 8 12 16`, never an arbitrary value.
`infra/scripts/spacing-scale.test.ts` catches classes, arbitrary spacing properties and
`--spacing()` calls; review holds raw CSS, inline `style`, runtime class names and `theme()`. A
component's root carries no margin: the parent's gap spaces siblings (`Page`, `Section`, `Stack`,
`Cluster`, `Grid`). See [`docs/spacing.md`](./docs/spacing.md).

**The `crud/` data contract** (details in `crud/README.md`): rows are never deleted but carry
`deletedAt`, set and cleared by an optional archive checkbox in the normal update, and the list
filters active from archived. The store is shaped like `buildModelStore` (`CrudListStore` and
`CrudEditorStore` in `crud/store.ts`). `canChange?: () => boolean`, a function from the app,
decides who may edit; `CrudList` takes `canAdd?: () => boolean` the same way.

**Labels.** Every user-visible string has an English default and a prop that overrides it. The
exception is a name only the caller knows, such as an icon-only trigger's accessible name: a
required prop. The overrides go in one `labels?: { ... }` object, which `useLabels` (`ui/i18n.tsx`)
resolves field by field, so a caller translates every component the same way. A component with flat
`somethingLabel?: string` props moves them into `labels` only together with another breaking change
to it, keeping each flat prop as a deprecated alias for one major.

**Every change updates the UI guide.** A new or changed component updates its `ui-guide/` card in
the same PR (a new prop gets a demo, a changed default changes the snippet); a new or changed helper
or hook updates its README line. `deno task test` checks that they exist; review checks that they
are accurate.

**Validation: arktype only.** No zod, valibot or hand-rolled validators.

## Dependencies

**Pin exactly: never `^`, `~` or a floating tag.** A version bump is its own `deps` commit. The
exception: `preact`, `preact/`, `@preact/signals`, `@preact/signals-core` and the `spy4x/ts-libs`
packages (`@spy4x/platform`, `@spy4x/time`, `@spy4x/validation`, `@spy4x/search`,
`@spy4x/server`) in the root
`deno.jsonc` are caret ranges, because `deno publish` copies import-map values into published
imports and an exact pin made apps load a second copy. This must print nothing:

```bash
grep -rnoE '"(npm|jsr):[^"]*[\^~]' --include='deno.json' --include='deno.jsonc' . |
  grep -vE '^(\./)?deno\.jsonc:[0-9]+:"(npm:/?(preact|@preact/signals|@preact/signals-core)|jsr:/?@spy4x/(platform|time|validation|search|server))@\^$'
```

Pins live in the root import map and in the `imports` blocks of `theme`, `system`, `map` and
`pages`. Matching pins with `spy4x/seed` and `spy4x/ts-libs` is checked by hand:
`grep -oE '"(arktype|preact|@preact/signals)@[0-9][^"_]*' deno.lock` in each repo. Pinning and the
allowed dependencies are held by review, not CI:
[`docs/no-third-party-components.md`](./docs/no-third-party-components.md).
