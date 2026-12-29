import { expect } from "@std/expect"
import { parse } from "@std/yaml"
import { reportHourly } from "./hourly-report.ts"

const commit = "a".repeat(40)
const failure = {
  number: 7,
  event: "cron",
  cron: "hourly",
  branch: "main",
  commit,
  status: "failure",
}
const next = { ...failure, number: 8, commit: "b".repeat(40), status: "error" }
const bot = { login: "github-actions[bot]" }

/** Emulate persistent GitHub state across serialized polls, including manual closure. */
function fixture() {
  const issues: {
    number: number
    state: string
    user: typeof bot
    body: string
    pull_request?: object
  }[] = []
  const comments: { body: string; user: typeof bot; issue: number }[] = []
  const writes: string[] = []
  const poll = (...runs: unknown[]) =>
    reportHourly("test", (input, init) => {
      const url = new URL(String(input))
      const page = Number(url.searchParams.get("page"))
      if (url.host === "ci.antonshubin.com") {
        expect(init?.headers).toBeUndefined()
        return Promise.resolve(Response.json(runs.slice((page - 1) * 50, page * 50)))
      }
      expect(url.origin).toBe("https://api.github.com")
      const path = url.pathname.replace("/repos/spy4x/preact-components/issues", "")
      const number = Number(path.split("/")[1])
      if (!init?.body) {
        if (!path) expect(url.searchParams.get("state")).toBe("all")
        const rows = path ? comments.filter((row) => row.issue === number) : issues
        expect(url.searchParams.get("per_page")).toBe("100")
        return Promise.resolve(Response.json(rows.slice((page - 1) * 100, page * 100)))
      }
      expect(init.method).toBe("POST")
      writes.push(path)
      const data = JSON.parse(String(init.body))
      if (!path) {
        expect(data.labels).toEqual(["p1-critical"])
        issues.push({ body: data.body, user: bot, state: "open", number: issues.length + 1 })
      } else {
        expect(path).toBe(`/${number}/comments`)
        comments.push({ body: data.body, user: bot, issue: number })
      }
      return Promise.resolve(Response.json({}))
    })
  return { issues, comments, writes, poll }
}

Deno.test("failure and error include the failed SHA and Woodpecker run despite a later success", async () => {
  const { poll, issues } = fixture()
  await poll({ ...failure, status: "success", number: 9 }, next, failure)
  expect(issues).toHaveLength(1)
  for (const run of [failure, next]) {
    expect(issues[0].body).toContain(run.commit)
    expect(issues[0].body).toContain(`https://ci.antonshubin.com/repos/9/pipeline/${run.number}`)
  }
})

Deno.test("overlapping failures finishing in reverse order share one report and preserve edits", async () => {
  const { poll, issues, comments } = fixture()
  await poll(next, { ...failure, status: "running" })
  issues[0].body += "Human notes"
  await poll(next, failure)
  expect(issues).toHaveLength(1)
  expect(issues[0].body).toContain("Human notes")
  expect(comments[0].body).toContain(failure.commit)
})

Deno.test("poll retries repeat neither an issue nor a comment", async () => {
  const { poll, writes } = fixture()
  await poll(failure)
  await poll(failure, next)
  await poll(failure, next)
  expect(writes).toEqual(["", "/1/comments"])
})

Deno.test("closed reports acknowledge their runs including comments", async () => {
  const { poll, issues, writes } = fixture()
  await poll(failure)
  await poll(next)
  issues[0].state = "closed"
  await poll(failure, next)
  expect(writes).toHaveLength(2)
})

Deno.test("a new failure after closure opens a fresh issue", async () => {
  const { poll, issues } = fixture()
  await poll(failure)
  issues[0].state = "closed"
  await poll(next, failure)
  expect(issues).toHaveLength(2)
  expect(issues[1].body).toContain(next.commit)
  expect(issues[1].body).not.toContain(failure.commit)
})

Deno.test("successful and unfinished, skipped or killed runs create nothing", async () => {
  const { poll, writes } = fixture()
  await poll(
    ...["success", "running", "pending", "skipped", "killed"].map((status) => ({
      ...failure,
      status,
    })),
  )
  expect(writes).toEqual([])
})

Deno.test("only hourly cron on main counts", async () => {
  const { poll, writes } = fixture()
  await poll({ ...failure, cron: "nightly" }, { ...failure, event: "push" }, {
    ...failure,
    branch: "dev",
  })
  expect(writes).toEqual([])
})

Deno.test("empty history creates nothing", async () => {
  const { poll, writes } = fixture()
  await poll()
  expect(writes).toEqual([])
})

Deno.test("a failure beyond the first Woodpecker page counts once", async () => {
  const { poll, issues } = fixture()
  await poll(...Array(50).fill({ ...next, status: "success" }), failure, failure)
  expect(issues).toHaveLength(1)
  expect(issues[0].body.split(failure.commit)).toHaveLength(2)
})

Deno.test("later GitHub issue and comment pages prevent duplicate posts", async () => {
  const { poll, issues, comments, writes } = fixture()
  await poll(failure)
  await poll(next)
  issues.unshift(...Array(100).fill({ ...issues[0], body: "unrelated" }))
  comments.unshift(...Array(100).fill({ ...comments[0], body: "unrelated" }))
  await poll(failure, next)
  expect(writes).toEqual(["", "/1/comments"])
})

Deno.test("posts at most 200 failures and drains the backlog next time", async () => {
  const { poll, issues, comments } = fixture()
  const runs = Array.from({ length: 201 }, (_, i) => ({ ...failure, number: i + 1 }))
  await poll(...runs)
  expect(issues[0].body.match(/hourly-run:/g)).toHaveLength(200)
  await poll(...runs)
  expect(comments[0].body.match(/hourly-run:/g)).toHaveLength(1)
  expect(comments[0].body).toContain("hourly-run:201")
})

Deno.test("a copied marker and a bot pull request cannot divert the report", async () => {
  const { poll, issues, writes } = fixture()
  await poll(failure)
  issues.push({ ...issues[0], pull_request: {}, number: 2 })
  issues[0].user = { login: "other" }
  await poll(failure)
  expect(writes).toEqual(["", ""])
})

Deno.test("malformed history or a failed GitHub read aborts before writing", async () => {
  for (const rows of [[failure, { ...next, commit: "invalid" }], [failure]]) {
    let writes = 0
    await expect(reportHourly("test", (url, init) => {
      if (init?.body) writes++
      return Promise.resolve(
        String(url).includes("api.github.com")
          ? new Response(null, { status: 503 })
          : Response.json(rows),
      )
    })).rejects.toThrow(rows.length === 1 ? "GitHub returned HTTP 503" : "commit")
    expect(writes).toBe(0)
  }
})

Deno.test("ambiguous creation failure never retries the POST", async () => {
  let writes = 0
  await expect(reportHourly("test", (url, init) => {
    if (init?.body) {
      writes++
      return Promise.reject(new Error("connection lost"))
    }
    return Promise.resolve(Response.json(String(url).includes("api.github.com") ? [] : [failure]))
  })).rejects.toThrow("connection lost")
  expect(writes).toBe(1)
})

Deno.test("the hourly reporter runs only on a serialized schedule with minimal permissions", () => {
  const workflow = parse(Deno.readTextFileSync(".github/workflows/hourly-report.yml")) as Record<
    string,
    unknown
  >
  expect(workflow.on).toEqual({ schedule: [{ cron: "23 * * * *" }] })
  expect(workflow.concurrency).toEqual({ group: "hourly-report", "cancel-in-progress": false })
  expect(workflow.permissions).toEqual({ contents: "read", issues: "write" })
})
