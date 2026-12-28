/**
 * The decision behind `useFocusAfterRemoval`: whether focus is lost and so may be moved. Apart from
 * the hook so it can be tested with stub elements instead of a browser. Not an entry point of the
 * package: an app imports `./use-focus-after-removal.ts` alone.
 *
 * @module
 */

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
