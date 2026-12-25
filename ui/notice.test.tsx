import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { IconExclamationCircle } from "@spy4x/preact-icons"
import { Notice, type NoticeTone } from "./notice.tsx"

/** The root element's opening tag, where the role, the tone classes and caller attributes sit. */
function rootTag(html: string): string {
  return html.slice(0, html.indexOf(">") + 1)
}

describe("Notice", () => {
  it("renders nothing without a title, a body or an action", () => {
    expect(render(<Notice />)).toBe("")
    expect(render(<Notice keepRegion={false} />)).toBe("")
    const empty = ""
    expect(render(<Notice tone="warning">{empty}</Notice>)).toBe("")
    expect(render(<Notice>{null}</Notice>)).toBe("")
  })

  it("keeps an empty polite live region when keepRegion is set", () => {
    const emptyValues = [undefined, null, false, "", [], [[], null, false]]
    for (const value of emptyValues) {
      expect(render(<Notice keepRegion>{value}</Notice>)).toBe(
        '<div role="status" aria-live="polite" aria-atomic="true" class="sr-only"></div>',
      )
      expect(render(<Notice keepRegion action={value} />)).toBe(
        '<div role="status" aria-live="polite" aria-atomic="true" class="sr-only"></div>',
      )
    }
  })

  it("keeps an empty assertive alert region when keepRegion and urgent are set", () => {
    for (const live of [true, false]) {
      expect(render(<Notice keepRegion urgent live={live} />)).toBe(
        '<div role="alert" aria-live="assertive" aria-atomic="true" class="sr-only"></div>',
      )
    }
  })

  it("renders nothing when empty with keepRegion and live={false} unless urgent", () => {
    expect(render(<Notice keepRegion live={false} />)).toBe("")
    expect(render(<Notice keepRegion live={false} urgent={false} />)).toBe("")
  })

  it("renders only sr-only with no glyph, action or close button while empty", () => {
    const html = render(
      <Notice keepRegion tone="warning" class="mb-4" onDismiss={() => {}} />,
    )

    expect(html).toBe(
      '<div role="status" aria-live="polite" aria-atomic="true" class="sr-only"></div>',
    )
    expect(html).not.toContain("<svg")
    expect(html).not.toContain("<button")
  })

  it("passes caller attributes and keeps its own live attributes in both states", () => {
    const attrs = {
      role: "note",
      "aria-live": "off",
      "aria-atomic": "false",
    } as Record<string, string>

    for (const body of [null, "Saved"]) {
      const root = rootTag(
        render(
          <Notice
            keepRegion
            id="notice"
            data-e2e="late-notice"
            data-kind="save"
            {...attrs}
          >
            {body}
          </Notice>,
        ),
      )
      expect(root).toContain('id="notice"')
      expect(root).toContain('data-e2e="late-notice"')
      expect(root).toContain('data-kind="save"')
      expect(root).toContain('role="status"')
      expect(root).toContain('aria-live="polite"')
      expect(root).toContain('aria-atomic="true"')
      expect(root).not.toContain('role="note"')
      expect(root).not.toContain('aria-live="off"')
      expect(root).not.toContain('aria-atomic="false"')
    }
  })

  it("renders nothing for a body that is an empty list", () => {
    const rows: string[] = []
    expect(render(<Notice>{rows.map((row) => <p key={row}>{row}</p>)}</Notice>)).toBe("")
    expect(render(<Notice>{[[], null, false]}</Notice>)).toBe("")
  })

  it("renders nothing for an action that is an empty list", () => {
    expect(render(<Notice action={[]} />)).toBe("")
    expect(render(<Notice action={[null, false]} />)).toBe("")
    expect(render(<Notice title="Trial ends soon" action={[]} />)).not.toContain(
      '<div class="shrink-0',
    )
  })

  it("renders a body list that holds an item", () => {
    expect(render(<Notice>{[null, <p key="plan">Plan ends</p>]}</Notice>)).toContain(
      "<p>Plan ends</p>",
    )
  })

  it("announces itself politely as a status by default", () => {
    const root = rootTag(render(<Notice title="Trial ends soon" />))

    expect(root).toContain('role="status"')
    expect(root).toContain('aria-live="polite"')
    expect(root).toContain('aria-atomic="true"')
    expect(root).not.toContain('role="alert"')
  })

  it("renders no live region when it is not live, unless urgent", () => {
    const attrs = {
      role: "note",
      "aria-live": "off",
      "aria-atomic": "false",
    } as Record<string, string>
    const notLive = rootTag(render(<Notice live={false} title="Public demo" />))
    expect(notLive).not.toContain("role=")
    expect(notLive).not.toContain("aria-live=")
    expect(notLive).not.toContain("aria-atomic=")

    const notLiveSpread = rootTag(render(<Notice live={false} title="Public demo" {...attrs} />))
    expect(notLiveSpread).not.toContain("role=")
    expect(notLiveSpread).not.toContain("aria-live=")
    expect(notLiveSpread).not.toContain("aria-atomic=")

    const urgentRoot = rootTag(render(<Notice live={false} urgent title="Payment failed" />))
    expect(urgentRoot).toContain('role="alert"')
    expect(urgentRoot).toContain('aria-live="assertive"')
    expect(urgentRoot).toContain('aria-atomic="true"')
  })

  it("announces itself as an alert only when urgent", () => {
    const root = rootTag(render(<Notice urgent title="Payment failed" />))

    expect(root).toContain('role="alert"')
    expect(root).toContain('aria-live="assertive"')
    expect(root).toContain('aria-atomic="true"')
    expect(root).not.toContain('role="status"')
  })

  it("draws each tone with its own theme token, never a fixed palette colour", () => {
    const tones: Record<NoticeTone, string> = {
      info: "border-info bg-info-soft",
      warning: "border-warning bg-warning-soft",
      success: "border-success bg-success-soft",
      danger: "border-danger bg-danger-soft",
    }
    for (const [tone, classes] of Object.entries(tones) as [NoticeTone, string][]) {
      const html = render(<Notice tone={tone} title="Heads up" />)
      expect(rootTag(html)).toContain(classes)
      expect(html).toContain(`text-${tone}`)
      expect(html).not.toMatch(/(amber|orange|green|blue|red)-\d/)
    }
  })

  it("defaults to the info tone", () => {
    expect(rootTag(render(<Notice title="Heads up" />))).toContain("border-info bg-info-soft")
  })

  it("shows a different glyph per tone, hidden from assistive tech", () => {
    const glyphs = (["info", "warning", "success", "danger"] as const).map((tone) => {
      const html = render(<Notice tone={tone} title="Heads up" />)
      const svg = html.match(/<svg[^>]*>.*?<\/svg>/)?.[0] ?? ""
      expect(svg).toContain('aria-hidden="true"')
      // The drawing alone: the tone's colour class differs even when the glyph is the same.
      return [...svg.matchAll(/ d="([^"]*)"/g)].map(([, d]) => d).join(" ")
    })

    expect(glyphs.every((drawing) => drawing.length > 0)).toBe(true)
    expect(new Set(glyphs).size).toBe(4)
  })

  it("draws the danger tone with an exclamation-circle glyph and foreground text", () => {
    const html = render(<Notice tone="danger" title="Payment failed">Update your card.</Notice>)
    const svg = html.match(/<svg[^>]*>.*?<\/svg>/)?.[0] ?? ""

    expect(rootTag(html)).toContain("border-danger bg-danger-soft")
    expect(rootTag(html)).toContain("text-foreground")
    expect(svg).toContain("text-danger")
    expect(svg).toContain(
      render(<IconExclamationCircle />).match(/ d="([^"]*)"/)?.[1] ??
        "no exclamation-circle drawing",
    )
  })

  it("keeps the danger tone a polite status unless urgent", () => {
    expect(rootTag(render(<Notice tone="danger" title="Payment failed" />))).toContain(
      'role="status"',
    )
    expect(rootTag(render(<Notice tone="danger" urgent title="Payment failed" />))).toContain(
      'role="alert"',
    )
  })

  it("keeps body text in the foreground colour so it reads on every tint", () => {
    const html = render(<Notice tone="warning" title="Plan ends">On 12 October.</Notice>)

    expect(rootTag(html)).toContain("text-foreground")
  })

  it("renders the title as text, not a heading", () => {
    const html = render(<Notice title="Plan ends">On 12 October.</Notice>)

    expect(html).toContain('<p class="font-medium">Plan ends</p>')
    expect(html).not.toMatch(/<h\d/)
  })

  it("renders the body under the title, and alone without one", () => {
    const both = render(<Notice title="Plan ends">On 12 October.</Notice>)
    expect(both.indexOf("Plan ends")).toBeLessThan(both.indexOf("On 12 October."))
    expect(both).toContain('<div class="mt-1">On 12 October.</div>')

    const alone = render(<Notice>On 12 October.</Notice>)
    expect(alone).toContain("<div>On 12 October.</div>")
    expect(alone).not.toContain("font-medium")
  })

  it("renders the caller's action after the text", () => {
    const html = render(
      <Notice title="Plan ends" action={<a href="/billing">Renew</a>}>On 12 October.</Notice>,
    )

    expect(html).toContain('<div class="shrink-0 ps-8 sm:ps-0"><a href="/billing">Renew</a></div>')
    expect(html.indexOf("On 12 October.")).toBeLessThan(html.indexOf("Renew"))
  })

  it("stacks the action under the text on a phone, its start on the text's, beside it from sm", () => {
    const html = render(
      <Notice title="Plan ends" action={<a href="/billing">Renew</a>}>On 12 October.</Notice>,
    )

    expect(rootTag(html)).toMatch(/class="flex flex-col gap-3 [^"]*\bsm:flex-row\b/)
    expect(html).toContain(
      '</div></div><div class="shrink-0 ps-8 sm:ps-0"><a href="/billing">Renew</a></div></div>',
    )
  })

  it("centres the glyph and the text as one group from sm, beside a top-aligned action", () => {
    const html = render(
      <Notice title="Plan ends" action={<a href="/billing">Renew</a>}>On 12 October.</Notice>,
    )

    expect(rootTag(html)).toMatch(/class="[^"]*\bsm:items-start\b/)
    expect(html).toMatch(
      /^<div [^>]*><div class="flex min-w-0 flex-1 items-start gap-3 sm:self-center"><svg /,
    )
  })

  it("keeps the text beside the glyph on one unwrapped row without an action", () => {
    const html = render(<Notice title="Plan ends">On 12 October.</Notice>)

    expect(rootTag(html)).not.toContain("flex-wrap")
    expect(html).toMatch(/^<div [^>]*><div class="flex [^"]*\bitems-start gap-3\b[^"]*"><svg /)
    expect(html).not.toContain('<div class="shrink-0')
  })

  it("renders with an action alone", () => {
    expect(render(<Notice action={<a href="/billing">Renew</a>} />)).toContain("Renew")
  })

  it("renders an action-only notice on one row without an empty text block", () => {
    const emptyBodies = [undefined, null, false, "", []]
    for (const body of emptyBodies) {
      const html = render(
        <Notice
          title={body === undefined ? undefined : ""}
          action={<a href="/billing">Renew</a>}
        >
          {body}
        </Notice>,
      )
      expect(html).not.toContain('<div class="min-w-0 flex-1"></div>')
      expect(html).not.toContain("ps-8")
      expect(html).not.toContain('<div class="shrink-0')
      expect(html).toMatch(
        /^<div [^>]*><div class="flex min-w-0 flex-1 items-center gap-3"><svg /,
      )
      expect(html).toContain('<div class="min-w-0"><a href="/billing">Renew</a></div></div></div>')
    }

    const dismissible = render(
      <Notice action={<a href="/billing">Renew</a>} onDismiss={() => {}} />,
    )
    expect(rootTag(dismissible)).toContain("relative")
    expect(rootTag(dismissible)).toContain("pe-12")
    expect(dismissible).toContain('<button type="button"')
    expect(dismissible).not.toContain('<div class="min-w-0 flex-1"></div>')
    expect(dismissible).not.toContain("ps-8")

    const withRegion = render(
      <Notice keepRegion action={<a href="/billing">Renew</a>} />,
    )
    expect(rootTag(withRegion)).not.toContain("sr-only")
    expect(withRegion).toContain('<div class="min-w-0"><a href="/billing">Renew</a></div>')
    expect(withRegion).not.toContain('<div class="min-w-0 flex-1"></div>')
    expect(withRegion).not.toContain("ps-8")
  })

  it("passes caller attributes to the root and appends a caller class", () => {
    const html = render(
      <Notice
        title="Plan ends"
        id="notice"
        data-e2e="plan-notice"
        data-kind="ending"
        class="mb-4"
      />,
    )
    const root = rootTag(html)

    expect(root).toContain('id="notice"')
    expect(root).toContain('data-e2e="plan-notice"')
    expect(root).toContain('data-kind="ending"')
    expect(root).toContain("mb-4")
  })

  it("keeps its role when a caller passes one in an attribute spread", () => {
    const attrs = { role: "note" } as Record<string, string>
    expect(rootTag(render(<Notice title="Plan ends" {...attrs} />))).toContain('role="status"')
  })

  it("draws no close button unless the caller can dismiss it", () => {
    expect(render(<Notice title="Trial ends soon" />)).not.toContain("<button")
  })

  it("draws a named close button that does not submit a form when it can be dismissed", () => {
    const html = render(<Notice title="Trial ends soon" onDismiss={() => {}} />)

    expect(html).toContain('<button type="button"')
    expect(html).toContain('aria-label="Dismiss"')
    expect(rootTag(html)).toContain("pe-12")
  })

  it("names the close button with the caller's label", () => {
    const html = render(
      <Notice title="Guest account" onDismiss={() => {}} dismissLabel="Hide this message" />,
    )

    expect(html).toContain('aria-label="Hide this message"')
    expect(html).not.toContain('aria-label="Dismiss"')
  })
})
