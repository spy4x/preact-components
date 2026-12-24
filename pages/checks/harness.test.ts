/**
 * The parts of the run ledger a browser cannot prove: that one package block's throw is contained,
 * that the last line of the report says so, and that `--only`'s block-name selection ({@link
 * selectBlocks}) is what it claims to be.
 *
 * `verify.ts` needs a real browser and seven minutes to answer any of these, which is why the
 * isolation, the summary line and the selection logic live on plain objects and pure functions this
 * file drives with fake blocks in milliseconds — {@link Run} for the first two, {@link selectBlocks}
 * for the third. Every `Run` case here holds one axis still and varies another: where the throwing
 * block sits in the order, how many blocks throw, what kind of value is thrown, and whether the
 * block recorded any checks before it threw.
 */

import { fromFileUrl, join } from "@std/path"
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { stub } from "@std/testing/mock"
import { FakeTime } from "@std/testing/time"
import {
  BlockOutcome,
  blocksThatRan,
  centreInView,
  type CheckBlock,
  connect,
  CONTRAST_HELPERS,
  describeException,
  Devtools,
  DevtoolsClosedError,
  filteredRunLine,
  frameOverviewHydrates,
  hold,
  holdMs,
  linearChannel,
  loadFactor,
  navigateAndHydrate,
  navigateAndLoad,
  openGuidePage,
  PAGE_UNTIL,
  type PageReader,
  PhaseVerdict,
  phaseVerdict,
  pixelContrast,
  poll,
  readFrameScripts,
  readOr,
  relativeLuminance,
  reloadAndHydrate,
  requireCentreInView,
  resolveActiveBlocks,
  ringGapProbePoints,
  Run,
  samePixel,
  scaleTimeout,
  selectBlocks,
  setTimeoutScale,
  settledScroll,
  timeoutScale,
} from "./harness.ts"

/** A block that records one passing check per name it is given and returns. */
function passing(name: string, checkNames: readonly string[] = [name]): CheckBlock<Run> {
  return {
    name,
    run: (run) => {
      for (const checkName of checkNames) run.record(checkName, true)
      return Promise.resolve()
    },
  }
}

/** A block that records nothing and throws `thrown`. */
function throwing(name: string, thrown: unknown): CheckBlock<Run> {
  return {
    name,
    // deno-lint-ignore require-await -- a `throw` in an async body is the rejected promise case.
    run: async () => {
      throw thrown
    },
  }
}

/** A block that records `before` passing checks and then throws. */
function throwingLate(name: string, before: readonly string[]): CheckBlock<Run> {
  return {
    name,
    // deno-lint-ignore require-await -- as above: the rejection has to come from an async call.
    run: async (run: Run) => {
      for (const checkName of before) run.record(checkName, true)
      throw new Error(`${name} gave up`)
    },
  }
}

/** The names of every check the run recorded, in order. */
function recorded(run: Run): string[] {
  return run.checks.map((entry) => entry.name)
}

describe("Run.runBlocks", () => {
  it("runs every later block when the first one throws", async () => {
    const run = new Run()
    await run.runBlocks(
      [throwing("theme", new Error("deliberate")), passing("signals"), passing("ui")],
      run,
    )

    expect(recorded(run)).toEqual([
      "the theme checks ran to completion",
      "signals",
      "ui",
    ])
  })

  it("runs every later block when a middle one throws", async () => {
    const run = new Run()
    await run.runBlocks(
      [passing("theme"), throwing("signals", new Error("deliberate")), passing("ui")],
      run,
    )

    expect(recorded(run)).toEqual([
      "theme",
      "the signals checks ran to completion",
      "ui",
    ])
  })

  it("keeps the earlier blocks' checks when the last one throws", async () => {
    const run = new Run()
    await run.runBlocks(
      [passing("theme"), passing("signals"), throwing("ui", new Error("deliberate"))],
      run,
    )

    expect(recorded(run)).toEqual([
      "theme",
      "signals",
      "the ui checks ran to completion",
    ])
  })

  it("names the package whose checks threw, and only that package", async () => {
    const run = new Run()
    await run.runBlocks([passing("theme"), throwing("signals", new Error("deliberate"))], run)

    const failed = run.checks.filter((entry) => !entry.ok)
    expect(failed).toEqual([
      {
        name: "the signals checks ran to completion",
        ok: false,
        detail: "deliberate (last completed check: theme)",
      },
    ])
  })

  it("keeps the checks a block recorded before it threw", async () => {
    const run = new Run()
    await run.runBlocks(
      [throwingLate("system", ["calendar grid", "lightbox opens"]), passing("ui")],
      run,
    )

    expect(recorded(run)).toEqual([
      "calendar grid",
      "lightbox opens",
      "the system checks ran to completion",
      "ui",
    ])
  })

  it("reports a thrown string the same way as a thrown Error", async () => {
    const run = new Run()
    await run.runBlocks([throwing("icons", "no such element"), passing("ui")], run)

    expect(run.checks[0]).toEqual({
      name: "the icons checks ran to completion",
      ok: false,
      detail: "no such element",
    })
    expect(recorded(run)).toContain("ui")
  })

  it("reports a rejected promise the same way as a throw", async () => {
    const run = new Run()
    const rejecting: CheckBlock<Run> = {
      name: "pages",
      run: () => Promise.reject(new Error("the click never landed")),
    }
    await run.runBlocks([rejecting, passing("ui")], run)

    expect(run.checks[0]).toEqual({
      name: "the pages checks ran to completion",
      ok: false,
      detail: "the click never landed",
    })
    expect(recorded(run)).toContain("ui")
  })

  it("contains two throwing blocks independently", async () => {
    const run = new Run()
    await run.runBlocks(
      [
        throwing("theme", new Error("first")),
        passing("pages"),
        throwing("signals", "second"),
        passing("ui"),
      ],
      run,
    )

    expect(recorded(run)).toEqual([
      "the theme checks ran to completion",
      "pages",
      "the signals checks ran to completion",
      "ui",
    ])
    expect(run.failures()).toBe(2)
  })

  it("records each block's outcome", async () => {
    const run = new Run()
    await run.runBlocks([passing("theme"), throwing("ui", new Error("deliberate"))], run)

    expect([...run.blocks]).toEqual([
      ["theme", BlockOutcome.Completed],
      ["ui", BlockOutcome.StoppedPartWay],
    ])
  })

  it("leaves a committed block that was never reached as never run", async () => {
    const run = new Run()
    run.commit(["theme", "signals", "ui"])
    await run.runBlocks([passing("theme")], run)

    expect([...run.blocks]).toEqual([
      ["theme", BlockOutcome.Completed],
      ["signals", BlockOutcome.NeverRan],
      ["ui", BlockOutcome.NeverRan],
    ])
  })

  it("exposes which block is currently running, and nothing between or after them", async () => {
    const run = new Run()
    const seen: Array<string | undefined> = []
    const watching = (name: string): CheckBlock<Run> => ({
      name,
      run: (ctx) => {
        seen.push(ctx.currentBlock)
        return Promise.resolve()
      },
    })

    expect(run.currentBlock).toBeUndefined()
    await run.runBlocks([watching("theme"), watching("ui")], run)

    expect(seen).toEqual(["theme", "ui"])
    expect(run.currentBlock).toBeUndefined()
  })

  it("still names the block that threw while its recovery runs", async () => {
    const run = new Run()
    let duringRecovery: string | undefined
    await run.runBlocks(
      [throwing("theme", new Error("deliberate")), passing("ui")],
      run,
      (ctx) => {
        duringRecovery = ctx.currentBlock
        return Promise.resolve()
      },
    )

    expect(duringRecovery).toBe("theme")
    expect(run.currentBlock).toBeUndefined()
  })
})

describe("Run.lastCheck", () => {
  it("is undefined before the first check", () => {
    const run = new Run()
    expect(run.lastCheck).toBeUndefined()
  })

  it("is the most recently recorded check", () => {
    const run = new Run()
    run.record("a", true)
    run.record("b", false, "why")

    expect(run.lastCheck).toEqual({ name: "b", ok: false, detail: "why" })
  })
})

describe("Run.sinceProgress", () => {
  /** A run on a clock the test moves by hand. */
  function clocked(): { run: Run; advance: (ms: number) => void } {
    let now = 1_000
    return { run: new Run(() => now), advance: (ms) => now += ms }
  }

  it("counts from the run's creation until something happens", () => {
    const { run, advance } = clocked()
    advance(40)
    expect(run.sinceProgress()).toBe(40)
  })

  it("restarts at every recorded check, passing or failing", () => {
    const { run, advance } = clocked()
    advance(40)
    run.record("a", true)
    expect(run.sinceProgress()).toBe(0)
    advance(15)
    run.record("b", false)
    advance(5)
    expect(run.sinceProgress()).toBe(5)
  })

  it("restarts when a block starts, before it records anything", async () => {
    const { run, advance } = clocked()
    advance(40)
    let seen = -1
    await run.runBlocks([{
      name: "quiet",
      run: () => {
        seen = run.sinceProgress()
        return Promise.resolve()
      },
    }], run)
    expect(seen).toBe(0)
  })

  it("restarts when told to", () => {
    const { run, advance } = clocked()
    advance(40)
    run.noteProgress()
    expect(run.sinceProgress()).toBe(0)
  })
})

describe("phaseVerdict", () => {
  const limits = { stallMs: 90, ceilingMs: 1_000 }

  it("keeps a phase running while checks keep finishing and the ceiling is not reached", () => {
    expect(phaseVerdict(999, 89, limits)).toBe(PhaseVerdict.Running)
  })

  it("stops a phase whose last check is the whole stall limit ago", () => {
    expect(phaseVerdict(100, 90, limits)).toBe(PhaseVerdict.Stalled)
  })

  it("stops a phase that reaches its ceiling while still making progress", () => {
    expect(phaseVerdict(1_000, 0, limits)).toBe(PhaseVerdict.OverCeiling)
  })

  it("reports a stall rather than the ceiling when both are reached", () => {
    expect(phaseVerdict(1_000, 90, limits)).toBe(PhaseVerdict.Stalled)
  })
})

describe("Run.runBlocks recovery", () => {
  it("recovers only after a block that threw", async () => {
    const run = new Run()
    const recovered: number[] = []
    await run.runBlocks(
      [passing("theme"), throwing("signals", new Error("deliberate")), passing("ui")],
      run,
      () => {
        recovered.push(run.checks.length)
        return Promise.resolve()
      },
    )

    expect(recovered).toEqual([2])
  })

  it("keeps running when the recovery itself fails", async () => {
    const run = new Run()
    await run.runBlocks(
      [throwing("theme", new Error("deliberate")), passing("ui")],
      run,
      () => Promise.reject(new Error("the page stopped answering")),
    )

    expect(recorded(run)).toEqual(["the theme checks ran to completion", "ui"])
  })
})

describe("Run.summaryLine", () => {
  it("says every block ran when none was lost", async () => {
    const run = new Run()
    await run.runBlocks([passing("theme", ["a", "b"]), passing("ui", ["c"])], run)

    expect(run.summaryLine()).toBe("3/3 checks passed — all 2 package blocks ran to completion")
  })

  it("names the lost block and marks the totals incomplete", async () => {
    const run = new Run()
    await run.runBlocks(
      [passing("theme", ["a", "b"]), throwing("ui", new Error("deliberate"))],
      run,
    )

    expect(run.summaryLine()).toBe(
      "INCOMPLETE — 2/3 checks passed, but ui stopped part-way; " +
        "the totals count only the checks that ran",
    )
  })

  it("names every lost block when more than one throws", async () => {
    const run = new Run()
    await run.runBlocks(
      [throwing("theme", "first"), passing("pages"), throwing("ui", "second")],
      run,
    )

    expect(run.summaryLine()).toBe(
      "INCOMPLETE — 1/3 checks passed, but theme, ui stopped part-way; " +
        "the totals count only the checks that ran",
    )
  })

  it("separates blocks that stopped part-way from blocks that never ran", async () => {
    const run = new Run()
    run.commit(["theme", "signals", "crud", "ui"])
    await run.runBlocks([passing("theme"), throwing("signals", "gave up")], run)

    expect(run.summaryLine()).toBe(
      "INCOMPLETE — 1/2 checks passed, but signals stopped part-way and crud, ui never ran; " +
        "the totals count only the checks that ran",
    )
  })

  it("marks a phase that died before reaching any block", () => {
    const run = new Run()
    run.commit(["theme", "ui"])
    run.record("a Chromium binary is available for the browser phase", false, "none ran")

    expect(run.summaryLine()).toBe(
      "INCOMPLETE — 0/1 checks passed, but theme, ui never ran; " +
        "the totals count only the checks that ran",
    )
  })

  it("claims no lost block when the run committed to none", () => {
    const run = new Run()
    run.record("stylesheet href is base-prefixed", true)

    expect(run.summaryLine()).toBe("1/1 checks passed — no package blocks were part of this run")
  })
})

describe("Run.reportLines", () => {
  it("prints one line per check, a blank line, then the summary", async () => {
    const run = new Run()
    await run.runBlocks([passing("theme"), throwing("ui", new Error("deliberate"))], run)

    expect(run.reportLines()).toEqual([
      "  ok   theme",
      "  FAIL the ui checks ran to completion — deliberate (last completed check: theme)",
      "",
      "INCOMPLETE — 1/2 checks passed, but ui stopped part-way; " +
      "the totals count only the checks that ran",
    ])
  })
})

describe("selectBlocks", () => {
  it("keeps only the named blocks, in the input list's own order", () => {
    const all = [passing("theme"), passing("icons"), passing("system"), passing("ui")]

    const selection = selectBlocks(all, ["ui", "theme"])

    expect(selection.selected.map((block) => block.name)).toEqual(["theme", "ui"])
    expect(selection.excluded.map((block) => block.name)).toEqual(["icons", "system"])
    expect(selection.unknown).toEqual([])
  })

  it("reports a name that matches no block as unknown, rather than dropping it silently", () => {
    const all = [passing("theme"), passing("ui")]

    const selection = selectBlocks(all, ["ui", "usi"])

    expect(selection.unknown).toEqual(["usi"])
    expect(selection.selected.map((block) => block.name)).toEqual(["ui"])
  })

  it("collapses a name repeated in `only` into one selected block", () => {
    const all = [passing("theme"), passing("ui")]

    const selection = selectBlocks(all, ["ui", "ui"])

    expect(selection.selected.map((block) => block.name)).toEqual(["ui"])
  })

  it("selects nothing, and excludes every block, when `only` is empty", () => {
    const all = [passing("theme"), passing("ui")]

    const selection = selectBlocks(all, [])

    expect(selection.selected).toEqual([])
    expect(selection.excluded.map((block) => block.name)).toEqual(["theme", "ui"])
    expect(selection.unknown).toEqual([])
  })
})

describe("resolveActiveBlocks", () => {
  const all = [passing("theme"), passing("icons"), passing("ui"), passing("e2e")]

  it("returns every block when neither --only nor --except is passed", () => {
    const result = resolveActiveBlocks(all, {})

    expect(result).toEqual({ ok: true, blocks: all })
  })

  it("returns every block except the named ones for --except (#1805)", () => {
    const result = resolveActiveBlocks(all, { except: ["ui", "e2e"] })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.blocks.map((block) => block.name)).toEqual(["theme", "icons"])
    }
  })

  it("returns only the named blocks in original order for --only", () => {
    const result = resolveActiveBlocks(all, { only: ["e2e", "theme"] })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.blocks.map((block) => block.name)).toEqual(["theme", "e2e"])
    }
  })

  it("refuses --only and --except passed together", () => {
    const result = resolveActiveBlocks(all, { only: ["ui"], except: ["e2e"] })

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.check).toBe("--only and --except are not passed together")
    }
  })

  it("refuses an unknown or empty --only list", () => {
    const unknown = resolveActiveBlocks(all, { only: ["bogus"] })
    expect(unknown.ok).toBe(false)
    if (!unknown.ok) {
      expect(unknown.check).toBe("--only names only known package blocks")
      expect(unknown.detail).toContain("bogus")
    }

    const empty = resolveActiveBlocks(all, { only: [] })
    expect(empty.ok).toBe(false)
    if (!empty.ok) {
      expect(empty.check).toBe("--only names at least one known package block")
    }
  })

  it("refuses an unknown, empty, or all-matching --except list", () => {
    const unknown = resolveActiveBlocks(all, { except: ["bogus"] })
    expect(unknown.ok).toBe(false)
    if (!unknown.ok) {
      expect(unknown.check).toBe("--except names only known package blocks, and at least one")
      expect(unknown.detail).toContain("bogus")
    }

    const empty = resolveActiveBlocks(all, { except: [] })
    expect(empty.ok).toBe(false)
    if (!empty.ok) {
      expect(empty.check).toBe("--except names only known package blocks, and at least one")
      expect(empty.detail).toContain("--except was empty")
    }

    const allExcluded = resolveActiveBlocks(all, { except: ["theme", "icons", "ui", "e2e"] })
    expect(allExcluded.ok).toBe(false)
    if (!allExcluded.ok) {
      expect(allExcluded.check).toBe("--except leaves at least one package block to run")
    }
  })
})

describe("blocksThatRan", () => {
  it("leaves out a block that was committed and never ran", () => {
    // A run whose browser never starts commits its blocks and marks each one `NeverRan`; naming
    // those as "ran" printed `FILTERED: ran system` under `system never ran` (found in the review
    // of #254).
    const blocks = new Map([
      ["theme", BlockOutcome.Completed],
      ["system", BlockOutcome.NeverRan],
      ["ui", BlockOutcome.StoppedPartWay],
    ])

    expect(blocksThatRan(blocks)).toEqual(["theme", "ui"])
  })

  it("is empty when every committed block never ran", () => {
    expect(blocksThatRan(new Map([["system", BlockOutcome.NeverRan]]))).toEqual([])
  })
})

describe("filteredRunLine", () => {
  it("names the blocks that ran and the blocks left out", () => {
    const line = filteredRunLine(["theme", "system", "ui"], ["system"])

    expect(line).toBe(
      "FILTERED: ran system, left out theme, ui — not a full run on its own",
    )
  })

  it("reads 'ran (none)' when nothing was committed — not the blocks a bad request named", () => {
    // The exact regression found in the review of #254: an unknown or empty `--only` selection
    // commits nothing, so `ran` here is empty, even though a caller that read the raw `--only`
    // request instead of the committed blocks would have named "system" — `verify --only=system,
    // bogus` printed exactly that before this function existed. `ran` is passed empty here on
    // purpose, standing in for that committed-nothing case, regardless of what a request asked for.
    const line = filteredRunLine(["theme", "system", "ui"], [])

    expect(line).toBe(
      "FILTERED: ran (none), left out theme, system, ui — not a full run on its own",
    )
  })

  it("reads 'left out (none)' when every block ran", () => {
    const line = filteredRunLine(["theme", "ui"], ["theme", "ui"])

    expect(line).toBe(
      "FILTERED: ran theme, ui, left out (none) — not a full run on its own",
    )
  })
})

describe("poll", () => {
  it("stops immediately and rethrows once the predicate reports the connection is closed", async () => {
    // Left to the previous, unconditional `catch { /* retry */ }`, this would instead keep polling
    // for the rest of `timeoutMs` and resolve `false` — a dead browser reported as its own condition
    // never having become true, found in review as a kill mid-run once printing
    // `FAIL Toastr's own timer dismisses a toast`, not a word about the browser that had died.
    const error = new DevtoolsClosedError("the DevTools socket closed")
    let calls = 0

    const result = await poll(() => {
      calls++
      return Promise.reject(error)
    }, 5_000).catch((caught: unknown) => caught)

    expect(result).toBe(error)
    expect(calls).toBe(1)
  })

  it("keeps retrying past an ordinary transient error, until the predicate succeeds", async () => {
    let calls = 0

    const result = await poll(() => {
      calls++
      if (calls === 1) return Promise.reject(new Error("element not there yet"))
      return Promise.resolve(true)
    }, 5_000)

    expect(result).toBe(true)
    expect(calls).toBe(2)
  })

  it("keeps retrying past an ordinary transient error until the deadline, and returns false", async () => {
    let calls = 0

    const result = await poll(() => {
      calls++
      return Promise.reject(new Error("never ready"))
    }, 250)

    expect(result).toBe(false)
    expect(calls).toBeGreaterThan(1)
  })
})

describe("Run.runBlocks — failure detail", () => {
  it("names the last completed check next to the reason, when there was one", async () => {
    const run = new Run()
    await run.runBlocks(
      [passing("theme", ["a", "b"]), throwing("ui", new DevtoolsClosedError("socket closed"))],
      run,
    )

    expect(run.checks.at(-1)).toEqual({
      name: "the ui checks ran to completion",
      ok: false,
      detail: "socket closed (last completed check: b)",
    })
  })

  it("names only the reason when nothing had completed yet", async () => {
    const run = new Run()
    await run.runBlocks([throwing("theme", new Error("no Chromium"))], run)

    expect(run.checks).toEqual([
      { name: "the theme checks ran to completion", ok: false, detail: "no Chromium" },
    ])
  })

  it("does not name a previous block's own failure marker as a completed check", async () => {
    // `lastCheck` (the most recent entry, pass or fail) used to feed this detail directly — found in
    // review: when two blocks throw in a row, the second one's detail named the first block's own
    // "the theme checks ran to completion" — itself recorded with ok: false — as though it were a
    // check that had passed.
    const run = new Run()
    await run.runBlocks(
      [
        throwing("theme", new Error("first failure")),
        throwing("icons", new Error("second failure")),
      ],
      run,
    )

    expect(run.checks).toEqual([
      { name: "the theme checks ran to completion", ok: false, detail: "first failure" },
      { name: "the icons checks ran to completion", ok: false, detail: "second failure" },
    ])
  })

  it("skips a failed block's own marker to find the last check that actually passed", async () => {
    const run = new Run()
    await run.runBlocks(
      [
        passing("theme", ["a"]),
        throwing("icons", new Error("icons died")),
        throwing("ui-guide", new Error("ui-guide died")),
      ],
      run,
    )

    expect(run.checks.at(-1)).toEqual({
      name: "the ui-guide checks ran to completion",
      ok: false,
      detail: "ui-guide died (last completed check: a)",
    })
  })
})

describe("Devtools", () => {
  /** The subset of `WebSocket` `Devtools` actually uses, driven by hand instead of a real socket. */
  class FakeSocket {
    onopen: (() => void) | null = null
    onmessage: ((event: { data: string }) => void) | null = null
    onclose: (() => void) | null = null
    onerror: (() => void) | null = null
    closed = false
    sent: string[] = []
    send(data: string): void {
      this.sent.push(data)
    }
    close(): void {
      this.closed = true
    }
  }

  /** Swaps the global `WebSocket` constructor for one that always hands back `socket`. */
  async function withFakeSocket<T>(socket: FakeSocket, run: () => Promise<T>): Promise<T> {
    const real = globalThis.WebSocket
    Object.defineProperty(globalThis, "WebSocket", {
      configurable: true,
      value: function FakeWebSocketConstructor() {
        return socket
      },
    })
    try {
      return await run()
    } finally {
      Object.defineProperty(globalThis, "WebSocket", { configurable: true, value: real })
    }
  }

  it("fails every pending and future call the moment the socket closes", async () => {
    const socket = new FakeSocket()
    await withFakeSocket(socket, async () => {
      const connecting = Devtools.connect("ws://fake")
      socket.onopen?.()
      const devtools = await connecting

      const pending = devtools.send("Runtime.enable", {})
      socket.onclose?.()

      const pendingOutcome = await pending.catch((error: unknown) => error)
      expect(pendingOutcome).toBeInstanceOf(DevtoolsClosedError)

      // A call made *after* the socket has already closed must fail exactly the same way, not hang
      // waiting for a reply that can never arrive.
      const futureOutcome = await devtools.send("Runtime.enable", {}).catch((error: unknown) =>
        error
      )
      expect(futureOutcome).toBeInstanceOf(DevtoolsClosedError)
    })
  })

  it("gives a call with no budget of its own the session's callTimeoutMs", async () => {
    const socket = new FakeSocket()
    await withFakeSocket(socket, async () => {
      const connecting = Devtools.connect("ws://fake")
      socket.onopen?.()
      const devtools = await connecting
      devtools.callTimeoutMs = 20

      const sent = await devtools.send("Runtime.enable", {}).catch((error: unknown) => error)
      const evaluated = await devtools.evaluate(`1`).catch((error: unknown) => error)

      expect((sent as Error).message).toBe("Runtime.enable did not answer within 20ms")
      expect((evaluated as Error).message).toBe("Runtime.evaluate did not answer within 20ms")
    })
  })

  it("closes the socket when the open times out", async () => {
    const socket = new FakeSocket()
    const outcome = await withFakeSocket(
      socket,
      () => Devtools.connect("ws://fake", 10).catch((error: unknown) => error),
    )

    expect(outcome).toBeInstanceOf(Error)
    expect(socket.closed).toBe(true)
  })

  it("once resolves with the event's own params, not just the fact it arrived", async () => {
    const socket = new FakeSocket()
    await withFakeSocket(socket, async () => {
      const connecting = Devtools.connect("ws://fake")
      socket.onopen?.()
      const devtools = await connecting

      const waiting = devtools.once<{ requestId: string }>("Fetch.requestPaused")
      socket.onmessage?.({
        data: JSON.stringify({ method: "Fetch.requestPaused", params: { requestId: "abc" } }),
      })

      expect(await waiting).toEqual({ requestId: "abc" })
    })
  })

  it("next resolves on the same event once, dropping its params", async () => {
    const socket = new FakeSocket()
    await withFakeSocket(socket, async () => {
      const connecting = Devtools.connect("ws://fake")
      socket.onopen?.()
      const devtools = await connecting

      const waiting = devtools.next("Page.loadEventFired")
      socket.onmessage?.({ data: JSON.stringify({ method: "Page.loadEventFired", params: {} }) })

      expect(await waiting).toBeUndefined()
    })
  })
  it("gives an event wait with no budget of its own the session's callTimeoutMs", async () => {
    const socket = new FakeSocket()
    await withFakeSocket(socket, async () => {
      const connecting = Devtools.connect("ws://fake")
      socket.onopen?.()
      const devtools = await connecting
      devtools.callTimeoutMs = 20

      // Raced against a 1s timer: the old fixed 15s default would also reject with this message
      // in the end, just not in time.
      const within = async (waiting: Promise<unknown>) => {
        let timer: ReturnType<typeof setTimeout> | undefined
        const late = new Promise((done) => {
          timer = setTimeout(() => done("still waiting after 1s"), 1_000)
        })
        try {
          return await Promise.race([
            waiting.catch((error: unknown) => (error as Error).message),
            late,
          ])
        } finally {
          clearTimeout(timer)
        }
      }
      const waited = await within(devtools.next("Page.loadEventFired"))
      const once = await within(devtools.once("Page.loadEventFired"))

      expect(waited).toBe("timed out waiting for Page.loadEventFired")
      expect(once).toBe("timed out waiting for Page.loadEventFired")
    })
  })

  for (const order of ["load first", "response first", "missing load", "navigation error"]) {
    it(`navigateAndHydrate waits for both startup signals: ${order}`, async () => {
      using time = new FakeTime()
      const socket = new FakeSocket()
      await withFakeSocket(socket, async () => {
        const connecting = Devtools.connect("ws://fake")
        socket.onopen?.()
        const devtools = await connecting
        devtools.callTimeoutMs = 200
        const url = "http://localhost/"
        const outcome = navigateAndHydrate(devtools, url).catch((error: Error) => error.message)
        const { id, method, params } = JSON.parse(socket.sent[0])
        expect({ method, params }).toEqual({ method: "Page.navigate", params: { url } })

        const load = { method: "Page.loadEventFired", params: {} }
        const response = order === "navigation error"
          ? { id, error: { message: "refused" } }
          : { id, result: {} }
        const first = order === "load first" ? load : response
        socket.onmessage?.({ data: JSON.stringify(first) })
        await time.tickAsync(1)
        expect(socket.sent).toHaveLength(1)

        if (order === "missing load" || order === "navigation error") {
          // Let the load waiter expire even when navigation already failed.
          await time.tickAsync(200)
          expect(await outcome).toBe(
            order === "missing load" ? "timed out waiting for Page.loadEventFired" : "refused",
          )
          expect(socket.sent).toHaveLength(1)
          return
        }

        socket.onmessage?.({ data: JSON.stringify(first === load ? response : load) })
        socket.onmessage?.({ data: JSON.stringify(load) })
        await time.tickAsync(1)
        expect(socket.sent).toHaveLength(2)
        const read = JSON.parse(socket.sent[1])
        expect(read.method).toBe("Runtime.evaluate")
        socket.onmessage?.({
          data: JSON.stringify({ id: read.id, result: { result: { value: true } } }),
        })
        expect(await outcome).toBe(true)
        expect(socket.sent).toHaveLength(2)
      })
    })
  }

  it("reloadAndHydrate sees a load event that arrives before the reload is answered", async () => {
    const socket = new FakeSocket()
    await withFakeSocket(socket, async () => {
      const connecting = Devtools.connect("ws://fake")
      socket.onopen?.()
      const devtools = await connecting
      devtools.callTimeoutMs = 200

      // Handled at once, so a broken helper fails this test alone instead of the whole file.
      const reloading = reloadAndHydrate(devtools, { timeoutMs: 200 }).then(
        (value) => value,
        (error: Error) => error.message,
      )
      const reload = JSON.parse(socket.sent[0])
      expect(reload.method).toBe("Page.reload")
      socket.onmessage?.({ data: JSON.stringify({ method: "Page.loadEventFired", params: {} }) })
      socket.onmessage?.({ data: JSON.stringify({ id: reload.id, result: {} }) })

      // Answer the hydration read once it is sent.
      const answered = await poll(() => {
        const read = socket.sent.map((data) => JSON.parse(data)).find((message) =>
          message.method === "Runtime.evaluate"
        )
        if (!read) return Promise.resolve(false)
        socket.onmessage?.({
          data: JSON.stringify({ id: read.id, result: { result: { value: true } } }),
        })
        return Promise.resolve(true)
      }, 200)

      expect(answered).toBe(true)
      expect(await reloading).toBe(true)
    })
  })

  /** The first message the fake socket was sent with this method, once one has been. */
  async function sentCommand(
    socket: FakeSocket,
    method: string,
  ): Promise<{ id: number; method: string } | undefined> {
    const find = () => socket.sent.map((data) => JSON.parse(data)).find((m) => m.method === method)
    await poll(() => Promise.resolve(find() !== undefined), 200)
    return find()
  }

  it("navigateAndLoad reloads when the navigation stays in the same document", async () => {
    const socket = new FakeSocket()
    await withFakeSocket(socket, async () => {
      const connecting = Devtools.connect("ws://fake")
      socket.onopen?.()
      const devtools = await connecting
      devtools.callTimeoutMs = 200

      const loading = navigateAndLoad(devtools, "http://localhost/#/ui", 300)
      const navigate = JSON.parse(socket.sent[0])
      expect(navigate.method).toBe("Page.navigate")
      // A same-document navigation: the answer names the frame and no loader.
      socket.onmessage?.({ data: JSON.stringify({ id: navigate.id, result: { frameId: "F" } }) })

      const reload = await sentCommand(socket, "Page.reload")
      expect(reload).toBeDefined()
      socket.onmessage?.({ data: JSON.stringify({ id: reload?.id, result: {} }) })
      socket.onmessage?.({ data: JSON.stringify({ method: "Page.loadEventFired", params: {} }) })

      expect(await loading).toBe(true)
    })
  })

  it("navigateAndLoad does not reload a new document, and sees a load event that comes before the answer", async () => {
    const socket = new FakeSocket()
    await withFakeSocket(socket, async () => {
      const connecting = Devtools.connect("ws://fake")
      socket.onopen?.()
      const devtools = await connecting
      devtools.callTimeoutMs = 200

      const loading = navigateAndLoad(devtools, "http://localhost/form-demo/", 300)
      const navigate = JSON.parse(socket.sent[0])
      socket.onmessage?.({ data: JSON.stringify({ method: "Page.loadEventFired", params: {} }) })
      socket.onmessage?.({
        data: JSON.stringify({ id: navigate.id, result: { frameId: "F", loaderId: "L" } }),
      })

      expect(await loading).toBe(true)
      expect(socket.sent.map((data) => JSON.parse(data).method)).toEqual(["Page.navigate"])
    })
  })

  it("evaluate rejects with the thrown value and the expression, not only Uncaught", async () => {
    const socket = new FakeSocket()
    await withFakeSocket(socket, async () => {
      const connecting = Devtools.connect("ws://fake")
      socket.onopen?.()
      const devtools = await connecting

      const pending = devtools.evaluate(`lateAnswer()`).catch((error: unknown) => error)
      const { id } = JSON.parse(socket.sent[0])
      socket.onmessage?.({
        data: JSON.stringify({
          id,
          result: {
            result: {},
            exceptionDetails: {
              text: "Uncaught",
              exception: { type: "string", value: "late answer" },
            },
          },
        }),
      })

      const outcome = await pending
      expect(outcome).toBeInstanceOf(Error)
      expect((outcome as Error).message).toContain(`"late answer"`)
      expect((outcome as Error).message).toContain(`lateAnswer()`)
    })
  })

  it("problems names the thrown value of an exception event, not only Uncaught", async () => {
    const socket = new FakeSocket()
    await withFakeSocket(socket, async () => {
      const connecting = Devtools.connect("ws://fake")
      socket.onopen?.()
      const devtools = await connecting

      socket.onmessage?.({
        data: JSON.stringify({
          method: "Runtime.exceptionThrown",
          params: {
            exceptionDetails: {
              text: "Uncaught",
              exception: { type: "string", value: "late answer" },
            },
          },
        }),
      })

      expect(devtools.problems().join("\n")).toContain(`"late answer"`)
    })
  })

  it("once drops its own waiter when it times out", async () => {
    const socket = new FakeSocket()
    await withFakeSocket(socket, async () => {
      const connecting = Devtools.connect("ws://fake")
      socket.onopen?.()
      const devtools = await connecting

      const outcome = await devtools.once("Page.loadEventFired", 10).catch((error: unknown) =>
        error
      )

      expect((outcome as Error).message).toBe("timed out waiting for Page.loadEventFired")
      expect(devtools.waiterCount).toBe(0)
    })
  })

  it("once keeps another waiter for the same event when one times out", async () => {
    const socket = new FakeSocket()
    await withFakeSocket(socket, async () => {
      const connecting = Devtools.connect("ws://fake")
      socket.onopen?.()
      const devtools = await connecting

      const short = devtools.once("Fetch.requestPaused", 10).catch((error: unknown) => error)
      // Caught so a failure below cannot leave it to reject unhandled after the test ends.
      const long = devtools.once<{ requestId: string }>("Fetch.requestPaused", 1_000).catch((
        error: unknown,
      ) => error)
      expect((await short as Error).message).toBe("timed out waiting for Fetch.requestPaused")
      expect(devtools.waiterCount).toBe(1)

      socket.onmessage?.({
        data: JSON.stringify({ method: "Fetch.requestPaused", params: { requestId: "abc" } }),
      })

      expect(await long).toEqual({ requestId: "abc" })
      expect(devtools.waiterCount).toBe(0)
    })
  })
})

describe("readOr", () => {
  /** A page whose every evaluation rejects with `error`. */
  function rejecting(error: Error): PageReader {
    return { evaluate: () => Promise.reject(error) }
  }

  it("names the reading after a protocol error that does not name its expression", async () => {
    const errors: string[] = []

    const value = await readOr(
      rejecting(new Error("Inspected target navigated or closed")),
      `document.title`,
      "fallback",
      errors,
    )

    expect(value).toBe("fallback")
    expect(errors).toEqual(["Inspected target navigated or closed — reading document.title"])
  })

  it("collapses a long multi-line reading to its first 80 characters", async () => {
    const errors: string[] = []
    const expression = `
      (() => {
        const items = [...document.querySelectorAll("[data-zoomable] img")]
        return items.map((item) => item.getBoundingClientRect().width)
      })()
    `

    await readOr(rejecting(new Error("Target closed")), expression, [], errors)

    expect(errors).toEqual([
      "Target closed — reading " +
      `(() => { const items = [...document.querySelectorAll("[data-zoomable] img")] ret`,
    ])
  })

  it("keeps a page exception that already names its expression unchanged", async () => {
    const errors: string[] = []
    const message = "ReferenceError: missing is not defined in expression: missing.value"

    const value = await readOr(rejecting(new Error(message)), `missing.value`, 0, errors)

    expect(value).toBe(0)
    expect(errors).toEqual([message])
  })
})

describe("connect", () => {
  /**
   * Stands in for a debugging endpoint that accepts a request and never answers it — the shape
   * review used to catch `connect()` hanging past its own stated timeout: this never resolves or
   * rejects on its own, only when the `signal` it was given fires an abort. A `fetch` call made
   * without a `signal` at all — the pre-fix shape — never settles here, the same as it never would
   * against a real unresponsive server.
   */
  function neverAnswers(): typeof fetch {
    return ((_input: RequestInfo | URL, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        const signal = init?.signal
        if (!signal) return
        if (signal.aborted) {
          reject(signal.reason ?? new Error("aborted"))
          return
        }
        signal.addEventListener("abort", () => reject(signal.reason ?? new Error("aborted")))
      })
    }) as typeof fetch
  }

  it("aborts its request to the debugging endpoint instead of waiting on one that never answers", async () => {
    const realFetch = globalThis.fetch
    globalThis.fetch = neverAnswers()
    try {
      // A generous guard, well past connect()'s own 300ms budget: if the request were not aborted,
      // it would hang here indefinitely (`neverAnswers` above never settles without one), and this
      // is what turns that into a failed assertion instead of a hung test suite.
      const outcome = await Promise.race([
        connect(1, 300).then(() => "resolved" as const).catch(() => "rejected" as const),
        new Promise<"timed-out-waiting">((resolve) =>
          setTimeout(() => resolve("timed-out-waiting"), 2_000)
        ),
      ])

      expect(outcome).toBe("rejected")
    } finally {
      globalThis.fetch = realFetch
    }
  })
})

/**
 * A page whose `scrollY` reads come from a script, one value per read, the last one repeating.
 * Any other expression — `centreInView`'s scroll — answers `scrollTo`.
 */
function scriptedPage(reads: readonly number[], scrollTo: number | null = 0) {
  const seen: string[] = []
  let next = 0
  const page: PageReader = {
    evaluate<T>(expression: string): Promise<T> {
      seen.push(expression)
      if (!expression.startsWith("Math.round(globalThis.scrollY)")) {
        return Promise.resolve(scrollTo as T)
      }
      const value = reads[Math.min(next, reads.length - 1)]
      next++
      return Promise.resolve(value as T)
    },
  }
  return { page, seen, scrollReads: () => next }
}

describe("PAGE_UNTIL", () => {
  type Until = (ready: () => unknown, timeoutMs?: number) => Promise<boolean>
  const until = new Function(`return ${PAGE_UNTIL}`)() as Until

  it("resolves true once the condition holds, without waiting out the deadline", async () => {
    let calls = 0
    const started = Date.now()
    const held = await until(() => ++calls >= 3, 2_000)

    expect(held).toBe(true)
    expect(calls).toBe(3)
    expect(Date.now() - started).toBeLessThan(1_000)
  })

  it("treats a throwing condition as not ready yet, and resolves false at the deadline", async () => {
    let calls = 0
    const held = await until(() => {
      calls++
      throw new Error("not rendered yet")
    }, 60)

    expect(held).toBe(false)
    expect(calls).toBeGreaterThan(1)
  })
})

describe("settledScroll", () => {
  it("waits for an expected scroll that has not started yet instead of calling it settled", async () => {
    // Three reads of a page that has not moved yet, then the scroll, then the page at rest on it.
    const { page, scrollReads } = scriptedPage([0, 0, 0, 240, 500, 500])

    const settled = await settledScroll(page, { target: 500, timeoutMs: 2_000 })

    expect(settled).toBe(true)
    expect(scrollReads()).toBe(6)
  })

  it("gives up when the expected scroll never arrives", async () => {
    const { page } = scriptedPage([0])

    expect(await settledScroll(page, { target: 500, timeoutMs: 450 })).toBe(false)
  })

  it("accepts a landing a pixel off the target, since both sides are rounded", async () => {
    const { page } = scriptedPage([499])

    expect(await settledScroll(page, { target: 500, timeoutMs: 450 })).toBe(true)
  })

  it("waits for a page-started scroll to leave where it began before calling it settled", async () => {
    const { page, scrollReads } = scriptedPage([0, 0, 0, 900, 1_700, 1_700])

    const settled = await settledScroll(page, { from: 0, timeoutMs: 2_000 })

    expect(settled).toBe(true)
    expect(scrollReads()).toBe(6)
  })

  it("gives up when a page-started scroll never leaves where it began", async () => {
    const { page } = scriptedPage([0])

    expect(await settledScroll(page, { from: 0, timeoutMs: 450 })).toBe(false)
  })

  it("settles on two agreeing reads when no scroll is expected", async () => {
    const { page, scrollReads } = scriptedPage([120, 120])

    expect(await settledScroll(page, { timeoutMs: 1_000 })).toBe(true)
    expect(scrollReads()).toBe(2)
  })
})

describe("centreInView", () => {
  it("waits for its scroll to reach the centre it worked out, not for the first quiet reads", async () => {
    // The page reads still twice before the smooth scroll's first frame, then arrives.
    const { page, scrollReads } = scriptedPage([0, 0, 800, 800], 800)

    expect(await centreInView(page, "document.body", 2_000)).toBe(true)
    expect(scrollReads()).toBe(4)
  })

  it("leaves the scroll to the page, so it replaces a smooth scroll already running", async () => {
    const { page, seen } = scriptedPage([800], 800)

    await centreInView(page, "document.body", 1_000)

    expect(seen[0]).toContain(`scrollIntoView({ block: "center" })`)
    expect(seen[0].indexOf(`scrollIntoView({ block: "center" })`)).toBeLessThan(
      seen[0].indexOf("getBoundingClientRect()"),
    )
  })

  it("reports a missing element without waiting on the page", async () => {
    const { page, scrollReads } = scriptedPage([0], null)

    expect(await centreInView(page, "null")).toBe(false)
    expect(scrollReads()).toBe(0)
  })
})

describe("describeException", () => {
  it("names the thrown value when DevTools reports only the word Uncaught", () => {
    const line = describeException({
      text: `Uncaught`,
      url: `http://127.0.0.1:1/assets/main.js`,
      lineNumber: 12,
      columnNumber: 3,
      exception: { type: `string`, value: `late answer` },
    })

    expect(line).toContain(`"late answer"`)
    expect(line).toContain(`main.js:13:4`)
  })

  it("prefers an Error's description and adds the stack frames", () => {
    const line = describeException({
      text: `Uncaught`,
      exception: {
        type: `object`,
        className: `TypeError`,
        description: `TypeError: x is null\n    at tick (a.js:4:1)`,
      },
      stackTrace: { callFrames: [{ functionName: `tick`, url: `a.js`, lineNumber: 4 }] },
    })

    expect(line).toContain(`TypeError: x is null at tick (a.js:4:1)`)
    expect(line).not.toContain(`\n`)
    expect(line).toContain(`tick@a.js:4`)
  })

  it("reports a thrown undefined instead of only Uncaught", () => {
    const line = describeException({
      text: `Uncaught`,
      exception: { type: `undefined`, className: `Thing` },
    })

    expect(line).toContain(`Thing undefined`)
    expect(line).not.toBe(`Uncaught`)
  })

  // The shapes below were recorded from headless Chromium over DevTools.
  it("names a thrown undefined and where it was thrown", () => {
    const line = describeException({
      text: `Uncaught`,
      lineNumber: 0,
      columnNumber: 6,
      exception: { type: `undefined` },
    })

    expect(line).toBe(`Uncaught undefined undefined at line 1:7`)
  })

  it("names a thrown null", () => {
    const line = describeException({
      text: `Uncaught`,
      exception: { type: `object`, subtype: `null`, value: null },
    })

    expect(line).toContain(`null`)
    expect(line).not.toBe(`Uncaught`)
  })

  it("says (in promise) for a rejection with no reason, though it has no url and no stack", () => {
    const line = describeException({
      exceptionId: 5,
      text: `Uncaught (in promise)`,
      lineNumber: 0,
      columnNumber: 0,
      exception: { type: `undefined` },
    })

    expect(line).toContain(`(in promise)`)
    expect(line).toContain(`undefined`)
  })

  it("prints a cross-origin script error's url once, with its message and ids, and no JSON", () => {
    const url = `http://127.0.0.1:18732/x.js`
    const line = describeException({
      exceptionId: 1,
      text: `Uncaught Error: secret`,
      lineNumber: 0,
      columnNumber: 25,
      scriptId: `4`,
      url,
      stackTrace: { callFrames: [{ functionName: ``, url, lineNumber: 0 }] },
      executionContextId: 2,
    })

    expect(line.split(url).length - 1).toBe(1)
    expect(line).toContain(`Uncaught Error: secret`)
    expect(line).toContain(`script 4, exception 1, context 2`)
    expect(line).toContain(`x.js:1:26`)
    expect(line).not.toContain(`{"`)
  })
})

describe("pixelContrast", () => {
  it("rates black on white at 21:1 in either order", () => {
    expect(pixelContrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5)
    expect(pixelContrast([255, 255, 255], [0, 0, 0])).toBeCloseTo(21, 5)
  })

  it("rates a pixel against itself at 1:1", () => {
    expect(pixelContrast([120, 60, 200], [120, 60, 200])).toBe(1)
  })

  it("rates mid grey on white just under 4.5:1, as WCAG does", () => {
    // #777777 on white is the textbook near-miss: 4.48:1.
    expect(pixelContrast([0x77, 0x77, 0x77], [255, 255, 255])).toBeCloseTo(4.48, 2)
  })
})

describe("linearChannel", () => {
  it("maps 0 to 0 and 255 to 1", () => {
    expect(linearChannel(0)).toBe(0)
    expect(linearChannel(255)).toBeCloseTo(1, 10)
  })

  it("decodes a dark channel on the straight segment and a lighter one on the curve", () => {
    // 10/255 sits below the knee of the sRGB curve, so it is divided by 12.92; 128/255 is above.
    expect(linearChannel(10)).toBeCloseTo(10 / 255 / 12.92, 10)
    expect(linearChannel(128)).toBeCloseTo(0.2158605, 6)
  })
})

describe("relativeLuminance", () => {
  it("rates black at 0 and white at 1", () => {
    expect(relativeLuminance([0, 0, 0])).toBe(0)
    expect(relativeLuminance([255, 255, 255])).toBeCloseTo(1, 10)
  })

  it("weights green most and blue least, as WCAG does", () => {
    expect(relativeLuminance([255, 0, 0])).toBeCloseTo(0.21, 2)
    expect(relativeLuminance([0, 255, 0])).toBeCloseTo(0.72, 2)
    expect(relativeLuminance([0, 0, 255])).toBeCloseTo(0.07, 2)
  })
})

describe("CONTRAST_HELPERS", () => {
  it("puts the tested maths into the page as its own source", () => {
    for (const fn of [linearChannel, relativeLuminance, pixelContrast]) {
      expect(CONTRAST_HELPERS).toContain(String(fn))
    }
  })

  it("calls no Object.defineProperty, so no colour carries a hidden property", () => {
    expect(CONTRAST_HELPERS).not.toContain("defineProperty")
  })
})

describe("samePixel", () => {
  it("matches pixels one step apart in every channel", () => {
    expect(samePixel([10, 20, 30], [11, 19, 31])).toBe(true)
  })

  it("rejects pixels two steps apart in one channel", () => {
    expect(samePixel([10, 20, 30], [10, 22, 30])).toBe(false)
  })

  it("never matches a pixel that was not read", () => {
    expect(samePixel([], [])).toBe(false)
    expect(samePixel([], [10, 20, 30])).toBe(false)
  })
})

describe("ringGapProbePoints", () => {
  it("steps 1, 3 and 12 pixels out past a right edge, level with the middle", () => {
    expect(ringGapProbePoints(100, 40, "right")).toEqual([
      { x: 101, y: 40 },
      { x: 103, y: 40 },
      { x: 112, y: 40 },
    ])
  })

  it("steps 1, 3 and 12 pixels out past a left edge, level with the middle", () => {
    expect(ringGapProbePoints(100, 40, "left")).toEqual([
      { x: 99, y: 40 },
      { x: 97, y: 40 },
      { x: 88, y: 40 },
    ])
  })
})

/** Run `body` with `setTimeoutScale(scale)` active and restore the scale to `1` afterwards. */
async function withTimeoutScale(scale: number, body: () => Promise<void>): Promise<void> {
  setTimeoutScale(scale)
  try {
    await body()
  } finally {
    setTimeoutScale(1)
  }
}

/** Step a fake clock in `stepMs` increments so chained timers and microtasks resolve in turn. */
async function advance(time: FakeTime, totalMs: number, stepMs = 100): Promise<void> {
  await time.runMicrotasks()
  for (let elapsed = 0; elapsed < totalMs; elapsed += stepMs) {
    await time.tickAsync(Math.min(stepMs, totalMs - elapsed))
  }
}

it("reports an unwanted library in a frame's fetched scripts", async () => {
  const location = new URL("https://example.org/")
  const frame = {
    contentWindow: {
      performance: {
        getEntriesByType: (type: string) =>
          type === "resource" ? [{ name: location.href + "chart.js" }] : [],
      },
    },
  }
  const page: PageReader = {
    evaluate<T>(expression: string): Promise<T> {
      const read = new Function("frame", "location", "fetch", `return ${expression}`)
      return read(frame, location, () => new Response("const point = node.__data__"))
    },
  }
  expect(await readFrameScripts(page, "frame", ["__data__"])).toEqual({
    scripts: ["/chart.js"],
    matching: ["/chart.js"],
  })
})

describe("timeout scaling for --cpu-throttle (#1873)", () => {
  class ScriptedSocket {
    onopen: (() => void) | null = null
    onmessage: ((event: { data: string }) => void) | null = null
    onclose: (() => void) | null = null
    onerror: (() => void) | null = null
    sent: string[] = []
    #onSend: (raw: string, socket: ScriptedSocket) => void

    constructor(onSend: (raw: string, socket: ScriptedSocket) => void) {
      this.#onSend = onSend
    }

    send(data: string): void {
      this.sent.push(data)
      this.#onSend(data, this)
    }

    close(): void {}
  }

  async function withScriptedDevtools(
    onSend: (raw: string, socket: ScriptedSocket) => void,
    body: (devtools: Devtools, socket: ScriptedSocket) => Promise<void>,
  ): Promise<void> {
    const socket = new ScriptedSocket(onSend)
    const real = globalThis.WebSocket
    Object.defineProperty(globalThis, "WebSocket", {
      configurable: true,
      value: function FakeWebSocketConstructor() {
        return socket
      },
    })
    try {
      const connecting = Devtools.connect("ws://fake")
      socket.onopen?.()
      const devtools = await connecting
      await body(devtools, socket)
    } finally {
      Object.defineProperty(globalThis, "WebSocket", { configurable: true, value: real })
    }
  }

  it("defaults timeoutScale to 1, scales budgets by it, and rejects invalid rates", () => {
    expect(timeoutScale()).toBe(1)
    expect(scaleTimeout(3_000)).toBe(3_000)

    setTimeoutScale(4)
    try {
      expect(timeoutScale()).toBe(4)
      expect(scaleTimeout(3_000)).toBe(12_000)
    } finally {
      setTimeoutScale(1)
    }

    expect(timeoutScale()).toBe(1)
    expect(() => setTimeoutScale(0)).toThrow()
    expect(() => setTimeoutScale(-1)).toThrow()
    expect(() => setTimeoutScale(Number.NaN)).toThrow()
    expect(() => setTimeoutScale(Number.POSITIVE_INFINITY)).toThrow()
  })

  it("initializes Devtools.callTimeoutMs using the active timeout scale", async () => {
    await withTimeoutScale(4, async () => {
      await withScriptedDevtools(() => {}, (devtools) => {
        expect(devtools.callTimeoutMs).toBe(Devtools.DEFAULT_CALL_TIMEOUT_MS * 4)
        return Promise.resolve()
      })
    })
  })

  it("scales poll's deadline with timeoutScale", async () => {
    const time = new FakeTime()
    try {
      await withTimeoutScale(4, async () => {
        let ready = false
        let done: boolean | undefined
        const pending = poll(() => Promise.resolve(ready), 100).then((value) => {
          done = value
        })

        // Past the unscaled 100ms budget, still polling under 4x scale (400ms total).
        await advance(time, 200)
        expect(done).toBeUndefined()

        ready = true
        await advance(time, 100)
        await pending
        expect(done).toBe(true)
      })
    } finally {
      time.restore()
    }
  })

  it("scales PAGE_UNTIL's default and explicit deadlines with timeoutScale", async () => {
    type Until = (ready: () => unknown, timeoutMs?: number) => Promise<boolean>
    const time = new FakeTime()
    try {
      await withTimeoutScale(4, async () => {
        const until = new Function(`return ${PAGE_UNTIL}`)() as Until
        let ready = false
        let explicitDone: boolean | undefined
        const explicit = until(() => ready, 100).then((value) => {
          explicitDone = value
        })

        await advance(time, 200, 20)
        expect(explicitDone).toBeUndefined()

        ready = true
        await advance(time, 20, 20)
        await explicit
        expect(explicitDone).toBe(true)

        // Default 3000ms scales to 12000ms too.
        let defaultedDone: boolean | undefined
        const defaulted = until(() => false).then((value) => {
          defaultedDone = value
        })
        await advance(time, 6_000, 20)
        expect(defaultedDone).toBeUndefined()
        await advance(time, 6_020, 20)
        await defaulted
        expect(defaultedDone).toBe(false)
      })
    } finally {
      time.restore()
    }
  })

  it("scales settledScroll and centreInView deadlines with timeoutScale", async () => {
    const time = new FakeTime()
    try {
      await withTimeoutScale(4, async () => {
        let currentY = 0
        const page: PageReader = {
          evaluate<T>(expression: string): Promise<T> {
            if (expression.startsWith("Math.round(globalThis.scrollY)")) {
              return Promise.resolve(currentY as T)
            }
            return Promise.resolve(800 as T)
          },
        }

        let settled: boolean | undefined
        const pending = centreInView(page, "document.body", 150).then((value) => {
          settled = value
        })

        // Past unscaled 150ms, still within 4 * 150 = 600ms.
        await advance(time, 200)
        expect(settled).toBeUndefined()

        currentY = 800
        await advance(time, 300)
        await pending
        expect(settled).toBe(true)
      })
    } finally {
      time.restore()
    }
  })

  it("scales openGuidePage's page-appearance wait and names the scaled budget on timeout", async () => {
    const time = new FakeTime()
    try {
      await withTimeoutScale(4, async () => {
        let shown = false
        const page: PageReader = {
          evaluate<T>(expression: string): Promise<T> {
            if (expression.includes("data-guide-page")) return Promise.resolve(shown as T)
            if (expression.startsWith("Math.round(globalThis.scrollY)")) {
              return Promise.resolve(0 as T)
            }
            return Promise.resolve(null as T)
          },
        }

        let opened = false
        const pending = openGuidePage(page, "ui", 100).then(() => {
          opened = true
        })

        await advance(time, 200)
        expect(opened).toBe(false)

        shown = true
        await advance(time, 300)
        await pending
        expect(opened).toBe(true)

        const failingPage: PageReader = {
          evaluate<T>(expression: string): Promise<T> {
            if (expression.includes("data-guide-page")) return Promise.resolve(false as T)
            return Promise.resolve(null as T)
          },
        }
        const failure = openGuidePage(failingPage, "ui", 100).catch((error: unknown) => error)
        await advance(time, 500)
        const error = await failure
        expect(error).toBeInstanceOf(Error)
        expect((error as Error).message).toContain("400ms")
      })
    } finally {
      time.restore()
    }
  })

  for (
    const scenario of [
      "late hydration",
      "missing document",
      "never navigates",
      "still loading",
      "never hydrates",
      "missing overview",
    ]
  ) {
    it(`bounds fresh frame navigation and hydration separately under throttle: ${scenario}`, async () => {
      const time = new FakeTime()
      try {
        await withTimeoutScale(2, async () => {
          const started = Date.now()
          const page: PageReader = {
            evaluate<T>(expression: string): Promise<T> {
              const elapsed = Date.now() - started
              const loaded = scenario !== "never navigates" && elapsed >= 20_000
              const contentDocument = {
                URL: loaded ? "https://example.org/#/" : "about:blank",
                readyState: scenario === "still loading" ? "loading" : "complete",
                documentElement: {
                  dataset: {
                    hydrated: scenario !== "never hydrates" && elapsed >= 40_000
                      ? "true"
                      : undefined,
                  },
                },
                querySelector: (selector: string) =>
                  scenario !== "missing overview" && selector === '[data-guide-page="overview"]'
                    ? {}
                    : null,
              }
              return Promise.resolve(
                new Function("frame", `return ${expression}`)({
                  contentDocument: scenario === "missing document" ? null : contentDocument,
                }),
              )
            },
          }
          let outcome: boolean | undefined
          const pending = frameOverviewHydrates(page, "frame").then((value) => {
            outcome = value
          })
          await advance(time, 31_000)
          const loadFailed = ["missing document", "never navigates", "still loading"].includes(
            scenario,
          )
          expect(outcome).toBe(loadFailed ? false : undefined)
          if (scenario === "late hydration") {
            await advance(time, 10_500)
            expect(outcome).toBeUndefined()
          }
          await advance(time, 20_000)
          expect(outcome).toBe(scenario === "late hydration")
          await pending
        })
      } finally {
        time.restore()
      }
    })
  }

  it("scales reloadAndHydrate and navigateAndLoad deadlines with timeoutScale", async () => {
    const time = new FakeTime()
    try {
      await withTimeoutScale(4, async () => {
        await withScriptedDevtools((raw, socket) => {
          const message = JSON.parse(raw) as { id: number; method: string }
          if (message.method === "Page.reload") {
            queueMicrotask(() => {
              socket.onmessage?.({ data: JSON.stringify({ id: message.id, result: {} }) })
              socket.onmessage?.({
                data: JSON.stringify({ method: "Page.loadEventFired", params: {} }),
              })
            })
          }
        }, async (devtools, socket) => {
          let reloaded: boolean | undefined
          const pendingReload = reloadAndHydrate(devtools, { timeoutMs: 100 }).then((value) => {
            reloaded = value
          })

          let ready = false
          const responder = setInterval(() => {
            for (const raw of socket.sent) {
              const msg = JSON.parse(raw) as { id: number; method: string }
              if (msg.method === "Runtime.evaluate") {
                socket.onmessage?.({
                  data: JSON.stringify({ id: msg.id, result: { result: { value: ready } } }),
                })
              }
            }
            socket.sent = []
          }, 50)
          try {
            await advance(time, 200, 50)
            expect(reloaded).toBeUndefined()
            ready = true
            await advance(time, 200, 50)
            await pendingReload
            expect(reloaded).toBe(true)
          } finally {
            clearInterval(responder)
          }
        })

        await withScriptedDevtools((raw, socket) => {
          const message = JSON.parse(raw) as { id: number; method: string }
          if (message.method === "Page.navigate") {
            queueMicrotask(() => {
              socket.onmessage?.({
                data: JSON.stringify({ id: message.id, result: { frameId: "F", loaderId: "L" } }),
              })
            })
          }
        }, async (devtools, socket) => {
          let loaded: boolean | undefined
          const pendingLoad = navigateAndLoad(devtools, "http://localhost/form-demo/", 100).then(
            (value) => {
              loaded = value
            },
          )

          await advance(time, 200)
          expect(loaded).toBeUndefined()

          socket.onmessage?.({
            data: JSON.stringify({ method: "Page.loadEventFired", params: {} }),
          })
          await time.runMicrotasks()
          await pendingLoad
          expect(loaded).toBe(true)
        })
      })
    } finally {
      time.restore()
    }
  })
})

describe("requireCentreInView", () => {
  it("resolves when centreInView settles on the element", async () => {
    const { page } = scriptedPage([0, 800, 800], 800)

    await expect(requireCentreInView(page, "document.body", 1_000)).resolves.toBeUndefined()
  })

  it("throws a concrete error naming the element and scaled budget when scroll never settles", async () => {
    const { page } = scriptedPage([0], null)

    await withTimeoutScale(4, async () => {
      const error = await requireCentreInView(page, "#missing-card", 50).catch(
        (caught: unknown) => caught,
      )
      expect(error).toBeInstanceOf(Error)
      expect((error as Error).message).toContain("#missing-card")
      expect((error as Error).message).toContain("200ms")
    })
  })
})

describe("browser checks never discard centreInView (#1873)", () => {
  async function checkFilesUnder(directory: string): Promise<string[]> {
    const files: string[] = []
    for await (const entry of Deno.readDir(directory)) {
      const path = join(directory, entry.name)
      if (entry.isDirectory) files.push(...await checkFilesUnder(path))
      else if (entry.isFile && entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
        files.push(path)
      }
    }
    return files
  }

  it("requires every browser check and verify.ts caller of centreInView to handle its boolean return", async () => {
    const checksDir = fromFileUrl(new URL(".", import.meta.url))
    const verifyFile = fromFileUrl(new URL("../verify.ts", import.meta.url))
    const targets = [verifyFile, ...await checkFilesUnder(checksDir)]
    const discarded: string[] = []

    for (const file of targets) {
      const lines = (await Deno.readTextFile(file)).split("\n")
      lines.forEach((line, index) => {
        if (/^\s*(?:await\s+)?centreInView\s*\(/.test(line)) {
          discarded.push(`${file}:${index + 1}`)
        }
      })
    }

    expect(
      discarded,
      "Every centreInView call in pages/checks/ and pages/verify.ts must check its boolean " +
        "return value or use requireCentreInView instead of discarding the result; found " +
        discarded.join(", "),
    ).toEqual([])
  })
})

describe("hold grows a nothing-happens wait with the throttle and the host's load (#1922)", () => {
  it("loadFactor is the 1-minute load per core, clamped to 1 at least and 4 at most", () => {
    expect(loadFactor(32, 16)).toBe(2)
    expect(loadFactor(24, 16)).toBe(1.5)
    expect(loadFactor(8, 16)).toBe(1)
    expect(loadFactor(100, 16)).toBe(4)
  })

  it("loadFactor is 1 for a non-finite, zero or negative load or core count", () => {
    for (
      const [load1, cores] of [
        [Number.NaN, 16],
        [Number.POSITIVE_INFINITY, 16],
        [0, 16],
        [-3, 16],
        [32, Number.NaN],
        [32, Number.POSITIVE_INFINITY],
        [32, 0],
        [32, -16],
      ]
    ) {
      expect(loadFactor(load1, cores), `loadFactor(${load1}, ${cores})`).toBe(1)
    }
  })

  /**
   * Starts `hold(ms)` with `Deno.loadavg` answering `loadavg` on a fake clock, and returns whether
   * it had resolved at `expectedMs - 1` and at `expectedMs`.
   */
  async function holdTimeline(
    ms: number,
    loadavg: () => number[],
    expectedMs: number,
  ): Promise<{ early: boolean; onTime: boolean }> {
    const time = new FakeTime()
    try {
      using _ = stub(Deno, "loadavg", loadavg)
      let done = false
      const pending = hold(ms).then(() => done = true)
      await time.tickAsync(expectedMs - 1)
      const early = done
      await time.tickAsync(1)
      const onTime = done
      await pending
      return { early, onTime }
    } finally {
      time.restore()
    }
  }

  const cores = navigator.hardwareConcurrency

  it("waits ms times timeoutScale on an idle host", async () => {
    await withTimeoutScale(4, async () => {
      expect(await holdTimeline(100, () => [cores / 2, 0, 0], 400))
        .toEqual({ early: false, onTime: true })
    })
  })

  it("waits ms times the load per core on a loaded host", async () => {
    expect(await holdTimeline(100, () => [cores * 3, 0, 0], 300))
      .toEqual({ early: false, onTime: true })
  })

  it("multiplies timeoutScale and the load factor", async () => {
    await withTimeoutScale(2, async () => {
      expect(await holdTimeline(100, () => [cores * 4, 0, 0], 800))
        .toEqual({ early: false, onTime: true })
    })
  })

  it("waits the unscaled ms when the load average cannot be read", async () => {
    const denied = () => {
      throw new Deno.errors.NotCapable(`Requires sys access to "loadavg"`)
    }
    expect(await holdTimeline(100, denied, 100)).toEqual({ early: false, onTime: true })
  })

  it("waits the unscaled ms when the load average is not a number", async () => {
    expect(await holdTimeline(100, () => [Number.NaN, 0, 0], 100))
      .toEqual({ early: false, onTime: true })
  })

  it("holdMs is the number of milliseconds hold waits, for a page-side wait", async () => {
    await withTimeoutScale(2, () => {
      using _ = stub(Deno, "loadavg", () => [cores * 3, 0, 0])
      expect(holdMs(100)).toBe(600)
      return Promise.resolve()
    })
    using _ = stub(Deno, "loadavg", () => [cores / 2, 0, 0])
    expect(holdMs(50)).toBe(50)
  })
})
