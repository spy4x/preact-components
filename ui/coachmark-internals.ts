/**
 * The Escape key decision behind `Coachmark`. Apart from the component so it can be tested without
 * a browser. Not an entry point of the package: an app imports `./coachmark.tsx` alone.
 *
 * @module
 */

import { isPlainEscape } from "./ime.ts"

/**
 * Whether a document-level key press should close an open {@link Coachmark}.
 *
 * @param event Key press, or anything shaped like one.
 * @param open Whether the coachmark is currently open.
 */
export function coachmarkClosesOnKey(
  event: Pick<KeyboardEvent, "key" | "defaultPrevented"> & {
    isComposing?: boolean
    keyCode?: number
  },
  open: boolean,
): boolean {
  return open && !event.defaultPrevented &&
    isPlainEscape({
      key: event.key,
      isComposing: event.isComposing === true,
      keyCode: event.keyCode ?? 0,
    })
}
