import { type } from "arktype"
import { cronHistory } from "./hourly-report.ts"
import { DEFAULT_REQUEST_TIMEOUT_MS } from "./nightly-check.ts"

const liveMarker = "https://ui.antonshubin.com/deployed-commit.txt"
const sha = type(/^[0-9a-f]{40}$/)

interface Deps {
  fetch: typeof fetch
  /** `main`'s first-parent commits, newest first. */
  commits: string[]
  log: (line: string) => void
}

/** The commit the live site was built from, or `null` when the site has no marker. */
async function liveCommit(fetchImpl: typeof fetch): Promise<string | null> {
  const response = await fetchImpl(`${liveMarker}?at=${Date.now()}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(DEFAULT_REQUEST_TIMEOUT_MS),
  })
  const body = (await response.text()).trim()
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`Live marker returned HTTP ${response.status}`)
  if (!sha.allows(body)) throw new Error("Live marker is not a commit SHA")
  return body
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
  { fetch, commits, log }: Deps,
): Promise<string | null> {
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

  const live = await liveCommit(fetch)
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
    { fetch, commits: new TextDecoder().decode(git.stdout).trim().split("\n"), log: console.log },
  )
  if (chosen) {
    console.log(`Deploying ${chosen}`)
    await Deno.writeTextFile(output, `commit=${chosen}\n`, { append: true })
  }
}
