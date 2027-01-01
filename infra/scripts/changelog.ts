/**
 * Builds `CHANGELOG.md` at release time from conventional commit subjects since the last reachable
 * `v*` tag and optional note files under `changelog.d/<slug>.md`, following the fragment pattern in
 * `spy4x/ts-libs`. Only `deno task release:bump` writes `CHANGELOG.md` and deletes the notes it
 * used, after every file write succeeds. `infra/scripts/changelog.test.ts` validates `changelog.d/`
 * on every pull request so a malformed note fails `deno task check` and `deno task guards`.
 *
 * @module
 */
import { ROOT } from "./workspace.ts"

/** The only name a note file under `changelog.d/` may have. */
export const FRAGMENT_NAME = /^[a-z0-9][a-z0-9-]*\.md$/

/** Matches a conventional commit subject with optional scope and breaking `!`. */
export const CONVENTIONAL_SUBJECT =
  /^(feat|fix|perf|refactor|docs|style|test|build|ci|chore|revert)(\([^()\r\n]+\))?(!)?:\s+(.+)$/

const CHANGELOG_HEADER = `# Changelog

Release notes per version. Only \`deno task release:bump\` writes this file: add a
\`changelog.d/<slug>.md\` file with "- " bullets when a commit subject is not enough, such as a
breaking change or upgrade step.`

/** The filesystem operations changelog planning needs; `Deno` satisfies this interface. */
export interface ReadFiles {
  readTextFile(path: URL): Promise<string>
  readDir(path: URL): AsyncIterable<{ name: string; isFile: boolean }>
}

/** Runs a git command inside `cwd` and returns its exit code and decoded outputs. */
export type RunGit = (args: string[], cwd: URL) => Promise<{
  code: number
  stdout: string
  stderr: string
}>

/** A rendered `CHANGELOG.md` write and the `changelog.d/` note URLs to delete after writing. */
export interface PlannedChangelog {
  url: URL
  text: string
  consumed: URL[]
}

/** Default git runner using `Deno.Command`. */
async function defaultRunGit(
  args: string[],
  cwd: URL,
): Promise<{ code: number; stdout: string; stderr: string }> {
  const { code, stdout, stderr } = await new Deno.Command("git", { cwd, args }).output()
  const decoder = new TextDecoder()
  return { code, stdout: decoder.decode(stdout), stderr: decoder.decode(stderr) }
}

/**
 * Reads note files from `changelog.d/` under `root`. A missing directory returns an empty map
 * because git drops empty folders after a release.
 *
 * @param root The repository root.
 * @param files Filesystem reader; defaults to `Deno`.
 * @returns File name to raw text, sorted by file name.
 * @throws When an entry is not a regular file or its name fails {@link FRAGMENT_NAME}.
 */
export async function readFragments(
  root: URL,
  files: ReadFiles = Deno,
): Promise<Map<string, string>> {
  const dir = new URL("changelog.d/", root)
  const names: string[] = []
  try {
    for await (const { name, isFile } of files.readDir(dir)) {
      if (!isFile || !FRAGMENT_NAME.test(name)) {
        throw new Error(
          `changelog.d/${name} must be a regular file named like add-note.md ` +
            `(lowercase letters, digits, hyphens)`,
        )
      }
      names.push(name)
    }
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) return new Map()
    throw error
  }
  const fragments = new Map<string, string>()
  for (const name of names.sort()) {
    fragments.set(name, await files.readTextFile(new URL(name, dir)))
  }
  return fragments
}

/**
 * Validates note fragments and returns their trimmed bodies in sorted filename order.
 *
 * @param fragments File name to raw note text.
 * @returns Validated note strings.
 * @throws When a note is empty, does not start with `- `, or contains a `#` heading line.
 */
export function validateFragments(fragments: Map<string, string>): string[] {
  return [...fragments.keys()].sort().map((name) => {
    const note = fragments.get(name)!.trimEnd()
    if (!note.startsWith("- ") || /^#/m.test(note)) {
      throw new Error(
        `changelog.d/${name} must start with "- " and contain no markdown heading (#)`,
      )
    }
    return note
  })
}

/**
 * Filters subjects to conventional commits and removes exact duplicates while preserving order.
 *
 * @param subjects Raw commit subjects.
 * @returns Trimmed, deduplicated conventional commit subjects.
 */
export function collectConventionalSubjects(subjects: readonly string[]): string[] {
  const seen = new Set<string>()
  const kept: string[] = []
  for (const subject of subjects) {
    const trimmed = subject.trim()
    if (!CONVENTIONAL_SUBJECT.test(trimmed) || seen.has(trimmed)) continue
    seen.add(trimmed)
    kept.push(trimmed)
  }
  return kept
}

/**
 * Reads non-merge commit subjects since the latest reachable `v*` tag, or from `HEAD` when no
 * reachable `v*` tag exists.
 *
 * @param root The repository root.
 * @param runGit Git command runner; defaults to running `git` via `Deno.Command`.
 * @returns Non-empty trimmed commit subjects in `git log` order.
 * @throws When `git tag` or `git log` exits non-zero.
 */
export async function readGitSubjects(
  root: URL,
  runGit: RunGit = defaultRunGit,
): Promise<string[]> {
  const tags = await runGit(["tag", "--merged", "HEAD", "--list", "v*", "--sort=-v:refname"], root)
  if (tags.code !== 0) {
    throw new Error(`git tag failed: ${tags.stderr.trim() || `exit ${tags.code}`}`)
  }
  const tag = tags.stdout.split("\n").map((line) => line.trim()).find(Boolean)
  const logArgs = tag
    ? ["log", "--no-merges", "--format=%s", `${tag}..HEAD`]
    : ["log", "--no-merges", "--format=%s", "HEAD"]
  const log = await runGit(logArgs, root)
  if (log.code !== 0) {
    throw new Error(`git log failed: ${log.stderr.trim() || `exit ${log.code}`}`)
  }
  return log.stdout.split("\n").map((line) => line.trim()).filter(Boolean)
}

/** Throws if `existing` already contains a `## <version>` section heading. */
function assertVersionNotPresent(existing: string, version: string): void {
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  if (new RegExp(`^## ${escaped}[ \\t]*$`, "m").test(existing)) {
    throw new Error(`CHANGELOG.md already has a ## ${version} section`)
  }
}

/**
 * Renders `CHANGELOG.md` with a new `## <version>` section inserted before the first existing
 * `## ` heading (or appended after the header when none exists).
 *
 * @param existing Existing `CHANGELOG.md` content, or `""` when creating it.
 * @param version Release version string.
 * @param fragments Note files from `changelog.d/`.
 * @param subjects Commit subjects since the last release tag.
 * @returns Formatted `CHANGELOG.md` text with a single trailing newline.
 * @throws When a note is malformed or `existing` already has `## <version>`.
 */
export function renderChangelog(
  existing: string,
  version: string,
  fragments: Map<string, string>,
  subjects: readonly string[],
): string {
  const notes = validateFragments(fragments)
  assertVersionNotPresent(existing, version)
  const changes = collectConventionalSubjects(subjects)
  const parts: string[] = [`## ${version}`]
  if (notes.length > 0) parts.push(`### Notes\n\n${notes.join("\n")}`)
  if (changes.length > 0) {
    parts.push(`### Changes\n\n${changes.map((subject) => `- ${subject}`).join("\n")}`)
  }
  if (notes.length === 0 && changes.length === 0) parts.push("- No notable changes.")
  const section = parts.join("\n\n")
  if (existing.trim() === "") return `${CHANGELOG_HEADER}\n\n${section}\n`
  const firstRelease = /^## /m.exec(existing)
  if (!firstRelease) return `${existing.trimEnd()}\n\n${section}\n`
  const head = existing.slice(0, firstRelease.index).trimEnd()
  const rest = existing.slice(firstRelease.index).trimEnd()
  return head === "" ? `${section}\n\n${rest}\n` : `${head}\n\n${section}\n\n${rest}\n`
}

/**
 * Plans the `CHANGELOG.md` update for `version` without writing or deleting any file.
 * Validates `changelog.d/` notes and checks for a duplicate `## <version>` section before running
 * git.
 *
 * @param version Release version string.
 * @param root The repository root; defaults to `ROOT`.
 * @param options Optional filesystem and git runners for tests.
 * @returns Target URL, rendered text, and consumed `changelog.d/` URLs to delete last.
 */
export async function plannedChangelog(
  version: string,
  root: URL = ROOT,
  options: { files?: ReadFiles; runGit?: RunGit } = {},
): Promise<PlannedChangelog> {
  const files = options.files ?? Deno
  const url = new URL("CHANGELOG.md", root)
  let existing = ""
  try {
    existing = await files.readTextFile(url)
  } catch (error) {
    if (!(error instanceof Deno.errors.NotFound)) throw error
  }
  const fragments = await readFragments(root, files)
  validateFragments(fragments)
  assertVersionNotPresent(existing, version)
  const subjects = await readGitSubjects(root, options.runGit)
  const text = renderChangelog(existing, version, fragments, subjects)
  const dir = new URL("changelog.d/", root)
  const consumed = [...fragments.keys()].sort().map((name) => new URL(name, dir))
  return { url, text, consumed }
}
