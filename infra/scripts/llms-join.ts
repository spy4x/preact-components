/**
 * Joins the committed per-package export lists, `llms/<package>.txt`, into the `llms.txt` and
 * `llms-full.txt` the demo site serves at its root. `deno task release:bump` writes the
 * per-package files; `pages/build.ts` calls {@linkcode readLlms} to write the
 * joined files into `dist/`. Neither joined file is committed: every merge to main would rewrite
 * it, and every other open PR would then conflict on it.
 *
 * This module runs no `deno doc`, so the site build needs no `--allow-run` for it.
 *
 * @module
 */

import { memberConfig, readConfig, ROOT, workspaceMembers } from "./workspace.ts"

/** Public address of the demo site, which serves both files at its root. */
export const SITE = `https://ui.antonshubin.com`

/** The directory, relative to the repository root, that holds one `<package>.txt` per package. */
export const LLMS_DIRECTORY = `llms`

/**
 * The endings of a type that describes the parameters of the function or class it is named after.
 * `Labels` is not one: an app fills a `FooLabels` object from its translations and imports the
 * type by name, so it gets a line.
 */
export const PARAMETER_SUFFIXES = [`Props`, `Options`, `Config`, `Deps`, `Input`]

/**
 * The first lines of `llms.txt`, carrying the shared package `version` so a caller can pin its
 * `deno doc` call. Each starts with `#`, as every line that is not an export does.
 *
 * @throws When `version` is empty.
 */
export function header(version: string): string[] {
  if (!version.trim()) throw new Error("llms.txt header requires a package version")
  return [
    `# preact-components ${version}: the exports of the @spy4x/preact-* packages on JSR, one per line.`,
    "# Columns, separated by one tab: name, kind, import specifier, summary.",
    `# Search: git grep -n -i '<word>' origin/main -- '${LLMS_DIRECTORY}/*.txt'`,
    '# Use: deno add jsr:<package>, then import { <name> } from "<import specifier>".',
    `# Signature: NO_COLOR=1 deno doc --minimum-dependency-age=0 --filter <Name> jsr:@spy4x/<pkg>@${version}/<entry>`,
    `# Left out: a type or interface that describes the parameters of a listed function or class Foo, foo or createFoo and is named Foo plus ${
      PARAMETER_SUFFIXES.join(", ")
    }. Its signature: https://jsr.io/<package>/doc`,
    `# Full READMEs: ${SITE}/llms-full.txt`,
  ]
}

/**
 * Returns the single version shared by all published packages.
 *
 * @throws When the list is empty, a package lacks a version, or packages disagree on version.
 */
export function commonVersion(packages: { id: string; version?: string }[]): string {
  if (packages.length === 0) {
    throw new Error("no published packages found to determine the llms.txt version")
  }
  const versions = new Set<string>()
  for (const { id, version } of packages) {
    if (!version?.trim()) throw new Error(`${id}/deno.json declares no version`)
    versions.add(version)
  }
  if (versions.size > 1) {
    const detail = packages.map(({ id, version }) => `${id}=${version}`).join(", ")
    throw new Error(`published packages disagree on version: ${detail}`)
  }
  return [...versions][0]
}

/** The text `llms-full.txt` starts with. */
export const FULL_HEADER = `# preact-components

> Preact + Tailwind components built on web standards: accessible components, design tokens, icons,
> charts, CRUD scaffolding and signals helpers for Deno apps. Components render on the server and
> hydrate in the browser, take everything through props and ports, and never import an app's state.

Use it when an app needs a button, table, dialog, form field, chart, calendar, shell or state store
and you would rather import a tested, keyboard-accessible one than write it. Every package is
published on JSR as \`@spy4x/preact-<package>\`, all at one version.

Install a package:

    deno add jsr:@spy4x/preact-<package>

Exact signatures and props are not repeated here. Read them from the published package:

    deno doc jsr:@spy4x/preact-<package>

Each line below is one export: its name, its kind (component, hook, helper, type, enum or
constant), a one-sentence summary and the specifier to import it from. An enum is also a runtime
value: import it without \`import type\`. The specifier \`@spy4x/preact-ui/badge\`
imports the same name as \`@spy4x/preact-ui\` but pulls in only that module.

More: live guide ${SITE}/ · the full package READMEs ${SITE}/llms-full.txt
`

/** One published package, as the joined files need it. */
export interface LlmsPart {
  /** The package directory, for example `ui`. */
  id: string
  /** The JSR name, for example `@spy4x/preact-ui`. */
  name: string
  /** The package's `llms/<id>.txt`: one export line each, every line ending in a line break. */
  exports: string
  /** The package's `README.md`; empty when it has none. */
  readme: string
}

/**
 * Joins the parts into both site files: {@linkcode header} and every package's export lines, and
 * {@linkcode FULL_HEADER} and every package's README, both in the order given.
 *
 * @param parts The published packages, in workspace order.
 * @param version The shared package version written into the `llms.txt` header.
 * @returns The text of `llms.txt` and of `llms-full.txt`.
 */
export function joinLlms(parts: LlmsPart[], version: string): { llms: string; full: string } {
  const readmes = parts.map(({ id, name, readme }) =>
    `<!-- ${name} — ${id}/README.md -->\n\n${readme.trim()}`
  )
  return {
    llms: `${header(version).join("\n")}\n${parts.map((part) => part.exports).join("")}`,
    full: `${FULL_HEADER}\n${readmes.join("\n\n---\n\n")}\n`,
  }
}

/**
 * The published packages (a workspace member whose config has a `name`), in workspace order.
 *
 * @param root The repository root.
 * @returns Each package's directory, JSR name and version.
 * @throws When a published package declares no `version`.
 */
export async function publishedPackages(
  root: URL = ROOT,
): Promise<{ id: string; name: string; version: string }[]> {
  const packages: { id: string; name: string; version: string }[] = []
  for (const id of await workspaceMembers(root)) {
    const { name, version } = await readConfig(await memberConfig(id, root))
    if (!name) continue
    if (!version?.trim()) throw new Error(`${id}/deno.json declares no version`)
    packages.push({ id, name, version })
  }
  return packages
}

/**
 * Reads every published package's `llms/<id>.txt` and README and joins them ({@linkcode joinLlms}).
 * A package added since the last release has no `llms/<id>.txt` until the next one: it adds its
 * README and no export line.
 *
 * @param root The repository root.
 * @returns The text of `llms.txt` and of `llms-full.txt`.
 * @throws When a package has no `version`, packages disagree on version, or a file cannot be read.
 */
export async function readLlms(root: URL = ROOT): Promise<{ llms: string; full: string }> {
  const packages = await publishedPackages(root)
  const version = commonVersion(packages)
  const parts: LlmsPart[] = []
  for (const { id, name } of packages) {
    const exports = await Deno.readTextFile(new URL(`${LLMS_DIRECTORY}/${id}.txt`, root)).catch(
      (error) => {
        if (error instanceof Deno.errors.NotFound) return ""
        throw error
      },
    )
    const readme = await Deno.readTextFile(new URL(`${id}/README.md`, root)).catch(() => "")
    parts.push({ id, name, exports, readme })
  }
  return joinLlms(parts, version)
}
