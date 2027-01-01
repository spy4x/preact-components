import { cn } from "@spy4x/preact-cn"
import { IconChevronDown } from "@spy4x/preact-icons"
import { useSignal } from "@preact/signals"
import {
  currencyDecimals,
  type CurrencyOption,
  formatMoney,
  moneyDecimalString,
  parseMoney,
} from "@spy4x/platform/universal/money-core"
import type { JSX } from "preact"
import { useEffect, useId, useLayoutEffect, useRef } from "preact/hooks"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { bidiAmount } from "./bdi.tsx"
import { CurrencyField } from "./currency-field.tsx"
import { dropdownShiftX } from "./dropdown.tsx"
import { useFormat } from "./format.tsx"
import { ENGLISH, translate, useT } from "./i18n.tsx"
import { isPlainEscape } from "./ime.ts"
import { liftPanel } from "./lift-panel.ts"
import { useDismiss } from "./use-dismiss.ts"

/** The bounds a `MoneyInputRangeMessage` reports, in the currency's smallest unit. */
export interface MoneyInputBounds {
  /** Smallest-unit lower bound, when one is set. */
  min?: number
  /** Smallest-unit upper bound, when one is set. */
  max?: number
}

export interface MoneyInputProps {
  /** Amount in `currency`'s smallest unit, or `null` for an empty field. */
  value: number | null
  onChange: (value: number | null) => void
  /**
   * ISO 4217 code, e.g. `"EUR"`, `"JPY"`, `"KWD"`, or an app's own code such as `"BTC"`. Shown
   * inside the field, at its inline end.
   */
  currency: string
  /**
   * Currencies the unit button offers when paired with `onCurrencyChange`. Left out or empty, the
   * unit stays a plain non-interactive label.
   */
  currencies?: readonly CurrencyOption[]
  /**
   * Called with the newly picked currency code when the visitor chooses one from the unit popover.
   * Requires a non-empty `currencies` list to turn the unit into a button.
   */
  onCurrencyChange?: (currency: string) => void
  /**
   * Codes listed first under a Recent heading inside the currency picker popover while the search
   * input is empty.
   */
  recentCurrencies?: readonly string[]
  /**
   * Visible label of the currency picker inside the popover. English default: `"Currency"`,
   * translated through `CurrencyField.label`.
   */
  currencyLabel?: string
  /**
   * BCP 47 locale used to format the shown text and to parse what is typed. Defaults to the region
   * format of the nearest `FormatContext` (`useFormat().locale`), so `1.234,56` reads as `123456`
   * cents for a person in Germany whatever language the words are in.
   */
  locale?: string
  /**
   * How many decimals the smallest unit has: `8` for `BTC`. Defaults to the ISO 4217 table, which
   * a code it lacks cannot rely on.
   */
  decimals?: number
  /** Smallest-unit lower bound. A parsed amount below it is refused, like unparsable text. */
  min?: number
  /** Smallest-unit upper bound. A parsed amount above it is refused, like unparsable text. */
  max?: number
  /**
   * Name of a `<input type="hidden">` this component also renders, carrying the smallest-unit
   * integer (or nothing, when `value` is `null`) — see the class doc for why. Left out, this
   * field posts nothing of its own to a plain form.
   */
  name?: string
  /** Id of the visible control. Generated when left out; inside `Field`, the field's `id` is used. */
  id?: string
  /** Disables the field; like a native disabled input, it then posts no amount. */
  disabled?: boolean
  /**
   * Refuses a form submit while the field is empty, through the visible input's native `required`.
   * `Field` sets it from its own `required`.
   */
  required?: boolean
  placeholder?: string
  /**
   * Renders `autofocus` on the visible input, so a `Modal` (a native `<dialog>` opened with
   * `showModal()`) focuses it on open rather than its close button.
   */
  autoFocus?: boolean
  /** Shown, and announced, when the typed text cannot be parsed as an amount. */
  invalidMessage?: string
  /**
   * Shown, and announced, when the typed amount is past `Number.MAX_SAFE_INTEGER` in the smallest
   * unit, either sign. English default: `"This amount is too large"`.
   */
  tooLargeMessage?: string
  /** Shown, and announced, when a parsed amount falls outside `min`/`max`. */
  rangeMessage?: MoneyInputRangeMessage
  /**
   * Shown, and announced, when the typed amount has more decimals than the currency takes.
   * English default: `"EUR takes up to 2 decimal places"`, `"JPY takes whole amounts only"`.
   */
  decimalsMessage?: MoneyInputDecimalsMessage
  /** Utilities for the bordered box that holds the input and the currency code. */
  class?: string
  "aria-describedby"?: string
  /**
   * Marks the field invalid for a reason the caller knows; `Field` sets it while it carries an
   * error. A message of this component's own marks it too, whatever this says.
   */
  "aria-invalid"?: boolean | string
}

/**
 * A {@link MoneyInputProps.rangeMessage} function. `decimals` is the caller's
 * {@link MoneyInputProps.decimals}, for formatting the bounds.
 */
export type MoneyInputRangeMessage = (
  bounds: MoneyInputBounds,
  currency: string,
  locale: string,
  decimals?: number,
) => string

/**
 * A {@link MoneyInputProps.decimalsMessage} function: `decimals` is how many the currency takes,
 * `0` for one with whole amounts only.
 */
export type MoneyInputDecimalsMessage = (decimals: number, currency: string) => string

function defaultRangeMessage(
  bounds: MoneyInputBounds,
  currency: string,
  locale: string,
  decimals?: number,
): string {
  return rangeWords(ENGLISH, bounds, currency, locale, decimals)
}

/** The range message in `translator`'s words, the amounts in `locale`'s money format. */
function rangeWords(
  translator: Translator<string>,
  { min, max }: MoneyInputBounds,
  currency: string,
  locale: string,
  decimals?: number,
): string {
  const money = (amount: number) => bidiAmount(formatMoney(amount, currency, locale, { decimals }))
  if (min !== undefined && max !== undefined) {
    return translate(
      translator,
      "MoneyInput.rangeBetween",
      `Enter an amount between ${money(min)} and ${money(max)}`,
      { min: money(min), max: money(max) },
    )
  }
  if (min !== undefined) {
    return translate(
      translator,
      "MoneyInput.rangeMin",
      `Enter ${money(min)} or more`,
      { min: money(min) },
    )
  }
  return translate(
    translator,
    "MoneyInput.rangeMax",
    `Enter ${money(max as number)} or less`,
    { max: money(max as number) },
  )
}

/** The decimals message in `translator`'s words. */
function decimalsWords(translator: Translator<string>, decimals: number, currency: string): string {
  if (decimals === 0) {
    return translate(
      translator,
      "MoneyInput.decimalsNone",
      `${currency} takes whole amounts only`,
      { code: currency },
    )
  }
  return translate(
    translator,
    "MoneyInput.decimalsMax",
    `${currency} takes up to ${decimals} decimal ${decimals === 1 ? "place" : "places"}`,
    { code: currency, count: decimals },
  )
}

const TOO_LARGE_MESSAGE = "This amount is too large"

function defaultDecimalsMessage(decimals: number, currency: string): string {
  return decimalsWords(ENGLISH, decimals, currency)
}

/** The optional inputs of {@link resolveMoneyInputEdit}. */
export interface MoneyInputEditOptions {
  /** The currency's decimals, as {@link MoneyInputProps.decimals}. */
  decimals?: number
  /** The message for too many decimals. Default: the English of {@link MoneyInputProps.decimalsMessage}. */
  decimalsMessage?: MoneyInputDecimalsMessage
  /** The message for an amount past the safe range. Default: `"This amount is too large"`. */
  tooLargeMessage?: string
}

/** What one edit of {@link MoneyInput}'s text resolves to — see {@link resolveMoneyInputEdit}. */
export interface MoneyInputEdit {
  /**
   * The new `value` to report through `onChange`. Left out (rather than `undefined` meaning
   * "clear it") when the text does not resolve to a value at all, so a caller can tell "report
   * `null`" apart from "report nothing, the previous value stands" with a plain `"value" in edit`
   * check instead of a second flag.
   */
  value?: number | null
  /** The message to show, or `undefined` to clear whatever was shown before. */
  message: string | undefined
}

/**
 * The input's text, with text that is only spaces removed from the input itself. Blank text means
 * "no amount", but the browser's `required` check reads the raw text and would take three spaces
 * for a value, so Enter would submit a required field with no amount in it.
 */
function withoutBlankText(input: HTMLInputElement | null): string {
  if (!input) return ""
  if (input.value !== "" && input.value.trim() === "") input.value = ""
  return input.value
}

/**
 * The whole decision one edit of {@link MoneyInput}'s text makes, as a pure function with no
 * signal, ref or DOM in it — everything {@link MoneyInput} itself does with an edit is call this
 * and apply the result. Kept separate so every rule below is a plain, fast unit test instead of a
 * simulated keystroke: empty text clears the value; more fraction digits than the currency takes
 * reports `options.decimalsMessage`; an amount beyond `Number.MAX_SAFE_INTEGER` in the smallest
 * unit, either sign, reports `options.tooLargeMessage`, even when `bounds` would also refuse it;
 * other text {@link parseMoney} refuses (a letter, a second decimal mark, …) reports
 * `invalidMessage`; a parsed amount outside `bounds` reports `rangeMessage`. Each of those leaves the value where it was. Anything else reports the
 * parsed value and clears the message.
 */
export function resolveMoneyInputEdit(
  text: string,
  currency: string,
  locale: string,
  bounds: MoneyInputBounds,
  invalidMessage: string,
  rangeMessage: MoneyInputRangeMessage = defaultRangeMessage,
  options: MoneyInputEditOptions = {},
): MoneyInputEdit {
  if (text.trim() === "") return { value: null, message: undefined }

  const {
    decimals,
    decimalsMessage = defaultDecimalsMessage,
    tooLargeMessage = TOO_LARGE_MESSAGE,
  } = options
  const result = parseMoney(text, currency, locale, { decimals })
  if (!result.ok) {
    if (result.error.type === "too-many-decimals") {
      return { message: decimalsMessage(result.error.maxDecimals, currency) }
    }
    if (result.error.type === "too-large") return { message: tooLargeMessage }
    return { message: invalidMessage }
  }

  const { min, max } = bounds
  if ((min !== undefined && result.value < min) || (max !== undefined && result.value > max)) {
    return { message: rangeMessage(bounds, currency, locale, decimals) }
  }

  return { value: result.value, message: undefined }
}

/**
 * The text a person edits: the amount's digits and decimal mark in `locale`, with no currency
 * symbol and no grouping — grouping separators would have to be re-parsed back out on every
 * keystroke for no benefit, since {@link parseMoney} already understands them being absent. Built
 * from {@link moneyDecimalString}'s exact decimal string, not a division by a power of ten: that
 * division is not exact for a `value` near `Number.MAX_SAFE_INTEGER` — see
 * `@spy4x/platform/universal/money`'s module doc.
 */
export function editableText(
  value: number | null,
  currency: string,
  locale: string,
  decimals?: number,
): string {
  if (value === null) return ""
  const digits = currencyDecimals(currency, locale, { decimals })
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: false,
  }).format(moneyDecimalString(value, digits) as unknown as number)
}

/**
 * The currency's name in `language`, `"Euro"` for `EUR` in `en`, or `undefined` for a code `Intl`
 * has no name for, such as an app's own `"USDT"`.
 */
function currencyName(currency: string, language: string): string | undefined {
  if (!/^[A-Za-z]{3}$/.test(currency)) return undefined
  try {
    return new Intl.DisplayNames(language, { type: "currency", fallback: "none" }).of(currency)
  } catch {
    // An unknown language tag: the code alone still names the currency.
    return undefined
  }
}

/**
 * A text field for an amount in `currency`'s smallest unit: `value`/`onChange` carry the integer,
 * exactly the way `MoneyDisplay` renders it. `inputmode="decimal"` brings up the numeric keyboard
 * on a phone, and typing understands `locale`'s own decimal mark — `"12,5"` with `locale="de"`
 * becomes `1250`, the same way it would for `EUR`'s two decimals typed in German.
 *
 * **The field always says which currency it is in.** The code (`EUR`, not `€`, which names a dozen
 * currencies) sits at the inline end of one bordered box, muted and never truncated; the input
 * shrinks instead. It describes the input through `aria-describedby`, with the currency's name for
 * a screen reader when `Intl` knows it ("Currency: Euro", so the code is not read twice). It is
 * not a Tab stop; a click on it focuses the input.
 *
 * With `currencies` and `onCurrencyChange` the code is a button that opens a currency picker. In a
 * table cell that scrolls, the picker opens in the browser's top layer so the cell cannot clip it.
 * Scrolling the field away or resizing the window then closes it, and focus that was inside goes
 * back to the button.
 *
 * **Typing something that does not parse — a letter, a second decimal mark, more fraction digits
 * than the currency allows — leaves `value` exactly where it was** and shows `invalidMessage`
 * (`decimalsMessage` for too many fraction digits, `tooLargeMessage` for an amount past
 * `Number.MAX_SAFE_INTEGER` in the smallest unit, `rangeMessage` when the amount parses but sits
 * outside `min`/`max`) in a live region that is
 * rendered, empty, from the very first render — the same shape `Combobox` uses for its own
 * status text, and for the same reason: a region that arrives with its message already inside it is
 * commonly not announced at all, only a *change* to a region already being watched is.
 *
 * **A message on screen also blocks a real form submit**, through the visible `<input>`'s own
 * `setCustomValidity`: the browser refuses to submit a form with an invalid control, the same way a
 * missing `required` value does. The message shows under the field in a `Field` error's look, and
 * the browser's own bubble is held back so it does not cover it. The typed text and the message
 * both stay exactly as they are when the field loses focus while one stands — blur does *not*
 * silently revert to the last committed amount and drop the message, which would let a person tab
 * past a rejected `20,00` in a field capped at `10.00` and never learn their entry was thrown away.
 * Blur only re-formats the shown text (to `locale`'s canonical grouping-free form) when the last
 * edit resolved to a value and no message is standing.
 *
 * **A plain form never posts a stale amount, not even before hydration.** The visible `<input>`
 * carries no `name`, so it never posts anything of its own. When `name` is given, a second,
 * `type="hidden"` input carries the smallest-unit integer instead (empty string for `null`) — but
 * it starts out `disabled`, which drops it from `FormData` entirely, because Preact's hydration
 * leaves text typed into the visible field before the bundle ran exactly where the browser put it,
 * unparsed. A mount effect reads that text once, resolves it the same way `handleInput` would, and
 * only then re-enables the hidden input — so a form submitted in the gap before hydration posts no
 * amount at all, never the server-rendered one, and a form submitted right after posts what the
 * visitor actually typed while the page was still loading. A `disabled` field keeps the hidden
 * input disabled after mount too, so it posts nothing, the same as a native disabled input.
 *
 * A local `draft` signal holds the edited text — the same "purely visual" local state `Input`'s own
 * house rule allows — and is only resynced from `value`/`currency`/`locale`/`decimals` while the
 * field is not focused, so a value the caller pushes in from outside (a reset, a currency switch)
 * is reflected, but a keystroke never races a render carrying the previous `value`.
 */
export function MoneyInput(
  {
    value,
    onChange,
    currency,
    currencies,
    onCurrencyChange,
    recentCurrencies,
    currencyLabel: currencyLabelProp,
    locale: localeProp,
    decimals,
    min,
    max,
    name,
    id: callerId,
    disabled,
    required,
    placeholder,
    autoFocus,
    invalidMessage: invalidMessageProp,
    rangeMessage: rangeMessageProp,
    decimalsMessage: decimalsMessageProp,
    tooLargeMessage: tooLargeMessageProp,
    class: className,
    "aria-describedby": callerDescribedBy,
    "aria-invalid": callerInvalid,
  }: MoneyInputProps,
): JSX.Element {
  const translator = useT()
  // Read whether or not `locale` is given: a hook is never called conditionally.
  const region = useFormat().locale
  const locale = localeProp ?? region
  const effectiveDecimals = decimals ??
    currencies?.find((option) => option.code === currency)?.decimals
  const picker = currencies?.length && onCurrencyChange ? { currencies, onCurrencyChange } : null
  const interactive = picker !== null
  const invalidMessage = invalidMessageProp ??
    translate(translator, "MoneyInput.invalidMessage", "Enter a valid amount")
  const rangeMessage: MoneyInputRangeMessage = rangeMessageProp ??
    ((bounds, code, format, digits) => rangeWords(translator, bounds, code, format, digits))
  const editOptions: MoneyInputEditOptions = {
    decimals: effectiveDecimals,
    decimalsMessage: decimalsMessageProp ??
      ((digits, code) => decimalsWords(translator, digits, code)),
    tooLargeMessage: tooLargeMessageProp ??
      translate(translator, "MoneyInput.tooLargeMessage", TOO_LARGE_MESSAGE),
  }
  const generatedId = useId()
  const id = callerId ?? generatedId
  const statusId = `${id}-status`
  const currencyId = `${id}-currency`
  const panelId = `${id}-currency-panel`
  const pickerId = `${id}-currency-picker`
  const pickerLabelId = `${id}-currency-picker-label`
  const currencyNameText = currencyName(currency, translator.language)
  const pickerLabel = currencyLabelProp ??
    translate(translator, "CurrencyField.label", "Currency")
  const currencyDescription = currencyNameText === undefined ? currency : translate(
    translator,
    "MoneyInput.currency",
    `Currency: ${currencyNameText}`,
    { name: currencyNameText, code: currency },
  )

  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const focusTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const focusOutTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const returnsFocus = useRef(false)
  const pickerOpen = useSignal(false)
  const open = interactive && pickerOpen.value
  const draft = useSignal(editableText(value, currency, locale, effectiveDecimals))
  const message = useSignal<string | undefined>(undefined)
  const focused = useRef(false)
  const synced = useRef({ value, currency, locale, decimals: effectiveDecimals })
  const mounted = useSignal(false)

  useEffect(() => () => {
    clearTimeout(focusTimer.current)
    clearTimeout(focusOutTimer.current)
  }, [])

  const closePicker = (returnFocus: boolean) => {
    clearTimeout(focusOutTimer.current)
    focusOutTimer.current = undefined
    returnsFocus.current = returnFocus
    pickerOpen.value = false
  }

  useEffect(() => {
    if (open) {
      panelRef.current?.querySelector<HTMLInputElement>("input")?.focus()
      return
    }
    if (!returnsFocus.current) return
    returnsFocus.current = false
    triggerRef.current?.focus()
  }, [open])

  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    panel.style.translate = ""
    const trigger = triggerRef.current
    if (!open || !trigger) return
    // The button, not the field: the field grows when the cell loses the scrollbar the panel gave it,
    // and the panel would then end short of the field's end.
    const lifted = liftPanel(trigger, panel, undefined, () => {
      // `preventScroll`: focus must not pull back the row the person is scrolling away.
      if (panel.contains(document.activeElement)) trigger.focus({ preventScroll: true })
      closePicker(false)
    })
    if (lifted) return lifted.lower
    const dx = dropdownShiftX(
      panel.getBoundingClientRect(),
      document.documentElement.clientWidth,
    )
    if (dx !== 0) panel.style.translate = `${dx}px 0`
  }, [open])

  useLayoutEffect(() => {
    if ((disabled || !interactive) && pickerOpen.value) closePicker(false)
  }, [disabled, interactive])

  useDismiss(rootRef, open, () => closePicker(false))

  // Keeps the browser's own constraint validation in sync with `message`: while a message stands,
  // a real form submit through this control is refused, the same way a missing `required` value
  // is. An effect, not set inline during render,
  // because `inputRef.current` is not attached to the DOM node yet on the render that first sets
  // `message`.
  useEffect(() => {
    inputRef.current?.setCustomValidity(message.value ?? "")
  }, [message.value])

  // Runs once, after hydration attaches. Preact does not overwrite an input's `value` while
  // hydrating, so whatever a visitor typed before the bundle ran is still sitting in the DOM,
  // untouched by `handleInput` and unknown to `draft`, `value` or the hidden input below — see the
  // class doc. Reading it here and resolving it through the same path `handleInput` uses is what
  // makes that typed text (or its rejection) take effect exactly once, the moment it is safe to.
  useEffect(() => {
    const text = withoutBlankText(inputRef.current)
    draft.value = text
    const edit = resolveMoneyInputEdit(
      text,
      currency,
      locale,
      { min, max },
      invalidMessage,
      rangeMessage,
      editOptions,
    )
    message.value = edit.message
    // Both set here rather than left to their own paths. The field may already hold focus from
    // before hydration, when no focus handler existed to record it; without this, every later
    // keystroke that changes the amount would re-format the text under the cursor. And validity is
    // set before the hidden input is enabled below, so no render exists in which the hidden input
    // posts while the browser still thinks refused text is valid.
    focused.current = document.activeElement === inputRef.current
    inputRef.current?.setCustomValidity(edit.message ?? "")
    if ("value" in edit) {
      const resolved = edit.value as number | null
      synced.current = { value: resolved, currency, locale, decimals: effectiveDecimals }
      if (resolved !== value) onChange(resolved)
    } else {
      synced.current = { value, currency, locale, decimals: effectiveDecimals }
    }
    mounted.value = true
  }, [])

  // An amount, currency, locale or decimals changed from outside re-formats the text, unless the
  // visitor is editing it. In a layout effect, not the render body: writing a signal during render
  // re-renders forever, and a plain effect would paint the old text for one frame. It skips the
  // mount, which the hydration effect above settles: the amount that one resolved from
  // pre-hydration text reaches `value` only on the caller's next render.
  const resyncs = useRef(false)
  useLayoutEffect(() => {
    if (!resyncs.current) {
      resyncs.current = true
      return
    }
    const last = synced.current
    if (focused.current) return
    if (
      last.value === value &&
      last.currency === currency &&
      last.locale === locale &&
      last.decimals === effectiveDecimals
    ) return
    draft.value = editableText(value, currency, locale, effectiveDecimals)
    message.value = undefined
    synced.current = { value, currency, locale, decimals: effectiveDecimals }
  }, [value, currency, locale, effectiveDecimals])

  function handleInput(event: JSX.TargetedEvent<HTMLInputElement>) {
    const text = withoutBlankText(event.currentTarget)
    draft.value = text

    const edit = resolveMoneyInputEdit(
      text,
      currency,
      locale,
      { min, max },
      invalidMessage,
      rangeMessage,
      editOptions,
    )
    message.value = edit.message
    if ("value" in edit) onChange(edit.value as number | null)
  }

  function handleFocus() {
    focused.current = true
  }

  function handleBlur() {
    focused.current = false
    // Only re-format when the last edit resolved cleanly. A standing message means the typed text
    // was refused (or fell outside min/max), and blur must not discard it — see the class doc.
    if (message.value === undefined) {
      draft.value = editableText(value, currency, locale, effectiveDecimals)
      synced.current = { value, currency, locale, decimals: effectiveDecimals }
    }
  }

  function handleRootKeyDown(event: JSX.TargetedKeyboardEvent<HTMLDivElement>) {
    if (!open || !isPlainEscape(event)) return
    event.preventDefault()
    event.stopPropagation()
    closePicker(true)
  }

  function handleRootFocusOut(event: JSX.TargetedFocusEvent<HTMLDivElement>) {
    if (!open) return
    const next = event.relatedTarget as Node | null
    if (next !== null) {
      if (!rootRef.current?.contains(next)) closePicker(false)
      return
    }
    clearTimeout(focusOutTimer.current)
    focusOutTimer.current = setTimeout(() => {
      focusOutTimer.current = undefined
      const root = rootRef.current
      if (!pickerOpen.peek() || root === null) return
      const active = document.activeElement
      if (active !== null && active !== document.body && !root.contains(active)) {
        closePicker(false)
      }
    }, 0)
  }

  const describedBy = [callerDescribedBy, currencyId, message.value ? statusId : undefined]
    .filter(Boolean).join(" ")
  const invalid = Boolean(message.value) || callerInvalid === true || callerInvalid === "true"

  return (
    <>
      <div
        ref={interactive ? rootRef : undefined}
        class={cn(
          interactive
            ? "relative flex h-12 w-full items-center gap-2 rounded-primary border bg-surface has-[>input:focus]:ring-2 has-[>input:focus]:ring-focus has-[>input:focus]:ring-offset-2 has-[>input:focus]:ring-offset-focus"
            : "flex h-12 w-full items-center gap-2 rounded-primary border bg-surface pe-3 focus-within:ring-2 focus-within:ring-focus focus-within:ring-offset-2 focus-within:ring-offset-focus",
          invalid ? "border-danger" : "border-strong",
          disabled && "opacity-50",
          className,
        )}
        onKeyDown={interactive ? handleRootKeyDown : undefined}
        onFocusOut={interactive ? handleRootFocusOut : undefined}
      >
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="decimal"
          autocomplete="off"
          value={draft.value}
          disabled={disabled}
          required={required}
          placeholder={placeholder}
          autofocus={autoFocus}
          class="h-full min-w-0 flex-1 rounded-primary bg-transparent ps-3 text-foreground focus:outline-hidden placeholder:text-placeholder disabled:cursor-not-allowed"
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          onInput={handleInput}
          onFocus={handleFocus}
          onBlur={handleBlur}
          // The message under the field already says what is wrong; the browser's own bubble
          // would only cover it. Cancelling `invalid` also stops the browser from focusing the
          // first invalid control, so focus this one when it is first (or outside a form) so its
          // message is read again. Defer focus past the validation pass with a zero-delay timer
          // so a later uncancelled invalid control does not steal it after `invalid` finishes. An
          // empty `required` field has no message of its own, so the browser still says that one.
          onInvalid={(event) => {
            if (message.value === undefined) return
            event.preventDefault()
            const input = event.currentTarget
            const focus = () => {
              clearTimeout(focusTimer.current)
              focusTimer.current = setTimeout(() => {
                focusTimer.current = undefined
                if (inputRef.current?.isConnected) inputRef.current.focus()
              }, 0)
            }
            const elements = input.form?.elements
            if (!elements) {
              focus()
              return
            }
            // Skip wrappers like `<fieldset>`, which match `:invalid` in `querySelector` when a
            // descendant is invalid but have `willValidate === false`.
            for (const element of elements) {
              const control = element as Partial<HTMLInputElement>
              if (control.willValidate && !control.validity?.valid) {
                if (element === input) focus()
                return
              }
            }
          }}
        />
        {picker
          ? (
            <>
              <span id={currencyId} class="sr-only">
                {currencyDescription}
              </span>
              <button
                ref={triggerRef}
                type="button"
                disabled={disabled}
                aria-expanded={open}
                aria-controls={panelId}
                class="inline-flex h-full shrink-0 items-center gap-1 rounded-e-[calc(var(--radius-primary,0.5rem)-1px)] border-s border-strong px-3 text-sm font-medium tabular-nums text-foreground transition-colors duration-150 ease-out motion-reduce:transition-none enabled:hover:bg-hover focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus disabled:cursor-not-allowed"
                onClick={() => {
                  if (disabled) return
                  if (open) closePicker(true)
                  else pickerOpen.value = true
                }}
                onKeyDown={(event) => {
                  if (disabled || open || event.key !== "ArrowDown") return
                  event.preventDefault()
                  pickerOpen.value = true
                }}
              >
                <bdi>{currency}</bdi>
                {currencyNameText !== undefined && (
                  <span class="sr-only">{`, ${currencyNameText}`}</span>
                )}
                <IconChevronDown class="size-4 text-muted" aria-hidden="true" />
              </button>
              <div
                ref={panelRef}
                id={panelId}
                role="group"
                aria-labelledby={open ? pickerLabelId : undefined}
                hidden={!open}
                class="absolute end-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-md bg-surface pc-focus-offset-surface p-3 shadow-popover ring-1 ring-subtle"
              >
                {open && (
                  <>
                    <label
                      for={pickerId}
                      id={pickerLabelId}
                      class="mb-2 block text-xs font-medium text-foreground"
                    >
                      {pickerLabel}
                    </label>
                    <CurrencyField
                      id={pickerId}
                      aria-labelledby={pickerLabelId}
                      value={currency}
                      options={picker.currencies}
                      recent={recentCurrencies}
                      showClearButton={false}
                      onChange={(code) => {
                        if (code !== null && code !== currency) picker.onCurrencyChange(code)
                        closePicker(true)
                      }}
                    />
                  </>
                )}
              </div>
            </>
          )
          : (
            <span
              id={currencyId}
              class="shrink-0 select-none text-sm tabular-nums text-muted"
              // A pointer on the unit means the field; it is text, not a control, so the keyboard
              // never stops here.
              onMouseDown={(event) => {
                event.preventDefault()
                inputRef.current?.focus()
              }}
            >
              {currencyNameText === undefined ? currency : (
                <>
                  <span aria-hidden="true">{currency}</span>
                  <span class="sr-only">{currencyDescription}</span>
                </>
              )}
            </span>
          )}
      </div>
      {name !== undefined && (
        <input
          type="hidden"
          name={name}
          value={value === null ? "" : String(value)}
          disabled={disabled || !mounted.value}
        />
      )}
      {/* While it holds a message, the region looks like a `Field` error. */}
      <span
        id={statusId}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        class={message.value ? "mt-2 block text-sm text-danger" : undefined}
      >
        {message.value ?? ""}
      </span>
    </>
  )
}
