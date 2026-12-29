import { expect } from "@std/expect"
import { DEFAULT_REQUEST_TIMEOUT_MS } from "./nightly-check.ts"
import { awaitFullRun } from "./release-full-run.ts"

const commit = "a".repeat(40)
const tag = "v1.2.3"
const env = (key: string) => ({ CI_COMMIT_SHA: commit, CI_COMMIT_TAG: tag })[key]

/** A run of the tagged commit's full browser suite, as the runs API lists it. */
const run = (over: Record<string, unknown> = {}) => ({
  run_number: 7,
  head_sha: commit,
  head_branch: tag,
  event: "push",
  status: "completed",
  conclusion: "success",
  path: ".github/workflows/browser.yml",
  html_url: `https://example.com/runs/${over.run_number ?? 7}`,
  ...over,
})
const listing = (...runs: unknown[]) => () => Response.json({ workflow_runs: runs })

/** Waits with a fake clock. Each poll takes the next answer; the last one repeats. */
async function wait(...answers: (() => Response)[]) {
  let time = 0
  const requests: { url: string; signal?: AbortSignal | null }[] = []
  const outcome = await awaitFullRun(env, {
    fetch: (input, init) => {
      requests.push({ url: String(input), signal: init?.signal })
      // A poll loop that ignores the deadline fails here instead of hanging the test.
      if (requests.length > 100) return new Promise<Response>(() => {})
      return Promise.resolve().then(answers[Math.min(requests.length, answers.length) - 1])
    },
    sleep: (ms) => {
      if (requests.length >= 100) throw new Error("polled past the deadline")
      time += ms
      return Promise.resolve()
    },
    now: () => time,
  }).then(
    (url) => ({ passed: url as string | undefined, failed: undefined }),
    (error: Error) => ({ passed: undefined, failed: error.message as string | undefined }),
  )
  return { ...outcome, requests, minutes: time / 60_000 }
}

const TIMED_OUT = `No passing full run for ${tag} (${commit}) within 90 minutes`

Deno.test("passes on a successful run of the tagged commit, asked of the public API", async () => {
  const timeout = AbortSignal.timeout
  const timeouts: number[] = []
  AbortSignal.timeout = (ms) => {
    timeouts.push(ms)
    return timeout(ms)
  }
  try {
    const result = await wait(listing(run()))
    expect(result.passed).toBe("https://example.com/runs/7")
    expect(result.requests.map((request) => request.url)).toEqual([
      "https://api.github.com/repos/spy4x/preact-components/actions/workflows/browser.yml/runs" +
      `?event=push&head_sha=${commit}&per_page=100`,
    ])
    expect(result.requests[0].signal).toBeInstanceOf(AbortSignal)
    expect(timeouts).toEqual([DEFAULT_REQUEST_TIMEOUT_MS])
  } finally {
    AbortSignal.timeout = timeout
  }
})

Deno.test("waits every two minutes while there is no run, or it has not completed", async () => {
  const result = await wait(
    listing(),
    listing(run({ status: "queued", conclusion: null })),
    listing(run({ status: "in_progress", conclusion: null })),
    listing(run()),
  )
  expect(result.passed).toBe("https://example.com/runs/7")
  expect(result.requests.length).toBe(4)
  expect(result.minutes).toBe(6)
})

Deno.test("fails at once on a completed run that did not succeed", async () => {
  for (const conclusion of ["failure", "cancelled", "timed_out", "skipped", "neutral", null]) {
    const result = await wait(listing(run({ conclusion })))
    expect(result.failed).toBe(
      `The full run concluded ${conclusion}, not success: https://example.com/runs/7`,
    )
    expect(result.minutes).toBe(0)
  }
})

Deno.test("never passes on a run of another commit, tag, event or workflow", async () => {
  for (
    const other of [
      { head_sha: "b".repeat(40) },
      { head_branch: "v1.2.4" },
      { head_branch: null },
      { event: "pull_request" },
      { path: ".github/workflows/pages.yml" },
    ]
  ) {
    const result = await wait(listing(run(other)))
    expect(result.failed, JSON.stringify(other)).toBe(TIMED_OUT)
  }
})

Deno.test("the newest run by number decides, whatever the list order", async () => {
  const failedLater = await wait(
    listing(run({ run_number: 7 }), run({ run_number: 8, conclusion: "failure" })),
  )
  expect(failedLater.failed).toContain("concluded failure")

  const passedLater = await wait(
    listing(run({ run_number: 7, conclusion: "failure" }), run({ run_number: 8 })),
  )
  expect(passedLater.passed).toBe("https://example.com/runs/8")

  const rerunning = await wait(
    listing(run(), run({ run_number: 8, status: "queued", conclusion: null })),
  )
  expect(rerunning.failed).toBe(TIMED_OUT)

  const unrelatedLater = await wait(
    listing(run(), run({ run_number: 8, head_branch: "v1.2.4", conclusion: "failure" })),
  )
  expect(unrelatedLater.passed).toBe("https://example.com/runs/7")
})

const unknown: [string, () => Response][] = [
  ["HTTP 403", () => new Response("rate limited", { status: 403 })],
  ["HTTP 429", () => new Response("rate limited", { status: 429 })],
  ["HTTP 500", () => Response.json({ workflow_runs: [run()] }, { status: 500 })],
  ["a thrown fetch", () => {
    throw new TypeError("connection reset")
  }],
  ["a body that is not JSON", () => new Response("<html>")],
  ["a body of another shape", () => Response.json({ workflow_runs: [{ conclusion: "success" }] })],
]

Deno.test("a failed or malformed request is no answer: it polls again and never passes", async () => {
  for (const [name, answer] of unknown) {
    const recovered = await wait(answer, listing(run()))
    expect(recovered.passed, name).toBe("https://example.com/runs/7")
    expect(recovered.minutes, name).toBe(2)
    expect((await wait(answer)).failed, name).toBe(TIMED_OUT)
  }
})

Deno.test("gives up after 90 minutes, within the anonymous request limit", async () => {
  const result = await wait(listing(run({ status: "in_progress", conclusion: null })))
  expect(result.failed).toBe(TIMED_OUT)
  expect(result.minutes).toBe(90)
  expect(result.requests.length).toBe(46)
})

Deno.test("refuses to start without the commit or the tag", async () => {
  for (const missing of ["CI_COMMIT_SHA", "CI_COMMIT_TAG"]) {
    await expect(
      awaitFullRun((key) => key === missing ? undefined : env(key), {
        fetch: () => Promise.reject(new Error("must not be called")),
        sleep: () => Promise.reject(new Error("must not be called")),
        now: () => 0,
      }),
    ).rejects.toThrow("Missing CI_COMMIT_SHA or CI_COMMIT_TAG")
  }
})
