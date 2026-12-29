import { useEffect } from "preact/hooks"
import { MENU_GROUP } from "./menu-group.ts"
import { isPlainEscape } from "./ime.ts"

/**
 * Close the open menu `<details>` around the pressed element and focus its summary. A press
 * another handler took, one outside every open menu, and one in a dialog nearer than the menu are
 * left alone.
 */
function closeMenuOnEscape(event: KeyboardEvent): void {
  if (event.defaultPrevented || !isPlainEscape(event)) return
  if (!(event.target instanceof Element)) return
  const layer = event.target.closest(`dialog, details[name="${MENU_GROUP}"][open]`)
  if (!(layer instanceof HTMLDetailsElement)) return
  event.preventDefault()
  layer.open = false
  layer.querySelector<HTMLElement>(":scope > summary")?.focus()
}

/**
 * Renders nothing; once mounted, Escape closes the open server-rendered menu that holds focus, a
 * `Dropdown`, a `LanguagePicker` with `mode="menu"` or `SiteHeader`'s phone menu, and moves focus
 * to the button that opened it.
 *
 * For a page that never hydrates those menus: a hydrated one closes on Escape by itself. Escape
 * does nothing while focus is outside the open menu, and a dialog opened over a menu closes alone.
 *
 * Made to be a server-rendered page's tiny island under a strict Content Security Policy: it
 * emits no inline `<script>`. Re-export it from a file in `islands/` and render it once per page:
 *
 * ```tsx
 * // islands/menu-escape.tsx
 * export { MenuEscape as default } from "@spy4x/preact-ui/menu-escape"
 *
 * // the page's frame
 * import MenuEscape from "../islands/menu-escape.tsx"
 * <SiteHeader brand="Acme" links={links} actions={languageMenu} />
 * <MenuEscape />
 * ```
 *
 * @returns Nothing.
 */
export function MenuEscape(): null {
  useEffect(() => {
    // On `window`, after every `document` listener: a hydrated menu takes its own Escape first.
    globalThis.addEventListener("keydown", closeMenuOnEscape)
    return () => globalThis.removeEventListener("keydown", closeMenuOnEscape)
  }, [])
  return null
}
