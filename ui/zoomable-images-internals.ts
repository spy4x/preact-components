/**
 * The DOM marking behind `ZoomableImages`: which images become a keyboard-reachable control, what
 * is written on them and their links, and how all of it is taken off again. Apart from the
 * component so it can be tested with a stub element instead of a browser. Not an entry point of
 * the package: an app imports `./zoomable-images.tsx` alone.
 *
 * @module
 */

/**
 * The view of a clicked element this component needs.
 *
 * Structural rather than `HTMLImageElement` so {@link resolveImage} is a pure decision that a test
 * can drive with a stub — no DOM, no jsdom.
 */
export interface ImageElementLike {
  /** `Element.matches`. */
  matches(selector: string): boolean
  /** Resolved URL property, when the element has one. */
  src?: string
  /** `alt` property, when the element has one. */
  alt?: string
  /**
   * Attribute reader, used when the properties are absent, and for the `data-lightbox-src`,
   * `data-lightbox-webp` and `data-lightbox-alt` attributes that name a full file to open instead.
   */
  getAttribute?: (name: string) => string | null
  /**
   * Visibility reader (`Element.checkVisibility`), used to skip hidden images when building a
   * lightbox sequence. Absent on unit stubs, which are treated as visible.
   */
  checkVisibility?: (options?: { visibilityProperty?: boolean }) => boolean
}

/**
 * The `alt` an image will open the lightbox with: its own, trimmed, or `fallbackAlt` — also
 * trimmed, so a caller who passes whitespace (`" "`) is refused exactly like one who passes `""`,
 * not treated as a real name because a non-empty string happens to be truthy. One rule, called by
 * both halves that need it: {@link resolveImage} substitutes it into the image it hands back, and
 * {@link markZoomable} calls it before touching the DOM at all, so the two can never disagree about
 * whether a given image has a real description.
 *
 * @param rawAlt The image's own `alt` attribute, or `null`/`undefined` when it has none.
 * @param fallbackAlt `alt` used when the image has none.
 * @returns The trimmed, substituted `alt` — empty only when both `rawAlt` and `fallbackAlt`,
 * trimmed, are.
 */
export function zoomableAlt(rawAlt: string | null | undefined, fallbackAlt: string): string {
  return (rawAlt ?? "").trim() || fallbackAlt.trim()
}

/** Attribute naming the full file an image opens instead of its own `src`. */
export const FULL_SRC = "data-lightbox-src"
/** Attribute naming a WebP of that full file. */
export const FULL_WEBP = "data-lightbox-webp"
/** Attribute describing that full file. */
export const FULL_ALT = "data-lightbox-alt"

/** The element's non-blank `data-lightbox-src`, trimmed, or `""` when it has none. */
export function fullSrc(element: ImageElementLike): string {
  return element.getAttribute?.(FULL_SRC)?.trim() ?? ""
}

/**
 * The `alt` the lightbox opens an element with: its `data-lightbox-alt` when it names a full file
 * and describes it, else its own, else `fallbackAlt` — all through {@link zoomableAlt}, so
 * {@link resolveImage} and {@link markZoomable} refuse the same images.
 */
export function openedAlt(
  element: ImageElementLike,
  ownAlt: string | null | undefined,
  fallbackAlt: string,
): string {
  const fullAlt = fullSrc(element) ? element.getAttribute?.(FULL_ALT)?.trim() : ""
  return zoomableAlt(fullAlt || ownAlt, fallbackAlt)
}

/** Attribute marking an image this component has made zoomable, so cleanup knows what it owns. */
export const MARKER = "data-lightbox-zoom"

/**
 * The components' focus ring, in `Button`'s colour, for an image that becomes a Tab stop. It is an
 * outline drawn just inside the image's edge: a frame such as `WindowFrame` clips anything outside
 * the image, and an inset ring would be painted under the picture. Like `ring-focus`, it falls back
 * to the accent colour when a theme omits `--color-ring`.
 */
export const FOCUS_RING = [
  "focus-visible:outline-2",
  "focus-visible:-outline-offset-2",
  "focus-visible:outline-(--color-ring,var(--color-accent-900))",
]

/** Attribute listing the {@link FOCUS_RING} utilities this component added, for cleanup. */
export const RING_MARKER = "data-lightbox-ring"

/**
 * Marks a link this component took out of the Tab order. The zoomable image inside it is already a
 * Tab stop, and a press on it opens the lightbox rather than the link, so the link would be a
 * second stop for the same item.
 */
export const LINK_MARKER = "data-lightbox-link"

/** What {@link markZoomable} puts on an image, beyond the marker itself. */
export interface ZoomableMarks {
  /** Selector an image must match. */
  imageSelector: string
  /** `alt` used when an image has none. */
  fallbackAlt: string
  /** Word the accessible name opens with, e.g. `Zoom`. */
  zoomLabel: string
  /** Whether to give the image a zoom-in cursor. */
  zoomCursor: boolean
}

/**
 * Make every described image in the container a keyboard-reachable control.
 *
 * A Tab stop and a role are the difference between "clicking this image zooms it" and "activating
 * this image zooms it", and only the second is reachable without a mouse. Idempotent, because a
 * container whose images change calls this again: an image described since the last pass is
 * marked then, and a marked image's name follows its current description.
 *
 * **An image {@link zoomableAlt} resolves to nothing is left exactly as it was.** With the default
 * `fallbackAlt` this never happens — every image gets a real name, `"Image"` at the least — but a
 * caller who sets `fallbackAlt=""` can have a raw `<img>` with no `alt` at all. Marking it anyway
 * would make it a button with nothing to call it and nothing for activating it to do; refusing it
 * here, before any attribute is written, is what keeps it a plain image instead — reachable by Tab
 * only if it already was (inside a link, say), and a click on it left for the browser's own default
 * action rather than intercepted. `openAt` makes the same refusal before it cancels a click or key
 * press, for the same reason.
 */
export function markZoomable(container: Element, marks: ZoomableMarks): void {
  for (const element of container.querySelectorAll(marks.imageSelector)) {
    const image = element as HTMLElement
    const alt = openedAlt(
      image as unknown as ImageElementLike,
      image.getAttribute("alt"),
      marks.fallbackAlt,
    )
    if (image.hasAttribute(MARKER)) {
      // The name follows a changed description. One that lost it keeps its last name and marks.
      if (alt) image.setAttribute("aria-label", `${marks.zoomLabel}: ${alt}`)
      continue
    }
    if (!alt) continue
    image.setAttribute(MARKER, "")
    image.setAttribute("role", "button")
    image.setAttribute("tabindex", "0")
    image.setAttribute("aria-label", `${marks.zoomLabel}: ${alt}`)
    if (marks.zoomCursor) image.style.cursor = "zoom-in"
    const added = FOCUS_RING.filter((utility) => !image.classList.contains(utility))
    image.classList.add(...added)
    image.setAttribute(RING_MARKER, added.join(" "))
    // One Tab stop per item: a link whose only content is the image, whose own tab order the page
    // did not set. A link that also holds text or another picture stays a stop of its own.
    const link = soleLink(image, container, marks.imageSelector)
    if (link && !link.hasAttribute("tabindex")) {
      link.setAttribute("tabindex", "-1")
      link.setAttribute(LINK_MARKER, "")
    }
  }
}

/**
 * The link inside `container` whose only content is `image`, or `null`. Text, even a heading, or
 * any other picture in it makes the link an item of its own that a keyboard must still reach; a
 * `<picture>` wrapper around this same image is not another picture.
 */
function soleLink(image: Element, container: Element, imageSelector: string): Element | null {
  const link = image.parentElement?.closest("a[href]")
  if (!link || !container.contains(link) || link.textContent?.trim()) return null
  const media = link.querySelectorAll(`${imageSelector}, img, svg, video, canvas, iframe, object`)
  return [...media].every((element) => element === image) ? link : null
}

/** Give every image this component marked back to the page exactly as it found it. */
export function unmarkZoomable(container: Element): void {
  for (const element of container.querySelectorAll(`[${MARKER}]`)) {
    const image = element as HTMLElement
    const added = image.getAttribute(RING_MARKER)?.split(" ").filter(Boolean) ?? []
    image.classList.remove(...added)
    if (image.classList.length === 0) image.removeAttribute("class")
    for (const attribute of [MARKER, RING_MARKER, "role", "tabindex", "aria-label"]) {
      image.removeAttribute(attribute)
    }
    image.style.removeProperty("cursor")
  }
  for (const link of container.querySelectorAll(`[${LINK_MARKER}]`)) {
    link.removeAttribute("tabindex")
    link.removeAttribute(LINK_MARKER)
  }
}
