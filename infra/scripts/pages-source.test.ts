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

interface World {
  inputs?: { commit?: string; rollback?: boolean }
  rows?: unknown[]
  /** The live marker's body, a whole response, or `null` for a 404. */
  live?: string | Response | null
  history?: () => Promise<Response>
}

/** Run the picker against a fake Woodpecker and a fake live site. */
async function pick({ inputs = {}, rows = [], live = oldest, history }: World) {
  const logs: string[] = []
  const urls: URL[] = []
  const chosen = await pagesSource(inputs, {
    commits,
    log: (line) => logs.push(line),
    fetch: (input, init) => {
      const url = new URL(String(input))
      urls.push(url)
      if (url.host === "ui.antonshubin.com") {
        expect(url.pathname).toBe("/deployed-commit.txt")
        expect(url.search).not.toBe("")
        expect(init?.cache).toBe("no-store")
        if (live instanceof Response) return Promise.resolve(live)
        return Promise.resolve(new Response(live, { status: live === null ? 404 : 200 }))
      }
      expect(url.origin).toBe("https://ci.antonshubin.com")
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
  const { chosen, logs } = await pick({ rows: [run(1, middle)], live: `${middle}\n` })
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

Deno.test("an unreadable live marker stops the deploy", async () => {
  const bad = [
    new Response(null, { status: 503 }),
    new Response("<html>"),
    new Response(`${newest} ${middle}`),
  ]
  for (const live of bad) {
    await expect(pick({ rows: [run(1, newest)], live })).rejects.toThrow("Live marker")
  }
})

Deno.test("rollback does not read the live marker", async () => {
  const inputs = { commit: oldest, rollback: true }
  const { chosen, urls } = await pick({ inputs, rows: [run(1, oldest)] })
  expect(chosen).toBe(oldest)
  expect(urls.filter((url) => url.host === "ui.antonshubin.com")).toEqual([])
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
  jobs: { deploy: { if?: string; concurrency: unknown; steps: Step[] } }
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
  })
  for (const step of steps) expect(step.run ?? "").not.toContain("${{")
})

Deno.test("every step after the picker runs only when it chose a commit", () => {
  const after = steps.slice(sourceAt + 1)
  expect(after).not.toHaveLength(0)
  for (const step of after) expect(step.if).toBe("steps.source.outputs.commit != ''")
})

Deno.test("the chosen commit is built, then marked, then uploaded", () => {
  const after = steps.slice(sourceAt + 1)
  expect(after[0].uses).toMatch(/^actions\/checkout@/)
  expect(after[0].with).toEqual({ ref: chosen, "persist-credentials": false })
  const build = after.findIndex((step) => step.run === "deno task --cwd pages build")
  const marker = after.findIndex((step) => step.run?.includes("pages/dist/deployed-commit.txt"))
  const upload = after.findIndex((step) => step.uses?.startsWith("actions/upload-pages-artifact@"))
  expect(build).toBeGreaterThan(0)
  expect(marker).toBeGreaterThan(build)
  expect(upload).toBeGreaterThan(marker)
  expect(after[marker].env).toEqual({ SHA: chosen })
})
