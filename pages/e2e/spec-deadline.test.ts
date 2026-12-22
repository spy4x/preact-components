import { assertEquals } from "@std/assert"
import { runWithDeadlines, type SpecSteps } from "./spec-deadline.ts"

const LIMITS = { runMs: 5, closeMs: 5 }

/** A promise that never settles, for a browser call that stalls. */
const never = <T>() => new Promise<T>(() => {})

/** Steps over a fake context that open, run and close at once, counting each call. */
function steps(overrides: Partial<SpecSteps<string>> = {}) {
  const calls = { run: 0, close: 0, closeFailed: [] as unknown[] }
  const all: SpecSteps<string> = {
    open: () => Promise.resolve("context"),
    run: () => {
      calls.run++
      return Promise.resolve("evidence")
    },
    close: () => {
      calls.close++
      return Promise.resolve()
    },
    closeFailed: (error) => calls.closeFailed.push(error),
    ...overrides,
  }
  return { all, calls }
}

Deno.test("passes with the spec's evidence when every step is prompt", async () => {
  const { all, calls } = steps()
  assertEquals(await runWithDeadlines(all, LIMITS), { ok: true, detail: "evidence" })
  assertEquals(calls.close, 1)
})

Deno.test("fails naming the open step when opening the context stalls", async () => {
  const { all, calls } = steps({ open: never })
  assertEquals(await runWithDeadlines(all, LIMITS), {
    ok: false,
    detail: "opening the context stalled after 5ms",
  })
  assertEquals(calls.run, 0)
})

Deno.test("closes a context that opens after the deadline when it arrives", async () => {
  let open = (_context: string) => {}
  const { all, calls } = steps({ open: () => new Promise((resolve) => open = resolve) })
  const result = await runWithDeadlines(all, LIMITS)
  assertEquals(result.ok, false)
  assertEquals(calls.close, 0)
  open("late")
  await new Promise((resolve) => setTimeout(resolve, 0))
  assertEquals(calls.close, 1)
  assertEquals(calls.run, 0, "a late context runs nothing")
})

Deno.test("fails with no result when the spec itself stalls", async () => {
  const { all, calls } = steps({ run: never })
  assertEquals(await runWithDeadlines(all, LIMITS), { ok: false, detail: "no result after 5ms" })
  assertEquals(calls.close, 1)
})

Deno.test("a stalled spec names its own latest operation even with another spec running", async () => {
  const runs = ["English", "Arabic"].map((language) => {
    const { all } = steps({
      run: (_, operation) => {
        operation("opening the menu")
        operation(`axe in ${language}`)
        return never<void>()
      },
    })
    return runWithDeadlines(all, LIMITS)
  })
  assertEquals(await Promise.all(runs), [
    { ok: false, detail: "axe in English: no result after 5ms" },
    { ok: false, detail: "axe in Arabic: no result after 5ms" },
  ])
})

Deno.test("names the operation and keeps the browser error and call log", async () => {
  const { all } = steps({
    run: (_, operation) => {
      operation("loading the CSP page")
      return Promise.reject(new Error("page.goto: Timeout\n  waiting for load"))
    },
  })
  assertEquals(await runWithDeadlines(all, LIMITS), {
    ok: false,
    detail: "loading the CSP page: page.goto: Timeout waiting for load",
  })
})

Deno.test("fails naming the close step when closing the context stalls", async () => {
  const { all } = steps({ close: never })
  assertEquals(await runWithDeadlines(all, LIMITS), {
    ok: false,
    detail: "closing the context stalled after 5ms",
  })
})

Deno.test("keeps the spec's failure when closing its context also stalls", async () => {
  const { all } = steps({ run: () => Promise.reject(new Error("boom")), close: never })
  assertEquals(await runWithDeadlines(all, LIMITS), {
    ok: false,
    detail: "boom; closing the context stalled after 5ms",
  })
})

Deno.test("reports a close that rejects and keeps the spec's result", async () => {
  const error = new Error("gone")
  const { all, calls } = steps({ close: () => Promise.reject(error) })
  assertEquals(await runWithDeadlines(all, LIMITS), { ok: true, detail: "evidence" })
  assertEquals(calls.closeFailed, [error])
})
