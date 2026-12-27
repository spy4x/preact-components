import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { SegmentedControl, type SegmentedOption } from "./segmented-control.tsx"
import { segmentedControlNextIndex } from "./segmented-control-internals.ts"

const periods: SegmentedOption[] = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
]

/** Every `<button …>` opening tag, in order. */
function segments(html: string): string[] {
  return [...html.matchAll(/<button [^>]*>/g)].map((match) => match[0])
}

describe("SegmentedControl", () => {
  it("renders a radio group of one radio per option", () => {
    const html = render(
      <SegmentedControl ariaLabel="Period" options={periods} value="30" onChange={() => {}} />,
    )

    expect(html).toMatch(/^<div role="radiogroup" aria-label="Period"/)
    expect(segments(html).every((tag) => tag.includes('role="radio"'))).toBe(true)
    expect(segments(html).length).toBe(3)
  })

  it("checks the chosen option alone and makes it the one tab stop", () => {
    const html = render(
      <SegmentedControl ariaLabel="Period" options={periods} value="30" onChange={() => {}} />,
    )
    const [seven, thirty, ninety] = segments(html)

    expect(thirty).toContain('aria-checked="true"')
    expect(thirty).toContain('tabindex="0"')
    for (const other of [seven, ninety]) {
      expect(other).toContain('aria-checked="false"')
      expect(other).toContain('tabindex="-1"')
    }
  })

  it("marks the chosen segment with a check as well as the fill", () => {
    const html = render(
      <SegmentedControl ariaLabel="Period" options={periods} value="90" onChange={() => {}} />,
    )

    expect(html.split("<svg").length - 1).toBe(1)
    expect(html).toMatch(/aria-checked="true"[^>]*class="[^"]*\bbg-selected\b[^"]*"><svg/)
  })

  it("is at least 44 px tall on a phone", () => {
    const html = render(
      <SegmentedControl ariaLabel="Period" options={periods} value="7" onChange={() => {}} />,
    )

    expect(segments(html).every((tag) => /\bmin-h-11\b/.test(tag))).toBe(true)
  })

  it("gives the tab stop to the first segment when the value matches none", () => {
    const html = render(
      <SegmentedControl ariaLabel="Period" options={periods} value="365" onChange={() => {}} />,
    )
    const [seven, thirty, ninety] = segments(html)

    expect(seven).toContain('tabindex="0"')
    expect(thirty).toContain('tabindex="-1"')
    expect(ninety).toContain('tabindex="-1"')
    expect(html).not.toContain('aria-checked="true"')
  })
})

describe("segmentedControlNextIndex", () => {
  const key = (name: string) => ({ key: name, altKey: false, ctrlKey: false, metaKey: false })

  it("moves on plain arrows, Home and End in both LTR and RTL", () => {
    expect(segmentedControlNextIndex(key("ArrowRight"), 0, 3, false)).toBe(1)
    expect(segmentedControlNextIndex(key("ArrowLeft"), 0, 3, false)).toBe(2)
    expect(segmentedControlNextIndex(key("ArrowLeft"), 0, 3, true)).toBe(1)
    expect(segmentedControlNextIndex(key("ArrowRight"), 0, 3, true)).toBe(2)
    expect(segmentedControlNextIndex(key("Home"), 2, 3, false)).toBe(0)
    expect(segmentedControlNextIndex(key("End"), 0, 3, false)).toBe(2)
  })

  it("leaves Alt, Ctrl and Meta chords to the browser", () => {
    for (const name of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]) {
      for (const modifier of ["altKey", "ctrlKey", "metaKey"] as const) {
        expect(segmentedControlNextIndex({ ...key(name), [modifier]: true }, 1, 3, false))
          .toBeUndefined()
      }
    }
  })
})
