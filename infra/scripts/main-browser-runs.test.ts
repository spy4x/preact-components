import { expect } from "@std/expect"
import { fetchMainTip, fetchPushRuns, fetchRunsPage, finished } from "./main-browser-runs.ts"

const row = (run_number: number, conclusion: string | null = "success", rest = {}) => ({
  run_number,
  head_sha: "a".repeat(40),
  head_branch: "main",
  event: "push",
  status: conclusion ? "completed" : "in_progress",
  conclusion,
  created_at: "2027-01-01T00:00:00Z",
  path: ".github/workflows/browser.yml",
  html_url: `https://github.example.test/runs/${run_number}`,
  ...rest,
})
const list = (rows: unknown[]) => Response.json({ workflow_runs: rows })

Deno.test("only a run that passed or failed is finished", () => {
  expect([row(1), row(2, "failure"), row(3, "timed_out")].map(finished)).toEqual([true, true, true])
  // A waiting run a newer push replaced ends as `cancelled`.
  expect([row(4, "cancelled"), row(5, "skipped"), row(6, null)].map(finished))
    .toEqual([false, false, false])
})

Deno.test("only push runs of browser.yml on main are read", async () => {
  const runs = await fetchPushRuns(() =>
    Promise.resolve(list([
      row(5),
      row(4, "success", { event: "pull_request" }),
      row(3, "success", { head_branch: "v1.0.0" }),
      row(2, "success", { path: ".github/workflows/other.yml" }),
      row(1),
    ]))
  )
  // Oldest first, so a map by commit keeps the newer run.
  expect(runs.map((run) => run.run_number)).toEqual([1, 5])
})

Deno.test("every page is read, up to GitHub's 1,000 runs, with the token when given", async () => {
  const urls: string[] = []
  const runs = await fetchPushRuns((input, init) => {
    urls.push(String(input))
    expect(init?.headers).toEqual({ Authorization: "Bearer t" })
    const page = Number(new URL(String(input)).searchParams.get("page"))
    return Promise.resolve(list(page === 1 ? Array(100).fill(row(2)) : [row(1)]))
  }, "t")
  expect(runs).toHaveLength(101)
  expect(urls[0]).toContain("event=push&branch=main&per_page=100")
  expect(urls).toHaveLength(2)
  let pages = 0
  await fetchPushRuns(() => {
    pages++
    return Promise.resolve(list(Array(100).fill(row(1))))
  })
  expect(pages).toBe(10)
})

Deno.test("main's tip is read with the time it was committed", async () => {
  const tip = await fetchMainTip((input) => {
    expect(String(input)).toBe("https://api.github.com/repos/spy4x/preact-components/commits/main")
    return Promise.resolve(Response.json({
      sha: "b".repeat(40),
      commit: { committer: { date: "2027-01-01T00:00:00Z" } },
    }))
  })
  expect(tip).toEqual({ sha: "b".repeat(40), committedAt: "2027-01-01T00:00:00Z" })
})

Deno.test("an HTTP error or a malformed answer throws", async () => {
  const refused = () => Promise.resolve(new Response(null, { status: 403 }))
  const empty = () => Promise.resolve(Response.json({}))
  await expect(fetchRunsPage(refused, 1)).rejects.toThrow("GitHub returned HTTP 403")
  await expect(fetchRunsPage(empty, 1)).rejects.toThrow("workflow_runs")
  await expect(fetchMainTip(refused)).rejects.toThrow("GitHub returned HTTP 403")
  await expect(fetchMainTip(empty)).rejects.toThrow("sha")
})
