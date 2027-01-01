import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { stub } from "@std/testing/mock"
import { FakeTime } from "@std/testing/time"
import { Devtools, report, setTimeoutScale } from "../harness.ts"
import { restoreHydratedPage } from "./shared-links.ts"

/** Message sent from `Devtools` to the fake socket. */
interface SentMessage {
  id: number
  method: string
  params: Record<string, unknown>
}

/** Minimal `WebSocket` stand-in driven synchronously by each test, as in `harness.test.ts`. */
class ScriptedSocket {
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  sent: SentMessage[] = []
  #onSend: (message: SentMessage, socket: ScriptedSocket) => void

  constructor(onSend: (message: SentMessage, socket: ScriptedSocket) => void) {
    this.#onSend = onSend
  }

  send(data: string): void {
    const message = JSON.parse(data) as SentMessage
    this.sent.push(message)
    this.#onSend(message, this)
  }

  close(): void {}

  emit(payload: Record<string, unknown>): void {
    this.onmessage?.({ data: JSON.stringify(payload) })
  }

  reply(id: number, result: Record<string, unknown> = {}): void {
    this.emit({ id, result })
  }

  fail(id: number, message: string): void {
    this.emit({ id, error: { message } })
  }

  load(): void {
    this.emit({ method: "Page.loadEventFired", params: {} })
  }

  answerEvaluate(id: number, value: unknown): void {
    this.reply(id, { result: { value } })
  }
}

/** Run `body` with a connected `Devtools` backed by a `ScriptedSocket`. */
async function withScriptedDevtools(
  onSend: (message: SentMessage, socket: ScriptedSocket) => void,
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

/** Run `body` with `setTimeoutScale(scale)` active and restore `1` afterwards. */
async function withTimeoutScale(scale: number, body: () => Promise<void>): Promise<void> {
  setTimeoutScale(scale)
  try {
    await body()
  } finally {
    setTimeoutScale(1)
  }
}

/** Advance a fake clock in small steps so chained timers and microtasks settle in order. */
async function advance(time: FakeTime, totalMs: number, stepMs = 50): Promise<void> {
  await time.runMicrotasks()
  for (let elapsed = 0; elapsed < totalMs; elapsed += stepMs) {
    await time.tickAsync(Math.min(stepMs, totalMs - elapsed))
  }
}

/** Read the check lines recorded so far in `harness.ts`'s module ledger without exiting. */
function recordedChecks(): string[] {
  const lines: string[] = []
  const exitSentinel = new Error("report-exit")
  using _log = stub(console, "log", (...args: unknown[]) => {
    lines.push(args.join(" "))
  })
  using _exit = stub(Deno, "exit", (): never => {
    throw exitSentinel
  })
  try {
    report()
  } catch (error) {
    if (error !== exitSentinel) throw error
  }
  // Drop the blank line and summary line `report()` appends.
  return lines.slice(0, -2)
}

/** Count `Page.reload` commands sent on `socket`. */
function reloadCount(socket: ScriptedSocket): number {
  return socket.sent.filter((message) => message.method === "Page.reload").length
}

/** Reply immediately to setup commands that `restoreHydratedPage` sends before navigation. */
function handleSetup(message: SentMessage, socket: ScriptedSocket): boolean {
  if (
    message.method === "Emulation.setScriptExecutionDisabled" ||
    message.method === "Fetch.disable"
  ) {
    socket.reply(message.id)
    return true
  }
  return false
}

/** Identify `restoreHydratedPage`'s hydration and `settledScroll` reads. */
function evaluateKind(message: SentMessage): "hydrated" | "scroll" | "other" {
  if (message.method !== "Runtime.evaluate") return "other"
  const expression = String(message.params.expression ?? "")
  if (expression.includes("dataset.hydrated")) return "hydrated"
  if (expression.includes("globalThis.scrollY")) return "scroll"
  return "other"
}

describe("restoreHydratedPage", () => {
  it("passes without a reload retry when the first navigation loads and hydrates", async () => {
    const time = new FakeTime()
    try {
      const before = recordedChecks().length
      await withScriptedDevtools((message, socket) => {
        if (handleSetup(message, socket)) return
        if (message.method === "Page.navigate") {
          socket.reply(message.id, { frameId: "F", loaderId: "L1" })
          socket.load()
          return
        }
        const kind = evaluateKind(message)
        if (kind === "hydrated") socket.answerEvaluate(message.id, true)
        if (kind === "scroll") socket.answerEvaluate(message.id, 0)
      }, async (devtools, socket) => {
        const pending = restoreHydratedPage(devtools, "http://localhost/#/ui", "the first check")
        await advance(time, 500)
        await pending

        expect(reloadCount(socket)).toBe(0)
        expect(recordedChecks().slice(before)).toEqual([
          "  ok   the page rehydrates after the first check — data-hydrated set again",
        ])
        expect(socket.sent.filter((message) => evaluateKind(message) === "scroll").length)
          .toBeGreaterThanOrEqual(2)
      })
    } finally {
      time.restore()
    }
  })

  it("reloads once for a same-document hash URL with no loaderId and hydrates cleanly", async () => {
    const time = new FakeTime()
    try {
      const before = recordedChecks().length
      await withScriptedDevtools((message, socket) => {
        if (handleSetup(message, socket)) return
        if (message.method === "Page.navigate") {
          socket.reply(message.id, { frameId: "F" })
          return
        }
        if (message.method === "Page.reload") {
          socket.reply(message.id)
          socket.load()
          return
        }
        const kind = evaluateKind(message)
        if (kind === "hydrated") socket.answerEvaluate(message.id, true)
        if (kind === "scroll") socket.answerEvaluate(message.id, 0)
      }, async (devtools, socket) => {
        const pending = restoreHydratedPage(devtools, "http://localhost/#/ui", "the hash check")
        await advance(time, 500)
        await pending

        expect(reloadCount(socket)).toBe(1)
        expect(recordedChecks().slice(before)).toEqual([
          "  ok   the page rehydrates after the hash check — data-hydrated set again",
        ])
      })
    } finally {
      time.restore()
    }
  })

  it("sees a retry load event that arrives before Page.reload answers", async () => {
    const time = new FakeTime()
    try {
      const before = recordedChecks().length
      let reloaded = false
      let hydrationReadsAfterReload = 0
      await withScriptedDevtools((message, socket) => {
        if (handleSetup(message, socket)) return
        if (message.method === "Page.navigate") {
          socket.reply(message.id, { frameId: "F", loaderId: "L1" })
          socket.load()
          return
        }
        if (message.method === "Page.reload") {
          reloaded = true
          // Emit the load event *before* answering Page.reload.
          socket.load()
          socket.reply(message.id)
          return
        }
        const kind = evaluateKind(message)
        if (kind === "hydrated") {
          if (reloaded) hydrationReadsAfterReload++
          socket.answerEvaluate(message.id, reloaded)
        }
        if (kind === "scroll") socket.answerEvaluate(message.id, 0)
      }, async (devtools, socket) => {
        const pending = restoreHydratedPage(
          devtools,
          "http://localhost/#/ui",
          "the early-load retry",
        )
        // Reach the retry reload without waiting out the full 20 s load timeout.
        for (let elapsed = 0; elapsed < 20_000 && !reloaded; elapsed += 100) {
          await advance(time, 100, 100)
        }
        expect(reloaded).toBe(true)

        // Far below the 20 s load timeout: a listener registered after Page.reload stalls here.
        await advance(time, 100, 50)
        const readsRightAfterReload = hydrationReadsAfterReload
        if (readsRightAfterReload === 0) socket.load()

        await advance(time, 500)
        await pending
        expect(readsRightAfterReload).toBeGreaterThan(0)
        expect(reloadCount(socket)).toBe(1)
        expect(recordedChecks().slice(before)).toEqual([
          "  ok   the page rehydrates after the early-load retry — data-hydrated set again",
        ])
      })
    } finally {
      time.restore()
    }
  })

  it(
    "records a failing check without throwing and runs settledScroll when both attempts fail",
    async () => {
      const time = new FakeTime()
      try {
        const before = recordedChecks().length
        let checksWhenScrollStarted: number | undefined
        await withScriptedDevtools((message, socket) => {
          if (handleSetup(message, socket)) return
          if (message.method === "Page.navigate") {
            socket.reply(message.id, { frameId: "F", loaderId: "L1" })
            socket.load()
            return
          }
          if (message.method === "Page.reload") {
            socket.load()
            socket.reply(message.id)
            return
          }
          const kind = evaluateKind(message)
          if (kind === "hydrated") socket.answerEvaluate(message.id, false)
          if (kind === "scroll") {
            if (checksWhenScrollStarted === undefined) {
              checksWhenScrollStarted = recordedChecks().length
            }
            socket.answerEvaluate(message.id, 0)
          }
        }, async (devtools, socket) => {
          const pending = restoreHydratedPage(
            devtools,
            "http://localhost/#/ui",
            "the unhydrated check",
          )
          await advance(time, 35_000, 200)
          await expect(pending).resolves.toBeUndefined()

          expect(reloadCount(socket)).toBe(1)
          expect(checksWhenScrollStarted).toBe(before + 1)
          expect(recordedChecks().slice(before)).toEqual([
            "  FAIL the page rehydrates after the unhydrated check — " +
            "the page never rehydrated, even after a retry",
          ])
          expect(socket.sent.filter((message) => evaluateKind(message) === "scroll").length)
            .toBeGreaterThanOrEqual(2)
        })
      } finally {
        time.restore()
      }
    },
  )

  for (const failure of ["reload rejects", "load times out"] as const) {
    it(`does not throw and still passes when retry ${failure} yet the page hydrates`, async () => {
      const time = new FakeTime()
      try {
        const before = recordedChecks().length
        let reloaded = false
        await withScriptedDevtools((message, socket) => {
          if (handleSetup(message, socket)) return
          if (message.method === "Page.navigate") {
            socket.reply(message.id, { frameId: "F", loaderId: "L1" })
            socket.load()
            return
          }
          if (message.method === "Page.reload") {
            reloaded = true
            if (failure === "reload rejects") {
              socket.fail(message.id, "reload refused")
            } else {
              socket.reply(message.id)
            }
            return
          }
          const kind = evaluateKind(message)
          if (kind === "hydrated") socket.answerEvaluate(message.id, reloaded)
          if (kind === "scroll") socket.answerEvaluate(message.id, 0)
        }, async (devtools) => {
          const pending = restoreHydratedPage(
            devtools,
            "http://localhost/#/ui",
            `the ${failure} check`,
            { loadTimeoutMs: 200, hydrateTimeoutMs: 500 },
          )
          await advance(time, 1_500, 100)
          await expect(pending).resolves.toBeUndefined()

          expect(reloaded).toBe(true)
          expect(recordedChecks().slice(before)).toEqual([
            `  ok   the page rehydrates after the ${failure} check — data-hydrated set again`,
          ])
        })
      } finally {
        time.restore()
      }
    })
  }

  it(
    "uses Devtools.DEFAULT_CALL_TIMEOUT_MS scaled by timeoutScale as default hydration budget",
    async () => {
      const time = new FakeTime()
      try {
        await withTimeoutScale(2, async () => {
          const before = recordedChecks().length
          const started = Date.now()
          await withScriptedDevtools((message, socket) => {
            if (handleSetup(message, socket)) return
            if (message.method === "Page.navigate") {
              socket.reply(message.id, { frameId: "F", loaderId: "L1" })
              socket.load()
              return
            }
            if (message.method === "Page.reload") {
              socket.load()
              socket.reply(message.id)
              return
            }
            const kind = evaluateKind(message)
            if (kind === "hydrated") {
              // Past 10_000 * 2 (20 s), inside DEFAULT_CALL_TIMEOUT_MS * 2 (30 s).
              socket.answerEvaluate(message.id, Date.now() - started >= 25_000)
            }
            if (kind === "scroll") socket.answerEvaluate(message.id, 0)
          }, async (devtools, socket) => {
            const pending = restoreHydratedPage(
              devtools,
              "http://localhost/#/ui",
              "the default budget check",
            )
            await advance(time, 26_000, 200)
            await pending

            expect(reloadCount(socket)).toBe(0)
            expect(recordedChecks().slice(before)).toEqual([
              "  ok   the page rehydrates after the default budget check — data-hydrated set again",
            ])
          })
        })
      } finally {
        time.restore()
      }
    },
  )

  it("retries once the scaled default hydration budget expires", async () => {
    const time = new FakeTime()
    try {
      await withTimeoutScale(2, async () => {
        const budget = Devtools.DEFAULT_CALL_TIMEOUT_MS * 2
        await withScriptedDevtools((message, socket) => {
          if (handleSetup(message, socket)) return
          if (message.method === "Page.navigate") {
            socket.reply(message.id, { frameId: "F", loaderId: "L1" })
            socket.load()
            return
          }
          if (message.method === "Page.reload") {
            socket.load()
            socket.reply(message.id)
            return
          }
          const kind = evaluateKind(message)
          if (kind === "hydrated") socket.answerEvaluate(message.id, false)
          if (kind === "scroll") socket.answerEvaluate(message.id, 0)
        }, async (devtools, socket) => {
          const pending = restoreHydratedPage(
            devtools,
            "http://localhost/#/ui",
            "the default expiry check",
          )
          await advance(time, budget - 500, 200)
          expect(reloadCount(socket)).toBe(0)

          await advance(time, 1_000, 200)
          expect(reloadCount(socket)).toBe(1)

          await advance(time, budget + 5_000, 200)
          await pending
        })
      })
    } finally {
      time.restore()
    }
  })
})
