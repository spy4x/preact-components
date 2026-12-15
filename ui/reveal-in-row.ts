/** A horizontal span in viewport pixels: what `getBoundingClientRect()` gives for `left`/`right`. */
interface Span {
  left: number
  right: number
}

/**
 * How far to scroll a sideways row so the item a reader picked shows with room around it. Nothing
 * when the row does not overflow or the item already sits whole between the edge fades; otherwise
 * the distance that centres it, so a neighbour shows past it. Near either end the browser clamps
 * the scroll, so the first or last item ends at the row's padded edge instead.
 *
 * @param row The row's visible box (its padding box) in viewport pixels.
 * @param item The item's box in viewport pixels.
 * @param inset The width of the fade on each edge, which the item must clear.
 * @param overflows Whether the row is wider inside than it shows.
 * @returns Pixels to add to the row's `scrollLeft`; `0` means leave it.
 */
export function revealOffset(row: Span, item: Span, inset: number, overflows: boolean): number {
  if (!overflows) return 0
  if (item.left >= row.left + inset && item.right <= row.right - inset) return 0
  return (item.left + item.right) / 2 - (row.left + row.right) / 2
}

/**
 * Scroll `list` sideways so `tab` shows clear of the 2 rem edge fades ({@link revealOffset}), and
 * never the page, as `scrollIntoView` would. Measured in viewport pixels, so the same sum holds in
 * a right-to-left row, whose `scrollLeft` runs from `0` down.
 */
export function revealInRow(list: HTMLElement, tab: HTMLElement): void {
  const left = list.getBoundingClientRect().left + list.clientLeft
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
  const offset = revealOffset(
    { left, right: left + list.clientWidth },
    tab.getBoundingClientRect(),
    2 * rem,
    list.scrollWidth > list.clientWidth,
  )
  if (offset !== 0) list.scrollLeft += offset
}
