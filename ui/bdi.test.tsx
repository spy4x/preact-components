import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { toChildArray, type VNode } from "preact"
import { render } from "preact-render-to-string"
import { bidiAmount, isolate, Isolated } from "./bdi.tsx"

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

/** -54.2, 0 and 54.2 as `Intl` writes them in `locale`, each plain and with a `+` above zero. */
function amounts(locale: string, currency: string): string[] {
  const money = (signDisplay: "auto" | "exceptZero") =>
    new Intl.NumberFormat(locale, { style: "currency", currency, signDisplay })
  return [-54.2, 0, 54.2].flatMap((value) => [
    money("auto").format(value),
    money("exceptZero").format(value),
  ])
}

describe("bidiAmount", () => {
  it("closes an Arabic dollar amount or zero with a left-to-right mark, so US$ stays whole", () => {
    expect(bidiAmount("\u200f54.20\u00a0US$")).toBe("\u2068\u200f54.20\u00a0US$\u200e\u2069")
    expect(bidiAmount("\u200f0.00\u00a0US$")).toBe("\u2068\u200f0.00\u00a0US$\u200e\u2069")
  })

  it("marks the end of a signed Arabic number too, so US$ stays on its own side", () => {
    for (const sign of ["-", "+"]) {
      expect(bidiAmount(`\u200f\u200e${sign}54.20\u00a0US$`))
        .toBe(`\u2068\u200f\u200e${sign}54.20\u200f\u00a0US$\u200e\u2069`)
    }
  })

  it("only closes an amount in Arabic-Indic digits, positive or negative", () => {
    expect(bidiAmount("\u200f٥٤٫٢٠\u00a0US$")).toBe("\u2068\u200f٥٤٫٢٠\u00a0US$\u200e\u2069")
    expect(bidiAmount("\u061c-\u200f٥٤٫٢٠\u00a0US$")).toBe(
      "\u2068\u061c-\u200f٥٤٫٢٠\u00a0US$\u200e\u2069",
    )
  })

  it("closes a Hebrew amount in Brazilian reais, so R$ stays whole", () => {
    expect(bidiAmount("\u200f54.20\u00a0\u200fR$")).toBe(
      "\u2068\u200f54.20\u00a0\u200fR$\u200e\u2069",
    )
  })

  it("isolates an amount with a one-character symbol, so text after it keeps its place", () => {
    expect(bidiAmount("\u200f54.20\u00a0€")).toBe("\u2068\u200f54.20\u00a0€\u200e\u2069")
    expect(bidiAmount("\u200f54.20\u00a0\u200f₪"))
      .toBe("\u2068\u200f54.20\u00a0\u200f₪\u200e\u2069")
  })

  it("isolates an amount together with the words that follow it", () => {
    expect(bidiAmount("\u200f4\u00a0US$ / month"))
      .toBe("\u2068\u200f4\u00a0US$ / month\u200e\u2069")
  })

  it("isolates an amount with an Arabic currency name without adding extra marks", () => {
    for (const text of amounts("ar", "EGP")) {
      expect(text.endsWith("\u200f")).toBe(true)
      expect(bidiAmount(text)).toBe(isolate(text))
    }
  })

  it("isolates an already-marked right-to-left amount without adding a duplicate mark", () => {
    expect(bidiAmount("\u200f4\u00a0US$\u200e")).toBe("\u2068\u200f4\u00a0US$\u200e\u2069")
  })

  for (const locale of ["fa", "ur", "en", "de", "fr", "ja", "es", "pt-BR"]) {
    it(`leaves ${locale} amounts as they are, character for character`, () => {
      for (const text of ["USD", "EUR", "BRL"].flatMap((code) => amounts(locale, code))) {
        expect(bidiAmount(text)).toBe(text)
      }
    })
  }

  it("gives the same text applied twice as applied once", () => {
    const cases = [
      ...["ar", "ar-EG", "he"].flatMap((locale) => amounts(locale, "USD")),
      ...amounts("ar", "EGP"),
      "\u200f4\u00a0US$\u200e",
    ]
    for (const text of cases) {
      const once = bidiAmount(text)
      expect(bidiAmount(once)).toBe(once)
    }
  })

  it("leaves text that is not a right-to-left amount as it is", () => {
    for (const text of ["", "Free", "\u200fPay in US$", "$4 a month"]) {
      expect(bidiAmount(text)).toBe(text)
    }
  })

  it("marks an amount 100,000 characters long within a second", () => {
    for (const long of ["1".repeat(100_000), "1\u200f".repeat(50_000) + "1"]) {
      const start = performance.now()
      const marked = bidiAmount(`\u200f\u200e-${long}`)
      expect(marked === `\u2068\u200f\u200e-${long}\u200f\u200e\u2069`).toBe(true)
      expect(performance.now() - start).toBeLessThan(1000)
    }
  })
})

describe("@spy4x/preact-ui/bdi", () => {
  it("is published as its own subpath and in the barrel, so an app can import every helper", async () => {
    const subpath = await import("@spy4x/preact-ui/bdi")
    const barrel = await import("@spy4x/preact-ui")
    const helpers = [Isolated, isolate, bidiAmount]
    expect([subpath.Isolated, subpath.isolate, subpath.bidiAmount]).toEqual(helpers)
    expect([barrel.Isolated, barrel.isolate, barrel.bidiAmount]).toEqual(helpers)
  })
})
