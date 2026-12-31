/**
 * The `name` of the exclusive `<details>` group that every library menu drawn as a `<details>` joins:
 * a `Dropdown` before it hydrates, and `SiteHeader`'s mobile menu. The browser closes the other
 * members when one opens, with no JavaScript. A hydrated `Dropdown` closes them as it opens too.
 */
export const MENU_GROUP = "pc-menu"

/**
 * Whether a `focusout` that names `next` as its `relatedTarget` takes focus out of the open `menu`,
 * so the menu should close before it hides the control that focus reached.
 *
 * Three moves leave the menu open. A `null` `next` names no element, as when the person switches
 * to another window. A `next` around the menu is a click on a spot that takes no focus, or on a link
 * in Safari: closing there would lose the click. A `next` in a modal dialog that does not hold the
 * menu is a dialog above it, which hands focus back to the control that opened it.
 *
 * @param menu The menu's `<details>`.
 * @param next The event's `relatedTarget`.
 * @returns `true` when the menu should close.
 */
export function focusLeavesMenu(menu: Element, next: EventTarget | null): boolean {
  if (!(next instanceof Element) || menu.contains(next) || next.contains(menu)) return false
  return next.closest("dialog:modal")?.contains(menu) ?? true
}
