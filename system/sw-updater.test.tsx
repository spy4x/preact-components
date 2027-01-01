import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import {
  type ContainerLike,
  DEFAULT_SW_UPDATER_LABELS,
  DEFAULT_UPDATE_CHECK_INTERVAL_MS,
  DEFAULT_UPDATE_MESSAGE,
  type RegistrationLike,
  reloadOnControllerChange,
  serviceWorkerContainer,
  type ServiceWorkerHost,
  skipWaiting,
  startUpdates,
  SWUpdater,
  type UpdateVisibility,
  watchForUpdate,
  type WorkerLike,
} from "./sw-updater.tsx"
import { swUpdaterWords } from "./sw-updater-internals.ts"

/** A worker that records listeners so a test can drive its state machine by hand. */
class FakeWorker implements WorkerLike {
  state: string
  messages: unknown[] = []
  private listeners = new Map<string, Set<() => void>>()

  constructor(state = "installing") {
    this.state = state
  }

  postMessage(message: unknown): void {
    this.messages.push(message)
  }

  addEventListener(type: string, listener: () => void): void {
    const set = this.listeners.get(type) ?? new Set()
    set.add(listener)
    this.listeners.set(type, set)
  }

  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener)
  }

  get listenerCount(): number {
    return [...this.listeners.values()].reduce((total, set) => total + set.size, 0)
  }

  emit(type: string): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener()
  }
}

/** A registration that records listeners and update checks, with workers swapped by the test. */
class FakeRegistration implements RegistrationLike {
  installing: WorkerLike | null = null
  waiting: WorkerLike | null = null
  updateCalls = 0
  private onUpdateCall?: () => Promise<unknown>
  private listeners = new Map<string, Set<() => void>>()

  constructor(onUpdateCall?: () => Promise<unknown>) {
    this.onUpdateCall = onUpdateCall
  }

  update(): Promise<unknown> {
    this.updateCalls++
    return this.onUpdateCall ? this.onUpdateCall() : Promise.resolve()
  }

  addEventListener(type: string, listener: () => void): void {
    const set = this.listeners.get(type) ?? new Set()
    set.add(listener)
    this.listeners.set(type, set)
  }

  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener)
  }

  get listenerCount(): number {
    return [...this.listeners.values()].reduce((total, set) => total + set.size, 0)
  }

  emit(type: string): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener()
  }
}

/** A page-visibility double that records `visibilitychange` listeners and drives state changes. */
class FakeVisibility implements UpdateVisibility {
  visibilityState: string
  private listeners = new Set<() => void>()

  constructor(visibilityState = "visible") {
    this.visibilityState = visibilityState
  }

  addEventListener(type: "visibilitychange", listener: () => void): void {
    if (type !== "visibilitychange") return
    this.listeners.add(listener)
  }

  removeEventListener(type: "visibilitychange", listener: () => void): void {
    if (type !== "visibilitychange") return
    this.listeners.delete(listener)
  }

  get listenerCount(): number {
    return this.listeners.size
  }

  emit(): void {
    for (const listener of [...this.listeners]) listener()
  }
}

/** Minimal container double: register resolves with the registration the test handed over. */
function fakeContainer(registration: FakeRegistration, controller: unknown = {}): ContainerLike {
  return {
    controller,
    register: () => Promise.resolve(registration),
    addEventListener: () => {},
    removeEventListener: () => {},
  }
}

/** One `register` call, as {@link recordingContainer} saw it. */
interface RegisterCall {
  scriptUrl: string
  options?: { scope?: string }
}

/**
 * A container that records every `register` call and then answers with `result`.
 *
 * This is the double that makes the registration itself assertable: an `Error` result stands for a
 * script the browser could not fetch, and the recorded calls are what a wrong script URL shows up
 * in.
 */
function recordingContainer(
  result: FakeRegistration | Error,
  controller: unknown = null,
): ContainerLike & { calls: RegisterCall[] } {
  const calls: RegisterCall[] = []
  return {
    controller,
    calls,
    register(scriptUrl: string, options?: { scope?: string }) {
      calls.push({ scriptUrl, options })
      return result instanceof Error ? Promise.reject(result) : Promise.resolve(result)
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  }
}

/** Let the microtasks `startUpdates` queues run. */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

describe("serviceWorkerContainer", () => {
  it("returns the container of a host that has one", () => {
    const container = fakeContainer(new FakeRegistration())

    expect(serviceWorkerContainer({ serviceWorker: container })).toBe(container)
  })

  it("returns undefined for a host without service workers", () => {
    expect(serviceWorkerContainer({})).toBeUndefined()
  })

  it("reads the container from navigator, which is where a browser keeps it", () => {
    // The bug this replaces: the default host was `globalThis`, and `globalThis.serviceWorker`
    // exists only inside a worker's own scope — never in a page. The two lines below stand in for
    // a browser: `navigator` carries a container and the global object does not, so this passes
    // only if the lookup goes through `navigator`.
    const container = fakeContainer(new FakeRegistration())
    const host = globalThis.navigator as unknown as ServiceWorkerHost
    host.serviceWorker = container

    try {
      expect((globalThis as ServiceWorkerHost).serviceWorker).toBeUndefined()
      expect(serviceWorkerContainer()).toBe(container)
    } finally {
      delete host.serviceWorker
    }
  })

  it("returns undefined when the default host has no service worker", () => {
    // Deno has a `navigator` but no `serviceWorker` — the same shape as a server render.
    expect(serviceWorkerContainer()).toBeUndefined()
  })
})

describe("watchForUpdate", () => {
  it("reports a worker that is already waiting at registration time", () => {
    const registration = new FakeRegistration()
    registration.waiting = new FakeWorker("installed")
    let updates = 0

    watchForUpdate(registration, { hasController: () => true, onUpdate: () => updates++ })

    expect(updates).toBe(1)
  })

  it("reports a worker that finishes installing while the page is open", () => {
    const registration = new FakeRegistration()
    const installing = new FakeWorker("installing")
    registration.installing = installing
    let updates = 0
    watchForUpdate(registration, { hasController: () => true, onUpdate: () => updates++ })

    registration.emit("updatefound")
    installing.state = "installed"
    installing.emit("statechange")

    expect(updates).toBe(1)
  })

  it("stays silent while the new worker is still installing", () => {
    const registration = new FakeRegistration()
    const installing = new FakeWorker("installing")
    registration.installing = installing
    let updates = 0
    watchForUpdate(registration, { hasController: () => true, onUpdate: () => updates++ })

    registration.emit("updatefound")
    installing.emit("statechange")

    expect(updates).toBe(0)
  })

  it("stays silent on a first install, where nothing controls the page yet", () => {
    const registration = new FakeRegistration()
    const installing = new FakeWorker("installing")
    registration.installing = installing
    let updates = 0
    watchForUpdate(registration, { hasController: () => false, onUpdate: () => updates++ })

    registration.emit("updatefound")
    installing.state = "installed"
    installing.emit("statechange")

    expect(updates).toBe(0)
  })

  it("does nothing when updatefound fires without an installing worker", () => {
    const registration = new FakeRegistration()
    let updates = 0
    watchForUpdate(registration, { hasController: () => true, onUpdate: () => updates++ })

    registration.emit("updatefound")

    expect(updates).toBe(0)
  })

  it("reports a worker once however many times its installed state is announced", () => {
    const registration = new FakeRegistration()
    const installing = new FakeWorker("installing")
    registration.installing = installing
    let updates = 0
    watchForUpdate(registration, { hasController: () => true, onUpdate: () => updates++ })

    registration.emit("updatefound")
    installing.state = "installed"
    installing.emit("statechange")
    installing.emit("statechange")
    registration.emit("updatefound")
    installing.emit("statechange")

    expect(updates).toBe(1)
  })

  it("does not report a worker that was already waiting a second time from its own event", () => {
    // A registration that already has a waiting worker when the watcher attaches, followed by that
    // same worker's own state change: a browser does not produce this today, a caller's own
    // registration logic can.
    const registration = new FakeRegistration()
    const worker = new FakeWorker("installed")
    registration.waiting = worker
    let updates = 0
    watchForUpdate(registration, { hasController: () => true, onUpdate: () => updates++ })

    registration.installing = worker
    registration.emit("updatefound")
    worker.emit("statechange")

    expect(updates).toBe(1)
  })

  it("answers a second updatefound with one report, for the worker that fired", () => {
    // A second `updatefound` arrives before the first worker has finished installing. The first
    // worker is superseded: it loses its listener, and an event it still fires is asked about its
    // own state — never about the state of the worker stored after it.
    const registration = new FakeRegistration()
    const first = new FakeWorker("installing")
    const second = new FakeWorker("installing")
    let updates = 0
    watchForUpdate(registration, { hasController: () => true, onUpdate: () => updates++ })

    registration.installing = first
    registration.emit("updatefound")
    registration.installing = second
    registration.emit("updatefound")
    second.state = "installed"
    first.emit("statechange")
    expect(updates).toBe(0)

    second.emit("statechange")
    expect(updates).toBe(1)
    expect(first.listenerCount).toBe(0)
    expect(second.listenerCount).toBe(1)
  })

  it("reports a worker that is already installing when the watch starts", () => {
    const registration = new FakeRegistration()
    const installing = new FakeWorker("installing")
    registration.installing = installing
    let updates = 0
    watchForUpdate(registration, { hasController: () => true, onUpdate: () => updates++ })

    installing.state = "installed"
    installing.emit("statechange")

    expect(updates).toBe(1)
  })

  it("stays silent for an already-installing worker on a first install", () => {
    const registration = new FakeRegistration()
    const installing = new FakeWorker("installing")
    registration.installing = installing
    let updates = 0
    watchForUpdate(registration, { hasController: () => false, onUpdate: () => updates++ })

    installing.state = "installed"
    installing.emit("statechange")

    expect(updates).toBe(0)
  })

  it("reports an already-installing worker that is already installed when the watch starts", () => {
    const controlled = new FakeRegistration()
    const controlledWorker = new FakeWorker("installed")
    controlled.installing = controlledWorker
    let controlledUpdates = 0
    watchForUpdate(controlled, {
      hasController: () => true,
      onUpdate: () => controlledUpdates++,
    })
    expect(controlledUpdates).toBe(1)
    expect(controlledWorker.listenerCount).toBe(0)

    const firstInstall = new FakeRegistration()
    const firstWorker = new FakeWorker("installed")
    firstInstall.installing = firstWorker
    let firstUpdates = 0
    watchForUpdate(firstInstall, {
      hasController: () => false,
      onUpdate: () => firstUpdates++,
    })
    expect(firstUpdates).toBe(0)
    expect(firstWorker.listenerCount).toBe(0)
  })

  it("detaches statechange listener when stopped for an already-installing worker", () => {
    const registration = new FakeRegistration()
    const installing = new FakeWorker("installing")
    registration.installing = installing
    let updates = 0
    const stop = watchForUpdate(registration, {
      hasController: () => true,
      onUpdate: () => updates++,
    })

    expect(installing.listenerCount).toBe(1)
    stop()
    installing.state = "installed"
    installing.emit("statechange")

    expect(updates).toBe(0)
    expect(registration.listenerCount).toBe(0)
    expect(installing.listenerCount).toBe(0)
  })

  it("reports once without leaking a listener when updatefound follows an already-installing worker", () => {
    const registration = new FakeRegistration()
    const installing = new FakeWorker("installing")
    registration.installing = installing
    let updates = 0
    watchForUpdate(registration, { hasController: () => true, onUpdate: () => updates++ })

    registration.emit("updatefound")
    expect(installing.listenerCount).toBe(1)

    installing.state = "installed"
    installing.emit("statechange")
    registration.emit("updatefound")

    expect(updates).toBe(1)
    expect(installing.listenerCount).toBe(0)
  })

  it("detaches every listener it added", () => {
    const registration = new FakeRegistration()
    const installing = new FakeWorker("installing")
    registration.installing = installing
    let updates = 0
    const stop = watchForUpdate(registration, {
      hasController: () => true,
      onUpdate: () => updates++,
    })

    registration.emit("updatefound")
    stop()
    registration.emit("updatefound")
    installing.state = "installed"
    installing.emit("statechange")

    expect(updates).toBe(0)
    expect(registration.listenerCount).toBe(0)
    expect(installing.listenerCount).toBe(0)
  })
})

describe("skipWaiting", () => {
  it("posts the skipWaiting action to the waiting worker", () => {
    const registration = new FakeRegistration()
    const waiting = new FakeWorker("installed")
    registration.waiting = waiting

    expect(skipWaiting(registration)).toBe(true)
    expect(waiting.messages).toEqual([{ action: "skipWaiting" }])
    expect(DEFAULT_UPDATE_MESSAGE).toEqual({ action: "skipWaiting" })
  })

  it("posts the message the caller named instead of the default", () => {
    // A worker speaking another dialect is accommodated by the caller, not by this package.
    const registration = new FakeRegistration()
    const waiting = new FakeWorker("installed")
    registration.waiting = waiting

    expect(skipWaiting(registration, { type: "SKIP_WAITING" })).toBe(true)
    expect(waiting.messages).toEqual([{ type: "SKIP_WAITING" }])
  })

  it("reports false when no worker is waiting", () => {
    expect(skipWaiting(new FakeRegistration())).toBe(false)
    expect(skipWaiting(null)).toBe(false)
    expect(skipWaiting(undefined)).toBe(false)
  })
})

describe("startUpdates", () => {
  it("registers the script it was given, at the scope it was given", async () => {
    const container = recordingContainer(new FakeRegistration())

    startUpdates(container, { scriptUrl: "/app-worker.js", scope: "/app/" })
    await settle()

    expect(container.calls).toEqual([{ scriptUrl: "/app-worker.js", options: { scope: "/app/" } }])
  })

  it("registers /sw.js, with no options, when the caller names neither", async () => {
    const container = recordingContainer(new FakeRegistration())

    startUpdates(container)
    await settle()

    expect(container.calls).toEqual([{ scriptUrl: "/sw.js", options: undefined }])
  })

  it("reports an update when the registration already has a waiting worker", async () => {
    const registration = new FakeRegistration()
    registration.waiting = new FakeWorker("installed")
    const container = recordingContainer(registration)
    let updates = 0
    let registered: RegistrationLike | undefined

    startUpdates(container, {
      onRegistered: (value) => registered = value,
      onUpdate: () => updates++,
    })
    await settle()

    expect(registered).toBe(registration)
    expect(updates).toBe(1)
  })

  it("stays silent through a first install, where nothing controls the page yet", async () => {
    const registration = new FakeRegistration()
    const installing = new FakeWorker("installing")
    registration.installing = installing
    // No controller: this page is not being served by a worker, so it is the first install.
    const container = recordingContainer(registration, null)
    let updates = 0

    startUpdates(container, { onUpdate: () => updates++ })
    await settle()
    registration.emit("updatefound")
    installing.state = "installed"
    installing.emit("statechange")

    expect(updates).toBe(0)
  })

  it("reports a registration that the browser refused", async () => {
    const container = recordingContainer(new Error("the script could not be fetched"))
    const errors: unknown[] = []

    startUpdates(container, { scriptUrl: "/missing.js", onError: (error) => errors.push(error) })
    await settle()

    expect(errors.map(String)).toEqual(["Error: the script could not be fetched"])
  })

  it("abandons a registration that resolves after it was stopped", async () => {
    const registration = new FakeRegistration()
    registration.waiting = new FakeWorker("installed")
    const container = recordingContainer(registration)
    let updates = 0

    const stop = startUpdates(container, { onUpdate: () => updates++ })
    stop()
    await settle()

    expect(updates).toBe(0)
    expect(registration.listenerCount).toBe(0)
  })

  it("checks for an update when the page becomes visible after the interval", async () => {
    const registration = new FakeRegistration()
    let seenThis: unknown
    registration.update = function (this: unknown) {
      seenThis = this
      registration.updateCalls++
      return Promise.resolve()
    }
    const visibility = new FakeVisibility("hidden")
    let time = 1_000
    startUpdates(recordingContainer(registration, {}), {
      visibility,
      now: () => time,
    })
    await settle()

    time += 5 * 60_000
    visibility.visibilityState = "visible"
    visibility.emit()

    expect(DEFAULT_UPDATE_CHECK_INTERVAL_MS).toBe(5 * 60_000)
    expect(registration.updateCalls).toBe(1)
    expect(seenThis).toBe(registration)
  })

  it("does not check for an update or advance the timer when becoming hidden", async () => {
    const registration = new FakeRegistration()
    const visibility = new FakeVisibility("visible")
    let time = 1_000
    startUpdates(recordingContainer(registration, {}), {
      visibility,
      checkIntervalMs: 60_000,
      now: () => time,
    })
    await settle()

    time += 60_000
    visibility.visibilityState = "hidden"
    visibility.emit()
    expect(registration.updateCalls).toBe(0)

    visibility.visibilityState = "visible"
    visibility.emit()
    expect(registration.updateCalls).toBe(1)
  })

  it("throttles visibility checks right after registration and between checks", async () => {
    const registration = new FakeRegistration()
    const visibility = new FakeVisibility("visible")
    let time = 1_000
    startUpdates(recordingContainer(registration, {}), {
      visibility,
      checkIntervalMs: 60_000,
      now: () => time,
    })
    await settle()

    time += 59_999
    visibility.emit()
    expect(registration.updateCalls).toBe(0)

    time += 1
    visibility.emit()
    expect(registration.updateCalls).toBe(1)

    time += 59_999
    visibility.emit()
    expect(registration.updateCalls).toBe(1)

    time += 1
    visibility.emit()
    expect(registration.updateCalls).toBe(2)
  })

  it("ignores rejected and synchronously thrown update checks", async () => {
    const errors: unknown[] = []
    const rejected = new FakeRegistration(() => Promise.reject(new Error("offline")))
    const rejectedVis = new FakeVisibility("visible")
    let rejectedTime = 0
    startUpdates(recordingContainer(rejected, {}), {
      visibility: rejectedVis,
      checkIntervalMs: 1_000,
      now: () => rejectedTime,
      onError: (error) => errors.push(error),
    })
    await settle()

    rejectedTime = 1_000
    rejectedVis.emit()
    await settle()
    expect(rejected.updateCalls).toBe(1)

    const throwing = new FakeRegistration(() => {
      throw new Error("unregistered")
    })
    const throwingVis = new FakeVisibility("visible")
    let throwingTime = 0
    startUpdates(recordingContainer(throwing, {}), {
      visibility: throwingVis,
      checkIntervalMs: 1_000,
      now: () => throwingTime,
      onError: (error) => errors.push(error),
    })
    await settle()

    throwingTime = 1_000
    expect(() => throwingVis.emit()).not.toThrow()
    expect(throwing.updateCalls).toBe(1)
    expect(errors).toEqual([])
  })

  it("removes the visibility listener on stop and ignores a second stop", async () => {
    const registration = new FakeRegistration()
    const visibility = new FakeVisibility("visible")
    let time = 0
    const stop = startUpdates(recordingContainer(registration, {}), {
      visibility,
      checkIntervalMs: 1_000,
      now: () => time,
    })
    await settle()

    expect(visibility.listenerCount).toBe(1)
    stop()
    stop()
    expect(visibility.listenerCount).toBe(0)

    time = 10_000
    visibility.emit()
    expect(registration.updateCalls).toBe(0)
  })

  it("attaches no visibility listener when stopped before register resolves", async () => {
    const registration = new FakeRegistration()
    const visibility = new FakeVisibility("visible")
    const stop = startUpdates(recordingContainer(registration, {}), {
      visibility,
      checkIntervalMs: 1_000,
      now: () => 0,
    })
    stop()
    await settle()

    expect(visibility.listenerCount).toBe(0)
    expect(registration.updateCalls).toBe(0)
  })

  it("attaches no visibility listener when visibility is null or update is absent", async () => {
    const withUpdate = new FakeRegistration()
    startUpdates(recordingContainer(withUpdate, {}), {
      visibility: null,
      checkIntervalMs: 1_000,
      now: () => 0,
    })
    await settle()
    expect(withUpdate.updateCalls).toBe(0)

    const withoutUpdate: RegistrationLike = {
      installing: null,
      waiting: null,
      addEventListener: () => {},
      removeEventListener: () => {},
    }
    const visibility = new FakeVisibility("visible")
    startUpdates({
      controller: {},
      register: () => Promise.resolve(withoutUpdate),
      addEventListener: () => {},
      removeEventListener: () => {},
    }, {
      visibility,
      checkIntervalMs: 1_000,
      now: () => 0,
    })
    await settle()
    expect(visibility.listenerCount).toBe(0)
  })
})

describe("reloadOnControllerChange", () => {
  it("reloads once the new worker takes control", () => {
    const listeners = new Map<string, () => void>()
    const container: ContainerLike = {
      controller: null,
      register: () => Promise.resolve(new FakeRegistration()),
      addEventListener: (type, listener) => listeners.set(type, listener),
      removeEventListener: (type) => listeners.delete(type),
    }
    let reloads = 0
    const stop = reloadOnControllerChange(container, () => reloads++)

    listeners.get("controllerchange")?.()
    expect(reloads).toBe(1)

    stop()
    expect(listeners.has("controllerchange")).toBe(false)
  })
})

/** One empty live region that can receive focus without adding a Tab stop. */
const EMPTY_REGION =
  /^<div role="status" aria-live="polite" aria-atomic="true" tabindex="-1"(?: class="[^"]*")?><\/div>$/

describe("SWUpdater", () => {
  it("renders an empty live region, and nothing else, before an update exists", () => {
    // The region has to be there — a region created together with its first message is commonly
    // not announced at all. It has to be empty, or there is no change for a reader to hear. It
    // carries `role="status"`, `aria-live="polite"` and `aria-atomic="true"`, so the whole sentence
    // is announced politely. The browser check covers the visible focus outline.
    expect(render(<SWUpdater />)).toMatch(EMPTY_REGION)
  })

  it("keeps the live region, and only the region, when it is rendered on a server", () => {
    // Server rendering runs no effect, which is exactly what makes the component safe to mount in
    // a layout: the container it was handed is never touched, so nothing is registered and no
    // listener outlives the render. The region still has to reach the server-rendered markup,
    // because being in the page *before* anything can be said is the entire point of it; the
    // message must not, because nothing has happened yet.
    const container = recordingContainer(new FakeRegistration())

    expect(render(<SWUpdater container={container} message="Reload for the new version" />))
      .toMatch(EMPTY_REGION)
    expect(container.calls).toEqual([])
  })
})

describe("SWUpdater's words", () => {
  it("shows the English defaults when the caller passes no words", () => {
    expect(swUpdaterWords({})).toEqual({
      message: "A new version is ready",
      reload: "Reload",
      dismiss: "Dismiss",
    })
    expect(swUpdaterWords({})).toEqual(DEFAULT_SW_UPDATER_LABELS)
  })

  it("takes each of labels over its default, keeping the defaults it leaves out", () => {
    expect(swUpdaterWords({ labels: { message: "Update ready", dismiss: "Later" } })).toEqual({
      message: "Update ready",
      reload: "Reload",
      dismiss: "Later",
    })
  })

  it("lets each deprecated prop win over the matching label", () => {
    const labels = { message: "From labels", reload: "Labels reload", dismiss: "Labels dismiss" }
    expect(swUpdaterWords({ labels, message: "Old message" })).toEqual({
      ...labels,
      message: "Old message",
    })
    expect(swUpdaterWords({ labels, reloadLabel: "Old reload" }).reload).toBe("Old reload")
    expect(swUpdaterWords({ labels, dismissLabel: "Old dismiss" }).dismiss).toBe("Old dismiss")
  })
})
