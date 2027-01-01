import { cn } from "@spy4x/preact-cn"
import {
  IconArrowDown,
  IconArrowUp,
  IconChevronDown,
  IconSearch,
  IconXMark,
} from "@spy4x/preact-icons"
import { type Signal, useSignal } from "@preact/signals"
import type { ComponentChildren, JSX, RefObject } from "preact"
import { useEffect, useId, useLayoutEffect, useRef } from "preact/hooks"
import { badgeClasses } from "./badge.tsx"
import { isolate } from "./bdi.tsx"
import { matchesQuery } from "./combobox.tsx"
import { isComposingInput } from "./composed-query.ts"
import { DateRangePicker, type DateRangePickerProps } from "./date-range-picker.tsx"
import { Dropdown, DropdownItem } from "./dropdown.tsx"
import { HotkeyHint } from "./hotkey-hint.tsx"
import { ariaKeyShortcuts, useApplePlatform } from "./hotkeys.ts"
import { isImeKeyPress } from "./ime.ts"
import type { KbdLabels } from "./kbd-keys.tsx"
import { SCROLL_FADE, useScrollFade } from "./scroll-fade.ts"
import { ToggleChips, toggleChipSelection } from "./toggle-chips.tsx"
import { translate, useLabels, useT } from "./i18n.tsx"

/** One choice of a {@link FilterBarMenu}. */
export interface FilterBarOption {
  /** What the menu's `value` and `onChange` carry for this choice. Unique within the menu. */
  value: string
  /** The choice's visible text, also used in the trigger and the chip. */
  label: string
  /** How many rows this choice would show, drawn muted at the item's right edge. */
  count?: number
}

interface FilterBarMenuBase {
  /** Unique within the bar. */
  id: string
  /** The trigger's text with nothing chosen, and the menu's name, such as `"Tags"`. */
  label: string
  /** What a chip says before the choice, such as `"Tag"` in "Tag: Design". Defaults to `label`. */
  chipLabel?: string
  options: FilterBarOption[]
  /**
   * The trigger's accessible name while something is chosen; the trigger itself keeps showing
   * `label` and a count. Defaults to {@link filterTriggerLabel}: "Tags: Design" for one choice,
   * "Tags: 3" for several.
   */
  activeLabel?: (chosen: FilterBarOption[]) => string
  /**
   * Drawn at the top of the menu, above the choices and a divider, such as an "Any of these tags /
   * All of these tags" switch. Pass `DropdownItem`s with `checked` and `keepOpen` inside a
   * `<div role="group" aria-label="…">`, so the arrow keys reach them and the menu stays open.
   * With `headerLabel`, pass the items alone: the bar wraps them in that group itself.
   */
  header?: ComponentChildren
  /**
   * A visible heading over `header`, such as `"Show notes with"`, which also names the group the
   * bar then wraps `header` in.
   */
  headerLabel?: string
  /**
   * Adds a search field at the top of the menu that narrows `options` by `label`, ignoring case
   * and accents, for a long list such as sixty event kinds. `header` stays, while `anyLabel` hides
   * when the field holds text (so Arrow Down reaches the first match) and returns when the query
   * is empty; the query empties when the menu closes, and a chosen option the query hides still
   * shows in the trigger and its chip.
   */
  searchable?: boolean
  /** The search field's name and placeholder. Defaults to `"Search"`. */
  searchLabel?: string
  /** The line shown while the query matches no option. Defaults to `"No matches"`. */
  noMatchesLabel?: string
}

/** A menu where any number of choices can be on, drawn as boxes; the menu stays open on a choice. */
export interface FilterBarMultipleMenu extends FilterBarMenuBase {
  multiple: true
  /** The chosen values, in the order of `options`. */
  value: string[]
  onChange: (value: string[]) => void
}

/** A menu with at most one choice; choosing closes the menu. */
export interface FilterBarSingleMenu extends FilterBarMenuBase {
  multiple?: false
  /** The chosen value, or `null` for no filter. */
  value: string | null
  onChange: (value: string | null) => void
  /** Text of a first item that clears the filter, such as `"Anyone"`. Left out, there is none. */
  anyLabel?: string
}

/** One filter menu of a {@link FilterBar}: one shape per `multiple`. */
export type FilterBarMenu = FilterBarMultipleMenu | FilterBarSingleMenu

/** A one-tap filter of a {@link FilterBar}, such as "Created by me". */
export interface FilterBarToggle {
  /** Unique within the bar. */
  id: string
  /** The chip's text, and its chip's while pressed. */
  label: string
  pressed: boolean
  onChange: (pressed: boolean) => void
}

/**
 * The calendar-day range filter of a {@link FilterBar}: a `DateRangePicker` whose trigger is a chip
 * like a menu's. It takes the picker's props, less those the bar sets itself.
 */
export interface FilterBarDateRange extends
  Omit<
    DateRangePickerProps,
    "withTime" | "class" | "triggerClass" | "panelClass" | "dataE2E"
  > {
  /** Unique within the bar; the trigger's `data-e2e` is `filter-<id>`. */
  id: string
  /**
   * The trigger's text, which stays while a range is set (the chip shows the range), the panel's
   * name unless `labels.menuLabel` is given, and the chip's prefix. Defaults to `"Dates"`.
   */
  label?: string
  /** What the chip says before the range, such as `"Created"`. Defaults to `label`. */
  chipLabel?: string
  /** Takes the range away, from its chip and from "Clear filters" without the bar's `onClear`. */
  onClear: () => void
}

/** The search field of a {@link FilterBar}. */
export interface FilterBarSearch {
  value: string
  /**
   * Called with the field's whole text after each edit or once a composed word is finished.
   * With `delay`, waits for typing to pause. Clearing sends `""` at once.
   */
  onChange: (value: string) => void
  /**
   * Milliseconds to wait after the last keystroke before calling `onChange`, for a list the server
   * searches, such as `300`. The field keeps early edits. Plain Enter and the clear button
   * call `onChange` at once, and a new `value` from outside (Back) replaces the field's text.
   */
  delay?: number
  /** The field's accessible name. Defaults to `"Search"`. */
  label?: string
  /** Defaults to `label`. */
  placeholder?: string
  /** The most characters the field takes, as the input's `maxLength`. Left out, no limit. */
  maxLength?: number
  /**
   * A key the app already binds to focus the field, such as `"/"`. The field shows it while empty
   * (on a device with a fine pointer) and announces it in `aria-keyshortcuts`; it binds nothing.
   */
  hotkeyHint?: string
  /** The words the hint's keys show. */
  kbdLabels?: Partial<KbdLabels>
  /** Name of the clear button. Defaults to `"Clear search"`. */
  clearLabel?: string
}

/** The sort menu of a {@link FilterBar}. */
export interface FilterBarSort {
  /**
   * Shown before the current order from `sm` up, unless the trigger shows a direction's words, and
   * always part of the trigger's name. Defaults to `"Sort by"`.
   */
  label?: string
  options: FilterBarSortOption[]
  value: string
  onChange: (value: string) => void
  /** Which way the list runs. With `onDirectionChange`, an option with `directions` gets an Order group. */
  direction?: SortDirection
  onDirectionChange?: (direction: SortDirection) => void
}

/** Which way a sorted list runs: ascending or descending. */
export type SortDirection = `asc` | `desc`

/** One order of a {@link FilterBarSort}. */
export interface FilterBarSortOption {
  value: string
  label: string
  /**
   * The words of each direction for this order, such as "Newest first" and "Oldest first". The
   * trigger shows the current one after the order and a comma from `sm` up, and an arrow on a phone.
   */
  directions?: Record<SortDirection, string>
}

/** One active filter, drawn as a removable chip under the bar. */
export interface FilterBarChip {
  /** Unique within the bar: the menu or toggle id, and the value for a menu. */
  key: string
  /** The chip's text, such as "Tag: Design". */
  label: string
  /**
   * What the remove button's name says: the chosen thing alone, such as "Design", or, for a toggle
   * and the date range, which mean nothing without their own words, the whole chip.
   */
  valueLabel: string
  /** Takes this one filter away, through its menu's or toggle's `onChange`. */
  remove: () => void
}

/** Props of {@link FilterBar}. */
export interface FilterBarProps {
  search?: FilterBarSearch
  /** One menu button each, in this order, after the search field. */
  filters?: FilterBarMenu[]
  /** A range of days, after the menus. */
  dateRange?: FilterBarDateRange
  /** One pressable chip each, after the menus and the date range. */
  toggles?: FilterBarToggle[]
  /** A menu at the end of the row, pushed right from `sm` up. */
  sort?: FilterBarSort
  /** The muted result count, such as "42 notes", at the end of the chips row; announced politely. */
  count?: ComponentChildren
  /**
   * Clears every filter at once, for "Clear filters": the `clearFilters` of a `useUrlFilters` that
   * holds only the filters, say, which makes it one history entry. Left out, each menu and toggle
   * with a value is cleared in turn through its own `onChange`, and a set date range through its
   * `onClear`, one render apart, so an `onChange` that spreads state its render saw keeps every
   * change. Search and sort are not filters, so the default leaves them as they are.
   */
  onClear?: () => void
  /** Name of the bar, a `search` landmark. Defaults to `"Search and filters"`. */
  label?: string
  /** Name of the toggles' group. Defaults to `"Quick filters"`. */
  togglesLabel?: string
  /** Name of the list of chips. Defaults to `"Active filters"`. */
  chipsLabel?: string
  /** Text of the item that closes a `multiple` menu's sheet on a phone. Defaults to `"Done"`. */
  doneLabel?: string
  /** Text of the button that clears every filter. Defaults to `"Clear filters"`. */
  clearLabel?: string
  /** Name of a chip's remove button. Defaults to `"Remove the Design filter"`. */
  removeLabel?: (chip: FilterBarChip) => string
  class?: string
}

/**
 * The chosen options of a menu, in the order of its `options`.
 *
 * @param menu The menu.
 * @returns Its chosen options; a value no option carries is skipped.
 */
function chosenOptions(menu: FilterBarMenu): FilterBarOption[] {
  const values = menu.multiple ? menu.value : menu.value === null ? [] : [menu.value]
  return menu.options.filter((option) => values.includes(option.value))
}

/**
 * A filter menu trigger's accessible name: its `label` with nothing chosen, "Tags: Design" with one
 * choice, and "Tags: 3" with several. A menu's own `activeLabel` replaces the last two.
 *
 * @param menu The menu.
 * @returns The trigger's accessible name. On screen the trigger shows `label`, and a count badge
 * while something is chosen.
 */
export function filterTriggerLabel(menu: FilterBarMenu): string {
  const chosen = chosenOptions(menu)
  if (chosen.length === 0) return menu.label
  if (menu.activeLabel) return menu.activeLabel(chosen)
  return chosen.length === 1
    ? `${menu.label}: ${chosen[0].label}`
    : `${menu.label}: ${chosen.length}`
}

/**
 * Every active filter as a chip: one per chosen option of each menu, in menu order, then one for a
 * set date range, then one per pressed toggle. Removing a chip calls its menu's `onChange` without
 * that value (or with `null`), the date range's `onClear`, or its toggle's `onChange` with `false`.
 *
 * @param filters The bar's menus.
 * @param toggles The bar's toggles.
 * @param dateRange The bar's date range, if any. Its chip reads "Dates: <range>", with the range in
 * its `formatRange` or as `from → to`.
 * @returns The chips, in the order they are drawn.
 */
export function activeFilterChips(
  filters: readonly FilterBarMenu[],
  toggles: readonly FilterBarToggle[],
  dateRange?: FilterBarDateRange,
): FilterBarChip[] {
  const chips: FilterBarChip[] = []
  for (const menu of filters) {
    const prefix = menu.chipLabel ?? menu.label
    for (const option of chosenOptions(menu)) {
      chips.push({
        key: `${menu.id}:${option.value}`,
        label: `${prefix}: ${option.label}`,
        valueLabel: option.label,
        remove: menu.multiple
          ? () => menu.onChange(menu.value.filter((value) => value !== option.value))
          : () => menu.onChange(null),
      })
    }
  }
  const range = dateRange?.range
  if (dateRange && range) {
    // In its own isolate, the range keeps its order inside a right-to-left label: with no letters
    // in it, "2026-05-01 → 2026-05-07" runs left to right, whole.
    const text = isolate(dateRange.formatRange?.(range) ?? `${range.from} → ${range.to}`)
    const label = `${dateRange.chipLabel ?? dateRange.label ?? FILTER_BAR_DATES}: ${text}`
    chips.push({
      key: dateRange.id,
      label,
      valueLabel: label,
      remove: dateRange.onClear,
    })
  }
  for (const toggle of toggles) {
    if (!toggle.pressed) continue
    chips.push({
      key: toggle.id,
      label: toggle.label,
      valueLabel: toggle.label,
      remove: () => toggle.onChange(false),
    })
  }
  return chips
}

/**
 * The next control the default Clear filters clears: the first menu with a value, in order, then
 * a set date range, then the first pressed toggle. It clears one per render, so a caller whose
 * `onChange` spreads the state its render saw keeps every change.
 *
 * @param filters The bar's menus.
 * @param toggles The bar's toggles.
 * @param last The `key` cleared on the render before, if any.
 * @param dateRange The bar's date range, if any.
 * @returns The control's `key` and its `clear`, or `null` when nothing is on, or when `last` is
 * still on because the caller refused to clear it.
 */
export function nextToClear(
  filters: readonly FilterBarMenu[],
  toggles: readonly FilterBarToggle[],
  last?: string,
  dateRange?: FilterBarDateRange,
): { key: string; clear: () => void } | null {
  const active = [
    ...filters
      .filter((menu) => menu.multiple ? menu.value.length > 0 : menu.value !== null)
      .map((menu) => ({
        key: `menu:${menu.id}`,
        clear: () => menu.multiple ? menu.onChange([]) : menu.onChange(null),
      })),
    ...(dateRange?.range ? [{ key: `date:${dateRange.id}`, clear: dateRange.onClear }] : []),
    ...toggles
      .filter((toggle) => toggle.pressed)
      .map((toggle) => ({ key: `toggle:${toggle.id}`, clear: () => toggle.onChange(false) })),
  ]
  if (active.some((control) => control.key === last)) return null
  return active[0] ?? null
}

/**
 * A chip-shaped trigger, the look of an unpressed `ToggleChips` chip: 44 px tall on a phone, 32 px
 * from `sm` up.
 */
const triggerBase =
  "normal-case shrink-0 gap-1 min-h-11 sm:min-h-8 px-3 cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden"

/**
 * Trigger classes for a menu that is on or off. An active menu keeps its width and is marked by
 * the chips' soft selection tint and an outline in the selection colour, not the accent fill, so
 * it neither wraps the row nor competes with the page's primary button.
 *
 * @param active Whether the menu has a choice.
 * @returns The trigger's class list.
 */
function triggerClasses(active: boolean): string {
  return badgeClasses(
    "neutral",
    "outline",
    cn(
      triggerBase,
      active
        ? "border-selected bg-selected-soft text-selected hover:bg-selected-soft-hover"
        : "bg-surface text-foreground border-subtle hover:bg-hover",
    ),
  )
}

/**
 * The count of an active menu's choices, a small filled pill beside the trigger's label. The digit
 * is drawn from `data-count` by CSS, not as text: the trigger's `aria-label` already says it, and
 * axe cannot decide the contrast of one character, which it leaves as an open result on every
 * scan. The pair is the selection pair a pressed chip uses: about 10.9:1 light and 5.5:1 dark.
 */
const triggerCount =
  "inline-flex min-w-5 items-center justify-center rounded-full bg-selected px-1 text-xs tabular-nums text-selected-foreground after:content-[attr(data-count)]"

/**
 * On a phone the controls row scrolls sideways, which would clip a panel hanging below it, so the
 * panel leaves the row: it is fixed to the bottom of the screen as a sheet, full width, with 44 px
 * rows (every button, link or field inside it, a `header`'s items and the date fields included).
 * From `sm` up it is the ordinary dropdown under its trigger.
 */
const sheetPanel =
  "max-sm:fixed max-sm:inset-x-0 max-sm:w-auto max-sm:max-w-none max-sm:top-auto max-sm:bottom-0 max-sm:z-50 max-sm:m-0 max-sm:max-h-[70dvh] max-sm:overflow-y-auto max-sm:rounded-t-xl max-sm:rounded-b-none max-sm:pb-4 max-sm:whitespace-normal max-sm:[&_button]:min-h-11 max-sm:[&_a]:min-h-11 max-sm:[&_input]:min-h-11 sm:min-w-56"

/**
 * The phone sheet's backdrop: covers the dimmed page behind the sheet so a tap on it closes the
 * sheet without reaching the links or controls underneath. Hidden from `sm` up, where desktop
 * dropdowns keep outside click-through.
 */
const sheetScrim = "fixed inset-0 z-50 bg-scrim sm:hidden"

/**
 * A searchable menu from `sm` up: a steady width while the query narrows the options, and a long
 * list that scrolls under its search field instead of running down the page.
 */
const searchablePanel = "sm:min-w-72 sm:max-w-sm sm:max-h-96 sm:overflow-y-auto"

/** The sheet's visible title, on a phone only: a sheet at the bottom has no trigger beside it. */
function SheetTitle({ children }: { children: string }): JSX.Element {
  return (
    <div aria-hidden="true" class="px-4 pt-4 pb-2 text-sm font-medium text-muted sm:hidden">
      {children}
    </div>
  )
}

/** The divider between a menu's header and its choices. */
const divider = <div role="separator" class="my-1 border-t border-subtle" />

/**
 * A searchable menu's field, drawn as the `Dropdown`'s `panelHeader`: mounted while the menu is
 * open, it empties the query as it unmounts, so the menu reopens with every option. Under it, a
 * polite status line says when nothing matches; it sits outside the menu, which may hold only items.
 *
 * @param props.title The sheet's title on a phone.
 * @param props.query The menu's query, written on every keystroke.
 * @param props.label The field's name and placeholder.
 * @param props.empty The status line's text while nothing matches, else `null`.
 */
function MenuSearch(
  { title, query, label, empty }: {
    title: string
    query: Signal<string>
    label: string
    empty: string | null
  },
): JSX.Element {
  const id = useId()
  useEffect(() => () => {
    query.value = ""
  }, [])
  return (
    <div class="sticky top-0 z-10 bg-surface">
      <SheetTitle>{title}</SheetTitle>
      <div class="relative p-2">
        <label for={id} class="sr-only">{label}</label>
        <IconSearch class="pointer-events-none absolute top-1/2 start-5 size-4 -translate-y-1/2 text-muted" />
        <input
          id={id}
          type="search"
          value={query.value}
          placeholder={label}
          autocomplete="off"
          onInput={(event) => query.value = (event.currentTarget as HTMLInputElement).value}
          class="pc-input h-11 w-full ps-8 text-sm sm:h-8 [&::-webkit-search-cancel-button]:appearance-none"
          data-e2e="filter-menu-search"
        />
      </div>
      <p role="status" class="px-4 pb-2 text-sm text-muted empty:p-0">{empty}</p>
    </div>
  )
}

/**
 * One filter menu: a chip trigger and a `Dropdown` of its choices, boxes when `multiple`. A
 * `multiple` menu ends with a Done item on a phone, where its sheet covers the bar and a reader
 * picking several needs an obvious way out; it is a plain item, so choosing it closes the menu. A
 * `searchable` menu draws only the options its query matches (see `MenuSearch`).
 *
 * @param props.menu The menu.
 * @param props.words The Done item's text, and a searchable menu's default field name and
 * no-matches line.
 */
function FilterMenuButton(
  { menu, words }: {
    menu: FilterBarMenu
    words: { done: string; search: string; noMatches: string }
  },
): JSX.Element {
  const headingId = useId()
  const query = useSignal("")
  const chosen = chosenOptions(menu)
  const active = chosen.length > 0
  const isChosen = (value: string) => chosen.some((option) => option.value === value)
  const choose = (value: string) => {
    if (menu.multiple) {
      menu.onChange(toggleChipSelection(menu.options, menu.value, value))
    } else menu.onChange(value)
  }
  const searching = menu.searchable === true && query.value.trim() !== ""
  const shown = menu.searchable
    ? menu.options.filter((option) => matchesQuery(option, query.value, optionLabel))
    : menu.options
  const empty = shown.length === 0 && searching
  return (
    <Dropdown
      triggerLabel={filterTriggerLabel(menu)}
      trigger={
        <>
          {menu.label}
          {active ? <span class={triggerCount} data-count={chosen.length} /> : null}
          <IconChevronDown class="size-3.5" />
        </>
      }
      triggerClasses={triggerClasses(active)}
      triggerDataE2E={`filter-${menu.id}`}
      containerClasses="shrink-0"
      panelClasses={cn(sheetPanel, menu.searchable && searchablePanel)}
      scrimClasses={sheetScrim}
      horizontal="start"
      menuLabel={menu.label}
      panelHeader={menu.searchable
        ? (
          <MenuSearch
            title={menu.label}
            query={query}
            label={menu.searchLabel ?? words.search}
            empty={empty ? menu.noMatchesLabel ?? words.noMatches : null}
          />
        )
        : undefined}
    >
      {menu.searchable ? null : <SheetTitle>{menu.label}</SheetTitle>}
      {menu.header !== undefined
        ? (
          <>
            {menu.headerLabel === undefined
              ? menu.header
              : (
                <div role="group" aria-labelledby={headingId}>
                  <div id={headingId} class="px-4 pt-2 pb-1 text-xs font-medium text-muted">
                    {menu.headerLabel}
                  </div>
                  {menu.header}
                </div>
              )}
            {divider}
          </>
        )
        : null}
      {!menu.multiple && menu.anyLabel !== undefined && !searching
        ? (
          <DropdownItem
            checked={menu.value === null}
            onClick={() => menu.onChange(null)}
          >
            {menu.anyLabel}
          </DropdownItem>
        )
        : null}
      {shown.map((option) => (
        <DropdownItem
          key={option.value}
          checked={isChosen(option.value)}
          multiple={menu.multiple === true}
          onClick={() => choose(option.value)}
        >
          <span class="min-w-0 flex-1 truncate">{option.label}</span>
          {option.count !== undefined
            ? <span class="ps-4 text-xs text-muted tabular-nums">{option.count}</span>
            : null}
        </DropdownItem>
      ))}
      {menu.multiple
        ? (
          <DropdownItem class="mt-2 justify-center border-t border-subtle font-medium text-foreground sm:hidden">
            {words.done}
          </DropdownItem>
        )
        : null}
    </Dropdown>
  )
}

/** An option's visible text, what a searchable menu's query matches. */
const optionLabel = (option: FilterBarOption) => option.label

/**
 * The date range: a `DateRangePicker` whose trigger is a menu's chip, showing `label` with the
 * active tint while a range is set, and whose panel is a bottom sheet on a phone like a menu's.
 *
 * @param props.dateRange The bar's date range.
 * @param props.label The trigger's text, already defaulted.
 */
function FilterDateRange(
  { dateRange, label }: { dateRange: FilterBarDateRange; label: string },
): JSX.Element {
  const { id, label: _label, chipLabel: _chipLabel, onClear: _onClear, ...picker } = dateRange
  return (
    <DateRangePicker
      {...picker}
      labels={{
        ...picker.labels,
        placeholder: label,
        menuLabel: picker.labels?.menuLabel ?? label,
      }}
      // The trigger keeps the label, as a menu's does: the chip shows the range.
      formatRange={() => label}
      class="shrink-0"
      triggerClass={cn("min-w-0", triggerClasses(picker.range !== null))}
      // `DateRangePicker` uses static downward placement (`mt-2`) or `bottom-full mb-2` when
      // flipped upward on desktop; `sheetPanel` pins the panel to the bottom on `< sm`.
      panelClass={cn("start-0", sheetPanel)}
      scrimClass={sheetScrim}
      dataE2E={`filter-${id}`}
    />
  )
}

/** A pending move of focus after a chip or every chip went: where, and how many chips there were. */
interface Refocus {
  /** The removed chip's index, or `-1` for "Clear filters". */
  index: number
  chips: number
}

/** The English words of `FilterBar`, each one a prop of its own. */
const FILTER_BAR_LABELS = {
  label: "Search and filters",
  togglesLabel: "Quick filters",
  chipsLabel: "Active filters",
  clearLabel: "Clear filters",
  doneLabel: "Done",
}

/** The English default of a date range's `label`. */
const FILTER_BAR_DATES = "Dates"

/**
 * The text a search field shows, and how it reaches `onChange`: at once without a `delay`, after
 * the typing pauses with one. A `value` from outside that differs from the last one sent replaces
 * the text; the echo of what was sent does not, so a slow reply never overwrites newer typing.
 *
 * @param search The bar's search, if any.
 * @param field The search input, including edits made before hydration.
 */
function useSearchText(search: FilterBarSearch | undefined, field: RefObject<HTMLInputElement>) {
  const value = search?.value ?? ""
  const delayed = search?.delay !== undefined
  const enabled = !!search
  const draft = useSignal<string | null>(null)
  const composing = useRef<string | null>(null)
  const finished = useRef<string | null>(null)
  const sent = useRef(value)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // The timer calls the newest `onChange`, so a filter changed during the pause is not undone.
  const latest = useRef(search)
  latest.current = search

  const send = (next: string) => {
    clearTimeout(timer.current)
    composing.current = finished.current = null
    if (latest.current?.delay === undefined) {
      draft.value = null
      return latest.current?.onChange(next)
    }
    draft.value = next
    if (next === sent.current) return
    sent.current = next
    latest.current.onChange(next)
  }
  const type = (next: string) => {
    if (latest.current?.delay === undefined) return send(next)
    draft.value = next
    clearTimeout(timer.current)
    timer.current = setTimeout(() => send(next), latest.current.delay)
  }

  useLayoutEffect(() => {
    // An app that trims the query sends back the text without its edge spaces: keep the typed text.
    if (delayed && (value === sent.current || value === sent.current.trim())) return
    if (enabled && !delayed && (value === finished.current || value === finished.current?.trim())) {
      return
    }
    sent.current = value
    clearTimeout(timer.current)
    composing.current = finished.current = null
    draft.value = null
  }, [value, delayed, enabled])

  useLayoutEffect(() => {
    const input = field.current
    if (!input) return
    if (delayed && input.value !== value) type(input.value)
    // Preact does not lowercase JSX composition event names. Listen on the field itself.
    const start = () => {
      clearTimeout(timer.current)
      composing.current = input.value
    }
    const end = () => {
      const next = input.value
      // Composition can start before hydration, leaving only the end event to observe.
      const before = composing.current ?? latest.current?.value
      composing.current = null
      // Cancelling can leave an unsent edit. Delayed send already skips unchanged text.
      if (delayed || next !== before) type(next)
      else draft.value = null
      // Some browsers follow compositionend with an input for the same text.
      finished.current = next
    }
    input.addEventListener("compositionstart", start)
    input.addEventListener("compositionend", end)
    return () => {
      clearTimeout(timer.current)
      input.removeEventListener("compositionstart", start)
      input.removeEventListener("compositionend", end)
    }
  }, [enabled, delayed])

  return {
    text: draft.value ?? value,
    send,
    onInput(event: JSX.TargetedEvent<HTMLInputElement>) {
      const next = event.currentTarget.value
      const duplicate = finished.current === next
      finished.current = null
      if (isComposingInput(event) || composing.current !== null) {
        clearTimeout(timer.current)
        composing.current ??= draft.peek() ?? value
        draft.value = next
      } else if (!duplicate) type(next)
    },
    onKeyDown(event: JSX.TargetedKeyboardEvent<HTMLInputElement>) {
      if (event.key === "Enter" && !isImeKeyPress(event) && composing.current === null) {
        send(event.currentTarget.value)
      }
    },
  }
}

/** Render the sort choices and the current option's direction controls in one menu. */
function renderSortMenu(
  sort: FilterBarSort,
  orderId: string,
  sortWord: string,
  orderWord: string,
  doneLabel: string,
): JSX.Element {
  const sortCurrent = sort.options.find((option) => option.value === sort.value)
  // The Order group shows only for an order that names its directions, and a caller that listens.
  const directions = sort.onDirectionChange && sort.direction ? sortCurrent?.directions : undefined
  // Every order keeps the menu open while any order has directions, so the group can follow.
  const sortDirections = sort.onDirectionChange && sort.direction
    ? sort.options.some((option) => option.directions)
    : false
  return (
    <Dropdown
      triggerNamedByContent
      trigger={
        <>
          {/* With the direction's words, the label leaves the line to keep Sort on one row. */}
          <span class={directions && sort.direction ? `sr-only` : `text-muted max-sm:sr-only`}>
            {sort.label ?? sortWord}
          </span>
          {directions && sort.direction
            ? (
              <>
                {/* From `sm` up the words follow the order; a phone shows the arrow instead. */}
                <span>
                  {sortCurrent?.label ?? sort.value}
                  <span class="max-sm:sr-only">, {directions[sort.direction]}</span>
                </span>
                {sort.direction === `asc`
                  ? <IconArrowUp class="size-3.5 sm:hidden" aria-hidden="true" />
                  : <IconArrowDown class="size-3.5 sm:hidden" aria-hidden="true" />}
              </>
            )
            : sortCurrent?.label ?? sort.value}
          <IconChevronDown class="size-3.5" />
        </>
      }
      triggerClasses={triggerClasses(false)}
      triggerDataE2E="filter-sort"
      containerClasses="shrink-0 sm:ms-auto"
      panelClasses={sheetPanel}
      scrimClasses={sheetScrim}
      horizontal="end"
      menuLabel={sort.label ?? sortWord}
    >
      <SheetTitle>{sort.label ?? sortWord}</SheetTitle>
      {sort.options.map((option) => (
        <DropdownItem
          key={option.value}
          checked={option.value === sort.value}
          keepOpen={sortDirections}
          onClick={() => sort.onChange(option.value)}
        >
          {option.label}
        </DropdownItem>
      ))}
      {directions
        ? (
          <>
            {divider}
            <div role="group" aria-labelledby={orderId}>
              <div id={orderId} class="px-4 pt-2 pb-1 text-xs font-medium text-muted">
                {orderWord}
              </div>
              {([`asc`, `desc`] as const).map((direction) => (
                <DropdownItem
                  key={direction}
                  checked={direction === sort.direction}
                  keepOpen
                  onClick={() => sort.onDirectionChange?.(direction)}
                >
                  {directions[direction]}
                </DropdownItem>
              ))}
            </div>
          </>
        )
        : null}
      {sortDirections
        ? (
          <DropdownItem class="mt-2 justify-center border-t border-subtle font-medium text-foreground sm:hidden">
            {doneLabel}
          </DropdownItem>
        )
        : null}
    </Dropdown>
  )
}

/**
 * Search, filter menus, one-tap toggles and a sort over a list, with the active filters as
 * removable chips under them and a result count.
 *
 * Pure and controlled: every value comes in as a prop and every change goes out through that
 * control's `onChange`, so the caller keeps them wherever it likes — in the URL with
 * `useUrlFilters` from `@spy4x/preact-signals`, for one.
 *
 * The bar is a `search` landmark. The search field is a labelled `type="search"` input with a
 * clear button that hands focus back to the field. Each menu is a `Dropdown` whose trigger is a
 * chip showing the menu's label; while something is chosen it adds a count ("Tags 2") and a soft
 * tint and outline, and its accessible name names the choice ("Tags: Design"); a `multiple` menu draws boxes
 * (`menuitemcheckbox`) and stays open while the reader picks several; a `searchable` menu opens
 * with focus in a field that narrows its options. The date range is a `DateRangePicker` behind a
 * trigger of the same chip shape. Toggles are `ToggleChips`.
 * Each chip's remove button takes one filter away and moves focus to the next chip, or to the
 * search field (else the first control) when it was the last; "Clear filters" does the same.
 *
 * From `sm` up the search field and every control share one row that wraps, search first, and the
 * chips wrap under it. On a phone the search field has its own row, the controls scroll sideways on
 * theirs and the chips on theirs, each fading out at an edge that hides more, and a menu opens as a
 * sheet fixed to the bottom of the screen, since a panel hanging from a scrolling row would be
 * clipped.
 */
export function FilterBar(props: FilterBarProps): JSX.Element {
  const {
    search,
    filters = [],
    dateRange,
    toggles = [],
    sort,
    count,
    onClear,
    class: className,
  } = props
  const translator = useT()
  const { label, togglesLabel, chipsLabel, clearLabel, doneLabel } = useLabels(
    "FilterBar",
    FILTER_BAR_LABELS,
    props,
  )
  const removeLabel = props.removeLabel ??
    ((chip: FilterBarChip) =>
      translate(translator, "FilterBar.remove", `Remove the ${chip.valueLabel} filter`, {
        value: chip.valueLabel,
      }))
  const searchWord = translate(translator, "FilterBar.search", "Search")
  const sortWord = translate(translator, "FilterBar.sort", "Sort by")
  const orderWord = translate(translator, "FilterBar.order", "Order")
  const menuWords = {
    done: doneLabel,
    search: searchWord,
    noMatches: translate(translator, "FilterBar.noMatches", "No matches"),
  }
  const dates = dateRange && {
    ...dateRange,
    label: dateRange.label ?? translate(translator, "FilterBar.dates", FILTER_BAR_DATES),
  }
  const orderId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const refocus = useRef<Refocus | null>(null)
  const searchId = useId()
  const searchText = useSearchText(search, searchRef)
  const apple = useApplePlatform()
  const controlsFade = useScrollFade()
  const chipsFade = useScrollFade()
  const chips = activeFilterChips(filters, toggles, dates)

  // After a chip went, focus the chip that took its place (or the one before it, when it was the
  // last), else the start of the bar. A removal the caller refused leaves the chips as they were,
  // and then nothing moves. A layout effect, because an earlier render's `useEffect` can still be
  // waiting when the person clicks, and would then drop the pending move with its old chip count.
  useLayoutEffect(() => {
    const pending = refocus.current
    if (pending === null) return
    refocus.current = null
    const root = rootRef.current
    if (!root || chips.length >= pending.chips) return
    const removes = root.querySelectorAll<HTMLElement>("[data-filter-chip-remove]")
    const next = pending.index < 0
      ? undefined
      : removes[Math.min(pending.index, removes.length - 1)]
    const start = searchRef.current ??
      root.querySelector<HTMLElement>("[data-filter-controls] button")
    ;(next ?? start)?.focus()
  })

  // The default Clear filters clears one control per render, with that render's `onChange`.
  const clearing = useRef<string | null>(null)
  const clearNext = (last?: string) => {
    const next = nextToClear(filters, toggles, last, dateRange)
    clearing.current = next?.key ?? null
    next?.clear()
  }
  useLayoutEffect(() => {
    if (clearing.current !== null) clearNext(clearing.current)
  })

  const clearAll = () => {
    refocus.current = { index: -1, chips: chips.length }
    if (onClear) onClear()
    else clearNext()
  }

  const searchLabel = search?.label ?? searchWord
  const searchField = search
    ? (
      <div class="relative w-full sm:w-64 sm:shrink-0">
        <label for={searchId} class="sr-only">{searchLabel}</label>
        <IconSearch class="pointer-events-none absolute top-1/2 start-3 size-4 -translate-y-1/2 text-muted" />
        <input
          ref={searchRef}
          id={searchId}
          type="search"
          value={searchText.text}
          placeholder={search.placeholder ?? searchLabel}
          maxLength={search.maxLength}
          autocomplete="off"
          aria-keyshortcuts={search.hotkeyHint === undefined
            ? undefined
            : ariaKeyShortcuts(search.hotkeyHint, apple)}
          onInput={searchText.onInput}
          onKeyDown={search.delay === undefined ? undefined : searchText.onKeyDown}
          class="pc-input h-11 pe-12 ps-8 text-sm sm:h-8 [&::-webkit-search-cancel-button]:appearance-none"
          data-e2e="filter-search"
        />
        {searchText.text !== ""
          ? (
            <button
              type="button"
              aria-label={search.clearLabel ??
                translate(translator, "FilterBar.clearSearch", "Clear search")}
              class="absolute inset-y-0 end-0 flex w-11 cursor-pointer items-center justify-center rounded-primary text-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus sm:w-8"
              onClick={() => {
                searchText.send("")
                searchRef.current?.focus()
              }}
            >
              <IconXMark class="size-4" />
            </button>
          )
          : search.hotkeyHint !== undefined
          ? (
            <HotkeyHint
              keys={search.hotkeyHint}
              apple={apple}
              labels={search.kbdLabels}
              class="pointer-events-none absolute top-1/2 end-3 -translate-y-1/2"
            />
          )
          : null}
      </div>
    )
    : null

  const sortMenu = sort ? renderSortMenu(sort, orderId, sortWord, orderWord, doneLabel) : null

  const hasControls = filters.length > 0 || dates !== undefined || toggles.length > 0 ||
    sort !== undefined
  const showFooter = chips.length > 0 || count !== undefined

  return (
    <div
      ref={rootRef}
      role="search"
      aria-label={label}
      class={cn("flex flex-col gap-3", className)}
    >
      <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        {searchField}
        {hasControls
          ? (
            <div
              ref={controlsFade}
              data-filter-controls=""
              class={cn(
                "pc-scrollbar flex min-w-0 flex-1 items-center gap-2 p-1 scroll-px-8 sm:contents",
                SCROLL_FADE,
              )}
            >
              {filters.map((menu) => (
                <FilterMenuButton key={menu.id} menu={menu} words={menuWords} />
              ))}
              {dates ? <FilterDateRange dateRange={dates} label={dates.label} /> : null}
              {toggles.length > 0
                ? (
                  <ToggleChips
                    ariaLabel={togglesLabel}
                    class="shrink-0 flex-nowrap"
                    options={toggles.map((toggle) => ({ value: toggle.id, label: toggle.label }))}
                    value={toggles.filter((toggle) => toggle.pressed).map((toggle) =>
                      toggle.id
                    )}
                    onChange={(next) => {
                      for (const toggle of toggles) {
                        const pressed = next.includes(toggle.id)
                        if (pressed !== toggle.pressed) toggle.onChange(pressed)
                      }
                    }}
                  />
                )
                : null}
              {sortMenu}
            </div>
          )
          : null}
      </div>
      {showFooter
        ? (
          <div class="flex flex-wrap items-center gap-2">
            {chips.length > 0
              ? (
                <>
                  <ul
                    ref={chipsFade}
                    aria-label={chipsLabel}
                    data-filter-chips=""
                    class={cn(
                      "flex items-center gap-2 max-sm:pc-scrollbar max-sm:w-full max-sm:p-1 max-sm:scroll-px-8 sm:flex-wrap",
                      SCROLL_FADE,
                    )}
                  >
                    {chips.map((chip, index) => (
                      <li
                        key={chip.key}
                        class="inline-flex min-w-0 max-w-full shrink-0 items-center rounded-full bg-selected-soft ps-3 text-sm text-selected sm:shrink"
                      >
                        <span class="truncate">{chip.label}</span>
                        <button
                          type="button"
                          data-filter-chip-remove=""
                          aria-label={removeLabel(chip)}
                          class="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-selected-soft-hover focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus sm:size-8"
                          onClick={() => {
                            refocus.current = { index, chips: chips.length }
                            chip.remove()
                          }}
                        >
                          <IconXMark class="size-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    class="min-h-11 cursor-pointer rounded-primary px-2 text-sm font-medium text-selected hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus sm:min-h-8"
                    data-e2e="filter-clear"
                    onClick={clearAll}
                  >
                    {clearLabel}
                  </button>
                </>
              )
              : null}
            {count !== undefined
              ? (
                <p aria-live="polite" class="text-sm text-muted tabular-nums sm:ms-auto">
                  {count}
                </p>
              )
              : null}
          </div>
        )
        : null}
    </div>
  )
}
