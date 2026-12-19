import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { attachmentDemos, waitingAttachment } from "./attachments.tsx"

describe("attachmentDemos", () => {
  it("renders initial attachment rows with version 7 UUIDs", () => {
    const html = render(<>{attachmentDemos.AttachmentList.render()}</>)
    const ids = [...html.matchAll(/id="guide-attachments-([^"]+)-meta"/g)].map((m) => m[1])
    expect(ids.length).toBeGreaterThan(0)
    for (const id of ids) {
      expect(isUuid(id, 7)).toBe(true)
    }
  })

  it("assigns distinct version 7 UUIDs when files are attached", () => {
    const file = { name: "notes.pdf", size: 1024, type: "application/pdf" }
    const first = waitingAttachment(file)
    const second = waitingAttachment(file)
    expect(isUuid(first.id, 7)).toBe(true)
    expect(isUuid(second.id, 7)).toBe(true)
    expect(first.id).not.toBe(second.id)
    expect(first).toMatchObject({
      name: "notes.pdf",
      size: 1024,
      type: "application/pdf",
      status: "waiting",
    })
  })

  it("shows version 7 UUIDs in the card snippet", () => {
    const ids = [...attachmentDemos.AttachmentList.snippet.matchAll(/id:\s*"([^"]+)"/g)].map(
      (m) => m[1],
    )
    expect(ids.length).toBeGreaterThan(0)
    for (const id of ids) {
      expect(isUuid(id, 7)).toBe(true)
    }
  })
})
