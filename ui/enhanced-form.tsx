import { cn } from "@spy4x/preact-cn"
import type { ComponentChildren, JSX } from "preact"
import { useCallback, useEffect, useRef, useState } from "preact/hooks"
import { useLabels } from "./i18n.tsx"

/**
 * Where one {@link EnhancedForm} is in its submit cycle.
 *
 * `"idle"` covers both "never submitted" and "submitted natively", since a native submit navigates
 * the page away and takes this state with it — there is nothing left here to be in any other status
 * about. Left to itself, the form reaches the other three only once `onSubmit` has taken over the
 * submit; a caller that passes {@link EnhancedFormProps.status} can put it in any of the four.
 */
export type EnhancedFormStatus = "idle" | "sending" | "done" | "failed"

/**
 * Copy {@link EnhancedForm} announces. Override per key through the `labels` prop; an empty string
 * makes the form say nothing for that status, so a caller with its own message is the only voice.
 */
export interface EnhancedFormLabels {
  /** Announced while a background submit is in flight. */
  sending: string
  /** Announced once a background submit resolves. */
  done: string
  /** Announced once a background submit rejects, or its promise throws. */
  failed: string
  /**
   * The browser's bubble for an empty required field that is not a checkbox, radio or `<select>`.
   * `""` leaves the browser's own message, in the browser's language.
   */
  requiredField?: string
  /** The bubble for an unticked required checkbox. */
  requiredCheckbox?: string
  /** The bubble for a required radio group or `<select>` with nothing chosen. */
  requiredChoice?: string
}

const defaultLabels: Required<EnhancedFormLabels> = {
  sending: "Sending…",
  done: "Sent.",
  failed: "Something went wrong. Try again.",
  requiredField: "Fill in this field.",
  requiredCheckbox: "Check this box to continue.",
  requiredChoice: "Choose an option.",
}

/** A control the browser validates: what an `invalid` event's target can be. */
type FormControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

/** The required message for one control: a checkbox, a choice, or any other field. */
function requiredMessage(control: FormControl, labels: Required<EnhancedFormLabels>): string {
  switch (control.type) {
    case "checkbox":
      return labels.requiredCheckbox
    case "radio":
    case "select-one":
    case "select-multiple":
      return labels.requiredChoice
    default:
      return labels.requiredField
  }
}

/**
 * The live region's text for one status, so a test can assert every message directly. A string
 * render of {@link EnhancedForm} shows the message for whatever `status` the caller passes; without
 * that prop, the form's own status leaves `"idle"` only through an effect or an event, which
 * `preact-render-to-string` does not run.
 *
 * @param status Current {@link EnhancedFormStatus}.
 * @param labels Resolved copy — defaults already merged with any override.
 * @returns The message, or `""` for `"idle"`, which is what keeps the region empty until there is
 * something to say.
 */
export function enhancedFormMessage(
  status: EnhancedFormStatus,
  labels: EnhancedFormLabels,
): string {
  switch (status) {
    case "sending":
      return labels.sending
    case "done":
      return labels.done
    case "failed":
      return labels.failed
    default:
      return ""
  }
}

/** What {@link enhancedFormFocusMove} reads once a submit's status changes. */
export interface EnhancedFormFocus {
  /** Focus was inside the form when the visitor submitted, and no recovery has used that yet. */
  inFormAtSubmit: boolean
  /** Focus is on `<body>` now: the browser dropped it, or nothing holds it. */
  onBody: boolean
  /** Focus is on the form's own status line now. */
  onRegion: boolean
  /** A `sending`, `done` or `failed` slot is on screen for the current status. */
  slotShown: boolean
  /** The status line takes up room on screen: neither `sr-only` nor hidden by a caller's class. */
  regionVisible: boolean
}

/**
 * Where {@link EnhancedForm} moves focus once a submit's status changes, so a test can walk every
 * case without a browser.
 *
 * @param focus What the form reads off the page at that moment.
 * @returns `"slot"` for the shown slot's wrapper, `"region"` for the visible status line, `"wait"`
 * when only a hidden line could take it (the next status tries again), or `"none"`.
 */
export function enhancedFormFocusMove(
  focus: EnhancedFormFocus,
): "slot" | "region" | "wait" | "none" {
  // The line holds focus the form gave it, and a slot now hides it: keep that focus on screen.
  if (focus.onRegion && focus.slotShown) return "slot"
  if (!focus.inFormAtSubmit || !focus.onBody) return "none"
  if (focus.slotShown) return "slot"
  return focus.regionVisible ? "region" : "wait"
}

export interface EnhancedFormProps {
  /**
   * Where the plain `<form>` posts. Optional the same way {@link EnhancedFormProps.onSubmit} is:
   * a caller that only wants the background path can leave it out, and a caller that only wants
   * the native one supplies it and no `onSubmit`. Never defaulted by this component — an endpoint
   * is always the caller's to name.
   */
  action?: string
  /**
   * Defaults to `"post"`. A caller with nothing but a search box to submit may still ask for
   * `"get"`; nothing here defaults to it, because a GET puts every field's value in the address bar,
   * browser history and every access log the request passes through, and that is the wrong default
   * for a form whose fields are not yet known to this component.
   */
  method?: "get" | "post"
  /**
   * Submits the form's data in the background once hydrated, instead of letting the browser post
   * natively. Omit it to always let the native post to `action` proceed, hydrated or not — the same
   * fallback {@link https://github.com/spy4x/preact-components/blob/main/system/auth-form.tsx AuthForm}
   * uses for a callback-less step.
   *
   * A rejected promise, and a synchronous throw, both resolve to `"failed"` — the sending state
   * always ends, whichever way this callback fails. The error is not swallowed: it goes to the
   * global `reportError`, so it reaches the console and the app's `error` listener.
   */
  onSubmit?: (data: FormData) => Promise<void> | void
  /** The form's fields. Rendered inside a `<fieldset>` this component disables while sending. */
  children: ComponentChildren
  /** Shown in place of `children` while a background submit is in flight. The fields stay mounted,
   * hidden and disabled, so a failed submit brings back what the visitor typed. Omit it to keep
   * `children` on screen, disabled. */
  sending?: ComponentChildren
  /** Replaces `children` once a background submit resolves. */
  done?: ComponentChildren
  /** Replaces `children` once a background submit rejects. Omit it to keep `children` on screen,
   * re-enabled, so the visitor can retry without losing what they typed. */
  failed?: ComponentChildren
  /**
   * Copy overrides, merged over the English defaults per key. `""` for a key keeps the live region
   * empty in that status: `labels={{ sending: "", done: "", failed: "" }}` makes the form announce
   * nothing at all, for a caller that shows its own text — say, the server's error — instead.
   */
  labels?: Partial<EnhancedFormLabels>
  /**
   * Hands the submit cycle to the caller. When given, the form renders from this value and ignores
   * its own: `"sending"` disables the fieldset (or shows `sending`), `"done"` and `"failed"` show
   * their slots and announce their labels. `onSubmit` is still called on submit, and moving this
   * prop on — to `"sending"` and then to a result — is the caller's job. Submits stay refused while
   * this reads `"sending"`, as well as while the promise `onSubmit` returned is outstanding. Omit it
   * to let the form keep its own state.
   */
  status?: EnhancedFormStatus
  /**
   * Utilities for the `<form>` itself, merged into its own `space-y-4` through `cn`: a
   * caller's `space-y-6` replaces it.
   */
  class?: string
}

/**
 * A real `<form>` that posts on its own, and gets nicer once JavaScript has run.
 *
 * **Before hydration, or whenever `onSubmit` is left out, this is an ordinary form.** Nothing in
 * this component prevents the browser's own submission, so a visitor without the bundle — the gap
 * between the page painting and hydration finishing, or JavaScript off entirely — gets the same
 * request a server-rendered `<form action method>` always sent. `method` defaults to `"post"`
 * unconditionally, the same decision {@link https://github.com/spy4x/preact-components/blob/main/system/auth-form.tsx AuthForm}
 * makes for the same reason: a form with callbacks and no method prop has no `method` attribute at
 * all without a default, and a browser reads that as GET — putting every field's value in the
 * address bar, browser history and every access log the request passes through, for a visitor who
 * submitted before the bundle ran.
 *
 * **Once hydrated, a submit calls `onSubmit` instead, and the page stays.** `event.preventDefault()`
 * only fires when `onSubmit` is given — the same "no callback, let the native post proceed" rule
 * every other progressively-enhanced form in this library follows. While the returned promise is
 * outstanding, `children` sits inside a disabled `<fieldset>` (hidden behind `sending`, when given),
 * so a second click on the submit button does nothing to the browser's own controls; a
 * `form.requestSubmit()` called from outside the disabled button is still blocked, by a ref this
 * component checks before either branch below runs. **The sending state always ends**: a resolved
 * promise moves to `"done"`, a rejected one — or a synchronous throw — to `"failed"`, and the
 * `pageshow` listener resets a stale `"sending"` to `"idle"` when the browser restores this page
 * from its back/forward cache, where the promise that was supposed to settle it never will. That
 * reset also retires the outstanding submit's own id, so if its promise settles later anyway — a
 * network response arriving after the visitor has already navigated back and possibly submitted
 * again — the stale `.then`/`.catch` below finds its id no longer current and does nothing, rather
 * than overwriting whatever the *next* submit is in the middle of doing.
 *
 * **The result is announced through one region, present and empty from the first render.** The same
 * rule `Toastr` and `AuthForm` follow: assistive technology announces a *change* to a region it is
 * already watching, and commonly says nothing about one that arrives already carrying its message.
 * One `role="status"` region rather than `AuthForm`'s assertive/polite pair — a marketing form's
 * failure does not need to interrupt the way a rejected sign-in does, so a single polite region
 * carries all three states here.
 *
 * **The slot sits inside its own wrapper, so it can never be the region.** Preact's unkeyed child
 * diffing does not match old and new children position-by-position when a type changes at that
 * position — it searches the whole sibling list for the first *old* node of the *new* node's type.
 * Both the region and a text-carrying `done`/`failed` slot render a `<p>`, so with the slot's `<p>`
 * a direct sibling of the region's, Preact found the region's own `<p>` as the closest match for
 * the slot's incoming one on success, patched the region's *existing, already-being-watched*
 * element into the slot's content, and created a *new* `<p role="status">` for the region at the
 * position the slot vacated — a node that reaches the document already holding its message, which
 * is exactly what an always-present region exists to avoid: a live region created together with
 * its first message is commonly never announced, because assistive technology announces a change
 * to a region it is already watching, not a new subtree. The wrapper's own type never turns over —
 * it is always a `<div>`, whatever the slot renders inside it — so it is never a candidate match
 * for the region's `<p>` at all; giving the region a `key` of its own was tried too and made no
 * difference once the wrapper was in place, so it was not kept as a second mechanism doing nothing.
 *
 * **The region hides itself from sighted users whenever the current status has a slot of its own on
 * screen at all — not only when that slot's own copy happens to match the region's.** Repeating
 * "Sent." once as the visible replacement for the fields and a second time immediately under it
 * reads as a mistake, not a confirmation, and a sign-up form commonly hands `EnhancedForm` a `done`
 * slot whose copy is the region's own default; a caller whose slot says
 * something entirely different still gets the plainer, cheaper rule, rather than this component
 * comparing rendered text to decide. The always-present element is what makes the announcement
 * reliable, so it never stops rendering — only `sr-only` while a slot is on screen for the same
 * status, which keeps the announcement and removes the duplicate line where one would otherwise
 * appear. A status with no slot of its own (the default disabled-`<fieldset>` behaviour, or
 * an un-slotted `"failed"`) still needs the region to carry the message visibly, since
 * nothing else on screen does.
 *
 * **A failure reads in the danger colour.** While the status is `"failed"` the region draws its
 * text with `text-danger` instead of `text-muted`, so a failure does not look like a hint, and
 * carries the `enhanced-form-error` class, a stable hook an app can style the failure text by.
 *
 * **Focus moves to text the visitor can see — the shown slot, else the region when it is on screen —
 * only when it was inside this form the moment the visitor submitted, and the control they used is
 * gone — and only the first time that happens for a given submit.**
 * The first condition is read off `event.currentTarget.contains(document.activeElement)` inside the
 * submit handler, before anything async happens: a real click or keypress on the submit button
 * leaves focus there, but `form.requestSubmit()` called from outside the form — or a submit that
 * started while focus was already elsewhere — does not, and there is no visitor to give focus back
 * to in either case. A submit nobody focused, or one whose visitor was already reading elsewhere, or
 * already working in the browser's own UI, where `document.activeElement` also reads as `<body>`,
 * never has this component reach for its focus at all.
 *
 * Once that first condition holds, disabling the `<fieldset>` — which happens as soon as the status
 * reaches `"sending"`, well before `done` or `failed` — takes the focused submit button out of the
 * page's focus order entirely, which a browser resolves by dropping focus to `<body>`; that is the
 * one situation this component recovers from, and, in the same breath, it clears the flag that let
 * it happen. Focus goes to the shown slot's wrapper when a slot is on screen, else to the region;
 * both take `tabIndex={-1}`, so they hold focus without joining the tab order, and the next Tab
 * from the wrapper reaches the slot's own first link or button. A region hidden from sighted
 * people — `sr-only` behind a slot, or a caller's class such as `SubscribeForm`'s while sending — is
 * never focused: the flag stays set, so the next status recovers focus instead. The form reads that
 * off the region's box (one pixel or less each way), so a caller needs no prop to say it. Focus the
 * form put on the region moves to the slot once a slot hides the region, and a slot removed while
 * it holds focus sets the flag again, as disabling the pressed button does. Clearing the flag is
 * what keeps a visitor who has since clicked on plain text — which also lands focus on `<body>` —
 * and moved on to reading something else from being pulled back to this form a second time, once
 * the same submit later reaches `done` or `failed`: without that, the effect would see the flag
 * still set on that later run too, "recovering" focus a visitor had already, deliberately, put
 * somewhere else. {@link enhancedFormFocusMove} holds the whole choice.
 *
 * **A caller that already tracks the submit passes `status`, and the form follows it.** Every rule
 * above holds in that controlled mode, read off the caller's value instead of the form's own: the
 * native post before hydration, the disabled fieldset, the slots, the region and its focus
 * recovery. The busy guard refuses a submit while the caller's `status` is `"sending"` too, so a
 * caller whose `onSubmit` returns at once and keeps its request in its own store is still guarded.
 * A back/forward-cache restore cannot reset the caller's value; a caller whose `"sending"` can be
 * frozen that way listens for `pageshow` itself.
 *
 * **An empty required field says so in the app's language.** The browser's own check stays on (no
 * `noValidate`, which would let through the values `Combobox`, `MoneyInput`, `TagInput` and
 * `ColorField` refuse with `setCustomValidity`), but its "Please fill out this field." comes in the
 * browser's language. So in the capture phase of `invalid`, a control whose value is missing and
 * whose component set no message of its own gets `requiredField`, `requiredCheckbox` or
 * `requiredChoice` from the UI catalog through `setCustomValidity`, and the browser shows that
 * instead. The next `input` anywhere in the form clears every message the form set, so
 * the browser checks again on the next submit; clearing them all, not only the edited one, is what
 * lets a picked radio release its unpicked siblings. `change` needs no listener of its own: every
 * control that fires it fires `input` first. A `click` anywhere in the form clears them too, before
 * the browser checks again: a submit button's click, or the one Enter sends to the default button,
 * so a value set in code with no event (`FileInput`'s drop) never stays blocked by a stale message.
 */
export function EnhancedForm(
  {
    action,
    method = "post",
    onSubmit,
    children,
    sending,
    done,
    failed,
    labels,
    status: controlledStatus,
    class: className,
  }: EnhancedFormProps,
): JSX.Element {
  const copy = useLabels<Required<EnhancedFormLabels>>("EnhancedForm", defaultLabels, labels)
  const [ownStatus, setStatus] = useState<EnhancedFormStatus>("idle")
  const status = controlledStatus ?? ownStatus
  // Checked synchronously, before either branch of `handleSubmit` runs, so two submits that arrive
  // in the same tick — a fast double click, or a `requestSubmit()` racing the disabled button — both
  // see the flag the first one set, however far the `useState` update above has (or has not) been
  // applied yet.
  const busyRef = useRef(false)
  const mountedRef = useRef(true)
  const regionRef = useRef<HTMLParagraphElement>(null)
  // The wrapper of the shown slot: `null` while no slot is on screen.
  const slotRef = useRef<HTMLDivElement | null>(null)
  // Preact calls a ref with `null` before it takes the node out of the page, so the wrapper can
  // still tell whether it holds focus. Removing it drops that focus to <body>, as disabling the
  // pressed button does, so the next status recovers it: a failed submit after a `sending` slot
  // puts focus on the visible failure, not on <body>.
  // It must stay the same function: Preact calls a changed ref's old function with `null` on a
  // re-render, which would look like the slot leaving.
  const slotNode = useCallback((node: HTMLDivElement | null) => {
    const leaving = slotRef.current
    if (node === null && leaving?.contains(globalThis.document?.activeElement ?? null)) {
      focusInFormAtSubmitRef.current = true
    }
    slotRef.current = node
  }, [])
  // Identifies one submit's own promise chain, so a settlement that arrives after a newer submit
  // started — or after a `pageshow` reset gave up on it — can tell it is stale and do nothing. See
  // this component's own doc for why a `.then`/`.catch` needs this at all.
  const submitIdRef = useRef(0)
  // Whether focus was inside *this* form the moment the current submit started — a real click or
  // keypress on the submit button leaves focus there, but `form.requestSubmit()` called from
  // outside it, or a submit that started while the visitor's focus was already elsewhere, does not.
  // Read by the focus-restoring effect below, which must never move focus for a visitor who was
  // never engaging with this form's own controls in the first place.
  const focusInFormAtSubmitRef = useRef(false)
  // The controls this form gave its own required message, cleared on the next edit or click.
  const markedRef = useRef(new Set<FormControl>())

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    // A page restored from the back/forward cache is the same JS heap this component was already
    // running in — nothing remounts, so a `"sending"` left over from before the visitor navigated
    // away stays `"sending"` forever unless something resets it. The promise that would have settled
    // it belonged to the page that was frozen, and it is never coming back — and bumping the id here
    // is what keeps it from being mistaken for a still-current one if it settles anyway.
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      submitIdRef.current++
      busyRef.current = false
      setStatus("idle")
    }
    globalThis.addEventListener("pageshow", onPageShow)
    return () => globalThis.removeEventListener("pageshow", onPageShow)
  }, [])

  useEffect(() => {
    if (status === "idle") {
      // The submit cycle is over: a later status the caller sets owes nobody focus.
      focusInFormAtSubmitRef.current = false
      return
    }
    // Two conditions, both required. Focus must have been inside this form when the visitor
    // submitted — otherwise there is no visitor here to give focus back to, and moving it anyway is
    // theft from whatever they were actually doing (reading another part of the page, working in
    // the browser's own UI) when this unrelated submit happened to settle. And focus must still be
    // on <body> right now — a visitor who tabbed to a specific control on purpose, inside or outside
    // this form, is left exactly there.
    // Focus goes to text a sighted visitor can see: the shown slot, else the region when it takes
    // up room. A region hidden by `sr-only` or a caller's class is a 1 px box.
    const region = regionRef.current
    const box = region?.getBoundingClientRect()
    const active = globalThis.document?.activeElement
    const move = enhancedFormFocusMove({
      inFormAtSubmit: focusInFormAtSubmitRef.current,
      onBody: active === globalThis.document?.body,
      onRegion: region !== null && active === region,
      slotShown: slotRef.current !== null,
      regionVisible: box !== undefined && (box.width > 1 || box.height > 1),
    })
    if (move === "slot") slotRef.current?.focus()
    else if (move === "region") region?.focus()
    else return
    // A one-time recovery, not a standing claim on the visitor's focus for the rest of this
    // submit's lifecycle. This effect re-runs on the *next* status change too — disabling the
    // fieldset for "sending" already drops focus to <body> in this browser, so focus is recovered
    // there, before the same submit ever reaches "done" or "failed" — and without clearing the
    // flag here, that second run would see it still set and pull focus back again for a visitor
    // who has, in between, deliberately clicked on plain text (landing on <body> exactly the way
    // disabling a control does) and scrolled away to read something else. `"wait"` keeps the
    // flag: nothing visible could take focus yet, so the next status recovers it.
    focusInFormAtSubmitRef.current = false
  }, [status])

  const handleSubmit = (event: JSX.TargetedEvent<HTMLFormElement, SubmitEvent>) => {
    if (busyRef.current || controlledStatus === "sending") {
      event.preventDefault()
      return
    }
    if (!onSubmit) return // No callback: let the native post to `action` proceed.
    event.preventDefault()

    focusInFormAtSubmitRef.current = event.currentTarget.contains(
      globalThis.document?.activeElement ?? null,
    )

    const data = new FormData(event.currentTarget)
    busyRef.current = true
    setStatus("sending")
    const id = ++submitIdRef.current

    // `Promise.resolve().then(...)` folds a synchronous throw from `onSubmit` into the same
    // `"failed"` path a rejected promise takes, rather than letting it escape this handler.
    Promise.resolve()
      .then(() => onSubmit(data))
      .then(() => {
        if (submitIdRef.current !== id) return // Superseded by a newer submit or a pageshow reset.
        busyRef.current = false
        if (mountedRef.current) setStatus("done")
      })
      .catch((error) => {
        // Swallowed into `"failed"` for the visitor, but still reported for the developer. Safari
        // before 15.4 has no `reportError`.
        if (typeof globalThis.reportError === "function") globalThis.reportError(error)
        else console.error(error)
        if (submitIdRef.current !== id) return
        busyRef.current = false
        if (mountedRef.current) setStatus("failed")
      })
  }

  const handleInvalid = (event: Event) => {
    const control = event.target as FormControl
    if (!control.validity?.valueMissing || control.validity.customError) return
    const text = requiredMessage(control, copy)
    control.setCustomValidity(text)
    markedRef.current.add(control)
  }

  const clearRequired = () => {
    for (const control of markedRef.current) control.setCustomValidity("")
    markedRef.current.clear()
  }

  const message = enhancedFormMessage(status, copy)

  const showsSending = status === "sending" && sending !== undefined
  const activeSlot = showsSending
    ? sending
    : status === "done" && done !== undefined
    ? done
    : status === "failed" && failed !== undefined
    ? failed
    : undefined

  // The `sending` slot is drawn beside the fields, not in their place: unmounted, uncontrolled
  // inputs would come back empty when the submit fails. `done` and `failed` replace them.
  const fields = (activeSlot === undefined || showsSending) && (
    <fieldset
      disabled={status === "sending"}
      hidden={showsSending}
      class="m-0 min-w-0 border-0 p-0"
    >
      {children}
    </fieldset>
  )

  // The region stops repeating a result a visible slot already shows in view — see this
  // component's own doc — but only while that slot is actually the one on screen.
  const regionHidden = activeSlot !== undefined

  return (
    <form
      action={action}
      method={method}
      onSubmit={handleSubmit}
      onInvalidCapture={handleInvalid}
      onInputCapture={clearRequired}
      onClickCapture={clearRequired}
      class={cn("space-y-4", className)}
    >
      <div>
        {fields}
        {
          /* Takes focus after a submit without joining the tab order, so the next Tab reaches the
             slot's own first link or button. It stays the same node from `sending` to `done`. */
        }
        {activeSlot !== undefined && (
          <div ref={slotNode} tabIndex={-1} class="outline-none">{activeSlot}</div>
        )}
      </div>
      {
        /* Always in the page, empty until there is something to say — see this component's own
           doc, and `system/README.md`'s "A live region is always present and empty". The slot's
           own wrapper above is load-bearing: see this component's own doc for why an unwrapped
           slot can end up reusing this exact node for its own content instead. */
      }
      <p
        ref={regionRef}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        tabIndex={-1}
        class={cn(
          "text-sm outline-none",
          status === "failed" ? "enhanced-form-error text-danger" : "text-muted",
          regionHidden && "sr-only",
        )}
      >
        {message}
      </p>
    </form>
  )
}
