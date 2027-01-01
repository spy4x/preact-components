/**
 * Where `EnhancedForm` moves focus once a submit's status changes. Not an entry point of the
 * package: split out so a test can walk every case without a browser.
 *
 * @module
 */

/** What {@link enhancedFormFocusMove} reads once a submit's status changes. */
export interface EnhancedFormFocus {
  /** Focus was inside the form when the visitor submitted, and no recovery has used that yet. */
  inFormAtSubmit: boolean
  /** Focus is on `<body>` now: the browser dropped it, or nothing holds it. */
  onBody: boolean
  /** Focus is on the form's own status line now. */
  onRegion: boolean
  /** A `sending`, `done` or `failed` slot is on screen for the current status. */
  slotShown: boolean
  /** The status line takes up room on screen: neither empty, `sr-only`, nor hidden by a caller's class. */
  regionVisible: boolean
}

/**
 * Where `EnhancedForm` moves focus once a submit's status changes, so a test can walk every case
 * without a browser.
 *
 * @param focus What the form reads off the page at that moment.
 * @returns `"slot"` for the shown slot's wrapper, `"region"` for the visible status line, `"wait"`
 * when only a hidden line could take it (the next status tries again), or `"none"`.
 */
export function enhancedFormFocusMove(
  focus: EnhancedFormFocus,
): "slot" | "region" | "wait" | "none" {
  // The line holds focus the form gave it, and a slot now hides it: keep that focus on screen.
  if (focus.onRegion && focus.slotShown) return "slot"
  if (!focus.inFormAtSubmit || !focus.onBody) return "none"
  if (focus.slotShown) return "slot"
  return focus.regionVisible ? "region" : "wait"
}
