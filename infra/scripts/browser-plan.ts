/**
 * Decides which browser parts `.github/workflows/browser.yml` runs for a pull request, from the
 * files it changes. Run on the pull request's merge commit, whose first parent is the base.
 *
 * @module
 */

/** One part of `pages/verify.ts`, the same as the `woodpecker.yml` step of that name. */
export interface Part {
  name: string
  args: string
  /** A DevTools part, which a change to Playwright specs alone cannot affect. */
  devtools?: true
}

/** The ten parts. `browser-plan.test.ts` holds them equal to the nightly's steps. */
export const PARTS: readonly Part[] = [
  { name: "verify-ui", args: "--only=ui", devtools: true },
  ...Array.from({ length: 8 }, (_, i) => ({
    name: `verify-e2e-${i + 1}`,
    args: `--only=e2e --e2e-shard=${i + 1}/8`,
  })),
  { name: "verify-rest", args: "--except=ui,e2e", devtools: true },
]

/** Markdown anywhere, and top-level server TypeScript: the demo never imports either. */
const NO_BROWSER = /\.md$|^server\/[^/]*\.ts$/
const SPEC = /^pages\/e2e\/[^/]*\.spec\.ts$/

/**
 * The parts to run, and the changed specs the e2e runner may narrow to.
 *
 * A part is skipped only when every changed file is one it cannot be affected by, so an unknown or
 * empty list runs everything.
 *
 * @param files Changed paths, or `undefined` when they are unknown.
 * @returns `files` is empty unless every changed path is a top-level spec.
 */
export function plan(files: readonly string[] = []): { parts: readonly Part[]; files: string[] } {
  const only = (...rules: RegExp[]) =>
    files.length > 0 && files.every((file) => rules.some((rule) => rule.test(file)))
  if (only(NO_BROWSER)) return { parts: [], files: [] }
  return {
    parts: only(NO_BROWSER, SPEC) ? PARTS.filter((part) => !part.devtools) : PARTS,
    files: only(SPEC) ? [...files] : [],
  }
}

/** The paths a `git diff --name-only -z` printed, or `undefined` when it failed. */
export async function changedFiles(
  diff: () => Promise<{ success: boolean; stdout: Uint8Array }>,
): Promise<string[] | undefined> {
  try {
    const { success, stdout } = await diff()
    return success ? new TextDecoder().decode(stdout).split("\0").filter(Boolean) : undefined
  } catch (error) {
    console.error(`Cannot list the changed files, so every part runs: ${error}`)
    return undefined
  }
}

if (import.meta.main) {
  const output = Deno.env.get("GITHUB_OUTPUT")
  if (!output) throw new Error("GITHUB_OUTPUT is not set")
  const changed = await changedFiles(() =>
    new Deno.Command("git", {
      // `--no-renames` lists a renamed file's old path too.
      args: ["diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD"],
      stderr: "inherit",
    }).output()
  )
  const { parts, files } = plan(changed)
  console.log(`Changed: ${changed ? JSON.stringify(changed) : "unknown"}`)
  console.log(`Parts: ${parts.map((part) => part.name).join(", ") || "none"}`)
  await Deno.writeTextFile(
    output,
    `parts=${JSON.stringify(parts)}\nfiles=${JSON.stringify(files)}\n`,
    { append: true },
  )
}
