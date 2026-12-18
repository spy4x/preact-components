import type { JSX } from "preact"
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import {
  DateRangePicker,
  type DateRangePickerLabels,
  type DateRangePickerProps,
  type DateRangePickerTimeProps,
  type DateRangePresetOption,
} from "./date-range-picker.tsx"

const labels: DateRangePickerLabels = {
  menuLabel: "Date range",
  placeholder: "Pick a range",
  from: "From",
  to: "To",
  apply: "Apply",
  cancel: "Cancel",
}

const presets: readonly DateRangePresetOption[] = [
  { preset: "today", label: "Today" },
  { preset: "last-7-days", label: "Last 7 days" },
  { preset: "custom", label: "Custom" },
]

/** The three props every case has to supply; `render` drops handlers, so nothing is clickable here. */
function renderPicker(overrides: Partial<DateRangePickerProps> = {}): string {
  return render(
    <DateRangePicker
      range={null}
      onChange={() => {}}
      timeZone="Europe/Paris"
      presets={presets}
      labels={labels}
      {...overrides}
    />,
  )
}

/** Same shape as {@link renderPicker}, for the `withTime` cases. */
function renderTimePicker(overrides: Partial<DateRangePickerTimeProps> = {}): string {
  return render(
    <DateRangePicker
      withTime
      range={null}
      onChange={() => {}}
      timeZone="Europe/Paris"
      labels={labels}
      {...overrides}
    />,
  )
}

/** Id of the panel the trigger controls, read back from the markup so the test stays id-agnostic. */
function panelIdOf(html: string): string {
  return html.match(/aria-controls="([^"]+)"/)?.[1] ?? ""
}

/**
 * The trigger, as `[start tag, markup inside it]`, located exactly.
 *
 * Found by `aria-controls` rather than by being the first `<button>`: the panel holds preset
 * buttons whose attributes must never be mistaken for the trigger's. The scan is index-based
 * because class utilities contain `"`, which a character-class pattern reads as a tag end.
 */
function triggerOf(html: string): [string, string] {
  for (let at = html.indexOf("<button"); at !== -1; at = html.indexOf("<button", at + 1)) {
    const open = html.indexOf(">", at)
    const tag = html.slice(at, open + 1)
    if (!tag.includes("aria-controls=")) continue
    return [tag, html.slice(open + 1)]
  }
  return ["", ""]
}

/**
 * The accessible name the trigger would compute to, as far as rendered markup can decide it.
 *
 * The algorithm, per accname: `aria-labelledby`, else `aria-label`, else the element's own
 * content, with `aria-hidden="true"` subtrees skipped — which is how the chevron icon drops out. Only
 * markup is available here; anything a browser adds is out of reach.
 */
function triggerAccessibleName(html: string): string {
  const [tag, content] = triggerOf(html)
  const labelledBy = tag.match(/aria-labelledby="([^"]+)"/)?.[1]
  if (labelledBy !== undefined) {
    return labelledBy
      .split(/\s+/)
      .map((id) => html.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`))?.[1]?.trim() ?? "")
      .join(" ")
      .trim()
  }
  const label = tag.match(/aria-label="([^"]*)"/)?.[1]
  if (label !== undefined) return label

  return (content.match(/^<span>([^<]*)<\/span>/)?.[1] ?? "").trim()
}

/**
 * `DateRangePickerProps` keeps naming the day-only shape, unchanged since before `withTime`
 * existed — this is a compile-time proof of that, not a runtime one. Each declaration below is a
 * shape an existing caller of this component could already have written; if any of them stopped
 * type-checking, `deno task ts:check` (and `deno test`, which type-checks this file before running
 * it) would fail here before a single assertion ran. The one exported name that *did* need to
 * change is {@link AnyDateRangePickerProps} in `date-range-picker.tsx`'s own doc — the type
 * {@link DateRangePicker} itself takes, so it could grow the `withTime` shape without this one,
 * the name most existing code already names, changing what it means.
 */

/** A wrapper that fixes the zone — the commonest shape a wrapper component around this one takes. */
function UtcDateRangePicker(props: Omit<DateRangePickerProps, "timeZone">): JSX.Element {
  return <DateRangePicker {...props} timeZone="UTC" />
}

/** Reading a prop straight off the props type, the way a caller that only reads `presets` would. */
function presetCount(props: DateRangePickerProps): number {
  return props.presets.length
}

/** Indexed access for a handler type, the way a caller typing a standalone `onChange` would. */
const onRangeChange: DateRangePickerProps["onChange"] = (range) => range.from

describe("DateRangePickerProps", () => {
  it("still compiles the wrapper, prop-read and indexed-access shapes above", () => {
    // The proof already happened above, at compile time. This assertion only keeps the three
    // declarations from being unused exports a linter would flag, and gives the compile-time proof
    // a place in the test report.
    expect(typeof UtcDateRangePicker).toBe("function")
    expect(typeof presetCount).toBe("function")
    expect(typeof onRangeChange).toBe("function")
  })
})

describe("DateRangePicker", () => {
  it("shows the caller's placeholder while no range is chosen", () => {
    const html = renderPicker()

    expect(html).toContain("Pick a range")
  })

  it("shows the chosen range as ISO dates by default", () => {
    const html = renderPicker({ range: { from: "2026-08-01", to: "2026-08-23" } })

    expect(html).toContain("2026-08-01 → 2026-08-23")
    expect(html).not.toContain("Pick a range")
  })

  it("uses the caller's range formatter when given one", () => {
    const html = renderPicker({
      range: { from: "2026-08-01", to: "2026-08-23" },
      formatRange: (range) => `${range.from} until ${range.to}`,
    })

    expect(html).toContain("2026-08-01 until 2026-08-23")
  })

  it("starts closed and points the trigger at the panel", () => {
    const html = renderPicker()
    const panelId = panelIdOf(html)

    expect(html).toContain('aria-expanded="false"')
    expect(panelId).not.toBe("")
    expect(html).toContain(`id="${panelId}"`)
    expect(html).toContain("hidden")
  })

  it("claims no haspopup role it cannot honour: the panel is a group, not a menu", () => {
    const html = renderPicker()

    expect(html).not.toContain("aria-haspopup")
    expect(html).toContain('role="group"')
  })

  it("names the panel for assistive tech, and lets the trigger be named by its own text", () => {
    const html = renderPicker()

    expect(html).toContain('role="group"')
    expect(html).toContain('aria-label="Date range"')
    // The label belongs to the panel. On the trigger it would *replace* the range the user reads,
    // which is the WCAG 2.5.3 failure this pins — see the label-in-name cases below.
    expect(triggerOf(html)[0]).not.toContain("aria-label")
    expect(html.match(/aria-label="Date range"/g)?.length).toBe(1)
  })

  it("gives the trigger an accessible name that contains its visible text", () => {
    // WCAG 2.5.3 Label in Name: a user who speaks "Pick a range" must match this control. The
    // placeholder is the whole visible label, so the accessible name is exactly it — no extra aria
    // is needed to satisfy the criterion, and adding a second label is what broke it.
    const html = renderPicker()
    const name = triggerAccessibleName(html)

    expect(name).toBe("Pick a range")
    expect(name).toContain("Pick a range")
    expect(name).not.toContain("Date range")
  })

  it("keeps the visible range inside the accessible name once a range is chosen", () => {
    // The state that actually matters: the visible label is now the range, and an `aria-label`
    // would hide it behind "Date range". The chevron icon is `aria-hidden` and adds nothing.
    const html = renderPicker({ range: { from: "2026-08-01", to: "2026-08-23" } })
    const name = triggerAccessibleName(html)

    expect(name.trim()).toBe("2026-08-01 → 2026-08-23")
  })

  it("keeps a caller's formatted range and placeholder both inside the accessible name", () => {
    const formatted = renderPicker({
      range: { from: "2026-08-01", to: "2026-08-23" },
      formatRange: (range) => `${range.from} until ${range.to}`,
    })

    expect(triggerAccessibleName(formatted)).toContain("2026-08-01 until 2026-08-23")
  })

  it("keeps a form-submitting button out of the trigger", () => {
    expect(renderPicker()).toMatch(/<button type="button"/)
  })

  it("renders every caller label and none of its own", () => {
    const french: DateRangePickerLabels = {
      menuLabel: "Plage de dates",
      placeholder: "Choisir une plage",
      from: "Du",
      to: "Au",
      apply: "Appliquer",
      cancel: "Annuler",
    }
    const html = renderPicker({
      labels: french,
      presets: [{ preset: "today", label: "Aujourd'hui" }, {
        preset: "custom",
        label: "Personnalisé",
      }],
    })

    for (const copy of Object.values(french)) expect(html).toContain(copy)
    expect(html).toContain("Aujourd'hui")
    expect(html).toContain("Personnalisé")
    expect(html).not.toContain("Apply")
    expect(html).not.toContain("Cancel")
    expect(html).not.toContain("Pick a range")
  })

  it("falls back to English for every label when the caller passes none", () => {
    // The labels rule this library holds: a caller who says nothing gets English, and nothing
    // throws for want of copy. `labels` is left out of the props entirely here, which is also what
    // proves the prop is optional — the file would not type-check if it were not.
    const html = render(
      <DateRangePicker
        range={null}
        onChange={() => {}}
        timeZone="Europe/Paris"
        presets={presets}
      />,
    )

    expect(html).toContain("Any dates")
    expect(html).toContain('aria-label="Date range"')
    expect(html).toContain(">From</label>")
    expect(html).toContain(">To</label>")
    expect(html).toContain(">Apply</button>")
    expect(html).toContain(">Cancel</button>")
  })

  it("takes one overridden label without demanding the other five", () => {
    const html = renderPicker({ labels: { placeholder: "All time" } })

    expect(html).toContain("All time")
    expect(html).not.toContain("Any dates")
    expect(html).toContain(">From</label>")
    expect(html).toContain(">Apply</button>")
  })

  it("keeps the English default for a label passed as undefined", () => {
    // A caller building the object from optional values hands over an explicit `undefined`, which a
    // spread would take as the value. Read key by key, it is the same as saying nothing.
    const html = renderPicker({ labels: { placeholder: undefined, apply: "Commit" } })

    expect(html).toContain("Any dates")
    expect(html).toContain(">Commit</button>")
  })

  it("lists the presets in the order it was given", () => {
    const html = renderPicker()
    const order = ["Today", "Last 7 days", "Custom"].map((label) => html.indexOf(label))

    expect(order.every((index) => index >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it("marks every preset unpressed when no preset is selected", () => {
    expect(renderPicker()).not.toContain('aria-pressed="true"')
  })

  it("marks only the selected preset as pressed", () => {
    const html = renderPicker({ selectedPreset: "last-7-days" })

    expect(html.match(/aria-pressed="true"/g)?.length).toBe(1)
    expect(html.match(/aria-pressed="false"/g)?.length).toBe(2)
    expect(html).toContain("bg-hover! font-semibold!")
  })

  it("keeps the pressed preset's label in the foreground colour over the button's pressed one", () => {
    // `Button`'s own pressed label, `--color-selected-text`, reads 3.7:1 on this preset's forced
    // `bg-hover` in dark, below 4.5:1 (#1747).
    const pressed = renderPicker({ selectedPreset: "last-7-days" })
      .match(/<button [^>]*aria-pressed="true"[^>]*>/)![0]

    expect(pressed).toMatch(/class="[^"]* text-foreground![ "]/)
  })

  it("marks Custom as pressed when the caller says the custom range is the chosen one", () => {
    // The markup half of the `aria-pressed` fix. The other half — the button going from unpressed
    // to pressed as the fields come into use — is a signal write no string render executes, and is
    // proven in `pages/checks/ui.ts`.
    const html = renderPicker({ selectedPreset: "custom" })

    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>Custom<\/button>/)
    expect(html.match(/aria-pressed="true"/g)?.length).toBe(1)
  })

  it("gives the panel a focus target of its own, for a preset list with nothing in it", () => {
    // The last resort of the focus-on-open rule: with no preset to land on, focus goes to the
    // group, and a group is only focusable if something made it so.
    const html = renderPicker({ presets: [] })

    expect(html).toMatch(/<div id="[^"]*-panel" tabindex="-1"/)
  })

  it("renders two date fields when the preset list carries custom", () => {
    const html = renderPicker()

    expect(html.match(/type="date"/g)?.length).toBe(2)
    expect(html).toContain("Apply")
    expect(html).toContain("Cancel")
  })

  it("omits the custom fields when the preset list has no custom entry", () => {
    const html = renderPicker({ presets: [{ preset: "today", label: "Today" }] })

    expect(html).not.toContain('type="date"')
    expect(html).not.toContain("Apply")
    expect(html).toContain("Today")
  })

  it("associates each field label with its own input", () => {
    const html = renderPicker()
    const fromId = html.match(/<label[^>]*for="([^"]+)">From<\/label>/)?.[1] ?? ""
    const toId = html.match(/<label[^>]*for="([^"]+)">To<\/label>/)?.[1] ?? ""

    expect(fromId).not.toBe("")
    expect(toId).not.toBe("")
    expect(fromId).not.toBe(toId)
    expect(html).toContain(`<input id="${fromId}"`)
    expect(html).toContain(`<input id="${toId}"`)
  })

  it("keeps apply disabled while the custom range is empty", () => {
    const html = renderPicker()

    expect(html).toContain("disabled")
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Apply<\/button>/)
  })

  it("enables apply once the controlled range seeds a complete draft", () => {
    const html = renderPicker({ range: { from: "2026-08-01", to: "2026-08-23" } })

    expect(html).toContain('value="2026-08-01"')
    expect(html).toContain('value="2026-08-23"')
    expect(html).toMatch(/<button[^>]*>Apply<\/button>/)
  })

  it("wraps the custom panel in no menu semantics, which could not hold form controls", () => {
    expect(renderPicker()).not.toContain('role="menu"')
    expect(renderPicker()).not.toContain('role="menuitem"')
  })

  it("carries the caller's utilities and test hook", () => {
    const html = renderPicker({ class: "mt-4", dataE2E: "range-picker" })

    expect(html).toContain("mt-4")
    expect(html).toContain('data-e2e="range-picker"')
    expect(html).toContain('data-e2e="date-range-preset-last-7-days"')
  })

  it("merges panelClass after the panel's own utilities, so the caller's width wins", () => {
    const html = renderPicker({ panelClass: "max-sm:fixed w-96" })
    const panel = html.match(/<div id="[^"]*-panel"[^>]*>/)?.[0] ?? ""

    expect(panel).toContain("max-sm:fixed")
    expect(panel).toContain("w-96")
    expect(panel).not.toContain("w-80")
  })

  it("draws no scrimClass scrim while the panel is closed", () => {
    const html = renderPicker({ scrimClass: "fixed inset-0 bg-scrim" })

    expect(html).not.toContain("data-date-range-scrim")
    expect(html).not.toContain("bg-scrim")
  })

  it(
    "pins the day-only markup for a chosen range byte for byte",
    () => {
      // Captured from this exact prop set before `withTime` was added (`PR #142`'s own evidence),
      // then generated ids normalised to "ID" — `useId()` is not stable across separate `render`
      // calls in one process, and every other test here reads ids back out rather than pinning them.
      // The changes since: the date fields' `dark:[color-scheme:dark]` (#379), the buttons'
      // page-coloured focus-ring gap, `ring-offset-focus` (#434), and the button classes joined
      // rather than merged, with the overrides marked important (#471), and the look of a pressed
      // toggle on the neutral button variants (#1747).
      const html = renderPicker({
        range: { from: "2026-08-01", to: "2026-08-23" },
        selectedPreset: "last-7-days",
        dataE2E: "snap-1",
      }).replace(/P\d+-\d+/g, "ID")

      expect(html).toBe(
        `<div class="relative inline-flex text-start"><button type="button" class="inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50 border border-button bg-surface text-foreground hover:bg-hover aria-pressed:bg-selected-soft aria-pressed:hover:bg-selected-soft-hover aria-pressed:text-selected aria-pressed:border-selected min-h-8 px-2 py-1 text-xs min-w-48 justify-between! truncate" aria-expanded="false" aria-controls="ID-panel" data-e2e="snap-1"><span>2026-08-01 → 2026-08-23</span><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true" class="shrink-0 size-3.5"><path stroke-linecap="round" stroke-linejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5"></path></svg></button><div id="ID-panel" tabindex="-1" hidden role="group" aria-label="Date range" class="absolute z-10 mt-2 w-80 rounded-md bg-surface pc-focus-offset-surface p-3 shadow-popover ring-1 ring-subtle"><div class="flex flex-wrap gap-1"><button type="button" class="inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50 bg-transparent text-foreground hover:bg-hover aria-pressed:bg-selected-soft aria-pressed:hover:bg-selected-soft-hover aria-pressed:text-selected min-h-8 px-2 py-1 text-xs" aria-pressed="false" data-e2e="date-range-preset-today">Today</button><button type="button" class="inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50 bg-transparent text-foreground hover:bg-hover aria-pressed:bg-selected-soft aria-pressed:hover:bg-selected-soft-hover aria-pressed:text-selected min-h-8 px-2 py-1 text-xs bg-hover! font-semibold! text-foreground!" aria-pressed="true" data-e2e="date-range-preset-last-7-days">Last 7 days</button><button type="button" class="inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50 bg-transparent text-foreground hover:bg-hover aria-pressed:bg-selected-soft aria-pressed:hover:bg-selected-soft-hover aria-pressed:text-selected min-h-8 px-2 py-1 text-xs" aria-pressed="false" data-e2e="date-range-preset-custom">Custom</button></div><div class="mt-3 space-y-2 border-t border-subtle pt-3"><div><label class="block text-xs font-medium text-foreground" for="ID-from">From</label><input id="ID-from" type="date" class="mt-1 block w-full rounded-md border border-control bg-surface px-2 py-1 text-sm text-foreground dark:[color-scheme:dark]" value="2026-08-01" data-e2e="date-range-from"/></div><div><label class="block text-xs font-medium text-foreground" for="ID-to">To</label><input id="ID-to" type="date" class="mt-1 block w-full rounded-md border border-control bg-surface px-2 py-1 text-sm text-foreground dark:[color-scheme:dark]" value="2026-08-23" data-e2e="date-range-to"/></div><div class="flex justify-end gap-2"><button type="button" class="inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50 border border-button bg-hover text-foreground hover:bg-track aria-pressed:bg-selected-soft aria-pressed:hover:bg-selected-soft-hover aria-pressed:text-selected aria-pressed:border-selected min-h-8 px-2 py-1 text-xs">Cancel</button><button data-e2e="date-range-apply" type="button" class="inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50 bg-primary-fill text-primary-fill-foreground hover:bg-primary-fill-hover min-h-8 px-2 py-1 text-xs">Apply</button></div></div></div></div>`,
      )
    },
  )

  it(
    "pins the empty, all-defaults day-only markup byte for byte",
    () => {
      const html = renderPicker().replace(/P\d+-\d+/g, "ID")

      expect(html).toBe(
        `<div class="relative inline-flex text-start"><button type="button" class="inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50 border border-button bg-surface text-foreground hover:bg-hover aria-pressed:bg-selected-soft aria-pressed:hover:bg-selected-soft-hover aria-pressed:text-selected aria-pressed:border-selected min-h-8 px-2 py-1 text-xs min-w-48 justify-between! truncate" aria-expanded="false" aria-controls="ID-panel"><span>Pick a range</span><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true" class="shrink-0 size-3.5"><path stroke-linecap="round" stroke-linejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5"></path></svg></button><div id="ID-panel" tabindex="-1" hidden role="group" aria-label="Date range" class="absolute z-10 mt-2 w-80 rounded-md bg-surface pc-focus-offset-surface p-3 shadow-popover ring-1 ring-subtle"><div class="flex flex-wrap gap-1"><button type="button" class="inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50 bg-transparent text-foreground hover:bg-hover aria-pressed:bg-selected-soft aria-pressed:hover:bg-selected-soft-hover aria-pressed:text-selected min-h-8 px-2 py-1 text-xs" aria-pressed="false" data-e2e="date-range-preset-today">Today</button><button type="button" class="inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50 bg-transparent text-foreground hover:bg-hover aria-pressed:bg-selected-soft aria-pressed:hover:bg-selected-soft-hover aria-pressed:text-selected min-h-8 px-2 py-1 text-xs" aria-pressed="false" data-e2e="date-range-preset-last-7-days">Last 7 days</button><button type="button" class="inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50 bg-transparent text-foreground hover:bg-hover aria-pressed:bg-selected-soft aria-pressed:hover:bg-selected-soft-hover aria-pressed:text-selected min-h-8 px-2 py-1 text-xs" aria-pressed="false" data-e2e="date-range-preset-custom">Custom</button></div><div class="mt-3 space-y-2 border-t border-subtle pt-3"><div><label class="block text-xs font-medium text-foreground" for="ID-from">From</label><input id="ID-from" type="date" class="mt-1 block w-full rounded-md border border-control bg-surface px-2 py-1 text-sm text-foreground dark:[color-scheme:dark]" value data-e2e="date-range-from"/></div><div><label class="block text-xs font-medium text-foreground" for="ID-to">To</label><input id="ID-to" type="date" class="mt-1 block w-full rounded-md border border-control bg-surface px-2 py-1 text-sm text-foreground dark:[color-scheme:dark]" value data-e2e="date-range-to"/></div><div class="flex justify-end gap-2"><button type="button" class="inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50 border border-button bg-hover text-foreground hover:bg-track aria-pressed:bg-selected-soft aria-pressed:hover:bg-selected-soft-hover aria-pressed:text-selected aria-pressed:border-selected min-h-8 px-2 py-1 text-xs">Cancel</button><button disabled data-e2e="date-range-apply" type="button" class="inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50 bg-primary-fill text-primary-fill-foreground hover:bg-primary-fill-hover min-h-8 px-2 py-1 text-xs">Apply</button></div></div></div></div>`,
      )
    },
  )
})

describe("DateRangePicker keyshortcuts", () => {
  /** The trigger's markup: everything up to its closing tag. */
  const triggerOf = (html: string) => html.slice(0, html.indexOf("</button>"))

  it("announces every key on the trigger", () => {
    expect(triggerOf(renderPicker({ keyshortcuts: ["d", "mod+d"] })))
      .toContain('aria-keyshortcuts="D Control+D"')
  })

  it("shows the first key between the range text and the arrow", () => {
    const trigger = triggerOf(renderPicker({ keyshortcuts: ["d", "x"] }))
    const text = trigger.indexOf(labels.placeholder!)
    const hint = trigger.indexOf("data-hotkey-hint")
    const arrow = trigger.indexOf("<svg")

    expect(text).toBeGreaterThan(-1)
    expect(hint).toBeGreaterThan(text)
    expect(arrow).toBeGreaterThan(hint)
    expect(trigger).toContain(">D</kbd>")
    expect(trigger).not.toContain(">X</kbd>")
  })

  it("lets only the range text give way when the trigger is narrow", () => {
    const trigger = triggerOf(renderPicker({ keyshortcuts: ["d"] }))

    expect(trigger).toContain(`<span class="min-w-0 truncate">${labels.placeholder}</span>`)
    expect(trigger).toMatch(/data-hotkey-hint class="[^"]*\bshrink-0\b/)
    expect(renderPicker({ keyshortcuts: ["d"] })).toMatch(/^<div class="[^"]*\bmax-w-full\b/)
  })

  it("shows a sequence but leaves it out of the announcement", () => {
    const trigger = triggerOf(renderPicker({ keyshortcuts: ["g d"] }))

    expect(trigger).not.toContain("aria-keyshortcuts")
    expect(trigger).toContain("then")
  })

  it("writes the hint with kbdLabels", () => {
    expect(triggerOf(renderPicker({ keyshortcuts: ["ctrl+d"], kbdLabels: { ctrl: "Strg" } })))
      .toContain("Strg")
  })

  it("renders an empty list exactly as if the prop were left out", () => {
    const withoutIds = (html: string) => html.replace(/P\d+-\d+/g, "ID")

    expect(withoutIds(renderPicker({ keyshortcuts: [] }))).toBe(withoutIds(renderPicker()))
  })
})

describe("DateRangePicker, withTime", () => {
  it("renders From and To as datetime-local fields, not date fields", () => {
    const html = renderTimePicker()

    expect(html.match(/type="datetime-local"/g)?.length).toBe(2)
    expect(html).not.toContain('type="date"')
  })

  it("always shows the custom fields, with no presets prop to opt in", () => {
    // Unlike day mode, withTime never gates the fields behind a caller-supplied "custom" entry —
    // see DateRangePickerTimeProps' own doc for why there is no presets prop in this mode at all.
    const html = renderTimePicker()

    expect(html.match(/type="datetime-local"/g)?.length).toBe(2)
    expect(html).toContain("Apply")
    expect(html).toContain("Cancel")
  })

  it("shows Last hour and Last 24 hours, English by default", () => {
    const html = renderTimePicker()

    expect(html).toContain('data-e2e="date-range-preset-last-hour"')
    expect(html).toContain('data-e2e="date-range-preset-last-24-hours"')
    expect(html).toMatch(
      /<button[^>]*data-e2e="date-range-preset-last-hour"[^>]*>Last hour<\/button>/,
    )
    expect(html).toMatch(
      /<button[^>]*data-e2e="date-range-preset-last-24-hours"[^>]*>Last 24 hours<\/button>/,
    )
  })

  it("does not show the sub-day presets without withTime", () => {
    const html = renderPicker()

    expect(html).not.toContain("date-range-preset-last-hour")
    expect(html).not.toContain("date-range-preset-last-24-hours")
    expect(html).not.toContain("Last hour")
    expect(html).not.toContain("Last 24 hours")
  })

  it("overrides the sub-day presets' labels through labels.lastHour and labels.last24Hours", () => {
    const html = renderTimePicker({ labels: { lastHour: "60 minutes", last24Hours: "1 day" } })

    expect(html).toContain("60 minutes")
    expect(html).toContain("1 day")
    expect(html).not.toContain("Last hour")
    expect(html).not.toContain("Last 24 hours")
  })

  it("marks last-hour or last-24-hours pressed through selectedPreset", () => {
    const html = renderTimePicker({ selectedPreset: "last-24-hours" })

    expect(html.match(/aria-pressed="true"/g)?.length).toBe(1)
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>Last 24 hours<\/button>/)
  })

  it("presses neither time preset when the caller says the custom fields are the chosen one", () => {
    const html = renderTimePicker({ selectedPreset: "custom" })

    // No "Custom" button exists in this mode — the fields are always present — so nothing reads
    // aria-pressed="true" here; `selectedPreset: "custom"` only matters to the two time presets,
    // and neither of them is the caller's choice.
    expect(html.match(/aria-pressed="true"/g)).toBeNull()
  })

  it("shows the chosen timed range as ISO wall clock by default", () => {
    const html = renderTimePicker({
      range: { from: "2026-08-01T09:00", to: "2026-08-01T18:00" },
    })

    expect(html).toContain("2026-08-01T09:00 → 2026-08-01T18:00")
  })

  it("uses the caller's range formatter for a timed range", () => {
    const html = renderTimePicker({
      range: { from: "2026-08-01T09:00", to: "2026-08-01T18:00" },
      formatRange: (range) => `${range.from} until ${range.to}`,
    })

    expect(html).toContain("2026-08-01T09:00 until 2026-08-01T18:00")
  })

  it("seeds the datetime-local fields from the controlled value", () => {
    const html = renderTimePicker({
      range: { from: "2026-08-01T09:00", to: "2026-08-01T18:00" },
    })

    expect(html).toContain('value="2026-08-01T09:00"')
    expect(html).toContain('value="2026-08-01T18:00"')
  })

  it("keeps apply disabled while the datetime draft is empty", () => {
    const html = renderTimePicker()

    expect(html).toMatch(/<button[^>]*disabled[^>]*>Apply<\/button>/)
  })

  it("enables apply once the controlled range seeds a complete datetime draft", () => {
    const html = renderTimePicker({
      range: { from: "2026-08-01T09:00", to: "2026-08-01T18:00" },
    })

    expect(html).toMatch(/<button[^>]*>Apply<\/button>/)
  })

  it("keeps apply disabled for a reversed datetime draft, the same rule the day fields follow", () => {
    const html = renderTimePicker({
      range: { from: "2026-08-01T18:00", to: "2026-08-01T09:00" },
    })

    expect(html).toMatch(/<button[^>]*disabled[^>]*>Apply<\/button>/)
  })

  it("keeps the same focus-contract markup as day mode: a group panel, not a menu", () => {
    const html = renderTimePicker()

    expect(html).toContain('role="group"')
    expect(html).not.toContain("aria-haspopup")
    expect(html).not.toContain('role="menu"')
    expect(html).toMatch(/<div id="[^"]*-panel" tabindex="-1"/)
  })
})

/** Whether the Apply button carries the `disabled` attribute; its classes mention `disabled:`. */
function applyDisabled(html: string): boolean {
  const tag = html.match(/<button[^>]*data-e2e="date-range-apply"[^>]*>/)?.[0]
  if (tag === undefined) throw new Error("no Apply button in the markup")
  return /\sdisabled(?=[\s>=])/.test(tag)
}

/** The radio for one pass of a repeated time, e.g. `date-range-to-later`. */
function radioTag(html: string, hook: string): string {
  return html.match(new RegExp(`<input[^>]*data-e2e="${hook}"[^>]*>`))?.[0] ?? ""
}

describe("DateRangePicker, withTime, a repeated or skipped time (#264)", () => {
  it("asks which pass of a repeated time a field means, in English, with each pass's offset", () => {
    const html = renderTimePicker({
      timeZone: "Europe/Berlin",
      range: { from: "2026-10-25T01:00", to: "2026-10-25T02:30" },
    })

    expect(html).toContain('data-e2e="date-range-to-occurrence"')
    expect(html).not.toContain('data-e2e="date-range-from-occurrence"')
    expect(html).toContain("This time happens twice that day")
    expect(html).toContain("First, before the clocks go back (UTC+02:00)")
    expect(html).toContain("Second, after the clocks go back (UTC+01:00)")
  })

  it("names New York's two passes with their own offsets", () => {
    const html = renderTimePicker({
      timeZone: "America/New_York",
      range: { from: "2026-11-01T00:00", to: "2026-11-01T01:30" },
    })

    expect(html).toContain("(UTC-04:00)")
    expect(html).toContain("(UTC-05:00)")
  })

  it("selects the earlier pass when the controlled value carries no instant", () => {
    const html = renderTimePicker({
      timeZone: "Europe/Berlin",
      range: { from: "2026-10-25T01:00", to: "2026-10-25T02:30" },
    })

    expect(radioTag(html, "date-range-to-earlier")).toContain("checked")
    expect(radioTag(html, "date-range-to-later")).not.toContain("checked")
  })

  it("reopens on the pass the controlled value's instant names", () => {
    const html = renderTimePicker({
      timeZone: "Europe/Berlin",
      range: {
        from: "2026-10-25T01:00",
        to: "2026-10-25T02:30",
        fromInstant: "2026-10-24T23:00:00.000Z",
        toInstant: "2026-10-25T01:30:00.000Z",
      },
    })

    expect(radioTag(html, "date-range-to-later")).toContain("checked")
    expect(radioTag(html, "date-range-to-earlier")).not.toContain("checked")
  })

  it("keeps apply disabled when the chosen passes put from after to", () => {
    // Both strings read 02:30 … 02:45, in order; the instants say from is the second pass and to
    // the first, forty-five minutes earlier.
    const html = renderTimePicker({
      timeZone: "Europe/Berlin",
      range: {
        from: "2026-10-25T02:30",
        to: "2026-10-25T02:45",
        fromInstant: "2026-10-25T01:30:00.000Z",
        toInstant: "2026-10-25T00:45:00.000Z",
      },
    })

    expect(applyDisabled(html)).toBe(true)
  })

  it("enables apply for first-pass 02:50 through second-pass 02:10, strings out of order", () => {
    const html = renderTimePicker({
      timeZone: "Europe/Berlin",
      range: {
        from: "2026-10-25T02:50",
        to: "2026-10-25T02:10",
        fromInstant: "2026-10-25T00:50:00.000Z",
        toInstant: "2026-10-25T01:10:00.000Z",
      },
    })

    expect(applyDisabled(html)).toBe(false)
  })

  it("says what a skipped time is read as, and still lets it be applied", () => {
    const html = renderTimePicker({
      timeZone: "Europe/Berlin",
      range: { from: "2026-03-29T02:30", to: "2026-03-29T04:00" },
    })

    expect(html).toContain('data-e2e="date-range-from-skipped"')
    expect(html).toContain("The clocks skip this time that day, so we'll use 2026-03-29 03:30.")
    expect(html).not.toContain("date-range-from-occurrence")
    expect(applyDisabled(html)).toBe(false)
  })

  it("says nothing about an ordinary time", () => {
    const html = renderTimePicker({
      timeZone: "Europe/Berlin",
      range: { from: "2026-08-01T09:00", to: "2026-08-01T18:00" },
    })

    expect(html).not.toContain("-occurrence")
    expect(html).not.toContain("-skipped")
  })

  it("overrides every new string through labels", () => {
    const repeated = renderTimePicker({
      timeZone: "Europe/Berlin",
      range: { from: "2026-10-25T01:00", to: "2026-10-25T02:30" },
      labels: {
        repeatedTime: "Zweimal",
        earlierOccurrence: "Sommerzeit",
        laterOccurrence: "Winterzeit",
      },
    })
    const skipped = renderTimePicker({
      timeZone: "Europe/Berlin",
      range: { from: "2026-03-29T02:30", to: "2026-03-29T04:00" },
      labels: { skippedTime: (readsAs) => `Gilt als ${readsAs}` },
    })

    expect(repeated).toContain("Zweimal")
    expect(repeated).toContain("Sommerzeit (UTC+02:00)")
    expect(repeated).toContain("Winterzeit (UTC+01:00)")
    expect(repeated).not.toContain("clocks go back")
    expect(skipped).toContain("Gilt als 2026-03-29T03:30")
    expect(skipped).not.toContain("clocks skip")
  })

  it("renders nothing new in day mode", () => {
    const html = renderPicker({ range: { from: "2026-10-25", to: "2026-10-25" } })

    expect(html).not.toContain("-occurrence")
    expect(html).not.toContain("-skipped")
  })
})

/** An attribute of the first element carrying `data-e2e="<hook>"`, or `undefined` without one. */
function attributeOf(html: string, hook: string, name: string): string | undefined {
  const tag = html.match(new RegExp(`<[a-z]+[^>]*data-e2e="${hook}"[^>]*>`))?.[0] ?? ""
  if (tag === "") throw new Error(`no element with data-e2e="${hook}"`)
  return tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]
}

/** The id of the element carrying `data-e2e="<hook>"`. */
function idOf(html: string, hook: string): string {
  const id = attributeOf(html, hook, "id")
  if (id === undefined) throw new Error(`data-e2e="${hook}" has no id`)
  return id
}

/** The text of the element with id `id`, tags stripped. */
function textOfId(html: string, id: string): string {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const match = html.match(new RegExp(`<([a-z]+)[^>]*\\sid="${escaped}"[^>]*>([\\s\\S]*?)</\\1>`))
  return (match?.[2] ?? "").replace(/<[^>]+>/g, "").trim()
}

describe("DateRangePicker, withTime, notes tied to their fields (#264 review)", () => {
  it("points a field's aria-describedby at its skipped-time note", () => {
    const html = renderTimePicker({
      timeZone: "Europe/Berlin",
      range: { from: "2026-03-29T02:30", to: "2026-03-29T04:00" },
    })

    expect(attributeOf(html, "date-range-from", "aria-describedby"))
      .toBe(idOf(html, "date-range-from-skipped"))
    expect(attributeOf(html, "date-range-to", "aria-describedby")).toBeUndefined()
  })

  it("points a field's aria-describedby at its choice of pass", () => {
    const html = renderTimePicker({
      timeZone: "Europe/Berlin",
      range: { from: "2026-10-25T02:30", to: "2026-10-25T02:45" },
    })

    expect(attributeOf(html, "date-range-from", "aria-describedby"))
      .toBe(idOf(html, "date-range-from-occurrence"))
    expect(attributeOf(html, "date-range-to", "aria-describedby"))
      .toBe(idOf(html, "date-range-to-occurrence"))
  })

  it("names each choice of pass after its own field, so the two groups differ", () => {
    const html = renderTimePicker({
      timeZone: "Europe/Berlin",
      range: { from: "2026-10-25T02:30", to: "2026-10-25T02:45" },
    })
    const nameOf = (hook: string) =>
      (attributeOf(html, hook, "aria-labelledby") ?? "").split(" ").map((id) => textOfId(html, id))
        .join(" ")

    expect(nameOf("date-range-from-occurrence")).toBe("From This time happens twice that day")
    expect(nameOf("date-range-to-occurrence")).toBe("To This time happens twice that day")
  })

  it("adds no aria-describedby to an ordinary field, nor in day mode", () => {
    const timed = renderTimePicker({
      timeZone: "Europe/Berlin",
      range: { from: "2026-08-01T09:00", to: "2026-08-01T18:00" },
    })
    const day = renderPicker({ range: { from: "2026-03-29", to: "2026-03-29" } })

    expect(timed).not.toContain("aria-describedby")
    expect(day).not.toContain("aria-describedby")
  })

  it("says why Apply is off when a skipped From is read past To, and ties that to both", () => {
    // 02:30 is read as 03:30, which is after 03:10.
    const html = renderTimePicker({
      timeZone: "Europe/Berlin",
      range: { from: "2026-03-29T02:30", to: "2026-03-29T03:10" },
    })
    const orderId = idOf(html, "date-range-order")

    expect(applyDisabled(html)).toBe(true)
    expect(textOfId(html, orderId)).toBe(
      "The From date is after the To date. Change one of them to apply.",
    )
    expect(attributeOf(html, "date-range-apply", "aria-describedby")).toBe(orderId)
    expect(attributeOf(html, "date-range-from", "aria-describedby"))
      .toBe(`${idOf(html, "date-range-from-skipped")} ${orderId}`)
    expect(attributeOf(html, "date-range-to", "aria-describedby")).toBe(orderId)
  })

  it("overrides the order note through labels.outOfOrder", () => {
    const html = renderTimePicker({
      timeZone: "Europe/Berlin",
      range: { from: "2026-08-01T18:00", to: "2026-08-01T09:00" },
      labels: { outOfOrder: "Von liegt nach Bis." },
    })

    expect(html).toContain("Von liegt nach Bis.")
    expect(html).not.toContain("From comes after To")
  })

  it("shows no order note while an end is incomplete, or the range is in order", () => {
    expect(renderTimePicker({ range: { from: "2026-08-01T18:00", to: "" } }))
      .not.toContain("date-range-order")
    expect(
      renderTimePicker({ range: { from: "2026-08-01T09:00", to: "2026-08-01T18:00" } }),
    ).not.toContain("date-range-order")
  })
})

describe("DateRangePicker, withTime, one radio group per field (#264 review 2)", () => {
  it("gives each field's two radios one name, different from the other field's", () => {
    const html = renderTimePicker({
      timeZone: "Europe/Berlin",
      range: { from: "2026-10-25T02:30", to: "2026-10-25T02:45" },
    })
    const nameOf = (hook: string) => attributeOf(html, hook, "name")
    const fromName = nameOf("date-range-from-earlier")
    const toName = nameOf("date-range-to-earlier")

    expect(fromName).toBeTruthy()
    expect(toName).toBeTruthy()
    expect(nameOf("date-range-from-later")).toBe(fromName)
    expect(nameOf("date-range-to-later")).toBe(toName)
    expect(fromName).not.toBe(toName)
  })
})

describe("DateRangePicker, triggerClass", () => {
  /** The trigger's `class` attribute. */
  const triggerClassOf = (html: string) => triggerOf(html)[0].match(/class="([^"]*)"/)?.[1] ?? ""

  it("merges triggerClass into the trigger after its defaults, and not into the root", () => {
    const html = renderPicker({ triggerClass: "h-11 min-w-0" })
    const classes = triggerClassOf(html).split(" ")
    expect(classes).toContain("h-11")
    expect(classes).toContain("min-w-0")
    expect(classes).not.toContain("min-w-48")
    expect(classes).toContain("justify-between!")
    expect(html.slice(0, html.indexOf("<button"))).not.toContain("h-11")
  })

  it("draws the default trigger classes alone without triggerClass", () => {
    const classes = triggerClassOf(renderPicker()).split(" ")
    expect(classes).toContain("min-w-48")
    expect(classes).not.toContain("h-11")
    expect(classes).not.toContain("min-w-0")
  })
})
