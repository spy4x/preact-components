import type { JSX } from "preact"
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks"
import { join } from "@spy4x/preact-cn/join"
import { useLabels } from "@spy4x/preact-ui/i18n"
import {
  CHART_PALETTE_CLASS,
  DEFAULT_AXIS_COLOR,
  DEFAULT_CHART_PALETTE,
  DEFAULT_GRID_COLOR,
  DEFAULT_SURFACE_COLOR,
  DEFAULT_TEXT_COLOR,
  seriesColor,
} from "./colors.ts"
import { extent, niceScale, ticks } from "./scales.ts"
import { type AxisLabel, fitXLabels } from "./x-labels.ts"
import {
  formatTimeFull,
  formatTimeTick,
  isMidnight,
  type TimeStep,
  timeTicks,
} from "./time-ticks.ts"
import { stepIndex } from "./keys.ts"
import { barText } from "./bar-parts.tsx"
import { positionTooltip } from "./tooltip.ts"

/** A point's place on the X axis: a label, or — on a time axis — an instant. */
export type LineX = string | number | Date

/** One reading of a {@link LineSeries}: where it sits on the X axis and its value. */
export interface LinePoint {
  /** A label on a category axis (repeated across series to line them up), an instant on a time axis. */
  x: LineX
  /** `null` or a non-finite number is a missing value: the line breaks there. */
  y: number | null
  /**
   * Draw this point's dot as a hollow ring in the series colour instead of a filled dot, to set it
   * apart: a partial period, an estimate, a reading on thin data. Its line, tooltip and value stay
   * the same. Defaults to `false`; it shows only where the series draws its dots.
   */
  hollow?: boolean
}

/** One line of a `LineChart`: its name, its points and how it is drawn. */
export interface LineSeries {
  name: string
  points: LinePoint[]
  /** Overrides the palette entry for this series. */
  color?: string
  /** Draw a dot at every point. Defaults to `true`. */
  showPoints?: boolean
  /**
   * Draw the line dashed — a comparison or a forecast next to the real series. Defaults to `true`
   * for a series past the end of the palette, whose colour repeats an earlier one's.
   */
  dashed?: boolean
}

export interface LineChartProps {
  series: LineSeries[]
  /**
   * `"category"` spaces the X labels evenly in the order they first appear; `"time"` reads every `x`
   * as an instant (ISO string, epoch milliseconds or `Date`) and places it by time. Defaults to
   * `"category"`.
   */
  xAxis?: "category" | "time"
  /** Height of the plot, in pixels. Defaults to `240`. The chart always takes its parent's width. */
  height?: number
  /** Y tick and tooltip value format. Defaults to at most two decimals. */
  valueFormat?: (value: number) => string
  /**
   * @deprecated Use `valueFormat`. Removed in the next major. Behaves the same; when both are
   * passed, `valueFormat` wins.
   */
  yFormat?: (value: number) => string
  /** X label and tooltip heading format; a time axis passes a `Date`. */
  xFormat?: (x: string | Date) => string
  /**
   * Fixes the Y domain instead of deriving a padded one from the data. A range that does not hold
   * every value (or `referenceValue`) grows to hold them, rounded outward to whole ticks.
   */
  yDomain?: readonly [number, number]
  /** Requested number of Y steps. Defaults to `5`. */
  yTicks?: number
  /**
   * Category axis only: label every n-th X value. Left out, the chart keeps as many labels as fit
   * its width. Either way, a label that would overlap its neighbour is left out.
   */
  xStride?: number
  /**
   * Time axis only: the zone whose midnights, hours and months the ticks fall on and the labels
   * are printed in. Defaults to `"UTC"`, so server and browser agree.
   */
  timeZone?: string
  /** Time axis only: the locale labels are printed in. Defaults to `"en-GB"`. */
  locale?: string
  title?: string
  /** The title's heading level, so it fits the page's outline. Defaults to `3`. */
  headingLevel?: 2 | 3 | 4 | 5 | 6
  /** Overrides the accessible name. Defaults to `title`, then to a series count. */
  ariaLabel?: string
  /** Series colours, in draw order. Defaults to the shared chart palette. */
  colors?: readonly string[]
  axisColor?: string
  gridColor?: string
  textColor?: string
  surfaceColor?: string
  /** Defaults to `true` for a multi-series chart and `false` for a single one. */
  showLegend?: boolean
  /** A dashed horizontal marker, e.g. a target or a limit. Always inside the Y domain. */
  referenceValue?: number
  /** Printed at the right end of the reference line. */
  referenceLabel?: string
  /** Defaults to `textColor`: a neutral line that no series colour is mistaken for. */
  referenceColor?: string
  /** Treat a `0` as a missing value, for a series where zero means "no reading". */
  ignoreZeroes?: boolean
  /** Legend note shown when a line bridges missing values. */
  missingValuesLabel?: string
  isLoading?: boolean
  loadingLabel?: string
  emptyLabel?: string
  /** Added to the accessible name once the chart responds to keys. */
  keyboardHint?: string
  /**
   * Print the points as a visually hidden table after the plot, one row per X position and one
   * column per series, so a screen reader can read every value. Defaults to `true`.
   */
  dataTable?: boolean
  /** Heading of the hidden table's first column, the X positions. Defaults to `"Point"`. */
  xLabel?: string
  /**
   * Added after the chart's own classes, not merged over them (`join`, so an island that renders
   * it carries no tailwind-merge). To replace one of its own, mark yours important: `gap-4!`.
   */
  class?: string
}

/** The SVG's user space: both axes run 0…1000, stretched to the plot's size. */
const SPAN = 1000

/**
 * The X axis width, in pixels, the labels are chosen for before the browser measures it: a narrow
 * phone's axis inside a padded card, so a chart seen with no JavaScript never draws two labels on
 * top of each other there.
 */
const ASSUMED_LABEL_WIDTH = 200

const TOP_CLASS = "top-[attr(data-top_type(<percentage>))]"
const LEFT_CLASS = "left-[attr(data-left_type(<percentage>))]"
const WIDTH_CLASS = "w-[attr(data-width_type(<length-percentage>),8rem)]"
const HEIGHT_CLASS = "h-[attr(data-height_type(<length-percentage>),240px)]"
const FILL_CLASS = "absolute inset-0 -z-10 size-full"
const FULL_BG_CLASS = `${FILL_CLASS} bg-current`
const ROUND_MD_CLASS = `${FILL_CLASS} rounded-md`
const DOT_CLASS = "block size-full rounded-full"
const DOT_BG_CLASS = `${DOT_CLASS} bg-current`
const DOT_RING_CLASS = `${DOT_CLASS} border-2 border-current`
const CENTER_CLASS = "absolute -translate-x-1/2 -translate-y-1/2"
const POS_CLASS = `${CENTER_CLASS} ${LEFT_CLASS} ${TOP_CLASS}`
const AXIS_LINE_CLASS = "absolute inset-x-0 h-0 w-full border-t"
const SOLID_LINE_CLASS = "h-0 border-t-2 border-current"
const DASH_LINE_CLASS = `${SOLID_LINE_CLASS} border-dashed`
const DASH_SWATCH_CLASS = `inline-block w-6 ${DASH_LINE_CLASS}`
const TEXT_XS_CLASS = `text-xs ${barText}`
const X_LABEL_CLASS = `absolute top-0 whitespace-nowrap ${LEFT_CLASS}`

/** An aria-hidden `<svg>` coloured via presentation attribute, resolving `var()` under strict CSP. */
function paint(color: string, cls: string): JSX.Element {
  return <svg aria-hidden="true" {...{ color }} class={cls} />
}

/** The tooltip box; hidden with `invisible` while no point is active. */
const TOOLTIP_CLASSES =
  "pointer-events-none absolute top-0 left-0 z-10 flex max-w-64 flex-col gap-1 rounded-md px-2 py-1 text-xs shadow-sm text-[var(--color-foreground,oklch(0.13_0.028_261.692))]"

interface StyleAttrs {
  top?: string
  left?: string
  width?: string
  height?: string
  color?: string
}

/**
 * Typed `attr()` attributes for no-JS renders plus CSSOM writes so `var()` colours and dynamic
 * updates work under `style-src 'self'`.
 */
function styleProps(styles: StyleAttrs) {
  return {
    "data-top": styles.top,
    "data-left": styles.left,
    "data-width": styles.width,
    "data-height": styles.height,
    "data-text": styles.color,
    ref(element: HTMLElement | SVGElement | null) {
      if (element) Object.assign(element.style, styles)
    },
  }
}

/** One X position: its key, where it sits (`0…1`), and how it is printed. */
interface Slot {
  key: string
  position: number
  label: string
}

/** A series prepared for drawing: one entry per {@link Slot}, `undefined` where it has no point. */
interface Line {
  name: string
  color: string
  dashed: boolean
  showPoints: boolean
  values: (number | null | undefined)[]
  /** Per {@link Slot}: whether that point's dot is drawn hollow. */
  hollow: boolean[]
}

/** The chart's English words, each a key `LineChart.<field>` of the catalog. */
const LINE_CHART_LABELS = {
  missingValuesLabel: "Dashed grey lines mark gaps in the data.",
  loadingLabel: "Loading…",
  emptyLabel: "No data",
  keyboardHint: "Use the arrow keys to move between points.",
  xLabel: "Point",
  reference: "Reference",
  chartLabel: (count: number) => `Line chart with ${count} series`,
}

/**
 * The line chart: drawn complete on the server, interactive once it runs in a browser.
 *
 * With no JavaScript it is a finished chart — axes, grid, lines, a dot per point whose native
 * tooltip gives its value, legend. The browser adds a crosshair and a tooltip that follow the
 * pointer, and keyboard stepping: the plot takes focus, the arrow keys, Home and End move between
 * points, and Escape hides the tooltip. The tooltip stays inside the chart and the viewport, flipping
 * to the left of the point near the right edge.
 *
 * The plot is an SVG stretched to its box, with the lines drawn at a constant width, while dots,
 * labels, grid and tooltip are HTML placed in percent: the chart takes any width with no
 * measurement on the server and keeps its text at its real size on a phone.
 */
export function LineChart({
  series,
  xAxis = "category",
  height = 240,
  valueFormat,
  yFormat: legacyYFormat,
  xFormat,
  yDomain,
  yTicks = 5,
  xStride,
  timeZone,
  locale,
  title,
  headingLevel = 3,
  ariaLabel,
  colors,
  axisColor = DEFAULT_AXIS_COLOR,
  gridColor = DEFAULT_GRID_COLOR,
  textColor = DEFAULT_TEXT_COLOR,
  surfaceColor = DEFAULT_SURFACE_COLOR,
  showLegend,
  referenceValue,
  referenceLabel,
  referenceColor,
  ignoreZeroes = false,
  missingValuesLabel: missingValuesLabelProp,
  isLoading = false,
  loadingLabel: loadingLabelProp,
  emptyLabel: emptyLabelProp,
  keyboardHint: keyboardHintProp,
  dataTable = true,
  xLabel: xLabelProp,
  class: className,
}: LineChartProps): JSX.Element {
  const yFormat = valueFormat ?? legacyYFormat ?? formatNumber
  const {
    missingValuesLabel,
    loadingLabel,
    emptyLabel,
    keyboardHint,
    xLabel,
    reference,
    chartLabel,
  } = useLabels("LineChart", LINE_CHART_LABELS, {
    missingValuesLabel: missingValuesLabelProp,
    loadingLabel: loadingLabelProp,
    emptyLabel: emptyLabelProp,
    keyboardHint: keyboardHintProp,
    xLabel: xLabelProp,
  }, { chartLabel: ["count"] })
  const rootRef = useRef<HTMLDivElement>(null)
  const areaRef = useRef<HTMLDivElement>(null)
  const labelRowRef = useRef<HTMLDivElement>(null)
  const hoverRef = useRef<HoverStore | null>(null)
  if (!hoverRef.current) hoverRef.current = createHoverStore()
  const hover = hoverRef.current
  // The server cannot measure, so the first render assumes a phone's axis; the browser then
  // measures the real one and keeps as many labels as fit it.
  const [labelWidth, setLabelWidth] = useState(ASSUMED_LABEL_WIDTH)
  const [interactive, setInteractive] = useState(false)
  useEffect(() => setInteractive(true), [])

  const isDefined = (value: number | null | undefined): value is number =>
    typeof value === "number" && Number.isFinite(value) && !(ignoreZeroes && value === 0)

  // Slots carry a formatted heading per point; keep them stable across unrelated parent re-renders.
  const { slots, step } = useMemo(
    () => buildSlots(series, xAxis, { xFormat, timeZone, locale }),
    [series, xAxis, xFormat, timeZone, locale],
  )
  const Heading = `h${headingLevel}` as "h3"
  // `seriesColor` falls back to the default palette for an empty one, and so does this.
  const paletteSize = colors?.length || DEFAULT_CHART_PALETTE.length
  const lines: Line[] = series.map((entry, index) => {
    const values: Line["values"] = slots.map(() => undefined)
    const hollow = slots.map(() => false)
    const at = new Map(slots.map((slot, slotIndex) => [slot.key, slotIndex]))
    for (const point of entry.points) {
      const slotIndex = at.get(slotKey(point.x, xAxis))
      if (slotIndex === undefined) continue
      values[slotIndex] = point.y
      hollow[slotIndex] = point.hollow ?? false
    }
    return {
      name: entry.name,
      color: entry.color ?? seriesColor(index, colors),
      // Past the palette a colour repeats an earlier series', so the dash tells them apart.
      dashed: entry.dashed ?? index >= paletteSize,
      showPoints: entry.showPoints ?? true,
      values,
      hollow,
    }
  })

  const plotted = lines.flatMap((line) => line.values.filter(isDefined))
  const hasReference = referenceValue !== undefined && Number.isFinite(referenceValue)
  const bounds = extent(hasReference ? [...plotted, referenceValue] : plotted)
  const label = ariaLabel ?? title ?? chartLabel(series.length)
  // The plot, and with it the label row, is drawn only once there is data or while loading.
  const hasPlot = (Boolean(bounds) && plotted.length > 0) || isLoading
  // Measure the label row whenever it appears: a chart that mounted empty has none to measure yet.
  useEffect(() => {
    const row = labelRowRef.current
    if (!row || typeof ResizeObserver === "undefined") return
    const measure = () => {
      if (row.clientWidth > 0) setLabelWidth(row.clientWidth)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    return () => observer.disconnect()
  }, [hasPlot])

  const y = resolveYDomain(yDomain, bounds ?? [0, 1], yTicks)
  const toFraction = (value: number) => y.max === y.min ? 0.5 : (y.max - value) / (y.max - y.min)
  const gutter = Math.max(24, ...y.ticks.map((tick) => yFormat(tick).length * 7 + 4))
  const rawXLabels = axisLabels(slots, step, xAxis, xStride, { xFormat, timeZone, locale })
  let xLabels: AxisLabel[] = fitXLabels(rawXLabels, labelWidth)
  if (xAxis === "time" && hasAdjacentDuplicate(xLabels)) {
    if (!xFormat && step && (step.unit === "minute" || step.unit === "hour")) {
      const dayLabels = dedupeAdjacent(
        rawXLabels.map((item) => ({
          position: item.position,
          label: item.time === undefined
            ? item.label
            : formatTimeTick(item.time, { unit: "day", count: 1 }, { timeZone, locale }),
        })),
      )
      xLabels = dedupeAdjacent(fitXLabels(dayLabels, labelWidth))
    } else {
      xLabels = dedupeAdjacent(xLabels)
    }
  }
  const bridged = lines.some((line) => bridges(line.values, isDefined).length > 0)
  const legend = showLegend ?? series.length > 1

  const pick = (clientX: number): number | null => {
    const area = areaRef.current
    if (!area || slots.length === 0) return null
    const box = area.getBoundingClientRect()
    const at = box.width > 0 ? (clientX - box.left) / box.width : 0.5
    let nearest = 0
    for (const [index, slot] of slots.entries()) {
      if (Math.abs(slot.position - at) < Math.abs(slots[nearest].position - at)) nearest = index
    }
    return nearest
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const next = stepIndex(event.key, clampActive(hover.active, slots.length), slots.length)
    if (next === undefined) return
    event.preventDefault()
    hover.set(next)
  }

  const textP = styleProps({ color: textColor })
  const gutterPx = `${gutter}px`
  const heightPx = `${height}px`
  const topOf = (value: number) => percent(toFraction(value))
  const heading = title ? <Heading class="text-sm font-medium">{title}</Heading> : null

  if (!hasPlot) {
    return (
      <div class={join("flex flex-col gap-2", className)}>
        {heading}
        <p class={`text-sm ${barText}`} {...textP}>{emptyLabel}</p>
      </div>
    )
  }

  const hoverView: HoverView = {
    slots,
    lines,
    isDefined,
    toFraction,
    yFormat,
    textColor,
    surfaceColor,
    axisColor,
    rootRef,
    areaRef,
  }

  return (
    <div
      ref={rootRef}
      class={join("relative flex flex-col gap-2", CHART_PALETTE_CLASS, className)}
      data-chart="line"
      aria-busy={isLoading ? "true" : undefined}
    >
      {heading}
      <div class="flex gap-2 pt-2">
        <div
          class={`relative shrink-0 ${WIDTH_CLASS} ${HEIGHT_CLASS} ${TEXT_XS_CLASS}`}
          {...styleProps({ width: gutterPx, height: heightPx, color: textColor })}
          aria-hidden="true"
        >
          {y.ticks.map((tick) => (
            <span
              key={tick}
              class={`absolute right-0 -translate-y-1/2 whitespace-nowrap tabular-nums ${TOP_CLASS}`}
              {...styleProps({ top: topOf(tick) })}
            >
              {yFormat(tick)}
            </span>
          ))}
        </div>
        <div
          class={`relative isolate min-w-0 flex-1 rounded-sm outline-offset-2 ${HEIGHT_CLASS}`}
          {...styleProps({ height: heightPx })}
          role="img"
          aria-label={interactive ? `${label}. ${keyboardHint}` : label}
          tabIndex={interactive && slots.length > 0 ? 0 : undefined}
          data-chart-plot=""
          onPointerMove={(event) => hover.set(pick(event.clientX))}
          onPointerDown={(event) => hover.set(pick(event.clientX))}
          onPointerLeave={(event) => {
            if (event.pointerType !== "touch") hover.set(null)
          }}
          onFocus={() => hover.set(clampActive(hover.active, slots.length) ?? 0)}
          onBlur={() => hover.set(null)}
          onKeyDown={onKeyDown}
        >
          {paint(surfaceColor, `${FULL_BG_CLASS} rounded-sm`)}
          {y.ticks.map((tick) => (
            <svg
              key={tick}
              aria-hidden="true"
              {...{ color: gridColor }}
              class={`${AXIS_LINE_CLASS} border-dashed border-current ${TOP_CLASS}`}
              {...styleProps({ top: topOf(tick) })}
            />
          ))}
          {paint(axisColor, `${AXIS_LINE_CLASS} bottom-0 border-current`)}
          <div ref={areaRef} class="absolute inset-y-0 inset-x-3">
            {hasReference
              ? (
                <div
                  class={`absolute -inset-x-3 ${TOP_CLASS}`}
                  {...styleProps({ top: topOf(referenceValue as number) })}
                  data-chart-reference=""
                >
                  {paint(referenceColor ?? textColor, `block w-full ${DASH_LINE_CLASS}`)}
                  {referenceLabel
                    ? (
                      <span class={`absolute right-1 bottom-1 ${TEXT_XS_CLASS}`} {...textP}>
                        {referenceLabel}
                      </span>
                    )
                    : null}
                </div>
              )
              : null}
            <svg
              class="absolute inset-0 size-full overflow-visible"
              viewBox={`0 0 ${SPAN} ${SPAN}`}
              preserveAspectRatio="none"
              fill="none"
              stroke="currentColor"
              aria-hidden="true"
            >
              {lines.map((line, lineIndex) => (
                <g key={lineIndex}>
                  {bridges(line.values, isDefined).map(([from, to]) => (
                    <path
                      key={`bridge-${from}`}
                      d={pathOf([from, to], slots, line.values, toFraction)}
                      stroke-width="1.5"
                      stroke-dasharray="2 3"
                      vector-effect="non-scaling-stroke"
                      {...{ color: textColor }}
                      data-chart-bridge=""
                    />
                  ))}
                  {runs(line.values, isDefined).map((run) => (
                    <path
                      key={`run-${run[0]}`}
                      d={pathOf(run, slots, line.values, toFraction)}
                      stroke-width="2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-dasharray={line.dashed ? "6 4" : undefined}
                      vector-effect="non-scaling-stroke"
                      {...{ color: line.color }}
                    />
                  ))}
                </g>
              ))}
            </svg>
            {lines.map((line, lineIndex) =>
              line.showPoints
                ? line.values.map((value, slotIndex) =>
                  isDefined(value)
                    ? (
                      <span
                        key={`dot-${lineIndex}-${slotIndex}`}
                        class={`${POS_CLASS}${interactive ? " pointer-events-none" : ""} ${
                          // A ring's border eats its inside: 10 px keeps it as visible as an 8 px dot.
                          line.hollow[slotIndex] ? "size-2.5" : "size-2"}`}
                        {...styleProps({
                          left: percent(slots[slotIndex].position),
                          top: topOf(value),
                        })}
                        title={`${line.name} ${slots[slotIndex].label}: ${yFormat(value)}`}
                        data-chart-hollow={line.hollow[slotIndex] ? "" : undefined}
                      >
                        {paint(
                          line.color,
                          line.hollow[slotIndex] ? DOT_RING_CLASS : DOT_BG_CLASS,
                        )}
                      </span>
                    )
                    : null
                )
                : null
            )}
            <LineChartCrosshair hover={hover} view={hoverView} />
          </div>
          {isLoading
            ? (
              <div
                class={`absolute inset-0 isolate flex items-center justify-center text-sm ${barText}`}
                {...textP}
              >
                {paint(surfaceColor, FULL_BG_CLASS)}
                {loadingLabel}
              </div>
            )
            : null}
        </div>
      </div>
      <div class="flex gap-2" aria-hidden="true">
        <div class={`shrink-0 ${WIDTH_CLASS}`} {...styleProps({ width: gutterPx })} />
        <div class={`relative h-4 min-w-0 flex-1 ${TEXT_XS_CLASS}`} {...textP}>
          <div ref={labelRowRef} class="absolute inset-y-0 inset-x-3">
            {xLabels.map((tick) => (
              <span
                key={tick.position}
                class={tick.position < 0.05
                  ? X_LABEL_CLASS
                  : tick.position > 0.95
                  ? `${X_LABEL_CLASS} -translate-x-full`
                  : `${X_LABEL_CLASS} -translate-x-1/2`}
                {...styleProps({ left: percent(tick.position) })}
              >
                {tick.label}
              </span>
            ))}
          </div>
        </div>
      </div>
      {legend || bridged
        ? (
          <div class={`flex flex-wrap gap-4 ${TEXT_XS_CLASS}`} {...textP}>
            {legend
              ? lines.map((line, lineIndex) => (
                <span key={lineIndex} class="inline-flex items-center gap-1">
                  {paint(
                    line.color,
                    line.dashed ? DASH_SWATCH_CLASS : `inline-block w-3 ${SOLID_LINE_CLASS}`,
                  )}
                  {line.name}
                </span>
              ))
              : null}
            {bridged
              ? (
                <span class="inline-flex items-center gap-1">
                  {paint(textColor, DASH_SWATCH_CLASS)}
                  {missingValuesLabel}
                </span>
              )
              : null}
          </div>
        )
        : null}
      {dataTable
        ? (
          // The wrapper hides the table: `sr-only` on a table itself keeps the table's content size,
          // which would add blank scroll under the chart and sideways scroll on a phone.
          <div class="sr-only" data-chart-table="">
            <table>
              <caption>{label}</caption>
              <thead>
                <tr>
                  <th scope="col">{xLabel}</th>
                  {lines.map((line, lineIndex) => <th key={lineIndex} scope="col">{line.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {slots.map((slot, slotIndex) => (
                  <tr key={slot.key}>
                    <th scope="row">{slot.label}</th>
                    {lines.map((line, lineIndex) => {
                      const value = line.values[slotIndex]
                      return <td key={lineIndex}>{isDefined(value) ? yFormat(value) : "–"}</td>
                    })}
                  </tr>
                ))}
              </tbody>
              {hasReference
                ? (
                  <tfoot>
                    <tr>
                      <th scope="row">{referenceLabel?.trim() ? referenceLabel : reference}</th>
                      <td colSpan={lines.length > 1 ? lines.length : undefined}>
                        {yFormat(referenceValue as number)}
                      </td>
                    </tr>
                  </tfoot>
                )
                : null}
            </table>
          </div>
        )
        : null}
      <LineChartTooltip hover={hover} view={hoverView} />
    </div>
  )
}

/** At most two decimals, and none on a whole number: `12`, `12.5`, `0.33`. */
function formatNumber(value: number): string {
  return String(Math.round(value * 100) / 100)
}

/** A `0…1` fraction as a CSS percentage, rounded so the markup stays stable. */
function percent(fraction: number): string {
  return `${Math.round(fraction * 10_000) / 100}%`
}

/** How a point's `x` is matched across series: its text, or on a time axis its epoch time. */
function slotKey(x: LineX, xAxis: "category" | "time"): string {
  if (xAxis === "category") return String(x)
  const time = (x instanceof Date ? x : new Date(x)).getTime()
  return Number.isFinite(time) ? String(time) : "NaN"
}

interface FormatContext {
  xFormat?: (x: string | Date) => string
  timeZone?: string
  locale?: string
}

/** Every X position the series use, in axis order, with its tooltip heading. */
function buildSlots(
  series: readonly LineSeries[],
  xAxis: "category" | "time",
  context: FormatContext,
): { slots: Slot[]; step: TimeStep | null } {
  const keys = [...new Set(series.flatMap((entry) => entry.points.map((p) => slotKey(p.x, xAxis))))]
  if (xAxis === "category") {
    const last = Math.max(1, keys.length - 1)
    return {
      step: null,
      slots: keys.map((key, index) => ({
        key,
        position: keys.length === 1 ? 0.5 : index / last,
        label: context.xFormat ? context.xFormat(key) : key,
      })),
    }
  }
  const times = keys.filter((key) => key !== "NaN").map(Number).sort((a, b) => a - b)
  const first = times[0]
  const span = times[times.length - 1] - first
  const { step } = timeTicks(first, times[times.length - 1], { timeZone: context.timeZone })
  // The heading's precision follows the data: a point off midnight needs its clock time, whatever
  // step the axis took.
  const withClock = times.some((time) => !isMidnight(time, context.timeZone))
  return {
    step,
    slots: times.map((time) => ({
      key: String(time),
      position: span > 0 ? (time - first) / span : 0.5,
      label: context.xFormat
        ? context.xFormat(new Date(time))
        : formatTimeFull(time, withClock, context),
    })),
  }
}

interface TimedAxisLabel extends AxisLabel {
  time?: number
}

function hasAdjacentDuplicate(labels: readonly AxisLabel[]): boolean {
  return labels.some((item, index) => index > 0 && item.label === labels[index - 1].label)
}

function dedupeAdjacent<T extends AxisLabel>(labels: readonly T[]): T[] {
  return labels.filter((item, index) => index === 0 || item.label !== labels[index - 1].label)
}

/**
 * The candidate labels under the plot: every category (every n-th with a stride), or the time
 * axis's round instants. {@link fitXLabels} then keeps the ones that fit the axis.
 */
function axisLabels(
  slots: readonly Slot[],
  step: TimeStep | null,
  xAxis: "category" | "time",
  stride: number | undefined,
  context: FormatContext,
): TimedAxisLabel[] {
  if (xAxis === "category" || !step || slots.length === 0) {
    const every = stride && stride >= 1 ? Math.floor(stride) : 1
    return slots.filter((_, index) => index % every === 0 || index === slots.length - 1)
  }
  const first = Number(slots[0].key)
  const last = Number(slots[slots.length - 1].key)
  if (first === last) return [{ position: 0.5, label: slots[0].label, time: first }]
  return dedupeAdjacent(
    timeTicks(first, last, { timeZone: context.timeZone }).ticks.map((time) => ({
      position: (time - first) / (last - first),
      label: context.xFormat
        ? context.xFormat(new Date(time))
        : formatTimeTick(time, step, context),
      time,
    })),
  )
}

/** Index runs of consecutive defined values, broken wherever a value is missing. */
function runs(
  values: readonly (number | null | undefined)[],
  isDefined: (value: number | null | undefined) => value is number,
): number[][] {
  const result: number[][] = []
  let current: number[] = []
  for (const [index, value] of values.entries()) {
    if (value === undefined) continue
    if (isDefined(value)) current.push(index)
    else if (current.length > 0) {
      result.push(current)
      current = []
    }
  }
  if (current.length > 0) result.push(current)
  return result
}

/** `[before, after]` index pairs around each stretch of missing values that has data on both sides. */
function bridges(
  values: readonly (number | null | undefined)[],
  isDefined: (value: number | null | undefined) => value is number,
): [number, number][] {
  const all = runs(values, isDefined)
  return all.slice(1).map((run, index) => [all[index][all[index].length - 1], run[0]])
}

/** `M x,y L x,y …` in the SVG's 0…1000 user space; one decimal keeps the markup stable. */
function pathOf(
  indexes: readonly number[],
  slots: readonly Slot[],
  values: readonly (number | null | undefined)[],
  toFraction: (value: number) => number,
): string {
  const commands = indexes.map((index, order) => {
    const x = (slots[index].position * SPAN).toFixed(1)
    const y = (toFraction(values[index] as number) * SPAN).toFixed(1)
    return `${order === 0 ? "M" : "L"}${x},${y}`
  })
  // A lone point still needs a visible mark, so it becomes a zero-length segment with round caps.
  if (commands.length === 1) commands.push(commands[0].replace("M", "L"))
  return commands.join(" ")
}

/**
 * Explicit domain when the caller gave one, otherwise a padded and rounded-outward one.
 *
 * An explicit domain that holds every plotted value and the reference value is kept exactly — two
 * panels can share one axis — with only the ticks inside it, so no label or grid line lands outside
 * the plot; when fewer than two fit, its two ends are the ticks. A single-value domain is widened so
 * it cannot divide by zero. One that does not hold them is grown to hold them, rounded outward to its
 * ticks, so no line or marker is drawn outside the plot.
 */
function resolveYDomain(
  override: readonly [number, number] | undefined,
  bounds: readonly [number, number],
  target: number,
): { min: number; max: number; ticks: number[] } {
  if (override && Number.isFinite(override[0]) && Number.isFinite(override[1])) {
    const [low, high] = override[0] <= override[1] ? override : [override[1], override[0]]
    const fits = bounds[0] >= low && bounds[1] <= high
    if (low < high && fits) {
      // `ticks` rounds outward; the tolerance keeps an end tick that float noise put just outside.
      const slack = (high - low) * 1e-9
      const inside = ticks(low, high, target).filter((t) => t >= low - slack && t <= high + slack)
      return { min: low, max: high, ticks: inside.length >= 2 ? inside : [low, high] }
    }
    if (low < high) {
      return niceScale(Math.min(low, bounds[0]), Math.max(high, bounds[1]), { target, padRatio: 0 })
    }
  }

  return niceScale(bounds[0], bounds[1], { target })
}

/** Per-instance active point store so pointer and keyboard steps skip re-rendering `LineChart`. */
interface HoverStore {
  active: number | null
  listeners: Set<() => void>
  set(next: number | null): void
}

function createHoverStore(): HoverStore {
  const store: HoverStore = {
    active: null,
    listeners: new Set(),
    set(next) {
      if (store.active === next) return
      store.active = next
      for (const listener of store.listeners) listener()
    },
  }
  return store
}

function useHoverIndex(hover: HoverStore): number | null {
  const [chosen, setChosen] = useState<number | null>(hover.active)
  useEffect(() => {
    setChosen(hover.active)
    const listener = () => setChosen(hover.active)
    hover.listeners.add(listener)
    return () => {
      hover.listeners.delete(listener)
    }
  }, [hover])
  return chosen
}

// A point chosen before the data shrank may no longer exist; it then counts as none.
function clampActive(chosen: number | null, count: number): number | null {
  return chosen !== null && chosen < count ? chosen : null
}

interface HoverView {
  slots: readonly Slot[]
  lines: readonly Line[]
  isDefined: (value: number | null | undefined) => value is number
  toFraction: (value: number) => number
  yFormat: (value: number) => string
  textColor: string
  surfaceColor: string
  axisColor: string
  rootRef: { readonly current: HTMLDivElement | null }
  areaRef: { readonly current: HTMLDivElement | null }
}

interface HoverLayerProps {
  hover: HoverStore
  view: HoverView
}

function LineChartCrosshair({ hover, view }: HoverLayerProps): JSX.Element | null {
  const { slots, lines, isDefined, toFraction, textColor, surfaceColor } = view
  const active = clampActive(useHoverIndex(hover), slots.length)
  if (active === null) return null
  const activeLeft = percent(slots[active].position)
  return (
    <>
      <svg
        aria-hidden="true"
        {...{ color: textColor }}
        class={`pointer-events-none absolute inset-y-0 h-full w-px -translate-x-1/2 bg-current ${LEFT_CLASS}`}
        {...styleProps({ left: activeLeft })}
        data-chart-crosshair=""
      />
      {lines.map((line, lineIndex) => {
        const value = line.values[active]
        return isDefined(value)
          ? (
            <span
              key={`active-${lineIndex}`}
              class={`pointer-events-none size-3 ${POS_CLASS}`}
              {...styleProps({
                left: activeLeft,
                top: percent(toFraction(value)),
              })}
            >
              {paint(surfaceColor, DOT_BG_CLASS)}
              {paint(line.color, `absolute inset-0 ${DOT_RING_CLASS}`)}
            </span>
          )
          : null
      })}
    </>
  )
}

function LineChartTooltip({ hover, view }: HoverLayerProps): JSX.Element {
  const {
    slots,
    lines,
    isDefined,
    toFraction,
    yFormat,
    surfaceColor,
    axisColor,
    rootRef,
    areaRef,
  } = view
  const tooltipRef = useRef<HTMLDivElement>(null)
  const active = clampActive(useHoverIndex(hover), slots.length)
  const activeSlot = active === null ? undefined : slots[active]

  useLayoutEffect(() => {
    const root = rootRef.current
    const area = areaRef.current
    const tooltip = tooltipRef.current
    if (active === null || !root || !area || !tooltip) return
    const box = area.getBoundingClientRect()
    const values = lines.map((line) => line.values[active]).filter(isDefined)
    const top = values.length > 0 ? Math.min(...values.map(toFraction)) : 0.5
    positionTooltip(root, tooltip, {
      x: box.left + slots[active].position * box.width,
      y: box.top + top * box.height,
    })
  })

  return (
    <div
      ref={tooltipRef}
      class={activeSlot === undefined ? `invisible ${TOOLTIP_CLASSES}` : TOOLTIP_CLASSES}
      role="status"
      data-chart-tooltip=""
    >
      {paint(surfaceColor, `${ROUND_MD_CLASS} bg-current`)}
      {paint(axisColor, `${ROUND_MD_CLASS} border border-current`)}
      {activeSlot
        ? (
          <>
            <strong class="font-medium">{activeSlot.label}</strong>
            {lines.map((line, lineIndex) => {
              const value = line.values[active as number]
              return (
                <span key={lineIndex} class="flex items-center gap-2">
                  {paint(line.color, "size-2 shrink-0 rounded-full bg-current")}
                  <span class="flex-1">{line.name}</span>
                  <span class="tabular-nums">{isDefined(value) ? yFormat(value) : "–"}</span>
                </span>
              )
            })}
          </>
        )
        : null}
    </div>
  )
}
