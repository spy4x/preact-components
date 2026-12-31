/**
 * Which published `@spy4x/preact-*` modules an app's imports reach, and the classes those modules
 * render. `preactThemeCss` (`vite.ts`) uses it for its `imports` option.
 */

import { EXPORTS, MODULES } from "./component-classes.ts"

/** One published module, keyed by its path in the repository, such as `ui/button.tsx`. */
export interface LibraryModule {
  /** The classes its own source renders, sorted. */
  classes: readonly string[]
  /** The keys of the library modules it imports, type-only imports left out. */
  imports: readonly string[]
}

/** One package's generated data, `classes/<package>.ts`. */
export interface LibraryPackage {
  /** The module behind each specifier the package publishes. */
  exports: Readonly<Record<string, string>>
  /** Every module the package publishes. */
  modules: Readonly<Record<string, LibraryModule>>
}

/**
 * The modules `specifiers` resolve to and every library module those import, across packages.
 *
 * `@spy4x/preact-theme` renders no component, so its specifiers reach nothing.
 *
 * @throws When a specifier is not one a `@spy4x/preact-*` package publishes.
 */
export function reachedModules(specifiers: readonly string[]): Set<string> {
  const reached = new Set<string>()
  for (const specifier of specifiers) {
    if (/^@spy4x\/preact-theme(\/|$)/.test(specifier)) continue
    const module = EXPORTS[specifier]
    if (!module) {
      throw new Error(`preactThemeCss imports: no @spy4x/preact-* package publishes "${specifier}"`)
    }
    reached.add(module)
  }
  // A Set visits what is added while it is walked, and adds each module once, so a cycle ends.
  for (const module of reached) {
    for (const imported of MODULES[module].imports) reached.add(imported)
  }
  return reached
}

/** The classes of `modules`, deduplicated, sorted and separated by spaces. */
export function classesOf(modules: Iterable<string>): string {
  return [...new Set([...modules].flatMap((module) => MODULES[module].classes))].sort().join(" ")
}

/** The checkout this file is in, when it runs from one and not from JSR. */
const CHECKOUT = new URL("../", import.meta.url).pathname

/**
 * The library module a Vite module id names, or `undefined` for any other id.
 *
 * It knows a module by its `jsr.io` URL, or by its path when the app links a checkout of this
 * repository. A copy from JSR's npm registry (`@jsr/spy4x__preact-*`) is not recognised.
 */
function moduleOf(id: string): string | undefined {
  const path = id.split(/[?#]/)[0]
  const jsr = /.*\/\/jsr\.io\/@spy4x\/preact-([a-z-]+)\/[^/]+\/(.+)$/.exec(path)
  if (jsr) return `${jsr[1]}/${jsr[2]}`
  const start = path.lastIndexOf(CHECKOUT)
  return start < 0 ? undefined : path.slice(start + CHECKOUT.length)
}

/**
 * The modules of a Vite build that render classes and are not in `reached`, sorted.
 *
 * @param ids Every module id of the build.
 */
export function uncoveredModules(ids: Iterable<string>, reached: ReadonlySet<string>): string[] {
  const uncovered = new Set<string>()
  for (const id of ids) {
    const module = moduleOf(id)
    if (module && MODULES[module]?.classes.length && !reached.has(module)) uncovered.add(module)
  }
  return [...uncovered].sort()
}
