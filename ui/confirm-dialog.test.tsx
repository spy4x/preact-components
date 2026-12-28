import { expect } from "@std/expect"
import { createElement, Fragment, options, type VNode } from "preact"
import { jsxTemplate } from "preact/jsx-runtime"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import {
  CANCEL_LABEL,
  CONFIRM_LABEL,
  ConfirmDialog,
  type ConfirmDialogSecondaryAction,
  confirmVariant,
  hasQuestion,
  labelOr,
} from "./confirm-dialog.tsx"
import { ENGLISH, I18nContext } from "./i18n.tsx"

/** A panel with both ports wired and both verbs named, which is how a caller should write one. */
function dialog(overrides: Partial<Parameters<typeof ConfirmDialog>[0]> = {}) {
  return (
    <ConfirmDialog
      title="Delete invoice?"
      confirmLabel="Delete"
      cancelLabel="Keep it"
      onConfirm={() => {}}
      onCancel={() => {}}
      {...overrides}
    />
  )
}

describe("ConfirmDialog", () => {
  it("renders a modal dialog", () => {
    const html = render(dialog())

    expect(html).toContain("<dialog")
    expect(html).toContain('aria-modal="true"')
  })

  it("announces itself as a dialog demanding an answer", () => {
    // `alertdialog`, not `dialog`: a confirmation interrupts, and the role is what tells a screen
    // reader to read the question out with the name instead of waiting to be asked for the body.
    const html = render(dialog())

    expect(html).toContain('role="alertdialog"')
    expect(html).not.toContain('role="dialog"')
  })

  it("reads out the question it is asking", () => {
    // The whole announcement, followed end to end: the dialog names an element, that element
    // exists exactly once, and the sentence the caller passed is inside it. Asserting the
    // attribute alone would pass for a dialog describing itself by nothing.
    const html = render(dialog({ message: "Delete invoice INV-0007? This cannot be undone." }))
    const described = html.match(/aria-describedby="([^"]+)"/)?.[1] as string
    const carriesId = html.match(new RegExp(`id="${described}"`, "g")) ?? []
    const body = html.split(`id="${described}"`)[1] ?? ""

    expect(described).toBeTruthy()
    expect(carriesId.length).toBe(1)
    expect(body).toContain("Delete invoice INV-0007? This cannot be undone.")
  })

  it("describes itself by the children when they replace the message", () => {
    const html = render(dialog({ children: <strong>Three rows go for good.</strong> }))
    const described = html.match(/aria-describedby="([^"]+)"/)?.[1] as string
    const body = html.split(`id="${described}"`)[1] ?? ""

    expect(described).toBeTruthy()
    expect(body).toContain("<strong>Three rows go for good.</strong>")
  })

  it("describes itself by nothing when there is no question to read", () => {
    // A reference to an empty element is worse than none: the caller believes the dialog reads its
    // question and the screen reader reads the name and then silence.
    expect(render(dialog())).not.toContain("aria-describedby")
  })

  it("gives two panels on one page different question ids", () => {
    const html = render(
      <div>
        {dialog({ message: "Delete this one?" })}
        {dialog({ message: "Delete that one?" })}
      </div>,
    )
    const ids = [...html.matchAll(/aria-describedby="([^"]+)"/g)].map((match) => match[1])

    expect(ids.length).toBe(2)
    expect(ids[1]).not.toBe(ids[0])
  })

  it("takes its accessible name from the title", () => {
    const html = render(dialog())
    const referenced = html.match(/aria-labelledby="([^"]+)"/)?.[1] as string
    const carriesId = html.match(new RegExp(`id="${referenced}"`, "g")) ?? []

    expect(referenced).toBeTruthy()
    expect(carriesId.length).toBe(1)
    expect(html).toContain(`<h2 id="${referenced}"`)
  })

  it("uses the caller's title id when one is given", () => {
    const html = render(dialog({ titleId: "archive-heading" }))

    expect(html).toContain('aria-labelledby="archive-heading"')
    expect(html).toContain('<h2 id="archive-heading"')
  })

  it("shows the message as the question", () => {
    expect(render(dialog({ message: "This cannot be undone." })))
      .toContain("This cannot be undone.")
  })

  it("prefers children over the message when both are given", () => {
    const html = render(dialog({ message: "ignored", children: <strong>typed</strong> }))

    expect(html).toContain("<strong>typed</strong>")
    expect(html).not.toContain("ignored")
  })

  it("renders exactly the confirm and cancel controls the caller named", () => {
    const html = render(dialog())

    expect(html).toContain("Delete")
    expect(html).toContain("Keep it")
    expect(html.match(/<button/g)?.length).toBe(3)
  })

  it("names the header dismiss control Close, not with the cancel label", () => {
    const html = render(dialog())

    expect(html).toContain('aria-label="Close"')
    expect(html).not.toContain('aria-label="Keep it"')
  })

  it("names the header dismiss control with closeLabel, and Close when it arrives blank", () => {
    expect(render(dialog({ closeLabel: "Schließen" }))).toContain('aria-label="Schließen"')
    expect(render(dialog({ closeLabel: "  " }))).toContain('aria-label="Close"')
  })

  it("omits the cross when a footer name matches regardless of case or surrounding spaces", () => {
    for (
      const overrides of [
        { cancelLabel: "Close" },
        { cancelLabel: "close" },
        { cancelLabel: " CLOSE ", closeLabel: " " },
        { confirmLabel: "Close" },
        { confirmLabel: "close" },
        { cancelLabel: " ", closeLabel: "CANCEL" },
      ]
    ) {
      const html = render(dialog(overrides))

      expect(html).not.toContain("aria-label=")
      expect(html.match(/<button/g)?.length).toBe(2)
    }
  })

  it("keeps the cross for distinct words and accents without changing the labels", () => {
    const html = render(dialog({ cancelLabel: "Close account", confirmLabel: "Closé" }))

    expect(html).toContain('aria-label="Close"')
    expect(html).toContain("Close account")
    expect(html).toContain("Closé")
  })

  it("ignores surrounding spaces in translated names", () => {
    const translator = {
      ...ENGLISH,
      t: (key: string) => key === "ConfirmDialog.closeLabel" ? " Close " : key,
    }
    const html = render(
      <I18nContext.Provider value={translator}>
        {dialog({ cancelLabel: "Close" })}
      </I18nContext.Provider>,
    )

    expect(html).not.toContain("aria-label=")
  })

  it("uses Turkish casing for the dotless i", () => {
    const html = render(
      <I18nContext.Provider value={{ ...ENGLISH, language: "tr" }}>
        {dialog({ closeLabel: "ÇIK", cancelLabel: "Çık" })}
      </I18nContext.Provider>,
    )

    expect(html).not.toContain("aria-label=")
    expect(html).toContain("Çık")
  })

  it("still compares names when the translator has an invalid language tag", () => {
    const html = render(
      <I18nContext.Provider value={{ ...ENGLISH, language: "en_US" }}>
        {dialog({ cancelLabel: "close" })}
      </I18nContext.Provider>,
    )

    expect(html).not.toContain("aria-label=")
  })

  it("names the verb on the confirming button rather than an OK default", () => {
    const html = render(dialog({ confirmLabel: "Archive invoice" }))

    expect(html).toContain("Archive invoice")
    expect(html).not.toContain(">OK<")
  })

  it("labels both actions with an English default when the caller names neither", () => {
    const html = render(
      <ConfirmDialog title="Delete invoice?" onConfirm={() => {}} onCancel={() => {}} />,
    )

    expect(html).toContain(`>${CONFIRM_LABEL}</button>`)
    expect(html).toContain(`>${CANCEL_LABEL}</button>`)
    expect(html).not.toContain(`aria-label="${CANCEL_LABEL}"`)
  })

  it("renders the panel rather than raising when a label arrives blank", () => {
    // A blank label reaches this prop through a variable — an unfilled translation, a key that
    // resolved to `""`. Raising during a render took the page down over one button; the default
    // takes the button.
    const html = render(dialog({ cancelLabel: "   " }))

    expect(html).toContain(`>${CANCEL_LABEL}</button>`)
    expect(html).toContain(">Delete</button>")
  })

  it("confirms with the primary button by default", () => {
    const html = render(dialog())
    const primary = html.split("<button").find((part) => part.includes(">Delete</button>"))

    expect(primary).toContain("bg-primary-fill")
  })

  it("confirms with the danger button in the danger register", () => {
    const html = render(dialog({ tone: "danger" }))
    const dangerous = html.split("<button").find((part) => part.includes(">Delete</button>"))

    expect(dangerous).toContain("bg-danger-fill")
    expect(html).toContain("border-red-300")
  })

  it("leaves the cancel button out of the destructive path", () => {
    const html = render(dialog({ tone: "danger" }))
    const cancel = html.split("<button").find((part) => part.includes(">Keep it</button>"))

    expect(cancel).toContain("border-button")
  })

  it("places autofocus on the cancel button only", () => {
    const html = render(dialog())
    const cancel = buttonTagged(html, "confirm-dialog-cancel")
    const confirm = buttonTagged(html, "confirm-dialog-confirm")
    const close = html.match(/<button[^>]*aria-label="Close"[^>]*>/)?.[0] ?? ""

    expect(cancel).toMatch(/\sautofocus[\s=>]/)
    expect(confirm).not.toMatch(/\sautofocus[\s=>]/)
    expect(close).not.toMatch(/\sautofocus[\s=>]/)
  })

  it("keeps autofocus on cancel in a three-way panel and disables it while busy", () => {
    const three = render(threeWay())
    expect(buttonTagged(three, "confirm-dialog-cancel")).toMatch(/\sautofocus[\s=>]/)
    expect(buttonTagged(three, "confirm-dialog-secondary")).not.toMatch(/\sautofocus[\s=>]/)
    expect(buttonTagged(three, "confirm-dialog-confirm")).not.toMatch(/\sautofocus[\s=>]/)

    const busy = render(dialog({ busy: true }))
    const cancel = buttonTagged(busy, "confirm-dialog-cancel")
    expect(cancel).toMatch(/\sautofocus[\s=>]/)
    expect(cancel).toMatch(/\sdisabled[\s=>]/)
  })

  it("mounts a dialog the client can make modal", () => {
    // The panel renders the element closed — `<dialog open>` is non-modal and `showModal()` refuses
    // such an element — so `Modal` is what opens it, on mount. Both actions render with their ports
    // wired, and the panel never closes itself: that is the caller's flag, or `onCancel` refusing.
    const html = render(dialog())

    expect(html).toContain("<dialog")
    expect(html).not.toMatch(/<dialog[^>]*\sopen(?:\s|>)/)
    expect(html).toContain(">Delete</button>")
    expect(html).toContain(">Keep it</button>")
  })

  it("carries the caller's labels into the accessible names", () => {
    const html = render(dialog({ titleId: "archive-heading" }))

    expect(html).toContain('aria-labelledby="archive-heading"')
    expect(html).toContain(">Keep it</button>")
  })

  it("explains itself through a caller class", () => {
    expect(render(dialog({ class: "max-w-lg" }))).toContain("max-w-lg")
  })

  it("stamps the e2e attribute when asked", () => {
    expect(render(dialog({ dataE2E: "delete-invoice" })))
      .toContain('data-e2e="delete-invoice"')
  })

  it("stamps default e2e hooks on both buttons, and the caller's when given", () => {
    const html = render(dialog())
    expect(html).toMatch(/<button [^>]*data-e2e="confirm-dialog-confirm"[^>]*>Delete</)
    expect(html).toMatch(/<button [^>]*data-e2e="confirm-dialog-cancel"[^>]*>Keep it</)

    const named = render(dialog({ confirmDataE2E: "delete", cancelDataE2E: "keep" }))
    expect(named).toMatch(/<button [^>]*data-e2e="delete"[^>]*>Delete</)
    expect(named).toMatch(/<button [^>]*data-e2e="keep"[^>]*>Keep it</)
  })

  it("marks the confirm button busy with its busy label, and disables cancel, while busy", () => {
    const html = render(dialog({ busy: true, busyLabel: "Deleting…" }))
    const confirm = html.match(/<button [^>]*data-e2e="confirm-dialog-confirm"[^>]*>.*?<\/button>/)
      ?.[0] ?? ""
    const cancel = html.match(/<button [^>]*data-e2e="confirm-dialog-cancel"[^>]*>/)?.[0] ?? ""

    expect(confirm).toContain('aria-busy="true"')
    expect(confirm).toContain("animate-spin")
    expect(confirm).toContain("Deleting…")
    expect(cancel).toMatch(/\sdisabled[\s=>]/)
  })

  it("leaves both buttons usable when not busy", () => {
    const html = render(dialog())

    expect(html).not.toContain("aria-busy")
    expect(html).not.toMatch(/<button\b[^>]*\sdisabled[\s=>]/)
  })

  it("keeps the danger tone off the default surface", () => {
    expect(render(dialog())).not.toContain("border-red-300")
  })
})

/** A three-way panel: cancel "Keep syncing", second "Stop now", confirm "Finish and stop". */
function threeWay(
  overrides: Partial<Parameters<typeof ConfirmDialog>[0]> = {},
  second: Partial<ConfirmDialogSecondaryAction> = {},
) {
  return dialog({
    title: "Stop the sync?",
    confirmLabel: "Finish and stop",
    cancelLabel: "Keep syncing",
    secondaryAction: { label: "Stop now", onClick: () => {}, ...second },
    ...overrides,
  })
}

/** The opening tag and text of the footer button whose `data-e2e` is `hook`, or `""`. */
function buttonTagged(html: string, hook: string): string {
  return html.match(new RegExp(`<button [^>]*data-e2e="${hook}"[^>]*>.*?</button>`))?.[0] ?? ""
}

/** Renders the panel and returns the click handler of each `<button>`, keyed by its `data-e2e`. */
function clicksOf(panel: VNode): Map<string, (event: MouseEvent) => void> {
  const clicks = new Map<string, (event: MouseEvent) => void>()
  const previous = options.vnode
  options.vnode = (vnode) => {
    const props = vnode.props as { "data-e2e"?: string; onClick?: (event: MouseEvent) => void }
    if (vnode.type === "button" && props["data-e2e"] && props.onClick) {
      clicks.set(props["data-e2e"], props.onClick)
    }
    previous?.(vnode)
  }
  try {
    render(panel)
  } finally {
    options.vnode = previous
  }
  return clicks
}

describe("ConfirmDialog's second action", () => {
  it("draws three footer buttons in the order cancel, second, confirm", () => {
    const html = render(threeWay())
    const footer = html.slice(html.indexOf("<footer"))

    expect(footer.match(/<button/g)?.length).toBe(3)
    expect(footer.indexOf(">Keep syncing<")).toBeLessThan(footer.indexOf(">Stop now<"))
    expect(footer.indexOf(">Stop now<")).toBeLessThan(footer.indexOf(">Finish and stop<"))
  })

  it("calls only its own port for each of the three buttons", () => {
    const calls: string[] = []
    const clicks = clicksOf(threeWay({
      onConfirm: () => void calls.push("confirm"),
      onCancel: () => void calls.push("cancel"),
    }, { onClick: () => void calls.push("second") }))
    // One entry per click: the ports each click reached, joined.
    const reached = ["cancel", "secondary", "confirm"].map((hook) => {
      calls.length = 0
      clicks.get(`confirm-dialog-${hook}`)?.({} as MouseEvent)
      return calls.join(", ")
    })

    expect(reached).toEqual(["cancel", "second", "confirm"])
  })

  it("stamps a default e2e hook on the second button, and the caller's when given", () => {
    expect(buttonTagged(render(threeWay()), "confirm-dialog-secondary")).toContain(">Stop now<")
    expect(buttonTagged(render(threeWay({}, { dataE2E: "stop-now" })), "stop-now"))
      .toContain(">Stop now<")
  })

  it("draws the second button in the secondary variant by default, and danger when asked", () => {
    const plain = buttonTagged(render(threeWay()), "confirm-dialog-secondary")
    const danger = buttonTagged(
      render(threeWay({}, { variant: "danger" })),
      "confirm-dialog-secondary",
    )

    expect(plain).toContain("bg-hover")
    expect(plain).not.toContain("bg-danger-fill")
    expect(danger).toContain("bg-danger-fill")
  })

  it("draws no second button when its label is blank, leaving the two actions", () => {
    const html = render(threeWay({}, { label: "   " }))
    const footer = html.slice(html.indexOf("<footer"))

    expect(footer.match(/<button/g)?.length).toBe(2)
    expect(html).not.toContain("confirm-dialog-secondary")
    expect(html).toContain('aria-label="Close"')
  })

  it("marks the second button busy and disables confirm and cancel when it is the busy one", () => {
    const html = render(threeWay({ busy: true, busyAction: "secondary", busyLabel: "Stopping…" }))
    const second = buttonTagged(html, "confirm-dialog-secondary")
    const confirm = buttonTagged(html, "confirm-dialog-confirm")
    const cancel = buttonTagged(html, "confirm-dialog-cancel")

    expect(second).toContain('aria-busy="true"')
    expect(second).toContain("Stopping…")
    expect(confirm).not.toContain("aria-busy")
    expect(confirm).toMatch(/\sdisabled[\s=>]/)
    expect(cancel).toMatch(/\sdisabled[\s=>]/)
  })

  it("marks confirm busy and disables the second button and cancel by default", () => {
    const html = render(threeWay({ busy: true }))
    const second = buttonTagged(html, "confirm-dialog-secondary")
    const confirm = buttonTagged(html, "confirm-dialog-confirm")

    expect(confirm).toContain('aria-busy="true"')
    expect(second).not.toContain("aria-busy")
    expect(second).toMatch(/\sdisabled[\s=>]/)
    expect(buttonTagged(html, "confirm-dialog-cancel")).toMatch(/\sdisabled[\s=>]/)
  })

  it("marks confirm busy when the busy second action is not drawn", () => {
    const html = render(threeWay({ busy: true, busyAction: "secondary" }, { label: "" }))
    const confirm = buttonTagged(html, "confirm-dialog-confirm")

    expect(confirm).toContain('aria-busy="true"')
    expect(confirm).not.toMatch(/\sdisabled[\s=>]/)
  })

  it("leaves the header dismiss control out when the second button has its name", () => {
    const html = render(threeWay({}, { label: " CLOSE " }))

    expect(html).not.toContain("aria-label=")
    expect(html.match(/<button/g)?.length).toBe(3)
  })
})

describe("confirmVariant", () => {
  it("uses the danger variant for a destructive decision", () => {
    expect(confirmVariant("danger")).toBe("danger")
  })

  it("uses the primary variant otherwise", () => {
    expect(confirmVariant("default")).toBe("primary")
  })
})

describe("labelOr", () => {
  it("passes a named action through", () => {
    expect(labelOr("Delete", CONFIRM_LABEL)).toBe("Delete")
  })

  it("trims the label it passes on", () => {
    expect(labelOr("  Archive  ", CONFIRM_LABEL)).toBe("Archive")
  })

  it("falls back to the English default when the caller names nothing", () => {
    expect(labelOr(undefined, CONFIRM_LABEL)).toBe("Confirm")
    expect(labelOr(undefined, CANCEL_LABEL)).toBe("Cancel")
  })

  it("falls back for a blank label a caller reached through a variable", () => {
    expect(labelOr("   ", CANCEL_LABEL)).toBe("Cancel")
  })
})

describe("hasQuestion", () => {
  it("counts a sentence", () => {
    expect(hasQuestion("This cannot be undone.")).toBe(true)
  })

  it("counts rendered content", () => {
    expect(hasQuestion(<strong>gone for good</strong>)).toBe(true)
  })

  it("counts an unfilled template as nothing", () => {
    expect(hasQuestion("   ")).toBe(false)
    expect(hasQuestion("")).toBe(false)
  })

  it("counts an absent body as nothing", () => {
    expect(hasQuestion(undefined)).toBe(false)
    expect(hasQuestion(null)).toBe(false)
    // What `{showDetail && <p>…</p>}` renders to when the flag is off.
    expect(hasQuestion(false)).toBe(false)
  })

  it("counts a list that holds something", () => {
    expect(hasQuestion([<strong key="a">Two rows</strong>, <em key="b">go for good.</em>]))
      .toBe(true)
    expect(hasQuestion(["", "and one line that is not blank"])).toBe(true)
  })

  it("counts an empty list as nothing", () => {
    // `{rows.map(…)}` over an empty collection arrives as a list, which reads as content and holds
    // none. This is the shape that had the panel describe itself by an empty element.
    expect(hasQuestion([])).toBe(false)
  })

  it("counts a list of nothings as nothing", () => {
    expect(hasQuestion([null, false, undefined])).toBe(false)
    expect(hasQuestion(["", "   "])).toBe(false)
    expect(hasQuestion([[], [null]])).toBe(false)
  })

  it("looks through a fragment to what it wraps", () => {
    // `createElement(Fragment, null)` rather than the literal empty fragment, which the linter
    // rejects as useless — it is useless in a component and is exactly the input under test here.
    expect(hasQuestion(createElement(Fragment, null))).toBe(false)
    expect(hasQuestion(<>{[]}</>)).toBe(false)
    expect(hasQuestion(<>{null}</>)).toBe(false)
    expect(hasQuestion(<>Gone for good.</>)).toBe(true)
  })

  it("reads precompiled fragment template text (issue #2571)", () => {
    expect(hasQuestion(jsxTemplate(["Delete it?"]))).toBe(true)
    expect(hasQuestion(jsxTemplate(["Delete it?", ""], null))).toBe(true)
  })

  it("looks through precompiled fragment expressions (issue #2571)", () => {
    expect(hasQuestion(jsxTemplate(["", ""], <span>Delete it?</span>))).toBe(true)
    expect(hasQuestion(jsxTemplate(["", "", ""], null, <em>Hi</em>))).toBe(true)
    expect(hasQuestion(jsxTemplate(["", ""], jsxTemplate(["Nested"])))).toBe(true)
  })

  it("treats blank precompiled fragments as empty (issue #2571)", () => {
    expect(hasQuestion(jsxTemplate([""]))).toBe(false)
    expect(hasQuestion(jsxTemplate(["   "]))).toBe(false)
    expect(hasQuestion(jsxTemplate(["", ""], null))).toBe(false)
    expect(hasQuestion(jsxTemplate(["   ", "\n"], undefined, false, "", []))).toBe(false)
    expect(hasQuestion(jsxTemplate(["", ""], jsxTemplate(["   "])))).toBe(false)
  })
})

describe("ConfirmDialog with a body that renders nothing", () => {
  // The component half of the same rule: the panel must not claim a question it does not have,
  // whichever of the empty shapes the caller arrived with.
  it("describes itself by nothing when the children are an empty list", () => {
    const html = render(dialog({ children: [] }))

    expect(html).not.toContain("aria-describedby")
  })

  it("describes itself by nothing when the children are a fragment around an empty list", () => {
    const html = render(dialog({ children: <>{[]}</> }))

    expect(html).not.toContain("aria-describedby")
  })

  it("still describes itself by a list that holds a question", () => {
    const html = render(
      dialog({ children: [<p key="a">Two rows</p>, <p key="b">go for good.</p>] }),
    )
    const described = html.match(/aria-describedby="([^"]+)"/)?.[1] as string
    const body = html.split(`id="${described}"`)[1] ?? ""

    expect(described).toBeTruthy()
    expect(body).toContain("<p>Two rows</p>")
    expect(body).toContain("<p>go for good.</p>")
  })

  it("describes itself by a precompiled fragment with static text (issue #2571)", () => {
    const html = render(dialog({ children: jsxTemplate(["Delete it?"]) }))
    const described = html.match(/aria-describedby="([^"]+)"/)?.[1] as string
    const carriesId = html.match(new RegExp(`id="${described}"`, "g")) ?? []
    const body = html.split(`id="${described}"`)[1] ?? ""

    expect(described).toBeTruthy()
    expect(carriesId.length).toBe(1)
    expect(body).toContain("Delete it?")
  })

  it("describes itself by a precompiled fragment with a span expression (issue #2571)", () => {
    const html = render(dialog({ children: jsxTemplate(["", ""], <span>Delete it?</span>) }))
    const described = html.match(/aria-describedby="([^"]+)"/)?.[1] as string
    const carriesId = html.match(new RegExp(`id="${described}"`, "g")) ?? []
    const body = html.split(`id="${described}"`)[1] ?? ""

    expect(described).toBeTruthy()
    expect(carriesId.length).toBe(1)
    expect(body).toContain("<span>Delete it?</span>")
  })

  it("omits aria-describedby for a whitespace-only precompiled fragment (issue #2571)", () => {
    expect(render(dialog({ children: jsxTemplate(["   "]) }))).not.toContain("aria-describedby")
  })

  it("omits aria-describedby for a precompiled fragment with a null expression (issue #2571)", () => {
    expect(render(dialog({ children: jsxTemplate(["", ""], null) })))
      .not.toContain("aria-describedby")
  })
})
