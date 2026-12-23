/**
 * Runs the Playwright specs under `pages/e2e/` as the `e2e` block of `verify`'s browser phase.
 *
 * Playwright attaches to the Chromium `verify.ts` already launched instead of starting its own, so
 * there is one browser discovery, one set of launch flags and one teardown: `verify` kills the
 * browser on a failure, a deadline and a signal, and every page a spec opened dies with it. Each
 * spec gets a fresh browser context on the page it names, already hydrated, and records exactly one
 * check through the same `check` the DevTools blocks use. Four specs run at once (#696).
 *
 * @module
 */
import type { Browser, ConsoleMessage, Page } from "playwright-core"
import { type GuidePageId } from "@spy4x/preact-ui-guide/registry"
import { pageHref } from "@spy4x/preact-ui-guide/routes"
import { check, describeError } from "../checks/harness.ts"
import { LOCAL_MAP_TILES_FLAG } from "../src/site.ts"
import { entryPoints, memberConfig, ROOT, workspaceMembers } from "../../infra/scripts/workspace.ts"
import { prSpecs, type Repository } from "./select.ts"
import { runInOrder } from "./ordered-pool.ts"
import { runWithDeadlines, type SpecResult } from "./spec-deadline.ts"

/** One browser check written with Playwright. */
export interface Spec {
  /** What the spec proves, in the present tense; it is the name of the recorded check. */
  name: string
  /** The guide page the spec starts on. */
  pageId: GuidePageId
  /** The palette the page is drawn in; light when left out. */
  colorScheme?: "light" | "dark"
  /** Recognise only the console errors this spec deliberately triggers. */
  expectedConsoleError?: (message: ConsoleMessage) => boolean
  /** Exact message of an exception this spec deliberately triggers. */
  expectedPageError?: string
  /**
   * Drives the page and throws when the behaviour does not hold.
   *
   * Call operation before a step to name it in errors and deadline failures.
   *
   * @returns Evidence printed next to the check's name, if any.
   */
  run: (page: Page, operation: (name: string) => void) => Promise<string | void>
}

/** Chromium reports a route the spec aborted with no console arguments. */
export function abortedResource(message: ConsoleMessage, url: RegExp): boolean {
  return message.args().length === 0 &&
    message.text() === "Failed to load resource: net::ERR_FAILED" &&
    url.test(message.location().url)
}

/** Where the specs run: the browser and the preview server `verify` started. */
export interface E2eTarget {
  /** Absolute URL of the guide on the local preview server. */
  url: string
  /** Chromium's remote debugging port. */
  port: number
  /** `--cpu-throttle`'s rate; 1 when the page runs at full speed. */
  cpuThrottle: number
}

/** How long a locator waits for its element before the spec fails, at full speed. */
const ACTION_TIMEOUT_MS = 20_000
/**
 * How long a navigation may take, at full speed. Longer than a locator's wait: on a loaded CI host
 * a guide page's `load` event has taken over 10 seconds, which failed specs before they began.
 */
const NAVIGATION_TIMEOUT_MS = 30_000
/**
 * How long one spec may take, at full speed. Below `verify`'s 150-second stall limit, so a spec
 * that hangs is reported under its own name rather than as a stalled phase. 60 seconds and a
 * locator's 10 failed passing specs on CI agents with a load of 20 to 40 (#979).
 */
const SPEC_TIMEOUT_MS = 120_000

/** Read every module and package entry the import graph needs. */
async function readRepository(): Promise<Repository> {
  const sources = new Map<string, string>()
  const packages = new Map<string, string>()
  const read = async (directory: string) => {
    for await (const { name, isDirectory } of Deno.readDir(new URL(`${directory}/`, ROOT))) {
      const path = `${directory}/${name}`
      if (isDirectory) await read(path)
      else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) {
        // Of the runner's own files only the specs count: a change to another one runs every spec.
        if (path.startsWith("pages/e2e/") && !name.endsWith(".spec.ts")) continue
        sources.set(path, await Deno.readTextFile(new URL(path, ROOT)))
      }
    }
  }
  for (const member of await workspaceMembers()) {
    if (member === "pages") continue
    await read(member)
    for (const { subpath, href } of await entryPoints(await memberConfig(member))) {
      packages.set(`@spy4x/preact-${member}${subpath.slice(1)}`, href.slice(ROOT.href.length))
    }
  }
  await read("pages/src")
  await read("pages/e2e")
  return { sources, packages }
}

/**
 * Read every spec out of every `*.spec.ts` file in this directory, in file-name order, and print
 * how many of them the run keeps and why.
 *
 * The directory is the list: a spec file cannot exist and be left out of a run. A spec file that
 * does not export a `specs` list with at least one spec is an error rather than an empty file,
 * because it would otherwise look covered and run nothing.
 *
 * @param shards Total shard count. Omit it to run every spec.
 * @returns All specs, narrowed only for a sharded pull-request run ({@link prSpecs}).
 * @throws When a spec file exports no `specs` list, or an empty one.
 */
export async function loadSpecs(shards?: number): Promise<Spec[]> {
  const directory = new URL("./", import.meta.url)
  const files: string[] = []
  for await (const entry of Deno.readDir(directory)) {
    if (entry.isFile && entry.name.endsWith(".spec.ts")) files.push(entry.name)
  }
  const byPath = new Map<string, readonly Spec[]>()
  for (const file of files.sort()) {
    const module: { specs?: unknown; specsByFile?: Readonly<Record<string, readonly Spec[]>> } =
      await import(new URL(file, directory).href)
    if (!Array.isArray(module.specs) || module.specs.length === 0) {
      throw new Error(`pages/e2e/${file} exports no \`specs\` list with a spec in it`)
    }
    if (module.specsByFile) {
      for (const [name, specs] of Object.entries(module.specsByFile)) {
        byPath.set(`pages/e2e/ui/${name}.spec.ts`, specs)
      }
    } else byPath.set(`pages/e2e/${file}`, module.specs as Spec[])
  }
  const { specs, reason } = await prSpecs(
    byPath,
    shards,
    Deno.env.get("CI_PIPELINE_EVENT"),
    Deno.env.get("CI_PIPELINE_FILES"),
    readRepository,
  )
  console.log(`e2e specs chosen: ${reason}`)
  return specs
}

/**
 * How many specs run at once, each in its own context. Most of a spec's time is spent loading and
 * hydrating its page (#696): about 3.4 of 6.6 seconds at a load average of 20 to 31, one at a
 * time. Four at once cut the part from over 900s to under 400s there. Four is also the core count
 * of a GitHub runner, so CI gains as well, and a single spec still has its 120 seconds of room.
 */
const CONTEXTS = 4

/**
 * Run every spec in its own browser context, {@link CONTEXTS} at a time, and record one check for
 * each, in spec order.
 *
 * Specs share nothing but the browser: each gets a context of its own, so its cookies, storage,
 * service workers, viewport and emulated media are gone when it ends, whichever specs run beside
 * it. Checks are recorded in spec order whichever finishes first, so the report reads the same on
 * every run; a finished check waits for the ones before it at most one spec's limit, which stays
 * under `verify`'s stall limit. A spec that throws or outlives its deadline is one failed check;
 * the specs after it still run. Closing the context is what ends a spec that hangs: every call
 * still waiting on it rejects.
 *
 * @param target The browser and server to run against.
 * @param specs The specs, in run order.
 * @throws When Playwright cannot attach to the browser; `verify` reports the block as stopped.
 */
export async function runSpecs(target: E2eTarget, specs: readonly Spec[]): Promise<void> {
  // Importing Playwright needs system access the unit tests of runSpec don't have.
  const { chromium } = await import("playwright-core")
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${target.port}`, {
    timeout: ACTION_TIMEOUT_MS,
  })
  try {
    await runInOrder(
      specs,
      CONTEXTS,
      (spec) => runSpec(browser, target, spec),
      (result, spec) => check(spec.name, result.ok, result.detail),
    )
  } finally {
    // Detaches Playwright; the browser itself is `verify`'s to stop.
    await browser.close().catch((error) =>
      console.error(`e2e: detaching Playwright failed: ${describeError(error)}`)
    )
  }
}

/**
 * Run one spec in a browser context of its own, opened for it and closed after it. Opening the
 * context and running the spec share the spec's deadline; closing it has a locator's.
 *
 * @returns The spec's check; never rejects.
 */
export function runSpec(browser: Browser, target: E2eTarget, spec: Spec): Promise<SpecResult> {
  return runWithDeadlines({
    open: async () => {
      const context = await browser.newContext({ colorScheme: spec.colorScheme ?? "light" })
      context.setDefaultTimeout(ACTION_TIMEOUT_MS * target.cpuThrottle)
      context.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT_MS * target.cpuThrottle)
      return context
    },
    run: async (context, operation) => {
      operation("configuring local map tiles")
      // The same switch `verify` sets for its own page: the Map card draws a local tile.
      await context.addInitScript(`globalThis.${LOCAL_MAP_TILES_FLAG} = true`)
      operation("opening the page")
      const page = await context.newPage()
      const errors = new Set<string>()
      page.on("pageerror", (error) => {
        if (error.message !== spec.expectedPageError) errors.add(`exception: ${error.message}`)
      })
      page.on("console", (message) => {
        if (message.type() === "error" && !spec.expectedConsoleError?.(message)) {
          errors.add(`console: ${message.text()}`)
        }
      })
      if (target.cpuThrottle > 1) {
        operation("configuring CPU throttling")
        const session = await context.newCDPSession(page)
        await session.send("Emulation.setCPUThrottlingRate", { rate: target.cpuThrottle })
      }
      // Hydrate the real catalogue, but skip layout of the thousands of nodes the first
      // route immediately removes. Only the initial navigation belongs to the runner:
      // specs that reload to measure the prerendered guide must see it normally.
      operation("installing the guide setup script")
      const setup = await page.addInitScript(() => {
        if (globalThis.self !== globalThis.top) return
        const sheet = new CSSStyleSheet()
        sheet.replaceSync('[data-guide-page="all"] { display: none !important }')
        document.adoptedStyleSheets.push(sheet)
      })
      operation("navigating to the guide")
      await page.goto(target.url + pageHref(spec.pageId))
      operation("removing the guide setup script")
      await setup.dispose()
      operation("waiting for hydration")
      await page.locator(`html[data-hydrated="true"]`).waitFor()
      // Not the page's own `data-guide-page`: it is drawn before the effects of the cards on it
      // run, and a key pressed in between reaches no listener (#1544).
      operation("waiting for the guide page effects")
      await page.locator(`html[data-shown-page="${spec.pageId}"]`).waitFor({ state: "attached" })
      operation("")
      const detail = await spec.run(page, operation)
      if (errors.size) throw new Error([...errors].join("; "))
      return detail
    },
    close: (context) => context.close(),
    closeFailed: (error) =>
      console.error(`e2e: closing the context of "${spec.name}" failed: ${describeError(error)}`),
  }, {
    runMs: SPEC_TIMEOUT_MS * target.cpuThrottle,
    closeMs: ACTION_TIMEOUT_MS * target.cpuThrottle,
  })
}
