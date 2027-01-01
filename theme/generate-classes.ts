/**
 * Regenerates `classes/<package>.ts`, every Tailwind class each module of one published package can
 * render and the library modules it imports, and `component-classes.ts`, which joins those files
 * into `COMPONENT_CLASSES` and the maps `preactThemeCss({ imports })` reads.
 *
 * One list per package keeps two pull requests that change classes in different packages from
 * touching the same generated file. `component-classes.ts` names only the packages, so it changes
 * when a package joins or leaves the workspace, never when a class does.
 *
 * An app that installs these packages from JSR cannot point Tailwind's file scanner at them. Deno
 * keeps JSR modules in its own cache, under hashed names, not in `node_modules`, and inside the
 * `denoland/deno:alpine-*` images the scanner reads none of those files at all. So the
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
import {
  entryPoints,
  memberConfig,
  readConfig,
  workspaceMembers,
} from "../infra/scripts/workspace.ts"
import { stylesheetLoader } from "./integration/load-stylesheet.ts"
import type { LibraryModule, LibraryPackage } from "./library-modules.ts"

/** The Tailwind version the root import map pins; the stylesheets are resolved at it. */
const TAILWIND_VERSION = "4.1.18"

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
 * The specifier of a static import or re-export that opens its line, or of an `import()`.
 * `import type` and `export type` do not match: they load nothing.
 */
const IMPORTED =
  /^(?:import|export)\s+(?!type\b)(?:[\w$*{][\w$\s*{},]*?\sfrom\s+)?"([^"]+)"|\bimport\(\s*"([^"]+)"/gm

/**
 * The specifiers a module loads, in source order.
 *
 * @param source A module's text, comments blanked by {@link stripComments}.
 */
export function importedSpecifiers(source: string): string[] {
  return [...source.matchAll(IMPORTED)].map(([, fixed, dynamic]) => fixed ?? dynamic)
}

/** One published module as the scan reads it. */
interface ScannedModule {
  /** Every candidate the scanner reports, unfiltered. */
  candidates: string[]
  /** The specifiers it loads. */
  specifiers: string[]
}

/**
 * Scan one published package's shipped `.ts`/`.tsx` files, comments left out.
 *
 * @param id The package directory.
 * @param exclude The package's `publish.exclude` patterns.
 * @returns Each module by its path from the repository root, sorted.
 */
async function scanModules(id: string, exclude: string[]): Promise<Map<string, ScannedModule>> {
  const base = fileURLToPath(new URL(id, ROOT))
  const sources: SourceEntry[] = [
    { base, pattern: "**/*.{ts,tsx}", negated: false },
    ...exclude.map((pattern) => ({ base, pattern: excludePattern(pattern), negated: true })),
  ]
  const files = new Scanner({ sources }).files
  if (files.length === 0) throw new Error(`the scanner found no published source file in ${id}/`)
  const modules = new Map<string, ScannedModule>()
  for (const file of files.sort()) {
    const content = stripComments(await Deno.readTextFile(file))
    const extension = file.slice(file.lastIndexOf(".") + 1)
    modules.set(file.slice(fileURLToPath(ROOT).length), {
      candidates: new Scanner({}).scanFiles([{ content, extension }]),
      specifiers: importedSpecifiers(content),
    })
  }
  return modules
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

/** The module behind each specifier package `id` publishes. */
async function packageExports(id: string): Promise<Record<string, string>> {
  const points = await entryPoints(await memberConfig(id))
  return Object.fromEntries(points.map(({ subpath, href }) => [
    `@spy4x/preact-${id}${subpath.slice(1)}`,
    href.slice(ROOT.href.length),
  ]))
}

/**
 * Every published package's modules, as its `classes/<package>.ts` holds them.
 *
 * An import is kept when it names a published module. The rest are third-party packages, this
 * package, which renders no component, and import lines inside a code example's string.
 *
 * @returns Package directory name to its modules, in package-name order.
 */
export async function packageClasses(): Promise<Map<string, LibraryPackage>> {
  const system = await loadDesignSystem()
  const scans = new Map<string, Map<string, ScannedModule>>()
  const exports = new Map<string, Record<string, string>>()
  for (const { id, exclude } of await publishedPackages()) {
    scans.set(id, await scanModules(id, exclude))
    exports.set(id, await packageExports(id))
  }
  const files = new Set([...scans.values()].flatMap((scan) => [...scan.keys()]))
  const published: Record<string, string> = Object.assign({}, ...exports.values())

  const packages = new Map<string, LibraryPackage>()
  for (const [id, scan] of scans) {
    const kept = new Set(
      filterClasses(system, [...scan.values()].flatMap(({ candidates }) => candidates)),
    )
    const modules: Record<string, LibraryModule> = {}
    for (const [file, { candidates, specifiers }] of scan) {
      const imports = specifiers.map((specifier) =>
        specifier.startsWith(".")
          ? new URL(specifier, new URL(file, ROOT)).href.slice(ROOT.href.length)
          : published[specifier]
      )
      modules[file] = {
        classes: [...new Set(candidates)].filter((name) => kept.has(name)).sort(),
        imports: [...new Set(imports)].filter((target) => files.has(target)).sort(),
      }
    }
    packages.set(id, { exports: exports.get(id)!, modules })
  }
  return packages
}

/**
 * The union of every module's classes, deduplicated and sorted: what `COMPONENT_CLASSES` holds.
 *
 * @param packages The packages, as {@link packageClasses} returns them.
 */
export function componentClasses(packages: Map<string, LibraryPackage>): string[] {
  const modules = [...packages.values()].flatMap((library) => Object.values(library.modules))
  return [...new Set(modules.flatMap((module) => module.classes))].sort()
}

/** A package directory name as a JavaScript identifier: `ui-guide` becomes `uiGuide`. */
function identifier(id: string): string {
  return id.replace(/-([a-z0-9])/g, (_, letter: string) => letter.toUpperCase())
}

/**
 * One package's generated file, `classes/<id>.ts`. Its header carries no count, so a class added
 * in one package changes that package's file and no other.
 *
 * @param id The package directory.
 * @param library Its exports and modules.
 * @returns Module text; `deno fmt` gives it its final shape.
 */
export function renderPackageModule(id: string, library: LibraryPackage): string {
  return `// AUTO-GENERATED by generate-classes.ts from the ${id} package's sources — do not edit by
// hand. Run \`deno task --cwd theme generate\` after changing a class; see
// component-classes.test.ts.

import type { LibraryPackage } from "../library-modules.ts"

/** The \`${id}\` package's exports, and each published module's own classes and imports. */
export const PACKAGE: LibraryPackage = ${JSON.stringify(library, null, 2)}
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
    `import { PACKAGE as ${identifier(id)} } from "./classes/${id}.ts"\n`
  ).join("")
  return `// AUTO-GENERATED by generate-classes.ts from the list of published packages — do not edit by
// hand. Each package's classes are in \`classes/<package>.ts\`. Run
// \`deno task --cwd theme generate\` after changing a class; see component-classes.test.ts.

${imports}import type { LibraryModule } from "./library-modules.ts"

const packages = [
${ids.map((id) => `  ${identifier(id)},\n`).join("")}]

// Each value is a call marked pure, so a bundler drops it and the data behind it when an app
// imports only a stylesheet's text from this package.

/** The module behind each specifier the packages publish. */
export const EXPORTS: Readonly<Record<string, string>> =
  /* @__PURE__ */ (() => Object.assign({}, ...packages.map((library) => library.exports)))()

/** Every module the packages publish, by its path in the repository. */
export const MODULES: Readonly<Record<string, LibraryModule>> =
  /* @__PURE__ */ (() => Object.assign({}, ...packages.map((library) => library.modules)))()

/**
 * Every Tailwind class the published \`@spy4x/preact-*\` components can render, separated by
 * spaces, for an app's \`@source inline("…")\`. See README.md → "Install".
 */
export const COMPONENT_CLASSES: string =
  /* @__PURE__ */ (() =>
    [...new Set(Object.values(MODULES).flatMap((module) => module.classes))].sort().join(" "))()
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
  for (const [id, library] of lists) {
    await Deno.writeTextFile(new URL(`${id}.ts`, directory), renderPackageModule(id, library))
  }
  await Deno.writeTextFile(
    new URL(GENERATED_FILE, import.meta.url),
    renderModule([...lists.keys()]),
  )
  console.log(`generated classes/ for ${lists.size} packages, and component-classes.ts`)
}
