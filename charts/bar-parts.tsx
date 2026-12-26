/**
 * What `Bars` and `RankedBars` share: a row's total, the scale, and the bar drawn on its track.
 *
 * Not an entry point: `bars.tsx` re-exports `barPercent` and `barTotal`, and each chart imports
 * the rest, so a page that renders one of them carries none of the other's own markup.
 *
 * @module
 */

import type { JSX } from "preact"
import type { BarDatum, BarReference, StackedBarDatum } from "./bars.tsx"
import { seriesColor } from "./colors.ts"

const finite = Number.isFinite

/** A typed colour accepts literal CSS colours. The fallback resolves the theme token in CSS. */
export const barText =
  "[color:attr(data-text_type(<color>),var(--color-muted-foreground,oklch(0.551_0.027_264.364)))]"

/** CSSOM property writes work under CSP and resolve var() even where typed attr() cannot. */
export function barTextProps(color?: string, at?: string) {
  return {
    "data-text": color,
    "data-at": at,
    ref(element: HTMLElement | null) {
      if (!element) return
      element.style.color = color ?? ""
      if (at) element.style.insetInlineStart = at
    },
  }
}

/** Whether a row is drawn as stacked segments. */
export function isStacked(datum: BarDatum | StackedBarDatum): datum is StackedBarDatum {
  return "segments" in datum && Array.isArray(datum.segments)
}

/**
 * A row's total: its value, or the sum of its segments' finite, positive values.
 *
 * A negative or non-finite segment adds nothing, as it would draw nothing.
 */
export function barTotal(datum: BarDatum | StackedBarDatum): number {
  if (!isStacked(datum)) return datum.value
  return datum.segments.reduce(
    (sum, segment) => finite(segment.value) && segment.value > 0 ? sum + segment.value : sum,
    0,
  )
}

/**
 * Percentage of the longest bar, clamped to `[0, 100]`.
 *
 * Non-finite values, negatives and a non-positive maximum all collapse to `0`, so a dirty dataset
 * renders an empty bar instead of a `NaN%` width or a bar wider than its track.
 */
export function barPercent(value: number, top: number): number {
  if (!finite(value) || !finite(top) || top <= 0) return 0
  const percent = (value / top) * 100
  if (!finite(percent)) return 0
  return Math.round(Math.min(100, Math.max(0, percent)) * 100) / 100
}

/**
 * The value a full bar stands for: `max` when given, else the largest row's total, stretched to
 * keep a reference line inside the track.
 */
export function barTop(
  data: readonly (BarDatum | StackedBarDatum)[],
  max?: number,
  reference?: BarReference,
): number {
  const largest = data.reduce((most, datum) => {
    const total = barTotal(datum)
    return finite(total) ? Math.max(most, total) : most
  }, 0)
  return max ??
    (reference && finite(reference.value) ? Math.max(largest, reference.value) : largest)
}

/** A row's bar on its track: one bar coloured by rank or by the row's `color`, or stacked segments. */
export function barTrack(
  datum: BarDatum | StackedBarDatum,
  index: number,
  top: number,
  trackColor: string,
  colors?: readonly string[],
  colorOf?: (series: string) => string,
): JSX.Element {
  const total = barTotal(datum)
  const width = `${barPercent(total, top)}%`
  let offset = 0
  // SVG color resolves palette variables and, unlike fill, cannot load a paint server by URL.
  return (
    <span
      aria-hidden="true"
      class="relative isolate flex h-2 min-w-0 flex-1 overflow-hidden rounded-sm"
    >
      {isStacked(datum)
        ? (
          <svg
            width={width}
            height="100%"
            data-fill={width}
            class="h-full min-w-0 [&:dir(rtl)]:-scale-x-100"
          >
            {datum.segments.map((segment) => {
              const segmentWidth = barPercent(segment.value, total)
              const x = Math.round(offset * 100) / 100
              offset += segmentWidth
              return (
                <rect
                  key={segment.series}
                  data-series={segment.series}
                  x={`${x}%`}
                  width={`${segmentWidth}%`}
                  height="100%"
                  {...{ color: colorOf?.(segment.series) }}
                  class="fill-current"
                />
              )
            })}
          </svg>
        )
        : (
          <svg
            width={width}
            {...{ color: datum.color ?? seriesColor(index, colors) }}
            class="h-full min-w-0 rounded-sm bg-current"
          />
        )}
      <svg {...{ color: trackColor }} class="absolute inset-0 -z-10 size-full bg-current" />
    </span>
  )
}
