import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { selectTextareaLine, textLineRange } from "./textarea-line.ts"

describe("textLineRange", () => {
  const text = "first\nsecond line\n\nfourth"

  it("finds each line without its line break", () => {
    expect(textLineRange(text, 1)).toEqual([0, 5])
    expect(textLineRange(text, 2)).toEqual([6, 17])
    expect(textLineRange(text, 3)).toEqual([18, 18])
    expect(textLineRange(text, 4)).toEqual([19, 25])
  })

  it("lands on the nearest line for a line out of range", () => {
    expect(textLineRange(text, 0)).toEqual([0, 5])
    expect(textLineRange(text, 99)).toEqual([19, 25])
    expect(textLineRange("", 3)).toEqual([0, 0])
  })

  it("leaves a carriage return before the break out of the line", () => {
    expect(textLineRange("a\r\nbc\r\n", 1)).toEqual([0, 1])
    expect(textLineRange("a\r\nbc\r\n", 2)).toEqual([3, 5])
  })
})

describe("selectTextareaLine", () => {
  it("focuses the textarea, then selects the line", () => {
    const calls: string[] = []
    const textarea = {
      value: "one\ntwo\nthree",
      clientHeight: 100,
      scrollTop: 0,
      ownerDocument: { defaultView: null },
      focus: () => calls.push("focus"),
      setSelectionRange: (start: number, end: number) => calls.push(`select ${start}-${end}`),
    }
    selectTextareaLine(textarea as unknown as HTMLTextAreaElement, 2)
    expect(calls).toEqual(["focus", "select 4-7"])
  })

  it("scrolls the line's row to the middle, measured on a hidden copy with the textarea's styles", () => {
    const appended: string[] = []
    let removed = false
    const copy = {
      style: {} as Record<string, string>,
      textContent: "",
      // Each row of the copy is 20 px tall.
      get scrollHeight() {
        return this.textContent.split("\n").length * 20
      },
      remove: () => removed = true,
    }
    const sizing = { width: "300.25px", boxSizing: "border-box" }
    const doc = {
      defaultView: {
        getComputedStyle: () => ({
          ...sizing,
          borderLeftWidth: "2px",
          borderRightWidth: "2px",
          paddingLeft: "8px",
          paddingRight: "12px",
          fontSize: "16px",
          lineHeight: "20px",
          whiteSpace: "pre",
          wordBreak: "break-all",
          overflowWrap: "normal",
        }),
      },
      createElement: () => copy,
      body: { append: () => appended.push(copy.textContent) },
    }
    const textarea = {
      value: "one\ntwo\nthree",
      clientHeight: 40,
      clientWidth: 280,
      offsetWidth: 300,
      scrollTop: 0,
      ownerDocument: doc,
      focus: () => {},
      setSelectionRange: () => {},
    }
    selectTextareaLine(textarea as unknown as HTMLTextAreaElement, 3)
    // The copy holds the text up to the line's start: three rows, 60 px, minus half of 40 px.
    expect(appended).toEqual(["one\ntwo\n​"])
    expect(textarea.scrollTop).toBe(40)
    expect(copy.style).toMatchObject({
      boxSizing: "content-box",
      width: "260.25px",
      fontSize: "16px",
      visibility: "hidden",
      whiteSpace: "pre",
      wordBreak: "break-all",
      overflowWrap: "normal",
    })
    expect(removed).toBe(true)

    // The same textarea's computed content width already excludes the scrollbar.
    sizing.width = "260.25px"
    sizing.boxSizing = "content-box"
    copy.style = {}
    selectTextareaLine(textarea as unknown as HTMLTextAreaElement, 3)
    expect(copy.style.width).toBe("260.25px")
  })
})
