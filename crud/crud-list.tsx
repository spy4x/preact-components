import { IconPlus, IconSearch } from "@spy4x/preact-icons"
import { cn } from "@spy4x/preact-cn"
import { Badge } from "@spy4x/preact-ui/badge"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { PageAction, PageHeader, type PageHeaderProps } from "@spy4x/preact-ui/page-header"
import { Pagination, type PaginationProps } from "@spy4x/preact-ui/pagination"
import { Stack } from "@spy4x/preact-ui/layout"
import { Table } from "@spy4x/preact-ui/table"
import { batch, effect, type ReadonlySignal, type Signal, useSignal } from "@preact/signals"
import type { ComponentChildren, JSX } from "preact"
import { useEffect, useId, useLayoutEffect, useRef } from "preact/hooks"
import { filterRows } from "@spy4x/platform/universal/text"
import { useLabels } from "@spy4x/preact-ui/i18n"
import { listSettled } from "./list-settled.ts"
import type { CrudListStore } from "./store.ts"
import type { CrudModel, CrudStatus, StoreErrorLike } from "./types.ts"

/** Debounce of the search box, in milliseconds. Matches the delay the source lists used. */
const defaultSearchDelay = 300

/**
 * Where a list reads its rows.
 *
 * A model store gives the Active/Archived split, the count badge, the load error and whether the
 * collection has loaded. A plain signal is what a nested list scoped to a parent reads, and what a
 * read-only collection with no soft-delete column exposes; the status filter is then off, and the
 * error and the loading flag arrive as props.
 */
export type CrudListSource<M extends CrudModel> =
  | { store: CrudListStore<M> }
  | {
    rows: ReadonlySignal<M[]>
    error?: ReadonlySignal<StoreErrorLike | null>
    /**
     * True while the rows are still on their way. The list then keeps its table and holds the
     * empty state back, since "nothing here" is not known yet. Omit it for rows that are there
     * from the first render.
     */
    loading?: ReadonlySignal<boolean>
  }

/**
 * What every CRUD list needs, whatever it is listing.
 *
 * The two slots that matter are `row` and `actions`: the table's cells come from the caller, so a
 * list with a running-hours counter, a status switch or a reset button in a row is the same
 * component as one with a single name column.
 */
export interface CrudListBaseProps<M extends CrudModel> {
  /** Page title text: the `PageHeader` title, and its tooltip when `titleSlot` replaces it. */
  title: string
  /**
   * Drawn inside the heading in place of the title, before the badge — for the parent entity, say.
   * Give it `min-w-0` and truncate inside, as `PageHeader`'s `heading` asks.
   */
  titleSlot?: ComponentChildren
  /**
   * Level of the title's heading, `<h1>` to `<h6>`. Defaults to `1`. Pick another when the page
   * already has its `<h1>`, such as a list nested under a parent's page; the look stays the same.
   */
  headingLevel?: PageHeaderProps["headingLevel"]
  /** Badge after the title. Defaults to the non-deleted row count; `false` hides it. */
  badge?: ComponentChildren | false
  /** Whether one search word matches a row. Words are ANDed; an empty query matches every row. */
  match: (row: M, word: string) => boolean
  /** Header cells of the table, excluding the actions column. */
  header: ComponentChildren
  /** Cells of one body row, excluding the actions cell. */
  row: (row: M) => ComponentChildren
  /** Right-aligned actions cell of one body row. Omit for a table with no actions column. */
  actions?: (row: M) => ComponentChildren
  /** Header text of the actions column. Defaults to `"Actions"`. */
  actionsLabel?: string
  /** Where the add action points: the page header's primary action. Omit to hide it. */
  addHref?: string
  /** Visible and accessible name of the add action. Defaults to `"Add new"`. */
  addLabel?: string
  /** Whether the current user may add. Defaults to `true`. */
  canAdd?: () => boolean
  searchPlaceholder?: string
  /**
   * Accessible name of the search field. Defaults to the placeholder, which is `"Search"` unless
   * `searchPlaceholder` replaces it.
   */
  searchFieldLabel?: string
  /** Name of the Search button, for a screen reader and the tooltip. Defaults to `"Search"`. */
  searchLabel?: string
  /** Debounce of the search box, in milliseconds. Defaults to `300`. */
  searchDelay?: number
  /** External search term, so a URL filter can own it. Defaults to a signal local to the list. */
  query?: Signal<string>
  /** External status, so a URL filter can own it. Ignored when `statusFilter` is `false`. */
  status?: Signal<CrudStatus>
  /**
   * The Active/Archived select. `false` hides it — a nested list scoped to a parent has nothing to
   * filter, and a read-only collection has no archived slice. The names are configurable because
   * "Archived" is not every app's word for it (a user is *banned*).
   */
  statusFilter?: false | StatusFilterLabels
  /**
   * How many rows one page shows. Omit it and every row is rendered, as before; with it, the rows
   * the search and the status filter leave are cut into pages and the library's `Pagination` sits
   * under the table once there is more than one page.
   */
  pageSize?: number
  /**
   * External page number, `1`-based, so a URL filter can own it. Defaults to a signal local to the
   * list. Ignored without `pageSize`.
   *
   * The list writes it in two cases only: a press on the pager, and its own search box or status
   * select, which go back to page 1 in the same write as the new term or status. A `query` or
   * `status` changed from outside (an address that carries both a search and a page, Back, a
   * reload) leaves it alone. A number past the last page shows the last page and is not written
   * back, so the signal keeps the number it was given.
   */
  page?: Signal<number>
  /** Wording of the pager: the names `Pagination` takes, each with its English default. */
  paginationLabels?: Pick<PaginationProps, "label" | "previousLabel" | "nextLabel" | "pageLabel">
  /** Headline shown in place of the table when the list has no row. Defaults to `"Nothing here yet"`. */
  emptyTitle?: string
  /** Second line under `emptyTitle`, usually what to do about it. Defaults to none. */
  emptyDescription?: string
  /**
   * Headline shown in place of the table when the search leaves no row. Defaults to
   * `"Nothing matches your search"`.
   */
  noMatchTitle?: string
  /** Second line under `noMatchTitle`. Defaults to none. */
  noMatchDescription?: string
  /**
   * What a screen reader hears after a search or a status change leaves `count` rows, counting
   * every matching row rather than the page shown. Defaults to `"1 result"` and `"N results"`.
   */
  resultCountLabel?: (count: number) => string
  class?: string
}

/** Wording of the status select. */
export interface StatusFilterLabels {
  /** Legend above the select. Defaults to `"Status"`. */
  label?: string
  /** Option for the non-deleted rows. Defaults to `"Active"`. */
  active?: string
  /** Option for the soft-deleted rows. Defaults to `"Archived"`. */
  archived?: string
}

/** The list's English words, each a key `CrudList.<field>` of the catalog. */
const CRUD_LIST_LABELS = {
  actionsLabel: "Actions",
  addLabel: "Add new",
  emptyTitle: "Nothing here yet",
  noMatchTitle: "Nothing matches your search",
  resultCount: (count: number) => count === 1 ? "1 result" : `${count} results`,
  searchPlaceholder: "Search",
  searchLabel: "Search",
  statusLabel: "Status",
  statusActive: "Active",
  statusArchived: "Archived",
}

/** {@link CrudListBaseProps} plus one of the two row sources. */
export type CrudListProps<M extends CrudModel> = CrudListBaseProps<M> & CrudListSource<M>

/** The status slice of a store's collection. */
export function rowsForStatus<M extends CrudModel>(
  store: CrudListStore<M>,
  status: CrudStatus,
): M[] {
  return status === "archived" ? store.list.deleted.value : store.list.nonDeleted.value
}

/**
 * The rows a store-backed list renders: the status slice, filtered by the search term.
 *
 * Split out of the component so the status switch and the filter are testable without a DOM.
 */
export function listRows<M extends CrudModel>(
  store: CrudListStore<M>,
  status: CrudStatus,
  query: string,
  match: (row: M, word: string) => boolean,
): M[] {
  return filterRows(rowsForStatus(store, status), query, match)
}

/** One page of a list: its rows, its number and how many pages there are. */
export interface ListPage<M> {
  /** The rows of this page. */
  rows: M[]
  /** The page shown, `1`-based: the page asked for, brought into `1…pageCount`; `1` when empty. */
  page: number
  /**
   * How many pages the rows fill; `0` for an empty list, as `DataTable` and `Pagination` count it.
   */
  pageCount: number
}

/**
 * Cut one page out of a list's rows.
 *
 * The page asked for is brought into range rather than trusted, because it outlives the rows it
 * was chosen for: a search or a removal can leave fewer pages than the one the person was on, and
 * they then see the last page instead of an empty table. A `pageSize` below one shows one row.
 * An empty list has no pages (`pageCount` 0) and still shows page 1.
 */
export function pageOf<M>(rows: M[], page: number, pageSize: number): ListPage<M> {
  const size = Math.max(1, Math.floor(pageSize) || 1)
  const pageCount = Math.ceil(rows.length / size)
  const current = Math.max(1, Math.min(pageCount, Math.round(page) || 1))
  return { rows: rows.slice((current - 1) * size, current * size), page: current, pageCount }
}

/**
 * What a list's result region says once a search or a status change has happened.
 *
 * The count of every row that matches, not of the page shown; with none, the title the empty state
 * shows (`noMatchTitle` while searching, else `emptyTitle`). Nothing while the rows are not known
 * (`ready` false: still loading, or the load failed), where a count or "nothing here" would be false.
 */
export function resultAnnouncement(
  matches: number,
  searching: boolean,
  ready: boolean,
  words: { resultCount: (count: number) => string; noMatchTitle: string; emptyTitle: string },
): string {
  if (!ready) return ""
  if (matches > 0) return words.resultCount(matches)
  return searching ? words.noMatchTitle : words.emptyTitle
}

/**
 * Whether a store's collection has loaded: its load settled with a result ({@link listSettled}), or
 * it already holds a row.
 *
 * A row held with no settled load (one created before any list arrived) counts as loaded too, so a
 * search over those rows can still say that nothing matches.
 */
function hasLoaded<M extends CrudModel>(store: CrudListStore<M>): boolean {
  const load = store.op.list.value
  if (load.inProgress) return false
  return listSettled(load) ||
    store.list.nonDeleted.value.length > 0 || store.list.deleted.value.length > 0
}

/**
 * Listed collection: title, count, search, status filter, an add action and a table.
 *
 * Rows come from a store or from a signal, the cells come from the caller, and the search term and
 * status live in signals the caller may take over. Nothing here knows which entity it is showing.
 *
 * A list with no row to show renders the library's `EmptyState` in place of the table, worded for
 * an empty collection or for a search that matched nothing. It is held back until the collection
 * has loaded ({@link hasLoaded}, or the signal source's `loading`) and when the load failed, where
 * "nothing here" would be false. With `pageSize` the
 * rows are paged by the library's `Pagination`.
 *
 * A visually hidden live region, empty on the first render, tells a screen reader what a change of
 * the search term or the status left ({@link resultAnnouncement}).
 */
export function CrudList<M extends CrudModel>(props: CrudListProps<M>): JSX.Element {
  // Both hooks run on every render, whether or not the caller supplied a signal, so the hook order
  // stays stable.
  const ownQuery = useSignal("")
  const ownStatus = useSignal<CrudStatus>("active")
  const ownPage = useSignal(1)
  const query = props.query ?? ownQuery
  const status = props.status ?? ownStatus
  const page = props.page ?? ownPage
  const statusWording = props.statusFilter || {}
  const words = useLabels("CrudList", CRUD_LIST_LABELS, {
    actionsLabel: props.actionsLabel,
    addLabel: props.addLabel,
    emptyTitle: props.emptyTitle,
    noMatchTitle: props.noMatchTitle,
    resultCount: props.resultCountLabel,
    searchPlaceholder: props.searchPlaceholder,
    searchLabel: props.searchLabel,
    statusLabel: statusWording.label,
    statusActive: statusWording.active,
    statusArchived: statusWording.archived,
  }, { resultCount: ["count"] })

  const showStatus = props.statusFilter !== false && "store" in props
  const effectiveStatus: CrudStatus = showStatus ? status.value : "active"

  // Whether the search term or the status has changed since the first render, so the result region
  // speaks. Set in an effect, so a change from outside the list (the address, Back) counts too, and
  // skipped on the first run, so a page load or a hydration says nothing.
  const changed = useSignal(false)
  const mounted = useRef(false)
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true
      return
    }
    changed.value = true
  }, [query.value, effectiveStatus])

  const rows = "store" in props
    ? listRows(props.store, effectiveStatus, query.value, props.match)
    : filterRows(props.rows.value, query.value, props.match)
  const count = "store" in props
    ? props.store.list.nonDeleted.value.length
    : props.rows.value.length
  const error = "store" in props ? props.store.op.list.value.error : props.error?.value ?? null
  const loaded = "store" in props ? hasLoaded(props.store) : props.loading?.value !== true

  // The list's own search and status changes go back to page 1, in the same write as the change:
  // the page number belonged to the old rows. A change from outside (the address, Back) is not
  // the list's to answer, or it would overwrite the page that address names.
  const paged = props.pageSize !== undefined
  const toFirstPage = () => {
    if (paged) page.value = 1
  }

  const shown = props.pageSize === undefined
    ? { rows, page: 1, pageCount: rows.length > 0 ? 1 : 0 }
    : pageOf(rows, page.value, props.pageSize)
  const showEmpty = rows.length === 0 && error === null && loaded
  const searching = query.value.trim() !== ""
  // One level under the title, down to the deepest `EmptyState` draws. Under a title at level 4
  // or deeper it stays at 4 and so sits at or above its title: `headingLevel` 5 and 6 are for a
  // list nested that deep, where no level is left for it.
  const emptyHeadingLevel = Math.min((props.headingLevel ?? 1) + 1, 4) as 2 | 3 | 4

  const canAdd = props.canAdd?.() ?? true
  const showAdd = props.addHref !== undefined && canAdd

  return (
    <Stack gap="lg" class={cn("mx-auto max-w-6xl", props.class)}>
      <PageHeader
        title={props.title}
        headingLevel={props.headingLevel}
        heading={
          <span class="flex min-w-0 items-center gap-2">
            {props.titleSlot ?? <span class="truncate">{props.title}</span>}
            {props.badge !== false &&
              (props.badge ?? <Badge tone="neutral" class="shrink-0" text={String(count)} />)}
          </span>
        }
        action={showAdd && (
          <PageAction label={words.addLabel} Icon={IconPlus} href={props.addHref} />
        )}
      />

      <ErrorState message={error?.message ?? null} class="mx-0 max-w-none text-start" />

      {
        // Wraps on a narrow screen rather than squeezing the Status select to one letter. The
        // select's label stays in the flow, so the list's gap spaces it from the header, and
        // `items-end` lines the search box up with the select under it.
      }
      <div class="flex flex-wrap gap-x-2 gap-y-4 items-end">
        <SearchBox
          value={query}
          placeholder={words.searchPlaceholder}
          fieldLabel={props.searchFieldLabel}
          label={words.searchLabel}
          delay={props.searchDelay}
          onChange={toFirstPage}
        />
        {showStatus && (
          <StatusSelect
            status={status}
            label={words.statusLabel}
            active={words.statusActive}
            archived={words.statusArchived}
            onChange={toFirstPage}
          />
        )}
      </div>

      {showEmpty
        ? (
          <EmptyState
            title={searching ? words.noMatchTitle : words.emptyTitle}
            description={searching ? props.noMatchDescription : props.emptyDescription}
            headingLevel={emptyHeadingLevel}
            class="max-w-none"
          />
        )
        : (
          <Table
            headerSlot={
              <>
                {props.header}
                {props.actions !== undefined && (
                  <th class="text-end" scope="col">{words.actionsLabel}</th>
                )}
              </>
            }
            // Keyed by id, so a page turn or a search moves a row's own state (an open menu, a
            // typed draft) with the row instead of handing it to the row that takes its place.
            bodyKeys={shown.rows.map((row) => row.id)}
            bodySlots={shown.rows.map((row) => (
              <>
                {props.row(row)}
                {props.actions !== undefined && (
                  <td class="text-end whitespace-nowrap">{props.actions(row)}</td>
                )}
              </>
            ))}
          />
        )}

      {
        /*
          The result region, rendered on every render, outside the swap between the table and the
          empty state, and empty until a search or a status change: assistive technology announces
          a change to a region it is already watching, so a region created together with its text
          (the empty state's own `role="status"`) is usually not announced.
        */
      }
      <p class="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {changed.value
          ? resultAnnouncement(rows.length, searching, error === null && loaded, words)
          : ""}
      </p>

      {shown.pageCount > 1 && (
        <Pagination
          {...props.paginationLabels}
          page={shown.page}
          pageCount={shown.pageCount}
          onChange={(next) => page.value = next}
        />
      )}
    </Stack>
  )
}

/**
 * Debounced search box.
 *
 * The input is bound to a draft signal, so a keystroke is never swallowed by the debounce, and the
 * settled term is copied into `value` once typing pauses. Binding the input's `value` to the
 * debounced signal instead is what dropped a typed term in one of the source lists.
 *
 * The magnifier is the form's submit button, so a click on it and Enter in the field both search
 * now instead of waiting for the pause.
 *
 * The draft follows `value` when something else changes it, such as Back restoring an earlier
 * search from the address: without that the field would keep the term the rows no longer show.
 * A change that only trims what was typed is the box's own commit and leaves the draft alone.
 *
 * `onChange` runs inside the same `batch` as a commit that changes the term, and never for a
 * commit that leaves it as it was (the typing pause after the address set it), so what it writes
 * lands as one change with the term.
 */
function SearchBox(
  { value, placeholder, fieldLabel, label, delay, onChange }: {
    value: Signal<string>
    placeholder: string
    fieldLabel?: string
    label: string
    delay?: number
    onChange: () => void
  },
) {
  const draft = useSignal(value.value)
  const commit = () => {
    const term = draft.value.trim()
    if (term === value.peek()) return
    batch(() => {
      value.value = term
      onChange()
    })
  }

  useLayoutEffect(() => {
    const timer = setTimeout(commit, delay ?? defaultSearchDelay)
    return () => clearTimeout(timer)
  }, [draft.value, value])

  // A signal effect, so the draft follows in the same task as the write. A render effect waits for
  // the next paint, and what happened in between was lost: the late effect put the old term back
  // into a field the person had just typed in, or the typing pause committed the old draft over a
  // term set from outside. Keyed on the signal, so a caller that hands over another one is followed.
  useLayoutEffect(() =>
    effect(() => {
      const settled = value.value
      if (settled !== draft.peek().trim()) draft.value = settled
    }), [value])

  // Subscribe first so the initial signal read cannot undo typing before hydration. An untouched
  // server field follows the address, which may already name a different search on the client.
  const field = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    const input = field.current!
    if (input.value !== input.defaultValue) draft.value = input.value
    else if (input.value !== draft.peek()) input.value = draft.peek()
  }, [])

  return (
    <form
      class="min-w-40 max-w-xs flex-1 relative flex gap-2 items-center"
      onSubmit={(event) => {
        event.preventDefault()
        commit()
      }}
    >
      <input
        ref={field}
        type="text"
        placeholder={placeholder}
        aria-label={fieldLabel ?? placeholder}
        class="pc-input pe-12"
        value={draft.value}
        onInput={(event) => draft.value = event.currentTarget.value}
      />
      <div class="absolute end-1.5">
        <button class="btn-input-icon" type="submit" title={label}>
          <IconSearch class="size-4" />
        </button>
      </div>
    </form>
  )
}

/**
 * Active/Archived select, bound to the status signal the caller owns. `onChange` runs in the same
 * `batch` as the new status.
 */
function StatusSelect(
  { status, label, active, archived, onChange }: {
    status: Signal<CrudStatus>
    label: string
    active: string
    archived: string
    onChange: () => void
  },
) {
  const id = useId()
  return (
    // A flex column, so the inline-flex label sits in no line box, whose strut put 3 px above it.
    <div class="flex shrink-0 flex-col">
      <label class="pc-label" for={id}>{label}</label>
      <div>
        <select
          id={id}
          class="pc-input mt-1"
          value={status.value}
          // The two options below are the only values this select can report.
          onChange={(event) => {
            const next = event.currentTarget.value as CrudStatus
            batch(() => {
              status.value = next
              onChange()
            })
          }}
        >
          <option value="active">{active}</option>
          <option value="archived">{archived}</option>
        </select>
      </div>
    </div>
  )
}
