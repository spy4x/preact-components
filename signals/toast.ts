import { type ReadonlySignal, signal } from "@preact/signals"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { catalogText } from "./catalog-text.ts"
import type { ToastAction, ToastId, ToastMessage, ToastVariant } from "./types.ts"

// Re-exported so `@spy4x/preact-signals/toast` alone types the id `remove` takes and the action a
// message carries.
export type { ToastAction, ToastId } from "./types.ts"

/**
 * `@spy4x/preact-signals/toast` — the store behind `Toastr`.
 *
 * Ported from a source application's module-level singleton. It is a factory here so a test can
 * inject its id
 * source, and so the store is exactly one thing: the list of toasts that are on screen, plus the
 * `remove` that takes one off it.
 *
 * **The store runs no timers.** Auto-dismiss belongs to whatever renders the toast, because that is
 * the side that knows whether a pointer is resting on one. `Toastr` in `@spy4x/preact-ui` runs
 * a timer per toast, pauses it while the stack is hovered or holds focus, and calls `remove` when
 * the time is up. A store that also scheduled its own removal would take the toast away mid-read,
 * whatever the component had paused — that was #175, and the two timers racing was #174's other
 * half.
 *
 * An application that renders toasts some other way therefore schedules its own removals. Two
 * lines, and it owns the pausing rule instead of inheriting one:
 *
 * ```ts
 * const id = toast.info({ body: "Saved", duration: 4000 })
 * setTimeout(() => toast.remove(id), 4000)
 * ```
 */

/**
 * Toast entry held in {@link ToastStore.list}, assignable to `ToastItem` for
 * `<Toastr toasts={store.list.value} onDismiss={store.remove} />` in `@spy4x/preact-ui`.
 *
 * It carries the same `duration`, `title`, `type`, `id`, `dataE2E`, and `action` fields as
 * `ToastItem` in `@spy4x/preact-ui`.
 */
export interface ToastEntry {
  id: string
  /**
   * Heading `Toastr` shows above the body: the message's own, or the default for its kind from
   * {@link ToastOptions.titles}. An empty string is kept, and `Toastr` renders no heading for it.
   */
  title: string
  body: string
  type: ToastVariant
  /**
   * Auto-dismiss delay in milliseconds, as the caller asked for it. `0` keeps the toast until
   * somebody dismisses it.
   *
   * Absent when the caller named none: the store has no default of its own to put here, so the
   * renderer's default applies — five seconds under `Toastr`. One default, on the side that runs
   * the timer.
   */
  duration?: number
  /** The message's {@link ToastMessage.dataE2E}, which `Toastr` renders on this toast. */
  dataE2E?: string
  /** The message's {@link ToastMessage.action}, which `Toastr` renders as a button on this toast. */
  action?: ToastAction
}

/** Reactive toast queue holding `ToastEntry[]` in `list`, wired to `<Toastr toasts={store.list.value} onDismiss={store.remove} />` from `@spy4x/preact-ui`, with `add`, `remove`, `clear`, and variant helpers. */
export interface ToastStore {
  /** Newest last. */
  list: ReadonlySignal<ToastEntry[]>
  /** Push a toast. Returns its id, generated when the message carries none.
   *
   * Reusing an id replaces that toast in place. **It does not restart the toast's countdown**,
   * which is a change: this store used to cancel the old timer and schedule a fresh one, so a
   * re-push bought the toast its whole delay again. It has no timer to restart now. Under `Toastr`
   * the replaced toast keeps its remaining time unless the re-push changes `duration`, which
   * refills the budget in full — the component's rule from #172, and the one way to extend a toast
   * on screen.
   */
  add(message: ToastMessage): string
  /**
   * Take one toast off the list. This is the port `Toastr`'s `onDismiss` calls, and it takes the
   * same {@link ToastId}, so it is passed as it stands: `onDismiss={store.remove}`. A number
   * matches the entry whose id is that number's string form.
   */
  remove(id: ToastId): void
  /** Empty the list. */
  clear(): void
  info(message: ToastMessage): string
  success(message: ToastMessage): string
  error(message: ToastMessage): string
  warning(message: ToastMessage): string
}

/** Optional `createToastStore` config: `nextId` generator, per-variant default `titles` shown by `Toastr` in `@spy4x/preact-ui`, and a `translator`. */
export interface ToastOptions {
  /** Id source. Defaults to a UUID version 7, so no two toasts share an id by chance. */
  nextId?: () => string
  /**
   * The title a toast gets when its message names none, per kind. Each kind left out keeps its
   * English default: `"Info"`, `"Success"`, `"Error"`, `"Warning"`. An empty string means no
   * heading for that kind.
   *
   * `Toastr` shows the title above the body, so these are user-visible words — an app in another
   * language passes them here once rather than a `title` on every call. `buildModelStore` names
   * no title on its success toasts, so they carry this default.
   */
  titles?: Partial<Record<ToastVariant, string>>
  /**
   * The app's translator: each kind's default title comes from the catalog key `Toast.<kind>`
   * (`@spy4x/preact-signals/i18n/<language>`), unless `titles` names it. Without a translator, or
   * for a key its catalogs lack, the title stays English. Pass a function returning the current
   * translator when the language can change while the app runs: it is called for every toast it
   * titles, so each takes the language in use when it is shown.
   */
  translator?: Translator<string> | (() => Translator<string> | undefined)
}

/** English default titles, one per kind. */
const defaultTitles: Record<ToastVariant, string> = {
  info: "Info",
  success: "Success",
  error: "Error",
  warning: "Warning",
}

/**
 * Create a reactive toast store holding `ToastEntry[]` to render with
 * `<Toastr toasts={store.list.value} onDismiss={store.remove} />` from `@spy4x/preact-ui`; satisfies
 * {@link ToastPort}.
 *
 * @example
 * ```ts
 * export const toast = createToastStore()
 * // pass `toast` to buildModelStore as its ToastPort
 * // render it with
 * // <Toastr toasts={toast.list.value} onDismiss={toast.remove} />
 * ```
 */
export function createToastStore(options: ToastOptions = {}): ToastStore {
  const nextId = options.nextId ?? uuidV7
  const translator = options.translator
  const titleFor = (kind: ToastVariant): string =>
    options.titles?.[kind] ??
      catalogText(typeof translator === "function" ? translator() : translator, `Toast.${kind}`) ??
      defaultTitles[kind]

  const list = signal<ToastEntry[]>([])

  function remove(id: ToastId): void {
    // The store's ids are strings; `Toastr` may hand back a number for an id it was given as one.
    const key = String(id)
    // Immutable: a new array is what makes the change observable to `Toastr`.
    list.value = list.value.filter((entry) => entry.id !== key)
  }

  function clear(): void {
    list.value = []
  }

  function add(message: ToastMessage): string {
    const id = message.id ?? nextId()
    const type = message.type ?? "info"
    const entry: ToastEntry = {
      id,
      // `??`, so an explicit empty title — no heading — is kept rather than replaced by the default.
      title: message.title ?? titleFor(type),
      body: message.body,
      type,
      // Copied as given, so an explicit `0` — keep this toast until it is dismissed — is carried
      // through instead of being read as "nothing was asked for".
      duration: message.duration,
    }
    // Only when asked for, so an entry without a hook has no `dataE2E` key at all.
    if (message.dataE2E !== undefined) entry.dataE2E = message.dataE2E
    if (message.action !== undefined) entry.action = message.action

    // A reused id replaces its toast where it stands. Appending instead would leave two entries that
    // `remove(id)` cannot tell apart, so dismissing one would dismiss both.
    const existing = list.value.findIndex((current) => current.id === id)
    list.value = existing === -1
      ? [...list.value, entry]
      : list.value.map((current, index) => index === existing ? entry : current)

    return id
  }

  return {
    list,
    add,
    remove,
    clear,
    info: (message: ToastMessage) => add({ ...message, type: "info" }),
    success: (message: ToastMessage) => add({ ...message, type: "success" }),
    error: (message: ToastMessage) => add({ ...message, type: "error" }),
    warning: (message: ToastMessage) => add({ ...message, type: "warning" }),
  }
}
