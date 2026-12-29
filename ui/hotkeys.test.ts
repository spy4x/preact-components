import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type ComponentChild, h, render as mount } from "preact"
import { render } from "preact-render-to-string"
import { act } from "preact/test-utils"
import {
  activeShortcuts,
  ariaKeyShortcutList,
  ariaKeyShortcuts,
  clickByHotkey,
  createHotkeyListener,
  firesInFields,
  hotkeyActionBinding,
  type HotkeyBinding,
  hotkeyClickBinding,
  type HotkeyPress,
  isSingleKey,
  pickHotkey,
  useHotkeyClick,
  useHotkeys,
} from "./hotkeys.ts"
import { useRowCursor } from "./row-cursor.ts"

/** A binding that does nothing, overridden field by field. */
function binding(keys: string, fields: Partial<HotkeyBinding> = {}): HotkeyBinding {
  return { keys, handler: () => {}, ...fields }
}

/** A key press outside any field or dialog with no modifier held, overridden field by field. */
function press(key: string, fields: Partial<HotkeyPress> = {}): HotkeyPress {
  return {
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    typing: false,
    inDialog: false,
    ...fields,
  }
}

describe("pickHotkey", () => {
  it("runs the first binding whose combination matches", () => {
    const first = binding("?")
    const second = binding("?")
    expect(pickHotkey([binding("/"), first, second], press("?", { shiftKey: true }), false))
      .toBe(first)
  })

  it("tells a modifier combination from the plain key of the same letter", () => {
    const plain = binding("i")
    const combo = binding("mod+i")
    expect(pickHotkey([plain, combo], press("i"), false)).toBe(plain)
    expect(pickHotkey([plain, combo], press("i", { ctrlKey: true }), false)).toBe(combo)
    expect(pickHotkey([plain, combo], press("i", { metaKey: true }), true)).toBe(combo)
  })

  it("leaves a key press in a text field alone unless the binding opts in", () => {
    expect(pickHotkey([binding("?")], press("?", { typing: true }), false)).toBeUndefined()
    const opted = binding("esc", { inFields: true })
    expect(pickHotkey([opted], press("Escape", { typing: true }), false)).toBe(opted)
  })

  it("leaves a key press inside a dialog alone unless the binding opts in", () => {
    expect(pickHotkey([binding("?")], press("?", { inDialog: true }), false)).toBeUndefined()
    const opted = binding("?", { inDialogs: true })
    expect(pickHotkey([opted], press("?", { inDialog: true }), false)).toBe(opted)
  })

  it("skips a sequence, which needs the presses before this one", () => {
    expect(pickHotkey([binding("g i")], press("i"), false)).toBeUndefined()
  })

  it("throws on a binding whose combination cannot be read", () => {
    expect(() => pickHotkey([binding("ctrl+")], press("g"), false)).toThrow("empty part")
  })
})

describe("useHotkeys", () => {
  it("renders with a sequence, and throws on a sequence with a press it cannot read", () => {
    const Bound = ({ keys }: { keys: string }) => {
      useHotkeys([binding(keys)])
      return null
    }
    expect(render(h(Bound, { keys: "g i" }))).toBe("")
    expect(() => render(h(Bound, { keys: "g ctrl+" }))).toThrow("empty part")
  })

  it("throws during render on a combination it cannot read, before any key is pressed", () => {
    function Page() {
      useHotkeys([binding("mod+k"), binding("ctrl+")])
      return h("p", null, "page")
    }
    expect(() => render(h(Page, null))).toThrow("empty part")
  })
})

/** A press for {@link createHotkeyListener}, with what it ran and whether it was cancelled. */
interface ListenerPress {
  key: string
  isComposing?: boolean
  ctrlKey?: boolean
  target?: unknown
  timeStamp?: number
  defaultPrevented?: boolean
}

/**
 * A listener over `bindings`, each recording its keys when it runs. `press` sends one key press and
 * returns whether the listener cancelled it.
 */
function listen(bindings: HotkeyBinding[]) {
  const ran: string[] = []
  let current = bindings.map((b) => ({ ...b, handler: () => void ran.push(b.keys) }))
  const listener = createHotkeyListener(() => current, false)
  const send = (
    {
      key,
      ctrlKey = false,
      target = null,
      timeStamp = 0,
      defaultPrevented = false,
      isComposing = false,
    }: ListenerPress,
  ): boolean => {
    let cancelled = false
    listener({
      key,
      code: "",
      ctrlKey,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      isComposing,
      keyCode: 0,
      target,
      timeStamp,
      defaultPrevented,
      preventDefault: () => void (cancelled = true),
    } as unknown as KeyboardEvent)
    return cancelled
  }
  const replace = (next: HotkeyBinding[]) => {
    current = next.map((b) => ({ ...b, handler: () => void ran.push(b.keys) }))
  }
  return { ran, send, replace }
}

/** A target inside an element that `selector`-matching `closest` reports for `part`. */
function inside(part: string): unknown {
  return { closest: (selector: string) => selector.includes(part) ? {} : null }
}

describe("createHotkeyListener", () => {
  it("runs a single key and cancels its default action", () => {
    const { ran, send } = listen([binding("n")])
    expect(send({ key: "n" })).toBe(true)
    expect(send({ key: "x" })).toBe(false)
    expect(ran).toEqual(["n"])
  })

  it("runs a sequence on its second key, and its first key alone runs nothing", () => {
    const { ran, send } = listen([binding("g i")])
    expect(send({ key: "g", timeStamp: 0 })).toBe(false)
    expect(ran).toEqual([])
    expect(send({ key: "i", timeStamp: 500 })).toBe(true)
    expect(ran).toEqual(["g i"])
    expect(send({ key: "i", timeStamp: 600 })).toBe(false)
    expect(ran).toEqual(["g i"])
  })

  it("drops a first key the second one follows more than a second later", () => {
    const { ran, send } = listen([binding("g i")])
    send({ key: "g", timeStamp: 0 })
    send({ key: "i", timeStamp: 1500 })
    expect(ran).toEqual([])
  })

  it("lets a completed sequence win over a binding of its last key", () => {
    const { ran, send } = listen([binding("i"), binding("g i")])
    send({ key: "g", timeStamp: 0 })
    send({ key: "i", timeStamp: 100 })
    send({ key: "i", timeStamp: 200 })
    expect(ran).toEqual(["g i", "i"])
  })

  it("runs no sequence while the reader types in a field, even with inFields", () => {
    const field = { tagName: "INPUT", type: "text", closest: () => null }
    const { ran, send } = listen([binding("g i", { inFields: true })])
    send({ key: "g", target: field })
    send({ key: "i", target: field, timeStamp: 100 })
    expect(ran).toEqual([])
  })

  it("runs nothing inside a menu unless the binding opts in, sequences never", () => {
    const menu = inside("[role='menu']")
    const { ran, send } = listen([
      binding("n"),
      binding("g i", { inDialogs: true }),
      binding("?", { inDialogs: true }),
    ])
    send({ key: "n", target: menu })
    send({ key: "g", target: menu })
    send({ key: "i", target: menu, timeStamp: 100 })
    send({ key: "?", target: menu })
    expect(ran).toEqual(["?"])
  })

  it("runs no single key inside a hotkey scope unless the binding opts in; chords and Escape run", () => {
    const dock = inside("[data-hotkey-scope]")
    const { ran, send } = listen([
      binding("n"),
      binding("g i"),
      binding("mod+k"),
      binding("esc"),
      binding("?", { inDialogs: true }),
    ])
    send({ key: "n", target: dock })
    send({ key: "g", target: dock })
    send({ key: "i", target: dock, timeStamp: 100 })
    send({ key: "k", ctrlKey: true, target: dock })
    send({ key: "Escape", target: dock })
    send({ key: "?", target: dock })
    send({ key: "n" })
    expect(ran).toEqual(["mod+k", "esc", "?", "n"])
  })

  it("runs nothing while a modal dialog is open unless the binding opts in", () => {
    const own = Object.getOwnPropertyDescriptor(globalThis, "document")
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: { querySelector: (selector: string) => selector === "dialog:modal" ? {} : null },
    })
    try {
      const { ran, send } = listen([
        binding("n"),
        binding("g i"),
        binding("?", { inDialogs: true }),
      ])
      send({ key: "n" })
      send({ key: "g" })
      send({ key: "i", timeStamp: 100 })
      send({ key: "?" })
      expect(ran).toEqual(["?"])
    } finally {
      if (own) Object.defineProperty(globalThis, "document", own)
      else delete (globalThis as { document?: unknown }).document
    }
  })

  it("leaves a press another handler cancelled alone", () => {
    const { ran, send } = listen([binding("n")])
    send({ key: "n", defaultPrevented: true })
    expect(ran).toEqual([])
  })

  it("drops a waiting first key on a press another handler cancelled", () => {
    const { ran, send } = listen([binding("g i")])
    send({ key: "g", timeStamp: 0 })
    send({ key: "x", timeStamp: 50, defaultPrevented: true })
    send({ key: "i", timeStamp: 100 })
    expect(ran).toEqual([])
  })

  it("starts no sequence on a first key another handler cancelled", () => {
    const { ran, send } = listen([binding("g i")])
    send({ key: "g", timeStamp: 0, defaultPrevented: true })
    send({ key: "i", timeStamp: 100 })
    expect(ran).toEqual([])
  })

  it("completes no sequence on a last key another handler cancelled", () => {
    const { ran, send } = listen([binding("g i")])
    send({ key: "g", timeStamp: 0 })
    send({ key: "i", timeStamp: 100, defaultPrevented: true })
    expect(ran).toEqual([])
  })

  it("runs the sequence's own handler when a single key is added in front of it between presses", () => {
    const { ran, send, replace } = listen([binding("g i")])
    send({ key: "g", timeStamp: 0 })
    replace([binding("?"), binding("g i")])
    send({ key: "i", timeStamp: 100 })
    expect(ran).toEqual(["g i"])
  })

  it("still runs the sequence when a single key in front of it is removed between presses", () => {
    const { ran, send, replace } = listen([binding("?"), binding("g i")])
    send({ key: "g", timeStamp: 0 })
    replace([binding("g i")])
    send({ key: "i", timeStamp: 100 })
    expect(ran).toEqual(["g i"])
  })

  it("drops a waiting first key on a press an input method takes", () => {
    const { ran, send } = listen([binding("g i")])
    send({ key: "g", timeStamp: 0 })
    send({ key: "i", timeStamp: 50, isComposing: true })
    send({ key: "i", timeStamp: 100 })
    expect(ran).toEqual([])
  })

  it("lets a single key win over a sequence it starts, which then never fires", () => {
    const { ran, send } = listen([binding("g"), binding("g i")])
    send({ key: "g", timeStamp: 0 })
    send({ key: "i", timeStamp: 100 })
    expect(ran).toEqual(["g"])
  })

  it("reads the latest bindings on each press, sequences included", () => {
    const { ran, send, replace } = listen([binding("g i")])
    send({ key: "x", timeStamp: 0 })
    replace([binding("g t")])
    send({ key: "g", timeStamp: 100 })
    send({ key: "i", timeStamp: 200 })
    expect(ran).toEqual([])
    send({ key: "g", timeStamp: 300 })
    send({ key: "t", timeStamp: 400 })
    expect(ran).toEqual(["g t"])
  })
})

describe("isSingleKey", () => {
  it("is true for keys that type a character, and sequences of them", () => {
    expect(["?", "/", "n", "shift+n", "space", "g i"].map(isSingleKey)).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
    ])
  })

  it("is false for named keys, which type nothing: Tab, an arrow, F1, Delete, Home", () => {
    expect(["tab", "up", "f1", "delete", "home", "g up"].map(isSingleKey))
      .toEqual([false, false, false, false, false, false])
  })

  it("is false for Control, Command, mod or Alt, and for Escape and Enter", () => {
    expect(["mod+k", "ctrl+g", "meta+g", "alt+n", "esc", "enter", "g mod+i"].map(isSingleKey))
      .toEqual([false, false, false, false, false, false, false])
  })
})

describe("activeShortcuts", () => {
  const rows = [{ keys: "?" }, { keys: "mod+k" }, { keys: "g i" }, { keys: "esc" }]

  it("keeps every shortcut while single keys are on", () => {
    expect(activeShortcuts(rows, true)).toEqual(rows)
  })

  it("drops the single keys while they are off", () => {
    expect(activeShortcuts(rows, false)).toEqual([{ keys: "mod+k" }, { keys: "esc" }])
  })

  it("keeps rows without keys while single keys are off", () => {
    const listed = [{ keys: "n" }, { description: "Export data" }, {
      keys: "",
      description: "Help",
    }]
    expect(activeShortcuts(listed, false)).toEqual([
      { description: "Export data" },
      { keys: "", description: "Help" },
    ])
  })
})

describe("ariaKeyShortcuts", () => {
  it("writes a letter in upper case, as aria-keyshortcuts names it", () => {
    expect(ariaKeyShortcuts("n", false)).toBe("N")
  })

  it("writes mod as Control outside Apple platforms and as Meta on them", () => {
    expect(ariaKeyShortcuts("mod+k", false)).toBe("Control+K")
    expect(ariaKeyShortcuts("mod+k", true)).toBe("Meta+K")
  })

  it("puts the modifiers first, in the order Control, Alt, Shift, Meta", () => {
    expect(ariaKeyShortcuts("meta+shift+alt+ctrl+s", false)).toBe("Control+Alt+Shift+Meta+S")
  })

  it("names keys the way KeyboardEvent.key spells them", () => {
    expect(ariaKeyShortcuts("esc", false)).toBe("Escape")
    expect(ariaKeyShortcuts("shift+pagedown", false)).toBe("Shift+PageDown")
    expect(ariaKeyShortcuts("up", false)).toBe("ArrowUp")
    expect(ariaKeyShortcuts("f2", false)).toBe("F2")
  })

  it("writes the space bar as Space and the plus key as Plus", () => {
    expect(ariaKeyShortcuts("shift+space", false)).toBe("Shift+Space")
    expect(ariaKeyShortcuts("mod++", false)).toBe("Control+Plus")
  })

  it("keeps a symbol as it is", () => {
    expect(ariaKeyShortcuts("?", false)).toBe("?")
  })

  it("throws on a combination useHotkeys could not read either", () => {
    expect(() => ariaKeyShortcuts("g i", false)).toThrow("sequence")
  })
})

describe("ariaKeyShortcutList", () => {
  it("announces every single press, separated by spaces", () => {
    expect(ariaKeyShortcutList(["mod+k", "/"], true)).toBe("Meta+K /")
  })

  it("leaves out a sequence, and returns undefined when nothing is left", () => {
    expect(ariaKeyShortcutList(["mod+k", "g s"], false)).toBe("Control+K")
    expect(ariaKeyShortcutList(["g i"], false)).toBeUndefined()
    expect(ariaKeyShortcutList([], false)).toBeUndefined()
  })
})

/** What a fake button records and how it answers the questions `clickByHotkey` asks. */
interface FakeButton {
  clicks: number
  connected: boolean
  disabled: boolean
  inert: boolean
  rendered: boolean
}

/** A stand-in for a rendered, enabled button, overridden field by field. */
function fakeButton(fields: Partial<FakeButton> = {}): FakeButton & { element: HTMLElement } {
  const state: FakeButton = {
    clicks: 0,
    connected: true,
    disabled: false,
    inert: false,
    rendered: true,
    ...fields,
  }
  const element = {
    get isConnected() {
      return state.connected
    },
    matches: () => state.disabled,
    closest: (selector: string) => selector === "[inert]" && state.inert ? {} : null,
    getClientRects: () => state.rendered ? [{}] : [],
    contains: () => true,
    click: () => void state.clicks++,
  }
  return Object.assign(state, { element: element as unknown as HTMLElement })
}

/** A key press whose target sits in no dialog; `prevented` says whether it was cancelled. */
function keyEvent(target: unknown = null, repeat = false): KeyboardEvent & { prevented: boolean } {
  const event = {
    target,
    repeat,
    prevented: false,
    preventDefault: () => void (event.prevented = true),
  }
  return event as unknown as KeyboardEvent & { prevented: boolean }
}

describe("clickByHotkey", () => {
  it("clicks a rendered, enabled button and cancels the key press", () => {
    const button = fakeButton()
    const event = keyEvent()
    expect(clickByHotkey(button.element, event)).toBe(true)
    expect([button.clicks, event.prevented]).toEqual([1, true])
  })

  it("does nothing for an unmounted button, or none at all", () => {
    const button = fakeButton({ connected: false })
    const event = keyEvent()
    expect(clickByHotkey(button.element, event)).toBe(false)
    expect(clickByHotkey(null, event)).toBe(false)
    expect([button.clicks, event.prevented]).toEqual([0, false])
  })

  it("does nothing for a disabled button and leaves the key press alone", () => {
    const button = fakeButton({ disabled: true })
    const event = keyEvent()
    expect(clickByHotkey(button.element, event)).toBe(false)
    expect([button.clicks, event.prevented]).toEqual([0, false])
  })

  it("does nothing for a button inside inert content or not rendered", () => {
    for (const fields of [{ inert: true }, { rendered: false }]) {
      const button = fakeButton(fields)
      expect(clickByHotkey(button.element, keyEvent())).toBe(false)
      expect(button.clicks).toBe(0)
    }
  })

  it("clicks a hidden element while the element shown for it is rendered", () => {
    const item = fakeButton({ rendered: false })
    const trigger = fakeButton()
    expect(clickByHotkey(item.element, keyEvent(), trigger.element)).toBe(true)
    expect(item.clicks).toBe(1)
    const hiddenTrigger = fakeButton({ rendered: false })
    expect(clickByHotkey(item.element, keyEvent(), hiddenTrigger.element)).toBe(false)
    expect(clickByHotkey(item.element, keyEvent(), null)).toBe(false)
    expect(item.clicks).toBe(1)
  })

  it("does nothing for a disabled element even while the element shown for it is rendered", () => {
    const item = fakeButton({ disabled: true, rendered: false })
    expect(clickByHotkey(item.element, keyEvent(), fakeButton().element)).toBe(false)
    expect(item.clicks).toBe(0)
  })

  it("cancels a held key's repeats without clicking again", () => {
    const button = fakeButton()
    const event = keyEvent(null, true)
    expect(clickByHotkey(button.element, event)).toBe(true)
    expect([button.clicks, event.prevented]).toEqual([0, true])
  })

  it("clicks only a button inside the open modal dialog for a press on the page body", () => {
    const outside = fakeButton()
    const inside = fakeButton()
    const modal = { contains: (node: unknown) => node === inside.element }
    const body = { closest: () => null }
    const saved = Object.getOwnPropertyDescriptor(globalThis, "document")
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: { querySelector: (selector: string) => selector === "dialog:modal" ? modal : null },
    })
    try {
      expect(clickByHotkey(outside.element, keyEvent(body))).toBe(false)
      expect(clickByHotkey(inside.element, keyEvent(body))).toBe(true)
    } finally {
      if (saved === undefined) delete (globalThis as { document?: unknown }).document
      else Object.defineProperty(globalThis, "document", saved)
    }
    expect([outside.clicks, inside.clicks]).toEqual([0, 1])
  })

  it("clicks for a typed key only a button in the hotkey scope the press landed in", () => {
    const dock = {}
    /** A target or a button whose hotkey scope is `scope`. */
    const within = <T extends object>(node: T, scope: object | null): T =>
      Object.assign(node, {
        closest: (selector: string) => selector === "[data-hotkey-scope]" ? scope : null,
      })
    const inDock = fakeButton()
    const onPage = fakeButton()
    within(inDock.element, dock)
    within(onPage.element, null)
    const press = (target: unknown, key: string, ctrlKey = false) =>
      Object.assign(keyEvent(target), { key, ctrlKey })
    const fromDock = within({}, dock)
    const fromPage = within({}, null)
    expect(clickByHotkey(inDock.element, press(fromDock, "n"))).toBe(true)
    expect(clickByHotkey(onPage.element, press(fromDock, "n"))).toBe(false)
    expect(clickByHotkey(inDock.element, press(fromPage, "n"))).toBe(false)
    expect(clickByHotkey(onPage.element, press(fromPage, "n"))).toBe(true)
    // A chord is no typed key, so it reaches the page from inside the scope.
    expect(clickByHotkey(onPage.element, press(fromDock, "k", true))).toBe(true)
    expect([inDock.clicks, onPage.clicks]).toEqual([1, 2])
  })

  it("does nothing for a button outside the dialog the key was pressed in", () => {
    const button = fakeButton()
    const dialog = { contains: () => false }
    const event = keyEvent({ closest: () => dialog })
    expect(clickByHotkey(button.element, event)).toBe(false)
    expect(button.clicks).toBe(0)
  })
})

describe("firesInFields", () => {
  it("lets a Control, Command or mod chord fire in a text field", () => {
    for (const keys of ["mod+k", "ctrl+k", "meta+k", "mod+shift+p", "ctrl+alt+k"]) {
      expect([keys, firesInFields(keys)]).toEqual([keys, true])
    }
  })

  it("keeps a plain key and an Alt chord out of a text field, since both type text", () => {
    for (const keys of ["/", "k", "shift+k", "alt+p", "alt+shift+p"]) {
      expect([keys, firesInFields(keys)]).toEqual([keys, false])
    }
  })

  it("leaves the field its editing chords, such as mod+z", () => {
    for (const keys of ["mod+a", "mod+c", "mod+v", "mod+x", "mod+z", "mod+y", "mod+shift+z"]) {
      expect([keys, firesInFields(keys)]).toEqual([keys, false])
    }
  })
})

describe("hotkeyClickBinding", () => {
  it("fires in a text field for a combination holding Control, Command or mod", () => {
    for (const keys of ["mod+enter", "ctrl+s", "meta+k"]) {
      const bound = hotkeyClickBinding(keys, () => null)
      const key = keys.endsWith("enter") ? "Enter" : keys.slice(-1)
      const held = { ctrlKey: !keys.startsWith("meta"), metaKey: keys.startsWith("meta") }
      expect(pickHotkey([bound], press(key, { typing: true, ...held }), false)).toBe(bound)
    }
  })

  it("leaves the field's editing chords such as mod+z to the field", () => {
    for (const keys of ["mod+z", "mod+shift+z", "ctrl+c", "meta+v", "mod+x", "mod+a", "mod+y"]) {
      const bound = hotkeyClickBinding(keys, () => null)
      const key = keys.slice(-1)
      const held = {
        ctrlKey: !keys.startsWith("meta"),
        metaKey: keys.startsWith("meta"),
        shiftKey: keys.includes("shift"),
      }
      expect(pickHotkey([bound], press(key, { typing: true, ...held }), false)).toBeUndefined()
      expect(pickHotkey([bound], press(key, held), false)).toBe(bound)
    }
    const send = hotkeyClickBinding("mod+enter", () => null)
    expect(pickHotkey([send], press("Enter", { typing: true, ctrlKey: true }), false)).toBe(send)
  })

  it("leaves a plain key or an Alt combination typed in a text field alone", () => {
    for (const keys of ["n", "shift+n", "alt+n"]) {
      const bound = hotkeyClickBinding(keys, () => null)
      const held = { shiftKey: keys.startsWith("shift"), altKey: keys.startsWith("alt") }
      expect(pickHotkey([bound], press("n", { typing: true, ...held }), false)).toBeUndefined()
      expect(pickHotkey([bound], press("n", held), false)).toBe(bound)
    }
  })

  it("fires inside a dialog and leaves the key press for clickByHotkey to cancel", () => {
    const bound = hotkeyClickBinding("n", () => null)
    expect(pickHotkey([bound], press("n", { inDialog: true }), false)).toBe(bound)
    expect(bound.preventDefault).toBe(false)
  })

  it("clicks the element it reads when the key is pressed", () => {
    const button = fakeButton()
    const bound = hotkeyClickBinding("n", () => button.element)
    bound.handler(keyEvent())
    expect(button.clicks).toBe(1)
  })

  it("clicks a hidden element through the element it reads as shown", () => {
    const item = fakeButton({ rendered: false })
    const trigger = fakeButton()
    hotkeyClickBinding("n", () => item.element)
      .handler(keyEvent())
    hotkeyClickBinding("n", () => item.element, () => trigger.element).handler(keyEvent())
    expect(item.clicks).toBe(1)
  })
})

describe("hotkeyActionBinding", () => {
  /** A binding that counts its runs, its home read from `home`. */
  const counted = (keys: string, home: () => Element | null = () => null) => {
    const runs = { count: 0 }
    return { runs, bound: hotkeyActionBinding(keys, () => void runs.count++, home) }
  }

  it("runs for a press on the page with no home, or a home that is not rendered", () => {
    for (const home of [null, fakeButton({ rendered: false }).element]) {
      const { runs, bound } = counted("mod+k", () => home)
      const event = keyEvent()
      bound.handler(event)
      expect([runs.count, event.prevented]).toEqual([1, true])
    }
  })

  it("fires in a text field by the rules of hotkeyClickBinding", () => {
    for (
      const [keys, key, ctrlKey, inField] of [
        ["mod+k", "k", true, true],
        ["mod+z", "z", true, false],
        ["/", "/", false, false],
      ] as const
    ) {
      const { bound } = counted(keys)
      const picked = pickHotkey([bound], press(key, { typing: true, ctrlKey }), false)
      expect([keys, picked === bound]).toEqual([keys, inField])
      expect(pickHotkey([bound], press(key, { ctrlKey, inDialog: true }), false)).toBe(bound)
    }
  })

  it("does nothing inside a dialog that does not hold its home, or while its home is inert", () => {
    const dialog = { contains: () => false }
    for (const home of [null, fakeButton().element]) {
      const { runs, bound } = counted("mod+k", () => home)
      const event = keyEvent({ closest: () => dialog })
      bound.handler(event)
      expect([runs.count, event.prevented]).toEqual([0, false])
    }
    const { runs, bound } = counted("mod+k", () => fakeButton({ inert: true }).element)
    bound.handler(keyEvent())
    expect(runs.count).toBe(0)
  })

  it("runs inside the dialog that holds its home, and not while a modal without it is open", () => {
    const home = fakeButton().element
    const holder = { contains: (node: unknown) => node === home }
    const inside = counted("mod+k", () => home)
    inside.bound.handler(keyEvent({ closest: () => holder }))
    const saved = Object.getOwnPropertyDescriptor(globalThis, "document")
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: { querySelector: (selector: string) => selector === "dialog:modal" ? holder : null },
    })
    const outside = counted("mod+k")
    try {
      outside.bound.handler(keyEvent({ closest: () => null }))
    } finally {
      if (saved === undefined) delete (globalThis as { document?: unknown }).document
      else Object.defineProperty(globalThis, "document", saved)
    }
    expect([inside.runs.count, outside.runs.count]).toEqual([1, 0])
  })

  it("cancels a held key's repeat without running again", () => {
    const { runs, bound } = counted("mod+k")
    const event = keyEvent(null, true)
    bound.handler(event)
    expect([runs.count, event.prevented]).toEqual([0, true])
  })
})

/** A stand-in element in a tree of them. */
interface FakeNode {
  tagName: string
  parent: FakeNode | null
  attributes: Record<string, string>
  closest(selector: string): FakeNode | null
  contains(other: unknown): boolean
}

/** One part of a compound selector: `[name]`, `[name='value']` or `:not(tag)`. */
const SELECTOR_PART = /\[([\w-]+)(?:='([^']*)')?\]|:not\((\w+)\)/g

/**
 * Whether `node` matches one compound selector such as `dialog[open]` or
 * `[role='dialog']:not(dialog)`. Throws on any other syntax, so a selector this fake cannot read
 * fails the test instead of matching nothing.
 */
function matchesCompound(node: FakeNode, selector: string): boolean {
  const [, tag, rest] = /^(\w*)(.*)$/.exec(selector) ?? []
  const parts = [...rest.matchAll(SELECTOR_PART)]
  if (parts.map((part) => part[0]).join("") !== rest) {
    throw new Error(`The fake DOM cannot read the selector ${selector}`)
  }
  if (tag !== "" && node.tagName !== tag.toUpperCase()) return false
  return parts.every(([, name, value, notTag]) =>
    notTag !== undefined
      ? node.tagName !== notTag.toUpperCase()
      : name in node.attributes && (value === undefined || node.attributes[name] === value)
  )
}

/**
 * Makes `node` an element named `tag` with `attributes`, inside `parent`. Its `closest` applies the
 * selector as a browser would, so a change to the selectors in hotkeys.ts is exercised.
 */
function element<T extends object>(
  node: T,
  tag: string,
  attributes: Record<string, string> = {},
  parent: FakeNode | null = null,
): T & FakeNode {
  const self: T & FakeNode = Object.assign(node, {
    tagName: tag.toUpperCase(),
    parent,
    attributes,
    closest: (selector: string) => {
      for (let at: FakeNode | null = self; at !== null; at = at.parent) {
        const here = at
        if (selector.split(",").some((one) => matchesCompound(here, one.trim()))) return here
      }
      return null
    },
    contains: (other: unknown) => {
      for (let at = other as FakeNode | null; at; at = at.parent) if (at === self) return true
      return false
    },
  })
  return self
}

/** Runs `run` while `document` reports `modal` as the open modal dialog. */
function withModal(modal: unknown, run: () => void): void {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "document")
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { querySelector: (selector: string) => selector === "dialog:modal" ? modal : null },
  })
  try {
    run()
  } finally {
    if (saved === undefined) delete (globalThis as { document?: unknown }).document
    else Object.defineProperty(globalThis, "document", saved)
  }
}

describe("a press inside a closed dialog", () => {
  /** A button rendered as a child of `parent`. */
  const buttonIn = (parent: FakeNode) => {
    const button = fakeButton()
    element(button.element, "button", {}, parent)
    return button
  }
  /** A focusable element inside `parent`, where the key press lands. */
  const focusIn = (parent: FakeNode) => element({}, "a", {}, parent)

  it("clicks a button on the page, since focus left behind by Escape belongs to the page", () => {
    const body = element({}, "body")
    const button = buttonIn(body)
    const closed = element({}, "dialog", {}, body)
    const closedAlert = element({}, "dialog", { role: "alertdialog" }, body)
    expect(clickByHotkey(button.element, keyEvent(focusIn(closed)))).toBe(true)
    expect(clickByHotkey(button.element, keyEvent(focusIn(closedAlert)))).toBe(true)
    expect(button.clicks).toBe(2)
  })

  it("still clicks nothing outside an open dialog the press landed in", () => {
    const body = element({}, "body")
    const button = buttonIn(body)
    const open = element({}, "dialog", { open: "" }, body)
    expect(clickByHotkey(button.element, keyEvent(focusIn(open)))).toBe(false)
    expect(button.clicks).toBe(0)
  })

  it("answers to the open dialog around it: clicks a button inside that one, nothing outside", () => {
    const body = element({}, "body")
    const outer = element({}, "dialog", { open: "" }, body)
    const inner = element({}, "dialog", {}, outer)
    const inOuter = buttonIn(outer)
    const onPage = buttonIn(body)
    expect(clickByHotkey(inOuter.element, keyEvent(focusIn(inner)))).toBe(true)
    expect(clickByHotkey(onPage.element, keyEvent(focusIn(inner)))).toBe(false)
    expect([inOuter.clicks, onPage.clicks]).toEqual([1, 0])
  })

  it("clicks nothing outside the modal dialog open elsewhere", () => {
    const body = element({}, "body")
    const button = buttonIn(body)
    const closed = element({}, "dialog", {}, body)
    const modal = element({}, "dialog", { open: "" }, body)
    withModal(modal, () => {
      expect(clickByHotkey(button.element, keyEvent(focusIn(closed)))).toBe(false)
    })
    expect(button.clicks).toBe(0)
  })

  it("runs a binding without inDialogs, which an open dialog still holds back", () => {
    const body = element({}, "body")
    const { ran, send } = listen([binding("n")])
    send({ key: "n", target: focusIn(element({}, "dialog", {}, body)) })
    expect(ran).toEqual(["n"])
    send({ key: "n", target: focusIn(element({}, "dialog", { open: "" }, body)) })
    expect(ran).toEqual(["n"])
  })

  it("counts an element with a dialog role as a dialog without any open attribute", () => {
    const body = element({}, "body")
    const button = buttonIn(body)
    const { ran, send } = listen([binding("n")])
    for (const role of ["dialog", "alertdialog"]) {
      const target = focusIn(element({}, "div", { role }, body))
      expect(clickByHotkey(button.element, keyEvent(target))).toBe(false)
      send({ key: "n", target })
    }
    expect([button.clicks, ran]).toEqual([0, []])
  })
})

/** A page the hooks run on: a stand-in `document` that keeps its `keydown` listeners. */
interface FakePage {
  /** The `keydown` listeners attached to the document now. */
  listeners: Set<(event: KeyboardEvent) => void>
  /** How many times the document was asked for an open modal dialog. */
  modalQueries: number
  /** Renders `node` and presses any keys before passive effects run. `null` unmounts it. */
  show(node: ComponentChild, ...keys: string[]): void
  /** Sends a press of `key`, outside any field or dialog, to every listener. */
  press(key: string): void
}

/**
 * Runs `run` with `document` set to a {@link FakePage}'s stand-in, so a hook's effects attach their
 * listeners to it, then unmounts what `run` rendered and restores `document`, even when the
 * unmount throws.
 */
function onFakePage(run: (page: FakePage) => void): void {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "document")
  const container = { childNodes: [], firstChild: null } as unknown as Element
  const page: FakePage = {
    listeners: new Set(),
    modalQueries: 0,
    show: (node, ...keys) =>
      act(() => {
        mount(node, container)
        for (const key of keys) page.press(key)
      }),
    press: (key) => {
      const event = {
        key,
        code: "",
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        isComposing: false,
        keyCode: 0,
        repeat: false,
        target: null,
        timeStamp: 0,
        defaultPrevented: false,
        preventDefault: () => void (event.defaultPrevented = true),
      }
      for (const listener of [...page.listeners]) listener(event as unknown as KeyboardEvent)
    },
  }
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      addEventListener: (_: string, listener: (event: KeyboardEvent) => void) =>
        void page.listeners.add(listener),
      removeEventListener: (_: string, listener: (event: KeyboardEvent) => void) =>
        void page.listeners.delete(listener),
      querySelector: (selector: string) => {
        if (selector === "dialog:modal") page.modalQueries++
        return null
      },
    },
  })
  try {
    run(page)
  } finally {
    try {
      page.show(null)
    } finally {
      if (saved === undefined) delete (globalThis as { document?: unknown }).document
      else Object.defineProperty(globalThis, "document", saved)
    }
  }
}

describe("useHotkeys on a page", () => {
  it("marks only the third row current after three J presses at mount", () => {
    onFakePage((page) => {
      const rowKeys = ["a", "b", "c", "d"]
      let current: string[] = []
      const Rows = () => {
        const cursor = useRowCursor({ count: rowKeys.length, rowKeys, onOpen: () => {} })
        current = rowKeys.filter((_, index) => cursor.rowProps(index)["aria-current"] === "true")
        return null
      }
      page.show(h(Rows, null), "j", "j", "j")
      expect(current).toEqual(["c"])
    })
  })

  it("stops listening when its shortcuts turn off and when its component unmounts", () => {
    onFakePage((page) => {
      const ran: string[] = []
      const Bound = ({ enabled }: { enabled: boolean }) => {
        useHotkeys([binding("n", { handler: () => void ran.push("n") })], { enabled, apple: false })
        return null
      }
      page.show(h(Bound, { enabled: true }), "n")
      page.show(h(Bound, { enabled: false }), "n")
      expect([ran, page.listeners.size]).toEqual([["n"], 0])
      page.show(h(Bound, { enabled: true }), "n")
      expect([ran, page.listeners.size]).toEqual([["n", "n"], 1])
      page.show(null, "n")
      expect([ran, page.listeners.size]).toEqual([["n", "n"], 0])
    })
  })

  it("asks for an open modal dialog once per press, however many bindings ask", () => {
    onFakePage((page) => {
      const Bound = () => {
        useHotkeys([binding("a"), binding("b")], { apple: false })
        return null
      }
      page.show(h(Bound, null))
      page.press("x")
      expect(page.modalQueries).toBe(1)
    })
  })
})

describe("useHotkeyClick on a page", () => {
  it("asks for an open modal dialog only to click, for a press of its own key", () => {
    onFakePage((page) => {
      const button = fakeButton()
      const Clicked = () => {
        useHotkeyClick<HTMLElement>("n", { apple: false }).current = button.element
        return null
      }
      page.show(h(Clicked, null))
      page.press("x")
      const missed = page.modalQueries
      page.press("n")
      expect([missed, page.modalQueries, button.clicks]).toEqual([0, 1, 1])
    })
  })
})
