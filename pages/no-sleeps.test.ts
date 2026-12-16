import { fromFileUrl, join, relative } from "@std/path"
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"

/**
 * The helpers that own a wait, exempt by name: `hold` and `poll` in `checks/harness.ts`, the
 * page-side `PAGE_UNTIL` that `pageUntilSource` builds, and `holdsFor` in `checks/ui/shared.ts`,
 * which samples a condition across a window that times a component's own timer and so must not
 * grow with the load. Everything else calls them.
 */
const HELPERS = new Set(["hold", "poll", "pageUntilSource", "holdsFor"])

/** A call that can sleep, and which of its arguments is the delay. */
const SLEEP_CALL = /\b(setTimeout|waitForTimeout|delay)\(/g
const DELAY_ARGUMENT: Record<string, number> = { setTimeout: 1, waitForTimeout: 0, delay: 0 }

/**
 * A fixed delay: an argument that starts with a non-zero number literal or an UPPER_CASE constant.
 * `0` is a yield to the next task, not a sleep; a lowercase or computed delay (`timeoutMs`,
 * `${holdMs(50)}`, `Math.max(…)`) is a deadline or a scaled wait.
 */
const FIXED_DELAY = /^(?!0$)(?:\d|[A-Z_][A-Z0-9_]*\b)/

/**
 * The arguments of the call whose opening parenthesis is at `open`, split on top-level commas.
 * Brackets of every kind count, so a callback body or a `${…}` inside a template does not end it.
 */
function callArguments(source: string, open: number): string[] {
  const parts: string[] = []
  let depth = 0
  let start = open + 1
  for (let index = open; index < source.length; index++) {
    const char = source[index]
    if ("([{".includes(char)) depth++
    else if (")]}".includes(char)) depth--
    if (depth === 0 || (depth === 1 && char === ",")) {
      parts.push(source.slice(start, index).trim())
      start = index + 1
      if (depth === 0) break
    }
  }
  return parts
}

/** Where the bodies of the {@link HELPERS} declared in `source` start and end. */
function helperBodies(source: string): Array<[number, number]> {
  const bodies: Array<[number, number]> = []
  for (const match of source.matchAll(/\bfunction\s+(\w+)\s*\(/g)) {
    if (!HELPERS.has(match[1])) continue
    const parameters = match.index + match[0].length - 1
    const afterParameters = parameters + callArguments(source, parameters).join(",").length + 2
    const body = source.indexOf("{", afterParameters)
    bodies.push([body, body + callArguments(source, body).join(",").length + 2])
  }
  return bodies
}

/** The 1-based lines of `source` where a fixed sleep starts, outside the {@link HELPERS}. */
function fixedSleeps(source: string): number[] {
  const bodies = helperBodies(source)
  const lines: number[] = []
  for (const match of source.matchAll(SLEEP_CALL)) {
    if (bodies.some(([start, end]) => match.index > start && match.index < end)) continue
    // A timer whose handle is kept is a deadline that gets cleared, not a sleep.
    if (source.slice(0, match.index).trimEnd().endsWith("=")) continue
    const open = match.index + match[0].length - 1
    const delay = callArguments(source, open)[DELAY_ARGUMENT[match[1]]] ?? ""
    if (FIXED_DELAY.test(delay)) lines.push(source.slice(0, match.index).split("\n").length)
  }
  return lines
}

/** Every `.ts` file under `directory` that is not a unit test. */
async function sourcesUnder(directory: string): Promise<string[]> {
  const files: string[] = []
  for await (const entry of Deno.readDir(directory)) {
    const path = join(directory, entry.name)
    if (entry.isDirectory) files.push(...await sourcesUnder(path))
    else if (entry.isFile && entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
      files.push(path)
    }
  }
  return files
}

describe("browser specs and checks never sleep a fixed time (#1922, #1937)", () => {
  it("flags a fixed delay in each form the guard knows", () => {
    for (
      const source of [
        "await page.waitForTimeout(100)",
        "await page.waitForTimeout(EXPIRY_GRACE_MS / 2)",
        "await new Promise((resolve) => setTimeout(resolve, 1_000))",
        "requestAnimationFrame(() => setTimeout(done, 50))",
        "const settle = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS))",
        "await new Promise((resolve) => setTimeout(resolve, FOCUS_SETTLE_FLOOR_MS))",
        "new Promise((done) => setTimeout(() => done(), 500))",
        "await delay(500)",
        "devtools.evaluate(`new Promise((done) => setTimeout(done, 1200))`)",
        "function wait() { return new Promise((done) => setTimeout(done, 100)) }",
      ]
    ) {
      expect(fixedSleeps(source), source).toEqual([1])
    }
  })

  it("flags a setTimeout split over lines, on the line where it starts", () => {
    const source = "const a = 1\nsetTimeout(() => {\n  done()\n}, 500)\n"
    expect(fixedSleeps(source)).toEqual([2])
  })

  it("passes a zero delay, a hold, a computed delay, a kept deadline timer and the helpers", () => {
    for (
      const source of [
        "requestAnimationFrame(() => setTimeout(done, 0))",
        "setViewportSize: () => page.waitForTimeout(0),",
        "await delay(0)",
        "await hold(1_000)",
        "devtools.evaluate(`new Promise((done) => setTimeout(done, ${holdMs(50)}))`)",
        "await new Promise((resolve) => setTimeout(resolve, delayMs))",
        "await new Promise((done) => setTimeout(done, Math.max(0, first + 1_000 - Date.now())))",
        'const timer = setTimeout(() => {\n  reject(new Error("late"))\n}, timeoutMs)',
        'const timer = setTimeout(() => reject(new Error("the clip did not pause")), 5_000)',
        'await page.locator("#x").waitFor({ timeout: 5_000 })',
        "clearTimeout(timer)",
        "async function poll(ready: () => Promise<boolean>, ms: number) {\n" +
        "  await new Promise((resolve) => setTimeout(resolve, 100))\n}",
      ]
    ) {
      expect(fixedSleeps(source), source).toEqual([])
    }
  })

  it("finds no fixed sleep in pages/e2e or pages/checks", async () => {
    const pages = fromFileUrl(new URL(".", import.meta.url))
    const found: string[] = []
    for (const directory of ["e2e", "checks"]) {
      for (const file of await sourcesUnder(join(pages, directory))) {
        for (const line of fixedSleeps(await Deno.readTextFile(file))) {
          found.push(`pages/${relative(pages, file)}:${line}`)
        }
      }
    }
    expect(
      found,
      "A fixed sleep in a browser spec or check is too short on a loaded host and wasted time on " +
        "an idle one. Wait for the state with a locator, poll or PAGE_UNTIL from " +
        'checks/harness.ts; for a "nothing happens" wait use hold, or holdMs inside an evaluate. ' +
        `Found: ${found.join(", ")}`,
    ).toEqual([])
  })
})
