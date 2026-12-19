import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { typedKey } from "./palette-trigger.tsx"

/** A keydown on the trigger with `key` and, unless `extra` says otherwise, no modifier held. */
const keydown = (key: string, extra: Partial<KeyboardEvent> = {}) =>
  ({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    isComposing: false,
    ...extra,
  }) as KeyboardEvent

describe("typedKey", () => {
  const rows: [string, KeyboardEvent, string | undefined][] = [
    ["a plain letter types it", keydown("m"), "m"],
    ["a Cyrillic letter types it", keydown("ж"), "ж"],
    ["an emoji outside the basic plane types it", keydown("😀"), "😀"],
    ["a Ctrl chord types nothing", keydown("m", { ctrlKey: true }), undefined],
    ["a Meta chord types nothing", keydown("m", { metaKey: true }), undefined],
    ["an Alt chord types nothing", keydown("m", { altKey: true }), undefined],
    ["a key still composing types nothing", keydown("m", { isComposing: true }), undefined],
    ["a space presses the button instead", keydown(" "), undefined],
    ["Enter types nothing", keydown("Enter"), undefined],
    ["an arrow key types nothing", keydown("ArrowDown"), undefined],
    ["a hotkey opens the palette its own way", keydown("/"), undefined],
  ]
  for (const [name, event, expected] of rows) {
    it(name, () => expect(typedKey(event, ["/", "mod+k"])).toBe(expected))
  }
})
