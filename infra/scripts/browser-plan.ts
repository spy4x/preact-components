/**
 * Decides which browser parts `.github/workflows/browser.yml` runs: for a pull request, from the
 * files it changes, and for anything else, such as a release tag, all of them. On a pull request it
 * runs on the merge commit, whose first parent is the base.
 *
 * @module
 */

import {
  affectedFiles,
  isHarmless,
  readRepository as defaultReadRepository,
  type Repository,
  shardsFor,
  specFilesFrom,
} from "./affected-specs.ts"
import { assertVersionOnly } from "./version-only.ts"
import { ROOT } from "./workspace.ts"

/** One part of `pages/verify.ts`, the same as the `woodpecker.yml` step of that name. */
export interface Part {
  name: string
  args: string
  /** A DevTools part, which a change to Playwright specs alone cannot affect. */
  devtools?: true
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
  { name: "verify-ui", args: "--only=ui", devtools: true },
  ...e2eParts(8),
  { name: "verify-rest", args: "--except=ui,e2e", devtools: true },
]

/** Optional readers injected by tests. */
export interface PlanOptions {
  /** Reads a file from the pull request commit. */
  ours?: (path: string) => Promise<string>
  /** Reads a file from the base commit (`HEAD^1`). */
  main?: (path: string) => Promise<string>
  /** Reads the repository sources and package map. */
  readRepository?: () => Promise<Repository>
}

/** The plan returned to `.github/workflows/browser.yml`. */
export interface BrowserPlan {
  parts: readonly Part[]
  files: string[]
  reason: string
}

const PACKAGE_CONFIG = /^[^/]+\/deno\.json$/

async function gitShow(path: string): Promise<string> {
  const { success, stdout, stderr } = await new Deno.Command("git", {
    args: ["show", `HEAD^1:${path}`],
  }).output()
  if (!success) {
    throw new Error(`git show HEAD^1:${path} failed: ${new TextDecoder().decode(stderr)}`)
  }
  return new TextDecoder().decode(stdout)
}

/**
 * The parts to run, and the changed non-harmless files passed to the e2e runner.
 *
 * A part or spec is skipped only when every non-harmless changed file is proven safe, so an
 * unknown, empty, deleted or unclear list runs all ten parts and every spec.
 *
 * @param files Changed paths, or `undefined` when they are unknown.
 * @param options File and repository readers for tests.
 */
export async function plan(
  files: readonly string[] | undefined,
  options: PlanOptions = {},
): Promise<BrowserPlan> {
  if (!files || files.length === 0) {
    return { parts: PARTS, files: [], reason: "all: changed files are unknown or empty" }
  }
  const nonHarmless = files.filter((file) => !isHarmless(file))
  if (nonHarmless.length === 0) {
    return { parts: [], files: [], reason: "none: no changed file reaches a browser" }
  }

  if (nonHarmless.every((file) => PACKAGE_CONFIG.test(file))) {
    try {
      await assertVersionOnly(
        nonHarmless,
        options.ours ?? ((path) => Deno.readTextFile(new URL(path, ROOT))),
        options.main ?? gitShow,
      )
      return { parts: [], files: [], reason: "none: only package versions differ from base" }
    } catch (error) {
      return { parts: PARTS, files: [], reason: `all: ${(error as Error).message}` }
    }
  }

  try {
    const repo = await (options.readRepository ?? defaultReadRepository)()
    const specFiles = specFilesFrom(repo.sources)
    if (nonHarmless.every((file) => specFiles.includes(file))) {
      const count = shardsFor(nonHarmless.length, specFiles.length)
      return {
        parts: e2eParts(count),
        files: [...nonHarmless],
        reason: `spec-only: ${nonHarmless.length} spec file(s) in ${count} shard(s)`,
      }
    }
    const affected = affectedFiles(nonHarmless, specFiles, repo)
    // Reserve one file's weight for the smoke set that `pages/e2e/select.ts` adds.
    const count = shardsFor(affected.files.size + 1, specFiles.length)
    return {
      parts: [PARTS[0], ...e2eParts(count), PARTS[PARTS.length - 1]],
      files: [...nonHarmless],
      reason:
        `narrowed: ${affected.files.size} spec file(s) plus smoke in ${count} shard(s) (${affected.reason})`,
    }
  } catch (error) {
    return { parts: PARTS, files: [], reason: `all: ${(error as Error).message}` }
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
  // Only a pull request narrows the run. A release tag, or any other event, runs every part: a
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
  const { parts, files, reason } = await plan(changed)
  console.log(`Changed: ${changed ? JSON.stringify(changed) : "unknown"}`)
  console.log(`Plan: ${reason}`)
  console.log(`Parts: ${parts.map((part) => part.name).join(", ") || "none"}`)
  await Deno.writeTextFile(
    output,
    `parts=${JSON.stringify(parts)}\nfiles=${JSON.stringify(files)}\n`,
    { append: true },
  )
}
