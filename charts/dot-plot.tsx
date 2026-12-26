import type { JSX } from "preact"
import { join } from "@spy4x/preact-cn/join"
import { useLabels } from "@spy4x/preact-ui/i18n"

/** One row of a {@link DotPlot}: a label, a value and the words around it. */
export interface DotPlotRow {
  /** Stable key for the row. */
  id: string
  /** The row's name, on the left. */
  label: string
  /** The value the dot marks. `null` draws no dot and prints `missingLabel`. */
  value: number | null
  /** A short line under the label, such as a range or a source. */
  detail?: string
  /** Draws a hollow dot, for a value to read with care; say why in `note`. */
  muted?: boolean
  /** Why the row is muted, printed under the label. */
  note?: string
}

/** A shaded stretch of the scale behind every row, such as "Typical range". */
export interface DotPlotBand {
  /** Where the band starts, in the plot's units. */
  from: number
  /** Where it ends. */
  to: number
  /** What the band means, printed in the legend so the shade never carries meaning alone. */
  label: string
  /** `1` a lighter shade, `2` a darker one. Both reach 3:1 against the card surface. */
  strength: 1 | 2
}

/** Props of {@link DotPlot}. */
export interface DotPlotProps {
  /** The rows, top to bottom. The layout is the same for four rows as for ten. */
  rows: readonly DotPlotRow[]
  /** A total or average row, drawn bolder under a hairline after the others. */
  summary?: DotPlotRow
  /** The ends of the scale, `[low, high]`. Values outside it sit at the nearer end. */
  domain: readonly [number, number]
  /** Draws a rule at zero across every row, when zero lies inside `domain`. */
  zero?: boolean
  /** Shaded stretches behind the dots. */
  bands?: readonly DotPlotBand[]
  /** How a value prints. Defaults to `String(value)`. */
  valueFormat?: (value: number) => string
  /**
   * @deprecated Use `valueFormat`. Removed in the next major. Behaves the same; when both are
   * passed, `valueFormat` wins.
   */
  format?: (value: number) => string
  /** The accessible name of the list. */
  ariaLabel?: string
  /** What a row with no value prints. Defaults to `"No data"`. */
  missingLabel?: string
  /**
   * Added after the chart's own classes, not merged over them (`join`, so an island that renders
   * it carries no tailwind-merge). To replace one of its own, mark yours important: `gap-4!`.
   */
  class?: string
}

/**
 * Where a value sits on a plot's scale, as a percentage from `0` to `100`.
 *
 * A value outside the domain is clamped to the nearer end. A domain with no width, a reversed one
 * or a non-finite number puts everything at `0`, so no dot takes a `NaN%` position.
 *
 * @param value The value to place.
 * @param domain The scale's ends, `[low, high]`.
 * @returns The position, rounded to two decimals.
 */
export function dotPercent(value: number, domain: readonly [number, number]): number {
  const [low, high] = domain
  if (![value, low, high].every(Number.isFinite) || high <= low) return 0
  const percent = Math.min(100, Math.max(0, ((value - low) / (high - low)) * 100))
  return Math.round(percent * 100) / 100
}

/*
 * Every shade is the text colour mixed into the card surface, so it follows any palette an app
 * sets. 45% reaches about 3.4:1 or more against the surface: 3.36:1 in the library's ink palette,
 * 3.67:1 in the dark one and 3.81:1 in the light one. 60% is the darker step. A dot is the text
 * colour with a 2 px ring of the surface, so it stays apart from a band it sits on.
 */
const ROOT_VARS =
  "[--fg:var(--color-foreground,oklch(0.13_0.028_261.692))] [--sf:var(--color-surface,oklch(1_0_0))]"
const BAND_1 = "bg-[color-mix(in_oklab,var(--fg)_45%,var(--sf))]"
const BAND_2 = "bg-[color-mix(in_oklab,var(--fg)_60%,var(--sf))]"
const bandClass = (strength: 1 | 2) => strength === 2 ? BAND_2 : BAND_1
const BAND_FILL_1 = "fill-[color-mix(in_oklab,var(--fg)_45%,var(--sf))]"
const BAND_FILL_2 = "fill-[color-mix(in_oklab,var(--fg)_60%,var(--sf))]"
const bandFillClass = (strength: 1 | 2) => strength === 2 ? BAND_FILL_2 : BAND_FILL_1
const MUTED = "text-xs text-muted"

/** The three columns every row shares: label, track, value. */
const GRID =
  "grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_minmax(3.5rem,auto)] gap-x-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_minmax(4rem,auto)]"

/**
 * A server-rendered dot plot: one row per item, a dot on a shared scale, and shaded bands.
 *
 * The rows are an HTML list so labels, details and values are real text, and only each row's
 * `aria-hidden` track is an SVG (no `viewBox`, so percentages scale horizontally while pixel radii
 * and strokes keep their size). A screen reader reads the plot as a list of labelled values. A
 * `muted` row draws a hollow dot and prints its value muted, with its `note`. A band's meaning is in
 * the legend under the rows, beside its swatch. Rows keep one height whatever their number, so four
 * rows and ten look alike.
 *
 * @param props The rows, the scale and the bands, see {@link DotPlotProps}.
 * @returns The list, the scale's ends and the legend.
 */
export function DotPlot({
  rows,
  summary,
  domain,
  zero = false,
  bands = [],
  valueFormat,
  format: legacyFormat,
  ariaLabel,
  missingLabel: missingLabelProp,
  class: className,
}: DotPlotProps): JSX.Element {
  const format = valueFormat ?? legacyFormat ?? String
  const { missingLabel } = useLabels("DotPlot", { missingLabel: "No data" }, {
    missingLabel: missingLabelProp,
  })
  const zeroAt = zero && domain[0] < 0 && domain[1] > 0 ? dotPercent(0, domain) : null
  const renderRow = (row: DotPlotRow, isSummary?: boolean) => {
    const value = row.value
    const position = value === null ? null : dotPercent(value, domain)
    return (
      <li
        key={isSummary ? undefined : row.id}
        class={`${GRID} items-center ${
          isSummary ? "mt-1 border-t border-subtle pt-3 pb-2" : "py-2"
        }`}
        data-dot-row={isSummary ? "summary" : "row"}
        data-muted={row.muted || undefined}
      >
        <span class="flex min-w-0 flex-col">
          <span class={`${isSummary ? "font-semibold " : ""}text-foreground`}>
            {row.label}
          </span>
          {row.detail && <span class={MUTED}>{row.detail}</span>}
          {row.muted && row.note && <span class={`${MUTED} italic`}>{row.note}</span>}
        </span>
        <svg
          aria-hidden="true"
          class="block h-5 w-full overflow-visible [&:dir(rtl)]:-scale-x-100"
        >
          <rect
            x="0"
            y="9.5"
            width="100%"
            height="1"
            class="fill-[var(--color-border-subtle,oklch(0.928_0.006_264.531))]"
          />
          {bands.map((band) => {
            const from = dotPercent(Math.min(band.from, band.to), domain)
            const to = dotPercent(Math.max(band.from, band.to), domain)
            const bandWidth = Math.round((to - from) * 100) / 100
            return (
              <rect
                key={`${band.from}-${band.to}`}
                data-band
                x={`${from}%`}
                y="6"
                width={`${bandWidth}%`}
                height="8"
                class={bandFillClass(band.strength)}
              />
            )
          })}
          {zeroAt !== null && (
            <line
              data-zero
              x1={`${zeroAt}%`}
              x2={`${zeroAt}%`}
              y1="0"
              y2="100%"
              stroke-width="1"
              class="stroke-[var(--color-border-strong,oklch(0.64_0.025_264.364))]"
            />
          )}
          {position !== null && (
            row.muted
              ? (
                <>
                  <circle
                    data-dot-halo
                    cx={`${position}%`}
                    cy="10"
                    r={isSummary ? 10 : 8}
                    class="fill-(--sf)"
                  />
                  <circle
                    data-dot
                    cx={`${position}%`}
                    cy="10"
                    r={isSummary ? 7 : 5}
                    stroke-width="2"
                    class="fill-(--sf) stroke-(--fg)"
                  />
                </>
              )
              : (
                <circle
                  data-dot
                  cx={`${position}%`}
                  cy="10"
                  r={isSummary ? 7 : 5}
                  stroke-width="2"
                  class="fill-(--fg) stroke-(--sf)"
                />
              )
          )}
        </svg>
        <span
          class={`text-end tabular-nums${isSummary ? " font-semibold" : ""} ${
            value === null || row.muted ? "text-muted" : "text-foreground"
          }`}
        >
          {value === null ? missingLabel : format(value)}
        </span>
      </li>
    )
  }
  return (
    <div class={join("flex min-w-0 flex-col gap-3 text-sm", ROOT_VARS, className)}>
      <ul role="list" aria-label={ariaLabel} class="flex flex-col">
        {rows.map((row) => renderRow(row))}
        {summary && renderRow(summary, true)}
      </ul>
      <div aria-hidden="true" class={`${GRID} ${MUTED}`}>
        <span />
        <span class="flex justify-between gap-2 tabular-nums">
          <span>{format(domain[0])}</span>
          <span>{format(domain[1])}</span>
        </span>
        <span />
      </div>
      {bands.length > 0 && (
        <ul role="list" class={`flex flex-wrap gap-x-4 gap-y-1 ${MUTED}`}>
          {bands.map((band) => (
            <li key={`${band.from}-${band.to}`} class="flex items-center gap-2">
              <span
                aria-hidden="true"
                class={`h-2 w-4 rounded-sm ${bandClass(band.strength)}`}
              />
              {band.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
