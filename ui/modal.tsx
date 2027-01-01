import { join } from "@spy4x/preact-cn/join"
import { IconXMark } from "@spy4x/preact-icons"
import type { ComponentChildren, JSX } from "preact"
import { useEffect, useId, useLayoutEffect, useRef, useState } from "preact/hooks"
import { useBackdropPress } from "./backdrop-press.ts"
import {
  BUTTON_ICON,
  BUTTON_ICON_MD,
  BUTTON_LOOK,
  BUTTON_SPACED_LAYOUT,
  DIALOG_ACTIONS,
} from "./plain-classes.ts"
import { acquireScrollLock } from "./scroll-lock.ts"
import {
  backdropClickDismisses,
  backdropDismissesByDefault,
  bindEscapeClose,
  dialogTitleId,
  DISMISS_KEY,
  escapeCloseStrategy,
  eventTargetsModal,
  type FocusableElement,
  focusEdgeStop,
  focusInitialField,
  guardWrapDirection,
  isDismissKey,
  isTabWrapEvent,
  modalBodyScrollAttrs,
  modalTabStops,
  platformCloseHandler,
  restoreFocus,
  shouldRetargetFocus,
  shouldRetryFocusReturn,
  supportsClosedBy,
  type TabGuardEdge,
} from "./modal-internals.ts"

export { backdropDismissesByDefault }

/** Open `Modal` elements in opening order, so Escape from outside any dialog closes only the top one. */
const openModals: HTMLDialogElement[] = []
/** Escape events already claimed by a `Modal`, so one dispatch never closes two dialogs. */
const handledEscapes = new WeakSet<Event>()

/** Chromium can restore focus but drop keystrokes while a caret or selection remains inside. */
function closeDialog(dialog: HTMLDialogElement) {
  const selection = dialog.ownerDocument.getSelection()
  if (
    selection?.rangeCount === 1 && dialog.contains(selection.getRangeAt(0).commonAncestorContainer)
  ) {
    selection.removeAllRanges()
  }
  dialog.close()
}

/** Visual register of a {@link Modal}: a plain surface or a destructive one. */
export type DialogTone = "default" | "danger"

/**
 * How a {@link Modal} announces itself to assistive technology.
 *
 * `"dialog"` is the ordinary panel. `"alertdialog"` is the one that stops everything until it is
 * answered — a destructive confirmation is the case the role exists for — and a screen reader
 * treats it the way it treats an alert: it interrupts, and it reads the dialog's description out
 * with its name rather than waiting to be asked for the body. The role does not supply that
 * description; the dialog still has to point at the element holding the question through
 * {@link ModalProps.ariaDescribedBy}.
 */
export type DialogRole = "dialog" | "alertdialog"

export interface ModalProps {
  /**
   * Whether the dialog is on screen.
   *
   * Left out, the dialog is uncontrolled: {@link ModalProps.defaultOpen} seeds internal state and
   * the caller drives every later change through {@link ModalProps.onClose}. Given, the prop is the
   * single source of truth — the parent owns the flag, which is the usual shape when a button on a
   * page owns the dialog.
   */
  open?: boolean
  /** Initial open state when the dialog is uncontrolled. Defaults to `false`. */
  defaultOpen?: boolean
  /**
   * Close-request port, called on Escape, a backdrop click, the header control and (from
   * `ConfirmDialog`) the cancel action. Return `false` to refuse: the dialog stays open. Refusal is
   * what makes the close cancellable; every other return value, `undefined` included, accepts it.
   *
   * Whichever path a close arrives down, the port called is the one from the **most recent** render,
   * not the one this dialog opened with. That is what makes an inline `onClose={() => setStep(step -
   * 1)}` safe: it reads the step the parent has now.
   *
   * Escape is the one path with an exception, and only on a platform that ignores `closedby` (no
   * shipping WebKit): there the platform closes the dialog itself before the port can answer, and a
   * refusal is honoured by showing the dialog again, with a brief flash — see the support contract
   * on {@link Modal}.
   */
  onClose?: () => boolean | void
  /**
   * Title, and by default the dialog's accessible name.
   *
   * With a title, this component owns both halves of the `aria-labelledby` ↔ `id` correspondence:
   * the id it writes on the title element is the id it references, and it is generated per dialog so
   * two dialogs on one page never share it. Without a title, `aria-label` from
   * {@link ModalProps.ariaLabel} is used instead — never both, because an accessible name has one
   * source.
   */
  title?: ComponentChildren
  /** Accessible name used when there is no title. Ignored when a title is given; the title wins. */
  ariaLabel?: string
  /**
   * Id of the element that describes the dialog — the question it asks, the sentence it opens with.
   *
   * Written as `aria-describedby`, which is what makes a screen reader read the body out after the
   * name instead of announcing a title and two buttons. This component does not generate it: the
   * description lives in the caller's own children, so only the caller can say which element it is.
   * `ConfirmDialog` is the worked example.
   *
   * Left out, nothing is referenced. A description pointing at a missing or empty element is worse
   * than none, because a screen reader then reads a name and silence where the caller believes it
   * reads the question.
   */
  ariaDescribedBy?: string
  /** Id for the title element. Generated when absent. */
  titleId?: string
  /**
   * How the dialog announces itself. Defaults to `"dialog"`; see {@link DialogRole}.
   *
   * This is about the announcement, not the tone: {@link ModalProps.tone} paints a destructive panel
   * red, and a red panel that a screen reader reads as an ordinary dialog is exactly the mismatch
   * this prop exists to close.
   */
  role?: DialogRole
  /** Body content. */
  children?: ComponentChildren
  /**
   * Footer buttons, below the body, laid out as `DialogActions` lays them out: Cancel first and the
   * submit last, stacked full width on a phone and right-aligned in one row from `sm`.
   */
  footer?: ComponentChildren
  /**
   * Accessible name of the header dismiss control, and the control's own switch.
   *
   * No default, and deliberately not one: this label decides whether the header carries a dismiss
   * control at all, so defaulting it would put a close button on every dialog that never asked for
   * one. `ConfirmDialog` supplies its close label unless a footer button already has that name.
   */
  cancelLabel?: string
  /** Colour register of the dialog. Defaults to `"default"`. */
  tone?: DialogTone
  /**
   * Whether a click on the backdrop closes the dialog. Defaults to `true`.
   *
   * Native `<dialog>` does not dismiss on a backdrop click; see {@link isBackdropClick}. Both the
   * press and the release must land on the backdrop, so a text selection dragged out of the panel
   * leaves it open.
   */
  closeOnBackdrop?: boolean
  /** Stamps `data-e2e` on the dialog element. */
  dataE2E?: string
  /**
   * Extra utilities for the dialog element, appended after its own and not merged into them, so
   * `tailwind-merge` stays out of the bundle. To replace one of the dialog's own utilities, mark the
   * replacement important with a trailing `!`, such as `max-w-2xl!`.
   */
  class?: string
}

/**
 * Modal dialog (popup over the page): the platform's `<dialog>` opened with `showModal()` in the
 * top layer, with focus kept inside, Escape to close, a backdrop and the page scroll locked.
 * If the browser focuses the header's close button, the first editable field in the body takes
 * focus instead; when that field is a named radio group, its selected radio takes focus. A
 * caller's `autofocus` takes precedence.
 *
 * **What covers it.** This repository has no DOM environment, and the behaviour a modal is mostly
 * made of — top-layer stacking, focus containment, Escape, `::backdrop` — is the *browser's*,
 * reached through `showModal()`. A partial DOM shim would test the shim instead of the component,
 * so the decisions this file makes are exported as pure functions ({@link isBackdropClick},
 * {@link backdropClickDismisses}, {@link scrollLockPadding}, {@link shouldRetargetFocus},
 * {@link restoreFocus}, {@link dialogTitleId}) and the colocated suite covers them plus the
 * rendered markup. The browser checks in `pages/checks/ui/modal.ts` drive the guide's demos in
 * headless Chromium with real key presses and clicks: the trigger opens a `:modal` dialog and focus
 * moves into it; Escape closes it through the port the parent passed most recently; focus lands
 * back on the trigger; a backdrop click closes it; a `ConfirmDialog` that refuses Escape stays open,
 * with `closedby` honoured and without it; and the scroll lock pads the body, keeps that padding
 * under a second overlay and gives the page its own styles back. Tab from the last stop wraps to
 * the first, Shift+Tab from the first wraps to the last, and Escape closes the dialog after
 * wrapping; `pages/e2e/ui/modal.spec.ts` covers that with real Tab presses, plus a single-control
 * dialog, a nested `ConfirmDialog`, an open `HelpPopover`, trailing media/editable/scroller/radio
 * stops, multi-stop date and playable video/audio controls, Escape after a loading placeholder
 * swaps to short content (or after focus drops to `document.body`), and axe-core on a scrolling
 * plain-list body with its only control in the footer. No check measures that the padding
 * equals the scrollbar's width.
 *
 * **The focus restore, and why it stays.** The `target.focus()` in the effect's cleanup is for an
 * engine that does not hand focus back when a dialog closes. Chromium does, so no check covers the
 * call: deleting it leaves the focus-return check green, which asserts what a person experiences
 * and cannot tell this component's restore from the platform's. The call stays: it costs a focus on
 * an element that already has it. The one retry after the commit ({@link shouldRetryFocusReturn})
 * is covered: when a `ConfirmDialog` inside the `Modal` closes both in one render, Chromium hands
 * focus to no one, and the spec for that path fails without the retry.
 *
 * **The `closedby` support contract, and what changes without it.** A refused Escape is honourable
 * only where the platform honours `closedby`: the attribute keeps the platform's uncancellable close
 * out of the picture, and the component's own `keydown` listener then routes Escape through
 * {@link ModalProps.onClose} before anything has closed. No shipping WebKit honours it — Chrome/Edge
 * 134+, Firefox 141+, Safari preview only — so the attribute alone is not a contract. Where
 * `HTMLDialogElement` has no `closedBy` the attribute is inert, uncancelled Escape closes the dialog
 * whatever the port answers, and the component registers both `keydown` and `cancel`: `cancel` is
 * not cancelable — `preventDefault()` inside it is a measured no-op — so uncancelled Escape still
 * *tells* the port rather than asking it, and the component's own open state follows the dialog,
 * while a `defaultPrevented` Escape that was not stopped (such as a closed `Combobox` or `TagInput`)
 * never fires `cancel` and is routed through `keydown`. Partitioning the two by `defaultPrevented`
 * keeps one Escape from reaching the port twice. That `cancel` handling is the whole point of the
 * branch: believing a refusal there is what left the component reporting `"refused"` for a dialog
 * that had already closed. {@link supportsClosedBy} detects the capability,
 * {@link escapeCloseStrategy} turns it into a plan, {@link bindEscapeClose} registers the listeners
 * and {@link platformCloseHandler} is the fallback's reaction.
 *
 * Component-initiated closes are unaffected and stay refusable everywhere: a refused header control
 * or backdrop click keeps the dialog open on every platform, because nothing has closed it yet. Two
 * consequences of the fallback, stated plainly. On a platform that ignores `closedby` the platform
 * closes the dialog before the port answers. A refusing port gets its dialog back, whoever owns
 * `open`: once the platform's `close` event fires, `showModal()` puts it in the top layer again, so
 * the refusal holds after a one-frame flash and focus moves into the dialog a second time; the open
 * state never changed, so the scroll lock is never released. A caller that owns `open` and accepts
 * must move that flag to `false`, or its own state will claim an open dialog the platform has
 * closed. Which of the two branches ran is decided at effect time from
 * `HTMLDialogElement.prototype`, so the rendered markup never varies — the attribute is always
 * there.
 *
 * Two browser checks in `pages/checks/ui/modal.ts` stand Chromium in for that engine by taking
 * `closedBy` off `HTMLDialogElement.prototype` and the `closedby` attribute off the open dialog: an
 * uncontrolled dialog's Escape fires the platform's `cancel`, the element leaves the page and the
 * scroll lock is released; a busy `ConfirmDialog` refuses, and the platform's close is undone, so
 * its panel ends open and modal. That is a simulation, not WebKit: what a real Safari
 * does with the `cancel` listener is unverified.
 *
 * **The `open` attribute is deliberately not rendered.** A `<dialog open>` is a *non-modal* dialog:
 * it sits in the document flow with no top layer, no focus containment and no `cancel` event, and
 * `showModal()` on it throws `InvalidStateError` — measured in headless Chromium, and the reason the
 * first version of this component never actually became modal in a browser even though the markup
 * looked right. So the dialog element renders closed and every open goes through `showModal()` in an
 * effect. The consequence, stated plainly: an `open` modal server-renders as a closed element and
 * appears at hydration. Modals are opened by interaction in every consumer this package has, so the
 * alternative — rendering it open and being unable to make it modal at all — is not on the table.
 *
 * `document` is touched in effects and event handlers only, so the server render stays clean and
 * hydration has no mismatch to resolve.
 */
export function Modal(
  {
    open,
    defaultOpen = false,
    onClose,
    title,
    ariaLabel,
    ariaDescribedBy,
    titleId,
    children,
    footer,
    cancelLabel,
    role = "dialog",
    tone = "default",
    closeOnBackdrop = backdropDismissesByDefault,
    dataE2E,
    class: className,
  }: ModalProps,
): JSX.Element | null {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const syncBodyRef = useRef<() => void>(() => {})
  const teardown = useRef<() => void>()
  const hasTitle = Boolean(title)
  // What the *latest* render passed, kept where the Escape listener can reach it.
  //
  // The lifecycle effect below runs once per open, so everything it closes over is frozen at the
  // moment the dialog opened — and the close port is the one thing in there a parent routinely
  // changes between renders. An inline `onClose={() => setStep(step - 1)}` is a new function reading
  // a new value on every render, and Escape used to call the one from the opening render: a wizard
  // closed to the step it was on when the dialog appeared, every time, and only when the user
  // pressed Escape rather than clicking.
  //
  // Adding `onClose` to the effect's dependency list is the obvious alternative and is wrong: an
  // inline port has a new identity every render, so the effect would tear the dialog down and
  // re-open it under the user.
  //
  // **What makes the write below safe, and what would stop it.** It happens during the render, not
  // from an effect, and that is a deliberate choice against this renderer's timing: Preact renders
  // synchronously and defers effects behind a frame, so between a commit and its effects there is a
  // real window in which a key press can land — and an effect-synced ref would still be holding the
  // previous render's port for the whole of it. The write is safe here because a render in this
  // renderer is never speculative: it is not started for a state the user may never see, never
  // abandoned, and never replayed, so the value written is always the one the user is looking at.
  // A renderer that rendered concurrently would break that and take this with it, because a
  // discarded render would have written its port into the ref on the way out. Nothing in this
  // repository can tell the two implementations apart — swap this for a `useEffect` that syncs the
  // same ref and the whole suite and every browser check stay green — so the reason is written here
  // rather than left to be rediscovered.
  const latest = useRef({
    onClose,
    controlled: open !== undefined,
    headingId: "",
    hasTitle,
    ariaLabel,
  })
  latest.current = {
    onClose,
    controlled: open !== undefined,
    headingId: "",
    hasTitle,
    ariaLabel,
  }
  // The id comes from the framework's own hook, as everywhere else in this package. It is derived
  // from where this component sits in the tree, so it is stable across a dialog's re-renders, unique
  // among the dialogs of one page, and — the part a module counter got wrong — the same string in
  // the server's render and the browser's: a counter that lives for the life of the process numbers
  // the second request's dialog differently from the first's, and hydration then finds a title id
  // the server never wrote. A caller that needs to know the id (a dismiss button outside the dialog,
  // a `ConfirmDialog` heading) passes one instead.
  //
  // Called unconditionally, never inside the `??` below: a hook skipped on the renders where a
  // caller supplies an id would shift every later hook's slot the moment that prop changed.
  const generatedHeadingId = dialogTitleId(useId())
  const headingId = titleId ?? generatedHeadingId
  latest.current.headingId = headingId
  // Open flag and scroll-lock padding are local visual state; which dialog is open, and what
  // confirming it does, arrive as props and ports.
  const [internalOpen, setInternalOpen] = useState(defaultOpen)
  const isOpen = open ?? internalOpen

  // Both of these are rebuilt every render and both read only the ref and a setter, so the copy the
  // effect captured at open time behaves exactly like the one this render made. That is the point:
  // stale *identity* is harmless once nothing stale is closed over.
  const settleOpen = (next: boolean) => {
    if (!latest.current.controlled) setInternalOpen(next)
  }

  /**
   * Route one close attempt through the port.
   *
   * @param dialog The dialog element to close.
   * @returns Whether the close was accepted.
   */
  const requestClose = (dialog: HTMLDialogElement): boolean => {
    if (latest.current.onClose?.() === false) return false
    closeDialog(dialog)
    settleOpen(false)
    return true
  }

  // Restore focus during the closing commit so immediate typing reaches the opener.
  useLayoutEffect(() => () => teardown.current?.(), [isOpen])

  // Wait for the launching menu or sheet to return focus before capturing the opener.
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (!isOpen) return

    // `showModal()`, never the `open` attribute — this element deliberately renders without it.
    // Measured: a dialog carrying `open` is *non-modal*, and `showModal()` then throws
    // `InvalidStateError: The dialog is already open as a non-modal dialog`. So the markup cannot
    // pre-open the dialog, and the top layer, focus containment, `::backdrop` and the `cancel` event
    // all follow from this call and nothing else. A dialog already in the modal state — a second
    // render while open — is left alone rather than re-entered.
    //
    // Let the browser honour autofocus and decide which fields can actually receive focus.
    const show = () => {
      dialog.showModal()
      if (!dialog.querySelector(":scope > header > button:focus")) return
      const fields = dialog.querySelectorAll<HTMLElement>(
        ":scope > div :is(input, select, textarea, [contenteditable]):not(:disabled, [readonly])",
      )
      const eligible: HTMLElement[] = []
      for (const field of fields) {
        if (
          field.tabIndex < 0 ||
          field.closest("dialog") !== dialog ||
          field.closest("[hidden], [inert], [aria-hidden=true]")
        ) continue
        if (field.matches("input:is([type=button], [type=submit], [type=reset], [type=image])")) {
          continue
        }
        if (field.hasAttribute("contenteditable") && !field.isContentEditable) continue
        eligible.push(field)
      }
      focusInitialField(eligible, () => document.activeElement)
    }

    // The trigger focus comes back to: captured before `showModal()` moves focus into the dialog.
    let target: FocusableElement | null = null
    if (!dialog.matches(":modal")) {
      target = document.activeElement as FocusableElement | null
      show()
    }
    if (!openModals.includes(dialog)) openModals.push(dialog)

    // Scroll lock. Locking the page removes its scrollbar, which *widens* the layout — measured at a
    // 1000px viewport: `documentElement.clientWidth` goes 985 → 1000 — so the body is padded by
    // exactly that gain for as long as the lock lasts. The lock is the package's shared one, counted
    // across every open overlay: a Modal over another Modal or over a `CommandPalette` adds a holder
    // instead of measuring a page that has no scrollbar left, and the page unlocks only when the last
    // overlay closes.
    const lock = acquireScrollLock()

    // Escape is handled here, not by the platform — but *how* depends on whether the platform honours
    // `closedby`. Two measured facts set the table:
    //
    // 1. The `cancel` event is **not cancelable** — `event.preventDefault()` inside it is a no-op and
    //    the dialog closes anyway (verified for a raw `<dialog>` in Chromium 151, with and without
    //    `closedby`). So a refusal routed through `cancel` never refused anything.
    // 2. With `closedby="none"` the platform does not close on Escape at all, and `cancel` does not
    //    even fire — but `keydown` still reaches the dialog, which is the event that can be routed
    //    through the port before anything has decided to close.
    //
    // `closedby="none"` is on the rendered element for exactly this reason: it takes the uncancellable
    // platform close out of the picture so the refusal is ours to honour. `close()` still works, which
    // is what `requestClose` calls once the port accepts. But the attribute is honoured by Chrome/Edge
    // 134+ and Firefox 141+ and by no shipping WebKit, so it cannot be the whole mechanism: on a
    // platform that ignores it, uncancelled Escape closes the dialog regardless of the port while a
    // `defaultPrevented` Escape never fires `cancel`. `escapeCloseStrategy` picks the listeners for
    // each world, `bindEscapeClose` registers them, and `platformCloseHandler` is what the fallback
    // does about a close it cannot stop.
    const escapeStrategy = escapeCloseStrategy(
      supportsClosedBy(globalThis.HTMLDialogElement?.prototype),
    )

    // Listen on `document` in the bubble phase so child `stopPropagation()` still wins, while an
    // Escape that fires from `document.body` after focused content disappears still closes the
    // topmost open `Modal` (and leaves nested dialogs closing alone). Where `closedby` is ignored
    // (`escapeStrategy.listensForCancel`), `onlyPrevented` limits this listener to
    // `defaultPrevented` Escape events that were not stopped; uncancelled Escape stays with
    // `onCancel` below.
    let lastTabBackward = false
    const onKeyDown = (event: KeyboardEvent) => {
      // The dialog may already be closing down a path that did not refresh this render, which is what
      // the second argument rules out.
      const target = event.target as Element | null
      const closestDialog = target?.closest?.("dialog") ?? null
      const ownDialog = closestDialog === dialog
      const isModalOpen = dialog.open || dialog.matches(":modal")
      const insidePopover = Boolean(target?.closest?.(":popover-open"))
      if (isTabWrapEvent(event, isModalOpen, ownDialog, insidePopover)) {
        lastTabBackward = event.shiftKey
        if (modalTabStops(dialog, document.activeElement, event.shiftKey).length === 0) {
          event.preventDefault()
        }
        return
      }
      if (event.key !== DISMISS_KEY || handledEscapes.has(event)) return
      const targetsModal = eventTargetsModal(
        closestDialog,
        dialog,
        openModals,
        closestDialog === null ? [...document.querySelectorAll("dialog:modal")] : [],
      )
      if (!isDismissKey(event, isModalOpen, targetsModal, escapeStrategy.listensForCancel)) return
      handledEscapes.add(event)
      requestClose(dialog)
    }

    // Two sr-only sentinels wrap Tab only after focus actually exits the dialog's edges, so native
    // multi-stop controls (date fields, playable video/audio) and iframes keep their inner Tab
    // order intact.
    const makeGuard = (edge: TabGuardEdge) => {
      const guard = document.createElement("span")
      guard.tabIndex = 0
      guard.setAttribute("data-tab-guard", "")
      guard.className = "sr-only"
      guard.addEventListener("focus", (event) => {
        const direction = guardWrapDirection(
          edge,
          event.relatedTarget === dialog,
          lastTabBackward,
        )
        focusEdgeStop(
          modalTabStops(dialog, null, direction === "last"),
          direction,
          () => document.activeElement,
        )
      })
      return guard
    }
    const startGuard = makeGuard("start")
    const endGuard = makeGuard("end")

    // Where it is ignored, the platform owns uncancelled Escape: `cancel` fires with the close
    // already under way and uncancellable, so the port is told rather than asked. An accepted close
    // settles the component's own state closed, and the lifecycle cleanup then runs as for any other
    // close: scroll lock released, focus restored.
    //
    // A refused close keeps the dialog, whoever owns `open`: the platform's close cannot be stopped,
    // but it can be undone. `close` fires as a task after `cancel`, and `showModal()` on the closed
    // element puts it back in the top layer. The scroll lock was never released, because `isOpen`
    // never changed. `disposed` stops a re-show on an element this effect no longer owns.
    let disposed = false
    const reshow = () => {
      if (disposed || !dialog.isConnected || dialog.open) return
      startGuard.tabIndex = -1
      endGuard.tabIndex = -1
      try {
        show()
      } finally {
        startGuard.tabIndex = 0
        endGuard.tabIndex = 0
      }
    }
    const onCancel = platformCloseHandler({
      refusalHolds: escapeStrategy.refusalHolds,
      onClose: () => latest.current.onClose?.(),
      settleOpen,
      reopen: () => dialog.addEventListener("close", reshow, { once: true }),
    })

    const unbindEscape = bindEscapeClose(
      dialog,
      escapeStrategy,
      { keydown: onKeyDown, cancel: onCancel },
      document,
    )

    // Keep the body reachable by keyboard and named only while it actually scrolls.
    const body = bodyRef.current
    const applyBodyAttrs = (overflows: boolean) => {
      if (!body) return
      const attrs = modalBodyScrollAttrs({
        overflows,
        headingId: latest.current.headingId,
        hasTitle: latest.current.hasTitle,
        ariaLabel: latest.current.ariaLabel,
      })
      for (const [name, value] of Object.entries(attrs)) {
        if (value === null) body.removeAttribute(name)
        else body.setAttribute(name, value)
      }
    }
    const syncBodyAttrs = () => {
      if (!body) return
      applyBodyAttrs(body.scrollHeight > body.clientHeight || body.scrollWidth > body.clientWidth)
    }
    syncBodyRef.current = syncBodyAttrs
    let resizeObserver: ResizeObserver | undefined
    let mutationObserver: MutationObserver | undefined
    if (body) {
      syncBodyAttrs()
      if (typeof ResizeObserver === "function") {
        resizeObserver = new ResizeObserver(syncBodyAttrs)
        resizeObserver.observe(body)
      }
      if (typeof MutationObserver === "function") {
        mutationObserver = new MutationObserver(syncBodyAttrs)
        mutationObserver.observe(body, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ["hidden", "open", "class", "style"],
        })
      }
    }

    dialog.prepend(startGuard)
    dialog.append(endGuard)

    teardown.current = () => {
      teardown.current = undefined
      disposed = true
      const stackIndex = openModals.indexOf(dialog)
      if (stackIndex !== -1) openModals.splice(stackIndex, 1)
      resizeObserver?.disconnect()
      mutationObserver?.disconnect()
      syncBodyRef.current = () => {}
      applyBodyAttrs(false)
      startGuard.remove()
      endGuard.remove()
      dialog.removeEventListener("close", reshow)
      unbindEscape()
      lock.release()

      // Read the captured trigger before the close and restore after it: closing is what releases
      // the dialog's hold on focus, so a restore written before it has nothing to hold on to.
      // Nothing here asks whether the dialog still holds focus — see `shouldRetargetFocus` for why
      // that question cannot decide anything. What the restore is for, and what covers it, is the
      // focus-restore paragraph on `Modal`.
      if (dialog.open || dialog.matches(":modal")) closeDialog(dialog)
      if (!shouldRetargetFocus(target)) return
      restoreFocus(target)
      // A dialog nested in this one and unmounting in the same render is still modal here, so the
      // trigger cannot take focus yet, and the teardown then drops focus to the body. A
      // microtask runs after the whole commit; it tries once more only if focus was lost.
      const element = target as HTMLElement
      if (document.activeElement === element) return
      queueMicrotask(() => {
        const { activeElement, body } = document
        if (shouldRetryFocusReturn(element.isConnected, activeElement, body)) {
          element.focus()
        } else if (!element.isConnected && (activeElement === null || activeElement === body)) {
          const outer = openModals.at(-1)
          if (outer) {
            focusEdgeStop(modalTabStops(outer, null, false), "first", () => document.activeElement)
          }
        }
      })
    }
  }, [isOpen])

  useEffect(() => {
    if (isOpen) syncBodyRef.current()
  }, [isOpen, headingId, hasTitle, ariaLabel])

  const backdrop = useBackdropPress((event) => {
    const dialog = dialogRef.current
    if (!dialog) return false
    return backdropClickDismisses(event, dialog.getBoundingClientRect(), dialog, closeOnBackdrop)
  })

  const handleBackdropClick = (event: MouseEvent) => {
    const dialog = dialogRef.current
    if (dialog && backdrop.isBackdropClick(event)) requestClose(dialog)
  }

  const handleHeaderClose = () => {
    const dialog = dialogRef.current
    if (dialog) requestClose(dialog)
  }

  if (!isOpen) return null

  // A title element is the accessible name when there is one; otherwise the label attribute is the
  // name source. Both at once would leave the name ambiguous.
  const labelAttributes = title
    ? { "aria-labelledby": headingId }
    : ariaLabel
    ? { "aria-label": ariaLabel }
    : {}

  return (
    <dialog
      ref={dialogRef}
      closedby="none"
      data-e2e={dataE2E}
      role={role}
      aria-modal="true"
      aria-describedby={ariaDescribedBy}
      {...labelAttributes}
      // `w-[calc(100%-2rem)]` keeps a 16 px gutter on each side of a phone screen, and still does
      // when a caller widens the cap with `max-w-2xl!`.
      class={join(
        "m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md rounded-lg border bg-surface pc-focus-offset-surface p-0 text-foreground shadow-popover backdrop:bg-scrim backdrop:backdrop-blur-xs open:flex open:flex-col dark:[color-scheme:dark]",
        tone === "danger" ? "border-red-300 dark:border-red-800" : "border-subtle",
        className,
      )}
      onPointerDown={backdrop.onPointerDown}
      onClick={handleBackdropClick}
    >
      {title
        ? (
          // `role="none"` on the header and the footer: a `Modal` opened from a page's `<header>`
          // (a language switch, an account button) sits inside its banner, and a `<header>` or
          // `<footer>` there is a nested banner or contentinfo landmark (axe's
          // `landmark-banner-is-top-level`). A dialog's title row and button row are no landmarks.
          <header
            role="none"
            class="flex shrink-0 items-start justify-between gap-4 border-b border-subtle px-6 py-4"
          >
            <h2 id={headingId} class="min-w-0 wrap-anywhere text-lg font-semibold">{title}</h2>
            {cancelLabel
              ? (
                // A plain `<button>` with `Button`'s icon classes, joined: `Button` merges through
                // `cn`, which would put tailwind-merge into every island with a dialog.
                // The `md` icon size is a 44 px target on a phone and 36 px from `sm`; the negative
                // block margin lets it overhang the row, so it stays centred on the title's first
                // line (28 px in Latin script) and does not make the header taller than the
                // title. `shrink-0` keeps the full square when a long title wraps.
                <button
                  type="button"
                  class={join(
                    BUTTON_SPACED_LAYOUT,
                    BUTTON_LOOK,
                    BUTTON_ICON,
                    BUTTON_ICON_MD,
                    "-my-2 shrink-0 sm:-my-1",
                  )}
                  aria-label={cancelLabel}
                  title={cancelLabel}
                  onClick={handleHeaderClose}
                >
                  <IconXMark class="size-4" />
                </button>
              )
              : null}
          </header>
        )
        : null}
      <div
        ref={bodyRef}
        class="min-h-0 flex-auto overflow-y-auto overscroll-contain scroll-py-4 px-6 py-4 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
      >
        {children}
      </div>
      {footer
        ? (
          <footer
            role="none"
            class={join(DIALOG_ACTIONS, "shrink-0 border-t border-subtle px-6 py-4")}
          >
            {footer}
          </footer>
        )
        : null}
    </dialog>
  )
}
