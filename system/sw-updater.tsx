/**
 * `SWUpdater` — service-worker registration and the "new version available" bar.
 *
 * The component is a thin shell over five pure, injectable pieces ({@link serviceWorkerContainer},
 * {@link startUpdates}, {@link watchForUpdate}, {@link skipWaiting},
 * {@link reloadOnControllerChange}), which is what keeps the update story testable: every listener
 * is exercised against a fake registration instead of a browser, and {@link startUpdates} — the
 * whole body of the component's effect — can be driven with a fake container, so the registration
 * call itself is observable without one.
 *
 * The bar renders only once a worker is *waiting*, so a first install — where no worker controls
 * the page yet — never tells the visitor to reload. Nothing reloads until the visitor presses
 * Reload, and then only in the tab where they pressed it.
 *
 * The live region around that bar is a different matter: it is in the page from the first render,
 * empty, so the message arrives as a *change* to a region rather than as a region that arrives
 * carrying a message. See {@link SWUpdater} for why that distinction is the whole component.
 *
 * Every string the bar shows has an English default and a prop that overrides it.
 */

import { cn } from "@spy4x/preact-cn"
import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { useSignal } from "@preact/signals"
import { useFocusFallback } from "@spy4x/preact-ui/use-focus-after-removal"
import { useT } from "@spy4x/preact-ui/i18n"
import { TOUCH_TARGET } from "@spy4x/preact-ui/touch-target"
import { translate } from "./i18n.ts"
import { swUpdaterWords } from "./sw-updater-internals.ts"

/**
 * Minimal `ServiceWorker` port used by {@link watchForUpdate} and {@link skipWaiting}: `state`,
 * `postMessage`, and listener methods.
 */
export interface WorkerLike {
  state: string
  postMessage(message: unknown): void
  addEventListener(type: string, listener: () => void): void
  removeEventListener(type: string, listener: () => void): void
}

/**
 * Minimal `ServiceWorkerRegistration` port for {@link SWUpdater}, {@link watchForUpdate},
 * {@link startUpdates}, and {@link skipWaiting}: `installing`, `waiting`, listener methods, and
 * optional `update()`.
 */
export interface RegistrationLike {
  installing: WorkerLike | null
  waiting: WorkerLike | null
  update?: () => Promise<unknown>
  addEventListener(type: string, listener: () => void): void
  removeEventListener(type: string, listener: () => void): void
}

/**
 * Minimal `ServiceWorkerContainer` port for {@link SWUpdater}, {@link startUpdates}, and
 * {@link reloadOnControllerChange}: `controller`, `register`, and listener methods.
 */
export interface ContainerLike {
  controller: unknown
  register(scriptUrl: string, options?: { scope?: string }): Promise<RegistrationLike>
  addEventListener(type: string, listener: () => void): void
  removeEventListener(type: string, listener: () => void): void
}

/**
 * Host object read by {@link serviceWorkerContainer}: carries optional
 * `serviceWorker?: ContainerLike` (e.g. `navigator` or a test double).
 */
export interface ServiceWorkerHost {
  serviceWorker?: ContainerLike
}

/**
 * The service-worker container of a host, or `undefined` when there is none.
 *
 * The default host is `globalThis.navigator`, because that is where a browser keeps the container:
 * a page has no `globalThis.serviceWorker`, only a worker's own scope does. Reading it as a
 * property of `globalThis` lets a server render get `undefined` instead of a `ReferenceError`.
 *
 * @param host Where to look; defaults to `globalThis.navigator`.
 * @returns The container, or `undefined` off a browser.
 */
export function serviceWorkerContainer(
  host: ServiceWorkerHost | undefined = globalThis.navigator as unknown as ServiceWorkerHost,
): ContainerLike | undefined {
  return host?.serviceWorker
}

/**
 * Callbacks for {@link watchForUpdate}: `hasController()` (skips first installs) and `onUpdate()`.
 */
export interface UpdateWatcher {
  /**
   * Whether a worker already controls the page.
   *
   * A registration that finishes installing with no controller is the *first* install, where
   * reloading would gain the visitor nothing.
   */
  hasController: () => boolean
  /** Called once as soon as an update is known to be waiting. */
  onUpdate: () => void
}

/**
 * Watch a registration for an update and report each waiting worker once.
 *
 * Covers all three cases: a worker already `waiting` at registration time (the tab was closed and
 * reopened after a deploy), a worker already `installing` when the watch starts (whose
 * `updatefound` may have already fired — whether it is still installing or already `installed`),
 * and an `updatefound` arriving while the page is open. An already-installing or later-found
 * worker is reported only when a worker controls the page, so a first install stays silent. The
 * returned function detaches every listener it added, including the per-worker `statechange`, so
 * an unmounting island leaves no handler behind.
 *
 * "Once" is enforced here rather than left to the browser's order of events. A worker is
 * reported at most once however many times its events arrive, only the worker whose `statechange`
 * fired is asked for its state, and a worker superseded by a later `updatefound` loses its
 * listener. The browser's install algorithm happens to make a duplicate impossible today, but
 * {@link SWUpdater} clears a dismissal on every report, so a duplicate report of the *same* worker
 * would bring back a bar the visitor put away for it.
 */
export function watchForUpdate(
  registration: RegistrationLike,
  { hasController, onUpdate }: UpdateWatcher,
): () => void {
  let disposed = false
  let watched: { worker: WorkerLike; listener: () => void } | undefined
  const reported = new WeakSet<WorkerLike>()

  const report = (worker: WorkerLike) => {
    if (disposed || reported.has(worker)) return
    reported.add(worker)
    onUpdate()
  }

  const unwatch = () => {
    watched?.worker.removeEventListener("statechange", watched.listener)
    watched = undefined
  }

  if (registration.waiting) report(registration.waiting)

  const onUpdateFound = () => {
    if (disposed) return
    const installing = registration.installing
    if (!installing) return
    unwatch()
    if (installing.state === "installed") {
      if (hasController()) report(installing)
      return
    }
    // Bound to this worker, so the state read is the state of the worker whose event fired, never
    // that of whichever worker was stored last.
    const listener = () => {
      if (installing.state === "installed" && hasController()) report(installing)
    }
    installing.addEventListener("statechange", listener)
    watched = { worker: installing, listener }
  }

  registration.addEventListener("updatefound", onUpdateFound)
  onUpdateFound()

  return () => {
    disposed = true
    registration.removeEventListener("updatefound", onUpdateFound)
    unwatch()
  }
}

/**
 * Default message (`{ action: "skipWaiting" }`) posted by {@link skipWaiting} and
 * {@link SWUpdater} to tell a waiting service worker to take over.
 *
 * This is a **contract with the service worker**, not an implementation detail. The worker has to
 * recognise the message and call `self.skipWaiting()`; one that speaks a different dialect —
 * `{ type: "SKIP_WAITING" }` is the other common one — ignores it, never takes over, and the
 * Reload button does nothing the visitor can see. Such a worker is accommodated through
 * `SWUpdater`'s `updateMessage` prop rather than by editing this package.
 *
 * ```js
 * // The worker's half of the contract:
 * self.addEventListener("message", (event) => {
 *   if (event.data?.action === "skipWaiting") self.skipWaiting()
 * })
 * ```
 */
export const DEFAULT_UPDATE_MESSAGE: unknown = { action: "skipWaiting" }

/**
 * Post `message` (default {@link DEFAULT_UPDATE_MESSAGE}) to `registration.waiting` so it takes
 * over; returns `false` if none waits.
 *
 * @param registration Registration whose waiting worker should take over.
 * @param message What to post; see {@link DEFAULT_UPDATE_MESSAGE} for the contract it carries.
 * @returns Whether a message was actually posted — `false` means there was no waiting worker, and
 * the caller should not promise the visitor a hand-over.
 */
export function skipWaiting(
  registration: RegistrationLike | null | undefined,
  message: unknown = DEFAULT_UPDATE_MESSAGE,
): boolean {
  if (!registration?.waiting) return false
  registration.waiting.postMessage(message)
  return true
}

/**
 * Subscribe to `controllerchange` on a {@link ContainerLike} and call `reload`, returning an
 * unsubscribe function.
 *
 * `controllerchange` is the only signal that the new code is actually serving; reloading before
 * it is what produces the classic "reload to get the update, then reload again" double tap.
 *
 * **Arm this when the visitor asks for the reload, never when the page registers.** The event
 * fires in every tab the new worker takes over, so a listener armed at registration time reloads
 * tabs whose visitor pressed nothing — including the one with a half-filled form.
 */
export function reloadOnControllerChange(container: ContainerLike, reload: () => void): () => void {
  const listener = () => reload()
  container.addEventListener("controllerchange", listener)
  return () => container.removeEventListener("controllerchange", listener)
}

/**
 * Page-visibility port exposing `visibilityState` and `visibilitychange` listeners, satisfied by
 * `document`.
 */
export interface UpdateVisibility {
  readonly visibilityState: string
  addEventListener(type: "visibilitychange", listener: () => void): void
  removeEventListener(type: "visibilitychange", listener: () => void): void
}

/** Default minimum interval (5 minutes) between visibility-triggered update checks. */
export const DEFAULT_UPDATE_CHECK_INTERVAL_MS: number = 5 * 60_000

/**
 * Options for {@link startUpdates}: `scriptUrl`, `scope`, `visibility`, `checkIntervalMs`, `now`,
 * `onRegistered`, `onUpdate`, and `onError`.
 */
export interface UpdateStart {
  /** Service-worker script URL. Defaults to `"/sw.js"`. */
  scriptUrl?: string
  /** Registration scope. Omitted entirely when absent, matching `register()`'s own default. */
  scope?: string
  /**
   * Whose `visibilitychange` triggers `registration.update()`. Defaults to `globalThis.document`
   * when it exists; `null` disables visibility checks.
   */
  visibility?: UpdateVisibility | null
  /**
   * Minimum time in milliseconds between visibility-triggered update checks. Defaults to
   * {@link DEFAULT_UPDATE_CHECK_INTERVAL_MS}.
   */
  checkIntervalMs?: number
  /** Current timestamp in milliseconds for throttling update checks. Defaults to `Date.now`. */
  now?: () => number
  /** Called with the registration as soon as it resolves. */
  onRegistered?: (registration: RegistrationLike) => void
  /** Called once as soon as an update is waiting. */
  onUpdate?: () => void
  /** Called when registration fails. */
  onError?: (error: unknown) => void
}

/**
 * Register the service worker, watch that registration for an update, and re-check on return.
 *
 * This is the whole body of {@link SWUpdater}'s effect, lifted out of the component on purpose.
 * Every test in this repository renders to an HTML string and therefore runs no effect, so a
 * registration call left inside the component is a call only a browser can execute — which is how
 * the component came to look for its container in the wrong place with no test noticing. Given a
 * fake container this is an ordinary function, and the script it registers is an ordinary
 * assertion.
 *
 * Once registration resolves, if a visibility port is present and `registration.update` is a
 * function, returning to `"visible"` calls `registration.update()` when at least
 * `checkIntervalMs` has elapsed since registration resolved or the last check. Failures (rejected
 * promises or synchronous throws) are ignored and never reach `onError`.
 *
 * @param container Service-worker container to register with.
 * @param options Script URL, scope, visibility throttling options, and callbacks.
 * @returns A function that detaches every listener and abandons a registration still in flight.
 */
export function startUpdates(
  container: ContainerLike,
  {
    scriptUrl = "/sw.js",
    scope,
    visibility = (globalThis as { document?: UpdateVisibility }).document ?? null,
    checkIntervalMs = DEFAULT_UPDATE_CHECK_INTERVAL_MS,
    now = Date.now,
    onRegistered,
    onUpdate,
    onError,
  }: UpdateStart = {},
): () => void {
  let stopWatching: (() => void) | undefined
  let stopVisibility: (() => void) | undefined
  let cancelled = false

  container.register(scriptUrl, scope ? { scope } : undefined)
    .then((registration) => {
      // Stopped while `register` was in flight: drop the registration on the floor instead of
      // arming listeners the caller can no longer disarm.
      if (cancelled) return
      onRegistered?.(registration)
      stopWatching = watchForUpdate(registration, {
        hasController: () => Boolean(container.controller),
        onUpdate: () => onUpdate?.(),
      })
      const update = registration.update
      if (visibility && typeof update === "function") {
        // `register()` just checked, so start the throttle clock from now.
        let lastChecked = now()
        const onVisibility = () => {
          if (cancelled || visibility.visibilityState !== "visible") return
          const current = now()
          if (current - lastChecked < checkIntervalMs) return
          lastChecked = current
          try {
            Promise.resolve(update.call(registration)).catch(() => {})
          } catch {
            // Ignore synchronous failures (such as offline or an unregistered worker).
          }
        }
        visibility.addEventListener("visibilitychange", onVisibility)
        stopVisibility = () => visibility.removeEventListener("visibilitychange", onVisibility)
      }
    })
    .catch((error: unknown) => onError?.(error))

  return () => {
    cancelled = true
    stopWatching?.()
    stopWatching = undefined
    stopVisibility?.()
    stopVisibility = undefined
  }
}

/**
 * Copy overrides for {@link SWUpdater}: bar `message`, `reload` button, and `dismiss` button
 * labels.
 */
export interface SWUpdaterLabels {
  /** The bar's sentence. Defaults to `"A new version is ready"`. */
  message: string
  /** The Reload button. Defaults to `"Reload"`. */
  reload: string
  /** The Dismiss button. Defaults to `"Dismiss"`. */
  dismiss: string
}

/** The English words {@link SWUpdater} shows when the caller passes none. */
export const DEFAULT_SW_UPDATER_LABELS: SWUpdaterLabels = {
  message: "A new version is ready",
  reload: "Reload",
  dismiss: "Dismiss",
}

/** What {@link SWUpdater} takes. */
export interface SWUpdaterProps {
  /** Service-worker script URL. Defaults to `"/sw.js"`. */
  scriptUrl?: string
  /** Registration scope. Omitted entirely when absent, matching `register()`'s own default. */
  scope?: string
  /**
   * Service-worker container port. Defaults to the browser's, `globalThis.navigator.serviceWorker`.
   *
   * Supplying one is how a test drives the component without a browser, and how a host that owns
   * its own registration hands over the container it already has.
   */
  container?: ContainerLike
  /** The bar's words, each over the translated {@link DEFAULT_SW_UPDATER_LABELS}. */
  labels?: Partial<SWUpdaterLabels>
  /**
   * The bar's sentence; wins over `labels.message`.
   * @deprecated Use `labels.message`. Removed in the next major.
   */
  message?: string
  /**
   * The Reload button's words; wins over `labels.reload`.
   * @deprecated Use `labels.reload`. Removed in the next major.
   */
  reloadLabel?: string
  /**
   * The Dismiss button's words; wins over `labels.dismiss`.
   * @deprecated Use `labels.dismiss`. Removed in the next major.
   */
  dismissLabel?: string
  /**
   * What to post to the waiting worker when the visitor presses Reload.
   *
   * Defaults to {@link DEFAULT_UPDATE_MESSAGE}, and it is a contract with the service worker: one
   * that does not recognise the message never calls `self.skipWaiting()`, never takes over, and
   * leaves the Reload button doing nothing a visitor can see.
   */
  updateMessage?: unknown
  /** Reload port. Defaults to `globalThis.location.reload()`. */
  reload?: () => void
  /** Called the moment an update is detected, before the bar renders. */
  onUpdate?: () => void
  /** Called when the visitor dismisses the bar. */
  onDismiss?: () => void
  /** Registration failure port. Ignored when absent. */
  onError?: (error: unknown) => void
  /** Utilities for the bar container. */
  class?: string
}

const barClass =
  "fixed top-0 end-0 start-0 z-50 flex items-center gap-3 bg-warning px-4 py-3 text-(--color-warning-foreground) shadow-popover sm:top-4 sm:end-4 sm:start-auto sm:w-auto sm:rounded-lg"
// `TOUCH_TARGET`: 44 px tall on a phone, 36 px from `sm` up.
const reloadButtonClass =
  `inline-flex shrink-0 items-center ${TOUCH_TARGET} ms-auto cursor-pointer rounded bg-(--color-scrim-foreground) px-3 py-1 text-sm font-semibold text-foreground transition-colors hover:bg-orange-100 focus-visible:ring-2 focus-visible:ring-(--color-scrim-foreground) dark:text-canvas focus-visible:outline-hidden sm:ms-0`
const dismissButtonClass =
  `inline-flex shrink-0 items-center ${TOUCH_TARGET} cursor-pointer rounded px-2 py-1 text-sm font-medium text-(--color-warning-foreground) transition-colors hover:bg-on-scrim-strong hover:text-(--color-warning-foreground) focus-visible:ring-2 focus-visible:ring-(--color-scrim-foreground) focus-visible:outline-hidden`

/**
 * Register the service worker and offer a reload when a new version is waiting.
 *
 * **The live region is in the document at all times, including before anything has happened.**
 * That empty region is what makes the message announceable: assistive technology announces a
 * *change* to a region it is already watching, and commonly says nothing about a region that
 * arrives with its text already inside it.
 *
 * The region has no padding, border or minimum height. Its keyboard focus outline leaves the
 * empty region zero pixels tall. It is an ordinary in-flow element, which is
 * not quite the same as free — a `flex` or `grid` parent charges a full 16px for a child with no
 * height, whether it spaces its children with `gap-4` or with a `space-y-4` margin, because neither
 * a gap nor a margin between flex or grid items collapses. Block flow costs nothing either way.
 * `system/README.md` has the measurements and says where a host should mount it. The `class` prop
 * goes to the bar rather than to the region, so no caller can give the region a box. The visible
 * bar, the
 * Reload button and the Dismiss control appear inside it when — and only when — a worker is
 * waiting. `aria-atomic` is set explicitly although `role="status"` already implies it, so a reader
 * announces the whole sentence and its two controls rather than the one text node that changed.
 *
 * Two things happen only on the visitor's word. The reload listener is armed by the Reload button
 * rather than by the effect, because `controllerchange` fires in every tab the new worker takes
 * over and arming it at registration time reloads tabs nobody touched. And the bar can be
 * dismissed, because it covers the top of the page and a visitor who is not ready to reload has to
 * be able to put it away.
 *
 * A dismissal puts *that* update away rather than the component: the next update to be reported
 * clears it, so the message leaves the region and later arrives in it again as a fresh change, and
 * a visitor who dismissed one version is still told about the next.
 */
export function SWUpdater(
  {
    scriptUrl,
    scope,
    container,
    labels,
    message,
    reloadLabel,
    dismissLabel,
    updateMessage,
    reload,
    onUpdate,
    onDismiss,
    onError,
    class: className,
  }: SWUpdaterProps,
): JSX.Element {
  const translator = useT()
  const words = swUpdaterWords({ labels, message, reloadLabel, dismissLabel }, {
    message: translate(translator, "SWUpdater.message", DEFAULT_SW_UPDATER_LABELS.message),
    reload: translate(translator, "SWUpdater.reloadLabel", DEFAULT_SW_UPDATER_LABELS.reload),
    dismiss: translate(translator, "SWUpdater.dismissLabel", DEFAULT_SW_UPDATER_LABELS.dismiss),
  })
  const showBar = useSignal(false)
  const registration = useRef<RegistrationLike | null>(null)
  const region = useRef<HTMLDivElement>(null)
  const previous = useRef<HTMLElement | null>(null)
  useFocusFallback(region, () => {
    // A hidden or disabled control can still be connected but refuse focus.
    previous.current?.focus()
    return document.activeElement === document.body ? region.current : null
  })
  const containerRef = useRef<ContainerLike | undefined>(undefined)
  const stopReload = useRef<(() => void) | undefined>(undefined)
  // The registration effect runs once, so it calls the ports through this ref: a caller that
  // passes new callbacks after mount gets those called, not the ones from the first render.
  const ports = useRef({ onUpdate, onError })
  ports.current = { onUpdate, onError }

  useEffect(() => {
    // Resolved inside the effect: a server render must not touch `navigator`, and the prop is what
    // lets a test or a host hand over a container of its own.
    const resolved = container ?? serviceWorkerContainer()
    if (!resolved) return
    containerRef.current = resolved

    const stop = startUpdates(resolved, {
      scriptUrl,
      scope,
      onRegistered: (worker) => registration.current = worker,
      onUpdate: () => {
        showBar.value = true
        ports.current.onUpdate?.()
      },
      // Still ignored when absent: `startUpdates` itself only calls the port it is given.
      onError: (error) => ports.current.onError?.(error),
    })

    return () => {
      stop()
      stopReload.current?.()
      stopReload.current = undefined
      containerRef.current = undefined
    }
  }, [])

  const requestReload = () => {
    const reloadPage = reload ?? (() => globalThis.location?.reload())
    const target = containerRef.current
    // Armed here and nowhere else: this tab asked for the reload, so this tab is the one that
    // reloads when the new worker takes control.
    if (target && !stopReload.current) {
      stopReload.current = reloadOnControllerChange(target, reloadPage)
    }
    // Nothing is waiting to take over, so no `controllerchange` is ever coming — the visitor asked
    // for the new version, so fetch it now instead of leaving the button dead.
    if (!skipWaiting(registration.current, updateMessage)) reloadPage()
  }

  return (
    <div
      ref={region}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      tabIndex={-1}
      class="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-ring)"
    >
      {showBar.value
        ? (
          <div
            class={cn(barClass, className)}
            onFocusIn={({ currentTarget, relatedTarget }) => {
              if (relatedTarget instanceof Node && currentTarget.contains(relatedTarget)) return
              previous.current = relatedTarget instanceof HTMLElement ? relatedTarget : null
            }}
          >
            <span class="text-sm">{words.message}</span>
            <button type="button" onClick={requestReload} class={reloadButtonClass}>
              {words.reload}
            </button>
            <button
              type="button"
              onClick={() => {
                showBar.value = false
                onDismiss?.()
              }}
              class={dismissButtonClass}
            >
              {words.dismiss}
            </button>
          </div>
        )
        : null}
    </div>
  )
}
