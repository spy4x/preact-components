/**
 * The submenu-exit keyboard decision behind `CommandPalette`. Apart from the component so it can
 * be tested without a browser. Not an entry point of the package: an app imports
 * `./command-palette.tsx` alone.
 *
 * @module
 */

/**
 * Whether a key press in a {@link CommandPalette} submenu leaves that submenu for its parent.
 *
 * @param event Key press, or anything shaped like one.
 * @param value Current text in the search field.
 * @param inSubmenu Whether the palette is currently inside a submenu.
 */
export function commandPaletteLeavesSubmenu(
  event: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey"> & {
    repeat?: boolean
  },
  value: string,
  inSubmenu: boolean,
): boolean {
  const modified = event.ctrlKey || event.metaKey || event.altKey
  return event.key === "Backspace" && !event.repeat && !modified && value === "" && inSubmenu
}
