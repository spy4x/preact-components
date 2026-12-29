import { IconDocument, IconImage, IconXMark } from "@spy4x/preact-icons"
import { useSignal } from "@preact/signals"
import type { Translator } from "@spy4x/platform/universal/i18n"
import type { JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { formatBytes } from "@spy4x/platform/universal/format-number"
import { Button, buttonClasses } from "./button.tsx"
import { Card } from "./card.tsx"
import { DropdownItem } from "./dropdown.tsx"
import { ENGLISH, type LabelParams, labelsFrom, translate, type UiKey, useT } from "./i18n.tsx"
import { describedImages, Lightbox, type LightboxImage, type LightboxProps } from "./lightbox.tsx"
import { MoreMenu } from "./page-header.tsx"
import { Progress } from "./progress.tsx"
import { TOUCH_TARGET } from "./touch-target.ts"
import { useFocusAfterRemoval, useFocusFallback } from "./use-focus-after-removal.ts"
import { viewedIndex } from "./attachment-viewing.ts"

/**
 * Where one file of an {@link AttachmentList} stands: `"uploading"` (bytes on the way),
 * `"waiting"` (queued, such as offline or before its record exists), `"checking"` (uploaded, the
 * server is still confirming it), `"failed"` and `"ready"`.
 */
export type AttachmentStatus = "uploading" | "waiting" | "checking" | "failed" | "ready"

/** One file of an {@link AttachmentList}. */
export interface AttachmentItem {
  /** Stable id of the file, the row's key. */
  id: string
  /** The file's name, the row's title. */
  name: string
  /** Size in bytes, shown through `formatBytes`. */
  size: number
  /** MIME type. An `image/*` type makes the row an image: it opens in the lightbox. */
  type?: string
  /** Where the file stands. */
  status: AttachmentStatus
  /**
   * Upload progress from 0 to 100, read while `status` is `"uploading"`. Left out, the bar is
   * indeterminate.
   */
  progress?: number
  /** A small image for the 40 px tile. Left out, or failing to load, the tile shows an icon. */
  thumbnailSrc?: string
  /** The full image the lightbox shows. An image without it does not open. */
  src?: string
  /** Extra text after the kind and size on the meta line, such as who added the file. */
  detail?: string
  /**
   * A related page in the ready file's menu. Plain same-origin clicks use `navigate` when supplied.
   */
  link?: { label: string; href: string; navigate?: (href: string) => void }
  /**
   * A message in the danger tone under the name, in any state. A failed row without one shows
   * `labels.failed`.
   */
  error?: string
}

/** The words an {@link AttachmentList} shows. */
export interface AttachmentListLabels {
  /** Accessible name of the list. Default: `"Attachments"`. */
  list: string
  /** The kind word on the meta line. Default: `"Image"`, `"PDF"` or `"File"` by MIME type. */
  kind: (item: AttachmentItem) => string
  /**
   * The meta line while uploading. Default: `"Uploading, 45%"`, or `"Uploading"` with no progress.
   */
  uploading: (percent: number | undefined) => string
  /** The meta line while waiting. Default: `"Waiting to upload"`. */
  waiting: string
  /** The meta line while checking. Default: `"Checking…"`. */
  checking: string
  /** The danger line of a failed row without its own `error`. Default: `"Upload failed."`. */
  failed: string
  /** The retry button's text. Default: `"Retry"`. */
  retry: string
  /** Accessible name of the retry button. Default: `"Retry scan.pdf"`. */
  retryFile: (name: string) => string
  /** Accessible name of the progress bar while uploading. Default: `"Uploading scan.pdf"`. */
  progress: (name: string) => string
  /** Accessible name of the progress bar while checking. Default: `"Checking scan.pdf"`. */
  checkingProgress: (name: string) => string
  /** Accessible name of a ready image's open button. Default: `"Open tickets.png"`. */
  open: (name: string) => string
  /** Accessible name of a ready file's download button. Default: `"Download scan.pdf"`. */
  downloadFile: (name: string) => string
  /**
   * Accessible name of the cancel button while uploading. Default: `"Stop uploading scan.pdf"`.
   */
  cancel: (name: string) => string
  /**
   * Accessible name of the remove button of a waiting or failed row. Default: `"Remove scan.pdf"`.
   */
  remove: (name: string) => string
  /** Accessible name of a ready row's menu. Default: `"Actions for scan.pdf"`. */
  actions: (name: string) => string
  /** The menu item that downloads. Default: `"Download"`. */
  download: string
  /** The menu item that removes. Default: `"Remove"`. */
  removeItem: string
  /**
   * Announced when a file transitions to `"ready"`. Default: `"{name} uploaded."`.
   */
  uploaded?: (name: string) => string
  /**
   * Announced when a file becomes `"failed"`. Default: `"{name}: {reason}"`, using `item.error`
   * or `labels.failed`.
   */
  uploadFailed?: (name: string, reason: string) => string
}

/**
 * The words {@link AttachmentList} shows by default, through `translator`: the catalog's when it
 * has them, else English. `kind` and `uploading` pick one of several messages, so they are built
 * here; every other field is a plain message the component looks up by its `AttachmentList.<field>`
 * key.
 *
 * @param translator The translator to read the messages from.
 */
function defaultLabels(translator: Translator<string>): Required<AttachmentListLabels> {
  const t = (key: UiKey, english: string, values?: Record<string, string | number>) =>
    translate(translator, key, english, values)
  return {
    list: "Attachments",
    kind: (item) =>
      isImage(item)
        ? t("AttachmentList.kindImage", "Image")
        : item.type === "application/pdf"
        ? t("AttachmentList.kindPdf", "PDF")
        : t("AttachmentList.kindFile", "File"),
    uploading: (percent) => {
      if (percent === undefined) return t("AttachmentList.uploadingUnknown", "Uploading")
      const rounded = Math.round(clampPercent(percent))
      return t("AttachmentList.uploading", `Uploading, ${rounded}%`, { percent: rounded })
    },
    waiting: "Waiting to upload",
    checking: "Checking…",
    failed: "Upload failed.",
    retry: "Retry",
    retryFile: (name) => `Retry ${name}`,
    progress: (name) => `Uploading ${name}`,
    checkingProgress: (name) => `Checking ${name}`,
    open: (name) => `Open ${name}`,
    downloadFile: (name) => `Download ${name}`,
    cancel: (name) => `Stop uploading ${name}`,
    remove: (name) => `Remove ${name}`,
    actions: (name) => `Actions for ${name}`,
    download: "Download",
    removeItem: "Remove",
    uploaded: (name) => `${name} uploaded.`,
    uploadFailed: (name, reason) => `${name}: ${reason}`,
  }
}

/** The fields of {@link AttachmentListLabels} whose message names the file. */
const NAMED: LabelParams<Required<AttachmentListLabels>> = {
  retryFile: ["name"],
  progress: ["name"],
  checkingProgress: ["name"],
  open: ["name"],
  downloadFile: ["name"],
  cancel: ["name"],
  remove: ["name"],
  actions: ["name"],
  uploaded: ["name"],
  uploadFailed: ["name", "reason"],
}

/** The English words {@link AttachmentList} shows when the caller passes none and no catalog. */
export const ATTACHMENT_LIST_LABELS: AttachmentListLabels = defaultLabels(ENGLISH)

/** Props of {@link AttachmentList}. */
export interface AttachmentListProps {
  /** Prefix of the rows' element ids. Required and not generated, as `Field`'s `id` is. */
  id: string
  /**
   * The files, in the order shown. When empty, only the hidden status live region renders, so the
   * caller draws its own empty state.
   */
  items: readonly AttachmentItem[]
  /** Downloads a ready file. Left out, a ready file has no download. */
  onDownload?: (item: AttachmentItem) => void
  /**
   * Removes a file: a ready one from its menu, a waiting or failed one from its button. Left out,
   * the list is read-only.
   */
  onRemove?: (item: AttachmentItem) => void
  /** Cancels an upload. Left out, an uploading row has no button. */
  onCancel?: (item: AttachmentItem) => void
  /** Starts a failed upload again. Left out, a failed row has no Retry. */
  onRetry?: (item: AttachmentItem) => void
  /**
   * The id of the file whose removal is running, else `null`. When that row leaves `items`, focus
   * moves to the next row's action, else the one before, else `focusAfterLast()`.
   */
  removingId?: string | null
  /** Where focus goes when the last file was removed, such as the "Attach files" button. */
  focusAfterLast?: () => HTMLElement | null | undefined
  /** The words shown; see {@link ATTACHMENT_LIST_LABELS}. */
  labels?: Partial<AttachmentListLabels>
  /** The lightbox's own words. */
  lightboxLabels?: Pick<
    LightboxProps,
    "label" | "closeLabel" | "previousLabel" | "nextLabel" | "counterLabel"
  >
  /** Utilities on the card. */
  class?: string
}

/** Whether the item is an image by its MIME type. */
function isImage(item: AttachmentItem): boolean {
  return item.type?.toLowerCase().startsWith("image/") ?? false
}

/** Keeps a percentage inside 0 to 100; anything not a number is 0. */
function clampPercent(percent: number): number {
  return Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0
}

/** The row's control that takes focus after a removal: its action, else its first control. */
function rowAction(row: Element): HTMLElement | null {
  return row.querySelector<HTMLElement>(
    "[data-attachment-action], [data-attachment-action-wrap] button",
  ) ??
    row.querySelector<HTMLElement>("button:not([disabled]), a[href]")
}

/**
 * The images of `items` the lightbox can show, in order: ready images with a `src`, named by
 * their file name. Exported so a caller's index and the list's own agree.
 *
 * @param items The list's files.
 */
export function attachmentImages(
  items: readonly AttachmentItem[],
): (LightboxImage & { id: string })[] {
  return describedImages(
    items.filter((item) => item.status === "ready" && isImage(item) && item.src)
      .map((item) => ({ id: item.id, src: item.src as string, alt: item.name })),
  )
}

/**
 * Builds the polite status message for {@link AttachmentList} after its items change.
 * Announces files that became `"failed"` (including newly added failed files) and existing files
 * that finished and became `"ready"`, joined in item order. Returns `""` when a previously failed
 * file is no longer failed and no other message fires, so a retry failure with the same reason
 * re-announces. Returns `null` on unchanged statuses or progress ticks, leaving the current
 * live-region text intact.
 *
 * @param previous Each file's status after the previous commit.
 * @param items The list's current files, in display order.
 * @param words Resolved `failed`, `uploaded`, and `uploadFailed` strings.
 */
export function attachmentAnnouncement(
  previous: ReadonlyMap<string, AttachmentStatus>,
  items: readonly AttachmentItem[],
  words: Pick<AttachmentListLabels, "failed"> & {
    uploaded: (name: string) => string
    uploadFailed: (name: string, reason: string) => string
  },
): string | null {
  const messages: string[] = []
  const current = new Map<string, AttachmentStatus>()
  for (const item of items) {
    current.set(item.id, item.status)
    const before = previous.get(item.id)
    if (item.status === "failed" && before !== "failed") {
      messages.push(words.uploadFailed(item.name, item.error ?? words.failed))
    } else if (item.status === "ready" && before !== undefined && before !== "ready") {
      messages.push(words.uploaded(item.name))
    }
  }
  if (messages.length > 0) return messages.join(" ")
  for (const [id, status] of previous) {
    if (status === "failed" && current.get(id) !== "failed") return ""
  }
  return null
}

/**
 * The files attached to a record: one row each with a thumbnail or a file icon, the name, its kind
 * and size, and what it is doing — uploading with a bar, waiting, checking, failed with Retry, or
 * ready with a menu (Download, an optional link, Remove). A ready image opens in
 * {@link Lightbox}, which pages through every ready image of the list. A ready file's name
 * downloads it.
 *
 * Pure: it uploads, downloads and removes nothing itself. Each omitted callback removes its
 * control, so a read-only page passes only `onDownload`. Ask
 * before a removal in the caller (`ConfirmDialog`) and pass `removingId` while it runs, so focus
 * lands on the next row instead of the page's body.
 *
 * The list is a `<ul>` named by `labels.list`. A visually hidden polite status region is always
 * rendered, even when `items` is empty, and announces completed and failed uploads after the
 * initial render (never progress ticks). Each row has at most two tab stops: the open or download
 * button (thumbnail, name and meta line in one target, described by the meta line) and the row's
 * action. Every icon-only button is named after the file. The only state it keeps is whether the
 * lightbox is open and on which image, and the latest announcement.
 *
 * @param props See {@link AttachmentListProps}.
 */
export function AttachmentList({
  id,
  items,
  onDownload,
  onRemove,
  onCancel,
  onRetry,
  removingId,
  focusAfterLast,
  labels,
  lightboxLabels,
  class: className,
}: AttachmentListProps): JSX.Element {
  const translator = useT()
  const words = labelsFrom<Required<AttachmentListLabels>>(
    translator,
    "AttachmentList",
    defaultLabels(translator),
    labels,
    NAMED,
  )
  const list = useRef<HTMLUListElement>(null)
  const announcement = useSignal("")
  const previousStatuses = useRef<Map<string, AttachmentStatus> | null>(null)
  // The viewed image's id, never its position, so the lightbox stays on that image when the list
  // changes while it is open.
  const viewing = useSignal<string | null>(null)
  const images = attachmentImages(items)
  const index = viewedIndex(images, viewing.value)
  // The viewed image left the list's images, so the lightbox closes. Its opener has gone with it,
  // so focus goes where it goes after a removal, or into the row when the file stayed.
  const lost = index === null ? viewing.value : null
  useFocusAfterRemoval(list, items.map((item) => item.id), removingId ?? lost, {
    target: rowAction,
    fallback: focusAfterLast,
  })
  useEffect(() => {
    if (lost === null) return
    viewing.value = null
    const row = list.current?.children[items.findIndex((item) => item.id === lost)]
    if (row instanceof HTMLElement) (row.querySelector<HTMLElement>(ROW_CONTROLS) ?? row).focus()
  }, [lost])
  useEffect(() => {
    const next = new Map(items.map((item) => [item.id, item.status]))
    if (previousStatuses.current !== null) {
      const message = attachmentAnnouncement(previousStatuses.current, items, words)
      if (message !== null) announcement.value = message
    }
    previousStatuses.current = next
  })

  return (
    <>
      <p
        class="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-e2e="attachment-list-status"
      >
        {announcement.value}
      </p>
      {items.length > 0 && (
        <Card class={className}>
          <ul ref={list} aria-label={words.list} class="divide-y divide-subtle">
            {items.map((item) => {
              const metaId = `${id}-${item.id}-meta`
              const opens = images.some((image) => image.id === item.id)
              const downloads = !opens && item.status === "ready" && onDownload !== undefined &&
                !isImage(item)
              return (
                <Row
                  key={item.id}
                  item={item}
                  words={words}
                  metaId={metaId}
                  label={opens
                    ? words.open(item.name)
                    : downloads
                    ? words.downloadFile(item.name)
                    : undefined}
                  onPress={() => opens ? viewing.value = item.id : onDownload?.(item)}
                  onDownload={onDownload}
                  onRemove={onRemove}
                  onCancel={onCancel}
                  onRetry={onRetry}
                />
              )
            })}
          </ul>
          {images.length > 0 && (
            <Lightbox
              {...lightboxLabels}
              images={images}
              index={index ?? 0}
              open={index !== null}
              onClose={() => viewing.value = null}
              onIndexChange={(next) => viewing.value = images[next]?.id ?? null}
            />
          )}
        </Card>
      )}
    </>
  )
}

/** The controls a row's focus can land on, in the order Tab reaches them. */
const ROW_CONTROLS = "button:not([disabled]), a[href]"

/**
 * One row. When the control that holds focus goes because the row changed state (Retry gives
 * way to "Checking…", Cancel to a finished upload), focus stays in the row: on its first control,
 * else on the row itself, and from there on to its first control once it has one again. A row
 * that leaves the list is `useFocusAfterRemoval`'s, in the list.
 */
function Row(
  { item, words, metaId, label, onPress, ...actions }:
    & { item: AttachmentItem; words: AttachmentListLabels; metaId: string }
    & { label: string | undefined; onPress: () => void }
    & Pick<AttachmentListProps, "onDownload" | "onRemove" | "onCancel" | "onRetry">,
): JSX.Element {
  const row = useRef<HTMLLIElement>(null)
  const firstControl = () => row.current?.querySelector<HTMLElement>(ROW_CONTROLS) ?? row.current
  useFocusFallback(row, firstControl)
  useEffect(() => {
    const element = row.current
    if (element === null || element.ownerDocument.activeElement !== element) return
    element.querySelector<HTMLElement>(ROW_CONTROLS)?.focus()
  }, [item.status])
  const body = <RowBody item={item} words={words} metaId={metaId} />
  return (
    <li
      ref={row}
      tabIndex={-1}
      data-e2e="attachment-row"
      data-status={item.status}
      class="flex min-h-14 items-center gap-3 px-4 py-3 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus sm:px-6"
    >
      {label !== undefined
        ? (
          <button
            type="button"
            class="flex min-w-0 flex-1 items-center gap-3 rounded-md text-start focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus"
            aria-label={label}
            aria-describedby={item.error === undefined ? metaId : `${metaId} ${metaId}-error`}
            onClick={onPress}
          >
            {body}
          </button>
        )
        : <div class="flex min-w-0 flex-1 items-center gap-3">{body}</div>}
      <RowAction item={item} words={words} {...actions} />
    </li>
  )
}

/** The tile, the name and the meta line of one row. */
function RowBody(
  { item, words, metaId }: { item: AttachmentItem; words: AttachmentListLabels; metaId: string },
): JSX.Element {
  const Icon = isImage(item) ? IconImage : IconDocument
  const language = useT().language
  const meta = item.status === "uploading"
    ? words.uploading(item.progress)
    : item.status === "waiting"
    ? words.waiting
    : item.status === "checking"
    ? words.checking
    : [words.kind(item), formatBytes(item.size, language), item.detail].filter(Boolean).join(" · ")
  const error = item.error ?? (item.status === "failed" ? words.failed : undefined)
  // A thumbnail that failed to load gives way to the icon; a new `thumbnailSrc` gets its own try.
  const [brokenSrc, setBrokenSrc] = useState<string>()
  const thumbnail = useRef<HTMLImageElement>(null)
  // A server-rendered thumbnail can fail before the bundle attaches `onError`; the browser has then
  // finished with it and drawn nothing. A lazy one that has not started loading is not complete.
  useEffect(() => {
    const img = thumbnail.current
    if (img?.complete && img.naturalWidth === 0) setBrokenSrc(item.thumbnailSrc)
  }, [item.thumbnailSrc])
  return (
    <>
      {item.thumbnailSrc && item.thumbnailSrc !== brokenSrc
        ? (
          <img
            ref={thumbnail}
            src={item.thumbnailSrc}
            alt=""
            class="size-10 shrink-0 rounded-md object-cover"
            loading="lazy"
            onError={() => setBrokenSrc(item.thumbnailSrc)}
          />
        )
        : (
          <span
            data-e2e="attachment-icon"
            class="flex size-10 shrink-0 items-center justify-center rounded-md bg-hover text-muted"
          >
            <Icon class="size-5" aria-hidden="true" />
          </span>
        )}
      <span class="flex min-w-0 flex-1 flex-col gap-1">
        <span
          class="line-clamp-2 text-sm font-medium wrap-anywhere text-foreground"
          title={item.name}
        >
          {item.name}
        </span>
        {(item.status === "uploading" || item.status === "checking") && (
          <Progress
            value={item.status === "uploading" && item.progress !== undefined
              ? clampPercent(item.progress)
              : null}
            showValue={false}
            ariaLabel={item.status === "uploading"
              ? words.progress(item.name)
              : words.checkingProgress(item.name)}
          />
        )}
        {item.status !== "failed" && (
          <span id={metaId} class="text-xs text-muted">
            {meta}
          </span>
        )}
        {error !== undefined && (
          <span
            id={item.status === "failed" ? metaId : `${metaId}-error`}
            class="text-xs text-danger"
          >
            {error}
          </span>
        )}
      </span>
    </>
  )
}

/** The control at the right of one row, by its state. */
function RowAction(
  { item, words, onDownload, onRemove, onCancel, onRetry }:
    & { item: AttachmentItem; words: AttachmentListLabels }
    & Pick<AttachmentListProps, "onDownload" | "onRemove" | "onCancel" | "onRetry">,
): JSX.Element | null {
  const iconButton = (label: string, onClick: () => void) => (
    <button
      type="button"
      data-attachment-action=""
      class={buttonClasses("icon", "md", TOUCH_TARGET)}
      aria-label={label}
      onClick={onClick}
    >
      <IconXMark class="size-5" aria-hidden="true" />
    </button>
  )
  if (item.status === "uploading") {
    return onCancel ? iconButton(words.cancel(item.name), () => onCancel(item)) : null
  }
  if (item.status === "waiting") {
    return onRemove ? iconButton(words.remove(item.name), () => onRemove(item)) : null
  }
  if (item.status === "failed") {
    if (!onRetry && !onRemove) return null
    return (
      <span class="flex shrink-0 items-center gap-1">
        {onRetry && (
          <Button
            variant="secondary"
            size="sm"
            class={TOUCH_TARGET}
            data-attachment-action=""
            aria-label={words.retryFile(item.name)}
            onClick={() => onRetry(item)}
          >
            {words.retry}
          </Button>
        )}
        {onRemove && iconButton(words.remove(item.name), () => onRemove(item))}
      </span>
    )
  }
  if (item.status === "ready" && (onDownload || item.link || onRemove)) {
    return (
      <span class="shrink-0" data-attachment-action-wrap="">
        <MoreMenu label={words.actions(item.name)} dataE2E="attachment-actions">
          {onDownload && (
            <DropdownItem onClick={() => onDownload(item)}>{words.download}</DropdownItem>
          )}
          {item.link && (
            <DropdownItem href={item.link.href} navigate={item.link.navigate}>
              {item.link.label}
            </DropdownItem>
          )}
          {onRemove && (
            <DropdownItem danger onClick={() => onRemove(item)}>{words.removeItem}</DropdownItem>
          )}
        </MoreMenu>
      </span>
    )
  }
  return null
}
