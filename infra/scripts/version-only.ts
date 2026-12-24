/**
 * Proves that a pull request only changes package `"version"` lines (plus Markdown docs), which no
 * browser check depends on, so `infra/scripts/browser-plan.ts` can skip every browser job. Any
 * doubt or error throws, and every browser job runs.
 *
 * @module
 */

/** A config's `"version"` line, its value captured. */
export const VERSION_LINE = /^(\s*"version"\s*:\s*")([^"]*)(")/gm

/**
 * Proves that each changed file is Markdown, such as a doc's version example, or a package's
 * `deno.json` that equals the base copy but for the value of its one `"version"` line.
 *
 * @param changed The changed files.
 * @param ours Reads a file of the pull request.
 * @param main Reads the base branch's copy of a file.
 * @throws When a file differs in anything else, or cannot be read; the message names it.
 */
export async function assertVersionOnly(
  changed: readonly string[],
  ours: (path: string) => Promise<string>,
  main: (path: string) => Promise<string>,
): Promise<void> {
  for (const path of changed.filter((path) => !path.endsWith(".md"))) {
    if (!/^[^/]+\/deno\.json$/.test(path)) throw new Error(`${path} changed`)
    const [mine, theirs] = await Promise.all([ours(path), main(path)])
    const versions = [mine, theirs].map((text) => text.match(VERSION_LINE)?.length)
    if (versions.some((count) => count !== 1)) {
      throw new Error(`${path} has no single version line`)
    }
    if (mine.replace(VERSION_LINE, "$1$3") !== theirs.replace(VERSION_LINE, "$1$3")) {
      throw new Error(`${path} differs from main in more than its version`)
    }
  }
}
