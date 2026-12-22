import { assertEquals } from "@std/assert"
import type { Browser, ConsoleMessage } from "playwright-core"
import { abortedResource, runSpec, type Spec } from "./runner.ts"

/** Emit an exception during navigation and console messages during the spec. */
async function run(
  exception: string,
  errors: string[],
  reject = false,
  expectedConsoleError?: Spec["expectedConsoleError"],
) {
  const listeners = new Map<string, (value: object) => void>()
  const page = {
    on: listeners.set.bind(listeners),
    addInitScript: () => ({ dispose() {} }),
    goto() {
      if (exception) listeners.get("pageerror")?.(new Error(exception))
    },
    locator: () => ({ waitFor() {} }),
  }
  let closed = 0
  const browser: unknown = {
    newContext: () => ({
      setDefaultTimeout() {},
      setDefaultNavigationTimeout() {},
      addInitScript() {},
      newPage: () => page,
      close: () => Promise.resolve(closed++),
    }),
  }
  const target = { url: "http://localhost", port: 80, cpuThrottle: 1 }
  const result = await runSpec(browser as Browser, target, {
    name: "demo",
    pageId: "system",
    expectedConsoleError,
    run() {
      const log = listeners.get("console")
      log?.({ type: () => "warning", text: () => "warning" })
      for (const text of errors) log?.({ type: () => "error", text: () => text })
      return reject ? Promise.reject(new Error("assertion")) : Promise.resolve("evidence")
    },
  })
  assertEquals(closed, 1)
  return result
}

Deno.test("a page exception during navigation fails a passing spec", async () => {
  assertEquals(await run("effect", []), { ok: false, detail: "exception: effect" })
})

Deno.test("console.error alone fails a passing spec", async () => {
  assertEquals(await run("", ["broken"]), { ok: false, detail: "console: broken" })
})

Deno.test("each distinct error appears once and warnings leave other specs alone", async () => {
  assertEquals(await run("effect", ["one", "one", "two"]), {
    ok: false,
    detail: "exception: effect; console: one; console: two",
  })
  assertEquals(await run("", []), { ok: true, detail: "evidence" })
})

Deno.test("a spec can excuse only the resource failure it injected", async () => {
  const failure = "Failed to load resource: net::ERR_FAILED"
  const tile = /\/tile\.png$/
  function matches(url: string, text: string, args: string[]) {
    const message: unknown = { args: () => args, text: () => text, location: () => ({ url }) }
    return abortedResource(message as ConsoleMessage, tile)
  }
  assertEquals(matches("/tile.png", failure, []), true)
  assertEquals(matches("/elsewhere", failure, []), false)
  assertEquals(matches("/tile.png", "broken", []), false)
  assertEquals(matches("/tile.png", failure, [failure]), false)
  const expected = (message: ConsoleMessage) => message.text() === "injected"
  assertEquals(await run("", ["injected", "broken"], false, expected), {
    ok: false,
    detail: "console: broken",
  })
})

Deno.test("a rejected spec keeps its own failure", async () => {
  assertEquals(await run("effect", ["broken"], true), { ok: false, detail: "assertion" })
})
