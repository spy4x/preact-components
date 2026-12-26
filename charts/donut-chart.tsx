import type { JSX } from "preact"
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks"
import { join } from "@spy4x/preact-cn/join"
import {
  CHART_PALETTE_CLASS,
  DEFAULT_AXIS_COLOR,
  DEFAULT_CHART_PALETTE,
  DEFAULT_SURFACE_COLOR,
  DEFAULT_TEXT_COLOR,
  DEFAULT_TRACK_COLOR,
  seriesColor,
} from "./colors.ts"
import { isSafeHref } from "./safe-href.ts"
import { stepIndex } from "./keys.ts"
import { barText } from "./bar-parts.tsx"
import {
  leaveTooltip,
  LEGEND_DOT_CLASS,
  paint,
  positionTooltip,
  styleProps,
  TOOLTIP_DOT_CLASS,
  tooltipBox,
} from "./tooltip.ts"
import { formatDecimal } from "@spy4x/platform/universal/format-number"
import { useLabels } from "@spy4x/preact-ui/i18n"

/** One slice of a `DonutChart`: its label, its value and an optional colour and link. */
export interface DonutDatum {
  label: string
  value: number
  /** Overrides the palette entry for this slice. */
  color?: string
  /**
   * Makes the legend row a link. Only a relative URL, a `#fragment`, or an `http:`, `https:` or
   * `mailto:` URL is linked; any other scheme, such as `javascript:` or `data:`, leaves the row as
   * plain text.
   */
  href?: string
}

/** One slice as `donutGeometry` lays it out: its colour, its share and its arc on the ring. */
export interface DonutSegment {
  label: string
  value: number
  color: string
  /** Fraction of the total, `0…1`. */
  share: number
  /** `share` as a fixed-point percentage string, e.g. `"33.3%"`. */
  percent: string
  /** Where the slice starts, in percent of the ring. */
  startPercent: number
  /** Where the slice ends, in percent of the ring. */
  endPercent: number
}

/** What `donutGeometry` returns: the ring's `conic-gradient`, its slices and their total. */
export interface DonutGeometry {
  /** A ready-to-use `conic-gradient(…)` value. */
  gradient: string
  segments: DonutSegment[]
  /** Sum of the plotted values; `0` when nothing is plottable. */
  total: number
}

export interface DonutGeometryOptions {
  colors?: readonly string[]
  /** Colour of the full ring when no slice has a positive value. */
  emptyColor?: string
}

/**
 * Slice maths for {@link DonutChart}: cumulative shares plus the `conic-gradient` string.
 *
 * Pure and exported on its own so the geometry is testable without a renderer. Non-finite and
 * negative values count as `0`, and a dataset with no positive value produces a flat empty ring
 * rather than the invalid `conic-gradient` the source component emitted for an all-zero total.
 */
export function donutGeometry(
  data: readonly DonutDatum[],
  options: DonutGeometryOptions = {},
): DonutGeometry {
  const emptyColor = options.emptyColor ?? DEFAULT_TRACK_COLOR
  const values = data.map((datum) =>
    Number.isFinite(datum.value) && datum.value > 0 ? datum.value : 0
  )
  const total = values.reduce((sum, value) => sum + value, 0)

  if (!(total > 0)) {
    return {
      gradient: `conic-gradient(${emptyColor} 0% 100%)`,
      total: 0,
      segments: data.map((datum, index) => ({
        label: datum.label,
        value: values[index],
        color: sliceColor(data, index, options.colors),
        share: 0,
        percent: "0.0%",
        startPercent: 0,
        endPercent: 0,
      })),
    }
  }

  const segments: DonutSegment[] = []
  const stops: string[] = []
  let offset = 0

  for (const [index, datum] of data.entries()) {
    const share = values[index] / total
    const startPercent = roundPercent(offset * 100)
    offset += share
    const endPercent = roundPercent(offset * 100)
    const color = sliceColor(data, index, options.colors)

    stops.push(`${color} ${startPercent}% ${endPercent}%`)
    segments.push({
      label: datum.label,
      value: values[index],
      color,
      share,
      percent: `${formatDecimal(share * 100, 1)}%`,
      startPercent,
      endPercent,
    })
  }

  return { gradient: `conic-gradient(${stops.join(", ")})`, segments, total }
}

export interface DonutChartProps {
  data: DonutDatum[]
  /** Small caption under the centre value. */
  centerLabel?: string
  centerValue?: string | number
  title?: string
  /** The title's heading level, so it fits the page's outline. Defaults to `3`. */
  headingLevel?: 2 | 3 | 4 | 5 | 6
  /** Slice colours, in order. Defaults to the shared chart palette. */
  colors?: readonly string[]
  trackColor?: string
  textColor?: string
  surfaceColor?: string
  /** The tooltip's border, as `LineChart`'s `axisColor` borders its own. Defaults to the control
   * border token, so it follows the theme. */
  axisColor?: string
  /** Defaults to `true`. */
  showLegend?: boolean
  emptyLabel?: string
  /** Overrides the accessible name. Defaults to `title`. */
  ariaLabel?: string
  /** How a slice's value is printed in its tooltip. Defaults to `String`. */
  valueFormat?: (value: number) => string
  /** Added to the accessible name once the ring responds to keys. */
  keyboardHint?: string
  /**
   * Added after the chart's own classes, not merged over them (`join`, so an island that renders
   * it carries no tailwind-merge). To replace one of its own, mark yours important: `gap-4!`.
   */
  class?: string
}

/** The hole's radius as a share of the ring's: the centre is inset 15% on every side. */
const HOLE = 0.7

/** Opaque HTML hole background so axe-core reads centre-text contrast instead of hitting `<svg>`. */
const HOLE_BG_CLASS =
  "[background-color:attr(data-bg_type(<color>),var(--color-surface,oklch(1_0_0)))]"

/** The chart's English words, each a key `DonutChart.<field>` of the catalog. */
const DONUT_LABELS = {
  emptyLabel: "No data",
  keyboardHint: "Use the arrow keys to move between slices.",
  chartLabel: (count: number) => `Donut chart of ${count} slices`,
}

/**
 * Server-rendered donut drawn with SVG ring circles under `style-src 'self'`.
 *
 * The share maths lives in {@link donutGeometry}; this component lays the ring out next to a
 * legend whose rows link out when a datum carries an `href`. With no JavaScript that is the whole
 * chart. In a browser each slice also has a tooltip — label, value and share — on hover, and by
 * keyboard: the ring takes focus, the arrow keys, Home and End step through the slices, and Escape
 * hides it. The tooltip stays inside the chart and the viewport.
 */
export function DonutChart({
  data,
  centerLabel,
  centerValue,
  title,
  headingLevel = 3,
  colors,
  trackColor = DEFAULT_TRACK_COLOR,
  textColor = DEFAULT_TEXT_COLOR,
  surfaceColor = DEFAULT_SURFACE_COLOR,
  axisColor = DEFAULT_AXIS_COLOR,
  showLegend = true,
  emptyLabel: emptyLabelProp,
  ariaLabel,
  valueFormat = String,
  keyboardHint: keyboardHintProp,
  class: className,
}: DonutChartProps): JSX.Element {
  const { emptyLabel, keyboardHint, chartLabel } = useLabels(
    "DonutChart",
    DONUT_LABELS,
    { emptyLabel: emptyLabelProp, keyboardHint: keyboardHintProp },
    { chartLabel: ["count"] },
  )
  const rootRef = useRef<HTMLDivElement>(null)
  const ringRef = useRef<HTMLDivElement>(null)
  const tooltipRef = useRef<HTMLDivElement>(null)
  const [interactive, setInteractive] = useState(false)
  const [chosen, setActive] = useState<number | null>(null)
  useEffect(() => setInteractive(true), [])

  const Heading = `h${headingLevel}` as "h3"
  const geometry = donutGeometry(data, { colors, emptyColor: trackColor })
  // Only a slice with a share can be pointed at; an empty ring has none.
  const slices = geometry.segments.flatMap((segment, index) => segment.share > 0 ? [index] : [])
  // A slice chosen before the data changed may no longer exist or be drawn; it then counts as none.
  const active = chosen !== null && slices.includes(chosen) ? chosen : null

  useLayoutEffect(() => {
    const root = rootRef.current
    const ring = ringRef.current
    const tooltip = tooltipRef.current
    if (active === null || !root || !ring || !tooltip) return
    const segment = geometry.segments[active]
    const box = ring.getBoundingClientRect()
    const turn = ((segment.startPercent + segment.endPercent) / 200) * 2 * Math.PI
    const radius = (box.width / 2) * (1 + HOLE) / 2
    positionTooltip(root, tooltip, {
      x: box.left + box.width / 2 + Math.sin(turn) * radius,
      y: box.top + box.height / 2 - Math.cos(turn) * radius,
    })
  })

  const textP = styleProps({ color: textColor })
  const heading = (cls?: string) =>
    title ? <Heading class={join("text-sm font-medium", cls)}>{title}</Heading> : null

  if (data.length === 0) {
    return (
      <div class={join("flex flex-col gap-2", className)}>
        {heading()}
        <p class={`text-sm ${barText}`} {...textP}>{emptyLabel}</p>
      </div>
    )
  }

  /** The slice under a pointer, or `null` over the hole, outside the ring or on an empty ring. */
  const sliceAt = (clientX: number, clientY: number): number | null => {
    const ring = ringRef.current
    if (!ring) return null
    const box = ring.getBoundingClientRect()
    const dx = clientX - (box.left + box.width / 2)
    const dy = clientY - (box.top + box.height / 2)
    const distance = Math.hypot(dx, dy) / (box.width / 2)
    if (distance < HOLE || distance > 1) return null
    const at = ((Math.atan2(dx, -dy) / (2 * Math.PI) + 1) % 1) * 100
    return slices.find((index) => {
      const segment = geometry.segments[index]
      return at >= segment.startPercent && at < segment.endPercent
    }) ?? slices[slices.length - 1] ?? null
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const order = stepIndex(
      event.key,
      active === null ? null : slices.indexOf(active),
      slices.length,
    )
    if (order === undefined) return
    event.preventDefault()
    setActive(order === null ? null : slices[order])
  }

  const label = ariaLabel ?? title ?? chartLabel(data.length)
  const centerText = [centerValue, centerLabel]
    .map((part) => part === undefined ? "" : String(part).trim())
    .filter((part) => part.length > 0)
    .join(" ")
  const namedLabel = centerText ? `${label}: ${centerText}` : label
  const activeSegment = active === null ? undefined : geometry.segments[active]
  const rowCls = "flex flex-1 items-center gap-2"
  const onPointer = (event: PointerEvent) => setActive(sliceAt(event.clientX, event.clientY))

  return (
    <div
      ref={rootRef}
      class={join("relative flex flex-wrap items-center gap-6", CHART_PALETTE_CLASS, className)}
      data-chart="donut"
    >
      {heading("w-full")}
      <div
        ref={ringRef}
        class="relative size-40 shrink-0 rounded-full outline-offset-4"
        role="img"
        aria-label={interactive && slices.length > 0
          ? `${namedLabel}. ${keyboardHint}`
          : namedLabel}
        tabIndex={interactive && slices.length > 0 ? 0 : undefined}
        data-chart-ring=""
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        onPointerLeave={leaveTooltip(setActive)}
        onFocus={() => setActive((current) => current ?? slices[0] ?? null)}
        onBlur={() => setActive(null)}
        onKeyDown={onKeyDown}
      >
        <svg viewBox="0 0 100 100" aria-hidden="true" class="size-full">
          <g transform="rotate(-90 50 50)">
            {geometry.total > 0
              ? geometry.segments.map((segment, index) =>
                segment.share > 0
                  ? ringCircle(
                    segment.color,
                    `${segment.label}-${index}`,
                    `${roundPercent(segment.endPercent - segment.startPercent)} 100`,
                    -segment.startPercent,
                  )
                  : null
              )
              : ringCircle(trackColor)}
            <circle
              cx="50"
              cy="50"
              r="35"
              fill="currentColor"
              data-chart-hole=""
              {...{ color: surfaceColor }}
            />
          </g>
        </svg>
        <div
          class={`pointer-events-none absolute inset-[15%] grid place-items-center rounded-full ${HOLE_BG_CLASS}`}
          {...styleProps({ backgroundColor: surfaceColor })}
        >
          <div class="text-center leading-tight">
            <strong class="block text-lg">{centerValue}</strong>
            <span class={`block text-xs ${barText}`} {...textP}>
              {centerLabel}
            </span>
          </div>
        </div>
      </div>

      {showLegend
        ? (
          <ul class="flex min-w-48 flex-1 flex-col gap-1 text-sm">
            {geometry.segments.map((segment, index) => {
              const body = (
                <>
                  {paint(segment.color, LEGEND_DOT_CLASS)}
                  <span class="flex-1">{segment.label}</span>
                  <strong class="tabular-nums">{segment.percent}</strong>
                </>
              )

              const href = data[index].href
              return (
                <li key={`${segment.label}-${index}`} class="flex items-center gap-2">
                  {isSafeHref(href)
                    ? <a class={`${rowCls} hover:underline`} href={href}>{body}</a>
                    : <div class={rowCls}>{body}</div>}
                </li>
              )
            })}
          </ul>
        )
        : null}
      {tooltipBox(
        tooltipRef,
        activeSegment !== undefined,
        "left-0",
        surfaceColor,
        axisColor,
        activeSegment
          ? (
            <>
              <span class="flex items-center gap-2">
                {paint(activeSegment.color, TOOLTIP_DOT_CLASS)}
                <strong class="font-medium">{activeSegment.label}</strong>
              </span>
              <span class="tabular-nums">
                {`${valueFormat(activeSegment.value)} · ${activeSegment.percent}`}
              </span>
            </>
          )
          : null,
      )}
    </div>
  )
}

/**
 * A slice's colour: its own, else the palette's. The palette wraps, so a last slice that would take
 * the first slice's colour, right next to it on the ring, takes the palette's middle step instead: with
 * the standalone palette that is magenta, which colour-blind readers tell apart from olive before it
 * and blue after it, where the next step, orange, looks like olive to them.
 */
function sliceColor(
  data: readonly DonutDatum[],
  index: number,
  colors: readonly string[] | undefined,
): string {
  const own = data[index].color
  if (own !== undefined) return own
  const color = seriesColor(index, colors)
  const isLast = index > 0 && index === data.length - 1
  return isLast && color === (data[0].color ?? seriesColor(0, colors))
    ? seriesColor(index + Math.floor((colors?.length || DEFAULT_CHART_PALETTE.length) / 2), colors)
    : color
}

/** One SVG ring circle coloured via presentation attribute so `var()` resolves under CSP. */
function ringCircle(
  color: string,
  key?: string,
  dash?: string,
  offset?: number,
): JSX.Element {
  return (
    <circle
      key={key}
      cx="50"
      cy="50"
      r="42.5"
      fill="none"
      stroke="currentColor"
      stroke-width="15"
      pathLength={dash ? 100 : undefined}
      stroke-dasharray={dash}
      stroke-dashoffset={offset}
      {...{ color }}
      data-chart-slice={dash ? "" : undefined}
      data-chart-track={dash ? undefined : ""}
    />
  )
}

/** Percentages rounded to two decimals, so the gradient string is stable across renders. */
function roundPercent(value: number): number {
  return Math.round(value * 100) / 100
}
