import type { RefObject } from "preact"
import { useEffect, useLayoutEffect, useRef } from "preact/hooks"
import {
  focusRow,
  type Removal,
  removedIndex,
  startRemoval,
} from "./use-focus-after-removal-internals.ts"

/** The id of a row: what the caller's list of ids holds. */
export type RowId = string | number

/** Options of {@link useFocusAfterRemoval}. */
export interface FocusAfterRemovalOptions {
  /**
   * Where focus goes when no row can take it: the last row left, or none of the rows that may take
   * it has a control. Such as the button that adds a row, or the section's heading with
   * `tabIndex={-1}`. Without one, focus falls to the page's body then.
   */
  fallback?: () => HTMLElement | null | undefined
  /**
   * The control of a row that takes focus. Defaults to the row's first enabled button, link or
   * visible kind of field, or element with a `tabindex` of 0 or more. A row for which it returns
   * nothing is passed over, and so is a row whose control did not take focus, such as a button that
   * is not shown or one inside a disabled `<fieldset>`.
   */
  target?: (row: Element) => HTMLElement | null | undefined
  /**
   * Whether a row before the removed one may take focus when no later row can. Defaults to `true`:
   * removing the last of several rows moves focus to the row before it. `false` skips the earlier
   * rows for {@link FocusAfterRemovalOptions.fallback}.
   */
  earlier?: boolean
}

/** What a row's default focus target matches: its first control a person can reach. */
const FOCUSABLE =
  `button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex^="-"])`

/**
 * Keeps focus on the page when a row leaves a list because its own removal went through.
 *
 * A row's "Remove" button, or the menu that holds it, goes with the row, and focus then falls to
 * the page's body: a keyboard user starts again from the top, and a screen reader says nothing.
 * This hook moves focus to the row that took the removed one's place, else to the nearest later row
 * whose control takes focus, else to the nearest earlier one, else to `fallback()`.
 *
 * It acts only on a removal it was told about: a row whose id was `removingId` and then left
 * `ids`. A row that leaves for another reason (a filter, a reload, someone else's change) moves
 * nothing, and neither does a removal that ended with the row still there, such as a refusal.
 *
 * Take the row out of `ids` in the same update that clears `removingId`, or earlier, while the
 * removal still runs; never later. The hook stops waiting when `removingId` clears with the row
 * still in `ids`, so a list that is loaded again one render after the request ended moves nothing
 * and focus falls to the body. A row that leaves early moves focus once, when it leaves: the end of
 * its request moves nothing more. Focus the person moved to another control in the meantime is left
 * where it is: the hook moves focus only when it is lost, on the body or on an element that left
 * the page.
 *
 * `list` is the element whose children are the rows, one child per id and in the order of `ids`: a
 * `<ul>` of `<li>`, or a `<tbody>` of `<tr>`. Keep that element mounted when the last row leaves,
 * or pass a `fallback` that does not need it. A confirmation dialog for the removal belongs inside
 * its row, so that it leaves with the row: a dialog still open when the row goes holds focus, and
 * the move is lost.
 *
 * @param list The element whose children are the rows.
 * @param ids The rows' ids, in the order drawn; `null` or `undefined` while they are not loaded.
 * @param removingId The id of the row whose removal is running, else `null`.
 * @param options The fallback, the control of a row to focus, and whether earlier rows count.
 */
export function useFocusAfterRemoval(
  list: RefObject<HTMLElement>,
  ids: readonly RowId[] | null | undefined,
  removingId: RowId | null | undefined,
  options: FocusAfterRemovalOptions = {},
): void {
  const { current: state } = useRef<Removal>({ known: ids })
  startRemoval(state, removingId)
  const key = ids ? JSON.stringify(ids) : null
  useEffect(() => {
    const from = removedIndex(state, ids, removingId, globalThis.document?.activeElement ?? null)
    if (from === null) return
    const { fallback, target = firstControl, earlier = true } = options
    focusRow(Array.from(list.current?.children ?? []), from, target, earlier, fallback)
  }, [key, removingId])
}

/**
 * Keeps focus on the page when the focused control inside `container` leaves it, or when the whole
 * container leaves.
 *
 * A button that a render removes takes focus with it, and focus falls to the page's body: a
 * keyboard user starts again from the top. When focus was inside `container` before a render and
 * is on the body once that render is in the page, this hook focuses what `fallback()` returns. It
 * runs in a layout effect, in the same commit that removed the control, so focus never rests on the
 * body in between.
 *
 * Focus the person moved somewhere else is left alone, and so is a render that kept focus inside
 * the container. `fallback()` may return `null` to move nothing, such as when the control left for
 * a reason the caller does not answer.
 *
 * When the component unmounts with focus inside `container`, it focuses `fallback()` too, unless
 * that element is inside the container that is leaving. That holds for a container first drawn
 * after the mount, such as a card that mounted hidden: the element is looked up as it leaves.
 *
 * @param container The element focus is kept for. Read before each render, after its commit, and
 *   at unmount.
 * @param fallback Where focus goes, read only when it is needed.
 */
export function useFocusFallback(
  container: RefObject<HTMLElement>,
  fallback: () => HTMLElement | null | undefined,
): void {
  const latest = useRef(fallback)
  /** The container as the last commit left it: it may first appear after the mount. */
  const shown = useRef<HTMLElement | null>(null)
  // Read while rendering, before the render reaches the page: once a focused control is gone, focus
  // has already fallen to the body. A server render has no document.
  const hadFocus = Boolean(container.current?.contains(globalThis.document?.activeElement ?? null))

  useLayoutEffect(() => {
    latest.current = fallback
    const element = container.current
    shown.current = element
    const active = globalThis.document?.activeElement ?? null
    if (!hadFocus || element?.contains(active)) return
    if (active && active !== active.ownerDocument.body) return
    fallback()?.focus()
  })

  // The caller may unmount the container instead of changing it. Effect cleanups run while its
  // markup is still in the page, so focus can still be asked about there. The element is looked up
  // then, not at mount: a container rendered only later, such as a card shown after it mounted
  // hidden, is the one leaving.
  useLayoutEffect(() => {
    return () => {
      const element = container.current ?? shown.current
      if (!element?.isConnected || !element.contains(element.ownerDocument.activeElement)) return
      const target = latest.current()
      if (target && !element.contains(target)) target.focus()
    }
  }, [])
}

/** A row's first control a person can reach, or `null`. */
function firstControl(row: Element): HTMLElement | null {
  return row.querySelector<HTMLElement>(FOCUSABLE)
}
