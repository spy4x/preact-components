/**
 * The page-level scroll lock `Modal` and `CommandPalette` share. Components built on them, such as
 * `ConfirmDialog` and `SiteSearch`, get it through them; `Lightbox` and `ZoomableImages` lock
 * nothing.
 *
 * `Modal` and `CommandPalette` both lock the page behind them, and either can open over the other,
 * so the lock counts its holders: the first one records the page's styles and locks, the last one
 * to let go restores them, whatever order they let go in. `browserPage.lock()` measures the width
 * gain inline so it can clamp `html` and `body` together when needed; the three helpers —
 * {@link clientWidthWithoutScrollbar}, {@link scrollLockPadding} and {@link applyScrollLock} — stay
 * exported for an overlay that has to lock some other document.
 *
 * @module
 */

/**
 * Padding, in pixels, that keeps a scroll-locked page from shifting.
 *
 * Locking the page removes its scrollbar, which widens the layout by the scrollbar's width and slides
 * every centred element sideways — measured in headless Chromium at a 1000px viewport, the document's
 * `clientWidth` goes 985 → 1000. Padding the body by exactly that gain cancels it, so this is the
 * difference between the width inside the scrollbar container and the width with it removed:
 * `clientWidthLocked - clientWidthBefore`. Overlay scrollbars measure equal, give `0`, and write no
 * padding.
 *
 * External callers pass widths from {@link clientWidthWithoutScrollbar} and a plain read before
 * locking (while `browserPage.lock()` measures inline), so the arithmetic itself is unit-testable
 * and free of layout. Reading the *after* value once the lock
 * is in place instead would be a bug with a shape: the subtraction collapses to `0` and the page
 * still shifts, which is exactly what the first version of this component did until a browser said
 * otherwise.
 *
 * @param clientWidthBefore `document.documentElement.clientWidth` before the lock.
 * @param clientWidthLocked The same read with the scrollbar clamped away.
 * @returns A non-negative pixel count; `0` when the page reserves no width.
 */
export function scrollLockPadding(clientWidthBefore: number, clientWidthLocked: number): number {
  return Math.max(0, clientWidthLocked - clientWidthBefore)
}

/** The scrollable element whose scrollbar a lock removes. A structural subset of `HTMLElement`. */
export interface ScrollLockHost {
  /** Inline `overflow` — read in, saved, and written back. */
  style: { overflow: string }
  /** `Element.clientWidth`: the layout width inside the scrollbar. */
  readonly clientWidth: number
}

/**
 * Read the layout width once the scrollbar clamping is in place.
 *
 * The gain the lock causes is not a constant and not readable in advance: it is the scrollbar the
 * page currently shows, `0` when it shows none. The only honest way to get it is to clamp and read —
 * `overflow: hidden` is written, `clientWidth` is read back, the previous value is restored in
 * `finally`. The component then writes the lock itself, and
 * {@link scrollLockPadding} turns the before/after pair into padding.
 *
 * Structurally typed (see {@link ScrollLockHost}) so the write/read/restore sequence is drivable with
 * a stub, and a browser is needed only to prove the DOM's answer matches the arithmetic.
 *
 * @param host The scroll container, normally `document.documentElement`.
 * @returns `clientWidth` with the scrollbar removed.
 */
export function clientWidthWithoutScrollbar(host: ScrollLockHost): number {
  const previousOverflow = host.style.overflow
  try {
    host.style.overflow = "hidden"
    return host.clientWidth
  } finally {
    host.style.overflow = previousOverflow
  }
}

/** The two elements a page-level scroll lock has to touch, and the styles it replaces. */
export interface ScrollLockTarget {
  /** The scrolling element: `html` in standards mode, `body` in quirks mode. */
  scrollingElement: { style: { overflow: string } } | null
  /** The body, which carries the compensating padding. */
  body: { style: { overflow: string; paddingRight: string } }
}

/** A held lock, undone by {@link ScrollLock.release}. */
export interface ScrollLock {
  /** Restore both elements to what they had before the lock. */
  release: () => void
}

/**
 * Lock page scrolling without moving the page, and hand back how to undo it.
 *
 * Two things, and the second is the one that is easy to get wrong: `overflow: hidden` on `body` alone
 * does **not** stop the page scrolling — measured in headless Chromium, `window.scrollTo(0, 900)` with
 * `body { overflow: hidden }` set moved the page to 1623 — because the default scroll container is the
 * document element. So the lock is written on `document.scrollingElement` (the platform's own answer
 * to "which element scrolls this document"; quirks mode answers `body`), and the padding is written on
 * the body, which is where a page's content is. `body`'s own `overflow` is locked only when `body`
 * is the scrolling element (or there is none) or `lockBody` is true (a body that scrolls itself):
 * setting `overflow: hidden` on a full-height body (`html, body { height: 100% }`) alongside `html`
 * loses the scroll position in Chromium.
 *
 * Previous inline values are captured and restored, not blanked, so a host that had its own
 * `overflow` or `padding-right` keeps them. Structurally typed (see {@link ScrollLockTarget}) so which
 * element a document gets locked through is a decision a unit test can hold, with no DOM.
 *
 * @param document The document to lock; `globalThis.document` at the call site.
 * @param padding Pixels of right padding that cancel the width the scrollbar was taking.
 * @param lockBody Lock `document.body.style.overflow` even when `scrollingElement` is not `body`,
 *   for layouts where `body` scrolls itself (`auto` or `scroll`).
 * @returns The held lock.
 */
export function applyScrollLock(
  document: ScrollLockTarget,
  padding: number,
  lockBody = false,
): ScrollLock {
  const { scrollingElement: scroller, body } = document
  const locksBody = !scroller || scroller === body || lockBody
  const scrollerStyle = scroller?.style
  const bodyStyle = body.style
  const previousScrollerOverflow = scrollerStyle ? scrollerStyle.overflow : ""
  const previousBodyOverflow = bodyStyle.overflow
  const previousPadding = bodyStyle.paddingRight

  if (scrollerStyle) scrollerStyle.overflow = "hidden"
  if (locksBody) bodyStyle.overflow = "hidden"
  bodyStyle.paddingRight = `${padding}px`

  return {
    release: () => {
      if (scrollerStyle) scrollerStyle.overflow = previousScrollerOverflow
      if (locksBody) bodyStyle.overflow = previousBodyOverflow
      bodyStyle.paddingRight = previousPadding
    },
  }
}

/** The computed `overflow-y` of the page's root element and of its body. */
export interface PageOverflow {
  /** `getComputedStyle(document.documentElement).overflowY`. */
  html: string
  /** `getComputedStyle(document.body).overflowY`. */
  body: string
}

/** Whether an `overflow-y` value stops its box scrolling. */
function stopsScrolling(overflow: string): boolean {
  return overflow === "hidden" || overflow === "clip"
}

/** Whether an `overflow-y` value makes its box scroll. */
function scrolls(overflow: string): boolean {
  return overflow === "auto" || overflow === "scroll"
}

/**
 * Whether something already keeps the page from scrolling, by an inline style or by a class.
 *
 * Which box scrolls the page depends on the root element. While `html` computes `overflow-y:
 * visible`, CSS hands the body's `overflow` to the viewport, so the body's value decides. Once
 * `html` sets an overflow of its own, the viewport takes that one and the body keeps its own: the
 * page is locked only when `html` stops scrolling and the body is not a scroller itself. That rules
 * out two layouts a read of either element alone gets wrong — `html { overflow-y: hidden }` over a
 * body that scrolls (`auto` or `scroll`), and `body { overflow: hidden }` under an `html` that
 * scrolls.
 *
 * @param page The computed `overflow-y` of `html` and `body`.
 * @returns `true` when the page cannot scroll now.
 */
export function pageScrollLocked(page: PageOverflow): boolean {
  if (page.html === "visible") return stopsScrolling(page.body)
  return stopsScrolling(page.html) && !scrolls(page.body)
}

/** What a counted lock needs from the page: whether it is locked already, and how to lock it. */
export interface ScrollLockPage {
  /** Whether something other than this lock already keeps the page from scrolling. */
  locked: () => boolean
  /** Lock the page and hand back how to undo it. */
  lock: () => ScrollLock
}

/**
 * A scroll lock shared by any number of holders, over one page.
 *
 * The first holder asks the page whether it is locked already: if so, by an app's class or its own
 * inline style, the lock writes nothing, so that lock keeps its padding; if not, it locks the page.
 * Later holders only add to the count, so a second overlay never measures a page with no scrollbar
 * and zeroes the padding. The last holder to release restores what the first one recorded, so a
 * holder that lets go early leaves the page locked under the overlays still open. Releasing one
 * holder twice counts once.
 *
 * @param page The page to lock; {@link acquireScrollLock} uses the browser's `document`.
 * @returns A function that adds one holder and returns its lock.
 */
export function countedScrollLock(page: ScrollLockPage): () => ScrollLock {
  let holders = 0
  let held: ScrollLock | null = null
  return () => {
    if (holders === 0) held = page.locked() ? null : page.lock()
    holders++
    let released = false
    return {
      release: () => {
        if (released) return
        released = true
        holders--
        if (holders > 0) return
        held?.release()
        held = null
      },
    }
  }
}

/** Read the computed `overflow-y` of `html` and `body`. */
function readPageOverflow(): PageOverflow {
  const { documentElement, body } = document
  const overflowY = (element: Element) => getComputedStyle(element).overflowY
  return { html: overflowY(documentElement), body: overflowY(body) }
}

/** The browser's page: its computed overflow, and the measure-then-lock sequence. */
const browserPage: ScrollLockPage = {
  locked: () => pageScrollLocked(readPageOverflow()),
  lock: () => {
    const page = readPageOverflow()
    const bodyScrolls = scrolls(page.body)
    const { documentElement, body } = document
    const ownBody = bodyScrolls && page.html !== "visible"
    const bodyOnly = bodyScrolls && !ownBody
    const x = globalThis.scrollX ?? 0
    const y = globalThis.scrollY ?? 0
    const bodyTop = body.scrollTop
    const bodyLeft = body.scrollLeft
    const docBefore = documentElement.clientWidth
    const bodyBefore = body.clientWidth
    const docStyle = documentElement.style
    const bodyStyle = body.style
    const scroller = document.scrollingElement
    const quirksBody = scroller === body || scroller == null
    const clampDoc = !bodyOnly && !quirksBody
    const clampBody = bodyScrolls || quirksBody
    const prevDoc = docStyle.overflow
    const prevBody = bodyStyle.overflow
    let padding: number
    try {
      if (clampDoc) docStyle.overflow = "hidden"
      if (clampBody) bodyStyle.overflow = "hidden"
      padding = Math.max(
        scrollLockPadding(docBefore, documentElement.clientWidth),
        scrollLockPadding(bodyBefore, body.clientWidth),
      )
    } finally {
      if (clampDoc) docStyle.overflow = prevDoc
      if (clampBody) bodyStyle.overflow = prevBody
    }
    // While `html` is `visible`, CSS propagates `body`'s overflow to the viewport: locking `html`
    // breaks that propagation and collapses a full-height body's scroll position to 0.
    // The cast is the DOM's own gap: `Document.scrollingElement` is typed `Element | null` even
    // though the spec makes it an element with inline styles.
    const lock = applyScrollLock(
      bodyOnly ? { scrollingElement: null, body } : document as unknown as ScrollLockTarget,
      padding,
      ownBody,
    )
    // Clamping before padding is written can shift scroll via anchoring; restore the saved offset.
    if ((globalThis.scrollY ?? 0) !== y || (globalThis.scrollX ?? 0) !== x) {
      globalThis.scrollTo?.({ left: x, top: y, behavior: "instant" })
    }
    if (body.scrollTop !== bodyTop || body.scrollLeft !== bodyLeft) {
      if (typeof body.scrollTo === "function") {
        body.scrollTo({ left: bodyLeft, top: bodyTop, behavior: "instant" })
      } else {
        if (body.scrollTop !== bodyTop) body.scrollTop = bodyTop
        if (body.scrollLeft !== bodyLeft) body.scrollLeft = bodyLeft
      }
    }
    return lock
  },
}

let acquire: (() => ScrollLock) | null = null

/**
 * Hold the page's scroll lock until the returned lock is released.
 *
 * The one lock `Modal` and `CommandPalette` share (see {@link countedScrollLock}): call it when an
 * overlay of your own opens, and release it when that overlay closes, so the page stays locked while
 * any overlay is open and gets its own styles back after the last one closes. Call it only in the
 * browser, from an effect or an event handler.
 *
 * @returns This holder's lock; releasing it twice counts once.
 */
export function acquireScrollLock(): ScrollLock {
  acquire ??= countedScrollLock(browserPage)
  return acquire()
}
