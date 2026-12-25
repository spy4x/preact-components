/**
 * A touch target of 44 px on a phone and the library's own 36 px from `sm` up, for a small button
 * a thumb has to hit. Add it to the button's `class`.
 */
export const TOUCH_TARGET = "min-h-11 min-w-11 justify-center sm:min-h-9 sm:min-w-9"

/**
 * Only the height of a touch target, 44 px on a phone and 36 px from `sm` up, for a control that
 * keeps its own width and alignment: a text link on its own line, a `<summary>`, a checkbox label.
 * An inline link or label also needs `inline-flex items-center`.
 */
export const TOUCH_HEIGHT = "min-h-11 sm:min-h-9"
