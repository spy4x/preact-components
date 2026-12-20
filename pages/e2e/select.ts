/**
 * Picks and repeats the `e2e` block's specs for `--grep` and `--repeat` (#1224), so proving a
 * flaky spec's fix means running that one spec many times, not whole blocks.
 *
 * @module
 */

import { type } from "arktype"
/**
 * The items whose `name` contains the text, ignoring case, in their original order.
 *
 * @param items The specs, or anything else with a name.
 * @param text What a name must contain; trimmed first.
 */
export function byName<T extends { name: string }>(items: readonly T[], text: string): T[] {
  const wanted = text.trim().toLowerCase()
  return items.filter((item) => item.name.toLowerCase().includes(wanted))
}

/**
 * Read a repeat count such as `20`.
 *
 * @returns The count, or `undefined` when the text is not a whole number of at least 1.
 */
export function parseRepeat(text: string): number | undefined {
  return /^\d+$/.test(text.trim()) && Number(text) >= 1 ? Number(text) : undefined
}

/** The whole list `times` times over: every item once, then every item again, and so on. */
export function repeated<T>(items: readonly T[], times: number): T[] {
  return Array.from({ length: times }, () => items).flat()
}

const changedFiles = type("string.json.parse").to("string[]")

/**
 * Narrow only a sharded PR run whose entire diff names discovered spec files.
 * Fill spare shards from unchanged specs so an empty shard still signals a broken split.
 */
export function prSpecs<T>(
  files: ReadonlyMap<string, readonly T[]>,
  count?: number,
  event?: string,
  paths?: string,
): T[] {
  const changed = changedFiles(paths ?? "[]")
  if (
    !count || (event !== "pull_request" && event !== "pull_request_metadata") ||
    changed instanceof type.errors || !changed.length || changed.some((path) => !files.has(path))
  ) {
    return [...files.values()].flat()
  }
  const wanted = new Set(changed)
  const selected: T[] = []
  const spare: T[] = []
  for (const [path, specs] of files) {
    ;(wanted.has(path) ? selected : spare).push(...specs)
  }
  return selected.concat(spare.slice(0, Math.max(0, count - selected.length)))
}
