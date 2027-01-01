/**
 * Decides which browser parts `.github/workflows/browser.yml` runs: all of them for a pull request
 * that changes sign-in, payment or migration code and none for any other, whose browser checks the
 * hourly run on `main` covers. Anything else, such as a release tag, runs all of them. On a pull
 * request it runs on the merge commit, whose first parent is the base.
 *
 * @module
 */

/** One part of `pages/verify.ts`, the same as the `woodpecker.yml` step of that name. */
export interface Part {
  name: string
  args: string
}

/** `count` e2e shard parts numbered `1/count` through `count/count`. */
function e2eParts(count: number): Part[] {
  return Array.from({ length: count }, (_, i) => ({
    name: `verify-e2e-${i + 1}`,
    args: `--only=e2e --e2e-shard=${i + 1}/${count}`,
  }))
}

/** The ten parts. `browser-plan.test.ts` holds them equal to the nightly's steps. */
export const PARTS: readonly Part[] = [
  { name: "verify-ui", args: "--only=ui" },
  ...e2eParts(8),
  { name: "verify-rest", args: "--except=ui,e2e" },
]

/** The plan returned to `.github/workflows/browser.yml`. */
export interface BrowserPlan {
  parts: readonly Part[]
  reason: string
}

/**
 * Paths of sign-in, payment and migration code: a pull request that changes one runs every browser
 * part. A word counts only when a `/`, `.`, `_`, `-` or an end of the path bounds it on both sides.
 */
const SENSITIVE =
  /(^|[/._-])(auth|login|sign-?in|sign-?up|password|passkey|otp|oauth|session|mailed-code|billing|checkout|payments?|pricing|plan-card|invoice|migrations?)([/._-]|$)/i

function isHarmless(path: string): boolean {
  return path.endsWith(".md") || /^server\/[^/]*\.ts$/.test(path) ||
    /^llms\/[^/]+\.txt$/.test(path) || /\.test\.tsx?$/.test(path)
}

// These files cover sign-in alongside other system components.
const SIGN_IN_PATHS = new Set([
  "ui-guide/sections/system.tsx",
  "pages/checks/system.ts",
  "pages/e2e/system.spec.ts",
])

/**
 * An unknown or empty list of changed files runs every part.
 *
 * @param files Changed paths, or `undefined` when they are unknown.
 */
export function plan(files: readonly string[] | undefined): BrowserPlan {
  if (!files || files.length === 0) {
    return { parts: PARTS, reason: "all: changed files are unknown or empty" }
  }
  const sensitive = files.find((file) =>
    !isHarmless(file) && (SENSITIVE.test(file) || SIGN_IN_PATHS.has(file))
  )
  if (sensitive) {
    return {
      parts: PARTS,
      reason: `all: ${sensitive} is sign-in, payment or migration code`,
    }
  }
  return { parts: [], reason: "none: ordinary change, checked hourly on main" }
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
  // Only a pull request can skip parts. A release tag, or any other event, runs every part: a
  // release commit changes package versions alone, which would otherwise plan no part at all.
  const changed = Deno.env.get("GITHUB_EVENT_NAME") === "pull_request"
    ? await changedFiles(() =>
      new Deno.Command("git", {
        // `--no-renames` lists a renamed file's old path too.
        args: ["diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD"],
        stderr: "inherit",
      }).output()
    )
    : undefined
  const { parts, reason } = plan(changed)
  console.log(`Changed: ${changed ? JSON.stringify(changed) : "unknown"}`)
  console.log(`Plan: ${reason}`)
  console.log(`Parts: ${parts.map((part) => part.name).join(", ") || "none"}`)
  await Deno.writeTextFile(output, `parts=${JSON.stringify(parts)}\n`, { append: true })
}
