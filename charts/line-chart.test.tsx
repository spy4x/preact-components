import { assert } from "@std/assert"
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render as mount } from "preact"
import { render } from "preact-render-to-string"
import { act } from "preact/test-utils"
import { LineChart, type LineSeries } from "./line-chart.tsx"

const twoPoints: LineSeries[] = [
  { name: "Runs", points: [{ x: "Jan", y: 0 }, { x: "Feb", y: 10 }] },
]

/** `count` two-point series with no colour or dash of their own. */
function numbered(count: number): LineSeries[] {
  return Array.from({ length: count }, (_, index) => ({ ...twoPoints[0], name: `S${index}` }))
}

/** Whether each series path, in order, is dashed; the bridges over missing values are left out. */
function dashedFlags(html: string): boolean[] {
  return [...html.matchAll(/<path d="[^"]+"(?![^>]*data-chart-bridge)[^>]*>/g)].map(([tag]) =>
    tag.includes('stroke-dasharray="6 4"')
  )
}

/** The class list of every legend swatch, in order. */
function legendSwatches(html: string): string[] {
  return [
    ...html.matchAll(
      /<svg aria-hidden="true" color="[^"]*" class="(inline-block [^"]*border-t-2[^"]*)"><\/svg>/g,
    ),
  ].map(([, classes]) => classes)
}

function count(html: string, needle: string): number {
  return html.split(needle).length - 1
}

/** The `d` of every series path, in order, leaving out the dashed bridges over missing values. */
function linePaths(html: string): string[] {
  return [...html.matchAll(/<path d="([^"]+)"(?![^>]*data-chart-bridge)[^>]*>/g)].map(([, d]) => d)
}

/** Fails when a path has a Y coordinate above or below the 0…1000 plot. */
function expectInsidePlot(paths: string[]): void {
  for (const path of paths) {
    for (const [, y] of path.matchAll(/[ML][-\d.]+,([-\d.]+)/g)) {
      expect(Number(y)).toBeGreaterThanOrEqual(0)
      expect(Number(y)).toBeLessThanOrEqual(1000)
    }
  }
}

/** The `left` of every X label, with its text. */
function xLabels(html: string): string[] {
  const row = html.slice(html.lastIndexOf(`class="absolute inset-y-0 inset-x-3"`))
  return [...row.matchAll(/data-left="([^"]+)">([^<]+)</g)].map(([, left, text]) =>
    `${left} ${text}`
  )
}

/** The text and `top` percentage of every Y label, top to bottom as rendered. */
function yLabels(html: string): { text: string; top: number }[] {
  return [...html.matchAll(/-translate-y-1\/2[^"]*" data-top="([-\d.]+)%">([^<]+)</g)]
    .map(([, top, text]) => ({ text, top: Number(top) }))
}

/** The `top` percentage of every grid line. */
function gridTops(html: string): number[] {
  return [...html.matchAll(/border-dashed border-current top-\[[^"]*" data-top="([-\d.]+)%"/g)]
    .map(([, top]) => Number(top))
}

describe("LineChart", () => {
  it("renders without inline styles under style-src 'self' across states and custom colours", () => {
    const empty = render(<LineChart series={[]} textColor="plum" />)
    const loading = render(
      <LineChart series={[]} isLoading surfaceColor="ivory" textColor="plum" />,
    )
    const full = render(
      <LineChart
        series={[
          {
            name: "Actual",
            color: "teal",
            points: [
              { x: "Jan", y: 2 },
              { x: "Feb", y: null },
              { x: "Mar", y: 8, hollow: true },
            ],
          },
          {
            name: "Forecast",
            dashed: true,
            points: [{ x: "Jan", y: 1 }, { x: "Feb", y: 5 }, { x: "Mar", y: 9 }],
          },
        ]}
        axisColor="navy"
        gridColor="silver"
        textColor="plum"
        surfaceColor="ivory"
        referenceValue={6}
        referenceLabel="Goal"
        referenceColor="tomato"
        showLegend
      />,
    )
    expect(empty).not.toMatch(/ style=|<style/)
    expect(loading).not.toMatch(/ style=|<style/)
    expect(full).not.toMatch(/ style=|<style/)
  })

  it("draws each series as a path across the plot, scaled to the Y domain", () => {
    const html = render(<LineChart series={twoPoints} yDomain={[0, 10]} title="Runs" />)

    expect(linePaths(html)).toEqual(["M0.0,1000.0 L1000.0,0.0"])
    expect(html).toContain(`preserveAspectRatio="none"`)
  })

  it("keeps a fixed Y domain exactly when every value fits in it", () => {
    const html = render(<LineChart series={twoPoints} yDomain={[0, 25]} yTicks={2} />)

    // Rounded outward to its ticks the domain would end at 30 and draw 10 at 666.7, not 600.
    expect(linePaths(html)).toEqual(["M0.0,1000.0 L1000.0,600.0"])
    expect(yLabels(html).map(({ text }) => text).sort()).toEqual(["0", "10", "20"])
  })

  it("draws no Y label or grid line above a fixed Y domain that ends between ticks", () => {
    const html = render(<LineChart series={twoPoints} yDomain={[0, 72]} />)
    const labels = yLabels(html)

    expect(labels.map(({ text }) => text).sort()).toEqual(["0", "20", "40", "60"])
    for (const top of [...labels.map(({ top }) => top), ...gridTops(html)]) {
      expect(top).toBeGreaterThanOrEqual(0)
      expect(top).toBeLessThanOrEqual(100)
    }
    expect(gridTops(html)).toHaveLength(4)
  })

  it("draws no Y label below a fixed Y domain that starts between ticks", () => {
    const series: LineSeries[] = [{
      name: "Runs",
      points: [{ x: "Jan", y: -7 }, { x: "Feb", y: 13 }],
    }]
    const html = render(<LineChart series={series} yDomain={[-7, 13]} />)

    expect(yLabels(html).map(({ text }) => text).sort()).toEqual(["-4", "0", "12", "4", "8"])
  })

  it("labels the two ends of a fixed Y domain that holds fewer than two ticks", () => {
    const series: LineSeries[] = [{
      name: "Runs",
      points: [{ x: "Jan", y: 1.2 }, { x: "Feb", y: 1.8 }],
    }]
    const html = render(<LineChart series={series} yDomain={[1.1, 1.9]} yTicks={1} />)

    expect(yLabels(html)).toEqual([{ text: "1.1", top: 100 }, { text: "1.9", top: 0 }])
  })

  it("grows a fixed Y domain to hold a value above it", () => {
    const series: LineSeries[] = [{
      name: "Runs",
      points: [{ x: "Jan", y: 0 }, { x: "Feb", y: 50 }],
    }]
    const html = render(<LineChart series={series} yDomain={[0, 10]} />)

    expect(linePaths(html)).toEqual(["M0.0,1000.0 L1000.0,0.0"])
    expectInsidePlot(linePaths(html))
    expect(html).toContain(">50<")
  })

  it("grows a fixed Y domain to hold a value below it", () => {
    const series: LineSeries[] = [{
      name: "Runs",
      points: [{ x: "Jan", y: -30 }, { x: "Feb", y: 5 }],
    }]
    const html = render(<LineChart series={series} yDomain={[0, 10]} />)

    expect(linePaths(html)).toEqual(["M0.0,1000.0 L1000.0,125.0"])
    expectInsidePlot(linePaths(html))
    expect(html).toContain(">-30<")
  })

  it("grows a fixed Y domain to hold a reference value outside it", () => {
    const html = render(
      <LineChart series={twoPoints} yDomain={[0, 10]} referenceValue={90} referenceLabel="Goal" />,
    )

    const top = Number(html.match(/data-top="([-\d.]+)%" data-chart-reference/)?.[1])
    expect(top).toBeGreaterThanOrEqual(0)
    expect(top).toBeLessThanOrEqual(100)
    expect(top).toBe(10)
    expectInsidePlot(linePaths(html))
  })

  it("draws one dot per point whose native tooltip names the series, the X and the value", () => {
    const html = render(<LineChart series={twoPoints} title="Runs" />)

    expect(count(html, `title="Runs `)).toBe(2)
    expect(html).toContain(`title="Runs Jan: 0"`)
    expect(html).toContain(`title="Runs Feb: 10"`)
  })

  it("prints a Y label and a grid line per tick", () => {
    const html = render(<LineChart series={twoPoints} yDomain={[0, 10]} yTicks={2} />)

    expect(count(html, "border-t border-dashed")).toBe(3)
    for (const label of [">0<", ">5<", ">10<"]) expect(html).toContain(label)
  })

  it("labels every n-th category and always the last one", () => {
    const series: LineSeries[] = [{
      name: "Load",
      points: ["a", "b", "c", "d", "e"].map((x, index) => ({ x, y: index })),
    }]
    const html = render(<LineChart series={series} xStride={3} />)

    expect(xLabels(html)).toEqual(["0% a", "75% d", "100% e"])
  })

  it("renders on the server only the category labels that fit a phone's axis", () => {
    const series: LineSeries[] = [{
      name: "Daily",
      points: Array.from({ length: 30 }, (_, index) => ({ x: `Oct ${index + 1}`, y: index })),
    }]
    const labels = xLabels(render(<LineChart series={series} />))

    expect(labels).toEqual([
      "0% Oct 1",
      "48.28% Oct 15",
      "100% Oct 30",
    ])
  })

  it("keeps served no-JS labels apart on narrow axes under 280 px (#1802)", () => {
    const cases: { name: string; html: string }[] = [
      {
        name: "30 daily categories",
        html: render(
          <LineChart
            series={[{
              name: "Daily",
              points: Array.from({ length: 30 }, (_, index) => ({
                x: `Oct ${index + 1}`,
                y: index,
              })),
            }]}
          />,
        ),
      },
      {
        name: "24 hourly categories",
        html: render(
          <LineChart
            series={[{
              name: "Hourly",
              points: Array.from({ length: 24 }, (_, hour) => ({
                x: `${String(hour).padStart(2, "0")}:00`,
                y: hour,
              })),
            }]}
          />,
        ),
      },
      {
        name: "24-hour time axis",
        html: render(
          <LineChart
            xAxis="time"
            series={[{
              name: "Today",
              points: Array.from({ length: 25 }, (_, hour) => ({
                x: Date.UTC(2026, 2, 1, hour),
                y: hour,
              })),
            }]}
          />,
        ),
      },
    ]

    const span = (position: number, label: string, width: number): [number, number] => {
      const size = label.length * 7
      const at = position * width
      if (position < 0.05) return [at, at + size]
      if (position > 0.95) return [at - size, at]
      return [at - size / 2, at + size / 2]
    }

    for (const { name, html } of cases) {
      const parsed = xLabels(html).map((entry) => {
        const match = entry.match(/^([\d.]+)% (.+)$/)
        if (!match) throw new Error(`unexpected X label "${entry}"`)
        return { position: Number(match[1]) / 100, label: match[2] }
      })
      for (const width of [200, 220, 240, 260]) {
        for (let index = 1; index < parsed.length; index++) {
          const prev = parsed[index - 1]
          const curr = parsed[index]
          const gap = span(curr.position, curr.label, width)[0] -
            span(prev.position, prev.label, width)[1]
          assert(
            gap >= 8,
            `${name} at ${width} px: "${prev.label}" and "${curr.label}" are ${
              gap.toFixed(1)
            } px apart`,
          )
        }
      }
    }
  })

  it("leaves the dots out when a series asks for a line only", () => {
    const html = render(<LineChart series={[{ ...twoPoints[0], showPoints: false }]} />)

    expect(count(html, `title="Runs `)).toBe(0)
    expect(linePaths(html).length).toBe(1)
  })

  it("renders the empty label instead of a plot when nothing can be drawn", () => {
    const html = render(
      <LineChart series={[{ name: "Gone", points: [{ x: "a", y: null }] }]} emptyLabel="Nothing" />,
    )

    expect(html).toContain("Nothing")
    expect(html).not.toContain("<svg")
  })

  it("breaks the line at a missing value and bridges the gap with a dashed segment and a note", () => {
    const series: LineSeries[] = [{
      name: "Sensor",
      points: [{ x: "a", y: 1 }, { x: "b", y: 2 }, { x: "c", y: null }, { x: "d", y: 4 }],
    }]
    const html = render(<LineChart series={series} yDomain={[0, 4]} />)

    expect(linePaths(html)).toEqual([
      "M0.0,750.0 L333.3,500.0",
      "M1000.0,0.0 L1000.0,0.0",
    ])
    expect(html).toMatch(/<path d="M333.3,500.0 L1000.0,0.0"[^>]*stroke-dasharray="2 3"/)
    expect(html).toContain("Dashed grey lines mark gaps in the data.")
  })

  it("treats a zero as missing when asked to ignore zeroes", () => {
    const series: LineSeries[] = [{
      name: "Meter",
      points: [{ x: "a", y: 2 }, { x: "b", y: 0 }, { x: "c", y: 2 }],
    }]
    const drawn = render(<LineChart series={series} yDomain={[0, 4]} />)
    const ignored = render(<LineChart series={series} yDomain={[0, 4]} ignoreZeroes />)

    expect(linePaths(drawn)).toEqual(["M0.0,500.0 L500.0,1000.0 L1000.0,500.0"])
    expect(linePaths(ignored)).toEqual(["M0.0,500.0 L0.0,500.0", "M1000.0,500.0 L1000.0,500.0"])
    expect(ignored).toContain("data-chart-bridge")
  })

  it("places points by time on a time axis and labels round instants in UTC", () => {
    const series: LineSeries[] = [{
      name: "Revenue",
      points: [
        { x: "2026-03-01T00:00:00Z", y: 1 },
        { x: Date.UTC(2026, 2, 1, 1), y: 2 },
        { x: new Date("2026-03-01T04:00:00Z"), y: 3 },
      ],
    }]
    const html = render(<LineChart series={series} xAxis="time" yDomain={[0, 4]} />)

    expect(linePaths(html)).toEqual(["M0.0,750.0 L250.0,500.0 L1000.0,250.0"])
    expect(xLabels(html)).toEqual(["0% 1 Mar", "50% 02:00", "100% 04:00"])
    expect(html).toContain(`title="Revenue 1 Mar 2026, 01:00: 2"`)
  })

  it("prints time labels in the zone it is given", () => {
    const series: LineSeries[] = [{
      name: "Revenue",
      points: [{ x: "2026-03-01T00:00:00Z", y: 1 }, { x: "2026-03-01T04:00:00Z", y: 3 }],
    }]
    const html = render(<LineChart series={series} xAxis="time" timeZone="Asia/Tokyo" />)

    expect(xLabels(html)[0]).toBe("0% 09:00")
  })

  it("renders a time axis in UTC when its time zone is not a real one, instead of throwing", () => {
    const series: LineSeries[] = [{
      name: "Revenue",
      points: [{ x: "2026-03-01T00:00:00Z", y: 1 }, { x: "2026-03-01T04:00:00Z", y: 3 }],
    }]
    const html = render(<LineChart series={series} xAxis="time" timeZone="Not/A_Zone" />)
    const utc = render(<LineChart series={series} xAxis="time" />)

    expect(xLabels(html)).toEqual(xLabels(utc))
    expect(xLabels(html)[0]).toBe("0% 1 Mar")
  })

  it("keeps the hour in a point's heading when points are hourly, though the axis steps in days", () => {
    const start = Date.UTC(2026, 2, 1)
    const series: LineSeries[] = [{
      name: "Load",
      points: Array.from({ length: 240 }, (_, hour) => ({ x: start + hour * 3_600_000, y: hour })),
    }]
    const html = render(<LineChart series={series} xAxis="time" />)

    expect(html).toContain(`title="Load 1 Mar 2026, 03:00: 3"`)
    expect(html).toContain(`title="Load 1 Mar 2026, 21:00: 21"`)
    expect(xLabels(html)[0]).toMatch(/Mar$/)
  })

  it("leaves the clock out of a point's heading when every point is a midnight", () => {
    const series: LineSeries[] = [{
      name: "Sales",
      points: [1, 2, 3].map((day) => ({ x: Date.UTC(2026, 2, day), y: day })),
    }]
    const html = render(<LineChart series={series} xAxis="time" />)

    expect(html).toContain(`title="Sales 2 Mar 2026: 2"`)
  })

  it("dashes a series marked dashed, in the plot and in the legend", () => {
    const series: LineSeries[] = [twoPoints[0], {
      ...twoPoints[0],
      name: "Last year",
      dashed: true,
    }]
    const html = render(<LineChart series={series} />)

    expect(html).toMatch(/<path d="[^"]+"[^>]*stroke-dasharray="6 4"/)
    expect(count(html, 'stroke-dasharray="6 4"')).toBe(1)
    expect(html).toContain("inline-block w-6 h-0 border-t-2 border-current border-dashed")
  })

  it("draws a dashed series' legend swatch 24 px wide so its dash shows, a solid one 12 px", () => {
    const series: LineSeries[] = [twoPoints[0], {
      ...twoPoints[0],
      name: "Last year",
      dashed: true,
    }]
    const swatches = legendSwatches(render(<LineChart series={series} />))

    expect(swatches).toEqual([
      "inline-block w-3 h-0 border-t-2 border-current",
      "inline-block w-6 h-0 border-t-2 border-current border-dashed",
    ])
  })

  it("dashes the ninth series by default, since its colour repeats the first one's", () => {
    const html = render(<LineChart series={numbered(9)} />)

    expect(dashedFlags(html)).toEqual([...Array(8).fill(false), true])
    expect(legendSwatches(html).at(-1)).toBe(
      "inline-block w-6 h-0 border-t-2 border-current border-dashed",
    )
    expect(legendSwatches(html).filter((swatch) => swatch.includes("border-dashed")).length)
      .toBe(1)
  })

  it("draws the ninth series solid when it is marked dashed: false", () => {
    const series = numbered(9)
    series[8] = { ...series[8], dashed: false }

    expect(dashedFlags(render(<LineChart series={series} />))).not.toContain(true)
  })

  it("dashes the series past the end of a custom palette", () => {
    const html = render(<LineChart series={numbered(3)} colors={["#a", "#b"]} />)

    expect(dashedFlags(html)).toEqual([false, false, true])
  })

  it("counts an empty palette as the default one when it decides the dash", () => {
    const html = render(<LineChart series={numbered(9)} colors={[]} />)

    expect(dashedFlags(html)).toEqual([...Array(8).fill(false), true])
  })

  it("draws the gap note's dashed swatch as wide as a dashed series' swatch", () => {
    const series: LineSeries[] = [{
      name: "Last year",
      dashed: true,
      points: [{ x: "a", y: 2 }, { x: "b", y: null }, { x: "c", y: 2 }],
    }, twoPoints[0]]
    const dashed = [
      ...render(<LineChart series={series} />).matchAll(
        /<svg aria-hidden="true" color="[^"]*" class="inline-block ([^"]*) h-0 border-t-2 border-current border-dashed"><\/svg>/g,
      ),
    ].map(([, width]) => width)

    // The series' swatch first, then the gap note's.
    expect(dashed).toEqual(["w-6", "w-6"])
  })

  it("draws a point marked hollow as a 10 px unfilled ring in the series colour, a filled one 8 px, with the same tooltip", () => {
    const series: LineSeries[] = [{
      name: "Runs",
      color: "teal",
      points: [{ x: "Jan", y: 0 }, { x: "Feb", y: 10, hollow: true }],
    }]
    const html = render(<LineChart series={series} />)
    const dots = [
      ...html.matchAll(
        /<span class="([^"]*)" data-top="[^"]*" data-left="[^"]*" title="([^"]*)"([^>]*)><svg aria-hidden="true" color="([^"]*)" class="([^"]*)"><\/svg><\/span>/g,
      ),
    ].map(([, classes, title, rest, color, inner]) => ({ classes, title, rest, color, inner }))

    expect(dots.map((dot) => dot.title)).toEqual(["Runs Jan: 0", "Runs Feb: 10"])
    expect(dots[0].color).toBe("teal")
    expect(dots[0].inner).toContain("bg-current")
    expect(dots[0].inner).not.toContain("border-2")
    expect(dots[0].classes.split(" ")).toContain("size-2")
    expect(dots[0].rest).not.toContain("data-chart-hollow")
    expect(dots[1].color).toBe("teal")
    expect(dots[1].inner).toContain("border-2 border-current")
    expect(dots[1].inner).not.toContain("bg-current")
    // The ring's 2 px border eats into its inside: 10 px keeps it as visible as a filled dot.
    expect(dots[1].classes.split(" ")).toContain("size-2.5")
    expect(dots[1].classes.split(" ")).not.toContain("size-2")
    expect(dots[1].rest).toContain("data-chart-hollow")
  })

  it("draws the reference line inside the Y domain even above every value", () => {
    const html = render(
      <LineChart series={twoPoints} referenceValue={30} referenceLabel="Target" />,
    )

    const top = html.match(/data-top="([\d.]+)%" data-chart-reference/)?.[1]
    // 30 sits in the top half of a domain padded around it, not above the plot at a negative top.
    expect(Number(top)).toBeGreaterThan(0)
    expect(Number(top)).toBeLessThan(50)
    expect(html).toContain(">Target<")
  })

  it("covers the plot with the loading label and marks the chart busy while loading", () => {
    const html = render(<LineChart series={[]} isLoading loadingLabel="Fetching" />)

    expect(html).toContain(`aria-busy="true"`)
    expect(html).toContain(">Fetching<")
    expect(html).not.toContain("No data")
  })

  it("colours series from the palette by index unless a series brings its own", () => {
    const series: LineSeries[] = [
      twoPoints[0],
      { ...twoPoints[0], name: "B" },
      { ...twoPoints[0], name: "C", color: "red" },
    ]
    const html = render(<LineChart series={series} colors={["tomato", "teal"]} />)

    expect(html).toMatch(/<path[^>]*color="tomato"/)
    expect(html).toMatch(/<path[^>]*color="teal"/)
    expect(html).toMatch(/<path[^>]*color="red"/)
  })

  it("shows a legend for several series, not for one, unless told otherwise", () => {
    const two = [twoPoints[0], { ...twoPoints[0], name: "Walks" }]

    expect(render(<LineChart series={two} />)).toContain(">Walks</span>")
    expect(render(<LineChart series={twoPoints} />)).not.toContain(">Runs</span>")
    expect(render(<LineChart series={twoPoints} showLegend />)).toContain(">Runs</span>")
  })

  it("names the plot as an image and takes focus only once it runs in a browser", () => {
    const html = render(<LineChart series={twoPoints} title="Weekly runs" />)

    expect(html).toContain(`role="img" aria-label="Weekly runs"`)
    expect(html).not.toContain("tabindex")
    expect(render(<LineChart series={twoPoints} ariaLabel="Runs, km" />)).toContain(
      `aria-label="Runs, km"`,
    )
  })

  it("serves an empty, hidden tooltip for the browser to fill", () => {
    const html = render(<LineChart series={twoPoints} />)

    expect(html).toMatch(
      /class="[^"]*\binvisible\b[^"]*"[^>]*role="status" data-chart-tooltip>(?:<svg[^>]*><\/svg>){2}<\/div>/,
    )
  })

  it("takes its axis, grid, surface, reference and text colours from props", () => {
    const html = render(
      <LineChart
        series={twoPoints}
        axisColor="navy"
        gridColor="silver"
        textColor="plum"
        surfaceColor="ivory"
        referenceValue={5}
        referenceLabel="Goal"
      />,
    )

    expect(html).toContain('color="navy"')
    expect(html).toContain('color="silver"')
    expect(html).toContain('color="ivory"')
    expect(html).toContain('data-text="plum"')
    expect(html).toMatch(
      /data-chart-reference><svg aria-hidden="true" color="plum" class="block w-full h-0 border-t-2 border-current border-dashed"><\/svg>/,
    )
    const customRef = render(
      <LineChart
        series={twoPoints}
        textColor="plum"
        referenceValue={5}
        referenceColor="tomato"
      />,
    )
    expect(customRef).toMatch(
      /data-chart-reference><svg aria-hidden="true" color="tomato"/,
    )
  })

  it("prints Y values through valueFormat, and by default with no trailing zeros", () => {
    expect(render(<LineChart series={twoPoints} valueFormat={(value) => `${value} km`} />))
      .toContain(`title="Runs Feb: 10 km"`)
    const html = render(<LineChart series={[{ name: "R", points: [{ x: "a", y: 1 / 3 }] }]} />)
    expect(html).toContain(`title="R a: 0.33"`)
  })

  it("still prints Y values through the deprecated yFormat prop", () => {
    expect(render(<LineChart series={twoPoints} yFormat={(value) => `${value} km`} />))
      .toContain(`title="Runs Feb: 10 km"`)
  })

  it("prefers valueFormat when yFormat is passed too", () => {
    const html = render(
      <LineChart
        series={twoPoints}
        valueFormat={(value) => `${value} km`}
        yFormat={(value) => `${value} miles`}
      />,
    )
    expect(html).toContain(`title="Runs Feb: 10 km"`)
    expect(html).not.toContain("miles")
  })

  it("draws a single point in the middle without NaN", () => {
    const html = render(<LineChart series={[{ name: "One", points: [{ x: "a", y: 5 }] }]} />)

    expect(html).not.toContain("NaN")
    expect(linePaths(html)[0]).toMatch(/^M500.0,[\d.]+ L500.0,[\d.]+$/)
  })

  it("puts the palette's custom properties on its root so the colours follow the theme", () => {
    const html = render(<LineChart series={twoPoints} />)

    expect(html).toContain("[--chart-1:#2a78d6]")
    expect(html).toContain("dark:[--chart-1:#3987e5]")
    expect(html).toContain(
      "var(--color-chart-1, var(--color-primary-muted, var(--chart-1, #2a78d6)))",
    )
  })

  it("titles the chart with a heading at the level asked for, with data and without", () => {
    expect(render(<LineChart series={twoPoints} title="Runs" />)).toContain(">Runs</h3>")
    expect(render(<LineChart series={twoPoints} title="Runs" headingLevel={2} />))
      .toMatch(/<h2 class="[^"]*">Runs<\/h2>/)
    expect(render(<LineChart series={[]} title="Runs" headingLevel={5} />))
      .toMatch(/<h5 class="[^"]*">Runs<\/h5>/)
  })

  it("appends a caller's class instead of merging it, with data and without", () => {
    expect(render(<LineChart series={twoPoints} class="gap-4" />))
      .toMatch(/^<div class="relative flex flex-col gap-2 [^"]* gap-4"/)
    expect(render(<LineChart series={[]} class="gap-4" />))
      .toMatch(/^<div class="flex flex-col gap-2 gap-4"/)
  })

  it("prints every point in a hidden table, one column per series, with a dash for a gap", () => {
    const html = render(
      <LineChart
        ariaLabel="Notes each day"
        xLabel="Day"
        series={[
          { name: "This period", points: [{ x: "Mon", y: 3 }, { x: "Tue", y: null }] },
          { name: "Previous", dashed: true, points: [{ x: "Mon", y: 1 }, { x: "Tue", y: 2 }] },
        ]}
      />,
    )
    expect(html).toContain(
      '<div class="sr-only" data-chart-table><table><caption>Notes each day</caption>',
    )
    expect(html).toContain(
      '<th scope="col">Day</th><th scope="col">This period</th><th scope="col">Previous</th>',
    )
    expect(html).toContain('<tr><th scope="row">Mon</th><td>3</td><td>1</td></tr>')
    expect(html).toContain('<tr><th scope="row">Tue</th><td>–</td><td>2</td></tr>')
  })

  it("prints the hidden table's values through yFormat", () => {
    const html = render(
      <LineChart
        yFormat={(value) => `${value} km`}
        series={[{ name: "Run", points: [{ x: "Mon", y: 3 }] }]}
      />,
    )
    expect(html).toContain('<tr><th scope="row">Mon</th><td>3 km</td></tr>')
  })

  it("prints a zero as missing in the hidden table when the chart ignores zeroes", () => {
    const html = render(
      <LineChart
        ignoreZeroes
        series={[{ name: "Reading", points: [{ x: "Mon", y: 0 }, { x: "Tue", y: 4 }] }]}
      />,
    )
    expect(html).toContain('<tr><th scope="row">Mon</th><td>–</td></tr>')
  })

  it("leaves the hidden table out when asked to", () => {
    const html = render(
      <LineChart dataTable={false} series={[{ name: "A", points: [{ x: "a", y: 1 }] }]} />,
    )
    expect(html).not.toContain("<table")
  })

  it("lists the reference line in the hidden table's footer", () => {
    const single = render(
      <LineChart
        valueFormat={(value) => `${value} km`}
        referenceValue={0}
        referenceLabel="Target"
        series={[{ name: "Run", points: [{ x: "Mon", y: 3 }] }]}
      />,
    )
    expect(single).toContain('<tfoot><tr><th scope="row">Target</th><td>0 km</td></tr></tfoot>')

    const multi = render(
      <LineChart
        referenceValue={5}
        series={[
          { name: "This week", points: [{ x: "Mon", y: 3 }] },
          { name: "Last week", points: [{ x: "Mon", y: 4 }] },
        ]}
      />,
    )
    expect(multi).toContain(
      '<tfoot><tr><th scope="row">Reference</th><td colspan="2">5</td></tr></tfoot>',
    )
    const refMarker = multi.match(/data-chart-reference>.*?<\/div>/)?.[0] ?? ""
    expect(refMarker).not.toContain("Reference")

    const blankLabel = render(
      <LineChart
        referenceValue={5}
        referenceLabel="   "
        series={[{ name: "Run", points: [{ x: "Mon", y: 3 }] }]}
      />,
    )
    expect(blankLabel).toContain('<tfoot><tr><th scope="row">Reference</th><td>5</td></tr></tfoot>')

    for (const referenceValue of [undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
      const html = render(<LineChart referenceValue={referenceValue} series={twoPoints} />)
      expect(html).not.toContain("<tfoot")
    }
  })

  it("never prints the same time-axis label twice in a row", () => {
    const havana = render(
      <LineChart
        xAxis="time"
        timeZone="America/Havana"
        series={[{
          name: "Orders",
          points: [
            { x: "2026-03-06T00:00:00Z", y: 1 },
            { x: "2026-03-11T00:00:00Z", y: 5 },
          ],
        }]}
      />,
    )
    const havanaLabels = xLabels(havana).map((entry) => entry.replace(/^[\d.]+% /, ""))
    expect(havanaLabels.length).toBeGreaterThanOrEqual(2)
    for (let index = 1; index < havanaLabels.length; index++) {
      expect(havanaLabels[index]).not.toBe(havanaLabels[index - 1])
    }

    const collapsed = render(
      <LineChart
        xAxis="time"
        xFormat={() => "Same"}
        series={[{
          name: "Orders",
          points: [
            { x: "2026-03-01T00:00:00Z", y: 1 },
            { x: "2026-03-06T00:00:00Z", y: 5 },
          ],
        }]}
      />,
    )
    expect(xLabels(collapsed).map((entry) => entry.replace(/^[\d.]+% /, ""))).toEqual(["Same"])

    for (const end of ["2026-03-03T12:00:00Z", "2026-03-04T12:00:00Z"]) {
      const noon = render(
        <LineChart
          xAxis="time"
          series={[{
            name: "Orders",
            points: [
              { x: "2026-03-01T12:00:00Z", y: 1 },
              { x: end, y: 5 },
            ],
          }]}
        />,
      )
      const labels = xLabels(noon).map((entry) => entry.replace(/^[\d.]+% /, ""))
      expect(labels.length).toBeGreaterThanOrEqual(2)
      for (let index = 1; index < labels.length; index++) {
        expect(labels[index]).not.toBe(labels[index - 1])
      }
    }
  })

  it("writes CSSOM styles on mount, on prop changes, and for active crosshair, dots and tooltip", () => {
    class FakeNode {
      nodeType: number
      tagName: string
      data = ""
      childNodes: FakeNode[] = []
      parentNode: FakeNode | null = null
      attributes = new Map<string, string>()
      style: Record<string, string> = {}
      dataset: Record<string, string> = {}
      className = ""
      offsetWidth = 100
      offsetHeight = 40
      clientWidth = 200
      clientHeight = 200
      onfocus = null
      listeners = new Map<string, ((event: unknown) => void)[]>()
      constructor(tagName: string, nodeType = 1) {
        this.tagName = tagName
        this.nodeType = nodeType
      }
      get firstChild(): FakeNode | null {
        return this.childNodes[0] ?? null
      }
      get nextSibling(): FakeNode | null {
        if (!this.parentNode) return null
        const idx = this.parentNode.childNodes.indexOf(this)
        return this.parentNode.childNodes[idx + 1] ?? null
      }
      appendChild(child: FakeNode) {
        return this.insertBefore(child, null)
      }
      insertBefore(child: FakeNode, before: FakeNode | null) {
        child.parentNode?.removeChild(child)
        child.parentNode = this
        const idx = before ? this.childNodes.indexOf(before) : -1
        if (idx === -1) this.childNodes.push(child)
        else this.childNodes.splice(idx, 0, child)
        return child
      }
      removeChild(child: FakeNode) {
        const idx = this.childNodes.indexOf(child)
        if (idx >= 0) this.childNodes.splice(idx, 1)
        child.parentNode = null
        return child
      }
      setAttribute(name: string, value: string) {
        this.attributes.set(name, String(value))
      }
      setAttributeNS(_ns: string, name: string, value: string) {
        this.setAttribute(name, value)
      }
      removeAttribute(name: string) {
        this.attributes.delete(name)
      }
      removeAttributeNS(_ns: string, name: string) {
        this.removeAttribute(name)
      }
      getAttribute(name: string) {
        return this.attributes.get(name) ?? null
      }
      addEventListener(name: string, handler: (event: unknown) => void) {
        const list = this.listeners.get(name) ?? []
        list.push(handler)
        this.listeners.set(name, list)
      }
      removeEventListener(name: string, handler: (event: unknown) => void) {
        const list = this.listeners.get(name) ?? []
        this.listeners.set(name, list.filter((fn) => fn !== handler))
      }
      getBoundingClientRect() {
        return { left: 0, top: 0, right: 300, bottom: 200, width: 300, height: 200 }
      }
      findAll(predicate: (node: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] {
        if (predicate(this)) out.push(this)
        for (const child of this.childNodes) child.findAll(predicate, out)
        return out
      }
    }

    const body = new FakeNode("body")
    const savedDocument = (globalThis as { document?: unknown }).document
    ;(globalThis as { document?: unknown }).document = {
      body,
      documentElement: { clientWidth: 800, clientHeight: 600 },
      createElement: (tag: string) => new FakeNode(tag),
      createElementNS: (_ns: string, tag: string) => new FakeNode(tag),
      createTextNode: (text: string) => {
        const node = new FakeNode("#text", 3)
        node.data = text
        return node
      },
    }
    try {
      const host = document.body
      act(() => {
        mount(
          <LineChart
            series={twoPoints}
            yDomain={[0, 10]}
            height={200}
            textColor="plum"
            axisColor="navy"
            gridColor="silver"
            surfaceColor="ivory"
            referenceValue={5}
            referenceLabel="Goal"
            colors={["teal"]}
          />,
          host,
        )
      })
      const plot = body.findAll((node) => node.getAttribute("data-chart-plot") !== null)[0]
      const refLine = body.findAll((node) => node.getAttribute("data-chart-reference") !== null)[0]
      const yAxis = plot.parentNode!.childNodes[0]
      const xSpacer = body.findAll((node) => node.getAttribute("aria-hidden") === "true")
        .find((node) => node.tagName === "div" && node.childNodes.length === 2)!.childNodes[0]
      const xRow = xSpacer.nextSibling!
      const refLabel = refLine.findAll((node) => node.tagName === "span")[0]
      const firstGutter = yAxis.style.width

      expect(plot.style.height).toBe("200px")
      expect(yAxis.style.height).toBe("200px")
      expect(yAxis.style.color).toBe("plum")
      expect(xRow.style.color).toBe("plum")
      expect(refLabel.style.color).toBe("plum")
      expect(refLine.style.top).toBe("50%")
      expect(refLine.childNodes[0].getAttribute("color")).toBe("plum")

      // Focus the plot to render crosshair, active dot and visible tooltip.
      act(() => {
        const focusHandlers = plot.listeners.get("focusin") ?? plot.listeners.get("focus") ?? []
        if (focusHandlers.length === 0) {
          throw new Error(`no focus listener; got ${[...plot.listeners.keys()].join(", ")}`)
        }
        const type = plot.listeners.has("focusin") ? "focusin" : "focus"
        for (const handler of focusHandlers) handler.call(plot, { type })
      })
      const crosshair = body.findAll((node) =>
        node.getAttribute("data-chart-crosshair") !== null
      )[0]
      const tooltip = body.findAll((node) => node.getAttribute("data-chart-tooltip") !== null)[0]
      const activeDot = crosshair.nextSibling!
      expect(crosshair.style.left).toBe("0%")
      expect(crosshair.getAttribute("color")).toBe("plum")
      expect(activeDot.style.left).toBe("0%")
      expect(activeDot.style.top).toBe("100%")
      expect(activeDot.childNodes[0].getAttribute("color")).toBe("ivory")
      expect(activeDot.childNodes[1].getAttribute("color")).toBe("teal")
      expect(tooltip.className).not.toContain("invisible")
      expect(tooltip.style.left).toBe("12px")
      expect(tooltip.dataset.side).toBe("right")
      expect(tooltip.childNodes[0].getAttribute("color")).toBe("ivory")
      expect(tooltip.childNodes[1].getAttribute("color")).toBe("navy")

      // Re-render with updated props while active.
      act(() => {
        mount(
          <LineChart
            series={[{ name: "Big", points: [{ x: "Jan", y: 0 }, { x: "Feb", y: 100000 }] }]}
            yDomain={[0, 100000]}
            height={320}
            textColor="var(--ink)"
            axisColor="var(--axis)"
            gridColor="var(--grid)"
            surfaceColor="var(--surface)"
            referenceValue={25000}
            referenceColor="tomato"
            referenceLabel="Goal"
            colors={["purple"]}
          />,
          host,
        )
      })
      expect(plot.style.height).toBe("320px")
      expect(yAxis.style.height).toBe("320px")
      expect(parseFloat(yAxis.style.width)).toBeGreaterThan(parseFloat(firstGutter))
      expect(xSpacer.style.width).toBe(yAxis.style.width)
      expect(yAxis.style.color).toBe("var(--ink)")
      expect(xRow.style.color).toBe("var(--ink)")
      expect(refLabel.style.color).toBe("var(--ink)")
      expect(refLine.style.top).toBe("75%")
      expect(refLine.childNodes[0].getAttribute("color")).toBe("tomato")
      expect(crosshair.getAttribute("color")).toBe("var(--ink)")
      expect(activeDot.childNodes[0].getAttribute("color")).toBe("var(--surface)")
      expect(activeDot.childNodes[1].getAttribute("color")).toBe("purple")
      expect(tooltip.childNodes[0].getAttribute("color")).toBe("var(--surface)")
      expect(tooltip.childNodes[1].getAttribute("color")).toBe("var(--axis)")
      expect(plot.findAll((node) => node.getAttribute("color") === "var(--grid)").length)
        .toBeGreaterThan(0)
    } finally {
      ;(globalThis as { document?: unknown }).document = savedDocument
    }
  })
})
