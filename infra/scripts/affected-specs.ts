/**
 * Shared rules that decide which Playwright specs a pull request can affect (#2369). Used by both
 * `infra/scripts/browser-plan.ts` (before `deno install`, so it imports no npm packages) and
 * `pages/e2e/select.ts`, so the job plan and the runner always agree.
 *
 * @module
 */

import { dependants, type ImportGraph, importGraph, isEntry, type Sources } from "./import-graph.ts"
import { entryPoints, memberConfig, ROOT, workspaceMembers } from "./workspace.ts"

/** The repository's modules and the module behind each `@spy4x/preact-*` import. */
export interface Repository {
  sources: Sources
  packages: ReadonlyMap<string, string>
}

const SECTION = /^ui-guide\/sections\/[^/]+\.tsx$/
const RUNNABLE_SPEC = /^pages\/e2e\/(?:ui\/)?[^/]+\.spec\.ts$/
const UI_GUIDE_SPEC = "pages/e2e/ui-guide.spec.ts"
const UI_SPEC_INDEX = "pages/e2e/ui.spec.ts"
const MAX_E2E_SHARDS = 8

/**
 * Whether a changed file skips browser runs: Markdown, top-level server TypeScript, unit tests,
 * and generated `llms/*.txt` files (which `llms-txt.test.ts` guards in Woodpecker `check` and
 * `pages.spec.ts` checks nightly and in the smoke set).
 */
export function isHarmless(path: string): boolean {
  return path.endsWith(".md") || /^server\/[^/]*\.ts$/.test(path) ||
    /^llms\/[^/]+\.txt$/.test(path) || /\.test\.tsx?$/.test(path)
}

/**
 * Whether a changed file is one component package's own source, which narrows by its importers. Not
 * a translation catalog: every guide card reads those on a right-to-left page. Not a `+index` file:
 * the graph follows named imports past it.
 */
function isComponentSource(path: string): boolean {
  return /^(charts|crud|map|system|ui)\/.+\.tsx?$/.test(path) && !path.includes("/i18n/") &&
    !isEntry(path)
}

/** The runnable spec file paths discovered in `sources` (excluding the `ui.spec.ts` index). */
export function specFilesFrom(sources: Sources): string[] {
  return [...sources.keys()]
    .filter((path) => RUNNABLE_SPEC.test(path) && path !== UI_SPEC_INDEX)
    .sort()
}

/** How many e2e shards to schedule for `selected` files out of `total` spec files (1 to 8). */
export function shardsFor(selected: number, total: number): number {
  if (total <= 0) return MAX_E2E_SHARDS
  return Math.min(MAX_E2E_SHARDS, Math.max(1, Math.ceil((selected / total) * MAX_E2E_SHARDS)))
}

/** Read every module and package entry the import graph needs. */
export async function readRepository(root: URL = ROOT): Promise<Repository> {
  const sources = new Map<string, string>()
  const packages = new Map<string, string>()
  const read = async (directory: string) => {
    for await (const { name, isDirectory } of Deno.readDir(new URL(`${directory}/`, root))) {
      const path = `${directory}/${name}`
      if (isDirectory) await read(path)
      else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) {
        // Of the runner's own files only the specs count: a change to another one runs every spec.
        if (path.startsWith("pages/e2e/") && !name.endsWith(".spec.ts")) continue
        sources.set(path, await Deno.readTextFile(new URL(path, root)))
      }
    }
  }
  for (const member of await workspaceMembers(root)) {
    if (member === "pages") continue
    await read(member)
    for (const { subpath, href } of await entryPoints(await memberConfig(member, root))) {
      packages.set(`@spy4x/preact-${member}${subpath.slice(1)}`, href.slice(root.href.length))
    }
  }
  await read("pages/src")
  await read("pages/e2e")
  return { sources, packages }
}

/** Whether a spec file is named after a module, or after the module's package outside `ui/`. */
function isNamedAfter(spec: string, module: string): boolean {
  const name = spec.replace(/^.*\/|\.spec\.ts$/g, "")
  const [directory, ...rest] = module.split("/")
  if (directory === "ui") return rest.join("/").replace(/\.tsx?$/, "") === name
  return !spec.includes("/ui/") && (name === directory || name.startsWith(`${directory}-`))
}

/** The modules a spec file covers: its namesakes, and each one whose component or hook it names. */
function coveredBy(spec: string, sources: Sources): string[] {
  const words = new Set(sources.get(spec)?.match(/\b(?:use)?[A-Z]\w*/g))
  return [...sources].filter(([path, text]) =>
    isComponentSource(path) && (isNamedAfter(spec, path) ||
      text.matchAll(/^export (?:async )?(?:function|const|class) (\w+)/gm)
        .some(([, name]) => words.has(name)))
  ).map(([path]) => path)
}

/**
 * The spec files a changed `ui-guide/sections/` file can affect: those named after a component it
 * imports, and those that open one of its cards or `data-e2e` parts. A section that draws a part
 * of the changed one counts too, but not one that only lists its cards (`dashboardDemos`).
 */
function sectionSpecs(
  section: string,
  specFiles: readonly string[],
  sources: Sources,
  graph: ImportGraph,
): string[] {
  const drawn = new Set([section])
  // A set visits what is added while it is being walked.
  for (const part of drawn) {
    const names = new RegExp(`\\{([^{}]*)\\} from "\\./${part.replace(/^.*\//, "")}"`)
    for (const [module, uses] of graph) {
      if (!SECTION.test(module) || !uses.has(part)) continue
      const onlyLists = sources.get(module)?.match(names)?.[1].split(",")
        .every((name) => /^\s*$|Demos?\s*$/i.test(name))
      if (!onlyLists) drawn.add(module)
    }
  }
  const imported = [...drawn].flatMap((module) => [...graph.get(module) ?? []])
  const ids = [...drawn].flatMap((module) =>
    [...sources.get(module)!.matchAll(/^ {2}"?([\w-]+)"?: |data-e2e="([^"]+)"/gm)]
      .map(([, card, part]) => card ? `demo-${card}` : part)
  )
  return specFiles.filter((file) => {
    const words = new Set(sources.get(file)?.match(/[\w-]+/g))
    return imported.some((module) => isNamedAfter(file, module)) || ids.some((id) => words.has(id))
  })
}

/**
 * The spec files a change can affect.
 *
 * @throws When every spec has to run; the message says why.
 */
export function affectedFiles(
  changed: readonly string[],
  specFiles: readonly string[],
  { sources, packages }: Repository,
): { files: Set<string>; reason: string } {
  const files = new Set<string>()
  const importers = new Set<string>()
  const unclear = changed.find((path) =>
    !specFiles.includes(path) &&
    !(sources.has(path) && (SECTION.test(path) || isComponentSource(path)))
  )
  if (unclear) throw new Error(`${unclear} changed`)

  const graph = importGraph(sources, packages)
  const covered = new Map(specFiles.map((file) => [file, coveredBy(file, sources)]))
  for (const path of changed) {
    if (specFiles.includes(path)) {
      files.add(path)
      continue
    }
    files.add(UI_GUIDE_SPEC)
    const reached = dependants(graph, path)
    for (const module of reached) if (!changed.includes(module)) importers.add(module)
    // A spec can import a module itself, for a constant it holds.
    const specs = specFiles.filter((file) => reached.has(file))
    if (SECTION.test(path)) {
      specs.push(...sectionSpecs(path, specFiles, sources, graph))
      // The class cards are sections as well, and the theme page's specs drive them.
      specs.push("pages/e2e/theme.spec.ts")
    } else {
      specs.push(...specFiles.filter((file) => covered.get(file)!.some((m) => reached.has(m))))
      for (const module of reached) {
        if (SECTION.test(module)) specs.push(...sectionSpecs(module, specFiles, sources, graph))
      }
      if (specs.every((file) => file === UI_GUIDE_SPEC)) throw new Error(`no spec covers ${path}`)
    }
    for (const file of specs) files.add(file)
  }
  const others = importers.size ? ` and ${importers.size} modules that import them` : ""
  return { files, reason: `${changed.join(", ")}${others}` }
}
