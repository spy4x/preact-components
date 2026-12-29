import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"
import { shardGaps } from "../../pages/e2e/shard.ts"
import type { Repository } from "./affected-specs.ts"
import { changedFiles, PARTS, plan, type PlanOptions } from "./browser-plan.ts"
import { runHourly } from "./hourly.ts"

interface Step {
  uses?: string
  run?: string
  if?: string
  "continue-on-error"?: unknown
  env?: Record<string, string>
  with?: Record<string, unknown>
}

interface Job {
  needs?: string | string[]
  if?: string
  "continue-on-error"?: unknown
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

Deno.test("unsupported spec paths outside the runner's directories run every part", async () => {
  const extended: Repository = {
    sources: new Map([
      ...fixtureSources,
      ["pages/src/unknown.spec.ts", ""],
      ["pages/e2e/nested/other.spec.ts", ""],
    ]),
    packages: fixturePackages,
  }
  const options: PlanOptions = { ...baseOptions, readRepository: () => Promise.resolve(extended) }
  for (const file of ["pages/src/unknown.spec.ts", "pages/e2e/nested/other.spec.ts"]) {
    const result = await runPlan([file], options)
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

Deno.test("only duplicate hourly runs skip every heavy step after checking history", async () => {
  const dir = await Deno.makeTempDir()
  try {
    const target = { baseUrl: "https://ci.example.com", repoId: "9" }
    const commit = "a".repeat(40)
    const history = [1, 2].map((number) => ({
      number,
      branch: "main",
      event: "cron",
      cron: "hourly",
      commit,
    }))
    const steps = ["check", "publish-dry", "pages-build", ...PARTS.map((part) => part.name)]
    // Leave the duplicate's marker in place for the nightly and pull request.
    const scenarios = [
      ["cron", true, 1, false],
      ["cron", true, 2, true],
      ["cron", false, 2, false],
      ["pull_request", true, 2, false],
    ] as const
    const fetchHistory = () => Promise.resolve(Response.json(history))
    for (const [event, hourly, number, skip] of scenarios) {
      if (event === "cron" && hourly) {
        await runHourly(target, number, commit, `${dir}/skip-hourly`, fetchHistory)
      }
      for (const name of steps) {
        // No external commands can run, even if a guard is removed.
        const guards = woodpecker.steps[name].commands.slice(0, name === "check" ? 2 : 1)
        const script = `
          PATH=""
          deno() {
            if [[ "$1" == run && "\${!#}" == infra/scripts/hourly.ts ]]; then
              echo lookup
            else
              echo work
              exit 0
            fi
          }
          ${guards.join("\n").replaceAll("/woodpecker/", "./")}
          echo work
        `
        const result = await new Deno.Command("bash", {
          args: ["-e", "-c", script],
          cwd: dir,
          clearEnv: true,
          env: {
            PATH: "/usr/bin:/bin",
            CI_PIPELINE_EVENT: event,
            ...(hourly ? { HOURLY_CHECK: "true" } : {}),
          },
        }).output()
        const lookup = name === "check" && event === "cron" && hourly
        const context = `${name} on ${event} #${number}, hourly=${hourly}`
        expect(result.success, `${context}: ${new TextDecoder().decode(result.stderr)}`).toBe(true)
        expect(new TextDecoder().decode(result.stdout), context).toBe(
          (lookup ? "lookup\n" : "") + (skip ? "" : "work\n"),
        )
      }
    }
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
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
  expect(last.run?.trim()).toBe(
    `export CHROME_PATH="$(echo /ms-playwright/chromium-*/chrome-linux64/chrome)"\ndeno task --cwd pages verify $ARGS`,
  )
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

Deno.test("no job or step in browser.yml can ignore a failure or skip unexpectedly", () => {
  expect(workflow.jobs.changes.if).toBeUndefined()
  for (const [name, job] of Object.entries(workflow.jobs)) {
    expect(job["continue-on-error"], `${name} continue-on-error`).toBeUndefined()
    for (const [index, step] of job.steps.entries()) {
      expect(step["continue-on-error"], `${name} step ${index} continue-on-error`).toBeUndefined()
      expect(step.if, `${name} step ${index} if`).toBeUndefined()
    }
  }
})

const FAKE_GIT = [
  "#!/usr/bin/env bash",
  'if [ -n "${FAKE_GIT_DEPTH:-}" ]; then exit 2; fi',
  "export FAKE_GIT_DEPTH=1",
  // The base copy of `ui/deno.json` is the checkout's own, so only the diff's claim differs.
  'if [ "${1:-} ${2:-}" = "show HEAD^1:ui/deno.json" ]; then cat "$FAKE_GIT_BASE"; exit 0; fi',
  'if [ "${1:-}" != "diff" ]; then exit 1; fi',
  "shift",
  "has_name_only=0",
  "has_no_renames=0",
  "has_nul=0",
  "revs=()",
  'for arg in "$@"; do',
  '  case "$arg" in',
  "    --name-only) has_name_only=1 ;;",
  "    --no-renames) has_no_renames=1 ;;",
  "    -z) has_nul=1 ;;",
  '    *) revs+=("$arg") ;;',
  "  esac",
  "done",
  'if [ "$has_name_only" -ne 1 ] || [ "$has_nul" -ne 1 ] || [ "${#revs[@]}" -ne 2 ] ||',
  '  [ "${revs[0]}" != "HEAD^1" ] || [ "${revs[1]}" != "HEAD" ]; then',
  "  exit 1",
  "fi",
  'case "${FAKE_GIT_MODE:-}" in',
  "  rename)",
  '    if [ "$has_no_renames" -eq 1 ]; then',
  "      printf 'docs/a.md\\0ui/a.ts\\0'",
  "    else",
  "      printf 'docs/a.md\\0'",
  "    fi",
  "    ;;",
  "  md-only)",
  "    printf 'docs/a.md\\0'",
  "    ;;",
  "  version-only)",
  "    printf 'ui/deno.json\\0'",
  "    ;;",
  "  *) exit 1 ;;",
  "esac",
  "",
].join("\n")

Deno.test("the CLI plans from the diff on a pull request alone, and runs every part otherwise", async () => {
  const dir = await Deno.makeTempDir()
  try {
    await Deno.mkdir(`${dir}/bin`)
    await Deno.writeTextFile(`${dir}/bin/git`, FAKE_GIT)
    await Deno.chmod(`${dir}/bin/git`, 0o755)
    const script = fromFileUrl(new URL("./browser-plan.ts", import.meta.url))
    const denoDir = Deno.env.get("DENO_DIR")
    const runPlan = async (
      name: string,
      mode: "rename" | "md-only" | "version-only",
      event = "pull_request",
    ) => {
      const out = `${dir}/${name}`
      const result = await new Deno.Command(Deno.execPath(), {
        args: [
          "run",
          "--no-lock",
          "--allow-run=git",
          "--allow-read",
          "--allow-env=GITHUB_OUTPUT,GITHUB_EVENT_NAME",
          `--allow-write=${out}`,
          script,
        ],
        cwd: dir,
        clearEnv: true,
        env: {
          GITHUB_OUTPUT: out,
          PATH: `${dir}/bin:/usr/bin:/bin`,
          FAKE_GIT_MODE: mode,
          FAKE_GIT_BASE: fromFileUrl(new URL("../../ui/deno.json", import.meta.url)),
          ...(event ? { GITHUB_EVENT_NAME: event } : {}),
          HOME: dir,
          ...(denoDir !== undefined ? { DENO_DIR: denoDir } : {}),
        },
        stdout: "piped",
        stderr: "piped",
      }).output()
      expect(result.success, new TextDecoder().decode(result.stderr)).toBe(true)
      return {
        stdout: new TextDecoder().decode(result.stdout),
        output: await Deno.readTextFile(out),
      }
    }

    const rename = await runPlan("rename.out", "rename")
    expect(rename.output).toBe(`parts=${JSON.stringify(PARTS)}\nfiles=[]\n`)
    expect(rename.stdout).toContain(`Changed: ${JSON.stringify(["docs/a.md", "ui/a.ts"])}\n`)

    const edit = await runPlan("edit.out", "md-only")
    expect(edit.output).toBe("parts=[]\nfiles=[]\n")
    expect(edit.stdout).toContain(`Changed: ${JSON.stringify(["docs/a.md"])}\n`)

    // A release commit changes package versions alone, which a pull request rightly skips.
    const bump = await runPlan("bump.out", "version-only")
    expect(bump.output).toBe("parts=[]\nfiles=[]\n")

    // A tag push, or an event nobody planned for, must still run everything.
    for (const event of ["push", "workflow_dispatch", ""]) {
      const full = await runPlan(`full-${event}.out`, "version-only", event)
      expect(full.output, `event "${event}"`).toBe(`parts=${JSON.stringify(PARTS)}\nfiles=[]\n`)
    }
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test("the workflow runs on pull request code changes and release tags, never on an edit", () => {
  expect(workflow.on, "A newer run replaces the older one, so add no `types` or other trigger")
    .toEqual({ pull_request: { branches: ["main"] }, push: { tags: ["v*"] } })
  expect(workflow.concurrency).toEqual({
    group: "browser-${{ github.event.pull_request.number || github.ref }}",
    "cancel-in-progress": true,
  })
  expect(workflow.jobs.changes.steps.at(-1)!.run).toContain(
    "--allow-env=GITHUB_OUTPUT,GITHUB_EVENT_NAME",
  )
})

Deno.test("the workflow holds no secret and can only read the repository", () => {
  expect(text).not.toMatch(/secrets\s*[.[:]|pull_request_target|github\.token/)
  expect(workflow.permissions).toEqual({ contents: "read" })
  for (const job of Object.values(workflow.jobs)) expect(job.permissions).toBeUndefined()
})

Deno.test("GitHub and Woodpecker use the same Playwright image and Deno version", () => {
  expect(workflow.jobs.verify.container?.image).toBe(woodpecker.steps["verify-ui"].image)
  const deno = /denoland\/deno:([\d.]+)/.exec(woodpecker.steps.check.image)![1]
  expect(woodpecker.steps["pages-build"].commands[1]).toContain(`/download/v${deno}/`)
  const setups = [...Object.values(workflow.jobs), pages.jobs.deploy]
    .flatMap((job) => job.steps)
    .filter((step) => step.uses?.startsWith("denoland/setup-deno@"))
  expect(setups.length).toBe(3)
  expect(new Set(setups.map((step) => step.uses)).size).toBe(1)
  for (const step of setups) expect(step.with?.["deno-version"]).toBe(`v${deno}`)
})

Deno.test("every action is an allowed one pinned by commit", () => {
  const steps = [...Object.values(workflow.jobs), pages.jobs.deploy].flatMap((job) => job.steps)
  for (const step of steps) {
    if (step.uses) {
      expect(step.uses).toMatch(/^(actions\/[\w-]+|denoland\/setup-deno)@[0-9a-f]{40}$/)
    }
  }
  const checkouts = steps
    .map((step) => step.uses)
    .filter((uses): uses is string => uses?.startsWith("actions/checkout@") === true)
  expect(checkouts.length).toBe(4)
  expect(new Set(checkouts).size).toBe(1)
  expect(checkouts[0]).not.toBe("actions/checkout@11d5960a326750d5838078e36cf38b85af677262")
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
