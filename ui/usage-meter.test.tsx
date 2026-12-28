import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import en from "./i18n/en.ts"
import de from "./i18n/de.ts"
import { I18nContext } from "./i18n.tsx"
import { UsageMeter, usageMeterLabels, usageReading } from "./usage-meter.tsx"
import { markerPosition } from "./usage-meter-marker.ts"

const euros = (amount: number) => `€${amount}`

function attribute(html: string, name: string): string | undefined {
  return html.match(new RegExp(`${name}="([^"]*)"`))?.[1]
}

describe("usageReading", () => {
  it("is under the limit below warnAt, with what is left", () => {
    expect(usageReading(212, 500)).toEqual({
      state: "under",
      percent: 42,
      left: 288,
      over: 0,
      fill: 42.4,
      tick: null,
    })
  })

  it("is close to the limit from warnAt up to one unit short of it", () => {
    expect(usageReading(400, 500).state).toBe("near")
    expect(usageReading(399, 500).state).toBe("under")
    expect(usageReading(499, 500).state).toBe("near")
    expect(usageReading(250, 500, 50).state).toBe("near")
  })

  it("rounds the percentage down, so one unit short never reads 100%", () => {
    expect(usageReading(499, 500).percent).toBe(99)
    expect(usageReading(1, 3).percent).toBe(33)
  })

  it("is reached at exactly the limit", () => {
    expect(usageReading(500, 500)).toMatchObject({
      state: "reached",
      percent: 100,
      left: 0,
      fill: 100,
    })
  })

  it("is over past the limit, with the tick at limit / used", () => {
    expect(usageReading(1000, 500)).toMatchObject({ state: "over", over: 500, fill: 100, tick: 50 })
  })

  it("never puts the limit's tick left of 10%", () => {
    expect(usageReading(50_000, 500).tick).toBe(10)
  })

  it("has no percentage and no fill for a limit of 0 or less, and any spending is over", () => {
    expect(usageReading(40, 0)).toEqual({
      state: "over",
      percent: null,
      left: 0,
      over: 40,
      fill: 0,
      tick: null,
    })
    expect(usageReading(40, -10)).toMatchObject({ state: "over", over: 40, percent: null })
    expect(usageReading(0, 0).state).toBe("reached")
  })

  it("draws an empty bar for a negative reading", () => {
    expect(usageReading(-20, 500)).toMatchObject({ state: "under", percent: 0, fill: 0, left: 520 })
  })
})

describe("UsageMeter", () => {
  it("reads 412 of 500 as €412 of €500, 82%", () => {
    const html = render(<UsageMeter used={412} limit={500} format={euros} label="Groceries" />)
    expect(html).toContain(">€412 of €500, 82%<")
    expect(attribute(html, "aria-valuenow")).toBe("412")
  })

  it("draws the label as the caller wrote it, not as an uppercase caption", () => {
    const html = render(<UsageMeter used={412} limit={500} format={euros} label="Groceries" />)
    expect(html).toMatch(/<span id="[^"]+" class="[^"]*text-sm font-medium">Groceries</)
    expect(html).not.toContain("pc-kpi-label")
    expect(html).not.toContain("uppercase")
  })

  it("clamps a long label to two wrapping lines instead of cutting it to one", () => {
    const html = render(
      <UsageMeter used={412} limit={500} format={euros} label="Home improvement and garden" />,
    )
    const classes = /<span id="[^"]+" class="([^"]*)">Home/.exec(html)?.[1].split(" ") ?? []

    expect(classes).toContain("line-clamp-2")
    expect(classes).toContain("break-words")
    expect(classes, "a one-line cut").not.toContain("truncate")
  })

  it("says what is left, in muted ink, well under the limit", () => {
    const html = render(<UsageMeter used={212} limit={500} format={euros} label="Groceries" />)
    expect(html).toContain(">€288 left<")
    expect(attribute(html, "aria-valuetext")).toBe("€212 of €500, 42%, €288 left")
    expect(html).toContain("bg-[var(--color-muted-foreground")
    expect(html).not.toContain("<svg")
  })

  it("clamps aria-valuenow to 0 for a negative reading", () => {
    const html = render(<UsageMeter used={-20} limit={500} format={euros} label="Refunds" />)
    expect(attribute(html, "aria-valuenow")).toBe("0")
    expect(attribute(html, "aria-valuemin")).toBe("0")
  })

  it("clamps a negative limit to 0 in the displayed figures and aria-valuetext", () => {
    for (const used of [40, 0, -5]) {
      const negative = render(
        <UsageMeter used={used} limit={-10} format={euros} label="Budget" />,
      )
      const zero = render(<UsageMeter used={used} limit={0} format={euros} label="Budget" />)
      expect(negative).not.toContain("€-10")
      expect(attribute(negative, "aria-valuetext")).not.toContain("€-10")
      expect(attribute(negative, "aria-valuemax")).toBe("0")
      expect(attribute(negative, "aria-valuenow")).toBe("0")
      expect(negative).toBe(zero)
    }
    const negativeZero = render(
      <UsageMeter used={0} limit={-0} format={euros} label="Budget" />,
    )
    const zero = render(<UsageMeter used={0} limit={0} format={euros} label="Budget" />)
    expect(negativeZero).toBe(zero)
  })

  it("clamps a negative limit to 0 and omits the marker", () => {
    const html = render(
      <UsageMeter
        used={0}
        limit={-10}
        format={euros}
        label="Budget"
        marker={{ at: 5, label: "50% of week" }}
      />,
    )
    expect(html).not.toContain("€-10")
    expect(html).not.toContain("data-marker-tick")
    expect(attribute(html, "aria-valuetext")).not.toContain("50% of week")
    expect(attribute(html, "aria-valuetext")).toBe("€0 of €0, limit reached")
  })

  it("clamps aria-valuenow to the limit over it, and says how far over", () => {
    const html = render(<UsageMeter used={512} limit={500} format={euros} label="Clothes" />)
    expect(attribute(html, "aria-valuenow")).toBe("500")
    expect(attribute(html, "aria-valuemax")).toBe("500")
    expect(attribute(html, "aria-valuetext")).toBe("€512 of €500, €12 over")
    expect(html).toContain(">€512 of €500<")
    expect(html).toContain(">€12 over<")
    expect(html).toContain("bg-danger")
    expect(html).toContain("data-limit-tick")
  })

  it("warns close to the limit and at it", () => {
    const near = render(<UsageMeter used={482} limit={500} format={euros} label="Restaurants" />)
    expect(near).toContain(">Close to the limit, €18 left<")
    expect(attribute(near, "aria-valuetext")).toBe(
      "€482 of €500, 96%, close to the limit, €18 left",
    )
    expect(near).toContain("bg-warning")
    const reached = render(<UsageMeter used={500} limit={500} format={euros} label="Fuel" />)
    expect(reached).toContain(">Limit reached<")
    expect(attribute(reached, "aria-valuetext")).toBe("€500 of €500, limit reached")
  })

  it("is named by its label and hides the rows the valuetext already says", () => {
    const html = render(<UsageMeter used={412} limit={500} format={euros} label="Groceries" />)
    const id = attribute(html, "aria-labelledby")
    expect(id).toBeTruthy()
    expect(html).toContain(`id="${id}"`)
    expect(html).toMatch(/role="meter"/)
    expect(html.match(/<(div|span|p) aria-hidden="true"/g)?.length).toBe(3)
  })

  it("animates the fill only for people who allow motion", () => {
    const html = render(<UsageMeter used={412} limit={500} format={euros} label="Groceries" />)
    expect(html).toContain("motion-safe:transition-[width]")
    expect(html).not.toMatch(/[" ]transition-\[width\]/)
  })

  it("formats the percentage in the given locale", () => {
    const html = render(
      <UsageMeter used={412} limit={500} format={euros} label="Lebensmittel" locale="de" />,
    )
    expect(html).toContain("82 %")
  })

  it("speaks the catalog's language when one is provided", () => {
    const german = createTranslator({ language: "de", catalogs: [{ source: en, translation: de }] })
    const html = render(
      <I18nContext.Provider value={german}>
        <UsageMeter used={512} limit={500} format={euros} label="Kleidung" />
      </I18nContext.Provider>,
    )
    expect(attribute(html, "aria-valuetext")).toBe(
      german.t("UsageMeter.valueTextOver", { used: "€512", limit: "€500", over: "€12" }),
    )
    expect(attribute(html, "aria-valuetext")).not.toBe("€512 of €500, €12 over")
  })

  it("switches the track back to bg-track under ink so it stands off a card (#1800)", () => {
    const html = render(<UsageMeter used={212} limit={500} format={euros} label="Groceries" />)
    expect(html).toContain("[[data-theme=ink]_&amp;]:bg-track")
  })

  it("keeps its English defaults equal to the catalog", () => {
    const english = createTranslator({ language: "en", catalogs: [{ source: en }] })
    expect(usageMeterLabels.value("a", "b", "c")).toBe(
      english.t("UsageMeter.value", { used: "a", limit: "b", percent: "c" }),
    )
    expect(usageMeterLabels.valueTextNear("a", "b", "c", "d")).toBe(
      english.t("UsageMeter.valueTextNear", { used: "a", limit: "b", percent: "c", left: "d" }),
    )
    expect(usageMeterLabels.reached).toBe(english.t("UsageMeter.reached"))
  })
})

/** What `main` rendered for this meter before `marker` and `tone` existed (19.1.1). */
const UNMARKED =
  `<div role="meter" aria-labelledby="P0-0" aria-valuemin="0" aria-valuemax="100" aria-valuenow="96" aria-valuetext="€96 of €100, 96%, close to the limit, €4 left" data-state="near" class="flex min-w-0 flex-col gap-1"><div class="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2"><span id="P0-0" class="line-clamp-2 min-w-0 break-words text-sm font-medium">Fuel</span><span aria-hidden="true" class="pc-num ms-auto min-w-0 break-words text-balance text-end text-xs font-semibold">€96 of €100, 96%</span></div><div aria-hidden="true" class="relative h-2 w-full overflow-hidden rounded-full bg-track dark:bg-hover [[data-theme=ink]_&amp;]:bg-track"><div class="h-full rounded-full motion-safe:transition-[width] motion-safe:duration-300 motion-safe:ease-out bg-warning" style="width:96%;"></div></div><p aria-hidden="true" class="flex min-w-0 items-center gap-1 text-xs text-warning"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true" class="shrink-0 size-4"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z"></path></svg><span class="min-w-0">Close to the limit, €4 left</span></p></div>`

/** A meter of 0 to 100 with a marker at `at`. */
function marked(at: number, used = 46, limit = 100): string {
  return render(
    <UsageMeter
      used={used}
      limit={limit}
      format={euros}
      label="Quota"
      marker={{ at, label: "57% of week" }}
    />,
  )
}

const hasTick = (html: string) => html.includes("data-marker-tick")

describe("markerPosition", () => {
  it("is the marker's percent of the limit, not the number itself", () => {
    expect(markerPosition(57, 46, 100)).toBe(57)
    expect(markerPosition(150, 100, 500)).toBe(30)
  })

  it("is at either end for a marker at 0 or at the limit", () => {
    expect(markerPosition(0, 46, 100)).toBe(0)
    expect(markerPosition(500, 46, 500)).toBe(100)
  })

  it("clamps a marker below 0 to the start", () => {
    expect(markerPosition(-5, 46, 100)).toBe(0)
    expect(markerPosition(-Infinity, 46, 100)).toBe(0)
  })

  it("clamps a marker above the limit to the end", () => {
    expect(markerPosition(140, 46, 100)).toBe(100)
    expect(markerPosition(Infinity, 46, 100)).toBe(100)
  })

  it("is null for a marker that is NaN", () => {
    expect(markerPosition(NaN, 46, 100)).toBeNull()
  })

  it("is null for a limit of 0 or less", () => {
    expect(markerPosition(0, 0, 0)).toBeNull()
    expect(markerPosition(0, -20, -10)).toBeNull()
  })

  it("is null past the limit", () => {
    expect(markerPosition(57, 101, 100)).toBeNull()
  })

  it("is the same whatever is used up to the limit", () => {
    expect(markerPosition(46, 46, 100)).toBe(46)
    expect(markerPosition(57, 0, 100)).toBe(57)
    expect(markerPosition(57, 100, 100)).toBe(57)
  })
})

describe("UsageMeter marker", () => {
  it("renders the markup main renders when neither marker nor tone is given", () => {
    expect(render(<UsageMeter used={96} limit={100} format={euros} label="Fuel" />)).toBe(UNMARKED)
  })

  it("draws a tick for a marker, also on an empty bar", () => {
    expect(hasTick(marked(57))).toBe(true)
    expect(hasTick(marked(57, 0))).toBe(true)
  })

  it("ends the valuetext with the marker's label", () => {
    expect(attribute(marked(57), "aria-valuetext")).toBe(
      "€46 of €100, 46%, €54 left, 57% of week",
    )
  })

  it("draws and announces no marker where it has no position", () => {
    for (const html of [marked(NaN), marked(0, 0, 0), marked(57, 120)]) {
      expect(hasTick(html)).toBe(false)
      expect(html).not.toContain("57% of week")
    }
  })

  for (
    const [language, joint] of [["en", ", "], ["ja", "、"], ["de", ", "], ["es", ", "], [
      "ar",
      " و",
    ]] as const
  ) {
    it(`joins the marker's label as ${language} lists items`, () => {
      const translator = createTranslator({ language, catalogs: [{ source: en }] })
      const html = render(
        <I18nContext.Provider value={translator}>
          <UsageMeter
            used={46}
            limit={100}
            format={euros}
            label="Quota"
            marker={{ at: 57, label: "MARK" }}
          />
        </I18nContext.Provider>,
      )
      expect(attribute(html, "aria-valuetext")?.endsWith(`left${joint}MARK`)).toBe(true)
    })
  }

  for (const [state, used] of [["near", 92], ["reached", 100], ["over", 120]] as const) {
    it(`shows no icon on a neutral meter when ${state}, and keeps its state`, () => {
      const html = render(
        <UsageMeter used={used} limit={100} format={euros} label="Quota" tone="neutral" />,
      )
      expect(html).not.toContain("<svg")
      expect(attribute(html, "data-state")).toBe(state)
    })
  }

  it("still shows the warning icon when the tone is status and a marker is set", () => {
    const html = render(
      <UsageMeter
        used={92}
        limit={100}
        format={euros}
        label="Quota"
        tone="status"
        marker={{ at: 40, label: "MARK" }}
      />,
    )
    expect(hasTick(html)).toBe(true)
    expect(html).toContain("<svg")
  })
})
