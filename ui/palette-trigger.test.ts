import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type PendingKey, pendingKey, typedKey } from "./palette-trigger.tsx"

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

describe("pendingKey", () => {
  const rows: [string, string | undefined, KeyboardEvent, PendingKey][] = [
    ["a printable key appends to the query", "re", keydown("a"), { kind: "query", query: "rea" }],
    ["a printable key starts an empty query", undefined, keydown("r"), {
      kind: "query",
      query: "r",
    }],
    ["a space appends to the query", "react", keydown(" "), { kind: "query", query: "react " }],
    ["a Ctrl+space chord is ignored", "react", keydown(" ", { ctrlKey: true }), {
      kind: "ignore",
    }],
    ["Backspace drops the last letter", "reacx", keydown("Backspace"), {
      kind: "query",
      query: "reac",
    }],
    ["Backspace on empty keeps empty", "", keydown("Backspace"), { kind: "query", query: "" }],
    ["Backspace on undefined keeps empty", undefined, keydown("Backspace"), {
      kind: "query",
      query: "",
    }],
    ["Backspace drops a whole surrogate pair", "a😀", keydown("Backspace"), {
      kind: "query",
      query: "a",
    }],
    ["Ctrl+Backspace is ignored", "react", keydown("Backspace", { ctrlKey: true }), {
      kind: "ignore",
    }],
    ["Enter is kept without modifying the query", "react", keydown("Enter"), { kind: "keep" }],
    [
      "Ctrl+Enter is kept without modifying the query",
      "react",
      keydown("Enter", {
        ctrlKey: true,
      }),
      { kind: "keep" },
    ],
    [
      "Meta+Enter is kept without modifying the query",
      "react",
      keydown("Enter", {
        metaKey: true,
      }),
      { kind: "keep" },
    ],
    ["Escape cancels the pending open", "react", keydown("Escape"), { kind: "cancel" }],
    ["Ctrl+Escape is ignored", "react", keydown("Escape", { ctrlKey: true }), { kind: "ignore" }],
    ["Meta+Escape is ignored", "react", keydown("Escape", { metaKey: true }), { kind: "ignore" }],
    ["Alt+Escape is ignored", "react", keydown("Escape", { altKey: true }), { kind: "ignore" }],
    ["composing Enter is ignored", "react", keydown("Enter", { isComposing: true }), {
      kind: "ignore",
    }],
    ["composing Escape is ignored", "react", keydown("Escape", { isComposing: true }), {
      kind: "ignore",
    }],
    ["composing Backspace is ignored", "react", keydown("Backspace", { isComposing: true }), {
      kind: "ignore",
    }],
    ["composing text is ignored", "react", keydown("a", { isComposing: true }), {
      kind: "ignore",
    }],
    ["a lone Shift is ignored", "react", keydown("Shift"), { kind: "ignore" }],
    ["a Ctrl chord is ignored", "react", keydown("b", { ctrlKey: true }), { kind: "ignore" }],
    ["an Alt chord is ignored", "react", keydown("x", { altKey: true }), { kind: "ignore" }],
    ["ArrowDown is ignored", "react", keydown("ArrowDown"), { kind: "ignore" }],
    ["a hotkey is ignored", "react", keydown("/"), { kind: "ignore" }],
  ]
  for (const [name, query, event, expected] of rows) {
    it(name, () => expect(pendingKey(query, event, ["/", "mod+k"])).toEqual(expected))
  }
})
