# Checks an app shares with this library

An app built on these packages keeps three checks that used to be copied by hand from app to app:
the spacing guard, the screen boundary guard and the Playwright configuration. Each is now a few
lines of configuration over an export of this library. This page has the lines to copy, the one CI
step that installs Deno into the Playwright image, the lint rule that keeps untranslated text out,
and how to run axe on a phone page behind the tab bar.

## The spacing guard

`registerSpacingTests` from `@spy4x/preact-theme/spacing-runner` registers one test that reads every
source file in the directories you name and fails on a spacing class off the scale
([spacing.md](./spacing.md)).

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

An app whose pages can be right to left adds `logicalDirection: true`: a second test then fails on
every class that names a physical side (`ml-`, `left-`, `text-right`, `border-l` and the rest) and
names the logical class to write instead ([`theme/README.md`](../theme/README.md), "Logical
sides").

## The screen boundary guard

`registerBoundaryTests` from `@spy4x/preact-system/boundary-runner` registers a test that holds
every module in a folder of pure screens to the boundary rule
([`system/README.md`](../system/README.md), "The screen boundary rule"), and a second test that
checks your own lists: every alias and every import under `refusedImports` must be refused, and
every import under `allowedImports` must pass. The rule also refuses `RailShell` by name, through
the default `forbiddenNames`: a screen draws `AppShell`.

```ts
// tests/ui-boundary.test.ts
import { registerBoundaryTests } from "@spy4x/preact-system/boundary-runner"

registerBoundaryTests({
  test: Deno.test,
  root: new URL("../", import.meta.url),
  directories: ["libs/ui"],
  boundary: { appAliases: ["@api/", "@spa/"], appDirectories: ["apps"] },
  requiredFiles: ["libs/ui/auth-screen.tsx"],
  refusedImports: ["../../apps/spa/src/state/auth.ts"],
  allowedImports: ["./progressive.tsx"],
})
```

## What both guards share

- **`test`** is your own test function: `Deno.test`, or `it` from `@std/testing/bdd`. The runners
  import no test framework and no assertion library; a failure is a thrown `Error` that lists every
  finding, one per line.
- **`root`** is the repository root, as a path or a `file:` URL. `directories` are relative to it.
- **A guard that walks nothing fails.** The test fails when a directory does not exist, when it
  holds no file with a checked extension, and when a file under `requiredFiles` was not found. Name
  one file per app under `requiredFiles` that the app cannot lose.
- **A symbolic link fails the test.** The guard never follows a link, since a linked directory can
  loop, count files twice or point outside the root. Any link, or another special file, below a
  walked directory fails the test, which names it: a linked folder of sources, a linked file of any
  extension, a test file's name included. Put the real directory or file there, or list the link's
  name in `skipDirectories` (with the defaults, since that list replaces them).
- **An unreadable file fails the test** too, and so does an empty `directories` list.
- **Left out:** test files (`*.test.ts`, `*.test.tsx`), which spell out classes and forbidden
  imports to assert on, and the directories `node_modules`, `dist`, `build`, `.vite` and `_fresh`
  wherever they appear below a walked directory. `skipDirectories` replaces that list. A folder
  above the root with one of these names does not count.
- **Extensions:** the spacing guard reads `.ts`, `.tsx`, `.css` and `.html`; the boundary guard
  reads `.ts` and `.tsx`. `extensions` replaces either list.
- **Files are read through Deno** by default, so run the test with `--allow-read`. `fs` takes
  another reader with `exists`, `readDir` and `readText` (the shape of `FileSystemPort` in
  `@spy4x/platform/server/ports`); this library's own tests pass an in-memory one. The boundary
  guard also needs `deno test` itself, because the rule runs on Deno's linter.

## The untranslated-text lint rule

An app that translates its UI turns on the `ui-text/no-literal` rule of `@spy4x/preact-theme/lint`
in its `deno.json`. It flags JSX text and literal `aria-label`, `title`, `placeholder`, `alt` and
`label` attributes, including literals in ternary results and operands of `+`, `??` and `||`.
To keep a literal, use `translate={false}` in Preact, `translate="no"` or an ignore comment
([`theme/README.md`](../theme/README.md), "Untranslated text"). Write the version your import of
`@spy4x/preact-theme` uses: `deno lint` does not read the import map for plugins.

```json
{
  "lint": {
    "plugins": ["jsr:@spy4x/preact-theme@^20.0.0/lint"]
  }
}
```

A file not translated yet starts with `// deno-lint-ignore-file ui-text/no-literal`. Every other
rule still runs on it, and `deno lint` reports the comment as unused once the file has no literal
left, so the comment comes out with the last literal.

## The Playwright configuration

`playwrightBaseConfig` returns the options every app shares. Spread it into `defineConfig` and write
the app's own keys after it.

**In `playwright.config.ts`, import it by the package's npm name.** Playwright loads that file
itself, and its loader finds only packages in `node_modules`. A `jsr:` line in the import map puts
nothing there, so `@spy4x/preact-playwright` fails in that one file with `Cannot find module`.
JSR also serves each package from an npm registry, where this one is called
`@jsr/spy4x__preact-playwright`, and Deno installs an npm package into `node_modules`. Deno knows
that registry for the `@jsr` scope by itself, so no `.npmrc` is needed. Set it up once in
`deno.jsonc`: the last import line and the second `exclude` entry are new, and
`"nodeModulesDir": "auto"` is required (without it Playwright cannot find `@playwright/test`
either).

```jsonc
// deno.jsonc
{
  "nodeModulesDir": "auto",
  "minimumDependencyAge": { "age": "1440", "exclude": ["jsr:@spy4x/*", "npm:@jsr/spy4x__*"] },
  "imports": {
    "@playwright/test": "npm:@playwright/test@1.64.0",
    "@jsr/spy4x__preact-playwright": "npm:@jsr/spy4x__preact-playwright@20.0.0"
  }
}
```

```ts
// playwright.config.ts
import { defineConfig, devices } from "@playwright/test"
import { playwrightBaseConfig } from "@jsr/spy4x__preact-playwright"

export default defineConfig({
  ...playwrightBaseConfig({
    baseURL: "http://app.localhost",
    ci: !!Deno.env.get("CI"),
    chromium: devices["Desktop Chrome"],
  }),
  webServer: {
    command: "deno task start",
    url: "http://app.localhost/health",
    reuseExistingServer: !Deno.env.get("CI"),
    timeout: 60_000,
  },
})
```

`system/playwright-config.test.ts` writes these two blocks into an empty folder and lists a spec
through Playwright, so they are known to load. What to know about the setup:

- **The version** is any release from 16.1.0, the first that publishes this package. Every package
  of this library is released at the same version, so keep it equal to the app's other
  `@spy4x/preact-*` lines.
- **The install stays small.** The package imports nothing and has no dependencies, so it adds one
  entry to `deno.lock`. Only `playwright.config.ts` imports the npm name; every other file keeps
  the JSR name.
- **The `exclude` entry** lets a release of ours younger than a day install under its npm name, as
  `jsr:@spy4x/*` does for the JSR name. Deno applies the one-day rule even when the file has no
  `minimumDependencyAge` line. Without the entry, write the lock file once with
  `deno install --minimum-dependency-age=0`; an install from the lock file passes after that.
- **An app on `@jsr/spy4x__preact-system/playwright`** keeps working, because
  `@spy4x/preact-system/playwright` re-exports the function. Moving to this package drops what the
  npm copy of `@spy4x/preact-system` brings: 18 `@jsr/*` lock entries, `nodemailer` and 15 to 17
  MB in `node_modules`.

| Option                                       | Shared value                                             |
| -------------------------------------------- | -------------------------------------------------------- |
| `testDir`                                    | `./e2e`                                                  |
| `testMatch`                                  | any `*.e2e.ts`                                           |
| `outputDir`                                  | `./e2e/results`                                          |
| `forbidOnly`                                 | `true` in CI: a leftover `test.only` fails the run       |
| `retries`                                    | `2` in CI, `0` elsewhere                                 |
| `fullyParallel`                              | `false`, and `workers` is `1`: the tests share one app   |
| `timeout`                                    | 30 s for a test                                          |
| `reporter`                                   | an HTML report that never opens by itself, and `list`    |
| `use.testIdAttribute`                        | `data-e2e`, so `getByTestId` reads the components' hooks |
| `use.actionTimeout`, `use.navigationTimeout` | 10 s each                                                |
| `use.trace`                                  | `retain-on-failure`                                      |
| `projects`                                   | one, `chromium`, on the device you pass                  |

A key written after the spread replaces the shared one, so a second configuration with other specs
needs only its own `testDir`, `testMatch`, `outputDir` or `reporter`. `use` is nested, so a key
written after the spread would replace all of it: pass extra `use` options as `use` in the call,
where they are laid over the shared ones.

The package imports nothing, `@playwright/test` included. `defineConfig` and `devices` come from
the app's own `@playwright/test`, so this library pins no Playwright version, and an app that runs
no browser test resolves no Playwright package.

## Layout checks

`@spy4x/preact-playwright` also exports two checks for an app's own specs:

- `expectNotCovered(locator)` scrolls the element to the middle of the viewport and fails unless
  the element, or something inside it, is what the browser hits at its centre and just inside its
  four corners, so a fixed bar over a button fails it.
- `expectFitsInLanguages(page, { languages, open, target })` opens the screen in every language at
  390 px wide (the `width` option changes it) and fails when the element leaves its container or the
  viewport's width, or clips or spills its text.

[`playwright/README.md`](../playwright/README.md#layout-checks) has the options and the details.

## axe on a phone page behind the tab bar

Below `md`, the tab bar of `Rail` is a sticky dock at the foot of the window. axe measures a
control only by the part of it that nothing covers, so its `target-size` rule reports a link or
button the dock half covers as too small, wherever the page happens to be scrolled, although a
person scrolls it into view. The 24 px fade band at the top of the dock keeps most of these
passing. One case still fails: a control that peeks out under the bar's last pixels, past the foot
of the window, on a device that reports no bottom inset. A `Rail` with a `footer` draws no band,
since the footer ends the page right above the bar, so there a control the dock half covers fails
too.

So before an axe run on a phone page longer than one screen, make the window taller than the page.
Its dock then sits below the content and covers nothing:

```ts
// The dock covers nothing in a window taller than the page.
await page.setViewportSize({ width: 390, height: 2400 })
await page.goto("/notes")
const { violations } = await new AxeBuilder({ page }).include("main").analyze()
```

- Pick a height above the page's longest state, list rows included. A page that grows past it has
  a control under the dock again.
- Keep `target-size` on. It still finds controls that are too small or too close to each other
  anywhere else on the page.
- Check the dock itself, and what a person sees on first load, at the phone's real height, such
  as 390 × 844.

## Deno in the Playwright image

Run the browser tests in Playwright's own image, which carries the browser and its system
libraries. The image tag must match the app's `@playwright/test` version, because the browser build
inside the image is tied to it. The image has no Deno, so the step installs one pinned release and
checks its checksum before unpacking it. Copy these lines as they are, and change the version and
the checksum together in every app:

```yaml
e2e:
  image: mcr.microsoft.com/playwright:v1.64.0-noble
  commands:
    # Deno 2.9.7. The checksum is the one published beside the release file
    # (deno-x86_64-unknown-linux-gnu.zip.sha256sum).
    - |
        curl -fsSL -o /tmp/deno.zip https://github.com/denoland/deno/releases/download/v2.9.7/deno-x86_64-unknown-linux-gnu.zip
        echo "c6527f24f4b16031d3ae4fa9f658d5f11534c8d84ce7dc8502420280919c3490  /tmp/deno.zip" | sha256sum -c -
        apt-get update -qq && apt-get install -y -qq --no-install-recommends unzip
        unzip -q -o /tmp/deno.zip -d /usr/local/bin
        chmod +x /usr/local/bin/deno
    - deno --version
    - deno install --frozen
    - deno task e2e
```

Take the release file itself, not `npm install --global deno`: the npm package can lag the binary,
and it has no checksum to hold it to. Do not install the browser through Deno (`playwright install`)
in this step either; the image already has it.

To move to a new Deno release, read the new checksum from
`https://github.com/denoland/deno/releases/download/v<version>/deno-x86_64-unknown-linux-gnu.zip.sha256sum`
and change both lines.
