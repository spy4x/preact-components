/**
 * Package-internal context and classes shared with `Field`:
 *
 * - `FieldLabelTarget`: provided by `Field` and read by `CurrencyField`.
 * - `fieldErrorClass`: used by `FieldError`, `FileInput` (for its rejection line) and `TagInput`
 *   (for its deprecated error line).
 * - `fieldHintClass`: used by `Field` and `FileInput` (for its deprecated `hint`).
 *
 * Not an entry point of the package: an app wraps its control in `./field.tsx`'s `Field`.
 *
 * @module
 */

import { createContext } from "preact"

/**
 * The id `Field`'s visible label points at through `for`,
 * or `undefined` when it has no label or points it nowhere. A control that names itself by default,
 * such as `CurrencyField`, reads it and drops its own `aria-label` when the id is its own, because
 * an `aria-label` would win over the label a sighted person reads.
 */
export const FieldLabelTarget = createContext<string | undefined>(undefined)

/** The error line under a field: `mt-2 text-sm text-danger`. */
export const fieldErrorClass = "mt-2 text-sm text-danger"

/** The hint line under a field: `mt-2 text-sm text-muted`. */
export const fieldHintClass = "mt-2 text-sm text-muted"
