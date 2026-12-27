/**
 * The setup `docs/app-checks.md` gives an app for `playwright.config.ts`, loaded by Playwright.
 *
 * Importing `playwrightBaseConfig` in a Deno test proves nothing about that file: Playwright loads
 * its configuration with its own loader, which finds only packages in `node_modules`, and the
 * documented import once failed there while every Deno test passed. So this test takes the two
 * blocks from the docs as they are written (`deno.jsonc`, `playwright.config.ts`), puts
 * them in an empty folder with two spec files, and runs `playwright test --list` on it, the way an
 * app's `e2e` task starts Playwright.
 *
 * It installs the published package the docs name, not this checkout, so it needs the network
 * (`publishedManifest` says what it does while that version waits for its tag). Each transient
 * download failure gets one retry within the same deadline. It runs with a bare
 * `-A`, as an app's `e2e` task does: Playwright 1.64 reads `/proc/sys/fs/binfmt_misc/WSLInterop`
 * when it loads, and Deno allows that path only when no permission is denied, so `--deny-run`
 * would fail the run before it lists anything.
 *
 * Runs on its own in the root `test` task, with `--allow-run=deno`, `--allow-write` for the
 * folder and `--allow-net=jsr.io` to ask JSR which versions it has.
 */

import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { join } from "@std/path"
import { readConfig } from "../infra/scripts/workspace.ts"

const DOCS = new URL("../docs/app-checks.md", import.meta.url)
const RELEASING = new URL("../playwright/deno.json", import.meta.url)

/** How long the install and the listing may take together before the run is killed. */
const DEADLINE_MS = 240_000

/**
 * The body of the fenced block in the docs whose first line is `marker`, that line included.
 *
 * @throws When the docs hold no such block, so a renamed block fails instead of testing nothing.
 */
function docsBlock(docs: string, marker: string): string {
  for (const match of docs.matchAll(/```[a-z]*\n([\s\S]*?)```/g)) {
    if (match[1].startsWith(`${marker}\n`)) return match[1]
  }
  throw new Error(`docs/app-checks.md has no code block that starts with "${marker}"`)
}

/**
 * The docs' `deno.jsonc` block, with its `preact-playwright` pin moved to JSR's latest version
 * when it names the version this checkout releases and JSR does not have it yet.
 *
 * A release bump names the new version in the docs before the tag publishes it, so without this
 * the bump pull request, `main` and the tag build itself fail here. Any other unpublished version
 * stays as written and fails the install.
 *
 * @throws When the block pins no `preact-playwright` version.
 */
async function publishedManifest(
  manifest: string,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<string> {
  const pin = /"npm:@jsr\/spy4x__preact-playwright@([0-9.]+)"/.exec(manifest)
  if (!pin) throw new Error("the docs' deno.jsonc block pins no preact-playwright version")
  if (pin[1] !== (await readConfig(RELEASING)).version) return manifest
  for (let attempt = 1;; attempt++) {
    signal.throwIfAborted()
    try {
      const response = await request("https://jsr.io/@spy4x/preact-playwright/meta.json", {
        signal,
      })
      if (!response.ok) {
        await response.body?.cancel()
        const { status } = response
        if (attempt === 1 && (status === 408 || status === 429 || status >= 500)) continue
        throw new Error(`JSR answered ${status} for preact-playwright`)
      }
      const meta: { latest: string; versions: Record<string, unknown> } = await response.json()
      if (pin[1] in meta.versions) return manifest
      return manifest.replace(pin[0], pin[0].replace(pin[1], meta.latest))
    } catch (error) {
      if (attempt !== 1 || !(error instanceof Error && interruptedDownload.test(error.message))) {
        throw error
      }
    }
  }
}

const interruptedDownload =
  /error sending request|error reading a body from connection|connection reset|timed out|unexpected eof/i

/** What one `playwright test --list` run printed. */
interface Listing {
  /** The exit code; `0` when Playwright loaded the configuration and found the specs. */
  code: number
  /** Standard output and standard error, in that order. */
  output: string
}

/**
 * Write the docs' setup and two spec files into a new folder and list the tests through
 * Playwright.
 *
 * @param config The text of `playwright.config.ts`.
 */
async function listThroughPlaywright(docs: string, config: string): Promise<Listing> {
  const signal = AbortSignal.timeout(DEADLINE_MS)
  const manifest = await publishedManifest(docsBlock(docs, "// deno.jsonc"), signal)
  const version = /"npm:@playwright\/test@([0-9.]+)"/.exec(manifest)?.[1]
  if (!version) throw new Error("the docs' deno.jsonc block pins no @playwright/test version")

  const folder = await Deno.makeTempDir({ prefix: "playwright-config-" })
  try {
    await Deno.writeTextFile(join(folder, "deno.jsonc"), manifest)
    await Deno.writeTextFile(join(folder, "playwright.config.ts"), config)
    await Deno.mkdir(join(folder, "e2e"))
    const spec = `import { test } from "@playwright/test"\ntest("is listed", () => {})\n`
    // The shared `testMatch` takes the first file and leaves the second.
    await Deno.writeTextFile(join(folder, "e2e", "listed.e2e.ts"), spec)
    await Deno.writeTextFile(join(folder, "e2e", "left-out.spec.ts"), spec)

    return await runListing(signal, async () => {
      const { code, stdout, stderr } = await new Deno.Command("deno", {
        args: ["run", "-A", `npm:playwright@${version}`, "test", "--list"],
        cwd: folder,
        env: { NO_COLOR: "1" },
        signal,
      }).output()
      const decoder = new TextDecoder()
      return { code, output: decoder.decode(stdout) + decoder.decode(stderr) }
    })
  } finally {
    await Deno.remove(folder, { recursive: true })
  }
}

/** A broken config or spec must fail on the first run, even if it mentions a network error. */
async function runListing(signal: AbortSignal, run: () => Promise<Listing>): Promise<Listing> {
  signal.throwIfAborted()
  const result = await run()
  if (
    result.code === 0 || !result.output.includes("Failed caching npm package") ||
    !interruptedDownload.test(result.output)
  ) return result
  signal.throwIfAborted()
  return run()
}

describe("Playwright downloads", () => {
  const interrupted = "Failed caching npm package: error reading a body from connection"
  const signal = new AbortController().signal
  const manifest = async () =>
    `"npm:@jsr/spy4x__preact-playwright@${(await readConfig(RELEASING)).version}"`

  it("lists after an interrupted npm download and returns the last result", async () => {
    for (
      const last of [{ code: 0, output: "listed" }, { code: 1, output: interrupted + " again" }]
    ) {
      let calls = 0
      const result = await runListing(
        signal,
        () => Promise.resolve(++calls === 1 ? { code: 1, output: interrupted } : last),
      )
      expect(result).toEqual(last)
      expect(calls).toBe(2)
    }
  })

  it("runs once on success, broken imports and unrelated failures", async () => {
    for (
      const result of [
        { code: 0, output: interrupted },
        { code: 1, output: "Cannot find module" },
        { code: 1, output: "Failed caching npm package: permission denied" },
        { code: 1, output: "error reading a body from connection" },
      ]
    ) {
      let calls = 0
      expect(
        await runListing(signal, () => {
          calls++
          return Promise.resolve(result)
        }),
      ).toEqual(result)
      expect(calls).toBe(1)
    }
  })

  it("keeps the latest-version fallback after an interrupted metadata download", async () => {
    for (
      const first of [
        () => Promise.reject(new TypeError("error sending request for url")),
        () => new Response(null, { status: 408 }),
        () => new Response(null, { status: 429 }),
        () => new Response(null, { status: 503 }),
        () =>
          new Response(
            new ReadableStream({
              start(controller) {
                controller.error(new TypeError("error reading a body from connection"))
              },
            }),
          ),
      ]
    ) {
      let calls = 0
      const result = await publishedManifest(
        await manifest(),
        signal,
        async () =>
          ++calls === 1 ? await first() : Response.json({ latest: "0.0.1", versions: {} }),
      )
      expect(result).toBe('"npm:@jsr/spy4x__preact-playwright@0.0.1"')
      expect(calls).toBe(2)
    }
  })

  it("requests published metadata and unrelated failures only once", async () => {
    const pin = await manifest()
    const version = String((await readConfig(RELEASING)).version)
    let calls = 0
    expect(
      await publishedManifest(pin, signal, () => {
        calls++
        return Promise.resolve(Response.json({ latest: "0.0.1", versions: { [version]: {} } }))
      }),
    ).toBe(pin)
    expect(calls).toBe(1)
    await expect(publishedManifest(pin, signal, () => {
      calls++
      return Promise.reject(new TypeError("invalid URL"))
    })).rejects.toThrow("invalid URL")
    expect(calls).toBe(2)
  })

  it("reports the last registry error and never retries permanent errors", async () => {
    for (const status of [503, 404]) {
      let calls = 0
      const result = publishedManifest(
        await manifest(),
        signal,
        () => Promise.resolve(new Response(null, { status: ++calls === 1 ? status : 502 })),
      )
      await expect(result).rejects.toThrow(`JSR answered ${status === 503 ? 502 : 404}`)
      expect(calls).toBe(status === 503 ? 2 : 1)
    }
  })

  it("stops both downloads when their deadline expires", async () => {
    const deadline = new AbortController()
    let calls = 0
    await expect(publishedManifest(await manifest(), deadline.signal, () => {
      calls++
      deadline.abort()
      return Promise.resolve(new Response(null, { status: 503 }))
    })).rejects.toThrow()
    await expect(runListing(deadline.signal, () => {
      calls++
      return Promise.resolve({ code: 0, output: "" })
    })).rejects.toThrow()
    expect(calls).toBe(1)
    const running = new AbortController()
    await expect(runListing(running.signal, () => {
      calls++
      running.abort()
      return Promise.resolve({ code: 1, output: interrupted })
    })).rejects.toThrow()
    expect(calls).toBe(2)
  })
})

describe("the Playwright setup in docs/app-checks.md", () => {
  it("loads through Playwright and lists the spec the shared options match", async () => {
    const docs = await Deno.readTextFile(DOCS)
    const { code, output } = await listThroughPlaywright(
      docs,
      docsBlock(docs, "// playwright.config.ts"),
    )

    expect(output).toContain("Total: 1 test in 1 file")
    expect(output).toMatch(/\[chromium\] › .*listed\.e2e\.ts.* › is listed/)
    expect(output).not.toContain("left-out.spec.ts")
    expect(code).toBe(0)
  })
})
