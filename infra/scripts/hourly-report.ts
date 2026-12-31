import { type } from "arktype"
import { DEFAULT_REQUEST_TIMEOUT_MS } from "./nightly-check.ts"

const ci = "https://ci.antonshubin.com"
const github = "https://api.github.com/repos/spy4x/preact-components/issues"
const bot = "github-actions[bot]"
const marker = "<!-- hourly-report -->"
const history = type({
  number: "number.integer > 0",
  commit: /^[0-9a-f]{40}$/,
  branch: "string",
  event: "string",
  cron: "string",
  status: "string > 0",
}).array()
const message = type({ user: { login: "string" }, body: "string | null" })
const issue = message.and({
  number: "number.integer > 0",
  state: "'open' | 'closed'",
  "pull_request?": "object",
})

/** Every page of `main`'s cron runs; an HTTP error or a malformed row throws. */
export async function cronHistory(fetchImpl: typeof fetch) {
  const all: typeof history.infer = []
  const endpoint = `${ci}/api/repos/9/pipelines?event=cron&branch=main&perPage=50`
  for (let page = 1;; page++) {
    const response = await fetchImpl(`${endpoint}&page=${page}`, {
      signal: AbortSignal.timeout(DEFAULT_REQUEST_TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(`Woodpecker history returned HTTP ${response.status}`)
    const runs = history.assert(await response.json())
    all.push(...runs)
    if (runs.length < 50) return all
  }
}

/** Each serialized poll reconciles all failed runs against bot posts, including closed issues. */
export async function reportHourly(token: string, fetchImpl: typeof fetch = fetch) {
  const failures = new Map<number, string>()
  for (const run of await cronHistory(fetchImpl)) {
    if (
      run.event === "cron" && run.branch === "main" && run.cron === "hourly" &&
      (run.status === "failure" || run.status === "error")
    ) failures.set(run.number, run.commit)
  }
  if (!failures.size) return

  async function request(path: string, data?: object) {
    const response = await fetchImpl(github + path, {
      signal: AbortSignal.timeout(DEFAULT_REQUEST_TIMEOUT_MS),
      redirect: "error",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      method: data ? "POST" : "GET",
      body: data && JSON.stringify(data),
    })
    if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`)
    return response.json()
  }

  function acknowledge(body: string) {
    for (const match of body.matchAll(/<!-- hourly-run:(\d+) -->/g)) {
      failures.delete(Number(match[1]))
    }
  }

  let open: number | undefined
  for (let page = 1;; page++) {
    const reports = issue.array().assert(
      await request(`?creator=${encodeURIComponent(bot)}&state=all&per_page=100&page=${page}`),
    )
    for (const report of reports) {
      if (report.pull_request || report.user.login !== bot || !report.body?.includes(marker)) {
        continue
      }
      if (report.state === "open") open = report.number
      acknowledge(report.body)
      for (let i = 1;; i++) {
        const comments = message.array().assert(
          await request(`/${report.number}/comments?per_page=100&page=${i}`),
        )
        for (const comment of comments) {
          if (comment.user.login === bot && comment.body) acknowledge(comment.body)
        }
        if (comments.length < 100) break
      }
    }
    if (reports.length < 100) break
  }
  if (!failures.size) return

  // Bound each post below GitHub's body limit. Later polls drain any remaining backlog.
  const lines = Array.from(failures).slice(0, 200).map(([number, sha]) =>
    `- [Run ${number}](${ci}/repos/9/pipeline/${number}) failed on ${sha}. <!-- hourly-run:${number} -->`
  )
  const agent = "<!-- agent -->"
  if (open) {
    await request(`/${open}/comments`, { body: [agent, ...lines].join("\n") })
  } else {
    await request("", {
      title: "Hourly checks failed on main",
      labels: ["p1-critical"],
      body: [
        agent,
        '<!-- issue-origin {"v":1,"provider":"unknown","model":"unknown","effort":"unknown","actor":"background","trigger":"other","why":"Hourly Woodpecker checks failed on main."} -->',
        marker,
        "Inspect the failed checks and close this issue after verifying the fix.",
        "",
        ...lines,
      ].join("\n"),
    })
  }
}

if (import.meta.main) {
  const token = Deno.env.get("GITHUB_TOKEN")
  if (!token) throw new Error("Missing GITHUB_TOKEN")
  await reportHourly(token)
}
