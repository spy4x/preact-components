import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { ComponentChildren } from "preact"
import { render } from "preact-render-to-string"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import en from "./i18n/en.ts"
import ru from "./i18n/ru.ts"
import { I18nContext } from "./i18n.tsx"
import {
  ATTACHMENT_LIST_LABELS,
  attachmentAnnouncement,
  attachmentImages,
  type AttachmentItem,
  AttachmentList,
  type AttachmentStatus,
} from "./attachment-list.tsx"
import { viewedIndex } from "./attachment-viewing.ts"

const image: AttachmentItem = {
  id: "a1",
  name: "tickets.png",
  size: 820 * 1024,
  type: "image/png",
  status: "ready",
  thumbnailSrc: "thumb.png",
  src: "full.png",
  detail: "Maya Chen",
}
const pdf: AttachmentItem = {
  id: "a2",
  name: "scan.pdf",
  size: 1.5 * 1024 * 1024,
  type: "application/pdf",
  status: "ready",
}
const noop = () => {}

/** The markup of one row, found by the file's name. */
function row(html: string, name: string): string {
  const rows = html.split("<li").slice(1)
  const found = rows.find((candidate) => candidate.includes(`>${name}<`))
  if (found === undefined) throw new Error(`no row for ${name}`)
  return found
}

describe("AttachmentList", () => {
  it("renders only an empty polite status region for no files, so the caller draws its own empty state", () => {
    const html = render(<AttachmentList id="files" items={[]} />)
    expect(html).not.toContain("<ul")
    expect(html).not.toContain("<li")
    expect(html).toBe(
      '<p class="sr-only" role="status" aria-live="polite" aria-atomic="true" data-e2e="attachment-list-status"></p>',
    )
  })

  it("renders an empty live region on initial render even when items are already ready or failed", () => {
    const html = render(
      <AttachmentList id="files" items={[image, { ...pdf, status: "failed" }]} />,
    )
    expect(html).toContain(
      '<p class="sr-only" role="status" aria-live="polite" aria-atomic="true" data-e2e="attachment-list-status"></p>',
    )
  })

  it("is a list named Attachments, one item per file, and takes a list name override", () => {
    const html = render(<AttachmentList id="files" items={[image, pdf]} />)
    const renamed = render(
      <AttachmentList id="files" items={[image]} labels={{ list: "Pièces jointes" }} />,
    )

    expect(html).toContain('<ul aria-label="Attachments"')
    expect(html.match(/<li\b/g)?.length).toBe(2)
    expect(renamed).toContain('aria-label="Pièces jointes"')
  })

  it("shows the kind, size and detail of a ready file on its meta line", () => {
    const html = render(<AttachmentList id="files" items={[image, pdf]} />)

    expect(row(html, "tickets.png")).toContain("Image · 820 KB · Maya Chen")
    expect(row(html, "scan.pdf")).toContain("PDF · 1.5 MB")
  })

  it("puts the whole file name in a title, so a name cut to two lines can be read in full", () => {
    const html = render(<AttachmentList id="files" items={[pdf]} />)

    expect(html).toMatch(/<span[^>]*title="scan.pdf"[^>]*>scan.pdf<\/span>/)
  })

  it("lets a row hold focus without being a tab stop, so focus can stay when its control goes", () => {
    const html = render(<AttachmentList id="files" items={[pdf]} />)

    expect(html).toMatch(/<li[^>]*tabindex="-1"/)
  })

  it("draws the thumbnail with an empty alt, and an icon tile for a file without one", () => {
    const html = render(<AttachmentList id="files" items={[image, pdf]} />)

    expect(row(html, "tickets.png")).toMatch(/<img[^>]*src="thumb.png"/)
    expect(row(html, "tickets.png")).toMatch(/<img[^>]*\salt(=""|\s|\/)/)
    expect(row(html, "tickets.png")).not.toContain('data-e2e="attachment-icon"')
    expect(row(html, "scan.pdf")).not.toContain("<img")
    expect(row(html, "scan.pdf")).toMatch(/<span[^>]*data-e2e="attachment-icon"[^>]*><svg\b/)
  })

  it("makes a ready image a button that opens it, described by its meta line", () => {
    const html = render(<AttachmentList id="files" items={[image]} />)

    expect(row(html, "tickets.png")).toMatch(
      /<button type="button"[^>]*aria-label="Open tickets.png"[^>]*aria-describedby="files-a1-meta"/,
    )
    expect(row(html, "tickets.png")).toContain('id="files-a1-meta"')
  })

  it("makes a ready file's name download it only when onDownload is given", () => {
    const withDownload = render(<AttachmentList id="files" items={[pdf]} onDownload={noop} />)
    const without = render(<AttachmentList id="files" items={[pdf]} />)

    expect(withDownload).toContain('aria-label="Download scan.pdf"')
    expect(without).not.toContain("<button")
  })

  it("gives a ready row a menu named after the file, and none on a read-only list", () => {
    const editable = render(
      <AttachmentList id="files" items={[pdf]} onDownload={noop} onRemove={noop} />,
    )
    const readOnly = render(<AttachmentList id="files" items={[image]} />)

    expect(editable).toContain('aria-label="Actions for scan.pdf"')
    expect(readOnly).not.toContain("Actions for")
  })

  const link = { label: "View details", href: "/details" }

  it("opens a menu for a link alone and leaves an unlinked neighbour without a menu", () => {
    const html = render(<AttachmentList id="files" items={[{ ...image, link }, pdf]} />)

    expect(row(html, image.name)).toContain('aria-label="Actions for tickets.png"')
    expect(row(html, image.name)).toMatch(/<a [^>]*href="\/details"[^>]*>View details<\/a>/)
    expect(row(html, pdf.name)).not.toContain("Actions for")
  })

  it("puts the file's link between Download and Remove only on its own row", () => {
    const html = render(
      <AttachmentList
        id="files"
        items={[image, { ...pdf, link }]}
        onDownload={noop}
        onRemove={noop}
      />,
    )

    expect(row(html, pdf.name)).toMatch(/>Download<.*>View details<.*>Remove</)
    expect(row(html, image.name)).not.toContain("<a ")
  })

  it("ignores the link until the file is ready", () => {
    for (const status of ["uploading", "waiting", "checking", "failed"] as const) {
      const html = render(<AttachmentList id="files" items={[{ ...pdf, status, link }]} />)
      expect(html).not.toContain("Actions for")
    }
  })

  it("shows an upload's progress as a named bar and a percentage, with a cancel button", () => {
    const html = render(
      <AttachmentList
        id="files"
        items={[{ ...pdf, status: "uploading", progress: 45.4 }]}
        onCancel={noop}
      />,
    )

    expect(html).toContain('role="progressbar"')
    expect(html).toContain('aria-label="Uploading scan.pdf"')
    expect(html).toContain('aria-valuenow="45.4"')
    expect(html).toContain("Uploading, 45%")
    expect(html).toContain('aria-label="Stop uploading scan.pdf"')
    expect(html).not.toContain("PDF · 1.5 MB")
  })

  it("shows a waiting file with its remove button and no bar", () => {
    const html = render(
      <AttachmentList id="files" items={[{ ...pdf, status: "waiting" }]} onRemove={noop} />,
    )

    expect(html).toContain("Waiting to upload")
    expect(html).toContain('aria-label="Remove scan.pdf"')
    expect(html).not.toContain('role="progressbar"')
  })

  it("shows a check in progress with an indeterminate bar and no action", () => {
    const html = render(
      <AttachmentList
        id="files"
        items={[{ ...pdf, status: "checking" }]}
        onRemove={noop}
        onCancel={noop}
      />,
    )

    expect(html).toContain("Checking…")
    expect(html).toContain('role="progressbar"')
    expect(html).not.toContain("aria-valuenow")
    expect(html).not.toContain("<button")
  })

  it("names the checking bar Checking, not Uploading, and takes an override", () => {
    const item: AttachmentItem = { ...pdf, status: "checking" }
    const html = render(<AttachmentList id="files" items={[item]} />)
    const renamed = render(
      <AttachmentList
        id="files"
        items={[item]}
        labels={{ checkingProgress: (name) => `Vérification de ${name}` }}
      />,
    )

    expect(html).toContain('aria-label="Checking scan.pdf"')
    expect(html).not.toContain("Uploading scan.pdf")
    expect(renamed).toContain('aria-label="Vérification de scan.pdf"')
  })

  it("describes a ready row's button by its error too, so the error is heard with it", () => {
    const html = render(
      <AttachmentList
        id="files"
        items={[{ ...pdf, error: "This link expired. Try again." }]}
        onDownload={noop}
      />,
    )

    expect(html).toContain('aria-describedby="files-a2-meta files-a2-meta-error"')
    expect(html).toMatch(/id="files-a2-meta-error"[^>]*>This link expired. Try again.</)
  })

  it("shows a failed upload in the danger tone with Retry and remove", () => {
    const html = render(
      <AttachmentList
        id="files"
        items={[{ ...pdf, status: "failed" }]}
        onRetry={noop}
        onRemove={noop}
      />,
    )

    expect(html).toContain('class="text-xs text-danger">Upload failed.</span>')
    expect(html).toMatch(/<button[^>]*aria-label="Retry scan.pdf"[^>]*>Retry<\/button>/)
    expect(html).toContain('aria-label="Remove scan.pdf"')
  })

  it("shows an item's own error instead of the default, in any state", () => {
    const html = render(
      <AttachmentList
        id="files"
        items={[{ ...pdf, error: "This link expired. Try again." }]}
      />,
    )

    expect(html).toContain("This link expired. Try again.")
    expect(html).toContain("PDF · 1.5 MB")
  })

  it("takes an override for every word it shows", () => {
    const html = render(
      <AttachmentList
        id="files"
        items={[
          { ...pdf, id: "u", status: "uploading", progress: 10 },
          { ...pdf, id: "w", name: "w.pdf", status: "waiting" },
          { ...pdf, id: "c", name: "c.pdf", status: "checking" },
          { ...pdf, id: "f", name: "f.pdf", status: "failed" },
          { ...pdf, id: "r", name: "r.pdf" },
        ]}
        onCancel={noop}
        onRemove={noop}
        onRetry={noop}
        onDownload={noop}
        labels={{
          kind: () => "Doc",
          uploading: (percent) => `Envoi ${percent}`,
          waiting: "En attente",
          checking: "Vérification",
          failed: "Échec",
          retry: "Réessayer",
          retryFile: (name) => `Réessayer ${name}`,
          progress: (name) => `Envoi de ${name}`,
          downloadFile: (name) => `Télécharger ${name}`,
          cancel: (name) => `Annuler ${name}`,
          remove: (name) => `Retirer ${name}`,
          actions: (name) => `Actions ${name}`,
        }}
      />,
    )

    for (
      const text of [
        "Envoi 10",
        "En attente",
        "Vérification",
        ">Échec<",
        ">Réessayer<",
        'aria-label="Réessayer f.pdf"',
        "Envoi de scan.pdf",
        "Télécharger r.pdf",
        "Annuler scan.pdf",
        "Retirer w.pdf",
        "Actions r.pdf",
        "Doc · 1.5 MB",
      ]
    ) expect(html).toContain(text)
  })
})

describe("AttachmentList under a translator", () => {
  const russian = createTranslator({ language: "ru", catalogs: [{ source: en, translation: ru }] })
  const inRussian = (node: ComponentChildren) =>
    render(<I18nContext.Provider value={russian}>{node}</I18nContext.Provider>)

  it("takes every word from the catalog, kind, size and percentage included", () => {
    const html = inRussian(
      <AttachmentList
        id="files"
        items={[image, { ...pdf, status: "uploading", progress: 44.6 }]}
        onCancel={noop}
      />,
    )

    for (
      const text of [
        'aria-label="Файлы"',
        "Изображение · 820 кБ · Maya Chen",
        'aria-label="Открыть tickets.png"',
        "Загружаем, 45%",
        'aria-label="Загружаем файл scan.pdf"',
        'aria-label="Остановить загрузку файла scan.pdf"',
      ]
    ) expect(html).toContain(text)
    expect(html).not.toContain("Uploading")
    expect(html).not.toContain("820 KB")
  })

  it("still lets the caller's labels win over the catalog", () => {
    const html = inRussian(
      <AttachmentList id="files" items={[image]} labels={{ open: (name) => `Voir ${name}` }} />,
    )

    expect(html).toContain('aria-label="Voir tickets.png"')
    expect(html).toContain('aria-label="Файлы"')
  })
})

describe("ATTACHMENT_LIST_LABELS", () => {
  it("names the kind by MIME type", () => {
    expect(ATTACHMENT_LIST_LABELS.kind(image)).toBe("Image")
    expect(ATTACHMENT_LIST_LABELS.kind(pdf)).toBe("PDF")
    expect(ATTACHMENT_LIST_LABELS.kind({ ...pdf, type: "text/plain" })).toBe("File")
    expect(ATTACHMENT_LIST_LABELS.kind({ ...pdf, type: undefined })).toBe("File")
  })

  it("rounds and clamps the upload percentage, and drops it when unknown", () => {
    expect(ATTACHMENT_LIST_LABELS.uploading(44.6)).toBe("Uploading, 45%")
    expect(ATTACHMENT_LIST_LABELS.uploading(140)).toBe("Uploading, 100%")
    expect(ATTACHMENT_LIST_LABELS.uploading(undefined)).toBe("Uploading")
  })
})

describe("attachmentAnnouncement", () => {
  const words = {
    failed: ATTACHMENT_LIST_LABELS.failed,
    uploaded: (name: string) => `${name} uploaded.`,
    uploadFailed: (name: string, reason: string) => `${name}: ${reason}`,
  }
  const statuses = (items: readonly AttachmentItem[]) =>
    new Map<string, AttachmentStatus>(items.map((item) => [item.id, item.status]))

  for (const from of ["uploading", "waiting", "checking", "failed"] as const) {
    it(`announces when a file moves from ${from} to ready`, () => {
      const before = statuses([{ ...pdf, status: from }])
      expect(attachmentAnnouncement(before, [pdf], words)).toBe("scan.pdf uploaded.")
    })
  }

  it("announces a failed upload with its own error or the default fallback", () => {
    const before = statuses([{ ...pdf, status: "uploading" }])
    expect(
      attachmentAnnouncement(
        before,
        [{ ...pdf, status: "failed", error: "Connection lost." }],
        words,
      ),
    ).toBe("scan.pdf: Connection lost.")
    expect(attachmentAnnouncement(before, [{ ...pdf, status: "failed" }], words)).toBe(
      "scan.pdf: Upload failed.",
    )
  })

  it("announces a newly added failed item, and stays silent for a newly added ready item", () => {
    const empty = new Map<string, AttachmentStatus>()
    expect(
      attachmentAnnouncement(empty, [{ ...pdf, status: "failed", error: "Too large." }], words),
    ).toBe("scan.pdf: Too large.")
    expect(attachmentAnnouncement(empty, [{ ...pdf, status: "failed" }], words)).toBe(
      "scan.pdf: Upload failed.",
    )
    expect(attachmentAnnouncement(empty, [pdf], words)).toBeNull()
  })

  it("returns null on progress ticks and unchanged statuses so a previous message stays put", () => {
    const uploading = { ...pdf, status: "uploading" as const, progress: 20 }
    const before = statuses([uploading])
    expect(attachmentAnnouncement(before, [{ ...uploading, progress: 80 }], words)).toBeNull()
    const failed = { ...pdf, status: "failed" as const }
    expect(attachmentAnnouncement(statuses([failed]), [failed], words)).toBeNull()
  })

  it("returns an empty string when a failed file clears without another announcement", () => {
    const before = statuses([{ ...pdf, status: "failed" }])
    expect(attachmentAnnouncement(before, [{ ...pdf, status: "checking" }], words)).toBe("")
    expect(attachmentAnnouncement(before, [], words)).toBe("")
  })

  it("joins multiple changes in item order and supports custom wording and catalogs", () => {
    const before = statuses([
      { ...image, status: "uploading" },
      { ...pdf, status: "uploading" },
    ])
    expect(
      attachmentAnnouncement(before, [
        image,
        { ...pdf, status: "failed", error: "Timeout." },
      ], words),
    ).toBe("tickets.png uploaded. scan.pdf: Timeout.")

    const french = {
      failed: "Échec.",
      uploaded: (name: string) => `${name} envoyé.`,
      uploadFailed: (name: string, reason: string) => `${name} : ${reason}`,
    }
    expect(
      attachmentAnnouncement(before, [image, { ...pdf, status: "failed" }], french),
    ).toBe("tickets.png envoyé. scan.pdf : Échec.")

    const russian = createTranslator({
      language: "ru",
      catalogs: [{ source: en, translation: ru }],
    })
    const russianWords = {
      failed: russian.t("AttachmentList.failed"),
      uploaded: (name: string) => russian.t("AttachmentList.uploaded", { name }),
      uploadFailed: (name: string, reason: string) =>
        russian.t("AttachmentList.uploadFailed", { name, reason }),
    }
    expect(
      attachmentAnnouncement(before, [image, { ...pdf, status: "failed" }], russianWords),
    ).toBe("Файл tickets.png загружен. scan.pdf: Не получилось загрузить.")
  })
})

describe("attachmentImages", () => {
  it("keeps only ready images with a full src, named by their file name, in order", () => {
    const second = { ...image, id: "a3", name: "map.jpg", src: "map.jpg" }
    const images = attachmentImages([
      image,
      pdf,
      { ...image, id: "up", status: "uploading" },
      { ...image, id: "nosrc", src: undefined },
      second,
    ])

    expect(images).toEqual([
      { id: "a1", src: "full.png", alt: "tickets.png" },
      { id: "a3", src: "map.jpg", alt: "map.jpg" },
    ])
  })
})

describe("viewedIndex", () => {
  const a = image
  const b = { ...image, id: "b", name: "b.png", src: "b.png" }
  /** The image the lightbox shows for `items` while it views `viewing`, or null when closed. */
  function shown(items: AttachmentItem[], viewing: string | null): string | null {
    const images = attachmentImages(items)
    const index = viewedIndex(images, viewing)
    return index === null ? null : images[index].id
  }

  it("keeps showing the viewed image when a row before it is removed", () => {
    expect(shown([a, pdf, b], "b")).toBe("b")
    expect(shown([pdf, b], "b")).toBe("b")
  })

  it("keeps showing the viewed image when an image is added before it", () => {
    const c = { ...image, id: "c", name: "c.png", src: "c.png" }
    expect(shown([c, a, b], "b")).toBe("b")
  })

  it("closes when the viewed image leaves the list or stops being a ready image", () => {
    expect(viewedIndex(attachmentImages([a, pdf]), "b")).toBeNull()
    expect(viewedIndex(attachmentImages([a, { ...b, status: "checking" }]), "b")).toBeNull()
    expect(viewedIndex(attachmentImages([]), "b")).toBeNull()
  })

  it("stays closed when the list changes while nothing is viewed", () => {
    expect(viewedIndex(attachmentImages([a, b]), null)).toBeNull()
    expect(viewedIndex(attachmentImages([b]), null)).toBeNull()
  })
})
