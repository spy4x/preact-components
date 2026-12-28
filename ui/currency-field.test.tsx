import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type ComponentChild, render as mountRender } from "preact"
import { render } from "preact-render-to-string"
import { act } from "preact/test-utils"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import { type CurrencyOption, currencyOptions } from "@spy4x/platform/universal/money-core"
import { CurrencyField, filterCurrencies } from "./currency-field.tsx"
import { Field } from "./field.tsx"
import { I18nContext } from "./i18n.tsx"
import uiEn from "./i18n/en.ts"
import uiFr from "./i18n/fr.ts"

class StubNode extends EventTarget {
  childNodes: StubNode[] = []
  parentNode: StubNode | null = null
  attrs = new Map<string, string>()
  style: Record<string, string> = {}
  data = ""
  nodeValue = ""
  value = ""
  onkeydown = null
  localName: string
  tagName: string
  constructor(private doc: StubDocument, tag: string, readonly nodeType = 1) {
    super()
    this.localName = tag.toLowerCase()
    this.tagName = tag.toUpperCase()
  }
  get firstChild(): StubNode | null {
    return this.childNodes[0] ?? null
  }
  get lastChild(): StubNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null
  }
  get nextSibling(): StubNode | null {
    if (!this.parentNode) return null
    const idx = this.parentNode.childNodes.indexOf(this)
    return idx >= 0 ? this.parentNode.childNodes[idx + 1] ?? null : null
  }
  get textContent(): string {
    if (this.nodeType === 3) return this.data
    return this.childNodes.map((child) => child.textContent).join("")
  }
  set textContent(value: string) {
    this.childNodes = value ? [new StubNode(this.doc, "#text", 3)] : []
    if (this.childNodes[0]) this.childNodes[0].data = value
  }
  get outerHTML(): string {
    if (this.nodeType === 3) {
      return this.data.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    }
    let attrs = ""
    for (const [name, value] of this.attrs) {
      attrs += value === ""
        ? ` ${name}`
        : ` ${name}="${value.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}"`
    }
    const inner = this.childNodes.map((child) => child.outerHTML).join("")
    return `<${this.localName}${attrs}>${inner}</${this.localName}>`
  }
  get className(): string {
    return this.attrs.get("class") ?? ""
  }
  set className(value: string) {
    this.attrs.set("class", value)
  }
  setAttribute(name: string, value: string) {
    this.attrs.set(name, String(value))
  }
  removeAttribute(name: string) {
    this.attrs.delete(name)
  }
  toggleAttribute(name: string, force?: boolean): boolean {
    const next = force ?? !this.attrs.has(name)
    if (next) this.attrs.set(name, "")
    else this.attrs.delete(name)
    return next
  }
  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null
  }
  contains(node: StubNode | null): boolean {
    if (node === this) return true
    return this.childNodes.some((child) => child.contains(node))
  }
  insertBefore(child: StubNode, before: StubNode | null): StubNode {
    if (child.parentNode) child.parentNode.removeChild(child)
    child.parentNode = this
    const at = before ? this.childNodes.indexOf(before) : -1
    if (at >= 0) this.childNodes.splice(at, 0, child)
    else this.childNodes.push(child)
    return child
  }
  appendChild(child: StubNode): StubNode {
    return this.insertBefore(child, null)
  }
  removeChild(child: StubNode): StubNode {
    const at = this.childNodes.indexOf(child)
    if (at >= 0) this.childNodes.splice(at, 1)
    child.parentNode = null
    return child
  }
  findByAttr(name: string, value: string): StubNode | null {
    for (const child of this.childNodes) {
      if (child.getAttribute(name) === value) return child
      const nested = child.findByAttr(name, value)
      if (nested) return nested
    }
    return null
  }
  setCustomValidity(_message: string) {}
  getBoundingClientRect() {
    return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }
  }
  getRootNode() {
    return this.doc
  }
}

class StubDocument extends EventTarget {
  documentElement: StubNode
  body: StubNode
  activeElement: StubNode | null = null
  constructor() {
    super()
    this.documentElement = new StubNode(this, "html")
    this.body = new StubNode(this, "body")
  }
  createElement(tag: string): StubNode {
    return new StubNode(this, tag)
  }
  createElementNS(_ns: string, tag: string): StubNode {
    return new StubNode(this, tag)
  }
  createTextNode(text: string): StubNode {
    const node = new StubNode(this, "#text", 3)
    node.data = text
    node.nodeValue = text
    return node
  }
}

/** Mount a rendered CurrencyField, open its combobox with Alt+ArrowDown, and return listbox HTML. */
function renderOpenCurrencyField(vnode: ComponentChild): string {
  const prevDocument = (globalThis as { document?: unknown }).document
  const doc = new StubDocument()
  const host = doc.createElement("div")
  doc.body.appendChild(host)
  Object.assign(globalThis, { document: doc })
  try {
    act(() => {
      mountRender(vnode, host as unknown as Element)
    })
    const input = host.findByAttr("role", "combobox")
    if (!input) throw new Error("combobox input not mounted")
    act(() => {
      input.dispatchEvent(
        Object.assign(new Event("keydown", { cancelable: true }), {
          key: "ArrowDown",
          ctrlKey: false,
          metaKey: false,
          altKey: true,
        }),
      )
    })
    if (input.getAttribute("aria-expanded") !== "true") {
      throw new Error("combobox did not open on Alt+ArrowDown")
    }
    const listbox = host.findByAttr("role", "listbox")
    if (!listbox) throw new Error("combobox listbox not mounted")
    return listbox.outerHTML
  } finally {
    act(() => mountRender(null, host as unknown as Element))
    if (prevDocument === undefined) delete (globalThis as { document?: unknown }).document
    else (globalThis as { document?: unknown }).document = prevDocument
  }
}

const OPTIONS = currencyOptions("en")
const codes = (query: string, recent?: string[]) =>
  filterCurrencies(OPTIONS, query, recent).map((option) => option.code)

describe("filterCurrencies", () => {
  it("finds the euro first by its name, its code in any case, and its symbol", () => {
    for (const query of ["euro", "eur", "EUR", "€"]) expect(codes(query)[0]).toBe("EUR")
  })

  it("puts the option whose code is the query first, before a name that ranks higher", () => {
    // A word search alone ranks the Belarusian Ruble above RUB for "rub".
    expect(codes("rub").slice(0, 2)).toEqual(["RUB", "BYN"])
  })

  it("puts the option whose symbol is the query first, in any case", () => {
    // A word search alone lists RON, RUB, RWF and BYN before BRL for "R$".
    expect(codes("R$")[0]).toBe("BRL")
    expect(codes("r$")[0]).toBe("BRL")
    expect(codes("A$")[0]).toBe("AUD")
  })

  it("breaks a tie between equally good matches in favour of the most traded currency", () => {
    // A word search alone lists AUD, BSD and BBD before USD for "dollar".
    expect(codes("dollar")[0]).toBe("USD")
    expect(codes("pound")[0]).toBe("GBP")
  })

  it("lists the recent codes first, in the order given, while nothing is typed", () => {
    const listed = codes("", ["THB", "EUR"])
    expect(listed.slice(0, 2)).toEqual(["THB", "EUR"])
    expect(listed.length).toBe(OPTIONS.length)
    expect(listed.filter((code) => code === "EUR").length).toBe(1)
  })

  it("lets recency play no part once something is typed", () => {
    expect(codes("eur", ["THB"])[0]).toBe("EUR")
    expect(codes("eur", ["THB"])).not.toContain("THB")
  })

  it("skips a recent code that is not among the options", () => {
    expect(codes("", ["XYZ", "EUR"])[0]).toBe("EUR")
  })

  it("deduplicates repeated recent codes in first-seen order", () => {
    const listed = codes("", ["XYZ", "EUR", "EUR", "USD", "EUR"])
    expect(listed.slice(0, 2)).toEqual(["EUR", "USD"])
    expect(listed.filter((code) => code === "EUR").length).toBe(1)
    expect(listed.length).toBe(OPTIONS.length)
  })

  it("matches a symbol-only query on symbols rather than listing everything", () => {
    const dollars = codes("$")
    expect(dollars[0]).toBe("USD")
    expect(dollars).toContain("AUD")
    expect(dollars).toContain("CAD")
    expect(dollars).not.toContain("EUR")
    expect(codes("£")[0]).toBe("GBP")
  })

  it("lists nothing for a query no currency matches", () => {
    expect(codes("zzzz")).toEqual([])
  })

  it("finds a coin the app adds by its code", () => {
    const btc = { code: "BTC", name: "Bitcoin", symbol: "₿", decimals: 8, aliases: ["BTC", "₿"] }
    expect(filterCurrencies([...OPTIONS, btc], "btc")[0]).toBe(btc)
    expect(filterCurrencies([...OPTIONS, btc], "₿")).toEqual([btc])
  })
})

describe("CurrencyField", () => {
  it("shows the chosen currency as its name and code in the closed field", () => {
    const html = render(<CurrencyField value="EUR" onChange={() => {}} options={OPTIONS} />)
    expect(html).toContain('value="Euro (EUR)"')
  })

  it("is named Currency with the code, name or symbol placeholder when nothing names it", () => {
    const html = render(<CurrencyField value={null} onChange={() => {}} options={OPTIONS} />)
    expect(html).toContain('aria-label="Currency"')
    expect(html).toContain('placeholder="Code, name or symbol"')
  })

  it("hands autoFocus to its combobox input", () => {
    const focused = render(
      <CurrencyField value={null} onChange={() => {}} options={OPTIONS} autoFocus />,
    )
    const plain = render(<CurrencyField value={null} onChange={() => {}} options={OPTIONS} />)

    expect(focused).toMatch(/<input[^>]*\sautofocus[\s>]/)
    expect(plain).not.toContain("autofocus")
  })

  it("leaves the name to a visible label that names it", () => {
    const html = render(
      <CurrencyField value={null} onChange={() => {}} options={OPTIONS} aria-labelledby="lbl" />,
    )
    expect(html).toContain('aria-labelledby="lbl"')
    expect(html).not.toContain('aria-label="Currency"')
  })

  describe("inside a Field", () => {
    const field = (props: Record<string, unknown>, own: Record<string, unknown> = {}) =>
      render(
        <Field id="cur" {...props}>
          <CurrencyField value={null} onChange={() => {}} options={OPTIONS} {...own} />
        </Field>,
      )
    const input = (html: string) => /<input[^>]*>/.exec(html)?.[0] ?? ""

    it("leaves the name to the Field's label, which points at its input", () => {
      const html = field({ label: "Billing currency" })
      expect(html).toContain('for="cur"')
      expect(input(html)).toContain('id="cur"')
      expect(input(html)).not.toContain("aria-label=")
    })

    it("drops its own ariaLabel too while the Field's label names it", () => {
      const html = field({ label: "Billing currency" }, { ariaLabel: "Billing currency" })
      expect(input(html)).not.toContain("aria-label=")
    })

    it("keeps the name Currency when the Field has no label", () => {
      expect(input(field({}))).toContain('aria-label="Currency"')
    })

    it("keeps the name Currency when the Field's label points elsewhere or nowhere", () => {
      expect(input(field({ label: "Billing currency", labelFor: false })))
        .toContain('aria-label="Currency"')
      expect(input(field({ label: "Billing currency", labelFor: "other" })))
        .toContain('aria-label="Currency"')
    })

    it("keeps the name Currency for an id no Field's label points at", () => {
      const html = render(
        <CurrencyField id="cur" value={null} onChange={() => {}} options={OPTIONS} />,
      )
      expect(input(html)).toContain('aria-label="Currency"')
    })
  })

  describe("optionNote", () => {
    const BTC = { code: "BTC", name: "Bitcoin", symbol: "₿", decimals: 8, aliases: ["BTC", "₿"] }
    const WITH_COIN = [...OPTIONS, BTC]
    const NOTE = "No exchange rate"
    /** The `role="option"` row of `code` in `html`. */
    const rowOf = (html: string, code: string) =>
      html.match(new RegExp(`<li[^>]*role="option"[^>]*>(?:(?!</li>).)*?>${code}<.*?</li>`))
        ?.[0] ?? ""

    it("renders a row with no note line when optionNote is absent", () => {
      const html = renderOpenCurrencyField(
        <CurrencyField value={null} onChange={() => {}} options={WITH_COIN} />,
      )
      const row = rowOf(html, "BTC")
      expect(row).toContain("Bitcoin")
      expect(row).not.toContain("data-note")
    })

    it("draws no note element for an option whose note is undefined or empty", () => {
      const html = renderOpenCurrencyField(
        <CurrencyField
          value={null}
          onChange={() => {}}
          options={WITH_COIN}
          optionNote={(option) => option.code === "EUR" ? "" : undefined}
        />,
      )
      expect(rowOf(html, "EUR")).toContain("Euro")
      expect(html).not.toContain("data-note")
    })

    it("shows the note muted on its own line under the name, after the code and the name", () => {
      const html = renderOpenCurrencyField(
        <CurrencyField
          value={null}
          onChange={() => {}}
          options={WITH_COIN}
          optionNote={(option) => option.code === "BTC" ? NOTE : undefined}
        />,
      )
      const row = rowOf(html, "BTC")
      const note = row.match(/<span([^>]*data-note[^>]*)>([^<]*)<\/span>/)
      expect(note?.[2]).toBe(NOTE)
      expect(note?.[1]).toMatch(/class="[^"]*\bblock\b[^"]*\btext-muted\b/)
      expect(row.indexOf("BTC")).toBeLessThan(row.indexOf("Bitcoin"))
      expect(row.indexOf("Bitcoin")).toBeLessThan(row.indexOf(NOTE))
      expect(rowOf(html, "EUR")).not.toContain("data-note")
    })

    it("keeps the note out of the closed field's text", () => {
      const html = render(
        <CurrencyField
          value="BTC"
          onChange={() => {}}
          options={WITH_COIN}
          optionNote={() => NOTE}
        />,
      )
      expect(html.match(/<input[^>]*>/)?.[0]).toContain('value="Bitcoin (BTC)"')
    })
  })

  describe("row symbol", () => {
    /** The text of the symbol column in the row of `code`, or `null` when the row shows none. */
    const symbolOf = (options: CurrencyOption[], code: string) => {
      const html = renderOpenCurrencyField(
        <CurrencyField value={null} onChange={() => {}} options={options} />,
      )
      const row = html.match(
        new RegExp(`<li[^>]*role="option"[^>]*>(?:(?!</li>).)*?>${code}<.*?</li>`),
      )?.[0]
      expect(row).toBeDefined()
      return row!.match(/<bdi class="text-muted" aria-hidden="true">([^<]*)<\/bdi>/)?.[1] ?? null
    }

    it("isolates the symbol in a bdi, so A$ keeps its order on a right-to-left page", () => {
      const html = renderOpenCurrencyField(
        <CurrencyField value={null} onChange={() => {}} options={OPTIONS} />,
      )

      expect(html).toContain('<bdi class="text-muted" aria-hidden="true">A$</bdi>')
    })

    it("shows the narrow symbol when the symbol is only the code", () => {
      expect(symbolOf(OPTIONS, "THB")).toBe("฿")
      expect(symbolOf(OPTIONS, "AFN")).toBe("؋")
    })

    it("shows the symbol when it differs from the code", () => {
      expect(symbolOf(OPTIONS, "USD")).toBe("$")
    })

    it("shows no symbol for a custom option whose symbol is its code", () => {
      const points = { code: "PTS", name: "Points", symbol: "PTS", decimals: 0, aliases: ["PTS"] }
      expect(symbolOf([...OPTIONS, points], "PTS")).toBeNull()
    })
  })

  describe("recent group", () => {
    const optionCodes = (html: string) =>
      [...html.matchAll(/<li[^>]*role="option"[^>]*>(?:(?!<\/li>).)*?>([A-Z0-9]+)</g)]
        .map((match) => match[1])
    const recentGroup = (html: string) => {
      const match = html.match(/<ul role="group" aria-labelledby="([^"]+)">([\s\S]*?)<\/ul>/)
      if (!match) return null
      const [, labelledBy, body] = match
      const heading = body.match(/<li id="([^"]+)" role="presentation"[^>]*>([^<]*)<\/li>/)
      return {
        labelledBy,
        headingId: heading?.[1],
        headingText: heading?.[2],
        codes: optionCodes(body),
      }
    }

    it("groups known recent options under a Recent heading ahead of ungrouped options", () => {
      const html = renderOpenCurrencyField(
        <CurrencyField
          value={null}
          onChange={() => {}}
          options={OPTIONS}
          recent={["THB", "EUR"]}
        />,
      )
      const group = recentGroup(html)
      expect(group).not.toBeNull()
      expect(group!.headingId).toBe(group!.labelledBy)
      expect(group!.headingText).toBe("Recent")
      expect(group!.codes).toEqual(["THB", "EUR"])
      expect(html.match(/role="group"/g)?.length).toBe(1)
      const afterGroup = html.slice(html.indexOf("</ul>"))
      const restCodes = optionCodes(afterGroup)
      expect(restCodes.length).toBe(OPTIONS.length - 2)
      expect(restCodes).not.toContain("THB")
      expect(restCodes).not.toContain("EUR")
    })

    it("omits the Recent group when recent is absent, empty or contains only unknown codes", () => {
      for (const recent of [undefined, [], ["XYZ"]]) {
        const html = renderOpenCurrencyField(
          <CurrencyField value={null} onChange={() => {}} options={OPTIONS} recent={recent} />,
        )
        expect(html).not.toContain('role="group"')
        expect(html).not.toContain('role="presentation"')
      }
    })

    it("deduplicates repeated codes and drops unknown codes inside the Recent group", () => {
      const html = renderOpenCurrencyField(
        <CurrencyField
          value={null}
          onChange={() => {}}
          options={OPTIONS}
          recent={["XYZ", "EUR", "EUR", "USD"]}
        />,
      )
      expect(recentGroup(html)?.codes).toEqual(["EUR", "USD"])
      expect(optionCodes(html).length).toBe(OPTIONS.length)
    })

    it("overrides the Recent heading with recentLabel", () => {
      const html = renderOpenCurrencyField(
        <CurrencyField
          value={null}
          onChange={() => {}}
          options={OPTIONS}
          recent={["EUR"]}
          recentLabel="Used lately"
        />,
      )
      expect(recentGroup(html)?.headingText).toBe("Used lately")
    })

    it("translates the Recent heading from the I18nContext catalog", () => {
      const french = createTranslator({
        language: "fr",
        catalogs: [{ source: uiEn, translation: uiFr }],
      })
      const html = renderOpenCurrencyField(
        <I18nContext.Provider value={french}>
          <CurrencyField value={null} onChange={() => {}} options={OPTIONS} recent={["EUR"]} />
        </I18nContext.Provider>,
      )
      expect(recentGroup(html)?.headingText).toBe("Récentes")
    })

    it("keeps the closed field text free of the Recent heading for a chosen recent currency", () => {
      const html = render(
        <CurrencyField value="EUR" onChange={() => {}} options={OPTIONS} recent={["EUR"]} />,
      )
      expect(html).toContain('value="Euro (EUR)"')
      expect(html).not.toContain("(Recent)")
    })
  })

  it("shows an empty field for a code that is not among the options", () => {
    const html = render(<CurrencyField value="XYZ" onChange={() => {}} options={OPTIONS} />)
    const input = html.match(/<input[^>]*>/)?.[0] ?? ""
    expect(input).toMatch(/ value /)
    expect(input).not.toContain('value="')
  })

  it("omits the clear button and narrows end padding when showClearButton is false", () => {
    const html = render(
      <CurrencyField
        value="EUR"
        onChange={() => {}}
        options={OPTIONS}
        showClearButton={false}
      />,
    )
    const input = html.match(/<input[^>]*class="([^"]*)"/)?.[1]?.split(" ") ?? []
    expect(html).not.toContain('aria-label="Clear currency"')
    expect(input).toContain("pe-8")
    expect(input).not.toContain("pe-16")
  })
})
