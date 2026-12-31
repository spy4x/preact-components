import { join } from "@spy4x/preact-cn/join"
import {
  IconChevronLeft,
  IconChevronRight,
  type IconProps,
  IconSearch,
  IconXMark,
} from "@spy4x/preact-icons"
import type { ComponentChildren, ComponentType, JSX } from "preact"
import { useSignal } from "@preact/signals"
import { useCallback, useEffect, useId, useRef } from "preact/hooks"
import { type EntryMatch, matchEntry, type SearchMatchKind } from "@spy4x/platform/universal/text"
import { comboboxKeyAction, fold } from "./combobox.tsx"
import { comboboxKey } from "./combobox-internals.ts"
import { commandPaletteLeavesSubmenu } from "./command-palette-internals.ts"
import { HotkeyHint } from "./hotkey-hint.tsx"
import { PALETTE_PLACEHOLDER, PaletteTrigger, typedKey } from "./palette-trigger.tsx"
import { useLabels } from "./i18n.tsx"
import { Isolated } from "./bdi.tsx"
import { focusBefore, focusOnClose } from "./palette-focus.ts"
import { ariaKeyShortcuts, hotkeyActionBinding, useApplePlatform, useHotkeys } from "./hotkeys.ts"
import { isComposingInput, useComposedQuery } from "./composed-query.ts"
import { isImeKeyPress } from "./ime.ts"
import type { KbdLabels } from "./kbd-keys.tsx"
import { BADGE_BASE, BADGE_FILLED_GRAY } from "./plain-classes.ts"
import { acquireScrollLock, type ScrollLock } from "./scroll-lock.ts"
import { useBackdropPress } from "./backdrop-press.ts"
import type { KeyValueStore } from "@spy4x/platform/universal/key-value-store"
import {
  addRecent,
  bestMatch,
  isBlank,
  isRecentPick,
  paletteCount,
  readRecent,
  recentOptions,
  writeRecent,
} from "./palette-pins.ts"

export { addCommandPaletteRecent, clearCommandPaletteRecent } from "./palette-pins.ts"

/** One result the palette lists. Extend it with whatever `onSelect` needs, such as an `href`. */
export interface CommandPaletteOption {
  /** Unique among the options shown at once. */
  id: string
  /** The name a reader types and sees. */
  label: string
  /** A second line under the label, such as where the result lives. */
  detail?: string
  /** A short word at the row's end, such as the result's kind. */
  hint?: string
  /** The heading the option is listed under. Options without one are listed first, unheaded. */
  group?: string
  /**
   * Other names the default filter finds the option by, such as `["calendar", "календарь"]`.
   * Never shown.
   */
  aliases?: readonly string[]
  /**
   * An icon from `@spy4x/preact-icons` before the label, drawn at `size-4` and hidden from screen
   * readers. When one option of a group has an icon, every row of that group keeps its space, so
   * the labels line up.
   */
  icon?: ComponentType<IconProps>
  /**
   * The command's own shortcut, one combination written the way `useHotkeys` takes it, such as
   * `"mod+shift+l"`. The row shows it as keys from `sm` up where the pointer is fine, and announces
   * it in `aria-keyshortcuts`. The palette only shows it: binding it is the caller's.
   */
  kbd?: string
  /** A setting's current value in one short word, such as `"Dark"` or `"On"`, shown as a badge. */
  state?: string
  /**
   * Why the command cannot run now, such as `"Needs a connection"`. The row stays listed, dimmed,
   * with this in place of its `detail`. Enter, a click or Tab into a submenu or text prompt
   * says this instead of activating the row.
   */
  disabledReason?: string
  /**
   * What Enter or a click does, called in place of `onSelect`: after the palette closes, or with it
   * still open under `keepOpen`.
   */
  run?: (details: CommandPaletteSelectDetails) => void
  /**
   * Makes the row a quick-create entry, such as "New note": Tab or Enter on it puts the palette in
   * its text mode, with the label as a chip before the emptied field and this row alone listed.
   * Enter then picks it with what was typed as `text`; Enter with nothing typed says `textNeeded`,
   * and Backspace in the empty field leaves the mode.
   */
  takesText?: boolean
  /**
   * Sub-rows, such as System, Light and Dark under Theme. Tab or Enter on the row lists them,
   * filtered by the query as the top level is, with the path shown before the emptied field; they
   * may have children of their own. Backspace in the empty field goes back a level. A top-level
   * query does not search them.
   */
  children?: readonly this[]
  /**
   * Keeps the palette open after `run`, for a toggle such as a theme switch. Re-render with the
   * option's new `state` and its badge changes in place; the status region then says
   * `stateChanged(label, state)`. The list is filtered again on that render; the default filter
   * never reads `state`, so the order and the highlighted row stay put. A custom `filter` that
   * reads `state` can move them.
   */
  keepOpen?: boolean
}

/**
 * How a query matched an option, strongest first: one of `matchEntry`'s kinds from
 * `@spy4x/platform/universal/text` (`exact`, `prefix`, `words`, `alias`, `layout`, `translit`,
 * `typo`), or `detail` when only the option's `detail` holds the query.
 */
export type CommandPaletteMatchKind = SearchMatchKind | "detail"

/** English defaults for the words `showMatch` puts beside a result, one per {@link CommandPaletteMatchKind}. */
export const defaultCommandPaletteMatchLabels: Readonly<Record<CommandPaletteMatchKind, string>> = {
  exact: "Exact name",
  prefix: "Start of the name",
  words: "Words in any order",
  alias: "Another name",
  layout: "Other keyboard layout",
  translit: "Other alphabet",
  typo: "Typo fixed",
  detail: "In the details",
}

/** What a pick tells `onSelect` and `run` besides the option. */
export interface CommandPaletteSelectDetails {
  /**
   * The reader asked for the other way to open it, with Ctrl+Enter (⌘Enter on a Mac), a middle
   * click or a Ctrl/⌘+click: for a link, a new tab. The caller decides what it means.
   */
  alternative: boolean
  /** What the reader typed for a `takesText` option, trimmed and never empty; absent otherwise. */
  text?: string
}

/** The palette's own words. Each has an English default in {@link defaultCommandPaletteLabels}. */
export interface CommandPaletteLabels {
  /** The dialog's, the field's and the result list's accessible name. */
  search: string
  /** The field's placeholder, and the trigger's visible text and accessible name. */
  placeholder: string
  /** The dialog's close button's accessible name. */
  close: string
  /** What the list says when nothing matches. */
  empty: string
  /**
   * What the palette says while a `search` call runs, once the reader has waited 300 ms for it:
   * beside the field (on a phone, on its lower edge) while earlier results are listed, in the list
   * when it is empty.
   */
  loading: string
  /** What the list says when a `search` call failed. */
  error: string
  /** What the palette announces when a `keepOpen` command changed its option's `state`. */
  stateChanged: (label: string, state: string) => string
  /** The quiet hint at the field's end while it is empty and some option is a command. */
  commandsHint: string
  /** A `takesText` row's name once text is typed for it, such as `New note: "buy milk"`. */
  withText: (label: string, text: string) => string
  /** The accessible name of the button that leaves a submenu or a text mode. */
  back: string
  /** The heading over the recent picks the empty query lists, with `recent`. */
  recent: string
  /** The heading over the one command whose name or alias starts with the query. */
  bestMatch: string
  /**
   * What the palette announces once typing pauses, for one result or more. No result is said by
   * `empty`, and a cut list by `showingSome`.
   */
  results: (count: number) => string
  /**
   * The muted line under a list cut to 50 of more results, which is also what the palette
   * announces then in place of `results`. Optional, so a caller's own complete labels still type
   * check.
   */
  showingSome?: (shown: number, total: number) => string
  /** The word after ↑ ↓ in the key hints under the list. */
  keysMove: string
  /** The word after Enter in the key hints under the list. */
  keysOpen: string
  /** The word after Ctrl+Enter (⌘Enter on a Mac) in the key hints under the list. */
  keysAlternative: string
  /**
   * The muted line above the results when the first one matched only once the query was read in
   * the other keyboard layout or with a typo fixed, handed the query as it was read, such as
   * `Showing results for "госуслу"`. Optional, so a caller's own complete labels still type check.
   */
  showingResultsFor?: (query: string) => string
  /** How a screen reader describes a row with `children`, whose chevron says it opens a submenu. */
  hasChildren?: string
  /** What the palette says when Enter is pressed in a text mode with nothing typed. */
  textNeeded?: string
  /** The field's placeholder in a text mode. */
  textPlaceholder?: string
}

/** English defaults for every {@link CommandPaletteLabels} entry. */
export const defaultCommandPaletteLabels: Readonly<Required<CommandPaletteLabels>> = {
  search: "Search",
  placeholder: PALETTE_PLACEHOLDER,
  close: "Close the search",
  empty: "Nothing matches.",
  loading: "Searching…",
  error: "Couldn't search. Try again.",
  stateChanged: (label, state) => `${label}: ${state}`,
  commandsHint: "> for commands",
  withText: (label, text) => `${label}: “${text}”`,
  back: "Back",
  recent: "Recent",
  bestMatch: "Best match",
  results: (count) => count === 1 ? "1 result" : `${count} results`,
  showingSome: (shown, total) => `Showing ${shown} of ${total}. Type to narrow.`,
  keysMove: "move",
  keysOpen: "open",
  keysAlternative: "alternative",
  showingResultsFor: (query) => `Showing results for “${query}”`,
  hasChildren: "Has more options",
  textNeeded: "Type the text first.",
  textPlaceholder: "Type here…",
}

/** The most results the built-in filters list unless told otherwise. */
const LIST_LIMIT = 50

/**
 * The hotkeys a palette opens on when the caller names none: `/`, and ⌘K on Apple platforms or
 * Ctrl+K elsewhere. `mod+k` rather than both chords, so a Mac keeps Ctrl+K, which deletes to the
 * end of the line in a text field.
 */
const DEFAULT_HOTKEYS: readonly string[] = ["/", "mod+k"]

/**
 * How long, in milliseconds after a keystroke, the remote mode waits for its answer before it says
 * it is searching. A quicker answer changes the list without a flash of the loading label in between.
 */
const SLOW_SEARCH_MS = 300

/** How long, in milliseconds, typing has to pause before the palette announces the result count. */
const COUNT_PAUSE_MS = 250

/**
 * "Searching…" or the error label: beside the field, and on a phone on the field's lower edge,
 * clear of the close button, where it takes no width from the field. Typed text sits in the
 * field's middle, above the label, and the label's background covers the list's top padding.
 */
const SIDE_LABEL =
  "shrink-0 text-xs max-sm:absolute max-sm:end-16 max-sm:bottom-0 max-sm:translate-y-1/2 max-sm:bg-surface max-sm:px-1 max-sm:py-px"

const FIELD_BUTTON =
  "flex size-11 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-foreground sm:size-9"

/** The keys that move the highlight, which do nothing while an Enter waits for an answer. */
const MOVEMENT_KEY = /^(Arrow(Up|Down)|Home|End|Page(Up|Down))$/

/** Where a {@link CommandPalette} keeps its recent picks: its `recent` prop. */
export interface CommandPaletteRecent {
  /** The key the picks are kept under. Give each palette its own. */
  storageKey: string
  /**
   * Where they are kept: pass `() => localStorage`, since reading `localStorage` itself throws
   * where a browser blocks site data. Called when the palette opens and on a pick, never during a
   * render, and always inside a guard: storage that throws, or holds something else, only means
   * nothing is remembered. On sign-out call {@link clearCommandPaletteRecent} with the same two;
   * {@link addCommandPaletteRecent} adds a pick made outside the palette.
   */
  storage: () => KeyValueStore
}

/**
 * What a {@link CommandPalette}'s `trigger` function gets to draw a trigger of its own, such as an
 * app shell's search button.
 */
export interface CommandPaletteTrigger {
  /**
   * Opens the palette. With `query`, the field holds that text with the caret after it, as if the
   * reader had typed it; without, it holds `defaultQuery`, the same way. Does nothing while it is
   * open.
   */
  open: (query?: string) => void
  /**
   * The ref for the trigger's element, so focus goes back to it when the palette closes and the
   * element that had focus as it opened cannot take it back, or none had it, as after a hotkey
   * pressed on the page. Without it, focus then leaves the field.
   */
  ref: (element: HTMLElement | null) => void
  /**
   * The hotkeys for the trigger's `aria-keyshortcuts`, such as `"/ Control+K"`, or `undefined`
   * when `hotkeys` is `[]`.
   */
  shortcuts: string | undefined
  /** The first of `hotkeys`, for a hint such as `<Kbd keys={hotkey} />`, or `undefined`. */
  hotkey: string | undefined
}

/** Props every {@link CommandPalette} takes, whichever data mode it uses. */
export interface CommandPaletteBaseProps<T extends CommandPaletteOption> {
  /**
   * Called with the option the reader picked, right after the palette's dialog is told to close:
   * focus moved outside the palette by `onSelect` stays there, including on the trigger.
   * An option with `run` runs that instead, and a disabled one
   * (`disabledReason`) neither. `details` says whether the pick was the alternative one and carries
   * a `takesText` option's text.
   */
  onSelect: (option: T, details: CommandPaletteSelectDetails) => void
  /** Called with `true` when the palette opens and with `false` when it closes. */
  onOpenChange?: (open: boolean) => void
  /**
   * Reports the trimmed, nonempty top-level query once per opening, on the first pick or dismissal.
   * Counts listed results for this query, zero while waiting for its first answer. A pick includes
   * the top-level option and its one-based position. Submenu and text-mode input stays private.
   * `correction` describes the correction shown above the results.
   */
  onSearched?: (search: {
    query: string
    results: number
    selected?: T
    chosenPosition?: number
    correction?: "layout" | "typo"
  }) => void
  /**
   * The combinations that open the palette, written the way `useHotkeys` takes them. Defaults to
   * `["/", "mod+k"]`: `/`, and ⌘K on Apple platforms or Ctrl+K elsewhere. `[]` turns them off.
   * Each one opens the palette itself, with a custom trigger, with none, and while the trigger is
   * hidden; inside a dialog it opens only when that dialog holds the trigger, and while a modal
   * dialog is open it waits. The trigger announces them all in `aria-keyshortcuts` and shows the
   * first one, as a button's `hotkey` hint, where the screen is wide and the pointer fine. While
   * the reader types in a text field, a combination with Control, Command or `mod` still opens it;
   * a plain key or an Alt combination does not, since both type text, and the field keeps its
   * editing chords (`mod` with A, C, V, X, Z or Y). See `firesInFields`.
   */
  hotkeys?: readonly string[]
  /** The words the trigger's hotkey hint and each option's `kbd` show for a key; see `KBD_LABELS`. */
  kbdLabels?: Partial<KbdLabels>
  /** Overrides for the palette's words; see {@link defaultCommandPaletteLabels}. */
  labels?: Partial<CommandPaletteLabels>
  /**
   * The dialog's `data-e2e`. The trigger gets the same name with `-open` and the close button
   * with `-close`.
   */
  dataE2E?: string
  /**
   * Extra classes for the trigger, appended after its own and not merged into them, so
   * `tailwind-merge` stays out of the bundle. To replace one of the trigger's own utilities, such
   * as its width, mark the replacement important with a trailing `!`: `w-80!`.
   */
  class?: string
  /**
   * The trigger's shape. `"button"`, the default, is an icon button on a phone and a field-shaped
   * button with the placeholder and the hotkey hint from `sm`. `"field"` is the field-shaped button
   * at every width, as wide as its container. `"icon"` is the icon button at every width, for a
   * tight spot, with a tooltip below it that shows its placeholder and its first hotkey. A
   * printable key typed on a focused `"field"` trigger opens the palette with that key as the
   * query, as a real field would take it; a key that is one of `hotkeys` opens it as the hotkey
   * does.
   *
   * A function draws a trigger of its own instead, from what {@link CommandPaletteTrigger} hands
   * it; returning `null` draws none, leaving the hotkeys. Give its element `aria-haspopup="dialog"`
   * and `aria-keyshortcuts={shortcuts}`.
   */
  trigger?: "button" | "field" | "icon" | ((api: CommandPaletteTrigger) => ComponentChildren)
  /**
   * Until the page hydrates, the trigger is a link to this address, drawn the same, so a reader
   * without JavaScript reaches a search page instead of a button that does nothing. A function
   * `trigger` draws its own element and ignores it.
   */
  triggerHref?: string
  /**
   * The query the field holds each time the palette opens, with the caret after it, so the reader
   * refines it and a `">"` default stays in command mode. Defaults to the empty query.
   */
  defaultQuery?: string
  /**
   * Shows beside each result how the query matched it ({@link CommandPaletteMatchKind}), in the
   * words of `matchLabels`. Every result carries the kind in `data-match` either way.
   */
  showMatch?: boolean
  /** Overrides for the words `showMatch` shows; see {@link defaultCommandPaletteMatchLabels}. */
  matchLabels?: Partial<Record<CommandPaletteMatchKind, string>>
  /**
   * Remembers the last 10 top-level picks and lists up to 5 of them under "Recent" on the empty
   * query, newest first, skipping any no option has now. Omit it to remember nothing.
   */
  recent?: CommandPaletteRecent
}

/** The local data mode: the palette filters `options` itself. */
export interface CommandPaletteLocalProps<T extends CommandPaletteOption>
  extends CommandPaletteBaseProps<T> {
  /**
   * Every option, filtered as the reader types. A query that starts with ">" lists only the
   * commands (options with `run`), filtered by the rest of the query.
   */
  options: readonly T[]
  /**
   * The options a query shows, in order. Defaults to {@link matchOptions}, which forgives typos,
   * word order, the other keyboard layout and the other alphabet. {@link rankOptions} is the plain
   * substring ranking the palette used before.
   *
   * Given neither, or either of those two itself, the palette lists the first 50 matches and says
   * under the list how many there are. Another function, a wrapper around them included, lists
   * what it returns with no such line.
   */
  filter?: (options: readonly T[], query: string) => readonly T[]
  search?: never
  debounce?: never
  searchKey?: never
}

/** The remote data mode: the palette asks `search` for the options of each query. */
export interface CommandPaletteRemoteProps<T extends CommandPaletteOption>
  extends CommandPaletteBaseProps<T> {
  /**
   * The options for a query. Called with the empty query when the palette opens, then once per
   * pause in typing. `signal` aborts when a newer query or a close makes the answer stale; a stale
   * answer is ignored even when the function does not listen to `signal`. A rejection shows the
   * error label. While the next answer loads, the previous results stay listed as they are; past
   * 300 ms the loading label shows beside the field (on a phone, on its lower edge) and is
   * announced. Enter pressed while it loads, before any answer for the query is listed, waits for
   * one and picks its first row; until then the arrow keys, Home, End, PageUp and PageDown do
   * nothing.
   *
   * `show` lists an early answer for the same query at once, such as the commands that match
   * before a server's results arrive; it can be called more than once, and the promise's answer
   * replaces it. Once an early answer is listed, Enter picks the highlighted row without waiting,
   * and a later answer for the same query keeps the highlighted option, found by its `id`, rather
   * than moving the highlight to the first row. A call after the promise settled, or from a stale
   * call, is ignored. A rejection after an early answer keeps its rows and shows the error label
   * beside the field (on a phone, on its lower edge). The palette does not read a ">" itself in
   * this mode: listing only the
   * commands for a query that starts with ">" is `search`'s job. The "> for commands" hint shows on
   * the empty query while the listed answer holds a command (an option with `run`) and nothing
   * shows beside the field.
   */
  search: (
    query: string,
    signal: AbortSignal,
    show: (options: readonly T[]) => void,
  ) => Promise<readonly T[]>
  /** Milliseconds of quiet typing before `search` is called. Defaults to `200`. */
  debounce?: number
  /**
   * What the answers depend on beyond the query, such as a version of the data `search` reads.
   * When it changes while the palette is open, the palette calls `search` again at once for the
   * current top-level query, with no debounce. When the listed rows answer that query, it keeps the
   * highlighted option, found by its `id`. A change while the palette is closed does nothing, since
   * opening searches anyway.
   */
  searchKey?: string | number
  options?: never
  filter?: never
}

/** Props of {@link CommandPalette}: exactly one of `options` and `search`. */
export type CommandPaletteProps<T extends CommandPaletteOption> =
  | CommandPaletteLocalProps<T>
  | CommandPaletteRemoteProps<T>

/** One heading and the options under it, in the order the palette lists them. */
export interface CommandPaletteGroup<T extends CommandPaletteOption> {
  /** The heading, or `undefined` for the options that name no group. */
  label: string | undefined
  options: T[]
}

/**
 * The plain substring ranking, kept for callers that want it over {@link matchOptions}: the
 * options that match `query`, best first, at most `limit` of them: names equal to the query,
 * then names that start with it, then names that contain it, then options whose `detail` contains
 * it. The input order breaks ties. Matching folds case and accents the way `Combobox` does, and a
 * query with no letter or digit counts as empty and matches every option. It reads only `label`
 * and `detail`, so any list with those fields can be ranked.
 *
 * @param options The options to search.
 * @param query What the reader typed.
 * @param limit The most results to return.
 */
export function rankOptions<T extends Pick<CommandPaletteOption, "label" | "detail">>(
  options: readonly T[],
  query: string,
  limit: number = LIST_LIMIT,
): T[] {
  if (isBlank(query)) return options.slice(0, limit)
  const needle = fold(query.trim())
  const rank = (option: T): number => {
    const label = fold(option.label)
    if (label === needle) return 0
    if (label.startsWith(needle)) return 1
    if (label.includes(needle)) return 2
    if (option.detail !== undefined && fold(option.detail).includes(needle)) return 3
    return -1
  }
  return options
    .map((option, index) => ({ option, index, rank: rank(option) }))
    .filter((scored) => scored.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, limit)
    .map((scored) => scored.option)
}

/** What {@link matchOptions} and {@link matchOption} read of an option. */
export type MatchableOption = Pick<CommandPaletteOption, "label" | "detail" | "aliases">

/** Whether the option's `detail` holds the query, folding case and accents. */
function detailHolds(needle: string, option: MatchableOption): boolean {
  return option.detail !== undefined && fold(option.detail).includes(needle)
}

/**
 * How `query` matched one option, or `undefined` when it did not or the query has no letter or
 * digit: what `matchEntry` from `@spy4x/platform/universal/text` says of its `label` and
 * `aliases`, else `"detail"` when its `detail` holds the query.
 *
 * @param query What the reader typed.
 * @param option The option to test.
 */
export function matchOption(
  query: string,
  option: MatchableOption,
): CommandPaletteMatchKind | undefined {
  return optionMatch(query, option)?.how
}

/** {@link matchOption}'s whole answer: `matchEntry`'s, with its `labelParts` and `corrected`. */
type OptionMatch = Omit<EntryMatch, "how" | "score"> & { how: CommandPaletteMatchKind }

/** How `query` matched one option, as {@link matchOption} says, with the label runs it covered. */
function optionMatch(query: string, option: MatchableOption): OptionMatch | undefined {
  if (isBlank(query)) return undefined
  const needle = fold(query.trim())
  return matchEntry(query, option) ?? (detailHolds(needle, option) ? { how: "detail" } : undefined)
}

/**
 * The house "search match" style: the matched characters keep the row's colour and gain weight and
 * an underline, so they meet text contrast on every row fill in both palettes.
 */
const MATCH_MARK =
  "bg-transparent text-inherit font-semibold underline decoration-2 underline-offset-2"

/**
 * The options that match `query`, best first, at most `limit` of them: the palette's default
 * filter. Labels and aliases are matched by `matchEntry` from `@spy4x/platform/universal/text`,
 * which ignores case, accents and word order, lets each query word start a word of the name, fixes
 * one typo in a word of four letters or more, and reads a query typed in the other keyboard layout
 * (ЙЦУКЕН and QWERTY) or the other alphabet (Cyrillic and Latin): `"combobx"` finds `"Combobox"`
 * and `"ещфые"` finds `"Toast"`. Options whose `detail` alone holds the query come last. The input
 * order breaks ties, and a query with no letter or digit counts as empty and matches every
 * option.
 *
 * @param options The options to search.
 * @param query What the reader typed.
 * @param limit The most results to return.
 */
export function matchOptions<T extends MatchableOption>(
  options: readonly T[],
  query: string,
  limit: number = LIST_LIMIT,
): T[] {
  if (isBlank(query)) return options.slice(0, limit)
  const needle = fold(query.trim())
  const scored: { option: T; index: number; score: number }[] = []
  options.forEach((option, index) => {
    const match = matchEntry(query, option)
    if (match) scored.push({ option, index, score: match.score })
    else if (detailHolds(needle, option)) scored.push({ option, index, score: -1 })
  })
  return scored
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((match) => match.option)
}

/**
 * The options under their headings: the unheaded ones first, then each group in the order it first
 * appears, each keeping its options' order.
 *
 * @param options The options to group.
 */
export function groupOptions<T extends CommandPaletteOption>(
  options: readonly T[],
): CommandPaletteGroup<T>[] {
  const groups = new Map<string | undefined, T[]>([[undefined, []]])
  for (const option of options) {
    const list = groups.get(option.group)
    if (list) list.push(option)
    else groups.set(option.group, [option])
  }
  return [...groups].filter(([, list]) => list.length > 0).map(([label, list]) => ({
    label,
    options: list,
  }))
}

/** One submenu or text mode the reader entered, and the query the level above had then. */
interface Level<T> {
  option: T
  query: string
  rows: readonly T[]
}

/** Where a `search` call stands. */
enum Status {
  IDLE = 1,
  /** Loading for less than {@link SLOW_SEARCH_MS}: the previous results show as they were. */
  LOADING = 2,
  ERROR = 3,
  /** Loading for {@link SLOW_SEARCH_MS} or longer: the loading label shows. */
  SLOW = 4,
}

/** The remote mode's last answer and where the current call stands. */
interface Remote<T> {
  status: Status
  options: readonly T[]
  /**
   * The options already answer the current call's query: an early answer it gave through `show`,
   * or the previous answer a new `searchKey` asks again for.
   */
  early?: boolean
}

/**
 * A search trigger and the dialog it opens: one field and a list of results that the arrow keys
 * move through, as `Combobox` does. Home and End jump to either end, Enter picks the highlighted
 * result, and Escape, the close button or a click on the backdrop closes it, with focus back on the
 * element that had it before the palette opened: the trigger after a click, the field or button it
 * was opened from otherwise. When that element cannot take focus or none had it, focus goes to
 * the trigger if it can take focus. `trigger` can be a function that draws a trigger of its own, or
 * none, and opens the palette with text already typed. `/` and ⌘K (Ctrl+K off Apple
 * platforms) open it unless `hotkeys` says otherwise, whatever trigger is drawn. The page behind
 * does not scroll while it is open.
 *
 * Give `options` to have it filter a list itself, or `search` to ask a server, which it calls after
 * a pause in typing, cancelling a stale call. The default filter forgives typos, word order, the
 * other keyboard layout and the other alphabet ({@link matchOptions}), and each result carries how
 * it matched in `data-match`, shown in words with `showMatch`. The label's matched characters are
 * marked, and a muted line above the list says how the query was read when the first result matched
 * only through the other layout or a fixed typo; both come from `matchEntry` on the listed options,
 * so a custom `filter` or `search` gets them too. Results with a `group` are listed
 * under headings. On a phone the trigger is an icon button unless `trigger` is `"field"`, and the
 * dialog fills the screen. `defaultQuery` opens it with a query already typed.
 *
 * An option can be a command: an `icon`, a `state` badge, its `kbd` shortcut, a `run` that Enter or
 * a click calls in place of `onSelect`, and `keepOpen` for a toggle whose badge changes in place
 * and is announced. An option with a `disabledReason` stays listed, dimmed, and runs nothing.
 *
 * Ctrl+Enter (⌘Enter on a Mac), a middle click and a Ctrl/⌘+click pick a row the alternative way,
 * such as in a new tab. PageUp and PageDown jump between groups. Tab or Enter enters a row with
 * `children` or one that `takesText`, and Backspace in the empty field goes back. A query that
 * starts with ">" lists only commands. A pick that moves focus, such as a command opening a dialog,
 * keeps it there once the palette closes.
 *
 * The first enabled command whose name or alias starts with the query is pinned on top under "Best
 * match"; a disabled one is never pinned. With `recent` the empty query lists the last picks under
 * "Recent". Once typing pauses for 250 ms, a polite live region says how many results there are.
 * A list its own filter cut says so under it, with how many matched.
 * From `sm`, for a fine pointer, a line under a non-empty list shows the keys.
 *
 * @param props See {@link CommandPaletteProps}.
 */
export function CommandPalette<T extends CommandPaletteOption>(
  props: CommandPaletteProps<T>,
): JSX.Element {
  const {
    hotkeys = DEFAULT_HOTKEYS,
    kbdLabels,
    dataE2E,
    class: className,
    trigger: triggerShape = "button",
    showMatch = false,
  } = props
  const labels = useLabels<Required<CommandPaletteLabels>>(
    "CommandPalette",
    defaultCommandPaletteLabels,
    props.labels,
    {
      stateChanged: ["label", "state"],
      withText: ["label", "text"],
      results: ["count"],
      showingResultsFor: ["query"],
      showingSome: ["shown", "total"],
    },
  )
  const matchLabels = useLabels(
    "CommandPalette.match",
    defaultCommandPaletteMatchLabels,
    props.matchLabels,
  )
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  // A custom trigger's element, from the ref its function was handed.
  const custom = useRef<HTMLElement | null>(null)
  const attachCustom = useCallback((element: HTMLElement | null) => {
    custom.current = element
  }, [])
  /** The trigger focus goes back to: the custom one's element, or the palette's own button. */
  const triggerElement = () => typeof triggerShape === "function" ? custom.current : trigger.current
  // What had focus when the palette opened.
  const before = useRef<HTMLElement | null>(null)
  const id = useId()
  const query = useSignal(props.defaultQuery ?? "")
  const activeIndex = useSignal(0)
  const remote = useSignal<Remote<T>>({ status: Status.IDLE, options: [] })
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const slowTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // Enter was pressed while a search ran: pick the answer's first result when it lands.
  const pickWhenAnswered = useRef<CommandPaletteSelectDetails | null>(null)
  const call = useRef<AbortController | null>(null)
  const lock = useRef<ScrollLock | null>(null)
  const latest = useRef(props)
  latest.current = props
  // What the status region says after Enter on a disabled row, or after a kept-open command changed
  // its state. The next keystroke or opening clears it.
  const notice = useSignal("")
  // True while a repeated empty Enter in a text mode holds the notice empty, keeping its line drawn.
  const repeating = useSignal(false)
  // The kept-open command that ran last and the state it had then, until a render shows a new one.
  const ranKeptOpen = useRef<{ id: string; state: string | undefined } | null>(null)
  // The recent picks, newest first, as storage had them when the palette last opened.
  const recent = useSignal<readonly string[]>([])
  // The rows listed, and the cut line, that the live region says once typing has paused; `null`
  // while it has not.
  const counted = useSignal<[shown: number, cut: string] | null>(null)
  // A click on the backdrop lands on the dialog element itself; the press has to begin there too.
  const backdrop = useBackdropPress((event) => event.target === dialog.current)

  // The submenus and text mode entered, outermost first; empty at the top level.
  const path = useSignal<Level<T>[]>([])
  // Each level as this render's options have it, found by id, so a re-rendered submenu shows its
  // rows' new `state`; one that is gone stays as it was entered.
  const levels: T[] = []
  for (const entry of path.value) {
    const above = levels.length === 0
      ? props.search === undefined ? props.options : remote.value.options
      : levels[levels.length - 1].children ?? []
    levels.push(above.find((option) => option.id === entry.option.id) ?? entry.option)
  }
  const level = levels.at(-1)
  const textMode = level?.takesText === true
  const remoteMode = props.search !== undefined
  const pending = remoteMode &&
    (remote.value.status === Status.LOADING || remote.value.status === Status.SLOW)
  const busy = pending && level === undefined
  // While an input method composes, the results stay those of the text from before it began.
  const composedQuery = useComposedQuery(input, query.value, (text) => onTyped(text))

  /** What the filter matches for `text` at `at`: nothing in a text mode, the rest after a ">". */
  const needleFor = (at: T | undefined, text: string) =>
    at?.takesText ? "" : !at && !remoteMode && text.startsWith(">") ? text.slice(1).trim() : text
  /**
   * The options listed at `at` (the top level when `undefined`) for `text`, ungrouped; and,
   * when a built-in filter listed them, how many matched, which may be more.
   */
  const listFor = (at: T | undefined, text: string): [readonly T[], number?] => {
    const current = latest.current
    if (at?.takesText) return [[at]]
    if (!at && remoteMode) return [remote.value.options]
    // With no `search` there are `options`.
    const options = at
      ? at.children ?? []
      : text.startsWith(">")
      ? current.options!.filter((option) => option.run)
      : current.options!
    const needle = needleFor(at, text)
    const filter = current.filter || matchOptions
    // A caller's own filter is listed as it comes.
    if (filter !== matchOptions && filter !== rankOptions) return [filter(options, needle)]
    // Asked for every match at once, so the ones past the cut are counted.
    const all = (filter as typeof matchOptions<T>)(options, needle, Infinity)
    return [all.slice(0, LIST_LIMIT), all.length]
  }
  /**
   * The groups listed at `at` for `text`. At the top level one group is pinned above the rest: the
   * Best match for a query, or the Recent picks on a query with no letter or digit outside command
   * mode. Its rows leave their own group, so no option is listed twice.
   */
  const groupsFor = (
    at: T | undefined,
    text: string,
    listed = listFor(at, text)[0],
  ): CommandPaletteGroup<T>[] => {
    if (at) return groupOptions(listed)
    const best = bestMatch(listed, needleFor(at, text))
    const pinned: CommandPaletteGroup<T> | undefined = best
      ? { label: labels.bestMatch, options: [best] }
      : isBlank(text) && !text.startsWith(">") && latest.current.recent
      ? { label: labels.recent, options: recentOptions(recent.value, listed) }
      : undefined
    if (!pinned?.options.length) return groupOptions(listed)
    return [pinned, ...groupOptions(listed.filter((option) => !pinned.options.includes(option)))]
  }
  const listCache = useRef<
    [unknown[], number, CommandPaletteGroup<T>[], T[], OptionMatch | undefined] | null
  >(null)
  const deps = [
    level,
    composedQuery,
    level ? level.children : remoteMode ? remote.value.options : props.options,
    remoteMode,
    props.filter,
    recent.value,
    !!props.recent,
    labels.bestMatch,
    labels.recent,
  ]
  const needle = needleFor(level, composedQuery)
  let hit = listCache.current
  if (!hit || deps.some((v, i) => v !== hit![0][i])) {
    const [l, t = 0] = listFor(level, composedQuery)
    const g = groupsFor(level, composedQuery, l)
    const f = g.flatMap((group) => group.options)
    // Matched once here, as a custom `filter` or a `search` answer lists it too: the correction
    // line follows the first listed result, whoever chose it.
    hit = [deps, t, g, f, f[0] && optionMatch(needle, f[0])]
    listCache.current = hit
  }
  const [, total, groups, flat, firstMatch] = hit
  const corrected = firstMatch?.corrected
  const reported = useRef(false)

  /** The top-level rows the latest answer lists in display order. */
  const rootRows = (text: string) => groupsFor(undefined, text).flatMap((group) => group.options)

  /** A waiting Enter can pick from a fresh answer before the next render lists it. */
  const report = (picked?: T, listed = flat) => {
    const send = latest.current.onSearched
    if (!send || reported.current) return
    const root = path.value[0]
    const text = (root?.query ?? query.value).trim()
    if (!text) return
    reported.current = true
    // Picks keep the rows seen on entry. A dismissal follows the answer, even inside a submenu.
    let rows = root?.rows ?? listed
    if (!picked && pending && !remote.value.early) rows = []
    else if (!picked && root && remoteMode) rows = rootRows(root.query)
    const selected = picked && (root?.option ?? picked)
    const first = rows === flat
      ? firstMatch
      : rows[0] && optionMatch(needleFor(undefined, text), rows[0])
    send({
      query: text,
      results: rows.length,
      ...(selected && { selected, chosenPosition: rows.indexOf(selected) + 1 }),
      ...(first?.corrected && (first.how === "layout" || first.how === "typo") &&
        { correction: first.how }),
    })
  }

  /**
   * Drops a waiting or running `search` call, and an Enter waiting for it; its answer, if it still
   * comes, is ignored.
   */
  const cancel = () => {
    clearTimeout(timer.current)
    timer.current = undefined
    clearTimeout(slowTimer.current)
    slowTimer.current = undefined
    pickWhenAnswered.current = null
    // Forgotten before the abort, so a `show` that the abort itself sets off is already stale.
    const stale = call.current
    call.current = null
    stale?.abort()
  }

  /**
   * Asks `search` for `text` after `delay` milliseconds, replacing any earlier call. `current` says
   * the listed rows already answer `text`, so they count as an early answer.
   */
  const ask = (text: string, delay: number, current = false) => {
    cancel()
    const search = latest.current.search
    if (search === undefined) return
    // The previous query's answer stays listed, so the list does not blink on every keystroke. Enter
    // waits for the new answer instead of picking from it (see `onKeyDown`).
    remote.value = { status: Status.LOADING, options: remote.value.options, early: current }
    slowTimer.current = setTimeout(() => {
      slowTimer.current = undefined
      if (remote.value.status === Status.LOADING) {
        remote.value = { ...remote.value, status: Status.SLOW }
      }
    }, SLOW_SEARCH_MS)
    timer.current = setTimeout(() => {
      timer.current = undefined
      const controller = new AbortController()
      call.current = controller
      /**
       * Lists `next`. A second answer for this query keeps the highlighted option by its id, and
       * the first starts on the first row; a submenu entered meanwhile keeps its own highlight.
       */
      const list = (next: Remote<T>) => {
        // A native dismissal can close the dialog a frame before its close event.
        if (!dialog.current?.open) return
        const before = rootRows(text)
        const kept = remote.value.early
          ? before[Math.min(activeIndex.value, before.length - 1)]
          : undefined
        remote.value = next
        const listed = rootRows(text)
        if (path.value.length === 0) {
          activeIndex.value = kept === undefined
            ? 0
            : Math.max(0, listed.findIndex((option) => option.id === kept.id))
        }
        // An Enter that waited picks the first row the reader sees, the Best match one included.
        // An early answer with no rows leaves it waiting for the next.
        const first = listed[0]
        const waiting = pickWhenAnswered.current
        if (waiting && first !== undefined) {
          pickWhenAnswered.current = null
          choose(first, waiting.alternative, listed)
        }
      }
      const settle = (next: Remote<T>) => {
        if (call.current !== controller) return
        call.current = null
        clearTimeout(slowTimer.current)
        slowTimer.current = undefined
        list(next)
        pickWhenAnswered.current = null
      }
      const show = (options: readonly T[]) => {
        if (call.current !== controller) return
        list({ status: remote.value.status, options, early: true })
      }
      let answer: Promise<readonly T[]>
      try {
        answer = Promise.resolve(search(text, controller.signal, show))
      } catch (error) {
        answer = Promise.reject(error)
      }
      answer.then(
        (options) => settle({ status: Status.IDLE, options }),
        () =>
          settle({ status: Status.ERROR, options: remote.value.early ? remote.value.options : [] }),
      )
    }, delay)
  }

  /**
   * Cleans up after one opening, once: the lock is held from `open()` until here. A dialog's
   * `close` event comes a frame after the dialog closes, so `open()` calls this first, or a
   * reopening within that frame would be cleaned up in place of the opening that closed.
   */
  const settleClose = () => {
    // Open: a `close` event arriving late, for an earlier opening that `open()` cleaned up.
    if (!lock.current || dialog.current?.open) return
    cancel()
    lock.current.release()
    lock.current = null
    focusOnClose(triggerElement(), before.current, input.current, () => {
      const now = document.activeElement
      return now !== null && now !== document.body && !dialog.current?.contains(now)
    })
    report()
    latest.current.onOpenChange?.(false)
  }

  useEffect(() => {
    return () => {
      cancel()
      // Released, not forgotten: a `close` event still on its way has its opening to clean up.
      lock.current?.release()
    }
  }, [])

  // A new `searchKey` asks the open palette's top-level query again at once. Rows still listed from
  // an earlier query are not its answer, so Enter keeps waiting over them, and an Enter already
  // waiting picks the new answer's first row.
  useEffect(() => {
    if (!dialog.current?.open) return
    const waiting = pickWhenAnswered.current
    const { status, early } = remote.value
    ask(path.value[0]?.query ?? query.value, 0, status === Status.IDLE || early === true)
    pickWhenAnswered.current = waiting
  }, [props.searchKey])

  /** Opens the palette with `typed`, or else `defaultQuery`, in the field and the caret after it. */
  const open = (typed?: string) => {
    // First: its `onOpenChange(false)` may open the palette itself.
    settleClose()
    if (dialog.current?.open) return
    const text = typed ?? latest.current.defaultQuery ?? ""
    reported.current = false
    query.value = text
    activeIndex.value = 0
    notice.value = ""
    path.value = []
    ranKeptOpen.current = null
    const kept = latest.current.recent
    recent.value = kept === undefined ? [] : readRecent(kept.storageKey, kept.storage)
    if (latest.current.search !== undefined) {
      remote.value = { status: Status.IDLE, options: [] }
      ask(text, 0)
    }
    // The page behind stays put, as it does behind `Modal`, padded by the scrollbar it loses. The
    // lock is the one `Modal` holds too, counted: a page something else has already locked, such as
    // an open `Modal` behind the palette or an app dialog that adds a class, keeps that lock, and a
    // `Modal` the palette's `onSelect` opens keeps the page locked after the palette lets go.
    lock.current = acquireScrollLock()
    before.current = focusBefore(document.activeElement as HTMLElement | null, document.body)
    dialog.current?.showModal()
    latest.current.onOpenChange?.(true)
    const box = input.current
    if (!box) return
    // The signal renders the text on the next frame; the field needs it now, to place the caret.
    box.value = text
    box.focus()
    box.setSelectionRange(text.length, text.length)
  }

  /** A printable key on a focused field-shaped trigger opens the palette with that key typed. */
  const onTriggerKeyDown = (event: JSX.TargetedKeyboardEvent<HTMLButtonElement>) => {
    const typed = triggerShape === "field" ? typedKey(event, hotkeys) : undefined
    if (typed === undefined) return
    event.preventDefault()
    open(typed)
  }
  const close = () => {
    cancel()
    dialog.current?.close()
  }

  const opensLevel = (option: T) =>
    option !== level && (option.children !== undefined || option.takesText)

  /** Opens `option`'s submenu or text mode, with the field emptied. */
  const enter = (option: T, rows: readonly T[]) => {
    path.value = [...path.value, { option, query: query.value, rows }]
    query.value = ""
    activeIndex.value = 0
    notice.value = ""
  }

  /** Goes back a level, with the query typed there and the row that was entered highlighted. */
  const back = () => {
    const left = path.value.at(-1)
    if (!left) return
    path.value = path.value.slice(0, -1)
    query.value = left.query
    notice.value = ""
    const rows = groupsFor(levels.at(-2), left.query).flatMap((group) => group.options)
    activeIndex.value = Math.max(0, rows.findIndex((option) => option.id === left.option.id))
    input.current?.focus()
  }

  /**
   * Picks `option`: a disabled one only says why, one with `children` or `takesText` is entered, a
   * text mode's row with nothing typed shows and says to type the text (again on each Enter), a
   * kept-open command runs with the palette still open, and any other closes the palette, then runs
   * its `run` or hands it to `onSelect`.
   */
  const choose = (option: T | undefined, alternative = false, rows = flat) => {
    if (!option) return
    if (option.disabledReason !== undefined) {
      notice.value = option.disabledReason
      return
    }
    if (opensLevel(option)) {
      return enter(option, rows)
    }
    const text = query.value.trim()
    if (option.takesText && text === "") {
      // A second Enter empties the line for a moment first, so the live region changes and is read
      // again. It stays empty for 100 ms and then two frames, so a busy page that drew no frame in
      // those 100 ms still lays out, and tells a screen reader, the empty line. The line stays
      // drawn meanwhile, so the row below it does not jump.
      const again = notice.value === labels.textNeeded
      notice.value = again ? "" : labels.textNeeded
      if (again) {
        repeating.value = true
        const restore = () => {
          repeating.value = false
          const still = dialog.current?.open && path.value.at(-1)?.option === option
          if (still && query.value.trim() === "") notice.value = labels.textNeeded
        }
        setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(restore)), 100)
      }
      return
    }
    const details: CommandPaletteSelectDetails = option.takesText
      ? { alternative, text }
      : { alternative }
    // A top-level pick, a text row's included, joins the recent ones. The list on screen keeps its
    // order until the next opening, so a kept-open command stays where it is.
    const kept = latest.current.recent
    if (kept !== undefined && isRecentPick(levels, option)) {
      const { storageKey, storage } = kept
      writeRecent(storageKey, addRecent(readRecent(storageKey, storage), option.id), storage)
    }
    report(option, rows)
    if (option.run !== undefined && option.keepOpen) {
      notice.value = ""
      ranKeptOpen.current = { id: option.id, state: option.state }
      option.run(details)
      return
    }
    close()
    if (option.run !== undefined) option.run(details)
    // The latest `onSelect`: a pick that waited for a search runs after later renders.
    else latest.current.onSelect(option, details)
  }

  useHotkeys(
    // Opens the palette whatever trigger is drawn: a Control, Command or `mod` chord opens it from
    // a text field too, unless it is one of the field's editing chords.
    hotkeys.map((keys) => hotkeyActionBinding(keys, () => open(), triggerElement)),
    { enabled: hotkeys.length > 0 },
  )
  const apple = useApplePlatform()

  /** Follow a finished keystroke: highlight the first result, and ask `search` after the pause. */
  const onTyped = (text: string) => {
    query.value = text
    activeIndex.value = 0
    notice.value = ""
    ranKeptOpen.current = null
    if (remoteMode && path.value.length === 0) ask(text, latest.current.debounce ?? 200)
  }

  const onKeyDown = (event: JSX.TargetedKeyboardEvent<HTMLInputElement>) => {
    // An input method confirms or cancels a word with Enter and Escape; the word is not finished.
    if (isImeKeyPress(event)) return
    const modified = event.ctrlKey || event.metaKey || event.altKey
    if (commandPaletteLeavesSubmenu(event, event.currentTarget.value, level !== undefined)) {
      event.preventDefault()
      return back()
    }
    const highlighted = flat[active]
    if (
      event.key === "Tab" && !event.shiftKey && !modified && highlighted !== undefined &&
      opensLevel(highlighted)
    ) {
      event.preventDefault()
      return choose(highlighted)
    }
    if (pickWhenAnswered.current !== null && MOVEMENT_KEY.test(event.key)) {
      // An Enter waits for this query's answer and picks its first row; the rows listed meanwhile
      // are the previous query's, so a highlight moved over them would not be the row picked.
      event.preventDefault()
      return
    }
    if ((event.key === "PageUp" || event.key === "PageDown") && !modified) {
      // The first row of the previous or next group, the unheaded rows counting as one; the ends
      // stop at the first and the last group.
      event.preventDefault()
      const starts: number[] = []
      let count = 0
      for (const group of groups) {
        starts.push(count)
        count += group.options.length
      }
      const current = starts.filter((start) => start <= active).length - 1
      const next = current + (event.key === "PageDown" ? 1 : -1)
      if (starts.length > 0) {
        activeIndex.value = starts[Math.min(Math.max(next, 0), starts.length - 1)]
      }
      return
    }
    const key = comboboxKey(event)
    if (key === undefined) return
    if (key === "Escape") {
      event.preventDefault()
      close()
      return
    }
    if (key === "Enter" && busy && !remote.value.early) {
      // The highlighted row belongs to the previous query: wait for this one's answer instead. An
      // early answer is this query's, so Enter picks from it at once.
      event.preventDefault()
      pickWhenAnswered.current = { alternative: event.ctrlKey || event.metaKey }
      return
    }
    const action = comboboxKeyAction(
      key,
      { activeIndex: activeIndex.value, isOpen: true },
      flat.length,
    )
    if (action.preventDefault) event.preventDefault()
    if (action.select >= 0) return choose(flat[action.select], event.ctrlKey || event.metaKey)
    activeIndex.value = action.state.activeIndex
  }

  const listbox = `${id}-results`
  const crumbId = `${id}-path`
  const hintId = `${id}-hint`
  // "Searching…" or the error beside the field takes the hint's place: two quiet labels side by
  // side read as one phrase and squeeze the field on a phone.
  const sideLabel = flat.length > 0 &&
    (remote.value.status === Status.SLOW || remote.value.status === Status.ERROR)
  const showHint = level === undefined && query.value === "" && !(remoteMode && sideLabel) &&
    (props.search === undefined ? props.options : remote.value.options)
      .some((option) => option.run !== undefined)
  // Keyed by the option's own id, not its row: when an answer puts another option in the
  // highlighted row, the active descendant changes and a screen reader announces the new one.
  const optionId = (option: T) => `${id}-result-${encodeURIComponent(option.id)}`
  const active = flat.length === 0 ? -1 : Math.min(activeIndex.value, flat.length - 1)

  // Keep the highlighted result on screen, as `Combobox` does: the list scrolls by just the row
  // that went past its edge, and a row already in view does not move it. The first row scrolls
  // the list to its top instead, so the first group's heading above it shows too.
  useEffect(() => {
    if (active < 0 || !dialog.current?.open) return
    const box = document.getElementById(listbox)
    if (active === 0 && box !== null) box.scrollTop = 0
    else document.getElementById(optionId(flat[active]))?.scrollIntoView({ block: "nearest" })
  }, [active, flat.length, flat[active]?.id])
  // A kept-open command's caller re-renders with its new state: announce it once it shows.
  useEffect(() => {
    const ran = ranKeptOpen.current
    if (ran === null) return
    const now = flat.find((option) => option.id === ran.id)
    if (now === undefined || now.state === ran.state) return
    ranKeptOpen.current = null
    if (now.state !== undefined) notice.value = labels.stateChanged(now.label, now.state)
  })
  const status = notice.value !== ""
    ? notice.value
    : !remoteMode || remote.value.status === Status.IDLE
    ? flat.length === 0 ? labels.empty : ""
    : remote.value.status === Status.SLOW
    ? labels.loading
    : remote.value.status === Status.ERROR
    ? labels.error
    : ""
  // What the line under a cut list says, and the live region with it; empty for a whole list.
  const cut = total > flat.length ? labels.showingSome(flat.length, total) : ""
  // The count is said once typing pauses, so a screen reader is not told it on every keystroke.
  // Emptied on each change, so the same count is said again after the next pause.
  const countFor = `${needle}\n${flat.length}\n${cut}\n${remote.value.status}\n${path.value.length}`
  const mounted = useRef(false)
  useEffect(() => {
    counted.value = null
    // Nothing is said for what the palette shows when it mounts: nobody has typed yet, and a count
    // drawn a moment after the page loaded made it differ from the server's page.
    if (!mounted.current) {
      mounted.current = true
      return
    }
    const pause = setTimeout(() => counted.value = [flat.length, cut], COUNT_PAUSE_MS)
    return () => clearTimeout(pause)
  }, [countFor])
  const [shown = null, said] = counted.value ?? []
  const countText = paletteCount(status, shown, said ? () => said : labels.results)
  const firstHotkey = hotkeys[0]
  const shortcuts = hotkeys.length === 0
    ? undefined
    : hotkeys.map((keys) => ariaKeyShortcuts(keys, apple)).join(" ")
  const triggerApi: CommandPaletteTrigger = {
    // A string only: `onClick={open}` hands over the click event.
    open: (typed) => open(typeof typed === "string" ? typed : undefined),
    ref: attachCustom,
    shortcuts,
    hotkey: firstHotkey,
  }

  /**
   * One result row: its icon (or the group's empty icon slot), its label over its detail or its
   * disabled reason, then the match words, the state badge, the hint and the shortcut's keys.
   */
  const row = (option: T, index: number, iconSlot: boolean) => {
    const match = option === flat[0] ? firstMatch : optionMatch(needle, option)
    const how = match?.how
    const shownMatch = showMatch && how !== undefined ? matchLabels[how] : undefined
    const rowId = optionId(option)
    const isActive = index === active
    const disabled = option.disabledReason !== undefined
    const second = option.disabledReason ?? option.detail
    // A disabled row shows neither its state nor its shortcut: neither can be used now.
    const state = disabled ? undefined : option.state
    const kbd = disabled ? undefined : option.kbd
    const Icon = option.icon
    // A text mode's row says what it will do with the text typed so far.
    const label = textMode && query.value.trim() !== ""
      ? labels.withText(option.label, query.value.trim())
      : option.label
    const opens = opensLevel(option)
    return (
      <li
        key={option.id}
        id={rowId}
        role="option"
        aria-selected={isActive}
        aria-disabled={disabled ? "true" : undefined}
        // Named by everything it shows, in the order drawn, and the keys in `aria-keyshortcuts`: a
        // name from the label alone did not match what a reader sees.
        aria-keyshortcuts={kbd === undefined ? undefined : ariaKeyShortcuts(kbd, apple)}
        // The chevron's meaning for a screen reader, as a description: in the row's content it
        // would change the row's name.
        aria-describedby={opens && option.children !== undefined ? `${rowId}-more` : undefined}
        data-match={how}
        // Focus stays in the field, as in `Combobox`: a kept-open or disabled row leaves the palette
        // open, and the keys go on working.
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => choose(option, event.ctrlKey || event.metaKey)}
        // A middle click is the alternative pick, as it opens a link in a new tab.
        onAuxClick={(event) => {
          if (event.button !== 1) return
          event.preventDefault()
          choose(option, true)
        }}
        // No pointer handler moves the highlight, as in `Combobox`: `aria-activedescendant` is where a
        // screen reader is reading, and a pointer its user is not holding must not drag it around.
        // The row under the pointer still lights up, in CSS, announcing nothing; a disabled one
        // does not.
        class={join(
          "flex items-center gap-3 rounded-lg px-3 py-2",
          // A touch target on a phone, however short its text.
          "max-sm:min-h-11",
          disabled ? "cursor-default" : "cursor-pointer",
          isActive
            ? "bg-selected-soft text-selected forced-colors:outline-2 forced-colors:outline-solid forced-colors:outline-[CanvasText] forced-colors:-outline-offset-2"
            : !disabled && "hover:bg-hover",
        )}
      >
        {iconSlot && (
          <span
            aria-hidden="true"
            class={join(
              "flex size-4 shrink-0",
              isActive && !disabled ? "text-selected" : "text-muted",
            )}
          >
            {Icon !== undefined && <Icon class="size-4" />}
          </span>
        )}
        <span class="min-w-0 flex-1">
          {
            /* A long name stops at two lines and a long detail at one, so one result cannot push the
        rest off the screen. */
          }
          <span
            id={`${rowId}-label`}
            class={join(
              "line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]",
              disabled && "text-muted",
            )}
          >
            {
              /* The matched runs in a `<mark>`; their texts join back to the label, so the row's
              name reads the same. A text mode's needle is empty, so its rows stay plain. */
            }
            {match?.labelParts === undefined
              ? label
              : match.labelParts.map((part, at) =>
                part.matched ? <mark key={at} class={MATCH_MARK}>{part.text}</mark> : part.text
              )}
          </span>
          {second !== undefined && (
            <span
              id={`${rowId}-detail`}
              class={join(
                "line-clamp-1 text-xs [overflow-wrap:anywhere]",
                // On the highlighted row the detail takes the label's colour, as the icon does: the
                // muted tone fell under 4.5:1 on that fill in a dark palette with a darker accent.
                isActive && !disabled ? "text-selected" : "text-muted",
              )}
            >
              {second}
            </span>
          )}
        </span>
        {(shownMatch !== undefined || state !== undefined || option.hint !== undefined ||
          kbd !== undefined || (opens && option.children !== undefined)) && (
          <span class="flex shrink-0 items-center gap-3">
            {shownMatch !== undefined && (
              // How the query found the result, in words: a typo fixed, the other layout.
              <span class="rounded-md border border-subtle px-2 text-xs text-muted">
                {shownMatch}
              </span>
            )}
            {state !== undefined && (
              // One short word; a longer one is cut at about twelve letters.
              <span id={`${rowId}-state`} class={join(BADGE_BASE, BADGE_FILLED_GRAY, "max-w-24")}>
                <span class="truncate">{state}</span>
              </span>
            )}
            {option.hint !== undefined && !(textMode && query.value.trim() !== "") && (
              <span
                // On a phone the badge or the reason says enough; the hint makes room for them.
                class={join(
                  "text-xs text-muted",
                  (state !== undefined || disabled) && "max-sm:hidden",
                )}
              >
                {option.hint}
              </span>
            )}
            {kbd !== undefined && (
              // A phone has no keys to press: the keys show from `sm`, for a fine pointer only.
              <span class="hidden sm:contents">
                <HotkeyHint keys={kbd} apple={apple} labels={kbdLabels} />
              </span>
            )}
            {opens && option.children !== undefined && (
              // Sub-rows behind it, as a menu item with a submenu shows. The hidden words still
              // describe the row, through its `aria-describedby`.
              <>
                <IconChevronRight class="size-4 text-muted" />
                <span id={`${rowId}-more`} hidden>{labels.hasChildren}</span>
              </>
            )}
          </span>
        )}
      </li>
    )
  }

  let index = 0
  /** Whether a row of `group` has an icon, so that every row of it keeps the icon's space. */
  const hasIcon = (group: CommandPaletteGroup<T>) =>
    group.options.some((option) => option.icon !== undefined)
  return (
    <>
      {typeof triggerShape === "function" ? triggerShape(triggerApi) : (
        <PaletteTrigger
          shape={triggerShape}
          placeholder={labels.placeholder}
          hotkey={firstHotkey}
          shortcuts={shortcuts}
          apple={apple}
          kbdLabels={kbdLabels}
          dataE2E={dataE2E}
          class={className}
          href={props.triggerHref}
          button={trigger}
          onClick={() => open()}
          onKeyDown={onTriggerKeyDown}
        />
      )}
      <dialog
        ref={dialog}
        aria-label={labels.search}
        data-e2e={dataE2E}
        onClose={settleClose}
        onPointerDown={backdrop.onPointerDown}
        onClick={(event) => {
          if (backdrop.isBackdropClick(event)) close()
        }}
        class={join(
          "inset-x-0 top-16 bottom-auto mx-auto my-0 w-[min(36rem,calc(100vw-2rem))] max-w-none rounded-xl border border-subtle bg-surface p-0 text-foreground shadow-2xl",
          "backdrop:bg-scrim backdrop:backdrop-blur-sm",
          // A full-screen sheet on a phone.
          "max-sm:inset-0 max-sm:m-0 max-sm:h-dvh max-sm:max-h-none max-sm:w-full max-sm:rounded-none max-sm:border-0 max-sm:open:flex max-sm:open:flex-col",
        )}
      >
        <div class="relative flex items-center gap-2 border-b border-subtle px-4">
          {
            /* Inside a submenu or a text mode the back button takes the search icon's place. */
          }
          {level === undefined ? <IconSearch class="size-4 shrink-0 text-muted" /> : (
            <>
              <button
                type="button"
                aria-label={labels.back}
                data-e2e={dataE2E && `${dataE2E}-back`}
                // Focus stays in the field, as on a row.
                onMouseDown={(event) => event.preventDefault()}
                onClick={back}
                class={join("-ms-2", FIELD_BUTTON)}
              >
                <IconChevronLeft class="size-4" />
              </button>
              {
                /* The path entered, which also names the field: what the reader is choosing in, or
                typing for. */
              }
              <span
                id={crumbId}
                data-e2e={dataE2E && `${dataE2E}-path`}
                class="max-w-[50%] shrink-0 truncate rounded-md bg-selected-soft px-2 py-1 text-sm font-medium text-selected"
              >
                {levels.map((option) => option.label).join(" › ")}
              </span>
            </>
          )}
          <input
            ref={input}
            // A text field rather than `type="search"`, whose own clear button Chromium draws
            // beside the close button: a second "×". The role is `combobox` either way, and the
            // phone keyboard still offers its search key.
            type="text"
            inputMode="search"
            enterkeyhint="search"
            role="combobox"
            aria-expanded="true"
            aria-controls={listbox}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? optionId(flat[active]) : undefined}
            aria-label={labels.search}
            aria-labelledby={level === undefined ? undefined : crumbId}
            aria-describedby={showHint ? hintId : undefined}
            // In a submenu the path before the field says what it is for; a placeholder would only
            // crowd it. A text mode's says to type.
            placeholder={level === undefined
              ? labels.placeholder
              : textMode
              ? labels.textPlaceholder
              : undefined}
            autocomplete="off"
            spellcheck={false}
            value={query.value}
            onInput={(event) => {
              const text = event.currentTarget.value
              // A step of a word an input method is still building is only shown: the results
              // and the search wait for the composition to end.
              if (isComposingInput(event)) query.value = text
              else onTyped(text)
            }}
            onKeyDown={onKeyDown}
            class="h-12 min-w-0 flex-1 bg-transparent text-base focus:outline-hidden forced-colors:focus:-outline-offset-2 placeholder:text-placeholder"
          />
          {
            /* A slow search over results still listed says so here, beside the field (on a phone,
            on its lower edge), so the rows
            neither move nor fade. Hidden from screen readers: the status line below tells them. */
          }
          {remote.value.status === Status.SLOW && flat.length > 0 && (
            <span
              aria-hidden="true"
              data-e2e={dataE2E && `${dataE2E}-searching`}
              class={join(SIDE_LABEL, "text-muted")}
            >
              {labels.loading}
            </span>
          )}
          {
            /* The same for a search that failed after its early answer, whose rows stay listed. */
          }
          {remote.value.status === Status.ERROR && flat.length > 0 && (
            <span
              aria-hidden="true"
              data-e2e={dataE2E && `${dataE2E}-failed`}
              class={join(SIDE_LABEL, "text-danger")}
            >
              {labels.error}
            </span>
          )}
          {showHint && (
            // Its own direction, so an English hint reads left to right on a right-to-left page,
            // and each ">" left to right, so it never mirrors into "<".
            <span id={hintId} dir="auto" class="shrink-0 text-xs text-muted">
              {labels.commandsHint.split(">").flatMap((part, at) =>
                at === 0
                  ? [part]
                  : [<kbd key={at} dir="ltr" class="[font:inherit]">{">"}</kbd>, part]
              )}
            </span>
          )}
          {
            /* Escape and a backdrop click close it too, but a phone has neither a key nor much
            backdrop: the button is the way out a reader can see. */
          }
          <button
            type="button"
            aria-label={labels.close}
            data-e2e={dataE2E && `${dataE2E}-close`}
            onClick={close}
            class={join("-me-2", FIELD_BUTTON)}
          >
            <IconXMark class="size-5" />
          </button>
        </div>
        {
          /* The listbox is the scroll box itself, so the field's `aria-controls` names the box that
          scrolls: a combobox's popup, which the arrow keys scroll by moving the highlight (the
          effect above), while focus stays in the field. A plain box around it would scroll with
          nothing in it to focus. */
        }
        <div class="flex min-h-0 flex-col max-sm:flex-1">
          {
            /* Always in the page, so a screen reader hears each change; shown only when there is no
            list to show it beside. */
          }
          <p
            role="status"
            data-e2e={dataE2E && `${dataE2E}-status`}
            class={flat.length === 0
              // A failed search in the danger colour, so it does not read as "nothing matched".
              ? `m-2 px-3 py-6 text-center text-sm ${
                status === labels.error ? "text-danger" : "text-muted"
              }`
              : textMode && (notice.value !== "" || repeating.value)
              // The text mode lists only its own row, so the notice sits under the field.
              ? "mx-2 px-3 pt-3 text-xs text-muted"
              : "sr-only"}
          >
            {status}
          </p>
          <p
            role="status"
            data-e2e={dataE2E && `${dataE2E}-count`}
            class="sr-only"
          >
            {countText}
          </p>
          {
            /* A plain paragraph, not a live region: the count above is all a screen reader hears
            while typing, and the line is read in place with the results. */
          }
          {corrected !== undefined && (
            <p
              data-e2e={dataE2E && `${dataE2E}-corrected`}
              dir="auto"
              class="mx-2 px-3 pt-3 text-xs text-muted [overflow-wrap:anywhere]"
            >
              <Isolated message={labels.showingResultsFor} value={corrected} />
            </p>
          )}
          <ul
            id={listbox}
            role="listbox"
            aria-label={labels.search}
            aria-busy={busy ? "true" : undefined}
            class={join(
              "max-h-96 overflow-y-auto max-sm:max-h-none max-sm:min-h-0 max-sm:flex-1",
              flat.length > 0 && "p-2",
            )}
          >
            {groups.map((group, groupIndex) =>
              group.label === undefined
                ? group.options.map((option) => row(option, index++, hasIcon(group)))
                : (
                  // A listbox holds options and groups of options; the `<li>` around the group is
                  // only there for the HTML list, so it has no role.
                  <li key={`group ${group.label}`} role="none">
                    <ul role="group" aria-labelledby={`${id}-group-${groupIndex}`}>
                      <li
                        id={`${id}-group-${groupIndex}`}
                        role="presentation"
                        class="px-3 pb-1 pt-3 text-xs font-medium text-muted"
                      >
                        {group.label}
                      </li>
                      {group.options.map((option) => row(option, index++, hasIcon(group)))}
                    </ul>
                  </li>
                )
            )}
          </ul>
        </div>
        {cut && (
          <p
            data-e2e={dataE2E && `${dataE2E}-cut`}
            dir="auto"
            class="shrink-0 border-t border-subtle px-4 py-2 text-start text-xs text-muted"
          >
            {cut}
          </p>
        )}
        {
          /* The keys, for a reader with a mouse and a keyboard: from `sm`, where the main pointer
          is fine, and only while a row is listed. Hidden from screen readers, which hear the
          listbox's own keys. */
        }
        {flat.length > 0 && (
          <div
            aria-hidden="true"
            data-e2e={dataE2E && `${dataE2E}-keys`}
            class="hidden flex-wrap items-center gap-x-4 gap-y-1 border-t border-subtle px-4 py-2 text-xs text-muted sm:pointer-fine:flex"
          >
            <span class="inline-flex items-center gap-1">
              <HotkeyHint keys="arrowup" apple={apple} labels={kbdLabels} />
              <HotkeyHint keys="arrowdown" apple={apple} labels={kbdLabels} />
              {labels.keysMove}
            </span>
            {active >= 0 && flat[active].disabledReason === undefined && (
              <>
                <span class="inline-flex items-center gap-1">
                  <HotkeyHint keys="enter" apple={apple} labels={kbdLabels} />
                  {labels.keysOpen}
                </span>
                <span class="inline-flex items-center gap-1">
                  <HotkeyHint keys="mod+enter" apple={apple} labels={kbdLabels} />
                  {labels.keysAlternative}
                </span>
              </>
            )}
          </div>
        )}
      </dialog>
    </>
  )
}
