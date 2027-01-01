import { useSignal } from "@preact/signals"
import { cn } from "@spy4x/preact-cn"
import { type ComponentChildren, createContext, type JSX } from "preact"
import { useContext, useEffect, useId, useRef } from "preact/hooks"
import type { RowCursorRowProps } from "./row-cursor.ts"

export interface TableProps {
  /** Cells of the single header row, normally `<th>` elements. */
  headerSlot: ComponentChildren
  /** One entry per body row; each entry is the row's `<td>` list. */
  bodySlots: ComponentChildren[]
  /**
   * Optional identity of each body row, one per entry in `bodySlots`, in the same order.
   *
   * Given, each `<tr>` is keyed by its entry here instead of by its position, so when the caller
   * reorders `bodySlots` — a sort, a page turn, a row inserted above — Preact moves the row's DOM
   * element, and whatever that element holds (a ticked checkbox, a half-typed input, focus, a
   * component's own state), along with it. Omitted, rows are keyed by position, as they always
   * were: state then stays at its old position and describes whichever row lands there.
   *
   * Keys have to be distinct within one table, the ordinary rule for any keyed list; that is not
   * checked. A length that differs from `bodySlots`' is: it throws, because a row with no key of its
   * own would silently fall back to position and bring the bug back for that row alone.
   */
  bodyKeys?: readonly (string | number)[]
  /** Optional `<tfoot>` content. */
  footerSlot?: ComponentChildren
  /**
   * Optional `<caption>` content, the table's accessible name.
   *
   * Omitted, `null` or `false` — the three ways a conditional expression such as
   * `caption={title && title}` says "nothing" — no `<caption>` is rendered at all, the same as
   * Preact renders none of those three as content anywhere else. A caller naming the table through
   * `aria-label`/`aria-labelledby` on a wrapper is unaffected. Anything else passed renders, `0`
   * and `""` included, so a caller whose caption happens to be falsy-but-real still gets one.
   * `captionClass` is how a caller hides it visually (`"sr-only"`) while keeping it for assistive
   * tech; this primitive applies no caption styling of its own beyond the browser default.
   *
   * It also names the scroll area while the table is wider than it (see {@link Table}).
   */
  caption?: ComponentChildren
  /** Extra utilities for the `<caption>`. Ignored when `caption` is omitted. */
  captionClass?: string
  /** Sets `data-e2e` on every body row, for end-to-end selectors. */
  rowDataE2E?: string
  /** Props for body row `index`, such as `useRowCursor`'s `rowProps`. */
  rowProps?: (index: number) => RowCursorRowProps
  /**
   * Below `sm`, draw each body row as a card of its own, its cells one under another, instead of
   * a table that scrolls sideways. The header is then read by screen readers only, so give each
   * cell its column's name with {@link TableCellLabel}. From `sm` up nothing changes. `"lg"` keeps
   * the cards up to `lg`, for a table whose columns do not fit a tablet either; write
   * the cells' own responsive classes for `lg` too (`lg:text-end`, not `sm:text-end`). Default
   * `false`.
   */
  stacked?: boolean | "lg"
  class?: string
}

const wrapper = "bg-surface ring-1 ring-subtle rounded-lg pb-px overflow-x-auto"

/**
 * The classes `stacked` adds below its breakpoint, on the elements `Table` draws itself. Written out
 * for each breakpoint, because Tailwind only finds whole class names. Ported from the stopgap an app
 * wrote with descendant selectors before `Table` had this mode.
 */
const stackedClass = {
  sm: {
    frame: "max-sm:bg-transparent max-sm:ring-0",
    table: "max-sm:block max-sm:divide-y-0 max-sm:bg-transparent",
    head: "max-sm:sr-only",
    body: "max-sm:flex max-sm:flex-col max-sm:gap-3 max-sm:divide-y-0 max-sm:bg-transparent",
    row:
      "max-sm:flex max-sm:flex-col max-sm:gap-3 max-sm:pc-card max-sm:shadow-raised max-sm:p-4 max-sm:*:p-0",
    foot: "max-sm:block max-sm:bg-transparent",
  },
  lg: {
    frame: "max-lg:bg-transparent max-lg:ring-0",
    table: "max-lg:block max-lg:divide-y-0 max-lg:bg-transparent",
    head: "max-lg:sr-only",
    body: "max-lg:flex max-lg:flex-col max-lg:gap-3 max-lg:divide-y-0 max-lg:bg-transparent",
    row:
      "max-lg:flex max-lg:flex-col max-lg:gap-3 max-lg:pc-card max-lg:shadow-raised max-lg:p-4 max-lg:*:p-0",
    foot: "max-lg:block max-lg:bg-transparent",
  },
}

/** The breakpoint a `stacked` table turns into cards below, for its {@link TableCellLabel}s. */
const StackedBelow = createContext<"sm" | "lg">("sm")

/** The components' focus ring, drawn while the scroll area is a Tab stop and a keyboard is on it. */
const scrollerFocus =
  "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus"

/**
 * Whether `caption` means "render one", as opposed to one of the three values a conditional
 * expression produces for "nothing": `undefined`, `null` and `false`. Anything else — including
 * `0` and `""` — renders, so a caller whose real caption happens to be falsy still gets one.
 */
function hasCaption(caption: ComponentChildren): boolean {
  return caption !== undefined && caption !== null && caption !== false
}

/** The `id` of the table's `<caption>`, from the scroll frame that names itself by it. */
const CaptionId = createContext<string | undefined>(undefined)

/**
 * The sideways-scrolling box around the table, a Tab stop while the table is wider than it.
 *
 * A component of its own, so `Table` itself calls no hook: it stays a function that can be called
 * outside a render, which is how its tests read the row keys off the tree it returns. The caption's
 * `id` reaches the caption through {@link CaptionId}, because the caption is one of the children.
 *
 * @param props `named`: whether the table has a caption to name the box by; the caller's class;
 * the table.
 * @returns The box.
 */
function ScrollFrame(
  { named, class: className, children }: {
    named: boolean
    class?: string
    children: ComponentChildren
  },
): JSX.Element {
  const captionId = useId()
  const box = useRef<HTMLDivElement>(null)
  const fits = useSignal(false)

  useEffect(() => {
    const node = box.current
    if (!node) return
    const measure = () => {
      fits.value = node.scrollWidth <= node.clientWidth
    }
    measure()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    // The box keeps its size when only the table's width changes (new rows, a late web font).
    if (node.firstElementChild) observer.observe(node.firstElementChild)
    return () => observer.disconnect()
  }, [])

  const scrolls = !fits.value

  return (
    <div
      ref={box}
      role={scrolls && named ? "region" : undefined}
      aria-labelledby={scrolls && named ? captionId : undefined}
      tabIndex={scrolls ? 0 : undefined}
      class={cn(wrapper, scrolls && scrollerFocus, className)}
    >
      <CaptionId.Provider value={captionId}>{children}</CaptionId.Provider>
    </div>
  )
}

/** The table's `<caption>`, carrying the `id` its scroll frame is named by. */
function TableCaption(
  { class: className, children }: { class?: string; children: ComponentChildren },
): JSX.Element {
  return <caption id={useContext(CaptionId)} class={className}>{children}</caption>
}

/**
 * Data table: a table shell with header, body and optional footer slots that scrolls sideways on a
 * narrow screen, or turns each row into a card there with `stacked`, the caller rendering every
 * cell.
 *
 * Rows are rendered from `bodySlots`, so the caller keeps control of cell content while the
 * primitive owns the divider, hover and spacing utilities. The wrapper scrolls horizontally
 * instead of overflowing the page on narrow screens. Pass `bodyKeys` whenever rows can reorder
 * and carry state of their own; without it a body row is keyed by its position.
 *
 * With `stacked`, below `sm` (`lg` with `stacked="lg"`) the header is visually hidden, each body
 * row is a card (`pc-card` with the raised shadow) with its cells one under another, and the
 * footer is a plain block under the cards; put a {@link TableCellLabel} before each value. The
 * table, its row groups and the rows `Table` draws get explicit roles, so a browser that drops a
 * table's roles when CSS changes its display still exposes a table. The caller's cells keep
 * working as written: `<th scope="col">` in the header still names each column, and `<td>` stays a
 * cell, without roles of their own (Chromium's accessibility tree, read by
 * `pages/e2e/ui/table.spec.ts`, shows both).
 *
 * While the table is wider than its wrapper, the wrapper is a Tab stop, so a keyboard can reach it
 * and scroll it with the arrow keys, and it draws the components' focus ring. With a `caption` it is
 * also a `region` named by that caption; without one it has no role and no name, since none is
 * known. The server cannot know whether the table fits, so it renders the scrolling form, which is
 * right when no script runs. After mount the wrapper is measured, and again whenever it or the
 * table changes size: while the table fits, the Tab stop, the role and the name are dropped,
 * because a stop with nothing to scroll does nothing.
 */
export function Table(
  {
    headerSlot,
    bodySlots,
    bodyKeys,
    footerSlot,
    caption,
    captionClass,
    rowDataE2E,
    rowProps,
    bodyWindow,
    stacked = false,
    class: className,
  }: TableProps & {
    /** DataTable's measured body. Gap i precedes row i, the last gap follows the final row. */
    bodyWindow?: {
      count: number
      body: (element: HTMLTableSectionElement | null) => void
      gap: (index: number) => number
    }
  },
): JSX.Element {
  if (bodyKeys !== undefined && bodyKeys.length !== bodySlots.length) {
    throw new Error(
      `Table: bodyKeys has ${bodyKeys.length} entries for ${bodySlots.length} bodySlots; ` +
        "give every body row a key, or none",
    )
  }

  const named = hasCaption(caption)
  // Explicit roles only in stacked mode: a browser may drop a table's roles once CSS changes its
  // display, and without `stacked` the markup stays exactly as it always was.
  const role = (value: "table" | "rowgroup" | "row") => stacked ? value : undefined
  const below = stacked === "lg" ? "lg" : "sm"
  const phone = (key: keyof typeof stackedClass.sm) =>
    stacked ? stackedClass[below][key] : undefined

  return (
    <ScrollFrame named={named} class={cn(phone("frame"), className)}>
      <StackedBelow.Provider value={below}>
        <table
          aria-rowcount={bodyWindow?.count}
          role={role("table")}
          class={cn("min-w-full divide-y divide-subtle", phone("table"))}
        >
          {named && <TableCaption class={captionClass}>{caption}</TableCaption>}
          <thead role={role("rowgroup")} class={cn("bg-canvas", phone("head"))}>
            <tr
              role={role("row")}
              class="*:whitespace-nowrap *:px-6 *:py-3 text-sm font-medium text-foreground"
            >
              {headerSlot}
            </tr>
          </thead>
          <tbody
            ref={bodyWindow?.body}
            role={role("rowgroup")}
            class={cn("divide-y divide-subtle bg-surface pc-focus-offset-surface", phone("body"))}
          >
            {bodySlots.flatMap((bodySlot, index) => {
              const extra = rowProps?.(index)
              // Preact compares keys loosely. WindowedTable already prefixes its text keys.
              const key = bodyKeys?.[index] ?? index
              const row = (
                <tr
                  key={!bodyWindow && typeof key === "string" ? `s:${key}` : key}
                  role={role("row")}
                  {...extra}
                  class={cn(
                    "text-sm *:px-6 *:py-4 hover:bg-hover",
                    bodyWindow &&
                      "*:wrap-break-word in-data-fixed:[&>td>:is(bdi,span).whitespace-nowrap]:whitespace-normal",
                    bodyWindow && "[&>td]:overflow-auto",
                    phone("row"),
                    extra?.class,
                  )}
                  data-e2e={rowDataE2E}
                >
                  {bodySlot}
                </tr>
              )
              if (!bodyWindow) return row
              const gap = bodyWindow.gap(index)
              const end = index === bodySlots.length - 1 ? bodyWindow.gap(index + 1) : 0
              const group = [row]
              // A gap keyed to the row after it never moves a focused row, which would drop its focus.
              if (gap) {
                group.unshift(
                  <tr key={`gap:${row.key}`} aria-hidden="true" style={{ height: gap }} />,
                )
              }
              if (end) group.push(<tr key="end" aria-hidden="true" style={{ height: end }} />)
              return group
            })}
          </tbody>
          {footerSlot && (
            <tfoot role={role("rowgroup")} class={cn("bg-canvas", phone("foot"))}>
              {footerSlot}
            </tfoot>
          )}
        </table>
      </StackedBelow.Provider>
    </ScrollFrame>
  )
}

/**
 * A column's name shown before a cell's value inside a phone card of a `stacked` {@link Table},
 * hidden from `sm` up (`lg` in a `stacked="lg"` table), where the header names the column.
 *
 * Hidden from screen readers too: they already hear the name from the table's header, which
 * `stacked` hides only visually.
 */
export function TableCellLabel({ children }: { children: ComponentChildren }): JSX.Element {
  const hidden = useContext(StackedBelow) === "lg" ? "lg:hidden" : "sm:hidden"
  return <span aria-hidden="true" class={`text-sm text-muted ${hidden}`}>{children}</span>
}
