/**
 * `ZoomableImages` — the images inside a container open in the shared `Lightbox`.
 *
 * Progressive enhancement in the strict sense: the server renders the page, this adds a zoom layer
 * after hydration, and nothing is added to the markup that a reader without JavaScript would miss.
 * `Lightbox` is the only element this component renders, and its dialog is empty until an image is
 * opened — see `./lightbox.tsx` for what it is built on and why.
 *
 * The click layer is delegated to the container rather than attached to each image: one listener
 * instead of N, images that arrive after hydration still work, and cleanup is complete — the
 * source version left a listener on every image for the life of the page.
 *
 * **A zoomable image behaves like a button**, because that is what it has become: it takes a Tab
 * stop, it carries a button's role and a name saying what activating it does, and Enter and Space
 * both open it. Space is cancelled so the page does not scroll out from under a reader who has
 * just pressed it, which is what a real button does too. A click or an Enter press is cancelled as
 * well, so an image wrapped in a link opens the lightbox instead of following the link. A link
 * whose only content is the image leaves the Tab order while the image is zoomable, so the item is
 * one Tab stop, not two. A link that also holds text or another picture, such as a card with a
 * heading, stays in the Tab order, and so does a link whose `tabindex` the page set itself.
 *
 * Escape closes the dialog natively and the backdrop closes it on a click, which is only true
 * because the image is positioned inside the dialog rather than filling it: a dialog whose child
 * covers it is a dialog no click can ever reach.
 *
 * **Previous and next page through the container's other zoomable images.** Which images those are
 * is decided once, at the moment one is opened: {@link collectSequence} reads every element the
 * container's `imageSelector` currently matches, in DOM order, and that snapshot is what Left,
 * Right and the lightbox's own buttons page through for as long as the dialog stays open. An image
 * that arrives in the container afterward becomes zoomable — the click layer and the
 * `MutationObserver` still cover it — but is not spliced into a sequence already being viewed, the
 * same way the source click layer already treats an image arriving after hydration: it works once
 * mounted, not retroactively.
 *
 * **A missing description gets `fallbackAlt` substituted, as it always has** — an image with no
 * `alt` attribute is still zoomable and still opens, named by `fallbackAlt` (default `"Image"`),
 * and `Lightbox` now also shows that name as a visible caption, which is new here. Only a caller
 * who sets `fallbackAlt=""` opts out of the substitution; only then can an image genuinely have no
 * description, and only then is it refused — not marked zoomable at all ({@link markZoomable},
 * {@link zoomableAlt}), so a click on it inside a link still follows the link instead of being
 * cancelled for a lightbox that would have refused to open anyway ({@link collectSequence}, whose
 * own filtering keeps a described image's position correct even when an earlier, undescribed one
 * sits between it and the start of the container).
 *
 * **An image can open a different file than the one it shows.** A page that shows a small crop of
 * a screenshot puts the full screenshot's URL in the crop's `data-lightbox-src`, and pressing the
 * crop opens that file instead of its own `src`. `data-lightbox-webp` adds a WebP of the full file
 * and `data-lightbox-alt` describes it; without them the lightbox shows no WebP and the crop's own
 * `alt`. Both are read only together with a non-blank `data-lightbox-src`, since they describe the
 * full file; an image without one opens itself exactly as before ({@link resolveImage}).
 */

import { describedImages, Lightbox, type LightboxImage } from "./lightbox.tsx"
import type { JSX } from "preact"
import { useSignal } from "@preact/signals"
import { useEffect, useRef } from "preact/hooks"
import { useLabels } from "./i18n.tsx"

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
const FULL_SRC = "data-lightbox-src"
/** Attribute naming a WebP of that full file. */
const FULL_WEBP = "data-lightbox-webp"
/** Attribute describing that full file. */
const FULL_ALT = "data-lightbox-alt"

/** The element's non-blank `data-lightbox-src`, trimmed, or `""` when it has none. */
function fullSrc(element: ImageElementLike): string {
  return element.getAttribute?.(FULL_SRC)?.trim() ?? ""
}

/**
 * The `alt` the lightbox opens an element with: its `data-lightbox-alt` when it names a full file
 * and describes it, else its own, else `fallbackAlt` — all through {@link zoomableAlt}, so
 * {@link resolveImage} and {@link markZoomable} refuse the same images.
 */
function openedAlt(
  element: ImageElementLike,
  ownAlt: string | null | undefined,
  fallbackAlt: string,
): string {
  const fullAlt = fullSrc(element) ? element.getAttribute?.(FULL_ALT)?.trim() : ""
  return zoomableAlt(fullAlt || ownAlt, fallbackAlt)
}

/**
 * Turn an event target into a lightbox image, or `null` when the event missed an image.
 *
 * Only the image itself answers: an event whose target is the link around it, or any other element
 * of the page, is not this component's business. A click that *did* land on a zoomable image is
 * cancelled by the caller, so a wrapping link stays unfollowed.
 *
 * An image with a non-blank `data-lightbox-src` resolves to that file instead of its own `src`,
 * with `data-lightbox-webp` as its `webpSrc` and `data-lightbox-alt` as its `alt` when they are
 * set; a blank `data-lightbox-alt` keeps the image's own.
 *
 * @param target The event target, or `null`.
 * @param imageSelector Selector an image must match, default `"img"`.
 * @param fallbackAlt `alt` used when the image has none.
 */
export function resolveImage(
  target: ImageElementLike | null,
  imageSelector = "img",
  fallbackAlt: string = "Image",
): LightboxImage | null {
  if (!target || !target.matches(imageSelector)) return null

  const full = fullSrc(target)
  if (full) {
    const alt = openedAlt(target, target.alt ?? target.getAttribute?.("alt"), fallbackAlt)
    const webpSrc = target.getAttribute?.(FULL_WEBP)?.trim()
    return webpSrc ? { src: full, alt, webpSrc } : { src: full, alt }
  }

  const src = target.src ?? target.getAttribute?.("src") ?? ""
  if (!src) return null

  const alt = zoomableAlt(target.alt ?? target.getAttribute?.("alt"), fallbackAlt)
  return { src, alt }
}

/** Attribute marking an image this component has made zoomable, so cleanup knows what it owns. */
const MARKER = "data-lightbox-zoom"

/**
 * The components' focus ring, in `Button`'s colour, for an image that becomes a Tab stop. It is an
 * outline drawn just inside the image's edge: a frame such as `WindowFrame` clips anything outside
 * the image, and an inset ring would be painted under the picture. Like `ring-focus`, it falls back
 * to the accent colour when a theme omits `--color-ring`.
 */
const FOCUS_RING = [
  "focus-visible:outline-2",
  "focus-visible:-outline-offset-2",
  "focus-visible:outline-(--color-ring,var(--color-accent-900))",
]

/** Attribute listing the {@link FOCUS_RING} utilities this component added, for cleanup. */
const RING_MARKER = "data-lightbox-ring"

/**
 * Marks a link this component took out of the Tab order. The zoomable image inside it is already a
 * Tab stop, and a press on it opens the lightbox rather than the link, so the link would be a
 * second stop for the same item.
 */
const LINK_MARKER = "data-lightbox-link"

/** What {@link markZoomable} puts on an image, beyond the marker itself. */
interface ZoomableMarks {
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
 * container whose images change calls this again.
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
function markZoomable(container: Element, marks: ZoomableMarks): void {
  for (const element of container.querySelectorAll(marks.imageSelector)) {
    const image = element as HTMLElement
    if (image.hasAttribute(MARKER)) continue

    const alt = openedAlt(
      image as unknown as ImageElementLike,
      image.getAttribute("alt"),
      marks.fallbackAlt,
    )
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
function unmarkZoomable(container: Element): void {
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

/** What {@link collectSequence} hands back: the lightbox's whole sequence, and where it opened. */
export interface ImageSequence {
  /** Every zoomable image the container held at the moment one was opened, in DOM order. */
  images: LightboxImage[]
  /**
   * Position of the activated image in {@link ImageSequence.images}; `-1` if it did not resolve to
   * an image at all, or resolved but was then dropped for having no description.
   */
  index: number
}

/**
 * Build the sequence a lightbox pages through, and the position of the image that was opened.
 *
 * Pure: given the container's zoomable elements, already read, and the one that was activated, it
 * decides which resolve to real images, which of those `Lightbox` will actually show, and where the
 * activated one landed among the ones that survive. That is not simply "the position in `elements`"
 * for two reasons stacked on each other. First, {@link resolveImage} can refuse an element with no
 * usable `src`, and an element `elements` still lists then never reaches this function's own list at
 * all. Second, {@link describedImages} — the same function `Lightbox` itself applies to `images`
 * before it renders anything — is applied here too, before the index is worked out, not after: with
 * a non-empty `fallbackAlt` (the default) this never removes anything, because `resolveImage` has
 * already substituted it for a missing `alt`, but a caller who passes `fallbackAlt=""` can produce a
 * resolved image whose `alt` is still empty, and that image must be missing from this function's
 * `images` at the same position it will be missing from `Lightbox`'s. Filtering afterward, in the
 * caller, would leave the two disagreeing about where a later image lands, and a click on a
 * described image after an undescribed one would open a different image.
 *
 * @param elements Every element the container's `imageSelector` currently matches, in DOM order.
 * @param target The element that was clicked or activated with the keyboard.
 * @param imageSelector Selector an image must match — see {@link resolveImage}.
 * @param fallbackAlt `alt` used when an image has none. An empty string opts out of the
 * substitution, which is what lets `describedImages` drop an image here.
 * @returns `index` is `-1` both when the activated element did not resolve to an image at all and
 * when it resolved but was then dropped for having no description — the caller does not need to
 * tell those two apart, since neither is an image to open.
 */
export function collectSequence(
  elements: readonly ImageElementLike[],
  target: ImageElementLike | null,
  imageSelector = "img",
  fallbackAlt: string = "Image",
): ImageSequence {
  const resolved: Array<{ element: ImageElementLike; image: LightboxImage }> = []
  for (const element of elements) {
    const image = resolveImage(element, imageSelector, fallbackAlt)
    if (image) resolved.push({ element, image })
  }

  // `describedImages` filters by object identity, so the images it keeps are the very objects
  // `resolved` holds — `targetPair.image` can therefore be found in `images` by reference,
  // without restating "alt, trimmed, is not empty" as a second predicate that could drift from
  // the one `Lightbox` applies.
  const images = describedImages(resolved.map((pair) => pair.image))
  const targetPair = resolved.find((pair) => pair.element === target)
  const index = targetPair ? images.indexOf(targetPair.image) : -1

  return { images, index }
}

export interface ZoomableImagesProps {
  /**
   * Containers whose images become zoomable; every element it matches gets zoom, and previous and
   * next page through the opened image's own container. Defaults to `"[data-lightbox]"` — an
   * attribute the host puts on the element holding the images, which names no particular kind of
   * page. Containers are found once, after hydration; nest none inside another.
   */
  containerSelector?: string
  /** Selector an image must match. Defaults to `"img"`. */
  imageSelector?: string
  /** `alt` used when an image has none. Defaults to `"Image"`. */
  fallbackAlt?: string
  /** Give matching images a zoom-in cursor. Defaults to `true`. */
  zoomCursor?: boolean
  /** Word a zoomable image's accessible name opens with. Defaults to `"Zoom"`. */
  zoomLabel?: string
  /** Accessible name of the lightbox. Defaults to `"Image viewer"`. */
  label?: string
  /** Accessible name of the close control. Defaults to `"Close"`. */
  closeLabel?: string
  /** Accessible name of the previous control. Defaults to `"Previous image"`. */
  previousLabel?: string
  /** Accessible name of the next control. Defaults to `"Next image"`. */
  nextLabel?: string
  /**
   * Called when an image is opened, with the resolved `src` and `alt` — the full file's, when the
   * image names one in `data-lightbox-src`.
   */
  onOpen?: (image: LightboxImage) => void
  /**
   * Utilities for the dialog, appended to `Lightbox`'s own and merged with none of them: mark a
   * replacement important with a trailing `!`.
   */
  class?: string
}

/** The English words of `ZoomableImages`, each one a prop of its own. */
const ZOOMABLE_IMAGES_LABELS: Required<
  Pick<ZoomableImagesProps, "fallbackAlt" | "zoomLabel" | "label" | "closeLabel">
> = {
  fallbackAlt: "Image",
  zoomLabel: "Zoom",
  label: "Image viewer",
  closeLabel: "Close",
}

/**
 * Zoomable images inside a container, opening the shared `Lightbox`.
 *
 * Escape and the backdrop both close it: the first is native `<dialog>` behaviour, the second is
 * `Lightbox`'s own click comparison. Either way its `close` event clears this component's state,
 * which is why no global key listener is needed for closing — the source version kept one alive
 * alongside the native close, so state and dialog could disagree.
 */
export function ZoomableImages(
  {
    containerSelector = "[data-lightbox]",
    imageSelector = "img",
    fallbackAlt: fallbackAltProp,
    zoomCursor = true,
    zoomLabel: zoomLabelProp,
    label: labelProp,
    closeLabel: closeLabelProp,
    previousLabel,
    nextLabel,
    onOpen,
    class: className,
  }: ZoomableImagesProps,
): JSX.Element {
  const { fallbackAlt, zoomLabel, label, closeLabel } = useLabels(
    "ZoomableImages",
    ZOOMABLE_IMAGES_LABELS,
    {
      fallbackAlt: fallbackAltProp,
      zoomLabel: zoomLabelProp,
      label: labelProp,
      closeLabel: closeLabelProp,
    },
  )
  const sequence = useSignal<LightboxImage[]>([])
  const index = useSignal(0)
  const open = useSignal(false)
  // Read at open time rather than listed as a dependency: an inline arrow is a new function on
  // every parent render, and the effect below would otherwise unmark and re-mark every image each
  // time, taking focus off the image a keyboard reader is on.
  const latestOnOpen = useRef(onOpen)
  latestOnOpen.current = onOpen

  useEffect(() => {
    const cleanups = [...document.querySelectorAll(containerSelector)].map(wire)
    return () => {
      for (const cleanup of cleanups) cleanup()
    }
  }, [containerSelector, imageSelector, fallbackAlt, zoomCursor, zoomLabel])

  /**
   * Make one container's images zoomable: mark them, keep marking new ones, and open the lightbox
   * on a click or an Enter or Space press, paging through that container's images only.
   *
   * @param container One element the container selector matched.
   * @returns What undoes all of it.
   */
  function wire(container: Element): () => void {
    const mark = () =>
      markZoomable(container, { imageSelector, fallbackAlt, zoomLabel, zoomCursor })
    mark()
    // Images that arrive after hydration have always worked for a click, because the click layer is
    // delegated; a Tab stop is an attribute on the image itself, so it needs this to stay true.
    const observer = new MutationObserver(mark)
    observer.observe(container, { childList: true, subtree: true })

    const openAt = (event: Event) => {
      const target = event.target as ImageElementLike | null
      const resolved = resolveImage(target, imageSelector, fallbackAlt)
      if (!resolved) return false
      // Refused before anything is cancelled: `resolved.alt` is empty only when `fallbackAlt` is
      // itself empty and the image has no real `alt` — `markZoomable` never marked it a control for
      // the same reason, so this is the click-layer's own copy of that refusal. Deciding it here,
      // ahead of `preventDefault()`, is what a mouse click needs: an undescribed image inside a
      // link must still follow that link, not have its navigation cancelled for a lightbox that is
      // about to refuse to open anyway.
      if (!resolved.alt) return false

      // The default is what has to go: a click or an Enter press on an image inside a link would
      // otherwise open the lightbox *and* navigate away from it, and Space would scroll the page.
      event.preventDefault()
      const elements = [
        ...container.querySelectorAll(imageSelector),
      ] as unknown as ImageElementLike[]
      const collected = collectSequence(elements, target, imageSelector, fallbackAlt)
      // A second guard: `resolved.alt` above and `collectSequence`'s own filtering both go through
      // `zoomableAlt`, so they agree, but if the two decisions ever drift apart, an index of `-1`
      // refuses to open rather than opening whatever sits at position 0.
      if (collected.index < 0) return false
      sequence.value = collected.images
      index.value = collected.index
      open.value = true
      latestOnOpen.current?.(resolved)
      return true
    }

    const onClick = (event: Event) => openAt(event)
    const onKeyDown = (event: Event) => {
      const key = (event as KeyboardEvent).key
      if (key !== "Enter" && key !== " ") return
      openAt(event)
    }

    container.addEventListener("click", onClick)
    container.addEventListener("keydown", onKeyDown)
    return () => {
      observer.disconnect()
      container.removeEventListener("click", onClick)
      container.removeEventListener("keydown", onKeyDown)
      unmarkZoomable(container)
    }
  }

  return (
    <Lightbox
      images={sequence.value}
      index={index.value}
      open={open.value}
      onClose={() => open.value = false}
      onIndexChange={(next) => index.value = next}
      label={label}
      closeLabel={closeLabel}
      previousLabel={previousLabel}
      nextLabel={nextLabel}
      class={className}
    />
  )
}
