import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { options } from "preact"
import { render } from "preact-render-to-string"
import { dotPercent, DotPlot, type DotPlotRow } from "./dot-plot.tsx"

const ROOT_VARS =
  "[--fg:var(--color-foreground,oklch(0.13_0.028_261.692))] [--sf:var(--color-surface,oklch(1_0_0))]"
const BAND_45 = "bg-[color-mix(in_oklab,var(--fg)_45%,var(--sf))]"
const BAND_60 = "bg-[color-mix(in_oklab,var(--fg)_60%,var(--sf))]"
const DOT_REGULAR_BG = "bg-(--fg)"
const DOT_REGULAR_BORDER = "border-(--sf)"
const DOT_MUTED_BG = "bg-(--sf)"
const DOT_MUTED_BORDER = "border-(--fg)"
const DOT_MUTED_RING = "shadow-[0_0_0_2px_var(--sf)]"
const AT_CLASS = "[inset-inline-start:attr(data-at_type(&lt;percentage>))]"
const FILL_CLASS = "w-[attr(data-fill_type(&lt;percentage>))]"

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
    // Each row's track, plus the scale's ends under the list.
    expect(count(html, /<span aria-hidden="true" class="relative h-5">/g)).toBe(3)
  })

  it("places each dot at its value along the domain", () => {
    const html = render(<DotPlot rows={rows} domain={[0, 100]} />)
    const rowOf = (label: string) => html.slice(html.indexOf(`>${label}<`)).split("</li>")[0]
    expect(rowOf("Alpha")).toContain(AT_CLASS)
    expect(rowOf("Alpha")).toMatch(/data-dot="true" class="[^"]*" data-at="25%"/)
    expect(rowOf("Gamma")).toMatch(/data-dot="true" class="[^"]*" data-at="75%"/)
  })

  it("centres each dot on its value in both directions: the half-width shift flips right to left", () => {
    const html = render(<DotPlot rows={rows} domain={[0, 100]} />)
    expect(
      count(
        html,
        /data-dot="true" class="[^"]*-translate-x-1\/2 \[&amp;:dir\(rtl\)\]:translate-x-1\/2 /g,
      ),
    )
      .toBe(2)
  })

  it("draws no dot for a row with no value and prints the missing label instead", () => {
    const html = render(<DotPlot rows={rows} domain={[0, 100]} missingLabel="Not measured" />)
    expect(count(html, /data-dot="true"/g)).toBe(2)
    expect(html).toContain(">Not measured<")
  })

  it("draws a muted row's dot hollow and prints its note", () => {
    const html = render(<DotPlot rows={rows} domain={[0, 100]} />)
    const alpha = html.slice(html.indexOf(">Alpha<")).split("</li>")[0]
    const muted = html.slice(html.indexOf('data-muted="true"'))
    expect(alpha).toContain(DOT_REGULAR_BG)
    expect(alpha).toContain(DOT_REGULAR_BORDER)
    expect(muted).toContain(">Small sample<")
    expect(muted).toContain(DOT_MUTED_BG)
    expect(muted).toContain(DOT_MUTED_BORDER)
    expect(muted).toContain(DOT_MUTED_RING)
  })

  it("prints a muted row's value muted, so it never reads as a result", () => {
    const html = render(<DotPlot rows={rows} domain={[0, 100]} />)
    expect(html).toMatch(/class="text-end tabular-nums text-muted">75</)
    expect(html).toMatch(/class="text-end tabular-nums text-foreground">25</)
  })

  it("draws the summary row bolder, after a hairline, with a larger dot", () => {
    const html = render(
      <DotPlot rows={rows} domain={[0, 100]} summary={{ id: "all", label: "All", value: 50 }} />,
    )
    expect(count(html, /<li /g)).toBe(4)
    const summary = html.slice(html.indexOf('data-dot-row="summary"') - 200)
    expect(summary).toMatch(/border-t border-subtle/)
    expect(summary).toMatch(/font-semibold[^"]*">All</)
    expect(summary).toMatch(/data-dot="true" class="[^"]*size-4/)
  })

  it("shades each band behind every row and names it in the legend", () => {
    const html = render(
      <DotPlot
        rows={rows}
        domain={[0, 100]}
        bands={[{ from: 20, to: 40, label: "Typical range", strength: 2 }]}
      />,
    )
    expect(count(html, new RegExp(BAND_60.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"))).toBe(4)
    expect(html).toContain(FILL_CLASS)
    expect(html).toContain(AT_CLASS)
    expect(count(html, /data-at="20%" data-fill="20%"/g)).toBe(3)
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
    expect(count(html, /data-at="20%" data-fill="20%"/g)).toBe(3)
    expect(count(html, new RegExp(BAND_45.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"))).toBe(4)
  })

  it("mixes the lighter band at 45% of the text colour into the surface", () => {
    const light = render(
      <DotPlot
        rows={rows}
        domain={[0, 100]}
        bands={[{ from: 0, to: 10, label: "L", strength: 1 }]}
      />,
    )
    expect(light).toContain(BAND_45)
  })

  it("draws the zero rule only when asked and when zero lies inside the domain", () => {
    const rule = /class="absolute inset-y-0 w-px/g
    const withZero = render(<DotPlot rows={rows} domain={[-50, 50]} zero />)
    expect(count(withZero, rule)).toBe(3)
    expect(count(withZero, /inset-y-0 w-px.*?" data-at="50%"/g)).toBe(3)
    expect(count(render(<DotPlot rows={rows} domain={[-50, 50]} />), rule)).toBe(0)
    expect(count(render(<DotPlot rows={rows} domain={[0, 100]} zero />), rule)).toBe(0)
  })

  it("renders without inline styles under style-src 'self' across states", () => {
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
    expect(html).not.toContain("style=")
    expect(html).toContain(ROOT_VARS)
    expect(html).toContain(AT_CLASS)
    expect(html).toContain(FILL_CLASS)
    expect(html).toContain(BAND_45)
    expect(html).toContain(BAND_60)
    expect(html).toContain(DOT_REGULAR_BG)
    expect(html).toContain(DOT_REGULAR_BORDER)
    expect(html).toContain(DOT_MUTED_BG)
    expect(html).toContain(DOT_MUTED_BORDER)
    expect(html).toContain(DOT_MUTED_RING)
    expect(html).toContain('data-at="33.33%"')
    expect(html).toContain('data-fill="20%"')
  })

  it("updates dot, band and zero rule positions via CSSOM refs after mount and ignores null", () => {
    const dot = { style: { insetInlineStart: "" } }
    const zero = { style: { insetInlineStart: "" } }
    const band = { style: { insetInlineStart: "", width: "" } }
    const refs: Array<(element: HTMLElement | null) => void> = []
    const previous = options.vnode
    options.vnode = (node) => {
      if (typeof node.ref === "function") {
        const ref = node.ref as (element: HTMLElement | null) => void
        refs.push(ref)
        const props = node.props as Record<string, unknown>
        if ("data-dot" in props) ref(dot as unknown as HTMLElement)
        else if (props["data-fill"] !== undefined) ref(band as unknown as HTMLElement)
        else if ("data-at" in props) ref(zero as unknown as HTMLElement)
      }
      previous?.(node)
    }
    try {
      render(
        <DotPlot
          rows={[{ id: "a", label: "Alpha", value: 25 }]}
          domain={[-50, 50]}
          zero
          bands={[{ from: 0, to: 20, label: "Range", strength: 1 }]}
        />,
      )
      expect(dot.style.insetInlineStart).toBe("75%")
      expect(zero.style.insetInlineStart).toBe("50%")
      expect(band.style).toEqual({ insetInlineStart: "50%", width: "20%" })
      expect(refs.length).toBe(3)
      for (const ref of refs) ref(null)

      render(
        <DotPlot
          rows={[{ id: "a", label: "Alpha", value: 0 }]}
          domain={[-50, 150]}
          zero
          bands={[{ from: -50, to: 50, label: "Range", strength: 2 }]}
        />,
      )
      expect(dot.style.insetInlineStart).toBe("25%")
      expect(zero.style.insetInlineStart).toBe("25%")
      expect(band.style).toEqual({ insetInlineStart: "0%", width: "50%" })
    } finally {
      options.vnode = previous
    }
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
