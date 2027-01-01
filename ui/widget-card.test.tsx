import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { options } from "preact"
import { render } from "preact-render-to-string"
import { DashboardGrid, dashboardRows, WidgetCard, WidgetStat } from "./widget-card.tsx"

const card = (props: Partial<Parameters<typeof WidgetCard>[0]> = {}) =>
  render(
    <WidgetCard
      title="Notes"
      status="ready"
      loadingLabel="Loading the note count"
      errorMessage="We could not load the note count."
      onRetry={() => {}}
      emptyLabel="No notes yet"
      {...props}
    >
      <WidgetStat value={31} lines={["In the group now"]} />
    </WidgetCard>,
  )

describe("WidgetCard", () => {
  it("names its card by its heading and draws the widget when ready", () => {
    const html = card({ caption: "Last 30 days" })
    expect(html).toMatch(
      /<div role="group" tabindex="-1" aria-labelledby="(widget-[^"]+)"[^>]*><div[^>]*><div[^>]*><h2 id="\1"/,
    )
    expect(html).toContain(">31</p>")
    expect(html).toContain(">Last 30 days</p>")
    expect(card({ caption: <em>Today</em> })).toContain("<em>Today</em></p>")
    expect(card({ caption: "" })).toBe(card())
  })

  it("says it is loading to a screen reader and draws no skeleton before its delay", () => {
    const html = card({ status: "loading" })
    expect(html).toContain('aria-busy="true"')
    // The region is inserted empty and gets its text after mount, so a screen reader announces it.
    expect(html).toContain('<span class="sr-only" role="status"></span>')
    expect(html).not.toContain("Loading the note count")
    expect(html).not.toContain("data-widget-skeleton")
    expect(html).not.toContain(">31</p>")
  })

  it("shows its error with a retry button in place of the widget", () => {
    const html = card({ status: "error" })
    expect(html).toContain('<p class="text-sm text-danger">We could not load the note count.</p>')
    expect(html).toContain(">Try again</button>")
    expect(html).not.toContain(">31</p>")
  })

  it("says its error through the polite status region, never as an alert", () => {
    const html = card({ status: "error" })
    expect(html).toContain('<span class="sr-only" role="status"></span>')
    expect(html).toContain('<p class="text-sm text-danger">We could not load the note count.</p>')
    expect(html).not.toContain('role="alert"')
  })

  it("exposes its error once before hydration, in the visible paragraph, as the region is empty", () => {
    // After mount the status region speaks the error and the paragraph is hidden from assistive
    // technology instead (browser check "WidgetCard: in the error state a screen reader finds…").
    const html = card({ status: "error" })
    expect(html.split("We could not load the note count.").length - 1).toBe(1)
    expect(html).not.toContain('aria-hidden="true">We could not')
  })

  it("keeps an empty status region in the ready and empty states, so it exists before it speaks", () => {
    for (const status of ["ready", "empty"] as const) {
      expect(card({ status })).toContain('<span class="sr-only" role="status"></span>')
    }
  })

  it("can hold focus without being a Tab stop, so Try again can hand focus to it", () => {
    expect(card({ status: "error" })).toMatch(/role="group" tabindex="-1"/)
  })

  it("draws the library's card surface and radius", () => {
    expect(card()).toContain('class="pc-card ')
  })

  it("shows one line when it has nothing to show", () => {
    const html = card({ status: "empty" })
    expect(html).toContain(">No notes yet</p>")
    expect(html).not.toContain(">31</p>")
  })

  it("links its title and names its menu after it", () => {
    const html = card({ href: "/notes", menu: <li>Hide</li> })
    expect(html).toMatch(/<h2[^>]*><a href="\/notes"/)
    expect(html).toContain('aria-label="Actions for Notes"')
  })

  it("keeps a chart's height in every state", () => {
    expect(card({ size: "full", status: "error" })).toContain("min-h-60")
    expect(card({ status: "error" })).toContain("min-h-16")
  })

  it("renders every status and size without inline styles", () => {
    for (const status of ["ready", "loading", "error", "empty"] as const) {
      for (const size of ["stat", "full"] as const) {
        expect(card({ status, size })).not.toContain("style=")
      }
    }
  })
})

describe("WidgetStat", () => {
  it("reads a shortened number's full value and hides the printed one from a screen reader", () => {
    const html = render(<WidgetStat value="1.2M" valueLabel="1,234,567" />)
    expect(html).toMatch(
      /<p class="[^"]*tabular-nums[^"]*"><span aria-hidden="true">1\.2M<\/span><span class="sr-only">1,234,567<\/span><\/p>/,
    )
    expect(html).not.toContain("aria-label")
  })

  it("prints a number without valueLabel as the paragraph's own text", () => {
    const html = render(<WidgetStat value="1.2M" />)
    expect(html).toMatch(/<p class="[^"]*tabular-nums[^"]*">1\.2M<\/p>/)
    expect(html).not.toContain("aria-hidden")
    expect(html).not.toContain("sr-only")
  })

  const valueClass = (value: string | number) =>
    render(<WidgetStat value={value} />).match(/<p class="([^"]*)"/)?.[1] ?? ""

  it("draws a short value at text-3xl at every width", () => {
    expect(valueClass(9)).toMatch(/(^| )text-3xl$/)
    expect(valueClass("1.2M")).toMatch(/(^| )text-3xl$/)
  })

  it("gives a longer value smaller size steps for narrower boxes", () => {
    expect(valueClass("$12,345")).toContain(
      "text-xl @min-[6.5rem]:text-2xl @min-[8rem]:text-3xl",
    )
    expect(valueClass("₫27,000,000")).toContain(
      "text-lg @min-[7.5rem]:text-xl @min-[9rem]:text-2xl @min-[11.25rem]:text-3xl",
    )
    expect(valueClass("₫1,234,567,890")).toContain(
      "text-base @min-[8.875rem]:text-lg @min-[9.75rem]:text-xl @min-[11.75rem]:text-2xl @min-[14.75rem]:text-3xl",
    )
  })

  it("counts a separator as half a character", () => {
    // A comma counts: "1,234" is 4.5 units, past the short step that "1234" fits.
    expect(valueClass("1234")).toMatch(/(^| )text-3xl$/)
    expect(valueClass("1,234")).toContain("text-xl @min-[6.5rem]:text-2xl")
    // But only half: "₫1,234,567,890" is 14 characters and 12.5 units.
    expect(valueClass("₫1,234,567,890")).toContain("text-base @min-[8.875rem]:text-lg")
  })

  it("gives spaced and signed billions their own size steps before the wrapping fallback", () => {
    const spaced = valueClass("₫ 1.111.111.111")
    expect(spaced).not.toBe(valueClass("₫1.111.111.111"))
    expect(valueClass("-₫8,888,888,888")).toBe(spaced)
    expect(valueClass("-₫ 8,888,888,888")).not.toBe(spaced)
  })

  describe("tracking of the last size step", () => {
    const tightened = "text-sm tracking-[-0.05em] @min-[8.5rem]:text-base"
    const loose = "text-sm @min-[8.5rem]:text-base"

    it("tightens spaced and signed billions", () => {
      expect(valueClass("₫ 1.111.111.111")).toContain(tightened)
      expect(valueClass("-₫8,888,888,888")).toContain(tightened)
    })

    it("does not tighten a value of the same length that holds an Arabic letter", () => {
      expect(valueClass("د 1.111.111.111")).toContain(loose)
    })

    it("does not tighten an Arabic word that sizeBy leaves out", () => {
      expect(render(<WidgetStat value="نحو ₫ 1.111.111.111" sizeBy="₫ 1.111.111.111" />))
        .toContain(loose)
    })

    it("tightens Eastern Arabic digits, which do not join", () => {
      expect(valueClass("₫ ١.١١١.١١١.١١١")).toContain(tightened)
      expect(valueClass("₫ ۱.۱۱۱.۱۱۱.۱۱۱")).toContain(tightened)
    })

    it("tightens an amount that carries the Arabic letter mark", () => {
      expect(valueClass("\u061c-₫8,888,888,888")).toContain(tightened)
    })
  })

  it("does not count invisible direction marks", () => {
    // Money formatters wrap an amount in isolates, which take no room on the screen.
    expect(valueClass("\u2068₫1,234,567\u2069")).toBe(valueClass("₫1,234,567"))
    expect(valueClass("\u200e1234\u200e")).toBe(valueClass("1234"))
  })

  it("sizes a value by sizeBy, so a word before the number does not shrink it", () => {
    const html = render(<WidgetStat value="about ₫27,000,000" sizeBy="₫27,000,000" />)
    expect(html.match(/<p class="([^"]*)"/)?.[1]).toBe(valueClass("₫27,000,000"))
    expect(html).toContain(">about ₫27,000,000</p>")
  })

  it("draws a value too long for every step at text-base, free to wrap", () => {
    const value = valueClass("₫123,456,789,012,345")
    expect(value).toMatch(/(^| )text-base$/)
    expect(value).toContain("wrap-anywhere")
  })

  it("renders without inline styles", () => {
    expect(render(<WidgetStat value="1.2M" valueLabel="1,234,567" lines={["In the group now"]} />))
      .not.toContain("style=")
  })
})

describe("dashboardRows", () => {
  const item = (id: string, size: "stat" | "full") => ({ id, size, content: id })

  it("puts consecutive stats in one row and each full widget in its own", () => {
    const rows = dashboardRows([
      item("a", "stat"),
      item("b", "stat"),
      item("c", "full"),
      item("d", "stat"),
      item("e", "full"),
      item("f", "full"),
    ])
    expect(rows.map((row) => row.items.map((each) => each.id).join(""))).toEqual([
      "ab",
      "c",
      "d",
      "e",
      "f",
    ])
  })

  /** The ids of the stats marked wide, in a grid of `count` stats. */
  const wideStats = (count: number, minStatWidth?: string) =>
    [
      ...render(
        <DashboardGrid
          label="Widgets"
          minStatWidth={minStatWidth}
          items={Array.from({ length: count }, (_, i) => item(`s${i + 1}`, "stat"))}
        />,
      ).matchAll(/data-wide="true"[^>]*>(s\d)</g),
    ].map((match) => match[1])

  it("marks the first stat wide only in a row with an odd count of three or more", () => {
    expect([1, 2, 3, 4, 5].map((count) => wideStats(count))).toEqual([
      [],
      [],
      ["s1"],
      [],
      ["s1"],
    ])
  })

  it("marks no stat wide with a custom minStatWidth", () => {
    expect(wideStats(3, "16rem")).toEqual([])
  })

  it("draws a labelled region with a grid row for the stats and no inline styles", () => {
    const html = render(
      <DashboardGrid label="Widgets" items={[item("a", "stat"), item("b", "stat")]} />,
    )
    expect(html).toContain('role="region" aria-label="Widgets"')
    expect(html.match(/>[^<>]+</g)).toEqual([">a<", ">b<"])
    expect(html).not.toContain("style=")
    expect(html).toContain('data-min-stat-width="10rem"')
  })

  it("passes custom minStatWidth values via data-min-stat-width on stat rows only", () => {
    for (const minStatWidth of ["16rem", "240px"]) {
      const html = render(
        <DashboardGrid
          label="Widgets"
          minStatWidth={minStatWidth}
          items={[
            item("a", "stat"),
            item("b", "stat"),
            item("c", "full"),
            item("d", "stat"),
            item("e", "full"),
          ]}
        />,
      )
      expect(html).not.toContain("style=")
      expect(html.split(`data-min-stat-width="${minStatWidth}"`).length - 1).toBe(2)
      expect(html).toContain('<div class="min-w-0">c</div>')
      expect(html).toContain('<div class="min-w-0">e</div>')
    }
  })

  it("renders empty items and custom class without inline styles", () => {
    const empty = render(<DashboardGrid label="Empty" items={[]} />)
    expect(empty).toContain('role="region" aria-label="Empty"')
    expect(empty).not.toContain("style=")
    expect(empty).not.toContain("data-min-stat-width")

    const withClass = render(
      <DashboardGrid label="Widgets" class="mt-4" items={[item("a", "stat")]} />,
    )
    expect(withClass).toMatch(/class="[^"]*\bmt-4\b[^"]*"/)
    expect(withClass).not.toContain("style=")
    expect(withClass).toContain('data-min-stat-width="10rem"')
  })

  it("writes gridTemplateColumns via its CSSOM ref, updates on re-render and ignores null", () => {
    const element = { style: { gridTemplateColumns: "" } }
    const refs: Array<(node: null) => void> = []
    const previous = options.vnode
    options.vnode = (node) => {
      if (typeof node.ref === "function") {
        refs.push(node.ref)
        node.ref(element)
      }
      previous?.(node)
    }
    try {
      render(<DashboardGrid label="Widgets" items={[item("a", "stat"), item("b", "stat")]} />)
      expect(element.style.gridTemplateColumns).toBe(
        "repeat(auto-fit, minmax(min(10rem, calc(50% - 0.5rem)), 1fr))",
      )
      expect(refs.length).toBe(1)

      for (const ref of refs) ref(null)
      expect(element.style.gridTemplateColumns).toBe(
        "repeat(auto-fit, minmax(min(10rem, calc(50% - 0.5rem)), 1fr))",
      )

      render(
        <DashboardGrid
          label="Widgets"
          minStatWidth="16rem"
          items={[item("a", "stat"), item("b", "stat")]}
        />,
      )
      expect(element.style.gridTemplateColumns).toBe(
        "repeat(auto-fit, minmax(min(16rem, calc(50% - 0.5rem)), 1fr))",
      )
      expect(refs.length).toBe(2)

      render(
        <DashboardGrid
          label="Widgets"
          minStatWidth="240px"
          items={[item("a", "stat"), item("b", "stat")]}
        />,
      )
      expect(element.style.gridTemplateColumns).toBe(
        "repeat(auto-fit, minmax(min(240px, calc(50% - 0.5rem)), 1fr))",
      )
      expect(refs.length).toBe(3)

      render(<DashboardGrid label="Widgets" items={[item("c", "full")]} />)
      expect(refs.length).toBe(3)
    } finally {
      options.vnode = previous
    }
  })

  it("clears gridTemplateColumns before writing so an invalid minStatWidth drops a stale width", () => {
    let gridTemplateColumns = ""
    const accepted =
      /^repeat\(auto-fit, minmax\(min\((?:\d+(?:\.\d+)?(?:rem|px|%)), calc\(50% - 0\.5rem\)\), 1fr\)\)$/
    const element = {
      style: {
        get gridTemplateColumns() {
          return gridTemplateColumns
        },
        set gridTemplateColumns(value: string) {
          if (value === "" || accepted.test(value)) gridTemplateColumns = value
        },
      },
    }
    const refs: Array<(node: null) => void> = []
    const previous = options.vnode
    options.vnode = (node) => {
      if (typeof node.ref === "function") {
        refs.push(node.ref)
        node.ref(element)
      }
      previous?.(node)
    }
    try {
      render(
        <DashboardGrid
          label="Widgets"
          minStatWidth="16rem"
          items={[item("a", "stat"), item("b", "stat")]}
        />,
      )
      expect(element.style.gridTemplateColumns).toBe(
        "repeat(auto-fit, minmax(min(16rem, calc(50% - 0.5rem)), 1fr))",
      )

      for (const ref of refs) ref(null)
      expect(element.style.gridTemplateColumns).toBe(
        "repeat(auto-fit, minmax(min(16rem, calc(50% - 0.5rem)), 1fr))",
      )

      render(
        <DashboardGrid
          label="Widgets"
          minStatWidth="not-a-length"
          items={[item("a", "stat"), item("b", "stat")]}
        />,
      )
      expect(element.style.gridTemplateColumns).toBe("")

      render(
        <DashboardGrid
          label="Widgets"
          minStatWidth="14rem"
          items={[item("a", "stat"), item("b", "stat")]}
        />,
      )
      expect(element.style.gridTemplateColumns).toBe(
        "repeat(auto-fit, minmax(min(14rem, calc(50% - 0.5rem)), 1fr))",
      )

      render(
        <DashboardGrid
          label="Widgets"
          minStatWidth=""
          items={[item("a", "stat"), item("b", "stat")]}
        />,
      )
      expect(element.style.gridTemplateColumns).toBe("")
    } finally {
      options.vnode = previous
    }
  })
})
