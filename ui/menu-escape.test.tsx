import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { render as mountRender } from "preact"
import { render } from "preact-render-to-string"
import { act } from "preact/test-utils"
import { MenuEscape } from "./menu-escape.tsx"

/** An open menu `<details>` as the few DOM members `MenuEscape` reads; `target` sits inside it. */
class StubDetails extends EventTarget {
  open = true
  focused = 0
  closest(selector: string) {
    return selector.includes("details") ? this : null
  }
  contains(other: unknown) {
    return other === this
  }
  querySelector() {
    return { focus: () => this.focused++ }
  }
}

describe("MenuEscape", () => {
  const globals = globalThis as Record<string, unknown>
  const stubs: Record<string, unknown> = {
    document: {},
    Element: StubDetails,
    HTMLDetailsElement: StubDetails,
  }
  const previous = Object.keys(stubs).map((name) => [name, globals[name]] as const)
  const host = { childNodes: [] } as unknown as Element
  let menu: StubDetails

  beforeEach(() => {
    Object.assign(globals, stubs)
    menu = new StubDetails()
    act(() => mountRender(<MenuEscape />, host))
  })

  afterEach(() => {
    act(() => mountRender(null, host))
    for (const [name, value] of previous) {
      if (value === undefined) delete globals[name]
      else globals[name] = value
    }
  })

  /** Sends one Escape to `window`, pressed on `target`, and returns whether it was taken. */
  function pressEscape(init: Partial<KeyboardEvent> = {}, target: EventTarget = menu): boolean {
    const event = new Event("keydown", { cancelable: true })
    for (const [name, value] of Object.entries({ key: "Escape", ...init, target })) {
      Object.defineProperty(event, name, { value })
    }
    globalThis.dispatchEvent(event)
    return event.defaultPrevented
  }

  /** Sends one `focusout` to `window`, as focus moves from the menu to `next`. */
  function moveFocusTo(next: EventTarget | null) {
    const event = new Event("focusout")
    for (const [name, value] of Object.entries({ target: menu, relatedTarget: next })) {
      Object.defineProperty(event, name, { value })
    }
    globalThis.dispatchEvent(event)
  }

  it("closes the menu when focus moves to an element outside it, and moves no focus itself", () => {
    moveFocusTo(new StubDetails())
    expect(menu.open).toBe(false)
    expect(menu.focused).toBe(0)
  })

  it("leaves the menu open when focus moves within it or goes nowhere, as in another window", () => {
    moveFocusTo(menu)
    moveFocusTo(null)
    expect(menu.open).toBe(true)
  })

  it("closes the menu around a plain Escape and focuses its summary", () => {
    expect(pressEscape()).toBe(true)
    expect(menu.open).toBe(false)
    expect(menu.focused).toBe(1)
  })

  it("leaves the menu open on an Escape an input method took", () => {
    expect(pressEscape({ isComposing: true })).toBe(false)
    expect(pressEscape({ keyCode: 229 })).toBe(false)
    expect(menu.open).toBe(true)
  })

  it("ignores an Escape pressed on the document or the window", () => {
    expect(pressEscape({}, new EventTarget())).toBe(false)
  })

  it("acts once on an Escape when mounted twice, and still acts once one copy unmounts", () => {
    const second = { childNodes: [] } as unknown as Element
    act(() => mountRender(<MenuEscape />, second))
    pressEscape()
    expect(menu.focused).toBe(1)
    act(() => mountRender(null, second))
    pressEscape()
    expect(menu.focused).toBe(2)
  })

  it("stops listening once unmounted", () => {
    act(() => mountRender(null, host))
    expect(pressEscape()).toBe(false)
    moveFocusTo(new StubDetails())
    expect(menu.open).toBe(true)
  })

  it("renders nothing on the server", () => {
    expect(render(<MenuEscape />)).toBe("")
  })
})
