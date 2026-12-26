import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { ListField } from "./list-field.tsx"
import { listFieldKeyAction } from "./list-field-internals.ts"

const noop = () => {}

describe("ListField", () => {
  it("draws one named input per line inside a group named by its legend", () => {
    const html = render(
      <ListField
        id="points"
        label="Key points"
        value={["One", "Two"]}
        onChange={noop}
        name="tldr"
      />,
    )
    expect(html).toContain("<fieldset")
    expect(html).toContain('<legend class="pc-label">Key points</legend>')
    expect(html).toContain('id="points"')
    expect(html).toContain('id="points-1"')
    expect(html).toContain('aria-label="Item 1"')
    expect(html).toContain('aria-label="Item 2"')
    expect(html.match(/name="tldr"/g)?.length).toBe(2)
    expect(html).toContain('value="Two"')
    expect(html).toContain('aria-label="Remove item 2"')
  })

  it("offers the add button and the count below the limit", () => {
    const html = render(
      <ListField id="p" label="Points" value={["One"]} onChange={noop} max={5} />,
    )
    expect(html).toContain("Add item")
    expect(html).toContain("1 of 5")
  })

  it("makes the add button 44 px tall on a phone and 36 px from sm up", () => {
    const html = render(<ListField id="p" label="Points" value={[]} onChange={noop} />)
    expect(html).toMatch(/<button [^>]*class="[^"]*\bmin-h-11 sm:min-h-9\b[^>]*>.*Add item/)
  })

  it("hides the add button once the list holds max lines", () => {
    const html = render(
      <ListField id="p" label="Points" value={["a", "b"]} onChange={noop} max={2} />,
    )
    expect(html).not.toContain("Add item")
    expect(html).toContain("2 of 2")
  })

  it("draws no empty list, only the add button, when there are no lines", () => {
    const html = render(<ListField id="p" label="Points" value={[]} onChange={noop} />)
    expect(html).not.toContain("<ol")
    expect(html).toContain("Add item")
  })

  it("ties the error and the hint to the group and each line, and marks every line invalid", () => {
    const html = render(
      <ListField
        id="p"
        label="Points"
        value={["a", "b"]}
        onChange={noop}
        error="Keep each point short."
        hint="Up to five."
      />,
    )
    // The fieldset and both inputs: a screen reader on one input reads why it was refused.
    expect(html.match(/aria-describedby="p-error p-hint"/g)?.length).toBe(3)
    expect(html).toContain('<p id="p-error"')
    expect(html).toContain('<p id="p-hint"')
    expect(html.match(/aria-invalid="true"/g)?.length).toBe(2)
  })

  it("shows the error and ties it to the group when there are no lines", () => {
    const html = render(
      <ListField id="p" label="Points" value={[]} onChange={noop} error="Add one point." />,
    )
    expect(html).not.toContain("<input")
    expect(html).toMatch(/<fieldset[^>]* aria-describedby="p-error"/)
    expect(html).toContain(
      '<p id="p-error" class="mt-2 text-sm text-danger" aria-live="polite" aria-atomic="true">Add one point.</p>',
    )
  })

  // #2039: a live region that arrives already holding its text is commonly not announced.
  it("keeps an empty live region with no id and no description while there is no error", () => {
    for (const error of [undefined, ""]) {
      const html = render(
        <ListField id="p" label="Points" value={["a"]} onChange={noop} error={error} />,
      )
      expect(html).toContain('<p aria-live="polite" aria-atomic="true"></p>')
      expect(html).not.toContain("p-error")
      expect(html).not.toContain("aria-describedby")
    }
  })

  it("draws each line as the same input as before multiline existed when multiline is off", () => {
    const html = render(
      <ListField
        id="p"
        label="Points"
        value={["One"]}
        onChange={noop}
        name="tldr"
        maxLength={160}
        placeholder="One sentence"
        error="Too long."
      />,
    )
    expect(html).not.toContain("<textarea")
    expect(html).toContain(
      '<li class="flex items-center gap-2"><input id="p" name="tldr" value="One" placeholder="One sentence" maxlength="160" aria-label="Item 1" aria-invalid="true" aria-describedby="p-error" class="pc-input min-w-0 flex-1"/>',
    )
  })

  it("draws each line as a one-row growing textarea with the input's names and wiring when multiline", () => {
    const html = render(
      <ListField
        id="p"
        label="Points"
        value={["One", "Two"]}
        onChange={noop}
        name="tldr"
        maxLength={160}
        placeholder="One sentence"
        error="Too long."
        hint="Short."
        multiline
      />,
    )
    expect(html).not.toContain("<input")
    expect(html.match(/<textarea /g)?.length).toBe(2)
    for (const [index, id] of ["p", "p-1"].entries()) {
      expect(html).toContain(
        `<textarea id="${id}" name="tldr" placeholder="One sentence" maxlength="160" aria-label="Item ${
          index + 1
        }" aria-invalid="true" aria-describedby="p-error p-hint" rows="1" class="pc-textarea min-w-0 flex-1 min-h-12 px-3 field-sizing-content resize-none">${
          index === 0 ? "One" : "Two"
        }</textarea>`,
      )
    }
  })

  it("takes its words from labels", () => {
    const html = render(
      <ListField
        id="p"
        label="Points"
        value={["a"]}
        onChange={noop}
        max={3}
        labels={{
          item: (n) => `Point ${n}`,
          remove: (n) => `Remove point ${n}`,
          add: "Add point",
          count: (n, max) => `${n}/${max}`,
        }}
      />,
    )
    for (
      const text of ['aria-label="Point 1"', 'aria-label="Remove point 1"', "Add point", "1/3"]
    ) {
      expect(html).toContain(text)
    }
  })
})

describe("listFieldKeyAction", () => {
  const key = (name: string) => ({ key: name, altKey: false, ctrlKey: false, metaKey: false })

  it("inserts on Enter unless an input method is composing", () => {
    expect(listFieldKeyAction(key("Enter"), 0, "One")).toBe("insert")
    expect(listFieldKeyAction({ ...key("Enter"), isComposing: true }, 0, "One")).toBeUndefined()
    expect(listFieldKeyAction({ ...key("Enter"), keyCode: 229 }, 0, "One")).toBeUndefined()
  })

  it("removes an empty line after the first on a plain non-repeat Backspace", () => {
    expect(listFieldKeyAction(key("Backspace"), 1, "")).toBe("remove")
    expect(listFieldKeyAction(key("Backspace"), 0, "")).toBeUndefined()
    expect(listFieldKeyAction(key("Backspace"), 1, "x")).toBeUndefined()
  })

  it("ignores repeated and modified Backspace on an empty line", () => {
    expect(listFieldKeyAction({ ...key("Backspace"), repeat: true }, 1, "")).toBeUndefined()
    expect(listFieldKeyAction({ ...key("Backspace"), altKey: true }, 1, "")).toBeUndefined()
    expect(listFieldKeyAction({ ...key("Backspace"), ctrlKey: true }, 1, "")).toBeUndefined()
    expect(listFieldKeyAction({ ...key("Backspace"), metaKey: true }, 1, "")).toBeUndefined()
  })

  it("ignores Backspace while an input method is composing", () => {
    expect(listFieldKeyAction({ ...key("Backspace"), isComposing: true }, 1, "")).toBeUndefined()
    expect(listFieldKeyAction({ ...key("Backspace"), keyCode: 229 }, 1, "")).toBeUndefined()
  })
})
