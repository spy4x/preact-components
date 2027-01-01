import { type } from "arktype"
import { cronHistory } from "./hourly-report.ts"
import { DEFAULT_REQUEST_TIMEOUT_MS } from "./nightly-check.ts"

const deploymentsApi = "https://api.github.com/repos/spy4x/preact-components/deployments"
const sha = type(/^[0-9a-f]{40}$/)
const deploymentRows = type({ id: "number.integer" }).array()
const statusRows = type({ state: "string", environment_url: "string" }).array()

interface Deps {
  fetch: typeof fetch
  /** GitHub token that can read the repository's deployments. */
  token: string
  /** `main`'s first-parent commits, newest first. */
  commits: string[]
  log: (line: string) => void
}

/**
 * The commit the live site was built from: the `commit` in the URL of the newest successful
 * `github-pages` deployment that has one. `null` when that URL names no commit, or none is found.
 * The deployment's own `sha` is the workflow's commit, not the built one.
 */
async function liveCommit({ fetch, token }: Deps): Promise<string | null> {
  async function get(url: string): Promise<unknown> {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(DEFAULT_REQUEST_TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`)
    return response.json()
  }
  const deployments = deploymentRows.assert(
    await get(`${deploymentsApi}?environment=github-pages&per_page=100`),
  )
  for (const { id } of deployments.sort((a, b) => b.id - a.id)) {
    const statuses = statusRows.assert(
      await get(`${deploymentsApi}/${id}/statuses?per_page=100`),
    )
    // An empty URL is a run that deployed nothing.
    const url = statuses.find((status) => status.state === "success")?.environment_url
    if (!url) continue
    const commit = URL.parse(url)?.searchParams.get("commit")
    return sha.allows(commit) ? commit : null
  }
  return null
}

/**
 * The commit GitHub Pages should deploy now, or `null` to leave the site as it is.
 *
 * A commit has passed when the highest-numbered of its `nightly` runs and its first `hourly` run
 * succeeded: a later `hourly` run of the same commit skips the suite and is green regardless.
 * Without `rollback` the result is never older than the live commit.
 */
export async function pagesSource(
  { commit, rollback = false }: { commit?: string; rollback?: boolean },
  deps: Deps,
): Promise<string | null> {
  const { fetch, commits, log } = deps
  if (commit && !sha.allows(commit)) throw new Error("The commit must be 40 lowercase hex digits")
  if (rollback && !commit) throw new Error("A rollback needs a commit")
  if (commit && !commits.includes(commit)) throw new Error(`${commit} is not on main`)

  const runs = (await cronHistory(fetch))
    .filter((run) => run.event === "cron" && run.branch === "main")
    .sort((a, b) => a.number - b.number)
  const hourlyRan = new Set<string>()
  const verdicts = new Map<string, string>()
  for (const run of runs) {
    if (run.cron === "hourly") {
      if (hourlyRan.has(run.commit)) continue
      hourlyRan.add(run.commit)
    } else if (run.cron !== "nightly") continue
    verdicts.set(run.commit, run.status)
  }
  const passed = (candidate: string) => verdicts.get(candidate) === "success"
  if (commit && !passed(commit)) throw new Error(`${commit} has not passed a full run`)
  if (rollback) return commit!

  const live = await liveCommit(deps)
  if (!live) {
    throw new Error("Unknown live commit: deploy once with an explicit commit and rollback=true")
  }
  const liveAt = commits.indexOf(live)
  if (liveAt < 0) throw new Error(`Live commit ${live} is not on main`)

  if (commit) {
    if (commits.indexOf(commit) > liveAt) {
      throw new Error(`${commit} is older than the live ${live}: set rollback=true`)
    }
    return commit
  }
  const newest = commits.find(passed)
  if (!newest) {
    log("No commit on main has passed a full run")
    return null
  }
  if (commits.indexOf(newest) >= liveAt) {
    log(`Nothing newer than the live ${live} has passed (newest passed: ${newest})`)
    return null
  }
  return newest
}

if (import.meta.main) {
  const output = Deno.env.get("GITHUB_OUTPUT")
  if (!output) throw new Error("Missing GITHUB_OUTPUT")
  const token = Deno.env.get("GITHUB_TOKEN")
  if (!token) throw new Error("Missing GITHUB_TOKEN")
  const git = await new Deno.Command("git", {
    args: ["rev-list", "--first-parent", "HEAD"],
    stderr: "inherit",
  }).output()
  if (!git.success) throw new Error(`git rev-list exited ${git.code}`)
  const chosen = await pagesSource(
    {
      commit: Deno.env.get("COMMIT") || undefined,
      rollback: Deno.env.get("ROLLBACK") === "true",
    },
    {
      fetch,
      token,
      commits: new TextDecoder().decode(git.stdout).trim().split("\n"),
      log: console.log,
    },
  )
  if (chosen) {
    console.log(`Deploying ${chosen}`)
    await Deno.writeTextFile(output, `commit=${chosen}\n`, { append: true })
  }
}
