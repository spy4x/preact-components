import { type } from "arktype"
import { cronHistory } from "./hourly-report.ts"
import { fetchScheduledRuns, results } from "./main-browser-runs.ts"
import { DEFAULT_REQUEST_TIMEOUT_MS } from "./nightly-check.ts"

const deploymentsApi = "https://api.github.com/repos/spy4x/preact-components/deployments"
const sha = type(/^[0-9a-f]{40}$/)
const deploymentRows = type({ id: "number.integer" }).array()
const statusRows = type({ state: "string", environment_url: "string" }).array()

interface Deps {
  fetch: typeof fetch
  /** GitHub token that can read the repository's deployments and workflow runs. */
  token: string
  /** `main`'s first-parent commits, newest first. */
  commits: string[]
  /** The commit that moved the browser parts to GitHub; older ones ran them on Woodpecker. */
  movedAt?: string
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
 * succeeded in Woodpecker, and so did the scheduled browser run that owns it on GitHub
 * (`main-browser-runs.ts`): a later `hourly` or browser run of the same commit skips the suite and
 * is green regardless. A commit from before `movedAt` needs Woodpecker alone. Without `rollback`
 * the result is never older than the live commit.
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
  const browser = results(await fetchScheduledRuns(fetch, deps.token))
  const movedAt = deps.movedAt ? commits.indexOf(deps.movedAt) : -1
  const passed = (candidate: string) =>
    verdicts.get(candidate) === "success" &&
    (browser.get(candidate)?.conclusion === "success" ||
      (movedAt >= 0 && commits.indexOf(candidate) > movedAt))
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
  const git = async (...args: string[]) => {
    const result = await new Deno.Command("git", { args, stderr: "inherit" }).output()
    if (!result.success) throw new Error(`git ${args[0]} exited ${result.code}`)
    return new TextDecoder().decode(result.stdout).trim().split("\n")
  }
  // The commit that added the reader of the scheduled runs is the one that moved the parts.
  const added = await git(
    "log",
    "--first-parent",
    "--diff-filter=A",
    "--format=%H",
    "--",
    "infra/scripts/main-browser-runs.ts",
  )
  const chosen = await pagesSource(
    {
      commit: Deno.env.get("COMMIT") || undefined,
      rollback: Deno.env.get("ROLLBACK") === "true",
    },
    {
      fetch,
      token,
      commits: await git("rev-list", "--first-parent", "HEAD"),
      movedAt: added.at(-1) || undefined,
      log: console.log,
    },
  )
  if (chosen) {
    console.log(`Deploying ${chosen}`)
    await Deno.writeTextFile(output, `commit=${chosen}\n`, { append: true })
  }
}
