import { expect } from "@std/expect"
import { parse } from "@std/yaml"
import { pagesSource } from "./pages-source.ts"

const newest = "3".repeat(40)
const middle = "2".repeat(40)
const oldest = "1".repeat(40)
const commits = [newest, middle, oldest]

const run = (number: number, commit: string, rest: Record<string, unknown> = {}) => ({
  number,
  commit,
  event: "cron",
  branch: "main",
  cron: "nightly",
  status: "success",
  ...rest,
})
const hourly = (number: number, commit: string, status: string) =>
  run(number, commit, { cron: "hourly", status })
/** A run of `browser.yml` for a push to `main` on GitHub. */
const browserRun = (
  run_number: number,
  head_sha: string,
  conclusion: string | null = "success",
) => ({
  run_number,
  head_sha,
  head_branch: "main",
  event: "push",
  status: conclusion ? "completed" : "in_progress",
  conclusion,
  created_at: "2027-01-01T00:00:00Z",
  path: ".github/workflows/browser.yml",
  html_url: "https://github.example.test/run",
})

const site = "https://ui.antonshubin.com/"
const at = (commit: string) => `${site}?commit=${commit}`
const status = (state: string, environment_url = "") => ({ state, environment_url })
const succeeded = (url: string) => [status("success", url), status("in_progress")]

interface Deployment {
  id: number
  statuses: unknown[]
}

interface World {
  inputs?: { commit?: string; rollback?: boolean }
  rows?: unknown[]
  /** The commit of the one successful deployment, or `null` for no deployments. */
  live?: string | null
  /** Deployment records in the order GitHub returns them, instead of `live`. */
  deployments?: Deployment[]
  history?: () => Promise<Response>
  /** GitHub's browser runs of `main`; every commit passed one unless set. */
  browser?: unknown[]
  /** The commit that moved the browser parts from Woodpecker to GitHub. */
  movedAt?: string
  /** Replaces the answer of one of GitHub's two endpoints. */
  github?: { list?: () => Promise<Response>; statuses?: () => Promise<Response> }
}

/** Run the picker against a fake Woodpecker and fake GitHub deployment records. */
async function pick(
  {
    inputs = {},
    rows = [],
    live = oldest,
    deployments,
    history,
    github,
    browser = commits.map((commit, i) => browserRun(i + 1, commit)),
    movedAt,
  }: World,
) {
  const records = deployments ?? (live ? [{ id: 1, statuses: succeeded(at(live)) }] : [])
  const logs: string[] = []
  const urls: URL[] = []
  const chosen = await pagesSource(inputs, {
    commits,
    token: "test-token",
    movedAt,
    log: (line) => logs.push(line),
    fetch: (input, init) => {
      const url = new URL(String(input))
      urls.push(url)
      const authorization = new Headers(init?.headers).get("authorization")
      if (url.origin === "https://api.github.com") {
        expect(authorization).toBe("Bearer test-token")
        expect(init?.redirect).toBe("error")
        expect(init?.signal).toBeInstanceOf(AbortSignal)
        if (url.pathname.endsWith("/actions/workflows/browser.yml/runs")) {
          return Promise.resolve(
            Response.json({ total_count: browser.length, workflow_runs: browser }),
          )
        }
        const base = "/repos/spy4x/preact-components/deployments"
        if (url.pathname === base) {
          expect(url.search).toBe("?environment=github-pages&per_page=100")
          if (github?.list) return github.list()
          return Promise.resolve(Response.json(records.map(({ id }) => ({ id }))))
        }
        const record = records.find(({ id }) => url.pathname === `${base}/${id}/statuses`)
        expect(url.search).toBe("?per_page=100")
        if (github?.statuses) return github.statuses()
        return Promise.resolve(Response.json(record!.statuses))
      }
      expect(url.origin).toBe("https://ci.antonshubin.com")
      expect(authorization).toBeNull()
      if (history) return history()
      const page = Number(url.searchParams.get("page"))
      return Promise.resolve(Response.json(rows.slice((page - 1) * 50, page * 50)))
    },
  })
  return { chosen, logs: logs.join("\n"), urls }
}

Deno.test("daily deploys the newest passed commit that is newer than the live one", async () => {
  const { chosen } = await pick({ rows: [run(2, newest), run(1, middle)] })
  expect(chosen).toBe(newest)
})

Deno.test("daily does nothing when the live commit is the newest passed one", async () => {
  const { chosen, logs } = await pick({ rows: [run(1, middle)], live: middle })
  expect(chosen).toBeNull()
  expect(logs).toContain(middle)
})

Deno.test("daily never goes back when the live commit failed a later run", async () => {
  const rows = [run(1, oldest), run(2, middle), run(3, middle, { status: "failure" })]
  expect((await pick({ rows, live: middle })).chosen).toBeNull()
})

Deno.test("daily does nothing when no commit has passed", async () => {
  const { chosen, logs } = await pick({ rows: [run(1, newest, { status: "failure" })] })
  expect(chosen).toBeNull()
  expect(logs).toContain("No commit")
})

const unproven: [string, unknown[]][] = [
  ["failed", [run(5, newest, { status: "failure" })]],
  ["pending", [run(5, newest, { status: "pending" })]],
  ["missing", []],
  ["green only as a duplicate hourly", [
    hourly(5, newest, "failure"),
    hourly(6, newest, "success"),
  ]],
  ["green only in nightly-check", [run(5, newest, { cron: "nightly-check" })]],
  ["green only on another branch", [run(5, newest, { branch: "dev" })]],
  ["green only outside cron", [run(5, newest, { event: "push" })]],
]
for (const [name, rows] of unproven) {
  Deno.test(`daily skips a newer commit that is ${name}`, async () => {
    expect((await pick({ rows: [...rows, run(1, middle)] })).chosen).toBe(middle)
  })

  Deno.test(`an explicit commit that is ${name} is refused, even with rollback`, async () => {
    for (const rollback of [false, true]) {
      await expect(pick({ inputs: { commit: newest, rollback }, rows }))
        .rejects.toThrow("has not passed")
    }
  })
}

Deno.test("the newest of the nightly and first hourly runs decides", async () => {
  const failedLater = [hourly(1, newest, "success"), run(2, newest, { status: "failure" })]
  const passedLater = [run(3, newest), hourly(2, newest, "failure")]
  await expect(pick({ inputs: { commit: newest }, rows: failedLater }))
    .rejects.toThrow("has not passed")
  expect((await pick({ inputs: { commit: newest }, rows: passedLater })).chosen).toBe(newest)
})

Deno.test("the first hourly run decides even from a later history page", async () => {
  const filler = Array.from({ length: 49 }, (_, i) => run(100 + i, oldest))
  const rows = [hourly(9, newest, "success"), ...filler, hourly(8, newest, "failure")]
  await expect(pick({ inputs: { commit: newest }, rows })).rejects.toThrow("has not passed")
})

Deno.test("an unknown live commit stops the daily run and says how to recover", async () => {
  for (const inputs of [{}, { commit: newest }]) {
    await expect(pick({ inputs, rows: [run(1, newest)], live: null }))
      .rejects.toThrow("an explicit commit and rollback=true")
  }
})

Deno.test("a live commit that is not on main stops the deploy unless rolling back", async () => {
  const live = "f".repeat(40)
  for (const inputs of [{}, { commit: newest }]) {
    await expect(pick({ inputs, rows: [run(1, newest)], live })).rejects.toThrow("not on main")
  }
  const inputs = { commit: newest, rollback: true }
  expect((await pick({ inputs, rows: [run(1, newest)], live })).chosen).toBe(newest)
})

/** Deploy `newest` as the daily run would, against these deployment records. */
const daily = (deployments: Deployment[]) => pick({ deployments, rows: [run(1, newest)] })
/** An older successful deployment of `oldest`, so `newest` is deployable past anything skipped. */
const older = { id: 1, statuses: succeeded(at(oldest)) }
/** The same for `newest`, so that skipping to it would deploy nothing. */
const current = { id: 1, statuses: succeeded(at(newest)) }

Deno.test("a deployment in progress is skipped for the successful one before it", async () => {
  const running = { id: 2, statuses: [status("in_progress"), status("queued")] }
  expect((await daily([running, current])).chosen).toBeNull()
})

Deno.test("a deployment that never succeeded is skipped", async () => {
  const failed = { id: 2, statuses: [status("failure", at(oldest)), status("in_progress")] }
  expect((await daily([failed, current])).chosen).toBeNull()
})

Deno.test("a successful run that deployed nothing is skipped", async () => {
  const idle = { id: 2, statuses: succeeded("") }
  expect((await daily([idle, current])).chosen).toBeNull()
})

Deno.test("a newest success at the plain site URL leaves the live commit unknown", async () => {
  const plain = { id: 2, statuses: succeeded(site) }
  await expect(daily([plain, older])).rejects.toThrow("Unknown live commit")
})

Deno.test("a success counts behind a newer inactive status", async () => {
  const replaced = { id: 2, statuses: [status("inactive"), ...succeeded(at(newest))] }
  expect((await daily([replaced, older])).chosen).toBeNull()
})

Deno.test("the highest deployment id wins whatever order GitHub returns", async () => {
  const highest = { id: 10, statuses: succeeded(at(newest)) }
  const lower = { id: 9, statuses: succeeded(at(oldest)) }
  expect((await daily([older, highest, lower])).chosen).toBeNull()
})

Deno.test("no deployments leaves the live commit unknown", async () => {
  await expect(daily([])).rejects.toThrow("Unknown live commit")
})

Deno.test("a commit parameter that is not a full SHA leaves the live commit unknown", async () => {
  for (const url of [at("main"), at(""), at(`${newest}0`), "not a URL"]) {
    await expect(daily([{ id: 2, statuses: succeeded(url) }, older]))
      .rejects.toThrow("Unknown live commit")
  }
})

Deno.test("a GitHub error or malformed row stops the deploy", async () => {
  const broken: [() => Promise<Response>, string][] = [
    [() => Promise.resolve(new Response(null, { status: 403 })), "HTTP 403"],
    [() => Promise.resolve(new Response(null, { status: 500 })), "HTTP 500"],
    [() => Promise.reject(new Error("connection lost")), "connection lost"],
    [() => Promise.resolve(new Response("<html>")), "JSON"],
    [() => Promise.resolve(Response.json([{ id: "1", state: 1 }])), "must be"],
  ]
  for (const [answer, message] of broken) {
    for (const github of [{ list: answer }, { statuses: answer }]) {
      await expect(pick({ rows: [run(1, newest)], github })).rejects.toThrow(message)
    }
  }
})

Deno.test("rollback does not read the deployments", async () => {
  const inputs = { commit: oldest, rollback: true }
  const { chosen, urls } = await pick({ inputs, rows: [run(1, oldest)] })
  expect(chosen).toBe(oldest)
  expect(urls.filter((url) => url.pathname.includes("/deployments"))).toEqual([])
})

Deno.test("an explicit passed commit deploys when newer than or equal to the live one", async () => {
  for (const live of [oldest, middle]) {
    const inputs = { commit: middle }
    expect((await pick({ inputs, rows: [run(1, middle)], live })).chosen).toBe(middle)
  }
})

Deno.test("an explicit commit older than the live one needs rollback", async () => {
  const world = { rows: [run(1, oldest)], live: newest }
  await expect(pick({ ...world, inputs: { commit: oldest } })).rejects.toThrow("older than")
  const inputs = { commit: oldest, rollback: true }
  expect((await pick({ ...world, inputs })).chosen).toBe(oldest)
})

Deno.test("an explicit commit must be a full lowercase SHA", async () => {
  for (const commit of ["main", newest.slice(0, 12), "A".repeat(40), `${newest}\n`]) {
    await expect(pick({ inputs: { commit }, rows: [run(1, newest)] }))
      .rejects.toThrow("40 lowercase hex")
  }
})

Deno.test("an explicit commit must be on main", async () => {
  const commit = "f".repeat(40)
  const inputs = { commit, rollback: true }
  await expect(pick({ inputs, rows: [run(1, commit)] })).rejects.toThrow("not on main")
})

Deno.test("rollback without a commit is refused", async () => {
  await expect(pick({ inputs: { rollback: true }, rows: [run(1, newest)] }))
    .rejects.toThrow("needs a commit")
})

Deno.test("a Woodpecker error or malformed row stops the deploy", async () => {
  const broken: [() => Promise<Response>, string][] = [
    [() => Promise.resolve(new Response(null, { status: 502 })), "HTTP 502"],
    [() => Promise.reject(new Error("connection lost")), "connection lost"],
    [() => Promise.resolve(Response.json([run(1, newest), run(2, "bad")])), "commit"],
  ]
  for (const [history, message] of broken) {
    for (const inputs of [{}, { commit: newest, rollback: true }]) {
      await expect(pick({ inputs, history })).rejects.toThrow(message)
    }
  }
})

Deno.test("a commit whose browser run is red, cancelled, unfinished or missing is not deployed", async () => {
  const runs = ["failure", "cancelled", null].map((end) => [browserRun(1, newest, end)])
  for (const browser of [...runs, []]) {
    const rows = [run(1, newest)]
    expect((await pick({ rows, browser })).chosen).toBeNull()
    await expect(pick({ rows, browser, inputs: { commit: newest } }))
      .rejects.toThrow("has not passed a full run")
  }
})

Deno.test("the newer of two browser runs of one commit decides", async () => {
  const browser = [browserRun(2, newest, "failure"), browserRun(1, newest)]
  expect((await pick({ rows: [run(1, newest)], browser })).chosen).toBeNull()
})

Deno.test("a commit from before the move is judged by Woodpecker alone", async () => {
  const rows = [run(1, middle)]
  const inputs = { commit: middle, rollback: true }
  expect((await pick({ rows, inputs, browser: [], movedAt: newest })).chosen).toBe(middle)
  await expect(pick({ rows, inputs, browser: [], movedAt: middle })).rejects.toThrow(
    "has not passed",
  )
})

interface Step {
  id?: string
  uses?: string
  run?: string
  if?: string
  env?: Record<string, string>
  with?: Record<string, unknown>
}

const workflow = parse(await Deno.readTextFile(".github/workflows/pages.yml")) as {
  on: Record<string, unknown>
  jobs: {
    deploy: {
      if?: string
      concurrency: unknown
      permissions: Record<string, string>
      environment: { url: string }
      steps: Step[]
    }
  }
}
const { steps } = workflow.jobs.deploy
const sourceAt = steps.findIndex((step) => step.id === "source")
const chosen = "${{ steps.source.outputs.commit }}"

Deno.test("Pages deploys daily or by hand, one deploy at a time", () => {
  expect(Object.keys(workflow.on).sort()).toEqual(["schedule", "workflow_dispatch"])
  expect(workflow.on.schedule).toEqual([{ cron: "40 8 * * *" }])
  expect(workflow.on.workflow_dispatch).toMatchObject({
    inputs: {
      commit: { type: "string", required: false },
      rollback: { type: "boolean", required: false, default: false },
    },
  })
  expect(workflow.jobs.deploy.if).toBeUndefined()
  expect(workflow.jobs.deploy.concurrency).toEqual({
    group: "pages",
    "cancel-in-progress": false,
  })
})

Deno.test("the picker runs from main with the inputs passed only through env", () => {
  expect(steps[0].with).toEqual({ ref: "main", "fetch-depth": 0, "persist-credentials": false })
  expect(steps[sourceAt].run).toContain("infra/scripts/pages-source.ts")
  expect(steps[sourceAt].env).toEqual({
    COMMIT: "${{ inputs.commit }}",
    ROLLBACK: "${{ inputs.rollback }}",
    GITHUB_TOKEN: "${{ github.token }}",
  })
  for (const step of steps) expect(step.run ?? "").not.toContain("${{")
})

Deno.test("every step after the picker runs only when it chose a commit", () => {
  const after = steps.slice(sourceAt + 1)
  expect(after).not.toHaveLength(0)
  for (const step of after) expect(step.if).toBe("steps.source.outputs.commit != ''")
})

Deno.test("the chosen commit is built, then uploaded", () => {
  const after = steps.slice(sourceAt + 1)
  expect(after[0].uses).toMatch(/^actions\/checkout@/)
  expect(after[0].with).toEqual({ ref: chosen, "persist-credentials": false })
  const build = after.findIndex((step) => step.run === "deno task --cwd pages build")
  const upload = after.findIndex((step) => step.uses?.startsWith("actions/upload-pages-artifact@"))
  expect(build).toBeGreaterThan(0)
  expect(upload).toBeGreaterThan(build)
})

Deno.test("the deployment record carries the chosen commit, readable by the picker", () => {
  expect(workflow.jobs.deploy.environment.url).toBe(
    "${{ steps.source.outputs.commit && " +
      "format('https://ui.antonshubin.com/?commit={0}', steps.source.outputs.commit) || '' }}",
  )
  expect(workflow.jobs.deploy.permissions.deployments).toBe("read")
  expect(workflow.jobs.deploy.permissions.actions).toBe("read")
  expect(steps.filter((step) => step.env?.GITHUB_TOKEN)).toEqual([steps[sourceAt]])
})
