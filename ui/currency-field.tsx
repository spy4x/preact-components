import { useSignal } from "@preact/signals"
import type { CurrencyOption } from "@spy4x/platform/universal/money-core"
import { searchEntries } from "@spy4x/platform/universal/text"
import type { JSX } from "preact"
import { useContext } from "preact/hooks"
import { Combobox } from "./combobox.tsx"
import { FieldLabelTarget } from "./field-internals.ts"
import { useLabels } from "./i18n.tsx"

/** A query with a letter or a digit; anything else is symbols, which a word search folds away. */
const WORDS = /[\p{L}\p{N}]/u

/**
 * The most traded currencies, most traded first (BIS triennial survey). Among options a search
 * scores equally, these come first in this order: `dollar` lists USD before AUD. One string, since
 * the guide's i18n guard reads a bare `"AUD"` literal as a word that skipped the catalog.
 */
const COMMON = "USD EUR JPY GBP CNY AUD CAD CHF HKD SGD".split(" ")

/** Where `code` stands in {@link COMMON}; any other code comes after all of them. */
function commonRank(code: string): number {
  const rank = COMMON.indexOf(code)
  return rank === -1 ? COMMON.length : rank
}

const englishNames = new Intl.DisplayNames("en", { type: "currency" })

/** What a search needs of an option, kept while the option lives so a keystroke reuses it. */
interface Entry {
  label: string
  aliases: string[]
  /** The symbol and the symbol aliases, lower case: the aliases minus the code and English name. */
  symbols: string[]
}

const entries = new WeakMap<CurrencyOption, Entry>()

function entryOf(option: CurrencyOption): Entry {
  let entry = entries.get(option)
  if (!entry) {
    const english = intlOrUndefined(() => englishNames.of(option.code))
    const symbols = [option.symbol, ...option.aliases]
      .filter((alias) => alias !== option.code && alias !== english)
      .map((symbol) => symbol.toLowerCase())
    entry = { label: option.name, aliases: option.aliases, symbols }
    entries.set(option, entry)
  }
  return entry
}

/** What `read` returns, or `undefined` when `Intl` rejects the code, such as an app's own. */
function intlOrUndefined(read: () => string | undefined): string | undefined {
  try {
    return read()
  } catch {
    return undefined
  }
}

const rowSymbols = new WeakMap<CurrencyOption, string | null>()

/**
 * The symbol a row shows: `symbol`, or the English narrow symbol when `symbol` is only the code
 * (฿ for THB), or `null` when both are the code, as for a custom code `Intl` cannot format.
 */
function rowSymbolOf(option: CurrencyOption): string | null {
  let symbol = rowSymbols.get(option)
  if (symbol === undefined) {
    const narrow = option.symbol !== option.code
      ? option.symbol
      : intlOrUndefined(() =>
        new Intl.NumberFormat("en", {
          style: "currency",
          currency: option.code,
          currencyDisplay: "narrowSymbol",
        }).formatToParts(0).find((part) => part.type === "currency")?.value
      )
    symbol = narrow && narrow !== option.code ? narrow : null
    rowSymbols.set(option, symbol)
  }
  return symbol
}

/**
 * The options `CurrencyField` lists for `query`, best first.
 *
 * - An empty query lists the codes in `recent`, once each in first-seen order, skipping unknown
 *   codes, then every other option in its own order.
 * - A query with a letter or a digit puts the option whose code it is first, then those whose
 *   symbol or symbol alias it is in any case (`R$`, `r$` → BRL), then the rest as `searchEntries`
 *   ranks them over the name and the aliases (the code, the English name and the symbols): `eur`,
 *   `euro` and `EUR` all put EUR first. Options the search scores equally keep their order, except
 *   that the most traded currencies come first, so `dollar` lists USD first.
 * - A query of symbols only (`€`, `$`) lists the options whose symbol it is, then those whose narrow
 *   symbol it is, since a word search would match every option.
 */
export function filterCurrencies(
  options: readonly CurrencyOption[],
  query: string,
  recent: readonly string[] = [],
): CurrencyOption[] {
  const typed = query.trim()
  if (!typed) {
    const byCode = new Map<string, CurrencyOption>()
    for (const option of options) {
      if (!byCode.has(option.code)) byCode.set(option.code, option)
    }
    const seen = new Set<CurrencyOption>()
    const first: CurrencyOption[] = []
    for (const code of recent) {
      const option = byCode.get(code)
      if (!option || seen.has(option)) continue
      seen.add(option)
      first.push(option)
    }
    return [...first, ...options.filter((option) => !seen.has(option))]
  }
  if (!WORDS.test(typed)) {
    const bySymbol = options.filter((option) => option.symbol === typed)
    const byNarrow = options.filter((option) =>
      !bySymbol.includes(option) && option.aliases.includes(typed)
    )
    return [...bySymbol, ...byNarrow]
  }
  const code = typed.toUpperCase()
  const folded = typed.toLowerCase()
  const byEntry = new Map(options.map((option) => [entryOf(option), option]))
  const matches = searchEntries(typed, [...byEntry.keys()])
  matches.sort((a, b) =>
    b.score - a.score ||
    commonRank(byEntry.get(a.entry)!.code) - commonRank(byEntry.get(b.entry)!.code)
  )
  const ranked = matches.map((match) => byEntry.get(match.entry)!)
  const exact = ranked.filter((option) => option.code === code)
  const bySymbol = ranked.filter((option) =>
    option.code !== code && entryOf(option).symbols.includes(folded)
  )
  return [
    ...exact,
    ...bySymbol,
    ...ranked.filter((option) => !exact.includes(option) && !bySymbol.includes(option)),
  ]
}

/** The English words of `CurrencyField`, each one a prop of its own. */
const CURRENCY_FIELD_LABELS = {
  label: "Currency",
  placeholder: "Code, name or symbol",
  recent: "Recent",
  option: (name: string, code: string) => `${name} (${code})`,
  empty: (query: string) => `No currency matches “${query}”. Try its 3-letter code, such as EUR.`,
  count: (count: number) => count === 1 ? "1 currency" : `${count} currencies`,
  clear: "Clear currency",
  required: "Choose a currency",
}

export interface CurrencyFieldProps {
  /** The chosen ISO 4217 code, or an app's own code such as `"BTC"`; `null` for none. */
  value: string | null
  /** Called with the chosen code, or `null` when the clear button empties the field. */
  onChange: (code: string | null) => void
  /**
   * Every currency to offer, in listing order: ts-libs' `currencyOptions(locale)`, names in the
   * interface language and sorted by them, plus any coin the app adds.
   */
  options: readonly CurrencyOption[]
  /**
   * Codes the person used lately, grouped first under the recent heading in this order while
   * nothing is typed.
   */
  recent?: readonly string[]
  /** Heading over the `recent` currencies while nothing is typed. Default `"Recent"`, translated. */
  recentLabel?: string
  /** `id` of the search input, for a `<label for>`; `Field` sets it. */
  id?: string
  /**
   * Accessible name when no visible label names the field. Default `"Currency"`, translated. Left
   * off while `aria-labelledby` is set or a `Field`'s label points at `id`, so the name a person
   * hears is the label they see.
   */
  ariaLabel?: string
  /** `id` of the visible label that names the field; it wins over `ariaLabel`. */
  "aria-labelledby"?: string
  /** A currency must be chosen; `Field` sets it from its own `required`. */
  required?: boolean
  /** Ids of the elements that describe the field; `Field` sets it. */
  "aria-describedby"?: string
  /** Marks the field invalid; `Field` sets it while it carries an error. */
  "aria-invalid"?: boolean | string
  /** Shown while nothing is chosen. Default `"Code, name or symbol"`, translated. */
  placeholder?: string
  /**
   * Renders `autofocus` on the input, so a `Modal` focuses it on open. Like any focus, it leaves
   * the list closed; typing, an arrow key or a click opens it.
   */
  autoFocus?: boolean
  /** How a chosen currency reads in the closed field. Default `"Euro (EUR)"`, translated. */
  optionLabel?: (name: string, code: string) => string
  /**
   * A short note for one option, such as `"No exchange rate"`, shown muted on a second line under
   * its name and read after the code and the name. `undefined` or `""` shows none. Search and the
   * closed field's text ignore it. A plain `Combobox` takes the same through `renderOption`.
   */
  optionNote?: (option: CurrencyOption) => string | undefined
  /** Shown when the query matches nothing. Default names the query and suggests the code. */
  emptyMessage?: (query: string) => string
  /** How many currencies the query left, for a screen reader. Default `"3 currencies"`. */
  countMessage?: (count: number) => string
  /** Render the clear button. Defaults to `true`; it only appears when there is something to clear. */
  showClearButton?: boolean
  /** Accessible name of the clear button. Default `"Clear currency"`, translated. */
  clearLabel?: string
  /** What the browser shows on a submit with nothing chosen. Default `"Choose a currency"`. */
  requiredMessage?: string
  /** Utilities for the wrapper, appended after the combobox's own. */
  class?: string
}

/**
 * Picks a currency by its code, its name or its symbol: a {@link Combobox} of `options`.
 *
 * Typing `euro`, `eur` or `€` puts the euro first and highlighted, so Enter picks it; with nothing
 * typed, the `recent` codes come first under a `Recent` heading (omitted when none match). A row
 * shows the code in a fixed column, the name, and the symbol at the end when it differs from the
 * code, else the narrow symbol (฿ for THB) when there is one (hidden from screen readers, which
 * hear the name), with an `optionNote` muted under the name. The closed field reads `Euro (EUR)`.
 * Every word is a prop with a translated default.
 *
 * It has no `name` and posts nothing in a form: read its value from the caller's own state, not
 * from the form's data.
 */
export function CurrencyField(
  {
    value,
    onChange,
    options,
    recent,
    recentLabel,
    id,
    ariaLabel,
    "aria-labelledby": labelledBy,
    required,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
    placeholder,
    autoFocus,
    optionLabel,
    optionNote,
    emptyMessage,
    countMessage,
    showClearButton = true,
    clearLabel,
    requiredMessage,
    class: className,
  }: CurrencyFieldProps,
): JSX.Element {
  const text = useLabels("CurrencyField", CURRENCY_FIELD_LABELS, {
    label: ariaLabel,
    placeholder,
    recent: recentLabel,
    option: optionLabel,
    empty: emptyMessage,
    count: countMessage,
    clear: clearLabel,
    required: requiredMessage,
  }, { option: ["name", "code"], empty: ["query"], count: ["count"] })
  const fieldLabelTarget = useContext(FieldLabelTarget)
  const named = labelledBy !== undefined || (id !== undefined && fieldLabelTarget === id)
  const chosen = value === null ? null : options.find((option) => option.code === value) ?? null
  const query = useSignal("")
  const recentCodes = new Set<string>()
  if (recent?.length) {
    const available = new Set(options.map((option) => option.code))
    for (const code of recent) {
      if (available.has(code)) recentCodes.add(code)
    }
  }
  const recentGroup = { id: "recent", label: text.recent }
  // Read `query.peek()` inside `groupOf` so `Combobox`'s synchronous `onTyped` sees the updated
  // draft immediately and keeps search results flat without stale highlight indices.
  const groupOf = recentCodes.size > 0 && query.value.trim() === ""
    ? (option: CurrencyOption) =>
      query.peek().trim() === "" && recentCodes.has(option.code) ? recentGroup : undefined
    : undefined
  return (
    <Combobox<CurrencyOption>
      items={options}
      value={chosen}
      onChange={(option) => onChange(option?.code ?? null)}
      getLabel={(option) => text.option(option.name, option.code)}
      filter={(items, query) => filterCurrencies(items, query, recent)}
      groupOf={groupOf}
      groupedLabel={(label) => label}
      onQueryChange={(next) => {
        query.value = next
      }}
      renderOption={(option) => {
        const note = optionNote?.(option)
        const symbol = rowSymbolOf(option)
        // `bdi` isolates the symbol and takes its direction from its first strong letter, so "A$"
        // stays "A$" on a right-to-left page and an Arabic symbol stays right to left.
        return (
          <span class="flex w-full items-baseline gap-3">
            <span class="min-w-[4ch] font-medium tabular-nums">{option.code}</span>
            <span class="flex-1">
              <span class="block">{option.name}</span>
              {note && <span class="block text-sm font-normal text-muted" data-note>{note}</span>}
            </span>
            {symbol && <bdi class="text-muted" aria-hidden="true">{symbol}</bdi>}
          </span>
        )
      }}
      id={id}
      ariaLabel={named ? undefined : text.label}
      aria-labelledby={labelledBy}
      required={required}
      requiredMessage={text.required}
      aria-describedby={describedBy}
      aria-invalid={invalid}
      placeholder={text.placeholder}
      autoFocus={autoFocus}
      emptyMessage={text.empty}
      countMessage={text.count}
      showClearButton={showClearButton}
      clearLabel={text.clear}
      class={className}
    />
  )
}
