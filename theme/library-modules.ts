/**
 * Which published `@spy4x/preact-*` modules an app's imports reach, and the classes those modules
 * render. `preactThemeCss` (`vite.ts`) uses it for its `imports` option.
 */

import { EXPORTS, MODULES } from "./component-classes.ts"
import { parse } from "@std/jsonc"
import { fromFileUrl } from "@std/path"
import { runtimeFileSystem } from "@spy4x/platform/server/runtime-fs"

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

/** Map a linked directory to its path in the library, caching misses as well as matches. */
async function libraryDirectory(dir: string, cache: Map<string, string>): Promise<string> {
  const cached = cache.get(dir)
  if (cached !== undefined) return cached
  const slash = dir.lastIndexOf("/")
  if (slash < 0) return ""
  const manifest = await runtimeFileSystem.readText(`${dir}/deno.json`)
  let prefix = ""
  if (manifest === null) {
    const parent = await libraryDirectory(dir.slice(0, slash), cache)
    if (parent) prefix = parent + dir.slice(slash)
  } else {
    const { name } = parse(manifest) as { name?: string }
    prefix = /^@spy4x\/preact-([a-z-]+)$/.exec(name ?? "")?.[1] ?? ""
  }
  cache.set(dir, prefix)
  return prefix
}

/** Use the resolved URL in a Deno id, even when the original specifier names another package. */
async function moduleOf(id: string, cache: Map<string, string>): Promise<string | undefined> {
  const resolved = /^\0deno::[^:]+::.*?::(.+)$/.exec(id)?.[1] ?? id
  let path = resolved.split(/[?#]/)[0]
  const jsr = /^https:\/\/jsr\.io\/@spy4x\/preact-([a-z-]+)\/[^/]+\/(.+)$/.exec(path)
  if (jsr) return `${jsr[1]}/${jsr[2]}`
  if (path.startsWith("file:///")) path = fromFileUrl(path).replaceAll("\\", "/")
  if (!/^(?:[A-Za-z]:)?\//.test(path) || path.includes("/node_modules/")) return
  const slash = path.lastIndexOf("/")
  const prefix = await libraryDirectory(path.slice(0, slash), cache)
  if (prefix) return prefix + path.slice(slash)
}

/**
 * Unreached styled modules and modules absent from this theme's data, sorted.
 *
 * @param ids Every module id of the build.
 */
export async function uncoveredModules(
  ids: Iterable<string>,
  reached: ReadonlySet<string>,
): Promise<string[]> {
  const uncovered = new Set<string>()
  const directories = new Map<string, string>()
  for (const id of ids) {
    const module = await moduleOf(id, directories)
    if (!module || module.startsWith("theme/") || reached.has(module)) continue
    if (MODULES[module]?.classes.length !== 0) uncovered.add(module)
  }
  return [...uncovered].sort()
}
