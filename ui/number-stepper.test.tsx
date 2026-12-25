import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import en from "./i18n/en.ts"
import de from "./i18n/de.ts"
import { I18nContext } from "./i18n.tsx"
import {
  NumberStepper,
  numberStepperKey,
  numberStepperLabels,
  type NumberStepperProps,
  type NumberStepperRange,
} from "./number-stepper.tsx"

function stepper(props: Partial<NumberStepperProps> = {}): string {
  return render(
    <NumberStepper value={3} onChange={() => {}} max={10} label="Parallel jobs" {...props} />,
  )
}

/** The spinbutton's opening tag. */
function spinbutton(html: string): string {
  return html.match(/<div[^>]*role="spinbutton"[^>]*>/)?.[0] ?? ""
}

/** The opening tag of the button with this accessible name. */
function button(html: string, name: string): string {
  return html.match(new RegExp(`<button[^>]*aria-label="${name}"[^>]*>`))?.[0] ?? ""
}

/** Whether an opening tag carries the `disabled` attribute, not only a `disabled:` class. */
function isDisabled(tag: string): boolean {
  return /\sdisabled(=""|\s|>)/.test(tag)
}

const RANGE: NumberStepperRange = { min: 0, max: 10, step: 1, largeStep: 3 }

describe("NumberStepper", () => {
  it("renders one focusable spinbutton named by its label, with its value and range", () => {
    const box = spinbutton(stepper())
    expect(box).toContain(`tabindex="0"`)
    expect(box).toContain(`aria-label="Parallel jobs"`)
    expect(box).toContain(`aria-valuenow="3"`)
    expect(box).toContain(`aria-valuemin="0"`)
    expect(box).toContain(`aria-valuemax="10"`)
    expect(box).toContain(`aria-valuetext="3"`)
  })

  it("takes its name from aria-labelledby and its help from aria-describedby", () => {
    const box = spinbutton(
      stepper({ label: undefined, "aria-labelledby": "jobs", "aria-describedby": "jobs-hint" }),
    )
    expect(box).toContain(`aria-labelledby="jobs"`)
    expect(box).toContain(`aria-describedby="jobs-hint"`)
    expect(box).not.toContain("aria-label=")
  })

  it("refuses to render without a name", () => {
    expect(() => stepper({ label: undefined })).toThrow("label")
  })

  it("refuses an empty or blank label when no aria-labelledby is given", () => {
    expect(() => stepper({ label: "" })).toThrow("label")
    expect(() => stepper({ label: "  " })).toThrow("label")
  })

  it("refuses an empty or blank aria-labelledby when no label is given", () => {
    expect(() => stepper({ label: undefined, "aria-labelledby": "" })).toThrow("label")
    expect(() => stepper({ label: undefined, "aria-labelledby": " " })).toThrow("label")
  })

  it("renders with a non-empty label even when aria-labelledby is empty", () => {
    expect(spinbutton(stepper({ "aria-labelledby": "" }))).toContain(`aria-label="Parallel jobs"`)
  })

  it("shows and announces the zero label for 0", () => {
    const html = stepper({ value: 0, zeroLabel: "Off" })
    expect(spinbutton(html)).toContain(`aria-valuenow="0"`)
    expect(spinbutton(html)).toContain(`aria-valuetext="Off"`)
    expect(html).toMatch(/role="spinbutton"[^>]*>Off<\/div>/)
  })

  it("reads 0 as a number when no zero label is set", () => {
    const html = stepper({ value: 0 })
    expect(spinbutton(html)).toContain(`aria-valuetext="0"`)
    expect(html).toMatch(/role="spinbutton"[^>]*>0<\/div>/)
  })

  it("keeps the zero label to 0 alone", () => {
    expect(spinbutton(stepper({ value: 1, zeroLabel: "Off" }))).toContain(`aria-valuetext="1"`)
  })

  it("disables − at the minimum and + at the maximum, and neither in between", () => {
    const low = stepper({ value: 0 })
    expect(isDisabled(button(low, "Decrease"))).toBe(true)
    expect(isDisabled(button(low, "Increase"))).toBe(false)
    const high = stepper({ value: 10 })
    expect(isDisabled(button(high, "Decrease"))).toBe(false)
    expect(isDisabled(button(high, "Increase"))).toBe(true)
    const middle = stepper({ value: 5 })
    expect(isDisabled(button(middle, "Decrease"))).toBe(false)
    expect(isDisabled(button(middle, "Increase"))).toBe(false)
  })

  it("keeps − and + out of the tab order", () => {
    const html = stepper()
    expect(button(html, "Decrease")).toContain(`tabindex="-1"`)
    expect(button(html, "Increase")).toContain(`tabindex="-1"`)
  })

  it("disables both buttons and marks the spinbutton disabled when disabled", () => {
    const html = stepper({ disabled: true })
    expect(isDisabled(button(html, "Decrease"))).toBe(true)
    expect(isDisabled(button(html, "Increase"))).toBe(true)
    expect(spinbutton(html)).toContain(`aria-disabled="true"`)
    expect(spinbutton(stepper())).not.toContain("aria-disabled")
  })

  it("fades a disabled spinbutton's number and border, never its focus ring", () => {
    const box = spinbutton(stepper({ disabled: true }))
    expect(box).not.toContain("opacity-50")
    expect(box).toContain("focus-visible:ring-2")
    expect(box).toContain("focus-visible:ring-focus")
    expect(box).toContain("text-muted")
    expect(box).toContain("border-subtle")
  })

  it("shows an out-of-range or fractional value clamped to a whole number", () => {
    const over = stepper({ value: 15 })
    expect(spinbutton(over)).toContain(`aria-valuenow="10"`)
    expect(isDisabled(button(over, "Increase"))).toBe(true)
    expect(spinbutton(stepper({ value: -4 }))).toContain(`aria-valuenow="0"`)
    expect(spinbutton(stepper({ value: 2.6 }))).toContain(`aria-valuenow="3"`)
  })

  it("writes the number in Arabic digits and still finds 0 by the number", () => {
    const seven = stepper({ value: 7, locale: "ar-EG", zeroLabel: "إيقاف" })
    expect(spinbutton(seven)).toContain(`aria-valuetext="٧"`)
    expect(spinbutton(seven)).toContain(`aria-valuenow="7"`)
    const zero = stepper({ value: 0, locale: "ar-EG", zeroLabel: "إيقاف" })
    expect(spinbutton(zero)).toContain(`aria-valuetext="إيقاف"`)
    expect(isDisabled(button(zero, "Decrease"))).toBe(true)
    const plainZero = stepper({ value: 0, locale: "ar-EG" })
    expect(spinbutton(plainZero)).toContain(`aria-valuetext="٠"`)
  })

  it("speaks the catalog's language when one is provided", () => {
    const german = createTranslator({ language: "de", catalogs: [{ source: en, translation: de }] })
    const html = render(
      <I18nContext.Provider value={german}>
        <NumberStepper value={3} onChange={() => {}} max={10} label="Jobs" />
      </I18nContext.Provider>,
    )
    expect(html).toContain(`aria-label="${de["NumberStepper.decrease"]}"`)
    expect(html).toContain(`aria-label="${de["NumberStepper.increase"]}"`)
    expect(html).not.toContain("Decrease")
  })

  it("shows the minimum, not NaN, for a value that is not a number", () => {
    const html = stepper({ value: NaN, min: 2 })
    expect(spinbutton(html)).toContain(`aria-valuenow="2"`)
    expect(html).not.toContain("NaN")
  })

  it("disables both buttons and shows no NaN when min is above max", () => {
    const html = stepper({ min: 8, max: 2 })
    expect(isDisabled(button(html, "Decrease"))).toBe(true)
    expect(isDisabled(button(html, "Increase"))).toBe(true)
    expect(html).not.toContain("NaN")
  })

  it("keeps its English defaults equal to the catalog", () => {
    for (const [field, text] of Object.entries(numberStepperLabels)) {
      expect(en[`NumberStepper.${field}` as keyof typeof en]).toBe(text)
    }
  })
})

describe("numberStepperKey", () => {
  it("steps up with ArrowUp and ArrowRight, down with ArrowDown and ArrowLeft", () => {
    expect(numberStepperKey("ArrowUp", 4, RANGE, false)).toBe(5)
    expect(numberStepperKey("ArrowRight", 4, RANGE, false)).toBe(5)
    expect(numberStepperKey("ArrowDown", 4, RANGE, false)).toBe(3)
    expect(numberStepperKey("ArrowLeft", 4, RANGE, false)).toBe(3)
  })

  it("swaps ArrowLeft and ArrowRight in right-to-left, but not ArrowUp and ArrowDown", () => {
    expect(numberStepperKey("ArrowLeft", 4, RANGE, true)).toBe(5)
    expect(numberStepperKey("ArrowRight", 4, RANGE, true)).toBe(3)
    expect(numberStepperKey("ArrowUp", 4, RANGE, true)).toBe(5)
    expect(numberStepperKey("ArrowDown", 4, RANGE, true)).toBe(3)
  })

  it("moves by the large step with PageUp and PageDown, stopping at the ends", () => {
    expect(numberStepperKey("PageUp", 4, RANGE, false)).toBe(7)
    expect(numberStepperKey("PageDown", 4, RANGE, false)).toBe(1)
    expect(numberStepperKey("PageUp", 9, RANGE, false)).toBe(10)
    expect(numberStepperKey("PageDown", 1, RANGE, false)).toBe(0)
  })

  it("goes to the minimum with Home and the maximum with End", () => {
    expect(numberStepperKey("Home", 4, { ...RANGE, min: 2 }, false)).toBe(2)
    expect(numberStepperKey("End", 4, RANGE, false)).toBe(10)
  })

  it("holds the value at an edge rather than passing it", () => {
    expect(numberStepperKey("ArrowUp", 10, RANGE, false)).toBe(10)
    expect(numberStepperKey("ArrowDown", 0, RANGE, false)).toBe(0)
  })

  it("sets a typed digit that is in range, and ignores one outside it", () => {
    expect(numberStepperKey("0", 4, RANGE, false)).toBe(0)
    expect(numberStepperKey("7", 4, RANGE, false)).toBe(7)
    expect(numberStepperKey("9", 4, { ...RANGE, max: 5 }, false)).toBeUndefined()
    expect(numberStepperKey("0", 4, { ...RANGE, min: 1 }, false)).toBeUndefined()
  })

  it("leaves every other key alone", () => {
    for (const key of ["Tab", "Enter", " ", "a", "Shift", "-", "+", "10", "٣"]) {
      expect(numberStepperKey(key, 4, RANGE, false)).toBeUndefined()
    }
  })

  it("rounds a fractional step up to at least 1", () => {
    expect(numberStepperKey("ArrowUp", 4, { ...RANGE, step: 0.4 }, false)).toBe(5)
  })

  it("rounds a fractional step to the nearest whole number", () => {
    expect(numberStepperKey("ArrowUp", 4, { ...RANGE, step: 2.6 }, false)).toBe(7)
  })

  it("steps by 1 when step is not a number", () => {
    expect(numberStepperKey("ArrowUp", 4, { ...RANGE, step: NaN }, false)).toBe(5)
  })

  it("never lets the default large step fall below step", () => {
    const range = { min: 0, max: 10, step: 3 }
    expect(numberStepperKey("PageUp", 0, range, false)).toBe(3)
  })

  it("defaults the large step to a tenth of the range", () => {
    const range = { min: 0, max: 100, step: 1 }
    expect(numberStepperKey("PageUp", 0, range, false)).toBe(10)
  })

  it("raises a given large step that is below step to step", () => {
    expect(numberStepperKey("PageUp", 0, { ...RANGE, step: 3, largeStep: 2 }, false)).toBe(3)
  })

  it("uses the default large step when largeStep is not a number", () => {
    const range = { min: 0, max: 100, step: 1, largeStep: NaN }
    expect(numberStepperKey("PageUp", 0, range, false)).toBe(10)
  })

  it("treats a value that is not a number as the minimum", () => {
    expect(numberStepperKey("ArrowUp", NaN, RANGE, false)).toBe(1)
    expect(numberStepperKey("Home", NaN, RANGE, false)).toBe(0)
    for (const key of ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", "5"]) {
      expect(numberStepperKey(key, NaN, RANGE, false)).not.toBeNaN()
    }
  })

  it("changes nothing when min is above max", () => {
    const range = { ...RANGE, min: 8, max: 2 }
    for (const key of ["Home", "End", "ArrowUp", "PageUp", "5"]) {
      expect(numberStepperKey(key, 3, range, false)).toBeUndefined()
    }
  })

  it("changes nothing when min or max is not a finite number", () => {
    for (const range of [{ ...RANGE, min: NaN }, { ...RANGE, max: Infinity }]) {
      for (const key of ["Home", "End", "ArrowUp"]) {
        expect(numberStepperKey(key, 3, range, false)).toBeUndefined()
      }
    }
  })

  it("rounds a fractional min up and a fractional max down", () => {
    const range = { ...RANGE, min: 0.5, max: 9.5 }
    expect(numberStepperKey("Home", 3, range, false)).toBe(1)
    expect(numberStepperKey("End", 3, range, false)).toBe(9)
    expect(numberStepperKey("0", 3, range, false)).toBeUndefined()
    expect(numberStepperKey("9", 3, range, false)).toBe(9)
  })
})
