import { join } from "@spy4x/preact-cn/join"
import { IconPlus, IconSpinner, IconXMark } from "@spy4x/preact-icons"
import { fold, matchEntry, searchEntries } from "@spy4x/platform/universal/text"
import { useSignal } from "@preact/signals"
import type { ComponentChildren, JSX } from "preact"
import { useEffect, useId, useLayoutEffect, useRef } from "preact/hooks"
import {
  comboboxKey,
  leavesCombobox,
  naming,
  openingState,
  typingState,
} from "./combobox-internals.ts"
import { isComposingInput, useComposedQuery } from "./composed-query.ts"
import { dropdownOpensUp, viewportBottom } from "./dropdown-flip.ts"
import { isImeKeyPress } from "./ime.ts"
import {
  listboxClass,
  listboxHeadingClasses,
  listboxOptionClass,
  listboxPanelClass,
} from "./listbox-parts.tsx"
import { useDismiss } from "./use-dismiss.ts"
import { useLabels } from "./i18n.tsx"

/**
 * Keys the combobox acts on, and what each does. Everything else falls through to the platform,
 * which is what keeps typing, caret movement and IME composition working.
 *
 * This is the behaviour `comboboxKeyAction` implements, and the two are asserted together: `Enter`
 * and `Escape` are consumed in **both** columns, closed included, because consuming them is what stops
 * a surrounding `<form>` from submitting on `Enter` and stops Safari from clearing the input on
 * `Escape`. Consuming them while closed changes no state, so they are no-ops in that column.
 *
 * An `Escape` that closes an open list also stops there: it does not bubble on to a surrounding
 * `Modal`, so the first press closes the list and the second closes the dialog. A closed combobox
 * lets `Escape` bubble, so the dialog around it still closes on one press.
 *
 * Focus alone never opens the list, whether Tab, `autofocus` or code moved it; a click on the
 * input, typing or an opening key below does.
 *
 * | Key                   | Closed                                    | Open                                    |
 * | --------------------- | ----------------------------------------- | --------------------------------------- |
 * | `ArrowDown`           | opens, activates the first option         | activates the next option, wrapping     |
 * | `Alt`+`ArrowDown`     | opens, nothing active                     | clears the highlight                    |
 * | `ArrowUp`             | opens, activates the last option          | activates the previous option, wrapping |
 * | `Alt`+`ArrowUp`       | closes (already closed: no-op)            | closes                                  |
 * | `Home` / `End`        | not consumed, so the caret keeps them      | activates the first / last option       |
 * | `Enter`               | consumed, no-op                           | selects the active option, closes       |
 * | `Escape`              | consumed, no-op, reaches a dialog         | closes, drops the query, stops there    |
 * | `Tab`                 | moves to the next control                 | visits an overflowing message or closes |
 *
 * "Option" in the table means an enabled one: the keys skip a disabled option, and `Enter` on one
 * changes nothing.
 */
export type ComboboxKey =
  | "ArrowDown"
  | "Alt+ArrowDown"
  | "ArrowUp"
  | "Alt+ArrowUp"
  | "Home"
  | "End"
  | "Enter"
  | "Escape"

/** Highlighted-or-not plus open-or-not of one combobox. `activeIndex` is `-1` when nothing is active. */
export interface ComboboxState {
  /** Index into the *filtered* item list, `-1` for none. */
  activeIndex: number
  isOpen: boolean
}

/** What one key press produces: the next state, plus whether the key was ours to consume. */
export interface ComboboxKeyResult extends ComboboxState {
  /** `true` when the key is in the table above, so the caller should `preventDefault()`. */
  handled: boolean
}

/**
 * Fold a string for searching: accents removed and lower-cased, so `"são"` and `"sao"` fold alike.
 *
 * Re-exported from `@spy4x/platform/universal/text`, so `ui` keeps one copy of the rule its apps
 * share. Marks are stripped only after Latin, Greek and Cyrillic letters: in Devanagari, Thai and
 * similar scripts they are vowel signs, so Hindi `"का"` and `"कि"` stay apart.
 */
export { fold }

/** The identity rule for item text: `String(item)`. Exported so a `getLabel` can fall back to it. */
export function defaultGetLabel<T>(item: T): string {
  return String(item)
}

/**
 * Whether one item matches a query, by the forgiving search of `@spy4x/platform/universal/text`
 * (`matchEntry`).
 *
 * Case and accents fold (`"sao"` finds `"São Paulo"`), words count in any order and each only has
 * to start a word of the label (`"out eat"` finds `"Eating out"`), a word of four letters or more
 * may carry one typo (`"eatng"`), an alias counts as the label does, and a query typed in the other
 * keyboard layout or script still matches (`"щге"` finds `"out"`). A query that is empty or only
 * spaces matches everything.
 *
 * @param item Item to test.
 * @param query Raw query; the caller need not trim or fold it.
 * @param getLabel How to read the item's text. Defaults to `String(item)`.
 * @param getAliases Other names that find the item, such as `["restaurant"]`. Defaults to none.
 */
export function matchesQuery<T>(
  item: T,
  query: string,
  getLabel: (item: T) => string = defaultGetLabel,
  getAliases?: (item: T) => readonly string[],
): boolean {
  return matchEntry(query, { label: getLabel(item), aliases: getAliases?.(item) }) !== null
}

/**
 * Filter a list down to the items matching a query, the best match first.
 *
 * The pure core of the component: no DOM, no signals, no state. What matches is
 * {@link matchesQuery}'s rule; the order is `searchEntries`': exact, then the start of the label,
 * then words in any order, then an alias, then the other layout or script, then a typo, and equal
 * matches keep the order they arrived in. An empty (or whitespace-only) query keeps every item in
 * its order; a query matching nothing returns `[]`, and the component decides that its
 * `emptyMessage` goes in that slot.
 *
 * @param items Items to filter.
 * @param query Raw query, folded internally.
 * @param getLabel How to read an item's text. Defaults to `String(item)`.
 * @param getAliases Other names that find an item. Defaults to none.
 * @returns The matching items, the best first.
 */
export function filterItems<T>(
  items: readonly T[],
  query: string,
  getLabel: (item: T) => string = defaultGetLabel,
  getAliases?: (item: T) => readonly string[],
): T[] {
  const entries = items.map((item) => ({
    item,
    label: getLabel(item),
    aliases: getAliases?.(item),
  }))
  return searchEntries(query, entries).map(({ entry }) => entry.item)
}

/** A group of {@link Combobox} options, as the caller's `groupOf` names it. */
export interface ComboboxGroup {
  /** What makes two items members of the same group. */
  id: string
  /** The group's name: its heading when no item leads it, and the `(Food)` of a chosen child. */
  label: string
}

/** One run of rows in the popup: a group with its lead and members, or ungrouped items. */
export interface ComboboxSection<T> {
  /** The group, or `undefined` for a run of items that belong to none. */
  group?: ComboboxGroup
  /** The item that leads the group and is drawn as its heading, when one exists. */
  lead?: T
  /** The other items of the section, in the order the filter left them. */
  items: T[]
}

/**
 * Arrange the items a filter left into the sections the popup draws.
 *
 * A group starts where its first item is, so with a query the groups follow their best match, and
 * inside a group the items keep the filter's order. A group whose lead the query did not match
 * still shows the lead, taken from `all`, as the context its matched members are read in. A run of
 * ungrouped items between two groups is a section of its own. Without `groupOf`, the whole list is
 * one ungrouped section.
 *
 * @param visible The items the filter left, best first.
 * @param all Every item, for finding a lead the filter did not leave.
 * @param groupOf The group an item belongs to, or `null`/`undefined` for none.
 * @param isGroupLead Whether an item is its group's own item, drawn as the heading.
 */
export function comboboxSections<T>(
  visible: readonly T[],
  all: readonly T[],
  groupOf?: (item: T) => ComboboxGroup | null | undefined,
  isGroupLead?: (item: T) => boolean,
): ComboboxSection<T>[] {
  if (!groupOf) return visible.length > 0 ? [{ items: [...visible] }] : []
  const leads = new Map<string, T>()
  if (isGroupLead) {
    for (const item of all) {
      const group = groupOf(item)
      if (group && isGroupLead(item) && !leads.has(group.id)) leads.set(group.id, item)
    }
  }
  const sections: ComboboxSection<T>[] = []
  const byGroup = new Map<string, ComboboxSection<T>>()
  for (const item of visible) {
    const group = groupOf(item) ?? undefined
    if (!group) {
      const last = sections.at(-1)
      if (last && !last.group) last.items.push(item)
      else sections.push({ items: [item] })
      continue
    }
    let section = byGroup.get(group.id)
    if (!section) {
      section = { group, lead: leads.get(group.id), items: [] }
      byGroup.set(group.id, section)
      sections.push(section)
    }
    if (item !== section.lead) section.items.push(item)
  }
  return sections
}

/**
 * Decide what one key press does to the active option and the open state.
 *
 * Pure and total: every key in {@link ComboboxKey} returns a state, and the arity is only used to
 * wrap, so there is no index to clamp wrongly. **Wrapping is the chosen rule** — `ArrowDown` on the
 * last option lands on the first — because a searchable list is short by construction (the query
 * narrows it) and a dead end reads as a broken key.
 *
 * The component's key handler takes the same path, so what these tests pin is what the browser runs.
 *
 * Arrows, `Home` and `End` step over a disabled option, and over every one, which leaves nothing
 * active. `Enter` on a disabled option changes nothing.
 *
 * @param state State before the press.
 * @param key The pressed key, from the table above.
 * @param count Length of the *filtered* list — the list on screen, not the `items` prop.
 * @param isDisabled Whether the option at an index may not be highlighted or chosen. Default: none.
 * @returns The next state, plus `handled: false` for a key the combobox does not act on.
 */
export function nextComboboxState(
  state: ComboboxState,
  key: ComboboxKey,
  count: number,
  isDisabled: (index: number) => boolean = () => false,
): ComboboxKeyResult {
  const { activeIndex, isOpen } = state
  const empty = count === 0
  const first = 0
  const last = count - 1
  const next = (active: number, open: boolean): ComboboxKeyResult => ({
    activeIndex: active,
    isOpen: open,
    handled: true,
  })
  const keep = () => next(activeIndex, isOpen)
  /** The first enabled index from `start` on, stepping by `step` and wrapping; `-1` for none. */
  const enabled = (start: number, step: 1 | -1) => {
    for (let i = 0; i < count; i++) {
      const index = (start + step * i + count) % count
      if (!isDisabled(index)) return index
    }
    return -1
  }

  switch (key) {
    case "ArrowDown":
      if (empty) return next(activeIndex, true)
      return next(
        enabled(activeIndex >= last ? first : activeIndex < first ? first : activeIndex + 1, 1),
        true,
      )
    case "ArrowUp":
      if (empty) return next(activeIndex, true)
      return next(
        enabled(activeIndex <= first ? last : activeIndex > last ? last : activeIndex - 1, -1),
        true,
      )
    case "Alt+ArrowDown":
      return next(-1, true)
    case "Alt+ArrowUp":
      return next(-1, false)
    case "Home":
      return isOpen && !empty ? next(enabled(first, 1), true) : keep()
    case "End":
      return isOpen && !empty ? next(enabled(last, -1), true) : keep()
    case "Enter":
      return isOpen && !(activeIndex >= 0 && isDisabled(activeIndex)) ? next(-1, false) : keep()
    case "Escape":
      return isOpen ? next(-1, false) : keep()
    default:
      return { activeIndex, isOpen, handled: false }
  }
}

/** What the DOM handler must do once {@link comboboxKeyAction} has decided. */
export interface ComboboxKeyAction {
  /** Next open state and highlight. Assign both. */
  state: ComboboxState
  /** Call `preventDefault()`. `false` for the keys the browser still owns, `Home`/`End` while closed. */
  preventDefault: boolean
  /**
   * Call `stopPropagation()`. `true` only for `Escape` while the list is open: that press is the
   * list's, so a dialog around the combobox must not close on it too.
   */
  stopPropagation?: boolean
  /** Select `items[index]` and close. `-1` when the key selects nothing. */
  select: number
}

/**
 * The whole key decision table of the combobox: state, `preventDefault` and selection, decided
 * purely from the key, the current state, the length of the filtered list and which of its options
 * are disabled.
 *
 * A superset of {@link nextComboboxState}, which owns the highlight arithmetic. This function adds
 * the two things the DOM handler needs beyond it: whether the key belongs to the browser after all,
 * and which option `Enter` picks.
 *
 * `preventDefault` is deliberately withheld where a default is useful: `Home` and `End` while closed
 * are the caret's, and a single-character key must reach the input or nothing would ever be typed.
 * `Enter` and `Escape` are consumed unconditionally — `Enter` so a surrounding form does not submit,
 * `Escape` so Safari does not clear the input — and while closed they change nothing.
 *
 * @param key Key from the table above.
 * @param state State before the press.
 * @param count Length of the filtered list.
 * @param isDisabled Whether the option at an index may not be highlighted or chosen. Default: none.
 */
export function comboboxKeyAction(
  key: ComboboxKey,
  state: ComboboxState,
  count: number,
  isDisabled: (index: number) => boolean = () => false,
): ComboboxKeyAction {
  const { activeIndex, isOpen } = nextComboboxState(state, key, count, isDisabled)
  const caret = key === "Home" || key === "End"
  return {
    state: { activeIndex, isOpen },
    preventDefault: !caret || state.isOpen,
    stopPropagation: key === "Escape" && state.isOpen,
    // Enter leaves the list open when the highlighted row is disabled.
    select: key === "Enter" && state.isOpen && !isOpen && state.activeIndex >= 0
      ? state.activeIndex
      : -1,
  }
}

/**
 * Index the `items` prop by item identity, in one pass.
 *
 * The listbox asks "is this row the selected one?" once per rendered row. Answering that with
 * `items.indexOf(item)` reads the whole prop per row, so a render costs `n²` identity comparisons:
 * at 5k items that is ~25M of them per keystroke, on top of the DOM work. One `Map` built here
 * answers each row in constant time, which leaves the render loop costing what the DOM costs.
 *
 * First occurrence wins, which is what `indexOf` reports for a repeated item, so the map answers
 * exactly what the lookup it replaced answered.
 *
 * Deliberately unexported: `ui-guide`'s subpath guard requires every `ui` value export to be either
 * barrelled or declared a helper, and neither of those files belongs to this change. The linearity
 * is asserted through the component instead — `combobox.test.tsx`, "Combobox render cost".
 *
 * @param items The item list, in the order it will be rendered.
 * @returns Item to the index of its first occurrence in `items`.
 */
function itemIndex<T>(items: readonly T[]): ReadonlyMap<T, number> {
  const positions = new Map<T, number>()
  for (const [index, item] of items.entries()) {
    if (!positions.has(item)) positions.set(item, index)
  }
  return positions
}

/**
 * Index of `value` in `items`, or `-1` when it is not one of them: what `items.indexOf(value)`
 * answers, without the scan.
 *
 * `NaN` is guarded explicitly because the two lookups disagree about it: `indexOf` compares with
 * `===`, under which `NaN` matches nothing, while a `Map` keyed on `NaN` finds it. `-0` and `0` are
 * the same value to both. A `null` or missing `value` is "no selection", never an index.
 *
 * @param positions The item index from {@link itemIndex}.
 * @param value Selected item, or `null`/`undefined` for none.
 */
function selectionIndex<T>(
  positions: ReadonlyMap<T, number>,
  value: T | null | undefined,
): number {
  if (value === null || value === undefined || Number.isNaN(value)) return -1
  return positions.get(value) ?? -1
}

/** What the popup must render: either options with ids, or nothing at all. */
export interface ComboboxListboxContent<T, M = string> {
  /**
   * The rows to render. **Empty when the query matches nothing**, because `role="listbox"` may only
   * contain `role="option"` and `role="group"`: a message row inside it is an `aria-required-children`
   * violation, which is why the empty message is rendered by the status element instead.
   */
  options: readonly T[]
  /** Message to show and announce, or `undefined` when the list is not empty. */
  emptyMessage: M | undefined
}

/**
 * Split a filtered list into "options to render" and "message to announce".
 *
 * The message is resolved here rather than in the markup so the `string | (query) => children`
 * signature is flattened once and the resolver is testable on its own.
 *
 * `M` keeps whatever the caller's function-form message returns, so a JSX empty state survives into
 * the markup. Whatever it is, the component renders it inside the one live region it keeps, so a
 * JSX empty state is announced by its text exactly as a string one is.
 *
 * @param visible Items the filter left.
 * @param query The query that produced them, handed to a function-form message.
 * @param message The caller's `emptyMessage`.
 */
export function listboxContent<T, M = string>(
  visible: readonly T[],
  query: string,
  message: M | ((query: string) => M) = "No matches" as M,
): ComboboxListboxContent<T, M> {
  if (visible.length > 0) return { options: visible, emptyMessage: undefined }
  return {
    options: [],
    emptyMessage: typeof message === "function" ? (message as (q: string) => M)(query) : message,
  }
}

/** `id` of the popup listbox of the combobox whose base id is `id`. */
export function comboboxListboxId(id: string): string {
  return `${id}-listbox`
}

/** `id` of one option, which is also what `aria-activedescendant` points at. */
export function comboboxOptionId(id: string, index: number): string {
  return `${id}-option-${index}`
}

/**
 * `aria-activedescendant` for the combobox input, or `undefined` when nothing is highlighted.
 *
 * `undefined` rather than an empty string on purpose: Preact drops the attribute entirely, so a
 * closed combobox never carries a pointer to an option that is not on screen.
 *
 * @param id Base id of the combobox.
 * @param state Current active and open state.
 */
export function activeDescendant(id: string, state: ComboboxState): string | undefined {
  return state.isOpen && state.activeIndex >= 0
    ? comboboxOptionId(id, state.activeIndex)
    : undefined
}

/** Extra state handed to a `renderOption` callback, so the caller can style selection and highlight. */
export interface ComboboxOptionState {
  /** `true` for the option the `value` prop selects. Also set as `aria-selected`. */
  selected: boolean
  /** `true` for the option the keyboard is on. Also set as `data-active`. */
  active: boolean
}

export interface ComboboxProps<T> extends ComboboxNamingProps {
  /** Every option, in the order the caller wants them listed. The component filters this. */
  items: readonly T[]
  /** Selected item, or `null`/`undefined` for none. `T` may be a string, a number or an object. */
  value?: T | null
  /** Selection port. Called with the item, or with `null` by the clear button. */
  onChange: (value: T | null) => void
  /**
   * Text of an item: what is shown, what the query is matched against and how `value` is compared.
   * Defaults to `String(item)`, right for `string[]` and wrong for objects — pass this for objects.
   */
  getLabel?: (item: T) => string
  /**
   * Replaces {@link filterItems} entirely, e.g. for server-side filtering. Must be pure. Groups
   * still apply to what it returns, and `aliasesOf` is then the caller's to use or ignore.
   */
  filter?: (items: readonly T[], query: string) => T[]
  /**
   * Other names that find an item, such as `["restaurant", "ресторан"]` for "Eating out". The
   * default search matches them as it matches the label; the field never shows them.
   */
  aliasesOf?: (item: T) => readonly string[]
  /**
   * The group an item belongs to, or `null`/`undefined` for none. Each group is drawn as one
   * `role="group"`, named by its lead (see `isGroupLead`) or else by a heading row with the
   * group's `label`, which is not an option, so the arrow keys pass over it.
   */
  groupOf?: (item: T) => ComboboxGroup | null | undefined
  /**
   * Whether an item is its group's own item, such as the category "Food" of the group "Food". That
   * item is drawn once, as the group's first row and its name, and stays choosable; the other items
   * of the group are indented under it. A search that matches only a member keeps the lead above it.
   */
  isGroupLead?: (item: T) => boolean
  /**
   * How the closed field reads a chosen item that is a group member, not its lead. English
   * default, `"Eating out (Food)"`; pass your own to translate it.
   */
  groupedLabel?: (label: string, group: string) => string
  /**
   * Lets a person add what they typed. With it, a query no item's label equals gets a last row,
   * `Create “Gym”`, which is highlighted when nothing else matches; `Enter` or a click calls this
   * with the trimmed query. Return the new item (or a promise of it) and it is chosen through
   * `onChange`; return nothing and the list just closes. While a promise is pending the row shows a
   * spinner and cannot be pressed again; picking an item, clearing, typing or disabling while it is
   * pending ignores its result. A rejected one (or a throw) keeps the query, marks the field
   * invalid and shows {@link ComboboxProps.createErrorMessage} under it until the next keystroke, a
   * clear, a create that succeeds or a chosen item.
   */
  onCreate?: (query: string) => T | void | Promise<T | void>
  /** Text of the Create row. English default, `"Create “Gym”"`; pass your own to translate it. */
  createLabel?: (query: string) => string
  /**
   * What the live region says when only the Create row is left; the visible empty message is not
   * shown then. English default, `"No matches. You can create “Gym”."`.
   */
  createOnlyMessage?: (query: string) => string
  /** The field error after a failed create. English default, `"Couldn't create “Gym”. Try again."`. */
  createErrorMessage?: (query: string) => string
  /** Custom option markup. Keep it inside the `role="option"` element the component renders. */
  renderOption?: (item: T, state: ComboboxOptionState) => ComponentChildren
  /**
   * Marks an item unselectable: rendered `aria-disabled`, the arrow keys, `Home` and `End` skip it,
   * and neither a click nor `Enter` selects it.
   */
  isItemDisabled?: (item: T) => boolean
  /** Locks the whole field, closes the list and ignores any pending Create result. */
  disabled?: boolean
  /** Decorative icon before the selected label. Hidden while searching or empty. */
  start?: ComponentChildren
  /** Shown in the input while nothing is selected. English default, `"Choose…"`; override at will. */
  placeholder?: string
  /**
   * Renders `autofocus` on the input, so a `Modal` focuses it on open. Like any focus, it leaves
   * the list closed; typing, an arrow key or a click opens it.
   */
  autoFocus?: boolean
  /**
   * Shown instead of the list when the query matches nothing. A string, or a function of the query.
   *
   * English default, `"No matches"`; pass your own to translate it or to say something more
   * useful. It is shown only once the list is open or the field has a query in it — a combobox
   * nobody has touched answers a question nobody asked.
   */
  emptyMessage?: string | ((query: string) => ComponentChildren)
  /**
   * How many options the query left, worded for a screen reader, as a function of that number.
   *
   * English default, `"1 match"` / `"12 matches"`; pass your own to translate it or to count
   * something the default cannot name. It is announced only while the field carries a query and
   * that query leaves at least one option — when it leaves none, {@link ComboboxProps.emptyMessage}
   * is the answer instead. Nobody sees this text: it is rendered inside the live region, visually
   * hidden, because the matching rows are already on screen for anyone who can read them.
   */
  countMessage?: (count: number) => string
  /**
   * `true` while the caller is still fetching the options for the current query.
   *
   * An empty list during a fetch is not an answer, so while this is set the field never says
   * {@link ComboboxProps.emptyMessage} and never counts the options it may still be showing: it
   * says {@link ComboboxProps.loadingMessage} instead, in the same live region. Set it back to
   * `false` when the options arrive, and the region changes to the count or the empty message.
   * Defaults to `false`, which is right for a list the caller already holds.
   */
  loading?: boolean
  /**
   * What the field says while {@link ComboboxProps.loading} is set. English default, `"Loading…"`;
   * pass your own to translate it. Like the empty message it is shown only once the list is open or
   * the field has a query in it.
   */
  loadingMessage?: string
  /**
   * `id` of the search input, and the base of every id derived from it: the listbox and each option.
   * Pass one when a visible `<label for>` should point at the input. Without it a `useId()` value is
   * used — stable per instance, but not something a caller can address from outside.
   */
  id?: string
  /** Render the clear button. Defaults to `true`; it only appears when there is something to clear. */
  showClearButton?: boolean
  /** Accessible name of the clear button. English default, `"Clear selection"`; override at will. */
  clearLabel?: string
  /**
   * Query owned by the caller. Pass with `onQueryChange` for a controlled search box. Closing the
   * list leaves it as it is; only the clear button asks for `""`.
   */
  query?: string
  /**
   * Called on every keystroke with the raw input value, and with `""` when the clear button empties
   * the field or, without `query`, when closing drops the typed text.
   */
  onQueryChange?: (query: string) => void
  /**
   * An item must be chosen: with none, the browser refuses the form's submit and shows
   * `requiredMessage`, and a screen reader hears "required". Not the native attribute, which would
   * be satisfied by a typed query that chose nothing. `Field` sets it from its own `required`.
   * A `value` that is not among `items` shows as an empty field and is refused like one. Items are
   * compared by identity, so an object `value` must be the very object that is in `items`.
   */
  required?: boolean
  /** What the browser shows on a submit with nothing chosen. English default, `"Choose an option"`. */
  requiredMessage?: string
  /**
   * Ids of the elements that describe the field, typically an error and a hint; `Field` sets it.
   * The field's own empty message is kept beside them.
   */
  "aria-describedby"?: string
  /** Marks the field invalid; `Field` sets it while it carries an error. */
  "aria-invalid"?: boolean | string
  /**
   * Utilities for the wrapper, appended after its own and not merged into them, so
   * `tailwind-merge` stays out of the bundle. To replace one of the component's own utilities,
   * mark the replacement important with a trailing `!`. The same holds for `inputClass` and
   * `listboxClass`.
   */
  class?: string
  /** Utilities for the search input, appended after its own; see {@link ComboboxProps.class}. */
  inputClass?: string
  /** Utilities for the popup listbox, appended after its own; see {@link ComboboxProps.class}. */
  listboxClass?: string
}

/**
 * How the combobox is named. One of the two is needed: an unnamed combobox is a broken control for
 * assistive tech, and the component cannot invent a name for itself.
 *
 * `ariaLabel` is for a name with no visible text. `aria-labelledby` points at the caller's own
 * `<label id>` and is what a visible label wants — with `id`, that is the full "`<label for>` plus
 * `aria-labelledby`" pairing, which is also how `crud`'s field rows name their controls.
 */
export interface ComboboxNamingProps {
  /** Accessible name of the input and the listbox. Either this or `aria-labelledby` is required. */
  ariaLabel?: string
  /** `id` of the element that names the combobox, typically the caller's visible `<label>`. */
  "aria-labelledby"?: string
}

/**
 * Chevron of the search input.
 *
 * `aria-hidden` because the input already announces itself as a combobox; the glyph adds nothing
 * for assistive tech.
 */
function Chevron() {
  return (
    <svg
      class="size-4 shrink-0 text-placeholder"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
    </svg>
  )
}

/**
 * The English words of `Combobox`, each one a prop of its own; `count` is the default
 * {@link ComboboxProps.countMessage}, `"1 match"`, `"12 matches"`. Unexported, like
 * {@link itemIndex}: a default string belongs to the component rather than to a caller.
 */
const COMBOBOX_LABELS = {
  placeholder: "Choose…",
  empty: "No matches",
  count: (count: number) => count === 1 ? "1 match" : `${count} matches`,
  loading: "Loading…",
  clear: "Clear selection",
  required: "Choose an option",
  create: (query: string) => `Create “${query}”`,
  createOnly: (query: string) => `No matches. You can create “${query}”.`,
  createError: (query: string) => `Couldn't create “${query}”. Try again.`,
  inGroup: (label: string, group: string) => `${label} (${group})`,
}

/**
 * Searchable single-select: a text input filtering a `role="listbox"` of options.
 *
 * The ARIA combobox pattern, hand-written: `role="combobox"` on the input with `aria-expanded`,
 * `aria-controls` and `aria-activedescendant`, `role="listbox"` on the popup and `role="option"`
 * with `aria-selected` on each row. Focus never leaves the input — the highlight is announced
 * through `aria-activedescendant`, which is why the options are not focusable themselves.
 *
 * Everything the component knows arrives as a prop and selection leaves through `onChange`; the
 * only state inside is visual (open-or-not, the draft query, the highlighted index). Its rules live
 * in {@link nextComboboxState} and {@link filterItems}, exported and testable without a DOM.
 *
 * The item list is indexed once per render ({@link itemIndex}), so asking which row is the selected
 * one is a lookup per row rather than a scan of `items` per row.
 *
 * ```tsx
 * <Combobox
 *   items={["BTC", "ETH", "USD"]}
 *   value={coin}
 *   onChange={(next) => coin = next}
 *   placeholder="Select a coin…"
 * />
 * ```
 *
 * The popup shell is in the markup at all times, marked `hidden` when closed, so even the
 * closed-state output carries `aria-controls`; options are grouped and rendered only while open,
 * and filtering runs while open or while closed with a non-empty `query` (`hasText`) for
 * live-region announcements.
 *
 * The highlight belongs to the keyboard. Arrow keys move it, the list scrolls to follow it, and no
 * pointer handler writes it — a `mouseenter` that moved `aria-activedescendant` would drag a screen
 * reader's reading position around with a pointer its user is not holding. The row under the
 * pointer is still painted, in CSS, which announces nothing. The one thing that highlights a row
 * without a key press is options arriving under an open, empty popup: a list that lands with
 * nothing highlighted would leave `Enter` doing nothing until an arrow key was pressed.
 *
 * One live region is rendered with the field and never taken away — on the server too — and the
 * answers go into it: the count of matching options while a query is narrowing the list, the empty
 * message when the query leaves nothing. Assistive technology announces a *change* to a region it
 * is already watching and commonly says nothing about a region that arrives with its message
 * already inside it, so a region created together with its text announces nothing. Empty it has no
 * box, and it sits inside this component's own root, so a host's `flex` or `grid` container never
 * spaces a child it cannot see.
 *
 * `aria-describedby` points the input at that region while the empty message is what it holds, and
 * never while the count is: the message is a standing fact a reader should be told on focus, and a
 * count is about the last keystroke rather than about the field.
 *
 * A caller that fetches options per query passes `loading` while the fetch is in flight: the region
 * then says the loading message instead of "No matches", and changes to the count or the empty
 * message once `loading` goes back to `false`.
 *
 * Every string it shows is a prop with an English default: `placeholder` (`"Choose…"`),
 * `emptyMessage` (`"No matches"`), `countMessage` (`"12 matches"`), `loadingMessage`
 * (`"Loading…"`) and `clearLabel` (`"Clear selection"`). Pass your own to translate them or to
 * say something the default cannot.
 *
 * It has no `name` and posts nothing in a form: read its value from the caller's own state, not
 * from the form's data.
 */
export function Combobox<T>(props: ComboboxProps<T>): JSX.Element {
  const {
    items,
    value = null,
    onChange,
    getLabel,
    filter,
    aliasesOf,
    groupOf,
    isGroupLead,
    onCreate,
    renderOption,
    isItemDisabled,
    disabled = false,
    start,
    loading = false,
    ariaLabel,
    "aria-labelledby": ariaLabelledBy,
    showClearButton = true,
    query: controlledQuery,
    onQueryChange,
    required = false,
    "aria-invalid": callerInvalid,
  } = props
  const text = useLabels("Combobox", COMBOBOX_LABELS, {
    placeholder: props.placeholder,
    count: props.countMessage,
    loading: props.loadingMessage,
    clear: props.clearLabel,
    required: props.requiredMessage,
    create: props.createLabel,
    createOnly: props.createOnlyMessage,
    createError: props.createErrorMessage,
    inGroup: props.groupedLabel,
  }, {
    count: ["count"],
    create: ["query"],
    createOnly: ["query"],
    createError: ["query"],
    inGroup: ["label", "group"],
  })
  const emptyMessage = props.emptyMessage ?? text.empty
  const requiredMessage = text.required
  const generatedId = useId()
  const id = props.id ?? generatedId
  const rootRef = useRef<HTMLDivElement>(null)
  const fieldRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const messageRef = useRef<HTMLParagraphElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  /** Whether the last render had nothing to show, so the next one can tell arrival from a change. */
  const wasEmpty = useRef(true)
  /** Whether the open list has already shown a highlight, so the next one is a move, not an open. */
  const followed = useRef(false)
  const latestOnChange = useRef(onChange)
  latestOnChange.current = onChange
  const draftQuery = useSignal("")
  const isOpen = useSignal(false)
  const autoOpensUp = useSignal(false)
  const activeIndex = useSignal(-1)
  /** Identity of the current Create attempt, invalidated when disabled, superseded or unmounted. */
  const pendingCreate = useSignal<symbol | null>(null)
  const creating = pendingCreate.value !== null
  /** The failed create's message, shown under the field until the next keystroke. */
  const createError = useSignal<string | null>(null)
  const getText = getLabel ?? defaultGetLabel
  const isDisabled = (item: T) => isItemDisabled?.(item) === true

  const draft = disabled ? "" : controlledQuery ?? draftQuery.value
  /** The list for any query, through the caller's `filter` when given: what the input handler needs. */
  const visibleItems = (text: string) =>
    filter ? filter(items, text) : filterItems(items, text, getText, aliasesOf)
  /** Whether a query gets the Create row: a create handler, and no item already called that. */
  const offersCreate = (text: string) => {
    const wanted = fold(text.trim())
    return onCreate !== undefined && wanted !== "" &&
      !items.some((item) => fold(getText(item).trim()) === wanted)
  }
  // While an input method composes, the list stays filtered by the text from before it began.
  const query = useComposedQuery(inputRef, draft, (text) => onTyped(text))
  /** A section's lead precedes its members even when only a member matched the query. */
  const rowsOf = ({ lead, items }: ComboboxSection<T>): T[] =>
    lead === undefined ? items : [lead, ...items]
  const sectionsFor = (list: readonly T[]) => comboboxSections(list, items, groupOf, isGroupLead)
  const hasText = draft.length > 0
  const needsVisible = isOpen.value || hasText
  const visible = needsVisible ? visibleItems(query) : []
  const sections = isOpen.value ? sectionsFor(visible) : []
  const rows = isOpen.value ? sections.flatMap(rowsOf) : []
  const creates = needsVisible && !disabled && !loading && offersCreate(query)
  const rowCount = rows.length + (creates ? 1 : 0)
  const trimmedQuery = query.trim()
  const listboxId = comboboxListboxId(id)
  const statusId = `${id}-status`
  const errorId = `${id}-error`
  // One pass over `items` per render, and then the selection tests below cost a lookup each. Rebuilt
  // rather than memoised on `items` on purpose: a caller that mutates its list in place keeps the
  // same array reference, and a cached index would then answer with the stale positions — a wrong
  // selection is worse than the O(n) walk that a render already does over the same array.
  const positions = itemIndex(items)
  const selectedIndex = selectionIndex(positions, value)
  const hasSelection = selectedIndex >= 0
  const content = needsVisible
    ? listboxContent(visible, query, emptyMessage)
    : { options: [], emptyMessage: undefined }
  // "No matches" is an answer, and an answer needs a question. A combobox nobody has opened and
  // nobody has typed in has asked nothing, so it says nothing — which is the whole of the defect
  // this guards: with an empty `items` list, a page whose options are still arriving over the
  // network used to render and announce "No matches" on a control nobody had touched. Open, or
  // with a query in it, the message is the honest answer to a real question and is shown.
  //
  // A fetch in flight is not an answer either. An empty list while the caller is still loading
  // says nothing about the query, and saying "No matches" then — shown, and spoken by the region
  // below — is a claim the results contradict a moment later, on every keystroke of a search that
  // fetches per keystroke. So loading takes the empty message's place, under the same question.
  const answersLoading = loading && (isOpen.value || hasText)
  // With a Create row on offer, "No matches" would read as a dead end, so the region says what the
  // row offers instead, and nothing visible repeats it.
  const answersCreateOnly = creates && visible.length === 0
  const answersEmpty = !loading && !answersCreateOnly && content.emptyMessage !== undefined &&
    (isOpen.value || hasText)
  // The count answers one question — "what did my typing leave?" — so it is narrower than the
  // message above on purpose: opening the list is answered by the list itself, which a reader
  // announces along with the highlighted row, and a count repeated on every open would be noise
  // over the top of it. Nothing to count is not a count of nothing: an empty result is the empty
  // message's job, and announcing both would say the same thing twice.
  // Not while loading: the rows on screen are the last query's, so their count is stale news.
  const announcesCount = !loading && hasText && visible.length > 0
  /**
   * The highlight, clamped to the list that is actually on screen.
   *
   * A highlight cannot outlive the row it names. The list can shrink under an open popup at any
   * time — options taken away by a caller that re-fetches them, a list of twenty-seven replaced by
   * one of three — and `aria-activedescendant` would then point at an element that is no longer in
   * the document: not a degraded announcement but an invalid one, a reading position inside a list
   * with no such row, on a field that may be saying there is nothing to match at the same moment.
   *
   * Clamped here rather than written back into the signal, because every reader takes this value:
   * the pointer the input carries, the row that paints itself active, and the key handler's idea of
   * where the highlight is. Writing it back would cost a second render to settle a number nothing
   * reads.
   *
   * So a highlight is suspended rather than thrown away: shrink the list under it and the highlight
   * goes, grow the list back and it returns to the row it was on, because the position was kept
   * while only the value anything reads was clamped. That is the better of the two behaviours for a
   * list that is being re-fetched, and it is the one to keep in mind when reading the effects
   * below — none of them fires on the way down, because there is nothing for them to do.
   */
  const active = activeIndex.value >= rowCount ? -1 : activeIndex.value
  const named = naming(props)
  const missing = required && !hasSelection

  // The browser's own validation carries the rule, as it does for a native `required`: while a
  // required field has nothing chosen, the form does not submit and the browser shows the message.
  useEffect(() => {
    inputRef.current?.setCustomValidity(missing ? requiredMessage : "")
  }, [missing, requiredMessage])

  /**
   * Highlight the first usable row when options arrive under an open, empty popup.
   *
   * This is the case the silence rule above exists for, seen from the other side: a field opened
   * while its options are still on their way has nothing to highlight, and when the list lands
   * nothing would highlight it. The popup would then show rows with no `aria-activedescendant`,
   * so a screen reader would be told nothing arrived and `Enter` would do nothing until the user
   * pressed an arrow key.
   *
   * It fires only on the list going from empty to filled, which is what keeps it from fighting the
   * user. A highlight that is already somewhere is left alone, `Alt`+`ArrowDown` — the key that
   * deliberately clears the highlight — changes no length so this never runs after it, and a
   * caller swapping one non-empty list for another does not move a highlight either.
   *
   * The way back needs nothing here: a list that empties again leaves the highlight past the end
   * of what is on screen, and `active` above is clamped for exactly that.
   */
  useEffect(() => {
    if (!isOpen.value) {
      wasEmpty.current = items.length === 0
      return
    }
    const empty = rows.length === 0
    const arrived = wasEmpty.current && !empty
    wasEmpty.current = empty
    if (!arrived || active >= 0) return
    activeIndex.value = openingState(items, selectedIndex, rows, isDisabled).activeIndex
  }, [isOpen.value, rows.length, items.length])

  /**
   * Keep the highlighted option on screen.
   *
   * The popup is a fixed-height scroller, so a few `ArrowDown`s walk the highlight off the bottom
   * of it and the arrow keys go on moving something nobody can see — which makes them useless on
   * any list longer than the box. The row is found by the id `aria-activedescendant` names, so no
   * second lookup can disagree with the highlight, and group wrappers do not shift it.
   *
   * The popup scrolls only as much as it must: a row already in view is not scrolled to, so
   * opening a list whose selection is visible does not jerk it, and the list scrolls by exactly
   * the part of the row that went past the edge.
   *
   * The first highlight after opening scrolls the popup alone. `scrollIntoView` also scrolls every
   * scrollable ancestor, and a list that hangs past a `Modal`'s bottom would scroll the dialog on
   * open and hide its title and buttons. Every later move does call it, after the popup is
   * scrolled, so it moves only the ancestors and only by the overflow: otherwise the arrow keys walk
   * the highlight onto rows the dialog cuts off.
   */
  useEffect(() => {
    const list = listRef.current
    if (!isOpen.value) followed.current = false
    if (!isOpen.value || active < 0 || !list) return
    const row = list.querySelector(`[id="${comboboxOptionId(id, active)}"]`)
    if (!row) return
    const top = list.getBoundingClientRect().top + list.clientTop
    const bottom = top + list.clientHeight
    const shown = row.getBoundingClientRect()
    if (shown.top < top) list.scrollTop -= top - shown.top
    else if (shown.bottom > bottom) list.scrollTop += shown.bottom - bottom
    if (followed.current) row.scrollIntoView({ block: "nearest" })
    followed.current = true
  }, [isOpen.value, active])

  const setQuery = (next: string) => {
    draftQuery.value = next
    onQueryChange?.(next)
  }

  /**
   * Follow a finished keystroke: the list is re-read, so the highlight starts over on the first
   * item the new query still leaves. Without this, Enter right after typing would select nothing.
   */
  const onTyped = (text: string) => {
    if (disabled) return
    setQuery(text)
    createError.value = null
    pendingCreate.value = null
    const remaining = visibleItems(text)
    const best = typingState(remaining, isDisabled).activeIndex
    const textRows = sectionsFor(remaining).flatMap(rowsOf)
    // The best match, wherever its group put it; else the Create row, when it is all there is.
    const highlight = best >= 0
      ? textRows.indexOf(remaining[best])
      : !loading && offersCreate(text)
      ? textRows.length
      : -1
    apply({ isOpen: true, activeIndex: highlight })
  }

  /**
   * Apply a state the pure functions decided.
   *
   * Closing drops the query with the list, whichever way it closes (a key, a blur, an outside
   * click, a pick): a closed combobox displays its selection, so a kept-but-invisible draft would
   * only be a trap, and the status region would go on answering it with "No matches". A controlled
   * query belongs to the caller and is left where it is, as `openList` leaves it: telling a
   * server-search caller `""` on every blur made it fetch the whole list again.
   */
  const apply = (state: ComboboxState) => {
    const drops = controlledQuery === undefined && draftQuery.peek() !== ""
    if (!state.isOpen && isOpen.value && drops) setQuery("")
    isOpen.value = state.isOpen
    activeIndex.value = state.activeIndex
  }

  const close = () => apply({ isOpen: false, activeIndex: -1 })
  const handleBlur = ({ relatedTarget }: FocusEvent) => {
    const input = inputRef.current
    if (!input || input.disabled || relatedTarget === messageRef.current) return
    if (leavesCombobox(input, relatedTarget as Node | null)) close()
  }
  // Disabling cancels the interaction without asking a search caller to fetch again.
  useLayoutEffect(() => {
    if (!disabled) return
    isOpen.value = false
    activeIndex.value = -1
    draftQuery.value = ""
    createError.value = null
    pendingCreate.value = null
  }, [disabled])
  useEffect(() => () => {
    pendingCreate.value = null
  }, [])
  // Runs once, after hydration. Preact does not overwrite an input's `value` while hydrating, so
  // text typed before the bundle ran is still in the field and unknown to `draft`. Take it as a
  // keystroke. Unfocused, it stays as the draft, but only while no selection hides it.
  useEffect(() => {
    const text = inputRef.current?.value ?? ""
    if (disabled || controlledQuery !== undefined || text === inputValue) return
    if (document.activeElement === inputRef.current) onTyped(text)
    else if (!hasSelection) setQuery(text)
  }, [])
  useDismiss(rootRef, isOpen.value, close)

  /**
   * Open the list and put the highlight where a fresh list belongs.
   *
   * Opening drops an abandoned draft query, which is what lets a closed combobox display its
   * selection and then empty itself for typing: the caller's `value` is the closed-state text, the
   * draft is the open-state text, and they never fight over the input. A controlled query belongs to
   * the caller, so it is left where it is.
   *
   * The highlight is placed against the list the popup is **about to** render, not the one the
   * render before it left behind. Dropping the query widens the list, and highlighting against the
   * narrow one put the highlight on whichever row happened to sit at that index in the wide one:
   * abandon a search, come back, and the list opened with a row highlighted that the query it no
   * longer has had chosen.
   */
  const openList = () => {
    const clears = controlledQuery === undefined && !isOpen.value
    if (clears) setQuery("")
    const options = !isOpen.value
      ? sectionsFor(visibleItems(clears ? "" : query)).flatMap(rowsOf)
      : rows
    apply(openingState(items, selectedIndex, options, isDisabled))
  }

  const select = (item: T) => {
    createError.value = null
    pendingCreate.value = null
    onChange(item)
    close()
  }

  /**
   * Hand the trimmed query to `onCreate`, and choose what it returns.
   *
   * A pending promise blocks a second press, so one `Enter` held down creates one item. Picking an
   * item, clearing, typing, disabling or unmounting invalidates the pending attempt so its late
   * result is ignored. A failure, thrown or rejected, closes the list but keeps the query in the
   * field, so the person sees what failed, and `ArrowDown` then `Enter` retries it. A create that
   * succeeds, a clear, or a chosen item clears the error.
   */
  const create = async () => {
    if (!onCreate || pendingCreate.peek()) return
    const wanted = trimmedQuery
    const fail = () => {
      createError.value = text.createError(wanted)
      isOpen.value = false
      activeIndex.value = -1
    }
    let result: T | void | Promise<T | void>
    try {
      result = onCreate(wanted)
    } catch {
      return fail()
    }
    if (result instanceof Promise) {
      const attempt = Symbol()
      pendingCreate.value = attempt
      try {
        result = await result
      } catch {
        if (pendingCreate.peek() === attempt) {
          pendingCreate.value = null
          fail()
        }
        return
      }
      if (pendingCreate.peek() !== attempt) return
      pendingCreate.value = null
    }
    createError.value = null
    if (result !== undefined) latestOnChange.current(result as T)
    close()
  }

  /** Whether a key types one character into a closed field that shows the selection's label. */
  const replacesLabel = (event: JSX.TargetedKeyboardEvent<HTMLInputElement>) =>
    event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey &&
    !isOpen.value && createError.value === null && hasSelection

  const handleKeyDown = (event: JSX.TargetedKeyboardEvent<HTMLInputElement>) => {
    // An input method confirms or cancels a word with Enter and Escape; the word is not finished.
    if (isImeKeyPress(event)) return
    const message = messageRef.current
    if (event.key === "Tab" && !event.shiftKey && message?.tabIndex === 0) {
      event.preventDefault()
      message.focus()
      return
    }
    // A closed field shows the chosen item's label, which is not a query. The first character
    // typed into it replaces that label, as in the native pattern, instead of appending to it.
    if (replacesLabel(event)) event.currentTarget.select()
    const key = comboboxKey(event)
    if (key === undefined) return
    const needsKeyRows = isOpen.value || key === "ArrowDown" || key === "ArrowUp"
    const keyRows = isOpen.value
      ? rows
      : needsKeyRows
      ? sectionsFor(visibleItems(query)).flatMap(rowsOf)
      : []
    const keyCreates = isOpen.value
      ? creates
      : needsKeyRows && !disabled && !loading && offersCreate(query)
    const keyCreateIndex = keyRows.length
    const keyRowCount = keyRows.length + (keyCreates ? 1 : 0)
    const action = comboboxKeyAction(
      key,
      {
        activeIndex: active,
        isOpen: isOpen.value,
      },
      keyRowCount,
      (index) => index < keyRows.length && isDisabled(keyRows[index]),
    )
    if (action.preventDefault) event.preventDefault()
    if (action.stopPropagation) event.stopPropagation()
    if (action.select >= 0) {
      if (keyCreates && action.select === keyCreateIndex) {
        void create()
        return
      }
      const item = keyRows[action.select]
      if (item !== undefined && !isDisabled(item)) select(item)
      return
    }
    apply(action.state)
  }

  /** How the closed field reads an item: a group member names its group, `"Eating out (Food)"`. */
  const closedText = (item: T) => {
    const group = groupOf?.(item)
    if (!group || isGroupLead?.(item)) return getText(item)
    return text.inGroup(getText(item), group.label)
  }

  // Closed and not being searched: the input shows the selection. Open or mid-query: it shows the
  // query, because that is what those characters are for.
  // A failed create keeps its query on show, so the error under the field names what is in it.
  // An open list with no row to draw shows its message in the panel the rows would fill, so "No
  // matches" and "Loading…" look like the list's other states. The empty listbox is hidden then,
  // else its border drew a bare line under the field.
  const messageInPanel = isOpen.value && rowCount === 0
  // Measured before the browser paints the opened panel, so an upward list is never drawn
  // downward first. Measures the input wrapper rather than `rootRef` so a visible `createError`
  // below the field never skews the flip decision.
  useLayoutEffect(() => {
    if (!isOpen.value) {
      autoOpensUp.value = false
      listRef.current?.removeAttribute("data-opens-up")
      messageRef.current?.removeAttribute("data-opens-up")
      return
    }
    const field = fieldRef.current
    const panel = messageInPanel ? messageRef.current : listRef.current
    if (!field || !panel) {
      autoOpensUp.value = false
      return
    }
    const { style } = panel
    const cell = "showPopover" in panel && field.closest("td, th")
    const lift = cell && /auto|scroll/.test(getComputedStyle(cell).overflow)
    if (lift) {
      // Keep the list and its live messages in the same DOM tree, outside the cell's clip.
      style.cssText = `position:fixed;inset:auto;margin:0;color:${getComputedStyle(panel).color}`
      panel.popover = "manual"
      panel.showPopover()
    }
    const anchor = field.getBoundingClientRect()
    if (lift) style.width = `${anchor.width}px`
    const bottom = viewportBottom()
    const height = panel.offsetHeight
    const below = bottom - anchor.bottom
    const gap = 4 // The listbox's mt-1 / mb-1.
    const up = lift
      ? height + gap > below && anchor.top > below
      : dropdownOpensUp(anchor, height, bottom)
    autoOpensUp.value = up
    // Marked now, not by the render this write sets off, so effects read the final placement.
    panel.toggleAttribute("data-opens-up", up)
    if (!lift) return

    // When neither side fits, scroll the roomier side.
    const room = Math.max(0, (up ? anchor.top : below) - gap)
    if (messageInPanel || height > room) {
      style.maxHeight = `${room}px`
      style.overflowY = "auto"
    }
    style.left = `${anchor.left}px`
    style[up ? "bottom" : "top"] = `${(up ? innerHeight - anchor.top : anchor.bottom) + gap}px`
    const dismissIfMoved = () => {
      const current = field.getBoundingClientRect()
      if (current.top !== anchor.top || current.left !== anchor.left) close()
    }
    const viewport = globalThis
    viewport.addEventListener("scroll", dismissIfMoved, true)
    viewport.addEventListener("resize", close)
    return () => {
      viewport.removeEventListener("scroll", dismissIfMoved, true)
      viewport.removeEventListener("resize", close)
      panel.removeAttribute("popover")
      panel.removeAttribute("style")
    }
  }, [isOpen.value, messageInPanel, answersLoading, answersEmpty, rows.length, creates])

  // The message can grow with each keystroke without changing the panel's position.
  useLayoutEffect(() => {
    const message = messageRef.current
    if (message?.popover && message.scrollHeight > message.clientHeight) message.tabIndex = 0
    else message?.removeAttribute("tabindex")
  })

  const messageClass = join(
    "px-3 py-2 text-center text-sm text-muted focus:outline-2 focus:-outline-offset-4",
    messageInPanel && listboxPanelClass(autoOpensUp.value),
  )

  const searching = isOpen.value || createError.value !== null
  const showStart = Boolean(start) && hasSelection && !searching
  const inputValue = searching ? draft : hasSelection ? closedText(items[selectedIndex]) : draft

  return (
    <div class={join("relative", props.class)} ref={rootRef}>
      <div ref={fieldRef} class={join("relative flex items-center", disabled && "opacity-50")}>
        {showStart && (
          <span
            class="pointer-events-none absolute start-3 size-4 text-muted"
            inert
            aria-hidden="true"
          >
            {start}
          </span>
        )}
        <input
          ref={inputRef}
          id={id}
          class={join(
            "pc-input font-normal tracking-normal disabled:cursor-not-allowed",
            showClearButton ? "pe-16" : "pe-8",
            showStart && "ps-8",
            props.inputClass,
          )}
          disabled={disabled}
          type="text"
          role="combobox"
          value={inputValue}
          placeholder={text.placeholder}
          autofocus={props.autoFocus}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          // Described by the region while the empty message is what it holds, and never while the
          // count is. The two are different kinds of sentence. "No matches" is a standing fact
          // about the field and stays true for as long as it is on screen, so a reader coming to
          // the field — tabbing into a server-filtered one that was rendered with a query matching
          // nothing, say — should be told it: a live region announces a change and says nothing on
          // focus, so without this the field would be silent about a message sitting in plain
          // sight. A count is not a fact about the field but about the last keystroke, and a
          // description is re-read every time the input is announced, so "12 matches" would be
          // spoken as part of the field's identity long after the number was true. Zero matches
          // never carries a count, so while `answersEmpty` holds the region's text is exactly the
          // empty message and nothing else.
          aria-describedby={[
            props["aria-describedby"],
            answersEmpty ? statusId : undefined,
            createError.value !== null ? errorId : undefined,
          ].filter(Boolean).join(" ") || undefined}
          aria-invalid={callerInvalid === true || callerInvalid === "true" ||
              createError.value !== null
            ? true
            : undefined}
          aria-required={required || undefined}
          aria-expanded={isOpen.value}
          aria-controls={listboxId}
          aria-activedescendant={activeDescendant(id, {
            activeIndex: active,
            isOpen: isOpen.value,
          })}
          aria-autocomplete="list"
          autocomplete="off"
          // The input holds an option's label or a search query, never prose: a spell-check
          // underline there only marks codes and names as typos.
          spellcheck={false}
          onInput={(event) => {
            const text = event.currentTarget.value
            if (!isComposingInput(event)) return onTyped(text)
            // A step of a word an input method is still building. The field shows it and the list
            // opens, as for any typing, so a render cannot swap the selection's text back in under
            // the input method; the filter and the highlight wait for the composition to end.
            setQuery(text)
            pendingCreate.value = null
            isOpen.value = true
          }}
          // Focus alone opens nothing, whatever moved it: Tab, `autofocus`, or a form's code that
          // focuses an invalid field after a refused save, where an open list covered the error
          // and emptied the field. A click, typing or an arrow key is the request, as in the ARIA
          // editable combobox examples and a native select.
          onClick={openList}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
        />
        <div class="pointer-events-none absolute inset-y-0 end-1 flex items-center sm:end-3">
          {!disabled && showClearButton && (hasSelection || hasText) && (
            <button
              type="button"
              class="btn-input-icon pointer-events-auto size-11 text-placeholder hover:text-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus sm:size-9"
              aria-label={text.clear}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                createError.value = null
                pendingCreate.value = null
                onChange(null)
                // Clearing is asked for, so it empties a controlled query too; closing would not.
                setQuery("")
                if (isOpen.value) close()
                // The button goes with the selection, so focus would fall to the page. It returns
                // to the input, where focus opens nothing.
                inputRef.current?.focus()
              }}
            >
              <IconXMark class="size-4" />
            </button>
          )}
          <Chevron />
        </div>
      </div>
      <ul
        id={listboxId}
        ref={listRef}
        role="listbox"
        {...(named && { [named]: ariaLabelledBy || ariaLabel })}
        // The `hidden` attribute, not a `hidden` utility: the popup then disappears on markup alone,
        // without the stylesheet, and cannot be shown by a utility the caller adds.
        hidden={!isOpen.value || messageInPanel}
        // Out of the Tab order. Chrome makes a box that scrolls a tab stop, so a list longer than
        // its `max-h-60` took the `Tab` meant for the next control; closing on that blur hid the
        // list, and focus fell to the page body. Focus stays on the input, as the pattern wants.
        tabIndex={-1}
        data-opens-up={(autoOpensUp.value && !messageInPanel) || undefined}
        class={join(listboxClass(autoOpensUp.value), props.listboxClass)}
      >
        {isOpen.value && !messageInPanel && (() => {
          const CreateIcon = creating ? IconSpinner : IconPlus
          const createIndex = rows.length
          let cursor = 0
          const option = (
            item: T,
            index: number,
            look: { lead: boolean; indent: boolean },
          ) => {
            // A lookup, not a scan: reading `items` per row is what made this loop quadratic.
            const selected = positions.get(item) === selectedIndex
            const isActive = index === active
            const itemDisabled = isDisabled(item)
            return (
              <li
                key={`${index}-${getText(item)}`}
                id={comboboxOptionId(id, index)}
                role="option"
                aria-selected={selected}
                aria-disabled={itemDisabled || undefined}
                data-active={isActive || undefined}
                class={listboxOptionClass({
                  active: isActive,
                  selected,
                  disabled: itemDisabled,
                  ...look,
                })}
                onMouseDown={(event) => event.preventDefault()}
                // No pointer handler moves the highlight. `aria-activedescendant` is where a screen
                // reader is reading, and writing it from a `mouseenter` drags that reading around
                // with a pointer its user is not holding. The row under the pointer still lights up
                // — `hover:bg-hover` in the base classes does that, in CSS, announcing nothing.
                onClick={() => {
                  if (!itemDisabled) select(item)
                }}
              >
                {renderOption ? renderOption(item, { selected, active: isActive }) : getText(item)}
              </li>
            )
          }
          return (
            <>
              {sections.map((section, sectionIndex) => {
                const first = cursor
                const lead = section.lead
                const sectionItems = rowsOf(section)
                cursor += sectionItems.length
                const drawn = sectionItems.map((item, offset) =>
                  option(item, first + offset, {
                    lead: lead !== undefined && offset === 0,
                    indent: lead !== undefined && offset > 0,
                  })
                )
                if (!section.group) return drawn
                const headingId = `${id}-group-${sectionIndex}`
                const hasTopDivider = sectionIndex > 0
                const hasBottomDivider = sections[sectionIndex + 1] !== undefined &&
                  !sections[sectionIndex + 1].group
                return (
                  // `role="none"` keeps the `<li>` out of the tree, so the listbox owns the group.
                  <li
                    key={`group-${section.group.id}`}
                    role="none"
                    class={join(
                      hasTopDivider && "border-t",
                      hasBottomDivider && "border-b",
                      (hasTopDivider || hasBottomDivider) && "border-subtle",
                    ) || undefined}
                  >
                    <ul
                      role="group"
                      aria-labelledby={lead === undefined ? headingId : comboboxOptionId(id, first)}
                    >
                      {lead === undefined && (
                        <li id={headingId} role="presentation" class={listboxHeadingClasses}>
                          {section.group.label}
                        </li>
                      )}
                      {drawn}
                    </ul>
                  </li>
                )
              })}
              {creates && (
                <li
                  key="create"
                  id={comboboxOptionId(id, createIndex)}
                  role="option"
                  aria-selected={false}
                  aria-disabled={creating || undefined}
                  aria-busy={creating || undefined}
                  data-active={active === createIndex || undefined}
                  class={listboxOptionClass({
                    active: active === createIndex,
                    selected: false,
                    disabled: creating,
                  })}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => void create()}
                >
                  <CreateIcon class="size-4 shrink-0 text-muted" />
                  <span class="min-w-0">{text.create(trimmedQuery)}</span>
                </li>
              )}
            </>
          )
        })()}
      </ul>
      {
        /*
        The live region, rendered on every render and empty until the field has been used.

        It is the container rather than a hidden element beside the message, which is the shape
        `Toastr` and `SWUpdater` settled on: the message is written once, so the visible text and
        the announced text cannot drift apart, and there is no second copy for a reader to meet
        twice while browsing. The count has no visible counterpart, so that one is `sr-only` — the
        rows it counts are already on screen for anyone who can see them.

        Both live outside the `role="listbox"`: a listbox's children must be `option` or `group`,
        so a message row inside it is an `aria-required-children` violation.

        Empty, the region is an ordinary in-flow element with no class, no padding, no border and
        no minimum height, so it is zero pixels tall. It is a child of this component's own root —
        a plain block container — rather than of the host's, which is what keeps a host's `flex` or
        `grid` gap from being charged for an element nobody can see.

        `aria-atomic` is written out although `role="status"` implies it, so the next person reads
        the intent: a reader announces the whole sentence rather than the one text node that
        changed.
      */
      }
      <div id={statusId} role="status" aria-live="polite" aria-atomic="true">
        {(answersLoading || answersEmpty) && (
          <p
            ref={messageRef}
            data-opens-up={autoOpensUp.value || undefined}
            class={messageClass}
            onBlur={handleBlur}
            onKeyDown={(event) => {
              const escape = event.key === "Escape"
              if (escape || (event.key === "Tab" && event.shiftKey)) {
                event.preventDefault()
                event.stopPropagation()
                inputRef.current?.focus()
                if (escape) close()
              }
            }}
          >
            {answersLoading ? text.loading : content.emptyMessage}
          </p>
        )}
        {announcesCount && <span class="sr-only">{text.count(visible.length)}</span>}
        {answersCreateOnly && <span class="sr-only">{text.createOnly(trimmedQuery)}</span>}
      </div>
      {createError.value !== null && (
        <p id={errorId} role="alert" class="mt-2 text-sm text-danger">{createError.value}</p>
      )}
    </div>
  )
}
