/**
 * Picks and repeats the `e2e` block's specs for `--grep` and `--repeat` (#1224), so proving a
 * flaky spec's fix means running that one spec many times, not whole blocks. Also narrows a pull
 * request's shards to the specs its changed files can affect (#2369).
 *
 * @module
 */

import { type } from "arktype"
import {
  dependants,
  type ImportGraph,
  importGraph,
  isEntry,
  type Sources,
} from "../../infra/scripts/import-graph.ts"

/**
 * The items whose `name` contains the text, ignoring case, in their original order.
 *
 * @param items The specs, or anything else with a name.
 * @param text What a name must contain; trimmed first.
 */
export function byName<T extends { name: string }>(items: readonly T[], text: string): T[] {
  const wanted = text.trim().toLowerCase()
  return items.filter((item) => item.name.toLowerCase().includes(wanted))
}

/**
 * Read a repeat count such as `20`.
 *
 * @returns The count, or `undefined` when the text is not a whole number of at least 1.
 */
export function parseRepeat(text: string): number | undefined {
  return /^\d+$/.test(text.trim()) && Number(text) >= 1 ? Number(text) : undefined
}

/** The whole list `times` times over: every item once, then every item again, and so on. */
export function repeated<T>(items: readonly T[], times: number): T[] {
  return Array.from({ length: times }, () => items).flat()
}

const changedFiles = type("string.json.parse").to("string[]")

/**
 * The files a pull request changes.
 *
 * @param event Woodpecker's `CI_PIPELINE_EVENT`.
 * @param paths Woodpecker's `CI_PIPELINE_FILES`, a JSON list.
 * @throws When the run is not for a pull request, or no list of files can be read.
 */
export function pullRequestFiles(event: string | undefined, paths: string | undefined): string[] {
  if (event !== "pull_request" && event !== "pull_request_metadata") {
    throw new Error("the run is not for a pull request")
  }
  const files = changedFiles(paths ?? "[]")
  if (files instanceof type.errors || files.length === 0) {
    throw new Error("there is no readable list of changed files")
  }
  return files
}

/** The specs a run keeps, with the sentence its log prints about them. */
export interface Selection<T> {
  specs: T[]
  reason: string
}

/** The repository's modules and the module behind each `@spy4x/preact-*` import. */
export interface Repository {
  sources: Sources
  packages: ReadonlyMap<string, string>
}

const SECTION = /^ui-guide\/sections\/[^/]+\.tsx$/
const UI_GUIDE_SPEC = "pages/e2e/ui-guide.spec.ts"

/** Whether a changed file can reach no browser: documentation, generated `llms/`, unit tests. */
function isHarmless(path: string): boolean {
  return path.endsWith(".md") || path.startsWith("llms/") || /\.test\.tsx?$/.test(path)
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
function affectedFiles(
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
      if (specs.every((file) => file === UI_GUIDE_SPEC)) throw new Error(`no spec covers ${path}`)
    }
    for (const file of specs) files.add(file)
  }
  const others = importers.size ? ` and ${importers.size} modules that import them` : ""
  return { files, reason: `${changed.join(", ")}${others}` }
}

/**
 * Narrow a sharded pull-request run to the specs its changed files can affect, plus a smoke set:
 * `pages.spec.ts` and the first spec of every guide page. Every other run, and every change whose
 * reach is not certain, keeps all specs. Unchosen specs fill up a selection smaller than the shard
 * count, so an empty shard still signals a broken split.
 *
 * @param files Every spec file with its specs, in run order.
 * @param count The shard count, when the run is sharded.
 * @param event Woodpecker's `CI_PIPELINE_EVENT`.
 * @param paths Woodpecker's `CI_PIPELINE_FILES`, a JSON list.
 * @param readRepository Reads the sources; called only when a run can be narrowed.
 */
export async function prSpecs<T extends { pageId: string }>(
  files: ReadonlyMap<string, readonly T[]>,
  count: number | undefined,
  event: string | undefined,
  paths: string | undefined,
  readRepository: () => Promise<Repository>,
): Promise<Selection<T>> {
  const all = [...files.values()].flat()
  try {
    if (!count) throw new Error("the run is not sharded")
    const changed = pullRequestFiles(event, paths).filter((path) => !isHarmless(path))
    if (!changed.length) throw new Error("no changed file reaches a browser")
    const affected = affectedFiles(changed, [...files.keys()], await readRepository())

    const chosen = new Set<T>(files.get("pages/e2e/pages.spec.ts"))
    const seen = new Set<string>()
    for (const spec of all) {
      if (!seen.has(spec.pageId)) chosen.add(spec)
      seen.add(spec.pageId)
    }
    for (const file of affected.files) for (const spec of files.get(file) ?? []) chosen.add(spec)
    for (const spec of all) if (chosen.size < count) chosen.add(spec)
    return {
      specs: all.filter((spec) => chosen.has(spec)),
      reason: `${chosen.size} of ${all.length}: ${affected.reason}, plus the smoke set`,
    }
  } catch (error) {
    return { specs: all, reason: `all: ${error instanceof Error ? error.message : error}` }
  }
}
