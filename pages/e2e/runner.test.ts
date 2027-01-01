import { assertEquals } from "@std/assert"
import type { Browser, ConsoleMessage } from "playwright-core"
import { abortedResource, loadSpecs, runSpec, type Spec } from "./runner.ts"
import { specs as pricing } from "./ui/pricing-table.spec.ts"
import { specs as storefront } from "./ui/storefront.spec.ts"

Deno.test("a changed spec file does not exclude other specs from a pull request", async () => {
  const event = Deno.env.get("CI_PIPELINE_EVENT")
  const files = Deno.env.get("CI_PIPELINE_FILES")
  try {
    Deno.env.set("CI_PIPELINE_EVENT", "pull_request")
    Deno.env.set("CI_PIPELINE_FILES", '["pages/e2e/ui/pricing-table.spec.ts"]')
    const specs = await loadSpecs()
    for (const spec of [...pricing, ...storefront]) assertEquals(specs.includes(spec), true)
  } finally {
    if (event === undefined) Deno.env.delete("CI_PIPELINE_EVENT")
    else Deno.env.set("CI_PIPELINE_EVENT", event)
    if (files === undefined) Deno.env.delete("CI_PIPELINE_FILES")
    else Deno.env.set("CI_PIPELINE_FILES", files)
  }
})

/** Emit an exception during navigation and console messages during the spec. */
async function run(
  exception: string | string[],
  errors: string[],
  reject = false,
  expected: Pick<Spec, "expectedConsoleError" | "expectedPageError"> = {},
  args: string[] = [],
) {
  const listeners = new Map<string, (value: object) => void>()
  const page = {
    on: listeners.set.bind(listeners),
    addInitScript: () => ({ dispose() {} }),
    goto() {
      for (const text of [exception].flat()) {
        if (text) listeners.get("pageerror")?.(new Error(text))
      }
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
    ...expected,
    run() {
      const log = listeners.get("console")
      log?.({ type: () => "warning", text: () => "warning" })
      for (const text of errors) {
        log?.({ type: () => "error", text: () => text, args: () => args })
      }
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
  const expected = {
    expectedConsoleError: (message: ConsoleMessage) => message.text() === "injected",
  }
  assertEquals(await run("", ["injected", "broken"], false, expected), {
    ok: false,
    detail: "console: broken",
  })
})

Deno.test("only PricingTable failure specs allow the deliberate onChoose exception", async () => {
  const failure = "The demo's onChoose failed on purpose"
  const [spec, switchSpec, hydration, delayed] = pricing
  assertEquals(await run(failure, [], false, delayed), { ok: true, detail: "evidence" })
  assertEquals(await run(failure, [], false, hydration), {
    ok: false,
    detail: `exception: ${failure}`,
  })
  assertEquals(await run(failure, [], false, spec), { ok: true, detail: "evidence" })
  assertEquals(await run([failure, failure + "!"], ["broken"], false, spec), {
    ok: false,
    detail: `exception: ${failure}!; console: broken`,
  })
  assertEquals(await run(failure, [], false, switchSpec), {
    ok: false,
    detail: `exception: ${failure}`,
  })
})

Deno.test("only LookTile's CSP spec allows Chromium's inline style diagnostic", async () => {
  const [spec, story] = storefront
  const style = "Applying inline style violates the following Content Security Policy directive " +
    "'style-src 'self''. Either the 'unsafe-inline' keyword, a hash ('sha256-...'), " +
    "or a nonce ('nonce-...') is required to enable inline execution. The action has been blocked."
  const other = style.replace("style-src", "style-src-attr")
  assertEquals(await run("", [style], false, spec), { ok: true, detail: "evidence" })
  assertEquals(await run("", [style, other, "broken"], false, spec), {
    ok: false,
    detail: `console: ${other}; console: broken`,
  })
  const failure = { ok: false, detail: `console: ${style}` }
  assertEquals(await run("", [style], false, spec, [style]), failure)
  assertEquals(await run("", [style], false, story), failure)
})

Deno.test("a rejected spec keeps its own failure", async () => {
  assertEquals(await run("effect", ["broken"], true), { ok: false, detail: "assertion" })
})
