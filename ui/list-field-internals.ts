/**
 * The keyboard decision behind `ListField`. Apart from the component so it can be tested without a
 * browser. Not an entry point of the package: an app imports `./list-field.tsx` alone.
 *
 * @module
 */
import { isImeKeyPress } from "./ime.ts"

/**
 * Whether a key press in a {@link ListField} line inserts a line after it or removes it.
 *
 * @param event Key press, or anything shaped like one.
 * @param index Zero-based position of the focused line.
 * @param value Current text of the focused line.
 */
export function listFieldKeyAction(
  event: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey"> & {
    repeat?: boolean
    isComposing?: boolean
    keyCode?: number
  },
  index: number,
  value: string,
): "insert" | "remove" | undefined {
  if (isImeKeyPress({ isComposing: event.isComposing === true, keyCode: event.keyCode ?? 0 })) {
    return undefined
  }
  if (event.key === "Enter") return "insert"
  if (
    event.key === "Backspace" && !event.repeat &&
    !(event.altKey || event.ctrlKey || event.metaKey) &&
    index > 0 && value === ""
  ) {
    return "remove"
  }
  return undefined
}
