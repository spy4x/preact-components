/** Where focus goes once the next list has rendered. */
export type FocusTarget = { index: number; atEnd: boolean } | "add" | null

/** A focus target, and how many lines the change that set it asked the parent for. */
export interface PendingFocus {
  target: FocusTarget
  length: number
}

/**
 * The target to focus now that the list has `length` lines: the pending one when the parent
 * accepted the change that set it, else none. A parent that ignored `onChange` leaves a target
 * whose length does not match, and a later, unrelated change must not move focus to it.
 *
 * @param pending The target set by the last insert or remove, or `null`.
 * @param length How many lines the list has now.
 */
export function focusTarget(pending: PendingFocus | null, length: number): FocusTarget {
  return pending !== null && pending.length === length ? pending.target : null
}
