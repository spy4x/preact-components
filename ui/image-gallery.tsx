/**
 * `ImageGallery` — a strip of thumbnails that opens {@link Lightbox} on the one that was pressed.
 *
 * The second of the two ways into the shared lightbox; `ZoomableImages`
 * is the other. Both render the same `Lightbox`, so what this component owns is only the strip:
 * which image is open, and turning a thumbnail into a real, keyboard-reachable control.
 *
 * **Thumbnails are real `<button>` elements**, not an image carrying `role="button"` the way
 * `ZoomableImages`'s zoomable images do — that component marks up somebody else's
 * `<img>` after the fact and has no `<button>` to reach for; this one draws its own markup and a
 * native button is simpler and gets Enter and Space for free in every real browser. The thumbnail's
 * own `<img>` is `alt=""`: the button already carries the name, through `aria-label`, and a second
 * name on the image inside it would be read twice by some screen readers. A strip with `captions`
 * turns that around: the image carries its `alt`, which names the button, and the button has no
 * `aria-label`, so the visible caption and the button's name are the same text.
 *
 * **The strip's navigation is measured, not assumed.** The strip keeps the slide its counter
 * names, and each slide has a scroll target read from that slide's own position and width in the
 * browser ({@link stripTargets}). Next and Previous move the counter by exactly one and scroll to
 * the new slide's target; when several slides fit and share the row's end as their target, only
 * the counter moves. A scroll the strip did not cause is read back through
 * {@link stripPositionFor}. A server render shows the counter at the first slide and no buttons,
 * since it cannot know whether the row will overflow. The buttons scroll instantly, like the rest
 * of the strip, and at the first and last slide they stay focusable with `aria-disabled` rather
 * than `disabled`, so a keyboard press that reaches the end does not drop focus to the page.
 *
 * **An image with no description is dropped from the strip.** {@link describedImages} is applied to
 * `images` before anything else, and the same filtered list is what `Lightbox` receives. `Lightbox`
 * applies the same filter again; on a list with no empty description it keeps every image, so an
 * index computed against the strip's own thumbnails always lands on the same image in the dialog.
 */

import { join } from "@spy4x/preact-cn/join"
import { IconChevronLeft, IconChevronRight } from "@spy4x/preact-icons"
import type { JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { buttonClassesJoined } from "./button-classes.ts"
import { isRightToLeft } from "./direction.ts"
import { describedImages, Lightbox, type LightboxImage, type LightboxProps } from "./lightbox.tsx"
import { translate, useLabels, useT } from "./i18n.tsx"

/** One image a gallery's strip can show, and hand to the lightbox it opens. */
export interface ImageGalleryImage extends LightboxImage {
  /**
   * Thumbnail image source. Defaults to `src` — the full image — when left out, so a caller with
   * one image size for both does not have to repeat it.
   */
  thumbSrc?: string
  /**
   * The full image's intrinsic width in pixels, with `height`. A strip renders both on its `<img>`,
   * so the browser reserves the image's height before it loads and nothing below the strip moves
   * when it arrives. The grid ignores them: its thumbnails are fixed-size squares already.
   */
  width?: number
  /** The full image's intrinsic height in pixels, with `width`. */
  height?: number
}

/** The props every {@link ImageGallery} takes, whatever its layout. */
export interface ImageGalleryBaseProps {
  /** The images the strip draws thumbnails for, and the lightbox pages through. */
  images: readonly ImageGalleryImage[]
  /**
   * Accessible name of the lightbox dialog. Defaults to `"Image viewer"`. A function names it after
   * the image it shows, as `Lightbox`'s own `label` does: `(image) => image.alt`.
   */
  label?: LightboxProps["label"]
  /** Accessible name of the lightbox's close control. Defaults to `"Close"`. */
  closeLabel?: string
  /** Accessible name of the lightbox's previous control. Defaults to `"Previous image"`. */
  previousLabel?: string
  /** Accessible name of the lightbox's next control. Defaults to `"Next image"`. */
  nextLabel?: string
  /**
   * How the lightbox's visible and announced counter reads. Defaults to the
   * `Lightbox.counterLabel` catalog entry, `"3 of 8"` in English.
   */
  counterLabel?: (position: number, total: number) => string
  /**
   * Whether the lightbox shows the image's `alt` as a visible caption. Defaults to `true`; see
   * `Lightbox`'s `caption`.
   */
  lightboxCaption?: boolean
  /**
   * Where the lightbox puts its counter and previous/next buttons: over the image (`"overlay"`, the
   * default) or in a row below it (`"below"`).
   */
  controls?: "overlay" | "below"
  /**
   * Extra utilities for the thumbnail strip, appended after its own and not merged into them. To
   * replace one of its own utilities, mark the replacement important with a trailing `!`.
   */
  class?: string
}

/**
 * {@link ImageGallery}'s props for the default grid of small square thumbnails. The strip's own
 * props are typed `never` here, so passing one to a grid is a type error rather than a prop that is
 * silently ignored.
 */
export interface ImageGalleryGridProps extends ImageGalleryBaseProps {
  /**
   * `"grid"`, the default: a wrapping grid of small square thumbnails, each drawn from the image's
   * `thumbSrc`. `"strip"` is {@link ImageGalleryStripProps}.
   */
  layout?: "grid"
  /** Strip only; see {@link ImageGalleryStripProps}. */
  stripPreviousLabel?: never
  stripNextLabel?: never
  hero?: never
  lazy?: never
  captions?: never
  navigation?: never
  navigationVariant?: never
  snap?: never
  slideWidth?: never
}

/** {@link ImageGallery}'s props for `layout="strip"`: one row of large images that scrolls sideways. */
export interface ImageGalleryStripProps extends ImageGalleryBaseProps {
  /**
   * How the images are laid out: a wrapping grid of small square thumbnails (`"grid"`, the default)
   * or one row of large, uncropped images that scrolls sideways and snaps to each image
   * (`"strip"`), for a hero or case-study gallery. The strip shows each image's full `src`, since
   * its images are large; `thumbSrc` is for the grid.
   */
  layout: "strip"
  /** Strip only: the name of the row's Previous button. Defaults to `previousLabel`. */
  stripPreviousLabel?: string
  /** Strip only: the name of the row's Next button. Defaults to `nextLabel`. */
  stripNextLabel?: string
  /**
   * Strip only: the strip is the page's hero, so its first image is likely the largest thing on the
   * first screen. That image loads with `loading="eager"` and `fetchpriority="high"`; every later
   * one with `loading="lazy"` and `decoding="async"`. Defaults to `false`.
   */
  hero?: boolean
  /**
   * Strip only: the strip sits below the page's own first media (a separate hero image), so its
   * first image loads with `loading="lazy"` like every later one, and none carries `fetchpriority`;
   * it no longer competes with that hero for bandwidth. Ignored with `hero`. Defaults to `false`.
   */
  lazy?: boolean
  /**
   * Strip only: show each image's `alt` as a visible caption (`<figcaption>`) under it. The image
   * then carries the same text as its own `alt`, and that is what names its button. Defaults to
   * `false`: the button is named through `aria-label` and the image is decorative.
   */
  captions?: boolean
  /**
   * Strip only: a counter under the row that follows the slide in view, worded by `counterLabel`,
   * and Previous/Next buttons, named by `stripPreviousLabel` and `stripNextLabel` (by default
   * `previousLabel` and `nextLabel`), that move the counter by one slide and scroll the row to
   * it, even when several slides fit at once. The buttons render only
   * while the row is wider than its box. The row carries `data-gallery-strip` and the counter
   * `data-gallery-counter`, stable hooks for an app's tests and styles. Defaults to `false`.
   */
  navigation?: boolean
  /**
   * Strip only: how the Previous/Next buttons look. `"outline"` (the default) fills them with the
   * surface colour behind a control border; `"ghost"` keeps the same border on a transparent
   * button, for a page whose other secondary buttons are transparent. Both darken on hover. The
   * whole class list is {@link stripNavigationClasses}.
   */
  navigationVariant?: StripNavigationVariant
  /**
   * Strip only: where a slide snaps to, the row's start (`"start"`, the default) or its centre
   * (`"center"`).
   */
  snap?: "start" | "center"
  /**
   * Strip only: how wide a slide is. `"wide"` (the default) gives each slide most of the row, so
   * the next one peeks in. `"orientation"` sizes each slide by its own image: wide when the image
   * is landscape, and narrower when its `width` and `height` say it is portrait, so a phone
   * screenshot does not fill the column. An image without both takes the first image's width.
   */
  slideWidth?: "wide" | "orientation"
}

/**
 * {@link ImageGallery}'s props: a grid ({@link ImageGalleryGridProps}) or a strip
 * ({@link ImageGalleryStripProps}), told apart by `layout`.
 */
export type ImageGalleryProps = ImageGalleryGridProps | ImageGalleryStripProps

const thumbButtonClass =
  "block cursor-pointer overflow-hidden rounded-md border border-subtle transition-opacity hover:opacity-90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus"
const thumbImageClass = "size-20 object-cover sm:size-24"

/**
 * The strip's row. It scrolls sideways and snaps each image to the row's start, or with
 * `snap="center"` to its centre. The `p-1`
 * keeps a focused image's ring (2px, offset by 2px) inside the row, which would otherwise clip it,
 * and `scroll-px-1` snaps to that padding rather than to the row's edge. There is no smooth
 * scrolling: the row moves instantly, so the reduced-motion preference has nothing to stop.
 */
const stripListClass = "flex snap-x snap-mandatory scroll-px-1 gap-4 overflow-x-auto p-1"
/** One image of the strip: most of the row's width, so the next image peeks in at the edge. */
const stripItemClass = "w-5/6 shrink-0 snap-start sm:w-2/3"
/** A slide's width with `slideWidth="orientation"` and a portrait image: about a third. */
const portraitWidthClass = "w-11/20 sm:w-7/20 lg:w-2/7"

/**
 * A strip slide's classes. The default, start-snapped and wide, is the one string the strip has
 * always rendered, so a strip that sets neither option renders the same classes in the same order.
 */
function stripSlideClass(snap: "start" | "center", portrait: boolean): string {
  if (snap === "start" && !portrait) return stripItemClass
  return join(
    portrait ? portraitWidthClass : "w-5/6 sm:w-2/3",
    "shrink-0",
    snap === "center" ? "snap-center" : "snap-start",
  )
}
/** A slide with its caption: the image's button, then the caption under it. */
const figureClass = "flex flex-col gap-2"
const captionClass = "text-sm text-muted"
/** The counter and Previous/Next under the row. The counter stays centred with or without them. */
const navRowClass = "flex items-center gap-3"
const navCounterClass = "mx-auto text-sm text-muted tabular-nums"
const navButtonClass = "size-10 aria-disabled:pointer-events-none aria-disabled:opacity-50"

/** How the strip's Previous/Next buttons look; see `ImageGalleryStripProps.navigationVariant`. */
export type StripNavigationVariant = "outline" | "ghost"

/**
 * The full class list of the strip's Previous/Next buttons for a `navigationVariant`.
 *
 * Exported so an app that lists the classes this library renders (for its own stylesheet, or a test
 * that every class has a rule) can import the list instead of copying it. `"ghost"` is `Button`'s
 * ghost variant plus the outline's `border border-button`, so the transparent button keeps its
 * edge and `Button`'s `hover:bg-hover`.
 *
 * @param variant Defaults to `"outline"`, what the strip renders when no variant is given.
 * @returns The `class` attribute value of each button.
 */
export function stripNavigationClasses(variant: StripNavigationVariant = "outline"): string {
  return variant === "ghost"
    ? buttonClassesJoined("ghost", "none", join("border border-button", navButtonClass))
    : buttonClassesJoined("outline", "none", navButtonClass)
}
const stripButtonClass = join(thumbButtonClass, "w-full")
/**
 * `h-auto w-full` keeps a strip image responsive. With `width` and `height` on the `<img>`, the
 * browser takes their ratio as the image's aspect ratio, so the row has its final height before any
 * image has loaded. Every image after the first is `loading="lazy"`: only the one a reader sees first
 * loads up front, and with `lazy` not even that one.
 */
const stripImageClass = "block h-auto w-full"

/**
 * Bring a focused strip image wholly into view, on the row's snap point (its start, or its centre
 * with `snap="center"`). Chromium scrolls
 * a focused element only when none of it is visible, so Tab onto the half-shown next image would
 * otherwise leave it half-shown. `inline` is the snap position itself, so snapping does not pull
 * the row back; `block: "nearest"` moves the page only when the row is off screen. The scroll
 * follows the row's own `scroll-behavior`, which the strip leaves instant.
 *
 * Only keyboard focus scrolls, which `:focus-visible` tells apart. A mouse press focuses the button
 * before it is released; scrolling then would move the image out from under the pointer, the
 * release would land on another element, and the click on the half-shown image would open nothing.
 */
function revealInStrip(
  event: JSX.TargetedFocusEvent<HTMLButtonElement>,
  snap: "start" | "center",
): void {
  const button = event.currentTarget
  if (!button.matches(":focus-visible")) return
  button.scrollIntoView({ block: "nearest", inline: snap })
}

/**
 * How far `row` is scrolled from its start edge, in CSS pixels, from `0` up. A right-to-left row
 * starts on the right and reports a `scrollLeft` from `0` down, so its sign is turned.
 */
function startOffset(row: HTMLElement): number {
  return isRightToLeft(row) ? -row.scrollLeft : row.scrollLeft
}

/** One slide of a strip's row: where it starts and how wide it is, from the row's start edge. */
export interface StripSlide {
  /** The distance from the start of the row's content to the slide's start edge, in CSS pixels. */
  start: number
  /** The slide's width in CSS pixels. */
  width: number
}

/** A strip's row as {@link stripTargets} reads it: its slides, its box and how it snaps. */
export interface StripLayout {
  /** Every slide, in order, as {@link stripSlideExtent} measures it. */
  slides: readonly StripSlide[]
  /** The row's visible width: its `clientWidth`. */
  clientWidth: number
  /** The row's scroll padding at its start edge, which a start-snapped slide lines up with. */
  paddingStart: number
  /** The row's scroll padding at its end edge. */
  paddingEnd: number
  /** How far the row can scroll: its `scrollWidth` minus its `clientWidth`. */
  maxScroll: number
  /** Where a slide snaps to: the row's start or its centre. */
  snap: "start" | "center"
}

/**
 * A slide's {@link StripSlide} from its box and the row's, both in viewport pixels.
 *
 * @param slide The slide's `getBoundingClientRect()`.
 * @param box The row's padding box: its left edge plus `clientLeft`, and that plus `clientWidth`.
 * @param offset How far the row is scrolled from its start edge, from `0` up.
 * @param rightToLeft Whether the row runs right to left, so its start edge is its right one.
 */
export function stripSlideExtent(
  slide: { left: number; right: number },
  box: { left: number; right: number },
  offset: number,
  rightToLeft: boolean,
): StripSlide {
  const start = rightToLeft ? box.right - slide.right : slide.left - box.left
  return { start: start + offset, width: slide.right - slide.left }
}

/**
 * Where the row scrolls to show each slide at its snap point, from the slide's measured start and
 * width: its start lined up with the row's start, or its centre with the row's centre with
 * `snap="center"`. Each target is clamped to `[0, maxScroll]`, so several slides can share one:
 * the first few at `0`, the last few at the row's end when more than one slide fits.
 *
 * @param layout The row's slides, box and snap.
 * @returns One scroll offset per slide, from the row's start edge.
 */
export function stripTargets(
  { slides, clientWidth, paddingStart, paddingEnd, maxScroll, snap }: StripLayout,
): number[] {
  const centre = paddingStart + (clientWidth - paddingStart - paddingEnd) / 2
  return slides.map(({ start, width }) => {
    const target = snap === "center" ? start + width / 2 - centre : start - paddingStart
    return Math.min(maxScroll, Math.max(0, target))
  })
}

/**
 * The slide a strip's counter names, `0`-based, after a scroll the strip did not cause: a swipe, a
 * wheel, keyboard focus, or a resize.
 *
 * While the row sits within 1px of the current slide's target, that slide stays, even when other
 * slides share its target; that is what lets Next and Previous step the counter by one through
 * slides that all show at the row's end. Otherwise the slide whose target is nearest the scroll,
 * the lower one on a tie.
 *
 * @param scroll How far the row is scrolled from its start edge.
 * @param targets Each slide's target, from {@link stripTargets}.
 * @param current The slide the counter names now.
 */
export function stripPositionFor(
  scroll: number,
  targets: readonly number[],
  current: number,
): number {
  if (targets.length === 0) return 0
  const kept = Math.min(targets.length - 1, Math.max(0, current))
  if (Math.abs(scroll - targets[kept]) <= 1) return kept
  let nearest = 0
  for (let index = 1; index < targets.length; index++) {
    if (Math.abs(scroll - targets[index]) < Math.abs(scroll - targets[nearest])) nearest = index
  }
  return nearest
}

/** Each slide's {@link stripTargets} target in `row`, measured now. */
function measureTargets(row: HTMLElement, snap: "start" | "center"): number[] {
  const rightToLeft = isRightToLeft(row)
  const offset = startOffset(row)
  const left = row.getBoundingClientRect().left + row.clientLeft
  const box = { left, right: left + row.clientWidth }
  const style = getComputedStyle(row)
  return stripTargets({
    slides: Array.from(
      row.children,
      (slide) => stripSlideExtent(slide.getBoundingClientRect(), box, offset, rightToLeft),
    ),
    clientWidth: row.clientWidth,
    paddingStart: parseFloat(style.scrollPaddingInlineStart) || 0,
    paddingEnd: parseFloat(style.scrollPaddingInlineEnd) || 0,
    maxScroll: row.scrollWidth - row.clientWidth,
    snap,
  })
}

/** A picture with a WebP source when the image has one, else the `<img>` alone. */
function withWebp(webpSrc: string | undefined, img: JSX.Element): JSX.Element {
  if (!webpSrc) return img
  return (
    <picture class="block">
      <source type="image/webp" srcset={webpSrc} />
      {img}
    </picture>
  )
}

/**
 * A stable key for the thumbnail at `index`: its `src`, plus how many times that `src` already
 * appeared earlier in `images`.
 *
 * Not the image's position on its own — `key={index}` was tried and measured broken in review:
 * removing an *earlier* image shifts every later thumbnail's position down by one, so Preact
 * reconciles each of them against the previous render's *next* thumbnail instead of the same one,
 * and a focused thumbnail — or the lightbox's own focus-restore target, captured by reference at
 * open time — silently lands on a different image. `src` alone is not enough either: two
 * thumbnails can legitimately share one source (the same picture shown twice, captioned
 * differently), and a duplicate key would make Preact treat them as one element.
 *
 * The occurrence count keeps a thumbnail's key stable when the image removed has a *different*
 * `src`, which is the ordinary case this fixes. It is not stable against every removal: two
 * thumbnails sharing one `src` still collide with each other if the earlier one is removed, since
 * the later one's own occurrence count then recomputes to one less than it was. That residual case
 * is narrower than the bug this replaces — it takes two thumbnails sharing a source, not any two
 * thumbnails anywhere in the list — and is not fixed here.
 *
 * @param images The images the strip is drawing thumbnails for, in order.
 * @param index Position of the thumbnail to key, into `images`.
 */
export function thumbnailKey(images: readonly { src: string }[], index: number): string {
  const src = images[index].src
  let occurrence = 0
  for (let i = 0; i < index; i++) {
    if (images[i].src === src) occurrence++
  }
  return `${src}#${occurrence}`
}

/** Compute every thumbnail key in one pass, matching {@link thumbnailKey}. */
function thumbnailKeys(images: readonly { src: string }[]): string[] {
  const counts = new Map<string, number>()
  return images.map(({ src }) => {
    const occurrence = counts.get(src) ?? 0
    counts.set(src, occurrence + 1)
    return `${src}#${occurrence}`
  })
}

/** The English words of `ImageGallery`, each one a prop of its own. */
const IMAGE_GALLERY_LABELS: Required<Pick<ImageGalleryProps, "previousLabel" | "nextLabel">> = {
  previousLabel: "Previous image",
  nextLabel: "Next image",
}

/**
 * Thumbnails that open the shared {@link Lightbox} on the one pressed: a wrapping grid by default,
 * or a sideways-scrolling, snapping row of large images with `layout="strip"`.
 */
export function ImageGallery(
  {
    images,
    label,
    closeLabel,
    previousLabel: previousLabelProp,
    nextLabel: nextLabelProp,
    counterLabel: counterLabelProp,
    lightboxCaption,
    stripPreviousLabel: stripPreviousLabelProp,
    stripNextLabel: stripNextLabelProp,
    controls,
    layout = "grid",
    hero = false,
    lazy = false,
    captions = false,
    navigation = false,
    navigationVariant,
    snap = "start",
    slideWidth = "wide",
    class: className,
  }: ImageGalleryProps,
): JSX.Element {
  const { previousLabel, nextLabel } = useLabels(
    "ImageGallery",
    IMAGE_GALLERY_LABELS,
    { previousLabel: previousLabelProp, nextLabel: nextLabelProp },
  )
  const translator = useT()
  const counterLabel = counterLabelProp ??
    ((position: number, total: number) =>
      translate(translator, "Lightbox.counterLabel", `${position} of ${total}`, {
        position,
        total,
      }))
  const stripPreviousLabel = stripPreviousLabelProp ?? previousLabel
  const stripNextLabel = stripNextLabelProp ?? nextLabel
  const shown = describedImages(images)
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const strip = layout === "strip"
  const rowRef = useRef<HTMLUListElement>(null)
  // `useState`, not `useSignal`: importing `@preact/signals` here put the image-gallery island over
  // its size ceiling (`ui/island-bundle.test.ts`).
  /** The slide the counter names, `0`-based; Next and Previous move it by one. */
  const [position, setPosition] = useState(0)
  /** The same slide, read by the resize observer and the handlers, whose closures outlive a render. */
  const positionRef = useRef(0)
  /** Whether the row is wider than its box, measured in the browser; the buttons show only then. */
  const [overflows, setOverflows] = useState(false)
  const moveTo = (to: number) => {
    positionRef.current = to
    setPosition(to)
  }
  const navigates = strip && navigation && shown.length > 1
  // A plain `<button>` rather than `Button`, so the class list it renders is the one
  // `stripNavigationClasses` exports, by construction rather than by keeping two calls in step. No
  // default here: the function's own default is the strip's, and its test pins it.
  const navButtonClasses = stripNavigationClasses(navigationVariant)

  /** Whether `image` is portrait, or `undefined` when it lacks a `width` or a `height`. */
  const isPortrait = (image: ImageGalleryImage | undefined) =>
    image?.width === undefined || image.height === undefined
      ? undefined
      : image.height > image.width
  const firstPortrait = isPortrait(shown[0]) ?? false
  /** A slide's classes: an image without its own sizes takes the first image's orientation. */
  const slideClass = (image: ImageGalleryImage) =>
    stripSlideClass(snap, slideWidth === "orientation" && (isPortrait(image) ?? firstPortrait))

  /** Read the row back into the counter and whether the buttons show. */
  const measure = () => {
    const row = rowRef.current
    if (!row) return
    setOverflows(row.scrollWidth - row.clientWidth > 1)
    moveTo(stripPositionFor(startOffset(row), measureTargets(row, snap), positionRef.current))
  }

  // Whether the row overflows changes with its own width and with the size of each slide in it, so
  // the buttons follow both, not only the row's scroll.
  useEffect(() => {
    if (!navigates) return
    const row = rowRef.current
    if (!row) return
    measure()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    for (const slide of Array.from(row.children)) observer.observe(slide)
    return () => observer.disconnect()
  }, [navigates, shown.length, snap])

  /**
   * Move the counter one slide and scroll the row to that slide's target. When the target is where
   * the row already is (several slides showing at an end), only the counter moves.
   */
  const step = (direction: 1 | -1) => {
    const row = rowRef.current
    if (!row) return
    const targets = measureTargets(row, snap)
    const to = Math.min(targets.length - 1, Math.max(0, positionRef.current + direction))
    if (to === positionRef.current) return
    moveTo(to)
    row.scrollTo({ left: isRightToLeft(row) ? -targets[to] : targets[to] })
  }
  const atStart = position === 0
  const atEnd = position >= shown.length - 1
  const keys = thumbnailKeys(shown)

  const list = (
    <ul
      ref={rowRef}
      class={join(strip ? stripListClass : "flex flex-wrap gap-3", className)}
      data-gallery-strip={navigates ? "" : undefined}
      onScroll={navigates ? measure : undefined}
    >
      {shown.map((image, index) => {
        if (!strip) {
          return (
            <li key={keys[index]}>
              <button
                type="button"
                class={thumbButtonClass}
                aria-label={image.alt}
                onClick={() => setOpenIndex(index)}
              >
                <img src={image.thumbSrc ?? image.src} alt="" class={thumbImageClass} />
              </button>
            </li>
          )
        }
        const lead = hero && index === 0
        const button = (
          <button
            type="button"
            class={stripButtonClass}
            aria-label={captions ? undefined : image.alt}
            onClick={() => setOpenIndex(index)}
            onFocus={(event) => revealInStrip(event, snap)}
          >
            {withWebp(
              image.webpSrc,
              <img
                src={image.src}
                alt={captions ? image.alt : ""}
                width={image.width}
                height={image.height}
                loading={lead ? "eager" : index === 0 && !lazy ? undefined : "lazy"}
                fetchpriority={lead ? "high" : undefined}
                decoding={hero && !lead ? "async" : undefined}
                class={stripImageClass}
              />,
            )}
          </button>
        )
        return (
          <li key={keys[index]} class={slideClass(image)}>
            {captions
              ? (
                <figure class={figureClass}>
                  {button}
                  <figcaption class={captionClass}>{image.alt}</figcaption>
                </figure>
              )
              : button}
          </li>
        )
      })}
    </ul>
  )

  return (
    <>
      {navigates
        ? (
          <div class="flex flex-col gap-2">
            {list}
            <div class={navRowClass}>
              {overflows && (
                <button
                  aria-label={stripPreviousLabel}
                  aria-disabled={atStart ? "true" : undefined}
                  onClick={() => step(-1)}
                  type="button"
                  class={navButtonClasses}
                >
                  <IconChevronLeft class="size-5" />
                </button>
              )}
              <p
                class={navCounterClass}
                data-gallery-counter=""
                dir="auto"
                aria-live="polite"
                aria-atomic="true"
              >
                {counterLabel(position + 1, shown.length)}
              </p>
              {overflows && (
                <button
                  aria-label={stripNextLabel}
                  aria-disabled={atEnd ? "true" : undefined}
                  onClick={() => step(1)}
                  type="button"
                  class={navButtonClasses}
                >
                  <IconChevronRight class="size-5" />
                </button>
              )}
            </div>
          </div>
        )
        : list}
      <Lightbox
        images={shown}
        index={openIndex ?? 0}
        open={openIndex !== null}
        onClose={() => setOpenIndex(null)}
        onIndexChange={setOpenIndex}
        label={label}
        closeLabel={closeLabel}
        previousLabel={previousLabel}
        nextLabel={nextLabel}
        counterLabel={counterLabel}
        controls={controls}
        caption={lightboxCaption}
      />
    </>
  )
}
