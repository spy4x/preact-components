/**
 * Exits 0 when a pull request only sets new package versions, which no browser check can see, so
 * `.woodpecker/woodpecker.yml` skips the browser steps. Any doubt or error exits 1, and every
 * browser step runs.
 *
 * @module
 */
import { pullRequestFiles } from "../../pages/e2e/select.ts"
import { VERSION_LINE } from "./release-bump.ts"
import { ROOT } from "./workspace.ts"

/**
 * Proves that each changed file is Markdown, such as a doc's version example, or a package's
 * `deno.json` that equals main's copy but for the value of its one `"version"` line.
 *
 * @param changed The changed files.
 * @param ours Reads a file of the pull request.
 * @param main Reads main's copy of a file.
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

/** Runs git in the repository and returns what it prints. */
async function git(...args: string[]): Promise<string> {
  // The clone step can run as another user, whose checkout git refuses without this setting.
  const { success, stdout, stderr } = await new Deno.Command("git", {
    args: ["-c", "safe.directory=*", ...args],
    cwd: ROOT,
  }).output()
  if (!success) throw new Error(`git ${args[0]} failed: ${new TextDecoder().decode(stderr)}`)
  return new TextDecoder().decode(stdout)
}

if (import.meta.main) {
  try {
    const changed = pullRequestFiles(
      Deno.env.get("CI_PIPELINE_EVENT"),
      Deno.env.get("CI_PIPELINE_FILES"),
    )
    await git("fetch", "--quiet", "--depth=1", "origin", "main")
    await assertVersionOnly(
      changed,
      (path) => Deno.readTextFile(new URL(path, ROOT)),
      (path) => git("show", `FETCH_HEAD:${path}`),
    )
    console.log(`Only package versions differ from main in: ${changed.join(", ")}`)
  } catch (error) {
    console.log(`The browser steps run: ${(error as Error).message}`)
    Deno.exit(1)
  }
}
