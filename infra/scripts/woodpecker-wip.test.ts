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
  steps: Record<
    string,
    { image?: string; when?: When | When[]; depends_on?: string[]; commands?: string[] }
  >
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

  it("runs no browser step: GitHub runs them, on the schedule too", () => {
    const browser = Object.entries(full.steps).filter(([name, step]) =>
      name === "pages-build" || name.startsWith("verify-") || step.image?.includes("playwright") ||
      step.commands?.some((command) => /--cwd[= ]pages|pages\/verify/.test(command))
    ).map(([name]) => name)
    expect(browser, "In woodpecker.yml, leave the browser parts to browser.yml").toEqual([])
  })

  it("keeps wip.yml's check step equal to woodpecker.yml's", () => {
    expect(Object.keys(wip.steps)).toEqual(["check"])
    expect(wip.steps.check).toEqual(full.steps.check)
  })
})

Deno.test("check installs the dependencies, with retries, before any other command", () => {
  expect(
    full.steps.check.commands?.[0],
    "In woodpecker.yml, restore the retried `deno install --frozen || …` as check's first command",
  ).toMatch(/^deno install --frozen \|\| /)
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
      commands: [expect.stringContaining("gitleaks git --redact")],
    })
  expect(secrets).not.toHaveProperty("failure")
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
  for (const step of ["check", "publish-dry", "on-main", "full-run"]) {
    expect(
      full.steps[step],
      `In woodpecker.yml, remove "failure" from ${step} so a failed step blocks publish`,
    ).not.toHaveProperty("failure")
  }
})

Deno.test("the nightly alert waits for publish-dry and audit", () => {
  expect(full.steps["notify-nightly"].depends_on).toEqual(["publish-dry", "audit"])
})
