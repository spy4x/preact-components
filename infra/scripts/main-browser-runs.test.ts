import { expect } from "@std/expect"
import { fetchRunsPage, fetchScheduledRuns, results } from "./main-browser-runs.ts"

const sha = "a".repeat(40)
const other = "b".repeat(40)
const row = (run_number: number, conclusion: string | null = "success", rest = {}) => ({
  run_number,
  head_sha: sha,
  head_branch: "main",
  event: "schedule",
  status: conclusion ? "completed" : "in_progress",
  conclusion,
  created_at: "2027-01-01T00:00:00Z",
  path: ".github/workflows/browser.yml",
  html_url: `https://github.example.test/runs/${run_number}`,
  ...rest,
})
const list = (rows: unknown[], total = rows.length) =>
  Response.json({ total_count: total, workflow_runs: rows })

Deno.test("the first run of a commit owns its result, whatever a later run says", () => {
  expect(results([row(3), row(2, "failure")]).get(sha)?.run_number).toBe(2)
})

Deno.test("a cancelled or skipped run owns nothing", () => {
  const owners = results([row(1, "cancelled"), row(2, "skipped"), row(3, "failure")])
  expect(owners.get(sha)?.run_number).toBe(3)
})

Deno.test("only scheduled runs of browser.yml on main are read", async () => {
  const runs = await fetchScheduledRuns(() =>
    Promise.resolve(list([
      row(1, "success", { event: "push" }),
      row(2, "success", { head_branch: "v1.0.0" }),
      row(3, "success", { path: ".github/workflows/other.yml" }),
      row(4),
    ]))
  )
  expect(runs.map((run) => run.run_number)).toEqual([4])
})

Deno.test("every page is read, with the token when one is given", async () => {
  const urls: string[] = []
  const runs = await fetchScheduledRuns((input, init) => {
    urls.push(String(input))
    expect(init?.headers).toEqual({ Authorization: "Bearer t" })
    const page = Number(new URL(String(input)).searchParams.get("page"))
    return Promise.resolve(list(page === 1 ? Array(100).fill(row(2)) : [row(1)], 101))
  }, "t")
  expect(runs).toHaveLength(101)
  expect(urls[0]).toContain("event=schedule&branch=main&per_page=100")
  expect(urls).toHaveLength(2)
})

Deno.test("a list GitHub cuts short drops the oldest commit, whose first run may be missing", async () => {
  const runs = await fetchScheduledRuns((input) => {
    const page = Number(new URL(String(input)).searchParams.get("page"))
    const rows = Array(100).fill(row(2))
    if (page === 10) rows[99] = row(1, "success", { head_sha: other })
    return Promise.resolve(list(rows, 1001))
  })
  expect(runs.some((run) => run.head_sha === other)).toBe(false)
  expect(runs).toHaveLength(999)
})

Deno.test("an HTTP error or a malformed answer throws", async () => {
  await expect(fetchRunsPage(
    () => Promise.resolve(new Response(null, { status: 403 })),
    "",
  )).rejects.toThrow("GitHub returned HTTP 403")
  await expect(fetchRunsPage(() => Promise.resolve(Response.json({})), "")).rejects.toThrow(
    "workflow_runs",
  )
})
