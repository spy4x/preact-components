/**
 * Where a chart's tooltip goes: beside the point it describes, inside the chart's own box and the
 * viewport, flipped to the other side of the point when the preferred side has no room.
 *
 * {@link placeTooltip} is pure, so the rules are unit-tested without a browser;
 * {@link positionTooltip} measures the page and applies them. Both `LineChart` and `DonutChart` use
 * them. Nothing here is exported by the package.
 */

import { type ComponentChildren, h, type JSX } from "preact"

/** A rectangle in viewport coordinates, like `DOMRect`'s edges. */
export interface Bounds {
  left: number
  top: number
  right: number
  bottom: number
}

/** A placed tooltip: its top-left corner, and the side of the anchor it ended up on. */
export interface Placement {
  left: number
  top: number
  side: "right" | "left"
}

/** The text colour of a tooltip: the page's own, not the muted axis colour. */
export const TOOLTIP_TEXT_COLOR = "var(--color-foreground, oklch(0.13 0.028 261.692))"

/** Positioned background/border layer filling its stacking-context parent. */
export const FILL_CLASS = "absolute inset-0 -z-10 size-full"

/** The tooltip box shared by `LineChart` and `DonutChart`; hidden with `invisible` when inactive. */
export const TOOLTIP_CLASSES =
  "pointer-events-none absolute top-0 start-0 z-10 flex max-w-64 flex-col gap-1 rounded-md px-2 py-1 text-xs shadow-sm text-[var(--color-foreground,oklch(0.13_0.028_261.692))]"

const DOT_BASE = "shrink-0 rounded-full bg-current"

/** Shared class for an active-series dot inside a chart tooltip. */
export const TOOLTIP_DOT_CLASS = `size-2 ${DOT_BASE}`

/** Shared class for a circular swatch dot in a chart legend. */
export const LEGEND_DOT_CLASS = `inline-block size-2.5 ${DOT_BASE}`

/** An aria-hidden `<svg>` coloured via presentation attribute, resolving `var()` under strict CSP. */
export function paint(color: string, cls: string): JSX.Element {
  return h("svg", { "aria-hidden": "true", color, class: cls })
}

/** The tooltip container shared by `LineChart` and `DonutChart`, painted under `style-src 'self'`. */
export function tooltipBox(
  ref: { current: HTMLDivElement | null },
  shown: boolean,
  surfaceColor: string,
  axisColor: string,
  children: ComponentChildren,
): JSX.Element {
  const cls = `${FILL_CLASS} rounded-md`
  return h(
    "div",
    {
      ref,
      class: `${shown ? "" : "invisible "}${TOOLTIP_CLASSES}`,
      role: "status",
      "data-chart-tooltip": "",
    },
    paint(surfaceColor, `${cls} bg-current`),
    paint(axisColor, `${cls} border border-current`),
    children,
  )
}

/** Pointer-leave handler that keeps touch tooltips visible after tapping. */
export function leaveTooltip(setActive: (next: number | null) => void) {
  return (event: PointerEvent) => {
    if (event.pointerType !== "touch") setActive(null)
  }
}

/** Inline layout and colour props written via typed `attr()` and CSSOM for `style-src 'self'`. */
export interface StyleAttrs {
  top?: string
  left?: string
  width?: string
  height?: string
  color?: string
  backgroundColor?: string
}

/**
 * Typed `attr()` attributes for no-JS renders plus CSSOM writes so `var()` colours and dynamic
 * updates work under `style-src 'self'`.
 */
export function styleProps(styles: StyleAttrs) {
  return {
    "data-top": styles.top,
    "data-left": styles.left,
    "data-width": styles.width,
    "data-height": styles.height,
    "data-text": styles.color,
    "data-bg": styles.backgroundColor,
    ref(element: HTMLElement | SVGElement | null) {
      if (element) Object.assign(element.style, styles)
    },
  }
}

/** Space kept between the tooltip and the viewport's edge. */
export const VIEWPORT_MARGIN = 8

/**
 * Put a `width` × `height` tooltip beside `anchor`, `gap` pixels away, within `bounds`.
 *
 * The tooltip prefers the anchor's right and flips to its left when the right has no room; when
 * neither side has, it is pushed back inside. Vertically it centres on the anchor and is clamped to
 * the bounds. A tooltip larger than the bounds keeps its top-left corner on theirs, so its start —
 * its heading — stays readable.
 */
export function placeTooltip(
  anchor: { x: number; y: number },
  size: { width: number; height: number },
  bounds: Bounds,
  gap = 12,
): Placement {
  let side: Placement["side"] = "right"
  let left = anchor.x + gap
  if (left + size.width > bounds.right) {
    side = "left"
    left = anchor.x - gap - size.width
  }
  left = clamp(left, bounds.left, bounds.right - size.width)
  const top = clamp(anchor.y - size.height / 2, bounds.top, bounds.bottom - size.height)
  return { left, top, side }
}

/** `value` pushed inside `[low, high]`; `low` wins when the range is empty. */
function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(value, high))
}

/** The overlap of the chart's box and the viewport, less {@link VIEWPORT_MARGIN}. */
export function visibleBounds(box: Bounds, viewport: { width: number; height: number }): Bounds {
  return {
    left: Math.max(box.left, VIEWPORT_MARGIN),
    top: Math.max(box.top, VIEWPORT_MARGIN),
    right: Math.min(box.right, viewport.width - VIEWPORT_MARGIN),
    bottom: Math.min(box.bottom, viewport.height - VIEWPORT_MARGIN),
  }
}

/**
 * Measure and place `tooltip`, absolutely positioned inside `root`, beside `anchor`.
 *
 * @param root The chart's own box, and the tooltip's containing block.
 * @param tooltip The tooltip element, already holding its text.
 * @param anchor The point it describes, in viewport coordinates.
 */
export function positionTooltip(
  root: HTMLElement,
  tooltip: HTMLElement,
  anchor: { x: number; y: number },
): void {
  const box = root.getBoundingClientRect()
  const width = tooltip.offsetWidth
  const viewport = {
    width: document.documentElement.clientWidth,
    height: document.documentElement.clientHeight,
  }
  const placed = placeTooltip(
    anchor,
    { width, height: tooltip.offsetHeight },
    visibleBounds(box, viewport),
  )
  const rtl = typeof getComputedStyle === "function" &&
    getComputedStyle(root).direction === "rtl"
  tooltip.style.insetInlineStart = `${
    Math.round(rtl ? box.right - placed.left - width : placed.left - box.left)
  }px`
  tooltip.style.top = `${Math.round(placed.top - box.top)}px`
  tooltip.dataset.side = placed.side
}
