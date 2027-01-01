/**
 * The `ui/` display primitives: the card anatomy, the meters, the tabbed and paged navigation, and
 * the identity widgets.
 *
 * Every card here renders its real markup. What only happens in a browser — `Tabs`' arrow keys,
 * `Pagination`'s next click, a copy through the clipboard — is driven by `pages/checks/ui.ts`; the
 * card shows the state after the decision, through the same port an app would pass.
 */

import {
  Avatar,
  AvatarGroup,
  type AvatarSize,
  Badge,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  Checkbox,
  Cluster,
  CopyBlock,
  CopyButton,
  DataTable,
  describedImages,
  Elapsed,
  EmptyState,
  Field,
  FormatContext,
  Grid,
  type HotkeyBinding,
  I18nContext,
  ImageGallery,
  type ImageGalleryImage,
  Input,
  Isolated,
  Kbd,
  Lightbox,
  type LightboxImage,
  MoneyDisplay,
  type MoneyDisplayProps,
  OnDay,
  pageRange,
  PageTitle,
  Pagination,
  Progress,
  type ProgressTone,
  RadioChips,
  Rich,
  type RunStep,
  RunSteps,
  type Shortcut,
  ShortcutsDialog,
  Stack,
  StatusMark,
  type StatusMarkStatus,
  type TabItem,
  Table,
  TableCellLabel,
  Tabs,
  Timeline,
  type TimelineItem,
  ToggleField,
  Tooltip,
  type TooltipPlacement,
  UsageMeter,
  type UsageMeterProps,
  useFormat,
  useHotkeys,
  useRowCursor,
  useT,
  When,
} from "@spy4x/preact-ui"
import { cn } from "@spy4x/preact-cn"
import { formatMoney } from "@spy4x/platform/universal/money"
import uiAr from "@spy4x/preact-ui/i18n/ar"
import uiDe from "@spy4x/preact-ui/i18n/de"
import uiEn from "@spy4x/preact-ui/i18n/en"
import { createTranslator, type Translator } from "@spy4x/platform/universal/i18n"
import { createFormatters } from "@spy4x/time/format"
import { serializeSort, type SortRule } from "@spy4x/platform/universal/sort"
import { type Signal, useSignal } from "@preact/signals"
import { type ComponentChildren, Fragment } from "preact"
import { useEffect, useId, useRef } from "preact/hooks"
import {
  IconLogout,
  IconMoon,
  IconPencilSquare,
  IconPlus,
  IconRefresh,
  IconSun,
  IconTrashBin,
  IconUser,
} from "@spy4x/preact-icons"
import { entries } from "../record.ts"
import { DemoNote } from "./demo-note.tsx"
import { dashboardDemos } from "./dashboard.tsx"
import { siteSearchDemos } from "./site-search.tsx"
import { pageHeaderDemos } from "./page-header.tsx"
import { comparisonTableDemos } from "./comparison-table.tsx"
import { marketingBlockDemos } from "./marketing-blocks.tsx"
import { contentBlockDemos } from "./content-blocks.tsx"
import { pageNavigationDemos } from "./page-navigation.tsx"
import { storefrontDemos } from "./storefront.tsx"
import { attachmentDemos } from "./attachments.tsx"
import { LiveTimelineDemo } from "./timeline-live.tsx"
import { VirtualListDemo } from "./virtual-list.tsx"
import { ZoomableImages } from "@spy4x/preact-ui/zoomable-images"
import {
  KanbanBoard,
  type KanbanColumn,
  type KanbanItem,
  moveKanbanItem,
} from "@spy4x/preact-ui/kanban-board"
import { type SortableItem, SortableList } from "@spy4x/preact-ui/sortable-list"
import type { DemoFragment } from "../registry.ts"
import {
  clearCommandPaletteRecent,
  CommandPalette,
  type CommandPaletteOption,
  type CommandPaletteSelectDetails,
  type CommandPaletteTrigger,
} from "@spy4x/preact-ui/command-palette"

/**
 * A one-square image, inline so the catalogue needs no network and no asset directory.
 *
 * The `src` face of `Avatar` can only be exercised with something that loads, and a data URI is one
 * document with no request behind it. The glyph is a purple disc, which is visible at every avatar
 * size and is *not* the initials face.
 */
const inlineAvatar = `data:image/svg+xml,${
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#9333ea"/></svg>',
  )
}`

/**
 * A flat placeholder rectangle, as a data URI, so `ImageGallery` and `Lightbox`'s cards need no
 * image asset and no network.
 */
function placeholder(fill: string, width = 320, height = 200): string {
  return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}'%3E%3Crect width='${width}' height='${height}' fill='%23${fill}'/%3E%3C/svg%3E`
}

/**
 * A placeholder screen, drawn whole or as its top-left corner: the same drawing under two
 * `viewBox`es, so the crop and the full file `ZoomableImages`' third image opens really match.
 *
 * @param crop Draw only the top-left 160x100 of the 480x300 screen, at that size.
 */
function placeholderScreen(crop: boolean): string {
  const [width, height] = crop ? [160, 100] : [480, 300]
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' ` +
    `viewBox='0 0 ${width} ${height}'><rect width='480' height='300' fill='#e0e7ff'/>` +
    `<rect width='480' height='28' fill='#6366f1'/><rect x='12' y='44' width='96' height='240' ` +
    `fill='#c7d2fe'/><rect x='124' y='44' width='344' height='110' fill='#a5b4fc'/>` +
    `<rect x='124' y='170' width='166' height='114' fill='#c4b5fd'/><rect x='302' y='170' ` +
    `width='166' height='114' fill='#c4b5fd'/></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/**
 * Four described images and one without a description in the middle of them, so the card shows
 * both halves of the contract: the strip and the lightbox page through the four described images,
 * and the middle one is what {@link describedImages} drops before render.
 */
const galleryImages: ImageGalleryImage[] = [
  { src: placeholder("9333ea"), alt: "A purple rectangle" },
  {
    src: placeholder("2563eb"),
    alt: "A blue rectangle",
    thumbSrc: placeholder("2563eb", 96, 96),
  },
  { src: placeholder("6b7280"), alt: "  " },
  { src: placeholder("16a34a"), alt: "A green rectangle" },
  { src: placeholder("ea580c"), alt: "An orange rectangle" },
]

/**
 * The thumbnail strip, opening `Lightbox` on the one pressed.
 *
 * The third image, whose `alt` is whitespace, is passed in like the other four; the caption prints
 * the count `describedImages` keeps, so a fifth thumbnail would show the rule had stopped holding.
 */
function ImageGalleryDemo() {
  const shown = describedImages(galleryImages)

  return (
    <Stack>
      <Stack gap="sm">
        <ImageGallery images={galleryImages} />
        <DemoNote>
          {galleryImages.length} images passed in, {shown.length}{" "}
          shown: the one with a blank description is left out.
        </DemoNote>
      </Stack>
      <Stack gap="sm" data-e2e="gallery-strip">
        <ImageGallery images={stripImages} layout="strip" />
        <DemoNote>
          With layout="strip": one row of large images that scrolls sideways and snaps to each one.
          Tab moves through them, and Enter opens the one in focus.
        </DemoNote>
      </Stack>
      <Stack gap="sm" data-e2e="gallery-strip-nav">
        <ImageGallery
          images={stripNavImages}
          layout="strip"
          hero
          captions
          navigation
          navigationVariant="ghost"
          snap="center"
          stripPreviousLabel="Previous slide"
          stripNextLabel="Next slide"
          label={(image) => image.alt}
          lightboxCaption={false}
          controls="below"
        />
        <DemoNote>
          With hero, captions, navigation and snap="center": the first image loads first, each
          caption names its image, the counter follows the slide in the middle, and Previous slide
          and Next slide move one slide; navigationVariant="ghost" leaves them transparent inside
          their border. The lightbox is named after the open image and shows no second caption. The
          fourth image is sent as WebP.
        </DemoNote>
      </Stack>
      <Stack gap="sm" data-e2e="gallery-strip-portrait">
        <ImageGallery
          images={stripPortraitImages}
          layout="strip"
          navigation
          snap="center"
          slideWidth="orientation"
          lazy
        />
        <DemoNote>
          With slideWidth="orientation" and portrait images: narrower slides. On a wide screen all
          three fit, so Previous and Next are not shown. With lazy, the first image loads lazily
          too, for a strip below the page's own hero image.
        </DemoNote>
      </Stack>
      <Stack gap="sm" data-e2e="gallery-strip-six">
        <ImageGallery
          images={stripSixPortraitImages}
          layout="strip"
          navigation
          slideWidth="orientation"
          lazy
        />
        <DemoNote>
          Six portrait images: on a wide screen three fit at once, and Next and Previous still move
          the counter one slide per press, through the last three too, where the row has nowhere
          further to scroll.
        </DemoNote>
      </Stack>
      <Stack gap="sm" data-e2e="gallery-strip-mixed">
        <ImageGallery
          images={stripMixedImages}
          layout="strip"
          navigation
          slideWidth="orientation"
          lazy
        />
        <DemoNote>
          Landscape and portrait images in one strip: with slideWidth="orientation" each slide is
          narrow or wide by its own image's orientation, so a wide screenshot stays readable beside
          narrow phone screens. Next and Previous land on each slide's start until the row reaches
          its end.
        </DemoNote>
      </Stack>
    </Stack>
  )
}

/**
 * Five wide images for the strip, in five colours, so the row has something to scroll through. Each
 * passes its intrinsic `width` and `height`, so the row has its final height before they load.
 */
const stripImages: ImageGalleryImage[] = [
  { src: placeholder("9333ea", 640, 360), alt: "A wide purple rectangle", width: 640, height: 360 },
  { src: placeholder("2563eb", 640, 360), alt: "A wide blue rectangle", width: 640, height: 360 },
  { src: placeholder("16a34a", 640, 360), alt: "A wide green rectangle", width: 640, height: 360 },
  { src: placeholder("ea580c", 640, 360), alt: "A wide orange rectangle", width: 640, height: 360 },
  { src: placeholder("0891b2", 640, 360), alt: "A wide cyan rectangle", width: 640, height: 360 },
]

/** A 38-byte, 320×200 teal WebP, so the WebP demos need no asset and no network. */
const tealWebp = "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvP8ExAAdQyjYUsf+BiOh/AAA="

/**
 * Five 16:10 images for the strip with captions and navigation. The fourth also has a WebP source,
 * a teal image, so the teal you see is the source the browser chose over the grey fallback.
 */
const stripNavImages: ImageGalleryImage[] = [
  { src: placeholder("9333ea", 640, 400), alt: "The sign-in screen", width: 640, height: 400 },
  { src: placeholder("2563eb", 640, 400), alt: "The dashboard", width: 640, height: 400 },
  { src: placeholder("16a34a", 640, 400), alt: "The invoice list", width: 640, height: 400 },
  {
    src: placeholder("6b7280", 640, 400),
    webpSrc: tealWebp,
    alt: "The settings page, sent as WebP",
    width: 640,
    height: 400,
  },
  { src: placeholder("0891b2", 640, 400), alt: "The billing page", width: 640, height: 400 },
]

/** Three phone-shaped images, for the strip whose slides follow each image's orientation. */
const stripPortraitImages: ImageGalleryImage[] = [
  { src: placeholder("9333ea", 360, 780), alt: "A tall purple screen", width: 360, height: 780 },
  { src: placeholder("2563eb", 360, 780), alt: "A tall blue screen", width: 360, height: 780 },
  { src: placeholder("16a34a", 360, 780), alt: "A tall green screen", width: 360, height: 780 },
]

/** Six phone-shaped images, more than fit at once, so the strip shares its end target. */
const stripSixPortraitImages: ImageGalleryImage[] = [
  { src: placeholder("9333ea", 360, 780), alt: "Phone screen one", width: 360, height: 780 },
  { src: placeholder("2563eb", 360, 780), alt: "Phone screen two", width: 360, height: 780 },
  { src: placeholder("16a34a", 360, 780), alt: "Phone screen three", width: 360, height: 780 },
  { src: placeholder("ea580c", 360, 780), alt: "Phone screen four", width: 360, height: 780 },
  { src: placeholder("0891b2", 360, 780), alt: "Phone screen five", width: 360, height: 780 },
  { src: placeholder("db2777", 360, 780), alt: "Phone screen six", width: 360, height: 780 },
]

/**
 * Landscape and portrait images mixed, ending on two portrait ones, so the row overflows and its
 * last two slides share the row's end.
 */
const stripMixedImages: ImageGalleryImage[] = [
  { src: placeholder("9333ea", 640, 360), alt: "A wide desktop screen", width: 640, height: 360 },
  { src: placeholder("2563eb", 360, 780), alt: "A tall phone screen", width: 360, height: 780 },
  { src: placeholder("16a34a", 640, 360), alt: "A wide settings screen", width: 640, height: 360 },
  { src: placeholder("ea580c", 360, 780), alt: "A tall sign-in screen", width: 360, height: 780 },
  { src: placeholder("0891b2", 360, 780), alt: "A tall checkout screen", width: 360, height: 780 },
]

/**
 * The standalone `Lightbox` card's images: three described ones, then a tall screenshot with a
 * caption long enough to take two lines, which must sit below the image, never over it.
 */
const lightboxImages: LightboxImage[] = [
  ...galleryImages.slice(0, 3),
  {
    src: placeholder("0ea5e9", 1600, 2400),
    alt: "A tall screenshot, 1600 by 2400. Its caption runs long on purpose, so it wraps onto a " +
      "second line, and the image shrinks to leave room for it instead of hiding under it.",
  },
]

/** The one image {@link LightboxDemo}'s fourth button tries to open — undescribed, on purpose. */
const undescribedLightboxImage: LightboxImage = { src: placeholder("6b7280"), alt: "  " }

/**
 * The images {@link LightboxDemo}'s "controls below" button opens: a portrait image taller than a
 * laptop screen (780×1688), and one sent as WebP with a grey SVG fallback, so the teal you see is
 * the WebP source the browser chose.
 */
const belowLightboxImages: LightboxImage[] = [
  { src: placeholder("9333ea", 780, 1688), alt: "A tall purple rectangle, 780 by 1688" },
  { src: placeholder("6b7280"), webpSrc: tealWebp, alt: "A teal rectangle, sent as WebP" },
  { src: placeholder("ea580c"), alt: "An orange rectangle" },
]

/**
 * The images and clips {@link LightboxDemo}'s "video & header actions" button opens: the shared
 * test clip, an image, and a missing video URL whose load failure shows the fallback link.
 */
const videoLightboxImages: LightboxImage[] = [
  {
    src: "video-demo/clip.mp4",
    alt: "A four-second test clip",
    kind: "video",
    poster: "video-demo/poster.webp",
    mimeType: "video/mp4",
  },
  { src: placeholder("2563eb"), alt: "A blue rectangle" },
  {
    src: "data:video/mp4,invalid",
    alt: "An unplayable video clip",
    kind: "video",
    mimeType: "video/mp4",
  },
]

/**
 * `Lightbox` on its own, outside `ImageGallery`. The first three buttons stand in for whatever
 * trigger a caller already has, each opening the dialog on a different position, so `index` and
 * `open` are visibly the caller's own state; the third opens the tall screenshot with a two-line
 * caption. The fourth button tries to open a second, separate `Lightbox` fed one undescribed
 * image, which refuses to open, and the fifth opens a third one with its controls below. The last
 * two open a preview the caller ends itself after three seconds: one by setting `open` to `false`,
 * the other by unmounting it. Neither is a close request, so the count of `onClose` calls under
 * the buttons, which the first four buttons' lightbox and the previews add to, stays where it was.
 */
function LightboxDemo() {
  const openIndex = useSignal<number | null>(null)
  const emptyOpen = useSignal(false)
  const belowIndex = useSignal<number | null>(null)
  const videoIndex = useSignal<number | null>(null)
  const starred = useSignal(false)
  const preview = useSignal<"close" | "unmount" | null>(null)
  const previewTimer = useRef<ReturnType<typeof setTimeout>>()
  const closeRequests = useSignal(0)
  const startPreview = (end: "close" | "unmount") => {
    clearTimeout(previewTimer.current)
    preview.value = end
    previewTimer.current = setTimeout(() => preview.value = null, 3_000)
  }
  const endPreview = () => {
    clearTimeout(previewTimer.current)
    closeRequests.value++
    preview.value = null
  }

  return (
    <Stack gap="sm">
      <Cluster>
        {/* Only described images get a button: a blank `alt` would label it `Open "  "`. */}
        {lightboxImages.slice(0, 3).filter((image) => image.alt.trim()).map((image, index) => (
          <Button
            key={image.src}
            variant="outline"
            size="sm"
            onClick={() => openIndex.value = index}
          >
            Open "{image.alt}"
          </Button>
        ))}
        {/* Position 2: `index` counts described images, and the blank third one is dropped. */}
        <Button variant="outline" size="sm" onClick={() => openIndex.value = 2}>
          Open a tall screenshot
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="lightbox-empty-open"
          onClick={() => emptyOpen.value = true}
        >
          Open with no description
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="lightbox-below-open"
          onClick={() => belowIndex.value = 0}
        >
          Open with controls below
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="lightbox-video-open"
          onClick={() => videoIndex.value = 0}
        >
          Open video & actions
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="lightbox-preview-close"
          onClick={() => startPreview("close")}
        >
          Preview, then close it
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="lightbox-preview-unmount"
          onClick={() => startPreview("unmount")}
        >
          Preview, then remove it
        </Button>
      </Cluster>
      <Lightbox
        images={lightboxImages}
        index={openIndex.value ?? 0}
        open={openIndex.value !== null}
        onClose={() => {
          closeRequests.value++
          openIndex.value = null
        }}
        onIndexChange={(next) => openIndex.value = next}
      />
      {
        /*
          `data-requested` records whether the fourth button was pressed, so the browser check can
          tell "the lightbox refused to open" from "the button did nothing"; both leave the dialog
          closed. `pages/checks/ui.ts` finds this dialog by the wrapper's `data-e2e`.
        */
      }
      <div data-e2e="lightbox-empty" data-requested={emptyOpen.value}>
        <Lightbox
          images={[undescribedLightboxImage]}
          index={0}
          open={emptyOpen.value}
          onClose={() => emptyOpen.value = false}
          onIndexChange={() => {}}
        />
      </div>
      <div data-e2e="lightbox-below">
        <Lightbox
          images={belowLightboxImages}
          index={belowIndex.value ?? 0}
          open={belowIndex.value !== null}
          onClose={() => belowIndex.value = null}
          onIndexChange={(next) => belowIndex.value = next}
          controls="below"
        />
      </div>
      <div data-e2e="lightbox-video">
        <Lightbox
          images={videoLightboxImages}
          index={videoIndex.value ?? 0}
          open={videoIndex.value !== null}
          onClose={() => {
            closeRequests.value++
            videoIndex.value = null
          }}
          onIndexChange={(next) => videoIndex.value = next}
          renderHeaderActions={(_item, idx) => (
            <button
              type="button"
              data-e2e="lightbox-header-star"
              aria-pressed={starred.value}
              onClick={() => starred.value = !starred.value}
              class="cursor-pointer rounded-full bg-scrim px-3 py-2 text-xs font-medium text-scrim-foreground ring-1 ring-(--color-scrim-foreground)/40 hover:ring-(--color-scrim-foreground) focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-(--color-scrim-foreground)"
            >
              {starred.value ? `Starred #${idx + 1}` : `Star #${idx + 1}`}
            </button>
          )}
        />
      </div>
      <div data-e2e="lightbox-preview">
        <Lightbox
          images={lightboxImages}
          index={0}
          open={preview.value === "close"}
          onClose={endPreview}
          onIndexChange={() => {}}
        />
        {preview.value === "unmount" && (
          <Lightbox
            images={lightboxImages}
            index={1}
            open
            onClose={endPreview}
            onIndexChange={() => {}}
          />
        )}
      </div>
      <DemoNote>
        The "no description" button opens nothing: its one image has no description, so there is
        nothing to show. The previews close themselves after three seconds, which is not a close
        request: <code>onClose</code> calls so far,{" "}
        <output data-e2e="lightbox-close-requests">{closeRequests.value}</output>.
      </DemoNote>
    </Stack>
  )
}

/** Every size the primitive accepts — a size added to `AvatarSize` does not compile until shown. */
const avatarSizes: Record<AvatarSize, string> = {
  xs: "xs",
  sm: "sm",
  md: "md",
  lg: "lg",
}

/** Every progress tone — the record is the coverage guard for `ProgressTone`. */
const progressTones: Record<ProgressTone, string> = {
  primary: "Primary",
  success: "Success",
  warning: "Warning",
  danger: "Danger",
}

/**
 * Every placement — the record is the coverage guard for `TooltipPlacement`, less `left` and
 * `right`, the old names of `start` and `end`.
 */
const tooltipPlacements: Record<Exclude<TooltipPlacement, "left" | "right">, string> = {
  top: "top (default)",
  end: "end",
  bottom: "bottom",
  start: "start",
}

/**
 * One card per mode of `CardHeader`: a title with an action, the same title drawn as a heading, and
 * the header's own markup.
 */
function CardHeaderDemo() {
  return (
    <Stack>
      <Card>
        <CardHeader title="Invoices" action={<Badge text="3 open" tone="neutral" />} />
      </Card>
      <Card>
        <CardHeader title="Payments" headingLevel={3} action={<Badge text="h3" tone="neutral" />} />
      </Card>
      <Card>
        <CardHeader>
          <h4 class="text-lg font-semibold">Your own header</h4>
          <span class="text-xs text-muted">children</span>
        </CardHeader>
      </Card>
    </Stack>
  )
}

/**
 * A card with all three parts, the way most cards are written. Its `ref` reaches the card's own
 * `<div>`: "Focus via ref" moves focus there, as a page does after it adds a card to a list.
 */
function CardDemo() {
  const cardRef = useRef<HTMLDivElement>(null)
  return (
    <Stack gap="sm">
      <Card ref={cardRef} tabIndex={-1} data-e2e="ref-target">
        <CardHeader title="Ada Lovelace" action={<Button variant="ghost" size="sm">Edit</Button>} />
        <CardBody>
          <p class="text-sm text-muted">Administrator, since March 2026.</p>
        </CardBody>
        <CardFooter class="justify-end">
          <Button variant="outline" size="sm">Dismiss</Button>
          <Button size="sm">Open</Button>
        </CardFooter>
      </Card>
      <Cluster>
        <Button
          variant="outline"
          size="sm"
          data-e2e="ref-focus"
          onClick={() => cardRef.current?.focus()}
        >
          Focus via ref
        </Button>
      </Cluster>
    </Stack>
  )
}

/**
 * `Progress` in every tone, then the readings worth knowing: one past `max`, which fills the track
 * rather than overflowing it, zero, and none at all, which draws a diagonal-striped indeterminate
 * fill. Last, a bar with no caption, named by `ariaLabel`.
 */
function ProgressDemo() {
  const reading = useSignal<number | null>(null)
  return (
    <Stack>
      {entries(progressTones).map(([tone, label]) => (
        <Progress key={tone} id={`guide-progress-${tone}`} label={label} value={68} tone={tone} />
      ))}
      <Progress id="guide-progress-clamped" label="Past the maximum (140 of 100)" value={140} />
      <Progress id="guide-progress-zero" label="Nothing yet (0 of 100)" value={0} />
      <Progress id="guide-progress-indeterminate" label="No reading yet" value={reading.value} />
      <RadioChips
        legend="Live reading"
        name="progress-demo-reading"
        value={reading.value === null ? "none" : String(reading.value)}
        onChange={(next) => {
          reading.value = next === "none" ? null : Number(next)
        }}
        options={[
          { value: "none", label: "No reading" },
          { value: "0", label: "0%" },
          { value: "30", label: "30%" },
        ]}
      />
      <Progress ariaLabel="Uncaptioned upload" value={30} />
    </Stack>
  )
}

/** Euros from cents, the way a finance app stores them. */
const euros = (cents: number) => formatMoney(cents, "EUR", "en-GB")

/** Indonesian rupiah from sen, whose long numbers make a figure wider than a phone's row. */
const rupiah = (sen: number) => formatMoney(sen, "IDR", "id-ID")

/** A neutral meter of 100 whose marker says how much of the week has passed. */
function weeklyQuota(label: string, used: number, week: number) {
  return {
    label,
    used,
    limit: 100,
    format: String,
    marker: { at: week, label: `${week}% of the week has passed` },
    tone: "neutral" as const,
  }
}

/**
 * One budget per state of `UsageMeter`, then a long label, then a limit of nothing, then a figure
 * too long for one line on a phone, then weekly quotas marked with how much of the week has passed:
 * behind it, ahead of it, and a marker at each end.
 */
const usageMeterBudgets: readonly {
  label: string
  used: number
  limit: number
  format?: (amount: number) => string
  marker?: UsageMeterProps["marker"]
  tone?: UsageMeterProps["tone"]
}[] = [
  { label: "Groceries", used: 21_200, limit: 50_000 },
  { label: "Restaurants", used: 48_200, limit: 50_000 },
  { label: "Fuel", used: 50_000, limit: 50_000 },
  { label: "Clothes", used: 51_200, limit: 50_000 },
  { label: "Home improvement, garden supplies and workshop tools", used: 120_000, limit: 50_000 },
  { label: "Gifts, with no budget", used: 4_000, limit: 0 },
  { label: "New car", used: 123_456_789_000, limit: 150_000_000_000, format: rupiah },
  weeklyQuota("Requests this week", 46, 57),
  weeklyQuota("Builds this week", 92, 40),
  weeklyQuota("Week just started", 4, 0),
  weeklyQuota("Week ending", 88, 100),
]

/**
 * `UsageMeter` well under its limit, close to it, at it and past it: the state line and the fill's
 * colour change at each step, and past the limit a tick marks where the limit falls. Then a label
 * too long for the row, a limit of 0, which has no percentage, and a figure too long for one line
 * on a phone, which wraps and stays inside the card. Last, the neutral tone, which never turns to a
 * warning colour, with a marker, a tick for a second point.
 */
function UsageMeterDemo() {
  return (
    <Grid minColumnWidth="lg" data-e2e="guide-usage-meter">
      {usageMeterBudgets.map((budget) => (
        <Card key={budget.label}>
          <CardBody>
            <UsageMeter
              label={budget.label}
              used={budget.used}
              limit={budget.limit}
              format={budget.format ?? euros}
              marker={budget.marker}
              tone={budget.tone}
            />
          </CardBody>
        </Card>
      ))}
    </Grid>
  )
}

/** A benchmark half way through, failed on one step: five of the six states the list draws. */
const runSteps: readonly RunStep[] = [
  {
    id: "download",
    label: "Download the data",
    state: "done",
    hint: "Budget: under 10 s",
    value: "2.4 s",
    verdict: { label: "Within budget", tone: "success" },
  },
  {
    id: "scroll",
    label: "Scroll the list",
    state: "done",
    hint: "Budget: under 5% of frames dropped",
    value: "12% of frames dropped",
    verdict: { label: "Over budget", tone: "danger" },
  },
  {
    id: "memory",
    label: "Memory used",
    state: "unavailable",
    detail: "This browser doesn't report it.",
  },
  { id: "search", label: "Search on this device", state: "failed", hint: "Budget: under 100 ms" },
  {
    id: "save",
    label: "Save to this device",
    state: "running",
    progress: { value: 3200, max: 10000, label: "3,200 of 10,000 records" },
  },
  { id: "storage", label: "Storage used", state: "pending", hint: "No budget" },
]

/** The same run with Stop pressed during the save: that step is stopped, the rest not measured. */
const stoppedSteps: readonly RunStep[] = runSteps.map((step) =>
  step.id === "save" ? { id: step.id, label: step.label, state: "stopped" } : step
)

/** The run above, then the same run stopped part way: together, every state the list draws. */
function RunStepsDemo() {
  const headingId = useId()
  const stoppedId = useId()
  return (
    <Stack>
      <h3 id={headingId} class="text-sm font-semibold">Measurements</h3>
      <RunSteps steps={runSteps} aria-labelledby={headingId} labels={{ pending: "Not measured" }} />
      <h3 id={stoppedId} class="text-sm font-semibold">Stopped part way</h3>
      <RunSteps
        steps={stoppedSteps}
        aria-labelledby={stoppedId}
        labels={{ pending: "Not measured" }}
      />
      <DemoNote>
        The value column lines up from 640 px; on a phone each value sits on its label's line with
        the badge under it.
      </DemoNote>
    </Stack>
  )
}

/**
 * One amount per row: plain, the signed tone on income, spending and zero, the negative tone, yen
 * with no decimals, dinar with three, and BTC with the 8 decimals the caller gives.
 */
const moneyRows: { what: string; props: MoneyDisplayProps }[] = [
  { what: "plain", props: { amount: 123456, currency: "EUR" } },
  { what: "signed +", props: { amount: 320000, currency: "EUR", tone: "signed" } },
  { what: "signed −", props: { amount: -8420, currency: "EUR", tone: "signed" } },
  { what: "signed 0", props: { amount: 0, currency: "EUR", tone: "signed" } },
  { what: "negative", props: { amount: -4599, currency: "EUR", tone: "negative" } },
  { what: "JPY", props: { amount: 12345, currency: "JPY" } },
  { what: "KWD", props: { amount: 12345, currency: "KWD" } },
  { what: "BTC", props: { amount: 1, currency: "BTC", decimals: 8 } },
]

/** The two regions the card compares: the same English words, two number formats. */
const moneyRegions = [
  { locale: "de-DE", format: createFormatters({ locale: "de-DE", timeZone: "UTC" }) },
  { locale: "en-US", format: createFormatters({ locale: "en-US", timeZone: "UTC" }) },
]

/**
 * Each amount in a German and an American region, side by side: no `locale` prop, so the column's
 * `FormatContext` decides the number format, as an app's region setting does.
 */
function MoneyDisplayDemo() {
  return (
    // `bg-transparent` on both: the dark palette's base rules band a table head, which here would
    // sit between the amounts and the card for no reason.
    <table class="w-full bg-transparent text-sm" data-e2e="money-display-table">
      <thead class="bg-transparent">
        <tr class="text-xs text-muted">
          <th scope="col" class="pb-2 text-start font-normal">Tone or currency</th>
          {moneyRegions.map((region) => (
            <th key={region.locale} scope="col" class="pb-2 text-end font-normal">
              {region.locale}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {moneyRows.map((row) => (
          <tr key={row.what}>
            <th
              scope="row"
              class="whitespace-nowrap py-1 pe-4 text-start text-xs font-normal text-muted"
            >
              {row.what}
            </th>
            {moneyRegions.map((region) => (
              <td key={region.locale} class="py-1 ps-4 text-end">
                <FormatContext.Provider value={region.format}>
                  <MoneyDisplay {...row.props} />
                </FormatContext.Provider>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Dollars in Arabic, right to left: plain, negative and with a plus. */
function MoneyDisplayArabicDemo() {
  return (
    <div class="flex flex-col gap-1">
      <DemoNote>US dollars in Arabic, right to left</DemoNote>
      <div class="flex flex-col gap-1 text-sm" dir="rtl" lang="ar" data-e2e="money-display-arabic">
        <MoneyDisplay amount={123450} currency="USD" locale="ar" />
        <MoneyDisplay amount={-5420} currency="USD" locale="ar" tone="negative" />
        <MoneyDisplay amount={5420} currency="USD" locale="ar" tone="signed" />
      </div>
      <p class="text-sm" dir="ltr" data-e2e="money-display-egp-ltr">
        <MoneyDisplay amount={5420} currency="EGP" locale="ar" /> · 12%
      </p>
    </div>
  )
}

/**
 * The date demos' fixed present and formatters. Fixed instants and explicit zones, so the card
 * prints the same text on the server, in every browser and on every day.
 */
const demoNow = Date.parse("2026-10-17T12:00:00.000Z")
const londonFormat = createFormatters({ locale: "en-GB", timeZone: "Europe/London" })
const tokyoFormat = createFormatters({ locale: "en-GB", timeZone: "Asia/Tokyo" })
const newYorkFormat = createFormatters({
  locale: "en-US",
  timeZone: "America/New_York",
  hourCycle: "h12",
})

const whenRows: { at: string | null; note: string }[] = [
  { at: "2026-10-17T11:59:55.000Z", note: "five seconds before" },
  { at: "2026-10-17T11:55:00.000Z", note: "five minutes before" },
  { at: "2026-10-14T12:00:00.000Z", note: "three days before" },
  { at: null, note: "no date" },
]

/** Each moment beside what it is; hovering one shows the exact instant in London time. */
function WhenDemo() {
  return (
    <FormatContext.Provider value={londonFormat}>
      <div class="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-2 text-sm">
        {whenRows.map((row) => (
          <Fragment key={row.note}>
            <When at={row.at} now={demoNow} />
            <span class="text-xs text-muted">{row.note}</span>
          </Fragment>
        ))}
      </div>
    </FormatContext.Provider>
  )
}

/** A job in the `Elapsed` card's list. */
interface DemoJob {
  id: string
  name: string
  status: StatusMarkStatus
  start: number | null
  end: number | null
}

/** The list's finished jobs, with fixed times, so they read the same on the server and later. */
const finishedJobs: DemoJob[] = [
  {
    id: "backup",
    name: "Nightly backup",
    status: "done",
    start: demoNow - 3_723_000,
    end: demoNow,
  },
  {
    id: "resize",
    name: "Resize photos",
    status: "out-of-time",
    start: demoNow - 1_800_000,
    end: demoNow - 600_000,
  },
]

/**
 * A list of jobs as card rows, each with its `StatusMark` and its `Elapsed`. The first job waits in
 * the queue until Start: it then runs and its time ticks, and Stop ends it, so the server draws
 * only fixed times. With the checkbox on, `useRowCursor` moves a highlight over the rows with `j`
 * and `k`, and Enter writes the highlighted job to the readout. The keys start off, because the
 * `DataTable` card's cursor listens to the same keys. `pages/e2e/ui/row-cursor.spec.ts` and
 * `pages/e2e/ui/elapsed.spec.ts` drive it.
 */
function ElapsedDemo() {
  const started = useSignal<number | null>(null)
  const ended = useSignal<number | null>(null)
  const keys = useSignal(false)
  const opened = useSignal("none")
  const first: DemoJob = {
    id: "import",
    name: "Import invoices",
    status: started.value === null ? "queued" : ended.value === null ? "running" : "stopped",
    start: started.value,
    end: ended.value,
  }
  const jobs = [first, ...finishedJobs]
  const cursor = useRowCursor({
    count: jobs.length,
    rowKeys: jobs.map((job) => job.id),
    onOpen: (index) => opened.value = jobs[index].name,
    enabled: keys.value,
  })
  const step = () => {
    cursor.moveTo(0)
    if (started.value === null) started.value = Date.now()
    else if (ended.value === null) ended.value = Date.now()
    else started.value = ended.value = null
  }
  return (
    <Stack gap="sm">
      <Cluster>
        <Button variant="outline" size="sm" data-e2e="elapsed-step" onClick={step}>
          {started.value === null ? "Start" : ended.value === null ? "Stop" : "Reset"}
        </Button>
        <Checkbox
          data-e2e="elapsed-keys"
          checked={keys.value}
          onChange={(event) => keys.value = event.currentTarget.checked}
        >
          Keys j, k and Enter
        </Checkbox>
      </Cluster>
      <ul class="flex flex-col gap-2" data-e2e="elapsed-jobs">
        {jobs.map((job, index) => {
          const row = cursor.rowProps(index)
          return (
            <li
              key={job.id}
              {...row}
              class={cn(
                "flex items-center justify-between gap-3 rounded-lg bg-surface px-4 py-3 ring-1 ring-subtle",
                row.class,
              )}
            >
              <span class="flex flex-col gap-1">
                <span class="text-sm font-medium">{job.name}</span>
                <StatusMark status={job.status} />
              </span>
              <Elapsed
                start={job.start}
                end={job.end}
                labels={{ missing: "Not started" }}
                class="text-sm text-muted"
              />
            </li>
          )
        })}
      </ul>
      <DemoNote e2e="elapsed-opened">Opened: {opened.value}</DemoNote>
    </Stack>
  )
}

const onDayZones = [
  { format: londonFormat, note: "London, en-GB" },
  { format: tokyoFormat, note: "Tokyo, en-GB: already the next day" },
  { format: newYorkFormat, note: "New York, en-US" },
]

/** One instant, late evening in London, as the day three readers see. */
function OnDayDemo() {
  return (
    <div class="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-2 text-sm">
      {onDayZones.map((zone) => (
        <FormatContext.Provider key={zone.note} value={zone.format}>
          <OnDay at="2026-10-17T22:30:00.000Z" />
          <span class="text-xs text-muted">{zone.note}</span>
        </FormatContext.Provider>
      ))}
    </div>
  )
}

/** A clock time written by hand through `useFormat()`, as any component that is not `When` would. */
function ClockTime({ at }: { at: string }) {
  return <span>{useFormat().time(at)}</span>
}

const contextReaders = [
  { format: londonFormat, note: "London, en-GB, region clock" },
  { format: newYorkFormat, note: "New York, en-US, 12-hour clock" },
]

/** One instant under two providers: every reader inside a provider follows it. */
function FormatContextDemo() {
  const at = "2026-10-17T09:05:00.000Z"
  return (
    <Stack gap="sm">
      {contextReaders.map((reader) => (
        <FormatContext.Provider key={reader.note} value={reader.format}>
          <div class="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
            <OnDay at={at} />
            <ClockTime at={at} />
            <When at={at} now={demoNow} />
            <span class="text-xs text-muted">{reader.note}</span>
          </div>
        </FormatContext.Provider>
      ))}
    </Stack>
  )
}

/** The library's own catalog in two more languages; English is whatever the page around it speaks. */
const demoLanguages: Record<string, Translator<string> | undefined> = {
  en: undefined,
  de: createTranslator({ language: "de", catalogs: [{ source: uiEn, translation: uiDe }] }),
  ar: createTranslator({ language: "ar", catalogs: [{ source: uiEn, translation: uiAr }] }),
}

/** One provider switches every component inside it, its words and its text direction. */
function I18nContextDemo() {
  const language = useSignal("de")
  const outer = useT()
  const translator = demoLanguages[language.value] ?? outer
  const page = useSignal(2)
  return (
    <Stack gap="md">
      <RadioChips
        legend="Language"
        legendClass="pc-label mb-2 mx-auto"
        optionsClass="flex flex-wrap justify-center gap-2"
        name="i18n-demo-language"
        value={language.value}
        onChange={(value) => (language.value = value)}
        options={[
          { value: "en", label: <span lang="en">English</span> },
          { value: "de", label: <span lang="de">Deutsch</span> },
          { value: "ar", label: <span lang="ar">العربية</span> },
        ]}
      />
      <I18nContext.Provider value={translator}>
        <div lang={translator.language} dir={translator.dir}>
          <Stack gap="sm">
            <Pagination page={page.value} pageCount={5} onChange={(next) => (page.value = next)} />
            <Cluster justify="center">
              <CopyButton textToCopy="INV-0007" />
            </Cluster>
          </Stack>
        </div>
      </I18nContext.Provider>
      <p class="text-center text-xs text-muted">
        Dates follow FormatContext, not the language: an app provides both.
      </p>
    </Stack>
  )
}

const termsTranslator = createTranslator({
  language: "en",
  catalogs: [{ source: { "signup.terms": "I agree to the <terms>terms of use</terms>, {name}." } }],
})

/** A sentence whose link the caller draws: the message never carries markup or an address. */
function RichDemo() {
  return (
    <p class="text-sm">
      <Rich
        parts={termsTranslator.parts("signup.terms", { name: "Ada" })}
        tags={{ terms: (text) => <a class="pc-link" href="#terms">{text}</a> }}
      />
    </p>
  )
}

/** Three rows and a net row, so the shell's header, body and footer slots are all in use. */
const tableRows = [
  { date: "2026-02-01", merchant: "Coffee & Co", status: false, amount: -450 },
  { date: "2026-02-02", merchant: "Salary transfer", status: true, amount: 450000 },
  { date: "2026-02-03", merchant: "Amazon purchase", status: false, amount: -12999 },
]

/**
 * The caller owns every cell; the primitive owns the dividers, the hover and the scroll. `bodyKeys`
 * gives each row its own identity — the date here, unique in this data — so a reorder would move
 * rows rather than repaint them in place. The caption, hidden visually, names the table and, on a
 * screen too narrow for it, the scroll area a keyboard reaches with Tab.
 */
function TableDemo() {
  return (
    <Table
      rowDataE2E="ui-guide-row"
      caption="February transactions"
      captionClass="sr-only"
      headerSlot={
        <>
          <th scope="col" class="text-start">Date</th>
          <th scope="col" class="text-start">Merchant</th>
          <th scope="col" class="text-center">Status</th>
          <th scope="col" class="text-end">Amount</th>
        </>
      }
      bodyKeys={tableRows.map((row) => row.date)}
      bodySlots={tableRows.map((row) => (
        <>
          <td class="whitespace-nowrap tabular-nums">{row.date}</td>
          <td class="whitespace-nowrap font-medium">
            <span class="inline-flex items-center gap-2">
              <Avatar name={row.merchant} alt="" size="xs" />
              {row.merchant}
            </span>
          </td>
          <td class="whitespace-nowrap text-center">
            <Badge
              text={row.status ? "cleared" : "pending"}
              tone={row.status ? "success" : "neutral"}
            />
          </td>
          <td class="text-end tabular-nums">{row.amount}</td>
        </>
      ))}
      footerSlot={
        <tr class="text-sm font-medium">
          <td colspan={3} class="px-6 py-3 text-end">Net</td>
          <td class="px-6 py-3 text-end tabular-nums">
            {tableRows.reduce((total, row) => total + row.amount, 0)}
          </td>
        </tr>
      }
    />
  )
}

/**
 * The same transactions with `stacked`: below `sm` each row is a card, and `TableCellLabel` names
 * each value there, since the header is read by screen readers only. From `sm` up it is the table
 * above, net row included. With `below="lg"` a tablet gets the cards too.
 */
function StackedTableDemo({ below }: { below?: "lg" }) {
  return (
    <Table
      stacked={below ?? true}
      rowDataE2E={below ? "ui-guide-stacked-lg-row" : "ui-guide-stacked-row"}
      caption={`February transactions, one card per row on a phone${below ? " or a tablet" : ""}`}
      captionClass="sr-only"
      headerSlot={
        <>
          <th scope="col" class="text-start">Date</th>
          <th scope="col" class="text-start">Merchant</th>
          <th scope="col" class="text-start">Status</th>
          <th scope="col" class="text-end">Amount</th>
        </>
      }
      bodyKeys={tableRows.map((row) => row.date)}
      bodySlots={tableRows.map((row) => (
        <>
          <td class="whitespace-nowrap tabular-nums">
            <TableCellLabel>Date</TableCellLabel> {row.date}
          </td>
          <td class="font-medium">
            <TableCellLabel>Merchant</TableCellLabel>{" "}
            <span class="inline-flex items-center gap-2">
              <Avatar name={row.merchant} alt="" size="xs" />
              {row.merchant}
            </span>
          </td>
          <td class="whitespace-nowrap">
            <TableCellLabel>Status</TableCellLabel>{" "}
            <Badge
              text={row.status ? "cleared" : "pending"}
              tone={row.status ? "success" : "neutral"}
            />
          </td>
          <td class={below ? "tabular-nums lg:text-end" : "tabular-nums sm:text-end"}>
            <TableCellLabel>Amount</TableCellLabel> {row.amount}
          </td>
        </>
      ))}
      footerSlot={
        <tr class="text-sm font-medium">
          <td colspan={3} class="px-6 py-3 text-end">Net</td>
          <td class="px-6 py-3 text-end tabular-nums">
            {tableRows.reduce((total, row) => total + row.amount, 0)}
          </td>
        </tr>
      }
    />
  )
}

/** One row's `amount` is `null`, so the demo also shows that a blank cell still sorts. */
const dataTableRows: DataTableInvoice[] = [
  { id: "inv-1", date: "2026-02-01", merchant: "Coffee & Co", amount: -450 },
  { id: "inv-2", date: "2026-02-02", merchant: "Salary transfer", amount: 450000 },
  { id: "inv-3", date: "2026-02-03", merchant: "Amazon purchase", amount: -12999 },
  { id: "inv-4", date: "2026-02-04", merchant: "Uncategorised transfer", amount: null },
  { id: "inv-5", date: "2026-02-05", merchant: "Rent", amount: -120000 },
]

interface DataTableInvoice {
  id: string
  date: string
  merchant: string
  amount: number | null
}

type DataTableSortKey = "date" | "merchant" | "amount"

/**
 * A sortable, paged `DataTable`: `sort` and `page` are the card's own signals, standing in for the
 * URL parameter or the store field an application would keep them in.
 *
 * The sort is not written to the address bar here: a catalogue card writing to `location` would
 * write to whatever host embeds the catalogue. `pages/src/data-table-sort.tsx` binds `?sort=`
 * through `useUrlFilters`, and `pages/checks/ui.ts` drives both. That check reads the readout's
 * text as `sort: <rules>`.
 *
 * The Flag column's checkbox is deliberately uncontrolled: its tick is the row's own DOM state,
 * written to no signal, so it stays with its invoice through a sort only because `DataTable` keys
 * each row by `rowKey`. `pages/checks/ui.ts` ticks one, sorts, and reads where the tick went.
 */
function DataTableDemo() {
  const shortcuts = useSignal<"plain" | "windowed">()
  const sort = useSignal<SortRule<DataTableSortKey>[]>([])
  const page = useSignal(1)

  return (
    <Stack gap="lg">
      <Stack gap="sm" data-e2e="data-table-client">
        <DemoNote e2e="data-table-sort">sort: {serializeSort(sort.value)}</DemoNote>
        <DataTable
          caption="Invoices"
          columns={[
            { key: "date", header: "Date", sortable: true },
            { key: "merchant", header: "Merchant", sortable: true },
            {
              key: "amount",
              header: "Amount",
              sortable: true,
              align: "right",
              render: (row) => row.amount === null ? "—" : String(row.amount),
            },
            {
              id: "flag",
              header: "Flag",
              align: "center",
              render: (row) => <Checkbox aria-label={`Flag ${row.merchant}`} />,
            },
          ]}
          rows={dataTableRows}
          rowKey={(row) => row.id}
          sort={sort.value}
          onSortChange={(next) => sort.value = next}
          paging={{
            page: page.value,
            pageSize: 3,
            onChange: (next) => page.value = next,
            label: "Invoice pages",
          }}
        />
      </Stack>
      <DataTableServerDemo />
      <DataTableCursorDemo shortcuts={shortcuts} />
      <WindowedInvoices shortcuts={shortcuts} />
      <DataTableEmptyDemo />
    </Stack>
  )
}

interface InvoiceShortcuts {
  shortcuts: Signal<"plain" | "windowed" | undefined>
}

/** Keep the initial invoice in cell state so the Tab check can detect a recycled link. */
function InvoiceLink({ id, opened }: { id: number; opened: Signal<number | undefined> }) {
  const mountedId = useSignal(id)
  return (
    <a
      class="underline"
      href="#demo-DataTable"
      data-mounted-id={mountedId.value}
      onClick={(event) => {
        event.preventDefault()
        opened.value = id
      }}
    >
      #{id}
    </a>
  )
}

/** Compare appending in place with moving focus to the first new invoice. */
function WindowedInvoices({ shortcuts }: InvoiceShortcuts) {
  // Keep the same rows visible before and after the browser measures the panel.
  const count = useSignal(3)
  const prepended = useSignal(0)
  const showAll = useSignal(false)
  const showStatus = useSignal(false)
  // Invoice 14 has a text key that stays distinct from invoice 1 in `data-row-key`.
  const invoiceKey = (id: number) => id === 14 ? "01" : id
  const focusKey = useSignal<number | string>()
  const enabled = shortcuts.value === "windowed"
  const filter = useSignal("")
  const input = useRef<HTMLInputElement>(null)
  const history = useRef<HTMLDivElement>(null)
  useEffect(() => {
    filter.value = input.current!.value
  }, [])
  const rows = [
    ...Array.from({ length: prepended.value }, (_, i) => ({ id: i - prepended.value + 1 })),
    ...Array.from({ length: count.value }, (_, i) => ({ id: i + 1 })),
  ].filter((row) => String(row.id).includes(filter.value))
  const opened = useSignal<number>()
  const sort = useSignal<SortRule<"id">[]>([])
  return (
    <Stack gap="sm" data-e2e="windowed-invoices">
      <Checkbox
        checked={enabled}
        onChange={(event) => shortcuts.value = event.currentTarget.checked ? "windowed" : undefined}
      >
        Use j, k and Enter for this table
      </Checkbox>
      <Cluster>
        <Button variant="outline" onClick={() => count.value += 10}>Add 10</Button>
        <Button variant="outline" onClick={() => prepended.value += 1}>Add at top</Button>
        <Button
          onClick={() => {
            focusKey.value = invoiceKey(count.value + 1)
            count.value += 10
          }}
        >
          Add 10 and focus
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            focusKey.value = undefined
            prepended.value = 0
            count.value = count.value === 3 ? 1000 : 3
          }}
        >
          {count.value === 3 ? "Load 1,000 invoices" : "Keep first 3"}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            prepended.value = 0
            count.value = 300
          }}
        >
          Load 300 varied invoices
        </Button>
        <Button variant="ghost" onClick={() => showStatus.value = !showStatus.value}>
          {showStatus.value ? "Hide status and price" : "Show status and price"}
        </Button>
      </Cluster>
      {count.value === 300 && (
        <Checkbox
          checked={showAll.value}
          onChange={(event) => showAll.value = event.currentTarget.checked}
        >
          Render all 300 rows
        </Checkbox>
      )}
      <Input
        ref={input}
        aria-label="Filter by invoice number"
        placeholder="Filter by invoice number"
        onInput={(event) => {
          if (event.currentTarget.value === filter.value) return
          history.current!.scrollTop = 0
          filter.value = event.currentTarget.value
        }}
      />
      <DemoNote e2e="invoice-count">
        {rows.length} invoices · Opened: {opened.value ?? "none"}
      </DemoNote>
      <div
        ref={history}
        class="h-72 overflow-y-auto"
        role="region"
        aria-label="Invoice history"
        tabIndex={0}
      >
        <DataTable
          caption="Windowed invoices"
          captionHidden
          rows={rows}
          rowKey={(row) => invoiceKey(row.id)}
          columns={[
            {
              key: "id",
              header: "Invoice",
              sortable: true,
              render: (row) => <InvoiceLink id={row.id} opened={opened} />,
            },
            {
              id: "details",
              header: "Details",
              render: (row) =>
                showStatus.value
                  ? "Delivery and installation at the customer's preferred address, including " +
                    "unpacking, placement, testing, and removal of all packaging materials after " +
                    "confirming access with the site manager"
                  : count.value === 300
                  ? [
                    "Delivery",
                    "Delivery and setup",
                    "Delivery and installation at the customer's preferred address",
                  ][((Math.floor((row.id - 1) / 9) % 3) + 3) % 3]
                  : row.id % 2
                  ? (
                    <>
                      Delivery<br />and setup
                    </>
                  )
                  : "Delivery",
            },
            ...(showStatus.value
              ? [
                {
                  id: "status",
                  header: "Status",
                  render: (row: { id: number }) =>
                    row.id % 3 === 1
                      ? "Failed"
                      : row.id % 3 === 2
                      ? <Badge text="Failed" tone="danger" />
                      : <Badge text="In progress" tone="warning" />,
                },
                {
                  id: "price",
                  header: "Price",
                  render: (row: { id: number }) =>
                    row.id % 2 === 1 ? "$1.50" : <span class="whitespace-nowrap">$1.50</span>,
                },
              ]
              : []),
          ]}
          sort={sort.value}
          onSortChange={(next) => sort.value = next}
          cursor={{ enabled, onOpen: (row) => opened.value = row.id }}
          windowing={count.value === 300 && showAll.value
            ? undefined
            : { rowHeight: 64, focusKey: focusKey.value }}
        />
      </div>
    </Stack>
  )
}

/**
 * An empty `DataTable` whose columns would overflow a 390 px screen: the empty state replaces the
 * scrolling table so its message wraps inside the viewport instead of clipping at the right edge.
 */
function DataTableEmptyDemo() {
  return (
    <Stack gap="sm" data-e2e="data-table-empty">
      <DataTable
        caption="Filtered invoices"
        columns={[
          { key: "date", header: "Invoice date", sortable: true },
          { key: "merchant", header: "Merchant name", sortable: true },
          { key: "amount", header: "Amount due", sortable: true, align: "right" },
          { id: "status", header: "Payment status", render: () => null },
          { id: "actions", header: "Row actions", render: () => null },
        ]}
        rows={[]}
        rowKey={(row: DataTableInvoice) => row.id}
        sort={[]}
        onSortChange={() => {}}
        empty={
          <EmptyState
            headingLevel={4}
            title="No matching invoices"
            description="Try a different search or clear your filters."
          />
        }
      />
    </Stack>
  )
}

/**
 * `DataTable` with `cursor`: with the checkbox on, `j` and `k` highlight a row and Enter writes its
 * merchant to the readout. The keys start off, because the `Elapsed` card's job list listens to the
 * same keys. `pages/e2e/ui/row-cursor.spec.ts` drives it.
 */
function DataTableCursorDemo({ shortcuts }: InvoiceShortcuts) {
  const enabled = shortcuts.value === "plain"
  const opened = useSignal("none")
  return (
    <Stack gap="sm" data-e2e="data-table-cursor">
      <Checkbox
        data-e2e="data-table-cursor-keys"
        checked={enabled}
        onChange={(event) => shortcuts.value = event.currentTarget.checked ? "plain" : undefined}
      >
        Keys j, k and Enter
      </Checkbox>
      <DataTable
        caption="Invoices to open"
        columns={[
          { key: "date", header: "Date" },
          { key: "merchant", header: "Merchant" },
          {
            key: "amount",
            header: "Amount",
            align: "right",
            render: (row) => row.amount === null ? "—" : String(row.amount),
          },
        ]}
        rows={dataTableRows}
        rowKey={(row) => row.id}
        sort={[]}
        onSortChange={() => {}}
        cursor={{ onOpen: (row) => opened.value = row.merchant, enabled }}
      />
      <DemoNote e2e="data-table-opened">Opened: {opened.value}</DemoNote>
    </Stack>
  )
}

/**
 * Eight invoices standing in for a server's table, which the server demo only ever sees a page of.
 * `inv-8`'s merchant starts lower-case on purpose — see {@link fetchInvoicePage}.
 */
const serverInvoices: DataTableInvoice[] = [
  ...dataTableRows,
  { id: "inv-6", date: "2026-02-06", merchant: "Bakery", amount: -800 },
  { id: "inv-7", date: "2026-02-07", merchant: "Insurance", amount: -9900 },
  { id: "inv-8", date: "2026-02-08", merchant: "eBay refund", amount: 2500 },
]

/**
 * Stands in for a server's endpoint: sorts and pages the whole set, and answers with one page and
 * the whole set's size — all a server-mode `DataTable` is ever handed.
 *
 * It orders text by code unit, the way a database column with a binary collation does, so
 * "eBay refund" sorts after every capitalised name, where `sortRows`' locale-aware collation would
 * put it among the Es. That difference is the point of the demo: in server mode `DataTable` shows
 * the server's order as given, and re-sorting a page on the client would contradict the pages
 * either side of it. Empty cells go last either way, as they do in `sortRows`.
 */
function fetchInvoicePage(
  sort: readonly SortRule<DataTableSortKey>[],
  page: number,
  pageSize: number,
): { rows: DataTableInvoice[]; total: number } {
  const sorted = [...serverInvoices].sort((a, b) => {
    for (const { key, direction } of sort) {
      const left = a[key]
      const right = b[key]
      if (left === right) continue
      if (left === null) return 1
      if (right === null) return -1
      const order = left < right ? -1 : 1
      return direction === "asc" ? order : -order
    }
    return 0
  })
  return { rows: sorted.slice((page - 1) * pageSize, page * pageSize), total: sorted.length }
}

/**
 * `DataTable` in server mode: the card keeps `sort` and `page`, asks `fetchInvoicePage` for that
 * page, and hands `DataTable` only the rows that came back, with the total. A new sort goes back to
 * page 1, the way a server-backed list usually does. The readout is what `pages/checks/ui.ts` reads.
 * The note under the table says why "eBay refund" sorts last: the server's collation, not
 * `DataTable`'s, decides the order in this mode.
 */
function DataTableServerDemo() {
  const sort = useSignal<SortRule<DataTableSortKey>[]>([])
  const page = useSignal(1)
  const pageSize = 3
  const result = fetchInvoicePage(sort.value, page.value, pageSize)

  return (
    <Stack gap="sm" data-e2e="data-table-server">
      <DemoNote e2e="data-table-server-readout">
        server: sort {serializeSort(sort.value)}, page {page.value}, {result.rows.length} of{" "}
        {result.total} rows fetched
      </DemoNote>
      <DataTable
        mode="server"
        caption="Invoices, sorted and paged by the server"
        columns={[
          { key: "date", header: "Date", sortable: true },
          { key: "merchant", header: "Merchant", sortable: true },
          {
            key: "amount",
            header: "Amount",
            sortable: true,
            align: "right",
            render: (row) => row.amount === null ? "—" : String(row.amount),
          },
        ]}
        rows={result.rows}
        rowKey={(row) => row.id}
        sort={sort.value}
        onSortChange={(next) => {
          sort.value = next
          page.value = 1
        }}
        paging={{
          page: page.value,
          pageSize,
          total: result.total,
          onChange: (next) => page.value = next,
          label: "Server invoice pages",
        }}
      />
      <DemoNote>
        This "server" orders text by code unit, so "eBay refund" sorts after every capitalised name.
        Server mode shows its order as given; client mode would re-sort it.
      </DemoNote>
    </Stack>
  )
}

/** The tab ids of the horizontal demo, so the panel content and the ids cannot drift apart. */
const overviewTabs: readonly TabItem[] = [
  {
    id: "guide-tab-overview",
    label: "Overview",
    content: "Totals for the current period.",
    hotkey: "1",
  },
  {
    id: "guide-tab-detail",
    label: "Detail",
    content: "Every row behind the totals.",
    hotkey: "2",
  },
  {
    id: "guide-tab-archived",
    label: "Archived",
    content: "Rows hidden from the list.",
    disabled: true,
    hotkey: "3",
  },
  {
    id: "guide-tab-activity",
    label: "Activity",
    content: "Who changed what, and when.",
    hotkey: "4",
  },
]

/** More tabs than a narrow box holds, for the demo of `scroll`. */
const accountTabs: readonly TabItem[] = [
  "Profile",
  "Members",
  "Billing",
  "Invoices",
  "Security",
  "Webhooks",
].map((label) => ({
  id: `guide-scroll-tab-${label.toLowerCase()}`,
  label,
  hotkey: label === "Profile" ? "5" : undefined,
  content: `${label} settings.`,
}))

/** Controlled tabs, `active` in and `onChange` out, then a narrow row that scrolls. */
function TabsDemo() {
  const topLevel = useSignal<string>(overviewTabs[0].id)
  const account = useSignal<string>(accountTabs[0].id)

  return (
    <Stack gap="sm">
      <DemoNote>
        Hover over a tab or use the arrow keys to see its shortcut. Home and End jump to the ends.
        Press 1 to 4 to select a tab. Archived is disabled, so 3 does nothing.
      </DemoNote>
      <Tabs
        tabs={overviewTabs}
        active={topLevel.value}
        onChange={(id) => topLevel.value = id}
        label="Report views"
        tabDataE2E="guide-tab"
      />
      <DemoNote>
        Scroll sideways to see more tabs. Press 5 to return to Profile.
      </DemoNote>
      <Tabs
        tabs={accountTabs}
        active={account.value}
        onChange={(id) => account.value = id}
        label="Account sections"
        scroll
        class="max-w-xs"
      />
    </Stack>
  )
}

/**
 * The page numbers a `Pagination` renders for one page, as its own text.
 *
 * `pageRange` is the component's collapsing rule, exported from it, so this is the arithmetic the
 * card prints rather than a second implementation of it: `…` for a collapsed run, and nothing at all
 * for a `pageCount` of `0`. Pure, so the claim is asserted in `sections/demo-decisions.test.ts`
 * instead of being trusted.
 *
 * @param page Current page, `1`-based.
 * @param pageCount Total pages.
 * @returns The rendered items, joined, e.g. `1 … 10 11 12 13 14 … 24`.
 */
export function paginationNote(page: number, pageCount: number): string {
  const items = pageRange(page, pageCount)

  return items.length === 0
    ? "nothing rendered"
    : items.map((item) => "page" in item ? String(item.page) : "…").join(" ")
}

/**
 * Three page counts: one short enough to list whole, one long enough to collapse, and none.
 *
 * The first pager's readout is what `pages/checks/ui.ts` reads: it matches `onChange: <n>` there, so
 * a disabled control, which asks for nothing, is told apart from one that asked for its own page.
 */
function PaginationDemo() {
  const short = useSignal(1)
  const asked = useSignal(0)
  const long = useSignal(12)
  const empty = useSignal(1)

  return (
    <Stack gap="lg">
      <Stack gap="sm">
        <DemoNote>5 pages, on page {short.value}</DemoNote>
        <Pagination
          page={short.value}
          pageCount={5}
          onChange={(page) => {
            asked.value = page
            short.value = page
          }}
          label="Five pages"
        />
        <DemoNote e2e="pagination-requested">
          Last page asked for through onChange: {asked.value === 0 ? "none yet" : asked.value}
        </DemoNote>
      </Stack>

      <Stack gap="sm">
        <DemoNote>24 pages, on page {long.value}: {paginationNote(long.value, 24)}</DemoNote>
        <Pagination
          page={long.value}
          pageCount={24}
          onChange={(page) => long.value = page}
          label="Twenty-four pages"
        />
      </Stack>

      <Stack gap="sm">
        <DemoNote>0 pages: {paginationNote(empty.value, 0)}</DemoNote>
        <Pagination page={empty.value} pageCount={0} onChange={(page) => empty.value = page} />
      </Stack>
    </Stack>
  )
}

/** One demo, such as an avatar or a palette's trigger, and the caption under it, centred. */
function Labelled(
  { caption, e2e, children }: { caption: string; e2e?: string; children: ComponentChildren },
) {
  return (
    <Stack gap="sm" class="items-center text-center" data-e2e={e2e}>
      {children}
      <DemoNote>{caption}</DemoNote>
    </Stack>
  )
}

/** An image that fails to decode at once, before the bundle runs, so the initials show instead. */
const brokenAvatar = "data:image/png;base64,AAAA"

/**
 * Every size, then the faces an avatar can take: the image, the initials (also for an image that
 * fails to load), and the icon when the name gives no usable initial. Which face a pair of props
 * selects is `avatarFace`, a pure function the component calls; what the card adds is the picture.
 */
function AvatarDemo() {
  return (
    <Stack gap="lg">
      <Cluster align="end" gap="lg">
        {entries(avatarSizes).map(([size, label]) => (
          <Labelled key={size} caption={label}>
            <Avatar name="Ada Lovelace" size={size} />
          </Labelled>
        ))}
      </Cluster>
      <Cluster align="start" gap="lg">
        <Labelled caption="image">
          <Avatar name="Ada Lovelace" src={inlineAvatar} size="lg" />
        </Labelled>
        <Labelled caption="initials">
          <Avatar name="Grace Hopper" size="lg" />
        </Labelled>
        <Labelled caption="broken image: initials" e2e="avatar-broken">
          <Avatar name="Alan Turing" src={brokenAvatar} size="lg" />
        </Labelled>
        <Labelled caption="CJK initials">
          <Avatar name="王小明" size="lg" />
        </Labelled>
        <Labelled caption="no initial: icon">
          <Avatar name="😀" size="lg" />
        </Labelled>
        <Labelled caption={`alt="": decorative`}>
          <Avatar src={inlineAvatar} alt="" size="lg" />
        </Labelled>
      </Cluster>
    </Stack>
  )
}

/** Seven members, so `max` has something to count behind the chip. */
const teamMembers = [
  { name: "Ada Lovelace" },
  { name: "Grace Hopper" },
  { name: "Alan Turing" },
  { name: "Edsger Dijkstra" },
  { name: "Barbara Liskov" },
  { name: "Tony Hoare" },
  { name: "Margaret Hamilton" },
]

/**
 * The stack with nothing to overflow, and with the rest counted: with seven members and `max={4}`
 * the chip reads `+3`, and the group's accessible name carries the total.
 */
function AvatarGroupDemo() {
  return (
    <Stack>
      <Stack gap="xs">
        <AvatarGroup items={teamMembers.slice(0, 3)} label="Reviewers" />
        <DemoNote>3 members: nothing overflows, so no count</DemoNote>
      </Stack>
      <Stack gap="xs">
        <AvatarGroup items={teamMembers} label="Project members" max={4} />
        <DemoNote>7 members, max 4: the chip counts the other 3</DemoNote>
      </Stack>
      <Stack gap="xs">
        <AvatarGroup items={teamMembers} size="sm" />
        <DemoNote>size "sm"</DemoNote>
      </Stack>
    </Stack>
  )
}

/** The install command in a narrow column, the same command on one line, and a copy port. */
function CopyBlockDemo() {
  const copied = useSignal<string | null>(null)
  const install = "deno add jsr:@spy4x/preact-ui jsr:@spy4x/preact-icons jsr:@spy4x/preact-theme"

  return (
    <Stack>
      <Stack gap="sm" class="max-w-xs">
        <DemoNote>Wraps inside its box by default.</DemoNote>
        <CopyBlock text={install} copyLabel="Copy command" copiedLabel="Command copied" />
      </Stack>
      <Stack gap="sm" class="max-w-xs">
        <DemoNote>
          With singleLine, text wider than its box scrolls sideways inside it: Tab to the text, then
          press the arrow keys.
        </DemoNote>
        <CopyBlock
          text={install}
          singleLine
          textLabel="Install command"
          copyLabel="Copy the one-line command"
        />
      </Stack>
      <Stack gap="sm" data-e2e="copy-block-fits">
        <DemoNote>
          With singleLine and text that fits, there is nothing to scroll, so the text is no Tab
          stop.
        </DemoNote>
        <CopyBlock text="0192f7c1-4d5e" singleLine copyLabel="Copy the short id" />
      </Stack>
      <Stack gap="sm">
        <CopyBlock
          text="0192f7c1-4d5e-7a8b-9c0d-1e2f3a4b5c6d"
          copyLabel="Copy id"
          copy={(text) => {
            copied.value = text
          }}
        />
        <DemoNote>copy port received: {copied.value ?? "nothing yet"}</DemoNote>
      </Stack>
    </Stack>
  )
}

/**
 * Every placement with its hint pinned open, then an interactive trigger, then one hint left to
 * reveal itself.
 *
 * The pinned hints use `contentClass="opacity-100 visible"`, since a reveal needs a hover the
 * catalogue cannot perform for a reader. Each placement cell keeps room above and below its trigger
 * for a top or bottom hint, and `pages/checks/ui-guide.ts` asserts that no hint covers a trigger.
 *
 * The last row, `data-e2e="tooltip-live"`, is the one `pages/checks/ui.ts` hovers, keeps the pointer
 * on and presses Escape over: a hint pinned open could not tell a working reveal from a broken one.
 */
function TooltipDemo() {
  return (
    <Stack gap="xl">
      <div class="grid grid-cols-1 gap-x-6 sm:grid-cols-4">
        {entries(tooltipPlacements).map(([placement, label]) => (
          <Stack
            key={placement}
            gap="2xl"
            class="items-center pt-12 text-center"
            data-e2e="tooltip-placement"
          >
            <Tooltip
              content="Hint"
              ariaLabel={label}
              placement={placement}
              class="bg-hover px-2 py-1"
              contentClass="visible opacity-100"
            >
              <span class="text-sm">{placement}</span>
            </Tooltip>
            <DemoNote>{label}</DemoNote>
          </Stack>
        ))}
      </div>
      <Grid>
        <Stack gap="sm" class="items-center pt-12 text-center">
          <Tooltip
            content="Keeps its own tab stop"
            ariaLabel="Archive the invoice"
            focusable={false}
            contentClass="visible max-w-48 opacity-100"
          >
            <Button variant="outline" size="sm" data-e2e="tooltip-group-control">
              <IconTrashBin class="size-4" />
              Archive
            </Button>
          </Tooltip>
          <DemoNote>focusable=false, around a button</DemoNote>
        </Stack>
        <Stack gap="sm" class="items-center text-center" data-e2e="tooltip-live">
          <Tooltip
            content="Escape hides this hint, and the pointer may rest on it while it is read"
            ariaLabel="Delivery estimate"
            placement="bottom"
            class="bg-hover px-2 py-1"
            contentClass="max-w-48"
          >
            <span class="text-sm">Hover me, or tab to me</span>
          </Tooltip>
        </Stack>
      </Grid>
    </Stack>
  )
}

/** The grey caption class of a note inside a wrapping row, where `DemoNote`'s `<p>` has no width. */
const demoNote = "text-xs text-muted"

/**
 * The lightbox as it exists before anything is opened, with two images to open it from.
 *
 * The element it renders is a real `<dialog>`, and it is really closed — no `open` attribute, no
 * `showModal()`. Both images are inside the container the component watches, and the second is
 * wrapped in a link on purpose: the component cancels the event it opens on, so the lightbox opens
 * and the link is not followed. Without JavaScript that link is simply a link, which is the whole
 * progressive-enhancement claim in one element. The third is a crop of a screen that names the
 * whole screen in `data-lightbox-src` and `data-lightbox-alt`, so pressing it opens the full file.
 * The last is a card link that holds a thumbnail and a title: a link with more than the image in it
 * stays in the Tab order, so the card and its thumbnail are two stops.
 *
 * A second, separate `[data-lightbox-bare]` container and its own `<ZoomableImages fallbackAlt="">`
 * show the opposite case: one image with an empty `alt`, which says it is decoration and is read
 * the same as no `alt` at all, wrapped in a link that carries the name, and `fallbackAlt` turned
 * off so nothing substitutes a name for the image. That image is never marked a zoom
 * control — no Tab stop, no role, no name a reader could act on — and a click on it is left for the
 * browser's own default action, so the link it sits in still works. The other two images above keep
 * the card's default `fallbackAlt`, unaffected by the second instance: each already carries a real
 * `alt`, which `fallbackAlt` never overrides.
 *
 * A second `[data-lightbox]` container below the first gets zoom from the same instance. The demo
 * counts every focus move into an image and passes `onOpen` as an inline arrow, so focusing an
 * image re-renders this demo with a new `onOpen`: `pages/e2e/ui.spec.ts` proves the image keeps its
 * focus through that.
 */
function ZoomableImagesDemo() {
  const focusMoves = useSignal(0)
  const opened = useSignal(0)
  return (
    <Stack onFocusIn={() => focusMoves.value++}>
      <div data-lightbox class="flex flex-wrap items-start gap-2">
        <p class={`w-full ${demoNote}`}>
          Click an image, or Tab to it and press Enter. The second sits in a link, which opening the
          lightbox does not follow. The third is a crop that opens the whole screen. The last is a
          card link with a title, so Tab reaches the link and then its image.
        </p>
        <img
          data-e2e="lightbox-image"
          src={placeholder("c4b5fd", 120, 80)}
          alt="A placeholder image"
          class="rounded border border-subtle"
        />
        <a href="https://example.com/" data-e2e="lightbox-link" class="inline-block">
          <img
            data-e2e="lightbox-linked-image"
            src={placeholder("a5b4fc", 120, 80)}
            alt="A placeholder image inside a link"
            class="rounded border border-subtle"
          />
        </a>
        <img
          data-e2e="lightbox-crop"
          src={placeholderScreen(true)}
          data-lightbox-src={placeholderScreen(false)}
          data-lightbox-alt="A placeholder screen, in full"
          alt="The top-left corner of a placeholder screen"
          width={120}
          height={75}
          class="rounded border border-subtle"
        />
        <a
          href="https://example.com/"
          data-e2e="lightbox-card-link"
          class="flex max-w-full items-center gap-2 rounded border border-subtle p-2 text-sm"
        >
          <img
            data-e2e="lightbox-card-image"
            src={placeholder("fcd34d", 60, 40)}
            alt="A placeholder post thumbnail"
            class="rounded"
          />
          <span class="font-medium">A post with a thumbnail</span>
        </a>
      </div>
      <div data-lightbox data-e2e="lightbox-second" class="flex flex-wrap items-start gap-2">
        <p class={`w-full ${demoNote}`}>
          A second container with the same attribute zooms too. Focus moves here:{" "}
          <span data-e2e="lightbox-focus-moves">{focusMoves.value}</span>, images opened:{" "}
          <span data-e2e="lightbox-opened">{opened.value}</span>.
        </p>
        <img
          data-e2e="lightbox-second-image"
          src={placeholder("f9a8d4", 120, 80)}
          alt="A placeholder image in the second container"
          class="rounded border border-subtle"
        />
      </div>
      <ZoomableImages onOpen={() => opened.value++} />
      <div data-e2e="lightbox-bare" data-lightbox-bare class="flex flex-wrap items-start gap-2">
        <p class={`w-full ${demoNote}`}>
          With{" "}
          <code>fallbackAlt=""</code>, an image with no description stays a plain image, and its
          link still works.
        </p>
        <a
          href="#lightbox-bare-target"
          aria-label="The link's target"
          data-e2e="lightbox-bare-link"
          class="inline-block"
        >
          <img
            data-e2e="lightbox-bare-image"
            src={placeholder("9ca3af", 120, 80)}
            alt=""
          />
        </a>
        <span id="lightbox-bare-target" class={demoNote}>
          (the link's target)
        </span>
      </div>
      <ZoomableImages containerSelector="[data-lightbox-bare]" fallbackAlt="" />
    </Stack>
  )
}

/** Combinations `Kbd` draws, each on both platforms; the last is a sequence of two presses. */
const kbdCombos = ["mod+k", "mod+shift+p", "alt+up", "ctrl+left", "shift+right", "?", "esc", "g t"]

/** One file name in an English sentence and in an Arabic one, right to left. */
function IsolatedDemo() {
  return (
    <Stack>
      <p lang="en" dir="ltr">
        <Isolated message={(name) => `Delete ${name}?`} value="report-v2.pdf" />
      </p>
      <p lang="ar" dir="rtl">
        <Isolated message={(name) => `هل تريد حذف ${name}؟`} value="report-v2.pdf" />
      </p>
    </Stack>
  )
}

/**
 * Each combination twice, with `apple={false}` and `apple`, so the card shows both faces whatever
 * the reader's platform; the last row leaves `apple` out and shows the reader's own.
 */
function KbdDemo() {
  return (
    <Stack>
      <div class="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
        <span class={`col-span-2 ${demoNote}`}>keys</span>
        <span class={demoNote}>{"apple={false}"}</span>
        <span class={demoNote}>apple</span>
        {kbdCombos.map((keys) => (
          <Fragment key={keys}>
            <code class="col-span-2 pt-2 text-xs">{keys}</code>
            <span>
              <Kbd keys={keys} apple={false} />
            </span>
            <span>
              <Kbd keys={keys} apple />
            </span>
          </Fragment>
        ))}
      </div>
      <Cluster>
        <DemoNote>On this device:</DemoNote>
        <Kbd keys="mod+k" />
        <DemoNote>Written by hand:</DemoNote>
        <Kbd>Tab</Kbd>
      </Cluster>
    </Stack>
  )
}

/**
 * `useHotkeys` and `ShortcutsDialog` together. `?` anywhere on this page opens the dialog, and the
 * same key typed in the field below stays in the field. `mod+I` and a plain `I` each count their own
 * presses, which is what `pages/checks/ui.ts` reads to prove the modifier is told apart. Enter and
 * Escape pressed outside a field or a dialog are counted too, with `preventDefault: false` so every
 * button on the page still answers Enter; the check reads them to prove that a key press an input
 * method has taken runs nothing. The checkbox is bound to the hook's `enabled` option, so turning it
 * off stops every shortcut here.
 */
function ShortcutsDialogDemo() {
  const open = useSignal(false)
  const plain = useSignal(0)
  const combo = useSignal(0)
  const enter = useSignal(0)
  const escape = useSignal(0)
  const enabled = useSignal(true)
  const fieldId = `shortcuts-field-${useId()}`
  const bindings: HotkeyBinding[] = [
    {
      keys: "?",
      description: "Show keyboard shortcuts",
      handler: () => open.value = true,
    },
    {
      keys: "mod+i",
      description: "Count a press with the modifier",
      group: "This demo",
      handler: () => combo.value++,
    },
    {
      keys: "i",
      description: "Count a plain press",
      group: "This demo",
      handler: () => plain.value++,
    },
    {
      keys: "enter",
      description: "Count an Enter press",
      group: "This demo",
      preventDefault: false,
      handler: () => enter.value++,
    },
    {
      keys: "esc",
      description: "Count an Escape press",
      group: "This demo",
      preventDefault: false,
      handler: () => escape.value++,
    },
  ]
  useHotkeys(bindings, { enabled: enabled.value })
  // `useHotkeys` takes one press, so this sequence is listed but bound to nothing here.
  const listed: Shortcut[] = [
    ...bindings,
    { keys: "g t", description: "A two-key sequence, listed only", group: "This demo" },
    {
      description: "Export the counts",
      detail: "A command without keys. Also found by: download, save",
      group: "This demo",
    },
  ]
  return (
    <Stack>
      <Cluster align="end">
        <Button variant="outline" data-e2e="shortcuts-open" onClick={() => open.value = true}>
          Show shortcuts
        </Button>
        <Field id={fieldId} label="A text field">
          <Input id={fieldId} data-e2e="shortcuts-field" placeholder="Type ? here" />
        </Field>
        <Checkbox
          data-e2e="shortcuts-enabled"
          checked={enabled.value}
          onChange={(event) => enabled.value = event.currentTarget.checked}
        >
          Shortcuts on
        </Checkbox>
      </Cluster>
      <DemoNote e2e="shortcuts-counts">
        Press <Kbd keys="?" /> to open the list. Plain I pressed{" "}
        <span data-e2e="shortcuts-plain">{plain.value}</span> times, <Kbd keys="mod+i" /> pressed
        {" "}
        <span data-e2e="shortcuts-combo">{combo.value}</span> times. Enter pressed{" "}
        <span data-e2e="shortcuts-enter">{enter.value}</span> times, Escape pressed{" "}
        <span data-e2e="shortcuts-escape">{escape.value}</span> times.
      </DemoNote>
      <ShortcutsDialog
        open={open.value}
        onClose={() => open.value = false}
        shortcuts={listed}
        footer={
          <p class="text-sm text-muted" data-e2e="shortcuts-footer">
            Shortcuts don't work while you type in a field.
          </p>
        }
      />
    </Stack>
  )
}

/** A person's recent activity, newest first, one entry per tone the demo needs. */
const TIMELINE_ITEMS: TimelineItem[] = [
  {
    id: 4,
    title: "Blocked by an operator",
    at: "2026-03-04T10:15:00Z",
    when: "Mar 4, 10:15",
    tone: "danger",
    description: "Sam Rivera, from 203.0.113.7",
  },
  {
    id: 3,
    title: "Sessions ended",
    at: "2026-03-03T18:40:00Z",
    when: "Mar 3, 18:40",
    tone: "warning",
  },
  {
    id: 2,
    title: "Email confirmed",
    at: "2026-03-03T08:05:00Z",
    when: "Mar 3, 08:05",
    tone: "success",
  },
  { id: 1, title: "Signed up", at: "2026-03-03T08:00:00Z", when: "Mar 3, 08:00" },
]

export const displayDemos = {
  PageTitle: {
    summary:
      "Deprecated, and removed in the next major: a page heading in the library's `h1` style, which `PageHeader` replaces.",
    wide: false,
    props: [
      { name: "children", type: "ComponentChildren", description: "The heading's content." },
      {
        name: "headingLevel",
        type: "1 | 2 | 3 | 4 | 5 | 6",
        default: "1",
        description:
          "The heading's level. Leave it out for the page's one `h1`; the card uses 4 and 5, under its own `h3`.",
      },
      { name: "class", type: "string", description: "Utilities merged after the defaults." },
    ],
    snippet: `<Stack>
  <PageTitle headingLevel={4}>Transactions</PageTitle>
  <PageTitle headingLevel={5} class="text-xl sm:text-xl">Nested detail</PageTitle>
</Stack>`,
    render: () => (
      <Stack>
        <PageTitle headingLevel={4}>Transactions</PageTitle>
        <PageTitle headingLevel={5} class="text-xl sm:text-xl">
          Nested detail, at a smaller size
        </PageTitle>
      </Stack>
    ),
  },
  ...pageHeaderDemos,
  MoneyDisplay: {
    summary:
      "Shows an amount kept in a currency's smallest unit, in the person's region format, with that currency's own decimals.",
    wide: false,
    props: [
      {
        name: "amount",
        type: "number",
        description: "The amount in the currency's smallest unit.",
      },
      {
        name: "currency",
        type: "string",
        description: "The ISO code, such as `EUR`, or a coin's.",
      },
      {
        name: "locale",
        type: "string",
        default: "useFormat().locale",
        description: "The number format; by default the region of `FormatContext`.",
      },
      {
        name: "decimals",
        type: "number",
        description: "A coin's own decimals, such as 8 for BTC.",
      },
      {
        name: "tone",
        type: `"plain" | "negative" | "signed"`,
        default: `"plain"`,
        description:
          "`signed` adds a plus and the success colour to income, the danger colour to spending.",
      },
      {
        name: "colorNegative",
        type: "boolean",
        description: 'Deprecated: use `tone="negative"`, which it stands for.',
      },
    ],
    snippet: `<MoneyDisplay amount={123456} currency="EUR" />
<MoneyDisplay amount={-8420} currency="EUR" tone="signed" />
<MoneyDisplay amount={1} currency="BTC" decimals={8} />
<MoneyDisplay amount={-5420} currency="USD" locale="ar" tone="negative" />`,
    render: () => (
      <Stack>
        <MoneyDisplayDemo />
        <MoneyDisplayArabicDemo />
      </Stack>
    ),
  },
  I18nContext: {
    summary:
      "Hands one translator to every component below it: their words, in the reader's language, and its text direction.",
    wide: false,
    snippet: `import uiEn from "@spy4x/preact-ui/i18n/en"
import uiDe from "@spy4x/preact-ui/i18n/de"

const translator = createTranslator({
  language: "de",
  catalogs: [{ source: uiEn, translation: uiDe }, { source: appEn, translation: appDe }],
})

<I18nContext.Provider value={translator}>
  <div dir={translator.dir}>{app}</div>
</I18nContext.Provider>`,
    render: () => <I18nContextDemo />,
  },
  Rich: {
    summary:
      "A translated sentence with a span the caller draws, such as a link, while the message itself stays plain text.",
    wide: false,
    props: [
      {
        name: "parts",
        type: "readonly MessagePart[]",
        description: "The message as spans, from `useT().parts(key, values)`.",
      },
      {
        name: "tags",
        type: "Readonly<Record<string, (text: string) => ComponentChildren>>",
        default: "{}",
        description: "How each tag renders, given its text; a tag with no renderer shows as text.",
      },
    ],
    snippet: `// "signup.terms": "I agree to the <terms>terms of use</terms>, {name}."
<Rich
  parts={useT().parts("signup.terms", { name })}
  tags={{ terms: (text) => <a href="/terms">{text}</a> }}
/>`,
    render: () => <RichDemo />,
  },
  FormatContext: {
    summary:
      "Hands one person's date format, time zone and clock to every date below it, `When`, `OnDay` and `useFormat()` alike.",
    wide: false,
    snippet: `<FormatContext.Provider value={createFormatters({
  locale: "en-US",
  timeZone: "America/New_York",
  hourCycle: "h12",
})}>
  <OnDay at={at} /> {useFormat().time(at)} <When at={at} />
</FormatContext.Provider>`,
    render: () => <FormatContextDemo />,
  },
  When: {
    summary:
      "A moment as its distance from now, with the exact instant in the person's own format on hover.",
    wide: false,
    props: [
      {
        name: "at",
        type: "Date | number | string | null",
        description: "The moment; a missing or unreadable one shows the missing label.",
      },
      {
        name: "now",
        type: "number",
        default: "the time of the render",
        description: "The present in epoch milliseconds, for text that must not move.",
      },
      {
        name: "labels",
        type: "Partial<WhenLabels>",
        default: "WHEN_LABELS",
        description: "The distance text, the missing date and the hover text.",
      },
    ],
    snippet: `<FormatContext.Provider value={createFormatters(settings)}>
  <When at={note.updatedAt} />
</FormatContext.Provider>`,
    render: () => <WhenDemo />,
  },
  Elapsed: {
    summary:
      "How long something has run, as a ticking clock face while it runs and a fixed one once it ends.",
    wide: false,
    props: [
      {
        name: "start",
        type: "Date | number | string | null",
        description: "When it started; a missing or unreadable one shows the missing label.",
      },
      {
        name: "end",
        type: "Date | number | string | null",
        description: "When it ended. Left out or null, it is still running and ticks each second.",
      },
      {
        name: "now",
        type: "number",
        default: "the clock",
        description:
          "The present in epoch milliseconds, for text that must not move; nothing ticks.",
      },
      {
        name: "labels",
        type: "Partial<ElapsedLabels>",
        default: "ELAPSED_LABELS",
        description: "The duration text and the missing label.",
      },
    ],
    snippet: `<StatusMark status="running" /> <Elapsed start={job.startedAt} />
<StatusMark status="done" /> <Elapsed start={job.startedAt} end={job.endedAt} />

const cursor = useRowCursor({ count: jobs.length, onOpen: (index) => open(jobs[index]) })
<li {...cursor.rowProps(index)}>…</li>`,
    render: () => <ElapsedDemo />,
  },
  OnDay: {
    summary: "A calendar day in the person's own format and zone, with the exact instant on hover.",
    wide: false,
    snippet: `<FormatContext.Provider value={createFormatters({ timeZone: "Asia/Tokyo" })}>
  <OnDay at="2026-10-17T22:30:00.000Z" />
</FormatContext.Provider>`,
    render: () => <OnDayDemo />,
  },
  Progress: {
    summary:
      "A progress bar with an optional caption, which draws a diagonal-striped indeterminate fill while there is no reading.",
    wide: true,
    props: [
      {
        name: "value",
        type: "number | null",
        description:
          "The reading, kept between 0 and `max`. A missing or unmeasurable reading draws a diagonal-striped indeterminate fill (static under reduced motion). Browsers with typed CSS `attr()` show the fill before JavaScript runs even under `style-src 'self'`. Other browsers draw it on mount.",
      },
      { name: "max", type: "number", default: "100", description: "The value of a full bar." },
      {
        name: "tone",
        type: `"primary" | "success" | "warning" | "danger"`,
        default: `"primary"`,
        description: "The bar's colour.",
      },
      {
        name: "label",
        type: "string",
        description: "A caption above the bar; it needs an `id` beside it.",
      },
      {
        name: "ariaLabel",
        type: "string",
        description: "The bar's name when it has no caption; a bar needs one or the other.",
      },
      {
        name: "showValue",
        type: "boolean",
        default: "true",
        description: "Shows the percentage in the header row; pass `false` to hide it.",
      },
    ],
    snippet: `<Progress id="upload" label="Upload" value={42} tone="success" />
<Progress value={null} ariaLabel="Sync" />`,
    render: () => <ProgressDemo />,
  },
  UsageMeter: {
    summary:
      "How much of a limit is used, such as a budget's spending: the figures, a bar, a line that says what is left or how far over it is, and an optional tick for a second point, such as how much of the week has passed.",
    wide: true,
    props: [
      { name: "used", type: "number", description: "The amount used so far." },
      {
        name: "limit",
        type: "number",
        description: "The amount allowed, in the same unit. A negative limit is treated as 0.",
      },
      {
        name: "format",
        type: "(amount: number) => string",
        description: "Turns an amount into text: money, storage or seats.",
      },
      { name: "label", type: "string", description: "What is measured; it names the meter." },
      {
        name: "warnAt",
        type: "number",
        default: "80",
        description: "The percent of the limit from which the meter warns.",
      },
      {
        name: "labels",
        type: "Partial<UsageMeterLabels>",
        description: "Overrides for the words; each state is one whole sentence.",
      },
      {
        name: "locale",
        type: "string",
        description: "Locale of the percentage; defaults to the translator's language.",
      },
      {
        name: "marker",
        type: "{ at: number; label: string }",
        description:
          "A second point on the same scale, drawn as a tick; its label ends what a screen reader hears.",
      },
      {
        name: "tone",
        type: '"status" | "neutral"',
        default: '"status"',
        description: "Neutral keeps the muted colours and shows no warning icon.",
      },
    ],
    snippet: `<UsageMeter
  label="Groceries"
  used={41200}
  limit={50000}
  format={(cents) => formatMoney(cents, "EUR", locale)}
/>
<UsageMeter
  label="Requests this week"
  used={46}
  limit={100}
  format={String}
  marker={{ at: 57, label: "57% of the week has passed" }}
  tone="neutral"
/>`,
    render: () => <UsageMeterDemo />,
  },
  RunSteps: {
    summary:
      "A fixed list of a run's steps, each filling in with its value and a verdict, so the layout never shifts while it runs.",
    wide: true,
    props: [
      {
        name: "steps",
        type: "RunStep[]",
        description:
          "The steps in order, each `{ id, label, state, hint?, value?, verdict?, progress?, detail? }`. `state` is pending, running, done, failed, unavailable or stopped; `value` and `verdict` show once done.",
      },
      {
        name: "labels",
        type: "Partial<Record<RunStepState, string>>",
        description: "The word each state shows in the value's place.",
      },
      {
        name: "aria-labelledby",
        type: "string",
        description: "The id of the heading that names the list.",
      },
    ],
    snippet: `<RunSteps
  aria-labelledby="measurements"
  labels={{ pending: "Not measured" }}
  steps={[
    {
      id: "download",
      label: "Download the data",
      state: "done",
      hint: "Budget: under 10 s",
      value: "2.4 s",
      verdict: { label: "Within budget", tone: "success" },
    },
    {
      id: "save",
      label: "Save to this device",
      state: "running",
      progress: { value: 3200, max: 10000, label: "3,200 of 10,000 records" },
    },
  ]}
/>`,
    render: () => <RunStepsDemo />,
  },
  ...comparisonTableDemos,
  ...marketingBlockDemos,
  ...contentBlockDemos,
  ...pageNavigationDemos,
  ...storefrontDemos,
  Table: {
    summary:
      "The frame of a data table: you write the cells, it draws the dividers, the hover and the scroll.",
    wide: true,
    props: [
      {
        name: "headerSlot",
        type: "ComponentChildren",
        description: "The header row's cells.",
      },
      {
        name: "bodySlots",
        type: "ComponentChildren[]",
        description: "One entry per row, each that row's cells.",
      },
      {
        name: "bodyKeys",
        type: "(string | number)[]",
        description:
          "Each row's own identity, in the same order, so a reordered row keeps its state. Numbers and strings are distinct. Left out, rows are keyed by position.",
      },
      {
        name: "footerSlot",
        type: "ComponentChildren",
        description: "Whole footer rows, such as a total.",
      },
      {
        name: "caption",
        type: "ComponentChildren",
        description:
          "The table's name, and the scroll area's while the table is too wide for it and Tab reaches it.",
      },
      {
        name: "captionClass",
        type: "string",
        description: "Classes for the caption, such as `sr-only` to hide it visually.",
      },
      {
        name: "stacked",
        type: 'boolean | "lg"',
        description:
          'On a phone, one card per row instead of a sideways scroll; name each value with `TableCellLabel`. "lg" keeps the cards up to `lg`. Off by default.',
      },
      {
        name: "rowProps",
        type: "(index: number) => RowCursorRowProps",
        description: "Props for body row `index`, such as the `rowProps` of `useRowCursor`.",
      },
      {
        name: "bodyWindow",
        type:
          "{ count: number, body: (node: HTMLTableSectionElement | null) => void, gap: (index: number) => number }",
        description:
          "DataTable uses the row count, body ref and gaps in pixels to position visible rows. For long lists, set `windowing` on `DataTable`.",
      },
    ],
    snippet: `<Table
  caption="February transactions"
  captionClass="sr-only"
  headerSlot={<th scope="col">Merchant</th>}
  bodySlots={rows.map((row) => <td>{row.merchant}</td>)}
  bodyKeys={rows.map((row) => row.id)}
  footerSlot={<tr>…</tr>}
/>

<Table
  stacked
  headerSlot={<th scope="col">Merchant</th>}
  bodySlots={rows.map((row) => (
    <td><TableCellLabel>Merchant</TableCellLabel> {row.merchant}</td>
  ))}
/>`,
    render: () => (
      <Stack gap="lg">
        <TableDemo />
        <StackedTableDemo />
        <StackedTableDemo below="lg" />
      </Stack>
    ),
  },
  DataTable: {
    summary:
      "A table whose columns sort and whose rows page, while you keep the sort and the page — or a server does the sorting and paging.",
    wide: true,
    props: [
      {
        name: "caption",
        type: "string",
        description: "The table's name, which only you know, so it is required.",
      },
      {
        name: "columns",
        type: "DataTableColumn[]",
        description: "Each column's key, header, alignment and whether it sorts.",
      },
      {
        name: "sort",
        type: "SortRule[]",
        description: "The current sort, with `onSortChange` to change it.",
      },
      {
        name: "paging",
        type: "{ page, pageSize, onChange }",
        description:
          "Set `pageSize` to a positive integer. In server mode, also pass `total`. Omit `paging` to show every row.",
      },
      {
        name: "mode",
        type: '"client" | "server"',
        default: '"client"',
        description:
          'Who sorts and pages. "server" shows `rows` as given — one page, already sorted — and sizes the pager from `paging.total`.',
      },
      {
        name: "rowKey",
        type: "(row) => string | number",
        description:
          "Each row's identity, so its checkbox, focus or state moves with it when the rows sort or page. To find a row by `data-row-key`, use keys that differ as text.",
      },
      {
        name: "cursor",
        type: "{ onOpen, enabled? }",
        description:
          "Turns on `j` and `k` to highlight the next and the previous row, and Enter to open the highlighted one.",
      },
      {
        name: "windowing",
        type: "{ rowHeight, focusKey? }",
        description:
          "Estimate row height in pixels to render only nearby rows. The headers and initial rows set column widths, and longer text wraps as you scroll. Tab and Shift+Tab reuse a window of rows to find the next control even after you scroll away. Change focusKey to focus a row by its key.",
      },
      {
        name: "captionHidden",
        type: "boolean",
        default: "false",
        description: "Hides the caption from sight and keeps it for screen readers.",
      },
      {
        name: "announce",
        type: "boolean",
        default: "true",
        description:
          "Announces row-count, empty-result and page changes in a hidden polite status region. Pass false when a wrapper already announces them.",
      },
      {
        name: "labels",
        type: "Partial<DataTableLabels>",
        description:
          "Overrides for the announced status messages (`noResults`, `rowCount`, `pageRowCount`).",
      },
    ],
    snippet: `<DataTable
  caption="Invoices"
  columns={[
    { key: "date", header: "Date", sortable: true },
    { key: "merchant", header: "Merchant", sortable: true },
    { key: "amount", header: "Amount", sortable: true, align: "right" },
    { id: "flag", header: "Flag", render: (row) => <Checkbox aria-label={\`Flag \${row.merchant}\`} /> },
  ]}
  rows={invoices}
  rowKey={(row) => row.id}
  sort={sort.value}
  onSortChange={(next) => sort.value = next}
  paging={{ page: page.value, pageSize: 3, onChange: (next) => page.value = next }}
/>

// Server mode: the server sorts and pages; DataTable shows its page as given.
<DataTable
  mode="server"
  caption="Invoices"
  columns={columns}
  rows={response.rows}
  rowKey={(row) => row.id}
  sort={sort.value}
  onSortChange={(next) => sort.value = next}
  paging={{
    page: page.value,
    pageSize: 3,
    total: response.total,
    onChange: (next) => page.value = next,
  }}
/>

// j and k highlight a row, Enter opens it.
<DataTable caption="Invoices" columns={columns} rows={invoices} rowKey={(row) => row.id}
  windowing={{ rowHeight: 64, focusKey: firstNewInvoiceId.value }}
  sort={sort.value} onSortChange={(next) => sort.value = next}
  cursor={{ onOpen: (row) => navigate(\`/invoices/\${row.id}\`) }} />`,
    render: () => <DataTableDemo />,
  },
  Card: {
    summary:
      "A surface that groups related content in an optional header, body and footer, and gives a focus ring inside it a gap in its own colour.",
    wide: false,
    snippet: `<Card>
  <CardHeader title="Invoices" action={<Button size="sm">New</Button>} />
  <CardBody>…</CardBody>
  <CardFooter><Button variant="outline" size="sm">Dismiss</Button></CardFooter>
</Card>

// A ref reaches the card's own element:
<Card ref={cardRef} tabIndex={-1}>…</Card>`,
    render: () => <CardDemo />,
  },
  CardHeader: {
    summary: "A card's top row: a title with an optional action, or your own markup instead.",
    wide: false,
    props: [
      { name: "title", type: "string", description: "The card's title." },
      {
        name: "action",
        type: "ComponentChildren",
        description: "Shown on the right of the title.",
      },
      {
        name: "headingLevel",
        type: "2 | 3 | 4 | 5 | 6",
        description:
          "Draws the title as a heading of that level, so screen readers can jump to it; without it the title is plain text.",
      },
      {
        name: "children",
        type: "ComponentChildren",
        description: "Your own header, in place of the title.",
      },
    ],
    snippet: `<CardHeader title="Invoices" action={<Badge text="3 open" />} />

<CardHeader title="Payments" headingLevel={3} />

<CardHeader>
  <h4>Your own header</h4>
</CardHeader>`,
    render: () => <CardHeaderDemo />,
  },
  CardBody: {
    summary: "The padded content area of a card.",
    wide: false,
    snippet: `<Card>
  <CardBody>
    <p>Header, body and footer are each optional.</p>
  </CardBody>
</Card>`,
    render: () => (
      <Card>
        <CardBody>
          <p class="text-sm text-muted">
            Header, body and footer are each optional.
          </p>
        </CardBody>
      </Card>
    ),
  },
  CardFooter: {
    summary: "A row under a card's content, divided from it by a line, usually for its buttons.",
    wide: false,
    snippet: `<CardFooter class="justify-end">
  <Button variant="outline" size="sm">Dismiss</Button>
  <Button size="sm">Open</Button>
</CardFooter>`,
    render: () => (
      <Card>
        <CardBody>
          <p class="text-sm text-muted">Save the draft before you leave?</p>
        </CardBody>
        <CardFooter class="justify-end">
          <Button variant="outline" size="sm">Dismiss</Button>
          <Button size="sm">Save</Button>
        </CardFooter>
      </Card>
    ),
  },
  CopyBlock: {
    summary:
      "Monospace text in a box with a copy button, never clipped, and a screen-reader announcement.",
    wide: false,
    props: [
      { name: "text", type: "string", description: "The text shown and copied." },
      {
        name: "singleLine",
        type: "boolean",
        default: "false",
        description: "Keeps the text on one line, scrolling inside the box instead of wrapping.",
      },
      {
        name: "textLabel",
        type: "string",
        default: `"Text to copy"`,
        description:
          "Names `singleLine` text that overflows its box: only then is it a Tab stop, which the arrow keys scroll.",
      },
      {
        name: "copy",
        type: "(text) => void | boolean | Promise",
        default: "the clipboard",
        description: "Replaces the clipboard; throwing, rejecting or returning false is a failure.",
      },
      {
        name: "copyLabel",
        type: "string",
        default: `"Copy"`,
        description: "The copy button's name.",
      },
      {
        name: "copiedLabel",
        type: "string",
        default: `"Copied"`,
        description: "What a screen reader hears after a copy.",
      },
      {
        name: "failedLabel",
        type: "string",
        default: `"Couldn't copy"`,
        description: "What a screen reader hears after a copy that failed.",
      },
      {
        name: "copiedForMs",
        type: "number",
        default: "1500",
        description: "Milliseconds the confirmation is shown and announced for.",
      },
    ],
    snippet: `<CopyBlock text="deno add jsr:@spy4x/preact-ui" copyLabel="Copy command" />
<CopyBlock text={apiKey} singleLine textLabel="API key" copyLabel="Copy API key" />`,
    render: () => <CopyBlockDemo />,
  },
  AvatarGroup: {
    summary: "Overlapping avatars of a group, with a count for the ones that do not fit.",
    wide: false,
    props: [
      { name: "items", type: "{ name, src? }[]", description: "The members." },
      {
        name: "max",
        type: "number",
        default: "4",
        description: "How many avatars show before the count.",
      },
      {
        name: "label",
        type: "string",
        default: `"Avatars"`,
        description: "The group's name; the member count is added to it.",
      },
    ],
    snippet: `<AvatarGroup items={members} label="Project members" max={4} size="sm" />`,
    render: () => <AvatarGroupDemo />,
  },
  Avatar: {
    summary: "A round picture of a person that falls back to their initials, then to an icon.",
    wide: true,
    props: [
      {
        name: "name",
        type: "string",
        description: "Whose avatar it is; the initials come from it.",
      },
      {
        name: "src",
        type: "string",
        description: "The picture; a failed load shows the initials.",
      },
      {
        name: "size",
        type: `"xs" | "sm" | "md" | "lg"`,
        default: `"md"`,
        description: "The avatar's diameter.",
      },
      {
        name: "alt",
        type: "string",
        default: "name",
        description: "Its accessible name; an empty string hides it from screen readers.",
      },
    ],
    snippet: `<Avatar name="Ada Lovelace" size="lg" />
<Avatar name="Ada Lovelace" src={user.avatarUrl} />
<Avatar src={user.avatarUrl} alt="" />`,
    render: () => <AvatarDemo />,
  },
  Tabs: {
    summary:
      "Tabs that switch between panels, in a row, with the arrow keys; the row wraps, or with `scroll` it scrolls sideways.",
    wide: true,
    props: [
      {
        name: "tabs",
        type: "TabItem[]",
        description:
          "Each tab's id, label, panel content, whether it is disabled, and an optional `hotkey` that selects it.",
      },
      {
        name: "active",
        type: "string",
        description: "The selected tab's id, with `onChange` to change it.",
      },
      { name: "label", type: "string", description: "The tab list's accessible name." },
      {
        name: "scroll",
        type: "boolean",
        default: "false",
        description:
          "Keeps the tabs on one line that scrolls sideways, with room for the focus ring and a fade on the edge that hides tabs.",
      },
      {
        name: "hotkeyHint",
        type: "boolean",
        default: "true",
        description: "Shows the tab's shortcut in a tooltip on hover or keyboard focus.",
      },
      {
        name: "kbdLabels",
        type: "Partial<KbdLabels>",
        default: "English",
        description: "The words the hints show for a key.",
      },
      {
        name: "lazy",
        type: "boolean",
        default: "false",
        description: "Renders only the active panel instead of every panel, hidden.",
      },
      {
        name: "listClass / tabClass / panelClass",
        type: "string",
        description: "Utilities added to the tab list, to every tab and to every panel.",
      },
    ],
    snippet: `<Tabs
  tabs={[
    { id: "overview", label: "Overview", content: <Overview />, hotkey: "1" },
    { id: "detail", label: "Detail", content: <Detail />, disabled: true },
  ]}
  active={view.value}
  onChange={(id) => view.value = id}
  label="Report views"
/>

<Tabs tabs={sections} active={section.value} onChange={(id) => section.value = id} scroll />`,
    render: () => <TabsDemo />,
  },
  Pagination: {
    summary:
      "Page numbers with previous and next buttons, a long run of pages shortened to an ellipsis.",
    wide: true,
    props: [
      { name: "page", type: "number", description: "The current page, counted from 1." },
      { name: "pageCount", type: "number", description: "How many pages; 0 renders nothing." },
      {
        name: "onChange",
        type: "(page: number) => void",
        description: "Called with the page a reader asks for.",
      },
      {
        name: "label",
        type: "string",
        default: `"Pagination"`,
        description:
          "The navigation's accessible name. If a page has multiple pagers, give each a distinct label that names its list, such as “Orders” or “Invoices”.",
      },
      {
        name: "previousName",
        type: "string",
        default: `"Previous page"`,
        description:
          "The previous button's accessible name; it must contain the button's visible `previousLabel`, which defaults to Previous.",
      },
      {
        name: "nextName",
        type: "string",
        default: `"Next page"`,
        description:
          "The next button's accessible name; it must contain the button's visible `nextLabel`, which defaults to Next.",
      },
    ],
    snippet:
      `<Pagination page={page.value} pageCount={24} onChange={(next) => page.value = next} />`,
    render: () => <PaginationDemo />,
  },
  Tooltip: {
    summary: "Hover, tap or press Tab to show a hint, then press Escape to hide it.",
    wide: true,
    props: [
      { name: "content", type: "ComponentChildren", description: "The hint." },
      {
        name: "ariaLabel",
        type: "string",
        description: "The trigger's accessible name, required. `label` is its deprecated name.",
      },
      {
        name: "placement",
        type: `"top" | "end" | "bottom" | "start" | "right" | "left"`,
        default: `"top"`,
        description:
          "Which side of the trigger the hint appears on. `end` opens toward the end of the line, so it mirrors in a right-to-left page; `right` and `left` are the old names of `end` and `start`.",
      },
      {
        name: "focusable",
        type: "boolean",
        default: "true",
        description: "Pass `false` when the trigger is already a button or a link.",
      },
      {
        name: "label",
        type: "string",
        description: "Deprecated: use `ariaLabel`, which it stands for. Removed in the next major.",
      },
    ],
    snippet: `<Tooltip content="Supplements the trigger" ariaLabel="Total revenue" placement="end">
  <span>Revenue</span>
</Tooltip>

<Tooltip content="Archive the invoice" ariaLabel="Archive" focusable={false}>
  <button type="button">Archive</button>
</Tooltip>`,
    render: () => <TooltipDemo />,
  },
  ImageGallery: {
    summary:
      "Thumbnails, or a snapping row of large images, that open each image full size in a lightbox.",
    wide: true,
    props: [
      {
        name: "images",
        type: "ImageGalleryImage[]",
        description:
          "Each with its `alt`; `thumbSrc` is the grid's small image, `width` and `height` the strip's intrinsic size, `webpSrc` a WebP source for the strip and the lightbox.",
      },
      {
        name: "layout",
        type: `"grid" | "strip"`,
        default: `"grid"`,
        description:
          'A wrapping grid of thumbnails, or one row that scrolls sideways and snaps. A prop marked Strip only is a type error without `layout="strip"`.',
      },
      {
        name: "hero",
        type: "boolean",
        default: "false",
        description:
          'Strip only: the first image loads eagerly with `fetchpriority="high"`, the rest lazily.',
      },
      {
        name: "lazy",
        type: "boolean",
        default: "false",
        description:
          "Strip only: every image loads lazily, the first included, for a strip below the page's own hero image. Ignored with `hero`.",
      },
      {
        name: "captions",
        type: "boolean",
        default: "false",
        description: "Strip only: each image's `alt` as a visible caption under it.",
      },
      {
        name: "navigation",
        type: "boolean",
        default: "false",
        description:
          "Strip only: a counter under the row, and Previous and Next while the row overflows.",
      },
      {
        name: "snap",
        type: `"start" | "center"`,
        default: `"start"`,
        description: "Strip only: where a slide snaps to.",
      },
      {
        name: "slideWidth",
        type: `"wide" | "orientation"`,
        default: `"wide"`,
        description: "Strip only: narrower slides for portrait images, each slide by its own.",
      },
      {
        name: "stripPreviousLabel / stripNextLabel",
        type: "string",
        description:
          "Strip only: names of the row's Previous and Next; default `previousLabel` and `nextLabel`.",
      },
      {
        name: "label",
        type: "string | ((image, position, total) => string)",
        default: `"Image viewer"`,
        description: "The lightbox's name; a function names it after the open image.",
      },
      {
        name: "lightboxCaption",
        type: "boolean",
        default: "true",
        description: "Whether the lightbox shows the image's `alt` as a visible caption.",
      },
      {
        name: "controls",
        type: `"overlay" | "below"`,
        default: `"overlay"`,
        description: "Where the lightbox puts its counter and buttons.",
      },
    ],
    snippet: `<ImageGallery
  images={[
    { src: hero, alt: "A hero shot" },
    { src: team, alt: "The team", thumbSrc: teamThumb },
  ]}
/>

<ImageGallery
  layout="strip"
  images={[{ src: shot, alt: "The dashboard", width: 1600, height: 900 }]}
/>

<ImageGallery
  layout="strip"
  hero
  captions
  navigation
  snap="center"
  counterLabel={(position, total) => \`\${position} / \${total}\`}
  images={[{ src: shot, webpSrc: shotWebp, alt: "The dashboard", width: 1600, height: 900 }]}
/>`,
    render: () => <ImageGalleryDemo />,
  },
  Lightbox: {
    summary: "A dialog that shows one image of a set at a time, with previous and next.",
    wide: true,
    props: [
      { name: "images", type: "LightboxImage[]", description: "The set, each with its `alt`." },
      { name: "index", type: "number", description: "The image showing." },
      {
        name: "open",
        type: "boolean",
        description: "Whether the dialog is open, with `onClose` to close it.",
      },
      {
        name: "onClose",
        type: "() => void",
        description:
          "Called on Escape, a backdrop click or the close button; not when `open` turns false or the dialog unmounts.",
      },
      {
        name: "onIndexChange",
        type: "(index: number) => void",
        description: "Called when the reader moves to another image.",
      },
      {
        name: "controls",
        type: `"overlay" | "below"`,
        description: "Counter and previous/next over the image (default) or in a row below it.",
      },
      {
        name: "label",
        type: "string | ((image, position, total) => string)",
        default: `"Image viewer"`,
        description: "The dialog's name; a function names it after the open image.",
      },
      {
        name: "caption",
        type: "boolean",
        default: "true",
        description: "Whether the image's `alt` shows as a visible caption, under the image.",
      },
      {
        name: "images[].webpSrc",
        type: "string",
        description: "The image as WebP, offered first in a `<picture>` with `src` as fallback.",
      },
      {
        name: "images[].kind",
        type: `"image" | "video"`,
        default: `"image"`,
        description: "Whether the item renders as an image or a `<video>`.",
      },
      {
        name: "images[].poster",
        type: "string",
        description: "Poster image URL shown before a video item plays.",
      },
      {
        name: "images[].mimeType",
        type: "string",
        description: "Optional MIME type for a video item, rendered through `<source>`.",
      },
      {
        name: "renderHeaderActions",
        type: "(item: LightboxImage, index: number) => ComponentChildren",
        description: "Optional controls rendered in the top-start corner opposite Close.",
      },
    ],
    snippet: `<Lightbox
  images={[{ src: "/shot.png", webpSrc: "/shot.webp", alt: "A hero shot" }]}
  index={index}
  open={open}
  onClose={() => setOpen(false)}
  onIndexChange={setIndex}
  controls="below"
/>`,
    render: () => <LightboxDemo />,
  },
  ...attachmentDemos,
  ZoomableImages: {
    summary:
      "Lets a reader open any image inside a container at full size, by click or keyboard, and page through the others.",
    wide: false,
    props: [
      {
        name: "containerSelector",
        type: "string",
        default: `"[data-lightbox]"`,
        description: "The elements whose images open, each paged through on its own.",
      },
      {
        name: "imageSelector",
        type: "string",
        default: `"img"`,
        description: "The images inside a container that open.",
      },
      {
        name: "zoomCursor",
        type: "boolean",
        default: "true",
        description: "Gives every image that opens a zoom-in cursor.",
      },
      {
        name: "label",
        type: "string",
        default: `"Image viewer"`,
        description: "The lightbox's accessible name.",
      },
    ],
    snippet: `<ZoomableImages
  containerSelector="[data-lightbox]"
  fallbackAlt="Figure"
  zoomLabel="Zoom"
  onOpen={(image) => analytics.track("lightbox", image.src)}
/>
<img src="crop.png" alt="The sign-in form"
  data-lightbox-src="full.png" data-lightbox-webp="full.webp"
  data-lightbox-alt="The whole sign-in screen" />`,
    render: () => <ZoomableImagesDemo />,
  },
  VirtualList: {
    summary:
      "Jump to row 750 in a list of 10,000 items, then press Tab to enter the next section or Escape to close the demo.",
    wide: false,
    props: [
      {
        name: "items",
        type: "readonly VirtualListItem[]",
        description: "Headings and rows in reading order, each with a unique stable key.",
      },
      {
        name: "estimates",
        type: "{ heading: number, row: number }",
        description: "Estimated heights in pixels before measurement.",
      },
      {
        name: "renderItem",
        type: "(item: T) => ComponentChildren",
        description: "The heading or row to display.",
      },
      {
        name: "listRef",
        type: "Ref<VirtualListHandle>",
        description: "Call scrollToKey(key) to bring an item into view.",
      },
    ],
    snippet: `<VirtualList
  items={items}
  estimates={{ heading: 36, row: 68 }}
  listRef={list}
  renderItem={(item) => item.kind === "heading" ? <h4>{item.key}</h4> : <Button>{item.key}</Button>}
/>`,
    render: () => <VirtualListDemo />,
  },
  Timeline: {
    summary:
      "Events in order, as a dot per entry on a line that joins them, each with its title, time and an optional description.",
    wide: false,
    props: [
      {
        name: "items",
        type: "TimelineItem[]",
        description:
          "Each entry's `id`, `title`, `at` (an ISO instant) and `when` (the time as it reads), with an optional `description`, `tone` and `dataE2E`.",
      },
      {
        name: "label",
        type: "string",
        default: '"Timeline"',
        description: "The list's accessible name.",
      },
      {
        name: "empty",
        type: "ComponentChildren",
        default: '"Nothing yet."',
        description: "What shows when there are no entries.",
      },
      {
        name: "live",
        type: "boolean",
        default: "false",
        description:
          'Follows new entries added at the end, oldest first: a Pause or Follow toolbar, the newest scrolled into view while the end is on screen, a "3 new events" jump button otherwise, and one polite announcement per few seconds.',
      },
      {
        name: "following",
        type: "boolean",
        description:
          "Whether a live timeline follows, for a caller that drives it, such as with a hotkey. Left out, the timeline keeps its own state, starting on.",
      },
      {
        name: "onFollowingChange",
        type: "(following: boolean) => void",
        description: "Called with the new state when Pause or Follow is pressed.",
      },
      {
        name: "labels",
        type: "Partial<TimelineLiveLabels>",
        description:
          '`following`, `paused`, `pause`, `follow` and `newEvents(count)`; default "Following", "Paused", "Pause", "Follow" and "3 new events".',
      },
    ],
    snippet: `<Timeline
  label="Activity"
  items={[
    { id: 3, title: "Blocked", at: "2026-03-04T10:15:00Z", when: "today", tone: "danger" },
    { id: 2, title: "Sessions ended", at: "2026-03-03T18:40:00Z", when: "yesterday", tone: "warning" },
    { id: 1, title: "Signed in", at: "2026-03-03T08:00:00Z", when: "yesterday" },
  ]}
/>

// A run that is still going: oldest first, new steps appended.
<Timeline live label="Build run" items={steps.value} />`,
    render: () => (
      <Stack>
        <Timeline label="Activity" items={TIMELINE_ITEMS} />
        <LiveTimelineDemo />
      </Stack>
    ),
  },
  Isolated: {
    summary:
      "Puts a value, such as a name someone typed, into a translated sentence in its own direction: a Latin file name in an Arabic sentence stays whole, and the question mark stays at the sentence's end.",
    wide: false,
    props: [
      {
        name: "message",
        type: "(value: string) => string",
        description: "The sentence, as a label function of the value.",
      },
      { name: "value", type: "string", description: "The value, such as a name the user gave." },
    ],
    snippet: `<Isolated message={(name) => \`Delete \${name}?\`} value="report-v2.pdf" />
<p dir="rtl">
  <Isolated message={(name) => \`هل تريد حذف \${name}؟\`} value="report-v2.pdf" />
</p>`,
    render: () => <IsolatedDemo />,
  },
  Kbd: {
    summary:
      "Shows a key, a key combination or a sequence of presses, with ⌘ on Apple platforms and Ctrl elsewhere, and names each glyph for screen readers.",
    wide: false,
    props: [
      {
        name: "keys",
        type: "string",
        description:
          'A combination such as `mod+k`, written the way `useHotkeys` takes it, or a sequence such as `g t`, read as "G then T".',
      },
      {
        name: "apple",
        type: "boolean",
        description: "Draw Apple's glyphs. Left out, an effect reads the platform after hydration.",
      },
      {
        name: "labels",
        type: "Partial<KbdLabels>",
        description: "The words for each key, such as `Ctrl` and `Command`.",
      },
    ],
    snippet: `<Kbd keys="mod+k" />
<Kbd keys="mod+shift+p" apple />
<Kbd keys="alt+up" />
<Kbd keys="ctrl+left" />
<Kbd keys="g t" />
<Kbd>Tab</Kbd>`,
    render: () => <KbdDemo />,
  },
  ShortcutsDialog: {
    summary:
      "A dialog that lists keyboard shortcuts by group, which `useHotkeys` opens when you press `?` on this page.",
    wide: false,
    props: [
      { name: "open", type: "boolean", description: "Whether it is open, with `onClose`." },
      {
        name: "shortcuts",
        type: "Shortcut[]",
        description:
          "`{ keys?, description, detail?, group? }` rows; the same array `useHotkeys` takes. `keys` may be a sequence such as `g t`; a row without keys lists only what it does, such as a command-palette command. `detail` is a second, muted line under the description, such as the other words that find that command.",
      },
      {
        name: "title",
        type: "string",
        default: `"Keyboard shortcuts"`,
        description: "The dialog's title.",
      },
      {
        name: "footer",
        type: "ComponentChildren",
        description:
          "Below the list, after a divider: a note on when the shortcuts work, or a switch that turns them off.",
      },
      {
        name: "defaultGroup",
        type: "string",
        default: `"General"`,
        description: "The heading of shortcuts that name no group.",
      },
      {
        name: "apple",
        type: "boolean",
        description:
          "Whether keys show Apple's modifier glyphs, as `Kbd`'s `apple` does; left out, the platform decides after the first render.",
      },
    ],
    snippet: `const open = useSignal(false)
const bindings = [
  { keys: "?", description: "Show keyboard shortcuts", handler: () => open.value = true },
  { keys: "mod+k", description: "Search", group: "Navigation", handler: openSearch },
]
useHotkeys(bindings)
// A sequence row, bound by a sequence matcher of your own
const rows = [
  ...bindings,
  { keys: "g t", description: "Go to Today", group: "Navigation" },
  // A command without keys, with the other words that find it
  { description: "Export data", detail: "Also: download, backup", group: "Commands" },
]

<ShortcutsDialog
  open={open.value}
  onClose={() => open.value = false}
  shortcuts={rows}
  footer={<p class="text-sm text-muted">Shortcuts don't work while you type in a field.</p>}
/>`,
    render: () => <ShortcutsDialogDemo />,
  },
  KanbanBoard: {
    summary:
      "Columns of cards a reader moves by Move menu, touch, mouse or keyboard; the board reports each move through `onMove` and never reorders the data itself.",
    wide: true,
    props: [
      {
        name: "items",
        type: "{ id: string; column: string }[]",
        description: "Every card, in the order each column shows them.",
      },
      {
        name: "onMove",
        type: "(move: KanbanMove) => void",
        description:
          "Called with `itemId`, `toColumn` and `toIndex` once per drop or Move-menu choice; `moveKanbanItem` applies it.",
      },
      {
        name: "onOpen",
        type: "(item) => void",
        description:
          "Optional. A click that is not a drag, or Enter, opens the card; Space picks it up. Omitted, a synthetic click (`detail === 0`) picks up or drops the card while a plain mouse click does nothing.",
      },
      {
        name: "itemLabel",
        type: "(item) => string",
        description: "A card's name in its Move menu and announcements.",
      },
      {
        name: "labels",
        type: "Partial<KanbanBoardLabels>",
        description:
          "Overrides for the board's name, Move menu items (`moveMenu`, `moveUp`, `moveDown`, `moveTo`), instructions and announcements.",
      },
      {
        name: "headingLevel",
        type: "2 | 3 | 4 | 5 | 6",
        default: "3",
        description: "The level of each column's heading.",
      },
    ],
    snippet: `<KanbanBoard
  columns={[
    { id: "todo", title: "To do" },
    { id: "doing", title: "Doing" },
    { id: "done", title: "Done" },
  ]}
  items={tasks.value}
  renderItem={(task) => task.title}
  itemLabel={(task) => task.title}
  onMove={(move) => tasks.value = moveKanbanItem(tasks.value, move)}
  onOpen={(task) => openEditor(task)}
/>`,
    render: () => <KanbanBoardDemo />,
  },
  SortableList: {
    summary:
      "A list a reader reorders by dragging a handle, by touch or mouse, through each row's Move menu, or from the keyboard; it reports each move through `onMove` and never reorders the data itself.",
    wide: false,
    props: [
      {
        name: "items",
        type: "{ id: string }[]",
        description: "The items, in the order they are shown.",
      },
      {
        name: "onMove",
        type: "(from: number, to: number) => void",
        description:
          "Called once per drop or menu move that changes the order, with the old and new index.",
      },
      {
        name: "itemLabel",
        type: "(item) => string",
        description:
          "An item's name: its handle reads `Reorder <name>`, its menu reads `Move <name>`, and so do the announcements.",
      },
      {
        name: "labels",
        type: "Partial<SortableListLabels>",
        description:
          "Overrides for the handle name, the Move menu, the instructions and every announcement.",
      },
    ],
    snippet: `<SortableList
  items={tasks.value}
  renderItem={(task) => task.title}
  itemLabel={(task) => task.title}
  onMove={(from, to) => {
    const next = [...tasks.value]
    next.splice(to, 0, ...next.splice(from, 1))
    tasks.value = next
  }}
/>`,
    render: () => <SortableListDemo />,
  },
  CommandPalette: {
    summary:
      "A search button and the dialog it opens, with results grouped under headings that the arrow keys move through.",
    wide: false,
    props: [
      {
        name: "options",
        type:
          "{ id, label, detail?, hint?, group?, aliases?, icon?, kbd?, state?, disabledReason?, run?, keepOpen?, takesText?, children? }[]",
        description:
          "Options it filters itself. The default filter, `matchOptions`, forgives a typo, any word order, the other keyboard layout and the other alphabet, and finds an option by its `aliases`. A query starting with “>” lists only commands. PageUp and PageDown jump between groups. Or `search`, not both.",
      },
      {
        name: "search",
        type: "(query, signal, show) => Promise<options>",
        description:
          "Asks a server after a pause in typing; a stale call is aborted and its answer ignored. The last results stay while the next loads, with “Searching…” beside the field after 300 ms; Enter waits for the answer. `show(options)` lists an early answer for the same query, such as the commands, which Enter picks from at once; the final answer keeps the highlighted option.",
      },
      {
        name: "onSelect",
        type: "(option, { alternative, text? }) => void",
        description:
          "The picked option. `alternative` is true for Ctrl/⌘+Enter, a middle click or a Ctrl/⌘+click (a new tab, for a link); `text` is what was typed for a `takesText` row. Focus `onSelect` moves stays where it went.",
      },
      {
        name: "onSearched",
        type: "({ query, results, selected?, chosenPosition?, correction? }) => void",
        description:
          "Reports a nonempty top-level search once on pick or dismissal. Counts current results, zero until the first answer. The chosen position starts at one.",
      },
      {
        name: "onOpenChange",
        type: "(open: boolean) => void",
        description: "Told when the palette opens and once it has closed.",
      },
      {
        name: "options.run",
        type: "({ alternative, text? }) => void",
        description:
          "Makes the option a command: Enter or a click runs it in place of `onSelect`, after the palette closes, or with it open under `keepOpen`. A pick that moves focus, such as opening a dialog, keeps it there.",
      },
      {
        name: "options.takesText",
        type: "boolean",
        description:
          "A quick-create row such as “New note”: Tab or Enter shows its label as a chip before the field, and Enter then picks it with the typed `text`; Enter with nothing typed says “Type the text first.”, and the row's `hint` hides once text is typed. Backspace in the empty field leaves.",
      },
      {
        name: "options.children",
        type: "options[]",
        description:
          "Sub-rows, such as Theme › Light and Dark: Tab or Enter lists them with the path before the field, Backspace in the empty field goes back. A screen reader hears the row described as “Has more options”. A top-level query does not search them.",
      },
      {
        name: "options.keepOpen",
        type: "boolean",
        description:
          "Keeps the palette open after `run`, the row still highlighted; re-render with the new `state` and the badge changes in place and is announced.",
      },
      {
        name: "options.icon",
        type: "ComponentType<IconProps>",
        description:
          "An icon before the label, `size-4`; every row of its group keeps the space so the labels line up.",
      },
      {
        name: "options.state",
        type: "string",
        description: "A setting's value in one short word, shown in a grey badge: “Dark”, “On”.",
      },
      {
        name: "options.kbd",
        type: "string",
        description:
          "The command's shortcut, as `useHotkeys` takes it: drawn as keys from `sm` for a fine pointer and announced in `aria-keyshortcuts`. The caller binds it.",
      },
      {
        name: "options.disabledReason",
        type: "string",
        description:
          "Dims the row and shows the reason under its label. When this row is highlighted, the footer shows only the move hint. Enter or a click says the reason without running the command. Tab does the same on a submenu or text prompt.",
      },
      {
        name: "trigger",
        type: `"button" | "field" | "icon" | ((api: CommandPaletteTrigger) => ComponentChildren)`,
        default: `"button"`,
        description:
          "`field` draws the field-shaped trigger at every width, phones included, as wide as its container; a letter typed on it opens the palette with that letter. `icon` is the icon button at every width, with a tooltip of its placeholder and first hotkey. A function draws a trigger of its own from `{ open, ref, shortcuts, hotkey }`, or none with `null`: `open(query)` opens with that text typed, `ref` takes focus back on close when the opener cannot take focus or none had it. The hotkeys open the palette whatever trigger is drawn.",
      },
      {
        name: "triggerHref",
        type: "string",
        description:
          "The trigger is a link to this address until the page hydrates, so a reader without JavaScript reaches a search page. `SiteSearch` shows it, and `searchPage` renders that page on the server.",
      },
      {
        name: "defaultQuery",
        type: "string",
        description:
          "The query the field holds, with the caret after it, each time the palette opens.",
      },
      {
        name: "showMatch",
        type: "boolean",
        default: "false",
        description:
          "Says beside each result how it matched: a typo fixed, the other layout, another name. Every result carries the kind in `data-match` either way.",
      },
      {
        name: "matchLabels",
        type: "Partial<Record<CommandPaletteMatchKind, string>>",
        description: "The words `showMatch` shows; see `defaultCommandPaletteMatchLabels`.",
      },
      {
        name: "recent",
        type: "{ storageKey, storage: () => KeyValueStore }",
        description:
          "Keeps the last 10 top-level picks under `storageKey` in `storage()`, such as `() => localStorage`, and lists up to 5 under “Recent” on the empty query, skipping ids no option has now. Blocked storage only forgets. `addCommandPaletteRecent(storageKey, storage, id)` adds a pick made elsewhere. Call `clearCommandPaletteRecent(storageKey, storage)` on sign-out.",
      },
      {
        name: "hotkeys",
        type: "string[]",
        default: `["/", "mod+k"]`,
        description:
          "What opens it, by the rule of a button's `hotkey`: each clicks the trigger, which announces them all in `aria-keyshortcuts` and shows the first as its hint. `[]` turns them off. In a text field only a Control, Command or `mod` chord fires, never Alt, and never the field's editing keys (A, C, V, X, Z, Y).",
      },
      {
        name: "kbdLabels",
        type: "Partial<KbdLabels>",
        description: "The words the trigger's hint shows for a key; see `KBD_LABELS`.",
      },
      {
        name: "debounce",
        type: "number",
        default: "200",
        description: "Quiet milliseconds before `search`.",
      },
      {
        name: "searchKey",
        type: "string | number",
        description:
          "Change it when the data `search` reads changes: the open palette asks `search` again at once for its top-level query, keeping the highlighted option. A change while closed does nothing.",
      },
      {
        name: "labels",
        type: "Partial<CommandPaletteLabels>",
        description:
          "The field's name, placeholder, close button, the empty, loading and error words, `stateChanged(label, state)`, the “> for commands” hint, `withText(label, text)`, the back button's name, the “Recent” and “Best match” headings, `results(count)`, the optional `showingSome(shown, total)` line under a cut list, the key hints' words (`keysMove`, `keysOpen`, `keysAlternative`) and the optional `showingResultsFor(query)` line, `hasChildren` (a submenu row's description), `textNeeded` (shown and said on an empty Enter in a text mode) and `textPlaceholder` (the text mode's placeholder).",
      },
      {
        name: "filter",
        type: "(options, query) => options",
        default: "matchOptions",
        description:
          "With `options`, the ones a query shows, in order. The default forgives typos, word order and the other keyboard layout; `rankOptions` is a plain substring ranking. Given the default or either of these itself, the palette lists 50 and says under the list how many matched; another function, a wrapper included, lists what it returns.",
      },
    ],
    snippet: `const options = [
  { id: "new", label: "New invoice", hint: "Action", group: "Actions" },
  { id: "invoices", label: "Invoices", detail: "Billing", group: "Pages" },
]
<CommandPalette options={options} hotkeys={["mod+p"]} onSelect={(option) => run(option.id)} />

<CommandPalette options={options} trigger="icon" hotkeys={["mod+shift+k"]} onSelect={(option) => run(option.id)} />

<CommandPalette
  options={[{ id: "toast", label: "Toast", aliases: ["notification"] }]}
  trigger="field"
  defaultQuery="ещфые"
  showMatch
  onSelect={(option) => run(option.id)}
/>

<CommandPalette
  hotkeys={["mod+shift+p"]}
  trigger={({ open, ref, shortcuts }) => (
    <>
      <Button ref={ref} aria-haspopup="dialog" aria-keyshortcuts={shortcuts} onClick={() => open()}>
        Run a command…
      </Button>
      <Button variant="ghost" aria-haspopup="dialog" onClick={() => open(">")}>Commands only</Button>
    </>
  )}
  options={[
    { id: "theme", label: "Theme", icon: IconMoon, state: theme, kbd: "mod+shift+l", keepOpen: true, run: toggleTheme },
    { id: "sync", label: "Sync now", icon: IconRefresh, disabledReason: "Needs a connection" },
    { id: "note", label: "New note", takesText: true },
    { id: "account", label: "Account", children: [{ id: "profile", label: "Profile" }] },
  ]}
  onSelect={(option, { alternative, text }) => open(option.id, { newTab: alternative, text })}
/>

const recent = { storageKey: "app-palette", storage: () => localStorage }
<CommandPalette options={options} recent={recent} onSelect={(option) => run(option.id)} />
// A record opened from a list outside the palette:
addCommandPaletteRecent(recent.storageKey, recent.storage, record.id)
// On sign-out:
clearCommandPaletteRecent(recent.storageKey, recent.storage)

<CommandPalette
  search={(query, signal) => fetch(\`/api/search?q=\${encodeURIComponent(query)}\`, { signal }).then((r) => r.json())}
  hotkeys={[]}
  onSearched={({ results, chosenPosition }) => recordSearch(results, chosenPosition)}
  onSelect={open}
/>`,
    render: () => <CommandPaletteDemo />,
  },
  ...siteSearchDemos,
  ...dashboardDemos,
} satisfies DemoFragment

/** One card of the `KanbanBoard` demo. */
interface DemoTask extends KanbanItem {
  title: string
}

const kanbanColumns = [
  { id: "todo", title: "To do" },
  { id: "doing", title: "Doing" },
  { id: "review", title: "Review" },
  { id: "done", title: "Done" },
]

const kanbanTasks: readonly DemoTask[] = [
  { id: "notes", column: "todo", title: "Write the release notes" },
  { id: "icons", column: "todo", title: "Draw the empty-state icon" },
  { id: "search", column: "todo", title: "Rank search results" },
  { id: "export", column: "doing", title: "Export to CSV" },
  { id: "login", column: "review", title: "Sign in with a passkey" },
]

/** The board with its own items, the last move `onMove` reported, and a reset. */
function KanbanBoardDemo() {
  const columns = useSignal<readonly KanbanColumn[]>(kanbanColumns)
  const tasks = useSignal<readonly DemoTask[]>(kanbanTasks)
  const last = useSignal("none yet")
  const opened = useSignal("none yet")
  const refuse = useSignal(false)
  const openOnClick = useSignal(true)

  // A browser spec changes the board's data while a card is held, as a live update would, without
  // moving focus: an event with `{ columns?: column ids, removeItem?: item id, moveItem?: { id,
  // column } }`. `moveItem` changes only the item's column and keeps its place in the items.
  useEffect(() => {
    const change = (event: Event) => {
      const { detail } = event as CustomEvent<
        { columns?: string[]; removeItem?: string; moveItem?: { id: string; column: string } }
      >
      if (detail.columns !== undefined) {
        columns.value = detail.columns.flatMap((id) =>
          kanbanColumns.filter((column) => column.id === id)
        )
      }
      if (detail.removeItem !== undefined) {
        tasks.value = tasks.value.filter((task) => task.id !== detail.removeItem)
      }
      const move = detail.moveItem
      if (move !== undefined) {
        tasks.value = tasks.value.map((task) =>
          task.id === move.id ? { ...task, column: move.column } : task
        )
      }
    }
    document.addEventListener("kanban-demo-change", change)
    return () => document.removeEventListener("kanban-demo-change", change)
  }, [])

  return (
    <Stack gap="sm">
      <KanbanBoard
        columns={columns.value}
        items={tasks.value}
        renderItem={(task) => task.title}
        itemLabel={(task) => task.title}
        onMove={(move) => {
          last.value = `${move.itemId} to ${move.toColumn} at ${move.toIndex}`
          if (!refuse.value) tasks.value = moveKanbanItem(tasks.value, move)
        }}
        onOpen={openOnClick.value ? (task) => opened.value = task.title : undefined}
      />
      <Cluster justify="between">
        <Stack gap="xs">
          <DemoNote e2e="kanban-last-move">Last move through onMove: {last.value}</DemoNote>
          <DemoNote e2e="kanban-opened">Last card opened through onOpen: {opened.value}</DemoNote>
        </Stack>
        <Cluster>
          <Checkbox
            data-e2e="kanban-open-toggle"
            checked={openOnClick.value}
            onChange={(event) => openOnClick.value = event.currentTarget.checked}
          >
            Open on click
          </Checkbox>
          <Checkbox
            data-e2e="kanban-refuse"
            checked={refuse.value}
            onChange={(event) => refuse.value = event.currentTarget.checked}
          >
            Refuse moves
          </Checkbox>
          <Button
            variant="outline"
            data-e2e="kanban-reset"
            onClick={() => {
              columns.value = kanbanColumns
              tasks.value = kanbanTasks
              last.value = "none yet"
              opened.value = "none yet"
              refuse.value = false
              openOnClick.value = true
            }}
          >
            Reset
          </Button>
        </Cluster>
      </Cluster>
    </Stack>
  )
}

/** One row of the `SortableList` demo. */
interface DemoChore extends SortableItem {
  title: string
}

const sortableChores: readonly DemoChore[] = [
  { id: "milk", title: "Buy milk" },
  { id: "call", title: "Call the plumber" },
  { id: "bins", title: "Take the bins out" },
  { id: "plants", title: "Water the plants" },
  { id: "post", title: "Post the parcel" },
]

/** The list with its own items, the last move `onMove` reported, and a reset. */
function SortableListDemo() {
  const chores = useSignal<readonly DemoChore[]>(sortableChores)
  const last = useSignal("none yet")
  const count = useSignal(0)

  return (
    <Stack gap="sm">
      <SortableList
        items={chores.value}
        renderItem={(chore) => chore.title}
        itemLabel={(chore) => chore.title}
        onMove={(from, to) => {
          last.value = `${from} to ${to}`
          count.value++
          const next = [...chores.value]
          next.splice(to, 0, ...next.splice(from, 1))
          chores.value = next
        }}
      />
      <Cluster justify="between">
        <DemoNote e2e="sortable-last-move">
          Moves through onMove: {count.value}, the last {last.value}
        </DemoNote>
        <Button
          variant="outline"
          data-e2e="sortable-reset"
          onClick={() => {
            chores.value = sortableChores
            last.value = "none yet"
            count.value = 0
          }}
        >
          Reset
        </Button>
      </Cluster>
    </Stack>
  )
}

/** The long-list `CommandPalette` demo's options: 120 invoices, the first with 60 lines. */
const paletteInvoices: readonly CommandPaletteOption[] = Array.from({ length: 120 }, (_, at) => ({
  id: `invoice-${1001 + at}`,
  label: `Invoice ${1001 + at}`,
  children: at > 0 ? undefined : Array.from({ length: 60 }, (_, line) => ({
    id: `line-${line + 1}`,
    label: `Line ${line + 1}`,
  })),
}))

/** The local `CommandPalette` demo's options: two groups, and an accented name to fold. */
const paletteOptions: readonly CommandPaletteOption[] = [
  { id: "new", label: "New invoice", hint: "Action", group: "Actions" },
  { id: "export", label: "Export to CSV", hint: "Action", group: "Actions" },
  { id: "invoices", label: "Invoices", detail: "Billing", group: "Pages" },
  { id: "customers", label: "Customers", detail: "Sales", group: "Pages" },
  { id: "creme", label: "Crème brûlée", detail: "Recipes", group: "Pages" },
  { id: "settings", label: "Settings", detail: "Account", group: "Pages" },
]

/**
 * The forgiving `CommandPalette` demo's options: component names, one with aliases in both
 * alphabets, so a typo, the other layout and the other alphabet each find something.
 */
const paletteComponents: readonly CommandPaletteOption[] = [
  { id: "combobox", label: "Combobox", detail: "Forms", group: "Components" },
  { id: "toast", label: "Toast", detail: "Feedback", group: "Components" },
  {
    id: "date-picker",
    label: "Date picker",
    detail: "Forms",
    group: "Components",
    aliases: ["calendar", "календарь"],
  },
  { id: "modal", label: "Modal", detail: "Overlays", group: "Components" },
]

/**
 * What the commands demo says ran: the label, the text typed for a quick-create row, and whether
 * the pick was the alternative one.
 */
function ranText(label: string, { alternative, text }: CommandPaletteSelectDetails): string {
  return `${label}${text === undefined ? "" : `: “${text}”`}${alternative ? " (alternative)" : ""}`
}

/**
 * The commands `CommandPalette` demo's options: a theme toggle that stays open and shows its state,
 * a command with a shortcut, one that cannot run offline, one with a hint, a command that moves
 * focus out of the palette, a quick-create row that takes text, and a submenu two levels deep.
 * The last three are not commands, so a ">" query hides them.
 *
 * @param theme The theme the toggle shows.
 * @param toggle Switches the theme.
 * @param ran Records which command ran.
 * @param jump Moves focus to the card's note.
 */
function paletteCommands(
  theme: string,
  toggle: () => void,
  ran: (label: string, details: CommandPaletteSelectDetails) => void,
  jump: () => void,
): CommandPaletteOption[] {
  return [
    {
      id: "theme",
      label: "Theme",
      icon: theme === "Dark" ? IconMoon : IconSun,
      state: theme,
      hint: "Setting",
      kbd: "mod+shift+l",
      group: "Settings",
      aliases: ["dark mode", "light mode"],
      keepOpen: true,
      run: toggle,
    },
    {
      id: "new-note",
      label: "New note",
      icon: IconPlus,
      hint: "Command",
      kbd: "mod+alt+n",
      group: "Commands",
      run: (details) => ran("New note", details),
    },
    {
      id: "sync",
      label: "Sync now",
      icon: IconRefresh,
      group: "Commands",
      disabledReason: "Needs a connection",
      run: (details) => ran("Sync now", details),
    },
    {
      id: "sign-out",
      label: "Sign out",
      icon: IconLogout,
      hint: "Account",
      group: "Commands",
      run: (details) => ran("Sign out", details),
    },
    { id: "jump", label: "Jump to the log", hint: "Command", group: "Commands", run: jump },
    {
      id: "add-task",
      label: "Add a task",
      icon: IconPencilSquare,
      hint: "Type its name",
      group: "Create and go",
      takesText: true,
    },
    {
      id: "account",
      label: "Account",
      icon: IconUser,
      group: "Create and go",
      children: [
        { id: "profile", label: "Profile" },
        { id: "billing", label: "Billing", detail: "Plan and invoices" },
        {
          id: "security",
          label: "Security",
          children: [
            { id: "password", label: "Password" },
            { id: "two-step", label: "Two-step sign-in" },
            {
              id: "devices",
              label: "Devices",
              disabledReason: "Needs a connection",
              children: [{ id: "sessions", label: "Active sessions" }],
            },
            {
              id: "recovery",
              label: "Add recovery email",
              disabledReason: "Verify your password first",
              takesText: true,
            },
          ],
        },
      ],
    },
  ]
}

/**
 * The commands `CommandPalette` demo's own trigger: a button showing its hotkey, which focus comes
 * back to, and one that opens the palette with ">" typed, listing only commands.
 *
 * @param api What the palette hands its trigger.
 */
function PaletteCommandsTrigger({ open, ref, shortcuts, hotkey }: CommandPaletteTrigger) {
  return (
    <Cluster>
      <Button
        ref={ref}
        variant="outline"
        size="sm"
        aria-haspopup="dialog"
        aria-keyshortcuts={shortcuts}
        data-e2e="palette-commands-open"
        onClick={() => open()}
      >
        Run a command…
        {hotkey !== undefined && (
          <span aria-hidden="true" class="max-sm:hidden">
            <Kbd keys={hotkey} />
          </span>
        )}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-haspopup="dialog"
        data-e2e="palette-commands-only"
        onClick={() => open(">")}
      >
        Commands only
      </Button>
    </Cluster>
  )
}

/** Where the remembering `CommandPalette` demo keeps its recent picks. */
const PALETTE_RECENT = {
  storageKey: "ui-guide:command-palette-recent",
  storage: () => localStorage,
}

/** The names the remote `CommandPalette` demo's pretend server knows. */
const paletteFruits = ["Apple", "Apricot", "Banana", "Blackberry", "Cherry", "Grape", "Papaya"]

/**
 * A fruit with a long name and a long second line, which the pretend server lists only for a typed
 * query, never for the empty one: the label stops at two lines and the detail at one.
 */
const paletteLongFruit = {
  name:
    "Dragon fruit, also called pitaya or pitahaya, the sweet pink fruit of a cactus that grows in the tropics and is sold in markets all over Southeast Asia and Central America",
  detail:
    "Grown in Vietnam, Thailand, Mexico and Central America; the flesh is white or red with small black seeds, eaten raw, in juice or in sorbet",
}

/**
 * The pretend server behind the remote demo: a one-letter query answers slowly and a longer one
 * quickly, so a stale answer arrives after the fresh one; `slow` never answers, so the loading state
 * stays as long as anyone looks at it; and `boom` fails. Every other query answers even after
 * `signal` aborts, so the palette alone has to drop the stale answer, and it reports each aborted
 * query through `onAbort`. With `mango` it also stocks Mango, after the other fruits.
 */
function paletteFruitSearch(
  query: string,
  signal: AbortSignal,
  onAbort: (query: string) => void,
  mango: boolean,
): Promise<CommandPaletteOption[]> {
  const needle = query.trim().toLowerCase()
  const delay = needle.length === 1 ? 900 : 100
  // Every query but `slow` answers even after an abort, so the palette has to ignore the stale
  // answer on its own; this only records which queries were aborted.
  signal.addEventListener("abort", () => onAbort(query), { once: true })
  if (needle === "slow") return new Promise(() => {})
  return new Promise((resolve, reject) =>
    setTimeout(() => {
      if (needle === "boom") return reject(new Error("The pretend server failed"))
      const stock = mango ? [...paletteFruits, "Mango"] : paletteFruits
      resolve(
        (needle === "" ? stock : [...stock, paletteLongFruit.name])
          .filter((fruit) => fruit.toLowerCase().includes(needle))
          .map((fruit) => ({
            id: fruit,
            label: fruit,
            detail: fruit === paletteLongFruit.name ? paletteLongFruit.detail : undefined,
            group: `Fruit with ${fruit[0]}`,
          })),
      )
    }, delay)
  )
}

/** The notes the early-answer `CommandPalette` demo's pretend server finds. */
const paletteNotes = ["Grocery list", "Meeting notes", "Novel ideas", "Packing list"]

/**
 * The pretend server behind the early-answer demo: it lists the `commands` that match at once
 * through `show`, then answers with the matching notes first and the commands after them 1.5 s
 * later, so the rows under the highlight move. A query ending in "!" gets an answer without the
 * commands, and one ending in "?" fails after the commands are listed. Like `paletteFruitSearch` it ignores `signal`, and it calls `show` again after an abort
 * and after it answered, so the palette alone has to drop those late calls; `onAnswered` runs after
 * the second one.
 */
function paletteNoteSearch(
  query: string,
  signal: AbortSignal,
  show: (options: readonly CommandPaletteOption[]) => void,
  commands: readonly CommandPaletteOption[],
  onAnswered: () => void,
): Promise<CommandPaletteOption[]> {
  const needle = query.trim().toLowerCase().replace(/[!?]$/, "")
  const matching = commands.filter((command) => command.label.toLowerCase().includes(needle))
  const stale = () => show([{ id: "stale", label: "Stale answer" }])
  signal.addEventListener("abort", stale, { once: true })
  show(matching)
  return new Promise((resolve, reject) =>
    setTimeout(() => {
      if (query.trim().endsWith("?")) reject(new Error("The pretend server failed"))
      else {resolve([
          ...paletteNotes
            .filter((note) => note.toLowerCase().includes(needle))
            .map((note) => ({ id: note, label: note, group: "Notes" })),
          ...(query.trim().endsWith("!") ? [] : matching),
        ])}
      setTimeout(() => {
        stale()
        onAnswered()
      }, 0)
    }, 1500)
  )
}

/**
 * `CommandPalette` seven ways. The first filters its own options and opens on Ctrl+P (⌘P on a Mac),
 * since this page's header search already owns `/` and Ctrl+K. The second asks a pretend server and
 * has no hotkey; a button beside it adds or removes Mango from its stock a second later, and the
 * new `searchKey` makes an open palette search again. The third puts the first one's options behind the icon trigger, whose tooltip
 * shows Ctrl+Shift+K (⌘⇧K on a Mac). The fourth is the field trigger, opening on a query with a
 * typo, and says how each result matched. The fifth lists commands: a theme toggle that stays open,
 * a shortcut, a command that cannot run, one that moves focus to the card's note, a quick-create
 * row and a submenu. It draws a trigger of its own, which a switch can remove, and opens on
 * Ctrl+Shift+P either way. The sixth lists the same commands and remembers recent picks. The
 * seventh asks a pretend server for notes and lists its commands as an early answer meanwhile.
 * `pages/checks/ui.ts` and `pages/e2e/ui.spec.ts` read what each picked and how many searches
 * started and answered.
 */
function CommandPaletteDemo() {
  const picked = useSignal("nothing yet")
  const pickedRemote = useSignal("nothing yet")
  const completed = useSignal(0)
  const pickedForgiving = useSignal("nothing yet")
  const searches = useSignal(0)
  const answered = useSignal(0)
  const aborted = useSignal<string[]>([])
  const mango = useSignal(false)
  const restock = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(restock.current), [])
  const theme = useSignal("Light")
  const ran = useSignal("nothing yet")
  const log = useRef<HTMLSpanElement>(null)
  const commandsTrigger = useSignal(true)
  const openLog = useSignal<boolean[]>([])
  const reopenOnce = useSignal(false)
  const pickedEarly = useSignal("nothing yet")
  const answeredEarly = useSignal(0)
  const earlyCommands: CommandPaletteOption[] = ["New note", "Open settings", "Sign out"].map(
    (label) => ({ id: label, label, group: "Commands", run: () => pickedEarly.value = label }),
  )
  return (
    <Stack>
      {
        /* Each trigger that is only a magnifier on a phone gets a caption, so the row of icons
        says which demo is which. */
      }
      <Cluster>
        <Labelled caption="Own options">
          <CommandPalette
            options={paletteOptions}
            hotkeys={["mod+p"]}
            dataE2E="palette-local"
            labels={{ placeholder: "Jump to…" }}
            onOpenChange={(open) => {
              openLog.value = [...openLog.value, open]
              if (!open && reopenOnce.value) {
                reopenOnce.value = false
                // `dispatchEvent`, not `.click()`: the HTML click-in-progress flag ignores a
                // re-entrant `.click()` from inside the trigger's own click handler.
                document.querySelector<HTMLElement>(
                  "#demo-CommandPalette [data-e2e='palette-local-open']",
                )?.dispatchEvent(new MouseEvent("click", { bubbles: true }))
              }
            }}
            onSelect={(option) => picked.value = option.label}
          />
        </Labelled>
        <Labelled caption="Pretend server">
          <CommandPalette
            search={(query, signal) => {
              searches.value++
              const answer = paletteFruitSearch(query, signal, (stale) => {
                aborted.value = [...aborted.value, stale]
              }, mango.value)
              // Counts every answer, a stale one too, so a check knows when the last has landed.
              const count = () => answered.value++
              answer.then(count, count)
              return answer
            }}
            hotkeys={[]}
            searchKey={mango.value ? 1 : 0}
            dataE2E="palette-remote"
            onSearched={() => completed.value++}
            labels={{ placeholder: "Find a fruit…" }}
            onSelect={(option) => pickedRemote.value = option.label}
          />
        </Labelled>
        <Button
          variant="outline"
          size="sm"
          data-e2e="palette-remote-mango"
          onClick={() => {
            clearTimeout(restock.current)
            restock.current = setTimeout(() => mango.value = !mango.value, 1000)
          }}
        >
          {mango.value ? "Remove Mango in 1 s" : "Add Mango in 1 s"}
        </Button>
      </Cluster>
      <ToggleField
        id="palette-local-reopen"
        label="Reopen once on close"
        description="When on, onOpenChange(false) reopens the Own options palette once."
        value={reopenOnce.value}
        onChange={(value) => reopenOnce.value = value}
      />
      {/* Centred on its own row, so the tooltip under the magnifier fits the column. */}
      <Cluster justify="center">
        <Labelled caption="Icon trigger">
          <CommandPalette
            options={[
              ...paletteOptions,
              {
                id: "billing-section",
                label: "Jump to Billing",
                group: "Pages",
                run: () => location.assign("#billing"),
              },
            ]}
            trigger="icon"
            hotkeys={["mod+shift+k"]}
            dataE2E="palette-icon"
            labels={{ placeholder: "Jump to…" }}
            onSelect={(option) => picked.value = option.label}
          />
        </Labelled>
      </Cluster>
      <CommandPalette
        options={paletteComponents}
        trigger="field"
        defaultQuery="combobx"
        showMatch
        hotkeys={[]}
        dataE2E="palette-forgiving"
        labels={{ placeholder: "Find a component…" }}
        onSelect={(option) => pickedForgiving.value = option.label}
      />
      <CommandPalette
        options={paletteCommands(
          theme.value,
          () => theme.value = theme.value === "Dark" ? "Light" : "Dark",
          (label, details) => ran.value = ranText(label, details),
          () => log.current?.focus(),
        )}
        hotkeys={["mod+shift+p"]}
        trigger={commandsTrigger.value ? PaletteCommandsTrigger : () => null}
        dataE2E="palette-commands"
        labels={{ placeholder: "Run a command…" }}
        onSelect={(option, details) => ran.value = ranText(option.label, details)}
      />
      <ToggleField
        id="palette-commands-trigger"
        label="Show the commands trigger"
        description="Without it, Ctrl+Shift+P still opens the palette."
        value={commandsTrigger.value}
        onChange={(value) => commandsTrigger.value = value}
      />
      <Cluster>
        <Labelled caption="Recent picks">
          <CommandPalette
            options={paletteCommands(
              theme.value,
              () => theme.value = theme.value === "Dark" ? "Light" : "Dark",
              (label, details) => ran.value = ranText(label, details),
              () => log.current?.focus(),
            )}
            recent={PALETTE_RECENT}
            hotkeys={[]}
            dataE2E="palette-recent"
            labels={{ placeholder: "Run, remembering…" }}
            onSelect={(option, details) => ran.value = ranText(option.label, details)}
          />
        </Labelled>
        <Labelled caption="Early answer">
          <CommandPalette
            search={(query, signal, show) =>
              paletteNoteSearch(query, signal, show, earlyCommands, () => answeredEarly.value++)}
            debounce={400}
            hotkeys={[]}
            dataE2E="palette-early"
            labels={{ placeholder: "Search notes…" }}
            onSelect={(option) => pickedEarly.value = option.label}
          />
        </Labelled>
        <Labelled caption="Long list">
          <CommandPalette
            options={paletteInvoices}
            hotkeys={[]}
            dataE2E="palette-long"
            labels={{ placeholder: "Find an invoice…" }}
            onSelect={(option) => picked.value = option.label}
          />
        </Labelled>
        <Button
          variant="outline"
          size="sm"
          data-e2e="palette-recent-forget"
          onClick={() =>
            clearCommandPaletteRecent(PALETTE_RECENT.storageKey, PALETTE_RECENT.storage)}
        >
          Forget recent picks
        </Button>
      </Cluster>
      <DemoNote e2e="palette-picked">
        Jumped to <span data-e2e="palette-local-picked">{picked.value}</span>; open log{" "}
        <span data-e2e="palette-local-open-log">{openLog.value.join(", ") || "none"}</span>; fruit
        {" "}
        <span data-e2e="palette-remote-picked" data-completed={completed.value}>
          {pickedRemote.value}
        </span>; searches started{" "}
        <span data-e2e="palette-remote-searches">{searches.value}</span>; answered{" "}
        <span data-e2e="palette-remote-answered">{answered.value}</span>; aborted{" "}
        <span data-e2e="palette-remote-aborted">
          {aborted.value.map((stale) => `“${stale}”`).join(", ") || "none"}
        </span>; component{" "}
        <span data-e2e="palette-forgiving-picked">{pickedForgiving.value}</span>; theme{" "}
        <span data-e2e="palette-commands-theme">{theme.value}</span>; ran{" "}
        <span ref={log} tabIndex={-1} data-e2e="palette-commands-ran">{ran.value}</span>. One letter
        answers slowly, longer queries quickly. Type “slow” to keep “Searching…” above the last
        results. On a phone the label sits on the field’s lower edge. “dragon” finds a long name,
        and “boom” fails. The field above opens on “combobx”; try “ещфые” or “календарь”. In the
        commands, Ctrl+Shift+P opens them, “Commands only” opens them with “{">"}” typed, which
        lists only commands, Tab enters Account or Add a task, Backspace goes back, PageDown jumps a
        group, and Ctrl+Enter picks the alternative way. “dark” pins Theme as the best match. The
        “Recent picks” palette remembers its picks across reloads and lists them on the empty query.
        “Long list” holds 120 invoices, so a line under its list says how many it shows; Tab on
        Invoice 1001 enters its 60 lines.
      </DemoNote>
      <DemoNote e2e="palette-early-picked">
        The notes palette picked <span data-e2e="palette-early-picked">{pickedEarly.value}</span>
        {" "}
        after <span data-e2e="palette-early-answered">{answeredEarly.value}</span>{" "}
        answers. It lists its commands at once and the notes 1.5 s later, above them; the
        highlighted row stays on its option as the notes land. A query ending in “!” gets notes
        only, and one ending in “?” fails.
      </DemoNote>
    </Stack>
  )
}
