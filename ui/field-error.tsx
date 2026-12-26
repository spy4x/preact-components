import type { JSX } from "preact"
import { fieldErrorClass } from "./field-internals.ts"

// Package-internal: the error line of `Field`, `ToggleField`, `ListField`, `ColorField`,
// `IconPicker` and `FileInput`. Not an entry point; an app gets it through one of those
// components.

/** Props of {@link FieldError}. */
export interface FieldErrorProps {
  /** `id` of the error line while there is an error; `undefined` while there is none. */
  id: string | undefined
  /** The error text, shown only while `id` is set. */
  message?: string | null
}

/**
 * The error line under a field, a polite live region rendered from the first render.
 *
 * Without an error it is an empty `<p>` with no `id` and no class, so it takes no space and
 * nothing can point `aria-describedby` at it. A region that arrives with its message already
 * inside is commonly not announced; only a change to a region already on the page is, so the
 * message is put into this one when it comes. `aria-atomic` makes a screen reader read the whole
 * new message, not only the words that changed from the last one.
 *
 * @param props The error line's id and text, see {@link FieldErrorProps}.
 */
export function FieldError({ id, message }: FieldErrorProps): JSX.Element {
  const shown = id !== undefined
  return (
    <p
      id={id}
      class={shown ? fieldErrorClass : undefined}
      aria-live="polite"
      aria-atomic="true"
    >
      {shown ? message ?? "" : ""}
    </p>
  )
}
