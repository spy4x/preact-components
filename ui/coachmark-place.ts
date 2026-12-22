/**
 * Where a `Coachmark` sits beside its target. Pure geometry, kept out of the component so it is
 * tested without a browser; not exported from the package.
 */

import { shiftIntoView } from "./hint-bubble.ts"

/** Side of the target a coachmark sits on. */
type CoachmarkSide = "top" | "right" | "bottom" | "left"

/** A physical side or the start or end of the target's text direction. */
export type CoachmarkPlacement = CoachmarkSide | "start" | "end"

/** A box in viewport pixels. */
export interface PlaceBox {
  top: number
  left: number
  width: number
  height: number
}

/** The space between the target and the coachmark, in pixels. */
export const COACHMARK_GAP = 8

const opposite: Record<CoachmarkSide, CoachmarkSide> = {
  top: "bottom",
  bottom: "top",
  left: "right",
  right: "left",
}

/** The surface's top-left corner on `side` of the target, centred along the other axis. */
function besides(side: CoachmarkSide, target: PlaceBox, width: number, height: number) {
  const centreX = target.left + (target.width - width) / 2
  const centreY = target.top + (target.height - height) / 2
  switch (side) {
    case "top":
      return { top: target.top - COACHMARK_GAP - height, left: centreX }
    case "bottom":
      return { top: target.top + target.height + COACHMARK_GAP, left: centreX }
    case "left":
      return { top: centreY, left: target.left - COACHMARK_GAP - width }
    case "right":
      return { top: centreY, left: target.left + target.width + COACHMARK_GAP }
  }
}

/** The least room, in pixels, the surface keeps from every edge of the viewport. */
const GUTTER = 8

/** Whether a surface at `top`/`left` has room in the viewport along the axis `side` moves it on. */
function fits(side: CoachmarkSide, top: number, left: number, width: number, height: number, view: {
  width: number
  height: number
}): boolean {
  return side === "top" || side === "bottom"
    ? top >= GUTTER && top + height <= view.height - GUTTER
    : left >= GUTTER && left + width <= view.width - GUTTER
}

/**
 * Place a surface of `width` × `height` beside `target`. When it has no room on the requested side
 * and has room on the opposite one, it flips there. It is then shifted so the whole of it stays
 * inside the viewport with an 8 px gutter, on both axes (`Tooltip`'s hint shifts only sideways):
 * along the target's edge when the target is near a corner, and over the target when neither side
 * has room.
 *
 * @param placement The side the app asked for.
 * @param target The target's box, from `getBoundingClientRect()`.
 * @param width The surface's width.
 * @param height The surface's height.
 * @param view The viewport's width and height, without scrollbars.
 * @param rtl Whether the target's text runs right to left.
 * @returns The surface's top-left corner and the side it ended on.
 */
export function placeCoachmark(
  placement: CoachmarkPlacement,
  target: PlaceBox,
  width: number,
  height: number,
  view: { width: number; height: number },
  rtl = false,
): { top: number; left: number; side: CoachmarkSide } {
  const side = placement === "start"
    ? (rtl ? "right" : "left")
    : placement === "end"
    ? (rtl ? "left" : "right")
    : placement
  let chosen = side
  let spot = besides(side, target, width, height)
  if (!fits(side, spot.top, spot.left, width, height, view)) {
    const flipped = besides(opposite[side], target, width, height)
    if (fits(opposite[side], flipped.top, flipped.left, width, height, view)) {
      chosen = opposite[side]
      spot = flipped
    }
  }
  const down = shiftIntoView(spot.top, spot.top + height, view.height)
  const across = shiftIntoView(spot.left, spot.left + width, view.width)
  return {
    top: Math.round(spot.top + down),
    left: Math.round(spot.left + across),
    side: chosen,
  }
}
