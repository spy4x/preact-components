import { useEffect } from "preact/hooks"

/** The undo of each row some call of {@link enhanceLinkChips} has wired, so none is wired twice. */
const wired = new WeakMap<Element, () => void>()

/**
 * Scroll `row` sideways so `chip` sits wholly inside the row's scroll-padding box — clear of the
 * inline-start focus-ring room (`scroll-ps-1`) and the inline-end fade (`scroll-pe-12`), in both
 * left-to-right and right-to-left layouts. Never scrolls the page or any ancestor, unlike
 * `scrollIntoView`.
 *
 * @param row The `ul[data-link-chips]` horizontal scroller.
 * @param chip The focused or current `<a>` inside `row`.
 */
function revealChip(row: HTMLElement, chip: Element): void {
  if (row.scrollWidth <= row.clientWidth) return
  const style = getComputedStyle(row)
  const rtl = style.direction === "rtl"
  const paddingLeft = parseFloat(style.scrollPaddingLeft) || 0
  const paddingRight = parseFloat(style.scrollPaddingRight) || 0
  const rowRect = row.getBoundingClientRect()
  const boxLeft = rowRect.left + row.clientLeft
  const boxRight = boxLeft + row.clientWidth
  const safeLeft = boxLeft + paddingLeft
  const safeRight = boxRight - paddingRight
  const chipRect = chip.getBoundingClientRect()
  let delta = 0
  if (rtl) {
    if (chipRect.right > safeRight) delta = chipRect.right - safeRight
    else if (chipRect.left < safeLeft) {
      delta = Math.max(chipRect.left - safeLeft, chipRect.right - safeRight)
    }
  } else {
    if (chipRect.left < safeLeft) delta = chipRect.left - safeLeft
    else if (chipRect.right > safeRight) {
      delta = Math.min(chipRect.right - safeRight, chipRect.left - safeLeft)
    }
  }
  if (Math.abs(delta) <= 0.01) return
  // Round away from zero so integer `scrollLeft` never leaves a subpixel under the fade.
  const step = delta > 0 ? Math.ceil(delta) : Math.floor(delta)
  if (typeof row.scrollBy === "function") row.scrollBy({ left: step, behavior: "instant" })
  else row.scrollLeft += step
}

/**
 * Wire one `LinkChips` row: reveal its current chip (`aria-current="page"`) now, and on keyboard
 * focus (`focusin` matching `:focus-visible`) reveal the focused chip clear of the row's scroll
 * padding. Pointer focus is left alone so a partly visible chip does not slide away under the
 * pointer before click release.
 *
 * @param row The `ul[data-link-chips]` element.
 * @returns A function that removes the `focusin` listener.
 */
function wire(row: HTMLElement): () => void {
  const current = row.querySelector<Element>('a[aria-current="page"]')
  if (current) revealChip(row, current)
  const onFocusIn = (event: Event) => {
    const target = event.target as { closest?: (selector: string) => Element | null } | null
    const chip = typeof target?.closest === "function" ? target.closest("a") : null
    if (!chip || !row.contains(chip) || !chip.matches(":focus-visible")) return
    revealChip(row, chip)
  }
  row.addEventListener("focusin", onFocusIn)
  return () => row.removeEventListener("focusin", onFocusIn)
}

/**
 * Wire every `LinkChips` row (`ul[data-link-chips]`) inside `root` so keyboard Tab onto a partly
 * hidden chip scrolls it clear of the phone-width fade and focus-ring padding, and so a page whose
 * current chip (`aria-current="page"`) sits off screen loads with it in view.
 *
 * Only the row itself scrolls horizontally, never the page. Calling it again wires only rows not
 * wired yet; without a script the chips stay plain links.
 *
 * @param root Where to look for `LinkChips` rows. Defaults to `document`.
 * @returns A function that unwires the rows this call wired.
 */
export function enhanceLinkChips(root: ParentNode = document): () => void {
  const undos: (() => void)[] = []
  for (const row of root.querySelectorAll<HTMLElement>("ul[data-link-chips]")) {
    if (wired.has(row)) continue
    const undo = wire(row)
    wired.set(row, undo)
    undos.push(() => {
      wired.delete(row)
      undo()
    })
  }
  return () => undos.forEach((undo) => undo())
}

/**
 * Renders nothing; once mounted, wires every `LinkChips` row on the page through
 * {@link enhanceLinkChips}, and unwires them when it unmounts.
 *
 * Made to be a server-rendered page's tiny island under a strict Content Security Policy: it
 * imports Preact's hooks only and emits no inline `<script>`. Re-export it from a file in
 * `islands/` and render it once per page:
 *
 * ```tsx
 * // islands/link-chips-scroll.tsx
 * export { LinkChipsScroll as default } from "@spy4x/preact-ui/link-chips-scroll"
 *
 * // a route
 * import LinkChipsScroll from "../islands/link-chips-scroll.tsx"
 * <LinkChips ariaLabel="Topics" options={topics} />
 * <LinkChipsScroll />
 * ```
 *
 * @returns Nothing.
 */
export function LinkChipsScroll(): null {
  useEffect(() => enhanceLinkChips(document), [])
  return null
}
