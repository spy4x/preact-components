/**
 * `AuthForm` — the sign-in, sign-up and one-time-code screens, driven entirely by props.
 *
 * The component draws the screens and nothing else: it makes no network call, and it stores no
 * credential anywhere the caller did not hand it a place to put one. `mode`, `step`, `busy` and
 * `error` are all read from props, and every outcome — a credentials submit, a code submit, a mode
 * switch — leaves through a callback rather than through state this component keeps. See
 * `system/README.md` for the import graph and the evidence that nothing here reaches the network.
 *
 * **Reading the submitted values from `FormData`, not from controlled state, is the load-bearing
 * decision.** A controlled `Input` needs a signal or a `useState` holding the password on every
 * keystroke, which is one more place the value sits in memory than the native input already gives
 * it for free. Reading `new FormData(form)` inside the submit handler takes the value from the
 * input's own `value` at the one moment it is needed and puts it nowhere else — never a URL, never
 * a log line, never an attribute, never `localStorage`. It is also what makes the no-JavaScript
 * path and the hydrated path the same code path: a browser building its own `FormData` for a real
 * POST reads the same fields this handler reads.
 *
 * **`action` is how the form still posts when the bundle has not loaded.** Before hydration
 * nothing here has run, so a visitor's Enter or a tap on Submit is a native form submission to
 * `action` — this is the progressive-enhancement contract `system/README.md` documents for
 * `Calendar`'s link mode, applied to a form. Once hydrated, the submit handler
 * calls `event.preventDefault()` and the matching callback instead, *provided the caller supplied
 * one* — a caller that only wants the native post even after hydration can leave the callback out
 * and the browser submits for it. **`method` is always `"post"`, unconditionally, and there is no
 * `method` prop to override it.** A GET submission puts every field's value — the password
 * included — in the address bar, browser history and every access log the request passes through,
 * and that risk is not confined to a caller who typed `method="get"` on purpose: a card with
 * callbacks and no `action`, the ordinary shape of a hydrated app, has no `method` attribute at all
 * without an unconditional default, and a browser reads a form with no `method` as GET. A visitor
 * who submits before the bundle has run — the gap between the page painting and hydration finishing,
 * or JavaScript off entirely — sends the password into the URL. There is no spelling of `method`
 * left to reject, because there is nothing left for a caller to spell.
 *
 * **Changing steps moves the focus to the new step's first field**, and nowhere else does this
 * component take focus on its own initiative — the same rule `Calendar` follows for the focus move
 * it makes without a key press behind it (`system/README.md`, "It never takes the focus from
 * somewhere the reader chose"). Mounting on `"credentials"` moves no focus; mounting on
 * `"one-time-code"` focuses the code field. Moving to `"one-time-code"` focuses the code field,
 * moving back to `"credentials"` focuses the login field, and re-renders on the same step leave
 * focus alone. When a step change and `busy` ending happen in the same render, an error hand-off
 * wins over the new step's first field; without an error, the step change wins over returning
 * focus to the submit button. Each step branch carries its own `key`, so Preact mounts fresh inputs
 * instead of carrying the typed value across steps.
 *
 * **When `busy` ends, focus the submit button lost is handed on.** `busy` disables the submit
 * button, which drops the focus of a reader who pressed it to the page body. So when `busy` turns
 * off while focus is on the body or still on that button, it moves to the error the answer
 * brought: the named field (if rendered in the current step) for a field error, the message itself
 * for a form-level one or one naming a field absent from the current step, and back to the submit
 * button when there is no error and the step did not change. When the step changed in the same
 * render, the error hand-off still wins over the new step's first field; without an error, focus
 * moves to the new step's first field instead of the submit button, and no late hand-off is kept
 * waiting. Focus the reader put anywhere else stays there (unless the step changed, in which case
 * the new step's first field takes focus). An app that clears `busy` first and sets the error in a
 * later render gets the same hand-off: when focus went back to the submit button, the next change
 * of the error moves it on from there or the body, and that next change, a step change, or `busy`
 * turning on ends the wait.
 *
 * **The error live region is in the page before there is anything to announce**, the same pattern
 * `SWUpdater` and `Combobox` use and `system/README.md`'s "A live region is always present and
 * empty" section states as a library-wide rule: an element that arrives already carrying its first
 * message is commonly not announced at all, because assistive technology announces a *change* to a
 * region it is already watching. `error` normalises to a message and an optional field name
 * ({@link AuthFormError}); the message always reaches the always-present region, and when it names
 * a field, that field's own `Field` also receives it, which is what links the message to the
 * control with `aria-describedby` and marks it `aria-invalid` — two different jobs, so both
 * happen. A plain string is accepted too, for the ordinary case of an error that is not about one
 * field more than another.
 *
 * **A field-named error is seen once, under its field.** While the named field is on screen in the
 * current step, the message in the `role="alert"` region is visually hidden (`sr-only`), not
 * removed: the region still announces it promptly wherever focus is, and the only printed copy is
 * `Field`'s, next to the control, where the design language puts a field's error. A form-level
 * error, or one naming a field the current step does not show, stays printed at the top. Some
 * assistive technology still reads a field-named error twice — from the alert region and from
 * `Field`'s own `aria-live="polite"` paragraph — which is accepted: dropping either region would
 * cost a prompt announcement or the message a reader hears when they later visit the field.
 *
 * **`login` and `password` reach the callback exactly as typed.** Neither is trimmed, cased or
 * otherwise normalised — `new FormData(form)` hands back the input's raw string, unchanged, and
 * this component passes it straight through. A login with leading whitespace or a password that is
 * meaningfully whitespace-sensitive both survive; normalising either is a decision an app's own
 * auth code is better placed to make, with the rules of the account store behind it, than a
 * component that has never seen that store. For the same reason the login field turns off a
 * phone keyboard's capitalisation, autocorrect and spellcheck, so `anna@example.com` is not sent
 * as `Anna@example.com`.
 *
 * **Every field passes `required` to both `Field` and its control.** `Field` draws the `*` and
 * hands `required` to an element child, but a function child, such as the password's, sets it on
 * its control itself. Passing it to the control too keeps the native constraint validation a
 * password manager and a browser's own "please fill this in" rely on, however the child is passed.
 *
 * **The show/hide control is a real, named button, not a click zone on an icon.** It never submits
 * — `type="button"` — and its name says what a press does ("Show password", then "Hide password"),
 * with no `aria-pressed` that would read as the opposite, and it moves the focus to itself on
 * activation so a keyboard user does not have to find it again after the toggle re-renders. The field is
 * `PasswordInput` from `@spy4x/preact-ui`, so an app's other password fields behave the same.
 *
 * **Every control carries a fixed `data-e2e`** (`auth-form-login`, `auth-form-password`, …), the
 * same convention as `Shell`'s own parts, so an app's end-to-end tests find a field whatever
 * language its labels are in. The values are listed in `system/README.md`.
 *
 * **`mode` and `step` are string unions, matching every other prop union in this library**
 * (`ButtonVariant`, `CalendarDayReason`) rather than a TypeScript `enum`. An `enum` earns its place
 * in this codebase for a value that is internal bookkeeping and never crosses a serialisation
 * boundary — `BlockOutcome` in the browser-check harness, `ValidationType` in `crud/`. `mode` and
 * `step` are the opposite: a caller's server hands one back after a real round trip, so the value
 * has to survive JSON without a second lookup table translating an integer back into a string, the
 * way a caller of `ButtonVariant` or `CalendarDayReason` already expects.
 */

import { cn } from "@spy4x/preact-cn"
import { Button, buttonClasses, type ButtonVariant } from "@spy4x/preact-ui/button"
import { Field } from "@spy4x/preact-ui/field"
import { Input } from "@spy4x/preact-ui/input"
import { PasswordInput } from "@spy4x/preact-ui/password-input"
import { followLinkClick } from "@spy4x/preact-ui/link"
import { type ComponentChildren, Fragment, type JSX } from "preact"
import { useEffect, useId, useRef } from "preact/hooks"
import { useLabels } from "@spy4x/preact-ui/i18n"

/** Active screen of {@link AuthForm}: `"sign-in"` or `"sign-up"`. */
export type AuthMode = "sign-in" | "sign-up"

/** Active step within an {@link AuthForm} mode: `"credentials"` or `"one-time-code"`. */
export type AuthStep = "credentials" | "one-time-code"

/**
 * Payload passed to {@link AuthForm}'s `onSignIn` and `onSignUp` callbacks: raw
 * `{ login, password }` strings from `FormData`.
 */
export interface AuthCredentials {
  login: string
  password: string
}

/**
 * Input field targeted by an {@link AuthFormError}: `"login"`, `"password"`, or `"code"`.
 */
export type AuthFormErrorField = "login" | "password" | "code"

/**
 * Structured error shown by {@link AuthForm}: `message` (announced in `role="alert"`) and optional
 * `field` to bind under that input.
 *
 * `field` is optional on purpose: most auth errors — a wrong password, a network the app could not
 * reach, a locked account — are not more about one field than the other, so `AuthForm` also accepts
 * a plain `string` for that ordinary case. Name a field only for an error that really is about one,
 * an unregistered login say, where linking the message to that one control is worth the extra
 * `aria-describedby`/`aria-invalid` wiring.
 */
export interface AuthFormError {
  /** Announced in the always-present live region. */
  message: string
  /** The one control this message is about, if any: it is then printed under it, not at the top. */
  field?: AuthFormErrorField
}

/**
 * Copy overrides for {@link AuthForm}: field labels (`login`, `password`, `code`, `codeHint`),
 * password toggles, submit/mode-switch buttons, and `busy`.
 */
export interface AuthFormLabels {
  /** Label of the login/username field. */
  login: string
  /** Label of the password field. */
  password: string
  /** Label of the one-time-code field. */
  code: string
  /** Hint shown under the one-time-code field. */
  codeHint: string
  /** Accessible name of the eye-icon toggle while the password is hidden. */
  showPassword: string
  /** Accessible name of the same toggle while the password is showing. */
  hidePassword: string
  /** Submit button in sign-in mode. */
  signIn: string
  /** Submit button in sign-up mode. */
  signUp: string
  /** Submit button on the one-time-code step. */
  submitCode: string
  /** Mode-switch control, shown in sign-in mode. */
  switchToSignUp: string
  /** Mode-switch control, shown in sign-up mode. */
  switchToSignIn: string
  /** Announced, off-screen, while `busy` is true. */
  busy: string
}

const defaultLabels: AuthFormLabels = {
  login: "Email or username",
  password: "Password",
  code: "One-time code",
  codeHint: "Enter the code we sent you.",
  showPassword: "Show password",
  hidePassword: "Hide password",
  signIn: "Sign in",
  signUp: "Sign up",
  submitCode: "Verify code",
  switchToSignUp: "New here? Sign up",
  switchToSignIn: "Already have an account? Sign in",
  busy: "One moment…",
}

/**
 * The `name` attribute of each input {@link AuthForm} renders, which is also the key a native post
 * sends and the key the submit handler reads back from `FormData`. Override per key through the
 * `names` prop so a form posts the field names its action's schema expects (`username`, `otp`).
 */
export interface AuthFormNames {
  /** Name of the login/username input. */
  login: string
  /** Name of the password input. */
  password: string
  /** Name of the one-time-code input. */
  code: string
}

const defaultNames: AuthFormNames = { login: "login", password: "password", code: "code" }

/**
 * Target URLs for {@link AuthForm}'s mode-switch link: `"sign-in"` and `"sign-up"` hrefs.
 */
export interface AuthFormModeHrefs {
  /** The sign-in page; the switch links here from sign-up. */
  "sign-in": string
  /** The sign-up page; the switch links here from sign-in. */
  "sign-up": string
}

export interface AuthFormProps {
  /** Which screen to draw. */
  mode: AuthMode
  /**
   * Called when the reader picks the mode-switch control. Without `modeHrefs`, omitting it hides
   * that control.
   */
  onModeChange?: (mode: AuthMode) => void
  /**
   * Each mode's own page. When given, the mode switch is a link to the other mode's page, so it
   * works before hydration and without `onModeChange`. A plain click still calls `onModeChange`,
   * when given, instead of navigating; a Ctrl-, Meta-, Shift- or Alt-click is left to the browser.
   */
  modeHrefs?: AuthFormModeHrefs
  /** Which step of `mode` to draw. */
  step: AuthStep
  /**
   * Called on a credentials submit while `mode` is `"sign-in"`. Omitted, the credentials step
   * still renders and still posts natively to `action` when one is given.
   */
  onSignIn?: (credentials: AuthCredentials) => void
  /** Called on a credentials submit while `mode` is `"sign-up"`. Same fallback as `onSignIn`. */
  onSignUp?: (credentials: AuthCredentials) => void
  /** Called on a one-time-code submit. Same fallback as `onSignIn`. */
  onOneTimeCode?: (code: string) => void
  /**
   * Disables the submit button and announces `labels.busy`. A submit received while this is true —
   * including one started with `form.requestSubmit()` — calls no callback.
   */
  busy?: boolean
  /** The error to show, if any. A plain string is a form-level message; see {@link AuthFormError}. */
  error?: string | AuthFormError | null
  /** Copy overrides. */
  labels?: Partial<AuthFormLabels>
  /**
   * Input `name` overrides. They change what a native post sends and which `FormData` keys the
   * submit handler reads; the callbacks still receive `{ login, password }` and the code string.
   */
  names?: Partial<AuthFormNames>
  /** Where the form posts natively before hydration, or when the matching callback is omitted. */
  action?: string
  /**
   * In `"sign-in"` mode, sets the login field's autocomplete to `"username webauthn"`, so a browser
   * running a conditional WebAuthn request (`mediation: "conditional"`) offers saved passkeys in
   * that field's autofill. The caller starts that request; sign-up mode ignores this. Default off.
   */
  passkeyAutofill?: boolean
  /**
   * The login field's starting value, so a page that sends a person back to the form can hand
   * their address back. The field stays uncontrolled: typing replaces it as usual.
   */
  defaultLogin?: string
  /**
   * Called on every input of the login field with its value as typed, so the page can offer
   * something that needs the address before the form is submitted, such as "Email me a sign-in
   * link". Only the login is reported, never the password: the login is not a secret, and the
   * password still leaves only through `FormData` on submit.
   */
  onLoginInput?: (login: string) => void
  /**
   * The variant of the credentials step's submit button. Defaults to `"primary"`. Pass
   * `"secondary"` when the page already has its one primary action outside the form, such as a
   * "Try it now" button above a sign-up form. The one-time-code step's submit stays primary: it is
   * the only action on that step.
   */
  submitVariant?: ButtonVariant
  /**
   * Caller content drawn below everything else, inside the form — a "Back to sign in" or "Forgot
   * your password?" link, for instance — so it sits in whatever card holds the form. Wrapped in an
   * element carrying `data-e2e="auth-form-footer"`; nothing is rendered for it when this is absent.
   *
   * It is inside the `<form>`, so a `<button>` placed here needs `type="button"` or it submits the
   * form, and it must not hold a form of its own.
   */
  footer?: ComponentChildren
  /**
   * Caller content drawn on the credentials step after the password field and before the submit
   * button, so the button stays the form's last control: a bot-check widget the submit needs, for
   * instance. Wrapped in an element carrying `data-e2e="auth-form-before-submit"`; nothing is
   * rendered for it when this is absent, nor on the one-time-code step.
   */
  beforeSubmit?: ComponentChildren
  /**
   * The `<form>`'s accessible name, on every step. Defaults to the name of the mode or step
   * ("Sign in", "Sign up", "Verify code"); give one when two forms on a page would share a name,
   * such as a sign-in form in the page and another in a dialog. An empty string keeps the default.
   */
  ariaLabel?: string
  /** Utilities for the `<form>` itself. */
  class?: string
}

/** Reduce the `error` prop to one shape, or `null` for nothing to show. */
function normalizeError(error: AuthFormProps["error"]): AuthFormError | null {
  if (error === undefined || error === null) return null
  if (typeof error === "string") return error.length > 0 ? { message: error } : null
  return error.message.length > 0 ? error : null
}

/**
 * Sign-in, sign-up and a one-time-code step, drawn from props and reported through callbacks.
 *
 * See this module's own doc comment for the decisions behind the `FormData` read, the live
 * region, the focus move and the unconditional `method="post"` — they are the whole of what makes
 * this component safe to hand a password to.
 */
export function AuthForm(
  {
    mode,
    onModeChange,
    modeHrefs,
    step,
    onSignIn,
    onSignUp,
    onOneTimeCode,
    busy = false,
    error,
    labels,
    names,
    action,
    passkeyAutofill = false,
    defaultLogin,
    onLoginInput,
    submitVariant = "primary",
    footer,
    beforeSubmit,
    ariaLabel,
    class: className,
  }: AuthFormProps,
): JSX.Element {
  const copy = useLabels("AuthForm", defaultLabels, labels)
  const fieldNames = { ...defaultNames, ...names }
  const problem = normalizeError(error)
  // A field-named error is printed under its field when that field is on screen in this step;
  // then the top message only speaks, so a sighted reader sees the text once (see the module doc).
  const underField = problem?.field !== undefined &&
    (problem.field === "code") === (step === "one-time-code")
  const baseId = useId()
  const loginId = `${baseId}-login`
  const passwordId = `${baseId}-password`
  const codeId = `${baseId}-code`

  const loginRef = useRef<HTMLInputElement>(null)
  const codeRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const messageRef = useRef<HTMLParagraphElement>(null)
  const prevStep = useRef<AuthStep | null>(step === "one-time-code" ? null : step)
  const wasBusy = useRef(busy)
  const lateHandOff = useRef(false)

  // Moves focus on a step change, or hands on focus a disabled submit button dropped when `busy`
  // ends (or when a late error arrives). When both happen in the same render, an error hand-off
  // wins over the new step's first field; without an error, the step change wins over returning to
  // submit — see the module doc. Every run spends a hand-off still due.
  useEffect(() => {
    const stepChanged = prevStep.current !== step
    prevStep.current = step
    const ended = wasBusy.current && !busy
    wasBusy.current = busy
    const late = lateHandOff.current && problem !== null
    lateHandOff.current = false

    const focusStepField = () => {
      if (step === "one-time-code") codeRef.current?.focus()
      else loginRef.current?.focus()
    }

    if (ended || late) {
      const form = formRef.current
      const submit = form?.querySelector<HTMLButtonElement>(`button[type="submit"]`) ?? null
      const active = document.activeElement
      const dropped = active === null || active === document.body || active === submit
      if (dropped && form) {
        if (problem !== null) {
          const field = problem.field && form.elements.namedItem(fieldNames[problem.field])
          const target = field instanceof HTMLElement ? field : messageRef.current
          target?.focus()
          return
        }
        if (stepChanged) {
          focusStepField()
          return
        }
        lateHandOff.current = submit !== null
        submit?.focus()
        return
      }
    }

    if (stepChanged) focusStepField()
  }, [step, busy, problem?.message, problem?.field])

  const handleSubmit = (event: JSX.TargetedEvent<HTMLFormElement, SubmitEvent>) => {
    // Checked before anything else, and before either branch below picks a callback: a busy
    // submit — however it was started, including `form.requestSubmit()` — calls nothing.
    if (busy) {
      event.preventDefault()
      return
    }

    const form = event.currentTarget

    if (step === "one-time-code") {
      if (!onOneTimeCode) return // No callback: let the native post to `action` proceed.
      event.preventDefault()
      onOneTimeCode(String(new FormData(form).get(fieldNames.code) ?? ""))
      return
    }

    const submit = mode === "sign-in" ? onSignIn : onSignUp
    if (!submit) return // No callback: let the native post to `action` proceed.
    event.preventDefault()
    const data = new FormData(form)
    submit({
      login: String(data.get(fieldNames.login) ?? ""),
      password: String(data.get(fieldNames.password) ?? ""),
    })
  }

  const otherMode: AuthMode = mode === "sign-in" ? "sign-up" : "sign-in"
  const switchLabel = mode === "sign-in" ? copy.switchToSignUp : copy.switchToSignIn

  const formLabel = step === "one-time-code"
    ? copy.submitCode
    : mode === "sign-in"
    ? copy.signIn
    : copy.signUp

  return (
    // `method` is a literal, not a variable: there is no prop feeding it, so a plain-JS caller who
    // passes one anyway has nowhere to put it — it is never destructured, so it is never spread
    // onto this element either.
    <form
      ref={formRef}
      action={action}
      method="post"
      onSubmit={handleSubmit}
      aria-label={ariaLabel || formLabel}
      class={cn("space-y-4", className)}
      data-e2e="auth-form"
    >
      {
        /* Always in the page, empty until there is something to say — see this module's doc and
           system/README.md's "A live region is always present and empty". */
      }
      <div role="alert" aria-live="assertive" aria-atomic="true">
        {problem && (
          <p
            ref={messageRef}
            tabIndex={-1}
            class={underField ? "sr-only" : "text-sm text-danger outline-hidden"}
            data-e2e="auth-form-error"
          >
            {problem.message}
          </p>
        )}
      </div>

      {step === "credentials"
        ? (
          <Fragment key="credentials">
            <Field
              id={loginId}
              label={copy.login}
              required
              error={problem?.field === "login" ? problem.message : undefined}
            >
              <Input
                ref={loginRef}
                name={fieldNames.login}
                autocomplete={passkeyAutofill && mode === "sign-in"
                  ? "username webauthn"
                  : "username"}
                autocapitalize="none"
                autocorrect="off"
                spellcheck={false}
                defaultValue={defaultLogin}
                onInput={onLoginInput &&
                  ((event) => onLoginInput(event.currentTarget.value))}
                required
                data-e2e="auth-form-login"
              />
            </Field>
            <Field
              id={passwordId}
              label={copy.password}
              required
              error={problem?.field === "password" ? problem.message : undefined}
            >
              {(wiring) => (
                <PasswordInput
                  id={wiring.id}
                  aria-describedby={wiring["aria-describedby"]}
                  aria-invalid={problem?.field === "password" ? true : undefined}
                  name={fieldNames.password}
                  autocomplete={mode === "sign-up" ? "new-password" : "current-password"}
                  required
                  labels={{ show: copy.showPassword, hide: copy.hidePassword }}
                  data-e2e="auth-form-password"
                  toggleDataE2E="auth-form-password-toggle"
                />
              )}
            </Field>
            {beforeSubmit !== undefined && beforeSubmit !== null && beforeSubmit !== false
              ? <div data-e2e="auth-form-before-submit">{beforeSubmit}</div>
              : null}
            <div class="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                variant={submitVariant}
                disabled={busy}
                data-e2e="auth-form-submit"
              >
                {mode === "sign-in" ? copy.signIn : copy.signUp}
              </Button>
              {modeHrefs
                ? (
                  <a
                    href={modeHrefs[otherMode]}
                    class={buttonClasses("ghost", "sm")}
                    data-e2e="auth-form-mode-switch"
                    onClick={(event) => {
                      followLinkClick(event, {
                        href: modeHrefs[otherMode],
                        navigate: onModeChange && (() => onModeChange(otherMode)),
                      })
                    }}
                  >
                    {switchLabel}
                  </a>
                )
                : onModeChange && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    data-e2e="auth-form-mode-switch"
                    onClick={() => onModeChange(otherMode)}
                  >
                    {switchLabel}
                  </Button>
                )}
            </div>
          </Fragment>
        )
        : (
          <Fragment key="one-time-code">
            <Field
              id={codeId}
              label={copy.code}
              hint={copy.codeHint}
              required
              error={problem?.field === "code" ? problem.message : undefined}
            >
              {(wiring) => (
                <Input
                  ref={codeRef}
                  id={wiring.id}
                  aria-describedby={wiring["aria-describedby"]}
                  aria-invalid={problem?.field === "code" ? true : undefined}
                  name={fieldNames.code}
                  inputmode="numeric"
                  autocomplete="one-time-code"
                  required
                  data-e2e="auth-form-code"
                />
              )}
            </Field>
            <Button type="submit" disabled={busy} data-e2e="auth-form-submit">
              {copy.submitCode}
            </Button>
          </Fragment>
        )}

      {footer !== undefined && footer !== null && footer !== false
        ? <div data-e2e="auth-form-footer">{footer}</div>
        : null}

      <p role="status" aria-live="polite" aria-atomic="true" class="sr-only">
        {busy ? copy.busy : ""}
      </p>
    </form>
  )
}
