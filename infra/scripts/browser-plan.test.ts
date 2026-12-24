import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"
import { shardGaps } from "../../pages/e2e/shard.ts"
import { changedFiles, PARTS, plan } from "./browser-plan.ts"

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
const e2e = all.filter((name) => name.startsWith("verify-e2e-"))

Deno.test("Markdown and top-level server TypeScript alone run no browser part", () => {
  expect(names(["README.md", "ui/docs/a.md", "server/mod.ts"])).toEqual([])
})

Deno.test("one file outside the skip rules runs every part", () => {
  for (const file of ["ui/button.tsx", "server/sub/a.ts", "pages/e2e/ui/menu.spec.ts"]) {
    expect(names(["README.md", file]), file).toEqual(all)
  }
})

Deno.test("an unknown or empty list of changed files runs every part", () => {
  expect(names(undefined)).toEqual(all)
  expect(names([])).toEqual(all)
})

Deno.test("top-level spec edits run the e2e shards alone and name the specs to the runner", () => {
  const files = ["pages/e2e/map.spec.ts", "pages/e2e/theme.spec.ts"]
  expect(plan(files).files).toEqual(files)
  expect(names(files)).toEqual(e2e)
  expect(names([...files, "README.md"])).toEqual(e2e)
  expect(plan([...files, "README.md"]).files).toEqual([])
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
  "      printf 'docs/a.md\\0ui/a.ts\\0'",
  "    else",
  "      printf 'docs/a.md\\0'",
  "    fi",
  "    ;;",
  "  md-only)",
  "    printf 'docs/a.md\\0'",
  "    ;;",
  "  *) exit 1 ;;",
  "esac",
  "",
].join("\n")

Deno.test("the CLI runs every part on a TypeScript-to-Markdown rename and skips Markdown-only edits", async () => {
  const dir = await Deno.makeTempDir()
  try {
    await Deno.mkdir(`${dir}/bin`)
    await Deno.writeTextFile(`${dir}/bin/git`, FAKE_GIT)
    await Deno.chmod(`${dir}/bin/git`, 0o755)
    const script = fromFileUrl(new URL("./browser-plan.ts", import.meta.url))
    const denoDir = Deno.env.get("DENO_DIR")
    const runPlan = async (name: string, mode: "rename" | "md-only") => {
      const out = `${dir}/${name}`
      const result = await new Deno.Command(Deno.execPath(), {
        args: [
          "run",
          "--no-lock",
          "--allow-run=git",
          "--allow-env=GITHUB_OUTPUT",
          `--allow-write=${out}`,
          script,
        ],
        cwd: dir,
        clearEnv: true,
        env: {
          GITHUB_OUTPUT: out,
          PATH: `${dir}/bin:/usr/bin:/bin`,
          FAKE_GIT_MODE: mode,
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
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test("the workflow runs on pull request opens, reopens and pushes only, never on an edit", () => {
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
  const steps = [...Object.values(workflow.jobs), pages.jobs.deploy].flatMap((job) => job.steps)
  for (const step of steps) {
    if (step.uses) {
      expect(step.uses).toMatch(/^(actions\/[\w-]+|denoland\/setup-deno)@[0-9a-f]{40}$/)
    }
  }
  const checkouts = steps
    .map((step) => step.uses)
    .filter((uses): uses is string => uses?.startsWith("actions/checkout@") === true)
  expect(checkouts.length).toBe(3)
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
