import { expect } from "@std/expect"
import { parse } from "@std/yaml"
import { shardGaps } from "../../pages/e2e/shard.ts"
import type { Repository } from "./affected-specs.ts"
import { changedFiles, PARTS, plan, type PlanOptions } from "./browser-plan.ts"

interface Step {
  uses?: string
  run?: string
  env?: Record<string, string>
  with?: Record<string, unknown>
}

interface Job {
  needs?: string | string[]
  if?: string
  permissions?: unknown
  "timeout-minutes": number
  container?: { image: string }
  strategy?: { "fail-fast": boolean; matrix: Record<string, unknown> }
  steps: Step[]
}

const read = (path: string) => Deno.readTextFile(new URL(`../../${path}`, import.meta.url))
const text = await read(".github/workflows/browser.yml")
const workflow = parse(text) as {
  on: unknown
  permissions: unknown
  concurrency: unknown
  jobs: Record<string, Job>
}
const pages = parse(await read(".github/workflows/pages.yml")) as { jobs: { deploy: Job } }
const woodpecker = parse(await read(".woodpecker/woodpecker.yml")) as {
  steps: Record<string, { image: string; commands: string[] }>
}

const fixtureSources = new Map([
  ["ui/+index.ts", `export { Button } from "./button.tsx"\nexport { Tag } from "./tag.tsx"\n`],
  ["ui/button.tsx", `export function Button() {}\n`],
  ["ui/menu.tsx", `import { Button } from "./button.tsx"\nexport function Menu() {}\n`],
  ["ui/tag.tsx", `export function Tag() {}\n`],
  ["ui/unproven.tsx", `export function Unproven() {}\n`],
  ["ui/i18n/ar.ts", `export const catalog = {}\n`],
  ["theme/preset.ts", `export const preset = {}\n`],
  ["pages/e2e/map.spec.ts", ""],
  ["pages/e2e/theme.spec.ts", ""],
  ["pages/e2e/ui-guide.spec.ts", ""],
  ["pages/e2e/ui.spec.ts", ""],
  ["pages/e2e/ui/button.spec.ts", ""],
  ["pages/e2e/ui/menu.spec.ts", ""],
  ["pages/e2e/ui/tag.spec.ts", ""],
  ...Array.from(
    { length: 14 },
    (_, i): [string, string] => [`pages/e2e/ui/extra-${i}.spec.ts`, ""],
  ),
])
const fixturePackages = new Map([["@spy4x/preact-ui", "ui/+index.ts"]])
const fixtureRepo: Repository = { sources: fixtureSources, packages: fixturePackages }

const config = (version: string, rest = "") =>
  `{\n  "name": "@spy4x/preact-ui",\n  "version": "${version}"${rest}\n}\n`
const baseOptions: PlanOptions = {
  readRepository: () => Promise.resolve(fixtureRepo),
  ours: () => Promise.resolve(config("2.0.0")),
  main: () => Promise.resolve(config("1.9.0")),
}

const runPlan = (files?: string[], options: PlanOptions = baseOptions) => plan(files, options)
const names = async (files?: string[], options: PlanOptions = baseOptions) =>
  (await runPlan(files, options)).parts.map((part) => part.name)
const all = PARTS.map((part) => part.name)

Deno.test("harmless files alone run no browser part", async () => {
  expect(
    await names([
      "README.md",
      "ui/docs/a.md",
      "server/mod.ts",
      "llms/ui.txt",
      "ui/button.test.tsx",
      "ui/gone.test.ts",
    ]),
  ).toEqual([])
})

Deno.test("version-only package configs and docs run no browser part", async () => {
  const result = await runPlan(["ui/deno.json", "crud/deno.json", "docs/usage.md"])
  expect(result.parts).toEqual([])
  expect(result.files).toEqual([])
})

Deno.test("a package config change beyond version, or an unreadable one, runs every part", async () => {
  expect(
    await names(["ui/deno.json"], {
      ...baseOptions,
      ours: () => Promise.resolve(config("2.0.0", `,\n  "exports": "./+index.ts"`)),
    }),
  ).toEqual(all)
  expect(
    await names(["ui/deno.json"], {
      ...baseOptions,
      main: () => Promise.reject(new Error("missing in base")),
    }),
  ).toEqual(all)
  expect(await names(["ui/deno.json", "deno.jsonc"])).toEqual(all)
})

Deno.test("shared, unknown, deleted, and uncovered files run every part", async () => {
  for (
    const file of [
      "server/sub/a.ts",
      "theme/preset.ts",
      "ui/i18n/ar.ts",
      "ui/+index.ts",
      "ui/gone.tsx",
      "ui/unproven.tsx",
      "pages/e2e/ui.spec.ts",
      "pages/e2e/gone.spec.ts",
      "pages/e2e/runner.ts",
      "deno.lock",
    ]
  ) {
    const result = await runPlan(["README.md", file])
    expect(result.parts.map((part) => part.name), file).toEqual(all)
    expect(result.files, file).toEqual([])
  }
})

Deno.test("an unknown or empty list of changed files runs every part", async () => {
  expect(await names(undefined)).toEqual(all)
  expect(await names([])).toEqual(all)
})

Deno.test("spec edits skip DevTools, include ui specs, strip harmless files, and scale shards", async () => {
  const files = ["pages/e2e/map.spec.ts", "pages/e2e/ui/menu.spec.ts"]
  const result = await runPlan([...files, "README.md"])
  expect(result.files).toEqual(files)
  expect(result.parts).toEqual([{ name: "verify-e2e-1", args: "--only=e2e --e2e-shard=1/1" }])

  // 10 of 20 discovered spec files -> ceil((10 / 20) * 8) = 4 shards.
  const many = Array.from({ length: 10 }, (_, i) => `pages/e2e/ui/extra-${i}.spec.ts`)
  const scaled = await runPlan(many)
  expect(scaled.parts.map((part) => part.name)).toEqual([
    "verify-e2e-1",
    "verify-e2e-2",
    "verify-e2e-3",
    "verify-e2e-4",
  ])
  expect(scaled.parts.at(-1)?.args).toBe("--only=e2e --e2e-shard=4/4")
})

Deno.test("a component edit keeps DevTools, scales e2e shards, and passes non-harmless files", async () => {
  // `ui/tag.tsx` reaches `ui-guide.spec.ts` and `tag.spec.ts` (2 + 1 smoke = 3 of 20 -> 2 shards,
  // whereas 2 alone would be 1 shard).
  const result = await runPlan(["ui/tag.tsx", "ui/tag.test.tsx", "README.md"])
  expect(result.files).toEqual(["ui/tag.tsx"])
  expect(result.parts).toEqual([
    { name: "verify-ui", args: "--only=ui", devtools: true },
    { name: "verify-e2e-1", args: "--only=e2e --e2e-shard=1/2" },
    { name: "verify-e2e-2", args: "--only=e2e --e2e-shard=2/2" },
    { name: "verify-rest", args: "--except=ui,e2e", devtools: true },
  ])
})

Deno.test("reads git's NUL separated list, and knows nothing when git fails", async () => {
  const stdout = new TextEncoder().encode("a.ts\0dir/é b.md\0")
  expect(await changedFiles(() => Promise.resolve({ success: true, stdout })))
    .toEqual(["a.ts", "dir/é b.md"])
  expect(await changedFiles(() => Promise.resolve({ success: false, stdout }))).toBeUndefined()
  expect(await changedFiles(() => Promise.reject(new Error("no git")))).toBeUndefined()
})

Deno.test("GitHub runs the same ten parts and commands as the nightly, each shard once", () => {
  const nightly = Object.entries(woodpecker.steps)
    .filter(([name]) => name.startsWith("verify-"))
    .map(([name, step]) => [name, step.commands.at(-1)])
  expect(
    PARTS.map((part) => [part.name, `deno task --cwd pages verify ${part.args}`]).sort(),
    "Keep PARTS in infra/scripts/browser-plan.ts equal to woodpecker.yml's verify steps",
  ).toEqual(nightly.sort())
  const shards = PARTS.flatMap((part) => {
    const found = /--e2e-shard=(\d+)\/(\d+)/.exec(part.args)
    return found ? [{ index: Number(found[1]), count: Number(found[2]) }] : []
  })
  expect(shardGaps(shards)).toEqual([])
})

Deno.test("the matrix comes from the plan and runs each part's arguments", () => {
  const verify = workflow.jobs.verify
  expect(verify.strategy).toEqual({
    "fail-fast": false,
    matrix: { part: "${{ fromJSON(needs.changes.outputs.parts) }}" },
  })
  expect(verify["timeout-minutes"]).toBe(25)
  expect(verify.if).toBe("needs.changes.outputs.parts != '[]'")
  const last = verify.steps.at(-1)!
  expect(last.run).toContain("deno task --cwd pages verify $ARGS")
  expect(last.env).toEqual({
    ARGS: "${{ matrix.part.args }}",
    CI_PIPELINE_EVENT: "pull_request",
    CI_PIPELINE_FILES: "${{ needs.changes.outputs.files }}",
  })
  expect(verify.steps.map((step) => step.run)).toContain("deno task --cwd pages build")
  const changes = workflow.jobs.changes
  expect(changes.steps[0].with?.["fetch-depth"]).toBe(2)
  expect(changes.steps.at(-1)!.run).toContain("--allow-read")
  expect(changes.steps.at(-1)!.run).toContain("infra/scripts/browser-plan.ts")
})

Deno.test("the workflow runs on pushes to a pull request only, never on an edit", () => {
  expect(workflow.on, "A newer run replaces the older one, so add no `types` or other trigger")
    .toEqual({ pull_request: { branches: ["main"] } })
  expect(workflow.concurrency).toEqual({
    group: "browser-${{ github.event.pull_request.number }}",
    "cancel-in-progress": true,
  })
})

Deno.test("the workflow holds no secret and can only read the repository", () => {
  expect(text).not.toMatch(/secrets\s*[.[:]|pull_request_target|github\.token/)
  expect(workflow.permissions).toEqual({ contents: "read" })
  for (const job of Object.values(workflow.jobs)) expect(job.permissions).toBeUndefined()
})

Deno.test("GitHub and Woodpecker use the same Playwright image and Deno version", () => {
  expect(workflow.jobs.verify.container?.image).toBe(woodpecker.steps["verify-ui"].image)
  const deno = /denoland\/deno:([\d.]+)/.exec(woodpecker.steps.check.image)![1]
  expect(woodpecker.steps["pages-build"].commands[0]).toContain(`/download/v${deno}/`)
  const setups = [...Object.values(workflow.jobs), pages.jobs.deploy]
    .flatMap((job) => job.steps)
    .filter((step) => step.uses?.startsWith("denoland/setup-deno@"))
  expect(setups.length).toBe(3)
  expect(new Set(setups.map((step) => step.uses)).size).toBe(1)
  for (const step of setups) expect(step.with?.["deno-version"]).toBe(`v${deno}`)
})

Deno.test("every action is an allowed one pinned by commit", () => {
  for (const step of Object.values(workflow.jobs).flatMap((job) => job.steps)) {
    if (step.uses) {
      expect(step.uses).toMatch(/^(actions\/[\w-]+|denoland\/setup-deno)@[0-9a-f]{40}$/)
    }
  }
})

Deno.test("the browser check fails unless every part that had to run passed", async () => {
  const { browser, ...others } = workflow.jobs
  expect(browser.if).toBe("always()")
  expect(browser.needs).toEqual(Object.keys(others))
  expect(browser.steps[0].env).toEqual({
    CHANGES: "${{ needs.changes.result }}",
    VERIFY: "${{ needs.verify.result }}",
    PARTS: "${{ needs.changes.outputs.parts }}",
  })
  const results = ["success", "failure", "cancelled", "skipped"]
  const passing: string[] = []
  for (const CHANGES of results) {
    for (const VERIFY of results) {
      for (const PARTS of ["[]", `[{"name":"verify-ui"}]`, ""]) {
        const { success } = await new Deno.Command("bash", {
          args: ["-e", "-c", browser.steps[0].run!],
          clearEnv: true,
          env: { PATH: "/usr/bin:/bin", CHANGES, VERIFY, PARTS },
          stdout: "null",
        }).output()
        if (success) passing.push(`${CHANGES} ${VERIFY} ${PARTS}`)
      }
    }
  }
  expect(passing).toEqual([
    "success success []",
    `success success [{"name":"verify-ui"}]`,
    "success success ",
    "success skipped []",
  ])
})
