// Package-internal: the rows `CommandPalette` pins above the rest, Recent and Best match, the
// storage of the recent picks, and the two decisions around them: which picks join Recent and what
// the count region says. Only `addCommandPaletteRecent` and `clearCommandPaletteRecent` are public,
// re-exported by `command-palette.tsx`.

import type { KeyValueStore } from "@spy4x/platform/universal/key-value-store"
import { fold } from "./combobox.tsx"

/** How many picked ids a palette keeps per storage key. */
export const RECENT_KEPT = 10

/** How many of them the empty query lists. */
export const RECENT_SHOWN = 5

/**
 * The longest stored value read, in UTF-16 code units. Ten ids of a few hundred characters each
 * fit; anything longer was not written by the palette and is ignored rather than parsed.
 */
export const RECENT_MAX_LENGTH = 8192

/**
 * The ids a stored value holds, newest first: at most {@link RECENT_KEPT} strings. Anything else
 * (nothing stored, a value over {@link RECENT_MAX_LENGTH}, broken JSON, JSON that is not an array)
 * gives none, and the entries of an array that are not strings are skipped.
 *
 * @param raw The stored value, or `null` when there is none.
 */
export function parseRecent(raw: string | null): string[] {
  if (raw === null || raw.length > RECENT_MAX_LENGTH) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (_error) {
    return []
  }
  if (!Array.isArray(parsed)) return []
  return parsed.filter((id): id is string => typeof id === "string").slice(0, RECENT_KEPT)
}

/**
 * The recent ids after `id` was picked: `id` first, an earlier pick of it dropped, at most
 * {@link RECENT_KEPT} in all.
 *
 * @param ids The recent ids, newest first.
 * @param id The id just picked.
 */
export function addRecent(ids: readonly string[], id: string): string[] {
  return [id, ...ids.filter((kept) => kept !== id)].slice(0, RECENT_KEPT)
}

/**
 * The options the recent ids name, newest first, at most {@link RECENT_SHOWN}: an id no option has
 * any more is skipped.
 *
 * @param ids The recent ids, newest first.
 * @param options The options listed now.
 */
export function recentOptions<T extends { id: string }>(
  ids: readonly string[],
  options: readonly T[],
): T[] {
  const byId = new Map(options.map((option) => [option.id, option]))
  const found: T[] = []
  for (const id of ids) {
    const option = byId.get(id)
    if (option !== undefined && !found.includes(option)) found.push(option)
    if (found.length === RECENT_SHOWN) break
  }
  return found
}

/** Whether `query` holds no letter or digit, such as `""` or `"?"`, so it counts as empty. */
export function isBlank(query: string): boolean {
  return !/[\p{L}\p{N}]/u.test(query)
}

/**
 * The first enabled command (an option with `run` and no `disabledReason`) whose label or one of
 * whose `aliases` starts with `query`, folding case and accents, or `undefined` for none or a
 * query with no letter or digit. A disabled command is skipped, so Enter on the pinned row always
 * runs something.
 *
 * @param options The options listed, best first.
 * @param query What the reader typed.
 */
export function bestMatch<
  T extends { label: string; aliases?: readonly string[]; run?: unknown; disabledReason?: string },
>(options: readonly T[], query: string): T | undefined {
  if (isBlank(query)) return undefined
  const needle = fold(query.trim())
  return options.find((option) =>
    option.run !== undefined && option.disabledReason === undefined &&
    [option.label, ...option.aliases ?? []].some((name) => fold(name).startsWith(needle))
  )
}

/**
 * Whether a pick joins Recent: one made at the top level, or a text row picked at its own level
 * (it is the one entered level). A child of an entered level never does.
 *
 * @param levels The rows entered so far, outermost first.
 * @param option The row picked.
 */
export function isRecentPick<T>(levels: readonly T[], option: T): boolean {
  return levels.length === 0 || (levels.length === 1 && option === levels[0])
}

/**
 * What the count region says: the number of results through `results`, only when no status line
 * shows (`status` is empty) and the count was taken and is above zero; otherwise nothing.
 *
 * @param status The status line, empty when the list shows rows.
 * @param counted The rows counted after the typing pause, or `null` before it.
 * @param results The label that words a count, such as `labels.results`.
 */
export function paletteCount(
  status: string,
  counted: number | null,
  results: (count: number) => string,
): string {
  return status === "" && counted !== null && counted > 0 ? results(counted) : ""
}

/**
 * The recent ids kept under `key`, newest first; none where storage is blocked, refuses the read or
 * holds something else. Never throws.
 *
 * @param key The palette's `recent.storageKey`.
 * @param storage The palette's `recent.storage`, called inside the guard.
 */
export function readRecent(key: string, storage: () => KeyValueStore): string[] {
  try {
    return parseRecent(storage().getItem(key))
  } catch (_error) {
    return []
  }
}

/**
 * Keeps `ids` under `key`. A write the browser refuses (storage blocked, the quota full) is
 * dropped: the palette works the same, it only forgets. Never throws.
 *
 * @param key The palette's `recent.storageKey`.
 * @param ids The recent ids, newest first.
 * @param storage The palette's `recent.storage`, called inside the guard.
 */
export function writeRecent(
  key: string,
  ids: readonly string[],
  storage: () => KeyValueStore,
): void {
  try {
    storage().setItem(key, JSON.stringify(ids))
  } catch (_error) {
    // Recent picks are a convenience: losing them must not break a pick.
  }
}

/**
 * Adds `id` to the recent picks a `CommandPalette` keeps under `storageKey`, such as for a record
 * opened from a list outside the palette. On its next open the palette lists it under "Recent" once
 * an option with that id is in its answer. It goes first, an earlier copy of it is moved there, and
 * the last ten are kept. Pass the palette's own `recent` settings. Never throws, also where storage
 * is blocked or refuses the write.
 *
 * @param storageKey The palette's `recent.storageKey`.
 * @param storage The palette's `recent.storage`, such as `() => localStorage`.
 * @param id The option id to list under "Recent".
 */
export function addCommandPaletteRecent(
  storageKey: string,
  storage: () => KeyValueStore,
  id: string,
): void {
  writeRecent(storageKey, addRecent(readRecent(storageKey, storage), id), storage)
}

/**
 * Forgets the recent picks a `CommandPalette` keeps under `storageKey`, such as on sign-out, so the
 * next person on the device does not see them. Pass the palette's own `recent` settings. Never
 * throws, also where storage is blocked.
 *
 * @param storageKey The palette's `recent.storageKey`.
 * @param storage The palette's `recent.storage`, such as `() => localStorage`.
 */
export function clearCommandPaletteRecent(
  storageKey: string,
  storage: () => KeyValueStore,
): void {
  try {
    storage().removeItem(storageKey)
  } catch (_error) {
    // Nothing the browser lets us reach is stored, so there is nothing to forget.
  }
}
