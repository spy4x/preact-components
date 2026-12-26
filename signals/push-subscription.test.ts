import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { KeyValueStore } from "@spy4x/platform/universal/key-value-store"
import {
  createPushSubscription,
  type PushAction,
  type PushSubscriptionData,
  type PushSubscriptionLike,
  type PushSubscriptionOptions,
} from "./push-subscription.ts"

/** Base64url of the bytes 1, 2, 3, 250, 251, 252: it uses both `-` and `_`, and no padding. */
const PUBLIC_KEY = "AQID-vv8"
const PUBLIC_KEY_BYTES = [1, 2, 3, 250, 251, 252]
/** Another server key: the bytes 9, 9, 9. */
const OLD_KEY_BYTES = [9, 9, 9]
const ENDPOINT = "https://push.example/device-1"
/** The browser's second subscription: a new one gets a new address. */
const ENDPOINT_2 = "https://push.example/device-2"

const DESKTOP = { userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/141.0 Safari/537.36" }
const IPHONE = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1" }

/**
 * A browser the test sets up and inspects: the permission, what its prompt will answer, the one
 * subscription it can hold, and every call made to it, in order.
 */
function fakeBrowser(
  start: {
    permission?: string
    answer?: string
    subscribed?: boolean
    registered?: boolean
    /** The key the subscription it starts with was made with; `null` for a browser that hides it. */
    key?: number[] | null
  } = {},
) {
  const calls: string[] = []
  const state = {
    permission: start.permission ?? "default",
    answer: start.answer ?? "granted",
    registered: start.registered ?? true,
    subscription: null as PushSubscriptionLike | null,
    keys: [] as number[][],
    /** What `unsubscribe()` does: drop it, keep it and answer `false`, or reject. */
    unsubscribeResult: true as boolean | "throw",
    /** Set to make the next new subscription fail, as a push service that is down would. */
    subscribeError: null as Error | null,
    /** Set to make `unsubscribe()` wait for it, as a slow push service would. */
    unsubscribeGate: null as Promise<void> | null,
    made: 0,
  }
  /** What `unsubscribe()` ends with, by `state.unsubscribeResult`. */
  const drop = (): Promise<boolean> => {
    if (state.unsubscribeResult === "throw") return Promise.reject(new Error("unsubscribe broke"))
    if (state.unsubscribeResult) state.subscription = null
    return Promise.resolve(state.unsubscribeResult)
  }
  const subscription = (key: number[] | null): PushSubscriptionLike => {
    const endpoint = `https://push.example/device-${++state.made}`
    return {
      endpoint,
      options: { applicationServerKey: key && new Uint8Array(key).buffer },
      toJSON: () => ({ endpoint, keys: { p256dh: "p", auth: "a" } }),
      unsubscribe: () => {
        calls.push("unsubscribe")
        return state.unsubscribeGate ? state.unsubscribeGate.then(drop) : drop()
      },
    }
  }
  if (start.subscribed) {
    state.subscription = subscription(start.key === undefined ? PUBLIC_KEY_BYTES : start.key)
  }
  const registration = {
    pushManager: {
      getSubscription: () => Promise.resolve(state.subscription),
      // As a browser: the same subscription again for the same key, a refusal for another key.
      subscribe: (options: { userVisibleOnly: boolean; applicationServerKey: Uint8Array }) => {
        calls.push(`subscribe userVisibleOnly=${options.userVisibleOnly}`)
        const key = [...options.applicationServerKey]
        state.keys.push(key)
        const held = state.subscription
        if (held) {
          const used = held.options?.applicationServerKey
          if (!used || String([...new Uint8Array(used)]) === String(key)) {
            return Promise.resolve(held)
          }
          return Promise.reject(new DOMException("another key", "InvalidStateError"))
        }
        if (state.subscribeError) return Promise.reject(state.subscribeError)
        state.subscription = subscription(key)
        return Promise.resolve(state.subscription)
      },
    },
  }
  const listeners = new Set<() => void>()
  const page = {
    visibilityState: "visible",
    addEventListener: (_type: "visibilitychange", listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: "visibilitychange", listener: () => void) =>
      listeners.delete(listener),
  }
  return {
    state,
    calls,
    listeners,
    /** Flip the page's visibility, firing `visibilitychange` as `document` would. */
    show: (visibility: "visible" | "hidden") => {
      page.visibilityState = visibility
      listeners.forEach((listener) => listener())
    },
    ports: {
      serviceWorker: {
        getRegistration: () => Promise.resolve(state.registered ? registration : undefined),
        // Never settles when nothing is registered, as in a browser.
        ready: state.registered ? Promise.resolve(registration) : new Promise<never>(() => {}),
      },
      notification: {
        get permission() {
          return state.permission
        },
        requestPermission: () => {
          calls.push("prompt")
          state.permission = state.answer
          return Promise.resolve(state.answer)
        },
      },
      navigator: DESKTOP,
      matchMedia: () => ({ matches: false }),
      visibility: page,
    },
  }
}

/** A server the test can make refuse, and everything it was asked to do. */
function fakeServer(calls: string[]) {
  const server = {
    stored: [] as PushSubscriptionData[],
    failSave: false,
    failRemove: false,
    /** Runs inside `remove`, for a test that changes the browser while the server works. */
    onRemove: () => {},
    errors: [] as Array<[string, PushAction | "refresh"]>,
    /** An upsert, as the store asks of the caller: one entry per endpoint. */
    save: (subscription: PushSubscriptionData) => {
      calls.push("save")
      if (server.failSave) return Promise.reject(new Error("save refused"))
      server.stored = [
        ...server.stored.filter((entry) => entry.endpoint !== subscription.endpoint),
        subscription,
      ]
      return Promise.resolve()
    },
    remove: (endpoint: string) => {
      calls.push(`remove ${endpoint}`)
      server.onRemove()
      if (server.failRemove) return Promise.reject(new Error("remove refused"))
      server.stored = server.stored.filter((entry) => entry.endpoint !== endpoint)
      return Promise.resolve()
    },
    onError: (error: unknown, action: PushAction | "refresh") => {
      server.errors.push([(error as Error).message, action])
    },
  }
  return server
}

/** A store on a fake browser and a fake server. */
function setup(
  start: Parameters<typeof fakeBrowser>[0] = {},
  overrides: Partial<PushSubscriptionOptions> = {},
) {
  const browser = fakeBrowser(start)
  const server = fakeServer(browser.calls)
  const store = createPushSubscription({
    publicKey: PUBLIC_KEY,
    save: server.save,
    remove: server.remove,
    onError: server.onError,
    ...browser.ports,
    ...overrides,
  })
  return { browser, server, store }
}

/** Lets the promises a `visibilitychange` listener started settle. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** An in-memory `KeyValueStore` simulating `localStorage` across page reloads. */
function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  const store: KeyValueStore & { data: Map<string, string> } = {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
  }
  return store
}

/** A `KeyValueStore` whose every call throws, as blocked or full storage does. */
function throwingStorage(): KeyValueStore {
  return {
    getItem: () => {
      throw new Error("storage blocked")
    },
    setItem: () => {
      throw new Error("storage full")
    },
    removeItem: () => {
      throw new Error("storage blocked")
    },
  }
}

const OWNER_KEY = "push-subscription-owner"

describe("createPushSubscription: reading the device", () => {
  it("reports checking and listens to nothing until it is asked to read", () => {
    const { store, browser } = setup()

    expect(store.status.value).toBe("checking")
    expect(browser.calls).toEqual([])
    expect(browser.listeners.size).toBe(0)
  })

  it("reports off when allowed to ask and not subscribed, without opening the prompt", async () => {
    const { store, browser } = setup()

    await store.refresh()

    expect(store.status.value).toBe("off")
    expect(browser.calls).toEqual([])
  })

  it("reports on, and saves the subscription again, when the browser holds one the server lost", async () => {
    const { store, browser, server } = setup({ permission: "granted", subscribed: true })
    expect(server.stored).toEqual([])

    await store.refresh()

    expect(store.status.value).toBe("on")
    expect(browser.calls).toEqual(["save"])
    expect(server.stored).toEqual([{ endpoint: ENDPOINT, keys: { p256dh: "p", auth: "a" } }])
  })

  it("saves the browser's subscription once per page load, not on every reading", async () => {
    const { store, browser } = setup({ permission: "granted", subscribed: true })

    await store.refresh()
    await store.refresh()

    expect(browser.calls).toEqual(["save"])
  })

  it("replaces a subscription made with another server key when the page loads", async () => {
    const { store, browser, server } = setup({
      permission: "granted",
      subscribed: true,
      key: OLD_KEY_BYTES,
    })
    server.stored = [{ endpoint: ENDPOINT }]

    await store.refresh()

    expect(browser.calls).toEqual([
      "unsubscribe",
      `remove ${ENDPOINT}`,
      "subscribe userVisibleOnly=true",
      "save",
    ])
    expect(browser.state.keys).toEqual([PUBLIC_KEY_BYTES])
    expect(server.stored.map((entry) => entry.endpoint)).toEqual([ENDPOINT_2])
    expect(store.status.value).toBe("on")
  })

  it("keeps, and saves, a subscription whose key the browser does not tell", async () => {
    const { store, browser } = setup({ permission: "granted", subscribed: true, key: null })

    await store.refresh()

    expect(browser.calls).toEqual(["save"])
    expect(store.status.value).toBe("on")
  })

  it("tells onError when the save on page load fails, and tries again when the page is shown", async () => {
    const { store, browser, server } = setup({ permission: "granted", subscribed: true })
    server.failSave = true
    const stop = store.start()
    await settle()
    expect(store.status.value).toBe("on")
    expect(store.failed.value).toBe(null)
    expect(server.errors).toEqual([["save refused", "refresh"]])

    server.failSave = false
    browser.show("visible")
    await settle()

    expect(browser.calls).toEqual(["save", "save"])
    expect(server.stored).toHaveLength(1)
    stop()
  })

  it("reports off when replacing an old-key subscription fails after the old one was dropped", async () => {
    const { store, browser, server } = setup({
      permission: "granted",
      subscribed: true,
      key: OLD_KEY_BYTES,
    })
    browser.state.subscribeError = new Error("push service down")

    await store.refresh()

    expect(store.status.value).toBe("off")
    expect(server.errors).toEqual([["push service down", "refresh"]])
    expect(server.stored).toEqual([])
  })

  it("reports off for a subscription left over without the permission", async () => {
    const { store } = setup({ permission: "default", subscribed: true })

    await store.refresh()

    expect(store.status.value).toBe("off")
  })

  it("reports blocked when the browser denies notifications for the site", async () => {
    const { store } = setup({ permission: "denied" })

    await store.refresh()

    expect(store.status.value).toBe("blocked")
  })

  it("reports unsupported without a service worker, without Notification, or without a push manager", async () => {
    const noWorker = setup({}, { serviceWorker: null })
    const noNotification = setup({}, { notification: null })
    const noManager = setup({}, {
      serviceWorker: { getRegistration: () => Promise.resolve({}), ready: Promise.resolve({}) },
    })

    await Promise.all([
      noWorker.store.refresh(),
      noNotification.store.refresh(),
      noManager.store.refresh(),
    ])

    expect(noWorker.store.status.value).toBe("unsupported")
    expect(noNotification.store.status.value).toBe("unsupported")
    // Decided from the missing port, not from an error caught on the way.
    expect(noNotification.server.errors).toEqual([])
    expect(noManager.store.status.value).toBe("unsupported")
  })

  it("reports needs-install on an iPhone in a browser tab, and unsupported once installed there", async () => {
    const tab = setup({}, { notification: null, navigator: IPHONE })
    const installed = setup({}, {
      notification: null,
      navigator: IPHONE,
      matchMedia: () => ({ matches: true }),
    })

    await Promise.all([tab.store.refresh(), installed.store.refresh()])

    expect(tab.store.status.value).toBe("needs-install")
    expect(installed.store.status.value).toBe("unsupported")
  })

  it("reports unavailable when the server has no key, and checking while the key loads", async () => {
    const none = setup({}, { publicKey: null })
    const empty = setup({}, { publicKey: "" })
    const loading = setup({}, { publicKey: undefined })

    await Promise.all([none.store.refresh(), empty.store.refresh(), loading.store.refresh()])

    expect(none.store.status.value).toBe("unavailable")
    expect(empty.store.status.value).toBe("unavailable")
    expect(loading.store.status.value).toBe("checking")
  })

  it("reads options given as a function again, so a key that arrives later counts", async () => {
    const browser = fakeBrowser()
    const server: { publicKey?: string } = {}
    const store = createPushSubscription(() => ({
      publicKey: server.publicKey,
      save: () => {},
      remove: () => {},
      ...browser.ports,
    }))

    await store.refresh()
    expect(store.status.value).toBe("checking")
    server.publicKey = PUBLIC_KEY
    await store.refresh()

    expect(store.status.value).toBe("off")
  })

  it("reports unsupported and tells onError when the browser refuses the lookup", async () => {
    const { store, server } = setup({}, {
      serviceWorker: {
        getRegistration: () => Promise.reject(new Error("insecure page")),
        ready: new Promise<never>(() => {}),
      },
    })

    await store.refresh()

    expect(store.status.value).toBe("unsupported")
    expect(server.errors).toEqual([["insecure page", "refresh"]])
  })
})

describe("createPushSubscription: turning on", () => {
  it("asks permission, subscribes with the decoded key, saves the subscription, and reports on", async () => {
    const { store, browser, server } = setup()
    await store.refresh()

    await store.enable()

    expect(browser.calls).toEqual(["prompt", "subscribe userVisibleOnly=true", "save"])
    expect(browser.state.keys).toEqual([PUBLIC_KEY_BYTES])
    expect(server.stored).toEqual([{ endpoint: ENDPOINT, keys: { p256dh: "p", auth: "a" } }])
    expect(store.status.value).toBe("on")
    expect(store.busy.value).toBe(null)
    expect(store.failed.value).toBe(null)
  })

  it("does not ask again when permission is already granted", async () => {
    const { store, browser } = setup({ permission: "granted" })

    await store.enable()

    expect(browser.calls).toEqual(["subscribe userVisibleOnly=true", "save"])
    expect(store.status.value).toBe("on")
  })

  it("reports blocked, with no subscription and no failure, when the person denies the prompt", async () => {
    const { store, browser } = setup({ answer: "denied" })
    await store.refresh()

    await store.enable()

    expect(browser.calls).toEqual(["prompt"])
    expect(store.status.value).toBe("blocked")
    expect(store.failed.value).toBe(null)
  })

  it("stays off, with no subscription and no failure, when the person closes the prompt", async () => {
    const { store, browser } = setup({ answer: "default" })
    await store.refresh()

    await store.enable()

    expect(browser.calls).toEqual(["prompt"])
    expect(store.status.value).toBe("off")
    expect(store.failed.value).toBe(null)
  })

  it("asks the server to forget it and unsubscribes again when save fails, reports the failure, and stays off", async () => {
    const { store, browser, server } = setup()
    server.failSave = true

    await store.enable()

    expect(browser.calls).toEqual([
      "prompt",
      "subscribe userVisibleOnly=true",
      "save",
      `remove ${ENDPOINT}`,
      "unsubscribe",
    ])
    expect(browser.state.subscription).toBe(null)
    expect(store.status.value).toBe("off")
    expect(store.failed.value).toBe("enable")
    expect(server.errors).toEqual([["save refused", "enable"]])
  })

  for (const kept of [false, "throw"] as const) {
    const how = kept === "throw" ? "unsubscribe rejects" : "the browser keeps the subscription"
    it(`reports off, never on, when save fails and ${how}, and the next press succeeds`, async () => {
      const { store, browser, server } = setup()
      server.failSave = true
      browser.state.unsubscribeResult = kept

      await store.enable()

      expect(browser.state.subscription).not.toBe(null)
      expect(store.status.value).toBe("off")
      expect(store.failed.value).toBe("enable")
      expect(server.errors).toEqual([
        [
          kept === "throw"
            ? "unsubscribe broke"
            : "createPushSubscription: the browser kept the subscription",
          "refresh",
        ],
        ["save refused", "enable"],
      ])
      // Coming back to the page does not turn it on behind the person's back either.
      await store.refresh()
      expect(store.status.value).toBe("off")
      expect(server.stored).toEqual([])

      server.failSave = false
      await store.enable()

      expect(store.status.value).toBe("on")
      expect(store.failed.value).toBe(null)
      expect(server.stored.map((entry) => entry.endpoint)).toEqual([ENDPOINT])
    })
  }

  it("replaces a subscription left over under another key when the browser refuses a second one", async () => {
    const { store, browser, server } = setup({ subscribed: true, key: OLD_KEY_BYTES })
    server.stored = [{ endpoint: ENDPOINT }]
    await store.refresh()
    expect(store.status.value).toBe("off")

    await store.enable()

    expect(browser.calls).toEqual([
      "prompt",
      "subscribe userVisibleOnly=true",
      "unsubscribe",
      `remove ${ENDPOINT}`,
      "subscribe userVisibleOnly=true",
      "save",
    ])
    expect(server.stored.map((entry) => entry.endpoint)).toEqual([ENDPOINT_2])
    expect(store.status.value).toBe("on")
    expect(store.failed.value).toBe(null)
  })

  it("reports off with the failure when the left-over subscription cannot be dropped, never on", async () => {
    const { store, browser } = setup({ subscribed: true, key: OLD_KEY_BYTES })
    browser.state.unsubscribeResult = false

    await store.enable()

    expect(store.status.value).toBe("off")
    expect(store.failed.value).toBe("enable")
    expect(browser.calls).not.toContain("save")
  })

  it("fails without opening the prompt when the server has no key", async () => {
    const { store, browser } = setup({}, { publicKey: null })

    await store.enable()

    expect(browser.calls).toEqual([])
    expect(store.failed.value).toBe("enable")
    expect(store.status.value).toBe("unavailable")
  })

  it("a reading that started before turning on does not overwrite its result", async () => {
    const browser = fakeBrowser({ permission: "granted" })
    const server = fakeServer(browser.calls)
    const registration = (await browser.ports.serviceWorker.getRegistration())!
    let release = () => {}
    let lookups = 0
    const slow = {
      pushManager: {
        ...registration.pushManager,
        // The first lookup, the reading's, found nothing and answers only when the test lets it.
        getSubscription: () =>
          lookups++ === 0
            ? new Promise<null>((resolve) => (release = () => resolve(null)))
            : registration.pushManager.getSubscription(),
      },
    }
    const store = createPushSubscription({
      publicKey: PUBLIC_KEY,
      save: server.save,
      remove: server.remove,
      ...browser.ports,
      serviceWorker: { ready: Promise.resolve(slow), getRegistration: () => Promise.resolve(slow) },
    })

    const older = store.refresh()
    await settle()
    await store.enable()
    expect(store.status.value).toBe("on")
    release()
    await older

    expect(store.status.value).toBe("on")
    expect(server.stored).toHaveLength(1)
  })

  it("waits for the save of the page load before it acts", async () => {
    const browser = fakeBrowser({ permission: "granted", subscribed: true })
    const calls: string[] = []
    let saved = () => {}
    const store = createPushSubscription({
      publicKey: PUBLIC_KEY,
      save: () => {
        calls.push("save")
        return new Promise<void>((resolve) => (saved = resolve))
      },
      remove: () => {
        calls.push("remove")
      },
      ...browser.ports,
    })
    const reading = store.refresh()
    await settle()

    const turningOff = store.disable()
    await settle()
    expect(calls).toEqual(["save"])
    saved()
    await Promise.all([reading, turningOff])

    expect(calls).toEqual(["save", "remove"])
    expect(store.status.value).toBe("off")
  })

  it("fails instead of waiting for ever when the app registered no service worker", async () => {
    const { store, server } = setup({ permission: "granted", registered: false })

    await store.enable()

    expect(store.failed.value).toBe("enable")
    expect(server.errors.map(([, action]) => action)).toEqual(["enable"])
    expect(store.status.value).toBe("off")
  })

  it("fails, without subscribing, on a key that is not base64url", async () => {
    const { store, browser } = setup({ permission: "granted" }, { publicKey: "not base64url!" })

    await store.enable()

    expect(browser.calls).toEqual([])
    expect(store.failed.value).toBe("enable")
  })

  it("is busy with the action while it runs, and ignores a second action until it ends", async () => {
    const { store, browser } = setup({ permission: "granted", subscribed: true })

    const first = store.disable()
    expect(store.busy.value).toBe("disable")
    await store.enable()
    await first

    expect(browser.calls).toEqual([`remove ${ENDPOINT}`, "unsubscribe"])
    expect(store.status.value).toBe("off")
    expect(store.busy.value).toBe(null)
  })
})

describe("createPushSubscription: turning off", () => {
  it("removes the subscription from the server by its endpoint, then unsubscribes, and reports off", async () => {
    const { store, browser, server } = setup({ permission: "granted", subscribed: true })
    server.stored = [{ endpoint: ENDPOINT }]

    await store.disable()

    expect(browser.calls).toEqual([`remove ${ENDPOINT}`, "unsubscribe"])
    expect(server.stored).toEqual([])
    expect(browser.state.subscription).toBe(null)
    expect(store.status.value).toBe("off")
  })

  it("keeps the browser's subscription and stays on when the server refuses the removal", async () => {
    const { store, browser, server } = setup({ permission: "granted", subscribed: true })
    await store.refresh()
    server.failRemove = true

    await store.disable()

    expect(browser.calls).toEqual(["save", `remove ${ENDPOINT}`])
    expect(browser.state.subscription).not.toBe(null)
    expect(store.status.value).toBe("on")
    expect(store.failed.value).toBe("disable")
  })

  it("reports a failure, stays on, and saves it again when the browser keeps the subscription", async () => {
    const { store, browser, server } = setup({ permission: "granted", subscribed: true })
    await store.refresh()
    browser.state.unsubscribeResult = false

    await store.disable()

    expect(store.status.value).toBe("on")
    expect(store.failed.value).toBe("disable")
    expect(browser.calls).toEqual(["save", `remove ${ENDPOINT}`, "unsubscribe", "save"])
    expect(server.stored.map((entry) => entry.endpoint)).toEqual([ENDPOINT])
  })

  it("a reading that ends while turning off is in flight does not save the subscription back", async () => {
    const { store, browser, server } = setup({ permission: "granted", subscribed: true })
    await store.refresh()
    let unsubscribed = () => {}
    browser.state.unsubscribeGate = new Promise((resolve) => (unsubscribed = resolve))

    const turningOff = store.disable()
    await settle()
    await store.refresh()
    expect(browser.calls).toEqual(["save", `remove ${ENDPOINT}`, "unsubscribe"])
    expect(store.status.value).toBe("on")
    unsubscribed()
    await turningOff

    expect(store.status.value).toBe("off")
    expect(server.stored).toEqual([])
  })

  it("reports blocked, not off, when notifications were blocked while turning off", async () => {
    const { store, browser, server } = setup({ permission: "granted", subscribed: true })
    await store.refresh()
    server.onRemove = () => (browser.state.permission = "denied")

    await store.disable()

    expect(store.failed.value).toBe(null)
    expect(store.status.value).toBe("blocked")
  })

  it("clears the last failure when the next action starts", async () => {
    const { store, server } = setup({ permission: "granted", subscribed: true })
    server.failRemove = true
    await store.disable()
    expect(store.failed.value).toBe("disable")
    server.failRemove = false

    await store.disable()

    expect(store.failed.value).toBe(null)
    expect(store.status.value).toBe("off")
  })
})

describe("createPushSubscription: the test notification", () => {
  it("runs sendTest and reports sent, until the next action starts", async () => {
    let tests = 0
    const { store } = setup({ permission: "granted", subscribed: true }, {
      sendTest: () => {
        tests++
      },
    })

    await store.test()
    expect(tests).toBe(1)
    expect(store.sent.value).toBe(true)
    await store.disable()

    expect(store.sent.value).toBe(false)
  })

  it("reports the test as failed when sendTest rejects", async () => {
    const { store } = setup({ permission: "granted", subscribed: true }, {
      sendTest: () => Promise.reject(new Error("no route")),
    })
    await store.refresh()

    await store.test()

    expect(store.failed.value).toBe("test")
    expect(store.sent.value).toBe(false)
    expect(store.status.value).toBe("on")
  })
})

describe("createPushSubscription: coming back to the page", () => {
  it("reports blocked, and asks the server to forget the device, when the permission was revoked while the page was hidden", async () => {
    const { store, browser, server } = setup({ permission: "granted", subscribed: true })
    const stop = store.start()
    await settle()
    expect(store.status.value).toBe("on")

    browser.show("hidden")
    browser.state.permission = "denied"
    browser.state.subscription = null
    await settle()
    expect(store.status.value).toBe("on")
    browser.show("visible")
    await settle()

    expect(store.status.value).toBe("blocked")
    expect(browser.calls).toEqual(["save", `remove ${ENDPOINT}`])
    expect(server.stored).toEqual([])
    // Once is enough.
    browser.show("visible")
    await settle()
    expect(browser.calls).toHaveLength(2)
    stop()
  })

  it("asks the server to forget a device turned on in this page load once it is blocked", async () => {
    const { store, browser, server } = setup()
    await store.enable()
    expect(server.stored).toHaveLength(1)

    browser.state.permission = "denied"
    browser.state.subscription = null
    await store.refresh()

    expect(store.status.value).toBe("blocked")
    expect(server.stored).toEqual([])
  })

  it("reports off again when the block was lifted while the page was hidden", async () => {
    const { store, browser } = setup({ permission: "denied" })
    const stop = store.start()
    await settle()
    expect(store.status.value).toBe("blocked")

    browser.state.permission = "default"
    browser.show("visible")
    await settle()

    expect(store.status.value).toBe("off")
    stop()
  })

  it("stops listening when the function start returned is called", async () => {
    const { store, browser } = setup({ permission: "granted", subscribed: true })
    const stop = store.start()
    await settle()
    expect(browser.listeners.size).toBe(1)

    stop()
    browser.state.permission = "denied"
    browser.show("visible")
    await settle()

    expect(browser.listeners.size).toBe(0)
    expect(store.status.value).toBe("on")
  })

  it("keeps the newer reading when an older one ends after it", async () => {
    const browser = fakeBrowser({ permission: "granted", subscribed: true })
    const pending: Array<() => void> = []
    const registration = await browser.ports.serviceWorker.getRegistration()
    const store = createPushSubscription({
      publicKey: PUBLIC_KEY,
      save: () => {},
      remove: () => {},
      ...browser.ports,
      serviceWorker: {
        ready: browser.ports.serviceWorker.ready,
        // Each lookup waits until the test lets it through.
        getRegistration: () => new Promise((resolve) => pending.push(() => resolve(registration))),
      },
    })

    const older = store.refresh()
    browser.state.permission = "denied"
    const newer = store.refresh()
    await newer
    expect(store.status.value).toBe("blocked")
    pending.forEach((release) => release())
    await older

    expect(store.status.value).toBe("blocked")
  })
})

describe("createPushSubscription: signing out with reset", () => {
  it("removes from the server, unsubscribes, clears signals, and clears the stored owner", async () => {
    const storage = memoryStorage({ [OWNER_KEY]: "user-a" })
    const { store, browser, server } = setup(
      { permission: "granted", subscribed: true },
      { userId: "user-a", storage, sendTest: () => {} },
    )
    await store.refresh()
    await store.test()
    expect(store.status.value).toBe("on")
    expect(store.sent.value).toBe(true)
    expect(storage.getItem(OWNER_KEY)).toBe("user-a")
    browser.calls.length = 0

    await store.reset()

    expect(browser.calls).toEqual([`remove ${ENDPOINT}`, "unsubscribe"])
    expect(server.stored).toEqual([])
    expect(browser.state.subscription).toBe(null)
    expect(store.status.value).toBe("off")
    expect(store.failed.value).toBe(null)
    expect(store.sent.value).toBe(false)
    expect(storage.getItem(OWNER_KEY)).toBe(null)
  })

  it("clears a previous action failure when reset finishes", async () => {
    const storage = memoryStorage()
    const { store, server } = setup(
      { permission: "granted", subscribed: true },
      { userId: "user-a", storage, sendTest: () => Promise.reject(new Error("boom")) },
    )
    await store.test()
    expect(store.failed.value).toBe("test")
    server.errors.length = 0

    await store.reset()

    expect(store.failed.value).toBe(null)
    expect(store.status.value).toBe("off")
  })

  it("still unsubscribes and clears state when remove rejects", async () => {
    const storage = memoryStorage({ [OWNER_KEY]: "user-a" })
    const { store, browser, server } = setup(
      { permission: "granted", subscribed: true },
      { userId: "user-a", storage },
    )
    await store.refresh()
    server.failRemove = true
    browser.calls.length = 0

    await store.reset()

    expect(browser.calls).toEqual([`remove ${ENDPOINT}`, "unsubscribe"])
    expect(browser.state.subscription).toBe(null)
    expect(store.status.value).toBe("off")
    expect(store.failed.value).toBe(null)
    expect(storage.getItem(OWNER_KEY)).toBe(null)
    expect(server.errors).toEqual([["remove refused", "refresh"]])
  })

  it("waits for an in-flight enable before removing and unsubscribing", async () => {
    const storage = memoryStorage()
    const browser = fakeBrowser({ permission: "granted" })
    let releaseSave = () => {}
    const server = fakeServer(browser.calls)
    const store = createPushSubscription({
      publicKey: PUBLIC_KEY,
      userId: "user-a",
      storage,
      save: (subscription) => {
        browser.calls.push("save")
        server.stored.push(subscription)
        return new Promise<void>((resolve) => {
          releaseSave = resolve
        })
      },
      remove: server.remove,
      onError: server.onError,
      ...browser.ports,
    })

    const enabling = store.enable()
    await settle()
    const resetting = store.reset()
    await settle()
    expect(browser.calls).toEqual(["subscribe userVisibleOnly=true", "save"])

    releaseSave()
    await Promise.all([enabling, resetting])

    expect(browser.calls).toEqual([
      "subscribe userVisibleOnly=true",
      "save",
      `remove ${ENDPOINT}`,
      "unsubscribe",
    ])
    expect(browser.state.subscription).toBe(null)
    expect(server.stored).toEqual([])
    expect(store.status.value).toBe("off")
    expect(storage.getItem(OWNER_KEY)).toBe(null)
  })

  it("waits for an in-flight refresh sync before removing and unsubscribing", async () => {
    const storage = memoryStorage({ [OWNER_KEY]: "user-a" })
    const browser = fakeBrowser({ permission: "granted", subscribed: true })
    let releaseSave = () => {}
    const server = fakeServer(browser.calls)
    const store = createPushSubscription({
      publicKey: PUBLIC_KEY,
      userId: "user-a",
      storage,
      save: (subscription) => {
        browser.calls.push("save")
        server.stored.push(subscription)
        return new Promise<void>((resolve) => {
          releaseSave = resolve
        })
      },
      remove: server.remove,
      onError: server.onError,
      ...browser.ports,
    })

    const reading = store.refresh()
    await settle()
    const resetting = store.reset()
    await settle()
    expect(browser.calls).toEqual(["save"])

    releaseSave()
    await Promise.all([reading, resetting])

    expect(browser.calls).toEqual(["save", `remove ${ENDPOINT}`, "unsubscribe"])
    expect(browser.state.subscription).toBe(null)
    expect(server.stored).toEqual([])
    expect(store.status.value).toBe("off")
    expect(storage.getItem(OWNER_KEY)).toBe(null)
  })

  it("serializes concurrent resets and ignores actions while reset runs", async () => {
    const storage = memoryStorage({ [OWNER_KEY]: "user-a" })
    const { store, browser } = setup(
      { permission: "granted", subscribed: true },
      { userId: "user-a", storage, sendTest: () => {} },
    )
    let releaseUnsubscribe = () => {}
    browser.state.unsubscribeGate = new Promise((resolve) => {
      releaseUnsubscribe = resolve
    })

    const first = store.reset()
    await settle()
    const second = store.reset()
    await store.enable()
    await store.disable()
    await store.test()
    expect(browser.calls).toEqual([`remove ${ENDPOINT}`, "unsubscribe"])

    releaseUnsubscribe()
    await Promise.all([first, second])

    expect(browser.calls).toEqual([`remove ${ENDPOINT}`, "unsubscribe"])
    expect(store.status.value).toBe("off")
    expect(store.busy.value).toBe(null)
    expect(store.sent.value).toBe(false)
    expect(storage.getItem(OWNER_KEY)).toBe(null)
  })

  it("clears state when there is no subscription, getRegistration rejects, or unsubscribe fails", async () => {
    const none = setup({}, { storage: memoryStorage({ [OWNER_KEY]: "user-a" }) })
    await none.store.reset()
    expect(none.store.status.value).toBe("off")
    expect(none.browser.calls).toEqual([])

    const brokenRegStorage = memoryStorage({ [OWNER_KEY]: "user-a" })
    const browser = fakeBrowser({ permission: "granted", subscribed: true })
    const server = fakeServer(browser.calls)
    const brokenReg = createPushSubscription({
      publicKey: PUBLIC_KEY,
      userId: "user-a",
      storage: brokenRegStorage,
      save: server.save,
      remove: server.remove,
      onError: server.onError,
      ...browser.ports,
    })
    await brokenReg.refresh()
    browser.calls.length = 0
    browser.ports.serviceWorker.getRegistration = () => Promise.reject(new Error("no worker"))
    await brokenReg.reset()
    expect(brokenReg.status.value).toBe("off")
    expect(brokenRegStorage.getItem(OWNER_KEY)).toBe(null)
    expect(browser.calls).toEqual([`remove ${ENDPOINT}`])
    expect(server.errors).toEqual([["no worker", "refresh"]])

    for (const result of [false, "throw"] as const) {
      const storage = memoryStorage({ [OWNER_KEY]: "user-a" })
      const entry = setup(
        { permission: "granted", subscribed: true },
        { userId: "user-a", storage },
      )
      entry.browser.state.unsubscribeResult = result
      await entry.store.reset()
      expect(entry.store.status.value).toBe("off")
      expect(entry.store.failed.value).toBe(null)
      expect(storage.getItem(OWNER_KEY)).toBe(null)
      entry.browser.state.unsubscribeResult = true
      await entry.store.refresh()
      expect(entry.browser.calls).toEqual([`remove ${ENDPOINT}`, "unsubscribe", "unsubscribe"])
      expect(entry.store.status.value).toBe("off")
      expect(entry.server.errors).toEqual([
        [
          result === "throw"
            ? "unsubscribe broke"
            : "createPushSubscription: the browser kept the subscription",
          "refresh",
        ],
      ])
    }
  })

  it("waits for an in-flight disable before clearing state", async () => {
    const storage = memoryStorage({ [OWNER_KEY]: "user-a" })
    const { store, browser } = setup(
      { permission: "granted", subscribed: true },
      { userId: "user-a", storage },
    )
    let releaseUnsubscribe = () => {}
    browser.state.unsubscribeGate = new Promise((resolve) => {
      releaseUnsubscribe = resolve
    })

    const disabling = store.disable()
    await settle()
    let resetDone = false
    const resetting = store.reset().then(() => {
      resetDone = true
    })
    await settle()
    expect(resetDone).toBe(false)
    expect(browser.calls).toEqual([`remove ${ENDPOINT}`, "unsubscribe"])

    releaseUnsubscribe()
    await Promise.all([disabling, resetting])

    expect(resetDone).toBe(true)
    expect(browser.state.subscription).toBe(null)
    expect(store.status.value).toBe("off")
    expect(store.busy.value).toBe(null)
    expect(storage.getItem(OWNER_KEY)).toBe(null)
  })

  it("waits for an in-flight test before clearing state", async () => {
    const storage = memoryStorage({ [OWNER_KEY]: "user-a" })
    let releaseTest = () => {}
    const { store, browser } = setup(
      { permission: "granted", subscribed: true },
      {
        userId: "user-a",
        storage,
        sendTest: () =>
          new Promise<void>((resolve) => {
            releaseTest = resolve
          }),
      },
    )

    const testing = store.test()
    await settle()
    let resetDone = false
    const resetting = store.reset().then(() => {
      resetDone = true
    })
    await settle()
    expect(resetDone).toBe(false)
    expect(browser.calls).toEqual([])

    releaseTest()
    await Promise.all([testing, resetting])

    expect(resetDone).toBe(true)
    expect(browser.calls).toEqual([`remove ${ENDPOINT}`, "unsubscribe"])
    expect(store.sent.value).toBe(false)
    expect(store.status.value).toBe("off")
    expect(store.busy.value).toBe(null)
    expect(storage.getItem(OWNER_KEY)).toBe(null)
  })

  it("ignores a refresh started while reset is running", async () => {
    const storage = memoryStorage({ [OWNER_KEY]: "user-a" })
    const { store, browser } = setup(
      { permission: "granted", subscribed: true },
      { userId: "user-a", storage },
    )
    let releaseUnsubscribe = () => {}
    browser.state.unsubscribeGate = new Promise((resolve) => {
      releaseUnsubscribe = resolve
    })

    const resetting = store.reset()
    await settle()
    await store.refresh()
    expect(store.status.value).toBe("checking")
    expect(browser.calls).toEqual([`remove ${ENDPOINT}`, "unsubscribe"])

    releaseUnsubscribe()
    await resetting

    expect(store.status.value).toBe("off")
    expect(browser.calls).toEqual([`remove ${ENDPOINT}`, "unsubscribe"])
    expect(storage.getItem(OWNER_KEY)).toBe(null)
  })

  it("does not run refresh from a failing enable while reset is waiting on it", async () => {
    const storage = memoryStorage()
    const browser = fakeBrowser({ permission: "granted" })
    const server = fakeServer(browser.calls)
    let getRegistrationCalls = 0
    let rejectSave = (_error: Error) => {}
    const store = createPushSubscription({
      publicKey: PUBLIC_KEY,
      userId: "user-a",
      storage,
      save: () => {
        browser.calls.push("save")
        return new Promise<void>((_resolve, reject) => {
          rejectSave = reject
        })
      },
      remove: server.remove,
      onError: server.onError,
      ...browser.ports,
      serviceWorker: {
        ready: browser.ports.serviceWorker.ready,
        getRegistration: () => {
          getRegistrationCalls++
          return browser.ports.serviceWorker.getRegistration()
        },
      },
    })

    const enabling = store.enable()
    await settle()
    const resetting = store.reset()
    await settle()
    rejectSave(new Error("save refused"))
    await Promise.all([enabling, resetting])

    expect(getRegistrationCalls).toBe(2)
    expect(server.errors).toEqual([["save refused", "enable"]])
    expect(store.status.value).toBe("off")
    expect(store.failed.value).toBe(null)
    expect(storage.getItem(OWNER_KEY)).toBe(null)
  })
})

describe("createPushSubscription: owner scoping with userId", () => {
  it("reports on and repairs via save after reload for the same userId", async () => {
    const storage = memoryStorage()
    const browser = fakeBrowser({ permission: "granted" })
    const server = fakeServer(browser.calls)
    const first = createPushSubscription({
      publicKey: PUBLIC_KEY,
      userId: "user-a",
      storage,
      save: server.save,
      remove: server.remove,
      onError: server.onError,
      ...browser.ports,
    })
    await first.enable()
    expect(storage.getItem(OWNER_KEY)).toBe("user-a")

    // Simulate reload: fresh store with empty server state and same storage/browser.
    server.stored = []
    browser.calls.length = 0
    const reloaded = createPushSubscription({
      publicKey: PUBLIC_KEY,
      userId: "user-a",
      storage,
      save: server.save,
      remove: server.remove,
      onError: server.onError,
      ...browser.ports,
    })
    await reloaded.refresh()

    expect(reloaded.status.value).toBe("on")
    expect(browser.calls).toEqual(["save"])
    expect(server.stored.map((entry) => entry.endpoint)).toEqual([ENDPOINT])
  })

  it("reports off, skips save, and unsubscribes a leftover subscription belonging to another userId", async () => {
    const storage = memoryStorage({ [OWNER_KEY]: "user-a" })
    const { store, browser, server } = setup(
      { permission: "granted", subscribed: true },
      { userId: "user-b", storage },
    )

    await store.refresh()

    expect(store.status.value).toBe("off")
    expect(browser.calls).toEqual(["unsubscribe"])
    expect(browser.state.subscription).toBe(null)
    expect(server.stored).toEqual([])
    expect(storage.getItem(OWNER_KEY)).toBe(null)
  })

  for (const result of [false, "throw"] as const) {
    it(`retries foreign cleanup after unsubscribe failure (${result})`, async () => {
      const storage = memoryStorage({ [OWNER_KEY]: "user-a" })
      const { store, browser, server } = setup(
        { permission: "granted", subscribed: true },
        { userId: "user-b", storage },
      )
      browser.state.unsubscribeResult = result
      await store.refresh()
      expect(store.status.value).toBe("off")
      expect(storage.getItem(OWNER_KEY)).toBe("user-a")
      expect(server.errors).toEqual([[
        result === "throw"
          ? "unsubscribe broke"
          : "createPushSubscription: the browser kept the subscription",
        "refresh",
      ]])
      browser.state.unsubscribeResult = true
      await store.refresh()
      expect(browser.calls).toEqual(["unsubscribe", "unsubscribe"])
      expect(server.stored).toEqual([])
      expect(storage.getItem(OWNER_KEY)).toBe(null)
    })
  }

  for (const stage of ["lookup", "rejected remove"]) {
    for (const retry of [false, true]) {
      it(`unsubscribes when the session ends during ${stage} (retry: ${retry})`, async () => {
        const storage = memoryStorage({ [OWNER_KEY]: "user-a" })
        const browser = fakeBrowser({ permission: "granted", subscribed: true })
        const server = fakeServer(browser.calls)
        let userId: string | null = "user-a"
        const store = createPushSubscription(() => ({
          publicKey: PUBLIC_KEY,
          userId,
          storage,
          ...browser.ports,
          save: server.save,
          remove: server.remove,
          onError: server.onError,
        }))
        if (stage === "lookup") {
          const lookup = browser.ports.serviceWorker.getRegistration
          browser.ports.serviceWorker.getRegistration = () => {
            userId = null
            return lookup()
          }
        } else {
          server.failRemove = true
          server.onRemove = () => {
            userId = null
          }
        }
        browser.state.unsubscribeResult = !retry
        await store.reset()
        const calls = stage === "lookup" ? [] : [`remove ${ENDPOINT}`]
        expect(browser.calls).toEqual([...calls, "unsubscribe"])
        expect(storage.getItem(OWNER_KEY)).toBe(null)
        if (stage !== "lookup") expect(server.errors[0]).toEqual(["remove refused", "refresh"])
        if (retry) {
          browser.state.unsubscribeResult = true
          await store.refresh()
          expect(browser.calls).toEqual([...calls, "unsubscribe", "unsubscribe"])
        }
        expect(browser.state.subscription).toBe(null)
        expect(store.status.value).toBe("off")
      })
    }
  }

  it("retries failed reset after sign-out without saving or removing again", async () => {
    const storage = memoryStorage({ [OWNER_KEY]: "user-a" })
    const browser = fakeBrowser({ permission: "granted", subscribed: true })
    const server = fakeServer(browser.calls)
    let userId: string | null = "user-a"
    const store = createPushSubscription(() => ({
      publicKey: PUBLIC_KEY,
      userId,
      storage,
      ...browser.ports,
      save: server.save,
      remove: server.remove,
    }))
    browser.state.unsubscribeResult = false
    await store.reset()
    userId = null
    browser.state.unsubscribeResult = true
    await store.refresh()
    expect(browser.calls).toEqual([`remove ${ENDPOINT}`, "unsubscribe", "unsubscribe"])
    expect(store.status.value).toBe("off")
  })

  for (const stage of ["permission", "save"]) {
    for (const next of ["user-b", null]) {
      it(`stops enable when the user changes to ${next} during ${stage}`, async () => {
        const storage = memoryStorage()
        const browser = fakeBrowser()
        const server = fakeServer(browser.calls)
        let userId: string | null = "user-a"
        const started = Promise.withResolvers<void>()
        const resume = Promise.withResolvers<void>()
        const pause = () => {
          started.resolve()
          return resume.promise
        }
        if (stage === "permission") {
          browser.ports.notification.requestPermission = async () => {
            await pause()
            return "granted"
          }
        }
        const store = createPushSubscription(() => ({
          publicKey: PUBLIC_KEY,
          userId,
          storage,
          ...browser.ports,
          save: stage === "save" ? pause : server.save,
          remove: server.remove,
        }))
        const enabling = store.enable()
        await started.promise
        userId = next
        resume.resolve()
        await enabling
        expect(browser.calls).not.toContain("save")
        expect(browser.calls).not.toContain(`remove ${ENDPOINT}`)
        expect(browser.state.subscription).toBe(null)
        expect(store.status.value).toBe("off")
        expect(storage.getItem(OWNER_KEY)).toBe(null)
      })
    }
  }

  for (const action of ["reset", "disable"] as const) {
    it(`leaves a newer tab's subscription intact on stale ${action}`, async () => {
      const storage = memoryStorage()
      const browser = fakeBrowser({ permission: "granted" })
      const server = fakeServer(browser.calls)
      const options = {
        publicKey: PUBLIC_KEY,
        storage,
        ...browser.ports,
        save: server.save,
        remove: server.remove,
      }
      const first = createPushSubscription({ ...options, userId: "user-a" })
      const second = createPushSubscription({ ...options, userId: "user-b" })
      await first.enable()
      await second.enable()
      browser.calls.length = 0
      await first[action]()
      expect(browser.calls).toEqual([])
      expect(browser.state.subscription?.endpoint).toBe(ENDPOINT_2)
      expect(storage.getItem(OWNER_KEY)).toBe("user-b")
      expect(first.status.value).toBe("off")
    })

    it(`stops ${action} if ownership changes during remove`, async () => {
      const storage = memoryStorage({ [OWNER_KEY]: "user-a" })
      const { store, browser, server } = setup({ permission: "granted", subscribed: true }, {
        userId: "user-a",
        storage,
      })
      server.onRemove = () => storage.setItem(OWNER_KEY, "user-b")
      await store[action]()
      expect(browser.calls).toEqual([`remove ${ENDPOINT}`])
      expect(storage.getItem(OWNER_KEY)).toBe("user-b")
    })
  }

  it("leaves another tab's subscription intact when a late save fails", async () => {
    const storage = memoryStorage()
    const { store, browser } = setup({ permission: "granted" }, {
      userId: "user-a",
      storage,
      save: () => {
        storage.setItem(OWNER_KEY, "user-b")
        throw new Error("save refused")
      },
    })
    await store.enable()
    expect(browser.calls).toEqual(["subscribe userVisibleOnly=true"])
    expect(storage.getItem(OWNER_KEY)).toBe("user-b")
    expect(store.status.value).toBe("off")
  })

  for (const operation of ["enable", "refresh"] as const) {
    it(`preserves the new owner when ${operation} finishes saving`, async () => {
      const storage = memoryStorage({ [OWNER_KEY]: "user-a" })
      const { store } = setup({ permission: "granted", subscribed: true }, {
        userId: "user-a",
        storage,
        save: () => storage.setItem(OWNER_KEY, "user-b"),
      })
      await store[operation]()
      expect(storage.getItem(OWNER_KEY)).toBe("user-b")
      expect(store.status.value).toBe("off")
    })
  }

  it("unsubscribes an unowned leftover subscription and subscribes fresh when user-b enables", async () => {
    const storage = memoryStorage()
    const { store, browser, server } = setup(
      { permission: "granted", subscribed: true },
      { userId: "user-b", storage },
    )

    await store.refresh()
    expect(store.status.value).toBe("off")
    expect(browser.calls).toEqual([])

    await store.enable()

    expect(browser.calls).toEqual(["unsubscribe", "subscribe userVisibleOnly=true", "save"])
    expect(server.stored.map((entry) => entry.endpoint)).toEqual([ENDPOINT_2])
    expect(storage.getItem(OWNER_KEY)).toBe("user-b")
    expect(store.status.value).toBe("on")
  })

  it("fails without saving when enable cannot unsubscribe an unowned leftover subscription", async () => {
    const storage = memoryStorage()
    const { store, browser, server } = setup(
      { permission: "granted", subscribed: true },
      { userId: "user-b", storage },
    )
    browser.state.unsubscribeResult = false

    await store.enable()

    expect(store.status.value).toBe("off")
    expect(store.failed.value).toBe("enable")
    expect(browser.calls).not.toContain("save")
    expect(server.stored).toEqual([])
  })

  it("reports off without calling save or remove when userId switches on the same store", async () => {
    const storage = memoryStorage()
    const browser = fakeBrowser({ permission: "granted" })
    const server = fakeServer(browser.calls)
    let userId: string | null = "user-a"
    const store = createPushSubscription(() => ({
      publicKey: PUBLIC_KEY,
      userId,
      storage,
      save: server.save,
      remove: server.remove,
      onError: server.onError,
      ...browser.ports,
    }))

    await store.enable()
    expect(store.status.value).toBe("on")
    browser.calls.length = 0

    userId = "user-b"
    await store.refresh()

    expect(store.status.value).toBe("off")
    expect(browser.calls).toEqual(["unsubscribe"])
    expect(browser.state.subscription).toBe(null)
    expect(storage.getItem(OWNER_KEY)).toBe(null)
  })

  it("does not call remove for the previous user's endpoint when signed out or blocked", async () => {
    const storage = memoryStorage()
    const browser = fakeBrowser({ permission: "granted" })
    const server = fakeServer(browser.calls)
    let userId: string | null = "user-a"
    const store = createPushSubscription(() => ({
      publicKey: PUBLIC_KEY,
      userId,
      storage,
      save: server.save,
      remove: server.remove,
      onError: server.onError,
      ...browser.ports,
    }))

    await store.enable()
    browser.calls.length = 0
    userId = null
    await store.refresh()
    expect(store.status.value).toBe("off")
    expect(browser.calls).toEqual([])

    userId = "user-a"
    await store.refresh()
    await store.enable()
    browser.calls.length = 0
    userId = "user-b"
    browser.state.permission = "denied"
    await store.refresh()
    expect(store.status.value).toBe("blocked")
    expect(browser.calls).toEqual([])
  })

  it("reports off on refresh and fails enable without prompting when userId is null or empty", async () => {
    for (const userId of [null, ""] as const) {
      const storage = memoryStorage({ [OWNER_KEY]: "user-a" })
      const { store, browser, server } = setup(
        { permission: "default", subscribed: true },
        { userId, storage },
      )

      await store.refresh()
      expect(store.status.value).toBe("off")
      expect(browser.calls).toEqual([])
      expect(server.stored).toEqual([])

      await store.enable()
      expect(store.failed.value).toBe("enable")
      expect(store.status.value).toBe("off")
      expect(browser.calls).toEqual([])
    }
  })

  it("clears stored owner on disable and on failed save during enable", async () => {
    const storage = memoryStorage()
    const enabled = setup({ permission: "granted" }, { userId: "user-a", storage })
    await enabled.store.enable()
    expect(storage.getItem(OWNER_KEY)).toBe("user-a")
    await enabled.store.disable()
    expect(storage.getItem(OWNER_KEY)).toBe(null)

    const failedSaveStorage = memoryStorage()
    const failedSave = setup({ permission: "granted" }, {
      userId: "user-a",
      storage: failedSaveStorage,
    })
    failedSave.server.failSave = true
    await failedSave.store.enable()
    expect(failedSaveStorage.getItem(OWNER_KEY)).toBe(null)
  })

  it("uses custom storageKey, handles null or throwing storage, and handles a throwing localStorage getter", async () => {
    const customStorage = memoryStorage()
    const custom = setup(
      { permission: "granted" },
      { userId: "user-a", storage: customStorage, storageKey: "custom-push-owner" },
    )
    await custom.store.enable()
    expect(customStorage.getItem("custom-push-owner")).toBe("user-a")

    for (const storage of [null, throwingStorage()] as const) {
      const browser = fakeBrowser({ permission: "granted" })
      const server = fakeServer(browser.calls)
      const samePage = createPushSubscription({
        publicKey: PUBLIC_KEY,
        userId: "user-a",
        storage,
        save: server.save,
        remove: server.remove,
        onError: server.onError,
        ...browser.ports,
      })
      await samePage.enable()
      expect(samePage.status.value).toBe("on")
      browser.calls.length = 0
      await samePage.refresh()
      expect(samePage.status.value).toBe("on")

      // Fresh load has no persisted owner, so it must not save the leftover subscription.
      browser.calls.length = 0
      server.stored = []
      const freshLoad = createPushSubscription({
        publicKey: PUBLIC_KEY,
        userId: "user-a",
        storage,
        save: server.save,
        remove: server.remove,
        onError: server.onError,
        ...browser.ports,
      })
      await freshLoad.refresh()
      expect(freshLoad.status.value).toBe("off")
      expect(browser.calls).toEqual([])
      expect(server.stored).toEqual([])
    }

    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get: () => {
        throw new Error("localStorage unavailable")
      },
    })
    try {
      const { store, browser } = setup({ permission: "granted", subscribed: true }, {
        userId: "user-a",
      })
      await store.refresh()
      expect(store.status.value).toBe("off")
      expect(browser.calls).toEqual([])
      await store.enable()
      expect(store.status.value).toBe("on")
    } finally {
      if (original) Object.defineProperty(globalThis, "localStorage", original)
    }
  })

  it("ignores an older refresh that ends after reset started", async () => {
    const storage = memoryStorage({ [OWNER_KEY]: "user-a" })
    const browser = fakeBrowser({ permission: "granted", subscribed: true })
    const server = fakeServer(browser.calls)
    const registration = await browser.ports.serviceWorker.getRegistration()
    let releaseLookup = () => {}
    let lookups = 0
    const store = createPushSubscription({
      publicKey: PUBLIC_KEY,
      userId: "user-a",
      storage,
      save: server.save,
      remove: server.remove,
      onError: server.onError,
      ...browser.ports,
      serviceWorker: {
        ready: browser.ports.serviceWorker.ready,
        getRegistration: () =>
          lookups++ === 0
            ? new Promise((resolve) => {
              releaseLookup = () => resolve(registration)
            })
            : Promise.resolve(registration),
      },
    })

    const older = store.refresh()
    await store.reset()
    releaseLookup()
    await older

    expect(store.status.value).toBe("off")
    expect(browser.calls).toEqual([`remove ${ENDPOINT}`, "unsubscribe"])
  })

  it("reads the owner written by another tab instead of a stale in-memory owner", async () => {
    const storage = memoryStorage()
    const browser = fakeBrowser({ permission: "granted" })
    const server = fakeServer(browser.calls)
    let tab1User: string | null = "user-a"
    let tab2User: string | null = "user-a"
    const tab1 = createPushSubscription(() => ({
      publicKey: PUBLIC_KEY,
      userId: tab1User,
      storage,
      save: server.save,
      remove: server.remove,
      onError: server.onError,
      ...browser.ports,
    }))
    const tab2 = createPushSubscription(() => ({
      publicKey: PUBLIC_KEY,
      userId: tab2User,
      storage,
      save: server.save,
      remove: server.remove,
      onError: server.onError,
      ...browser.ports,
    }))

    await tab1.enable()
    await tab2.refresh()
    expect(tab2.status.value).toBe("on")

    await tab1.reset()
    tab1User = "user-b"
    await tab1.enable()
    expect(browser.state.subscription?.endpoint).toBe(ENDPOINT_2)
    expect(storage.getItem(OWNER_KEY)).toBe("user-b")
    browser.calls.length = 0

    tab2User = "user-b"
    await tab2.refresh()

    expect(tab2.status.value).toBe("on")
    expect(browser.calls).not.toContain("unsubscribe")
    expect(browser.state.subscription?.endpoint).toBe(ENDPOINT_2)
    expect(storage.getItem(OWNER_KEY)).toBe("user-b")
  })

  it("does not save another tab's subscription or restore the old owner when signing back in", async () => {
    const storage = memoryStorage()
    const browser = fakeBrowser({ permission: "granted" })
    const server = fakeServer(browser.calls)
    let tab1User: string | null = "user-a"
    let tab2User: string | null = "user-a"
    const tab1 = createPushSubscription(() => ({
      publicKey: PUBLIC_KEY,
      userId: tab1User,
      storage,
      save: server.save,
      remove: server.remove,
      onError: server.onError,
      ...browser.ports,
    }))
    const tab2 = createPushSubscription(() => ({
      publicKey: PUBLIC_KEY,
      userId: tab2User,
      storage,
      save: server.save,
      remove: server.remove,
      onError: server.onError,
      ...browser.ports,
    }))

    await tab1.enable()
    await tab2.refresh()
    tab2User = null
    await tab2.refresh()
    expect(tab2.status.value).toBe("off")

    await tab1.reset()
    tab1User = "user-b"
    await tab1.enable()
    browser.calls.length = 0
    server.stored = []

    tab2User = "user-a"
    await tab2.refresh()

    expect(tab2.status.value).toBe("off")
    expect(browser.calls).not.toContain("save")
    expect(server.stored).toEqual([])
    expect(storage.getItem(OWNER_KEY)).not.toBe("user-a")
  })

  it("reports off when another tab resets instead of falling back to stale in-memory owner", async () => {
    const storage = memoryStorage()
    const browser = fakeBrowser({ permission: "granted" })
    const server = fakeServer(browser.calls)
    const tab1 = createPushSubscription({
      publicKey: PUBLIC_KEY,
      userId: "user-a",
      storage,
      save: server.save,
      remove: server.remove,
      onError: server.onError,
      ...browser.ports,
    })
    const tab2 = createPushSubscription({
      publicKey: PUBLIC_KEY,
      userId: "user-a",
      storage,
      save: server.save,
      remove: server.remove,
      onError: server.onError,
      ...browser.ports,
    })

    await tab1.enable()
    await tab2.refresh()
    expect(tab2.status.value).toBe("on")

    browser.state.unsubscribeResult = false
    await tab1.reset()
    expect(storage.getItem(OWNER_KEY)).toBe(null)
    browser.calls.length = 0

    await tab2.refresh()

    expect(tab2.status.value).toBe("off")
    expect(browser.calls).not.toContain("save")
    expect(storage.getItem(OWNER_KEY)).toBe(null)
  })
})
