/**
 * Reads that drop their answer when a newer read has started since.
 *
 * A list page that reloads on every filter change can get answers back out of order: the answer
 * for the filter a person left lands after the one they are looking at, and overwrites it.
 * {@link createReadGuard} numbers the reads so a caller can tell whether its read is still the
 * newest; {@link createListState} is the filtered-list store built on it.
 *
 * ```ts
 * const users = createListState((filter: UsersFilter) => api.listUsers(filter))
 * users.load({ search: "ann" }) // users.state.value.pending is true until the newest answer lands
 *
 * const guard = createReadGuard()
 * async function refresh() {
 *   const isCurrent = guard.start()
 *   const answer = await fetch("/api/stats")
 *   if (isCurrent()) stats.value = await answer.json()
 * }
 * ```
 *
 * @module
 */

import { type Signal, signal } from "@preact/signals"

/** Hands out reads in order; only the newest one started is current. */
export interface ReadGuard {
  /** Starts a read and returns a check that is true while no later read has started. */
  start(): () => boolean
}

/** Create a {@link ReadGuard}, independent of every other guard. */
export function createReadGuard(): ReadGuard {
  let latest = 0
  return {
    start() {
      const read = ++latest
      return () => read === latest
    },
  }
}

/** A filtered list read from the server, and what the page shows while it loads or fails. */
export interface ListState<F, L> {
  /** The filter the list shows, or is loading; `null` before the first load. */
  filter: F | null
  /** The newest answer, kept while a later read loads or after it fails. */
  list: L | null
  /** Whether the newest read is still waiting for its answer. */
  pending: boolean
  /** The newest read's failure message, cleared when the next read starts. */
  error: string | null
}

/** The state of a filtered list and the action that reloads it. */
export interface ListStore<F, L> {
  /** The list, its filter, and whether the newest read is pending or failed. */
  state: Signal<ListState<F, L>>
  /** Loads the list for `filter`; never rejects, and drops its answer if a newer load started. */
  load(filter: F): Promise<void>
}

/**
 * Create a {@link ListStore} that reads with `load` and applies only the newest read's outcome.
 *
 * A failure keeps the previous list and sets `error`: a thrown `Error`'s `message`, anything else
 * as `String(cause)`. A `load` that throws synchronously counts as a failed read.
 */
export function createListState<F, L>(load: (filter: F) => Promise<L>): ListStore<F, L> {
  const state = signal<ListState<F, L>>({ filter: null, list: null, pending: false, error: null })
  const guard = createReadGuard()
  return {
    state,
    async load(filter) {
      const isCurrent = guard.start()
      state.value = { ...state.peek(), filter, pending: true, error: null }
      try {
        const list = await load(filter)
        if (isCurrent()) state.value = { filter, list, pending: false, error: null }
      } catch (cause) {
        if (!isCurrent()) return
        const error = cause instanceof Error ? cause.message : String(cause)
        state.value = { ...state.peek(), pending: false, error }
      }
    },
  }
}
