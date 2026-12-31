import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { backdropDismissesByDefault, Modal } from "./modal.tsx"
import {
  backdropClickDismisses,
  type BackdropHitTarget,
  bindEscapeClose,
  collapseRadioGroups,
  dialogHeldFocus,
  type DialogRect,
  dialogTitleId,
  DISMISS_KEY,
  type EscapeCloseHandlers,
  escapeCloseStrategy,
  eventTargetsModal,
  focusEdgeStop,
  focusInitialField,
  guardWrapDirection,
  type InitialField,
  isBackdropClick,
  isDismissKey,
  isTabWrapEvent,
  modalBodyScrollAttrs,
  modalTabStops,
  platformCloseHandler,
  type RadioStop,
  restoreFocus,
  shouldRetargetFocus,
  shouldRetryFocusReturn,
  supportsClosedBy,
  TABBABLE,
} from "./modal-internals.ts"
import { applyScrollLock, clientWidthWithoutScrollbar, scrollLockPadding } from "./scroll-lock.ts"

/** The dialog's own box, as `getBoundingClientRect()` would report it in a 1000×800 viewport. */
const rect: DialogRect = { left: 300, top: 200, right: 700, bottom: 600 }

/** A click event; `backdropClickDismisses` reads only its target and coordinates. */
function clickAt(target: unknown, x: number, y: number): MouseEvent {
  return { target, clientX: x, clientY: y } as unknown as MouseEvent
}

describe("Modal", () => {
  it("renders nothing while closed", () => {
    expect(render(<Modal open={false} title="Delete">body</Modal>)).toBe("")
  })

  it("renders nothing by default, so an unopened modal cannot leak markup", () => {
    expect(render(<Modal title="Delete">body</Modal>)).toBe("")
  })

  it("renders a dialog whose open state is left to showModal()", () => {
    const html = render(<Modal open title="Delete">body</Modal>)

    expect(html).toContain("<dialog")
    expect(html).toContain("body")
    // Regression guard with a browser-measured reason: `<dialog open>` is the *non-modal* state, and
    // `showModal()` on such an element throws `InvalidStateError`, so rendering the attribute here
    // makes a modal impossible. This assertion is the only thing in a DOM-free suite that can hold
    // that line — no shim would have caught the original bug; headless Chromium did.
    expect(html).not.toMatch(/<dialog[^>]*\sopen(?:\s|>)/)
  })

  it("honours defaultOpen when uncontrolled", () => {
    const html = render(<Modal defaultOpen title="Delete">body</Modal>)

    expect(html).toContain("<dialog")
    expect(html).not.toMatch(/<dialog[^>]*\sopen(?:\s|>)/)
  })

  it("marks itself as a modal dialog for assistive tech", () => {
    const html = render(<Modal open title="Delete">body</Modal>)

    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
  })

  it("stays a plain dialog unless the caller asks for an alert", () => {
    expect(render(<Modal open title="Delete">body</Modal>)).toContain('role="dialog"')
    expect(render(<Modal open role="alertdialog" title="Delete">body</Modal>))
      .toContain('role="alertdialog"')
  })

  it("describes itself by the element the caller names", () => {
    // The caller owns the description, because the element holding it is the caller's own child.
    const html = render(
      <Modal open title="Delete" ariaDescribedBy="wipe-warning">
        <p id="wipe-warning">Three rows go for good.</p>
      </Modal>,
    )

    expect(html).toContain('aria-describedby="wipe-warning"')
    expect(html).toContain('<p id="wipe-warning">Three rows go for good.</p>')
  })

  it("writes no description attribute when the caller names no element", () => {
    expect(render(<Modal open title="Delete">body</Modal>)).not.toContain("aria-describedby")
  })

  it("takes its accessible name from the title element", () => {
    const html = render(<Modal open title="Delete invoice?">body</Modal>)
    const referenced = html.match(/aria-labelledby="([^"]+)"/)?.[1] as string

    expect(referenced).toBeTruthy()
    expect(html).toContain(`<h2 id="${referenced}"`)
  })

  it("lets a long unbroken title shrink and wrap inside the header", () => {
    const html = render(<Modal open title={"A".repeat(60)}>body</Modal>)
    const heading = /<h2 [^>]*class="([^"]*)"/.exec(html)?.[1].split(" ") ?? []

    expect(heading).toEqual(expect.arrayContaining(["min-w-0", "wrap-anywhere"]))
  })

  it("leaves exactly one element carrying the referenced id", () => {
    const html = render(<Modal open title="Delete invoice?">body</Modal>)
    const referenced = html.match(/aria-labelledby="([^"]+)"/)?.[1] as string
    const carriesId = html.match(new RegExp(`id="${referenced}"`, "g")) ?? []

    expect(carriesId.length).toBe(1)
    expect(html.match(/<h2/g)?.length).toBe(1)
  })

  it("gives two dialogs on one page different title ids", () => {
    const html = render(
      <div>
        <Modal open title="First">a</Modal>
        <Modal open title="Second">b</Modal>
      </div>,
    )
    const ids = [...html.matchAll(/aria-labelledby="([^"]+)"/g)].map((match) => match[1])

    expect(ids.length).toBe(2)
    expect(ids[0]).toBeTruthy()
    expect(ids[1]).not.toBe(ids[0])
  })

  it("gives the same dialog the same title id on every render, so a hydrating page agrees", () => {
    // Two separate renders of the same markup, which is what a server process does for two requests
    // and what the browser then does again over the server's HTML. The ids have to match. A
    // module-level counter is what this fails on: it survives the render it was bumped in, so the
    // second render numbers the same dialog differently and the browser hydrates a title the
    // server's `aria-labelledby` does not point at.
    const first = render(<Modal open title="Delete invoice?">body</Modal>)
    const second = render(<Modal open title="Delete invoice?">body</Modal>)

    expect(first.match(/aria-labelledby="([^"]+)"/)?.[1]).toBe(
      second.match(/aria-labelledby="([^"]+)"/)?.[1],
    )
    expect(first).toBe(second)
  })

  it("uses a caller-supplied title id instead of a generated one", () => {
    const html = render(<Modal open title="Delete invoice?" titleId="confirm-heading">body</Modal>)

    expect(html).toContain('aria-labelledby="confirm-heading"')
    expect(html).toContain('<h2 id="confirm-heading"')
    expect(html).not.toContain("modal-title-")
  })

  it("falls back to aria-label when there is no title element to reference", () => {
    const html = render(<Modal open ariaLabel="Draft settings">body</Modal>)

    expect(html).toContain('aria-label="Draft settings"')
    expect(html).not.toContain("aria-labelledby")
    expect(html).not.toContain("<h2")
  })

  it("carries no name attribute at all when the caller gives neither title nor label", () => {
    const html = render(<Modal open>body</Modal>)

    expect(html).not.toContain("aria-labelledby")
    expect(html).not.toContain("aria-label")
  })

  it("renders a header dismiss control only when labelled", () => {
    const labelled = render(<Modal open title="Delete" cancelLabel="Cancel" />)

    expect(labelled).toContain('aria-label="Cancel"')
    expect(labelled).toContain('title="Cancel"')
    expect(render(<Modal open title="Delete" />)).not.toContain("<svg")
  })

  it("sizes the header dismiss control as a 44 px target on a phone and 36 px from sm", () => {
    const html = render(<Modal open title="Delete" cancelLabel="Cancel" />)
    const button = /<button[^>]*class="([^"]*)"/.exec(html)?.[1].split(" ") ?? []

    expect(button).toEqual(expect.arrayContaining(["size-11", "sm:size-9", "shrink-0"]))
    expect(button).not.toContain("size-8")
  })

  it("keeps a 16 px side gutter instead of spanning the full width", () => {
    const html = render(<Modal open title="Delete" />)
    const dialog = /<dialog[^>]*class="([^"]*)"/.exec(html)?.[1].split(" ") ?? []

    expect(dialog).toContain("w-[calc(100%-2rem)]")
    expect(dialog).not.toContain("w-full")
  })

  it("draws its title row and button row as no landmarks, so a header around it stays one banner", () => {
    const html = render(<Modal open title="Delete" footer={<span>actions</span>} />)

    expect(html).toMatch(/<header role="none"/)
    expect(html).toMatch(/<footer role="none"/)
  })

  it("renders footer content only when given", () => {
    const html = render(<Modal open title="Delete" footer={<span>actions</span>} />)

    expect(html).toContain("<footer")
    expect(html).toContain("actions")
    expect(render(<Modal open title="Delete" />)).not.toContain("<footer")
  })

  it("gives the footer DialogActions' row classes, its border and its buttons in order", () => {
    const html = render(
      <Modal
        open
        title="Delete"
        footer={
          <>
            <button type="button">Cancel</button>
            <button type="button">Delete</button>
          </>
        }
      />,
    )
    const footer = /<footer role="none" class="([^"]*)">/.exec(html)?.[1].split(" ") ?? []
    for (const cls of ["flex-col", "sm:flex-row", "sm:justify-end"]) {
      expect(footer).toContain(cls)
    }
    expect(footer).toEqual(expect.arrayContaining(["border-t", "border-subtle", "px-6", "py-4"]))
    const body = html.slice(html.indexOf("<footer"))
    expect(body.indexOf("Cancel")).toBeLessThan(body.indexOf("Delete"))
  })

  it("keeps the headless body padding off the dialog element itself", () => {
    // The dialog paints its own padded children; a `p-*` on the element would fight `max-w-md`.
    const html = render(<Modal open title="Delete">body</Modal>)

    expect(html).toContain("p-0")
    expect(html).toContain("max-w-md")
  })

  it("gives a focus ring inside the dialog a gap in the dialog's own colour", () => {
    const html = render(<Modal open title="Delete" />)
    const dialog = html.slice(html.indexOf("<dialog"), html.indexOf(">", html.indexOf("<dialog")))

    expect(dialog).toContain("bg-surface")
    expect(dialog).toContain("pc-focus-offset-surface")
  })

  it("centres itself and names the backdrop colour", () => {
    const html = render(<Modal open title="Delete" />)

    expect(html).toContain("m-auto")
    expect(html).toContain("backdrop:bg-scrim")
  })

  it("takes the uncancellable platform close out of the picture", () => {
    // `closedby="none"` is the whole reason a refused Escape can keep the dialog open: the `cancel`
    // event is not cancelable, so the platform's own Escape close cannot be prevented, and the
    // component handles the key instead. Without this attribute the refusal path is unreachable.
    expect(render(<Modal open title="Delete">body</Modal>)).toContain('closedby="none"')
  })

  it("renders closedby=none whichever platform will read it", () => {
    // Regression guard for the fix's shape. The attribute is static markup while the platform branch
    // lives in the effect — this suite renders on the server, where there is no `HTMLDialogElement`
    // to detect with, so the two platforms cannot produce different markup here. Where the attribute
    // is honoured it is the mechanism a refusal leans on; where it is ignored it is inert and the
    // `cancel` fallback takes over. Dropping it from either world would break the supported one.
    const html = render(<Modal open title="Delete">body</Modal>)

    expect(html).toContain('closedby="none"')
    expect(html.match(/closedby=/g)?.length).toBe(1)
  })

  it("draws one border colour: red in the danger register, the subtle one otherwise", () => {
    const borders = (html: string) =>
      (html.match(/<dialog[^>]*class="([^"]*)"/)?.[1].split(" ") ?? [])
        .filter((name) => /^border-(?!0$)[a-z]/.test(name))
    expect(borders(render(<Modal open title="Delete" tone="danger" />))).toEqual(["border-red-300"])
    expect(borders(render(<Modal open title="Edit" />))).toEqual(["border-subtle"])
  })

  it("tints the surface in the danger register", () => {
    expect(render(<Modal open title="Delete" tone="danger" />)).toContain("border-red-300")
  })

  it("appends caller utilities to the dialog", () => {
    const html = render(<Modal open title="Delete" class="max-w-2xl" />)

    expect(html).toContain("max-w-2xl")
    expect(html).toContain("m-auto")
  })

  it("stamps the e2e attribute when asked", () => {
    expect(render(<Modal open title="Delete" dataE2E="confirm-modal" />))
      .toContain('data-e2e="confirm-modal"')
  })

  it("starts closed when only a default is given, so a closed modal renders no dialog", () => {
    expect(render(<Modal defaultOpen={false} title="Delete">body</Modal>)).toBe("")
  })

  it("keeps the body as a direct child without an unconditional tabindex", () => {
    const html = render(<Modal open title="Delete" footer={<span>actions</span>}>body</Modal>)
    const bodyMatch = /<\/header><div([^>]*)>body<\/div><footer/.exec(html)

    expect(bodyMatch).not.toBeNull()
    expect(bodyMatch?.[1] ?? "").not.toContain("tabindex=")
  })
})

describe("Modal's backdrop policy", () => {
  /** One object standing in for the dialog element, so target identity holds. */
  const dialog = {}

  it("dismisses a backdrop click by default", () => {
    // The default the component documents, named so a flip in either the component or the predicate
    // fails here rather than silently switching the whole backdrop feature off.
    expect(backdropDismissesByDefault).toBe(true)
    // The component's own parameter default has no rendered symptom, so it is held in the browser:
    // "a real click on a Modal's backdrop closes it by default" in `pages/checks/ui.ts`.
    expect(backdropClickDismisses(clickAt(dialog, 10, 10), rect, dialog, undefined)).toBe(
      backdropDismissesByDefault,
    )
  })

  it("keeps the component and the predicate on the same default", () => {
    // Both call sites use the constant, so this is the assertion that they still agree: a backdrop
    // click is dismissed under the default, and refused when the policy is the other way.
    expect(
      backdropClickDismisses(clickAt(dialog, 10, 10), rect, dialog, backdropDismissesByDefault),
    )
      .toBe(true)
    expect(
      backdropClickDismisses(clickAt(dialog, 10, 10), rect, dialog, !backdropDismissesByDefault),
    )
      .toBe(false)
  })
})

describe("isBackdropClick", () => {
  const dialog = {}

  it("accepts a click on the dialog element outside its box", () => {
    expect(isBackdropClick({ target: dialog, dialog }, rect, 10, 10)).toBe(true)
  })

  it("accepts a click on each edge of the backdrop", () => {
    const hit: BackdropHitTarget = { target: dialog, dialog }

    expect(isBackdropClick(hit, rect, rect.left - 1, 400)).toBe(true)
    expect(isBackdropClick(hit, rect, rect.right + 1, 400)).toBe(true)
    expect(isBackdropClick(hit, rect, 500, rect.top - 1)).toBe(true)
    expect(isBackdropClick(hit, rect, 500, rect.bottom + 1)).toBe(true)
  })

  it("refuses a click inside the dialog's box", () => {
    expect(isBackdropClick({ target: dialog, dialog }, rect, 500, 400)).toBe(false)
  })

  it("counts a click exactly on the box edge as inside", () => {
    const hit: BackdropHitTarget = { target: dialog, dialog }

    expect(isBackdropClick(hit, rect, rect.left, rect.top)).toBe(false)
    expect(isBackdropClick(hit, rect, rect.right, rect.bottom)).toBe(false)
  })

  it("refuses a click on any element inside the dialog", () => {
    expect(isBackdropClick({ target: {}, dialog }, rect, 10, 10)).toBe(false)
  })

  it("refuses a click that reached the dialog but not the backdrop", () => {
    expect(isBackdropClick({ target: dialog, dialog }, rect, 500, 400)).toBe(false)
  })

  it("refuses a click whose target is unknown", () => {
    expect(isBackdropClick({ target: null, dialog }, rect, 10, 10)).toBe(false)
  })
})

describe("isDismissKey", () => {
  it("accepts Escape while the dialog is open", () => {
    expect(isDismissKey({ key: "Escape" }, true, true)).toBe(true)
  })

  it("accepts the key it names", () => {
    expect(DISMISS_KEY).toBe("Escape")
    expect(isDismissKey({ key: DISMISS_KEY }, true, true)).toBe(true)
  })

  it("refuses every other key", () => {
    for (const key of ["Esc", "Enter", "Tab", " ", "e", "Escape "]) {
      expect(isDismissKey({ key }, true, true), key).toBe(false)
    }
  })

  it("refuses Escape once the dialog is no longer open", () => {
    // The handler can fire for a dialog that is already closing down another path; a second request
    // would call the caller's close port twice for one dismissal.
    expect(isDismissKey({ key: "Escape" }, false, true)).toBe(false)
  })

  it("refuses an Escape pressed in a dialog nested inside this one", () => {
    // https://github.com/spy4x/preact-components/issues/1337: the Escape that closes a
    // `ConfirmDialog` inside an edit `Modal` bubbles on to the `Modal`, which must stay open.
    expect(isDismissKey({ key: "Escape", isComposing: false }, true, false)).toBe(false)
  })

  it("refuses an Escape an input method uses to cancel a word", () => {
    expect(isDismissKey({ key: "Escape", isComposing: true }, true, true)).toBe(false)
  })

  it("accepts only defaultPrevented Escape when onlyPrevented is true", () => {
    // https://github.com/spy4x/preact-components/issues/2111: where `closedby` is ignored,
    // uncancelled Escape is handled by the platform's `cancel` event, so keydown handles only an
    // Escape that a closed child (such as Combobox or TagInput) prevented without stopping.
    expect(isDismissKey({ key: "Escape", defaultPrevented: true }, true, true, true)).toBe(true)
    expect(isDismissKey({ key: "Escape", defaultPrevented: false }, true, true, true)).toBe(false)
    expect(isDismissKey({ key: "Escape" }, true, true, true)).toBe(false)
  })

  it("still refuses closed, nested, and composing Escape when onlyPrevented is true", () => {
    expect(
      isDismissKey({ key: "Escape", defaultPrevented: true }, false, true, true),
    ).toBe(false)
    expect(
      isDismissKey(
        { key: "Escape", defaultPrevented: true, isComposing: false },
        true,
        false,
        true,
      ),
    ).toBe(false)
    expect(
      isDismissKey({ key: "Escape", defaultPrevented: true, isComposing: true }, true, true, true),
    ).toBe(false)
  })

  it("ignores defaultPrevented when onlyPrevented is false", () => {
    expect(isDismissKey({ key: "Escape", defaultPrevented: true }, true, true, false)).toBe(true)
    expect(isDismissKey({ key: "Escape", defaultPrevented: false }, true, true, false)).toBe(true)
  })
})

describe("supportsClosedBy", () => {
  it("detects the attribute where the prototype exposes it", () => {
    // What Chrome/Edge 134+ and Firefox 141+ answer for `HTMLDialogElement.prototype`. Safari, whose
    // WebKit honours `closedby` in preview only, is the other branch.
    expect(supportsClosedBy({ closedBy: "auto" })).toBe(true)
  })

  it("answers from presence alone, never by reading the property", () => {
    // The reason this cannot be a value check: `closedBy` is a reflected IDL accessor, so reading it
    // on the prototype itself has no element to reflect and throws `Illegal invocation`. `in` asks
    // whether the property is there without invoking its getter, which is the whole question.
    const proto = Object.defineProperty({}, "closedBy", {
      get() {
        throw new Error("Illegal invocation")
      },
    })

    expect(supportsClosedBy(proto)).toBe(true)
  })

  it("reports no support on a prototype without it", () => {
    // A shipping WebKit prototype: no `closedBy`, escape closes the dialog regardless of the port.
    expect(supportsClosedBy({})).toBe(false)
  })

  it("reports no support when there is no prototype at all", () => {
    // `globalThis.HTMLDialogElement?.prototype` in an environment that has no dialog element.
    expect(supportsClosedBy(undefined)).toBe(false)
    expect(supportsClosedBy(null)).toBe(false)
  })

  it("reports no support for a value that is not a prototype", () => {
    // `in` throws a `TypeError` on a primitive, and a capability probe that throws inside the
    // lifecycle effect would take the dialog's whole mount down with it.
    expect(supportsClosedBy("closedBy")).toBe(false)
    expect(supportsClosedBy(0)).toBe(false)
  })
})

describe("escapeCloseStrategy", () => {
  it("asks the port first where the platform honours closedby", () => {
    expect(escapeCloseStrategy(true)).toEqual({
      listensForKeydown: true,
      listensForCancel: false,
      refusalHolds: true,
    })
  })

  it("listens for both keydown and cancel where closedby is ignored", () => {
    expect(escapeCloseStrategy(false)).toEqual({
      listensForKeydown: true,
      listensForCancel: true,
      refusalHolds: false,
    })
  })

  it("always listens for keydown, and adds cancel only where closedby is ignored", () => {
    // On platforms without `closedby`, `keydown` covers `defaultPrevented` Escape (which never
    // fires `cancel`) and `cancel` covers uncancelled Escape (which `keydown` skips).
    for (const supported of [true, false]) {
      const strategy = escapeCloseStrategy(supported)

      expect(strategy.listensForKeydown, String(supported)).toBe(true)
      expect(strategy.listensForCancel, String(supported)).toBe(!supported)
    }
  })

  it("lets a refusal hold exactly where cancel is not registered", () => {
    // Where `cancel` is registered, uncancelled Escape already closes the dialog — `preventDefault()`
    // inside `cancel` is a no-op — so a port answering `false` cannot be reported as holding.
    for (const supported of [true, false]) {
      const strategy = escapeCloseStrategy(supported)

      expect(strategy.refusalHolds, String(supported)).toBe(!strategy.listensForCancel)
      expect(strategy.refusalHolds, String(supported)).toBe(supported)
    }
  })
})

describe("bindEscapeClose", () => {
  const handlers: EscapeCloseHandlers = { keydown: () => {}, cancel: () => {} }

  /** A target that records what a browser would have been asked to do. */
  function recordingTarget() {
    const calls: (string | ((event: Event) => void))[] = []
    return {
      calls,
      addEventListener(type: string, listener: (event: Event) => void) {
        calls.push(type, listener)
      },
      removeEventListener(type: string, listener: (event: Event) => void) {
        calls.push(`-${type}`, listener)
      },
    }
  }

  it("registers the keydown listener where the platform honours closedby", () => {
    const target = recordingTarget()

    bindEscapeClose(target, escapeCloseStrategy(true), handlers)

    expect(target.calls).toEqual(["keydown", handlers.keydown])
  })

  it("registers both keydown and cancel where closedby is ignored", () => {
    const target = recordingTarget()

    bindEscapeClose(target, escapeCloseStrategy(false), handlers)

    expect(target.calls).toEqual(["keydown", handlers.keydown, "cancel", handlers.cancel])
  })

  it("registers only keydown with closedby, and both keydown and cancel without it", () => {
    const withClosedBy = recordingTarget()
    bindEscapeClose(withClosedBy, escapeCloseStrategy(true), handlers)
    expect(withClosedBy.calls.length).toBe(2)

    const withoutClosedBy = recordingTarget()
    bindEscapeClose(withoutClosedBy, escapeCloseStrategy(false), handlers)
    expect(withoutClosedBy.calls.length).toBe(4)
  })

  it("unbinds every listener it bound", () => {
    const withClosedBy = recordingTarget()
    bindEscapeClose(withClosedBy, escapeCloseStrategy(true), handlers)()
    expect(withClosedBy.calls).toEqual(["keydown", handlers.keydown, "-keydown", handlers.keydown])

    const withoutClosedBy = recordingTarget()
    const unbind = bindEscapeClose(withoutClosedBy, escapeCloseStrategy(false), handlers)

    unbind()

    // Same events and the same function references. A mismatch leaks a live listener, and a
    // listener left on a dialog whose render is gone routes Escape into a port that no longer exists.
    expect(withoutClosedBy.calls).toEqual([
      "keydown",
      handlers.keydown,
      "cancel",
      handlers.cancel,
      "-keydown",
      handlers.keydown,
      "-cancel",
      handlers.cancel,
    ])
  })
})

describe("platformCloseHandler", () => {
  it("tells the port, discards a refusal, and settles the state instead", () => {
    // The exact desync the issue measured: `onClose` answering `false` while the platform closed the
    // dialog anyway, leaving the component believing it is open. The port hears about the close and
    // its answer is thrown away, because it cannot be honoured — and the state follows the dialog.
    const seen: unknown[] = []
    const handler = platformCloseHandler({
      refusalHolds: false,
      onClose: () => {
        seen.push("onClose")
        return false
      },
      settleOpen: (open) => seen.push(open),
    })

    handler()

    expect(seen).toEqual(["onClose", false])
  })

  it("settles the state even when the caller has no port to tell", () => {
    const settled: boolean[] = []
    platformCloseHandler({ refusalHolds: false, settleOpen: (open) => settled.push(open) })()

    expect(settled).toEqual([false])
  })

  it("does not double-count a close the port accepted", () => {
    // An accepting port returns `undefined`, the common case; the state still settles once, so the
    // component never needs a second close event to catch up with the browser.
    const settled: boolean[] = []
    platformCloseHandler({
      refusalHolds: false,
      onClose: () => {},
      settleOpen: (open) => settled.push(open),
    })()

    expect(settled).toEqual([false])
  })

  it("leaves the state alone where a refusal can hold", () => {
    // Unreachable with today's platforms — this handler is registered only on the branch where a
    // refusal cannot hold — but it is the other side of the decision table, and it is what a future
    // platform with a cancellable `cancel` would land on. Gating the settle on the strategy's verdict
    // is why the verdict is carried in here at all.
    const settled: boolean[] = []
    platformCloseHandler({
      refusalHolds: true,
      onClose: () => false,
      settleOpen: (open) => settled.push(open),
    })()

    expect(settled).toEqual([])
  })

  it("shows the dialog again after a refused platform close, and settles nothing", () => {
    // Safari's Escape on a busy ConfirmDialog: the platform closes it, the port refuses, and the
    // open state still says open, so the dialog has to come back rather than vanish.
    const seen: unknown[] = []
    platformCloseHandler({
      refusalHolds: false,
      onClose: () => false,
      settleOpen: (open) => seen.push(open),
      reopen: () => {
        seen.push("reopen")
      },
    })()

    expect(seen).toEqual(["reopen"])
  })

  it("does not show the dialog again after an accepted platform close", () => {
    const seen: unknown[] = []
    platformCloseHandler({
      refusalHolds: false,
      onClose: () => {},
      settleOpen: (open) => seen.push(open),
      reopen: () => {
        seen.push("reopen")
      },
    })()

    expect(seen).toEqual([false])
  })
})

describe("backdropClickDismisses", () => {
  const dialog = {}
  it("dismisses on a click outside the dialog when the caller says nothing", () => {
    // The default is `true`, and this is the only call that exercises it: with the parameter left
    // out, defaulting it to `false` would silently kill the whole backdrop feature. The `undefined`
    // is explicit because the fourth argument has to be passed to reach the default.
    expect(backdropClickDismisses(clickAt(dialog, 10, 10), rect, dialog, undefined)).toBe(true)
  })

  it("dismisses when the policy is explicitly enabled", () => {
    expect(backdropClickDismisses(clickAt(dialog, 10, 10), rect, dialog, true)).toBe(true)
  })

  it("refuses to dismiss when the caller disabled it, without consulting geometry", () => {
    // This is what makes the dismissal cancellable by policy: a disabled `closeOnBackdrop` answers
    // before the hit-test is consulted, so even a click that is plainly on the backdrop is ignored.
    expect(backdropClickDismisses(clickAt(dialog, 10, 10), rect, dialog, false)).toBe(false)
  })

  it("refuses a click inside the box when the policy allows dismissal", () => {
    // The geometry is still the geometry: enabling dismissal does not make every click a backdrop.
    expect(backdropClickDismisses(clickAt(dialog, 500, 400), rect, dialog, true)).toBe(false)
  })

  it("refuses a click on an element inside the dialog", () => {
    expect(backdropClickDismisses(clickAt({}, 10, 10), rect, dialog, true)).toBe(false)
  })

  it("reads the click coordinates, not the dialog's position", () => {
    const atEdge = clickAt(dialog, rect.right + 1, rect.bottom + 1)

    expect(backdropClickDismisses(atEdge, rect, dialog)).toBe(true)
    expect(backdropClickDismisses(clickAt(dialog, rect.right - 1, rect.bottom - 1), rect, dialog))
      .toBe(false)
  })
})

describe("scrollLockPadding", () => {
  it("returns the width the layout gains when the scrollbar goes", () => {
    // The shape a browser reports: a 1000px viewport whose document box is 985px becomes 1000px
    // once the scrollbar is clamped away, so the layout gained 15px and the body owes 15px of
    // padding. Measured in headless Chromium, not assumed.
    expect(scrollLockPadding(985, 1000)).toBe(15)
  })

  it("returns zero when the viewport and the clamped box agree", () => {
    expect(scrollLockPadding(1440, 1440)).toBe(0)
  })

  it("returns zero for overlay scrollbars that reserve no width", () => {
    expect(scrollLockPadding(390, 390)).toBe(0)
  })

  it("never returns a negative padding when the two disagree the other way", () => {
    expect(scrollLockPadding(1000, 985)).toBe(0)
  })

  it("reads as the exact width a centred element would shift by", () => {
    // Half the gain per side — the padding cancels the reflow that hiding the scrollbar causes.
    expect(scrollLockPadding(1000, 1017) / 2).toBe(8.5)
  })

  it("pads nothing when the before and after readings are the same object of measurement", () => {
    // The bug this signature exists to prevent: a single post-lock reading, plus one subtraction,
    // yields 0 and leaves the page shifting. Only a before/after pair can produce the gain.
    expect(scrollLockPadding(1000, 1000)).toBe(0)
  })
})

describe("clientWidthWithoutScrollbar", () => {
  it("clamps the host, reads it, and restores the previous overflow", () => {
    const seen: string[] = []
    const host = {
      style: {
        get overflow() {
          return seen.at(-1) ?? ""
        },
        set overflow(value: string) {
          seen.push(value)
        },
      },
      get clientWidth() {
        // The stub answers as a browser does: clamping the scrollbar widens the box...
        return this.style.overflow === "hidden" ? 1000 : 985
      },
    }

    expect(clientWidthWithoutScrollbar(host)).toBe(1000)
    // ...and the clamp is gone afterwards, which is what lets the component take the lock itself.
    expect(host.style.overflow).toBe("")
  })

  it("restores an overflow the page already had", () => {
    const host = { style: { overflow: "auto" }, clientWidth: 985 }

    clientWidthWithoutScrollbar(host)

    expect(host.style.overflow).toBe("auto")
  })

  it("pairs with scrollLockPadding to give the measured shift", () => {
    const host = {
      style: { overflow: "" },
      get clientWidth() {
        return this.style.overflow === "hidden" ? 1000 : 985
      },
    }

    expect(scrollLockPadding(host.clientWidth, clientWidthWithoutScrollbar(host))).toBe(15)
  })
})

describe("applyScrollLock", () => {
  /** A document whose scrolling element and body record what was written to them. */
  function stubDocument(scrollerOverflow = "", bodyOverflow = "", paddingRight = "") {
    return {
      scrollingElement: { style: { overflow: scrollerOverflow } },
      body: { style: { overflow: bodyOverflow, paddingRight } },
    }
  }

  it("locks the scrolling element without touching body overflow when body is not the scroller", () => {
    // Setting `overflow: hidden` on `body` as well resets scroll position on a full-height body
    // (`html, body { height: 100% }`), so the lock touches only `scrollingElement` unless `body`
    // scrolls itself.
    const document = stubDocument()

    const lock = applyScrollLock(document, 15)

    expect(document.scrollingElement.style.overflow).toBe("hidden")
    expect(document.body.style.overflow).toBe("")
    lock.release()
    expect(document.scrollingElement.style.overflow).toBe("")
    expect(document.body.style.overflow).toBe("")
  })

  it("locks and restores body overflow when body scrolls itself or is the scrolling element", () => {
    const bodyScroller = { style: { overflow: "auto", paddingRight: "2px" } }
    const quirksDoc = { scrollingElement: bodyScroller, body: bodyScroller }
    const quirksLock = applyScrollLock(quirksDoc, 15)
    expect(bodyScroller.style.overflow).toBe("hidden")
    expect(bodyScroller.style.paddingRight).toBe("15px")
    quirksLock.release()
    expect(bodyScroller.style.overflow).toBe("auto")
    expect(bodyScroller.style.paddingRight).toBe("2px")

    const separateBody = stubDocument("", "auto", "3px")
    const separateLock = applyScrollLock(separateBody, 15, true)
    expect(separateBody.scrollingElement.style.overflow).toBe("hidden")
    expect(separateBody.body.style.overflow).toBe("hidden")
    separateLock.release()
    expect(separateBody.scrollingElement.style.overflow).toBe("")
    expect(separateBody.body.style.overflow).toBe("auto")
    expect(separateBody.body.style.paddingRight).toBe("3px")
  })

  it("clamps the scrolling element itself, which body-only does not achieve", () => {
    // Measured in headless Chromium: with `body { overflow: hidden }` alone the page still reported
    // scrollY 527 after a scroll to 900, because the document element is the scroll container.
    const document = stubDocument()

    applyScrollLock(document, 15)

    expect(document.scrollingElement.style.overflow).toBe("hidden")
  })

  it("pads the body by the measured gain", () => {
    const document = stubDocument()

    applyScrollLock(document, 15)

    expect(document.body.style.paddingRight).toBe("15px")
  })

  it("writes no padding when the page had no scrollbar", () => {
    const document = stubDocument()

    applyScrollLock(document, 0)

    expect(document.body.style.paddingRight).toBe("0px")
  })

  it("restores what the host had, rather than blanking it", () => {
    const document = stubDocument("auto", "scroll", "4px")

    applyScrollLock(document, 15).release()

    expect(document.scrollingElement.style.overflow).toBe("auto")
    expect(document.body.style.overflow).toBe("scroll")
    expect(document.body.style.paddingRight).toBe("4px")
  })

  it("releases to empty styles on a page that had none", () => {
    const document = stubDocument()

    applyScrollLock(document, 15).release()

    expect(document.scrollingElement.style.overflow).toBe("")
    expect(document.body.style.overflow).toBe("")
    expect(document.body.style.paddingRight).toBe("")
  })

  it("handles a document that reports no scrolling element", () => {
    const document = { scrollingElement: null, body: { style: { overflow: "", paddingRight: "" } } }

    const lock = applyScrollLock(document, 15)

    expect(document.body.style.overflow).toBe("hidden")
    lock.release()
    expect(document.body.style.overflow).toBe("")
  })

  it("is released exactly once by the carrying effect's cleanup", () => {
    const document = stubDocument()
    const lock = applyScrollLock(document, 15)

    lock.release()
    lock.release()

    expect(document.body.style.paddingRight).toBe("")
  })
})

describe("shouldRetargetFocus", () => {
  const trigger = { focus: () => {} }

  it("sends focus back to the captured trigger", () => {
    expect(shouldRetargetFocus(trigger)).toBe(true)
  })

  it("does nothing when no trigger was captured", () => {
    // The whole rule: there is no second condition to satisfy. A guard that also required focus to
    // still be inside the dialog never fired in a real browser, because the restore runs while the
    // dialog is closing and its content unmounting.
    expect(shouldRetargetFocus(null)).toBe(false)
  })
})

describe("dialogHeldFocus", () => {
  const inside = { contains: (element: unknown) => element === "in-dialog" }

  it("reports focus inside the dialog", () => {
    expect(dialogHeldFocus(inside, "in-dialog")).toBe(true)
  })

  it("reports focus outside the dialog", () => {
    expect(dialogHeldFocus(inside, "elsewhere")).toBe(false)
  })

  it("reports focus outside for an active element of null", () => {
    // `document.activeElement` is nullable, and a reading that arrives as `null` says only that
    // nothing was focused — never that focus was inside.
    expect(dialogHeldFocus(inside, null)).toBe(false)
  })

  it("asks the dialog rather than assuming", () => {
    const asked: unknown[] = []
    const dialog = {
      contains: (element: unknown) => {
        asked.push(element)
        return true
      },
    }

    dialogHeldFocus(dialog, "the active element")

    expect(asked).toEqual(["the active element"])
  })
})

describe("restoreFocus", () => {
  it("moves focus to the captured element", () => {
    let focused = 0
    const trigger = { focus: () => focused++ }

    expect(restoreFocus(trigger)).toBe(true)
    expect(focused).toBe(1)
  })

  it("reports nothing to restore when there is no target", () => {
    expect(restoreFocus(null)).toBe(false)
  })
})

// https://github.com/spy4x/preact-components/issues/2114: a nested dialog still open at the restore
// leaves focus where the teardown drops it, so the restore tries once more after the commit.
describe("shouldRetryFocusReturn", () => {
  const body = { name: "body" }

  it("retries when focus fell to the body", () => {
    expect(shouldRetryFocusReturn(true, body, body)).toBe(true)
  })

  it("retries when nothing holds focus", () => {
    expect(shouldRetryFocusReturn(true, null, body)).toBe(true)
  })

  it("leaves focus that another element holds", () => {
    expect(shouldRetryFocusReturn(true, { name: "button" }, body)).toBe(false)
  })

  it("does not focus a trigger that left the page", () => {
    expect(shouldRetryFocusReturn(false, body, body)).toBe(false)
  })
})

describe("dialogTitleId", () => {
  it("keeps two framework ids apart", () => {
    expect(dialogTitleId("P0-0")).not.toBe(dialogTitleId("P0-1"))
  })

  it("names the element it belongs to, and stays a valid id", () => {
    expect(dialogTitleId("P0-7")).toBe("modal-title-P0-7")
  })
})

describe("guardWrapDirection", () => {
  it("always wraps the trailing guard to the first stop", () => {
    expect(guardWrapDirection("end", false, false)).toBe("first")
    expect(guardWrapDirection("end", false, true)).toBe("first")
    expect(guardWrapDirection("end", true, false)).toBe("first")
    expect(guardWrapDirection("end", true, true)).toBe("first")
  })

  it("wraps the leading guard to the first stop only on forward Tab from the dialog", () => {
    expect(guardWrapDirection("start", true, false)).toBe("first")
    expect(guardWrapDirection("start", true, true)).toBe("last")
    expect(guardWrapDirection("start", false, false)).toBe("last")
    expect(guardWrapDirection("start", false, true)).toBe("last")
  })
})

describe("focusEdgeStop", () => {
  function stop(accepts: boolean, onFocus: (target: object) => void) {
    const el = {
      focused: 0,
      focus() {
        this.focused++
        if (accepts) onFocus(el)
      },
    }
    return el
  }

  it("focuses the first stop when wrapping forward", () => {
    let active: unknown = null
    const first = stop(true, (el) => {
      active = el
    })
    const last = stop(true, (el) => {
      active = el
    })
    expect(focusEdgeStop([first, last], "first", () => active)).toBe(first)
    expect(first.focused).toBe(1)
    expect(last.focused).toBe(0)
  })

  it("focuses the last stop when wrapping backward", () => {
    let active: unknown = null
    const first = stop(true, (el) => {
      active = el
    })
    const last = stop(true, (el) => {
      active = el
    })
    expect(focusEdgeStop([first, last], "last", () => active)).toBe(last)
    expect(last.focused).toBe(1)
    expect(first.focused).toBe(0)
  })

  it("skips stops that refuse focus in either direction", () => {
    let active: unknown = null
    const set = (el: object) => {
      active = el
    }
    const refusedStart = stop(false, set)
    const middle = stop(true, set)
    const refusedEnd = stop(false, set)
    expect(focusEdgeStop([refusedStart, middle, refusedEnd], "first", () => active)).toBe(middle)
    expect(refusedStart.focused).toBe(1)
    expect(middle.focused).toBe(1)
    expect(refusedEnd.focused).toBe(0)

    active = null
    expect(focusEdgeStop([refusedStart, middle, refusedEnd], "last", () => active)).toBe(middle)
    expect(refusedEnd.focused).toBe(1)
    expect(middle.focused).toBe(2)
  })

  it("returns undefined for empty stops or when no stop accepts focus", () => {
    let active: unknown = null
    const refused = stop(false, (el) => {
      active = el
    })
    expect(focusEdgeStop([], "first", () => active)).toBeUndefined()
    expect(focusEdgeStop([], "last", () => active)).toBeUndefined()
    expect(focusEdgeStop([refused], "first", () => active)).toBeUndefined()
    expect(focusEdgeStop([refused], "last", () => active)).toBeUndefined()
  })
})

describe("isTabWrapEvent", () => {
  it("accepts plain Tab and Shift+Tab inside the open own dialog", () => {
    expect(isTabWrapEvent({ key: "Tab" }, true, true)).toBe(true)
    expect(isTabWrapEvent({ key: "Tab", isComposing: false, defaultPrevented: false }, true, true))
      .toBe(true)
  })

  it("refuses closed dialogs, nested dialogs, and open popovers", () => {
    expect(isTabWrapEvent({ key: "Tab" }, false, true)).toBe(false)
    expect(isTabWrapEvent({ key: "Tab" }, true, false)).toBe(false)
    expect(isTabWrapEvent({ key: "Tab" }, true, true, true)).toBe(false)
  })

  it("refuses composing, prevented, modified, and non-Tab events", () => {
    expect(isTabWrapEvent({ key: "Tab", isComposing: true }, true, true)).toBe(false)
    expect(isTabWrapEvent({ key: "Tab", defaultPrevented: true }, true, true)).toBe(false)
    expect(isTabWrapEvent({ key: "Tab", ctrlKey: true }, true, true)).toBe(false)
    expect(isTabWrapEvent({ key: "Tab", metaKey: true }, true, true)).toBe(false)
    expect(isTabWrapEvent({ key: "Tab", altKey: true }, true, true)).toBe(false)
    for (const key of ["Escape", "Enter", "tab", " "]) {
      expect(isTabWrapEvent({ key }, true, true), key).toBe(false)
    }
  })
})

describe("modalTabStops", () => {
  interface Candidate {
    control?: boolean
    editable?: boolean
    guard?: boolean
    hidden?: boolean
    nested?: boolean
    inert?: boolean
    negative?: boolean
    parent?: HTMLElement
    width?: number
    height?: number
    overflowX?: string
    overflowY?: string
  }

  /** Supply the browser's selector, visibility and layout results for one dialog. */
  function dialog() {
    const nodes: HTMLElement[] = []
    const container = { querySelectorAll: () => nodes } as unknown as Element
    function add(id: string, props: Candidate = {}) {
      const node = {
        id,
        parentElement: props.parent ?? container,
        hasAttribute: (name: string) =>
          name === "data-tab-guard" ? props.guard : name === "contenteditable" &&
            props.editable !== undefined,
        isContentEditable: props.editable,
        matches: (selector: string) => {
          if (selector === '[tabindex^="-"]') return props.negative
          if (selector === TABBABLE) return props.control || props.editable !== undefined
          return props.control
        },
        checkVisibility: (options: CheckVisibilityOptions) =>
          !(props.hidden && options.visibilityProperty),
        closest: (selector: string) =>
          selector === "dialog" ? (props.nested ? {} : container) : props.inert ? container : null,
        clientHeight: 10,
        clientWidth: 10,
        scrollHeight: props.height ?? 10,
        scrollWidth: props.width ?? 10,
        style: { overflowX: props.overflowX, overflowY: props.overflowY },
      } as HTMLElement
      nodes.push(node)
      return node
    }
    function stops() {
      const previous = globalThis.getComputedStyle
      globalThis.getComputedStyle = (el) => (el as HTMLElement).style
      try {
        return modalTabStops(container, null, false).map((node) => node.id)
      } finally {
        if (previous === undefined) Reflect.deleteProperty(globalThis, "getComputedStyle")
        else globalThis.getComputedStyle = previous
      }
    }
    return { add, stops }
  }

  it("skips guards and plain elements and keeps controls in order", () => {
    const { add, stops } = dialog()
    add("guard", { control: true, guard: true })
    add("text")
    expect(stops()).toEqual([])
    add("save", { control: true })
    add("cancel", { control: true })
    expect(stops()).toEqual(["save", "cancel"])
  })

  it("accepts editable hosts and keeps controls with invalid contenteditable", () => {
    const { add, stops } = dialog()
    add("editor", { editable: true })
    add("invalid", { editable: false })
    add("button", { control: true, editable: false })
    expect(stops()).toEqual(["editor", "button"])
  })

  it("excludes hidden, nested-dialog and inert controls", () => {
    const { add, stops } = dialog()
    add("hidden", { control: true, hidden: true })
    add("inner", { control: true, nested: true })
    add("inert", { control: true, inert: true })
    expect(stops()).toEqual([])
  })

  it("requires overflow and scrolling CSS on the same axis and honors negative tabindex", () => {
    const { add, stops } = dialog()
    add("fits", { overflowY: "auto", overflowX: "scroll" })
    add("vertical", { height: 11, overflowY: "auto" })
    add("horizontal", { width: 11, overflowX: "scroll" })
    add("clipped", { height: 11, overflowY: "hidden", overflowX: "auto" })
    add("visible", { width: 11, overflowX: "visible", overflowY: "scroll" })
    add("negative", { width: 11, overflowX: "auto", negative: true })
    expect(stops()).toEqual(["vertical", "horizontal"])
  })

  it("drops implicit scroll ancestors as descendants appear and keeps siblings in order", () => {
    const { add, stops } = dialog()
    const scroll = { height: 11, overflowY: "scroll" }
    const outer = add("outer", scroll)
    const wrapper = add("wrapper", { parent: outer })
    expect(stops()).toEqual(["outer"])
    const inner = add("inner", { ...scroll, parent: wrapper })
    expect(stops()).toEqual(["inner"])
    const parent = add("explicit", { ...scroll, control: true, parent: inner })
    add("first", { parent, control: true })
    add("second", { parent, control: true })
    add("last", scroll)
    expect(stops()).toEqual(["explicit", "first", "second", "last"])
  })
})

describe("collapseRadioGroups", () => {
  const button = (): RadioStop => ({ tagName: "BUTTON", type: "button" })
  const radio = (name: string, checked = false, form?: unknown): RadioStop => ({
    tagName: "INPUT",
    type: "radio",
    name,
    checked,
    form,
  })

  it("keeps only the checked radio whether it is first, middle, or last", () => {
    const close = button()
    for (const checkedIndex of [0, 1, 2]) {
      const radios = [0, 1, 2].map((i) => radio("plan", i === checkedIndex))
      const stops = [close, ...radios]
      expect(collapseRadioGroups(stops, close, false)).toEqual([close, radios[checkedIndex]])
      expect(collapseRadioGroups(stops, close, true)).toEqual([close, radios[checkedIndex]])
    }
  })

  it("keeps the checked radio even when focus sits on another radio in the group", () => {
    const a = radio("plan", true)
    const b = radio("plan", false)
    const c = radio("plan", false)
    expect(collapseRadioGroups([a, b, c], b, false)).toEqual([a])
    expect(collapseRadioGroups([a, b, c], b, true)).toEqual([a])
  })

  it("picks the first unchecked radio forward and the last backward", () => {
    const close = button()
    const a = radio("plan")
    const b = radio("plan")
    const c = radio("plan")
    expect(collapseRadioGroups([close, a, b, c], close, false)).toEqual([close, a])
    expect(collapseRadioGroups([close, a, b, c], close, true)).toEqual([close, c])
  })

  it("keeps the focused radio in an unchecked group regardless of direction", () => {
    const close = button()
    const a = radio("plan")
    const b = radio("plan")
    const c = radio("plan")
    expect(collapseRadioGroups([close, a, b, c], b, false)).toEqual([close, b])
    expect(collapseRadioGroups([close, a, b, c], b, true)).toEqual([close, b])
  })

  it("separates groups by name and by form, treating null and undefined as the same", () => {
    const formA = { id: "a" }
    const formB = { id: "b" }
    const a1 = radio("plan", true, formA)
    const a2 = radio("plan", false, formA)
    const b1 = radio("plan", false, formB)
    const b2 = radio("plan", true, formB)
    const other1 = radio("tier", false, formA)
    const other2 = radio("tier", true, formA)
    const looseNull = radio("free", true, null)
    const looseUndef = radio("free", false, undefined)
    expect(
      collapseRadioGroups([a1, a2, b1, b2, other1, other2, looseNull, looseUndef], null, false),
    ).toEqual([a1, b2, other2, looseNull])
  })

  it("keeps unnamed radios as individual stops in DOM order", () => {
    const close = button()
    const u1 = radio("")
    const u2 = radio("")
    const stops = [close, u1, u2]
    expect(collapseRadioGroups(stops, close, false)).toEqual(stops)
    expect(collapseRadioGroups(stops, close, true)).toEqual(stops)
  })
})

describe("bindEscapeClose keydownTarget", () => {
  const handlers: EscapeCloseHandlers = { keydown: () => {}, cancel: () => {} }

  function recordingTarget() {
    const calls: (string | ((event: Event) => void))[] = []
    return {
      calls,
      addEventListener(type: string, listener: (event: Event) => void) {
        calls.push(type, listener)
      },
      removeEventListener(type: string, listener: (event: Event) => void) {
        calls.push(`-${type}`, listener)
      },
    }
  }

  it("binds keydown on keydownTarget and cancel on target, then unbinds both", () => {
    const dialog = recordingTarget()
    const doc = recordingTarget()

    const unbind = bindEscapeClose(dialog, escapeCloseStrategy(false), handlers, doc)

    expect(doc.calls).toEqual(["keydown", handlers.keydown])
    expect(dialog.calls).toEqual(["cancel", handlers.cancel])

    unbind()

    expect(doc.calls).toEqual(["keydown", handlers.keydown, "-keydown", handlers.keydown])
    expect(dialog.calls).toEqual(["cancel", handlers.cancel, "-cancel", handlers.cancel])
  })
})

describe("eventTargetsModal", () => {
  const outer = { name: "outer" }
  const inner = { name: "inner" }
  const unmanaged = { name: "lightbox" }

  it("accepts events targeting the dialog itself regardless of stack position", () => {
    expect(eventTargetsModal(outer, outer, [outer, inner], [outer, inner])).toBe(true)
    expect(eventTargetsModal(inner, inner, [outer, inner], [outer, inner])).toBe(true)
  })

  it("refuses events targeting a different dialog", () => {
    expect(eventTargetsModal(inner, outer, [outer, inner], [outer, inner])).toBe(false)
    expect(eventTargetsModal(unmanaged, outer, [outer], [outer, unmanaged])).toBe(false)
  })

  it("accepts events outside every dialog only for the top modal with no unmanaged modal open", () => {
    expect(eventTargetsModal(null, outer, [outer], [outer])).toBe(true)
    expect(eventTargetsModal(null, inner, [outer, inner], [outer, inner])).toBe(true)
    expect(eventTargetsModal(null, outer, [outer, inner], [outer, inner])).toBe(false)
    expect(eventTargetsModal(null, outer, [outer], [outer, unmanaged])).toBe(false)
    expect(eventTargetsModal(null, inner, [outer, inner], [outer, inner, unmanaged])).toBe(false)
  })
})

describe("modalBodyScrollAttrs", () => {
  it("removes all scroll and region attributes when the body does not overflow", () => {
    expect(
      modalBodyScrollAttrs({
        overflows: false,
        headingId: "modal-title-1",
        hasTitle: true,
        ariaLabel: "Fallback",
      }),
    ).toEqual({
      tabindex: null,
      role: null,
      "aria-labelledby": null,
      "aria-label": null,
    })
  })

  it("prefers the heading id when the modal overflows and has a title", () => {
    expect(
      modalBodyScrollAttrs({
        overflows: true,
        headingId: "modal-title-1",
        hasTitle: true,
        ariaLabel: "Ignored",
      }),
    ).toEqual({
      tabindex: "0",
      role: "region",
      "aria-labelledby": "modal-title-1",
      "aria-label": null,
    })
  })

  it("falls back to ariaLabel when the modal overflows without a title", () => {
    expect(
      modalBodyScrollAttrs({
        overflows: true,
        headingId: "modal-title-1",
        hasTitle: false,
        ariaLabel: "Keyboard shortcuts",
      }),
    ).toEqual({
      tabindex: "0",
      role: "region",
      "aria-labelledby": null,
      "aria-label": "Keyboard shortcuts",
    })
  })

  it("keeps tabindex without role or dangling labels when neither title nor ariaLabel exists", () => {
    expect(
      modalBodyScrollAttrs({
        overflows: true,
        headingId: "modal-title-1",
        hasTitle: false,
        ariaLabel: "   ",
      }),
    ).toEqual({
      tabindex: "0",
      role: null,
      "aria-labelledby": null,
      "aria-label": null,
    })
  })
})

describe("focusInitialField", () => {
  interface StubState {
    active: unknown
  }

  function field(
    state: StubState,
    attrs: Omit<InitialField, "focus"> = {},
    acceptsFocus = true,
  ): InitialField {
    const el: InitialField = {
      ...attrs,
      focus: () => {
        if (acceptsFocus) state.active = el
      },
    }
    return el
  }

  const radio = (
    state: StubState,
    name: string,
    checked = false,
    form?: unknown,
    acceptsFocus = true,
  ): InitialField =>
    field(state, { tagName: "INPUT", type: "radio", name, checked, form }, acceptsFocus)

  const text = (state: StubState, acceptsFocus = true): InitialField =>
    field(state, { tagName: "INPUT", type: "text" }, acceptsFocus)

  it("focuses the checked radio whether it is first, middle, or last", () => {
    for (const checkedIndex of [0, 1, 2]) {
      const state: StubState = { active: null }
      const radios = [0, 1, 2].map((i) => radio(state, "role", i === checkedIndex))
      expect(focusInitialField(radios, () => state.active)).toBe(radios[checkedIndex])
      expect(state.active).toBe(radios[checkedIndex])
    }
  })

  it("focuses the last checked radio when more than one radio in the group is checked", () => {
    const state: StubState = { active: null }
    const first = radio(state, "role", false)
    const second = radio(state, "role", true)
    const third = radio(state, "role", true)
    expect(focusInitialField([first, second, third], () => state.active)).toBe(third)
    expect(state.active).toBe(third)
  })

  it("focuses the first radio when none is checked", () => {
    const state: StubState = { active: null }
    const first = radio(state, "role")
    const second = radio(state, "role")
    expect(focusInitialField([first, second], () => state.active)).toBe(first)
    expect(state.active).toBe(first)
  })

  it("falls back to the first focusable radio when the checked radio refuses focus", () => {
    const state: StubState = { active: null }
    const first = radio(state, "role")
    const checked = radio(state, "role", true, undefined, false)
    expect(focusInitialField([first, checked], () => state.active)).toBe(first)
    expect(state.active).toBe(first)
  })

  it("continues past a refused first radio and refused checked radio to the next radio", () => {
    const state: StubState = { active: null }
    const first = radio(state, "role", false, undefined, false)
    const second = radio(state, "role")
    const checked = radio(state, "role", true, undefined, false)
    expect(focusInitialField([first, second, checked], () => state.active)).toBe(second)
    expect(state.active).toBe(second)
  })

  it("does not group unnamed radios or radios without a name property", () => {
    const state: StubState = { active: null }
    const emptyName = radio(state, "")
    const checkedEmpty = radio(state, "", true)
    expect(focusInitialField([emptyName, checkedEmpty], () => state.active)).toBe(emptyName)

    const missingState: StubState = { active: null }
    const missingName = field(missingState, { tagName: "INPUT", type: "radio", checked: false })
    const checkedMissing = field(missingState, { tagName: "INPUT", type: "radio", checked: true })
    expect(focusInitialField([missingName, checkedMissing], () => missingState.active)).toBe(
      missingName,
    )
  })

  it("scopes radio groups by form and treats null and undefined as the same scope", () => {
    const formA = { id: "a" }
    const formB = { id: "b" }

    const separateForms: StubState = { active: null }
    const a1 = radio(separateForms, "role", false, formA)
    const a2 = radio(separateForms, "role", false, formA)
    const b1 = radio(separateForms, "role", true, formB)
    expect(focusInitialField([a1, a2, b1], () => separateForms.active)).toBe(a1)

    const looseState: StubState = { active: null }
    const looseUndef = radio(looseState, "role", false, undefined)
    const looseNull = radio(looseState, "role", true, null)
    expect(focusInitialField([looseUndef, looseNull], () => looseState.active)).toBe(looseNull)

    const mixedState: StubState = { active: null }
    const looseFirst = radio(mixedState, "role", false, null)
    const scopedChecked = radio(mixedState, "role", true, formA)
    expect(focusInitialField([looseFirst, scopedChecked], () => mixedState.active)).toBe(looseFirst)
  })

  it("keeps distinct radio names separate within the same form", () => {
    const form = { id: "a" }
    const state: StubState = { active: null }
    const roleFirst = radio(state, "role", false, form)
    const planChecked = radio(state, "plan", true, form)
    expect(focusInitialField([roleFirst, planChecked], () => state.active)).toBe(roleFirst)
  })

  it("focuses a non-radio field before a checked radio group", () => {
    const state: StubState = { active: null }
    const name = text(state)
    const roleFirst = radio(state, "role")
    const roleChecked = radio(state, "role", true)
    expect(focusInitialField([name, roleFirst, roleChecked], () => state.active)).toBe(name)
  })

  it("skips a non-radio field that refuses focus and lands on the checked radio", () => {
    const state: StubState = { active: null }
    const locked = text(state, false)
    const roleFirst = radio(state, "role")
    const roleChecked = radio(state, "role", true)
    expect(focusInitialField([locked, roleFirst, roleChecked], () => state.active)).toBe(
      roleChecked,
    )
  })

  it("returns undefined when no field exists or every field refuses focus", () => {
    const state: StubState = { active: null }
    expect(focusInitialField([], () => state.active)).toBeUndefined()
    const refused = radio(state, "role", false, undefined, false)
    expect(focusInitialField([refused], () => state.active)).toBeUndefined()
  })
})
