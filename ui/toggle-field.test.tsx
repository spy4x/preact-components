import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type VNode } from "preact"
import { render } from "preact-render-to-string"
import { ToggleField, type ToggleFieldProps } from "./toggle-field.tsx"
import { ToggleSwitch } from "./toggle-switch.tsx"

const onChange = (_value: boolean) => {}

describe("ToggleField", () => {
  it("names the switch from the label element, since a button takes no for", () => {
    const html = render(
      <ToggleField id="archive" label="Archive projects" value onChange={onChange} />,
    )

    // The pair that makes the association real: the label carries an id, the button points at it.
    expect(html).toContain('id="archive-label"')
    expect(html).toContain('aria-labelledby="archive-label"')
    expect(html).toContain("Archive projects")
    expect(html).not.toContain("aria-label=")
  })

  it("writes no for at the button it labels", () => {
    // A `for` pointing at a `<button>` is not a weaker association, it is a dead one: buttons are
    // not labelable, so nothing activates and some engines log the dangling reference. Issue #67 is
    // the same defect for `Field` + `Checkbox`. The assertion is what stops a later "consistency"
    // pass from reintroducing it.
    const html = render(<ToggleField id="archive" label="Archive" value onChange={onChange} />)

    expect(html).not.toContain("for=")
    expect(html).toContain('aria-labelledby="archive-label"')
  })

  it("activates from the label, because a button gets no activation from a label", () => {
    // The mechanism behind "clicking the label toggles": an `onClick` on the label that flips the
    // value. `preact-render-to-string` drops every event handler — rendered markup cannot show one —
    // so the click is performed here instead, on the vnode the component actually returned. That
    // covers the part a browser cannot: `preventDefault` is what stops a second toggle where an
    // engine does activate the button through the label. The click itself stays browser-only.
    const click = clickLabel(field({ id: "archive", label: "Archive", value: true, onChange }))

    expect(click.labelId).toBe("archive-label")
    expect(click.defaultPrevented).toBe(true)
  })

  it("refuses to toggle a disabled switch from the label", () => {
    // The native attribute keeps a browser from dispatching the click, but nothing keeps a dispatcher
    // from calling the handler: a programmatic click, an assistive tool, or a wrapper that composed
    // the vnode. A disabled control has to be a constraint, not a hint — `onChange` writing through
    // to a store would flip the value behind the user's back. {@link clickLabel}'s fake event refuses
    // a second `preventDefault` and swallows the default action, so this passes only when the handler
    // returns before it reports.
    const seen: boolean[] = []
    const push = (next: boolean) => seen.push(next)

    clickLabel(
      field({ id: "archive", label: "Archive", value: true, disabled: true, onChange: push }),
    )

    expect(seen).toEqual([])
  })

  it("sends the flipped value when the label is activated", () => {
    const seen: boolean[] = []
    const push = (next: boolean) => seen.push(next)

    clickLabel(field({ id: "archive", label: "Archive", value: true, onChange: push }))
    clickLabel(field({ id: "archive", label: "Archive", value: false, onChange: push }))

    expect(seen).toEqual([false, true])
  })

  it("still reports through the deprecated onToggle, from the label and from the switch", () => {
    const seen: boolean[] = []
    const vnode = field({
      id: "archive",
      label: "Archive",
      value: true,
      onToggle: (next) => seen.push(next),
    })

    clickLabel(vnode)
    // The switch is the row's second child; the field hands it the same port.
    const control = childrenOf(childrenOf(vnode)[0])[1]
    if (control.type !== ToggleSwitch) {
      throw new TypeError("the row's second child is not the switch")
    }
    const props = control.props as { onChange?: (v: boolean) => void } | [string, unknown][]
    const port = Array.isArray(props)
      ? props.find(([key]) => key === "onChange")?.[1] as (v: boolean) => void
      : props.onChange
    if (port === undefined) throw new TypeError("the switch got no onChange")
    port(false)

    expect(seen).toEqual([false, false])
  })

  it("refuses onChange with onToggle, and calls onChange when an untyped caller passes both", () => {
    const seen: string[] = []
    // @ts-expect-error: the value port is `onChange` or the deprecated `onToggle`, never both.
    const vnode = field({
      id: "archive",
      label: "Archive",
      value: true,
      onChange: () => seen.push("onChange"),
      onToggle: () => seen.push("onToggle"),
    })

    clickLabel(vnode)

    expect(seen).toEqual(["onChange"])
  })

  it("puts the label id and the switch id on different elements", () => {
    const html = render(<ToggleField id="archive" label="Archive" value onChange={onChange} />)

    expect(html.match(/id="archive"/g)?.length).toBe(1)
    expect(html.match(/id="archive-label"/g)?.length).toBe(1)
  })

  it("links the description through aria-describedby", () => {
    const html = render(
      <ToggleField
        id="archive"
        label="Archive"
        value
        onChange={onChange}
        description="Hidden from the active list"
      />,
    )

    expect(describedIds(html)).toEqual([["archive-hint"]])
    expect(idsIn(html)).toContain("archive-hint")
    expect(html).toContain("Hidden from the active list")
    expect(html).toContain("text-muted")
  })

  it("renders no description paragraph and no wiring when description is absent", () => {
    const html = render(<ToggleField id="archive" label="Archive" value onChange={onChange} />)

    expect(html).not.toContain("archive-hint")
    expect(html).not.toContain('aria-describedby="')
  })

  it("renders no description paragraph for an empty description", () => {
    const html = render(
      <ToggleField id="archive" label="Archive" value onChange={onChange} description="" />,
    )

    expect(html).not.toContain("archive-hint")
    expect(html).not.toContain('aria-describedby="')
  })

  it("wires nothing for a description of whitespace, which describes nothing", () => {
    const html = render(
      <ToggleField id="archive" label="Archive" value onChange={onChange} description="  " />,
    )

    expect(html).not.toContain('aria-describedby="')
    expect(html).not.toContain("archive-hint")
  })

  it("links the error as a live region alongside the description", () => {
    const html = render(
      <ToggleField
        id="archive"
        label="Archive"
        value
        onChange={onChange}
        description="Hidden from the active list"
        error="The plan does not include archiving"
      />,
    )

    // Every id the control points at must exist in the row, in that order: error first, so the
    // rejection is announced before the hint.
    expect(describedIds(html)).toEqual([["archive-error", "archive-hint"]])
    expect(idsIn(html)).toEqual(
      expect.arrayContaining(["archive-error", "archive-hint"]),
    )
    expect(html).toContain(
      '<p id="archive-error" class="mt-2 text-sm text-danger" aria-live="polite" aria-atomic="true">The plan does not include archiving</p>',
    )
  })

  it("links the error alone through aria-describedby and puts it in the live region", () => {
    const html = render(
      <ToggleField
        id="archive"
        label="Archive"
        value
        onChange={onChange}
        error="The plan does not include archiving"
      />,
    )

    expect(describedIds(html)).toEqual([["archive-error"]])
    expect(idsIn(html)).toContain("archive-error")
    expect(html).toContain(
      '<p id="archive-error" class="mt-2 text-sm text-danger" aria-live="polite" aria-atomic="true">The plan does not include archiving</p>',
    )
  })

  it("keeps an empty error live region with no id, no class and no wiring without an error", () => {
    for (const error of [undefined, null, ""]) {
      const html = render(
        <ToggleField id="archive" label="Archive" value onChange={onChange} error={error} />,
      )

      expect(html).toContain('<p aria-live="polite" aria-atomic="true"></p>')
      expect(html).not.toContain("archive-error")
      expect(html).not.toContain('aria-describedby="')
    }
  })

  it("keeps only the description in aria-describedby when error is absent, null or empty", () => {
    for (const error of [undefined, null, ""]) {
      const html = render(
        <ToggleField
          id="archive"
          label="Archive"
          value
          onChange={onChange}
          description="Hidden from the active list"
          error={error}
        />,
      )

      expect(html).toContain('<p aria-live="polite" aria-atomic="true"></p>')
      expect(html).not.toContain("archive-error")
      expect(describedIds(html)).toEqual([["archive-hint"]])
    }
  })

  it("says nothing about describing the switch when neither message is set", () => {
    // `aria-describedby=""` is not harmless: it points the control at an element that does not
    // exist, which loses the `aria-labelledby` name in some screen readers.
    const html = render(<ToggleField id="archive" label="Archive" value onChange={onChange} />)

    expect(html).not.toContain('aria-describedby="')
  })

  it("marks the switch invalid while an error shows (#2137)", () => {
    const cases: {
      name: string
      props: Pick<ToggleFieldProps, "description" | "error" | "disabled">
      describedBy: string[]
    }[] = [
      {
        name: "error alone",
        props: { error: "The plan does not include archiving" },
        describedBy: ["archive-error"],
      },
      {
        name: "error with description",
        props: {
          description: "Hidden from the active list",
          error: "The plan does not include archiving",
        },
        describedBy: ["archive-error", "archive-hint"],
      },
      {
        name: "error while disabled",
        props: { error: "The plan does not include archiving", disabled: true },
        describedBy: ["archive-error"],
      },
    ]

    for (const testCase of cases) {
      const html = render(
        <ToggleField id="archive" label="Archive" value onChange={onChange} {...testCase.props} />,
      )
      const [button] = buttonTags(html)

      expect(button, testCase.name).toContain('aria-invalid="true"')
      expect(describedIds(html), testCase.name).toEqual([testCase.describedBy])
      if (testCase.props.disabled) {
        expect(button, testCase.name).toMatch(/\sdisabled(\s|>|$)/)
      }
    }
  })

  it("omits aria-invalid on the switch when error is absent, null or empty (#2137)", () => {
    for (const error of [undefined, null, ""]) {
      for (const description of [undefined, "Hidden from the active list"]) {
        const html = render(
          <ToggleField
            id="archive"
            label="Archive"
            value
            onChange={onChange}
            description={description}
            error={error}
          />,
        )
        const [button] = buttonTags(html)

        expect(button).not.toMatch(/\saria-invalid\b/)
      }
    }
  })

  it("disables the switch itself and dims the label", () => {
    const html = render(
      <ToggleField id="archive" label="Archive" value onChange={onChange} disabled />,
    )

    // The native attribute, read off the button's own tag: a bare `disabled` substring proves
    // nothing, because every switch's class list carries `disabled:cursor-not-allowed`.
    expect(buttonTags(html).some((tag) => /\sdisabled(\s|>|$)/.test(tag))).toBe(true)
    // A disabled row keeps its two halves together instead of pushing them apart: a dimmed label
    // flung to the far side of a dead control is the visual the settings pages asked us to avoid.
    // The gap keeps the switch off the label's last letter.
    expect(wrapperRowClasses(html)).not.toContain("justify-between")
    expect(wrapperRowClasses(html)).toContain("gap-3")
    // The dimmed label is the visual half and must not be the only half: `aria-disabled` alone
    // leaves the switch focusable and clickable, which is why the attribute is on the control.
    expect(labelClasses(html)).toContain("opacity-50")
  })

  it("leaves the switch enabled and the label undimmed by default", () => {
    const html = render(<ToggleField id="archive" label="Archive" value onChange={onChange} />)

    expect(buttonTags(html).some((tag) => /\sdisabled(\s|>|$)/.test(tag))).toBe(false)
    expect(labelClasses(html)).not.toContain("opacity-50")
    expect(wrapperRowClasses(html)).toContain("justify-between")
  })

  it("reports its state as a switch", () => {
    const on = render(<ToggleField id="archive" label="Archive" value onChange={onChange} />)
    const off = render(
      <ToggleField id="archive" label="Archive" value={false} onChange={onChange} />,
    )

    expect(on).toContain('role="switch"')
    expect(on).toContain('aria-checked="true"')
    expect(off).toContain('aria-checked="false"')
  })

  it("marks a required switch on the label only, in the danger colour", () => {
    const html = render(
      <ToggleField id="archive" label="Archive" value onChange={onChange} required />,
    )

    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain('<span aria-hidden="true" class="ms-1 text-danger">*</span>')
    // A button carries no `required`, and `aria-required` on a `role="switch"` is not supported:
    // claiming it would be a lie to assistive tech. The attribute is what is asserted, not the word:
    // `required` as a substring could match a utility class and turn this into a passing no-op.
    expect(html).not.toContain('required="')
    expect(html).not.toContain("aria-required")
    expect(html).not.toContain(" required")
  })

  it("puts the caller's class on the wrapper, not on the control", () => {
    const html = render(
      <ToggleField
        id="archive"
        label="Archive"
        value
        onChange={onChange}
        class="sm:col-span-3"
      />,
    )

    expect(html).toContain('class="sm:col-span-3"')
    expect(html).toContain('id="archive"')
  })

  it("orders the row label, control, description", () => {
    const html = render(
      <ToggleField
        id="archive"
        label="Archive"
        value
        onChange={onChange}
        description="Hidden from the active list"
      />,
    )

    expect(html.indexOf("Archive</label>")).toBeLessThan(html.indexOf("<button"))
    expect(html.indexOf("<button")).toBeLessThan(html.indexOf("Hidden from the active list"))
  })

  it("hands its name to the switch, so an on row posts under it", () => {
    const html = render(
      <ToggleField id="archive" label="Archive" name="archived" value onChange={onChange} />,
    )

    expect(html).toMatch(/<input\b[^>]*type="hidden"[^>]*name="archived"[^>]*value="on"/)
  })
})

/**
 * Call `ToggleField` and hand back the element it returned, unwrapped from the JSX vnode.
 *
 * A rendered string has no handlers, so the click tests need the returned element itself. Calling the
 * component directly also means the walk in {@link clickLabel} starts at the wrapper the component
 * really produced, not at a `<ToggleField>` placeholder.
 *
 * @param props The field's props.
 * @returns The wrapper element `ToggleField` returned.
 */
function field(props: ToggleFieldProps): VNode {
  return ToggleField(props) as VNode
}

/**
 * Perform the label's click on the vnode the component returned, and report what it did.
 *
 * `preact-render-to-string` strips handlers, so a rendered string cannot show the mechanism that
 * makes "click the label, the switch flips" true. Walking the returned element tree reaches the
 * handler the component really wired, and the deliberately minimal fake event keeps the test free of
 * a DOM harness: it records the `preventDefault` call the component is required to make.
 *
 * The path is the component's own markup, not a guess at Preact internals: the wrapper's only child
 * is the row, and the row's first child is the label. A change to that structure fails here, which is
 * the point — the association is the component's contract, so a test that still passed after the
 * label moved would assert nothing.
 *
 * @param vnode The element `ToggleField` returned, before it is rendered to a string.
 * @returns The label element's `id`, and whether the handler called `preventDefault`.
 */
function clickLabel(
  vnode: VNode,
): { labelId: string | undefined; defaultPrevented: boolean } {
  const row = childrenOf(vnode)[0]
  const label = childrenOf(row)[0]
  const handlers = label.props as { id?: string; onClick?: (event: Event) => void }
  if (handlers.onClick === undefined) {
    throw new TypeError("ToggleField's label carries no click handler, so clicking it does nothing")
  }
  let prevented = false
  // `preventDefault` latches and the event throws on a second call, which is the default action of a
  // real click: it runs at most once, and this fake refuses to be run twice. A handler that stopped
  // the default action and then went on to toggle anyway cannot be written against this object —
  // calling `preventDefault` and calling it *as a guard* are different things, which is the
  // distinction the reviewer asked for.
  handlers.onClick({
    preventDefault: () => {
      if (prevented) throw new TypeError("preventDefault called twice")
      prevented = true
    },
    stopPropagation: () => {},
  } as unknown as Event)

  return { labelId: handlers.id, defaultPrevented: prevented }
}

/**
 * The child elements of a vnode, whichever shape Preact stored its props in.
 *
 * A vnode built from JSX carries its props as a `[key, value]` pair list, not as a plain object, so
 * `vnode.props.children` is `undefined` and a naive walk reads nothing. Reading both shapes is what
 * keeps this helper from being an assertion that happens to pass because it never looked.
 *
 * @param vnode The element to read the children of.
 * @returns The child vnodes, in document order.
 * @throws When the vnode has no children at all, which means the walk has left the component's markup.
 */
function childrenOf(vnode: VNode): VNode[] {
  const props = vnode.props as { children?: VNode[] } | [string, unknown][]
  const children = Array.isArray(props)
    ? props.find(([key]) => key === "children")?.[1]
    : props.children
  if (!Array.isArray(children)) {
    throw new TypeError(`no child to walk into from <${String(vnode.type)}>`)
  }
  return children
}

/**
 * The ids the switch names in its `aria-describedby`, split on whitespace.
 *
 * Reading the reference alone would pass with any string; reading the doc alone would pass with an
 * unwired paragraph. Only the pair proves the description is linked, so the tests assert both.
 */
function describedIds(html: string): string[][] {
  return [...html.matchAll(/aria-describedby="([^"]*)"/g)].map((match) => match[1].split(" "))
}

/** Every `id` attribute in the markup. */
function idsIn(html: string): string[] {
  return [...html.matchAll(/\sid="([^"]*)"/g)].map((match) => match[1])
}

/** The class list of the label-and-control row. */
function wrapperRowClasses(html: string): string[] {
  const classes = html.match(/<div class="(flex[^"]*)"/)?.[1]
  if (classes === undefined) throw new TypeError("no flex row in the markup")
  return classes.split(" ")
}

/**
 * Every `<button>` opening tag in the markup, as written.
 *
 * The tag is handed over whole because a class list is the wrong place to look for `disabled`: the
 * switch's track always carries `disabled:cursor-not-allowed`, so `toContain("disabled")` on the
 * markup passes for a control that is not disabled at all. Reading the attribute needs the tag.
 *
 * @param html Markup produced by `render`.
 * @returns Each `<button …>` opening tag, in document order.
 * @throws When the markup holds no button, so a missing control cannot pass as an empty list.
 */
function buttonTags(html: string): string[] {
  const tags = [...html.matchAll(/<button\b[^>]*>/g)].map((match) => match[0])
  if (tags.length === 0) throw new TypeError("no button in the markup")
  return tags
}

/** The classes on the `<label>`, one entry per class. Companion to {@link controlClasses}. */
function labelClasses(html: string): string[] {
  const classes = html.match(/<label\b[^>]*?\sclass="([^"]*)"/)?.[1]
  if (classes === undefined) throw new TypeError("no label class in the markup")
  return classes.split(" ")
}
