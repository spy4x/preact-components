import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { isImeKeyPress, isPlainEscape } from "./ime.ts"

describe("isPlainEscape", () => {
  const escape = { key: "Escape", isComposing: false, keyCode: 27 }

  it("reads an Escape the input method did not take as the component's", () => {
    expect(isPlainEscape(escape)).toBe(true)
  })

  it("leaves an Escape the input method takes to the input method", () => {
    expect(isPlainEscape({ ...escape, isComposing: true })).toBe(false)
    expect(isPlainEscape({ ...escape, keyCode: 229 })).toBe(false)
  })

  it("reads no other key as Escape", () => {
    expect(isPlainEscape({ key: "Enter", isComposing: false, keyCode: 13 })).toBe(false)
  })
})

describe("isImeKeyPress", () => {
  it("reads a key press sent while an input method composes as the input method's", () => {
    expect(isImeKeyPress({ isComposing: true, keyCode: 13 })).toBe(true)
  })

  it("reads Safari's composition-ending key press, keyCode 229 with isComposing false, as the input method's", () => {
    expect(isImeKeyPress({ isComposing: false, keyCode: 229 })).toBe(true)
  })

  it("leaves a plain Enter or Escape to the component", () => {
    expect(isImeKeyPress({ isComposing: false, keyCode: 13 })).toBe(false)
    expect(isImeKeyPress({ isComposing: false, keyCode: 27 })).toBe(false)
  })
})
