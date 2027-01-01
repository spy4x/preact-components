import { expect } from "@std/expect"
import { canonicalHourly } from "./hourly.ts"

const target = { baseUrl: "https://ci.example.com", repoId: "9" }
const commit = "a".repeat(40)
const self = { number: 60, event: "cron", cron: "hourly", branch: "main", commit }
const earlier = { ...self, number: 59 }

type Reply = () => Response | Promise<Response>
const ok = (rows: unknown): Reply => () => Response.json(rows)
const status = (code: number): Reply => () => Response.json([self], { status: code })
const throws = (error: Error): Reply => () => Promise.reject(error)
const refused = new TypeError("Connection refused")
const fullPage = [self, ...Array.from({ length: 49 }, () => ({ ...self, cron: "nightly" }))]

/** Answers each request with the next reply, repeating the last, and records waits unslept. */
async function lookup(...replies: Reply[]) {
  const pages: string[] = []
  const signals: unknown[] = []
  const waits: number[] = []
  const outcome = await canonicalHourly(target, 60, commit, async (url, init) => {
    pages.push(new URL(String(url)).searchParams.get("page")!)
    signals.push(init?.signal)
    return await replies[Math.min(pages.length, replies.length) - 1]()
  }, (ms) => {
    waits.push(ms)
    return Promise.resolve()
  }).then((first) => ({ first, error: undefined }), (error) => ({ first: undefined, error }))
  return { ...outcome, pages, signals, waits }
}

for (const status of ["pending", "running", "success", "failure", "killed"]) {
  Deno.test(`an earlier ${status} hourly owns the same commit`, async () => {
    const first = await canonicalHourly(
      target,
      60,
      commit,
      () => Promise.resolve(Response.json([self, { ...earlier, status }])),
    )
    expect(first).toBe(59)
  })
}

Deno.test("self runs despite later ticks and unrelated older pipelines", async () => {
  const first = await canonicalHourly(target, 60, commit, () =>
    Promise.resolve(Response.json([
      { ...self, number: 61 },
      self,
      { ...earlier, branch: "other" },
      { ...earlier, number: 58, event: "push" },
      { ...earlier, number: 57, cron: "nightly" },
      { ...earlier, number: 56, commit: "a".repeat(39) + "b" },
    ])))
  expect(first).toBe(60)
})

Deno.test("the earliest hourly wins across a full page with intervening nightlies", async () => {
  const pages = [
    [
      self,
      earlier,
      ...Array.from({ length: 48 }, (_, i) => ({
        ...self,
        cron: "nightly",
        number: 58 - i,
      })),
    ],
    [{ ...self, number: 10 }],
  ]
  let page = 0
  const first = await canonicalHourly(target, 60, commit, (url) => {
    expect(String(url)).toBe(
      `https://ci.example.com/api/repos/9/pipelines?event=cron&branch=main&perPage=50&page=${++page}`,
    )
    return Promise.resolve(Response.json(pages[page - 1]))
  })
  expect(first).toBe(10)
})

for (
  const [reason, history] of Object.entries({
    missing: [earlier],
    mismatch: [{ ...self, cron: "nightly" }],
    invalid: [self, { ...earlier, commit: "a" }],
    malformed: {},
  })
) {
  Deno.test(`${reason} history fails the check`, async () => {
    const { error, pages, waits } = await lookup(ok(history))
    expect(error).toBeInstanceOf(Error)
    expect(pages).toEqual(["1"])
    expect(waits).toEqual([])
  })
}

const brokenBody: Reply = () =>
  new Response(new ReadableStream({ start: (stream) => stream.error(refused) }))
for (
  const [reason, reply] of Object.entries({
    "a refused connection": throws(refused),
    "a broken response body": brokenBody,
    "an HTTP 503": status(503),
  })
) {
  Deno.test(`the lookup recovers from ${reason} after one 10 s wait`, async () => {
    const { first, waits } = await lookup(reply, ok([self, earlier]))
    expect(first).toBe(59)
    expect(waits).toEqual([10_000])
  })
}

for (
  const [reason, reply, message] of [
    ["HTTP 5xx", status(503), "Woodpecker history returned HTTP 503"],
    ["network", throws(refused), refused.message],
  ] as const
) {
  Deno.test(`a lasting ${reason} error fails the check after four tries`, async () => {
    const { error, pages, waits } = await lookup(reply)
    expect(error?.message).toBe(message)
    expect(pages).toEqual(["1", "1", "1", "1"])
    expect(waits).toEqual([10_000, 20_000, 40_000])
  })
}

Deno.test("an HTTP 4xx fails the check without a retry", async () => {
  const { error, pages, waits } = await lookup(status(404))
  expect(error?.message).toBe("Woodpecker history returned HTTP 404")
  expect(pages).toEqual(["1"])
  expect(waits).toEqual([])
})

Deno.test("a failure on page 2 asks only for page 2 again", async () => {
  const { first, pages } = await lookup(ok(fullPage), throws(refused), ok([earlier]))
  expect(first).toBe(59)
  expect(pages).toEqual(["1", "2", "2"])
})

Deno.test("every request gets its own abort signal", async () => {
  const { signals } = await lookup(throws(refused), ok(fullPage), ok([earlier]))
  expect(signals.every((signal) => signal instanceof AbortSignal)).toBe(true)
  expect(new Set(signals).size).toBe(3)
})
