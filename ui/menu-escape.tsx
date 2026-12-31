import { useEffect } from "preact/hooks"
import { focusLeavesMenu, MENU_GROUP } from "./menu-group.ts"
import { isPlainEscape } from "./ime.ts"

/**
 * Renders nothing; once mounted, Escape closes the open server-rendered menu that holds focus, a
 * `Dropdown`, a `LanguagePicker` with `mode="menu"` or `SiteHeader`'s phone menu, and moves focus
 * to the button that opened it. The menu also closes when focus moves out of it, as when Tab passes
 * its last item, so it never hides the focused control; focus stays where it went.
 *
 * For a page that never hydrates those menus: a hydrated one does both by itself. Escape does
 * nothing while focus is outside the open menu, and a dialog opened over a menu closes alone. The
 * menu stays open while that dialog has focus and when the person switches to another window.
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
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isPlainEscape(event)) return
      if (!(event.target instanceof Element)) return
      // A dialog nearer than the menu keeps its own Escape.
      const layer = event.target.closest(`dialog, details[name="${MENU_GROUP}"][open]`)
      if (!(layer instanceof HTMLDetailsElement)) return
      event.preventDefault()
      layer.open = false
      layer.querySelector<HTMLElement>(":scope > summary")?.focus()
    }
    const onFocusOut = ({ target, relatedTarget }: FocusEvent) => {
      if (!(target instanceof Element)) return
      const menu = target.closest<HTMLDetailsElement>(`details[name="${MENU_GROUP}"][open]`)
      if (menu && focusLeavesMenu(menu, relatedTarget)) menu.open = false
    }
    // On `window`, after every `document` listener: a hydrated menu takes its own Escape first.
    globalThis.addEventListener("keydown", onKeyDown)
    globalThis.addEventListener("focusout", onFocusOut)
    return () => {
      globalThis.removeEventListener("keydown", onKeyDown)
      globalThis.removeEventListener("focusout", onFocusOut)
    }
  }, [])
  return null
}
