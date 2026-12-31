/**
 * Sets one new version in every published package's `deno.json`, and on a major release in every
 * doc version example that names an older major, and rewrites `llms/<package>.txt`
 * (`llms-txt.ts`), the first step of a release (`docs/publishing.md`). It writes nothing when a
 * config refuses the version or the llms files cannot be built. The background lead runs it from
 * `.ringmaster/release.json`.
 *
 * ```bash
 * deno task release:bump 16.7.0
 * ```
 *
 * @module
 */
import { greaterThan, parse } from "@std/semver"
import { readDocs, rewriteStaleVersions } from "./docs-claims.ts"
import { LLMS_DIRECTORY } from "./llms-join.ts"
import { generate } from "./llms-txt.ts"
import { PUBLISHED_PACKAGES } from "./private-names.ts"
import { checkReleaseTag } from "./release-tag.ts"
import { memberConfig, readConfig, ROOT } from "./workspace.ts"

/** A config's `"version"` line, its value captured. */
export const VERSION_LINE = /^(\s*"version"\s*:\s*")([^"]*)(")/gm

/** A plain `X.Y.Z` version: no prefix, pre-release or build part, no leading zeros. */
const PLAIN_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

/** Throws unless `version` is a plain `X.Y.Z`. */
function assertPlainVersion(version: string): void {
  if (!PLAIN_VERSION.test(version)) {
    throw new Error(`"${version}" is not a plain X.Y.Z version, e.g. 16.7.0`)
  }
}

/**
 * Rewrites the one `"version"` line of a config's text, leaving every other byte as it was.
 *
 * @param text The config file's text.
 * @param version The new version, a plain `X.Y.Z`.
 * @returns The new text.
 * @throws When the version is not a plain `X.Y.Z`, the text has no `"version"` line or more than
 *   one, or the new version is not greater than the current one.
 */
export function setVersion(text: string, version: string): string {
  assertPlainVersion(version)
  const lines = [...text.matchAll(VERSION_LINE)]
  if (lines.length !== 1) {
    throw new Error(`expected one "version" line, found ${lines.length}`)
  }
  const current = lines[0][2]
  if (!greaterThan(parse(version), parse(current))) {
    throw new Error(`${version} is not greater than the current version ${current}`)
  }
  return text.replace(VERSION_LINE, (_, start, _old, end) => `${start}${version}${end}`)
}

/**
 * The new text of every published package's config for a version, without writing anything.
 *
 * @param version The new version, a plain `X.Y.Z`.
 * @returns Each config URL with its new text, one per package in `PUBLISHED_PACKAGES`.
 * @throws When a config refuses the version (see {@link setVersion}), naming its file.
 */
export async function plannedBumps(version: string): Promise<Map<URL, string>> {
  assertPlainVersion(version)
  const planned = new Map<URL, string>()
  for (const pkg of PUBLISHED_PACKAGES) {
    const url = await memberConfig(pkg)
    try {
      planned.set(url, setVersion(await Deno.readTextFile(url), version))
    } catch (error) {
      throw new Error(`${pkg}/: ${(error as Error).message}`)
    }
  }
  return planned
}

/**
 * The new text of every doc that names an older major than `version` of a published package
 * (see {@link rewriteStaleVersions}), so a major release passes the docs-claims check without a
 * hand edit. A minor or patch release plans nothing.
 *
 * @param version The new version, a plain `X.Y.Z`.
 * @returns Each changed doc's URL with its new text.
 */
export async function plannedDocBumps(version: string): Promise<Map<URL, string>> {
  const versions = new Map(PUBLISHED_PACKAGES.map((pkg) => [pkg, version]))
  const planned = new Map<URL, string>()
  for (const [file, text] of await readDocs()) {
    const bumped = rewriteStaleVersions(text, versions)
    if (bumped !== text) planned.set(new URL(file, ROOT), bumped)
  }
  return planned
}

/**
 * The new text of every `llms/<package>.txt`, without writing anything.
 *
 * @returns Each file's URL with its new text, and the files there whose package is no longer
 *   published.
 * @throws When the files cannot be built (see {@link generate}).
 */
async function plannedLlms(): Promise<{ files: Map<URL, string>; extra: URL[] }> {
  const { files } = await generate()
  const directory = new URL(`${LLMS_DIRECTORY}/`, ROOT)
  const extra: URL[] = []
  for await (const { name } of Deno.readDir(directory)) {
    if (name.endsWith(".txt") && !(name in files)) extra.push(new URL(name, directory))
  }
  const planned = Object.entries(files).map(([name, text]) =>
    [new URL(name, directory), text] as const
  )
  return { files: new Map(planned), extra }
}

if (import.meta.main) {
  if (Deno.args.length !== 1) {
    console.error(`Usage: deno task release:bump <X.Y.Z>`)
    Deno.exit(1)
  }
  const version = Deno.args[0]
  let planned: Map<URL, string>
  let llms: Awaited<ReturnType<typeof plannedLlms>>
  try {
    planned = new Map([...await plannedBumps(version), ...await plannedDocBumps(version)])
    llms = await plannedLlms()
  } catch (error) {
    console.error(`Version bump refused: ${(error as Error).message}`)
    Deno.exit(1)
  }
  for (const [url, text] of [...planned, ...llms.files]) await Deno.writeTextFile(url, text)
  for (const url of llms.extra) await Deno.remove(url)
  const versions: Record<string, string | undefined> = {}
  for (const pkg of PUBLISHED_PACKAGES) {
    versions[pkg] = (await readConfig(await memberConfig(pkg))).version
  }
  const problems = checkReleaseTag(`v${version}`, versions)
  if (problems.length > 0) {
    console.error(`Version bump incomplete:\n${problems.map((p) => `  ${p}`).join("\n")}`)
    Deno.exit(1)
  }
  console.log(
    `Set ${version} in all ${PUBLISHED_PACKAGES.length} packages and rewrote ${LLMS_DIRECTORY}/.`,
  )
}
