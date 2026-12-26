import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { Coachmark } from "./coachmark.tsx"
import { coachmarkClosesOnKey } from "./coachmark-internals.ts"

const noop = () => {}

describe("Coachmark", () => {
  it("renders a non-modal dialog in a manual popover, named by its heading", () => {
    const html = render(
      <Coachmark open target="#a" title="Search here" onClose={noop}>Find anything.</Coachmark>,
    )
    expect(html).toContain(`popover="manual"`)
    expect(html).toContain(`role="dialog"`)
    expect(html).toContain(`aria-modal="false"`)
    const labelledBy = html.match(/aria-labelledby="([^"]+)"/)?.[1]
    expect(labelledBy).toBeDefined()
    expect(html).toContain(`<h2 id="${labelledBy}" tabindex="-1"`)
    expect(html).toContain(">Search here</h2>")
  })

  it("names its close button Close by default, and takes another name", () => {
    expect(render(<Coachmark open target="#a" title="T" onClose={noop} />)).toContain(
      `aria-label="Close"`,
    )
    const html = render(
      <Coachmark open target="#a" title="T" closeLabel="Schließen" onClose={noop} />,
    )
    expect(html).toContain(`aria-label="Schließen"`)
    expect(html).not.toContain(`aria-label="Close"`)
  })

  it("gives the body an id for the target to point at, and leaves it out with no body", () => {
    const html = render(<Coachmark open target="#a" title="T" onClose={noop}>Body text</Coachmark>)
    expect(html).toMatch(/<div id="[^"]+-body" class="text-sm text-muted">Body text<\/div>/)
    expect(render(<Coachmark open target="#a" title="T" onClose={noop} />)).not.toContain("-body")
  })

  it("describes the dialog by its body, then by the ids the app adds", () => {
    const html = render(
      <Coachmark open target="#a" title="T" describedBy="count" onClose={noop}>Body</Coachmark>,
    )
    const bodyId = html.match(/<div id="([^"]+-body)"/)?.[1]
    expect(bodyId).toBeDefined()
    expect(html).toContain(`role="dialog" aria-modal="false"`)
    expect(html).toMatch(new RegExp(`aria-describedby="${bodyId} count"`))
    expect(render(<Coachmark open target="#a" title="T" onClose={noop} />)).not.toContain(
      "aria-describedby",
    )
  })

  it("renders the app's footer controls", () => {
    const html = render(
      <Coachmark
        open
        target="#a"
        title="T"
        onClose={noop}
        footer={<button type="button">Next</button>}
      />,
    )
    expect(html).toContain(`<button type="button">Next</button>`)
  })

  it("renders no Go to button on the server, where there is no target to measure", () => {
    expect(render(<Coachmark open target="#a" title="T" onClose={noop} />)).not.toContain("Go to")
  })
})

describe("coachmarkClosesOnKey", () => {
  const esc = { key: "Escape", defaultPrevented: false }

  it("closes on a plain Escape while open", () => {
    expect(coachmarkClosesOnKey(esc, true)).toBe(true)
  })

  it("ignores Escape when closed, already prevented, or another key", () => {
    expect(coachmarkClosesOnKey(esc, false)).toBe(false)
    expect(coachmarkClosesOnKey({ ...esc, defaultPrevented: true }, true)).toBe(false)
    expect(coachmarkClosesOnKey({ key: "Enter", defaultPrevented: false }, true)).toBe(false)
  })

  it("ignores Escape while an input method is composing", () => {
    expect(coachmarkClosesOnKey({ ...esc, isComposing: true }, true)).toBe(false)
    expect(coachmarkClosesOnKey({ ...esc, isComposing: false, keyCode: 229 }, true)).toBe(false)
  })
})
