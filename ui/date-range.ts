/**
 * A named calendar range or a custom selection.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export type { DateRangePreset } from "@spy4x/time/date-range"

/**
 * Calendar presets in presentation order.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export { dateRangePresets } from "@spy4x/time/date-range"

/**
 * Options for `rangeForPreset`.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export type { RangeForPresetOptions } from "@spy4x/time/date-range"

/**
 * Options for `presetForRange`.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export type { PresetForRangeOptions } from "@spy4x/time/date-range"

/**
 * The inclusive range a preset describes.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export { rangeForPreset } from "@spy4x/time/date-range"

/**
 * The first preset whose range equals `range`, or `undefined` when none does.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export { presetForRange } from "@spy4x/time/date-range"

/**
 * A rolling range of one hour or 24 hours.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export type { TimeRangePreset } from "@spy4x/time/date-range"

/**
 * Time presets in presentation order.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export { timeRangePresets } from "@spy4x/time/date-range"

/**
 * Inclusive wall-clock range, minute precision, in the caller's zone.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export type { DateTimeRange } from "@spy4x/time/date-range"

/**
 * A wall-clock range with the exact instant of each endpoint.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export type { ExactDateTimeRange } from "@spy4x/time/date-range"

/**
 * Options for `rangeForTimePreset`.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export type { RangeForTimePresetOptions } from "@spy4x/time/date-range"

/**
 * The inclusive wall-clock range a sub-day preset describes, minute precision.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export { rangeForTimePreset } from "@spy4x/time/date-range"

/**
 * Whether both endpoints are well formed and in order.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export { isValidDateTimeRange } from "@spy4x/time/date-range"

/**
 * Which instant a repeated wall-clock time denotes.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export type { WallClockOccurrence } from "@spy4x/time/date-range"

/**
 * The occurrence of each endpoint, defaulting to the earlier instant.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export type { DateTimeOccurrences } from "@spy4x/time/date-range"

/**
 * What `resolveDateTime` found for one wall-clock value in one zone.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export type { ResolvedDateTime } from "@spy4x/time/date-range"

/**
 * The possible instants for a wall-clock value in a time zone.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export { resolveDateTime } from "@spy4x/time/date-range"

/**
 * A wall-clock range resolved to the exact instants it means in `timeZone`.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export { exactDateTimeRange } from "@spy4x/time/date-range"

/**
 * Which occurrence of a wall-clock value an instant represents.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export { occurrenceOf } from "@spy4x/time/date-range"

/**
 * Options for `presetForTimeRange`.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export type { PresetForTimeRangeOptions } from "@spy4x/time/date-range"

/**
 * The first matching time preset, or `undefined` when none matches.
 * @deprecated Import from `@spy4x/time/date-range` before the next major release.
 */
export { presetForTimeRange } from "@spy4x/time/date-range"
