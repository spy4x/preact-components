import { cn } from "@spy4x/preact-cn"
import {
  type SortDirection,
  sortRows,
  type SortRule,
  toggleSort,
} from "@spy4x/platform/universal/sort"
import { useSignal } from "@preact/signals"
import type { ComponentChildren, JSX } from "preact"
import { useEffect, useLayoutEffect, useRef } from "preact/hooks"
import { EmptyState } from "./empty-state.tsx"
import { Stack } from "./layout.tsx"
import { Pagination } from "./pagination.tsx"
import { useRowCursor } from "./row-cursor.ts"
import { Table, type TableProps } from "./table.tsx"
import { WindowedTable } from "./windowed-table.tsx"
import { type LabelParams, labelsFrom, translate, useT } from "./i18n.tsx"

/** Horizontal alignment of one column's header and cells. Defaults to `"left"`. */
export type DataTableColumnAlign = "left" | "center" | "right"

/**
 * A column that reads one field of a row, and may be sorted by it.
 *
 * `key` is the identity `toggleSort`/`sortRows` sort by, so it has to be one of `T`'s own string
 * keys, and it is also this column's Preact key. `sortable` and `aria-sort` both live only on this
 * shape — see {@link DataTableDisplayColumn} for the column that has neither. `id?: never` is what
 * makes the two shapes exclusive rather than merely different: a column carrying both `key` and
 * `id` is a type error, rather than a data column (by {@link isDataColumn}'s `"key" in column`)
 * reporting `aria-sort` under an `id` a caller migrated to. `id` itself is never a property this
 * shape uses; the type only exists to reject one a caller left behind.
 */
export interface DataTableDataColumn<T, K extends Extract<keyof T, string>> {
  /** Row field this column reads, and the sort key it toggles when `sortable`. */
  key: K
  /** Header text, and — for a sortable column — the accessible name of its header button. */
  header: string
  /** Whether clicking (or Space-pressing) the header toggles this column's sort. Defaults to `false`. */
  sortable?: boolean
  /** Header and cell alignment. Defaults to `"left"`. */
  align?: DataTableColumnAlign
  /** Cell content. Defaults to `String(row[key])`, or nothing at all for `null`/`undefined`. */
  render?: (row: T) => ComponentChildren
  /** Never present — see the type's own doc comment for why this rejects a stray `id`. */
  id?: never
}

/**
 * A column with no field of its own — an actions column, typically — that only ever renders what
 * `render` returns.
 *
 * It is never sortable and never carries `aria-sort`: there is no row field for `sort` to name, so
 * there is nothing for a header press to toggle — `sortable?: never` and `key?: never` make both
 * a compile error rather than a value `DataTable` would have to notice and ignore at runtime. So
 * `{ id, header, render, sortable: true }` does not type-check, rather than rendering a plain header
 * that ignores `sortable`, and neither does `{ key, id, header, render }`.
 *
 * `id` is this column's own Preact key, in a namespace the type system now keeps separate from
 * every data column's `key`. What the types do not check, and cannot — both are ordinary runtime
 * strings — is that every column's own `id` or `key` is unique within one `columns` array; that is
 * documented, the way any list of keyed things asks for distinct keys, not enforced.
 */
export interface DataTableDisplayColumn<T> {
  /** This column's own identity — its Preact key. Document it unique across `columns`. */
  id: string
  /** Header text. */
  header: string
  /** Header and cell alignment. Defaults to `"left"`. */
  align?: DataTableColumnAlign
  /** Cell content. Required: a display column has no field to fall back to. */
  render: (row: T) => ComponentChildren
  /** Never present — this shape has no field to sort by. */
  sortable?: never
  /** Never present — this shape has no field `sort`/`toggleSort` could name. */
  key?: never
}

/** One column of a {@link DataTable}: a field to read and maybe sort by, or a display-only slot. */
export type DataTableColumn<T, K extends Extract<keyof T, string>> =
  | DataTableDataColumn<T, K>
  | DataTableDisplayColumn<T>

/** `true` for a column with a row field of its own — see {@link DataTableDataColumn}. */
function isDataColumn<T, K extends Extract<keyof T, string>>(
  column: DataTableColumn<T, K>,
): column is DataTableDataColumn<T, K> {
  return "key" in column
}

/** This column's own Preact key: `key` for a data column, `id` for a display column. */
function columnId<T, K extends Extract<keyof T, string>>(column: DataTableColumn<T, K>): string {
  return isDataColumn(column) ? column.key : column.id
}

/**
 * Where a {@link DataTable}'s rows are sorted and paged.
 *
 * - `"client"`, the default: `rows` is the whole set, and `DataTable` sorts it with `sortRows` and
 *   slices out the current page itself.
 * - `"server"`: something else — a server, a database query — already sorted and paged the rows.
 *   `rows` is exactly the current page, rendered in the order given; `DataTable` never sorts or
 *   slices it, and the pager is sized from {@link DataTableServerPaging.total}.
 */
export type DataTableMode = "client" | "server"

/**
 * What both paging shapes share: the caller-owned page, its size, and the pager's labels. The pager
 * is hidden while everything fits on one page; in server mode it still shows on a `page` past 1, so
 * a set that shrank under the person keeps a way back to page 1.
 */
export interface DataTablePagingBase {
  /** Current page, `1`-based. Clamped into `1…pageCount` the same way `Pagination` clamps its own. */
  page: number
  /** Rows per page. Must be a positive integer or `DataTable` throws a `TypeError`. */
  pageSize: number
  /** Called with the page the caller asked for; `DataTable` never changes `page` itself. */
  onChange: (page: number) => void
  /** Accessible name of the pager's `nav` landmark. Defaults to `"Pagination"`. */
  label?: string
  /** Text of the previous control. Defaults to `"Previous"`. */
  previousLabel?: string
  /** Text of the next control. Defaults to `"Next"`. */
  nextLabel?: string
  /** Accessible name of the previous control, containing its text. Defaults to `"Previous page"`. */
  previousName?: string
  /** Accessible name of the next control, containing its text. Defaults to `"Next page"`. */
  nextName?: string
  /** Accessible name of one page number, as a function of that number. Defaults to `"Page N"`. */
  pageLabel?: (page: number) => string
}

/**
 * Client-mode paging, all of it caller-owned like `sort` — see {@link DataTableProps}. `DataTable`
 * counts the pages from `rows` itself, so there is no `total` to give; omit the whole object for an
 * unpaged table.
 */
export interface DataTablePaging extends DataTablePagingBase {
  /** Never present — client mode counts `rows`. A `total` here means `mode: "server"` was meant. */
  total?: never
}

/**
 * Server-mode paging: the same caller-owned page, plus how many rows the whole set holds, which
 * only the caller knows because `rows` is one page of it.
 */
export interface DataTableServerPaging extends DataTablePagingBase {
  /** Rows in the whole, unpaged set. The pager shows `ceil(total / pageSize)` pages. */
  total: number
}

/** The polite status messages a {@link DataTable} announces when rows or the page change. */
export interface DataTableLabels {
  /** Announced when a search, filter or page change leaves no rows. Default: `"No results"`. */
  noResults?: string
  /** Announced when rows change and fit on one page. Default: `"1 row"` / `"N rows"`. */
  rowCount?: (count: number) => string
  /**
   * Announced when rows or page change across multiple pages.
   * Default: `"1 row, page 1 of 2"` / `"N rows, page 2 of 3"`.
   */
  pageRowCount?: (count: number, page: number, pages: number) => string
}

const DATA_TABLE_LABELS: Required<DataTableLabels> = {
  noResults: "No results",
  rowCount: (count) => count === 1 ? "1 row" : `${count} rows`,
  pageRowCount: (count, page, pages) =>
    count === 1 ? `1 row, page ${page} of ${pages}` : `${count} rows, page ${page} of ${pages}`,
}

const DATA_TABLE_LABEL_PARAMS: LabelParams<Required<DataTableLabels>> = {
  rowCount: ["count"],
  pageRowCount: ["count", "page", "pages"],
}

/**
 * Formats the polite announcement for a {@link DataTable} after its rows or page change.
 *
 * @param total Row count in the full set (in server mode, `paging.total`).
 * @param page Current 1-based page, or `undefined` when unpaged.
 * @param pageCount Total pages, or `undefined` when unpaged.
 * @param words Resolved {@link DataTableLabels} strings.
 */
export function dataTableAnnouncement(
  total: number,
  page: number | undefined,
  pageCount: number | undefined,
  words: Required<DataTableLabels>,
): string {
  if (total <= 0) return words.noResults
  if (page !== undefined && pageCount !== undefined && pageCount > 1) {
    return words.pageRowCount(total, page, pageCount)
  }
  return words.rowCount(total)
}

/** The props both modes share — see {@link DataTableProps}. */
export interface DataTableBaseProps<T, K extends Extract<keyof T, string>> {
  /** Columns, in display order. */
  columns: readonly DataTableColumn<T, K>[]
  /**
   * The rows to show. In client mode every row, unsorted and unpaged — `DataTable` applies both;
   * in server mode the current page only, already sorted, rendered as given.
   */
  rows: readonly T[]
  /**
   * Sort rules, most significant first. The caller owns this state — a signal, a `useState`, a URL
   * parameter through `parseSort`/`serializeSort` — so it can persist across a reload or a
   * navigation the way a page's other filters do. `DataTable` reads it for `aria-sort` and the
   * header glyphs, applies it with `sortRows` in client mode, and writes the next value back
   * through {@link onSortChange}; it holds no sort state of its own.
   */
  sort: readonly SortRule<K>[]
  /**
   * Called with the sort rules a header press implies, via `toggleSort`. A column not yet in
   * `sort` is appended as the least significant rule rather than replacing what is there, so
   * pressing a second sortable header builds a multi-column sort with no modifier key: Tab to it
   * and press Space. Cycling a rule back off — asc → desc → off — is how a column already in the
   * mix, primary or not, is removed; there is no separate "clear all" gesture here. In server mode
   * this is the caller's signal to fetch the newly sorted page.
   */
  onSortChange: (sort: SortRule<K>[]) => void
  /**
   * The table's name, read out as its `<caption>`. Required: it is the one string only the caller
   * knows, so there is no English default to fall back to. An empty string still satisfies the
   * type and leaves the table with an unnamed `<caption>` — pass a real name.
   */
  caption: string
  /** Hides the caption visually (`sr-only`) while keeping it for assistive tech. Defaults to `false`. */
  captionHidden?: boolean
  /** Shown in place of the table when `rows` is empty. Defaults to `<EmptyState title="No rows to show" />`. */
  empty?: ComponentChildren
  /**
   * Identifies one row: the Preact key of its `<tr>`, so a row's DOM and state follow it through a
   * sort or a page turn, and the {@link rowKeyAttribute} stamp on its first cell. Must be distinct
   * across `rows`. To identify rows by the attribute, keys must also differ as text.
   */
  rowKey: (row: T) => string | number
  /** Sets `data-e2e` on every body row, forwarded to `Table`. */
  rowDataE2E?: string
  /**
   * A `j`/`k`/Enter cursor over the rows on screen, through `useRowCursor`: `j` and `k` highlight
   * the next and the previous row, and Enter calls `onOpen` with the highlighted row. Left out, no
   * key listens. `enabled: false` turns the keys off, for a page with another list that listens.
   */
  cursor?: DataTableCursor<T>
  /**
   * Render the viewport and a small buffer within the current page. Estimate rowHeight in
   * pixels until rows are measured. Change focusKey to reveal a row and focus its first link
   * (or the row itself). A missing key does nothing.
   */
  windowing?: { rowHeight: number; focusKey?: string | number }
  /**
   * Announces row-count, empty-result and page changes in a hidden polite status region.
   * Defaults to `true`; pass `false` when a wrapper announces them itself.
   */
  announce?: boolean
  /** Overrides for the announced status wording; see {@link DataTableLabels}. */
  labels?: Partial<DataTableLabels>
  class?: string
}

/** {@link DataTableBaseProps.cursor}: what Enter does, and whether the keys listen. */
export interface DataTableCursor<T> {
  /** Runs when Enter is pressed while a row is highlighted, with that row. */
  onOpen: (row: T) => void
  /** Whether the keys listen. Defaults to `true`. */
  enabled?: boolean
}

/** Client mode: `DataTable` sorts and pages the whole row set — see {@link DataTableMode}. */
export interface DataTableClientProps<T, K extends Extract<keyof T, string>>
  extends DataTableBaseProps<T, K> {
  /** `"client"`, or left out. */
  mode?: "client"
  /** Optional paging; omit for every row on one page. */
  paging?: DataTablePaging
}

/** Server mode: `rows` is one page, already sorted — see {@link DataTableMode}. */
export interface DataTableServerProps<T, K extends Extract<keyof T, string>>
  extends DataTableBaseProps<T, K> {
  mode: "server"
  /** Optional paging, sized by `total`; omit when the rows given are the whole set. */
  paging?: DataTableServerPaging
}

/**
 * Props of {@link DataTable}, in one of two modes told apart by `mode` — see
 * {@link DataTableMode}.
 *
 * `columns` and `rows` are what to show; `sort` and `paging` are the two pieces of state the
 * caller owns and `DataTable` only ever reads and requests changes to, exactly as `Pagination`'s
 * own `page` prop works. `caption` is the one required string, because it is the table's name and
 * only the caller knows it; everything else about presentation — `empty`, `captionHidden`,
 * `rowDataE2E`, `class`, the pager's labels — has an English default.
 *
 * The mode is a prop rather than something inferred from the shape of `paging`, because server
 * mode changes what `rows` means even with no paging at all: a server-sorted list must not be
 * sorted again by `sortRows`, whose collation need not match the server's.
 */
export type DataTableProps<T, K extends Extract<keyof T, string>> =
  | DataTableClientProps<T, K>
  | DataTableServerProps<T, K>

const alignClasses: Record<DataTableColumnAlign, string> = {
  left: "text-start",
  center: "text-center",
  right: "text-end",
}

/** `class` for one column's header and cells. */
function alignClass(align: DataTableColumnAlign = "left"): string {
  return alignClasses[align]
}

const sortButtonClasses = "inline-flex w-full items-center gap-1 rounded " +
  "focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus " +
  "focus-visible:outline-hidden hover:text-selected"

/**
 * The `aria-sort` value for a column, or `undefined` for a column not currently part of `sort` —
 * `undefined` omits the attribute entirely rather than writing `aria-sort="none"`, so only a
 * sorted column carries it at all.
 */
function ariaSortValue(
  direction: SortDirection | undefined,
): "ascending" | "descending" | undefined {
  if (direction === "asc") return "ascending"
  if (direction === "desc") return "descending"
  return undefined
}

/**
 * Decorative sort glyph: two chevrons, muted, when the column is not sorted; one chevron, pointing
 * the sorted direction, when it is. `aria-hidden` throughout — `aria-sort` on the `<th>` is what
 * carries the state to assistive tech, so this is never more than a sighted hint.
 */
function SortGlyph({ direction }: { direction: SortDirection | undefined }) {
  return (
    <svg
      aria-hidden="true"
      class={cn("size-3.5 shrink-0", direction === undefined && "text-placeholder")}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      {direction === "asc" && <path d="m6 15 6-6 6 6" />}
      {direction === "desc" && <path d="m6 9 6 6 6-6" />}
      {direction === undefined && (
        <>
          <path d="m7 9 5-5 5 5" />
          <path d="m7 15 5 5 5-5" />
        </>
      )}
    </svg>
  )
}

/** `String(row[key])`, or nothing for a `null`/`undefined` cell. */
function defaultCell<T, K extends Extract<keyof T, string>>(row: T, key: K): ComponentChildren {
  const value = row[key]
  return value === null || value === undefined ? null : String(value)
}

/**
 * One column's `<th>`: plain text for a display column, or for a data column — sortable or not —
 * its header with `aria-sort` set from `sort`.
 *
 * A plain function returning JSX, called directly from {@link DataTable}'s own `columns.map`
 * rather than invoked as `<HeaderCell />`: `DataTable`'s render is a string-rendering unit test's
 * only way to see this markup, and a test that walks the returned tree without a renderer — this
 * package's tests do, see `ui/data-table.test.tsx` — only ever sees as far as the last JSX a
 * function *returns* without another component boundary in between. A `<HeaderCell />` element
 * would leave the button one uncalled component short of that walk.
 */
function headerCell<T, K extends Extract<keyof T, string>>(
  column: DataTableColumn<T, K>,
  sort: readonly SortRule<K>[],
  onSortChange: (next: SortRule<K>[]) => void,
) {
  if (!isDataColumn(column)) {
    return <th key={column.id} scope="col" class={alignClass(column.align)}>{column.header}</th>
  }

  const rule = sort.find((candidate) => candidate.key === column.key)

  return (
    <th
      key={column.key}
      scope="col"
      class={alignClass(column.align)}
      aria-sort={ariaSortValue(rule?.direction)}
    >
      {column.sortable
        ? (
          <button
            type="button"
            class={cn(sortButtonClasses, column.align === "right" && "justify-end")}
            onClick={() => onSortChange(toggleSort([...sort], column.key))}
          >
            <span>{column.header}</span>
            <SortGlyph direction={rule?.direction} />
          </button>
        )
        : column.header}
    </th>
  )
}

/**
 * One column's `<td>` for one row: `render` when the column has one, `defaultCell` for a data
 * column without, `render` unconditionally for a display column (required on that shape). A plain
 * function for the same reason {@link headerCell} is one.
 *
 * @param stampRowKey `rowKeyAttribute`'s value for this row, on the row's first cell only —
 *   `undefined` for every other cell. See {@link rowKeyAttribute}.
 */
function bodyCell<T, K extends Extract<keyof T, string>>(
  column: DataTableColumn<T, K>,
  row: T,
  stampRowKey: string | undefined,
) {
  const content = isDataColumn(column)
    ? (column.render ? column.render(row) : defaultCell(row, column.key))
    : column.render(row)

  return (
    <td
      key={columnId(column)}
      class={alignClass(column.align)}
      {...(stampRowKey === undefined ? {} : { [rowKeyAttribute]: stampRowKey })}
    >
      {content}
    </td>
  )
}

/**
 * Attribute a row's first cell carries so a page — or a browser check — can find that row by the
 * identity {@link DataTableProps.rowKey} gives it, without depending on rendered cell text.
 *
 * The same key is `Table`'s `bodyKeys` entry for the row, so each `<tr>` is keyed by the row's
 * identity rather than by its position: a sort or a page turn moves a row's DOM element, and
 * anything a cell holds — a ticked checkbox, focus, a component's own state — along with the row.
 * To find a row by this attribute, keys must differ as text. The number `1` and the string `"1"`
 * keep separate row state but both produce `data-row-key="1"`.
 */
export const rowKeyAttribute = "data-row-key"

/**
 * A sortable, optionally paged table: `Table`'s markup, `@spy4x/platform/universal/sort`'s sort
 * rules, one component joining them.
 *
 * In client mode, the default, `DataTable` sorts and pages `rows` itself — with `sortRows` and a
 * plain slice — because it is the one place already holding both the full row set and the rules to
 * apply to it; asking every caller to pre-sort and pre-slice its own rows would just move that
 * pairing back out to the two call sites the issue this component closes found doing exactly that
 * by hand. In server mode (`mode: "server"`) something else already did both: `rows` is the
 * current page, rendered in the order given, and `paging.total` sizes the pager. Either way what
 * stays caller-owned is the *state* — `sort` and `paging.page` — so it can live in a signal or a
 * URL parameter the way any other filter does; `DataTable` holds none of its own.
 *
 * `paging.page` is clamped into `1…pageCount` the same way `Pagination` clamps its own `page`
 * prop, before it is used for the pager and, in client mode, the slice — a page past the end, or
 * `0` or less, renders the nearest real page rather than an empty body beside a pager that
 * disagrees with it. Server mode never slices, so there the clamp only reaches the pager.
 *
 * Every sortable header is a real `<button>`, so Tab, Space and Enter all reach it — see
 * `pages/checks/ui.ts`. `aria-sort` goes on the `<th>` of whichever data column or columns are in
 * `sort`, `ascending` or `descending`; a column not in `sort`, and a {@link DataTableDisplayColumn}
 * always, carries no
 * `aria-sort` at all. The chevron beside a sortable header's text is `aria-hidden` — `aria-sort`
 * is what a screen reader is told, the glyph is only ever a sighted hint.
 */
export function DataTable<T, K extends Extract<keyof T, string>>(
  props: DataTableProps<T, K>,
): JSX.Element {
  const translator = useT()
  const {
    columns,
    rows,
    sort,
    onSortChange,
    caption,
    captionHidden = false,
    empty,
    paging,
    rowKey,
    rowDataE2E,
    cursor,
    announce = true,
    labels,
    class: className,
  } = props
  const server = props.mode === "server"

  // Server mode: `rows` is already the sorted current page, rendered untouched.
  const sortCache = useRef<
    {
      rows: readonly T[]
      sort: SortRule<K>[]
      ordered: readonly T[]
    } | null
  >(null)
  let ordered: readonly T[]
  if (server || sort.length === 0) {
    sortCache.current = null
    ordered = rows
  } else {
    const cached = sortCache.current
    if (
      cached !== null &&
      cached.rows === rows &&
      cached.sort.length === sort.length &&
      cached.sort.every((rule, i) =>
        rule.key === sort[i].key && rule.direction === sort[i].direction
      )
    ) {
      ordered = cached.ordered
    } else {
      ordered = sortRows([...rows], [...sort])
      sortCache.current = {
        rows,
        sort: sort.map((rule) => ({ ...rule })),
        ordered,
      }
    }
  }
  const total = server && props.paging ? props.paging.total : ordered.length

  let visible = ordered
  let currentPage: number | undefined
  let pageCount: number | undefined
  let pagerShown = false
  if (paging) {
    if (!Number.isInteger(paging.pageSize) || paging.pageSize < 1) {
      throw new TypeError("DataTable: paging.pageSize must be a positive integer.")
    }
    pageCount = Math.ceil(total / paging.pageSize)
    currentPage = Math.max(1, Math.min(Math.max(pageCount, 1), Math.round(paging.page)))
    // One page needs no pager, except on a server page past a set that shrank under it: the
    // pager is then the only way back to page 1. Client mode clamps and shows page 1 itself.
    pagerShown = pageCount > 1 || (server && Math.round(paging.page) > 1)
    if (!server) {
      visible = ordered.slice((currentPage - 1) * paging.pageSize, currentPage * paging.pageSize)
    }
  }

  const words = labelsFrom<Required<DataTableLabels>>(
    translator,
    "DataTable",
    DATA_TABLE_LABELS,
    labels,
    DATA_TABLE_LABEL_PARAMS,
  )
  const announcement = useSignal("")
  const previous = useRef<
    {
      total: number
      page: number | undefined
      pageCount: number | undefined
      sortKey: string
      keys: string
    } | null
  >(null)
  const sortKey = sort.map((rule) => `${rule.key}:${rule.direction}`).join(",")
  useEffect(() => {
    const keys = server ? "" : [...ordered.map((row) => String(rowKey(row)))].sort().join("\0")
    if (previous.current !== null && announce) {
      const changed = total !== previous.current.total ||
        currentPage !== previous.current.page ||
        pageCount !== previous.current.pageCount ||
        (!server && sortKey === previous.current.sortKey && keys !== previous.current.keys)
      if (changed) {
        announcement.value = dataTableAnnouncement(total, currentPage, pageCount, words)
      }
    }
    previous.current = { total, page: currentPage, pageCount, sortKey, keys }
  })

  const hasRows = visible.length > 0
  // The empty state unmounts WindowedTable. Refilling must not replay a handled request.
  const focusKey = props.windowing?.focusKey
  const previousFocus = useRef<string | number>()
  useLayoutEffect(() => {
    previousFocus.current = focusKey
  }, [focusKey])
  let content: JSX.Element
  if (hasRows) {
    const headerSlot = (
      <>
        {columns.map((column) => headerCell(column, sort, onSortChange))}
      </>
    )
    const bodyKeys = visible.map(rowKey)
    const renderRow = (rowIndex: number) =>
      columns.map((column, index) =>
        bodyCell(column, visible[rowIndex], index === 0 ? String(bodyKeys[rowIndex]) : undefined)
      )
    const table = {
      caption,
      captionClass: captionHidden ? "sr-only" : undefined,
      headerSlot,
      bodyKeys,
      rowDataE2E,
    }
    if (props.windowing) {
      content = (
        <WindowedTable
          {...table}
          columnKey={JSON.stringify(
            columns.map((column) => [columnId(column), column.header, column.sortable]),
          )}
          rows={visible}
          cursor={cursor}
          renderRow={renderRow}
          {...props.windowing}
          previousFocus={previousFocus}
        />
      )
    } else {
      const bodySlots = visible.map((_, index) => renderRow(index))
      content = cursor
        ? <CursorTable {...table} bodySlots={bodySlots} rows={visible} cursor={cursor} />
        : <Table {...table} bodySlots={bodySlots} />
    }
  } else {
    content = (
      <>
        {empty ?? (
          <EmptyState
            title={translate(translator, "DataTable.empty", "No rows to show")}
          />
        )}
      </>
    )
  }

  return (
    <Stack class={className}>
      {content}
      {announce && (
        <p
          class="sr-only"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          data-e2e="data-table-status"
        >
          {announcement.value}
        </p>
      )}
      {paging && pagerShown && (
        <Pagination
          page={currentPage ?? 1}
          pageCount={pageCount ?? 0}
          onChange={paging.onChange}
          label={paging.label}
          previousLabel={paging.previousLabel}
          nextLabel={paging.nextLabel}
          previousName={paging.previousName}
          nextName={paging.nextName}
          pageLabel={paging.pageLabel}
        />
      )}
    </Stack>
  )
}

/**
 * `Table` with a `useRowCursor` over its body rows, for {@link DataTable}'s `cursor`. A component of
 * its own, so a `DataTable` without `cursor` calls no hook and listens to no key.
 */
function CursorTable<T>(
  { rows, cursor, ...table }: TableProps & { rows: readonly T[]; cursor: DataTableCursor<T> },
): JSX.Element {
  const { rowProps } = useRowCursor({
    count: rows.length,
    rowKeys: table.bodyKeys,
    onOpen: (index) => cursor.onOpen(rows[index]),
    enabled: cursor.enabled ?? true,
  })
  return <Table {...table} rowProps={rowProps} />
}
