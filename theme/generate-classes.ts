/**
 * Regenerates `classes/<package>.ts`, every Tailwind class one published package can render, and
 * `component-classes.ts`, which joins those lists into `COMPONENT_CLASSES`.
 *
 * One list per package keeps two pull requests that change classes in different packages from
 * touching the same generated file. `component-classes.ts` names only the packages, so it changes
 * when a package joins or leaves the workspace, never when a class does.
 *
 * An app that installs these packages from JSR cannot point Tailwind's file scanner at them. Deno
 * keeps JSR modules in its own cache, under hashed names, not in `node_modules`, and inside the
 * `denoland/deno:alpine-*` images the scanner reads none of those files at all (#323). So the
 * library scans its own sources here, once, and ships the result as a string an app hands to
 * `@source inline("…")` — no scan of the library happens in the app's build.
 *
 * The list comes from the same Rust scanner `pages/build.ts` uses (`@tailwindcss/oxide`), over
 * every file each published package uploads (its `.ts`/`.tsx` files minus its `publish.exclude`).
 * The scanner reports every word that could be a class; the list keeps only the words Tailwind
 * compiles to CSS against `tailwindcss` plus this package's `tokens.css`, `ink.css` and
 * `preset.css`, the same stylesheets an app compiles against. That drops prose and identifiers
 * and keeps the preset's own utilities (`btn`, `pc-card`, …), which are `@utility` rules and so are
 * emitted only when named.
 *
 * Run it after changing a class in any package:
 *
 * ```bash
 * deno task --cwd theme generate
 * ```
 *
 * `component-classes.test.ts` fails when a committed list and this script's output differ, and names
 * the package whose list is stale.
 */

import { Scanner } from "@tailwindcss/oxide"
import { __unstable__loadDesignSystem } from "tailwindcss"
import { fileURLToPath } from "node:url"
import { memberConfig, readConfig, workspaceMembers } from "../infra/scripts/workspace.ts"
import { stylesheetLoader } from "./integration/load-stylesheet.ts"

/** The Tailwind version the root import map pins; the stylesheets are resolved at it. */
const TAILWIND_VERSION = "4.1.12"

/** The repository root, as a directory URL. */
const ROOT = new URL("../", import.meta.url)

/** The generated module that joins the per-package lists, relative to this file. */
export const GENERATED_FILE = "./component-classes.ts"

/** The directory of the per-package lists, relative to this file. */
export const CLASSES_DIRECTORY = "./classes/"

/**
 * Characters that cannot sit inside `@source inline("…")` as written: `"` and `\` end or escape
 * the CSS string, and Tailwind expands `{a,b}` inside it as a brace pattern.
 */
const UNSAFE_IN_INLINE = /["\\{}]/

/** One `@source` entry, in the shape the scanner takes. */
interface SourceEntry {
  /** Directory the pattern is relative to. */
  base: string
  /** Glob pattern, relative to {@link base}. */
  pattern: string
  /** Whether the entry excludes what it matches. */
  negated: boolean
}

/**
 * The directories of every published package except this one.
 *
 * A published package is a workspace member whose `deno.json` has a `name` (`pages/` has
 * none). `theme/` itself is left out: its classes are defined in its CSS, and scanning it would
 * scan the generated list too.
 *
 * @returns Each package's directory name and its `publish.exclude` patterns, sorted by name.
 */
export async function publishedPackages(): Promise<{ id: string; exclude: string[] }[]> {
  const packages: { id: string; exclude: string[] }[] = []
  for (const id of await workspaceMembers()) {
    if (id === "theme") continue
    const config = await readConfig(await memberConfig(id))
    if (!config.name) continue
    packages.push({ id, exclude: config.publish?.exclude ?? [] })
  }
  return packages.sort((a, b) => a.id.localeCompare(b.id))
}

/**
 * Turn one `publish.exclude` entry into a negated scanner pattern: `probe/` excludes everything
 * under that directory, anything else is a glob as written.
 */
function excludePattern(pattern: string): string {
  return pattern.endsWith("/") ? `${pattern}**/*` : pattern
}

/** A `//` comment that opens its line, or a `/* *\/` block whose `/*` opens its line (after `{` in JSX). */
const LEADING_COMMENT = /^([ \t]*)(\/\/[^\n]*|\{?\/\*[\s\S]*?\*\/)/gm

/**
 * A source with every comment that opens its line blanked out, so a class a JSDoc only mentions is
 * not scanned as one a component renders. Each comment character becomes a space and every line
 * break is kept, so the scanner sees the code where it was.
 *
 * It fails closed: a comment after code on its line (`f() // grow`) is kept, so text is never lost
 * to a misread string, template literal or regular expression. The one way it drops text is a line
 * inside a multi-line string or template literal that itself starts with `//` or `/*`.
 *
 * @param source A `.ts` or `.tsx` module's text.
 */
export function stripComments(source: string): string {
  return source.replace(
    LEADING_COMMENT,
    (_, indent: string, comment: string) => indent + comment.replace(/[^\n]/g, " "),
  )
}

/**
 * Scan one published package's shipped `.ts`/`.tsx` files, comments left out.
 *
 * @param id The package directory.
 * @param exclude The package's `publish.exclude` patterns.
 * @returns Every candidate the scanner reports, unfiltered.
 */
export async function scanCandidates(id: string, exclude: string[]): Promise<string[]> {
  const base = fileURLToPath(new URL(id, ROOT))
  const sources: SourceEntry[] = [
    { base, pattern: "**/*.{ts,tsx}", negated: false },
    ...exclude.map((pattern) => ({ base, pattern: excludePattern(pattern), negated: true })),
  ]
  const files = new Scanner({ sources }).files
  if (files.length === 0) throw new Error(`the scanner found no published source file in ${id}/`)
  const contents = await Promise.all(files.map(async (file) => ({
    content: stripComments(await Deno.readTextFile(file)),
    extension: file.slice(file.lastIndexOf(".") + 1),
  })))
  return new Scanner({}).scanFiles(contents)
}

/** Tailwind's design system for the stylesheets an app compiles against. */
type DesignSystem = Awaited<ReturnType<typeof __unstable__loadDesignSystem>>

/**
 * Load the design system an app compiles against: `tailwindcss` plus this package's `tokens.css`,
 * `ink.css` and `preset.css`. It is the slow step, so one load serves every package.
 */
function loadDesignSystem(): Promise<DesignSystem> {
  const theme = fileURLToPath(new URL("./", import.meta.url))
  const entry = `@import "tailwindcss";\n@import "./tokens.css";\n@import "./ink.css";\n` +
    `@import "./preset.css";\n`
  return __unstable__loadDesignSystem(entry, {
    base: theme,
    loadStylesheet: stylesheetLoader(TAILWIND_VERSION),
  })
}

/**
 * Keep the candidates that compile to CSS in `system`.
 *
 * @throws When a class that produces CSS contains a character `@source inline` cannot carry.
 */
function filterClasses(system: DesignSystem, candidates: string[]): string[] {
  const unique = [...new Set(candidates)]
  const css = system.candidatesToCss(unique)
  const classes = unique.filter((_, index) => css[index] !== null)
  const unsafe = classes.filter((name) => UNSAFE_IN_INLINE.test(name))
  if (unsafe.length > 0) {
    throw new Error(`these classes cannot be written inside @source inline("…"): ${unsafe}`)
  }
  return classes.sort()
}

/**
 * Keep the candidates Tailwind compiles to CSS against the stylesheets an app uses.
 *
 * @param candidates Scanner output.
 * @returns The classes that produce CSS, deduplicated and sorted.
 * @throws When a class that produces CSS contains a character `@source inline` cannot carry.
 */
export async function keepClasses(candidates: string[]): Promise<string[]> {
  return filterClasses(await loadDesignSystem(), candidates)
}

/**
 * Every class each published package can render, as its `classes/<package>.ts` lists them.
 *
 * @returns Package directory name to its sorted classes, in package-name order.
 */
export async function packageClasses(): Promise<Map<string, string[]>> {
  const system = await loadDesignSystem()
  const lists = new Map<string, string[]>()
  for (const { id, exclude } of await publishedPackages()) {
    lists.set(id, filterClasses(system, await scanCandidates(id, exclude)))
  }
  return lists
}

/**
 * The union of the per-package lists, deduplicated and sorted: what `COMPONENT_CLASSES` holds.
 *
 * @param lists The per-package lists, as {@link packageClasses} returns them.
 */
export function componentClasses(lists: Map<string, string[]>): string[] {
  return [...new Set([...lists.values()].flat())].sort()
}

/** A package directory name as a JavaScript identifier: `ui-guide` becomes `uiGuide`. */
function identifier(id: string): string {
  return id.replace(/-([a-z0-9])/g, (_, letter: string) => letter.toUpperCase())
}

/**
 * One package's generated list, `classes/<id>.ts`. Its header carries no count, so a class added
 * in one package changes that package's file and no other.
 *
 * @param id The package directory.
 * @param classes Its classes, already sorted.
 * @returns Module text, in the shape `deno fmt` keeps.
 */
export function renderPackageModule(id: string, classes: string[]): string {
  return `// AUTO-GENERATED by generate-classes.ts from the ${id} package's sources — do not edit by
// hand. Run \`deno task --cwd theme generate\` after changing a class; see
// component-classes.test.ts.

/** Every Tailwind class the \`${id}\` package's published sources render, sorted. */
export const CLASSES: readonly string[] = [
${classes.map((name) => `  ${JSON.stringify(name)},\n`).join("")}]
`
}

/**
 * `component-classes.ts`: it imports every package's list and joins them. It names only the
 * packages, so it changes only when a package joins or leaves.
 *
 * @param ids The package directories, sorted.
 * @returns Module text, in the shape `deno fmt` keeps.
 */
export function renderModule(ids: string[]): string {
  const imports = ids.map((id) =>
    `import { CLASSES as ${identifier(id)} } from "./classes/${id}.ts"\n`
  ).join("")
  return `// AUTO-GENERATED by generate-classes.ts from the list of published packages — do not edit by
// hand. Each package's classes are in \`classes/<package>.ts\`. Run
// \`deno task --cwd theme generate\` after changing a class; see component-classes.test.ts.

${imports}
/**
 * Every Tailwind class the published \`@spy4x/preact-*\` components can render, separated by
 * spaces, for an app's \`@source inline("…")\`. See README.md → "Install".
 */
export const COMPONENT_CLASSES: string = [
  ...new Set([
${ids.map((id) => `    ...${identifier(id)},\n`).join("")}  ]),
].sort().join(" ")
`
}

/**
 * The packages whose lists are committed in `classes/`, sorted.
 *
 * @returns The `<id>` of each `classes/<id>.ts` file.
 */
export async function committedPackageIds(): Promise<string[]> {
  const ids: string[] = []
  for await (const entry of Deno.readDir(new URL(CLASSES_DIRECTORY, import.meta.url))) {
    if (entry.isFile && entry.name.endsWith(".ts")) ids.push(entry.name.slice(0, -".ts".length))
  }
  return ids.sort()
}

if (import.meta.main) {
  const lists = await packageClasses()
  const directory = new URL(CLASSES_DIRECTORY, import.meta.url)
  await Deno.mkdir(directory, { recursive: true })
  for (const id of await committedPackageIds()) {
    if (!lists.has(id)) await Deno.remove(new URL(`${id}.ts`, directory))
  }
  for (const [id, classes] of lists) {
    await Deno.writeTextFile(new URL(`${id}.ts`, directory), renderPackageModule(id, classes))
  }
  await Deno.writeTextFile(
    new URL(GENERATED_FILE, import.meta.url),
    renderModule([...lists.keys()]),
  )
  console.log(`generated classes/ for ${lists.size} packages, and component-classes.ts`)
}
