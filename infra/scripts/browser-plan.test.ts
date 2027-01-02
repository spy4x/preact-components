import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"
import { shardGaps } from "../../pages/e2e/shard.ts"
import { changedFiles, PARTS, plan, scheduledPlan } from "./browser-plan.ts"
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

const names = (files?: string[]) => plan(files).parts.map((part) => part.name)
const all = PARTS.map((part) => part.name)

Deno.test("sign-in, payment and migration code runs every part", () => {
  for (
    const file of [
      "ui/billing.tsx",
      "ui/password-input.tsx",
      "system/auth-form.tsx",
      "system/mailed-code-step.tsx",
      "ui-guide/sections/billing.tsx",
      "ui/testdata/island-pricing-table.tsx",
      "pages/checks/ui/sign-up-form.ts",
      "pages/e2e/ui/plan-card.spec.ts",
      "x/migrations/001.sql",
      "server/auth/token.ts",
    ]
  ) {
    const result = plan(["README.md", "ui/button.tsx", file])
    expect(result.parts.map((part) => part.name), file).toEqual(all)
  }
})

for (
  const file of [
    "ui-guide/sections/system.tsx",
    "pages/checks/system.ts",
    "pages/e2e/system.spec.ts",
  ]
) {
  Deno.test(`changing ${file} alone runs every part and keeps every sign-in spec`, () => {
    expect(plan([file])).toEqual({
      parts: PARTS,
      reason: `all: ${file} is sign-in, payment or migration code`,
    })
  })
}

Deno.test("an ordinary change runs no browser part", () => {
  for (
    const file of [
      "ui/button.tsx",
      "deno.lock",
      "pages/e2e/ui/menu.spec.ts",
      "signals/push-subscription.ts",
      "charts/payload.ts",
      "theme/tokens.css",
      "system/account-menu.tsx",
      "ui-guide/sections/system-menu.tsx",
      "pages/checks/system-menu.ts",
      "pages/e2e/system-menu.spec.ts",
    ]
  ) {
    expect(names(["README.md", file]), file).toEqual([])
  }
})

Deno.test("sensitive names on docs and unit tests alone run no browser part", () => {
  expect(names(["docs/auth.md", "ui/billing.test.tsx", "llms/billing.txt"])).toEqual([])
})

Deno.test("an unknown or empty list of changed files runs every part", () => {
  expect(names(undefined)).toEqual(all)
  expect(names([])).toEqual(all)
})

Deno.test("reads git's NUL separated list, and knows nothing when git fails", async () => {
  const stdout = new TextEncoder().encode("a.ts\0dir/é b.md\0")
  expect(await changedFiles(() => Promise.resolve({ success: true, stdout })))
    .toEqual(["a.ts", "dir/é b.md"])
  expect(await changedFiles(() => Promise.resolve({ success: false, stdout }))).toBeUndefined()
  expect(await changedFiles(() => Promise.reject(new Error("no git")))).toBeUndefined()
})

Deno.test("GitHub runs ten parts of verify: ui, eight e2e shards and the rest", () => {
  expect(PARTS.map((part) => `${part.name} ${part.args}`)).toEqual([
    "verify-ui --only=ui",
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => `verify-e2e-${i} --only=e2e --e2e-shard=${i}/8`),
    "verify-rest --except=ui,e2e",
  ])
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
    const steps = ["check", "publish-dry"]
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
        const guards = woodpecker.steps[name].commands.slice(0, name === "check" ? 3 : 1)
        const script = `
          PATH=""
          deno() {
            if [[ "$1" == run && "\${!#}" == infra/scripts/hourly.ts ]]; then
              echo lookup
            elif [[ "$1" != install ]]; then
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

const head = "a".repeat(40)
const runEnv = (number: string) => (name: string) =>
  ({ GITHUB_SHA: head, GITHUB_RUN_NUMBER: number, GITHUB_TOKEN: "t" })[name]
const earlier = (run_number: number, conclusion: string | null) => ({
  run_number,
  head_sha: head,
  head_branch: "main",
  event: "schedule",
  status: conclusion ? "completed" : "in_progress",
  conclusion,
  created_at: "2027-01-01T00:00:00Z",
  path: ".github/workflows/browser.yml",
  html_url: "https://github.example.test/run",
})
const planned = async (number: string, ...runs: unknown[]) =>
  (await scheduledPlan(runEnv(number), (input, init) => {
    expect(String(input)).toContain(`head_sha=${head}`)
    expect(init?.headers).toEqual({ Authorization: "Bearer t" })
    return Promise.resolve(Response.json({ total_count: runs.length, workflow_runs: runs }))
  })).parts

Deno.test("a scheduled run plans all ten parts of a commit not run yet", async () => {
  expect(await planned("5", earlier(5, null))).toEqual(PARTS)
  // A re-run of the run that owns the commit keeps its number, and runs the parts again.
  expect(await planned("5", earlier(6, "success"), earlier(5, "failure"))).toEqual(PARTS)
  expect(await planned("5", earlier(5, null), earlier(4, "cancelled"))).toEqual(PARTS)
})

Deno.test("a scheduled run does not run a commit already tested, red or green", async () => {
  for (const conclusion of ["success", "failure"]) {
    expect(await planned("5", earlier(5, null), earlier(4, conclusion))).toEqual([])
  }
})

Deno.test("a scheduled run that cannot ask GitHub runs every part", async () => {
  const { parts } = await scheduledPlan(
    runEnv("5"),
    () => Promise.resolve(new Response(null, { status: 502 })),
  )
  expect(parts).toEqual(PARTS)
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
  "      printf 'docs/a.md\\0ui/billing.tsx\\0'",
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
          "--allow-env=GITHUB_OUTPUT,GITHUB_EVENT_NAME,GITHUB_SHA,GITHUB_RUN_NUMBER,GITHUB_TOKEN",
          `--allow-write=${out}`,
          script,
        ],
        cwd: dir,
        clearEnv: true,
        env: {
          GITHUB_OUTPUT: out,
          PATH: `${dir}/bin:/usr/bin:/bin`,
          FAKE_GIT_MODE: mode,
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
    expect(rename.output).toBe(`parts=${JSON.stringify(PARTS)}\n`)
    expect(rename.stdout).toContain(`Changed: ${JSON.stringify(["docs/a.md", "ui/billing.tsx"])}\n`)

    const edit = await runPlan("edit.out", "md-only")
    expect(edit.output).toBe("parts=[]\n")
    expect(edit.stdout).toContain(`Changed: ${JSON.stringify(["docs/a.md"])}\n`)

    // A release commit changes package versions alone, which a pull request skips.
    const bump = await runPlan("bump.out", "version-only")
    expect(bump.output).toBe("parts=[]\n")

    // A tag push, or an event nobody planned for, must still run everything.
    for (const event of ["push", "workflow_dispatch", ""]) {
      const full = await runPlan(`full-${event}.out`, "version-only", event)
      expect(full.output, `event "${event}"`).toBe(`parts=${JSON.stringify(PARTS)}\n`)
    }
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test("the workflow runs on code changes, tags and an hourly schedule, never on an edit", () => {
  expect(workflow.on, "A newer run replaces the older one, so add no `types` or other trigger")
    .toEqual({
      pull_request: { branches: ["main"] },
      push: { tags: ["v*"] },
      schedule: [{ cron: "17 * * * *" }],
    })
  // A scheduled run is never cancelled by a newer tick; `github.ref` keeps it apart from PRs.
  expect(workflow.concurrency).toEqual({
    group: "browser-${{ github.event.pull_request.number || github.ref }}",
    "cancel-in-progress": "${{ github.event_name != 'schedule' }}",
  })
  const step = workflow.jobs.changes.steps.at(-1)!
  expect(step.run).toContain(
    "--allow-env=GITHUB_OUTPUT,GITHUB_EVENT_NAME,GITHUB_SHA,GITHUB_RUN_NUMBER,GITHUB_TOKEN",
  )
  expect(step.run).toContain("--allow-net=api.github.com")
})

Deno.test("the workflow holds no secret and can only read the repository", () => {
  expect(text).not.toMatch(/secrets\s*[.[:]|pull_request_target/)
  expect(text.match(/github\.token/g)).toHaveLength(1)
  expect(workflow.jobs.changes.steps.at(-1)!.env).toEqual({
    GITHUB_TOKEN: "${{ github.event_name == 'schedule' && github.token || '' }}",
  })
  expect(workflow.permissions).toEqual({ contents: "read" })
  const { changes, ...others } = workflow.jobs
  expect(changes.permissions).toEqual({ contents: "read", actions: "read" })
  for (const job of Object.values(others)) expect(job.permissions).toBeUndefined()
})

Deno.test("GitHub uses playwright-core's image and Woodpecker's Deno version", async () => {
  const pin = /playwright-core@([\d.]+)/.exec(await read("pages/deno.json"))![1]
  expect(workflow.jobs.verify.container?.image).toMatch(
    new RegExp(`^mcr\\.microsoft\\.com/playwright:v${pin}-noble@sha256:[0-9a-f]{64}$`),
  )
  const deno = /denoland\/deno:([\d.]+)/.exec(woodpecker.steps.check.image)![1]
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
