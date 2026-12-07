import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { toChildArray, type VNode } from "preact"
import { render } from "preact-render-to-string"
import { isolate, Isolated } from "./bdi.tsx"

describe("Isolated", () => {
  it("draws the value in a bdi that page translation leaves alone, where the message puts it", () => {
    const html = render(
      <Isolated message={(name) => `${name} is not an accepted file type`} value="report.pdf" />,
    )
    expect(html).toBe('<bdi translate="no">report.pdf</bdi> is not an accepted file type')
    expect(render(<Isolated message={(n) => `Delete ${n}?`} value="a.txt" />))
      .toBe('Delete <bdi translate="no">a.txt</bdi>?')
  })

  it("marks the bdi translate=no in the browser too, where Preact sets translate as a boolean", () => {
    const drawn = Isolated({ message: (n) => `Delete ${n}?`, value: "a.txt" })
    const bdi = toChildArray(drawn.props.children).find((child) =>
      typeof child === "object" && child.type === "bdi"
    ) as VNode & { ref: (element: unknown) => void }
    const attributes: Record<string, string> = {}
    bdi.ref({ setAttribute: (name: string, value: string) => attributes[name] = value })
    expect(attributes).toEqual({ translate: "no" })
  })

  it("draws a message that drops the value as it is, with no bdi", () => {
    expect(render(<Isolated message={() => "Could not load"} value="English" />))
      .toBe("Could not load")
  })

  it("draws a message that uses the value twice as plain text, with no bdi", () => {
    expect(render(<Isolated message={(n) => `${n} or ${n}`} value="x" />)).toBe("x or x")
  })

  it("draws a message holding a literal U+0001 that drops the value as it is", () => {
    expect(render(<Isolated message={() => "a\u0001b"} value="x" />)).toBe("a\u0001b")
  })

  it("draws a message holding a literal U+0001 and the value as plain text, not misplaced", () => {
    expect(render(<Isolated message={(n) => `a\u0001${n}`} value="x" />)).toBe("a\u0001x")
  })
})

describe("isolate", () => {
  it("wraps the value in a first-strong isolate and its closing mark", () => {
    expect(isolate("report.pdf")).toBe("\u2068report.pdf\u2069")
  })
})

describe("@spy4x/preact-ui/bdi", () => {
  it("is published as its own subpath and in the barrel, so an app can import both helpers", async () => {
    const subpath = await import("@spy4x/preact-ui/bdi")
    const barrel = await import("@spy4x/preact-ui")
    expect([subpath.Isolated, subpath.isolate]).toEqual([Isolated, isolate])
    expect([barrel.Isolated, barrel.isolate]).toEqual([Isolated, isolate])
  })
})
