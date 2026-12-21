/**
 * Claims in the docs that the sources can prove: which sibling each package imports
 * (`docs/usage.md`), that no copied snippet names an older major of a workspace package, and that
 * the Playwright version `docs/app-checks.md` tells an app to install is the one this repository
 * runs. `docs-claims.test.ts` holds the docs to them.
 *
 * @module
 */

import { globToRegExp, relative } from "@std/path"
import { packageConfigUrl, readConfig, ROOT, workspaceMembers } from "./workspace.ts"

/** The sentence that opens the sibling list in `docs/usage.md`. */
export const SIBLING_INTRO = "Which package imports which sibling"

/** A sibling specifier in an import, export or dynamic `import()`; group 1 is the directory. */
const SIBLING_IMPORT =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']@spy4x\/preact-([a-z-]+)(?:\/[^"']*)?["']/g

/** One list item: `` - `ui` imports `cn`, `icons` and `theme`. `` or `` imports no sibling. ``. */
const LIST_ITEM = /^- `([a-z-]+)` imports (no sibling|.+)\.$/

/** A list of names in code: `` `a` ``, `` `a` and `b` ``, `` `a`, `b` and `c` ``. */
const NAME_LIST = /^`[a-z-]+`(?:, `[a-z-]+`)*(?: and `[a-z-]+`)?$/

/**
 * The siblings a source file imports, by directory name, leaving out the package's own name.
 * Lines that open with a comment marker (`//`, `/*`, `*`) are skipped, so a JSDoc example's
 * import does not count.
 *
 * @param source The file's text.
 * @param self The directory of the package the file belongs to.
 */
export function siblingImports(source: string, self: string): Set<string> {
  const siblings = new Set<string>()
  for (const line of source.split("\n")) {
    const trimmed = line.trimStart()
    if (trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*")) continue
    for (const match of line.matchAll(SIBLING_IMPORT)) {
      if (match[1] !== self) siblings.add(match[1])
    }
  }
  return siblings
}

/**
 * Whether `deno publish` leaves a file out: a test suite, or a path (or one of its directories)
 * that a `publish.exclude` pattern matches.
 *
 * @param path The file's path relative to its package directory, with `/` separators.
 * @param patterns The package's `publish.exclude` entries.
 */
export function isUnpublished(path: string, patterns: string[]): boolean {
  if (/\.test\.[a-z]+$/.test(path)) return true
  const expressions = patterns.map((pattern) =>
    globToRegExp(pattern.replace(/\/+$/, ""), { globstar: true, extended: true })
  )
  const segments = path.split("/")
  for (let length = 1; length <= segments.length; length++) {
    const prefix = segments.slice(0, length).join("/")
    if (expressions.some((expression) => expression.test(prefix))) return true
  }
  return false
}

/**
 * Splits `` `a`, `b` and `c` `` into its names.
 *
 * @throws When the text is not such a list.
 */
function parseNames(text: string): string[] {
  if (!NAME_LIST.test(text)) throw new Error(`"${text}" is not a list of names in code`)
  return [...text.matchAll(/`([a-z-]+)`/g)].map((match) => match[1])
}

/**
 * Reads the sibling list in `docs/usage.md`: the paragraph that starts with {@link SIBLING_INTRO}
 * and the `- ` list after the blank line that ends it, one item per package.
 *
 * @returns Each package's documented siblings.
 * @throws When the paragraph or its list is missing, an item does not read as
 *   `` - `pkg` imports `a` and `b`. `` or `` - `pkg` imports no sibling. ``, or a package is listed
 *   twice.
 */
export function parseSiblingList(markdown: string): Map<string, string[]> {
  const lines = markdown.split("\n")
  const start = lines.findIndex((line) => line.startsWith(SIBLING_INTRO))
  if (start === -1) throw new Error(`no paragraph starts with "${SIBLING_INTRO}"`)
  // The paragraph runs to the first blank line; the list starts on the line after it.
  let index = start + 1
  while (index < lines.length && lines[index].trim() !== "") index++
  index++
  const listed = new Map<string, string[]>()
  for (; index < lines.length && lines[index].startsWith("- "); index++) {
    const match = LIST_ITEM.exec(lines[index])
    if (!match) throw new Error(`"${lines[index]}" does not read as "- \`pkg\` imports …."`)
    const [, name, siblings] = match
    if (listed.has(name)) throw new Error(`\`${name}\` is listed twice`)
    listed.set(name, siblings === "no sibling" ? [] : parseNames(siblings))
  }
  if (listed.size === 0) throw new Error(`no "- " list follows "${SIBLING_INTRO}"`)
  return listed
}

/**
 * Where the documented sibling list and the real imports disagree, one sentence per problem.
 *
 * @param documented What {@link parseSiblingList} read.
 * @param actual Each published package's siblings, from its published files.
 */
export function siblingProblems(
  documented: Map<string, string[]>,
  actual: Map<string, Set<string>>,
): string[] {
  const problems: string[] = []
  for (const [name, siblings] of actual) {
    const listed = documented.get(name)
    if (!listed) {
      problems.push(`\`${name}\` is missing from the list`)
      continue
    }
    for (const sibling of [...siblings].sort()) {
      if (!listed.includes(sibling)) problems.push(`\`${name}\` imports \`${sibling}\`, unlisted`)
    }
    for (const sibling of listed) {
      if (!siblings.has(sibling)) {
        problems.push(`\`${name}\` is listed as importing \`${sibling}\`, and does not`)
      }
    }
  }
  for (const name of documented.keys()) {
    if (!actual.has(name)) problems.push(`\`${name}\` is listed, and is no published package`)
  }
  return problems
}

/**
 * A workspace package's version in a doc, `@spy4x/preact-<pkg>@<range>` or
 * `spy4x__preact-<pkg>@<range>`: group 1 runs up to the version, `^` or `~` included, group 2 is
 * the directory and group 3 the major. Match `N.x` or a numeric version with any prerelease suffix.
 */
const DOC_VERSION =
  /((?:@spy4x\/preact-|spy4x__preact-)([a-z-]+)@[\^~]?)(\d+)\.(?:x|\d+(?:\.\d+(?:-[\w-]+(?:\.[\w-]+)*)?)?)/g

/** The workspace's version of a package when a doc's major is older than it, else `undefined`. */
function newerVersion(
  pkg: string,
  major: string,
  versions: Map<string, string>,
): string | undefined {
  const current = versions.get(pkg)
  return current !== undefined && Number(major) < Number(current.split(".")[0])
    ? current
    : undefined
}

/**
 * Every `@spy4x/preact-<pkg>@<range>` or `spy4x__preact-<pkg>@<range>` in a doc whose major is
 * lower than the workspace's version of that package. Names outside the workspace are ignored.
 *
 * @param file The doc's path, for the message.
 * @param text The doc's text.
 * @param versions Each workspace package's directory and its version, `"18.1.4"`.
 */
export function staleVersionProblems(
  file: string,
  text: string,
  versions: Map<string, string>,
): string[] {
  const problems: string[] = []
  const lines = text.split("\n")
  for (const [index, line] of lines.entries()) {
    for (const match of line.matchAll(DOC_VERSION)) {
      const current = newerVersion(match[2], match[3], versions)
      if (current) problems.push(`${file}:${index + 1} names ${match[0]}, older than ${current}`)
    }
  }
  return problems
}

/**
 * Sets the workspace's version in every match {@link staleVersionProblems} reports, keeping the
 * `^` or `~`, so a major release leaves no doc for it to fail on. Newer majors and older minors
 * stay as they are.
 *
 * @param text The doc's text.
 * @param versions Each workspace package's directory and its version, `"18.1.4"`.
 * @returns The new text.
 */
export function rewriteStaleVersions(text: string, versions: Map<string, string>): string {
  return text.replace(DOC_VERSION, (found, start: string, pkg: string, major: string) => {
    const current = newerVersion(pkg, major, versions)
    return current ? `${start}${current}` : found
  })
}

/**
 * Every Playwright version in `docs/app-checks.md` (`@playwright/test@X`, `playwright:vX-noble`)
 * that is not the repository's pin.
 *
 * @param text The doc's text.
 * @param pin The `playwright-core` version `pages/deno.json` pins.
 * @returns The problems; one when the doc names no Playwright version at all, so the check cannot
 *   pass by finding nothing.
 */
export function playwrightVersionProblems(text: string, pin: string): string[] {
  const found = [
    ...text.matchAll(/@playwright\/test@(\d+\.\d+\.\d+)/g),
    ...text.matchAll(/playwright:v(\d+\.\d+\.\d+)-noble/g),
  ]
  if (found.length === 0) return ["names no Playwright version"]
  return found
    .filter((match) => match[1] !== pin)
    .map((match) => `names ${match[0]}, and this repository runs Playwright ${pin}`)
}

/** The `.ts` and `.tsx` files under a directory, as paths relative to it with `/` separators. */
async function sourceFiles(directory: URL): Promise<string[]> {
  const files: string[] = []
  const walk = async (url: URL): Promise<void> => {
    for await (const entry of Deno.readDir(url)) {
      const child = new URL(entry.isDirectory ? `${entry.name}/` : entry.name, url)
      if (entry.isDirectory) await walk(child)
      else if (/\.tsx?$/.test(entry.name)) files.push(relative(directory.pathname, child.pathname))
    }
  }
  await walk(directory)
  return files.sort()
}

/** Each published workspace package's directory and its config's version. */
export async function readVersions(root: URL = ROOT): Promise<Map<string, string>> {
  const versions = new Map<string, string>()
  for (const member of await workspaceMembers(root)) {
    const config = await readConfig((await packageConfigUrl(member, root))!)
    if (config.name && config.version) versions.set(member, config.version)
  }
  return versions
}

/** Each published workspace package's siblings, read from the files `deno publish` ships. */
export async function readSiblingImports(root: URL = ROOT): Promise<Map<string, Set<string>>> {
  const imports = new Map<string, Set<string>>()
  for (const member of await workspaceMembers(root)) {
    const config = await readConfig((await packageConfigUrl(member, root))!)
    if (!config.name) continue
    const directory = new URL(`${member}/`, root)
    const siblings = new Set<string>()
    for (const file of await sourceFiles(directory)) {
      if (isUnpublished(file, config.publish?.exclude ?? [])) continue
      const source = await Deno.readTextFile(new URL(file, directory))
      for (const sibling of siblingImports(source, member)) siblings.add(sibling)
    }
    imports.set(member, siblings)
  }
  return imports
}

/** The docs an app copies snippets from: `docs/**\/*.md`, `README.md` and every member's README. */
export async function readDocs(root: URL = ROOT): Promise<Map<string, string>> {
  const docs = new Map<string, string>()
  const walk = async (url: URL, path: string): Promise<void> => {
    for await (const entry of Deno.readDir(url)) {
      if (entry.isDirectory) await walk(new URL(`${entry.name}/`, url), `${path}${entry.name}/`)
      else if (entry.name.endsWith(".md")) {
        docs.set(`${path}${entry.name}`, await Deno.readTextFile(new URL(entry.name, url)))
      }
    }
  }
  await walk(new URL("docs/", root), "docs/")
  for (
    const file of [
      "README.md",
      ...(await workspaceMembers(root)).map((m) => `${m}/README.md`),
    ]
  ) {
    try {
      docs.set(file, await Deno.readTextFile(new URL(file, root)))
    } catch (error) {
      if (!(error instanceof Deno.errors.NotFound)) throw error
    }
  }
  return docs
}

/**
 * The `playwright-core` version `pages/deno.json` pins.
 *
 * @throws When the pin is missing or not an exact `npm:playwright-core@X.Y.Z`.
 */
export async function readPlaywrightPin(root: URL = ROOT): Promise<string> {
  const config = await readConfig(new URL("pages/deno.json", root)) as {
    imports?: Record<string, string>
  }
  const match = /^npm:playwright-core@(\d+\.\d+\.\d+)$/.exec(
    config.imports?.["playwright-core"] ?? "",
  )
  if (!match) throw new Error("pages/deno.json pins no exact playwright-core version")
  return match[1]
}
