import { zonedDateTime } from "@spy4x/time/tz"

/** What one `input` event on a `datetime-local` field means for the caller's stored instant. */
export type DateTimeInputResolution =
  | { kind: "clear" }
  | { kind: "draft"; text: string }
  | { kind: "commit"; instant: string }

const WALL_CLOCK_PATTERN = /^(\d{4})-(\d{2}-\d{2})T(\d{2}:\d{2})/

/**
 * Resolves a `datetime-local` input's value and `validity.badInput` flag in `zone`.
 *
 * Browsers emit years under 1000 (`0002`, `0020`, `0202`) while a four-digit year is typed, and
 * emit `""` with `badInput` when only one segment is cleared. Both stay a local draft so the
 * caller keeps its last stored moment instead of clearing the field.
 */
export function resolveDateTimeInput(
  text: string,
  zone: string,
  badInput = false,
): DateTimeInputResolution {
  if (text === "") {
    return badInput ? { kind: "draft", text: "" } : { kind: "clear" }
  }
  const match = WALL_CLOCK_PATTERN.exec(text)
  if (!match) return { kind: "draft", text }
  const [, year, monthDay, time] = match
  if (Number(year) < 1000) return { kind: "draft", text }
  try {
    return {
      kind: "commit",
      instant: zonedDateTime(`${year}-${monthDay}`, time, zone).toISOString(),
    }
  } catch {
    return { kind: "draft", text }
  }
}
