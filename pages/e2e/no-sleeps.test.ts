import { fromFileUrl, join, relative } from "@std/path"
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"

/**
 * A fixed sleep: `waitForTimeout` with anything but `0`, or `setTimeout(fn, n)` with a non-zero
 * literal or an UPPER_CASE constant. `0` is a yield to the next task, not a sleep.
 */
const SLEEP = /waitForTimeout\(\s*(?!0\s*\))|setTimeout\(\s*\w+\s*,\s*(?!0\s*\))(?:\d|[A-Z_]+\b)/

/** Whether `line` holds a fixed sleep (see {@link SLEEP}). */
function sleeps(line: string): boolean {
  return SLEEP.test(line)
}

/** Every `.ts` file under `directory` that is not a unit test. */
async function specFilesUnder(directory: string): Promise<string[]> {
  const files: string[] = []
  for await (const entry of Deno.readDir(directory)) {
    const path = join(directory, entry.name)
    if (entry.isDirectory) files.push(...await specFilesUnder(path))
    else if (entry.isFile && entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
      files.push(path)
    }
  }
  return files
}

describe("browser specs never sleep a fixed time (#1922)", () => {
  it("flags a non-zero waitForTimeout and a setTimeout of a literal or constant delay", () => {
    for (
      const line of [
        `await page.waitForTimeout(100)`,
        `await page.waitForTimeout(EXPIRY_GRACE_MS / 2)`,
        `await new Promise((resolve) => setTimeout(resolve, 1_000))`,
        `requestAnimationFrame(() => setTimeout(done, 50))`,
        `const settle = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS))`,
      ]
    ) {
      expect(sleeps(line), line).toBe(true)
    }
  })

  it("passes a zero delay, a hold, a locator wait and a timer that is not a sleep", () => {
    for (
      const line of [
        `requestAnimationFrame(() => setTimeout(done, 0))`,
        `setViewportSize: () => page.waitForTimeout(0),`,
        `await hold(1_000)`,
        `await page.locator("#x").waitFor({ timeout: 5_000 })`,
        `clearTimeout(timer)`,
        `await new Promise((resolve) => setTimeout(resolve, delayMs))`,
      ]
    ) {
      expect(sleeps(line), line).toBe(false)
    }
  })

  it("finds no fixed sleep in pages/e2e", async () => {
    const e2e = fromFileUrl(new URL(".", import.meta.url))
    const found: string[] = []
    for (const file of await specFilesUnder(e2e)) {
      const lines = (await Deno.readTextFile(file)).split("\n")
      lines.forEach((line, index) => {
        if (sleeps(line)) found.push(`pages/e2e/${relative(e2e, file)}:${index + 1}`)
      })
    }
    expect(
      found,
      "A fixed sleep in a browser spec is too short on a loaded host and wasted time on an idle " +
        "one. Wait for the state with a locator or poll from checks/harness.ts; for a " +
        `"nothing happens" wait use hold from checks/harness.ts. Found: ${found.join(", ")}`,
    ).toEqual([])
  })
})
