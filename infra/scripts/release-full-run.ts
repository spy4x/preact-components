/**
 * Holds a release tag's build until the full browser run of the tagged commit passed on GitHub
 * Actions. The tag push starts `.github/workflows/browser.yml`; this polls GitHub's public runs
 * list, without a token, and passes only when the newest run of this tag and commit succeeded.
 *
 * @module
 */

import { type } from "arktype"
import { DEFAULT_REQUEST_TIMEOUT_MS } from "./nightly-check.ts"

const WORKFLOW = ".github/workflows/browser.yml"
const RUNS_URL =
  "https://api.github.com/repos/spy4x/preact-components/actions/workflows/browser.yml/runs"
/** GitHub allows 60 requests an hour per address without a token. */
const POLL_MS = 2 * 60_000
const DEADLINE_MINUTES = 90

const runList = type({
  workflow_runs: type({
    run_number: "number.integer > 0",
    head_sha: "string",
    head_branch: "string | null",
    event: "string",
    status: "string",
    conclusion: "string | null",
    path: "string",
    html_url: "string",
  }).array(),
})

/** The network and the clock, injected by tests. */
export interface Deps {
  fetch: typeof fetch
  sleep: (ms: number) => Promise<void>
  now: () => number
}

/**
 * Waits for the full run of the tagged commit and returns its URL.
 *
 * A request that fails, or answers with anything but the runs list, says nothing about the run, so
 * it is asked again.
 *
 * @param env Reads `CI_COMMIT_SHA` and `CI_COMMIT_TAG`.
 * @throws When either is missing, the newest run did not succeed, or the deadline passed.
 */
export async function awaitFullRun(
  env: (key: string) => string | undefined,
  deps: Deps,
): Promise<string> {
  const commit = env("CI_COMMIT_SHA")
  const tag = env("CI_COMMIT_TAG")
  if (!commit || !tag) throw new Error("Missing CI_COMMIT_SHA or CI_COMMIT_TAG")

  const newestRun = async () => {
    const response = await deps.fetch(`${RUNS_URL}?event=push&head_sha=${commit}&per_page=100`, {
      signal: AbortSignal.timeout(DEFAULT_REQUEST_TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`)
    // The query filters too, but only the row's own fields are trusted.
    return runList.assert(await response.json()).workflow_runs
      .filter((run) =>
        run.head_sha === commit && run.event === "push" && run.head_branch === tag &&
        run.path === WORKFLOW
      )
      .sort((a, b) => b.run_number - a.run_number)[0]
  }

  const deadline = deps.now() + DEADLINE_MINUTES * 60_000
  while (true) {
    try {
      const run = await newestRun()
      if (run?.status === "completed") {
        if (run.conclusion === "success") return run.html_url
        return Promise.reject(
          new Error(`The full run concluded ${run.conclusion}, not success: ${run.html_url}`),
        )
      }
      console.log(run ? `Waiting: ${run.status}, ${run.html_url}` : `Waiting: no run of ${tag} yet`)
    } catch (error) {
      console.log(`Waiting: the run is unknown: ${error}`)
    }
    if (deps.now() >= deadline) {
      throw new Error(
        `No passing full run for ${tag} (${commit}) within ${DEADLINE_MINUTES} minutes`,
      )
    }
    await deps.sleep(POLL_MS)
  }
}

if (import.meta.main) {
  const url = await awaitFullRun((key) => Deno.env.get(key), {
    fetch,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: Date.now,
  })
  console.log(`The full run passed: ${url}`)
}
