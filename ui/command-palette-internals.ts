/**
 * The keyboard and selection decisions behind `CommandPalette`, testable without a browser.
 * Not an entry point of the package.
 *
 * @module
 */

import { comboboxKeyAction } from "./combobox.tsx"
import { comboboxKey } from "./combobox-internals.ts"
import type { CommandPaletteGroup, CommandPaletteOption } from "./command-palette.tsx"
import { isImeKeyPress } from "./ime.ts"

/** The displayed highlight can be clamped while the stored index still refers to older rows. */
interface PaletteState {
  flat: readonly CommandPaletteOption[]
  groups: readonly CommandPaletteGroup<CommandPaletteOption>[]
  active: number
  activeIndex: number
  level: CommandPaletteOption | undefined
  value: string
  waiting: boolean
  busy: boolean
  early?: boolean
}

/** A text command opens a prompt once. Inside that prompt it becomes the result to pick. */
function opensLevel(option: CommandPaletteOption, level: CommandPaletteOption | undefined) {
  return option !== level && (option.children !== undefined || option.takesText)
}

/** Undefined leaves the key to the browser. A number moves the highlight, "hold" consumes only. */
export function paletteKey(
  event: Pick<
    KeyboardEvent,
    "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "repeat" | "isComposing" | "keyCode"
  >,
  state: PaletteState,
) {
  if (isImeKeyPress(event)) return
  const { level, active, activeIndex, flat, groups } = state
  if (commandPaletteLeavesSubmenu(event, state.value, level !== undefined)) return "back"
  const alternative = event.ctrlKey || event.metaKey
  const modified = alternative || event.altKey
  const highlighted = flat[active]
  if (
    event.key === "Tab" && !event.shiftKey && !modified && highlighted &&
    opensLevel(highlighted, level)
  ) return { select: active, alternative }

  // Movement over stale rows would highlight a different row from the one Enter will pick.
  if (state.waiting && /^(Arrow(Up|Down)|Home|End|Page(Up|Down))$/.test(event.key)) return "hold"
  if ((event.key === "PageUp" || event.key === "PageDown") && !modified) {
    let previous = 0
    let start = 0
    for (const group of groups) {
      const next = start + group.options.length
      if (active < next) {
        if (active < 0 || event.key === "PageUp") return previous
        return next < flat.length ? next : start
      }
      previous = start
      start = next
    }
    return "hold"
  }
  const key = comboboxKey(event)
  if (key === undefined) return
  if (key === "Escape") return "close"
  if (key === "Enter" && state.busy && !state.early) return { alternative }
  // An open combobox consumes every recognized key.
  const action = comboboxKeyAction(key, { activeIndex, isOpen: true }, flat.length)
  return action.select >= 0 ? { select: action.select, alternative } : action.state.activeIndex
}

/** What a pick does before the palette changes focus, writes storage or calls the host. */
export function paletteChoice(
  option: CommandPaletteOption | undefined,
  level: CommandPaletteOption | undefined,
  query: string,
  prompted: boolean,
  alternative: boolean,
) {
  if (!option) return
  if (option.disabledReason !== undefined) return { notice: option.disabledReason }
  if (opensLevel(option, level)) return "enter"
  const text = paletteRowText(!!option.takesText, query)
  if (option.takesText && !text) return { repeat: prompted }
  const details = text ? { alternative, text } : { alternative }
  const action = option.run === undefined ? "select" : option.keepOpen ? "keep" : "run"
  return { action, details }
}

/** A delayed repeat must still belong to the open, empty prompt. */
export function restoreTextPrompt(
  open: boolean | undefined,
  current: CommandPaletteOption | undefined,
  option: CommandPaletteOption,
  query: string,
) {
  return !!open && current === option && query.trim() === ""
}

/** The typed text replaces the row's hint once there is something to submit. */
export function paletteRowText(textMode: boolean, query: string) {
  return textMode ? query.trim() : ""
}

/** Whether to pick the alternative, or ignore an auxiliary click entirely. */
export function paletteClick(event: Pick<MouseEvent, "type" | "button" | "ctrlKey" | "metaKey">) {
  if (event.type === "auxclick") return event.button === 1 ? true : undefined
  return !!(event.ctrlKey || event.metaKey)
}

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
