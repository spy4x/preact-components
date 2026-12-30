import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { parse } from "@std/yaml"

interface When {
  event?: string | string[]
  branch?: string
  ref?: string
  evaluate?: string
}

interface Workflow {
  when: When[]
  steps: Record<string, { when?: When | When[]; depends_on?: string[]; commands: string[] }>
}

const read = async (name: string) =>
  parse(await Deno.readTextFile(new URL(`../../.woodpecker/${name}`, import.meta.url))) as Workflow

const full = await read("woodpecker.yml")
const wip = await read("wip.yml")
const isWip = `CI_COMMIT_MESSAGE startsWith "[WIP]"`
const events = (when: When) => [when.event ?? []].flat()

describe("the [WIP] pull request workflows", () => {
  it("runs wip.yml only for a [WIP] pull request into main", () => {
    expect(wip.when).toEqual([{ event: "pull_request", branch: "main", evaluate: isWip }])
  })

  it("runs ready PRs and skips edits already covered by a ready PR pipeline", () => {
    const pulls = full.when.filter((w) => events(w).some((e) => e.startsWith("pull_request")))
    const covered = [
      "CI_PREV_COMMIT_SHA == CI_COMMIT_SHA",
      "CI_PREV_COMMIT_REF == CI_COMMIT_REF",
      "CI_PREV_COMMIT_REFSPEC == CI_COMMIT_REFSPEC",
      'CI_PREV_PIPELINE_EVENT in ["pull_request", "pull_request_metadata"]',
      'CI_PREV_PIPELINE_STATUS in ["pending", "running", "success"]',
      'not (CI_PREV_COMMIT_MESSAGE startsWith "[WIP]")',
    ].join(" && ")
    expect(pulls, "Restore the ready PR and covered edit conditions in woodpecker.yml").toEqual([
      { event: "pull_request", branch: "main", evaluate: `not (${isWip})` },
      {
        event: "pull_request_metadata",
        branch: "main",
        evaluate:
          `CI_PIPELINE_EVENT_REASON contains "edited" && not (${isWip}) && not (${covered})`,
      },
    ])
  })

  it("runs every pull request step of woodpecker.yml on a title edit too", () => {
    const missing = Object.entries(full.steps).filter(([, step]) =>
      [step.when ?? []].flat().some((w) =>
        events(w).includes("pull_request") && !events(w).includes("pull_request_metadata")
      )
    ).map(([name]) => name)
    expect(missing).toEqual([])
  })

  it("keeps all eleven browser steps for scheduled runs", () => {
    const browser = Object.keys(full.steps)
      .filter((name) => name === "pages-build" || name.startsWith("verify-"))
    expect(browser.length).toBe(11)
  })

  it("keeps wip.yml's check step equal to woodpecker.yml's", () => {
    expect(Object.keys(wip.steps)).toEqual(["check"])
    expect(wip.steps.check).toEqual(full.steps.check)
  })
})

Deno.test("publish-dry waits for check and reuses its Deno cache", () => {
  const environment = { DENO_DIR: "/woodpecker/deno-dir" }
  expect(full.steps, "In woodpecker.yml, share DENO_DIR and run publish-dry after check")
    .toMatchObject({
      check: { environment },
      "publish-dry": { depends_on: ["check"], environment },
    })
})

Deno.test("the secrets scan runs on both pull request events and can fail the pipeline", () => {
  const { secrets } = full.steps
  expect(secrets, "In woodpecker.yml, run gitleaks in `secrets` on both pull request events")
    .toMatchObject({
      when: { event: ["pull_request", "pull_request_metadata"] },
      depends_on: [],
    })
  expect(secrets).not.toHaveProperty("failure")
})

const scan = full.steps.secrets.commands[0].trim().split("\n")

Deno.test("the secrets scan keeps PR config and ignore files out of Gitleaks", () => {
  expect(scan.slice(-5, -1), "In woodpecker.yml, scan from a fresh directory outside the PR")
    .toEqual([
      'git_dir="$(git rev-parse --absolute-git-dir)"',
      'scan_dir="$(mktemp -d /tmp/gitleaks.XXXXXXXX)"',
      "trap 'find \"$${scan_dir:?}\" -delete' EXIT",
      'cd "$${scan_dir}"',
    ])
})

Deno.test("the secrets scan rejects inline allowances and redacts the full PR range", () => {
  expect(scan, "In woodpecker.yml, scan every commit since the merge base")
    .toContain('range="$${base}..HEAD"')
  expect(scan.at(-1), "In woodpecker.yml, ignore inline allowances and redact the PR scan")
    .toBe(
      'GIT_DIR="$${git_dir}" gitleaks git --redact --verbose --no-banner ' +
        '--ignore-gitleaks-allow --log-opts="$${range}" .',
    )
})

const schedules = [{ event: "cron", cron: "nightly" }, {
  event: "cron",
  cron: "hourly",
  branch: "main",
}]

Deno.test("only nightly and hourly on main trigger scheduled checks", () => {
  const crons = full.when.filter((w) => !w.event || events(w).includes("cron"))
  expect(crons, "In woodpecker.yml, keep nightly and restrict hourly to main").toEqual(schedules)
  for (const name of ["check", "publish-dry"]) {
    expect(full.steps[name].when, `In woodpecker.yml, run ${name} on every event`).toBeUndefined()
  }
})

Deno.test("the browser steps run on both crons alone: GitHub runs them on pull requests", () => {
  for (const [name, step] of Object.entries(full.steps)) {
    if (name !== "pages-build" && !name.startsWith("verify-")) continue
    expect(step.when, `In woodpecker.yml, run ${name} on nightly and hourly on main`)
      .toEqual(schedules)
  }
})

Deno.test("hourly skips nightly maintenance and tag publishing", () => {
  const nightly = { event: "cron", cron: "nightly" }
  const tag = { event: "tag", ref: "refs/tags/v*" }
  const routes = Object.fromEntries(
    ["audit", "notify-nightly", "on-main", "full-run", "publish"].map((
      name,
    ) => [name, full.steps[name]?.when]),
  )
  expect(routes, "In woodpecker.yml, keep maintenance nightly and publishing on v* tags").toEqual({
    audit: nightly,
    "notify-nightly": { ...nightly, status: ["failure"] },
    "on-main": tag,
    "full-run": tag,
    publish: tag,
  })
})

Deno.test("publish waits for main ancestry and the tagged commit's full browser run", () => {
  expect(full.steps, "In woodpecker.yml, keep publish behind publish-dry, on-main and full-run")
    .toMatchObject({
      "on-main": { depends_on: ["publish-dry"] },
      "full-run": {
        depends_on: ["on-main"],
        commands: [
          "deno run --frozen --allow-env=CI_COMMIT_SHA,CI_COMMIT_TAG --allow-net=api.github.com infra/scripts/release-full-run.ts",
        ],
      },
      publish: { depends_on: ["on-main", "full-run"] },
    })
})

Deno.test("nightly browser steps run one at a time in sequence", () => {
  const expected: Record<string, string[]> = {
    "pages-build": ["check"],
    "verify-ui": ["pages-build"],
    "verify-rest": ["verify-ui"],
    "verify-e2e-1": ["verify-rest"],
    "verify-e2e-2": ["verify-e2e-1"],
    "verify-e2e-3": ["verify-e2e-2"],
    "verify-e2e-4": ["verify-e2e-3"],
    "verify-e2e-5": ["verify-e2e-4"],
    "verify-e2e-6": ["verify-e2e-5"],
    "verify-e2e-7": ["verify-e2e-6"],
    "verify-e2e-8": ["verify-e2e-7"],
    "notify-nightly": ["publish-dry", "verify-e2e-8", "audit"],
  }
  const actual = Object.fromEntries(
    Object.keys(expected).map((name) => [name, full.steps[name]?.depends_on]),
  )
  expect(
    actual,
    "In woodpecker.yml, chain nightly browser steps sequentially and alert after verify-e2e-8",
  ).toEqual(expected)
})
