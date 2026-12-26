import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { type ComponentChildren, isValidElement, toChildArray, type VNode } from "preact"
import {
  clampProgress,
  formatProgressPercent,
  Progress,
  progressWidthPercent,
} from "./progress.tsx"

describe("clampProgress", () => {
  it("keeps a reading inside the range", () => {
    expect(clampProgress(42)).toEqual({ value: 42, fraction: 0.42 })
  })

  it("reports a complete bar as the whole fraction", () => {
    expect(clampProgress(100)).toEqual({ value: 100, fraction: 1 })
  })

  it("reads the range from max", () => {
    expect(clampProgress(4, 8)).toEqual({ value: 4, fraction: 0.5 })
  })

  it("clamps a reading above max", () => {
    expect(clampProgress(140)).toEqual({ value: 100, fraction: 1 })
  })

  it("clamps a negative reading to zero", () => {
    expect(clampProgress(-20)).toEqual({ value: 0, fraction: 0 })
  })

  it("treats a max of zero as unmeasurable", () => {
    expect(clampProgress(5, 0)).toEqual({ value: null, fraction: null })
  })

  it("treats a negative max as unmeasurable", () => {
    expect(clampProgress(5, -50)).toEqual({ value: null, fraction: null })
  })

  it("treats a NaN reading as unmeasurable rather than zero", () => {
    expect(clampProgress(Number.NaN)).toEqual({ value: null, fraction: null })
  })

  it("treats a missing reading as unmeasurable", () => {
    expect(clampProgress(undefined)).toEqual({ value: null, fraction: null })
    expect(clampProgress(null)).toEqual({ value: null, fraction: null })
  })

  it("clamps an infinite reading to the bound it crosses", () => {
    expect(clampProgress(Number.POSITIVE_INFINITY)).toEqual({ value: 100, fraction: 1 })
    expect(clampProgress(Number.NEGATIVE_INFINITY)).toEqual({ value: 0, fraction: 0 })
  })

  it("treats an infinite max as unmeasurable", () => {
    expect(clampProgress(5, Number.POSITIVE_INFINITY)).toEqual({ value: null, fraction: null })
  })

  it("keeps the fraction in the unit interval for any finite reading", () => {
    for (const value of [-1e9, -1, 0, 0.5, 99.9, 100, 1e9, Number.NaN]) {
      const { fraction } = clampProgress(value, 100)
      if (fraction === null) continue
      expect(fraction >= 0 && fraction <= 1).toBe(true)
    }
  })
})

describe("formatProgressPercent", () => {
  it("formats a fraction as a whole percentage", () => {
    expect(formatProgressPercent(0.667)).toBe("66%")
  })

  it("formats the empty and complete ends", () => {
    expect(formatProgressPercent(0)).toBe("0%")
    expect(formatProgressPercent(1)).toBe("100%")
  })

  it("rounds down, so the printed value never leads the fill", () => {
    expect(formatProgressPercent(0.664)).toBe("66%")
    expect(formatProgressPercent(0.665)).toBe("66%")
    expect(formatProgressPercent(0.999)).toBe("99%")
    expect(formatProgressPercent(0.995)).toBe("99%")
  })

  it("refuses to print outside 0…100", () => {
    expect(formatProgressPercent(1.4)).toBe("100%")
    expect(formatProgressPercent(-0.2)).toBe("0%")
  })

  it("survives a NaN fraction", () => {
    expect(formatProgressPercent(Number.NaN)).toBe("0%")
  })
})

describe("progressWidthPercent", () => {
  it("turns a fraction into a paint-ready percentage", () => {
    expect(progressWidthPercent(0.42)).toBe(42)
  })

  it("keeps one decimal place", () => {
    expect(progressWidthPercent(0.999)).toBe(99.9)
  })

  it("does not leak a float artefact into the declaration", () => {
    expect(progressWidthPercent(1 / 3)).toBe(33.3)
    expect(`${progressWidthPercent(1 / 3)}%`).toBe("33.3%")
  })

  it("clamps outside the unit interval", () => {
    expect(progressWidthPercent(1.4)).toBe(100)
    expect(progressWidthPercent(-0.2)).toBe(0)
  })

  it("reads a missing or non-finite fraction as empty", () => {
    expect(progressWidthPercent(null)).toBe(0)
    expect(progressWidthPercent(Number.NaN)).toBe(0)
    expect(progressWidthPercent(Number.POSITIVE_INFINITY)).toBe(0)
  })
})

describe("Progress", () => {
  it("does not read the ambient document", () => {
    const globals = globalThis as { document?: unknown; window?: unknown }
    expect(globals.document).toBeUndefined()
    expect(globals.window).toBeUndefined()
    expect(render(<Progress ariaLabel="Saved" value={10} />)).toContain('role="progressbar"')
  })

  it("exposes the reading as a progress bar", () => {
    const html = render(<Progress ariaLabel="Saved" value={42} />)

    expect(html).toContain('role="progressbar"')
    expect(html).toContain('aria-valuenow="42"')
    expect(html).toContain('aria-valuemin="0"')
    expect(html).toContain('aria-valuemax="100"')
  })

  it("publishes the caller's max", () => {
    const html = render(<Progress ariaLabel="Saved" value={3} max={12} />)

    expect(html).toContain('aria-valuenow="3"')
    expect(html).toContain('aria-valuemax="12"')
  })

  it("clamps an over-range reading instead of publishing it", () => {
    const html = render(<Progress ariaLabel="Saved" value={140} />)

    expect(html).toContain('aria-valuenow="100"')
    expect(html).toContain('data-fill="100%"')
    expect(html).not.toContain('aria-valuenow="140"')
  })

  it("clamps a negative reading to zero", () => {
    const html = render(<Progress ariaLabel="Saved" value={-5} />)
    expect(html).toContain('aria-valuenow="0"')
    expect(html).toContain('data-fill="0%"')
  })

  it("renders the fill width without an inline style blocked by strict CSP", () => {
    const html = render(<Progress ariaLabel="Saved" value={42} />)
    expect(html).not.toContain("style=")
    expect(html).toContain('data-fill="42%"')
  })

  it("drops the fill's width animation under reduced motion", () => {
    expect(render(<Progress ariaLabel="Saved" value={42} />)).toContain(
      "motion-reduce:transition-none",
    )
  })

  it("updates each fill's fallback CSS width independently through its ref", () => {
    function* elements(tree: ComponentChildren): Generator<VNode> {
      for (const node of toChildArray(tree)) {
        if (!isValidElement(node)) continue
        yield node
        yield* elements(node.props.children)
      }
    }

    const first = { style: { width: "" } }
    const second = { style: { width: "" } }
    /** Run the named bar's fill ref against a stand-in for its DOM element. */
    const update = (element: typeof first, value: number) => {
      const bar = Progress({ ariaLabel: "Saved", value, max: 3 })
      const track = elements(bar).find(({ props }) =>
        "role" in props && props.role === "progressbar" &&
        "aria-label" in props && props["aria-label"] === "Saved"
      )
      if (!track) throw new Error("Missing Saved progressbar")
      const fill = elements(track.props.children).find(({ props }) => "data-fill" in props)
      if (!fill) throw new Error("Missing progress fill")
      if (typeof fill.ref !== "function") throw new Error("Missing fill ref")
      fill.ref(element)
    }
    update(first, 1)
    update(second, 3)
    expect(first.style.width).toBe("33.3%")
    expect(second.style.width).toBe("100%")
    update(first, 0)
    expect(first.style.width).toBe("0%")
    expect(second.style.width).toBe("100%")
    update(second, 2)
    expect(first.style.width).toBe("0%")
    expect(second.style.width).toBe("66.7%")
  })

  it("keys determinate and indeterminate fills distinctly so switching clears the old width", () => {
    function findFill(value: number | null | undefined, max = 100): VNode {
      const bar = Progress({ ariaLabel: "Saved", value, max })
      const queue: ComponentChildren[] = [bar]
      while (queue.length > 0) {
        for (const node of toChildArray(queue.shift())) {
          if (!isValidElement(node)) continue
          if (
            "role" in node.props && node.props.role === "progressbar" &&
            "aria-label" in node.props && node.props["aria-label"] === "Saved"
          ) {
            const fill = toChildArray(node.props.children).find(isValidElement)
            if (!fill) throw new Error("Missing progress fill")
            return fill
          }
          queue.push(node.props.children)
        }
      }
      throw new Error("Missing Saved progressbar")
    }

    const determinate = findFill(30)
    expect(typeof determinate.key).toBe("string")
    expect(determinate.key).not.toBe("")

    for (
      const { value, max } of [
        { value: null, max: 100 },
        { value: undefined, max: 100 },
        { value: Number.NaN, max: 100 },
        { value: 30, max: 0 },
      ]
    ) {
      const indeterminate = findFill(value, max)
      expect(typeof indeterminate.key).toBe("string")
      expect(indeterminate.key).not.toBe("")
      expect(indeterminate.key).not.toBe(determinate.key)
    }
  })

  it("renders a full-width fill at max", () => {
    expect(render(<Progress ariaLabel="Saved" value={100} />)).toContain('data-fill="100%"')
  })

  it("omits aria-valuenow and the fill when the reading is unknown or missing", () => {
    for (const value of [undefined, null, Number.NaN]) {
      const html = render(<Progress ariaLabel="Saved" value={value} />)
      expect(html).toContain('role="progressbar"')
      expect(html).not.toContain("aria-valuenow")
      expect(html).not.toContain("data-fill")
    }
  })

  it("omits aria-valuenow and the fill when max is unmeasurable", () => {
    const html = render(<Progress ariaLabel="Saved" value={5} max={0} />)

    expect(html).not.toContain("aria-valuenow")
    expect(html).not.toContain("data-fill")
  })

  it("renders a striped indeterminate fill for every unmeasurable reading", () => {
    const cases = [
      { value: undefined, max: 100 },
      { value: null, max: 100 },
      { value: Number.NaN, max: 100 },
      { value: 5, max: 0 },
      { value: 5, max: -50 },
      { value: 5, max: Number.POSITIVE_INFINITY },
    ]
    for (const { value, max } of cases) {
      const html = render(<Progress ariaLabel="Saved" value={value} max={max} />)
      expect(html).toContain('role="progressbar"')
      expect(html).toContain("data-indeterminate")
      expect(html).toContain("pc-progress-indeterminate")
      expect(html).toContain('aria-hidden="true"')
      expect(html).toContain("bg-primary")
      expect(html).not.toContain("aria-valuenow")
      expect(html).not.toContain("data-fill")
      expect(html).not.toContain("style=")
    }
  })

  it("paints the indeterminate fill with each tone and no hardcoded colour", () => {
    for (const tone of ["primary", "success", "warning", "danger"] as const) {
      const html = render(<Progress ariaLabel="Saved" value={null} tone={tone} />)
      expect(html).toContain("data-indeterminate")
      expect(html).toContain(`bg-${tone}`)
      expect(html).not.toContain("bg-gradient")
      expect(html).not.toContain("bg-red-")
      expect(html).not.toContain("bg-green-")
      expect(html).not.toContain("bg-yellow-")
      expect(html).not.toContain("bg-purple-")
    }
  })

  it("does not mark 0% or 100% bars as indeterminate", () => {
    for (const value of [0, 100]) {
      const html = render(<Progress ariaLabel="Saved" value={value} />)
      expect(html).toContain(`data-fill="${value}%"`)
      expect(html).not.toContain("data-indeterminate")
      expect(html).not.toContain("pc-progress-indeterminate")
    }
  })

  it("falls back to ARIA's implicit range when max is unmeasurable", () => {
    const html = render(<Progress ariaLabel="Saved" value={5} max={0} />)

    expect(html).toContain('aria-valuemin="0"')
    expect(html).toContain('aria-valuemax="100"')
    expect(html).not.toContain('aria-valuemax="0"')
  })

  it("publishes the caller's max as valuemax for a measurable bar", () => {
    expect(render(<Progress ariaLabel="Saved" value={5} max={7} />)).toContain('aria-valuemax="7"')
  })

  it("paints the fill with the semantic colour atoms", () => {
    expect(render(<Progress ariaLabel="Saved" value={50} />)).toContain("bg-primary")
    expect(render(<Progress ariaLabel="Saved" value={50} tone="success" />)).toContain("bg-success")
    expect(render(<Progress ariaLabel="Saved" value={50} tone="warning" />)).toContain("bg-warning")
    expect(render(<Progress ariaLabel="Saved" value={50} tone="danger" />)).toContain("bg-danger")
  })

  it("hardcodes no colour for the fill", () => {
    for (const tone of ["primary", "success", "warning", "danger"] as const) {
      const html = render(<Progress ariaLabel="Saved" value={50} tone={tone} />)

      expect(html).not.toContain("bg-gradient")
      expect(html).not.toContain("bg-red-")
      expect(html).not.toContain("bg-green-")
      expect(html).not.toContain("bg-yellow-")
      expect(html).not.toContain("bg-purple-")
    }
  })

  it("renders the label above the bar", () => {
    expect(render(<Progress value={50} label="Storage used" id="storage" />)).toContain(
      "Storage used",
    )
  })

  it("names the progressbar from its label", () => {
    const html = render(<Progress value={50} label="Storage used" id="storage" />)

    expect(html).toContain('role="progressbar"')
    expect(html).toContain('aria-labelledby="storage-label"')
    expect(html).toContain('id="storage-label"')
    expect(html).toContain('class="pc-kpi-label truncate"')
  })

  it("names an uncaptioned progressbar from ariaLabel", () => {
    const html = render(<Progress value={50} ariaLabel="Storage used" />)

    expect(html).toContain('aria-label="Storage used"')
    expect(html).not.toContain("aria-labelledby")
  })

  it("lets the caption name a captioned bar instead of ariaLabel", () => {
    const html = render(
      <Progress value={50} label="Storage used" id="storage" ariaLabel="Ignored name" />,
    )

    expect(html).toContain('aria-labelledby="storage-label"')
    expect(html).not.toContain("aria-label=")
  })

  it("renders the label's span id as the bar id plus a suffix", () => {
    const html = render(<Progress value={50} label="Storage used" id="storage" />)

    expect(html).toContain('id="storage"')
    expect(html).toContain('id="storage-label"')
    expect(html).not.toContain('id="storage-label-label"')
  })

  it("rejects a captioned bar without an id at compile time", () => {
    // @ts-expect-error `label` requires `id`: an unlinked caption leaves the bar unnamed, and
    // ARIA 1.2 requires an accessible name on `progressbar`. Removing the union re-breaks this.
    const unnamed = <Progress value={50} label="Storage used" />

    expect(unnamed).toBeDefined()
  })

  it("rejects a bar with neither a caption nor ariaLabel at compile time", () => {
    // @ts-expect-error A bar needs a name: `label` with `id`, or `ariaLabel` (#861).
    const nameless = <Progress value={50} />

    expect(nameless).toBeDefined()
  })

  it("rejects an id without a caption at compile time", () => {
    // @ts-expect-error `id` names a caption; on its own it labels nothing.
    const pointless = <Progress value={50} id="storage" />

    expect(pointless).toBeDefined()
  })

  it("does not link a label it did not render", () => {
    expect(render(<Progress value={50} id="storage" label="Storage used" />)).toContain(
      "aria-labelledby",
    )
    expect(render(<Progress ariaLabel="Saved" value={50} showValue={false} />)).not.toContain(
      "aria-labelledby",
    )
  })

  it("shows the percentage by default", () => {
    expect(render(<Progress ariaLabel="Saved" value={66.7} />)).toContain("66%")
  })

  it("hides the percentage when asked", () => {
    const html = render(<Progress ariaLabel="Saved" value={66.7} showValue={false} />)

    expect(html).not.toContain("67%")
    expect(html).not.toContain("pc-num")
  })

  it("shows no percentage for an unknown reading", () => {
    const html = render(<Progress label="Uploading" id="uploading" value={Number.NaN} />)

    expect(html).toContain("Uploading")
    expect(html).not.toContain("%")
  })

  it("renders no percentage for an unmeasurable reading", () => {
    const html = render(<Progress ariaLabel="Saved" value={5} max={0} />)

    expect(html).not.toContain("pc-num")
    expect(html).not.toContain("justify-between")
  })

  it("renders no header row when there is nothing to put in it", () => {
    const html = render(<Progress ariaLabel="Saved" value={10} showValue={false} />)

    expect(html).not.toContain("justify-between")
  })

  it("keeps the header row when it carries only a value", () => {
    expect(render(<Progress ariaLabel="Saved" value={10} />)).toContain("justify-between")
  })

  it("does not round a filling bar up to complete", () => {
    const html = render(<Progress ariaLabel="Saved" value={999} max={1000} />)

    expect(html).toContain('aria-valuenow="999"')
    expect(html).toContain('data-fill="99.9%"')
    expect(html).toContain("99%")
    expect(html).not.toContain("100%")
  })

  it("renders a paint-ready width instead of a float artefact", () => {
    const html = render(<Progress ariaLabel="Saved" value={1} max={3} />)

    expect(html).toContain('data-fill="33.3%"')
    expect(html).toContain(">33%<")
    expect(html).not.toContain("33.300000000000004")
  })

  it("keeps the track neutral rather than tone-coloured", () => {
    expect(render(<Progress ariaLabel="Saved" value={50} tone="danger" />)).toContain("bg-track")
  })

  it("darkens the track to the hover fill so the dark fill keeps its contrast", () => {
    expect(render(<Progress ariaLabel="Saved" value={50} />)).toContain("dark:bg-hover")
  })

  it("switches the track back to bg-track under ink so it stands off a card (#1800)", () => {
    expect(render(<Progress ariaLabel="Saved" value={50} />)).toContain(
      "[[data-theme=ink]_&amp;]:bg-track",
    )
  })

  it("appends a caller class", () => {
    expect(render(<Progress ariaLabel="Saved" value={50} class="mt-4" />)).toContain("mt-4")
  })
})
