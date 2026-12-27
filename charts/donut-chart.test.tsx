import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render as mount } from "preact"
import { render } from "preact-render-to-string"
import { act } from "preact/test-utils"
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
  it("renders without inline styles under style-src 'self' across states and custom colours", () => {
    const empty = render(<DonutChart data={[]} textColor="plum" title="Empty" />)
    const zero = render(
      <DonutChart
        data={[{ label: "none", value: 0 }]}
        trackColor="silver"
        surfaceColor="ivory"
        textColor="plum"
        axisColor="navy"
        centerValue="0"
        centerLabel="orders"
      />,
    )
    const single = render(
      <DonutChart
        data={[{ label: "only", value: 5, color: "teal" }]}
        centerValue="5"
        centerLabel="total"
      />,
    )
    const full = render(
      <DonutChart
        data={[
          { label: "a", value: 0, color: "silver" },
          { label: "b", value: 3, color: "teal", href: "/b" },
          { label: "c", value: 1, color: "var(--custom-slice)" },
        ]}
        centerValue="4"
        centerLabel="orders"
        trackColor="gray"
        surfaceColor="ivory"
        textColor="plum"
        axisColor="navy"
      />,
    )

    expect(empty).not.toMatch(/ style=|<style/)
    expect(zero).not.toMatch(/ style=|<style/)
    expect(single).not.toMatch(/ style=|<style/)
    expect(full).not.toMatch(/ style=|<style/)
  })

  it("paints the ring with SVG circle slices and the centre value and label", () => {
    const html = render(<DonutChart data={data} centerValue="4" centerLabel="orders" />)

    expect(html).toContain('transform="rotate(-90 50 50)"')
    expect(html).toContain(
      'pathLength="100" stroke-dasharray="75 100" stroke-dashoffset="0" color="#111111" data-chart-slice',
    )
    expect(html).toContain(
      'pathLength="100" stroke-dasharray="25 100" stroke-dashoffset="-75" color="#222222" data-chart-slice',
    )
    expect(html).toContain("data-chart-hole")
    expect(html).toContain(">4</strong>")
    expect(html).toContain(">orders</span>")
    expect(html).not.toMatch(/ style=|<style/)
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
    expect(html).toContain("data-chart-slice")
  })

  it("renders an empty state without a ring", () => {
    const html = render(<DonutChart data={[]} emptyLabel="No slices" />)

    expect(html).toContain("No slices")
    expect(html).not.toContain("<svg")
    expect(html).not.toContain("data-chart-slice")
    expect(html).not.toContain("data-chart-track")
  })

  it("keeps a ring for an all-zero dataset", () => {
    const html = render(<DonutChart data={[{ label: "none", value: 0 }]} />)

    expect(html).toContain("data-chart-track")
    expect(html).not.toContain("data-chart-slice")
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

    expect(html).toMatch(/color="#999999" data-chart-track/)
    expect(html).toMatch(/data-chart-hole color="#888888"/)
  })

  it("borders its tooltip with axisColor, and with the theme's control border by default", () => {
    const tooltipBorder = (html: string) =>
      html.match(
        /data-chart-tooltip><svg[^>]*><\/svg><svg aria-hidden="true" color="([^"]*)" class="[^"]*border border-current"/,
      )?.[1] ?? ""

    expect(tooltipBorder(render(<DonutChart data={data} axisColor="#777777" />))).toBe("#777777")
    expect(tooltipBorder(render(<DonutChart data={data} />)))
      .toContain("var(--color-border-control")
  })

  it("serves an empty, hidden tooltip and no focus stop, which the browser adds", () => {
    const html = render(<DonutChart data={data} title="Orders" />)

    expect(html).toMatch(
      /class="[^"]*\binvisible\b[^"]*"[^>]*role="status" data-chart-tooltip>(?:<svg[^>]*><\/svg>){2}<\/div>/,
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

  it("writes CSSOM textColor on mount and update, and renders active tooltip dots under CSP", () => {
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
      onfocus = null
      onkeydown = null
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
        return { left: 0, top: 0, right: 300, bottom: 200, width: 160, height: 160 }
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
      // Empty state CSSOM textColor.
      act(() => {
        mount(<DonutChart data={[]} textColor="plum" />, host)
      })
      const emptyText = body.findAll((node) => node.tagName === "p")[0]
      expect(emptyText.style.color).toBe("plum")

      // Data state mount, focus, ArrowRight, Escape, and prop update.
      act(() => {
        mount(
          <DonutChart
            data={data}
            centerValue="4"
            centerLabel="orders"
            textColor="plum"
            surfaceColor="ivory"
            axisColor="navy"
          />,
          host,
        )
      })
      const ring = body.findAll((node) => node.getAttribute("data-chart-ring") !== null)[0]
      const centerLabel = ring.findAll((node) => node.tagName === "span")[0]
      const centerBox = ring.findAll((node) => node.getAttribute("data-bg") !== null)[0]
      const tooltip = body.findAll((node) => node.getAttribute("data-chart-tooltip") !== null)[0]
      const hole = ring.findAll((node) => node.getAttribute("data-chart-hole") !== null)[0]
      expect(centerLabel.style.color).toBe("plum")
      expect(centerBox.getAttribute("data-bg")).toBe("ivory")
      expect(centerBox.style.backgroundColor).toBe("ivory")
      expect(hole.getAttribute("color")).toBe("ivory")
      expect(tooltip.childNodes[0].getAttribute("color")).toBe("ivory")
      expect(tooltip.childNodes[1].getAttribute("color")).toBe("navy")

      const tooltipClass = () => tooltip.getAttribute("class") ?? tooltip.className
      expect(tooltipClass()).toContain("invisible")
      expect(tooltipClass()).toContain("start-0")
      expect(tooltipClass()).not.toContain("left-0")

      act(() => {
        const focusHandlers = ring.listeners.get("focusin") ?? ring.listeners.get("focus") ?? []
        const type = ring.listeners.has("focusin") ? "focusin" : "focus"
        for (const handler of focusHandlers) handler.call(ring, { type })
      })
      expect(tooltipClass()).not.toContain("invisible")
      expect(tooltip.style.insetInlineStart).toBeDefined()
      expect(tooltip.style.left).toBeUndefined()
      expect(tooltip.style.top).toBeDefined()
      const activeDot = () => tooltip.findAll((node) => node.tagName === "svg")[2]
      expect(activeDot().getAttribute("color")).toBe("#111111")

      act(() => {
        const keyHandlers = ring.listeners.get("keydown") ?? []
        expect(keyHandlers.length).toBeGreaterThan(0)
        for (const handler of keyHandlers) {
          handler.call(ring, { type: "keydown", key: "ArrowRight", preventDefault() {} })
        }
      })
      const tooltipHeading = () =>
        tooltip.findAll((node) => node.tagName === "strong")[0].firstChild?.data
      expect(tooltipHeading()).toBe("one-off")
      expect(activeDot().getAttribute("color")).toBe("#222222")

      // Re-render with updated theme-variable colours while active.
      act(() => {
        mount(
          <DonutChart
            data={[{ label: "a", value: 1, color: "teal" }, { label: "b", value: 1, color: "red" }]}
            centerValue="2"
            centerLabel="orders"
            textColor="var(--ink)"
            surfaceColor="var(--surface)"
            axisColor="var(--axis)"
          />,
          host,
        )
      })
      expect(centerLabel.style.color).toBe("var(--ink)")
      expect(centerBox.style.backgroundColor).toBe("var(--surface)")
      expect(hole.getAttribute("color")).toBe("var(--surface)")
      expect(tooltip.childNodes[0].getAttribute("color")).toBe("var(--surface)")
      expect(tooltip.childNodes[1].getAttribute("color")).toBe("var(--axis)")
      expect(activeDot().getAttribute("color")).toBe("red")

      act(() => {
        for (const handler of ring.listeners.get("keydown") ?? []) {
          handler.call(ring, { type: "keydown", key: "Escape", preventDefault() {} })
        }
      })
      expect(tooltipClass()).toContain("invisible")
    } finally {
      ;(globalThis as { document?: unknown }).document = savedDocument
    }
  })
})
