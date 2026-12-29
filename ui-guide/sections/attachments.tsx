/**
 * The `AttachmentList` card: the files of one record in every state a row can be in, with the
 * `FileInput` button that adds to them, as a note editor draws its attachments.
 */

import {
  type AttachmentItem,
  AttachmentList,
  Button,
  FileInput,
  type FileRejection,
  Stack,
} from "@spy4x/preact-ui"
import { batch, useSignal } from "@preact/signals"
import { useEffect, useRef } from "preact/hooks"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { DemoFragment } from "../registry.ts"

/** A flat picture of `width` by `height` in one colour, so the card needs no image files. */
function picture(fill: string, width: number, height: number): string {
  return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}'%3E%3Crect width='${width}' height='${height}' fill='%23${fill}'/%3E%3C/svg%3E`
}

const KB = 1024
const MB = 1024 * KB

/**
 * One file in each state, and two ready images so the lightbox has a next one. Fixed version 7
 * UUIDs rather than fresh ones, so every render and screenshot is identical.
 */
const START: readonly AttachmentItem[] = [
  {
    id: "019a1f2e-7000-7a10-8b2c-3d4e5f607001",
    name: "tickets.png",
    size: 820 * KB,
    type: "image/png",
    status: "ready",
    thumbnailSrc: picture("0d9488", 80, 80),
    src: picture("0d9488", 640, 400),
    detail: "Maya Chen",
    link: { label: "View Lightbox example", href: "#/display/lightbox" },
  },
  {
    id: "019a1f2e-7001-7a10-8b2c-3d4e5f607002",
    name: "booking-confirmation-hotel-ribeira-porto-three-nights.pdf",
    size: 1.4 * MB,
    type: "application/pdf",
    status: "ready",
  },
  {
    id: "019a1f2e-7002-7a10-8b2c-3d4e5f607003",
    name: "map.jpg",
    size: 1.1 * MB,
    type: "image/jpeg",
    status: "uploading",
    progress: 70,
  },
  {
    id: "019a1f2e-7003-7a10-8b2c-3d4e5f607004",
    name: "receipt.pdf",
    size: 96 * KB,
    type: "application/pdf",
    status: "waiting",
  },
  {
    id: "019a1f2e-7004-7a10-8b2c-3d4e5f607005",
    name: "invoice.pdf",
    size: 210 * KB,
    type: "application/pdf",
    status: "checking",
  },
  {
    id: "019a1f2e-7005-7a10-8b2c-3d4e5f607006",
    name: "scan.pdf",
    size: 640 * KB,
    type: "application/pdf",
    status: "failed",
  },
  {
    id: "019a1f2e-7006-7a10-8b2c-3d4e5f607007",
    name: "beach.jpg",
    size: 1.8 * MB,
    type: "image/jpeg",
    status: "ready",
    thumbnailSrc: picture("ea580c", 80, 80),
    src: picture("ea580c", 640, 400),
  },
]

/** Words for what the card's own handlers did, so a check can read them. */
function said(reasons: readonly FileRejection[]): string {
  return reasons.map((r) => `${r.file.name} (${r.reason})`).join(", ")
}

/** Build a waiting attachment row with a fresh version 7 UUID when the demo adds a file. */
export function waitingAttachment(file: Pick<File, "name" | "size" | "type">): AttachmentItem {
  return {
    id: uuidV7(),
    name: file.name,
    size: file.size,
    type: file.type,
    status: "waiting",
  }
}

/**
 * The list with every callback wired to local state, as an app wires them to its store. A removal
 * runs for 300 ms with `removingId` set, so focus moves to the next row's action when the row goes;
 * Retry checks for 600 ms and then the file is ready. "Attach files" adds each choice as waiting.
 */
function AttachmentListDemo() {
  const items = useSignal<readonly AttachmentItem[]>(START)
  const removing = useSignal<string | null>(null)
  const last = useSignal("none")
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const later = (ms: number, run: () => void) => timers.current.push(setTimeout(run, ms))
  const patch = (id: string, change: Partial<AttachmentItem>) =>
    items.value = items.value.map((item) => item.id === id ? { ...item, ...change } : item)

  const remove = (item: AttachmentItem) => {
    removing.value = item.id
    later(300, () =>
      batch(() => {
        items.value = items.value.filter((candidate) => candidate.id !== item.id)
        removing.value = null
        last.value = `removed ${item.name}`
      }))
  }

  return (
    <Stack gap="sm">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm font-medium text-foreground">
          Attachments <span class="font-normal text-muted">{items.value.length} of 10</span>
        </p>
        <FileInput
          id="guide-attachments-attach"
          appearance="button"
          label="Attach files"
          accept="image/png,image/jpeg,application/pdf"
          maxSize={2 * MB}
          multiple
          onFiles={(files) => {
            items.value = [...items.value, ...files.map(waitingAttachment)]
            last.value = `attached ${files.map((file) => file.name).join(", ")}`
          }}
          onReject={(reasons) => last.value = `refused ${said(reasons)}`}
        />
      </div>
      <AttachmentList
        id="guide-attachments"
        items={items.value}
        removingId={removing.value}
        focusAfterLast={() => document.getElementById("guide-attachments-attach")}
        onDownload={(item) => last.value = `downloaded ${item.name}`}
        onRemove={remove}
        onCancel={remove}
        onRetry={(item) => {
          patch(item.id, { status: "checking" })
          later(600, () => {
            patch(item.id, { status: "ready" })
            last.value = `retried ${item.name}`
          })
        }}
      />
      <div class="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            patch("019a1f2e-7002-7a10-8b2c-3d4e5f607003", {
              status: "failed",
              error: "Connection lost.",
            })
            last.value = "failed map.jpg"
          }}
        >
          Simulate failed upload
        </Button>
        <p class="text-xs text-muted" data-e2e="attachments-last">Last action: {last.value}</p>
      </div>
    </Stack>
  )
}

/** The guide's card for `AttachmentList`. */
export const attachmentDemos = {
  AttachmentList: {
    summary:
      "The files attached to a record, each uploading, waiting, checking, failed or ready, with a menu per file and images that open in a lightbox.",
    wide: true,
    props: [
      { name: "id", type: "string", description: "Prefix of the rows' element ids." },
      {
        name: "items",
        type: "AttachmentItem[]",
        description:
          "The files: `id`, `name`, `size`, `type`, `status`, `progress`, `thumbnailSrc`, `src`, `detail`, `error`. A ready file can add a menu `link` with `label`, `href` and optional `navigate`.",
      },
      {
        name: "onDownload / onRemove",
        type: "(item) => void",
        description: "Each callback adds its action to every ready file's menu.",
      },
      {
        name: "onCancel / onRetry",
        type: "(item) => void",
        description: "Cancel while uploading, Retry once failed; left out, no button.",
      },
      {
        name: "removingId / focusAfterLast",
        type: "string | null / () => HTMLElement",
        description:
          "The removal running, so focus moves to the next row; where it goes after the last.",
      },
      {
        name: "labels",
        type: "Partial<AttachmentListLabels>",
        description: "Every word it shows, English by default.",
      },
    ],
    snippet: `<AttachmentList
  id="note-files"
  items={[
    { id: "019a1f2e-7000-7a10-8b2c-3d4e5f607001", name: "tickets.png", size: 839680,
      type: "image/png", status: "ready", thumbnailSrc: thumb, src: full,
      link: { label: "View Lightbox example", href: "#/display/lightbox" } },
    { id: "019a1f2e-7002-7a10-8b2c-3d4e5f607003", name: "map.jpg", size: 1153434,
      type: "image/jpeg", status: "uploading", progress: 70 },
  ]}
  removingId={removingId}
  onDownload={download}
  onRemove={confirmRemove}
  onCancel={cancel}
  onRetry={retry}
/>`,
    render: () => <AttachmentListDemo />,
  },
} satisfies DemoFragment
