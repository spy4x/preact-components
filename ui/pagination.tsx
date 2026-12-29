import { cn } from "@spy4x/preact-cn"
import { join } from "@spy4x/preact-cn/join"
import type { JSX } from "preact"
import { Button } from "./button.tsx"
import { useLabels } from "./i18n.tsx"
import { TOUCH_TARGET } from "./touch-target.ts"

/**
 * The current page's look over the outline button: the accent tint a pressed `FilterBar` trigger
 * uses, never the accent fill, which is the view's one primary action; the heavier weight marks it
 * by more than colour.
 */
const CURRENT_PAGE =
  "border-selected bg-selected-soft text-selected hover:bg-selected-soft-hover font-semibold"

/** One item of the range a pagination control renders: a real page, or a collapsed run of pages. */
export type PageRangeItem = { page: number } | { gap: "gap" }

export interface PaginationProps {
  /** Current page, `1`-based. Clamped into `1…pageCount` before rendering. */
  page: number
  /** Total number of pages. `0` renders nothing at all. */
  pageCount: number
  /** Called with the page the user asked for. The component never changes `page` itself. */
  onChange: (page: number) => void
  /**
   * Accessible name of the `nav` landmark. Defaults to `"Pagination"`.
   * If a page has multiple pagers, give each a distinct label that names its list,
   * such as "Orders" or "Invoices".
   */
  label?: string
  /** Text of the previous control. Defaults to `"Previous"`. */
  previousLabel?: string
  /** Text of the next control. Defaults to `"Next"`. */
  nextLabel?: string
  /**
   * Accessible name of the previous control, which must contain its visible `previousLabel` so a
   * person who speaks the label can still press it. Defaults to `"Previous page"`. When you pass
   * `previousLabel` and not this, the control has no separate name and its text names it.
   */
  previousName?: string
  /**
   * Accessible name of the next control, which must contain its visible `nextLabel`. Defaults to
   * `"Next page"`. When you pass `nextLabel` and not this, the control's text names it.
   */
  nextName?: string
  /**
   * Accessible name of one page number, as a function of that number. Defaults to
   * `` (page) => `Page ${page}` ``.
   *
   * A function rather than a string, because a translation needs the number and where it falls in
   * the sentence is the translator's business, not this component's.
   */
  pageLabel?: (page: number) => string
  class?: string
}

/** Longest range still listed in full; past this the middle collapses. */
const fullListLimit = 7

/** Pages kept next to the current one, on each side. */
const sideWidth = 2

/**
 * Collapse a page range into the items a pagination control renders.
 *
 * Pure and DOM-free, so the collapsing rules are unit-testable on their own. A range of up to
 * {@link fullListLimit} pages is listed in full. Past that, three rules hold together, in this order:
 *
 * - the first and last page are always shown;
 * - the current page keeps {@link sideWidth} neighbours on **both** sides, as far as the ends of
 *   the range allow — where the window runs off an end it slides back inside rather than shrinking,
 *   so the control keeps one width wherever the reader is;
 * - a `…` always stands for at least two pages. Where a window would leave a single page between
 *   itself and an end, that page is written out instead of marked: a `…` takes the same room as the
 *   number and says less.
 *
 * That last rule is why a collapsed range can show more page numbers than {@link fullListLimit} —
 * it swallows a page by dropping the `…` that would have hidden it. {@link sideWidth} bounds how
 * much the control renders. A collapsed range renders at most
 * `2 * sideWidth + 5` items, **nine** as this module is configured: the window is
 * `2 * sideWidth + 1` pages, and each end adds at most two more items — the first or last page and
 * a `…`, or the two pages the window swallowed in place of that `…`.
 *
 * Two at each end rather than `sideWidth`, and the difference matters as soon as anyone changes the
 * constant. The swallow is bounded by {@link windowAround}'s own literals, which ask whether fewer
 * than two pages would be left behind a mark, so it takes two pages however wide the window is.
 *
 * `sideWidth` is a constant of this module and not a parameter, so what the unit suite can pin is
 * the number the library ships rather than the formula: it walks every page of every total up to 60
 * and asserts both that nothing exceeds nine and that nine is
 * reached, which is what turns a change that widens the swallow, or narrows the window, red.
 *
 * `page` is clamped into `1…pageCount` first.
 *
 * The `page` of a {@link PageRangeItem} is always a real page number; `"gap"` is a sentinel only
 * ever used by the `gap` branch of the union.
 *
 * @param page Current page, `1`-based. Non-integers are rounded.
 * @param pageCount Total number of pages; `0` or fewer yields `[]`.
 * @returns The items to render, in order: `[{ page: 1 }, { gap: "gap" }, …]`.
 */
export function pageRange(page: number, pageCount: number): PageRangeItem[] {
  if (pageCount < 1) return []

  const current = Math.max(1, Math.min(pageCount, Math.round(page)))
  if (pageCount <= fullListLimit) {
    return Array.from({ length: pageCount }, (_, index) => ({ page: index + 1 }))
  }

  // Which pages the window shows, when the range is long enough to need one.
  const { from, to } = windowAround(current, pageCount)

  const items: PageRangeItem[] = []
  if (from > 1) items.push({ page: 1 }, { gap: "gap" })

  for (let number = from; number <= to; number++) items.push({ page: number })

  if (to < pageCount) items.push({ gap: "gap" }, { page: pageCount })

  return items
}

/**
 * The run of page numbers a long range shows around the current page.
 *
 * Derived rather than searched. Centre {@link sideWidth} pages on each side of the current page,
 * slide the window back inside the range if it hangs off an end, then let each edge swallow a page
 * it would otherwise have hidden behind a `…` on its own. Both adjustments only ever widen the
 * window, so the neighbours the first step granted are never taken away again: page 5 of 10 keeps
 * a neighbour on each side.
 *
 * Called only for `pageCount > fullListLimit`, which is more than the five pages a window holds, so
 * the range is always long enough to hold it.
 *
 * @param current Current page, already clamped into `1…pageCount`.
 * @param pageCount Total number of pages.
 * @returns The inclusive first and last page of the window.
 */
function windowAround(current: number, pageCount: number): { from: number; to: number } {
  let from = current - sideWidth
  let to = current + sideWidth

  if (from < 1) {
    to = Math.min(pageCount, to + (1 - from))
    from = 1
  }
  if (to > pageCount) {
    from = Math.max(1, from - (to - pageCount))
    to = pageCount
  }

  // A mark in front of the window would hide pages `2 … from - 1`, and one behind it pages
  // `to + 1 … pageCount - 1`. Fewer than two of them is not worth a mark, so the window takes them.
  if (from <= 3) from = 1
  if (to >= pageCount - 2) to = pageCount

  return { from, to }
}

/**
 * Utilities that make an `aria-disabled` control look and feel disabled.
 *
 * `Button`'s own `disabled:` utilities are gated on the native attribute, which this component does
 * not use — see {@link Pagination} for why — so the same two effects are spelled out against the
 * aria state instead.
 */
const ariaDisabledClasses = "aria-disabled:pointer-events-none aria-disabled:opacity-50"

/**
 * Previous and Next: `shrink-0`, because `min-w-11` replaces a flex item's `min-width: auto`, and
 * without it the page list squeezes the button narrower than its label.
 */
const endClasses = join(TOUCH_TARGET, "shrink-0", ariaDisabledClasses)

/**
 * The nav is its own container, and the rows follow its width, not the window's: a pager in a
 * narrow column of a wide screen needs the phone layout too. Below `@xl` (36rem, 576 px) it wraps
 * into two rows, the page list first and full width, then Previous and Next side by side; from
 * `@xl` it is one row, Previous · numbers · Next. One row of the longest range, nine items at 36 px,
 * measured 510 px with the English labels (Previous 83, list 362, Next 58, two 4 px gaps), so
 * `@lg` (512 px) would leave 2 px for a longer translation and `@xl` leaves 66 px. Only CSS
 * moves the list, so the Tab order stays Previous, numbers, Next at every width.
 */
const navClasses = "@container flex flex-wrap items-center justify-center gap-1"

/** `flex-wrap`: a long range still wraps inside its own row rather than running past the edge. */
const pageListClasses =
  "order-first flex w-full flex-wrap items-center justify-center gap-1 @xl:order-none @xl:w-auto"

/** The English words of `Pagination`, each one a prop of its own. */
const PAGINATION_LABELS: Required<
  Pick<
    PaginationProps,
    "label" | "previousLabel" | "nextLabel" | "previousName" | "nextName" | "pageLabel"
  >
> = {
  label: "Pagination",
  previousLabel: "Previous",
  nextLabel: "Next",
  previousName: "Previous page",
  nextName: "Next page",
  pageLabel: (page) => `Page ${page}`,
}

/**
 * Page numbers with the long runs collapsed, plus previous/next.
 *
 * Controlled: `page` is rendered as given (clamped) and every request leaves through `onChange`,
 * so a caller can drive it from a URL param or a signal. Nothing is kept internally. `pageCount` of
 * `0` renders nothing; `1` renders the single page marked `aria-current="page"` and no controls at
 * all, because a list with one page has nowhere to go and two dead tab stops on it would cost every
 * reader who tabs past them something and gain nobody anything.
 *
 * **From two pages up, Previous and Next are always rendered**, and carry `aria-disabled="true"`
 * where they cannot act. The two obvious alternatives both lose the keyboard user's place at the
 * moment they reach
 * the end, which is exactly when they are pressing the control: unmounting it destroys the element
 * under their focus, and setting the native `disabled` attribute on a focused button takes focus
 * off it — measured in the headless Chromium this repository drives, where `document.activeElement`
 * went from the button to `<body>` on the same line that set the attribute. `aria-disabled` leaves
 * focus alone, and Chromium's accessibility tree reports the control as disabled for either
 * spelling, so nothing is given up by choosing it. What it does not do is stop the press: a real
 * Space press still fires a click on an `aria-disabled` button, measured the same way, so each
 * handler checks the end it guards before calling `onChange`.
 *
 * The one-page case does mean the two controls mount and unmount as `pageCount` crosses between `1`
 * and `2`. That is the caller's data changing under the control rather than a step the reader took
 * inside it, so nobody's focus is on a control at that moment — which is the whole difference from
 * paging to an end.
 *
 * It takes its container's full width and lays out by that width, so put it in a block or a
 * stretched column, never in a shrink-to-fit flex row, where it would collapse to nothing.
 */
export function Pagination(
  {
    page,
    pageCount,
    onChange,
    label: labelProp,
    previousLabel: previousLabelProp,
    nextLabel: nextLabelProp,
    previousName: previousNameProp,
    nextName: nextNameProp,
    pageLabel: pageLabelProp,
    class: className,
  }: PaginationProps,
): JSX.Element | null {
  const { label, previousLabel, nextLabel, previousName, nextName, pageLabel } = useLabels(
    "Pagination",
    PAGINATION_LABELS,
    {
      label: labelProp,
      previousLabel: previousLabelProp,
      nextLabel: nextLabelProp,
      previousName: previousNameProp,
      nextName: nextNameProp,
      pageLabel: pageLabelProp,
    },
    { pageLabel: ["page"] },
  )
  // A caller's own visible text must not sit under a default name that does not contain it.
  const previousAriaLabel = previousLabelProp !== undefined && previousNameProp === undefined
    ? undefined
    : previousName
  const nextAriaLabel = nextLabelProp !== undefined && nextNameProp === undefined
    ? undefined
    : nextName
  if (pageCount < 1) return null

  const current = Math.max(1, Math.min(pageCount, Math.round(page)))
  const atStart = current === 1
  const atEnd = current === pageCount
  const showsControls = pageCount > 1

  return (
    <nav aria-label={label} class={cn(navClasses, className)}>
      {showsControls && (
        <Button
          variant="outline"
          size="md"
          class={endClasses}
          aria-disabled={atStart ? "true" : undefined}
          aria-label={previousAriaLabel}
          onClick={() => {
            if (!atStart) onChange(current - 1)
          }}
        >
          {previousLabel}
        </Button>
      )}
      <ul class={pageListClasses}>
        {pageRange(current, pageCount).map((item, index) =>
          !("page" in item)
            ? (
              <li key={`gap-${index}`} aria-hidden="true" class="px-1 text-muted">
                …
              </li>
            )
            : (
              <li key={item.page}>
                <Button
                  variant="outline"
                  size="md"
                  aria-current={item.page === current ? "page" : undefined}
                  aria-label={pageLabel(item.page)}
                  class={cn(TOUCH_TARGET, item.page === current && CURRENT_PAGE)}
                  onClick={() => onChange(item.page)}
                >
                  {item.page}
                </Button>
              </li>
            )
        )}
      </ul>
      {showsControls && (
        <Button
          variant="outline"
          size="md"
          class={endClasses}
          aria-disabled={atEnd ? "true" : undefined}
          aria-label={nextAriaLabel}
          onClick={() => {
            if (!atEnd) onChange(current + 1)
          }}
        >
          {nextLabel}
        </Button>
      )}
    </nav>
  )
}
