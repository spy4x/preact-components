import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { VNode } from "preact"
import { render } from "preact-render-to-string"
import { ToggleSwitch } from "./toggle-switch.tsx"

describe("ToggleSwitch", () => {
  it("reports its state as a switch", () => {
    const on = render(<ToggleSwitch value onChange={() => {}} />)
    const off = render(<ToggleSwitch value={false} onChange={() => {}} />)

    expect(on).toContain('role="switch"')
    expect(on).toContain('aria-checked="true"')
    expect(off).toContain('aria-checked="false"')
  })

  it("uses the strong border colour for the off track and the selected fill for on", () => {
    expect(render(<ToggleSwitch value onChange={() => {}} />)).toMatch(/[" ]bg-selected[" ]/)
    expect(render(<ToggleSwitch value={false} onChange={() => {}} />)).toContain(
      "bg-[var(--color-border-strong,oklch(0.64_0.025_264.364))]",
    )
  })

  it("slides the knob by state", () => {
    expect(render(<ToggleSwitch value onChange={() => {}} />)).toContain("translate-x-5")
    expect(render(<ToggleSwitch value={false} onChange={() => {}} />)).toContain("translate-x-0")
  })

  it("uses the post-Tailwind-3.4 shrink utility", () => {
    const html = render(<ToggleSwitch value onChange={() => {}} />)

    expect(html).toContain("shrink-0")
    expect(html).not.toContain("flex-shrink-0")
  })

  it("uses the shadow-raised utility instead of the removed bare shadow", () => {
    const html = render(<ToggleSwitch value onChange={() => {}} />)

    expect(html).toContain("shadow-raised")
  })

  it("darkens the knob of an on switch in dark mode and keeps an off one light", () => {
    const on = knobClass(render(<ToggleSwitch value onChange={() => {}} />))
    const off = knobClass(render(<ToggleSwitch value={false} onChange={() => {}} />))

    expect(on).toContain("bg-surface")
    expect(on).toContain(
      "dark:bg-[var(--color-selected-foreground,var(--color-accent-foreground))]",
    )
    expect(on).not.toContain("dark:bg-foreground")
    expect(off).toContain("bg-surface")
    expect(off).toContain("dark:bg-foreground")
    expect(off).not.toContain("selected-foreground")
  })

  it("widens the tap area to 44 px on a phone and 36 px from sm without growing the track", () => {
    const html = render(<ToggleSwitch value onChange={() => {}} />)

    expect(html).toContain("h-6")
    expect(html).toMatch(/[" ]before:-inset-y-3[" ]/)
    expect(html).toMatch(/[" ]sm:before:-inset-y-2[" ]/)
  })

  it("hides the knob from assistive tech", () => {
    expect(render(<ToggleSwitch value onChange={() => {}} />)).toContain('aria-hidden="true"')
  })

  it("names the switch with ariaLabel", () => {
    expect(render(<ToggleSwitch value onChange={() => {}} ariaLabel="Archive" />))
      .toContain('aria-label="Archive"')
  })

  it("renders a disabled switch", () => {
    const html = render(<ToggleSwitch value onChange={() => {}} disabled />)

    expect(html).toContain("disabled")
    expect(html).toContain("disabled:cursor-not-allowed")
  })

  it("refuses to report a toggle while disabled", () => {
    // A disabled `<button>` does not fire `onClick` in a browser, so this guards every path that does
    // not go through hit testing: a programmatic `click()`, a synthesised activation, or a wrapper
    // that composed the handler. Without it, `disabled` is decoration and a caller forwarding
    // `onChange` into a store flips the value anyway. The handler is invoked on the returned vnode
    // because `preact-render-to-string` emits no handlers at all.
    const seen: boolean[] = []
    const disabled = ToggleSwitch({
      value: true,
      disabled: true,
      onChange: (next) => seen.push(next),
    }) as VNode

    onClickOf(disabled)()

    expect(seen).toEqual([])
  })

  it("reports a toggle while enabled", () => {
    // The companion to the latch: a guard that refuses everything would pass the test above.
    const seen: boolean[] = []
    const enabled = ToggleSwitch({
      value: true,
      onChange: (next) => seen.push(next),
    }) as VNode

    onClickOf(enabled)()

    expect(seen).toEqual([false])
  })

  it("still reports through the deprecated onToggle", () => {
    const seen: boolean[] = []
    const legacy = ToggleSwitch({ value: false, onToggle: (next) => seen.push(next) }) as VNode

    onClickOf(legacy)()

    expect(seen).toEqual([true])
  })

  it("refuses onChange with onToggle, and calls onChange when an untyped caller passes both", () => {
    const seen: string[] = []
    // @ts-expect-error: the value port is `onChange` or the deprecated `onToggle`, never both.
    const both = ToggleSwitch({
      value: false,
      onChange: () => seen.push("onChange"),
      onToggle: () => seen.push("onToggle"),
    }) as VNode

    onClickOf(both)()

    expect(seen).toEqual(["onChange"])
  })

  it("still takes its name from the deprecated label, and prefers ariaLabel", () => {
    expect(render(<ToggleSwitch value onChange={() => {}} label="Archive" />))
      .toContain('aria-label="Archive"')
    expect(render(<ToggleSwitch value onChange={() => {}} label="Old" ariaLabel="New" />))
      .toContain('aria-label="New"')
  })

  it("defaults to type button so it never submits a form", () => {
    expect(render(<ToggleSwitch value onChange={() => {}} />)).toContain('type="button"')
  })

  it("posts on under its name while on, through a hidden input beside the button", () => {
    const html = render(<ToggleSwitch value name="x" onChange={() => {}} />)
    const inputs = hiddenInputs(html)

    expect(inputs).toHaveLength(1)
    expect(inputs[0]).toContain('name="x"')
    expect(inputs[0]).toContain('value="on"')
    expect(inputs[0]).not.toContain("disabled")
    // A sibling, never a child: an input inside a `<button>` is invalid markup.
    expect(html).toMatch(/<\/button><input\b/)
  })

  it("posts nothing while off, as an unchecked checkbox does", () => {
    expect(hiddenInputs(render(<ToggleSwitch value={false} name="x" onChange={() => {}} />)))
      .toEqual([])
  })

  it("posts nothing while disabled, as a disabled checkbox does", () => {
    expect(hiddenInputs(render(<ToggleSwitch value disabled name="x" onChange={() => {}} />)))
      .toEqual([])
  })

  it("posts nothing without a name", () => {
    expect(hiddenInputs(render(<ToggleSwitch value onChange={() => {}} />))).toEqual([])
  })

  it("shows on and off state in forced colours and stops transitions under reduced motion", () => {
    const onHtml = render(<ToggleSwitch value onChange={() => {}} />)
    const offHtml = render(<ToggleSwitch value={false} onChange={() => {}} />)
    const onTrack = onHtml.match(/<button[^>]*class="([^"]*)"/)?.[1] ?? ""
    const offTrack = offHtml.match(/<button[^>]*class="([^"]*)"/)?.[1] ?? ""
    const onKnob = knobClass(onHtml)
    const offKnob = knobClass(offHtml)

    expect(onTrack).toContain("motion-reduce:transition-none")
    expect(offTrack).toContain("motion-reduce:transition-none")
    expect(onKnob).toContain("motion-reduce:transition-none")
    expect(offKnob).toContain("motion-reduce:transition-none")

    expect(onTrack).toContain("forced-colors:forced-color-adjust-none")
    expect(onTrack).toContain("forced-colors:bg-[Highlight]")
    expect(onTrack).toContain("forced-colors:border-[Highlight]")
    expect(onTrack).toContain("forced-colors:focus-visible:outline-[CanvasText]")
    expect(offTrack).toContain("forced-colors:forced-color-adjust-none")
    expect(offTrack).toContain("forced-colors:border-[ButtonText]")
    expect(offTrack).toContain("forced-colors:bg-[ButtonFace]")
    expect(offTrack).not.toContain("forced-colors:bg-[Highlight]")

    expect(onKnob).toContain("forced-colors:bg-[HighlightText]")
    expect(onKnob).not.toContain("forced-colors:bg-[ButtonText]")
    expect(offKnob).toContain("forced-colors:bg-[ButtonText]")
    expect(offKnob).not.toContain("forced-colors:bg-[HighlightText]")
  })
})

/**
 * The hidden inputs in a rendered switch.
 *
 * @param html The switch rendered to a string.
 * @returns Each `<input type="hidden" …>` opening tag, in document order; empty when there is none.
 */
function hiddenInputs(html: string): string[] {
  return [...html.matchAll(/<input\b[^>]*type="hidden"[^>]*>/g)].map((match) => match[0])
}

/**
 * The click handler the switch put on its `<button>`.
 *
 * @param vnode The element `ToggleSwitch` returned.
 * @returns The handler, ready to invoke.
 * @throws When there is no handler, so a switch that lost its click cannot pass as a silent one.
 */
function onClickOf(vnode: VNode): () => void {
  const handler = (vnode.props as { onClick?: () => void }).onClick
  if (handler === undefined) throw new TypeError("the switch has no click handler")
  return handler
}

/**
 * The knob's class list in a rendered switch.
 *
 * @param html The switch rendered to a string.
 * @returns The `class` of the `<span>` inside the button.
 * @throws When there is no knob, so a missing one cannot pass as a knob without the class.
 */
function knobClass(html: string): string {
  const knob = html.match(/<span[^>]*class="([^"]*)"/)?.[1]
  if (knob === undefined) throw new TypeError("the switch has no knob")
  return knob
}
