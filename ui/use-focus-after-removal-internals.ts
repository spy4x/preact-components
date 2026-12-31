/**
 * The decisions behind `useFocusAfterRemoval`: when and where to move focus. Apart from
 * the hook so it can be tested with stub elements instead of a browser. Not an entry point of the
 * package: an app imports `./use-focus-after-removal.ts` alone.
 *
 * @module
 */

import type { RowId } from "./use-focus-after-removal.ts"

/** The last committed list and the removal being watched across renders. */
export interface Removal {
  known: readonly RowId[] | null | undefined
  awaited?: { id: RowId; index: number; moved?: boolean }
}

/** Remember a new request's position before the render can remove its row. */
export function startRemoval(state: Removal, id: RowId | null | undefined): void {
  if (id != null && state.awaited?.id !== id) {
    state.awaited = { id, index: state.known?.indexOf(id) ?? -1 }
  }
}

/** Consume a departure once, returning where to start the focus search, or null to stay put. */
export function removedIndex(
  state: Removal,
  ids: Removal["known"],
  removingId: RowId | null | undefined,
  active: ActiveElementLike | null,
): number | null {
  state.known = ids
  const gone = state.awaited
  if (!gone || !ids) return null
  if (ids.includes(gone.id)) {
    // A refusal ends the wait so an unrelated departure cannot move focus later.
    if (removingId == null) state.awaited = undefined
    return null
  }
  // Keep a running request consumed even if the person already moved focus elsewhere.
  state.awaited = removingId === gone.id ? { ...gone, moved: true } : undefined
  if (gone.moved || !focusIsLost(active)) return null
  return Math.max(gone.index, 0)
}

/** Try later rows, then earlier ones nearest first, until a control accepts focus. */
export function focusRow<Row>(
  rows: Row[],
  from: number,
  target: (
    row: Row,
  ) => { focus(): void; ownerDocument: { activeElement: unknown } } | null | undefined,
  earlier: boolean,
  fallback?: () => { focus(): void } | null | undefined,
): void {
  const candidates = [...rows.slice(from), ...(earlier ? rows.slice(0, from).reverse() : [])]
  for (const row of candidates) {
    const control = target(row)
    if (!control) continue
    control.focus()
    if (control.ownerDocument.activeElement === control) return
  }
  fallback?.()?.focus()
}

/**
 * The view of `document.activeElement` that {@link focusIsLost} needs.
 *
 * Structural rather than `Element` so a test can drive it with a stub — no DOM, no jsdom.
 */
export interface ActiveElementLike {
  /** `Node.isConnected`. */
  isConnected: boolean
  /** `Node.ownerDocument`. */
  ownerDocument: { body: unknown }
}

/**
 * Whether focus is lost: nothing has it, the page's body has it, or the element that has it left
 * the page, such as a button inside a row that was removed. Focus on any other element in the page
 * is where the person put it.
 *
 * @param active `document.activeElement`.
 */
export function focusIsLost(active: ActiveElementLike | null): boolean {
  return !active || !active.isConnected || active === active.ownerDocument.body
}
