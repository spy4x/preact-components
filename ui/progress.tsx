import { cn } from "@spy4x/preact-cn"
import type { JSX } from "preact"

/** Semantic colour of the filled portion, mapped onto the `theme/` colour atoms. */
export type ProgressTone = "primary" | "success" | "warning" | "danger"

/** Props every progress bar takes, whether or not it is captioned. */
interface ProgressBaseProps {
  /** Completed amount. `null`, `undefined` or `NaN` make the bar indeterminate. */
  value?: number | null
  /** Amount that counts as complete. Defaults to 100; anything `<= 0` is unmeasurable. */
  max?: number
  /** Render the percentage in the header row. Enabled by default. */
  showValue?: boolean
  /** Colour of the filled portion. Defaults to `"primary"`. */
  tone?: ProgressTone
  class?: string
}

/**
 * A bar with no caption needs no id, and a captioned one cannot go without.
 *
 * ARIA 1.2 requires an accessible name on `role="progressbar"`, so a caption the bar is not linked
 * to is a defect — `aria-progressbar-name` in axe. The two fields are a union rather than two
 * independent optionals, which makes `label` without `id` a compile error. The caller still picks
 * the id, which doubles as the bar's DOM id and the prefix of the caption's.
 *
 * A bar with no `label` is named by `ariaLabel`, which the type then requires: a bar with
 * neither does not compile.
 */
export type ProgressProps =
  & ProgressBaseProps
  & (
    | {
      /** Caption rendered above the bar and linked to it through `aria-labelledby`. */
      label: string
      /** Id of the bar; the caption becomes `${id}-label` and names the bar. */
      id: string
      /** Ignored: a captioned bar is named by its caption. */
      ariaLabel?: string
    }
    | {
      label?: undefined
      id?: undefined
      /** Accessible name of a bar with no caption, applied as `aria-label`. */
      ariaLabel: string
    }
  )

const toneClasses: Record<ProgressTone, string> = {
  primary: "bg-primary dark:bg-primary-muted",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
}

/**
 * `bg-track` is gray-200 in light and gray-600 in default dark, where the purple-400 fill reads
 * 2.71:1 against it (the browser check wants 3:1), so default dark uses `bg-hover` (gray-700).
 * Under ink, `bg-hover` sits at 1.14:1 against a card while ink's `bg-track` (oklch(0.4 0.016 260))
 * stands at 1.69:1 off the card and keeps the primary fill at 3.30:1, so ink switches back to
 * `bg-track`.
 */
const track =
  "flex h-2 w-full overflow-hidden rounded-full bg-track dark:bg-hover [[data-theme=ink]_&]:bg-track"
/** The width change animates, except for a person who asked for reduced motion. */
const fill =
  "h-full w-[attr(data-fill_type(<percentage>))] rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none"

/**
 * Clamp a progress reading into `0…max` and derive its completion fraction.
 *
 * `max` is the only bound the caller controls, so `max <= 0` has no meaningful range and makes the
 * reading unmeasurable rather than zero. A `NaN` `value` is reported as unmeasurable for the same
 * reason: it is not a number, so no `aria-valuenow` can be honest about it. `-Infinity` clamps to
 * `0` and `Infinity` to `max`, since both are ordered numbers with a definite side.
 *
 * `fraction` is rounded to four decimals so a reading off the decimal grid still serialises short.
 * {@link progressWidthPercent} is what turns the fraction into a value fit for a CSS declaration.
 *
 * @param value Raw reading; may be out of range, `NaN` or ±`Infinity`.
 * @param max Upper bound, exclusive of `0` and below.
 * @returns The clamped reading (or `null`) plus the fraction of `max` it represents (or `null`).
 */
export function clampProgress(
  value: number | null | undefined,
  max = 100,
): { value: number | null; fraction: number | null } {
  if (max <= 0 || !Number.isFinite(max) || value === null || value === undefined) {
    return { value: null, fraction: null }
  }
  if (Number.isNaN(value)) return { value: null, fraction: null }

  const clamped = Math.min(max, Math.max(0, value))
  return { value: clamped, fraction: Math.round((clamped / max) * 10000) / 10000 }
}

/**
 * Turn a completion fraction into the percentage a declaration can take.
 *
 * One decimal place, which is all a progress bar paints: `Math.round(0.42 * 1000) / 10` is `42`,
 * and `<Progress value={1} max={3} />` is `33.3` rather than the `33.300000000000004` that
 * `fraction * 100` produces for `1 / 3`. A `null` fraction gives `0`; Progress draws a striped
 * indeterminate fill instead.
 *
 * @param fraction Completion fraction, `0…1`; clamped here, so a stray value cannot exceed 100.
 * @returns The percentage as a number, safe to interpolate into `width: <n>%`.
 */
export function progressWidthPercent(fraction: number | null): number {
  if (fraction === null || !Number.isFinite(fraction)) return 0

  return Math.round(Math.min(1, Math.max(0, fraction)) * 1000) / 10
}

/**
 * Format a completion fraction as a whole percentage for display.
 *
 * Rounds **down**: the fill may be a tenth short of the end, so `99.9%` prints `99%`. A bar that
 * says `100%` while it is still filling claims a completion its own `aria-valuenow` contradicts.
 * The glyph is glued to the number: `66%` wraps as one unit, `66 %` does not.
 *
 * @param fraction Completion fraction, `0…1`; clamped, so a stray value cannot print `140%`.
 * @returns The floored integer percentage with a percent sign; a non-finite fraction prints `0%`.
 */
export function formatProgressPercent(fraction: number): string {
  if (!Number.isFinite(fraction)) return "0%"

  return `${Math.floor(progressWidthPercent(fraction))}%`
}

/**
 * Determinate progress bar, or a striped indeterminate bar when the reading is unknown.
 *
 * CSS reads the fill width from `data-fill` even under `style-src 'self'`. Browsers without typed
 * `attr()` show the empty track until the ref sets the width at mount.
 *
 * When the reading is unmeasurable (`null`, `undefined`, `NaN`, or `max <= 0` or non-finite),
 * `aria-valuenow` and `data-fill` are omitted and the bar renders a diagonal-striped fill using
 * `pc-progress-indeterminate` from `@spy4x/preact-theme`, which drifts under normal motion and
 * holds still under `prefers-reduced-motion: reduce`.
 *
 * @see clampProgress for the out-of-range and unmeasurable cases.
 */
export function Progress({
  value,
  max = 100,
  label,
  showValue = true,
  tone = "primary",
  id,
  ariaLabel,
  class: className,
}: ProgressProps): JSX.Element {
  const { value: clamped, fraction } = clampProgress(value, max)
  const width = fraction === null ? null : `${progressWidthPercent(fraction)}%`
  // The union above makes these two arrive together or not at all, so the bar is never captioned
  // without a name to point at.
  const labelId = label !== undefined && id !== undefined ? `${id}-label` : undefined
  // An unmeasurable reading is published as ARIA's own implicit `0…100` range, with no
  // `aria-valuenow`: a legal, nameable indeterminate progressbar. ARIA requires `aria-valuemax` to
  // be greater than **or equal to** `aria-valuemin`, so a caller `max` is not normally the range
  // this publishes — `max <= 0` is precisely what makes the reading unmeasurable, and `0` is legal
  // but empty while anything below `0` would sit under `aria-valuemin="0"`, which is not.
  const valuemax = fraction === null ? 100 : max
  // `showValue` defaults on, but a percentage with no reading behind it is noise: keep the header
  // row only when it holds something, instead of an empty flex row that still costs a gap.
  const showHeader = label !== undefined || (showValue && fraction !== null)

  return (
    <div class={cn("flex min-w-0 flex-col gap-1", className)}>
      {showHeader && (
        <div class="flex min-w-0 items-baseline justify-between gap-2">
          {label !== undefined && (
            <span id={labelId} class="pc-kpi-label truncate">
              {label}
            </span>
          )}
          {showValue && fraction !== null && (
            <span class="pc-num shrink-0 text-xs font-semibold">
              {formatProgressPercent(fraction)}
            </span>
          )}
        </div>
      )}
      <div
        id={id}
        class={track}
        role="progressbar"
        aria-labelledby={labelId}
        aria-label={labelId === undefined ? ariaLabel : undefined}
        aria-valuenow={clamped ?? undefined}
        aria-valuemin={0}
        aria-valuemax={valuemax}
      >
        {width !== null
          ? (
            <div
              key="determinate"
              class={cn(fill, toneClasses[tone])}
              data-fill={width}
              ref={(element) => {
                if (element) element.style.width = width
              }}
            />
          )
          : (
            <div
              key="indeterminate"
              aria-hidden="true"
              data-indeterminate=""
              class={cn("h-full w-full pc-progress-indeterminate", toneClasses[tone])}
            />
          )}
      </div>
    </div>
  )
}
