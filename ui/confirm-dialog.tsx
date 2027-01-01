import { type ComponentChildren, Fragment, isValidElement, type JSX } from "preact"
import { useId } from "preact/hooks"
import { JoinedButton } from "./joined-button.tsx"
import { type DialogTone, Modal } from "./modal.tsx"
import { translate, useT } from "./i18n.tsx"

export interface ConfirmDialogProps {
  /** Heading, and the dialog's accessible name. */
  title: ComponentChildren
  /** Body copy. Mutually exclusive with {@link ConfirmDialogProps.children}. */
  message?: ComponentChildren
  /** Body content, for richer panels than a sentence. Mutually exclusive with `message`. */
  children?: ComponentChildren
  /**
   * Label of the confirming action. Defaults to {@link CONFIRM_LABEL}.
   *
   * Name the verb whenever you can — `"Delete"`, `"Archive"`, `"Leave"` — because a button that
   * says what it does is the difference between a confirmation and a riddle. The default is there
   * so a blank string reaching this prop through a variable renders a usable button rather than
   * failing the page; see {@link labelOr}.
   */
  confirmLabel?: string
  /**
   * Label of the cancelling action, the footer's first button. Defaults to {@link CANCEL_LABEL},
   * for the same reason as {@link ConfirmDialogProps.confirmLabel}.
   */
  cancelLabel?: string
  /**
   * Accessible name and tooltip of the header dismiss control, the cross in the corner. Defaults
   * to `"Close"`. It cancels like the footer's button, but is named for what it is, so a screen
   * reader never reads the cancel wording twice. When it would repeat the name of a footer button
   * (a caller whose cancelling or confirming action is itself "Close"), the corner control is left
   * out: two buttons with one name cannot be told apart, and the footer's button already does it.
   */
  closeLabel?: string
  /**
   * Injected confirm port. Called with the click event, so a caller can read a form field or a
   * checkbox out of the dialog. The dialog does **not** close itself, and nothing reads a return
   * value: the caller closes it by unmounting it, once the work succeeds. That keeps a failed
   * request from discarding the panel.
   */
  onConfirm: (event: MouseEvent) => void
  /**
   * Injected cancel port. The caller closes the dialog by unmounting it. The footer's cancel button
   * never closes the dialog itself, so there its return value does not matter. Escape, the header
   * dismiss control and a backdrop click do close it, unless this returns `false`: the dialog then
   * stays open — the hook for "you have unsaved changes" and for a second confirmation.
   */
  onCancel: () => boolean | void
  /**
   * Colour register. `"danger"` tints the surface and the confirm button. Defaults to `"default"`.
   */
  tone?: DialogTone
  /**
   * Whether a backdrop click cancels. Defaults to `false`: this component exists for decisions that
   * should take a deliberate action to leave — confirmation panels are routinely placed over the
   * trigger they are about to act on, where a stray click is an accident waiting to happen. Pass
   * `true` to opt into the cheaper dismissal, or use `Modal` directly for a panel with no stakes.
   */
  closeOnBackdrop?: boolean
  /** Id used to override the modal's generated title id. */
  titleId?: string
  /**
   * The confirmed work is still running, such as the request `onConfirm` started. The confirm button
   * shows `Button`'s busy state — a spinner, `aria-busy`, presses ignored, focus kept — and the
   * dialog refuses every way of cancelling: the cancel button is disabled, and Escape, the header
   * dismiss control and a backdrop click do not reach `onCancel`. The request is already sent, so a
   * cancel could not take it back. On a browser that ignores `closedby` (shipping Safari), Escape
   * closes the dialog before anything can refuse it, and `Modal` shows it again at once: it stays
   * open after a brief flash. Clear `busy`, or unmount the dialog, when the work settles.
   */
  busy?: boolean
  /** Shown on the confirm button while `busy`, such as `"Deleting…"`. Left out, its label stays. */
  busyLabel?: string
  /** Stamps `data-e2e` on the dialog element. */
  dataE2E?: string
  /** `data-e2e` of the confirm button. Defaults to `"confirm-dialog-confirm"`. */
  confirmDataE2E?: string
  /** `data-e2e` of the cancel button. Defaults to `"confirm-dialog-cancel"`. */
  cancelDataE2E?: string
  /** Extra utilities for the dialog element. */
  class?: string
  /**
   * A third answer, drawn between cancel and confirm: "Save, Discard or Cancel", or "Finish and
   * stop, Stop now or Keep going". Left out, the panel has its two actions and renders exactly as
   * without this prop. A label that is blank once trimmed draws no button at all: the panel falls
   * back to its two actions, because a button with no name is worse than a missing one, and there
   * is no default verb that could stand in for the caller's.
   */
  secondaryAction?: ConfirmDialogSecondaryAction
  /**
   * Which action `busy` belongs to. Defaults to `"confirm"`. The named button shows `Button`'s busy
   * state and `busyLabel`; the other one is disabled, and every way of cancelling is refused as
   * for {@link ConfirmDialogProps.busy}. `"secondary"` without a drawn second action counts as
   * `"confirm"`.
   */
  busyAction?: "confirm" | "secondary"
}

/** The optional third answer of a {@link ConfirmDialog}, between cancel and confirm. */
export interface ConfirmDialogSecondaryAction {
  /** The button's text and accessible name. Blank once trimmed, the button is not drawn. */
  label: string
  /**
   * Injected port, called with the click event. Like `onConfirm`, the dialog does **not** close
   * itself and ignores the return value: the caller unmounts it when the work succeeds.
   */
  onClick: (event: MouseEvent) => boolean | void
  /** `"danger"` for a destructive answer such as "Stop now". Defaults to `"secondary"`. */
  variant?: "secondary" | "danger"
  /** `data-e2e` of the button. Defaults to `"confirm-dialog-secondary"`. */
  dataE2E?: string
}

/**
 * Confirm dialog that opens as a modal as soon as it is mounted (render it to open, unmount it to
 * close): a title, one question, and two labelled actions, or three with
 * {@link ConfirmDialogProps.secondaryAction}.
 *
 * A thin composition of {@link Modal} — every behaviour (top layer, focus containment, Escape,
 * scroll lock, backdrop hit-test, focus restore) is the modal's, and the only thing added here is
 * the three-part anatomy, the refusal wiring and the announcement.
 *
 * **What a screen reader gets, and why it is two things.** The panel is an `alertdialog`, the role
 * for a dialog that stops everything until it is answered, and it points `aria-describedby` at the
 * element holding its question. Without the description the announcement is a title and two
 * buttons: the user is asked to choose "Delete" or "Keep it" and never told what is being deleted,
 * which is the one dialog where that matters most. Without the role the question is there to be
 * found but is not read out with the name.
 *
 * Escape, the header dismiss control and (when enabled) a backdrop click all route through
 * {@link ConfirmDialogProps.onCancel}, so one port can refuse every implicit close.
 *
 * **Mount it to open it.** The panel renders open unconditionally, so a caller that has no flag of
 * its own shows the panel with `{confirming && <ConfirmDialog … />}`. Mounting is what makes the
 * client call `showModal()`, and unmounting is what runs the scroll-lock and focus restoration.
 *
 * Nothing is pre-opened in the server render: the dialog element is emitted **without** an `open`
 * attribute, because `<dialog open>` is the non-modal state and `showModal()` throws
 * `InvalidStateError` on such an element. An open panel therefore appears at hydration, not in the
 * server string.
 *
 * The same DOM gap as `Modal` applies: what a modal does once it is open is the browser's, and the
 * checks that drive it live in `pages/checks/ui.ts`. They drive `Modal`'s own card; this panel's
 * markup — the role, the description and the two labels — is covered by the colocated suite, which
 * is where a rendered string can answer.
 */
export function ConfirmDialog(
  {
    title,
    message,
    children,
    confirmLabel,
    cancelLabel,
    closeLabel,
    onConfirm,
    onCancel,
    tone = "default",
    closeOnBackdrop = false,
    titleId,
    busy = false,
    busyLabel,
    dataE2E,
    confirmDataE2E = CONFIRM_DATA_E2E,
    cancelDataE2E = CANCEL_DATA_E2E,
    class: className,
    secondaryAction,
    busyAction = "confirm",
  }: ConfirmDialogProps,
): JSX.Element {
  // An English default rather than a throw: every user-visible string in this package has one, and
  // a caller that reaches a blank label through a variable gets a usable button instead of a
  // rendered component that raises. The prop still overrides, and a product that wants its own verb
  // names it — see `labelOr`.
  const translator = useT()
  const confirmText = labelOr(
    confirmLabel,
    translate(translator, "ConfirmDialog.confirmLabel", "Confirm"),
  )
  const cancelText = labelOr(
    cancelLabel,
    translate(translator, "ConfirmDialog.cancelLabel", "Cancel"),
  )
  const closeText = labelOr(closeLabel, translate(translator, "ConfirmDialog.closeLabel", "Close"))
  // A blank second label draws no button rather than a nameless one: no default verb fits it.
  const secondText = labelOr(secondaryAction?.label, "")
  const second = secondText === "" ? undefined : secondaryAction
  const secondBusy = busy && busyAction === "secondary" && second !== undefined
  const confirmBusy = busy && !secondBusy
  // Compare names in the interface language without changing the text on the buttons.
  function buttonName(label: string) {
    const text = label.trim()
    try {
      return text.toLocaleLowerCase(translator.language)
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      return text.toLowerCase()
    }
  }
  const cornerLabel =
    [cancelText, confirmText, secondText].map(buttonName).includes(buttonName(closeText))
      ? undefined
      : closeText
  // The question's own id, from the framework's hook for the same reason `Modal`'s title id is:
  // unique on a page, and the same string in the server's render and the browser's.
  const questionId = `confirm-question-${useId()}`

  return (
    <Modal
      open
      // `false` refuses the close: while busy, Escape, the dismiss control and the backdrop wait.
      onClose={() => busy ? false : onCancel()}
      title={title}
      titleId={titleId}
      role="alertdialog"
      ariaDescribedBy={hasQuestion(children ?? message) ? questionId : undefined}
      cancelLabel={cornerLabel}
      tone={tone}
      closeOnBackdrop={closeOnBackdrop}
      dataE2E={dataE2E}
      class={className}
      footer={
        <>
          <JoinedButton
            variant="outline"
            autofocus
            disabled={busy}
            data-e2e={cancelDataE2E}
            onClick={() => onCancel()}
          >
            {cancelText}
          </JoinedButton>
          {second && (
            <JoinedButton
              variant={second.variant ?? "secondary"}
              busy={secondBusy}
              busyLabel={busyLabel}
              disabled={confirmBusy}
              data-e2e={second.dataE2E ?? SECONDARY_DATA_E2E}
              onClick={(event) => second.onClick(event)}
            >
              {secondText}
            </JoinedButton>
          )}
          <JoinedButton
            variant={confirmVariant(tone)}
            busy={confirmBusy}
            busyLabel={busyLabel}
            disabled={secondBusy}
            data-e2e={confirmDataE2E}
            onClick={(event) => onConfirm(event)}
          >
            {confirmText}
          </JoinedButton>
        </>
      }
    >
      <div id={questionId}>
        {children ?? (
          <p class="text-sm text-muted">
            {message}
          </p>
        )}
      </div>
    </Modal>
  )
}

/** English default for the confirming action, used when the caller names no verb. */
export const CONFIRM_LABEL: string = "Confirm"

/** English default for the cancelling action. */
export const CANCEL_LABEL: string = "Cancel"

/** `data-e2e` a {@link ConfirmDialog}'s confirm button carries when the caller names none. */
const CONFIRM_DATA_E2E = "confirm-dialog-confirm"

/** `data-e2e` a {@link ConfirmDialog}'s cancel button carries when the caller names none. */
const CANCEL_DATA_E2E = "confirm-dialog-cancel"

/** `data-e2e` a {@link ConfirmDialog}'s second action carries when the caller names none. */
const SECONDARY_DATA_E2E = "confirm-dialog-secondary"

/**
 * The caller's label, or the library's English default.
 *
 * The package's rule for every user-visible string: an English default, and a prop that overrides
 * it. This used to throw instead, on the argument that a library inventing the verb for a delete is
 * worse than a loud failure. The argument does not survive contact with the failure mode: the throw
 * happened during a render, so a translation that came back blank took the whole page down rather
 * than the one button, and a caller has to guard every label it passes to avoid it. A button
 * reading "Confirm" is a smaller wrong than a page that does not render, and a product that wants
 * its own verb passes one.
 *
 * Exported so a host app can resolve its own translated strings the same way, and so the rule is
 * testable without rendering a component.
 *
 * @param label The caller's label; blank and whitespace-only count as absent.
 * @param fallback The default to fall back to, such as {@link CONFIRM_LABEL}.
 * @returns The trimmed label, for the visible control and the accessible name.
 */
export function labelOr(label: string | undefined, fallback: string): string {
  const text = typeof label === "string" ? label.trim() : ""
  return text === "" ? fallback : text
}

/**
 * Whether the panel's body holds something worth being described by.
 *
 * `aria-describedby` is a promise that the referenced element says something. Pointing it at an
 * empty wrapper is worse than leaving it out: the caller believes the dialog reads its question,
 * and the screen reader reads the name and then silence. So the reference is written only when the
 * body has content that will actually render.
 *
 * "Content that will actually render" is the whole difficulty, because the ways of arriving with
 * none of it do not look alike. `undefined`, `null` and a boolean are what a skipped branch leaves
 * behind. A blank string is what an unfilled template renders to. And a **list** is the one that
 * reads as content while holding none: `{rows.map(…)}` over an empty collection arrives as `[]`,
 * and a fragment can wrap exactly the same nothing. Both are checked through, recursively, because
 * a list of blanks and a fragment around an empty list are the same nothing one layer down. A
 * precompiled JSX fragment (`"jsx": "precompile"`) holds static chunks in `props.tpl` and
 * interpolated values in `props.exprs` instead of `props.children`, so `tpl` is checked for
 * non-whitespace text and `exprs` is checked recursively.
 *
 * **Where it is wrong, and why it stays wrong.** A caller's own component that renders nothing —
 * `<EmptyNote />` returning `null` — counts as a question here, and so does a fragment around one.
 * Deciding otherwise would mean rendering the component to find out, which this function cannot do
 * and a props-time check should not: it would run a caller's component twice for an accessibility
 * attribute. So a caller whose body is a component that may render nothing passes the question it
 * actually has, or none. The shapes a caller writes inline — lists, fragments, blanks and skipped
 * branches — are the ones this gets right, and they are the shapes that produced the bug.
 *
 * @param body The panel's children, or its message when there are none.
 * @returns `true` when the body has content to announce. A component is taken at its word.
 */
export function hasQuestion(body: ComponentChildren): boolean {
  if (body === undefined || body === null || typeof body === "boolean") return false
  if (typeof body === "string") return body.trim() !== ""
  if (Array.isArray(body)) return body.some(hasQuestion)
  if (isValidElement(body) && body.type === Fragment) {
    const props = body.props as {
      children?: ComponentChildren
      tpl?: readonly string[]
      exprs?: ComponentChildren
    }
    if (Array.isArray(props.tpl)) {
      return props.tpl.some((part) => typeof part === "string" && part.trim() !== "")
        ? true
        : hasQuestion(props.exprs)
    }
    return hasQuestion(props.children)
  }
  return true
}

/**
 * Button variant for the confirming action.
 *
 * Exported so a caller can render a matching trigger without restating the mapping.
 *
 * @param tone The dialog's register.
 * @returns `"danger"` for a destructive decision, `"primary"` otherwise.
 */
export function confirmVariant(tone: DialogTone): "danger" | "primary" {
  return tone === "danger" ? "danger" : "primary"
}
