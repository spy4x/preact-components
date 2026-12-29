/**
 * The `name` of the exclusive `<details>` group that every library menu drawn as a `<details>` joins:
 * a `Dropdown` before it hydrates, and `SiteHeader`'s mobile menu. The browser closes the other
 * members when one opens, with no JavaScript. A hydrated `Dropdown` closes them as it opens too.
 */
export const MENU_GROUP = "pc-menu"
