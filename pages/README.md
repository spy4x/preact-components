# `pages/` — the public demo deployment

The live catalogue on GitHub Pages: **<https://ui.antonshubin.com/>**

Anyone can open that URL and touch every component — no clone, no build, no local setup. It is the
"try before you adopt" surface for the library, and the fastest way to show a component to someone in
a chat or an issue thread.

This directory is **demo infrastructure, not library code**. Nothing in it is published, nothing in it
is imported by a package, and it adds no dependency to the root `deno.jsonc` import map: it is a
workspace member only so it can import its sibling packages the way an app does.

## What runs at that URL

| Piece             | Where it comes from                                                                                                   |
| ----------------- | --------------------------------------------------------------------------------------------------------------------- |
| The catalogue     | `UIGuide` from `@spy4x/preact-ui-guide`, unmodified — its navigation, one page at a time, and the deep links          |
| The host page     | `src/app.tsx` — the colour-scheme and accent switches, and the address, version, author and tiles handed to the guide |
| The styles        | `theme/tokens.css` + `theme/preset.css`, compiled by Tailwind into one stylesheet                                     |
| The interactivity | `src/+main.tsx`, one Preact island that hydrates the prerendered markup                                               |

Static files only. `index.html` ships the whole catalogue prerendered, so it reads with JavaScript
off; the island is what makes the dropdowns open, the switches toggle, the icon filter filter, the
usage blocks copy, the toasts fire and the deep links scroll.

`?dir=rtl` before the hash, as in `/?dir=rtl#/ui`, sets `dir="rtl"` on the page once the island
loads, so every demo can be checked mirrored, the way an Arabic page lays it out.

## Files

| File                      | Contents                                                                                                  |
| ------------------------- | --------------------------------------------------------------------------------------------------------- |
| `build.ts`                | Type-checks, compiles the stylesheet, bundles the island, prerenders, writes `dist/`                      |
| `styles.css`              | The app-order stylesheet an app writes, plus the `@source` rules the scanner reads                        |
| `verify.ts`               | Asserts the artefact's shape, then drives the built page in headless Chromium                             |
| `checks/`                 | One browser-check file per workspace package, plus the shared `Devtools`/`check` harness                  |
| `e2e/`                    | Playwright specs, one `<package>.spec.ts` per package that has one, and `runner.ts`; new checks go here   |
| `screenshots.ts`          | Writes the guide pictures in `docs/maintaining.md` and the social preview to `docs/screenshots/`          |
| `serve.ts`                | Static server that mounts `dist/` at the deployed base (`deno task preview`)                              |
| `src/app.tsx`             | The host page — the app shell this library deliberately does not ship                                     |
| `src/accent-switch.tsx`   | The header's accent switch: writes `--color-primary`/`--color-accent` on `:root`, as an app would (#380)  |
| `src/+main.tsx`           | The island: `hydrate(<App />, #root)`                                                                     |
| `src/prerender.tsx`       | The server half: `renderToString(<App />)`, same component                                                |
| `src/document.tsx`        | The HTML document template, including the pre-paint colour-scheme script and the route echo               |
| `src/deep-link.ts`        | Fragment ⇄ component mapping (`#toggle-switch` ⇄ `ToggleSwitch`); the slug rule is `ui-guide/routes.ts`'s |
| `src/route-echo.ts`       | Emits the route table into the document and reads it back out, validated with `arktype`                   |
| `src/tailwind-sources.ts` | Rewrites the `@source` entries Tailwind hands back into what its scanner resolves                         |
| `src/map-page/`           | `map-demo/index.html`: `Map` rendered on the server, and the island that hydrates it                      |
| `src/site.ts`             | Base path, origin, title, description, favicon                                                            |
| `dist/`                   | The artefact. Gitignored, and excluded from the repo's fmt/lint/type-check walk                           |

## Commands

```bash
deno task --cwd pages build      # → pages/dist: index.html, assets/main.<hash>.{js,css}
deno task --cwd pages verify     # static checks, then the browser checks
deno task --cwd pages preview    # serve the built directory at /
deno task --cwd pages screenshots  # retake docs/screenshots/ from the built directory
```

`verify` and `screenshots` run through `infra/scripts/heavy.sh`: they wait for a slot of the
machine-wide heavy-task limiter when the machine has one, and run plainly elsewhere (CI).

`verify` first refuses an argument it does not know, and exits naming it: a typo such as
`--ony=ui`, or `--component tag-input` with a space in place of `=`, would otherwise start the full
run (`pages/verify-args.ts`).

Before anything else, `verify` refuses a `dist/` that was not built from the working tree it is
running against: `build.ts` writes a fingerprint of every source the build reads into
`dist/.build-hash`, and `verify` recomputes it and compares before the static phase or the browser
touches anything. A missing or mismatched fingerprint fails as one named check and exits — run
`deno task --cwd pages build` and try again. This is what catches a `dist/` left over from before a
rebase or a branch switch (#280); `pages/build-fingerprint.ts` documents exactly what is hashed.
The files `verify` reads straight from source and the build never does — `pages/e2e/`,
`pages/checks/`, `pages/verify.ts` and `playwright/` — are left out, so editing one needs no
rebuild.

`verify` needs a Chromium binary (it looks for `chromium-browser`, `chromium`, `google-chrome`,
`google-chrome-stable`, `chrome`, or `$CHROME_PATH`). **Not finding one is a failure:** the run
records a failed check and exits non-zero, because the browser phase carries every assertion about
behaviour the markup cannot show, and a run that quietly dropped it reported green for code nothing
had executed. A `$CHROME_PATH` that does not run fails the same way, and says the configured path
did not run rather than falling back to some other browser on the machine.
`deno task --cwd pages verify --static` is the one explicit way to leave the browser phase out,
the Playwright specs included.

### Running one block alone

`deno task --cwd pages verify --only=system` restricts the browser phase to one workspace package's
own checks — `--only=system,ui` for more than one, and `--only=e2e` for the Playwright specs under
`e2e/`, all of them. It exists because reproducing a flake that only
shows up when the other blocks are _not_ run first needs the other blocks left out, and before
`#253` the only way to do that was to hand-edit `PACKAGE_BLOCKS` in `pages/verify.ts` and revert it
afterward; three separate reviews had already done exactly that.

One filtered run is never a substitute for a full run, and the output says so loudly: a
filtered run's very last printed line reads `FILTERED: ran <blocks>, left out <blocks>` — passed to
`report()` as its `note`, so it prints after every check line and the summary, not somewhere earlier
a reader could mistake for part of the run's setup. An unknown block name
is a failed check (`--only names only known package blocks`) rather than a run that silently did
less than it was asked — `pages/checks/harness.test.ts`'s `selectBlocks` cases cover that and the
ordering and de-duplication `pages/verify.ts` relies on.

### Running a full run in parts

A full run is every block. It may be one command or these three, which together run every block
exactly once:

```bash
deno task --cwd pages verify --only=ui
deno task --cwd pages verify --only=e2e
deno task --cwd pages verify --except=ui,e2e
```

`--except` runs every block but the ones it names, so a block added later lands in the third part
without anyone listing it. An unknown name, an empty list, a list that names every block, and
`--only` together with `--except` are each a failed check. Each part starts its own browser and has
its own limits (see "How long a run may take"), repeats the static phase and the startup checks,
and ends with its own `FILTERED:` line. All three green is a full run; one or two are not.

CI runs `ui` and the nine blocks as one part each, and `e2e` as eight shards
(see "Shards of the e2e part" below). They run in parallel on a pull request and one at a time
on nightly runs and the first hourly run for each commit on `main`.
On a workstation, use the parts when other browser runs share
the machine: run them one after another, or side by side in three terminals. One command is still
fine on a quiet machine.

Why the split (#696): as one command the run took 779s of the 900s ceiling in CI on 2026-10-11, and
on a busy workstation it was stopped at 900s with `e2e` not done. In parts, measured from 2026-10-12
to 2026-10-14 with 1,321 checks (662 in `ui`, 171 in `e2e`, 488 in the other nine blocks, the
startup checks counted in each):

| Where                                                        | `ui`                | `e2e`            | The other nine blocks    |
| ------------------------------------------------------------ | ------------------- | ---------------- | ------------------------ |
| CI, the `verify` step, before                                | 385s                | 390s             | 235s                     |
| CI, the `verify` step, after                                 | 324s                | 378s             | 246s                     |
| 16 cores, load average 76 to 106, side by side, before       | 787s, one check red | not done at 900s | 430s, stopped in `theme` |
| 16 cores, load average 28 to 99, one or two at a time, after | 728s, 612s          | not done at 900s | 586s, 428s, 442s         |

"Before" and "after" are two fixes:

- The `theme` block stopped at its accent sweep with
  `Runtime.evaluate did not answer within 15000ms`, in every run on the busy workstation. The sweep
  set 56 accents on `:root` inside one DevTools call, and each one restyles the whole catalogue,
  about 7,400 elements: 21 seconds at a load average near 100, and 33 with the frame it awaited
  after each accent, against 4 in CI. It is one call per hue now, with no frame, which by that
  measurement is about 3 seconds a call under the same load.
- The `ui` block waited 20 seconds twice for a load event that could not come. After a no-script
  check it went back to the catalogue with `Page.navigate`, but the address differed from the
  current one by its hash at most, so the browser stayed in the same document and loaded nothing.
  One of the two then polled 10 seconds for hydration before the reload that did the work. These
  were the 31s and 20s steps, the two longest of the run; `navigateAndLoad` in
  `pages/checks/harness.ts` reloads when the browser's answer names no new document.

Load slows the parts unequally. `ui` and the nine blocks spend most of their time in real timers
and waits, so a load average near 90 about doubles them. `e2e` loads and hydrates a fresh page for
each spec, which is processor work, and load slows it far more: of its 171 checks, 100 had passed
at 900s at a load average of 83 to 99, 126 at 36 to 50, and 157 at 28 to 31, against all 171 in
378s in CI. A few specs also ran past the runner's own limits there (10s for an action, 60s for a
spec). One more run of the nine blocks, 493s, ended with one check red in `system`: a read met
`Inspected target navigated or closed`.

So `e2e` runs four specs at a time now, each still in a context of its own (#696). Measured on
2026-10-16 in CI and 2026-10-17 on the same 16 cores. The part had 158 specs before and has 180
now, because each page's axe scan became two specs (see "A Playwright spec"); the check counts
below include the startup checks every part runs.

| Where                                                      | `e2e`                                  | The run beside it     |
| ---------------------------------------------------------- | -------------------------------------- | --------------------- |
| CI, the `verify` step, one spec at a time (`main`, 10-16)  | 462s                                   | —                     |
| CI, the `verify` step, four at a time                      | 302s, 287s                             | —                     |
| load average 20 to 31, alone, one spec at a time           | not done at 900s, 173 of 177 checks ok | —                     |
| load average 32 to 54, alone, four at a time, one axe scan | 483s, both `ui` page scans past 60s    | —                     |
| load average 30 to 37, four at a time                      | 398s, 215/215                          | the nine blocks, 364s |
| load average 17 to 22, four at a time                      | 318s, 215/215                          | `ui`, 434s, 661/661   |

One spec at a time, a spec spent about 3.4 of its 6.6 seconds opening its context and loading and
hydrating its page, at a load average of 20 to 31; four at a time overlap that wait. The `ui`
page's axe scan took 46 to 53 seconds alone at a load average near 40, too close to the 60-second
limit once specs share the processor, and the contrast rule was about half of it; split in two,
the longest spec took 32 seconds at a load average of 30 to 37.

#### Shards of the e2e part

`--e2e-shard=<index>/<count>` runs one shard of the `e2e` block's specs (#975):

```bash
deno task --cwd pages verify --only=e2e --e2e-shard=1/8   # and 2/8 … 8/8, as CI runs it
```

The specs are dealt out by their place in the run order, one to each shard in turn
(`pages/e2e/shard.ts`), so the split is the same on every run and the shards `1/n` to `n/n`
together run every spec exactly once. Each shard is a run of its own: its own browser, its own
limits, the static phase and startup checks again, and a `SHARDED:` line after its `FILTERED:`
line. A value that is not a shard, a shard passed to a run without the `e2e` block, and a shard
with no spec are each a failed check. `pages/e2e/shard.test.ts`, part of `deno task check`, fails
when `.woodpecker/woodpecker.yml` leaves a shard out, lists one twice, or runs `e2e` anywhere
unsharded, and `infra/scripts/browser-plan.test.ts` fails when the parts GitHub runs
(`infra/scripts/browser-plan.ts`) differ from the nightly's.

Why: as one step the `e2e` part took 506 to 732 seconds on a quiet agent and ran past its
900-second ceiling whenever other pipelines shared the agent (pipelines 2696, 2797, 2807, 2819).
Measured on 2026-10-23 on 16 cores at a load average of 2 to 9, with 442 specs:

| Run                       | Time                | Checks                                                                             |
| ------------------------- | ------------------- | ---------------------------------------------------------------------------------- |
| `--only=e2e`, unsharded   | 334s                | 482: 442 specs and 40 static and startup checks                                    |
| `--e2e-shard=1/4` … `4/4` | 88s, 100s, 97s, 97s | 151, 151, 150, 150: 111, 111, 110, 110 specs and 40 static and startup checks each |

Why eight (#1830): with 1058 specs, a shard of four took 672 to 981 seconds in green CI runs
(pipelines 5207, 5231) and ran past the 30-minute ceiling in 11 of the 13 runs that reached e2e
from pipeline 5162 to 5251, while 58 pipelines were queued on the agent. Those shards were slow,
not stuck: pipeline 5251's first shard had 289 of its 299 checks done when the ceiling stopped it.
The `ui` and `rest` parts of the same runs finished in 364 to 648 seconds. Eight shards halve each
step's work, so at that load a shard needs about half the ceiling, and the ceiling and the
150-second limit still stop a stuck shard. Each extra step costs about 25 seconds of startup
before its first spec.

### Running under load

A check that waits a fixed time, or reads before the component has finished, passes on an idle
machine and fails on a busy one — on correct code. CI runners are sometimes busy, so a reviewer
should be able to make the page slow on purpose (#269). There are two ways, and the first is the
one that finds things:

```bash
deno task --cwd pages verify --cpu-throttle=6
```

runs the page's main thread six times slower through Chromium's own CPU throttling, the same on
every machine, and multiplies the browser phase's limits by the same rate (see "How long a run may
take" below). Its last line starts `THROTTLED:`; CI never passes it. A full run at `6` took six
minutes here.

The second loads every core of the machine, with its own deadline and a cap on its processes, while
full runs go on in another terminal, noting `uptime` with each:

```bash
systemd-run --user --scope --quiet -p TasksMax=100 timeout 1200 stress-ng --cpu 0 --timeout 1100s
uptime && systemd-run --user --scope --quiet -p TasksMax=500 -p MemoryMax=8G timeout 1800 deno task --cwd pages verify
```

On a 16-core machine that holds the load average near 20. It is what the issue asked for, and it is
worth running, but it is weak: ten full runs of unchanged code at load averages of 20 and 65 all
passed, while throttled runs found failures on the first try. A check that fails under either is a
check to fix, not to re-run: poll on the state it asserts, read in the same evaluate as the action,
or measure a duration with the page's own clock.

To prove such a fix, run the one spec many times instead of whole blocks:

```bash
deno task --cwd pages verify --grep="user-menu link" --repeat=20
```

`--grep` keeps only the e2e specs whose name contains the text, ignoring case, and leaves every
other block out; with `--component` it narrows that component's specs. `--repeat` runs the kept
specs that many times, four at once as always, and records each run as its own check. Add
`--cpu-throttle` to repeat them under load. The last line says the run was filtered and repeated.
A text that matches no spec, or `--grep` with `--only` or `--except`, is a failed check.

This is also the repository's browser test path, and CI runs it. On a pull request into `main`,
`.github/workflows/browser.yml` asks `infra/scripts/browser-plan.ts` which parts to run and
reports them as the one check `browser`, which is green only when every part that had to run
passed. A `v*` tag runs all ten parts and every spec the same way, and the tag build publishes only
after that run passed ([publishing](../docs/publishing.md)). Woodpecker
(`.woodpecker/woodpecker.yml`) runs `deno task check` and `deno task publish:dry`
on every ready pull request and every push to `main`. It repeats the build and all ten parts every
night and on the first hourly run for each commit on `main`. See the
[workflow](../.woodpecker/woodpecker.yml) to set up or disable the hourly cron.
Only nightly failures send an ntfy alert. A push to `main` runs no browser check
because its pull request already did. Both run them in Playwright's image, which ships Chromium. The
Pages deploy takes only a commit whose nightly or first hourly run passed ([Deploy](#deploy)).

The planner skips every browser job when a pull request only changes Markdown, top-level server
TypeScript, `llms/*.txt`, unit tests, or package `deno.json` files that equal the base branch's
copy except for their single `"version"` line (`infra/scripts/version-only.ts`). Any error or extra
change in a `deno.json` runs all ten parts.

PRs confined to discovered Playwright spec files (top-level or `pages/e2e/ui/*.spec.ts`, plus
harmless files) skip both DevTools steps and run only those spec files in `1..8` shards sized to
their share of all spec files. Changes to the runner or `pages/e2e/ui.spec.ts` run all ten parts.

For component and guide-section PRs, both DevTools parts keep running in full and the `e2e` shards
(`1..8`, sized to the affected spec files plus one slot for the smoke set) run only the specs the
changed files can affect (`infra/scripts/affected-specs.ts`, `pages/e2e/select.ts`). Each shard
prints the count and the reason, such as
`e2e specs chosen: 155 of 1508: ui/windowed-table.tsx and 21 modules that import them, plus the smoke set`:

| Changed file                                               | Specs that run                                                                                                                                                  |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A spec file (`pages/e2e/*.spec.ts` or `pages/e2e/ui/*`)    | Its own (no smoke set when only spec files and harmless files changed)                                                                                          |
| A source file in `ui`, `charts`, `crud`, `map` or `system` | Those named after it or after a module that imports it, those of guide sections that render it, those that name one of their components, and `ui-guide.spec.ts` |
| `ui-guide/sections/*.tsx`                                  | Those named after a component it imports, those that open its cards, `ui-guide.spec.ts` and `theme.spec.ts`                                                     |
| `*.md`, `server/*.ts`, `llms/*.txt`, `*.test.ts(x)`        | None (all browser jobs are skipped when nothing else changed)                                                                                                   |
| Package `deno.json` with only `"version"` changed          | None (all browser jobs are skipped when nothing else changed)                                                                                                   |
| Anything else, a deleted file, or a source no spec covers  | All ten parts and every spec                                                                                                                                    |

For narrowed component and section runs, the smoke set (`pages.spec.ts` and the first spec of each
guide page) always runs with them, and unchanged specs fill an otherwise empty shard. Nightly and
unsharded runs keep every spec, and `verify-ui` and `verify-rest` are never narrowed.

### How long a run may take

`verify` stops its browser phase on either of two limits, and names the block it was in and the
last check that finished:

- **No progress for 150 seconds**: no check finished and no block started. This is the limit a hang
  meets, so a hung run dies about 150 seconds after its last check, however many checks came
  before. It bounds the gap between two checks, not the run, so adding checks does not move it.
- **30 minutes for the whole phase**, however steadily it records checks: a backstop for a run that
  never stops. A full run as one command came to 13 minutes in CI and crossed the 15 the ceiling
  was then on a busy workstation (#696), which is why a full run can be split: each part has the
  whole ceiling (see "Running a full run in parts"). It became 30 minutes (#979) when e2e shards
  that take 250 to 810 seconds in a green run were stopped at 900 seconds, still finishing checks,
  on CI agents at a load average of 15 to 25: pipeline 3733's first shard had 203 of its 213
  checks done. A hang never needs the ceiling, since the 150-second limit above stops it first.

Both are multiplied by `--cpu-throttle`, and so is the 15-second budget a single DevTools call,
or a wait for one DevTools event such as a page load, gets when its caller names none. Each launch
attempt keeps its own 30-second deadline.

How they were sized (#466), when the suite had 715 checks, on a 16-core machine with other lanes
running `verify` alongside, the load average noted at the start and end of each run:

| Run                                    | Load average | Browser phase                                            | Longest gap between two checks |
| -------------------------------------- | ------------ | -------------------------------------------------------- | ------------------------------ |
| unthrottled, before this change        | 2.4 → 12.5   | stopped at 300s, 313 of the `ui` block's 318 checks done | 6.6s                           |
| unthrottled                            | 15.2 → 11.3  | 316s, 715/715                                            | 6.5s                           |
| `--cpu-throttle=4`, before this change | 14.5 → 12.9  | 485s; `theme` stopped when one call ran past 15s         | 15s                            |
| `--cpu-throttle=4`                     | 11.3 → 15.4  | 542s, 715/715                                            | 24s                            |

The longest single step then, a theme contrast sweep, took 24 seconds at a throttle of 4 (it is
seven shorter calls now, #696); 90 seconds was about fourteen times the longest unthrottled gap and
also covers the slowest browser start (two 30-second launch attempts, then hydration). It became
150 seconds when a spec's own limit grew from 60 to 120 seconds (#979). The ceiling
was about three times the unthrottled phase under load. The `ui` block was the largest (318 checks,
134s unthrottled, 204s at a throttle of 4), but no one check in it is slow: the KanbanBoard checks
took 7s together, and the time is spread over real timers and smooth scrolls. The old single
five-minute limit was simply smaller than a full run under load.

Where they stand on 2026-10-17, with three parts that each get the whole ceiling: in CI the
longest part, `ui`, takes about 330s, well under half of it. At a load average of 80 to 90 the
`ui` part took 728s, four fifths of the ceiling (2026-10-14). `e2e`, which did not fit in it at a
load average of 20 to 31 when it ran one spec at a time, took 398s at 30 to 37 beside another part
once it ran four at a time. It later ran past the ceiling in CI when other pipelines shared the
agent, and ran as four shards (#975), then eight (#1830). The tables in "Running a full run in
parts" have every time.

When a run stops on either limit, read the named last check before raising a number: a stall
after a check that usually takes a second is a hang to fix, not a limit to widen.

A browser that dies mid-run fails the run, naming the last check that passed. Teardown also runs on
SIGINT, SIGTERM and SIGHUP: it closes the browser over DevTools, then kills only processes whose
command line carries this run's exact `--user-data-dir`. Chromium's crash-reporter processes carry
no profile argument; they exit on their own shortly after the browser.

## Writing a browser check

Unit tests that render to a string check HTML without running effects. Tests that mount a component
can run effects, as in the [draft lifetime tests](../crud/crud-editor.test.tsx). Behaviour still
needs a browser check, including keyboard input, focus changes, refs and timers.

**A new check, and an existing check you edit, is a Playwright spec under `e2e/`; accessibility is
checked with axe-core** (owner decision, 2026-10-10, #667). The checks under `checks/` run on a
DevTools client written by hand; they stay there, untouched, until someone has a reason to edit
one, and then that check moves to a spec. Nothing is moved for its own sake.

### A Playwright spec

- **Where.** `e2e/<package>.spec.ts`, one file per package, created with the package's first spec
  — `e2e/ui-guide.spec.ts` for the guide as a whole. A `ui/` component's specs go in
  `e2e/ui/<component>.spec.ts`, which `e2e/ui.spec.ts` imports. The runner reads the directory, so
  every `*.spec.ts` file there runs; a file that exports no spec fails the `e2e` block.
- **Shape.** A file exports `specs`, a list of `Spec` (`e2e/runner.ts`): a name that says what is proven, the
  guide page to start on, the palette, and a `run(page)` that throws when the behaviour does not
  hold. The runner opens that page in a fresh browser context, waits for hydration, and records
  one check per spec. A spec that throws, takes over 120 seconds with its context's opening, or
  whose context takes over 20 seconds to close, is one failed check, and the specs after it still
  run (`e2e/spec-deadline.ts`).
- **Side by side.** Four specs run at once, each in its own context, so nothing a spec leaves
  behind (storage, cookies, a service worker, a viewport, emulated media) reaches another; the
  checks are recorded in spec order all the same (`e2e/ordered-pool.ts`). A spec shares the
  processor with up to three others.
- **Waiting.** Use locators and let them wait: `locator.click()`, `locator.waitFor()`,
  `locator.filter({ hasText })`. No hand-written sleeps or polling loops. A wait to prove that
  nothing happens uses `hold` from `checks/harness.ts`, which grows with `--cpu-throttle` and the
  host's load, or `holdMs` for the same wait inside an `evaluate`; `poll` from the same file, or
  `PAGE_UNTIL` inside an `evaluate`, replaces a loop. `no-sleeps.test.ts` fails on a fixed sleep
  in `e2e/` and in `checks/`. The dependency is `playwright-core`, which has no `expect`; a state
  is asserted by waiting for a locator that matches only in that state, such as
  `toggle.and(page.locator('[aria-checked="true"]'))`.
- **Accessibility.** `e2e/ui-guide.spec.ts` runs axe's default rule set on every guide page, in
  the light and the dark palette, once the page's late content is drawn (the Map's tiles). Each
  page and palette is two specs, the contrast rule and every other rule, because the whole scan of
  the `ui` page came too close to a spec's 60 seconds under load (#696). The `ui` page's other
  rules are split again into `region`, the ARIA rules and the rest (`SPLIT_FURTHER`): that scan
  alone still ran past 60 seconds in CI. The `ui` page's contrast scan is split by part of the
  page (`CONTRAST_PARTS` in `e2e/ui-guide-parts.ts`, #1052): two runs of the display cards, two
  pairs of sections and the rest of the page, which takes whatever no part names. With eight
  specs at once at a fourfold CPU throttle, as two shard lanes on one agent, the whole scan took
  55 to 58 seconds and each part 13 to 19. Each part holds its share of the page's known counts,
  and `e2e/page-parts.test.ts` fails when a part names a section or card the page does not draw,
  or when one falls in two parts.
  `KNOWN_VIOLATIONS` there holds, for each page, rule and palette, how many elements failed when
  axe first ran. More failing elements than that fails the spec, and so do fewer, so a fix lowers
  the number with it and the list only shrinks. axe reports what it cannot decide as
  "incomplete": `KNOWN_INCOMPLETE` holds, per page, rule, reason and palette, how many such
  elements are known, and one it does not know fails the spec. That count is a ceiling, since
  whether axe can decide on an element hangs on font metrics: fewer does not fail. The demo
  stage's dotted background is taken off before the scan, so the text on it is measured. A
  further spec per page forces `:hover` on every hovered row and measures the contrast rule on
  the rows that repaint, in the light, dark and ink palettes. Nothing that opens (a dialog, a
  menu, a toast) is scanned; for one component's markup, call `axeCleanIn(page, selector)`
  (`e2e/axe-clean.ts`) in that package's spec. It takes the dots off too, and fails when axe could
  not decide or did not measure colour contrast there. `e2e/axe-builder.test.ts` fails on a new
  direct `new AxeBuilder` call anywhere else; its `LEGACY` list holds the older ones until #1924
  moves them.
- **How they run.** As the last block of `verify`'s browser phase, named `e2e`, after the blocks
  under `checks/`. Playwright attaches to the Chromium `verify` already launched
  (`connectOverCDP`) and uses the same preview server, so there is no second browser, nothing is
  downloaded, and `verify`'s deadlines, teardown and signal handling cover the specs too.
  `--cpu-throttle` slows the specs' pages and stretches their timeouts as well.
- **Build first** and **mutations**: as in the next section.

### A check on the DevTools client

Everything from here to "How a build works" is about the existing checks under `checks/`. Read it
to understand one of them; a new check does not use these helpers.

- **Where.** A check goes in its package's own file under `checks/` — `checks/ui/<component>.ts`
  for a `ui/` component, run in the order `checks/ui.ts` lists, `checks/system.ts` for a `system/`
  one — never in `verify.ts`, which keeps the static
  phase and the browser startup and calls every package's file in one fixed order. Every package
  the catalogue demonstrates has a file, even an empty one, so a first check touches nobody else's
  file; `cn/` has none, as nothing in it can be driven. The shared helpers (`check`, `poll`,
  `pressKey`, `centreInView`, `settledScroll`, the `Devtools` session) live in `checks/harness.ts`;
  import them, never redefine them.
- **Coverage is the files.** No document lists which components are covered: read the names
  passed to `check(...)` in the package's file, and the spec names in `e2e/`. A component with no
  check in either is unproven.
- **Build first.** Run `deno task --cwd pages build` before `verify` after any change to a file the
  build reads; `verify` refuses a stale `dist/` (see "Commands"). A change only to `playwright/` or
  to non-build files under `pages/` (`e2e/`, `checks/`, `verify.ts`, `launch.ts`, `serve.ts`,
  `screenshots.ts`, tests outside `pages/src/`) needs no rebuild.
- **Mutations.** Prove a mutation in its own throwaway worktree, at a path no other run uses, and
  never rebuild a worktree while a `verify` is still running against it. Use the narrowest run:
  one `build` per mutated source file (none for a mutation in a spec or a check), then
  `verify --grep="<spec name>"` or `--component=<name>`, never the full `verify`.

### Keys and focus

- Chromium activates a focused button on Enter only when the key-down carries `text: "\r"`.
  `pressKey(devtools, "Enter")` sends it, so it acts like a real Enter press (#261). Space needs no
  `text` field.
- A key press that must trigger the browser's own action (activating a button) goes through
  `Input.dispatchKeyEvent`: a synthesised `KeyboardEvent` is untrusted, so the browser does not act
  on it, though the page's own listeners still receive it.
- `Input.insertText` delivers its whole string as one `input` event. A check about what happens
  between keystrokes sends one character per call.
- A page that has never had a real click or key press has no focus, and Chromium sends no `focus`
  or `blur` event for a scripted `.focus()` or `.blur()` there. A check that needs those events
  clicks first (#273). A block run alone with `--only` meets this; a full run hides it.

### Pointer and hover

- `verify.ts` launches the browser with a `--blink-settings` flag that gives it a hover-capable, fine
  pointer; headless Chromium otherwise answers `(hover: none)` and `(pointer: none)`. Tailwind
  compiles every `hover:` and `group-hover:` utility inside `@media (hover: hover)`, so hover styles
  apply and a check may lean on one. A hover style written by hand as `&:hover` in
  `theme/preset.css` is ungated and applies on any device. A check right after hydration asserts the
  browser still answers `(hover: hover)` and `(pointer: fine)`.
- The browser delivers real mouse events, so a pointer left resting on an element by an earlier
  check changes its computed colour and can pause a timer. A check either parks the pointer away and
  reads back where it landed, or asserts the element is not `:hover` before reading a style off it.
- A check that locates an element with `elementFromPoint` decides whether a child of the element
  counts as the element. Counting a trigger's own hint as the trigger once let a Tooltip check pass
  with every trigger hidden (#301).

### Scrolling

- The catalogue scrolls smoothly. To bring an element into view before aiming at it, use
  `centreInView`: it works out where the page's own smooth scroll will stop and waits until the page
  is there. Do not swap it for an instant scroll, which loses to a smooth scroll already running
  under load (#269). `checks/system.ts` (its own `settleScroll` helper, 13 instant `scrollIntoView`
  calls) and the `ZoomableImages` checks in `checks/ui.ts` (three more) still scroll instantly;
  move them to `centreInView` when one of them next fails.
- After anything else that scrolls or reloads, wait with `settledScroll` before aiming the pointer
  or reading a position. Tell it about the scroll you expect — its `target` when you know where it
  ends, or the position it starts `from` — because two equal reads 100 ms apart cannot tell a scroll
  that has not started from one that has stopped. Without either, it answers only whether anything
  is moving now.
- The page must not scroll itself on load (#255). A check right after hydration reads `scrollY`
  every 100 ms for 2 s and requires 0 on every read, so a block that scrolls on its own is caught at
  the source.

### Timing, navigation and files

- `<details>` fires `toggle` as a queued task after the click that opened it, so a listener an
  effect attaches on open is not there yet when a fast Escape arrives. A check that must land in
  that gap waits two animation frames, then clicks and dispatches the key inside one
  `Runtime.evaluate`.
- A check that clicks a link reads `defaultPrevented` from a `document` listener that then cancels
  the event, rather than letting the page navigate: a real navigation leaves the page moving after
  the check's wait returns.
- A back/forward-cache restore can be driven: navigate away, then `Page.navigateToHistoryEntry`;
  `Page.frameNavigated` reports `type: "BackForwardCacheRestore"`.
- The published Pages site answers a POST with 405. A form's no-JavaScript path is proven against
  the local preview server, which serves the page for a POST too.
- `verify` denies downloads for the whole run (`Browser.setDownloadBehavior` with `deny`, falling
  back to `Page.setDownloadBehavior`, and a printed note if neither exists, after which the run
  carries on). A check that exports a file reads its bytes inside the page.

### Hydration and signals

- Preact keeps a text field's value while hydrating and fires no `input` event for it, so text typed
  before the bundle ran is invisible to the component until it reads the field on mount. `MoneyInput`
  does; a new input component that keeps its own state has to as well.
- Preact replaces text that differs between server and browser during hydration and logs nothing,
  so the console check cannot see it. The "Server and browser text" check under "Verification"
  compares every card; a change that renders differently in the two fails there.
- A signal read during a render subscribes the component, so a render (or a card's demo) that then
  writes that signal re-renders forever. `verify` reports it only as a load timeout, and a
  server-render test cannot reproduce it (#300).

## How a build works

1. **`deno check`** over `build.ts`, `serve.ts`, `verify.ts`, `src/prerender.tsx` and `src/+main.tsx`.
   Those sources reach the whole catalogue, so the page cannot ship a graph that does not compile:
   a demo whose component changed its props, a card that no longer type-checks, a prop record that
   went red when a variant was added. Whether every component _has_ a card is a different question,
   answered by `ui-guide/coverage.ts` at `deno task test`, which CI runs before this build.
2. **Tailwind** compiles `styles.css` with its own `compile()` API, over every class name its Rust
   scanner finds in the sources the stylesheet's `@source` rules name (every package the catalogue
   draws components from — `ui/`, `charts/`, `system/`, `crud/` — plus `signals/`, whose styles reach
   the demo page rather than a card, `ui-guide/`,
   `icons/` and this directory; `src/tailwind-sources.test.ts` fails when one is missing).
   `tokens.css` and `preset.css` are inlined, and the candidate list is scanned
   rather than listed, so a class inside a template string is emitted exactly as it would be for an
   app.
3. **`deno bundle --platform browser`** produces the island — one Preact copy, at the version the
   root import map pins. The catalogue demonstrates every component of every package it covers, so
   the bundle carries those packages. The island is split at dynamic imports
   (`deno bundle --code-splitting`): `main.<hash>.js` is the entry, and the chunks beside it keep
   the bundler's content-hashed names. Leaflet lands in a chunk of its own, fetched only through
   a dynamic import, after the small chunk of `@spy4x/preact-map` itself, when the map page opens. The build prints
   each file and its byte size; read them there rather than here.
4. **Prerender**: `renderToString(<App />)` inside Deno, wrapped by `document.tsx`. Before writing
   anything, the build asserts that every name in `catalogueNames` — every card the sections render,
   across all covered packages — has a `demo-<Name>` card in the markup it is about to publish,
   because deep links are the one thing this page adds to the catalogue and a rename in `ui-guide`
   must fail the build rather than ship dead links.
5. **The server-rendered `Map` page**: the catalogue reaches `Map` through a lazy loader, so it
   serves only a placeholder for it. `src/map-page/` renders `Map` itself into
   `map-demo/index.html`, bundled on its own from `src/map-page/+main.tsx` into `map-demo/` so the
   catalogue's files stay as they were. `checks/map.ts` opens it in a hidden frame and checks that
   Leaflet mounts into the box the server sent.

Both assets are content-hashed (`main.2e09c12c.css`), so a redeploy cannot pair a new document with
a cached island.

## Routes: hash routing, not paths

The catalogue is multipage, and every page is a **hash route**:

```
https://ui.antonshubin.com/#/ui                     a package's page
https://ui.antonshubin.com/#/inputs                 a section, on its package's page
https://ui.antonshubin.com/#/inputs/toggle-switch   a demo card, on its package's page
https://ui.antonshubin.com/#toggle-switch           the legacy deep link, still resolved
```

The grammar and the shell both live in the library — `@spy4x/preact-ui-guide`, described in
`ui-guide/README.md` — because an app registering the guide inherits the same URLs and the same
navigation. The host page only reads the address: `src/app.tsx`'s `useHash()` reads `location.hash`
on load and on every `hashchange` and passes it to `UIGuide` as `hash`. The guide renders that
route's page, marks a demo's card with `data-deep-link` and scrolls it into view, scrolls a section
route to its section, and keeps the page showing for a hash that names no route, so the browser's own
anchors keep working. The host titles the document from the `onRouteChange` port, and hands the
UI page its two address-bound demos through `pageExtras`. It passes `mapTiles` only while `verify`
runs: `verify` sets `LOCAL_MAP_TILES_FLAG` (`src/site.ts`) in every document it loads, and the Map
card then draws the local tile in `map-demo/` instead of OpenStreetMap's, so no check reaches the
network.

The served `index.html` holds every page of the guide at once — not a page of its own, since no route
or link names it — because the island reads the address in an effect: before it has, the guide renders everything, which is also what a reader
without JavaScript gets and what the no-script checks under `checks/` submit forms on.

`styles.css` carries only the host's prose measure. The header, the card grid and the navigation
are the guide's own.

Why hash rather than per-route prerendered files:

- **Pages serves files only.** `/inputs` would be a 404 — there is no rewrite rule
  that could point it at `index.html`. One prerendered document per route would work, but it needs a
  build-system change (a document per route plus a link-rewriting pass) to buy nothing a fragment
  does not already give, and it would leave the demo unable to move to a custom domain unchanged.
- **The cost, stated plainly:** uglier URLs, and one fragment namespace shared with the deep links
  that already shipped — which is also why those deep links were kept rather than rewritten.
- `src/deep-link.ts` keeps the card half of the mapping: `demo-<Name>` ids, and the names-explicit
  fragment lookup `#toggle-switch`, `#ToggleSwitch`, `#demo-ToggleSwitch`. Its `demoSlug` delegates
  to the route model's `routeSlug`, so there is one slug rule in the repository, not two.
- `uiGuideRoute.path` (`/ui-guide`) is still intentionally _not_ used: the descriptor is a route an
  app registers in its own router, and this page _is_ the app. The demo's URL is the site root.

Every link in the guide's navigation is such a route.

### The route echo

Under hash routing the one `index.html` **is** every route, so there is no per-route emission to
check. Instead `src/document.tsx` embeds the route table (`routeTable()`, from `ui-guide/routes-internals.ts`) as
`<script type="application/json" id="ui-guide-routes">`, and `build.ts` reads it back out of the
rendered document and runs it through `routeTableDrift()`: every entry must resolve back to its own
section or demo, be canonical, appear once, and account for every section and demo in the catalogue.
A link the resolver would not accept fails the build rather than shipping, and it fails _before_
`dist/` is cleared. `src/route-echo.ts` owns the emit/read pair (validated with `arktype`), `verify.ts`
checks the same property on the artefact that is actually served, and `src/route-echo.test.ts`
exercises the reader against a missing echo, a malformed payload and a tampered href.

Nothing reads the echo at runtime: it is about ten kilobytes of JSON in a document that already
ships the whole catalogue prerendered, and is small next to it — the build's own printed byte size
is the number to trust, not one typed here.

## Deploy

`.github/workflows/pages.yml` — a GitHub workflow, because Pages can only be deployed by one. It
deploys and checks nothing: a pull request's checks run in Woodpecker
(`.woodpecker/woodpecker.yml`; only `check` while its title starts with `[WIP]`) and its build and
`verify` parts in `browser.yml`. A push to `main` runs `check` and the publish dry run only.

**Daily**, at 08:40 UTC, `infra/scripts/pages-source.ts` picks the newest commit of `main` whose
full run passed in Woodpecker: the latest of its `nightly` runs and its first `hourly` run must be a
success. A later `hourly` run of the same commit skips the suite, so it does not count. The job
builds that commit. The live commit is in the URL of the newest successful `github-pages` deployment
(`https://ui.antonshubin.com/?commit=<sha>`), read from GitHub's deployment records. When nothing
newer than it has passed, the job deploys nothing. It fails, and deploys nothing, when Woodpecker or
GitHub cannot be read, or when that URL names no commit.

**Hotfix.** In Woodpecker, open Settings → Crons → `hourly` → run now. That tests the head of `main`
in about 1–2 hours. If the head already had an `hourly` run, the new one is skipped: run the
`nightly` cron instead. Then deploy the commit; the workflow refuses one whose full run has not
passed:

```bash
gh workflow run pages.yml --repo spy4x/preact-components -f commit=<full sha>
```

**Rollback.** Deploy the older commit, which must have passed too:

```bash
gh workflow run pages.yml --repo spy4x/preact-components -f commit=<older sha> -f rollback=true
```

Wait for that run to finish, then stop the next daily run from putting the newer commit back with
`gh workflow disable pages.yml --repo spy4x/preact-components`. Once the fix has passed, run
`gh workflow enable pages.yml --repo spy4x/preact-components`.

Deploys share the concurrency group `pages` with `cancel-in-progress: false`: a half-published
artefact is worse than a slightly stale one.

Pages is enabled on the repository with **Source: GitHub Actions** (`build_type: workflow`), which is
what the workflow needs; a repository where that setting is still "Deploy from a branch" fails at the
deploy step and needs the owner to switch it once under _Settings → Pages_.

The demo tracks `main` rather than a versioned path (`/v0.1/`). A versioned path would keep pasted
links pointing at a frozen build, but it also needs a release step, a redirect or an index of
versions, and a stale catalogue is a worse advert than a moving one. Deep links stay valid because
they address component names, which are the library's public API.

## Decisions, and what they cost

| Decision                                 | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Deno only, no Vite**                   | Vite would need a `package.json`, a `node_modules` tree and a second lockfile in CI, plus hand-written aliases for every `@spy4x/preact-*` member it cannot resolve, to bundle everything the workspace's npm dependencies pull in and compile whatever CSS the classes need — see the build's own module count and byte size, printed each run ("How a build works" above). `deno bundle --platform browser` and Tailwind's `compile()` API do it from the workspace's existing pins, through the import map the packages already use. `seed` and another app use Vite because they are apps with `node_modules`; this repo is not. The cost: `deno bundle` prints an experimental warning, and a swap to Vite/rolldown later means replacing one step of `build.ts`. |
| **`@tailwindcss/oxide` as a direct pin** | `build.ts` scans for class names with the same Rust scanner the Tailwind CLI uses. `@tailwindcss/cli` was tried first and cannot run here: it resolves `@import "tailwindcss"` through Node's `node_modules` resolution, which a Deno workspace does not have. The oxide pin must stay at the `tailwindcss` version the root `deno.jsonc` pins — 4.1.18.                                                                                                                                                                                                                                                                                                                                                                                                               |
| **No `@tailwindcss/forms`**              | `theme/README.md` documents it as optional — an app adds the plugin itself if it wants its glyphs — and the guide renders no bare form control: the icon filter is an explicitly-styled `<input>`, and `preset.css` styles the controls the demos do show. Adding it would mean `@plugin`, which needs the `node_modules` tree this build avoids. An app that wants it can still add it — nothing here is part of the library's CSS contract.                                                                                                                                                                                                                                                                                                                          |
| **Theme inlined, not copied**            | The requirement is that the catalogue is styled, not that two raw files sit in `dist/`. `tokens.css` and `preset.css` are imported by `styles.css` and compiled _with_ the utilities the components use, which is the only form a browser can consume — a raw copy of `preset.css` alone would render the class names and none of Tailwind's utilities. `verify.ts` asserts the tokens and preset rules are in the emitted CSS, and the browser check reads computed styles off a real `Button`.                                                                                                                                                                                                                                                                       |
| **Prerender, then hydrate**              | A client-only render would leave a blank page until the bundle ran, and would make the page's content invisible to anything that does not execute JavaScript. Prerender-plus-hydrate costs one `preact-render-to-string` pin, shared through the root import map at the same version every package's test suite already uses, and `verify.ts` asserts the island actually hydrated rather than merely loaded.                                                                                                                                                                                                                                                                                                                                                          |
| **Root `deno.jsonc`: one line**          | `./pages` was added to `"workspace"`. That is the only root change in this PR: it is what lets the demo pin `@tailwindcss/oxide` in `pages/deno.json` instead of polluting the root import map. `preact-render-to-string` is no longer a pin this row can claim credit for keeping out of the root map — it moved there in #219, shared by every package's test suite — so the only demo-only pin left in `pages/deno.json` is the Tailwind scanner.                                                                                                                                                                                                                                                                                                                   |
| **The host page is not a package**       | No `name`, no `exports` in `pages/deno.json`: nothing imports the demo, so nothing should be able to.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Verification

`deno task --cwd pages verify` runs both phases against the built artefact and prints its own total
on the last line — so read that rather than a number typed here, which would go stale the next time
a check is added. A run that finished every package block ends `<passed>/<total> checks passed —
all <n> package blocks ran to completion`; a run that lost one leads with `INCOMPLETE` and names the
blocks missing from the totals, because a lost block takes its checks out of the denominator as well
as the numerator; and `--static`, which commits no package blocks at all, instead ends
`— no package blocks were part of this run`. In short:

- **Static**: base-prefixed `href`/`src` that resolve to files that exist; `body.theme-base`; every
  card prerendered with a `demo-<Name>` id, every one of them carrying a `Usage` block and a
  labelled copy control; icon cells in the HTML; tokens and preset rules present in the compiled CSS;
  a bundle of the expected size carrying the host page.
- **Head** (static, #213): inside `<head>` of `dist/index.html`, exactly one canonical link whose
  `href` is `new URL(PAGES_BASE, PAGES_ORIGIN)` — the same two variables `build.ts` reads, so set
  them for `verify` the way you set them for the build — exactly one `<title>` with text, exactly
  one description meta tag with content, and exactly one `twitter:card`, reading `summary`. A second
  copy of any of them fails as well as a wrong value.
- **Recovery drill** (browser, #191, run before the package blocks): when a package block throws,
  `resetAfterThrow` in `verify.ts` tidies the page before the next one, and no ordinary run throws.
  So every run makes a throwaway block throw on purpose, twice, through the same `runBlocks` and
  the same recovery. The first throw leaves the Modal card's dialog open with focus in it, the pointer on it and
  the page scrolled; the checks then need no dialog open, the Modal's trigger opening it again (a
  dialog closed behind the component's back leaves the component believing it is open), the page
  at its top on the first read and for a second after, no focus, and the pointer off every card. The
  second throw has no dialog open, and the recovery must press no Escape, which a Tooltip, a
  Dropdown or a Combobox would answer.
- **Lockfile** (#283, both phases, last): the run leaves `deno.lock` byte for byte as it found it
  after startup, and the lockfile holds no specifier without a version (`jsr:…@*`). The second is a
  gate on the lockfile's content, whoever wrote the entry — a test run, the build or a person — so
  an unversioned line fails `verify`, and CI, even when this run did not add it. A merely stale
  lockfile does not fail: Deno repairs it at startup.
- **Browser** (headless Chromium over the DevTools Protocol, page served at the deployed base):
  hydration, Dropdown open/close, ToggleSwitch, OnOffButtons, the icon filter over the icon gallery,
  click-to-copy in the gallery, a click on every usage block's copy control putting that block's text
  on the clipboard, typing into a class-chapter `.pc-input` and toggling its `.pc-checkbox`/`.pc-radio`, the
  `.pc-scrollbar` scrolling, a toast pushed from the demo stack, a deep link marking/scrolling/titling,
  the canonical demo route, a section route and an unknown route falling back to the landing page —
  the three of which are the hash-routing grammar, driven in the browser because the resolver's own
  tests cannot prove the island wired it up — the palette toggle, computed styles proving `preset.css` is live (`h-12` input, `radius-primary`
  card, `text-2xl` KPI value, `0.375rem` bar), and zero console errors, page exceptions or failed
  requests.
- **Server and browser text** (`pages/checks/ui-guide.ts`, #303): Preact replaces text that differs
  from the server's while it hydrates and logs nothing, so the console check above cannot see a
  card that prints one thing without JavaScript and another with it. This check fetches the served
  `index.html`, parses it in the page, opens each package page, and compares the text of every card
  (`article[id^="demo-"]`, every card) with the served card of the same id.
  Whitespace runs count as one space, and a `<textarea>` counts by its value. Only text is compared,
  not attributes or styles. A card that differs fails the run by id, with a short excerpt of each
  side. Some cards have a part an effect draws only in the browser: the
  Map card's whole map, `CrudEditor`'s form-level message above Save. `TEXT_DRAWN_IN_BROWSER`
  names each such part by a selector inside its card, with its reason; that part is left out on
  both sides and the rest of the card is compared like any other. A listed part whose text stops
  differing fails the run too.
- **Keyboard and focus** (the same browser phase, driven with real key events through
  `Input.dispatchKeyEvent` rather than a synthesised `KeyboardEvent`, which the browser treats as
  untrusted and does not act on): Modal's trigger opens a `:modal` dialog and moves focus into it,
  an Escape press closes it, and focus lands back on the same trigger element. Dropdown is a real
  menu with arrow keys and Escape; Toastr announces and pauses; Combobox stays quiet until it is
  used and keeps its highlight on screen; Tooltip dismisses on Escape and survives a pointer;
  Calendar is one tab stop with arrows, Home, End and the page keys; ZoomableImages opens with
  Enter and Space; SWUpdater registers and shows its bar; and the filter hook follows the address
  bar. DateRangePicker moves focus into its panel and hands it back to the trigger on every close
  driven from inside it, and leaves focus alone on the two driven from outside; Pagination keeps
  its end controls, and its focus, when you page to either end. Tabs, in `pages/e2e/ui/tabs.spec.ts`,
  keeps a scrolling row's focus ring whole under Home and End and scrolls a selected tab clear of
  the row's edges.

## Not here

`map/` has its own `Map` card now — see `docs/not-building.md`'s "Reopened" note (#143) for the
dependency decision that changed. `theme/` is CSS, so its
classes get cards of their own in the catalogue's
`forms` and `surfaces` sections rather than component cards; `icons/` is the gallery rather than demo
cards; and the sections that were placeholders when this page was first deployed — `charts/`,
`system/`, `crud/` — now have a card per component, with any card still to be written up declared
in `ui-guide/coverage.ts`'s `COMPONENTS_WITHOUT_CARD` with its reason. `signals/` and `cn/` have no
page: they export helpers alone, which their READMEs name instead of a card, and the one piece of
`signals/` this page shows — the filter hook — is demonstrated by the host page at the end of the UI
page rather than by a card.

Adding a card to a `ui-guide` section is still all a new component needs to appear here: the
coverage rule and the stylesheet's `@source` list are the only two things to touch, and both fail
when a package is added without them.
