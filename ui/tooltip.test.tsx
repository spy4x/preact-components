import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { Tooltip, type TooltipPlacement } from "./tooltip.tsx"
import { hidesHint } from "./tooltip-core.tsx"

/**
 * What a rendered string can and cannot say about this component.
 *
 * These tests render to markup, so they reach the wiring — which element is described, which one
 * may carry a name, where the surface is anchored, and where its bridge to the trigger is. They
 * reach none of the behaviour: the Escape press that dismisses a hint, the pointer that keeps one
 * up, and the same-task race a listener attached only after a render used to lose (`#252`) all
 * need a browser, and are proven in `pages/checks/ui.ts` and `pages/e2e/ui.spec.ts` instead.
 */

/** The `id` of the element carrying `role="tooltip"`, read back from rendered markup. */
function tooltipId(html: string): string {
  const match = html.match(/id="([^"]+)" role="tooltip"/)
  if (!match) throw new Error(`no tooltip surface in: ${html}`)
  return match[1]
}

/** The rendered `role="tooltip"` surface, attributes and content included. */
function tooltipSurface(html: string): string {
  const start = html.indexOf('role="tooltip"')
  if (start === -1) throw new Error(`no tooltip surface in: ${html}`)
  return html.slice(start)
}

describe("Tooltip", () => {
  it("describes the trigger with the tooltip it renders", () => {
    const html = render(
      <Tooltip ariaLabel="Copy API key" content="Copies it to the clipboard">key</Tooltip>,
    )
    const id = tooltipId(html)

    expect(html).toContain(`aria-describedby="${id}"`)
    expect(html).toContain(`id="${id}" role="tooltip"`)
  })

  it("carries the tooltip id on exactly one element", () => {
    const html = render(<Tooltip ariaLabel="Copy API key" content="Copies it">key</Tooltip>)
    const id = tooltipId(html)

    expect(html.split(`id="${id}"`)).toHaveLength(2)
    expect(html.split(`aria-describedby="${id}"`)).toHaveLength(2)
  })

  it("hangs the name and the description on a button, an element that may carry both", () => {
    const html = render(<Tooltip ariaLabel="Copy API key" content="Copies it">key</Tooltip>)

    // The defect this pins: the name and the description used to sit on a `<span tabindex="0">`
    // with no role, and `aria-label` on a role-less element is not guaranteed to reach the
    // accessibility tree at all — so the trigger could announce as nothing, described by nothing.
    expect(html.startsWith('<button type="button"')).toBe(true)
    expect(html).toContain('aria-label="Copy API key"')
    expect(html).toContain("aria-describedby=")
    expect(html).not.toContain("tabindex")
  })

  it("keeps its own accessible name, so the tooltip stays supplementary", () => {
    const html = render(<Tooltip ariaLabel="Copy API key" content="Copies it">key</Tooltip>)

    expect(html).toContain('aria-label="Copy API key"')
    expect(html).not.toContain("aria-labelledby")
    // The described target is a sibling of the trigger content, never inside it: the trigger's
    // name cannot be computed from the tooltip.
    expect(html).toContain(">key<span id=")
  })

  it("still takes the trigger's name from the deprecated label", () => {
    const html = render(<Tooltip label="Copy API key" content="Copies it">key</Tooltip>)

    expect(html).toContain('aria-label="Copy API key"')
  })

  it("does not type-check without a name for the trigger", () => {
    // @ts-expect-error: a trigger needs `ariaLabel` (or the deprecated `label`).
    const nameless = <Tooltip content="Copies it">key</Tooltip>
    expect(nameless).toBeDefined()
  })

  it("renders the tooltip text outside the trigger's own content", () => {
    const html = render(
      <Tooltip ariaLabel="Retry" content="Retries the last sync">
        <span data-e2e="icon">x</span>
      </Tooltip>,
    )

    expect(html).toContain('data-e2e="icon">x</span><span id=')
    expect(html).toContain("Retries the last sync")
  })

  it("uses a native button as the default tab stop", () => {
    const html = render(<Tooltip ariaLabel="Retry" content="Retries">x</Tooltip>)

    // A `<button>` is a tab stop of its own, so the wrapper needs no `tabindex` to be reachable.
    expect(html).toContain('<button type="button"')
  })

  it("reveals only for its own trigger, never for a caller's group around it", () => {
    for (const focusable of [true, false]) {
      const html = render(
        <Tooltip ariaLabel="Retry" content="Retries" focusable={focusable}>x</Tooltip>,
      )
      // A named group: an unnamed `group-hover:` matches a hover on any ancestor `.group`.
      expect(html).toContain("group/tooltip")
      expect(html).not.toMatch(/\bgroup-(hover|focus-within):/)
    }
  })

  it("starts with the surface hidden, and marks no hint as dismissed", () => {
    const html = render(<Tooltip ariaLabel="Retry" content="Retries">x</Tooltip>)
    const surface = tooltipSurface(html)

    expect(surface).toContain("opacity-0")
    // Not the `hidden` utility: a display:none surface leaves the accessibility tree, so
    // aria-describedby would resolve to nothing. The `hidden` *attribute* is what Escape adds, and
    // a freshly rendered hint has not been dismissed, so it carries neither.
    expect(surface).toContain("invisible")
    expect(surface.match(/class="([^"]*)"/)?.[1].split(" ")).not.toContain("hidden")
    expect(surface.startsWith('role="tooltip" hidden')).toBe(false)
  })

  it("lets the pointer rest on the surface, so the hint can be read", () => {
    const html = render(<Tooltip ariaLabel="Retry" content="Retries">x</Tooltip>)

    // `pointer-events-none` made the hint vanish the moment the pointer reached it, and reading a
    // hint by pointing at it is how anyone magnifying the screen reads one at all.
    expect(html).not.toContain("pointer-events-none")
  })

  it("bridges the gap to the trigger with padding rather than a margin", () => {
    // A margin is dead space: crossing it leaves the trigger's wrapper, so the hint is gone before
    // the pointer arrives. The padding belongs to the surface, so the two boxes touch.
    const bridges: Record<TooltipPlacement, string> = {
      top: "pb-2",
      end: "ps-2",
      bottom: "pt-2",
      start: "pe-2",
      right: "ps-2",
      left: "pe-2",
    }
    for (const [placement, bridge] of Object.entries(bridges)) {
      const html = render(
        <Tooltip ariaLabel="a" content="c" placement={placement as TooltipPlacement}>x</Tooltip>,
      )
      const surface = tooltipSurface(html)

      expect(surface, `${placement} bridges the gap with ${bridge}`).toContain(bridge)
      expect(surface.match(/class="([^"]*)"/)?.[1]).not.toMatch(/\bm[btlrse]-\d/)
    }
  })

  it("paints the inner bubble with an inset edge only in dark mode", () => {
    const html = render(<Tooltip ariaLabel="Retry" content="Retries">x</Tooltip>)
    const surface = tooltipSurface(html)
    const surfaceClasses = surface.match(/class="([^"]*)"/)?.[1] ?? ""

    // The surface is the hoverable box; the bubble is what a reader sees. Keeping the background
    // off the surface is what stops the bridge painting a slab of background across the gap.
    expect(surfaceClasses).not.toContain("bg-foreground")
    expect(surface).toContain('<span class="block rounded-md bg-foreground')
    expect(surface).toContain("dark:bg-hover dark:text-foreground")
    const bubble = surface.match(/<span class="([^"]*)">Retries/)?.[1].split(" ")
    expect(bubble).toContain("dark:inset-ring")
    expect(bubble).toContain("dark:inset-ring-[color:var(--color-muted-foreground)]")
    expect(bubble).not.toContain("inset-ring")
    expect(bubble).not.toContain("dark:border")
    expect(bubble).not.toContain("border")
    expect(surface).toContain(">Retries</span>")
  })

  it("never traps focus: the surface is not focusable", () => {
    const html = render(<Tooltip ariaLabel="Retry" content="Retries">x</Tooltip>)
    const surface = html.slice(html.indexOf('role="tooltip"'))

    expect(surface).not.toContain("tabindex")
  })

  it("groups an interactive trigger instead of nesting a button inside a button", () => {
    const html = render(
      <Tooltip ariaLabel="Retry" content="Retries" focusable={false}>
        <button type="button">Retry</button>
      </Tooltip>,
    )

    // One tab stop for one control, and `role="group"` so the name still lands on an element the
    // accessibility tree keeps.
    expect(html.startsWith('<span role="group"')).toBe(true)
    expect(html).not.toContain("tabindex")
    expect(html.match(/<button/g)).toHaveLength(1)
    expect(html).toContain('aria-label="Retry"')
  })

  it("leaves the description off the group, for the control inside it to carry", () => {
    const html = render(
      <Tooltip ariaLabel="Retry" content="Retries" focusable={false}>
        <button type="button">Retry</button>
      </Tooltip>,
    )

    // An effect hangs it on the button after hydration; `pages/e2e/ui.spec.ts` proves that part.
    expect(html).not.toContain("aria-describedby=")
  })

  it("anchors above the trigger by default", () => {
    const html = render(<Tooltip ariaLabel="Retry" content="Retries">x</Tooltip>)

    expect(html).toContain(
      "bottom-full start-1/2 -translate-x-1/2 [&amp;:dir(rtl)]:translate-x-1/2",
    )
  })

  it("anchors to each requested side, by the line's start and end", () => {
    const end = "top-1/2 start-full -translate-y-1/2 ps-2"
    const start = "top-1/2 end-full -translate-y-1/2 pe-2"
    expect(render(<Tooltip ariaLabel="a" content="c" placement="end">x</Tooltip>)).toContain(end)
    expect(render(<Tooltip ariaLabel="a" content="c" placement="bottom">x</Tooltip>))
      .toContain("top-full start-1/2 -translate-x-1/2 [&amp;:dir(rtl)]:translate-x-1/2 pt-2")
    expect(render(<Tooltip ariaLabel="a" content="c" placement="start">x</Tooltip>)).toContain(
      start,
    )
  })

  it("treats right and left as the old names of end and start", () => {
    expect(render(<Tooltip ariaLabel="a" content="c" placement="right">x</Tooltip>))
      .toContain("top-1/2 start-full -translate-y-1/2 ps-2")
    expect(render(<Tooltip ariaLabel="a" content="c" placement="left">x</Tooltip>))
      .toContain("top-1/2 end-full -translate-y-1/2 pe-2")
  })

  it("positions the wrapper so the surface has an anchor", () => {
    const html = render(<Tooltip ariaLabel="a" content="c">x</Tooltip>)

    expect(html).toContain("relative inline-flex")
    expect(html).toContain("absolute z-50")
  })

  it("appends caller classes to wrapper and surface", () => {
    const html = render(
      <Tooltip ariaLabel="a" content="c" class="ml-2" contentClass="max-w-sm">x</Tooltip>,
    )

    expect(html).toContain("ml-2")
    expect(html).toContain("max-w-sm")
  })

  it("drops a default class that a caller's class conflicts with", () => {
    const html = render(<Tooltip ariaLabel="a" content="c" contentClass="max-w-sm">x</Tooltip>)

    expect(html).toContain("max-w-sm")
    expect(html).not.toContain("max-w-xs")
  })
})

/**
 * The decision behind each Escape: whether this press hides the hint, which is also whether the
 * trigger stops it. Whether the stop keeps a real `Modal` open is proven in
 * `pages/e2e/ui/modal.spec.ts`.
 */
describe("hidesHint", () => {
  const escape = { key: "Escape", isComposing: false, keyCode: 27 }

  it("hides a shown hint on Escape, so the trigger claims that press", () => {
    expect(hidesHint(escape, true)).toBe(true)
  })

  it("leaves an Escape alone once the hint is already gone, so it reaches the dialog", () => {
    expect(hidesHint(escape, false)).toBe(false)
  })

  it("leaves an Escape the input method takes alone, however the hint stands", () => {
    expect(hidesHint({ ...escape, isComposing: true }, true)).toBe(false)
    expect(hidesHint({ ...escape, keyCode: 229 }, true)).toBe(false)
  })

  it("ignores every key but Escape", () => {
    expect(hidesHint({ key: "Enter", isComposing: false, keyCode: 13 }, true)).toBe(false)
  })
})
