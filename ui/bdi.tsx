/**
 * A value inside a translated sentence, kept in its own direction (#876): a Latin file name in an
 * Arabic message, or an Arabic one in an English message, stays whole and in its own order, and
 * its punctuation does not jump to the other end of the sentence.
 */

import type { JSX } from "preact"

/** The marker a message is filled with, to find where the value goes. */
const VALUE_SLOT = "\u0001"

/**
 * `translate="no"` on a `<bdi>` drawn in the browser. Preact sets `translate` as the element's
 * boolean property there, which turns the string `"no"` into `translate="yes"`; only the server
 * render writes the string as it is.
 */
function untranslated(bdi: HTMLElement | null): void {
  bdi?.setAttribute("translate", "no")
}

/** `translate="no"` as the server writes it; Preact types `translate` as a boolean property. */
const NO = "no" as unknown as boolean

/**
 * A value, such as a file name or a user's name, kept in its own text direction inside a translated
 * sentence: `message` filled with `value`, the value drawn in a `<bdi translate="no">`, so a
 * browser's page translation leaves it alone. The message is filled with a marker and the value
 * drawn where the marker landed. A message that drops the marker, repeats it, or holds one of its
 * own (the text left around the marker differs from the message filled with nothing) is drawn as
 * it is, filled with the plain value.
 *
 * @param props.message The sentence, as a label function of the value.
 * @param props.value The value, such as a name the user gave.
 */
export function Isolated(
  { message, value }: { message: (value: string) => string; value: string },
): JSX.Element {
  const parts = message(VALUE_SLOT).split(VALUE_SLOT)
  if (parts.length !== 2 || message("") !== parts.join("")) return <>{message(value)}</>
  return (
    <>
      {parts[0]}
      <bdi translate={NO} ref={untranslated}>{value}</bdi>
      {parts[1]}
    </>
  )
}

/**
 * `value` between Unicode's first-strong isolate and its closing mark: what `<bdi>` does, for text
 * that cannot hold markup, such as a message kept in state or an `aria-label`.
 *
 * @param value The value to keep in its own direction.
 */
export function isolate(value: string): string {
  return `\u2068${value}\u2069`
}
