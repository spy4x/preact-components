import { expect } from "@std/expect"
import { afterAll, beforeAll, describe, it } from "@std/testing/bdd"
import { focusLeavesMenu } from "./menu-group.ts"

/** An element as the few DOM members `focusLeavesMenu` reads. */
class StubElement extends EventTarget {
  constructor(readonly parent: StubElement | null = null, readonly modal = false) {
    super()
  }
  contains(other: StubElement): boolean {
    for (let node: StubElement | null = other; node; node = node.parent) {
      if (node === this) return true
    }
    return false
  }
  closest(selector: string): StubElement | null {
    if (selector !== "dialog:modal") throw new Error(`the stub cannot match ${selector}`)
    return this.modal ? this : this.parent?.closest(selector) ?? null
  }
}

describe("focusLeavesMenu", () => {
  const globals = globalThis as Record<string, unknown>
  const previous = globals.Element
  beforeAll(() => {
    globals.Element = StubElement
  })
  afterAll(() => {
    if (previous === undefined) delete globals.Element
    else globals.Element = previous
  })

  const leaves = (menu: StubElement, next: EventTarget | null) =>
    focusLeavesMenu(menu as unknown as Element, next)

  it("is true when focus moves to an element outside the menu", () => {
    const page = new StubElement()
    expect(leaves(new StubElement(page), new StubElement(page))).toBe(true)
  })

  it("is false when focus moves within the menu, its own element included", () => {
    const menu = new StubElement()
    expect(leaves(menu, new StubElement(menu))).toBe(false)
    expect(leaves(menu, menu)).toBe(false)
  })

  it("is false when focus moves to no element, as when the person switches windows", () => {
    expect(leaves(new StubElement(), null)).toBe(false)
  })

  it("is false when focus moves to an element around the menu, as on a click between links", () => {
    const main = new StubElement()
    expect(leaves(new StubElement(main), main)).toBe(false)
  })

  it("is false when focus moves into a modal dialog that does not hold the menu", () => {
    const dialog = new StubElement(null, true)
    expect(leaves(new StubElement(), new StubElement(dialog))).toBe(false)
  })

  it("is true when focus moves within the modal dialog that holds the menu", () => {
    const dialog = new StubElement(null, true)
    expect(leaves(new StubElement(dialog), new StubElement(dialog))).toBe(true)
  })
})
