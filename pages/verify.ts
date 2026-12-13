/**
 * Verify the built artefact — statically, then in a real browser.
 *
 * The static phase reads `dist/` and asserts the document's shape: base-prefixed asset paths that
 * exist, one each of the head tags a crawler and a link preview read, prerendered cards for every
 * component and every theme-class card, a copy control on every usage block, and a stylesheet that
 * actually carries the theme. That alone would not prove the page
 * *works* — a prerendered catalogue is not an interactive one — so the second phase serves `dist/`
 * at the same base GitHub Pages uses, drives headless Chromium over the DevTools Protocol, and
 * exercises what the issues ask for: the switches, the icon filter, click-to-copy in the gallery
 * and on every usage block, the form controls of the class chapter, the surface classes as
 * computed styles, the scroll container, the deep links, the colour scheme, and the keyboard,
 * focus and effect behaviour of the components that have been covered so far — the dropdown as a
 * real menu, the toasts announcing and pausing, the combobox and the tooltip, the calendar's grid
 * and the image lightbox, the service-worker prompt registering and offering its reload, and the
 * filter hook following the address bar — then reports any console error, page exception or
 * failed request the run produced.
 *
 * ```bash
 * deno task build && deno task verify          # both phases
 * deno task verify --static                    # leave the browser out on purpose
 * deno task verify --only=system               # only the system package's browser checks
 * deno task verify --only=e2e                  # only the Playwright specs under e2e/
 * deno task verify --except=ui,e2e             # every block but those two
 * deno task verify --only=e2e --e2e-shard=2/4  # the second of four shards of the e2e specs
 * deno task verify --component=tag-input        # one ui component: checks/ui/, e2e/ui/
 * deno task verify --cpu-throttle=6             # the page's CPU six times slower, see below
 * deno task verify --grep="user-menu link"      # only the e2e specs whose name contains that
 * deno task verify --grep=menu --repeat=20      # those specs, each run 20 times
 * ```
 *
 * **This is the repository's browser test path, and CI runs it.** Every unit test in the workspace
 * renders to an HTML string, so no effect, ref, key press or focus change is executed by any of
 * them; anything that lives behind one is proven here or nowhere. `.woodpecker/woodpecker.yml`
 * runs `deno task check`, the build and this script on every ready pull request into `main` and on
 * the nightly cron run; a push to `main` runs `check` and the publish dry run only, and the Pages
 * deploy waits for those two. A missing or unusable browser is a failed check, not a skip —
 * `--static` is the one explicit way to leave the browser phase out.
 *
 * The checks that need a hydrated page are not written here: each workspace package that has one
 * owns a file under `pages/checks/`, and `PACKAGE_BLOCKS` below is the one place their run order is
 * fixed. Each block is run isolated from the others, so a throw inside one package is one failed
 * check naming that package and every later package still runs; the last line of the report then
 * says which blocks, if any, are missing from the totals. `pages/checks/harness.ts` holds what more
 * than one of those files needs in common — the `Devtools` protocol client, the results ledger,
 * `poll` and `pressKey`.
 *
 * New and edited checks are Playwright specs under `pages/e2e/` instead (#667). They run as the last
 * block, `e2e`, in the same browser and against the same preview server — see `e2e/runner.ts`.
 *
 * **One `--only` run is never a substitute for a full run** (`#253`): reproducing a
 * block-order-dependent flake needs the other blocks left out, which used to mean hand-editing
 * `PACKAGE_BLOCKS` — three separate reviews already had to. `ONLY`'s own doc below covers what it
 * does; `report`'s `note` parameter is what marks a filtered run's last printed line, so it can
 * never be mistaken for a full run's, and `pages/README.md` documents it for anyone reaching for
 * it locally.
 *
 * **A full run may be split into parts** (#696): `--only=ui`, `--only=e2e` and `--except=ui,e2e`
 * together run every block exactly once, each part with its own browser and its own limits.
 * `--except` names the blocks the other parts took, so a block added to `PACKAGE_BLOCKS` later
 * lands in the last part without anyone listing it. The `e2e` part may be split further into
 * shards with `--e2e-shard` (#975), and CI runs it as eight: `E2E_SHARD`'s own doc below.
 */

import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import {
  catalogueNames,
  catalogueSections,
  type GuidePageId,
  guidePages,
} from "@spy4x/preact-ui-guide/registry"
import { pageHref } from "@spy4x/preact-ui-guide/routes"
import { routeTableDrift } from "../ui-guide/routes-internals.ts"
import { BUILD_HASH_FILE, computeBuildFingerprint } from "./build-fingerprint.ts"
import { chartsChecks } from "./checks/charts.ts"
import { crudChecks } from "./checks/crud.ts"
import { type E2eTarget, loadSpecs, runSpecs, type Spec } from "./e2e/runner.ts"
import { byName, parseRepeat, repeated } from "./e2e/select.ts"
import { inShard, readShardArg, shardedRunLine, shardRefusal } from "./e2e/shard.ts"
import {
  BlockOutcome,
  centreInView,
  check,
  type CheckBlock,
  commitBlocks,
  connect,
  currentBlockName,
  debuggingPort,
  describeError,
  Devtools,
  filteredRunLine,
  lastCheckName,
  msSinceProgress,
  noteProgress,
  openGuidePage,
  PhaseVerdict,
  phaseVerdict,
  pointerToCorner,
  poll,
  pressKey,
  ranBlockNames,
  reloadAndHydrate,
  report,
  Run,
  runBlocks,
  selectBlocks,
  settledScroll,
  type ViewportPoint,
} from "./checks/harness.ts"
import { iconsChecks } from "./checks/icons.ts"
import { mapChecks } from "./checks/map.ts"
import {
  type AttemptResult,
  ChromiumLifecycle,
  type ChromiumSession,
  shutdownChromium,
  withOneRetry,
} from "./launch.ts"
import { pagesChecks } from "./checks/pages.ts"
import { signalsChecks } from "./checks/signals.ts"
import { systemChecks } from "./checks/system.ts"
import { themeChecks } from "./checks/theme.ts"
import { ofComponent, UI_CHECK_FILES, uiChecks } from "./checks/ui.ts"
import { specsByFile } from "./e2e/ui.spec.ts"
import { uiGuideChecks } from "./checks/ui-guide.ts"
import { demoElementId } from "./src/deep-link.ts"
import { renderApp } from "./src/prerender.tsx"
import { routeTableFromHtml } from "./src/route-echo.ts"
import { type PreviewServer, serveDist } from "./serve.ts"
import { DEFAULT_BASE, DEFAULT_ORIGIN, LOCAL_MAP_TILES_FLAG, normalizeBase } from "./src/site.ts"

/** This file's directory: the demo's root, `pages/`. */
const PAGES_DIRECTORY = dirname(fileURLToPath(import.meta.url))
/** The repository root — where the root `deno.jsonc` and `deno.lock` live. */
const REPO_ROOT = dirname(PAGES_DIRECTORY)
/** The artefact `build.ts` writes. */
const DIST_DIRECTORY = join(PAGES_DIRECTORY, "dist")
/** Base the artefact was built for. */
const BASE = normalizeBase(Deno.env.get("PAGES_BASE") ?? DEFAULT_BASE)
/** Origin the artefact's canonical address was built for — the variable `build.ts` reads. */
const ORIGIN = Deno.env.get("PAGES_ORIGIN") ?? DEFAULT_ORIGIN

/** The lockfile every Deno command in this repository resolves against. */
const LOCKFILE = join(REPO_ROOT, "deno.lock")

/** The lockfile's text, or `undefined` when there is none to read. */
async function readLockfile(): Promise<string | undefined> {
  try {
    return await Deno.readTextFile(LOCKFILE)
  } catch {
    return undefined
  }
}

/**
 * `deno.lock` as it stood when this run's own code started — after Deno resolved the script's
 * static imports, so a lockfile that was merely stale before the run does not count against it.
 */
const LOCKFILE_AT_START = await readLockfile()

/**
 * Assert that the run resolved nothing the lockfile did not already record, and that the lockfile
 * records no specifier without a version (#283).
 *
 * A verify run once left `deno.lock` with one new line, `"jsr:@std/expect@*"`: something it reached
 * resolved a package with no version, which is whatever is newest the day it runs, and every
 * contributor who ran `verify` got a dirty lockfile they then carried into unrelated pull requests.
 * Neither half of that was visible anywhere. The first check catches a specifier resolved while the
 * run is going — a dynamic import, a spawned script — and the second one resolved at startup, which
 * Deno writes before this script's first line runs.
 *
 * The second check gates the lockfile's content, whoever wrote it: an unversioned entry left by
 * `deno task test`, the build or a person earlier in the same checkout fails it just the same, and
 * so fails CI. The first is about this run only. Neither fails on a merely stale lockfile, which
 * Deno repairs at startup, before {@link LOCKFILE_AT_START} is read.
 */
async function lockfileChecks(): Promise<void> {
  const now = await readLockfile()
  check(
    "the run left deno.lock as it found it",
    now === LOCKFILE_AT_START,
    now === LOCKFILE_AT_START
      ? "byte for byte"
      : "the lockfile changed during the run — run `git diff deno.lock` for what was resolved",
  )

  let specifiers: string[] = []
  try {
    specifiers = Object.keys(JSON.parse(now ?? "{}").specifiers ?? {})
  } catch {
    specifiers = []
  }
  const unversioned = specifiers.filter((specifier) => /^(jsr|npm):.+@\*$/.test(specifier))
  check(
    "deno.lock records no specifier without a version",
    now !== undefined && specifiers.length > 0 && unversioned.length === 0,
    now === undefined
      ? `no lockfile at ${LOCKFILE}`
      : specifiers.length === 0
      ? "no specifiers could be read out of the lockfile"
      : unversioned.length === 0
      ? `${specifiers.length} specifiers, each with a version`
      : `unversioned: ${unversioned.join(", ")}`,
  )
}

/**
 * `--only=system` or `--only=system,ui` restricts the browser phase to just those package blocks —
 * `undefined` when the flag was not passed, which is every CI run and almost every local one.
 *
 * This exists for the same reason a debugging tool a reviewer has already reinvented three times
 * belongs in the repository rather than in a third reviewer's own scratch edit of `PACKAGE_BLOCKS`
 * (`#253`): reproducing a block-order-dependent flake needs the *other* blocks left out, and hand-
 * editing this file to do that is what every review before this one already resorted to. It is a
 * debugging tool, not a substitute for a full run — see {@link filteredRunNote}, which marks a
 * filtered run's very last printed line as filtered, and `pages/README.md`'s "Running one block
 * alone" section.
 */
const ONLY = blockNamesOf("--only=")

/**
 * `--except=ui,e2e` runs every package block but those — `undefined` when the flag was not passed.
 *
 * It is the last part of a full run split into parts (#696): the other parts name their blocks
 * with `--only`, and this one takes whatever is left, so no block can fall between the parts. Like
 * `--only` it marks the run's last line as filtered, and an unknown name is a failed check.
 */
const EXCEPT = blockNamesOf("--except=")

/**
 * `--e2e-shard=2/4` runs only the second of four shards of the `e2e` block's specs — `undefined`
 * when the flag was not passed, `null` when its value is not a shard (`pages/e2e/shard.ts`).
 *
 * It exists because the `e2e` part alone ran past the phase ceiling when several pipelines shared
 * the CI agent (#975). Each shard is a run of its own with its own browser and its own limits, so
 * the ceiling still stops a stuck shard. `pages/e2e/shard.test.ts` holds `.woodpecker/woodpecker.yml` to
 * running every shard exactly once. A bad value, a shard passed to a run without the `e2e` block,
 * and a shard with no spec in it are each a failed check, and the run's last line says it was a
 * shard. A shard records only its specs' checks, so the shards' spec checks add up to the
 * unsharded part's.
 */
const E2E_SHARD = readShardArg(Deno.args)

/**
 * `--component=tag-input` runs only one `ui/` component's checks: the `ui` block's from
 * `checks/ui/tag-input.ts` and the `e2e` block's from `e2e/ui/tag-input.spec.ts`, each with its
 * `tag-input-*` siblings — `undefined` when the flag was not passed. Like `--only` it marks the
 * run's last line as filtered, and a name that matches no file is a failed check.
 */
const COMPONENT = Deno.args.find((value) => value.startsWith("--component="))
  ?.slice("--component=".length).trim()

/**
 * `--grep=menu` runs only the `e2e` specs whose name contains `menu`, ignoring case — `undefined`
 * when the flag was not passed. It leaves every other block out, narrows `--component`'s specs
 * further, and marks the run's last line as filtered. Refused with `--only` or `--except`, when
 * empty, and when it matches no spec.
 */
const GREP = Deno.args.find((value) => value.startsWith("--grep="))?.slice("--grep=".length)

/**
 * `--repeat=20` runs the `e2e` specs of this run 20 times each — `1` when the flag was not passed,
 * `NaN` when its value is not a whole number of at least 1. It is how a flaky spec's fix is proven
 * (#1224): `--grep` picks the spec, this runs it again and again, and the last line says so.
 */
const REPEAT = (() => {
  const arg = Deno.args.find((value) => value.startsWith("--repeat="))
  if (!arg) return 1
  return parseRepeat(arg.slice("--repeat=".length)) ?? Number.NaN
})()

/**
 * The block names one flag lists, such as `--only=system,ui`.
 *
 * @param prefix The flag up to and including its `=`.
 * @returns The names, or `undefined` when the flag was not passed; empty when it named nothing.
 */
function blockNamesOf(prefix: string): string[] | undefined {
  const arg = Deno.args.find((value) => value.startsWith(prefix))
  if (!arg) return undefined
  return arg.slice(prefix.length).split(",").map((name) => name.trim()).filter((name) =>
    name.length > 0
  )
}

/**
 * `--cpu-throttle=6` runs the page's main thread six times slower, through Chromium's own
 * `Emulation.setCPUThrottlingRate` — `1` when the flag was not passed, `NaN` when its value is not a
 * number of at least 1, which the run then reports as a failed check.
 *
 * It exists because loading the machine does not reliably slow the page (#269): on unchanged code,
 * five full runs at a load average near 20 and five near 65 all passed, while throttled runs found
 * a check that read focus one effect too early and a scroll helper that lost to a smooth scroll the
 * page already had running. A check that fails only here is reading before the page has finished,
 * and is fixed the same way as any other. Both browser-phase limits are multiplied by the same
 * rate, so a slower page is not reported as a hung one. Like `--only`, it is a tool for reproducing
 * a failure, never a substitute for a CI run, and the run's last line says it was throttled.
 */
const CPU_THROTTLE = (() => {
  const arg = Deno.args.find((value) => value.startsWith("--cpu-throttle="))
  if (!arg) return 1
  const rate = Number(arg.slice("--cpu-throttle=".length))
  return Number.isFinite(rate) && rate >= 1 ? rate : Number.NaN
})()

/** Executables tried, in order, when `CHROME_PATH` is unset. */
const CHROMIUM_CANDIDATES = [
  "chromium-browser",
  "chromium",
  "google-chrome",
  "google-chrome-stable",
  "chrome",
]

/**
 * Refuse a `dist/` that was not built from the working tree it is about to be verified against.
 *
 * Recomputes the same fingerprint `build.ts` writes into `dist/.build-hash` and compares it before
 * anything else runs — before the static phase reads a single other file out of `dist/`, and before
 * the browser launches (#280). A `dist/` left over from before a rebase, or built against a
 * different branch, used to pass every check silently: nothing compared the artefact to the source
 * it claims to be built from, so a fix that changed nothing could look like it had.
 *
 * @returns Whether the recorded hash matches the working tree right now.
 */
async function checkBuildFingerprint(): Promise<boolean> {
  const expected = await computeBuildFingerprint(REPO_ROOT)

  let recorded: string | undefined
  try {
    recorded = (await Deno.readTextFile(join(DIST_DIRECTORY, BUILD_HASH_FILE))).trim()
  } catch {
    recorded = undefined
  }

  const ok = recorded !== undefined && recorded === expected
  const detail = ok
    ? `fingerprint matches: ${expected}`
    : recorded === undefined
    ? `no ${BUILD_HASH_FILE} in ${DIST_DIRECTORY} — run \`deno task --cwd pages build\``
    : `dist/ is stale — run \`deno task --cwd pages build\``
  check("dist/ was built from the current working tree", ok, detail)
  return ok
}

/**
 * Assert the tags in the served document's `<head>` that leave the page: what a search engine
 * indexes and what a link preview shows (#213).
 *
 * Before this, the static phase read nothing inside `<head>`, so a canonical address pointing at
 * the wrong origin, a missing description or a duplicated tag deployed green, and every change to
 * the head was proven by someone diffing two builds by hand. Each tag is counted as well as read:
 * two of a tag is the shape a well-meant workaround takes — a corrected tag written by hand beside
 * the one `SEOHead` renders — and a reader of the page gets whichever one a crawler happens to pick.
 *
 * Only the head is searched, so a tag quoted in a card's usage snippet can never count. Attributes
 * are matched single- or double-quoted and in any order: `preact-render-to-string` emits double
 * quotes today, but a pattern that matched only those would report a single-quoted tag as missing
 * rather than wrong.
 *
 * @param html The served `index.html`.
 */
function headChecks(html: string): void {
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? ""
  const tags = (pattern: RegExp) => [...head.matchAll(pattern)].map((match) => match[0])
  const attribute = (tag: string, name: string) =>
    tag.match(new RegExp(`\\s${name}=(["'])([\\s\\S]*?)\\1`, "i"))?.[2]
  const counted = (found: readonly string[]) =>
    found.length === 1
      ? found[0]
      : `${found.length} tag(s)${found.length ? `: ${found.join(" ")}` : ""}`

  // The same origin and base `build.ts` writes into the tag, read from the same variables, so a
  // build for a custom domain is held to its own address rather than to the default one.
  const canonicalHref = new URL(BASE, ORIGIN).href
  const canonicals = tags(/<link\b[^>]*\srel=["']canonical["'][^>]*>/gi)
  check(
    `exactly one canonical link, pointing at ${canonicalHref}`,
    canonicals.length === 1 && attribute(canonicals[0], "href") === canonicalHref,
    counted(canonicals),
  )

  const titles = tags(/<title\b[^>]*>[\s\S]*?<\/title>/gi)
  const titleText = titles.length === 1 ? titles[0].replace(/<[^>]*>/g, "").trim() : ""
  check("exactly one <title>, with text", titles.length === 1 && titleText !== "", counted(titles))

  const descriptions = tags(/<meta\b[^>]*\sname=["']description["'][^>]*>/gi)
  check(
    "exactly one description meta tag, with content",
    descriptions.length === 1 && (attribute(descriptions[0], "content") ?? "").trim() !== "",
    counted(descriptions),
  )

  // The demo passes no `ogImage` (its only image is a 32×32 favicon), so `SEOHead` must derive
  // `summary` rather than the `summary_large_image` a hard-coded card type used to publish — see
  // #212. Exactly one tag: a workaround that hand-wrote a corrected tag beside the helper's own,
  // rather than fixing the derivation, would ship two `twitter:card` tags and this would catch it.
  const twitterCards = tags(/<meta\b[^>]*\sname=["']twitter:card["'][^>]*>/gi)
  check(
    "exactly one twitter:card tag, publishing summary for a page with no preview image",
    twitterCards.length === 1 && attribute(twitterCards[0], "content") === "summary",
    counted(twitterCards),
  )
}

/** Read the artefact and assert its shape. */
async function staticPhase(): Promise<void> {
  console.log(`static phase — ${DIST_DIRECTORY}`)

  let html: string
  try {
    html = await Deno.readTextFile(join(DIST_DIRECTORY, "index.html"))
  } catch {
    console.error(`no build found in ${DIST_DIRECTORY} — run \`deno task build\` first`)
    Deno.exit(1)
  }

  const cssHref = html.match(/<link rel="stylesheet" href="([^"]+)"/)?.[1] ?? ""
  const islandSrc = html.match(/<script type="module" src="([^"]+)"/)?.[1] ?? ""

  check("stylesheet href is base-prefixed", cssHref.startsWith(BASE), cssHref)
  check("island src is base-prefixed", islandSrc.startsWith(BASE), islandSrc)
  check(
    "the host page opts into the preset",
    /<body class="[^"]*theme-base/.test(html),
    "body.theme-base",
  )

  headChecks(html)

  const stylesheet = await readAsset(cssHref)
  const island = await readAsset(islandSrc)

  check("browser JS is emitted, not only markup", island.length > 10_000, `${island.length} bytes`)
  check(
    "the island ships the host page",
    island.includes("live UI guide"),
    "page title string found in the bundle",
  )
  check(
    "tokens.css reaches the build",
    stylesheet.includes("--color-primary"),
    "custom property found in the compiled CSS",
  )
  check(
    "preset.css reaches the build",
    stylesheet.includes(".theme-base") && stylesheet.includes(".btn"),
    ".theme-base and .btn rules found",
  )

  // The served document is every page of the guide at once, which is what a reader without
  // JavaScript gets and what the island hydrates before it reads the address. It is not a page of
  // its own: nothing links to it. Each page on its own is rendered here from the same `App`, and has
  // to carry its own cards and no others: that is the page a reader with JavaScript sees once the
  // address is read.
  check(
    "index.html prerenders every page of the guide at once",
    html.includes(`data-guide-page="all"`),
    `data-guide-page="all"`,
  )
  // The guide draws its own footer (#400), so the served document carries exactly that one outside
  // the demo cards; `SiteFooter`'s card draws a footer of its own inside its card.
  const outsideDemos = html.replace(/<article id="demo-[^"]+"[\s\S]*?<\/article>/g, "")
  const footers = outsideDemos.match(/<footer[\s>]/g)?.length ?? 0
  check(
    "index.html links no Everything page and carries the guide's footer alone",
    !html.includes(`href="#/all"`) && !html.includes(`data-guide-page-link="all"`) &&
      footers === 1 && html.includes(`data-e2e="ui-guide-footer"`),
    `no #/all link, no page link for it, ${footers} <footer>`,
  )
  const wrongPages = guidePages.flatMap((page) => {
    const markup = renderApp(pageHref(page.id))
    const own = page.sections.flatMap((section) => section.names).map(demoElementId).sort()
    const rendered = [...markup.matchAll(/<article id="(demo-[^"]+)"/g)].map((match) => match[1])
      .sort()
    const current = new RegExp(`aria-current="page" data-guide-page-link="${page.id}"`)
    return markup.includes(`data-guide-page="${page.id}"`) && current.test(markup) &&
        rendered.join() === own.join()
      ? []
      : [`${page.id} (${rendered.length} cards, ${own.length} its own)`]
  })
  check(
    "every guide page renders alone, marked current, with its own cards and no others",
    wrongPages.length === 0,
    wrongPages.length === 0
      ? `${guidePages.length} pages: ${guidePages.map((page) => page.id).join(", ")}`
      : `wrong: ${wrongPages.join(", ")}`,
  )

  // Counted against the catalogue rather than the `ui` barrel: the cards the guide renders are the
  // registry's, and every covered package contributes some.
  const named = catalogueNames.filter((name) => html.includes(`id="${demoElementId(name)}"`))
  check(
    "every component has a prerendered card",
    named.length === catalogueNames.length,
    `${named.length}/${catalogueNames.length}`,
  )
  const sections = catalogueSections.filter((section) => html.includes(`id="${section.id}"`))
  check(
    "every catalogue section is prerendered",
    sections.length === catalogueSections.length,
    sections.map((section) => section.id).join(", "),
  )
  check("the icon gallery is prerendered", /data-icon="Icon/.test(html), "data-icon cells in HTML")

  // Read one card at a time: the host page's navigation has copy buttons of its own, so a count over
  // the whole document would pass with no card carrying one. An `<article>` holds no nested article,
  // which is what makes the non-greedy match a card.
  const cards = [...html.matchAll(/<article id="demo-[^"]+"[\s\S]*?<\/article>/g)].map((match) =>
    match[0]
  )
  const withoutSnippet = cards.filter((card) =>
    // The `<pre>`'s name quotes the card's label, `<Button /> snippet`, so a `>` can sit in a value.
    !/data-e2e="usage"><details[^>]*><summary[^>]*>[\s\S]*?Code<\/summary><pre(?:[^>"]|"[^"]*")*><code>/
      .test(
        card,
      )
  )
  const withoutCopy = cards.filter((card) =>
    !/data-e2e="usage"[\s\S]*?aria-label="Copy the [^"]+ snippet"/.test(card)
  )

  check(
    "every card prerenders its usage snippet",
    cards.length === catalogueNames.length && withoutSnippet.length === 0,
    `${
      cards.length - withoutSnippet.length
    }/${catalogueNames.length} cards carry the details/pre pair`,
  )
  check(
    "every card's usage block has a labelled copy control",
    cards.length === catalogueNames.length && withoutCopy.length === 0,
    `${cards.length - withoutCopy.length}/${catalogueNames.length} cards label their copy control`,
  )

  // The class chapter is the part of the stylesheet a component cannot demonstrate; assert the
  // sections ship their cards rather than trusting the section loop above to imply it.
  const classCards = catalogueSections
    .filter((section) => section.kind === "class")
    .flatMap((section) => section.names)
  const rendered = classCards.filter((name) => html.includes(`id="${demoElementId(name)}"`))
  check(
    "every theme-class card is prerendered",
    rendered.length === classCards.length,
    `${rendered.length}/${classCards.length} — ${classCards.join(", ")}`,
  )

  // Hash routing: under it the one document *is* every route, so the artefact's own route echo is
  // checked here as well as at build time — this reads the bytes that are actually served, and the
  // third check is the one that says the navigation links to the routes the resolver accepts.
  let routes: ReturnType<typeof routeTableFromHtml> | undefined
  try {
    routes = routeTableFromHtml(html)
  } catch {
    routes = undefined
  }

  check(
    "the document echoes the route table",
    routes !== undefined,
    routes ? `${routes.sections.length} sections, ${routes.demos.length} demos` : "no route echo",
  )
  const routeDrift = routes ? routeTableDrift(routes) : ["the document carries no route echo"]
  check(
    "every echoed route resolves back to its own section or demo",
    routeDrift.length === 0,
    routeDrift.length === 0 ? "every entry round-tripped" : routeDrift.join(" | "),
  )

  // A route no link points at would be a page nobody can reach; a link pointing at a route the
  // resolver refuses would be a dead link. Both directions, over the whole catalogue: the served
  // document's navigation lists every page, section and card.
  const routeEntries = [
    ...(routes?.pages ?? []),
    ...(routes?.sections ?? []),
    ...(routes?.demos ?? []),
  ]
  const linked = routeEntries.filter((entry) => html.includes(`href="${entry.href}"`))
  check(
    "every emitted route is a link in the prerendered navigation",
    linked.length > 0 && linked.length === routeEntries.length,
    `${linked.length}/${routeEntries.length} routes carry their canonical href`,
  )
}

/** Fetch one built asset and assert it is served at the deployed base. */
async function readAsset(href: string): Promise<string> {
  const relative = href.startsWith(BASE) ? href.slice(BASE.length) : href
  try {
    const bytes = await Deno.readFile(join(DIST_DIRECTORY, relative))
    check(`asset exists: ${relative}`, bytes.length > 0, `${bytes.length} bytes`)
    return new TextDecoder().decode(bytes)
  } catch {
    check(`asset exists: ${relative}`, false, "404")
    return ""
  }
}

/** The outcome of looking for a browser to drive. */
interface ChromiumLookup {
  /** The executable to drive, or `undefined` when nothing ran. */
  executable?: string
  /** Evidence for the check: what ran, or what was tried and did not. */
  detail: string
}

/**
 * Find a Chromium to drive.
 *
 * `CHROME_PATH`, when set, is the only candidate: a configured path that does not run is a
 * misconfiguration, and silently falling back to some other browser on the machine would hide it.
 * The returned detail says which of the two happened, because the caller turns it into a check.
 *
 * @returns The executable and how it was found, or no executable and why there is none.
 */
async function findChromium(): Promise<ChromiumLookup> {
  const configured = Deno.env.get("CHROME_PATH")
  const candidates = configured ? [configured] : CHROMIUM_CANDIDATES

  for (const candidate of candidates) {
    try {
      const { success } = await new Deno.Command(candidate, {
        args: ["--version"],
        stdout: "null",
        stderr: "null",
      }).output()
      if (success) return { executable: candidate, detail: `${candidate} --version ran` }
    } catch {
      // Not installed; try the next one.
    }
  }

  return {
    detail: configured
      ? `CHROME_PATH is set to \`${configured}\` and that path did not run`
      : `none of ${CHROMIUM_CANDIDATES.join(", ")} ran — set CHROME_PATH, ` +
        `or pass --static to skip the browser on purpose`,
  }
}

/** How long one launch attempt waits for Chromium's port file — see {@link launchOnce}. */
const LAUNCH_PORT_TIMEOUT_MS = 15_000
/** How long one launch attempt waits for a DevTools target once the port is known. */
const LAUNCH_CONNECT_TIMEOUT_MS = 10_000
/**
 * Hard ceiling on one whole launch attempt, belt-and-suspenders alongside the two bounds above: a
 * review of this file found `connect()`'s own request to the debugging endpoint could still hang
 * past its stated timeout before that request carried its own abort signal, and this is what caught
 * it regardless of which particular step inside `launchOnce` turns out to be the unbounded one next
 * time. Port wait plus connect wait plus five seconds' slack for everything in between.
 */
const LAUNCH_ATTEMPT_TIMEOUT_MS = LAUNCH_PORT_TIMEOUT_MS + LAUNCH_CONNECT_TIMEOUT_MS + 5_000
/**
 * How long the browser phase may go without a check finishing or a block starting before it is
 * torn down and reported as hung — the limit that catches a hang (#239, #466).
 *
 * It bounds the gap between two checks, not the run, so it does not have to grow as checks are
 * added. `pages/README.md` ("How long a run may take") has the measurements it was sized from. It
 * stays above a spec's own limit (`e2e/runner.ts`), so a slow spec fails under its own name.
 */
const STALL_LIMIT_MS = 150_000

/**
 * How long the whole browser phase may take, however steadily it records checks — a backstop for a
 * run that never stops making progress, not the limit a hang meets first ({@link STALL_LIMIT_MS}
 * is). `pages/README.md` ("How long a run may take") has how it was sized.
 */
const PHASE_CEILING_MS = 30 * 60_000

/**
 * One Chromium launch attempt: a fresh profile, a spawned process, a bounded wait for its DevTools
 * port and target, all inside {@link LAUNCH_ATTEMPT_TIMEOUT_MS}.
 *
 * `lifecycle.trackAttempt` is called the moment the process exists, before either bounded wait —
 * that ordering is what lets a phase limit or a signal that fires while this attempt is still
 * running reach the process it already spawned, rather than only ever seeing a finished
 * `ChromiumSession`; see {@link ChromiumLifecycle}'s own doc for the gap this closes, and for the
 * narrower gap review found afterwards: a launch that fails now tears itself down through
 * `lifecycle.endChromium()` rather than calling `shutdownChromium` directly, which is what keeps the
 * attempt tracked for the whole duration of its own cleanup instead of only until this function
 * decided to start tearing it down.
 *
 * The `teardownStarted` check below closes a third gap, found the same way: `withOneRetry`'s retry —
 * spawning attempt 2 after attempt 1 fails — and a `teardown()` call racing it over the very same
 * failed attempt's cleanup are two `.then()`s on one shared promise, and the retry was measured to
 * consistently run *after* `teardown()`'s own continuation had already finished and control had
 * already reached `Deno.exit(1)`. A process spawned at that point has nothing left holding it, however
 * promptly `trackAttempt` tries to tear it down — reproduced live: a fake browser that never answers,
 * a SIGTERM roughly fifteen seconds into attempt 1, and attempt 2's own fake browser process still
 * running, under a fresh profile, after `verify.ts` itself had already exited. Refusing to spawn
 * anything once teardown has begun is what actually closes it, rather than trying to win a race that
 * was already lost by the time this function would have started.
 *
 * @param chromium Executable to launch.
 * @param lifecycle Tracks this attempt so an external teardown can reach it.
 * @returns A live session, or the reason this attempt did not produce one.
 */
async function launchOnce(
  chromium: string,
  lifecycle: ChromiumLifecycle,
): Promise<AttemptResult<ChromiumSession>> {
  if (lifecycle.teardownStarted) {
    return { ok: false, reason: "teardown already started — the browser phase is exiting" }
  }

  const profile = await Deno.makeTempDir({ prefix: "pages-chromium-" })
  let process: Deno.ChildProcess | undefined

  try {
    process = new Deno.Command(chromium, {
      args: [
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--disable-dev-shm-usage",
        "--no-first-run",
        // Keep the checks silent: a demo such as `YouTubeVideo` autoplays once it is pressed, and
        // headless Chromium plays its sound through the machine's speakers.
        "--mute-audio",
        // Keep every browser's viewport the same height. Chrome for Testing, the build in
        // Playwright's CI image, shows an info bar that took 56px off the page (780×437 against
        // 780×493), and a Combobox's last row fell below the fold.
        "--disable-infobars",
        // Tell the browser it has a mouse. Headless Chromium otherwise answers `(hover: none)` and
        // `(pointer: none)`, and Tailwind compiles every `hover:` and `group-hover:` utility inside
        // `@media (hover: hover)` — so without this flag not one hover style in the library applies
        // in any check, and a tooltip that appears on hover cannot be shown by hovering. The two
        // emulation routes were both measured not to cover these features: neither
        // `Emulation.setEmulatedMedia` (with `hover`/`pointer` and with `any-hover`/`any-pointer`)
        // nor a device-metrics override changes what `matchMedia` answers. `2` is Blink's
        // "hover" hover type and `4` its "fine" pointer type. `hoverCapability` below is the check
        // that this flag is still doing its job.
        "--blink-settings=primaryHoverType=2,availableHoverTypes=2," +
        "primaryPointerType=4,availablePointerTypes=4",
        "--remote-debugging-port=0",
        `--user-data-dir=${profile}`,
        "about:blank",
      ],
      // Deliberately *not* `detached: true`, and this is the second time this line has been
      // written: an earlier version of this fix spawned Chromium detached, in its own session, so
      // that `shutdownChromium` could reach its whole process-group with one signal. A review of
      // that fix measured the cost: a signal sent to this script's own process group — `timeout`,
      // Ctrl-C — no longer reached Chromium at all, because it was no longer a member of that group.
      // `timeout 25 deno task --cwd pages verify` left ten of its processes running. Sharing this
      // process's group instead is what lets those signals reach Chromium directly; `shutdownChromium`
      // no longer depends on a process group at all — see its own doc.
      stdout: "null",
      stderr: "null",
    }).spawn()

    lifecycle.trackAttempt({ process, profile })

    const devtools = await Promise.race([
      (async () => {
        const port = await debuggingPort(profile, LAUNCH_PORT_TIMEOUT_MS)
        return await connect(port, LAUNCH_CONNECT_TIMEOUT_MS)
      })(),
      new Promise<never>((_, reject) => {
        setTimeout(
          () =>
            reject(
              new Error(`the launch attempt exceeded its ${LAUNCH_ATTEMPT_TIMEOUT_MS}ms budget`),
            ),
          LAUNCH_ATTEMPT_TIMEOUT_MS,
        )
      }),
    ])

    const session: ChromiumSession = { process, profile, devtools }
    lifecycle.trackSession(session)
    return { ok: true, value: session }
  } catch (error) {
    if (process) {
      // `trackAttempt` above already made this attempt visible to `lifecycle`; tearing it down
      // through `endChromium` (rather than calling `shutdownChromium` directly, the previous shape
      // here) is what keeps it tracked for the whole duration of this cleanup, so a signal that
      // arrives mid-cleanup shares this exact promise instead of finding nothing to act on —
      // reproduced in review with a fake browser and a SIGTERM roughly 15s into the first attempt.
      await lifecycle.endChromium()
    } else {
      // The spawn itself never produced a process — nothing is tracked, and nothing is racing a
      // signal for it, so removing just the profile directory this attempt created is enough.
      await shutdownChromium(undefined, profile)
    }
    return { ok: false, reason: describeError(error) }
  }
}

/**
 * Launch Chromium, retrying once on a fresh profile — see {@link withOneRetry}.
 *
 * The comments on `#239` show the launch itself sometimes fails outright — Chromium never writes a
 * port file, independent of anything this phase does afterwards. One retry turns a rare launch
 * failure into a rare *named* check failure instead of losing the whole phase to it.
 *
 * @param chromium Executable to launch.
 * @param lifecycle Tracks whichever attempt is in progress, then the session that succeeds.
 * @returns The live session, or `undefined` after both attempts failed — the failure is already a
 * recorded check by the time this returns.
 */
async function launchChromium(
  chromium: string,
  lifecycle: ChromiumLifecycle,
): Promise<ChromiumSession | undefined> {
  const budgetSeconds = Math.round((2 * LAUNCH_ATTEMPT_TIMEOUT_MS) / 1000)
  const checkName = `Chromium started within ${budgetSeconds}s (2 attempts)`

  return await withOneRetry(
    () => launchOnce(chromium, lifecycle),
    checkName,
    check,
    (reason) => console.log(`launch attempt 1 failed (${reason}) — retrying with a fresh profile`),
  )
}

/**
 * Drive the page in headless Chromium and assert the interactions.
 *
 * The whole phase races a watchdog (#466): everything below runs inside `work`, and the watchdog
 * stops the phase when no check has finished and no block has started for 150 seconds, or when the
 * phase has run 30 minutes in all, both multiplied by `--cpu-throttle` (see {@link phaseVerdict}).
 * So a hang anywhere inside `work` — a `DevTools` call with no timeout of its own would be the
 * classic case, which is why every one now has one — still lets `verify` exit non-zero instead of
 * waiting forever. The watchdog cannot know what `work` was doing, so it reads
 * {@link currentBlockName} and {@link lastCheckName} instead: the block `runBlocks` was inside when
 * it fired, and the last check that finished before that.
 *
 * A `SIGINT`/`SIGTERM`/`SIGHUP` listener gives this the same chance the watchdog gets: without
 * one, Deno's default handling for those signals is to exit immediately, and `teardown` never runs at
 * all — found in review, alongside the `detached: true` removal above that lets those signals reach
 * Chromium's process group in the first place.
 *
 * `work`'s own `finally`, the watchdog and every signal handler all call `teardown` — really
 * `lifecycle.teardown`, one promise shared by every caller (see {@link ChromiumLifecycle}) — so
 * whichever fires first does the actual killing, and a second caller awaits that same completion
 * instead of returning early.
 */
async function browserPhase(): Promise<void> {
  // `--only` is resolved and validated before `commitBlocks`, for the same reason that call is
  // already first: an unknown block name is a misconfiguration this phase should refuse before it
  // goes anywhere near a browser, not a failure buried among checks that never had anything to do
  // with it.
  let activeBlocks = PACKAGE_BLOCKS
  if (ONLY && EXCEPT) {
    check("--only and --except are not passed together", false, "both were passed")
    return
  }
  if (EXCEPT) {
    // The same three refusals as `--only` below, for the same reason: a part of a split run that
    // quietly ran no block, or fewer than it was meant to, would report a spotless short run.
    const selection = selectBlocks(PACKAGE_BLOCKS, EXCEPT)
    if (EXCEPT.length === 0 || selection.unknown.length > 0) {
      check(
        "--except names only known package blocks, and at least one",
        false,
        `${
          EXCEPT.length === 0 ? "--except was empty" : `unknown: ${selection.unknown.join(", ")}`
        }` +
          ` — known blocks: ${PACKAGE_BLOCKS.map((block) => block.name).join(", ")}`,
      )
      return
    }
    if (selection.excluded.length === 0) {
      check("--except leaves at least one package block to run", false, "it named every block")
      return
    }
    activeBlocks = selection.excluded
  }
  if (ONLY) {
    // `--only=` with nothing after the `=` parses to an empty list rather than `undefined` — still
    // truthy, so still worth its own name here rather than silently selecting zero blocks and
    // reporting a spotless "0/0 checks passed" for a run that touched nothing.
    if (ONLY.length === 0) {
      check("--only names at least one known package block", false, "--only was empty")
      return
    }
    const selection = selectBlocks(PACKAGE_BLOCKS, ONLY)
    if (selection.unknown.length > 0) {
      check(
        "--only names only known package blocks",
        false,
        `unknown: ${selection.unknown.join(", ")} — known blocks: ` +
          PACKAGE_BLOCKS.map((block) => block.name).join(", "),
      )
      return
    }
    activeBlocks = selection.selected
  }
  if (COMPONENT !== undefined) {
    const blocks = [
      UI_CHECK_FILES.some((file) => ofComponent(file, COMPONENT)) ? "ui" : undefined,
      Object.keys(specsByFile).some((file) => ofComponent(file, COMPONENT)) ? "e2e" : undefined,
    ]
    if (ONLY || EXCEPT || !blocks.some((block) => block !== undefined)) {
      check(
        "--component names a file under checks/ui/ or e2e/ui/, without --only or --except",
        false,
        ONLY || EXCEPT
          ? "--only or --except was passed too"
          : `no file matches "${COMPONENT}" — known: ${
            [...new Set([...UI_CHECK_FILES, ...Object.keys(specsByFile)])].sort().join(", ")
          }`,
      )
      return
    }
    activeBlocks = PACKAGE_BLOCKS.filter((block) => blocks.includes(block.name))
  }
  if (GREP !== undefined) {
    const searched = await specsInScope(false)
    const matched = ONLY || EXCEPT || GREP.trim() === "" ? [] : byName(searched, GREP)
    if (matched.length === 0) {
      check(
        "--grep names text found in an e2e spec's name, without --only or --except",
        false,
        ONLY || EXCEPT
          ? "--only or --except was passed too"
          : GREP.trim() === ""
          ? "--grep was empty"
          : `no spec name contains "${GREP}" — searched ${searched.length} specs`,
      )
      return
    }
    activeBlocks = PACKAGE_BLOCKS.filter((block) => block.name === "e2e")
  }
  const hasE2e = activeBlocks.some((block) => block.name === "e2e")
  const e2eSpecCount = E2E_SHARD && hasE2e ? (await specsInScope(true)).length : undefined
  const refusal = shardRefusal(E2E_SHARD, hasE2e, e2eSpecCount)
  if (refusal) {
    check(refusal.check, false, refusal.detail)
    return
  }
  if (Number.isNaN(REPEAT) || (REPEAT > 1 && !activeBlocks.some((block) => block.name === "e2e"))) {
    check(
      "--repeat names a whole number of at least 1, for a run with the e2e block",
      false,
      Number.isNaN(REPEAT)
        ? "the value is not a whole number of at least 1"
        : "this run has no e2e block",
    )
    return
  }

  // Commit to the package blocks before anything can go wrong, so that a phase which dies during
  // startup still reports which blocks it meant to run. `--static` never reaches this line, which
  // is what keeps a deliberate skip from being reported as ten lost blocks.
  commitBlocks(activeBlocks.map((block) => block.name))

  // A missing browser is a failure, not a skip. This phase carries every assertion about behaviour
  // the markup cannot show, so a run that quietly dropped it and still exited 0 reported a green
  // check for code nothing had executed. `--static` is the one explicit way to leave it out.
  const { executable: chromium, detail } = await findChromium()
  check("a Chromium binary is available for the browser phase", chromium !== undefined, detail)
  if (!chromium) return

  console.log(`\nbrowser phase — ${chromium}`)

  let server: PreviewServer | undefined
  const lifecycle = new ChromiumLifecycle()
  const teardown = () => lifecycle.teardown(async () => await server?.close())

  const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const satisfies readonly Deno.Signal[]
  const onSignal = (signal: Deno.Signal) => async () => {
    console.error(`\n${signal} received — tearing down and exiting`)
    await teardown()
    Deno.exit(1)
  }
  const signalListeners = SIGNALS.map((signal) => [signal, onSignal(signal)] as const)
  for (const [signal, listener] of signalListeners) Deno.addSignalListener(signal, listener)

  noteProgress()
  const phaseStartedAt = performance.now()
  try {
    const work = (async (): Promise<void> => {
      try {
        server = await serveDist(DIST_DIRECTORY, BASE, 0)

        const session = await launchChromium(chromium, lifecycle)
        if (!session) return
        const { devtools } = session
        e2eTarget = {
          url: server.url,
          port: await debuggingPort(session.profile, LAUNCH_PORT_TIMEOUT_MS),
          cpuThrottle: CPU_THROTTLE,
        }

        await devtools.send("Runtime.enable", {})
        await devtools.send("Log.enable", {})
        await devtools.send("Network.enable", {})
        await devtools.send("Page.enable", {})
        await denyDownloads(devtools)
        // Every document this run loads, frames included, draws the Map card with the local tile,
        // so the checks never depend on the network (`pages/src/site.ts`).
        await devtools.send("Page.addScriptToEvaluateOnNewDocument", {
          source: `globalThis.${LOCAL_MAP_TILES_FLAG} = true`,
        })
        if (CPU_THROTTLE > 1) {
          devtools.callTimeoutMs = Devtools.DEFAULT_CALL_TIMEOUT_MS * CPU_THROTTLE
          await devtools.send("Emulation.setCPUThrottlingRate", { rate: CPU_THROTTLE })
        }

        await devtools.send("Page.navigate", { url: server.url })
        await devtools.next("Page.loadEventFired")

        const hydrated = await poll(
          () => devtools.evaluate<boolean>("document.documentElement.dataset.hydrated === 'true'"),
          10_000,
        )
        check(
          "the island hydrates the prerendered page",
          hydrated,
          "data-hydrated set by an effect",
        )

        await hoverCapability(devtools)

        if (hydrated) {
          // The catalogue's `DeletionValidation` demo (`crud/deletion-validation.tsx`) used to start
          // a smooth scroll toward itself on hydration — `#253` measured it still moving, roughly
          // 0 → 36,500px, when a block run started alone right after hydration; the block's own
          // `scrollIntoView` landed correctly, but one more frame of the still-running smooth
          // scroll moved the page under it before the first click arrived, 170–540px in the runs
          // measured. `#255` fixed the demo to start with an empty dependency list, and fixed the
          // component itself to scroll only when its dependency list changes to a new, non-empty
          // one, so hydration no longer starts a scroll at all.
          //
          // `settledScroll` alone is not enough to prove that: it is one read after two agree 100ms
          // apart, so a scroll whose first frame has not run yet — one `#255`'s own review measured
          // starting a full second after load — reads as a quiet page at 0 and passes right through
          // it. HOLD_MS below is how long this check keeps reading `scrollY` every
          // `HOLD_INTERVAL_MS` after the plain settle, requiring 0 on every read, wide enough (2s) to
          // run out a late-starting scroll instead of merely reducing the chance of missing one, the
          // same reasoning `pages/checks/system.ts`'s `waitForScrollSettle` applies to its own
          // full-second hold. A run where the page moves at any point in that window — one of
          // `DeletionValidation` or the demo scrolling on mount, early or late — fails loudly here
          // instead of leaving whichever block runs next to blame a stale coordinate on itself.
          const HOLD_MS = 2_000
          const HOLD_INTERVAL_MS = 100

          const settled = await settledScroll(devtools, { timeoutMs: 10_000 })
          let landedAt = await devtools.evaluate<number>("Math.round(globalThis.scrollY)")
          let heldAtTop = landedAt === 0
          const holdDeadline = Date.now() + HOLD_MS
          while (heldAtTop && Date.now() < holdDeadline) {
            await new Promise((done) => setTimeout(done, HOLD_INTERVAL_MS))
            landedAt = await devtools.evaluate<number>("Math.round(globalThis.scrollY)")
            heldAtTop = landedAt === 0
          }
          check(
            `the catalogue holds at the top of the page for ${HOLD_MS}ms after hydration and a settle`,
            settled && heldAtTop,
            !settled
              ? `scrollY was at ${landedAt} and still changing 10s after hydration`
              : heldAtTop
              ? `scrollY held at 0 for ${HOLD_MS}ms, read every ${HOLD_INTERVAL_MS}ms`
              : `scrollY moved to ${landedAt} during the ${HOLD_MS}ms hold after hydration`,
          )
          // A drill that cannot finish is one failed check, never a reason to skip the blocks.
          await recoveryDrill(devtools).catch((error) =>
            check("the recovery drill ran to completion", false, describeError(error))
          )
          await runBlocks(activeBlocks, devtools, resetAfterThrow)
        }

        const errors = devtools.problems()
        check(
          "no console errors, exceptions or failed requests",
          errors.length === 0,
          errors.length === 0 ? `${server.url} loaded clean` : errors.join(" | "),
        )
      } catch (error) {
        // A throw half-way through used to take `report()` with it: the process exited non-zero with
        // a stack trace and printed none of the checks that had already passed. Recorded as one more
        // failed check instead, so the run still reports and the reason sits in the same list.
        check("the browser phase ran to completion", false, describeError(error))
      } finally {
        await teardown()
      }
    })()

    // Both limits scale with the throttle, so a slower page is not reported as a hung one. The
    // watchdog looks once a second; a hang is reported at most a second past the stall limit.
    const limits = {
      stallMs: STALL_LIMIT_MS * CPU_THROTTLE,
      ceilingMs: PHASE_CEILING_MS * CPU_THROTTLE,
    }
    let watchdogTimer: ReturnType<typeof setInterval> | undefined
    const watchdog = new Promise<PhaseVerdict>((resolve) => {
      watchdogTimer = setInterval(() => {
        const verdict = phaseVerdict(performance.now() - phaseStartedAt, msSinceProgress(), limits)
        if (verdict !== PhaseVerdict.Running) resolve(verdict)
      }, 1_000)
    })

    const outcome = await Promise.race([work.then(() => "done" as const), watchdog])
    clearInterval(watchdogTimer)

    if (outcome !== "done") {
      const running = currentBlockName()
      const where = (running ? `; still running the ${running} checks` : "") +
        `; last completed check: ${lastCheckName() ?? "none"}`
      if (outcome === PhaseVerdict.Stalled) {
        check(
          "the browser phase kept finishing checks",
          false,
          `no check finished for ${Math.round(limits.stallMs / 1000)}s${where}`,
        )
      } else {
        check(
          "the browser phase finished within its ceiling",
          false,
          `no result after ${Math.round(limits.ceilingMs / 1000)}s${where}`,
        )
      }
      await teardown()
    }
  } finally {
    for (const [signal, listener] of signalListeners) Deno.removeSignalListener(signal, listener)
  }
}

/**
 * Assert that the browser answers the two media features Tailwind gates hover styles behind.
 *
 * This is an environment check rather than a component one, which is why it lives here next to the
 * hydration check rather than in a package's file: it asserts what the launch flags in
 * {@link browserPhase} bought, and it runs before any package's checks so that a run whose hover
 * styles were all gated out says so at the top rather than leaving a dozen later checks to fail for
 * a reason none of them names. Without the `--blink-settings` flag both of these read `false`.
 *
 * @param devtools The connected session.
 */
async function hoverCapability(devtools: Devtools): Promise<void> {
  const media = await devtools.evaluate<{ hover: boolean; pointer: boolean }>(`(() => ({
    hover: matchMedia("(hover: hover)").matches,
    pointer: matchMedia("(pointer: fine)").matches,
  }))()`).catch(() => undefined)

  check(
    "the browser reports that it can hover, so hover styles apply",
    media?.hover === true && media?.pointer === true,
    media === undefined
      ? "the page did not answer matchMedia"
      : `(hover: hover) ${media.hover}, (pointer: fine) ${media.pointer}`,
  )
}

/**
 * Deny every download for the run, so a real click on a real `<a download>` never saves a file into
 * this machine's own Downloads folder. Nothing in this run ever reads a saved file back; every
 * assertion about a download's bytes is made from inside the page.
 * `deny`, not `allow` plus a path inside the run's own profile: there is no legitimate download
 * this run ever needs to land on disk, so refusing every one outright is simpler than routing them
 * into a directory that then has to be trusted to exist and be cleaned up.
 *
 * `Browser.setDownloadBehavior` is tried first, and `Page.setDownloadBehavior` — older, deprecated,
 * but recognised by a wider range of Chromium builds — second, because a review found the first
 * command alone can abort the *entire* browser phase on a Chromium that does not recognise it: an
 * unhandled protocol error one second into the run took every package's checks down with it, not
 * only this button's, printing `FAIL the browser phase ran to completion` and nothing else. A build
 * that recognises neither command logs a note and the run continues regardless — a download landing
 * on disk in that case is a cost this run accepts rather than one worth failing the whole phase over.
 *
 * @param devtools The connected session.
 */
async function denyDownloads(devtools: Devtools): Promise<void> {
  try {
    await devtools.send("Browser.setDownloadBehavior", { behavior: "deny" })
    return
  } catch {
    // Fall through to the older, page-scoped command below.
  }

  try {
    await devtools.send("Page.setDownloadBehavior", { behavior: "deny" })
  } catch (error) {
    console.log(
      `neither Browser.setDownloadBehavior nor Page.setDownloadBehavior is supported here ` +
        `(${describeError(error)}) — downloads are not denied for this run`,
    )
  }
}

/** Whether any dialog is currently open in the page. */
function anyDialogOpen(devtools: Devtools): Promise<boolean> {
  return devtools.evaluate<boolean>(`document.querySelector("dialog[open]") !== null`)
}

/**
 * Close whatever dialog a throwing block left open, the way a person closes one.
 *
 * A dialog left in the top layer covers every check that runs after it, so something has to close
 * it — but `dialog.close()` closes it behind the owning component's back. A controlled Modal keeps
 * its open state in a signal the parent passed in; calling `close()` takes the element off the
 * screen and leaves that signal reading `true`, so the component believes it is still open and its
 * trigger stops working. Measured: a throw that left `ui`'s Modal open turned one contained failure
 * into five red checks in the `ui` block that pass on a clean run, with details that read like a
 * Modal defect.
 *
 * So Escape goes first. `pages/checks/ui.ts` proves that a real Escape press drives Modal's close
 * port, which is the path that puts the component's own state and the DOM back in agreement.
 * `dialog.close()` stays only as the fallback for a dialog that ignored Escape, and what the
 * fallback cannot do is exactly what the paragraph above describes: it clears the top layer and
 * nothing else, so a component whose open state lives outside the DOM is left believing it is open,
 * and checks after it may fail for a reason that has nothing to do with them.
 *
 * The Escape press is sent **only** when a dialog is actually open. Tooltip, Dropdown and Combobox
 * all listen for Escape, so an unconditional press would be the same class of mistake this function
 * exists to avoid — a recovery quietly changing state a later block reads.
 *
 * @param devtools The connected session.
 */
async function closeOpenDialog(devtools: Devtools): Promise<void> {
  if (!await anyDialogOpen(devtools)) return

  await pressKey(devtools, "Escape")
  if (await poll(async () => !await anyDialogOpen(devtools), 2_000)) return

  await devtools.evaluate(`(() => {
    for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close()
  })()`)
}

/**
 * Put the page back into a neutral state after a package's checks threw part-way.
 *
 * This runs only on the throwing path — {@link runBlocks} never calls it between two blocks that
 * finished — because an unconditional reset would hide the very failures this phase exists to
 * catch: a dialog that refuses to close should break the next block loudly rather than be tidied
 * away. What it undoes is the shared state a half-finished block plausibly leaves behind for the
 * next one: an open dialog sitting in the top layer above everything (through
 * {@link closeOpenDialog}, which explains why that step is not a bare `dialog.close()`), the
 * pointer resting on a card (the browser can hover now, so a stray pointer changes styles and
 * pauses toast timers), focus somewhere unexpected, and a scrolled page.
 *
 * It deliberately does **not** reload the page or reset the route. A block that navigated away is
 * not recovered from here; the blocks after it fail loudly, which is the honest outcome, and a
 * reload would cost a fresh hydration and could fail on its own.
 *
 * The scroll reset asks for `behavior: "instant"` on purpose. `pages/styles.css` sets
 * `scroll-behavior: smooth` on the document, so a plain `scrollTo(0, 0)` starts an animation still
 * running when the next block takes its first reading — measured: with that form, making `signals`
 * throw broke the calendar's "no key the grid answers scrolls the page" check in the `system`
 * block, which is a recovery inventing a failure rather than containing one.
 *
 * @param devtools The connected session.
 */
async function resetAfterThrow(devtools: Devtools): Promise<void> {
  await closeOpenDialog(devtools)

  await devtools.evaluate(`(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    window.scrollTo({ top: 0, behavior: "instant" })
  })()`)

  // Takes the pointer off whatever card it was left on, to the one corner every check parks in.
  await pointerToCorner(devtools)
}

/** The Modal card's controlled trigger, as a page expression — the one `checks/ui.ts` drives. */
const MODAL_TRIGGER =
  `[...(document.querySelector("#demo-Modal")?.querySelectorAll("button") ?? [])]
  .find((button) => button.textContent.trim().startsWith("default")) ?? null`

/** Whether the Modal card's dialog is in the top layer, as a page expression. */
const MODAL_SHOWN = `document.querySelector("#demo-Modal dialog")?.matches(":modal") === true`

/** What the drill left behind before it threw — the state the recovery is there to undo. */
interface Dirt {
  /** Whether the Modal was open, through its own trigger, when the block threw. */
  modalOpen: boolean
  /** Whether focus was inside the open dialog. */
  focusInside: boolean
  /** Whether the pointer was resting on the dialog. */
  pointerOnDialog: boolean
  /** `scrollY` when the block threw. */
  scrollY: number
}

/** What the page looks like straight after the recovery returned. */
interface Recovered {
  dialogOpen: boolean
  /** `document.activeElement`'s tag, `BODY` when nothing has focus. */
  focused: string
  scrollY: number
  /** Where the pointer last moved to, as the page saw it, and what rests under it there. */
  pointer: string
  /** Whether that is inside a card or a dialog, or the browser has a card or a dialog in `:hover`. */
  pointerOnCard: boolean
}

/**
 * Read the page straight after a recovery, before anything else has a chance to move it.
 *
 * The pointer is read where the page last saw it move — {@link recoveryDrill}'s listener records
 * every `mousemove` — and never parked again first: parking it here would put it in the corner
 * whatever the recovery did, and the check would pass with the recovery's own parking removed.
 *
 * @param devtools The connected session.
 */
function readRecovered(devtools: Devtools): Promise<Recovered> {
  return devtools.evaluate<Recovered>(`(() => {
    const last = globalThis.__verifyDrillPointer ?? null
    const at = last === null ? null : document.elementFromPoint(last.x, last.y)
    const hovered = document.querySelector("article:hover, dialog:hover") !== null
    return {
      dialogOpen: document.querySelector("dialog[open]") !== null,
      focused: document.activeElement?.tagName ?? "BODY",
      scrollY: Math.round(globalThis.scrollY),
      pointer: last === null
        ? "never moved"
        : "(" + last.x + ", " + last.y + ") over " + (at === null ? "nothing" : at.tagName),
      pointerOnCard: hovered || (at !== null && at.closest("article, dialog") !== null),
    }
  })()`)
}

/**
 * How many Escape key-downs reached the page since {@link recoveryDrill} started listening. The
 * listener is on `window`, in the capture phase, so it sees a press before any component can stop
 * it.
 */
function escapesSeen(devtools: Devtools): Promise<number> {
  return devtools.evaluate<number>(`globalThis.__verifyDrillEscapes ?? -1`)
}

/**
 * Make a throwaway block throw with the page dirty, let the real recovery run, and assert what it
 * left (#191).
 *
 * {@link resetAfterThrow} runs only after a package block throws, and no ordinary run throws, so
 * before this nothing automatic ever executed it — both defects found in it while it was written
 * were found by making a block throw by hand and comparing the runs line by line. This drill runs
 * in every browser phase, before the package blocks, so CI executes the recovery on every pull
 * request. It uses its own {@link Run}, with the same `runBlocks` and the same `resetAfterThrow`
 * the phase passes for the package blocks: the drill's deliberate throw never reaches this run's
 * ledger, only the checks below do.
 *
 * Two throws, because the recovery has two paths:
 *
 * - **A dialog was left open.** The throwing block opens the Modal card's controlled dialog
 *   through its own trigger, leaves focus inside it and the pointer on it, with the page scrolled
 *   down to the card. After the recovery: no dialog is open, and the Modal's trigger opens it
 *   again — which it does not when the dialog was closed behind the component's back with
 *   `dialog.close()`, since the component still believes it is open; the page is at its top at the
 *   first read and stays there — which it is not when the recovery's scroll is the page's smooth
 *   one, still running when the next block takes its first reading; nothing has focus; and the
 *   pointer rests off every card.
 * - **No dialog was open.** The recovery must press no Escape at all: Tooltip, Dropdown and
 *   Combobox answer one, so an unconditional press quietly changes state a later block reads. A
 *   listener counts every Escape that reaches the page; the first throw proves it counts the
 *   recovery's own press, so the zero here means something.
 *
 * The same listener records where the pointer last moved, which is how the first throw reads where
 * the recovery left it.
 *
 * Nothing here throws on the drill's own account: a Modal card that cannot be driven is a failed
 * check that says so, because without the dirt the drill proves nothing. The page is left at its
 * top with the pointer in the corner, and the first package block opens its own page after it.
 *
 * @param devtools The connected session, on a hydrated page.
 */
async function recoveryDrill(devtools: Devtools): Promise<void> {
  await openGuidePage(devtools, "ui")
  await devtools.evaluate(`(() => {
    globalThis.__verifyDrillEscapes = 0
    globalThis.__verifyDrillPointer = null
    globalThis.__verifyDrillListener ??= (event) => {
      if (event.type === "mousemove") {
        globalThis.__verifyDrillPointer = { x: event.clientX, y: event.clientY }
      } else if (event.key === "Escape") globalThis.__verifyDrillEscapes += 1
    }
    window.addEventListener("keydown", globalThis.__verifyDrillListener, { capture: true })
    window.addEventListener("mousemove", globalThis.__verifyDrillListener, { capture: true })
    return null
  })()`)

  try {
    await dialogLeftOpenDrill(devtools)
    await noDialogDrill(devtools)
  } finally {
    await devtools.evaluate(`(() => {
      window.removeEventListener("keydown", globalThis.__verifyDrillListener, { capture: true })
      window.removeEventListener("mousemove", globalThis.__verifyDrillListener, { capture: true })
      return null
    })()`).catch(() => undefined)
  }
  await freshPageAfterDrill(devtools)
}

/**
 * Reload the page the recovery drill used, so no block starts on what the drill left behind.
 *
 * The drill really opens and closes the Modal card, so that card's own state ("onClose last read
 * step 1") survives in the page. A full run hid it, because the blocks before the `ui-guide` block
 * happen to reload the page; a run filtered with `--only=ui-guide` did not, and its comparison of
 * the served text with the browser's text failed on the Modal card every time (#426).
 *
 * @param devtools The connected session.
 */
async function freshPageAfterDrill(devtools: Devtools): Promise<void> {
  const hydrated = await reloadAndHydrate(devtools, { ignoreCache: false })
  const readout = await devtools.evaluate<string>(
    `document.querySelector('#demo-Modal [data-e2e="modal-close-step"]')?.textContent ?? ""`,
  )
  check(
    "after the recovery drill the page is reloaded, with the Modal card as the server drew it",
    hydrated && readout.includes("nothing yet"),
    `hydrated ${hydrated}, Modal readout ${JSON.stringify(readout)}`,
  )
}

/**
 * The drill's first throw: a Modal left open — see {@link recoveryDrill}.
 *
 * @param devtools The connected session, on the guide's `ui` page.
 */
async function dialogLeftOpenDrill(devtools: Devtools): Promise<void> {
  let dirt: Dirt = { modalOpen: false, focusInside: false, pointerOnDialog: false, scrollY: 0 }
  const drill = new Run()
  await drill.runBlocks(
    [{
      name: "recovery drill",
      run: async () => {
        await centreInView(devtools, `document.querySelector("#demo-Modal")`)
        await devtools.evaluate(`((${MODAL_TRIGGER})?.focus(), null)`)
        await pressKey(devtools, "Enter")
        await poll(() => devtools.evaluate<boolean>(MODAL_SHOWN), 3_000)
        const centre = await devtools.evaluate<ViewportPoint | null>(`(() => {
        const dialog = document.querySelector("#demo-Modal dialog")
        if (dialog === null) return null
        const box = dialog.getBoundingClientRect()
        return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) }
      })()`)
        if (centre !== null) {
          await devtools.send("Input.dispatchMouseEvent", {
            type: "mouseMoved",
            x: centre.x,
            y: centre.y,
            button: "none",
            buttons: 0,
          })
        }
        dirt = await devtools.evaluate<Dirt>(`(() => {
        const dialog = document.querySelector("#demo-Modal dialog")
        return {
          modalOpen: ${MODAL_SHOWN},
          focusInside: dialog !== null && dialog.contains(document.activeElement),
          pointerOnDialog: dialog !== null && dialog.matches(":hover"),
          scrollY: Math.round(globalThis.scrollY),
        }
      })()`)
        throw new Error("the recovery drill's deliberate throw, with a Modal left open")
      },
    }],
    devtools,
    resetAfterThrow,
  )

  // Read before anything else moves the page or the pointer.
  const after = await readRecovered(devtools)
  const pressed = await escapesSeen(devtools)

  // Proves the page does not move, so it waits out the whole hold rather than polling for a change.
  const HOLD_MS = 1_000
  let heldAtTop = after.scrollY === 0
  const holdDeadline = Date.now() + HOLD_MS
  while (heldAtTop && Date.now() < holdDeadline) {
    await new Promise((done) => setTimeout(done, 100))
    heldAtTop = await devtools.evaluate<number>("Math.round(globalThis.scrollY)") === 0
  }

  // The component's own state, read the only way it shows: a trigger that still opens the dialog.
  await devtools.evaluate(`((${MODAL_TRIGGER})?.focus(), null)`)
  await pressKey(devtools, "Enter")
  const reopened = await poll(() => devtools.evaluate<boolean>(MODAL_SHOWN), 3_000)
  if (reopened) await pressKey(devtools, "Escape")
  const closedAgain = await poll(async () => !await devtools.evaluate<boolean>(MODAL_SHOWN), 3_000)

  const dirty = dirt.modalOpen && dirt.focusInside && dirt.pointerOnDialog && dirt.scrollY > 0
  const dirtDetail =
    `left behind: Modal open=${dirt.modalOpen}, focus inside=${dirt.focusInside}, ` +
    `pointer on it=${dirt.pointerOnDialog}, scrollY=${dirt.scrollY}`
  const stopped = drill.blocks.get("recovery drill") === BlockOutcome.StoppedPartWay

  check(
    "the recovery drill's block threw with a Modal open, focus in it, the pointer on it and the " +
      "page scrolled",
    stopped && dirty,
    stopped ? dirtDetail : "the drill's block did not throw, so the recovery never ran",
  )
  check(
    "after a throw that left a Modal open, the recovery closes it through the Modal's own close " +
      "path, so its trigger opens it again",
    dirty && !after.dialogOpen && pressed > 0 && reopened && closedAgain,
    !dirty
      ? `nothing to recover from — ${dirtDetail}`
      : after.dialogOpen
      ? "a dialog was still open after the recovery"
      : !reopened
      ? "the Modal's trigger no longer opens it: the dialog was closed behind the component's " +
        `back, and the component still believes it is open (${pressed} Escape press(es) seen)`
      : pressed === 0
      ? "the recovery closed the dialog without a single Escape reaching the page"
      : closedAgain
      ? `the recovery's Escape closed it; the trigger then opened it again and Escape closed it`
      : "the reopened Modal did not close on Escape",
  )
  check(
    `after the recovery the page is at its top on the first read and stays there for ${HOLD_MS}ms`,
    dirty && after.scrollY === 0 && heldAtTop,
    after.scrollY !== 0
      ? `scrollY read ${after.scrollY} straight after the recovery, from ${dirt.scrollY} — a ` +
        `scroll still running when the next block would take its first reading`
      : heldAtTop
      ? `scrollY 0 from ${dirt.scrollY}, read every 100ms for ${HOLD_MS}ms`
      : "scrollY left 0 after the recovery returned",
  )
  check(
    "after the recovery nothing has focus and the pointer rests off every card",
    dirty && after.focused === "BODY" && !after.pointerOnCard,
    `focus on ${after.focused}, pointer last moved to ${after.pointer}` +
      (after.pointerOnCard ? " inside a card or a dialog" : ""),
  )

  await devtools.evaluate(`(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    window.scrollTo({ top: 0, behavior: "instant" })
    return null
  })()`)
}

/**
 * The drill's second throw: nothing open — see {@link recoveryDrill}.
 *
 * @param devtools The connected session, on the guide's `ui` page, with the Escape listener armed.
 */
async function noDialogDrill(devtools: Devtools): Promise<void> {
  const before = await escapesSeen(devtools)
  const drill = new Run()
  let openBefore = true
  await drill.runBlocks(
    [{
      name: "recovery drill",
      run: async () => {
        openBefore = await anyDialogOpen(devtools)
        throw new Error("the recovery drill's deliberate throw, with no dialog open")
      },
    }],
    devtools,
    resetAfterThrow,
  )
  const pressed = (await escapesSeen(devtools)) - before

  check(
    "after a throw with no dialog open, the recovery presses no Escape a Tooltip, Dropdown or " +
      "Combobox would answer",
    !openBefore && before > 0 && pressed === 0 &&
      drill.blocks.get("recovery drill") === BlockOutcome.StoppedPartWay,
    openBefore
      ? "a dialog was already open, so this is not the no-dialog path"
      : before <= 0
      ? "the listener never saw the first drill's Escape, so a zero here would mean nothing"
      : `${pressed} Escape press(es) reached the page during the recovery`,
  )
}

/**
 * A package block that runs on one page of the guide: the page is opened first, because the guide
 * renders one page at a time and a block's cards are on its package's page.
 *
 * @param pageId The page the block's cards are on.
 * @param run The block.
 * @returns The block, preceded by opening its page.
 */
function onPage(
  pageId: GuidePageId,
  run: (devtools: Devtools) => Promise<void>,
): (devtools: Devtools) => Promise<void> {
  return async (devtools) => {
    await openGuidePage(devtools, pageId)
    await run(devtools)
  }
}

/**
 * The browser and the preview server the `e2e` block's Playwright specs run against. Set by
 * {@link browserPhase} once both exist, which is before any block runs.
 */
let e2eTarget: E2eTarget | undefined

/**
 * Whether the `e2e` block actually ran a non-empty shard — so {@link filteredRunNote} never prints
 * `SHARDED:` for a refused run or one whose browser never started (#1781).
 */
let e2eShardRan = false

/**
 * Run every Playwright spec under `pages/e2e/`. The runner reads the directory, so no list here
 * can leave a spec file out.
 *
 * @throws When the browser phase has not started the browser and the server yet, or a spec file
 * exports no specs.
 */
async function e2eSpecs(): Promise<void> {
  if (!e2eTarget) throw new Error("the e2e block ran before the browser and the server existed")
  const specs = await specsInScope(true)
  if (!E2E_SHARD) return await runSpecs(e2eTarget, repeated(specs, REPEAT))
  const shard = inShard(specs, E2E_SHARD)
  // A thrown block is one failed check, so an empty shard cannot pass as a spotless short run.
  if (shard.length === 0) {
    throw new Error(
      `e2e shard ${E2E_SHARD.index}/${E2E_SHARD.count} has none of ${specs.length} specs`,
    )
  }
  e2eShardRan = true
  console.log(
    `e2e shard ${E2E_SHARD.index}/${E2E_SHARD.count}: ${shard.length} of ${specs.length} specs`,
  )
  await runSpecs(e2eTarget, repeated(shard, REPEAT))
}

/**
 * The `e2e` specs `--component` picks — every spec without it — then, when `grep` is set, only
 * those `--grep` matches.
 */
async function specsInScope(grep: boolean): Promise<Spec[]> {
  const specs = COMPONENT === undefined
    ? await loadSpecs()
    : Object.entries(specsByFile).flatMap(([file, specs]) =>
      ofComponent(file, COMPONENT) ? specs : []
    )
  return grep && GREP !== undefined ? byName(specs, GREP) : specs
}

/**
 * Every workspace package's browser checks, in the one fixed order this file owns.
 *
 * Every package with something a browser can drive is named here, including the two that own no
 * check yet — `crud` and `charts` — so that a later PR adding a package's first check edits only
 * that package's file under `pages/checks/`, never this list. `cn` is the one workspace member
 * missing on purpose: it is a single class-name function with nothing a browser could drive.
 * `signals` has no catalogue section any more and still has a file: its checks drive the demo the
 * host page renders at the end of the UI page.
 *
 * `ui` runs last of the packages on purpose: its Modal checks (kept last within `ui.ts` for the
 * same reason) open a real modal dialog, and a dialog that refused to close would sit in the top
 * layer above every check that ran after it — a failure there would then take down checks that
 * have nothing to do with it.
 * Isolating the blocks from each other does not make that ordering redundant: it keeps a throw from
 * dropping the later packages, while the order keeps a *passing* block from leaving the page in a
 * state the next one cannot work in.
 *
 * `e2e` is not a package: it is every Playwright spec under `pages/e2e/` (#667). It runs after the
 * packages, and each spec opens its own page in its own browser context, so nothing a block above
 * left on the first page reaches it.
 *
 * Every block but `ui-guide` runs on its package's page ({@link onPage}); `ui-guide` checks the
 * shell itself and moves between pages on its own.
 *
 * One list, not ten calls, so the names the run commits to and the functions it calls cannot drift
 * apart — {@link browserPhase} commits these names before it has a browser to run them with.
 */
const PACKAGE_BLOCKS: readonly CheckBlock<Devtools>[] = [
  { name: "theme", run: onPage("theme", themeChecks) },
  { name: "icons", run: onPage("icons", iconsChecks) },
  { name: "ui-guide", run: uiGuideChecks },
  { name: "pages", run: onPage("overview", pagesChecks) },
  { name: "signals", run: onPage("ui", signalsChecks) },
  { name: "system", run: onPage("system", systemChecks) },
  { name: "crud", run: onPage("crud", crudChecks) },
  { name: "charts", run: onPage("charts", chartsChecks) },
  { name: "map", run: onPage("map", mapChecks) },
  { name: "ui", run: onPage("ui", (devtools) => uiChecks(devtools, COMPONENT)) },
  { name: "e2e", run: e2eSpecs },
]

/**
 * The lines that mark a run filtered by `--only`, `--except`, `--component` or `--grep`, sharded
 * or repeated — `undefined` on every full run.
 *
 * Names the blocks that ran, from {@link ranBlockNames} — not the blocks `ONLY` asked for, and not
 * the blocks committed: a refused request commits nothing, and a run whose browser never starts
 * commits blocks that then never run. Either way the line names only what the summary above it
 * counted.
 *
 * Passed to {@link report} as its `note`, which is what makes this the true last line of the run
 * regardless of how many check lines came before it — see that parameter's own doc for the
 * 136-line gap between a banner printed mid-run and the summary line a reader actually looks at,
 * which is the defect this replaces.
 */
function filteredRunNote(): string | undefined {
  const sharded = shardedRunLine(E2E_SHARD, e2eShardRan)
  const filtered = ONLY || EXCEPT || COMPONENT !== undefined || GREP !== undefined
    ? filteredRunLine(PACKAGE_BLOCKS.map((block) => block.name), ranBlockNames()) +
      (GREP === undefined || !ranBlockNames().includes("e2e")
        ? ""
        : `; e2e ran only specs containing "${GREP.trim()}" (--grep)`)
    : undefined
  const repeatedLine = REPEAT > 1 && ranBlockNames().includes("e2e")
    ? `REPEATED: e2e specs ran ${REPEAT} times (--repeat)`
    : undefined
  return [filtered, sharded, repeatedLine].filter((line) => line !== undefined).join("\n") ||
    undefined
}

/**
 * Refuse an invalid `--e2e-shard` value, a shard paired with `--static` or a run without the `e2e`
 * block, or an empty shard before touching `dist/` or starting a browser (#1781).
 */
async function checkShardArgs(): Promise<boolean> {
  if (E2E_SHARD === undefined) return true
  const hasE2e = !Deno.args.includes("--static") && (() => {
    if (ONLY && EXCEPT) return false
    if (ONLY) return ONLY.includes("e2e")
    if (EXCEPT) return !EXCEPT.includes("e2e")
    if (GREP !== undefined) return true
    if (COMPONENT !== undefined) {
      return Object.keys(specsByFile).some((file) => ofComponent(file, COMPONENT))
    }
    return true
  })()
  const specCount = E2E_SHARD && hasE2e ? (await specsInScope(true)).length : undefined
  const refusal = shardRefusal(E2E_SHARD, hasE2e, specCount)
  if (!refusal) return true
  check(refusal.check, false, refusal.detail)
  return false
}

if (!(await checkShardArgs())) {
  report()
}

if (!(await checkBuildFingerprint())) {
  report()
}

await staticPhase()
let note: string | undefined
if (Deno.args.includes("--static")) {
  console.log("\n--static — browser phase left out on purpose")
} else if (Number.isNaN(CPU_THROTTLE)) {
  check(
    "--cpu-throttle names a rate of at least 1",
    false,
    "the value is not a number of at least 1",
  )
} else {
  await browserPhase()
  const throttled = CPU_THROTTLE > 1
    ? `THROTTLED: the page ran ${CPU_THROTTLE} times slower (--cpu-throttle) — not a CI run`
    : undefined
  note = [filteredRunNote(), throttled].filter((line) => line !== undefined).join("\n") ||
    undefined
}
await lockfileChecks()
report(note)
