import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { InlineEdit, inlineEditCommit } from "./inline-edit.tsx"

describe("inlineEditCommit", () => {
  it("saves the trimmed text when it differs from the value", () => {
    expect(inlineEditCommit("  Groceries  ", "Shopping")).toBe("Groceries")
  })

  it("saves nothing for an empty or blank text", () => {
    expect(inlineEditCommit("", "Shopping")).toBeNull()
    expect(inlineEditCommit("   ", "Shopping")).toBeNull()
  })

  it("saves nothing for a text that matches the value once trimmed", () => {
    expect(inlineEditCommit(" Shopping ", "Shopping")).toBeNull()
  })

  it("saves nothing for an untouched value with leading or trailing whitespace", () => {
    expect(inlineEditCommit("A ", "A ")).toBeNull()
    expect(inlineEditCommit("  A  ", "  A  ")).toBeNull()
    expect(inlineEditCommit(" A", "A ")).toBeNull()
    expect(inlineEditCommit("   ", "   ")).toBeNull()
  })

  it("saves the trimmed text when changing a value that has leading or trailing whitespace", () => {
    expect(inlineEditCommit("B", " A ")).toBe("B")
    expect(inlineEditCommit("  B  ", " A ")).toBe("B")
  })

  it("saves nothing for an empty draft when the opening value has surrounding whitespace", () => {
    expect(inlineEditCommit("", " A ")).toBeNull()
  })
})

describe("InlineEdit", () => {
  it("renders the value as a button named by the English default", () => {
    const html = render(<InlineEdit value="Shopping" onSave={() => {}} />)

    expect(html).toContain(`<button type="button"`)
    expect(html).toContain(`aria-label="Edit Shopping"`)
    expect(html).toContain(`<span class="truncate">Shopping</span>`)
    expect(html).not.toContain("<input")
  })

  it("names the button with the caller's wording", () => {
    const html = render(
      <InlineEdit value="Shopping" editLabel={(value) => `Renommer ${value}`} onSave={() => {}} />,
    )

    expect(html).toContain(`aria-label="Renommer Shopping"`)
  })

  it("gives the shown text the caller's id, for a heading around it to be named by", () => {
    const html = render(<InlineEdit value="Trip" textId="trip-name" onSave={() => {}} />)

    expect(html).toContain(`<span id="trip-name" class="truncate">Trip</span>`)
  })

  it("sets data-e2e on its outer element", () => {
    const html = render(<InlineEdit value="Trip" dataE2E="group-title" onSave={() => {}} />)

    expect(html).toMatch(/^<span class="[^"]*" data-e2e="group-title">/)
  })

  it("disables the button when disabled", () => {
    const html = render(<InlineEdit value="Shopping" disabled onSave={() => {}} />)

    expect(html).toMatch(/<button[^>]* disabled[ >]/)
  })

  it("type-checks a two-argument onSave callback", () => {
    const html = render(
      <InlineEdit value="Shopping" onSave={(_next: string, _opened: string) => {}} />,
    )

    expect(html).toContain(`<span class="truncate">Shopping</span>`)
  })
})
