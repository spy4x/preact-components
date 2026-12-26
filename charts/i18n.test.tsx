import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import type { ComponentChildren } from "preact"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { Bars } from "./bars.tsx"
import { changeText } from "./change.ts"
import { DependencyGraph } from "./dependency-graph.tsx"
import { DonutChart } from "./donut-chart.tsx"
import chartsDe from "./i18n/de.ts"
import chartsEn from "./i18n/en.ts"
import chartsRu from "./i18n/ru.ts"
import { LineChart } from "./line-chart.tsx"

const GERMAN = createTranslator({
  language: "de",
  catalogs: [{ source: chartsEn, translation: chartsDe }],
})

const RUSSIAN = createTranslator({
  language: "ru",
  catalogs: [{ source: chartsEn, translation: chartsRu }],
})

function inGerman(children: ComponentChildren): string {
  return render(<I18nContext.Provider value={GERMAN}>{children}</I18nContext.Provider>)
}

const emptyBars = () => <Bars data={[]} />
const oneSlice = () => <DonutChart data={[{ label: "A", value: 1 }]} />
const loadingLine = () => (
  <LineChart
    series={[{ name: "Runs", points: [{ x: "Jan", y: 1 }, { x: "Feb", y: 2 }] }]}
    isLoading
  />
)

describe("the charts under a translator", () => {
  it("render the same English with the English catalog as without a provider", () => {
    const english = createTranslator({ language: "en", catalogs: [{ source: chartsEn }] })
    for (const fixture of [emptyBars, oneSlice, loadingLine]) {
      expect(render(<I18nContext.Provider value={english}>{fixture()}</I18nContext.Provider>))
        .toBe(render(fixture()))
    }
  })

  it("word the empty state, the chart's name by count and the loading line", () => {
    expect(inGerman(emptyBars())).toContain(">Keine Daten<")
    expect(inGerman(oneSlice())).toContain(`aria-label="Ringdiagramm mit 1 Segment"`)
    const line = inGerman(loadingLine())
    expect(line).toContain("Liniendiagramm mit 1 Datenreihe")
    expect(line).toContain("Wird geladen …")
    expect(line).toContain(">Punkt<")
    const withRef = inGerman(
      <LineChart
        referenceValue={5}
        series={[{ name: "Runs", points: [{ x: "Jan", y: 1 }, { x: "Feb", y: 2 }] }]}
      />,
    )
    expect(withRef).toContain('<tfoot><tr><th scope="row">Referenz</th><td>5</td></tr></tfoot>')
  })

  it("word a dependency graph's relations and its empty state", () => {
    const html = inGerman(
      <DependencyGraph
        nodes={[{ id: "a", label: "A" }, { id: "b", label: "B" }, { id: "c", label: "C" }]}
        edges={[{ from: "a", to: "c" }, { from: "b", to: "c" }]}
        label="Plan"
      />,
    )
    expect(html).toContain("<li>C: hängt ab von A und B</li>")
    expect(html).toContain("<li>A: Voraussetzung für C</li>")
    expect(inGerman(<DependencyGraph nodes={[]} edges={[]} label="Plan" />))
      .toContain(">Keine Daten<")
  })

  it("word a change in the translator's language, and in English without one", () => {
    expect(changeText({ current: 5, previous: 5 }, "gestern", "de-DE", GERMAN))
      .toBe("Unverändert gegenüber gestern")
    expect(changeText({ current: 1500, previous: 0 }, "Vormonat", "de-DE", GERMAN))
      .toBe("+1.500 gegenüber Vormonat")
    expect(changeText({ current: 5, previous: 5 }, "вчера", "ru-RU", RUSSIAN))
      .toBe("Без изменений относительно вчера")
    expect(changeText({ current: 12, previous: 9 }, "прошлых 7 дней", "ru-RU", RUSSIAN))
      .toBe("+3 относительно прошлых 7 дней")
    expect(changeText({ current: 5, previous: 5 }, "yesterday")).toBe("No change vs yesterday")
  })
})
