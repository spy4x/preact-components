import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type Focusable, focusBefore, focusOnClose } from "./palette-focus.ts"

/** A stand-in element that records what was done to it. */
function element(name: string, log: string[], drawn = true, connected = true): Focusable {
  return {
    focus: () => void log.push(`focus ${name}`),
    blur: () => void log.push(`blur ${name}`),
    getClientRects: () => ({ length: drawn ? 1 : 0 }),
    isConnected: connected,
  }
}

describe("focusOnClose", () => {
  // #2019: a palette opened from a button elsewhere on the page sent focus to its trigger.
  it("gives focus back to what had it before the palette opened, even over a drawn trigger", () => {
    const log: string[] = []
    focusOnClose(element("trigger", log), element("before", log), element("field", log))
    expect(log).toEqual(["focus before"])
  })

  it("gives focus to the trigger when what had it before is hidden, gone or nothing", () => {
    for (const drawn of [true, false]) {
      for (const before of [null, element("gone", [], drawn, false)]) {
        const log: string[] = []
        focusOnClose(element("trigger", log), before, element("field", log))
        expect(log).toEqual(["focus trigger"])
      }
    }
    const log: string[] = []
    focusOnClose(element("trigger", log), element("hidden", log, false), element("field", log))
    expect(log).toEqual(["focus trigger"])
  })

  it("takes focus off the field when neither the trigger nor what had focus is drawn", () => {
    for (const before of [null, element("gone", [], true, false), element("hidden", [], false)]) {
      const log: string[] = []
      focusOnClose(element("trigger", log, false), before, element("field", log))
      expect(log).toEqual(["blur field"])
    }
    const log: string[] = []
    focusOnClose(null, null, element("field", log))
    expect(log).toEqual(["blur field"])
  })
})

describe("focusBefore", () => {
  it("keeps the focused element, and nothing when only the page's body had focus", () => {
    const body = {}
    const button = {}
    expect(focusBefore(button, body)).toBe(button)
    expect(focusBefore(body, body)).toBeNull()
    expect(focusBefore(null, body)).toBeNull()
  })
})
