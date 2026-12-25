import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { seriesColor } from "./colors.ts"
import { DonutChart, type DonutDatum, donutGeometry } from "./donut-chart.tsx"

const data: DonutDatum[] = [
  { label: "subscriptions", value: 3, color: "#111111" },
  { label: "one-off", value: 1, color: "#222222" },
]

/** `count` slices of value 1 with no colour of their own, so each takes the palette's. */
function slices(count: number): DonutDatum[] {
  return Array.from({ length: count }, (_, index) => ({ label: `s${index}`, value: 1 }))
}

describe("donutGeometry", () => {
  it("turns values into cumulative shares", () => {
    const geometry = donutGeometry(data)

    expect(geometry.total).toBe(4)
    expect(geometry.segments[0].share).toBe(0.75)
    expect(geometry.segments[0].startPercent).toBe(0)
    expect(geometry.segments[0].endPercent).toBe(75)
    expect(geometry.segments[1].startPercent).toBe(75)
    expect(geometry.segments[1].endPercent).toBe(100)
    expect(geometry.gradient).toBe(
      "conic-gradient(#111111 0% 75%, #222222 75% 100%)",
    )
  })

  it("formats each share as a one-decimal percentage", () => {
    const geometry = donutGeometry([
      { label: "a", value: 1, color: "#a" },
      { label: "b", value: 1, color: "#b" },
      { label: "c", value: 1, color: "#c" },
    ])

    expect(geometry.segments[1].percent).toBe("33.3%")
    expect(geometry.segments[1].endPercent).toBe(66.67)
  })

  it("rounds a share that ends in 5 up, as it reads, not as its binary value rounds", () => {
    // 1.45 is stored as 1.4499999…, which `toFixed(1)` rounds down to "1.4".
    const geometry = donutGeometry([
      { label: "a", value: 1.45, color: "#a" },
      { label: "b", value: 98.55, color: "#b" },
    ])

    expect(geometry.segments[0].percent).toBe("1.5%")
  })

  it("falls back to the palette when a datum has no colour", () => {
    const geometry = donutGeometry([{ label: "a", value: 1 }], { colors: ["#abcabc"] })

    expect(geometry.segments[0].color).toBe("#abcabc")
  })

  it("renders an empty ring when nothing is positive", () => {
    const geometry = donutGeometry(
      [{ label: "a", value: 0 }, { label: "b", value: -5 }],
      { emptyColor: "#eeeeee" },
    )

    expect(geometry.total).toBe(0)
    expect(geometry.gradient).toBe("conic-gradient(#eeeeee 0% 100%)")
    expect(geometry.segments.every((segment) => segment.share === 0)).toBe(true)
    expect(geometry.segments.every((segment) => segment.percent === "0.0%")).toBe(true)
  })

  it("treats non-finite values as zero without poisoning the total", () => {
    const geometry = donutGeometry([
      { label: "a", value: NaN, color: "#a" },
      { label: "b", value: Infinity, color: "#b" },
      { label: "c", value: 2, color: "#c" },
    ])

    expect(geometry.total).toBe(2)
    expect(geometry.segments[2].share).toBe(1)
    expect(geometry.gradient).toBe("conic-gradient(#a 0% 0%, #b 0% 0%, #c 0% 100%)")
  })

  it("returns an empty geometry for an empty dataset", () => {
    const geometry = donutGeometry([])

    expect(geometry.segments).toEqual([])
    expect(geometry.total).toBe(0)
  })

  it("gives no two neighbouring slices of nine, the last next to the first, the same colour", () => {
    const geometry = donutGeometry(slices(9))
    const colors = geometry.segments.map((segment) => segment.color)

    for (const [index, color] of colors.entries()) {
      expect(color).not.toBe(colors[(index + 1) % colors.length])
    }
    expect(geometry.gradient).toContain(`${colors[8]} `)
  })

  it("gives the ninth slice the palette's middle step, which colour-blind readers tell apart from olive", () => {
    expect(donutGeometry(slices(9)).segments[8].color).toBe(seriesColor(4))
  })

  it("keeps the last slice's palette colour when the first slice brings its own", () => {
    const data = [{ label: "s0", value: 1, color: "#first" }, ...slices(9).slice(1)]

    expect(donutGeometry(data).segments[8].color).toBe(seriesColor(8))
  })

  it("keeps the eight palette colours of eight slices in palette order", () => {
    const colors = donutGeometry(slices(8)).segments.map((segment) => segment.color)

    expect(colors).toEqual(slices(8).map((_, index) => seriesColor(index)))
  })

  it("keeps an explicit colour on the last slice even when it matches the first", () => {
    const data = [...slices(8), { label: "s8", value: 1, color: seriesColor(0) }]

    expect(donutGeometry(data).segments[8].color).toBe(seriesColor(0))
  })

  it("moves the last slice off the first slice's colour when nothing is plottable", () => {
    const data = slices(9).map((datum) => ({ ...datum, value: 0 }))
    const colors = donutGeometry(data).segments.map((segment) => segment.color)

    expect(colors[8]).not.toBe(colors[0])
    expect(colors[8]).not.toBe(colors[7])
  })

  it("moves the last of four slices off the first colour of a three-colour palette", () => {
    const colors = donutGeometry(slices(4), { colors: ["#a", "#b", "#c"] }).segments.map((
      segment,
    ) => segment.color)

    expect(colors).toEqual(["#a", "#b", "#c", "#b"])
  })
})

describe("DonutChart", () => {
  it("paints the ring with the geometry gradient", () => {
    const html = render(<DonutChart data={data} centerValue="4" centerLabel="orders" />)

    expect(html).toContain("conic-gradient(#111111 0% 75%, #222222 75% 100%)")
    expect(html).toContain(">4</strong>")
    expect(html).toContain(">orders</span>")
  })

  it("lists the legend with one entry per slice", () => {
    const html = render(<DonutChart data={data} />)

    expect(html.split("<li").length - 1).toBe(2)
    expect(html).toContain(">subscriptions</span>")
    expect(html).toContain(">75.0%</strong>")
    expect(html).toContain(">25.0%</strong>")
  })

  it("links a legend entry when the datum carries an href", () => {
    const html = render(
      <DonutChart data={[{ label: "products", value: 1, href: "/products" }]} />,
    )

    expect(html).toContain('href="/products"')
  })

  it("links a legend entry whose href is relative, a fragment, http(s) or mailto", () => {
    const hrefs = [
      "/path",
      "?source=referral",
      "#x",
      "https://example.com/a",
      "mailto:a@example.com",
    ]
    for (const href of hrefs) {
      const html = render(<DonutChart data={[{ label: "slice", value: 1, href }]} />)

      expect(html).toContain(`href="${href}"`)
    }
  })

  it("renders a legend entry as plain text when its href has an unsafe scheme or does not parse", () => {
    const hrefs = [
      "javascript:alert(1)",
      "data:text/html,<b>x</b>",
      " JaVaScRiPt:alert(1)",
      "\tjava\nscript:alert(1)",
      "vbscript:x",
      "http://[::1",
    ]
    for (const href of hrefs) {
      const html = render(<DonutChart data={[{ label: "slice", value: 1, href }]} />)

      expect(html).not.toContain("<a ")
      expect(html).toContain(">slice</span>")
    }
  })

  it("drops the legend on request", () => {
    const html = render(<DonutChart data={data} showLegend={false} />)

    expect(html).not.toContain("<li")
    expect(html).toContain("conic-gradient")
  })

  it("renders an empty state without a ring", () => {
    const html = render(<DonutChart data={[]} emptyLabel="No slices" />)

    expect(html).toContain("No slices")
    expect(html).not.toContain("conic-gradient")
  })

  it("keeps a ring for an all-zero dataset", () => {
    const html = render(<DonutChart data={[{ label: "none", value: 0 }]} />)

    expect(html).toContain("conic-gradient")
    expect(html).toContain(">0.0%</strong>")
    expect(html).not.toContain("NaN")
  })

  it("names the ring for assistive tech", () => {
    const titled = render(<DonutChart data={data} title="Orders" />)
    const anonymous = render(<DonutChart data={data} />)

    expect(titled).toContain('aria-label="Orders"')
    expect(anonymous).toContain('aria-label="Donut chart of 2 slices"')
  })

  it("includes the centre text in the ring's accessible name without changing it when empty", () => {
    expect(render(<DonutChart data={data} title="Spend" centerValue="£42" centerLabel="total" />))
      .toContain('aria-label="Spend: £42 total"')
    expect(render(<DonutChart data={data} title="Errors" centerValue={0} />))
      .toContain('aria-label="Errors: 0"')
    expect(render(<DonutChart data={data} title="Spend" centerLabel="total" />))
      .toContain('aria-label="Spend: total"')
    expect(
      render(<DonutChart data={data} ariaLabel="Budget" centerValue=" 42 " centerLabel="   " />),
    )
      .toContain('aria-label="Budget: 42"')
    expect(render(<DonutChart data={data} title="Orders" centerValue="" centerLabel="   " />))
      .toContain('aria-label="Orders"')
  })

  it("takes the slice colours from the colors prop", () => {
    const html = render(
      <DonutChart
        data={[{ label: "a", value: 1 }, { label: "b", value: 1 }]}
        colors={["#010101", "#020202"]}
      />,
    )

    expect(html).toContain("#010101")
    expect(html).toContain("#020202")
  })

  it("uses the track and surface colours for the empty ring and the centre", () => {
    const html = render(
      <DonutChart data={[{ label: "a", value: 0 }]} trackColor="#999999" surfaceColor="#888888" />,
    )

    expect(html).toContain("#999999 0% 100%")
    expect(html).toContain("background:#888888")
  })

  it("borders its tooltip with axisColor, and with the theme's control border by default", () => {
    const tooltipStyle = (html: string) =>
      html.match(/style="([^"]*)" role="status" data-chart-tooltip/)?.[1] ?? ""

    expect(tooltipStyle(render(<DonutChart data={data} axisColor="#777777" />)))
      .toContain("border-color:#777777")
    expect(tooltipStyle(render(<DonutChart data={data} />)))
      .toContain("border-color:var(--color-border-control")
  })

  it("serves an empty, hidden tooltip and no focus stop, which the browser adds", () => {
    const html = render(<DonutChart data={data} title="Orders" />)

    expect(html).toMatch(
      /class="[^"]*\binvisible\b[^"]*"[^>]*role="status" data-chart-tooltip><\/div>/,
    )
    expect(html).not.toContain("tabindex")
    expect(html).toContain(`role="img" aria-label="Orders"`)
  })

  it("titles the chart with a heading at the level asked for, with data and without", () => {
    expect(render(<DonutChart data={data} title="Orders" />)).toContain(">Orders</h3>")
    expect(render(<DonutChart data={data} title="Orders" headingLevel={4} />))
      .toMatch(/<h4 class="[^"]*">Orders<\/h4>/)
    expect(render(<DonutChart data={[]} title="Orders" headingLevel={2} />))
      .toMatch(/<h2 class="[^"]*">Orders<\/h2>/)
  })

  it("appends a caller's class instead of merging it, with data and without", () => {
    expect(render(<DonutChart data={data} class="gap-2" />))
      .toMatch(/^<div class="relative flex flex-wrap items-center gap-6 [^"]* gap-2"/)
    expect(render(<DonutChart data={[]} class="gap-4" />))
      .toMatch(/^<div class="flex flex-col gap-2 gap-4"/)
  })
})
