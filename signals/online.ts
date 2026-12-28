import { type ReadonlySignal, signal } from "@preact/signals"

/**
 * `@spy4x/preact-signals/online` — whether the browser says it has a network, on a signal.
 *
 * The source app kept a module-level signal and a free `watchConnection` function next to its own
 * request state. Here the signal lives in a store the caller creates, and the window and the
 * navigator arrive as ports, so a test needs neither a browser nor a reset between cases.
 */

/** Event target port for `online` and `offline` listeners, satisfied by `window`. */
export interface OnlineTarget {
  addEventListener(type: "online" | "offline", listener: () => void): void
  removeEventListener(type: "online" | "offline", listener: () => void): void
}

/** Network-state port reading `navigator.onLine`, optional because Deno has no `onLine` property. */
export interface OnlineNavigator {
  readonly onLine?: boolean
}

/** Optional browser ports (`window` event target and `navigator.onLine`) for {@link createOnlineStatus}. */
export interface OnlinePorts {
  /** Where `online` and `offline` events arrive. Defaults to `globalThis.window` when it exists. */
  target?: OnlineTarget | null
  /** What `navigator.onLine` says. Defaults to `globalThis.navigator` when it exists. */
  navigator?: OnlineNavigator | null
}

/** The browser's network state, and the wiring that keeps it current. */
export interface OnlineStatus {
  /**
   * `true` while the browser reports a network. Also `true` when the runtime has no
   * `navigator.onLine` to ask, such as during server rendering.
   */
  online: ReadonlySignal<boolean>
  /**
   * Read `navigator.onLine` again and follow the `online` and `offline` events from then on.
   *
   * Each call adds its own pair of listeners, so two callers can watch at once and stopping one
   * leaves the other following.
   *
   * @param target Where this call listens, overriding {@link OnlinePorts.target} for this call
   * only; `null` listens nowhere. Omitted, it is the store's `target`, then `globalThis.window`.
   * A test passes a fake here and fires `offline` on it to drive the app offline.
   * @returns The function that removes this call's listeners. Calling it twice is harmless.
   */
  watch(target?: OnlineTarget | null): () => void
}

/** `navigator.onLine`, or `true` when this runtime has nothing to ask. */
function readOnline(navigator: OnlineNavigator | null): boolean {
  return navigator?.onLine ?? true
}

/**
 * Create a reactive store tracking `navigator.onLine` and window `online`/`offline` events. It
 * reads `navigator.onLine` once for its first value and listens to nothing until
 * {@link OnlineStatus.watch} runs.
 *
 * @example
 * ```ts
 * export const connection = createOnlineStatus()
 * // in the client entry point:
 * connection.watch()
 * ```
 */
export function createOnlineStatus(ports: OnlinePorts = {}): OnlineStatus {
  const navigator = ports.navigator === undefined ? globalThis.navigator ?? null : ports.navigator
  const online = signal(readOnline(navigator))

  function watch(override?: OnlineTarget | null): () => void {
    // Deno 2 has no `window`, so a server render resolves to no target and only re-reads.
    const target = override !== undefined
      ? override
      : ports.target !== undefined
      ? ports.target
      : (globalThis as { window?: OnlineTarget }).window ?? null
    const up = (): void => {
      online.value = true
    }
    const down = (): void => {
      online.value = false
    }
    online.value = readOnline(navigator)
    target?.addEventListener("online", up)
    target?.addEventListener("offline", down)
    return () => {
      target?.removeEventListener("online", up)
      target?.removeEventListener("offline", down)
    }
  }

  return { online, watch }
}
