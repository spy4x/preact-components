/**
 * What a page that renders `SiteSearch` loads (#1361, #2393).
 *
 * arktype is about 157 KB, and its `new Function` probe runs at module load time and trips a
 * strict `script-src 'self'` policy even inside a dynamic import. `fetchSiteIndex` validates with
 * `@spy4x/search`'s `loadIndex` instead, so this walks the module graph `deno info --json` reports
 * for `site-search.tsx` and fails when arktype is reachable statically or dynamically.
 *
 * The palette itself loads on demand since #1403: `SiteSearch` draws its trigger and listens to
 * its hotkeys, and imports `site-search-palette.tsx`, which holds `CommandPalette` and the index
 * code, with `import()` on the first interaction.
 *
 * Runs on its own in the root `test` task, with `--allow-run=deno`: no other test gets that grant.
 */

import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { fromFileUrl } from "@std/path"

/** One module as `deno info --json` lists it. */
interface InfoModule {
  specifier: string
  dependencies?: { code?: { specifier: string }; isDynamic?: boolean }[]
}

/** What `deno info --json` prints: the graph's modules and the redirects between specifiers. */
interface Info {
  roots: string[]
  modules: InfoModule[]
  redirects: Record<string, string>
}

/** The module graph of `file`, as Deno resolves it. */
async function moduleGraph(file: string): Promise<Info> {
  const path = fromFileUrl(new URL(file, import.meta.url))
  const { success, stdout, stderr } = await new Deno.Command("deno", {
    args: ["info", "--json", path],
    stdout: "piped",
    stderr: "piped",
  }).output()
  if (!success) throw new Error(`deno info failed: ${new TextDecoder().decode(stderr)}`)
  return JSON.parse(new TextDecoder().decode(stdout))
}

/**
 * Every module reachable from the graph's root through runtime imports: type-only imports are
 * skipped, since a bundle erases them, and dynamic ones too unless `dynamic` is set.
 */
function reachable(info: Info, dynamic: boolean): Set<string> {
  const modules = new Map(info.modules.map((module) => [module.specifier, module]))
  const resolve = (specifier: string) => info.redirects[specifier] ?? specifier
  const seen = new Set<string>()
  const queue = info.roots.map(resolve)
  for (let specifier = queue.pop(); specifier !== undefined; specifier = queue.pop()) {
    if (seen.has(specifier)) continue
    seen.add(specifier)
    for (const dependency of modules.get(specifier)?.dependencies ?? []) {
      if (dependency.code === undefined || (dependency.isDynamic && !dynamic)) continue
      queue.push(resolve(dependency.code.specifier))
    }
  }
  return seen
}

/** The arktype modules among `specifiers`. */
const arktypeIn = (specifiers: Set<string>) =>
  [...specifiers].filter((specifier) => /(^npm:\/?|\/)(arktype|@ark\/)/.test(specifier))

/** The modules among `specifiers` that are this package's `file`, such as `command-palette.tsx`. */
const own = (specifiers: Set<string>, file: string) =>
  [...specifiers].filter((specifier) => specifier === new URL(file, import.meta.url).href)

/**
 * `fixture` under `testdata/`, bundled for the browser and minified the way `island-bundle.test.ts`
 * bundles one, with the modules matching `external` left as imports. A bundle without code
 * splitting inlines a dynamic import, so the palette's module is left out by name to see what a
 * split build loads before it.
 */
async function bundle(fixture: string, external?: string): Promise<string> {
  const { success, stdout, stderr } = await new Deno.Command("deno", {
    args: [
      "bundle",
      "--platform",
      "browser",
      "--minify",
      ...(external === undefined ? [] : [`--external=${external}`]),
      fromFileUrl(new URL(`./testdata/${fixture}`, import.meta.url)),
    ],
    stdout: "piped",
    stderr: "piped",
  }).output()
  if (!success) throw new Error(`deno bundle failed: ${new TextDecoder().decode(stderr)}`)
  return new TextDecoder().decode(stdout)
}

/**
 * Strings only the palette's code carries: `CommandPalette` opens its dialog with `showModal`, and
 * `fetchSiteIndex` says which address `answered` with an error.
 */
const PALETTE_MARKERS = ["showModal", " answered "]

/**
 * A ceiling on a closed `SiteSearch` island, Preact, signals and the hotkeys included: 38.6 KB
 * (15.2 KB gzipped) when the palette moved behind `import()`, from 246 KB with it (#1403).
 * Keeping Enter, Escape and Backspace and showing a busy trigger while the palette loads brings
 * the bundle to 41.2 KB (#2422).
 */
const CLOSED_ISLAND_CEILING_BYTES = 42_000

describe("SiteSearch's module graph", () => {
  it("reaches no arktype, statically or dynamically", async () => {
    const control = await moduleGraph("./testdata/island-arktype.ts")
    // The control: the walk must find arktype in a fixture that imports it, or a change in
    // `deno info`'s output would make the real check pass for the wrong reason.
    expect(arktypeIn(reachable(control, false))).not.toEqual([])
    const info = await moduleGraph("./site-search.tsx")
    expect(arktypeIn(reachable(info, true))).toEqual([])
    expect(arktypeIn(reachable(info, false))).toEqual([])
  })

  it("reaches the palette and CommandPalette only through a dynamic import", async () => {
    const info = await moduleGraph("./site-search.tsx")
    for (const file of ["./site-search-palette.tsx", "./command-palette.tsx"]) {
      // The control, as above: the walk that follows `import()` finds the module.
      expect(own(reachable(info, true), file)).not.toEqual([])
      expect(own(reachable(info, false), file)).toEqual([])
    }
  })

  // `site-search-index.ts` stays on the static graph: `searchPage` and `notFoundMatches`, which a
  // site's server imports from the same entry, use it. A bundle drops them when the island does
  // not, which only a bundle shows.
  it("ships a closed island without the palette or the index code, under its ceiling", async () => {
    // The control: inlined, the palette brings both markers, so their absence below means
    // something.
    const whole = await bundle("island-site-search.tsx")
    for (const marker of PALETTE_MARKERS) expect(whole).toContain(marker)
    const closed = await bundle("island-site-search.tsx", "*site-search-palette.tsx")
    for (const marker of PALETTE_MARKERS) expect(closed).not.toContain(marker)
    expect(closed.length).toBeLessThan(CLOSED_ISLAND_CEILING_BYTES)
  })
})
