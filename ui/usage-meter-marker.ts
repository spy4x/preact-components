/**
 * Where {@link UsageMeter}'s marker tick goes: percent of the bar from its start, kept within 0 to
 * 100. `null` draws and announces no marker: an `at` that is NaN, no limit to measure against, or a
 * reading past the limit, where the bar is rescaled to `used`.
 */
export function markerPosition(at: number, used: number, limit: number): number | null {
  if (Number.isNaN(at) || !(limit > 0 && used <= limit)) return null
  return Math.min(Math.max(at, 0), limit) * 100 / limit
}
