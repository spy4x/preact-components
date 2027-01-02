/**
 * Reads the scheduled runs of `.github/workflows/browser.yml`, which run the browser parts of
 * `main`. The first scheduled run of a commit owns its result: a later run of the same commit plans
 * no part and is green whatever the first one said. A cancelled or skipped run says nothing, so the
 * next one takes its place.
 *
 * @module
 */

import { type } from "arktype"

const RUNS_URL =
  "https://api.github.com/repos/spy4x/preact-components/actions/workflows/browser.yml/runs" +
  "?event=schedule&branch=main&per_page=100"
const TIMEOUT_MS = 15_000
/** GitHub lists at most 1,000 runs of a filtered search. */
const MAX_PAGES = 10

const runList = type({
  total_count: "number.integer >= 0",
  workflow_runs: type({
    run_number: "number.integer > 0",
    head_sha: /^[0-9a-f]{40}$/,
    head_branch: "string | null",
    event: "string",
    status: "string",
    conclusion: "string | null",
    created_at: "string.date.iso",
    path: "string",
    html_url: "string",
  }).array(),
})

/** One run of the list. */
export type BrowserRun = typeof runList.infer["workflow_runs"][number]

/**
 * One page of the scheduled runs on `main`, newest first.
 *
 * @param query More of the query string, starting with `&`.
 * @param token Without one, GitHub allows 60 requests an hour per address.
 * @throws On an HTTP error or an answer that is not a list of runs.
 */
export async function fetchRunsPage(fetchImpl: typeof fetch, query: string, token?: string) {
  const response = await fetchImpl(RUNS_URL + query, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`)
  const { total_count, workflow_runs } = runList.assert(await response.json())
  // The query filters too, but only the row's own fields are trusted.
  const runs = workflow_runs.filter((run) =>
    run.event === "schedule" && run.head_branch === "main" &&
    run.path === ".github/workflows/browser.yml"
  )
  return { total: total_count, count: workflow_runs.length, runs }
}

/** Every scheduled run on `main` that GitHub lists. */
export async function fetchScheduledRuns(
  fetchImpl: typeof fetch,
  token?: string,
): Promise<BrowserRun[]> {
  const all: BrowserRun[] = []
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { total, count, runs } = await fetchRunsPage(fetchImpl, `&page=${page}`, token)
    all.push(...runs)
    if (count < 100) break
    // The oldest commit of a list cut short may have lost the run that owns its result.
    if (page === MAX_PAGES && total > page * 100) {
      const oldest = all.at(-1)?.head_sha
      return all.filter((run) => run.head_sha !== oldest)
    }
  }
  return all
}

/** The run that owns each commit's result. It may still be running. */
export function results(runs: readonly BrowserRun[]): Map<string, BrowserRun> {
  const owners = new Map<string, BrowserRun>()
  for (const run of [...runs].sort((a, b) => a.run_number - b.run_number)) {
    if (run.conclusion === "cancelled" || run.conclusion === "skipped") continue
    if (!owners.has(run.head_sha)) owners.set(run.head_sha, run)
  }
  return owners
}
