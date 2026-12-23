import type { JSX } from "preact"
import { Fragment } from "preact"
import { parseHotkey } from "@spy4x/platform/browser/hotkeys"

// Package-internal: the key faces and their markup, without `cn`. `Kbd` re-exports the public
// part; `HotkeyHint` draws keys from here so a `Button` bundle carries no `tailwind-merge`.

/**
 * The words {@link Kbd} shows or reads out for a key. Each has an English default in
 * {@link KBD_LABELS}; pass only the ones you want to change.
 */
export interface KbdLabels {
  /** Name of ⌘ on Apple platforms. */
  command: string
  /** Name of ⌃ on Apple platforms. */
  control: string
  /** Name of ⌥ on Apple platforms. */
  option: string
  /** Name of ⇧ on Apple platforms, and the Shift key's text elsewhere. */
  shift: string
  /** The Control key's text outside Apple platforms. */
  ctrl: string
  /** The Alt key's text outside Apple platforms. */
  alt: string
  /** The Meta key's text outside Apple platforms (the Windows or Super key). */
  meta: string
  /** The Escape key's text. */
  escape: string
  /** The Enter key's text. */
  enter: string
  /** The space bar's text. */
  space: string
  /** The Tab key's text. */
  tab: string
  /** The Backspace key's text. */
  backspace: string
  /** The Delete key's text. */
  delete: string
  /** Name of the ↑ key. */
  up: string
  /** Name of the ↓ key. */
  down: string
  /** Name of the ← key. */
  left: string
  /** Name of the → key. */
  right: string
  /** The word between the presses of a sequence such as `"g t"`, read as "G then T". */
  then: string
  /**
   * The `+` key's text outside Apple platforms, so Ctrl and `+` read "Ctrl+Plus", not "Ctrl++";
   * on Apple platforms the name of its `+` glyph. Optional, so a full set written before it
   * existed still type-checks; left out, it is "Plus".
   */
  plus?: string
  /**
   * The Page Up key's text. Optional, so a full set written before it existed still type-checks;
   * left out, it is "Page Up".
   */
  pageUp?: string
  /**
   * The Page Down key's text. Optional, so a full set written before it existed still type-checks;
   * left out, it is "Page Down".
   */
  pageDown?: string
  /**
   * The context menu key's text. Optional, so a full set written before it existed still
   * type-checks; left out, it is "Menu".
   */
  contextMenu?: string
}

/** English defaults for every {@link KbdLabels} entry. */
export const KBD_LABELS: Readonly<Required<KbdLabels>> = {
  command: "Command",
  control: "Control",
  option: "Option",
  shift: "Shift",
  ctrl: "Ctrl",
  alt: "Alt",
  meta: "Meta",
  escape: "Esc",
  enter: "Enter",
  space: "Space",
  tab: "Tab",
  backspace: "Backspace",
  delete: "Delete",
  up: "Up arrow",
  down: "Down arrow",
  left: "Left arrow",
  right: "Right arrow",
  then: "then",
  plus: "Plus",
  pageUp: "Page Up",
  pageDown: "Page Down",
  contextMenu: "Menu",
}

/** How one key of a combination is drawn: what is on the key, and its name when that is a glyph. */
export interface KeyFace {
  /** What the key shows. */
  text: string
  /** The accessible name, only when {@link KeyFace.text} is a glyph a screen reader may not read. */
  name?: string
}

/** Keys named by a word in {@link KbdLabels}, by their lowercased `KeyboardEvent.key`. */
const WORD_KEYS: Readonly<Record<string, keyof KbdLabels>> = {
  escape: "escape",
  enter: "enter",
  " ": "space",
  tab: "tab",
  backspace: "backspace",
  delete: "delete",
  pageup: "pageUp",
  pagedown: "pageDown",
  contextmenu: "contextMenu",
}

/** Arrow keys: the glyph on the key and the label that names it. */
const ARROW_KEYS: Readonly<Record<string, [string, keyof KbdLabels]>> = {
  arrowup: ["↑", "up"],
  arrowdown: ["↓", "down"],
  arrowleft: ["←", "left"],
  arrowright: ["→", "right"],
}

/**
 * The faces of every key in a combination, modifiers first, in the order the platform
 * writes them: ⌃ ⌥ ⇧ ⌘ on Apple platforms, Ctrl Alt Shift Meta elsewhere.
 *
 * `mod` becomes ⌘ (named "Command") on Apple platforms and Ctrl elsewhere. The `+` key is the
 * word Plus outside Apple platforms, and the glyph `+` named Plus on them: see {@link KbdLabels.plus}.
 *
 * @param keys The combination, such as `"mod+shift+k"`, written the way `useHotkeys` takes it.
 * @param apple Whether to draw Apple's modifier glyphs.
 * @param labels The words to use; see {@link KBD_LABELS}.
 * @throws {Error} When the combination cannot be read.
 */
export function keyFaces(keys: string, apple: boolean, labels: KbdLabels = KBD_LABELS): KeyFace[] {
  const hotkey = parseHotkey(keys)
  const ctrl = hotkey.ctrl || (hotkey.mod && !apple)
  const meta = hotkey.meta || (hotkey.mod && apple)
  const faces: KeyFace[] = []
  if (apple) {
    if (ctrl) faces.push({ text: "⌃", name: labels.control })
    if (hotkey.alt) faces.push({ text: "⌥", name: labels.option })
    if (hotkey.shift) faces.push({ text: "⇧", name: labels.shift })
    if (meta) faces.push({ text: "⌘", name: labels.command })
  } else {
    if (ctrl) faces.push({ text: labels.ctrl })
    if (hotkey.alt) faces.push({ text: labels.alt })
    if (hotkey.shift) faces.push({ text: labels.shift })
    if (meta) faces.push({ text: labels.meta })
  }
  faces.push(keyFace(hotkey.key, apple, labels))
  return faces
}

/**
 * The presses of a sequence such as `"g t"`, in order: the text split at whitespace that is not
 * next to a `+`, so `"mod + k"` stays one combination. A single combination is a sequence of one.
 * Each press is checked when its faces are drawn, not here.
 *
 * @param keys The presses separated by whitespace, each written the way `useHotkeys` takes it.
 */
export function sequenceSteps(keys: string): string[] {
  return keys.trim().split(/(?<![+\s])\s+(?![+\s])/)
}

/** The face of the one key that is not a modifier. */
function keyFace(key: string, apple: boolean, labels: KbdLabels): KeyFace {
  if (key === "+") {
    const plus = labels.plus ?? KBD_LABELS.plus
    return apple ? { text: "+", name: plus } : { text: plus }
  }
  const word = WORD_KEYS[key]
  if (word !== undefined) return { text: labels[word] ?? KBD_LABELS[word] }
  const arrow = ARROW_KEYS[key]
  if (arrow !== undefined) return { text: arrow[0], name: labels[arrow[1]] }
  if (key.length === 1 || /^f\d+$/.test(key)) return { text: key.toUpperCase() }
  return { text: key.charAt(0).toUpperCase() + key.slice(1) }
}

/** The classes of one key. */
export const KEY_CLASS =
  "inline-flex h-6 min-w-6 items-center justify-center rounded border border-control bg-canvas px-1 font-mono whitespace-nowrap text-xs font-medium text-foreground shadow-raised"

/** Layout of a combination, before choosing the separator's colour. */
export const GROUP_LAYOUT = "inline-flex items-center gap-1 text-xs"

/** The classes of the outer `<kbd>` around a combination of several keys. */
export const GROUP_CLASS = `${GROUP_LAYOUT} text-muted`

/** The classes of the outer `<kbd>` around a sequence of presses. */
export const SEQUENCE_CLASS = "text-xs text-muted"

/** Props of {@link KbdKeys}: the faces, and the finished class of each element. */
export interface KbdKeysProps {
  faces: readonly KeyFace[]
  /** Whether the keys are Apple glyphs, which are not joined by `+`. */
  apple: boolean
  /** The class of the one key, when there is only one. */
  singleClass: string
  /** The class of the outer element, when there are several keys. */
  groupClass: string
}

/**
 * The markup of a combination: one `<kbd>` for a single key, or an outer `<kbd>` holding one per
 * key, joined by `+` outside Apple platforms.
 */
export function KbdKeys({ faces, apple, singleClass, groupClass }: KbdKeysProps): JSX.Element {
  if (faces.length === 1) return <KeyCap face={faces[0]} class={singleClass} />
  return (
    <kbd class={groupClass}>
      {faces.map((face, index) => (
        <Fragment key={index}>
          {index > 0 && !apple && <span>+</span>}
          <KeyCap face={face} class={KEY_CLASS} />
        </Fragment>
      ))}
    </kbd>
  )
}

/** One key: its text, or its glyph hidden from assistive technology and its name in hidden text. */
function KeyCap({ face, class: className }: { face: KeyFace; class: string }): JSX.Element {
  // Left to right whatever the page's direction: a right-to-left page would mirror [ into ].
  if (face.name === undefined) return <kbd class={className} dir="ltr">{face.text}</kbd>
  // Request text presentation so axe measures the arrows instead of treating them as emoji.
  const glyph = face.text === "↑" || face.text === "↓" ? face.text + "\uFE0E" : face.text
  return (
    <kbd class={className} dir="ltr" title={face.name}>
      <span aria-hidden="true">{glyph}</span>
      <span class="sr-only">{face.name}</span>
    </kbd>
  )
}
