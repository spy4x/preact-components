import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type ComponentChildren, options } from "preact"
import { render as renderBare } from "preact-render-to-string"
import { createFormatters } from "@spy4x/time/format"
import { currencyOptions } from "@spy4x/platform/universal/money-core"
import { FormatContext } from "./format.tsx"
import { editableText, MoneyInput, resolveMoneyInputEdit } from "./money-input.tsx"

/**
 * `node` under a `FormatContext` for `locale`, `en-US` unless given: the field's default locale is
 * the region format, so no test reads this machine's own.
 */
function render(node: ComponentChildren, locale = "en-US"): string {
  return renderBare(
    <FormatContext.Provider value={createFormatters({ locale, timeZone: "UTC" })}>
      {node}
    </FormatContext.Provider>,
  )
}

const INVALID = "Enter a valid amount"
const TOO_LARGE = "This amount is too large"

/**
 * Locales exercised by the round-trip test below — matches ts-libs'
 * `platform/universal/money.test.ts`'s own list.
 */
const ROUND_TRIP_LOCALES = [
  "sv",
  "fi",
  "nb",
  "lt",
  "sl",
  "he",
  "ur",
  "ar-EG",
  "fa",
  "bn",
  "mr",
  "de",
  "fr",
  "de-CH",
  "en-IN",
  "en",
  "ja",
]

describe("resolveMoneyInputEdit", () => {
  it("resolves empty text to a null value and no message", () => {
    expect(resolveMoneyInputEdit("", "EUR", "en", {}, INVALID)).toEqual({
      value: null,
      message: undefined,
    })
    expect(resolveMoneyInputEdit("   ", "EUR", "en", {}, INVALID)).toEqual({
      value: null,
      message: undefined,
    })
  })

  it("resolves a plain amount and clears the message", () => {
    expect(resolveMoneyInputEdit("12.50", "USD", "en", {}, INVALID)).toEqual({
      value: 1250,
      message: undefined,
    })
  })

  it("understands the German group and decimal marks", () => {
    expect(resolveMoneyInputEdit("1.234,56", "EUR", "de", {}, INVALID)).toEqual({
      value: 123456,
      message: undefined,
    })
  })

  it("understands JPY's zero decimals and KWD's three", () => {
    expect(resolveMoneyInputEdit("12345", "JPY", "en", {}, INVALID)).toEqual({
      value: 12345,
      message: undefined,
    })
    expect(resolveMoneyInputEdit("1.234", "KWD", "en", {}, INVALID)).toEqual({
      value: 1234,
      message: undefined,
    })
  })

  it("has no 0.1 + 0.2 style rounding error", () => {
    expect(resolveMoneyInputEdit("0.30", "USD", "en", {}, INVALID)).toEqual({
      value: 30,
      message: undefined,
    })
    // The naive `parseFloat("0.1") * 100 + parseFloat("0.2") * 100` drifts to 30.000000000000004;
    // this goes through the same digit-based `parseMoney` that ts-libs'
    // `platform/universal/money.test.ts` already proves against that drift, wired here to confirm
    // `resolveMoneyInputEdit` does not reintroduce it.
    expect(resolveMoneyInputEdit(String(0.1 + 0.2), "USD", "en", {}, INVALID)).toEqual({
      message: "USD takes up to 2 decimal places",
    })
  })

  it("refuses too many decimals with a message that names the currency's decimals", () => {
    expect(resolveMoneyInputEdit("12.345", "EUR", "en", {}, INVALID)).toEqual({
      message: "EUR takes up to 2 decimal places",
    })
    expect(resolveMoneyInputEdit("0.5", "JPY", "en", {}, INVALID)).toEqual({
      message: "JPY takes whole amounts only",
    })
    expect(resolveMoneyInputEdit("1.23", "BHD", "en", {}, INVALID, undefined, { decimals: 1 }))
      .toEqual({ message: "BHD takes up to 1 decimal place" })
  })

  it("reads a coin's amount with the decimals the caller gives", () => {
    const btc = { decimals: 8 }
    expect(resolveMoneyInputEdit("0.00000001", "BTC", "en", {}, INVALID, undefined, btc)).toEqual({
      value: 1,
      message: undefined,
    })
    expect(resolveMoneyInputEdit("0.000000001", "BTC", "en", {}, INVALID, undefined, btc))
      .toEqual({ message: "BTC takes up to 8 decimal places" })
  })

  it("uses the caller's own decimalsMessage", () => {
    const edit = resolveMoneyInputEdit("1.234", "EUR", "en", {}, INVALID, undefined, {
      decimalsMessage: (decimals, code) => `${code}: ${decimals}`,
    })
    expect(edit).toEqual({ message: "EUR: 2" })
  })

  it("reads German grouping in a de-DE region as the amount in cents", () => {
    expect(resolveMoneyInputEdit("1.234,56", "EUR", "de-DE", {}, INVALID)).toEqual({
      value: 123456,
      message: undefined,
    })
  })

  it("accepts ASCII space, NBSP, and NNBSP at Intl group boundaries in space-grouped locales", () => {
    for (const locale of ["fr-FR", "ru-RU"]) {
      for (const space of [" ", "\u00A0", "\u202F"]) {
        expect(resolveMoneyInputEdit(`1${space}234,56`, "EUR", locale, {}, INVALID)).toEqual({
          value: 123456,
          message: undefined,
        })
      }
    }
  })

  it("refuses a misplaced space and leaves value unset", () => {
    for (const locale of ["fr-FR", "de"]) {
      const edit = resolveMoneyInputEdit("1 2", "EUR", locale, {}, INVALID)
      expect(edit).toEqual({ message: INVALID })
      expect("value" in edit).toBe(false)
    }
  })

  it("parses a negative amount", () => {
    expect(resolveMoneyInputEdit("-12.50", "USD", "en", {}, INVALID)).toEqual({
      value: -1250,
      message: undefined,
    })
  })

  it("refuses text that cannot be parsed, using invalidMessage, and leaves value unset", () => {
    const edit = resolveMoneyInputEdit("abc", "USD", "en", {}, INVALID)
    expect(edit).toEqual({ message: INVALID })
    expect("value" in edit).toBe(false)
  })

  it("refuses an amount beyond Number.MAX_SAFE_INTEGER as too large, and leaves value unset", () => {
    const edit = resolveMoneyInputEdit("99999999999999999", "USD", "en", {}, INVALID)
    expect(edit).toEqual({ message: TOO_LARGE })
    expect("value" in edit).toBe(false)
  })

  it("uses the caller's own tooLargeMessage", () => {
    const edit = resolveMoneyInputEdit("99999999999999999", "USD", "en", {}, INVALID, undefined, {
      tooLargeMessage: "Too big",
    })
    expect(edit).toEqual({ message: "Too big" })
  })

  it("refuses a negative amount beyond the safe range as too large", () => {
    expect(resolveMoneyInputEdit("-99999999999999999", "USD", "en", {}, INVALID)).toEqual({
      message: TOO_LARGE,
    })
  })

  it("accepts exactly Number.MAX_SAFE_INTEGER cents and refuses one cent more as too large", () => {
    expect(resolveMoneyInputEdit("90071992547409.91", "USD", "en", {}, INVALID)).toEqual({
      value: 9007199254740991,
      message: undefined,
    })
    expect(resolveMoneyInputEdit("90071992547409.92", "USD", "en", {}, INVALID)).toEqual({
      message: TOO_LARGE,
    })
  })

  it("keeps invalidMessage for text that cannot be parsed, even with a tooLargeMessage", () => {
    const edit = resolveMoneyInputEdit("abc", "USD", "en", {}, INVALID, undefined, {
      tooLargeMessage: "Too big",
    })
    expect(edit).toEqual({ message: INVALID })
  })

  it("says too large rather than out of range when the amount also exceeds max", () => {
    expect(resolveMoneyInputEdit("99999999999999999", "USD", "en", { max: 500 }, INVALID))
      .toEqual({ message: TOO_LARGE })
  })

  it("refuses an amount below min, through rangeMessage", () => {
    const edit = resolveMoneyInputEdit("4.00", "USD", "en", { min: 500 }, INVALID)
    expect(edit.value).toBeUndefined()
    expect(edit.message).toBe("Enter $5.00 or more")
  })

  it("refuses an amount above max, through rangeMessage", () => {
    const edit = resolveMoneyInputEdit("6.00", "USD", "en", { max: 500 }, INVALID)
    expect(edit.value).toBeUndefined()
    expect(edit.message).toBe("Enter $5.00 or less")
  })

  it("names both bounds when both are set", () => {
    const edit = resolveMoneyInputEdit("6.00", "USD", "en", { min: 100, max: 500 }, INVALID)
    expect(edit.message).toBe("Enter an amount between $1.00 and $5.00")
  })

  it("keeps Arabic US$ whole and isolates Arabic EGP in range messages, leaving English unchanged", () => {
    expect(resolveMoneyInputEdit("4.00", "USD", "ar", { min: 500 }, INVALID).message)
      .toBe("Enter \u2068\u200f5.00\u00a0US$\u200e\u2069 or more")
    expect(resolveMoneyInputEdit("6.00", "USD", "ar", { max: 500 }, INVALID).message)
      .toBe("Enter \u2068\u200f5.00\u00a0US$\u200e\u2069 or less")
    expect(resolveMoneyInputEdit("6.00", "USD", "ar", { min: 100, max: 500 }, INVALID).message)
      .toBe(
        "Enter an amount between \u2068\u200f1.00\u00a0US$\u200e\u2069 and " +
          "\u2068\u200f5.00\u00a0US$\u200e\u2069",
      )

    expect(resolveMoneyInputEdit("4.00", "EGP", "ar", { min: 500 }, INVALID).message)
      .toBe("Enter \u2068\u200f5.00\u00a0ج.م.\u200f\u2069 or more")
    expect(resolveMoneyInputEdit("6.00", "EGP", "ar", { max: 500 }, INVALID).message)
      .toBe("Enter \u2068\u200f5.00\u00a0ج.م.\u200f\u2069 or less")
    expect(resolveMoneyInputEdit("6.00", "EGP", "ar", { min: 100, max: 500 }, INVALID).message)
      .toBe(
        "Enter an amount between \u2068\u200f1.00\u00a0ج.م.\u200f\u2069 and " +
          "\u2068\u200f5.00\u00a0ج.م.\u200f\u2069",
      )

    expect(resolveMoneyInputEdit("6.00", "USD", "en", { min: 100, max: 500 }, INVALID).message)
      .toBe("Enter an amount between $1.00 and $5.00")
  })

  it("accepts an amount exactly at min and exactly at max", () => {
    expect(resolveMoneyInputEdit("5.00", "USD", "en", { min: 500, max: 500 }, INVALID)).toEqual({
      value: 500,
      message: undefined,
    })
  })

  it("uses the caller's own invalidMessage and rangeMessage instead of the defaults", () => {
    const customInvalid = resolveMoneyInputEdit("abc", "USD", "en", {}, "Not a valid price")
    expect(customInvalid).toEqual({ message: "Not a valid price" })

    const customRange = resolveMoneyInputEdit(
      "6.00",
      "USD",
      "en",
      { max: 500 },
      INVALID,
      () => "Too expensive",
    )
    expect(customRange.message).toBe("Too expensive")
  })

  it("round-trips value, editableText's own shown text, and the parsed-back edit for every listed locale", () => {
    // What `MoneyInput` itself does on every keystroke: format the committed value the way the
    // field would show it, then feed that text straight back through the same resolution a real
    // edit goes through. sv/fi/nb/lt/sl print U+2212 MINUS SIGN for a negative amount; ar-EG/fa/bn/
    // mr print their own digit glyphs; de/fr/de-CH/en-IN exercise the module's own marks.
    for (const locale of ROUND_TRIP_LOCALES) {
      for (const value of [12345, -12345, 0, 1, 9007199254740991]) {
        const text = editableText(value, "USD", locale)
        const edit = resolveMoneyInputEdit(text, "USD", locale, {}, INVALID)
        expect({ locale, value, text, edit }).toEqual({
          locale,
          value,
          text,
          edit: { value, message: undefined },
        })
      }
    }
  })
})

describe("MoneyInput", () => {
  it("shows the amount as editable decimal text, without a currency symbol or grouping", () => {
    const html = render(<MoneyInput value={12345} currency="EUR" onChange={() => {}} />)
    expect(html).toContain('value="123.45"')
    expect(html).not.toContain("€")
  })

  it("renders autofocus on the visible input only when autoFocus is set", () => {
    const visibleInput = (html: string) => html.match(/<input[^>]*>/)?.[0] ?? "no input"
    const focused = render(<MoneyInput value={null} currency="EUR" onChange={() => {}} autoFocus />)
    const plain = render(<MoneyInput value={null} currency="EUR" onChange={() => {}} />)

    expect(visibleInput(focused)).toMatch(/\sautofocus[\s>]/)
    expect(visibleInput(plain)).not.toContain("autofocus")
  })

  it("shows an empty field for a null value", () => {
    const html = render(<MoneyInput value={null} currency="EUR" onChange={() => {}} />)
    const visibleInput = html.match(/<input[^>]*>/)?.[0] ?? ""
    expect(visibleInput).not.toMatch(/value="[^"]/)
  })

  it("renders with no decimal places for a zero-decimal currency, three for a three-decimal one", () => {
    expect(render(<MoneyInput value={12345} currency="JPY" onChange={() => {}} />)).toContain(
      'value="12345"',
    )
    expect(render(<MoneyInput value={12345} currency="KWD" onChange={() => {}} />)).toContain(
      'value="12.345"',
    )
  })

  it("formats the edited text through the given locale's own decimal mark", () => {
    const html = render(<MoneyInput value={1250} currency="EUR" locale="de" onChange={() => {}} />)
    expect(html).toContain('value="12,50"')
  })

  it("brings up the numeric keyboard on a phone", () => {
    const html = render(<MoneyInput value={0} currency="USD" onChange={() => {}} />)
    expect(html).toContain('inputmode="decimal"')
  })

  it("renders no name on the visible field, so a plain form post never carries the typed text", () => {
    const html = render(
      <MoneyInput value={1250} currency="USD" name="amount" onChange={() => {}} />,
    )
    const visibleInput = html.match(/<input[^>]*>/)?.[0] ?? ""
    expect(visibleInput).not.toContain('type="hidden"')
    expect(visibleInput).not.toMatch(/name="amount"/)
  })

  it("carries the smallest-unit integer in a hidden field named `name`, disabled before it mounts", () => {
    const html = render(
      <MoneyInput value={1250} currency="USD" name="amount" onChange={() => {}} />,
    )
    expect(html).toContain('type="hidden"')
    expect(html).toContain('name="amount"')
    expect(html).toContain('value="1250"')
    // `preact-render-to-string` never runs effects, so this is the server-rendered, pre-hydration
    // markup — the same markup a fresh page's HTML carries. `disabled` here is what keeps that
    // markup out of `FormData` until the mount effect has reconciled whatever the visible field
    // actually shows; see `resolveMoneyInputEdit`'s round-trip test and `ui/README.md`.
    expect(html).toContain("disabled")
  })

  it("posts an empty hidden value for a null amount", () => {
    const html = render(
      <MoneyInput value={null} currency="USD" name="amount" onChange={() => {}} />,
    )
    const hiddenInput = html.match(/<input[^>]*type="hidden"[^>]*>/)?.[0] ?? ""
    expect(hiddenInput).not.toMatch(/value="[^"]/)
    expect(hiddenInput).toMatch(/disabled/)
  })

  it("renders no hidden field at all when name is left out", () => {
    const html = render(<MoneyInput value={1250} currency="USD" onChange={() => {}} />)
    expect(html).not.toContain('type="hidden"')
  })

  it("carries an id, and uses it for the visible control and the status region", () => {
    const html = render(
      <MoneyInput value={1250} currency="USD" id="checkout-amount" onChange={() => {}} />,
    )
    expect(html).toContain('id="checkout-amount"')
    expect(html).toContain('id="checkout-amount-status"')
  })

  it("renders an empty, polite status region before anything has been typed", () => {
    const html = render(<MoneyInput value={1250} currency="USD" onChange={() => {}} />)
    expect(html).toMatch(/role="status"[^>]*aria-live="polite"[^>]*>\s*<\/span>/)
  })

  it("passes the caller's class through to the box that holds the input and the code", () => {
    const html = render(
      <MoneyInput value={1250} currency="USD" class="max-w-xs" onChange={() => {}} />,
    )
    expect(html).toMatch(/<div class="[^"]*border-strong[^"]*max-w-xs"><input/)
  })

  it("shows the currency code and describes the input with the currency's name alone", () => {
    const html = render(
      <MoneyInput value={1250} currency="EUR" id="price" onChange={() => {}} />,
    )
    const visibleInput = html.match(/<input[^>]*>/)?.[0] ?? ""
    expect(visibleInput).toContain('aria-describedby="price-currency"')
    expect(html).toContain('id="price-currency"')
    expect(html).toContain('<span aria-hidden="true">EUR</span>')
    // The code is shown but hidden from a screen reader, so the description names it once.
    expect(html).toContain('<span class="sr-only">Currency: Euro</span>')
  })

  it("renders the empty status region without the error look", () => {
    const html = render(<MoneyInput value={1250} currency="EUR" id="price" onChange={() => {}} />)
    expect(html).toContain('<span id="price-status" role="status" aria-live="polite"')
    expect(html).not.toContain("text-danger")
  })

  it("describes a code Intl has no name for with the code alone", () => {
    const html = render(
      <MoneyInput value={1} currency="BTC" decimals={8} id="coin" onChange={() => {}} />,
    )
    expect(html).toMatch(/id="coin-currency"[^>]*>BTC<\/span>/)
    expect(html).not.toContain("sr-only")
  })

  it("shows a coin's amount with the decimals the caller gives", () => {
    const html = render(<MoneyInput value={1} currency="BTC" decimals={8} onChange={() => {}} />)
    expect(html).toContain('value="0.00000001"')
  })

  it("formats in the region of FormatContext when no locale is given", () => {
    const html = render(
      <MoneyInput value={123456} currency="EUR" onChange={() => {}} />,
      "de-DE",
    )
    expect(html).toContain('value="1234,56"')
  })

  it("parses typed text in the region of FormatContext when no locale is given", () => {
    // No DOM here: the `<input>`'s input handler is read off the element tree as it is created.
    const changes: (number | null)[] = []
    let input: ((event: unknown) => void) | undefined
    const previous = options.vnode
    options.vnode = (vnode) => {
      const props = vnode.props as { onInput?: (event: unknown) => void }
      if (vnode.type === "input" && props.onInput) input = props.onInput
      previous?.(vnode)
    }
    try {
      render(<MoneyInput value={null} currency="EUR" onChange={(v) => changes.push(v)} />, "ru")
    } finally {
      options.vnode = previous
    }

    input?.({ currentTarget: { value: "12,5" } })

    expect(input).toBeDefined()
    expect(changes).toEqual([1250])
  })

  it("marks the box with the danger border while the caller says the field is invalid", () => {
    const html = render(
      <MoneyInput value={1250} currency="USD" aria-invalid onChange={() => {}} />,
    )
    expect(html).toContain("border-danger")
    expect(html).not.toContain("border-strong")
  })

  it("marks the field invalid when the caller passes aria-invalid as the string true", () => {
    const html = render(
      <MoneyInput value={1250} currency="USD" aria-invalid="true" onChange={() => {}} />,
    )
    expect(html).toContain("border-danger")
    expect(html).not.toContain("border-strong")
    expect(html).toContain('aria-invalid="true"')
  })

  it("disables the visible control when disabled is set", () => {
    const html = render(<MoneyInput value={1250} currency="USD" disabled onChange={() => {}} />)
    expect(html).toContain("disabled")
  })

  describe("currency picker", () => {
    const btc = { code: "BTC", name: "Bitcoin", symbol: "₿", decimals: 8, aliases: ["BTC", "₿"] }
    const currencies = [...currencyOptions("en"), btc]

    it("keeps the unit as a plain span with no button or popover by default", () => {
      const html = render(
        <MoneyInput value={1250} currency="EUR" id="plain-money" onChange={() => {}} />,
      )
      expect(html).not.toContain("<button")
      expect(html).not.toContain('role="group"')
      expect(html).toContain('<span id="plain-money-currency"')
    })

    it("keeps the unit as a plain span when onCurrencyChange is omitted or currencies is empty", () => {
      const withoutHandler = render(
        <MoneyInput
          value={1250}
          currency="EUR"
          id="no-handler"
          currencies={currencies}
          onChange={() => {}}
        />,
      )
      expect(withoutHandler).not.toContain("<button")
      expect(withoutHandler).toContain('<span id="no-handler-currency"')

      const emptyList = render(
        <MoneyInput
          value={1250}
          currency="EUR"
          id="empty-list"
          currencies={[]}
          onCurrencyChange={() => {}}
          onChange={() => {}}
        />,
      )
      expect(emptyList).not.toContain("<button")
      expect(emptyList).toContain('<span id="empty-list-currency"')
    })

    it("renders an accessible unit trigger button and separate sr-only amount description when interactive", () => {
      const html = render(
        <MoneyInput
          value={1250}
          currency="EUR"
          id="pick-money"
          currencies={currencies}
          onCurrencyChange={() => {}}
          onChange={() => {}}
        />,
      )
      const amountInput = html.match(/<input[^>]*>/)?.[0] ?? ""
      const trigger = html.match(/<button[^>]*>[\s\S]*?<\/button>/)?.[0] ?? ""

      expect(amountInput).toContain('aria-describedby="pick-money-currency"')
      expect(html).toContain('<span id="pick-money-currency" class="sr-only">Currency: Euro</span>')
      expect(trigger).toContain('type="button"')
      expect(trigger).toContain('aria-expanded="false"')
      expect(trigger).toContain('aria-controls="pick-money-currency-panel"')
      expect(trigger).not.toContain("aria-label=")
      expect(trigger).toContain("<bdi>EUR</bdi>")
      expect(trigger).toContain('<span class="sr-only">, Euro</span>')
      // Closed popover mounts no inner combobox DOM on the server.
      expect(html).toContain('id="pick-money-currency-panel" role="group"')
      expect(html).toContain("hidden")
      expect(html).not.toContain('role="combobox"')
    })

    it("omits the sr-only name on the trigger button for a code Intl has no name for", () => {
      const html = render(
        <MoneyInput
          value={1}
          currency="BTC"
          id="pick-btc"
          currencies={currencies}
          onCurrencyChange={() => {}}
          onChange={() => {}}
        />,
      )
      const trigger = html.match(/<button[^>]*>[\s\S]*?<\/button>/)?.[0] ?? ""
      expect(trigger).toContain("<bdi>BTC</bdi>")
      expect(trigger).not.toContain("sr-only")
      expect(html).toContain('<span id="pick-btc-currency" class="sr-only">BTC</span>')
    })

    it("uses currencyLabel for the picker label and leaves the trigger button label alone", () => {
      const html = render(
        <MoneyInput
          value={1250}
          currency="EUR"
          id="pick-labelled"
          currencies={currencies}
          currencyLabel="Billing currency"
          onCurrencyChange={() => {}}
          onChange={() => {}}
        />,
      )
      const trigger = html.match(/<button[^>]*>[\s\S]*?<\/button>/)?.[0] ?? ""
      expect(trigger).not.toContain("Billing currency")
      expect(html).toContain('id="pick-labelled-currency-panel"')
    })

    it("disables both the amount input and the unit button when disabled is set", () => {
      const html = render(
        <MoneyInput
          value={1250}
          currency="EUR"
          id="pick-disabled"
          currencies={currencies}
          disabled
          onCurrencyChange={() => {}}
          onChange={() => {}}
        />,
      )
      const amountInput = html.match(/<input[^>]*>/)?.[0] ?? ""
      const trigger = html.match(/<button[^>]*>/)?.[0] ?? ""
      expect(amountInput).toContain("disabled")
      expect(trigger).toContain("disabled")
    })

    it("derives decimals from the matching currency option when decimals is omitted, and lets decimals override it", () => {
      const fromOption = render(
        <MoneyInput
          value={1}
          currency="BTC"
          currencies={currencies}
          onCurrencyChange={() => {}}
          onChange={() => {}}
        />,
      )
      expect(fromOption).toContain('value="0.00000001"')

      const overridden = render(
        <MoneyInput
          value={1}
          currency="BTC"
          decimals={2}
          currencies={currencies}
          onCurrencyChange={() => {}}
          onChange={() => {}}
        />,
      )
      expect(overridden).toContain('value="0.01"')
    })

    it("rounds the unit button's end corners with a compiling utility and respects reduced motion", () => {
      const html = render(
        <MoneyInput
          value={1250}
          currency="EUR"
          id="pick-corners"
          currencies={currencies}
          onCurrencyChange={() => {}}
          onChange={() => {}}
        />,
      )
      const trigger = html.match(/<button[^>]*>/)?.[0] ?? ""
      expect(trigger).toContain("rounded-e-[calc(var(--radius-primary,0.5rem)-1px)]")
      expect(trigger).not.toContain("rounded-e-primary")
      expect(trigger).toContain("motion-reduce:transition-none")
    })
  })
})
