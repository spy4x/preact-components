import { join } from "@spy4x/preact-cn/join"
import { IconXMark } from "@spy4x/preact-icons"
import type { ComponentChildren, JSX, Ref } from "preact"
import { useSignal } from "@preact/signals"
import { useEffect, useLayoutEffect, useRef } from "preact/hooks"
import { TOUCH_TARGET } from "./touch-target.ts"
import { useLabels } from "./i18n.tsx"
import { listenToKeydown } from "./keydown.ts"

/** The window corner a {@link Toastr} stack sits in. */
export type ToastCorner = "top-left" | "top-right" | "bottom-left" | "bottom-right"

/**
 * Kind of a toast, selecting its colour and glyph, matching `ToastVariant` in
 * `@spy4x/preact-signals`.
 */
export type ToastVariant = "success" | "error" | "info" | "warning"

/**
 * What identifies one toast in a stack ({@link ToastItem.id} and {@link ToastrProps.onDismiss}),
 * matching `ToastId` accepted by `createToastStore().remove` in `@spy4x/preact-signals`.
 *
 * Because both sides share this union, the store's `remove` is the dismiss port as it stands:
 * `onDismiss={store.remove}`.
 */
export type ToastId = string | number

/**
 * Action button on a toast (such as "Undo" after a delete), matching `ToastAction` in
 * `@spy4x/preact-signals`.
 *
 * Because both sides share this shape, a store entry's action reaches this component as it stands.
 */
export interface ToastAction {
  /** The button's visible text, which is also its accessible name. Write it as a verb: "Undo". */
  label: string
  /**
   * Runs when the button is pressed, by pointer or keyboard. It runs at most once per toast, and
   * the toast is dismissed through {@link ToastrProps.onDismiss} right after it, even when it throws.
   * An async callback's rejection is not caught: handle it inside the callback.
   */
  onAction: () => void
  /**
   * Value of the `data-e2e` attribute on the action's button, so a test can press this one button
   * without knowing its label. The attribute is absent when this is.
   */
  dataE2E?: string
}

/**
 * One toast rendered in a `Toastr` stack (id, heading, body, kind and optional action), satisfied
 * by `ToastEntry` from `createToastStore` in `@spy4x/preact-signals`.
 */
export interface ToastItem {
  id: ToastId
  /**
   * Short heading shown above the body, in bold, inside the same live region so a screen reader
   * hears both. No heading renders when it is absent or empty, and this component invents none.
   *
   * `createToastStore` in `@spy4x/preact-signals` fills it in from the toast's kind — "Info",
   * "Success", "Error", "Warning" — when the caller gives none, so a store-fed toast always has
   * one. It is written under this same name, so a store entry can be handed straight to this
   * component. Until #207 the store filled it in and nothing drew it.
   */
  title?: ComponentChildren
  body: ComponentChildren
  /** Defaults to `"info"`. */
  type?: ToastVariant
  /**
   * Auto-dismiss delay in milliseconds. `0` keeps the toast until it is dismissed. Defaults to
   * {@link defaultToastDuration}, which is 5000.
   *
   * `createToastStore` in `@spy4x/preact-signals` writes this same field, under this same
   * name, so a store entry can be handed straight to this component.
   *
   * A toast with an {@link ToastItem.action} and no duration of its own gets
   * {@link defaultToastActionDuration}, 10000, instead: five seconds is too short to read a message
   * and then reach its button.
   *
   * Changing it for a toast that is already on screen restarts that toast's budget at the new
   * value, which is how a caller extends one: a toast pushed for 1200ms and given 2500ms half a
   * second later leaves 2500ms after the change, not 700ms.
   */
  duration?: number
  /**
   * Accessible name of this toast's own dismiss control, overriding
   * {@link ToastrProps.dismissLabel} for this toast alone.
   *
   * Every control in the stack is otherwise named the same, so somebody tabbing through three
   * toasts hears one word three times with nothing to tell them apart. A caller that knows what a
   * toast is about can say so here — "Dismiss the upload error".
   */
  dismissLabel?: string
  /**
   * Value of the `data-e2e` attribute on this toast's own element, so a test can wait for one
   * message rather than for any text inside the stack. The attribute is absent when this is.
   *
   * `createToastStore` in `@spy4x/preact-signals` carries a message's `dataE2E` onto its entry
   * under this same name.
   */
  dataE2E?: string
  /**
   * A button on this toast, such as "Undo". It sits before the dismiss control, so Tab reaches it
   * first, and it is read with the rest of the toast when the toast arrives. Pressing it runs
   * {@link ToastAction.onAction} once and dismisses the toast.
   */
  action?: ToastAction
}

export interface ToastrProps {
  /**
   * Current toast stack, rendered top to bottom in the order given. Owned by the caller — this
   * component never adds to it or reorders it.
   *
   * `createToastStore`'s `list` appends the newest toast last, so the documented wiring reads
   * oldest at the top; a caller that wants the newest first hands over a reversed copy.
   */
  toasts: ToastItem[]
  /**
   * Injected dismiss port; also called by the auto-dismiss timer this component runs.
   *
   * Called with the toast's {@link ToastId}. `createToastStore().remove` in
   * `@spy4x/preact-signals` takes the same type, so it is passed as it stands:
   * `onDismiss={store.remove}`.
   */
  onDismiss: (id: ToastId) => void
  /**
   * Defaults to the bottom below `sm` (640 px) and the top end from `sm` up. Set a corner to
   * keep it at every width. The stack spans the width on a phone with 1rem gutters, then sits
   * 2rem from both edges. Bottom stacks leave room for the phone tab bar and dock.
   * The names are those of a left-to-right page: in a right-to-left one the corners mirror, so
   * `"top-right"` sits top left, at the end of a line.
   *
   * The toasts keep the order of {@link ToastrProps.toasts} in every corner, top to bottom, and each
   * one slides in from the corner's side: from the right in a right corner, from the left in a left
   * one.
   */
  corner?: ToastCorner
  /** Accessible name of the stack. Defaults to `"Notifications"`. */
  label?: string
  /**
   * Accessible name of every toast's dismiss control. Defaults to `"Dismiss"`; one toast overrides
   * it through {@link ToastItem.dismissLabel}.
   */
  dismissLabel?: string
  /**
   * Value of the `data-e2e` attribute on the stack; one toast carries its own through
   * {@link ToastItem.dataE2E}. The attribute is absent when this prop is, so a
   * consumer's markup carries a test hook only when that consumer asked for one.
   */
  dataE2E?: string
  /**
   * Utilities for the stack, appended after its own and not merged into them, so `tailwind-merge`
   * stays out of the bundle. To replace one of the stack's offsets or widths, mark the replacement
   * important with a trailing `!`, such as `top-20!`. The `--toastr-*` properties are internal.
   */
  class?: string
}

/**
 * The internal `--toastr-*` properties set the stack's offsets and width. Below `sm` the stack
 * fills the space between two 1rem gutters. Cap its width at that space even when a caller sets
 * the far edge to `auto`. From `sm` up the gutter is 2rem, the far edge is let go
 * (`auto`), and the width is capped at 20rem, 24rem from `md`.
 *
 * A caller's important `top-20!`, `start-4!`, `w-auto!` or `max-w-sm!` wins at every window width.
 */
const stackSizing = "[--toastr-gap:1rem] [--toastr-far:1rem] [--toastr-width:auto] " +
  "[--toastr-max:calc(100%-2rem)] sm:[--toastr-gap:2rem] sm:[--toastr-far:auto] " +
  "sm:[--toastr-width:100%] " +
  "sm:[--toastr-max:20rem] md:[--toastr-max:24rem] w-(--toastr-width) max-w-(--toastr-max)"

/**
 * A bottom corner's offset: the gutter, plus `RailShell`'s phone tab bar (`--pc-tab-bar-room`) and
 * a `Dock` (`--pc-dock-height`) when the page has them, so the stack shows above both.
 */
const bottomOffset =
  "bottom-[calc(var(--toastr-gap)+var(--pc-tab-bar-room,0px)+var(--pc-dock-height,0px))]"

/**
 * Where each corner puts the stack: `--toastr-gap` from the corner's two edges and `--toastr-far`
 * from the opposite side, which is the same gutter on a phone and `auto` from `sm` up.
 * The sides are logical, so a right-to-left page mirrors every corner. A bottom
 * corner adds the tab bar and the dock to its gutter ({@link bottomOffset}).
 */
const cornerClasses: Record<ToastCorner, string> = {
  "top-left": "top-(--toastr-gap) end-(--toastr-far) start-(--toastr-gap)",
  "top-right": "top-(--toastr-gap) end-(--toastr-gap) start-(--toastr-far)",
  "bottom-left": `end-(--toastr-far) ${bottomOffset} start-(--toastr-gap)`,
  "bottom-right": `end-(--toastr-gap) ${bottomOffset} start-(--toastr-far)`,
}

/**
 * How a new toast enters: from the corner's side, fading in, through `@starting-style`, so there is
 * no keyframe to ship and a toast already on screen never moves. The side mirrors with the corner
 * in a right-to-left page. Skipped under
 * `prefers-reduced-motion: reduce`.
 */
const enterClasses: Record<"left" | "right", string> = {
  left:
    "transition-[translate,opacity] duration-200 ease-out motion-safe:starting:-translate-x-8 motion-safe:[&:dir(rtl)]:starting:translate-x-8 motion-safe:starting:opacity-0",
  right:
    "transition-[translate,opacity] duration-200 ease-out motion-safe:starting:translate-x-8 motion-safe:[&:dir(rtl)]:starting:-translate-x-8 motion-safe:starting:opacity-0",
}

const variantClasses: Record<ToastVariant, string> = {
  success: "bg-success text-(--color-success-foreground)",
  error: "bg-danger-fill text-danger-fill-foreground",
  // Info keeps a fixed fill: its token pair is lighter than the success and warning pairs, and a
  // dark info fill would flip.
  info: "bg-blue-700 text-scrim-foreground",
  warning: "bg-warning text-(--color-warning-foreground)",
}

/**
 * How long a toast that names no duration of its own stays, in milliseconds.
 *
 * The only auto-dismiss default in the library. `createToastStore` in
 * `@spy4x/preact-signals` deliberately has none: it holds the list and this side runs the
 * timers, so a store toast with no delay arrives here with `duration` absent and gets this.
 */
export const defaultToastDuration = 5000

/**
 * How long a toast with an action stays when it names no duration of its own, in milliseconds.
 *
 * Ten seconds, the usual budget for an Undo: the reader has to take in the message and then reach
 * the button. See {@link ToastItem.action}.
 */
export const defaultToastActionDuration = 10_000

/**
 * How long one toast has, in milliseconds: what it asked for, or {@link defaultToastDuration}
 * ({@link defaultToastActionDuration} for a toast with an action).
 *
 * Exported because it is the single place the fallback is applied, and because it is what a test
 * can ask about a toast built somewhere else. `resolveDuration(store.list.value[0])` shows that an
 * entry built by `createToastStore` resolves to the delay it was given rather than to the default;
 * it does not show that this component runs that delay, because no unit test here starts a timer.
 * That is proven in a real browser, by the check "a toast pushed through the store runs the delay
 * the store was asked for, and duration: 0 keeps it until somebody dismisses it" in
 * `pages/checks/ui.ts`. Both sides spelling the field `duration` is the contract between them, and
 * it was spelled two different ways until #174.
 *
 * `??` rather than `||`: `0` is a value, and it means keep this toast until somebody dismisses it.
 *
 * The value is passed through as given, not validated. What the component then does with it,
 * measured in Chromium:
 *
 * | `duration`             | What happens                                                     |
 * | ---------------------- | ---------------------------------------------------------------- |
 * | absent (`undefined`)   | the default: 5000, or 10000 for a toast with an action           |
 * | `0`                    | no timer; the toast stays until somebody dismisses it            |
 * | 1 to 2,147,483,647     | that many milliseconds, paused while the stack is being read     |
 * | above 2,147,483,647    | dismissed at once — past the timer's 32-bit signed limit         |
 * | negative               | dismissed at once — the browser runs a negative delay as `0`     |
 * | `Infinity`             | dismissed at once — the browser converts it to a `0` delay       |
 * | `NaN`                  | no timer, like `0`, because `NaN` is falsy                       |
 *
 * The large-delay row is the same trap as `Infinity`: browsers hold a timer's delay as a 32-bit
 * signed integer, and Chromium fires anything above 2,147,483,647 ms (about 24.8 days) at once.
 *
 * So a caller must not pass a negative number, `Infinity`, `NaN` or anything above 2,147,483,647.
 * "Keep it until dismissed" is spelled `0`; `Infinity` and a huge number read like they mean the
 * same and do the opposite.
 *
 * @param toast Any toast-shaped value — only its `duration` and whether it has an `action` are read.
 * @returns The delay in milliseconds; `0` for a toast that never dismisses itself.
 */
export function resolveDuration(toast: Pick<ToastItem, "duration" | "action">): number {
  return toast.duration ??
    (toast.action === undefined ? defaultToastDuration : defaultToastActionDuration)
}

/** The English words of `Toastr`, each one a prop of its own. */
const TOASTR_LABELS: Required<Pick<ToastrProps, "label" | "dismissLabel">> = {
  label: "Notifications",
  dismissLabel: "Dismiss",
}

/**
 * Renders a stack of transient notifications (bottom on phones, top end on larger screens unless
 * `corner` says otherwise), wired to `createToastStore` / `ToastStore` in `@spy4x/preact-signals`
 * via `<Toastr toasts={store.list.value} onDismiss={store.remove} />`.
 *
 * The source component read straight off a global toast store and called its own remove method.
 * Here the stack
 * arrives as the `toasts` prop and removal is the `onDismiss` port, so the host app keeps
 * ownership of its store. Auto-dismiss is per toast: the timer calls `onDismiss` with that id.
 *
 * **The stack is in the document at all times, including when it is empty**, which is a change from
 * the version that returned `null` for an empty stack. That is what makes an arriving toast a
 * *change* to an area the screen reader is already watching: a live region created in the same
 * breath as its first message is commonly not announced at all, because the reader sees a new
 * subtree rather than a mutation of one it is following. The `aria-live` marking below would be
 * worth very little without it. An empty stack has no children, no padding and no minimum height,
 * so it paints nothing and reserves no space — laid out `fixed` it is out of flow anyway, and a
 * caller that makes it `static` gets a zero-height box. The cost is one named landmark per page.
 *
 * Politeness is set twice over, and deliberately. The stack is polite, so an ordinary toast is
 * announced once the reader has finished what it is saying; an error toast additionally carries
 * `role="alert"`, which is assertive, so it interrupts. Both roles imply `aria-atomic`, which is
 * what makes the reader announce a whole toast rather than only the text that changed.
 *
 * The auto-dismiss timer pauses while the pointer is over the stack, focus is inside it or a
 * modal dialog blocks it. It resumes with the time it had left once all three holds clear.
 * To reach a toast without racing the timer, use Alt+T. The stack announces this shortcut
 * in `aria-keyshortcuts`. It moves focus to the action of the last toast in
 * `toasts`, the newest in `createToastStore`'s order, or to Dismiss if the action is absent or used,
 * which pauses every timer. Escape inside the stack then returns focus to where it came from and
 * dismisses nothing. The physical key is read, so Option+T works on a Mac too.
 *
 * **This component owns every dismiss timer, including for toasts that came out of a store.**
 * `createToastStore` in `@spy4x/preact-signals` holds the list and schedules nothing; the
 * timer lives here because this is the side that can see a pointer resting on a toast. So the
 * pause reaches a store-fed stack exactly as it reaches a hand-held one, which it did not until
 * #175, and the delay a caller set on the store is the delay that runs, which it was not until
 * #174.
 */
export function Toastr(
  {
    toasts,
    onDismiss,
    corner,
    label: labelProp,
    dismissLabel: dismissLabelProp,
    dataE2E,
    class: className,
  }: ToastrProps,
): JSX.Element {
  const { label, dismissLabel } = useLabels(
    "Toastr",
    TOASTR_LABELS,
    { label: labelProp, dismissLabel: dismissLabelProp },
  )
  // Releasing one hold must not resume a toast while another still applies.
  const hovered = useSignal(false)
  const focused = useSignal(false)
  const blocked = useSignal(false)
  const empty = toasts.length === 0
  // An empty stack has no box, so it can miss the `mouseleave` that would clear `hovered`; a stale
  // flag would then pause the next toast before anyone touched it.
  useEffect(() => {
    if (!empty) return
    hovered.value = false
    focused.value = false
  }, [empty])
  // Where focus was before it entered the stack, so dismissing the toast that holds focus can hand
  // it back instead of dropping it on the page body.
  const returnFocusTo = useRef<HTMLElement | null>(null)
  const shortcut = useRef<HTMLButtonElement>(null)
  const stack = useRef<HTMLDivElement>(null)
  const followNewest = useRef(true)

  // showModal() makes everything outside the active dialog inert. Check on arrival too:
  // the dialog may already be open. Removing it need not change its open attribute.
  useLayoutEffect(() => {
    if (empty) return
    const node = stack.current!
    const update = () => {
      const modal = document.activeElement?.closest("dialog:modal") ??
        document.querySelector("dialog:modal")
      blocked.value = !!modal && !modal.contains(node)
      // Watch for removal only while a dialog is open.
      observer.observe(document, { subtree: true, attributeFilter: ["open"], childList: !!modal })
    }
    const observer = new MutationObserver(update)
    update()
    return () => observer.disconnect()
  }, [empty])

  // Leave short stacks unclipped, including the entrance slide and shadows. Follow arrivals
  // only while the reader is at the end and has not moved focus into an older notification.
  useLayoutEffect(() => {
    const node = stack.current!
    const fit = () => {
      const overflowing = node.scrollHeight > node.clientHeight
      node.style.overflow = overflowing ? "hidden auto" : ""
      if (!overflowing) followNewest.current = true
      else if (followNewest.current && !node.contains(document.activeElement)) {
        node.scrollTop = node.scrollHeight
      }
    }
    fit()
    if (empty) return
    const observer = new ResizeObserver(fit)
    observer.observe(node)
    for (const toast of node.children) observer.observe(toast)
    return () => observer.disconnect()
  }, [toasts, empty])

  // Only the last toast owns the shortcut. Its message may have unrelated buttons.
  // Read `code`, not `key`: Option+T types "†" on a Mac.
  useEffect(() =>
    listenToKeydown(document, (event) => {
      if (
        event.code !== "KeyT" || !event.altKey || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.defaultPrevented || event.isComposing
      ) return
      const control = shortcut.current
      if (!control) return
      event.preventDefault()
      control.focus()
    }), [])

  function returnFocus(): void {
    const target = returnFocusTo.current
    returnFocusTo.current = null
    if (target?.isConnected) target.focus()
  }

  return (
    <div
      ref={stack}
      onScroll={({ currentTarget: node }) => {
        followNewest.current = node.scrollHeight - node.clientHeight - node.scrollTop <= 1
      }}
      data-e2e={dataE2E}
      class={join(
        "fixed z-50 space-y-4",
        "max-h-[calc(100dvh-2*var(--toastr-gap)-var(--pc-tab-bar-room,0px)-var(--pc-dock-height,0px))] overscroll-contain scroll-py-2",
        stackSizing,
        // Keep the stack content-sized if a caller sets a top offset on a phone.
        corner === undefined
          ? `${cornerClasses["bottom-right"]} h-fit sm:bottom-auto sm:top-(--toastr-gap)`
          : cornerClasses[corner],
        className,
      )}
      role="region"
      aria-label={label}
      aria-live="polite"
      aria-keyshortcuts="Alt+T"
      onKeyDown={(event) => {
        // Escape hands focus back to where it came from; it dismisses nothing.
        if (event.key !== "Escape" || !returnFocusTo.current) return
        event.preventDefault()
        returnFocus()
      }}
      onMouseEnter={() => hovered.value = true}
      onMouseLeave={() => hovered.value = false}
      onFocusIn={(event) => {
        focused.value = true
        const from = event.relatedTarget
        // A move between toasts keeps the element focus first came from.
        if (from instanceof Node && event.currentTarget.contains(from)) return
        returnFocusTo.current = from instanceof HTMLElement ? from : null
      }}
      onFocusOut={(event) => {
        // Defensive, and unreachable under Preact's deferred rendering: a focus move inside the
        // stack fires `focusout` and then `focusin` in the same task, and the re-render is deferred
        // past both, so the pair collapses into a single render that sees `focused` true and this
        // guard never gets to decide the outcome. Kept because the two lines say what the handler
        // means — resume when focus has left the stack, not when it moved within it — and removing
        // them changes nothing measurable, which is stated in the pull request rather than dressed
        // up as coverage. A `relatedTarget` of `null` means focus left the document: that is
        // leaving.
        const next = event.relatedTarget
        if (next instanceof Node && event.currentTarget.contains(next)) return
        focused.value = false
      }}
    >
      {toasts.map((toast, index) => (
        <Toast
          key={toast.id}
          toast={toast}
          shortcut={index === toasts.length - 1 ? shortcut : null}
          paused={hovered.value || focused.value || blocked.value}
          onDismiss={onDismiss}
          returnFocus={returnFocus}
          dismissLabel={toast.dismissLabel ?? dismissLabel}
          enterFrom={corner?.endsWith("left") ? "left" : "right"}
        />
      ))}
    </div>
  )
}

/** What the stack hands one toast. */
interface ToastProps {
  toast: ToastItem
  shortcut: Ref<HTMLButtonElement> | null
  /** Whether the stack is being read or blocked by a modal dialog. */
  paused: boolean
  onDismiss: (id: ToastId) => void
  /** Moves focus back to where it was before it entered the stack, if that element is still here. */
  returnFocus: () => void
  /** Accessible name for this toast's dismiss control, already resolved by the stack. */
  dismissLabel: string
  /** The side this toast slides in from: its stack's corner side. */
  enterFrom: "left" | "right"
}

/**
 * One toast in the stack: its timer, its action button when it has one, and its dismiss button.
 *
 * Split out so each toast owns exactly one timer, keyed to its own id and duration.
 *
 * The timer is a budget rather than a deadline. `remaining` starts at the toast's duration, every
 * pause clears the pending timeout and subtracts what ran, and every resume starts a fresh timeout
 * for what is left. Hovering a five-second toast three times therefore dismisses it five seconds
 * after it was last left alone, instead of restarting the clock or losing the time already spent.
 * Raising the toast's `duration` is the one thing that does refill the budget, which is what lets a
 * caller extend a toast already on screen.
 *
 * `onDismiss` is read through a ref rather than named as a dependency of the timer effect. Callers
 * pass an inline arrow — the port is `(id) => stack.value = stack.value.filter(…)` in every example
 * this library ships — so its identity changes on every render of the host, and a dependency on it
 * would tear the timer down and build it again each time the page around the stack re-rendered.
 *
 * The action runs at most once. `acted` changes synchronously, so a second click that lands before
 * the dismissal has re-rendered the stack — a double click, or a caller whose `onDismiss` takes the
 * toast away later — finds it already set and does nothing.
 *
 * Dismissing a toast through its own buttons while focus is inside it returns focus to where it
 * was before it entered the stack. Focus is checked after the action has run, so an action that
 * moved focus on purpose, to a dialog say, keeps it there.
 */
function Toast(
  { toast, shortcut, paused, onDismiss, returnFocus, dismissLabel, enterFrom }: ToastProps,
) {
  const duration = resolveDuration(toast)
  const remaining = useRef(duration)
  const dismiss = useRef(onDismiss)
  const acted = useSignal(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    dismiss.current = onDismiss
  })

  // How a caller extends a toast that is already on screen. It runs before the timer effect below
  // and only when this toast's own budget changes, so a new duration arrives in full rather than as
  // whatever the old one had left; a pause never comes through here, so a pause keeps its budget.
  // Both halves are driven from the catalogue card by `pages/checks/ui.ts`.
  useEffect(() => {
    remaining.current = duration
  }, [toast.id, duration])

  useEffect(() => {
    if (!duration || paused) return
    const startedAt = Date.now()
    const timer = setTimeout(() => dismiss.current(toast.id), remaining.current)

    return () => {
      clearTimeout(timer)
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt))
    }
  }, [toast.id, duration, paused])

  const variant = toast.type ?? "info"
  const action = toast.action

  function dismissHere(): void {
    const node = root.current
    const holdsFocus = node !== null && node.contains(document.activeElement)
    onDismiss(toast.id)
    if (holdsFocus) returnFocus()
  }

  function runAction(): void {
    if (action === undefined || acted.value) return
    acted.value = true
    try {
      action.onAction()
    } finally {
      dismissHere()
    }
  }

  return (
    <div
      ref={root}
      role={variant === "error" ? "alert" : "status"}
      data-e2e={toast.dataE2E}
      class={join(
        "space-y-4 rounded-lg px-6 py-4",
        enterClasses[enterFrom],
        variantClasses[variant],
      )}
    >
      <div class="flex justify-between gap-4">
        <div class="flex min-w-0 gap-2 text-sm">
          <ToastGlyph variant={variant} />
          <div class="min-w-0 wrap-anywhere">
            {toast.title ? <p class="font-semibold">{toast.title}</p> : null}
            <p>{toast.body}</p>
            {action === undefined ? null : (
              // Named by its text alone — no `aria-label`, no `title` — so the toast's announcement
              // carries the label once, and the name a screen reader gives on focus is the same
              // word. It sits on its own line under the body, so a long label wraps there instead
              // of pushing the dismiss control out of a narrow window. `TOUCH_TARGET` makes it at
              // least 44 px each way on a phone; the button is not a flex box, so the label stays
              // left-aligned under the body.
              <button
                type="button"
                data-e2e={action.dataE2E}
                ref={acted.value ? null : shortcut}
                disabled={acted.value}
                class={`mt-1 rounded py-1 text-start font-semibold underline underline-offset-4 disabled:opacity-50 ${TOUCH_TARGET}`}
                onClick={runAction}
              >
                {action.label}
              </button>
            )}
          </div>
        </div>
        {
          // `TOUCH_TARGET` makes the button at least 44 px each way on a phone and 36 px from `sm`
          // up, around a cross that stays 16 px. The negative margins take back what the target
          // adds, so the toast is no taller and the cross sits where it did; `self-start` keeps it
          // on the first line of a long message. The focus outline is drawn inside the button, in
          // the toast's own text colour, so it shows on every variant's fill.
        }
        <button
          type="button"
          class={`-my-3 -me-3 inline-flex shrink-0 items-center self-start rounded sm:-my-2 sm:-me-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-current ${TOUCH_TARGET}`}
          onClick={dismissHere}
          ref={action === undefined || acted.value ? shortcut : null}
          aria-label={dismissLabel}
        >
          <IconXMark class="size-4" />
        </button>
      </div>
    </div>
  )
}

/** The glyph that marks a toast's variant. */
function ToastGlyph({ variant }: { variant: ToastVariant }) {
  return (
    <svg
      class="size-5 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {variant === "success" && <path d="m5 13 4 4L19 7" />}
      {variant === "info" && <path d="M12 8h.01M11 12h1v5h1" />}
      {(variant === "warning" || variant === "error") && (
        <path d="M12 9v4M12 17h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
      )}
    </svg>
  )
}
