// Not exported from the package: where `CommandPalette` sends focus when it closes.

/** The parts of an element {@link focusOnClose} uses, so a test can pass a stand-in. */
export interface Focusable {
  focus(options?: { preventScroll?: boolean }): void
  blur(): void
  getClientRects(): { length: number }
  readonly isConnected: boolean
}

/**
 * The element to give focus back to once the palette closes: the one that has it now, unless that
 * is the page's body, which means nothing had it.
 *
 * @param active `document.activeElement` as the palette opens.
 * @param body `document.body`.
 */
export function focusBefore<T>(active: T | null, body: T | null): T | null {
  return active === body ? null : active
}

/**
 * Keep focus the browser or a command already placed outside the palette. Otherwise try the
 * opener, then the trigger without scrolling so a command that jumped elsewhere keeps its place.
 * Check after each attempt: even a drawn control can be disabled or inert, and a focus handler may
 * send focus elsewhere.
 *
 * @param trigger The palette's own button, or the element of a trigger of its caller's.
 * @param before What {@link focusBefore} kept as the palette opened.
 * @param field The palette's search field.
 * @param hasOutsideFocus Whether something outside the palette other than the body has focus.
 */
export function focusOnClose(
  trigger: Focusable | null,
  before: Focusable | null,
  field: Focusable | null,
  hasOutsideFocus: () => boolean,
): void {
  if (hasOutsideFocus()) return
  for (const target of new Set([before, trigger])) {
    if (!target?.isConnected || !target.getClientRects().length) continue
    target.focus({ preventScroll: true })
    if (hasOutsideFocus()) return
  }
  field?.blur()
}
