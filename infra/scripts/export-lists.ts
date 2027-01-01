/**
 * Compares the names the docs list for each package with the names the package really exports.
 *
 * Several places list a package's contents, and each has drifted from the code before (#127): they
 * named components that were never built, put a component under the wrong package, and missed
 * whole modules. This script reads the exports from the packages themselves and reports every name
 * a document lists that the package does not export, in four places:
 *
 * 1. the "Scope" table in `docs/maintaining.md` — a summary, one row per package. Every name
 *    written in backticks in a row must be a value export or a subpath of that package, and every
 *    published package needs a row. A summary may stop at
 *    "and the rest", so it is not required to name everything — except for the few small packages
 *    in {@linkcode COMPLETE_SUMMARIES}, whose row must name every value export;
 * 2. the `deno add` lines in `docs/usage.md`'s Install section — one line per published package,
 *    and no line for a package that does not exist;
 * 3. the "Components" section of each catalogued package's own README. It holds a list between two
 *    marker comments, one `` - `Name` (`subpath`): props `` line per component. A listed name must
 *    be a component of the package — every backticked name before the subpath counts, so a line may
 *    name several — and the subpath must export it. A component the list leaves out is no problem:
 *    `deno task release:bump` adds its line with {@linkcode renderComponents}, so parallel pull
 *    requests do not conflict on the list. Lines already there are edited by hand. A table row in
 *    the section counts as a line whose first two columns are the name and the subpath;
 * 4. the "Packages" table in `README.md` — it must link every published package's own README.
 *
 * "Component" is the catalogue's own rule, `isComponent` in `ui-guide/component-kind.ts`: a
 * function export named in PascalCase. An exported enum or class is named like a component and is
 * not one, so the list leaves it out; the package README names it among its helpers instead. The
 * catalogued packages are the ones the guide gives cards to; `icons/` is left out on purpose,
 * because its 121 glyphs are listed by the guide's gallery, which reads them from the module.
 *
 * `export-lists.test.ts` runs this against the real tree, so `deno task check` fails on any drift.
 * Run it by hand for the list of problems:
 *
 * ```bash
 * deno run --allow-read infra/scripts/export-lists.ts
 * ```
 */

import { isComponent } from "../../ui-guide/component-kind.ts"
import { packageIds } from "../../ui-guide/registry-ids.ts"
import { memberConfig, readConfig, readEntryPoints, ROOT, workspaceMembers } from "./workspace.ts"

/**
 * Packages whose README must carry a marked "Components" list: the ones the guide gives cards to,
 * `packageIds` in `ui-guide/registry-ids.ts`.
 */
export const CATALOGUED = packageIds

/** The lines around the component list in a catalogued README. */
const BLOCK_START = "<!-- generated:components:start -->"
const BLOCK_END = "<!-- generated:components:end -->"

/**
 * Packages whose summary row must name every value export: small enough to list in full, so a new
 * export there (a third stylesheet, say) shows up in the summary or fails the check.
 */
export const COMPLETE_SUMMARIES = ["cn", "map", "theme"] as const

/**
 * Workspace members that publish nothing, whose summary rows name no exports: `pages/` is the demo
 * site. A row for any other directory that is not a published package is reported, so a row left
 * behind by a package that left the workspace fails the check.
 */
export const UNPUBLISHED_MEMBERS = ["pages"] as const

/** What one published package exports, as read from its modules. */
export interface PackageSurface {
  /** Every value export, from the barrel and every subpath module. */
  names: string[]
  /** The value exports that are components: functions named in PascalCase, not enums or classes. */
  components: string[]
  /** Each subpath (`avatar` for `./avatar`) and the value exports of its module. */
  subpaths: Record<string, string[]>
}

/** The documents this script reads, as text. */
export interface Docs {
  /** The root `README.md`, whose "Packages" table links each package's README. */
  readme: string
  /** `docs/usage.md`, whose Install section holds the `deno add` lines. */
  usage: string
  /** `docs/maintaining.md`, whose "Scope" table summarises each package. */
  maintaining: string
  /** Each package's `README.md`, keyed by package directory. */
  packageReadmes: Record<string, string>
}

/**
 * The rows of every Markdown table under one heading, up to the next heading of the same level.
 *
 * @param markdown Document text.
 * @param heading Heading line exactly as written, such as `## Components`.
 * @returns Each body row as its trimmed cells; header and separator rows left out. Empty when the
 *   heading is missing.
 */
export function tableRows(markdown: string, heading: string): string[][] {
  const lines = markdown.split("\n")
  const start = lines.findIndex((line) => line.trim() === heading)
  if (start === -1) return []

  const level = heading.match(/^#+/)?.[0] ?? "##"
  const rows: string[][] = []
  let header = true
  for (const line of lines.slice(start + 1)) {
    if (new RegExp(`^#{1,${level.length}} `).test(line)) break
    if (!line.startsWith("|")) {
      header = true
      continue
    }
    const cells = line.split("|").slice(1, -1).map((cell) => cell.trim())
    if (header) {
      header = !cells.every((cell) => /^:?-+:?$/.test(cell))
      continue
    }
    rows.push(cells)
  }
  return rows
}

/**
 * The list items under one heading, up to the next heading of the same level, read as table rows:
 * `` - `Name` (`subpath`): props `` becomes `` ["`Name`", "`subpath`"] ``. An item with no
 * parenthesised subpath becomes its text before the first colon, alone.
 *
 * @param markdown Document text.
 * @param heading Heading line exactly as written, such as `## Components`.
 * @returns One row per top-level list item. Empty when the heading is missing.
 */
export function listRows(markdown: string, heading: string): string[][] {
  const lines = markdown.split("\n")
  const start = lines.findIndex((line) => line.trim() === heading)
  if (start === -1) return []

  const level = heading.match(/^#+/)?.[0] ?? "##"
  const rows: string[][] = []
  for (const line of lines.slice(start + 1)) {
    if (new RegExp(`^#{1,${level.length}} `).test(line)) break
    if (line.startsWith("- ")) rows.push(listRow(line))
  }
  return rows
}

/** One list item, a line that starts with `- `, as its row (see {@linkcode listRows}). */
function listRow(line: string): string[] {
  const match = line.match(/^- ([^:]*?) \((`[^`]+`)\)(?::|$)/)
  return match ? [match[1], match[2]] : [line.slice(2).split(":")[0]]
}

/**
 * Every name written in backticks in a cell, with a trailing `()` removed.
 *
 * @param cell Table cell text.
 * @returns The names in order of appearance.
 */
export function backticked(cell: string): string[] {
  return [...cell.matchAll(/`([^`]+)`/g)].map((match) => match[1].replace(/\(\)$/, ""))
}

/**
 * Finds the component list of a catalogued README.
 *
 * @param id Package directory, named in the error.
 * @param readme The README's text.
 * @returns The README's lines and the indexes of the two marker lines.
 * @throws When the "Components" section does not hold exactly one start marker with the one end
 *   marker after it.
 */
function componentBlock(
  id: string,
  readme: string,
): { lines: string[]; start: number; end: number } {
  const lines = readme.split("\n")
  const start = lines.indexOf(BLOCK_START)
  const end = lines.indexOf(BLOCK_END)
  const heading = lines.findLastIndex((line, index) => index < end && /^#{1,2} /.test(line))
  if (
    lines[heading] !== "## Components" || start < heading || end < start ||
    lines.lastIndexOf(BLOCK_START) !== start || lines.lastIndexOf(BLOCK_END) !== end
  ) {
    throw new Error(
      `${id}/README.md needs exactly one "${BLOCK_START}" line, then one "${BLOCK_END}" line, ` +
        `under "## Components"`,
    )
  }
  return { lines, start, end }
}

/**
 * Adds a line to a README's component list for every component the list leaves out, before the
 * first listed name that sorts after it, else at the end. Every line already there stays as it is,
 * and so does all text outside the markers.
 *
 * @param id Package directory, named in errors.
 * @param readme The README's text.
 * @param surface The package's exports.
 * @param summaries One sentence per component, keyed by name.
 * @returns The new text; the same text when nothing is missing.
 * @throws When the markers are wrong, or a missing component has no summary.
 */
export function renderComponents(
  id: string,
  readme: string,
  surface: PackageSurface,
  summaries: Map<string, string>,
): string {
  const { lines, start, end } = componentBlock(id, readme)
  let block = lines.slice(start + 1, end)
  const namesIn = (line: string) => line.startsWith("- ") ? backticked(listRow(line)[0]) : []
  const listed = new Set(block.flatMap(namesIn))
  const missing = surface.components.filter((name) => !listed.has(name)).sort()
  if (missing.length === 0) return readme

  if (block.every((line) => line === "")) block = ["", ""]
  for (const name of missing) {
    const summary = summaries.get(name)
    if (!summary) {
      throw new Error(`${id}/README.md does not list \`${name}\`, which has no summary to add`)
    }
    const subpath = Object.keys(surface.subpaths).find((key) =>
      surface.subpaths[key].includes(name)
    )
    const next = block.findIndex((line) => namesIn(line).some((other) => other > name))
    // At the end means after the last line with text, or after the blank line of an empty list.
    const at = next === -1 ? Math.max(block.findLastIndex((line) => line !== ""), 0) + 1 : next
    block.splice(at, 0, `- \`${name}\`${subpath ? ` (\`${subpath}\`)` : ""}: ${summary}`)
  }
  return [...lines.slice(0, start + 1), ...block, ...lines.slice(end)].join("\n")
}

/**
 * Every way the docs disagree with the packages, one message per problem.
 *
 * Both inputs are parameters so the test can drive the rule with a document or an export list the
 * real tree does not have: in a healthy tree everything agrees, and a check that can only be run
 * against agreement proves nothing.
 *
 * @param docs The documents to compare.
 * @param packages Each published package's exports, keyed by package directory.
 * @returns One message per problem; empty when the docs and the exports agree.
 */
export function exportListProblems(
  docs: Docs,
  packages: Record<string, PackageSurface>,
): string[] {
  const problems: string[] = []
  const known = (id: string, name: string) =>
    packages[id].names.includes(name) || name in packages[id].subpaths

  const summaries = [
    { file: "docs/maintaining.md", rows: tableRows(docs.maintaining, "## Scope") },
  ]
  for (const { file, rows } of summaries) {
    const seen = new Set<string>()
    for (const [directory, contents = ""] of rows) {
      const id = directory.replace(/^`|\/`$/g, "")
      if ((UNPUBLISHED_MEMBERS as readonly string[]).includes(id)) continue
      if (!(id in packages)) {
        problems.push(`${file} has a row for ${id}/, which is not a published package`)
        continue
      }
      seen.add(id)
      const named = backticked(contents)
      for (const name of named) {
        if (!known(id, name)) {
          problems.push(`${file} lists \`${name}\` under ${id}/, which ${id} does not export`)
        }
      }
      if (!(COMPLETE_SUMMARIES as readonly string[]).includes(id)) continue
      for (const name of packages[id].names) {
        if (!named.includes(name)) {
          problems.push(`${file}'s ${id}/ row does not name \`${name}\`, which ${id} exports`)
        }
      }
    }
    for (const id of Object.keys(packages)) {
      if (!seen.has(id)) problems.push(`${file} has no row for the published package ${id}/`)
    }
  }

  const installed = new Set(
    [...docs.usage.matchAll(/^deno add jsr:@spy4x\/preact-([a-z-]+)/gm)].map((m) => m[1]),
  )
  for (const id of installed) {
    if (!(id in packages)) problems.push(`docs/usage.md installs ${id}, which is not a package`)
  }
  for (const id of Object.keys(packages)) {
    if (!installed.has(id)) problems.push(`docs/usage.md has no \`deno add\` line for ${id}`)
  }

  const linked = tableRows(docs.readme, "## Packages").flatMap(([first = ""]) =>
    [...first.matchAll(/\]\(([a-z-]+)\/README\.md\)/g)].map((m) => m[1])
  )
  for (const id of Object.keys(packages)) {
    if (!linked.includes(id)) {
      problems.push(`README.md's Packages table does not link ${id}/README.md`)
    }
  }

  for (const id of CATALOGUED) {
    const readme = docs.packageReadmes[id] ?? ""
    try {
      componentBlock(id, readme)
    } catch (error) {
      problems.push((error as Error).message)
    }
    const rows = [...tableRows(readme, "## Components"), ...listRows(readme, "## Components")]
    const listed = new Set<string>()
    for (const [first = "", second = ""] of rows) {
      const [subpath] = backticked(second)
      for (const name of backticked(first)) {
        listed.add(name)
        if (subpath && !(packages[id].subpaths[subpath] ?? []).includes(name)) {
          problems.push(`${id}/README.md says \`${subpath}\` exports \`${name}\`, and it does not`)
        }
      }
    }
    const { components } = packages[id]
    for (const name of listed) {
      if (!packages[id].names.includes(name)) {
        problems.push(
          `${id}/README.md lists the component \`${name}\`, which ${id} does not export`,
        )
      } else if (!components.includes(name)) {
        problems.push(
          `${id}/README.md lists \`${name}\` as a component, and it is not one: name it among ` +
            `the helpers instead`,
        )
      }
    }
  }

  return problems
}

/**
 * Reads every published package's exports from its modules: the barrel and every subpath.
 *
 * A published package is a workspace member whose `deno.json` has a `name`; `pages/` has none.
 *
 * @returns Each published package's surface, keyed by package directory.
 * @throws When a package declares no exports, or a top-level package directory is not a workspace
 *   member.
 */
export async function readPackages(): Promise<Record<string, PackageSurface>> {
  const packages: Record<string, PackageSurface> = {}
  for (const id of await workspaceMembers()) {
    const config = await memberConfig(id)
    if (!(await readConfig(config)).name) continue

    const names = new Set<string>()
    const components = new Set<string>()
    const subpaths: Record<string, string[]> = {}
    for (const { subpath, namespace } of await readEntryPoints(config)) {
      const exported = Object.keys(namespace)
      for (const name of exported) {
        names.add(name)
        if (isComponent(name, namespace[name])) components.add(name)
      }
      if (subpath !== ".") subpaths[subpath.replace(/^\.\//, "")] = exported
    }
    packages[id] = { names: [...names], components: [...components], subpaths }
  }
  return packages
}

/**
 * Reads `README.md`, `docs/usage.md`, `docs/maintaining.md` and every published
 * package's `README.md`.
 *
 * @param ids Package directories whose README to read.
 * @returns The documents as text; a package with no README reads as empty.
 */
export async function readDocs(ids: string[]): Promise<Docs> {
  const read = (path: string) => Deno.readTextFile(new URL(path, ROOT)).catch(() => "")
  const packageReadmes: Record<string, string> = {}
  for (const id of ids) packageReadmes[id] = await read(`${id}/README.md`)
  return {
    readme: await read("README.md"),
    usage: await read("docs/usage.md"),
    maintaining: await read("docs/maintaining.md"),
    packageReadmes,
  }
}

if (import.meta.main) {
  const packages = await readPackages()
  const problems = exportListProblems(await readDocs(Object.keys(packages)), packages)
  for (const problem of problems) console.error(problem)
  console.log(
    problems.length
      ? `${problems.length} problem(s)`
      : `docs agree with the exports of ${Object.keys(packages).length} packages`,
  )
  if (problems.length) Deno.exit(1)
}
