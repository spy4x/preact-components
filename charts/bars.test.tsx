import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { options } from "preact"
import { render } from "preact-render-to-string"
import { type BarDatum, barPercent, Bars, barTotal, type StackedBarDatum } from "./bars.tsx"

const data: BarDatum[] = [
  { label: "alpha", value: 4 },
  { label: "beta", value: 2 },
]

function count(html: string, needle: string): number {
  return html.split(needle).length - 1
}

describe("barPercent", () => {
  it("scales against the maximum", () => {
    expect(barPercent(4, 4)).toBe(100)
    expect(barPercent(2, 4)).toBe(50)
    expect(barPercent(1, 3)).toBe(33.33)
  })

  it("clamps negative and oversized values into the track", () => {
    expect(barPercent(-5, 10)).toBe(0)
    expect(barPercent(20, 10)).toBe(100)
  })

  it("returns zero when there is nothing to scale against", () => {
    expect(barPercent(5, 0)).toBe(0)
    expect(barPercent(5, -1)).toBe(0)
    expect(barPercent(5, NaN)).toBe(0)
    expect(barPercent(NaN, 5)).toBe(0)
    expect(barPercent(Infinity, 5)).toBe(0)
  })
})

describe("Bars", () => {
  it("keeps custom colours without inline styles under style-src 'self'", () => {
    const empty = render(<Bars data={[]} textColor="tomato" />)
    expect(empty).toContain('data-text="tomato"')
    const html = render(
      <Bars data={data} textColor="tomato" trackColor="ivory" colors={["teal"]} />,
    )
    expect(empty + html).not.toMatch(/ style=|<style/)
    expect(html).toContain('data-text="tomato"')
    expect(html).toContain('color="ivory"')
    expect(html).toContain('color="teal"')
  })

  it("renders one row per datum, scaled against the largest value", () => {
    const html = render(<Bars data={data} />)

    expect(count(html, "<tr")).toBe(2)
    expect(html).toContain('width="100%"')
    expect(html).toContain('width="50%"')
    expect(html).toContain("alpha")
    expect(html).toContain("beta")
  })

  it("keeps the table transparent, so a dark page's table surface does not box the chart", () => {
    const html = render(<Bars data={data} />)

    expect(html).toMatch(/<table[^>]*class="[^"]*\bbg-transparent\b/)
  })

  it("puts a caller's background on the wrapper, behind the still transparent table", () => {
    const html = render(<Bars data={data} class="bg-surface" />)

    expect(html).toMatch(/^<div class="[^"]*\bbg-surface\b/)
    expect(html).toMatch(/<table[^>]*class="[^"]*\bbg-transparent\b/)
  })

  it("adds a caller's class after its own instead of merging it", () => {
    const html = render(<Bars data={data} class="gap-4" />)

    expect(html).toMatch(/^<div class="flex flex-col gap-2 [^"]*\bgap-4"/)
  })

  it("honours a fixed maximum for cross-list comparison", () => {
    const html = render(<Bars data={data} max={8} />)

    expect(html).toContain('width="50%"')
    expect(html).toContain('width="25%"')
  })

  it("formats the numeric column through valueFormat", () => {
    const html = render(<Bars data={data} valueFormat={(value) => `${value} h`} />)

    expect(html).toContain(">4 h</span>")
    expect(html).toContain(">2 h</span>")
  })

  it("still formats through the deprecated format prop", () => {
    const html = render(<Bars data={data} format={(value) => `${value} h`} />)

    expect(html).toContain(">4 h</span>")
    expect(html).toContain(">2 h</span>")
  })

  it("prefers valueFormat when format is passed too", () => {
    const html = render(
      <Bars data={data} valueFormat={(value) => `${value} h`} format={(value) => `${value} m`} />,
    )

    expect(html).toContain(">4 h</span>")
    expect(html).not.toContain(" m</span>")
  })

  it("links a label when the datum carries an href", () => {
    const html = render(
      <Bars data={[{ label: "product", value: 1, href: "/products/1" }, ...data]} />,
    )

    expect(html).toContain('href="/products/1"')
    expect(html).toContain(">product</a>")
  })

  it("leaves the label as text when its href has an unsafe scheme", () => {
    const html = render(
      <Bars data={[{ label: "product", value: 1, href: "javascript:alert(1)" }, ...data]} />,
    )

    expect(html).not.toContain("<a ")
    expect(html).not.toContain("javascript:")
    expect(html).toContain("product")
  })

  it("marks a low-sample row for a stylesheet to dim", () => {
    const html = render(<Bars data={[{ label: "thin", value: 1, lowSample: true }, ...data]} />)

    expect(html).toContain('data-low-sample="true"')
    expect(count(html, "data-low-sample")).toBe(1)
  })

  it("colours bars by rank and honours a per-datum colour", () => {
    const html = render(
      <Bars
        data={[
          ...data,
          { label: "gamma", value: 1, color: "#abcdef" },
          { label: "delta", value: 1 },
        ]}
        colors={["#111111", "#222222"]}
      />,
    )

    // Ranks 0 and 4 wrap onto the first palette entry, rank 3 onto the second, and the datum that
    // names its own colour keeps it.
    expect(count(html, "#111111")).toBe(1)
    expect(count(html, "#222222")).toBe(2)
    expect(count(html, "#abcdef")).toBe(1)
  })

  it("updates the label width, text colour and reference position after mount", () => {
    const label = { style: { width: "" } }
    const line = { style: { color: "", insetInlineStart: "" } }
    const previous = options.vnode
    options.vnode = (node) => {
      if (typeof node.ref === "function") {
        if (node.type === "th") node.ref(label)
        if ("data-bars-reference" in node.props) node.ref(line)
      }
      previous?.(node)
    }
    try {
      render(
        <Bars
          data={data}
          labelWidth="var(--label)"
          textColor="var(--ink)"
          reference={{ value: 1, label: "Target" }}
        />,
      )
      expect(label.style.width).toBe("var(--label)")
      expect(line.style).toEqual({ color: "var(--ink)", insetInlineStart: "25%" })
      render(<Bars data={data} reference={{ value: 2, label: "Target" }} />)
      expect(label.style.width).toBe("8rem")
      expect(line.style.color).toContain("--color-muted-foreground")
      expect(line.style.insetInlineStart).toBe("50%")
    } finally {
      options.vnode = previous
    }
  })

  it("uses the label width prop", () => {
    const html = render(<Bars data={data} labelWidth="12rem" />)

    expect(html).toContain('data-width="12rem"')
  })

  it("renders an empty state without a table", () => {
    const html = render(<Bars data={[]} emptyLabel="Nothing yet" />)

    expect(html).toContain("Nothing yet")
    expect(html).not.toContain("<table")
  })

  it("ignores non-finite values when finding the maximum", () => {
    const html = render(<Bars data={[{ label: "x", value: NaN }, { label: "y", value: 10 }]} />)

    expect(html).toContain('width="0%"')
    expect(html).toContain('width="100%"')
    expect(html).not.toContain('width="NaN')
  })

  it("names the table for assistive tech", () => {
    const titled = render(<Bars data={data} title="Top products" />)
    const overridden = render(<Bars data={data} ariaLabel="Orders by product" />)

    expect(titled).toContain('<h3 class="text-sm font-medium">Top products</h3>')
    expect(titled).toContain('aria-label="Top products"')
    expect(overridden).toContain('aria-label="Orders by product"')
  })

  it("uses row headers so each bar is labelled", () => {
    const html = render(<Bars data={data} />)

    expect(count(html, '<th scope="row"')).toBe(2)
  })

  it("starts a row label at the start edge, so a wrapped one lines up with a short one", () => {
    const html = render(<Bars data={data} />)

    expect(html.match(/<th scope="row" class="[^"]*\btext-start\b/g)?.length).toBe(2)
    expect(html).not.toMatch(/<th scope="row" class="[^"]*\bpr-3\b/)
  })

  it("defaults the track and text colours to theme custom properties", () => {
    const html = render(<Bars data={data} />)

    expect(html).toContain("var(--color-canvas, oklch(0.985 0.002 247.839))")
    expect(html).toContain("var(--color-muted-foreground, oklch(0.551 0.027 264.364))")
  })

  it("puts the palette's custom properties on its wrapper so bar colours follow the theme", () => {
    const html = render(<Bars data={data} />)

    expect(html).toMatch(/^<div class="[^"]*\[--chart-4:#4a3aa7\][^"]*dark:\[--chart-4:#9085e9\]/)
  })

  it("titles the chart with the same heading with data and without, at the level asked for", () => {
    const heading = '<h3 class="text-sm font-medium">Top products</h3>'
    expect(render(<Bars data={data} title="Top products" />)).toContain(heading)
    expect(render(<Bars data={[]} title="Top products" />)).toContain(heading)
    expect(render(<Bars data={data} title="Top products" />)).not.toContain("<caption")

    const level = render(<Bars data={data} title="Top products" headingLevel={2} />)
    expect(level).toContain('<h2 class="text-sm font-medium">Top products</h2>')
  })
})

const stacked: StackedBarDatum[] = [
  { label: "March", segments: [{ series: "Rent", value: 6 }, { series: "Food", value: 2 }] },
  { label: "April", segments: [{ series: "Food", value: 3 }, { series: "Fun", value: 1 }] },
]

describe("barTotal", () => {
  it("sums a stacked row's segments, skipping negative and non-finite ones", () => {
    expect(barTotal(stacked[0])).toBe(8)
    expect(
      barTotal({ label: "x", segments: [{ series: "a", value: -2 }, { series: "b", value: NaN }] }),
    )
      .toBe(0)
    expect(barTotal({ label: "x", value: 5 })).toBe(5)
  })
})

describe("Bars, stacked", () => {
  it("scales each stacked row by its total against the largest total with SVG geometry", () => {
    const html = render(<Bars data={stacked} />)
    expect(html).toContain(
      '<svg width="100%" height="100%" data-fill="100%" class="h-full min-w-0 [&amp;:dir(rtl)]:-scale-x-100">',
    )
    expect(html).toContain(
      '<svg width="50%" height="100%" data-fill="50%" class="h-full min-w-0 [&amp;:dir(rtl)]:-scale-x-100">',
    )
    expect(html).toMatch(/<rect data-series="Rent" x="0%" width="75%" height="100%"/)
    expect(html).toMatch(/<rect data-series="Food" x="75%" width="25%" height="100%"/)
    // April's total is 4: its segments split its own half-length bar, 3 to 1.
    const april = html.slice(html.indexOf("April"))
    expect(april).toMatch(/<rect data-series="Food" x="0%" width="75%" height="100%"/)
    expect(april).toMatch(/<rect data-series="Fun" x="75%" width="25%" height="100%"/)
  })

  it("renders stacked bars without typed attr() or inline styles", () => {
    const html = render(<Bars data={stacked} colors={["red", "green", "blue"]} />)
    expect(html).not.toMatch(/style=|<style|data-fill_type/)
  })

  it("handles zero total, negative/NaN segments, single segment, and total above max", () => {
    const dirty = render(
      <Bars
        data={[
          { label: "Empty", segments: [{ series: "A", value: 0 }] },
          {
            label: "Dirty",
            segments: [
              { series: "A", value: -2 },
              { series: "B", value: NaN },
              { series: "C", value: 4 },
            ],
          },
          { label: "Single", segments: [{ series: "A", value: 4 }] },
        ]}
      />,
    )
    const empty = dirty.slice(dirty.indexOf("Empty")).split("</tr>")[0]
    expect(empty).toContain('<svg width="0%" height="100%" data-fill="0%"')
    expect(empty).toMatch(/<rect data-series="A" x="0%" width="0%" height="100%"/)
    const bad = dirty.slice(dirty.indexOf("Dirty")).split("</tr>")[0]
    expect(bad).toMatch(/<rect data-series="A" x="0%" width="0%" height="100%"/)
    expect(bad).toMatch(/<rect data-series="B" x="0%" width="0%" height="100%"/)
    expect(bad).toMatch(/<rect data-series="C" x="0%" width="100%" height="100%"/)
    const single = dirty.slice(dirty.indexOf("Single")).split("</tr>")[0]
    expect(single).toMatch(/<rect data-series="A" x="0%" width="100%" height="100%"/)

    const over = render(
      <Bars
        data={[{ label: "Over", segments: [{ series: "A", value: 6 }, { series: "B", value: 2 }] }]}
        max={4}
      />,
    )
    expect(over).toContain('<svg width="100%" height="100%" data-fill="100%"')
    expect(over).toMatch(/<rect data-series="A" x="0%" width="75%" height="100%"/)
    expect(over).toMatch(/<rect data-series="B" x="75%" width="25%" height="100%"/)
  })

  it("keeps one colour per series across rows, in order of first appearance", () => {
    const html = render(<Bars data={stacked} colors={["red", "green", "blue"]} />)
    expect(
      count(
        html,
        '<rect data-series="Food" x="75%" width="25%" height="100%" color="green" class="fill-current"></rect>',
      ),
    ).toBe(1)
    expect(
      count(
        html,
        '<rect data-series="Food" x="0%" width="75%" height="100%" color="green" class="fill-current"></rect>',
      ),
    ).toBe(1)
    expect(html).toContain(
      '<rect data-series="Fun" x="75%" width="25%" height="100%" color="blue" class="fill-current"></rect>',
    )
  })

  it("names every series in words in a legend, beside its colour", () => {
    const html = render(<Bars data={stacked} colors={["red", "green", "blue"]} />)
    const legend = html.slice(html.indexOf("data-bars-legend"))
    expect(legend).toMatch(/color="red"[^>]*><\/svg>Rent<\/li>/)
    expect(legend).toMatch(/color="green"[^>]*><\/svg>Food<\/li>/)
    expect(legend).toMatch(/color="blue"[^>]*><\/svg>Fun<\/li>/)
  })

  it("prints the total and reads each segment out after it", () => {
    const html = render(<Bars data={stacked} format={(value) => `${value} k`} />)
    expect(html).toContain('8 k<span class="sr-only"> (Rent: 6 k, Food: 2 k)</span>')
  })

  it("draws stacked and single rows in one list", () => {
    const html = render(<Bars data={[...stacked, { label: "May", value: 4 }]} />)
    expect(count(html, "<tr")).toBe(3)
    expect(html).toContain('width="50%" color="var(--color-chart-3')
  })
})

describe("Bars, reference", () => {
  it("draws a dashed line at the reference value on every row and names it in the legend", () => {
    const html = render(<Bars data={data} reference={{ value: 2, label: "Target" }} />)
    expect(count(html, "data-bars-reference")).toBe(2)
    expect(html).toMatch(
      /data-bars-reference="true" class="[^"]*border-s-2 border-dashed[^"]*" data-text="[^"]*" data-at="50%/,
    )
    expect(html).toMatch(
      /<li class="flex items-center gap-2"><span[^>]*border-s-2 border-dashed[^>]*><\/span>Target: 2<\/li>/,
    )
  })

  it("aligns each row's total to the row's end edge, so it mirrors right to left", () => {
    const html = render(<Bars data={data} />)
    expect(count(html, `class="min-w-[4.5rem] text-end tabular-nums `)).toBe(2)
  })

  it("stretches the scale so a reference above every bar stays inside the track", () => {
    const html = render(<Bars data={data} reference={{ value: 8, label: "Target" }} />)
    expect(html).toContain('width="50%"')
    expect(html).toContain('width="25%"')
    expect(html).toMatch(/data-bars-reference="true" class="[^"]*" data-text="[^"]*" data-at="100%/)
  })

  it("draws no legend for a plain list", () => {
    expect(render(<Bars data={data} />)).not.toMatch(/data-bars-legend|data-bars-reference/)
  })
})
