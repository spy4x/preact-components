import { expect } from "@std/expect"
import { canonicalHourly } from "./hourly.ts"

const target = { baseUrl: "https://ci.example.com", repoId: "9" }
const commit = "a".repeat(40)
const self = { number: 60, event: "cron", cron: "hourly", branch: "main", commit }
const earlier = { ...self, number: 59 }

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
    await expect(canonicalHourly(target, 60, commit, () => Promise.resolve(Response.json(history))))
      .rejects.toThrow()
  })
}

Deno.test("HTTP and network errors fail the check", async () => {
  await expect(
    canonicalHourly(
      target,
      60,
      commit,
      () => Promise.resolve(Response.json([self], { status: 503 })),
    ),
  ).rejects.toThrow("503")
  await expect(canonicalHourly(target, 60, commit, () => Promise.reject(new Error("offline"))))
    .rejects.toThrow("offline")
})
