// Not exported from the package: the listbox pieces `Combobox` and `TagInput` share, so both popups
// look and read the same without either component exporting its internals.
import { join } from "@spy4x/preact-cn/join"
import type { Signal } from "@preact/signals"
import { dropdownOpensUp, viewportBottom } from "./dropdown-flip.ts"

/** Position the open panel before paint, lifting it out of a scrolling cell's clip. */
export function placeListbox(
  field: HTMLElement,
  panel: HTMLElement,
  autoOpensUp: Signal<boolean>,
  close: () => void,
  messageInPanel = false,
): (() => void) | undefined {
  const { style } = panel
  const cell = "showPopover" in panel && field.closest("td, th")
  const lift = cell && /auto|scroll/.test(getComputedStyle(cell).overflow)
  if (lift) {
    // Keep the list and its live messages in the same DOM tree, outside the cell's clip.
    style.cssText = `position:fixed;inset:auto;margin:0;color:${getComputedStyle(panel).color}`
    panel.popover = "manual"
    panel.showPopover()
  }
  const anchor = field.getBoundingClientRect()
  if (lift) style.width = `${anchor.width}px`
  const bottom = viewportBottom()
  const height = panel.offsetHeight
  const below = bottom - anchor.bottom
  const gap = 4 // The listbox's mt-1 / mb-1.
  const up = lift
    ? height + gap > below && anchor.top > below
    : dropdownOpensUp(anchor, height, bottom)
  autoOpensUp.value = up
  // Marked now, not by the render this write sets off, so effects read the final placement.
  panel.toggleAttribute("data-opens-up", up)
  if (!lift) return

  // When neither side fits, scroll the roomier side.
  const room = Math.max(0, (up ? anchor.top : below) - gap)
  if (messageInPanel || height > room) {
    style.maxHeight = `${room}px`
    style.overflowY = "auto"
  }
  style.left = `${anchor.left}px`
  style[up ? "bottom" : "top"] = `${(up ? innerHeight - anchor.top : anchor.bottom) + gap}px`
  const dismissIfMoved = () => {
    const current = field.getBoundingClientRect()
    if (current.top !== anchor.top || current.left !== anchor.left) close()
  }
  const viewport = globalThis
  viewport.addEventListener("scroll", dismissIfMoved, true)
  viewport.addEventListener("resize", close)
  return () => {
    viewport.removeEventListener("scroll", dismissIfMoved, true)
    viewport.removeEventListener("resize", close)
    panel.removeAttribute("popover")
    panel.removeAttribute("style")
  }
}

/*
 * `min-h-11` makes every row a 44 px touch target, as tall as the library's other touch targets.
 * The classes are joined, not merged, so each state picks its own text, fill, weight and cursor
 * and no two utilities of one group reach a row: the highlighted row repaints the background, the
 * selected row repaints the text.
 */
const optionClasses = "flex min-h-11 items-center gap-2 py-2 text-sm break-words"

const panelBaseClasses =
  "absolute z-50 w-full rounded-md border border-control bg-surface shadow-popover"

/**
 * The popup panel beside the field: where it sits and how it is drawn, without its scrolling.
 *
 * @param opensUp Whether the panel sits above the field instead of below it.
 */
export function listboxPanelClass(opensUp = false): string {
  return join(panelBaseClasses, opensUp ? "bottom-full mb-1" : "mt-1")
}

/**
 * Classes of the popup listbox itself, before the caller's own.
 *
 * @param opensUp Whether the listbox sits above the field instead of below it.
 */
export function listboxClass(opensUp = false): string {
  return join(listboxPanelClass(opensUp), "max-h-60 sm:max-h-80 overflow-y-auto")
}

/** Which states one option row is drawn in. */
export interface ListboxOptionLook {
  /** The keyboard is on this row. */
  active: boolean
  /** The row is the picked value. */
  selected: boolean
  /** The row cannot be picked. */
  disabled: boolean
  /** The row is a group's own item, drawn as the group's heading (`Combobox`'s `isGroupLead`). */
  lead?: boolean
  /** The row sits under a lead row, so it is indented past the lead's text. */
  indent?: boolean
}

/** Classes of a group's heading when no item leads the group: a label, not an option. */
export const listboxHeadingClasses = "px-3 pt-2 pb-1 text-xs font-medium text-muted break-words"

/**
 * Class list of one `role="option"` row.
 *
 * @param look The states the row is in.
 */
export function listboxOptionClass(
  { active, selected, disabled, lead = false, indent = false }: ListboxOptionLook,
): string {
  return join(
    optionClasses,
    indent ? "ps-8 pe-3" : "px-3",
    selected
      ? active ? "bg-selected-soft-hover" : "bg-selected-soft"
      : active
      ? "bg-hover"
      : undefined,
    active ? "font-semibold" : selected || lead ? "font-medium" : undefined,
    selected ? "text-selected" : "text-foreground",
    active ? undefined : selected ? "hover:bg-selected-soft-hover" : "hover:bg-hover",
    disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
  )
}
