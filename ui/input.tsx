import { cn } from "@spy4x/preact-cn"
import type { JSX, Ref, VNode } from "preact"
import { forwardRef } from "./forward-ref.ts"

/**
 * The single-line text control of the library.
 *
 * A real `<input>` with `.pc-input` on it: every native attribute (`type`, `name`, `placeholder`,
 * `required`, `autocomplete`, `disabled`, `aria-*`, …) passes straight through, so nothing the
 * platform already does is reimplemented here. An e-mail, URL or password input is `dir="ltr"`
 * unless `dir` says otherwise, so an address keeps its order in a right-to-left page. So is one
 * whose `autocomplete` names an e-mail, a URL or a password, which keeps a password left to right
 * while a show-password toggle makes it `type="text"`. One whose `autocomplete` names a username
 * (and no e-mail, URL or password) is `dir="auto"`: an Arabic username is typed right to left, a
 * Latin one left to right.
 */
export interface InputProps extends Omit<JSX.InputHTMLAttributes<HTMLInputElement>, "class"> {
  /**
   * Utilities after `.pc-input`, merged through `cn` (#861): of two utilities of one group, the last
   * one stays. Narrowed from Preact's `Signalish<string>`: this package never renders a signal in
   * `class`.
   */
  class?: string
}

/** Multi-line control of the library. Same contract as {@link Input}, on a `<textarea>`. */
export type TextareaProps = Omit<JSX.TextareaHTMLAttributes<HTMLTextAreaElement>, "class"> & {
  /** Utilities after `.pc-textarea`, merged through `cn`; see {@link InputProps.class}. */
  class?: string
}

/** One option of a {@link Select}. `value` keeps its type; the markup stringifies it. */
export interface SelectOption {
  value: number | string
  label: string
}

/** Native `<select>` of the library, with its option list as data. */
export interface SelectProps extends Omit<JSX.SelectHTMLAttributes<HTMLSelectElement>, "class"> {
  /** Utilities after `.pc-select`, merged through `cn`; see {@link InputProps.class}. */
  class?: string
  options: SelectOption[]
  /** Label of a leading empty option. Omit for a select that must always hold a value. */
  placeholder?: string
}

/** Input types whose value is always written left to right, whatever the page's direction. */
const LEFT_TO_RIGHT_TYPES: readonly string[] = ["email", "url", "password"]

/** `autocomplete` tokens of a value written left to right, whatever the input's `type`. */
const LEFT_TO_RIGHT_AUTOCOMPLETE = /\b(?:email|url|current-password|new-password)\b/

/** The `autocomplete` token of a username, which may be written in either direction. */
const USERNAME_AUTOCOMPLETE = /\busername\b/

/** Whether an input's value is an address or a password, by its `type` or its `autocomplete`. */
function writtenLeftToRight(props: InputProps): boolean {
  const autocomplete = String(props.autocomplete ?? props.autoComplete ?? "")
  return LEFT_TO_RIGHT_TYPES.includes(String(props.type)) ||
    LEFT_TO_RIGHT_AUTOCOMPLETE.test(autocomplete)
}

/**
 * Text input: a controlled single-line text box for forms, `value` in and `onInput` or `onChange`
 * out.
 *
 * Has no internal value state: it renders the `value` prop and reports every keystroke through
 * `onInput` (or `onChange`, whichever the caller passes — both get the native event). Keeping a
 * draft inside the component would make the rendered value and the caller's state disagree.
 *
 * Wrapped in `forwardRef` from `./forward-ref.ts` — this package's own, not `preact/compat`'s; see
 * that file for why. Preact strips `ref` off a function component's props and applies it to the
 * component instance rather than a DOM node, so a plain function here would make
 * `<Input ref={box} />` type-check and never reach the native `<input>`. `ref`'s type comes from
 * `InputProps` (via `JSX.InputHTMLAttributes<HTMLInputElement>`), so it is already
 * `Ref<HTMLInputElement>` — no cast needed at the call site.
 */
export const Input: (
  props: InputProps & { ref?: Ref<HTMLInputElement> },
) => VNode | null = forwardRef<HTMLInputElement, InputProps>("Input", function Input(
  { class: className, ...rest },
  ref,
) {
  const autocomplete = String(rest.autocomplete ?? rest.autoComplete ?? "")
  const dir = rest.dir ??
    (writtenLeftToRight(rest)
      ? "ltr"
      : USERNAME_AUTOCOMPLETE.test(autocomplete)
      ? "auto"
      : undefined)
  return <input {...rest} dir={dir} ref={ref} class={cn("pc-input", className)} />
})

/**
 * Text area: a controlled multi-line text box for longer text, such as a comment or a description.
 * See {@link Input} for the state contract and for why it is wrapped in `forwardRef`:
 * `<Textarea ref={box} />` hands `box` the native `<textarea>`.
 */
export const Textarea: (
  props: TextareaProps & { ref?: Ref<HTMLTextAreaElement> },
) => VNode | null = forwardRef<HTMLTextAreaElement, TextareaProps>("Textarea", function Textarea(
  { class: className, ...rest },
  ref,
) {
  return <textarea {...rest} ref={ref} class={cn("pc-textarea", className)} />
})

/**
 * Select dropdown: a controlled native `<select>` whose options are data and whose selected option
 * follows the caller's `value`.
 *
 * The options are data, the selection is the caller's `value` — the selected option is derived from
 * it, never set per option, so a model holding a value no option carries falls back to the browser's
 * blank state instead of mislabelling its first entry. A `placeholder` renders as the leading empty
 * option; without one, pass `value=""` and supply your own empty option in `options`.
 *
 * Wrapped in `forwardRef` like {@link Input}: `<Select ref={box} />` hands `box` the native
 * `<select>`.
 */
export const Select: (
  props: SelectProps & { ref?: Ref<HTMLSelectElement> },
) => VNode | null = forwardRef<HTMLSelectElement, SelectProps>("Select", function Select(
  { class: className, options, placeholder, ...rest },
  ref,
) {
  return (
    <select {...rest} ref={ref} class={cn("pc-select", className)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((option) => (
        <option key={String(option.value)} value={String(option.value)}>{option.label}</option>
      ))}
    </select>
  )
})
