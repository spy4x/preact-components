import { cn } from "@spy4x/preact-cn"
import { useSignal } from "@preact/signals"
import { HONEYPOT_FIELD_NAME, honeypotFilled } from "@spy4x/platform/universal/honeypot"
import type { Translator } from "@spy4x/platform/universal/i18n"
import type { ComponentChildren, JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { Button } from "./button.tsx"
import { EnhancedForm, type EnhancedFormStatus } from "./enhanced-form.tsx"
import { Field } from "./field.tsx"
import { honeypotInput } from "./honeypot.tsx"
import { ENGLISH, translate, useLabels, useT } from "./i18n.tsx"
import { Input } from "./input.tsx"
import { useFocusOnError } from "./use-focus-on-error.ts"

/**
 * Where one {@link SubscribeForm} is: the result a server rendered after a post without
 * JavaScript, or the one `onSubmit` resolved to.
 *
 * `"already"` tells the visitor the address is subscribed. Use it only where the person has proved
 * they own the address, such as a signed-in account's own address; anywhere else answer `"sent"`,
 * or anyone can type an address and learn whether its owner subscribes. The server can email the
 * existing subscriber a short note instead.
 */
export type SubscribeStatus = "idle" | "sending" | "sent" | "invalid" | "failed" | "already"

/** What {@link SubscribeFormProps.onSubmit} resolves to. */
export interface SubscribeResult {
  /** The outcome. See {@link SubscribeStatus} for when `"already"` may be used. */
  status: "sent" | "invalid" | "failed" | "already"
  /** The field message for `"invalid"`. Defaults to the `invalid` label. */
  error?: string
}

/** The words of a {@link SubscribeForm}. Titles carry no closing full stop: the region adds one. */
export interface SubscribeFormLabels {
  /** The field's label. */
  email: string
  /** The button. */
  submit: string
  /** The button and the announcement while a submit is in flight. */
  sending: string
  /** The browser's bubble for an empty field. */
  required: string
  /** The field message for a refused address, when the server gives none. */
  invalid: string
  /** Above the form, focused, after a reload; under it after a submit with `onSubmit`. */
  failed: string
  /** The title once the link is sent. */
  sentTitle: string
  /**
   * The line under it, naming the address when the form knows it. This and `alreadyBody` come from
   * two catalog messages each, `<field>WithEmail` with an `{email}` and `<field>WithoutEmail`, since
   * one message cannot read both ways; a function passed through `labels` replaces both.
   */
  sentBody: (email?: string) => string
  /** The title for an address already subscribed. */
  alreadyTitle: string
  /** The line under it. */
  alreadyBody: (email?: string) => string
  /** The link back to an empty form. */
  reset: string
  /** The consent line under the form. */
  consent: string
  /** The privacy link's text, shown when `privacyHref` is given. */
  privacy: string
  /** The honeypot's off-screen label. */
  honeypot: string
}

/** `sentBody` and `alreadyBody` in the translator's language, English where it lacks them. */
function bodies(
  translator: Translator<string>,
): Pick<SubscribeFormLabels, "sentBody" | "alreadyBody"> {
  return {
    sentBody: (email) =>
      email
        ? translate(
          translator,
          "SubscribeForm.sentBodyWithEmail",
          `We sent a link to ${email}. Open it to confirm.`,
          { email },
        )
        : translate(
          translator,
          "SubscribeForm.sentBodyWithoutEmail",
          "We sent you a link. Open it to confirm.",
        ),
    alreadyBody: (email) =>
      email
        ? translate(
          translator,
          "SubscribeForm.alreadyBodyWithEmail",
          `Updates already go to ${email}. Nothing more to do.`,
          { email },
        )
        : translate(translator, "SubscribeForm.alreadyBodyWithoutEmail", "Nothing more to do."),
  }
}

/** The English defaults of {@link SubscribeFormLabels}. */
export const SUBSCRIBE_FORM_LABELS: SubscribeFormLabels = {
  email: "Email",
  submit: "Subscribe",
  sending: "Subscribing…",
  required: "Enter your email address.",
  invalid: "Enter an email address like name@example.com.",
  failed: "We couldn't subscribe you. Check your connection and try again.",
  sentTitle: "Check your inbox",
  alreadyTitle: "You're already subscribed",
  ...bodies(ENGLISH),
  reset: "Use a different email",
  consent: "Occasional updates, nothing else. Unsubscribe in one click.",
  privacy: "Privacy policy",
  honeypot: "Leave this field blank",
}

export interface SubscribeFormProps {
  /** The email input's `id`. */
  id: string
  /** Where the form posts without JavaScript. */
  action: string
  /**
   * Subscribes once the page's script runs. Without it the form always posts natively. A rejected
   * promise or a thrown error shows `"failed"`. A filled honeypot resolves as `"sent"` without
   * calling it.
   */
  onSubmit?: (data: FormData) => Promise<SubscribeResult>
  /** The result the server rendered after a post without JavaScript. Default `"idle"`. */
  status?: SubscribeStatus
  /**
   * The address the server echoes back: it fills the field after `"invalid"` or `"failed"` and is
   * named in the sent message. Render it in the page, never put it in a URL.
   */
  email?: string
  /** The server's field message for `"invalid"`. Default: the `invalid` label. */
  error?: string
  /** `"inline"` puts the field and the button on one row from `sm`. Default `"inline"`. */
  layout?: "inline" | "stacked"
  /** Adds the privacy link to the consent line. */
  privacyHref?: string
  /** Replaces the whole consent line. */
  consent?: ComponentChildren
  /** Overrides any of {@link SUBSCRIBE_FORM_LABELS}. */
  labels?: Partial<SubscribeFormLabels>
  /** Utilities merged into the form's own. */
  class?: string
}

/**
 * Asks `onSubmit` for a result, never throwing.
 *
 * @param data The submitted form.
 * @param onSubmit The caller's subscribe call.
 * @returns `"sent"` for a filled honeypot, without calling `onSubmit`, so a bot learns nothing;
 * `"failed"` for a rejected promise, a thrown error or a result with no status, after reporting it;
 * otherwise what `onSubmit` resolved to.
 */
export async function subscribeResult(
  data: FormData,
  onSubmit: (data: FormData) => Promise<SubscribeResult>,
): Promise<SubscribeResult> {
  if (honeypotFilled(data)) return { status: "sent" }
  try {
    const result = await onSubmit(data)
    if (typeof result?.status !== "string") throw new TypeError("onSubmit resolved to no status")
    return result
  } catch (error) {
    if (typeof globalThis.reportError === "function") globalThis.reportError(error)
    else console.error(error)
    return { status: "failed" }
  }
}

/** The {@link EnhancedForm} status each {@link SubscribeStatus} draws. */
const FORM_STATUS: Record<SubscribeStatus, EnhancedFormStatus> = {
  idle: "idle",
  invalid: "idle",
  sending: "sending",
  sent: "done",
  already: "done",
  failed: "failed",
}

/**
 * `text` with the first `email` in it set in the foreground colour, isolated so a right-to-left
 * sentence keeps the address in one piece. A right-to-left translator already wraps the address in
 * isolate marks (U+2068 and U+2069); the `<bdi>` replaces them.
 */
function withAddress(text: string, email: string | undefined): ComponentChildren {
  if (!email) return text
  const isolated = `\u2068${email}\u2069`
  const found = text.includes(isolated) ? isolated : email
  const at = text.indexOf(found)
  if (at < 0) return text
  return (
    <>
      {text.slice(0, at)}
      <bdi class="font-medium text-foreground">{email}</bdi>
      {text.slice(at + found.length)}
    </>
  )
}

const LINK =
  "rounded-sm underline underline-offset-4 hover:text-primary focus-visible:outline-hidden " +
  "focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 " +
  "focus-visible:ring-offset-focus"

/**
 * An email sign-up for a public page: one "Email" field and a "Subscribe" button, on one row from
 * `sm`, with a consent line under it. It posts to `action` without JavaScript, and the server
 * renders the result back through `status`, `error` and `email`; a failure it renders shows above
 * the form and takes focus. With `onSubmit` it stays on the page: a refused address shows under
 * the field and takes focus, a failure shows under the form keeping what was typed, and success
 * replaces the form with a message and a "Use a different email" link, which brings the form back
 * with the address in it.
 *
 * The caller owns the endpoint, the validation, the rate limit, the confirmation email and the
 * server's own honeypot check (`honeypotFilled`), answering `"sent"` for a filled one. See
 * {@link SubscribeStatus} before answering `"already"`.
 */
export function SubscribeForm(
  {
    id,
    action,
    onSubmit,
    status = "idle",
    email,
    error,
    layout = "inline",
    privacyHref,
    consent,
    labels,
    class: className,
  }: SubscribeFormProps,
): JSX.Element {
  const translator = useT()
  const copy = useLabels(
    "SubscribeForm",
    { ...SUBSCRIBE_FORM_LABELS, ...bodies(translator) },
    labels,
  )
  // What the script learned, over what the server rendered: `null` until the first submit.
  const own = useSignal<SubscribeStatus | null>(null)
  const ownError = useSignal<string | undefined>(undefined)
  const ownEmail = useSignal<string | undefined>(undefined)
  // Bumped for each focus move to the input: a refused address, or "Use a different email".
  const focusCue = useSignal(0)
  const input = useFocusOnError(focusCue.value)
  // Ignores a result that arrives after a back/forward-cache restore gave up on its submit.
  const submitId = useRef(0)

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted || own.value !== "sending") return
      submitId.current++
      own.value = "idle"
    }
    globalThis.addEventListener("pageshow", onPageShow)
    return () => globalThis.removeEventListener("pageshow", onPageShow)
  }, [])

  const current = own.value ?? status
  // A failure the server rendered, before this script submitted: shown above the form, focused.
  const serverFailed = own.value === null && status === "failed"
  const address = ownEmail.value ?? email
  const fieldError = current !== "invalid"
    ? undefined
    : own.value === null
    ? error ?? copy.invalid
    : ownError.value ?? copy.invalid
  const title = current === "already" ? copy.alreadyTitle : copy.sentTitle
  const body = current === "already" ? copy.alreadyBody(address) : copy.sentBody(address)

  const handleSubmit = onSubmit && (async (data: FormData) => {
    const mine = ++submitId.current
    ownError.value = undefined
    ownEmail.value = String(data.get("email") ?? "")
    own.value = "sending"
    const result = await subscribeResult(data, onSubmit)
    if (submitId.current !== mine) return
    own.value = result.status
    ownError.value = result.error
    if (result.status === "invalid") focusCue.value++
  })

  const reset = (event: JSX.TargetedMouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    own.value = "idle"
    ownError.value = undefined
    focusCue.value++
  }

  const inputProps = {
    ref: input,
    type: "email",
    name: "email",
    autocomplete: "email",
    inputmode: "email",
    autocapitalize: "off",
    spellcheck: false,
    required: true,
    autoFocus: status === "invalid",
    defaultValue: address,
  } as const
  const button = (
    <Button
      type="submit"
      class={cn("w-full shrink-0", layout === "inline" && "sm:w-auto sm:min-w-32")}
    >
      {current === "sending" ? copy.sending : copy.submit}
    </Button>
  )

  return (
    <EnhancedForm
      action={action}
      onSubmit={handleSubmit}
      status={FORM_STATUS[current]}
      labels={{
        sending: copy.sending,
        done: `${title}. ${body}`,
        failed: serverFailed ? "" : copy.failed,
        requiredField: copy.required,
      }}
      done={
        <div class="flex flex-col gap-1">
          <p class="text-base font-medium text-foreground">{title}</p>
          <p class="text-sm text-muted">{withAddress(body, address)}</p>
          <p class="pt-2 text-sm">
            {/* At least 44 px tall on a phone, the touch target; the text stays where it was. */}
            <a
              href=""
              class={cn(LINK, "inline-flex min-h-11 items-center text-foreground sm:min-h-9")}
              onClick={reset}
            >
              {copy.reset}
            </a>
          </p>
        </div>
      }
      class={cn(
        "w-full max-w-md space-y-3",
        // The button already reads "Subscribing…": the status line says it to a screen reader only.
        current === "sending" && "[&>[role=status]]:sr-only",
        className,
      )}
    >
      <div class="flex flex-col gap-3">
        {serverFailed && (
          <p tabIndex={-1} autoFocus class="text-sm text-danger outline-none">{copy.failed}</p>
        )}
        {layout === "inline"
          ? (
            <Field id={id} label={copy.email} error={fieldError}>
              {(wiring) => (
                // The function child keeps the error under the whole row, so the button never
                // moves, and skips Field's own `aria-invalid`, so it is set here.
                <div class="flex flex-col gap-2 sm:flex-row">
                  <Input
                    {...inputProps}
                    id={wiring.id}
                    aria-describedby={wiring["aria-describedby"]}
                    aria-invalid={fieldError ? true : undefined}
                    class="min-w-0 sm:flex-1"
                  />
                  {button}
                </div>
              )}
            </Field>
          )
          : (
            <div class="flex flex-col gap-2">
              <Field id={id} label={copy.email} error={fieldError}>
                {(wiring) => (
                  // Field draws `*` when the element it gets is `required`; the wrapper keeps the
                  // one field of this form unmarked, as the inline row does.
                  <div>
                    <Input
                      {...inputProps}
                      id={wiring.id}
                      aria-describedby={wiring["aria-describedby"]}
                      aria-invalid={fieldError ? true : undefined}
                    />
                  </div>
                )}
              </Field>
              {button}
            </div>
          )}
        {consent ?? (
          <p class="text-sm text-muted text-pretty">
            {copy.consent}
            {privacyHref && (
              <>
                {" "}
                <a href={privacyHref} class={LINK}>{copy.privacy}</a>
              </>
            )}
          </p>
        )}
        {honeypotInput(HONEYPOT_FIELD_NAME, copy.honeypot)}
      </div>
    </EnhancedForm>
  )
}
