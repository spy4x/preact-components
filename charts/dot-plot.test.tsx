import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { dotPercent, DotPlot, type DotPlotRow } from "./dot-plot.tsx"

const ROOT_VARS =
  "[--fg:var(--color-foreground,oklch(0.13_0.028_261.692))] [--sf:var(--color-surface,oklch(1_0_0))]"
const BAND_45 = "bg-[color-mix(in_oklab,var(--fg)_45%,var(--sf))]"
const BAND_60 = "bg-[color-mix(in_oklab,var(--fg)_60%,var(--sf))]"
const BAND_FILL_45 = "fill-[color-mix(in_oklab,var(--fg)_45%,var(--sf))]"
const BAND_FILL_60 = "fill-[color-mix(in_oklab,var(--fg)_60%,var(--sf))]"
const DOT_REGULAR_FILL = "fill-(--fg)"
const DOT_REGULAR_STROKE = "stroke-(--sf)"
const DOT_MUTED_FILL = "fill-(--sf)"
const DOT_MUTED_STROKE = "stroke-(--fg)"
const TRACK_SVG =
  `<svg aria-hidden="true" class="block h-5 w-full overflow-visible [&amp;:dir(rtl)]:-scale-x-100">`

const rows: DotPlotRow[] = [
  { id: "a", label: "Alpha", value: 25, detail: "2024 survey" },
  { id: "b", label: "Beta", value: null },
  { id: "c", label: "Gamma", value: 75, muted: true, note: "Small sample" },
]

function count(html: string, needle: RegExp): number {
  return html.match(needle)?.length ?? 0
}

describe("dotPercent", () => {
  it("places a value on the scale", () => {
    expect(dotPercent(25, [0, 100])).toBe(25)
    expect(dotPercent(0, [-10, 10])).toBe(50)
    expect(dotPercent(1, [0, 3])).toBe(33.33)
  })

  it("clamps a value outside the domain to the nearer end", () => {
    expect(dotPercent(-5, [0, 10])).toBe(0)
    expect(dotPercent(50, [0, 10])).toBe(100)
  })

  it("puts everything at zero for an empty, reversed or non-finite domain", () => {
    expect(dotPercent(5, [10, 10])).toBe(0)
    expect(dotPercent(5, [10, 0])).toBe(0)
    expect(dotPercent(NaN, [0, 10])).toBe(0)
  })
})

describe("DotPlot", () => {
  it("reads as a list: labels, details and values are text, only the tracks are hidden", () => {
    const html = render(<DotPlot rows={rows} domain={[0, 100]} ariaLabel="Scores" />)
    expect(html).toMatch(/<ul role="list" aria-label="Scores"/)
    expect(count(html, /<li /g)).toBe(3)
    expect(html).toContain(">Alpha<")
    expect(html).toContain(">2024 survey<")
    expect(html).toContain(">25<")
    // Each row's track is an aria-hidden SVG without a viewBox so percentages scale horizontally.
    expect(count(html, /<svg aria-hidden="true" class="block h-5 w-full overflow-visible/g)).toBe(3)
    expect(html).toContain(TRACK_SVG)
  })

  it("places each dot at its value along the domain without typed attr()", () => {
    const html = render(<DotPlot rows={rows} domain={[0, 100]} />)
    const rowOf = (label: string) => html.slice(html.indexOf(`>${label}<`)).split("</li>")[0]
    expect(html).not.toContain("attr(")
    expect(rowOf("Alpha")).toMatch(/<circle data-dot="true" cx="25%" cy="10" r="5"/)
    expect(rowOf("Gamma")).toMatch(/<circle data-dot="true" cx="75%" cy="10" r="5"/)
  })

  it("mirrors the SVG track right to left so 0% sits at the reading start edge", () => {
    const html = render(<DotPlot rows={rows} domain={[0, 100]} />)
    expect(
      count(
        html,
        /<svg aria-hidden="true" class="block h-5 w-full overflow-visible \[&amp;:dir\(rtl\)\]:-scale-x-100">/g,
      ),
    ).toBe(3)
  })

  it("draws no dot for a row with no value and prints the missing label instead", () => {
    const html = render(<DotPlot rows={rows} domain={[0, 100]} missingLabel="Not measured" />)
    expect(count(html, /data-dot="true"/g)).toBe(2)
    expect(html).toContain(">Not measured<")
  })

  it("draws a muted row's dot hollow with a surface halo and prints its note", () => {
    const html = render(<DotPlot rows={rows} domain={[0, 100]} />)
    const alpha = html.slice(html.indexOf(">Alpha<")).split("</li>")[0]
    const muted = html.slice(html.indexOf('data-muted="true"'))
    expect(alpha).toContain(DOT_REGULAR_FILL)
    expect(alpha).toContain(DOT_REGULAR_STROKE)
    expect(alpha).not.toContain("data-dot-halo")
    expect(muted).toContain(">Small sample<")
    expect(muted).toMatch(
      /<circle data-dot-halo="true" cx="75%" cy="10" r="8" class="fill-\(--sf\)"/,
    )
    expect(muted).toContain(DOT_MUTED_FILL)
    expect(muted).toContain(DOT_MUTED_STROKE)
  })

  it("prints a muted row's value muted, so it never reads as a result", () => {
    const html = render(<DotPlot rows={rows} domain={[0, 100]} />)
    expect(html).toMatch(/class="text-end tabular-nums text-muted">75</)
    expect(html).toMatch(/class="text-end tabular-nums text-foreground">25</)
  })

  it("draws the summary row bolder, after a hairline, with a larger dot and halo when muted", () => {
    const html = render(
      <DotPlot rows={rows} domain={[0, 100]} summary={{ id: "all", label: "All", value: 50 }} />,
    )
    expect(count(html, /<li /g)).toBe(4)
    const summary = html.slice(html.indexOf('data-dot-row="summary"') - 200)
    expect(summary).toMatch(/border-t border-subtle/)
    expect(summary).toMatch(/font-semibold[^"]*">All</)
    expect(summary).toMatch(/<circle data-dot="true" cx="50%" cy="10" r="7"/)

    const mutedSummary = render(
      <DotPlot
        rows={rows}
        domain={[0, 100]}
        summary={{ id: "all", label: "All", value: 50, muted: true }}
      />,
    )
    const slice = mutedSummary.slice(mutedSummary.indexOf('data-dot-row="summary"'))
    expect(slice).toMatch(/<circle data-dot-halo="true" cx="50%" cy="10" r="10"/)
    expect(slice).toMatch(/<circle data-dot="true" cx="50%" cy="10" r="7"/)
  })

  it("shades each band behind every row and names it in the legend", () => {
    const html = render(
      <DotPlot
        rows={rows}
        domain={[0, 100]}
        bands={[{ from: 20, to: 40, label: "Typical range", strength: 2 }]}
      />,
    )
    expect(count(html, new RegExp(BAND_FILL_60.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"))).toBe(
      3,
    )
    expect(count(html, new RegExp(BAND_60.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"))).toBe(1)
    expect(html).not.toContain("attr(")
    expect(count(html, /data-band="true" x="20%" y="6" width="20%" height="8"/g)).toBe(3)
    expect(html).toMatch(
      /<li class="flex items-center gap-2"><span aria-hidden="true"[^>]*><\/span>Typical range<\/li>/,
    )
  })

  it("draws a band given high end first the same as one given low end first", () => {
    const html = render(
      <DotPlot
        rows={rows}
        domain={[0, 100]}
        bands={[{ from: 40, to: 20, label: "Reversed", strength: 1 }]}
      />,
    )
    expect(count(html, /data-band="true" x="20%" y="6" width="20%" height="8"/g)).toBe(3)
    expect(count(html, new RegExp(BAND_FILL_45.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"))).toBe(
      3,
    )
    expect(count(html, new RegExp(BAND_45.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"))).toBe(1)
  })

  it("mixes the lighter band at 45% of the text colour into the surface", () => {
    const light = render(
      <DotPlot
        rows={rows}
        domain={[0, 100]}
        bands={[{ from: 0, to: 10, label: "L", strength: 1 }]}
      />,
    )
    expect(light).toContain(BAND_FILL_45)
    expect(light).toContain(BAND_45)
  })

  it("draws the zero rule only when asked and when zero lies inside the domain", () => {
    const rule = /<line data-zero="true"/g
    const withZero = render(<DotPlot rows={rows} domain={[-50, 50]} zero />)
    expect(count(withZero, rule)).toBe(3)
    expect(count(withZero, /<line data-zero="true" x1="50%" x2="50%" y1="0" y2="100%"/g)).toBe(3)
    expect(count(render(<DotPlot rows={rows} domain={[-50, 50]} />), rule)).toBe(0)
    expect(count(render(<DotPlot rows={rows} domain={[0, 100]} zero />), rule)).toBe(0)
  })

  it("renders without inline styles or typed attr() under style-src 'self' across states", () => {
    const html = render(
      <DotPlot
        rows={rows}
        domain={[-50, 100]}
        zero
        summary={{ id: "all", label: "All", value: 40 }}
        bands={[
          { from: 0, to: 30, label: "Light", strength: 1 },
          { from: 30, to: 60, label: "Dark", strength: 2 },
        ]}
        valueFormat={(value) => `${value}%`}
      />,
    )
    expect(html).not.toMatch(/style=|<style|attr\(/)
    expect(html).toContain(ROOT_VARS)
    expect(html).toContain(BAND_FILL_45)
    expect(html).toContain(BAND_FILL_60)
    expect(html).toContain(BAND_45)
    expect(html).toContain(BAND_60)
    expect(html).toContain(DOT_REGULAR_FILL)
    expect(html).toContain(DOT_REGULAR_STROKE)
    expect(html).toContain(DOT_MUTED_FILL)
    expect(html).toContain(DOT_MUTED_STROKE)
    expect(html).toContain('data-zero="true" x1="33.33%" x2="33.33%"')
    expect(html).toContain('data-band="true" x="33.33%" y="6" width="20%" height="8"')
    expect(html).toContain('data-band="true" x="53.33%" y="6" width="20%" height="8"')
    expect(html).toContain('cx="60%" cy="10" r="7"')
    expect(html).not.toContain("viewBox")
  })

  it("clamps edge dots and rounds band widths inside the overflow-visible SVG track", () => {
    const html = render(
      <DotPlot
        rows={[
          { id: "low", label: "Low", value: -10 },
          { id: "high", label: "High", value: 120 },
        ]}
        domain={[0, 3]}
        bands={[{ from: 1, to: 2, label: "Mid", strength: 1 }]}
      />,
    )
    expect(html).toContain('cx="0%" cy="10" r="5"')
    expect(html).toContain('cx="100%" cy="10" r="5"')
    expect(count(html, /data-band="true" x="33\.33%" y="6" width="33\.34%" height="8"/g)).toBe(2)
  })

  it("prints the scale's ends and each value through valueFormat", () => {
    const html = render(
      <DotPlot rows={rows} domain={[0, 100]} valueFormat={(value) => `${value}%`} />,
    )
    expect(html).toContain("<span>0%</span><span>100%</span>")
    expect(html).toContain(">25%<")
  })

  it("still prints through the deprecated format prop", () => {
    const html = render(<DotPlot rows={rows} domain={[0, 100]} format={(value) => `${value}%`} />)
    expect(html).toContain("<span>0%</span><span>100%</span>")
  })

  it("prefers valueFormat when format is passed too", () => {
    const html = render(
      <DotPlot
        rows={rows}
        domain={[0, 100]}
        valueFormat={(value) => `${value}%`}
        format={(value) => `${value} pts`}
      />,
    )
    expect(html).toContain("<span>0%</span><span>100%</span>")
    expect(html).not.toContain(" pts")
  })
})
