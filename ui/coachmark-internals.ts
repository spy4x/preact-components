/**
 * Layout and Escape decisions behind `Coachmark`, tested without a browser.
 * This module is not a package entry point.
 *
 * @module
 */

import type { CoachmarkPlacement } from "./coachmark-place.ts"
import { isPlainEscape } from "./ime.ts"

/** Below this viewport width, in pixels, a coachmark is drawn as a sheet along the bottom edge. */
export const SHEET_BELOW = 640

/** The first layout is synchronous. Four idle animation frames later the glide check expires. */
export function shouldDisarm(
  armed: boolean,
  sawScroll: boolean,
  idle: { frames: number },
): boolean {
  return armed && !sawScroll && idle.frames++ >= 4
}

/** Retry a missing target only after a DOM change or a change in viewport width. */
export function needsResolution(
  present: boolean,
  changed: boolean,
  width: number,
  nextWidth: number,
): boolean {
  return present || changed || width !== nextWidth
}

/** Keep the frame's first reading unless the target changed. Mark a new target before measuring it. */
export function targetBox<Box, Target extends { getBoundingClientRect(): Box }>(
  element: Target | null,
  previous: Target | null,
  box: Box | undefined,
  effects: {
    goToFocused(): boolean
    focusHeading(): void
    mark(element: Target | null): void
    disconnect(): void
    watch(): void
  },
): Box | undefined {
  if (element === previous) return box
  if (!element && effects.goToFocused()) effects.focusHeading()
  effects.mark(element)
  if (element) effects.disconnect()
  else effects.watch()
  return element?.getBoundingClientRect()
}

/** Go to follows the target's native disabled state. */
export function goToDisabled(element: { matches(selector: string): boolean } | null): boolean {
  return element?.matches(":disabled") ?? false
}

/** A sheet needs its full-width style cleared before measuring beside an overlapping target. */
export function layoutMode(
  box: Pick<DOMRect, "top" | "bottom" | "left" | "right"> | undefined,
  width: number,
  height: number,
  mode: "sheet" | "measured",
): "sheet" | "reset" | "measure" {
  if (!box || width < SHEET_BELOW) return "sheet"
  const overlaps = box.bottom > 0 && box.right > 0 && box.top < height && box.left < width
  if (!overlaps) return "sheet"
  return mode === "sheet" ? "reset" : "measure"
}

/** Only logical sides need a computed direction. */
export function mirrorsPlacement(placement: CoachmarkPlacement, direction: () => string): boolean {
  return (placement === "start" || placement === "end") && direction() === "rtl"
}

/** Skip a signal write when the measured position is unchanged. */
export function coachmarkMoved(
  spot: { top: number; left: number },
  top: number,
  left: number,
): boolean {
  return top !== spot.top || left !== spot.left
}

/**
 * Whether a document-level key press should close an open {@link Coachmark}.
 *
 * @param event Key press, or anything shaped like one.
 * @param open Whether the coachmark is currently open.
 */
export function coachmarkClosesOnKey(
  event: Pick<KeyboardEvent, "key" | "defaultPrevented"> & {
    isComposing?: boolean
    keyCode?: number
  },
  open: boolean,
): boolean {
  return open && !event.defaultPrevented &&
    isPlainEscape({
      key: event.key,
      isComposing: event.isComposing === true,
      keyCode: event.keyCode ?? 0,
    })
}
