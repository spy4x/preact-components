/**
 * Reads the runs of `.github/workflows/browser.yml` for pushes to `main`, which run the browser
 * parts of each commit. A re-run keeps its row in GitHub's list, which shows the newest attempt.
 *
 * @module
 */

import { type } from "arktype"

const API = "https://api.github.com/repos/spy4x/preact-components"
const RUNS_URL = `${API}/actions/workflows/browser.yml/runs?event=push&branch=main&per_page=100`
const TIMEOUT_MS = 15_000
/** GitHub lists at most 1,000 runs of a filtered search. */
const MAX_PAGES = 10

const runList = type({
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
const commit = type({
  sha: /^[0-9a-f]{40}$/,
  commit: { committer: { date: "string.date.iso" } },
})

/** One run of the list. */
export type BrowserRun = typeof runList.infer["workflow_runs"][number]

/**
 * Whether the run says the commit passed or failed. A waiting run that a newer push replaced ends
 * as `cancelled`, and says neither.
 */
export function finished(run: BrowserRun): boolean {
  return run.status === "completed" && run.conclusion !== "cancelled" &&
    run.conclusion !== "skipped"
}

/** Without a token, GitHub allows 60 requests an hour per address. */
async function read(fetchImpl: typeof fetch, url: string, token?: string): Promise<unknown> {
  const response = await fetchImpl(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`)
  return await response.json()
}

/**
 * One page of the runs, newest first.
 *
 * @throws On an HTTP error or an answer that is not a list of runs.
 */
export async function fetchRunsPage(fetchImpl: typeof fetch, page: number, token?: string) {
  const { workflow_runs } = runList.assert(
    await read(fetchImpl, `${RUNS_URL}&page=${page}`, token),
  )
  // The query filters too, but only the row's own fields are trusted.
  const runs = workflow_runs.filter((run) =>
    run.event === "push" && run.head_branch === "main" &&
    run.path === ".github/workflows/browser.yml"
  )
  return { count: workflow_runs.length, runs }
}

/** Every run GitHub lists, oldest first: a map by commit keeps the newer of two runs. */
export async function fetchPushRuns(
  fetchImpl: typeof fetch,
  token?: string,
): Promise<BrowserRun[]> {
  const all: BrowserRun[] = []
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { count, runs } = await fetchRunsPage(fetchImpl, page, token)
    all.push(...runs)
    if (count < 100) break
  }
  return all.sort((a, b) => a.run_number - b.run_number)
}

/** The newest commit of `main` and when it was committed. */
export async function fetchMainTip(fetchImpl: typeof fetch) {
  const tip = commit.assert(await read(fetchImpl, `${API}/commits/main`))
  return { sha: tip.sha, committedAt: tip.commit.committer.date }
}
