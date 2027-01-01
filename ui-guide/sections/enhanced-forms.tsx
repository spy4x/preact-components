/**
 * `EnhancedForm`, and a sign-up and a contact form built from it, with checkboxes that make a
 * submit fail, throw or never finish, so a visitor can see every state.
 *
 * Every card posts to `form-demo/`, the static page `pages/build.ts` copies into the artefact
 * verbatim: with scripts on, `onSubmit` intercepts the post and no card ever navigates there, but
 * with scripts off — `pages/checks/ui.ts`'s no-JavaScript check — that is where the native submit
 * lands. Only `pages/serve.ts`, the local server `verify` drives, answers a POST there; the
 * published GitHub Pages site is a static host and answers a POST with `405 Method Not Allowed`.
 */

import {
  Button,
  Checkbox,
  Cluster,
  EnhancedForm,
  type EnhancedFormStatus,
  Field,
  Grid,
  honeypotInput,
  Input,
  RadioChips,
  RadioGroup,
  Select,
  Stack,
  SubscribeForm,
  type SubscribeResult,
  type SubscribeStatus,
  TagInput,
  Textarea,
  Turnstile,
  turnstileField,
  useFocusOnChange,
  useFocusOnError,
} from "@spy4x/preact-ui"
import { HONEYPOT_FIELD_NAME, honeypotFilled } from "@spy4x/platform/universal/honeypot"
import type { ComponentChildren } from "preact"
import { useSignal } from "@preact/signals"
import { useEffect, useState } from "preact/hooks"
import { DemoNote } from "./demo-note.tsx"
import type { DemoFragment } from "../registry.ts"

/** Every card's `action`: the static page that stands in for "a server answered". */
const FORM_DEMO_ACTION = "form-demo/"

/** A submit that takes a moment, so a fast second click still lands inside the sending window. */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** A failure a demo throws on purpose, when its "Fail the submit" box is ticked. */
class SimulatedFailure extends Error {}

/** Quiet only the expected diagnostic during this turn's submit microtasks. */
function failDemoSubmit(): never {
  const quiet = (event: ErrorEvent) => {
    if (event.error instanceof Error && event.error.message === "EnhancedForm submission failed") {
      event.preventDefault()
      globalThis.removeEventListener("error", quiet)
    }
  }
  globalThis.addEventListener("error", quiet)
  // A retired submit never reports.
  setTimeout(() => globalThis.removeEventListener("error", quiet), 0)
  throw new SimulatedFailure("simulated failure")
}

/** SubscribeForm reports its original error, so only quiet the demo's own exception. */
function useQuietSimulatedFailures() {
  useEffect(() => {
    const quiet = (event: ErrorEvent) => {
      if (event.error instanceof SimulatedFailure) event.preventDefault()
    }
    globalThis.addEventListener("error", quiet)
    return () => globalThis.removeEventListener("error", quiet)
  }, [])
}

/** A quiet counter under a form: how many submits reached its `onSubmit`. */
function Count({ e2e, children }: { e2e: string; children: ComponentChildren }) {
  return <p class="text-xs text-muted" data-e2e={e2e}>{children}</p>
}

/**
 * The raw building block: one field, two ways to fail — an asynchronous rejection and a
 * synchronous throw, which reach `EnhancedForm`'s submit handler differently and both have to end
 * in `"failed"` — a `sending` slot shown while the note stays mounted behind it, so a failure brings
 * the typed note back, and an explicit `done` slot so the result visibly replaces the field instead
 * of leaving it on screen re-enabled.
 */
function EnhancedFormDemo() {
  const submits = useSignal(0)
  const shouldFail = useSignal(false)
  const throwSync = useSignal(false)

  return (
    <Stack gap="md" class="max-w-md" data-e2e="enhanced-form">
      <Cluster gap="lg">
        <Checkbox
          checked={shouldFail.value}
          onChange={(event) => shouldFail.value = event.currentTarget.checked}
          data-e2e="enhanced-form-fail-toggle"
        >
          Fail the submit
        </Checkbox>
        <Checkbox
          checked={throwSync.value}
          onChange={(event) => throwSync.value = event.currentTarget.checked}
          data-e2e="enhanced-form-throw-sync-toggle"
        >
          Throw before it starts
        </Checkbox>
      </Cluster>
      <EnhancedForm
        action={FORM_DEMO_ACTION}
        onSubmit={(_data) => {
          submits.value++
          // Thrown here, before any `await`, this reaches `onSubmit`'s caller synchronously —
          // `EnhancedForm`'s own `Promise.resolve().then(() => onSubmit(data))` is what folds it
          // into the same "failed" path a rejected promise takes, which is the one behaviour
          // `enhancedFormSynchronousThrowCheck` in `pages/checks/ui.ts` proves.
          if (throwSync.value) failDemoSubmit()
          return (async () => {
            await delay(200)
            if (shouldFail.value) failDemoSubmit()
          })()
        }}
        sending={
          <p class="text-sm text-muted" data-e2e="enhanced-form-sending">Sending your note…</p>
        }
        done={<p class="text-sm text-muted">Done.</p>}
      >
        <Stack gap="md">
          <Field id="guide-enhanced-form-note" label="A note, any note">
            <Input name="note" placeholder="Anything" />
          </Field>
          <Cluster>
            <Button type="submit">Submit</Button>
          </Cluster>
        </Stack>
      </EnhancedForm>
      <Count e2e="enhanced-form-submits">submits: {submits.value}</Count>
    </Stack>
  )
}

/** Every result the contact form announces, the copy the browser checks wait for. */
const contactLabels = {
  sending: "Sending…",
  done: "Thanks — your message is on its way. We'll be in touch.",
  failed: "Something went wrong. Try again.",
}

/**
 * A name, email and message form an app writes itself, with the same honeypot `SubscribeForm`
 * carries: a filled one resolves as if it succeeded and never reaches `onSubmit`.
 */
function ContactDemoForm(
  { id, onSubmit }: { id: string; onSubmit: () => Promise<void> },
) {
  return (
    <EnhancedForm
      action={FORM_DEMO_ACTION}
      onSubmit={(data) => honeypotFilled(data) ? undefined : onSubmit()}
      labels={contactLabels}
      done={<p class="text-sm text-muted">{contactLabels.done}</p>}
    >
      <Stack gap="md">
        <Grid minColumnWidth="sm" gap="md">
          <Field id={`${id}-name`} label="Name" required>
            <Input name="name" autocomplete="name" required />
          </Field>
          <Field id={`${id}-email`} label="Email" required>
            <Input type="email" name="email" autocomplete="email" required />
          </Field>
        </Grid>
        <Field id={`${id}-message`} label="Message" required>
          <Textarea name="message" rows={4} required />
        </Field>
        {honeypotInput(HONEYPOT_FIELD_NAME, "Leave this field blank")}
        <Cluster>
          <Button type="submit">Send</Button>
        </Cluster>
      </Stack>
    </EnhancedForm>
  )
}

/**
 * A "Start over" button that remounts the form beside it, so a sent form can be tried again.
 *
 * The browser checks in `pages/checks/ui.ts` press it before every submit they make, which is why
 * one form of each shape is enough for all of them.
 */
function StartOver({ e2e, onPress }: { e2e: string; onPress: () => void }) {
  return (
    <Button type="button" variant="outline" size="sm" data-e2e={e2e} onClick={onPress}>
      Start over
    </Button>
  )
}

/**
 * `SubscribeForm`, which `EnhancedForm` drives, as the sign-up form. Every sign-up check in
 * `pages/checks/ui.ts` starts by pressing "Start over", which remounts the form through `key` and
 * zeroes the counter: a real double click, two `form.requestSubmit()` calls in one turn, focus moved
 * elsewhere while sending, and a filled honeypot. Those checks
 * wait for an announcement starting "You're subscribed", which the `sentTitle` label gives.
 */
function SignUpDemo() {
  const subscribes = useSignal(0)
  const mount = useSignal(0)

  return (
    <Stack gap="sm" class="max-w-md" data-e2e="signup-form">
      <SubscribeForm
        key={mount.value}
        id="guide-signup-email"
        action={FORM_DEMO_ACTION}
        labels={{ sentTitle: "You're subscribed" }}
        onSubmit={async () => {
          subscribes.value++
          // Long enough that a double click's second press, a focus move or a blur lands mid-send.
          await delay(300)
          return { status: "sent" }
        }}
      />
      <Cluster justify="between">
        <Count e2e="signup-form-subscribes">subscribes: {subscribes.value}</Count>
        <StartOver
          e2e="signup-form-start-over"
          onPress={() => {
            subscribes.value = 0
            mount.value++
          }}
        />
      </Cluster>
    </Stack>
  )
}

/**
 * One contact form, with two checkboxes: one makes the submit reject, the other makes it never
 * resolve at all — the shape a promise takes when the visitor's tab is frozen in the back/forward
 * cache before it settles. "Start over" remounts it, as on {@link SignUpDemo}.
 */
function ContactDemo() {
  const leads = useSignal(0)
  const mount = useSignal(0)
  const shouldFail = useSignal(false)
  const hang = useSignal(false)

  return (
    <Stack gap="md" data-e2e="contact-form">
      <Cluster gap="lg">
        <Checkbox
          checked={shouldFail.value}
          onChange={(event) => shouldFail.value = event.currentTarget.checked}
          data-e2e="contact-form-fail-toggle"
        >
          Fail the submit
        </Checkbox>
        <Checkbox
          checked={hang.value}
          onChange={(event) => hang.value = event.currentTarget.checked}
          data-e2e="contact-form-hang-toggle"
        >
          Never finish
        </Checkbox>
      </Cluster>
      <ContactDemoForm
        key={mount.value}
        id="guide-contact"
        onSubmit={async () => {
          leads.value++
          if (hang.value) {
            await new Promise<void>(() => {}) // Never settles — see the checkbox's own label.
            return
          }
          await delay(200)
          if (shouldFail.value) failDemoSubmit()
        }}
      />
      <Cluster justify="between">
        <Count e2e="contact-form-leads">leads: {leads.value}</Count>
        <StartOver
          e2e="contact-form-start-over"
          onPress={() => {
            leads.value = 0
            mount.value++
          }}
        />
      </Cluster>
    </Stack>
  )
}

/** Every label empty: the controlled demo below shows its own text, so the form says nothing. */
const silentLabels = { sending: "", done: "", failed: "" }

/**
 * A form whose caller holds the submit cycle: the status lives in the caller's own signal, and the
 * form announces nothing, so the caller's line under it is the only message. `onSubmit` returns at
 * once and the "request" finishes later on a timer, the shape of an app whose store tracks the
 * request — which is why a second submit is refused by the caller's `"sending"` alone.
 */
function ControlledDemo() {
  const status = useSignal<EnhancedFormStatus>("idle")
  const submits = useSignal(0)
  const shouldFail = useSignal(false)

  return (
    <Stack gap="md" class="max-w-md" data-e2e="controlled-form">
      <Checkbox
        checked={shouldFail.value}
        onChange={(event) => shouldFail.value = event.currentTarget.checked}
        data-e2e="controlled-form-fail-toggle"
      >
        Fail the submit
      </Checkbox>
      <EnhancedForm
        action={FORM_DEMO_ACTION}
        status={status.value}
        labels={silentLabels}
        onSubmit={() => {
          submits.value++
          status.value = "sending"
          setTimeout(() => status.value = shouldFail.value ? "failed" : "done", 600)
        }}
      >
        <Stack gap="md">
          <Field id="guide-controlled-form-note" label="A note, any note">
            <Input name="note" placeholder="Anything" />
          </Field>
          <Cluster>
            <Button type="submit">Submit</Button>
          </Cluster>
        </Stack>
      </EnhancedForm>
      <p
        class={status.value === "failed" ? "text-sm text-danger" : "text-sm text-muted"}
        role="status"
        data-e2e="controlled-form-message"
      >
        {status.value === "sending"
          ? "Saving your note…"
          : status.value === "done"
          ? "Your note is saved."
          : status.value === "failed"
          ? "The server said no. Try again."
          : ""}
      </p>
      <Cluster justify="between">
        <Count e2e="controlled-form-submits">submits: {submits.value}</Count>
        <StartOver
          e2e="controlled-form-start-over"
          onPress={() => {
            submits.value = 0
            status.value = "idle"
          }}
        />
      </Cluster>
    </Stack>
  )
}

/**
 * A form that passes `failed`, whose slot replaces the fields and unmounts them. So the caller
 * keeps the note in its own signal and drives `status`: "Try again" sets it back to `"idle"`, and
 * the field comes back holding what was typed, with focus on it. Every submit here fails.
 */
function RetryDemo() {
  const status = useSignal<EnhancedFormStatus>("idle")
  const note = useSignal("")
  const retries = useSignal(0)
  const retry = useFocusOnChange<HTMLButtonElement>(status.value)
  const field = useFocusOnChange<HTMLInputElement>(retries.value)

  return (
    <Stack gap="md" class="max-w-md" data-e2e="retry-form">
      <EnhancedForm
        action={FORM_DEMO_ACTION}
        status={status.value}
        labels={{ failed: "Your note was not saved." }}
        onSubmit={() => {
          status.value = "sending"
          setTimeout(() => status.value = "failed", 600)
        }}
        failed={
          <Stack gap="md">
            <p class="text-sm text-danger">Your note was not saved.</p>
            <Cluster>
              <Button
                ref={retry}
                onClick={() => {
                  retries.value++
                  status.value = "idle"
                }}
                data-e2e="retry-form-retry"
              >
                Try again
              </Button>
            </Cluster>
          </Stack>
        }
      >
        <Stack gap="md">
          <Field id="guide-retry-form-note" label="A note">
            <Input
              ref={field}
              name="note"
              value={note.value}
              onInput={(event) => note.value = event.currentTarget.value}
            />
          </Field>
          <Cluster>
            <Button type="submit">Save</Button>
          </Cluster>
        </Stack>
      </EnhancedForm>
    </Stack>
  )
}

/**
 * A form whose caller sets every status by hand from a group outside it, so the form re-renders
 * many times after one submit without focus moving. `onSubmit` only sets `"sending"`.
 */
function StatusDemo() {
  const status = useSignal<EnhancedFormStatus>("idle")
  return (
    <Stack gap="md" class="max-w-md" data-e2e="status-form">
      <RadioGroup
        legend="Status the caller passes"
        name="guide-status-form-status"
        value={status.value}
        onChange={(value) => status.value = value as EnhancedFormStatus}
        options={(["idle", "sending", "done", "failed"] as const).map((value) => ({
          value,
          label: value,
        }))}
      />
      <EnhancedForm
        action={FORM_DEMO_ACTION}
        status={status.value}
        onSubmit={() => void (status.value = "sending")}
        sending={<p class="text-sm text-muted">Saving…</p>}
        done={<p class="text-sm text-muted">Saved.</p>}
        failed={<p class="text-sm text-danger">Not saved.</p>}
      >
        <Cluster>
          <Button type="submit">Submit</Button>
        </Cluster>
      </EnhancedForm>
    </Stack>
  )
}

/** What the focus demo's address field says is wrong, or `null` when it takes the address. */
function addressError(email: string): string | null {
  if (!email.trim()) return "Enter your address."
  if (!email.includes("@")) return "That address has no @ in it."
  return null
}

/**
 * `useFocusOnError` and `useFocusOnChange` on a two-step form. A refused address puts its error
 * under the field and focus on the field; an accepted one moves the flow to its second step, whose
 * line takes focus. "Start over" goes back to the first step, the value the demo mounted with, and
 * focus stays on the button. The last line's `data-settled` is written from an effect declared
 * after both hooks, so once it reads the state, the hooks have done all they do for that state. It
 * is an attribute, not text, so the served document and the hydrated card read the same.
 */
function FocusDemo() {
  const email = useSignal("")
  const error = useSignal<string | null>(null)
  const submits = useSignal(0)
  const step = useSignal<"ask" | "sent">("ask")
  const field = useFocusOnError(error.value)
  const line = useFocusOnChange<HTMLParagraphElement>(step.value)
  const state = `step ${step.value} · submits ${submits.value}`
  const [settled, setSettled] = useState("")
  useEffect(() => setSettled(state), [state])

  return (
    <Stack gap="md" class="max-w-md" data-e2e="focus-demo">
      <p ref={line} tabIndex={-1} class="text-sm" data-e2e="focus-demo-line">
        {step.value === "ask"
          ? "Step 1 of 2: where should the link go?"
          : `Step 2 of 2: a link is on its way to ${email.value}.`}
      </p>
      {step.value === "ask" && (
        <EnhancedForm
          action={FORM_DEMO_ACTION}
          status="idle"
          labels={silentLabels}
          onSubmit={() => {
            submits.value++
            error.value = addressError(email.value)
            if (!error.value) step.value = "sent"
          }}
        >
          <Stack gap="md">
            <Field id="guide-focus-demo-email" label="Email" error={error.value}>
              <Input
                ref={field}
                name="email"
                value={email.value}
                onInput={(event) => email.value = event.currentTarget.value}
                data-e2e="focus-demo-email"
              />
            </Field>
            <Cluster>
              <Button type="submit" data-e2e="focus-demo-submit">Send the link</Button>
            </Cluster>
          </Stack>
        </EnhancedForm>
      )}
      <Cluster justify="between">
        <p class="text-xs text-muted" data-e2e="focus-demo-settled" data-settled={settled}>
          {state}
        </p>
        <StartOver
          e2e="focus-demo-start-over"
          onPress={() => {
            email.value = ""
            error.value = null
            submits.value = 0
            step.value = "ask"
          }}
        />
      </Cluster>
    </Stack>
  )
}

/**
 * One required control of each kind `EnhancedForm` words its own message for: a field, a checkbox,
 * a radio group and a `<select>`, plus a `TagInput`, which sets its own message and keeps it. The
 * count only moves once every control holds a value.
 */
function RequiredDemo() {
  const plan = useSignal<string | null>(null)
  const size = useSignal("")
  const tags = useSignal<string[]>([])
  const submits = useSignal(0)
  return (
    <Stack gap="md" class="max-w-md" data-e2e="required-enhanced-form">
      <EnhancedForm action={FORM_DEMO_ACTION} onSubmit={() => void submits.value++}>
        <Stack gap="md">
          <Field id="guide-required-enhanced-email" label="Email" required>
            <Input type="email" name="email" required />
          </Field>
          <Field id="guide-required-enhanced-plan" labelFor={false} required>
            <RadioGroup
              legend="Plan"
              name="plan"
              value={plan.value}
              onChange={(value) => plan.value = value}
              options={[
                { value: "free", label: "Free" },
                { value: "team", label: "Team" },
              ]}
            />
          </Field>
          <Field id="guide-required-enhanced-size" label="Team size" required>
            <Select
              name="size"
              required
              placeholder="Pick one"
              value={size.value}
              onChange={(event) => size.value = event.currentTarget.value}
              options={[{ value: "small", label: "1–10" }, { value: "large", label: "11 or more" }]}
            />
          </Field>
          <Field id="guide-required-enhanced-tags" label="Tags" required>
            <TagInput value={tags.value} onChange={(next) => tags.value = next} />
          </Field>
          <Checkbox name="terms" required data-e2e="required-enhanced-terms">
            I accept the terms
          </Checkbox>
          <Cluster>
            <Button type="submit">Create account</Button>
          </Cluster>
        </Stack>
      </EnhancedForm>
      <Count e2e="required-enhanced-submits">submits: {submits.value}</Count>
    </Stack>
  )
}

/** Two submit buttons: `onSubmit` receives the pressed one's `name` and `value`, as a post does. */
function SubmitterDemo() {
  const intent = useSignal("nothing yet")
  return (
    <Stack gap="md" class="max-w-md" data-e2e="submitter-form">
      <EnhancedForm
        action={FORM_DEMO_ACTION}
        onSubmit={(data) => void (intent.value = String(data.get("intent")))}
      >
        <Stack gap="md">
          <Field id="guide-submitter-title" label="Title">
            <Input name="title" />
          </Field>
          <Cluster>
            <Button type="submit" name="intent" value="draft" variant="outline">Save draft</Button>
            <Button type="submit" name="intent" value="publish">Publish</Button>
          </Cluster>
        </Stack>
      </EnhancedForm>
      <Count e2e="submitter-form-last">last: {intent.value}</Count>
    </Stack>
  )
}

/**
 * The card: the raw building block first, then the two forms an app most often builds from it — a
 * sign-up form, shipped as `SubscribeForm`, and a contact form written here from `Field`, `Input`
 * and `Button`.
 */
function EnhancedFormCard() {
  return (
    <Stack gap="xl">
      <EnhancedFormDemo />
      <Stack gap="md">
        <DemoNote>
          With status passed in, the caller drives the form, and empty labels make it say nothing.
        </DemoNote>
        <ControlledDemo />
      </Stack>
      <Stack gap="md">
        <DemoNote>
          A failed slot replaces the fields and clears them, so keep their values in your own state
          and set the status prop back to idle to retry. This submit always fails; "Try again"
          brings the note back.
        </DemoNote>
        <RetryDemo />
      </Stack>
      <Stack gap="md">
        <DemoNote>
          Pick a status to see what the form shows in each; the caller owns the status.
        </DemoNote>
        <StatusDemo />
      </Stack>
      <Stack gap="md">
        <DemoNote>
          Focus on error and on a step change: a refused address puts focus on the field, an
          accepted one on the next step's line.
        </DemoNote>
        <FocusDemo />
      </Stack>
      <Stack gap="md">
        <DemoNote>
          Submit with fields left empty: each says what it needs in the app's language, not the
          browser's.
        </DemoNote>
        <RequiredDemo />
      </Stack>
      <Stack gap="md">
        <DemoNote>
          Two submit buttons: the data holds the one pressed, also when Enter in a field presses the
          first.
        </DemoNote>
        <SubmitterDemo />
      </Stack>
      <Grid minColumnWidth="md" gap="xl">
        <Stack gap="md">
          <DemoNote>SubscribeForm, the sign-up form built on EnhancedForm.</DemoNote>
          <SignUpDemo />
        </Stack>
        <Stack gap="md">
          <DemoNote>A contact form an app builds from Field, Input and Button.</DemoNote>
          <ContactDemo />
        </Stack>
      </Grid>
    </Stack>
  )
}

/** Every state a server can render, in the order the switch offers them. */
const SUBSCRIBE_STATES: readonly SubscribeStatus[] = [
  "idle",
  "sending",
  "sent",
  "invalid",
  "failed",
  "already",
]

/** The address a server echoes back in each previewed state. */
function previewEmail(state: SubscribeStatus): string | undefined {
  if (state === "idle") return undefined
  return state === "invalid" ? "ana@example" : "ana@example.com"
}

/** The demo server's own message for a refused address, rendered back and resolved alike. */
const SUBSCRIBE_SERVER_ERROR = "Check the part after the @: it needs a dot, as in example.com."

/** The field message a server renders back with each previewed state: only `invalid` has one. */
function previewError(state: SubscribeStatus): string | undefined {
  return state === "invalid" ? SUBSCRIBE_SERVER_ERROR : undefined
}

/**
 * The demo's subscribe call: an address with no dot after the `@` is refused with the server's
 * message, `throw@…` throws before any promise exists, `fail@…` rejects, `already@…` is already
 * subscribed, and anything else is sent after a moment, long enough for a second click to land
 * while sending.
 */
function demoSubscribe(data: FormData): Promise<SubscribeResult> {
  const email = String(data.get("email") ?? "")
  if (email.startsWith("throw@")) throw new SimulatedFailure("The demo threw on purpose.")
  return delay(400).then((): SubscribeResult => {
    if (email.startsWith("fail@")) throw new SimulatedFailure("The demo failed on purpose.")
    if (!email.split("@")[1]?.includes(".")) {
      return { status: "invalid", error: SUBSCRIBE_SERVER_ERROR }
    }
    return { status: email.startsWith("already@") ? "already" : "sent" }
  })
}

/**
 * Both layouts of `SubscribeForm`, and a switch that renders them in each state a server can
 * answer with. Switching remounts both forms, as a new page would.
 */
function SubscribeFormDemo() {
  const state = useSignal<SubscribeStatus>("idle")
  const subscribes = useSignal(0)
  useQuietSimulatedFailures()
  const onSubmit = (data: FormData) => {
    subscribes.value++
    return demoSubscribe(data)
  }

  return (
    <Stack gap="xl" data-e2e="subscribe-form">
      <Stack gap="sm">
        <RadioChips
          legend="State the server rendered"
          name="guide-subscribe-state"
          options={SUBSCRIBE_STATES.map((value) => ({
            value,
            label: value[0].toUpperCase() + value.slice(1),
          }))}
          value={state.value}
          onChange={(value) => state.value = value as SubscribeStatus}
        />
        <DemoNote>
          Or submit: an address with no dot after the @ is refused with the server's message,
          fail@example.com fails, throw@example.com throws and already@example.com is already
          subscribed.
        </DemoNote>
      </Stack>
      <Stack gap="xl">
        {(["inline", "stacked"] as const).map((layout) => (
          <Stack gap="sm" key={layout} data-e2e={`subscribe-${layout}`}>
            <DemoNote>
              {layout === "inline"
                ? "Inline, the default"
                : "Stacked: the button keeps the height of any form's button; only the inline row stretches it to the field"}
            </DemoNote>
            <SubscribeForm
              key={state.value}
              id={`guide-subscribe-${layout}`}
              action={FORM_DEMO_ACTION}
              layout={layout}
              status={state.value}
              email={previewEmail(state.value)}
              error={previewError(state.value)}
              privacyHref="https://example.com/privacy"
              onSubmit={onSubmit}
            />
          </Stack>
        ))}
      </Stack>
      <Count e2e="subscribe-form-subscribes">subscribes: {subscribes.value}</Count>
    </Stack>
  )
}

/** Cloudflare's public test site key: the check always passes, and the widget is visible. */
const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA"

/** Global callback name demonstrated by the server-rendered Turnstile field. */
const TURNSTILE_FIELD_CALLBACK = "guideTurnstileFieldCallback"

/**
 * Two widgets, light and dark, with no site key until the visitor asks for one: the guide page
 * makes no request to Cloudflare on load, so its own checks never depend on a third party. The
 * browser spec stubs Cloudflare's script after pressing the button.
 */
function TurnstileDemo() {
  const siteKey = useSignal("")
  const resets = useSignal(0)
  const tokens = useSignal<Record<string, boolean>>({})
  const refused = useSignal(false)
  const spanish = useSignal(false)
  const fieldKey = useSignal("")
  const fieldToken = useSignal(false)
  useEffect(() => {
    Reflect.set(globalThis, TURNSTILE_FIELD_CALLBACK, (token: string) => {
      fieldToken.value = token.length > 0
    })
    return () => {
      Reflect.deleteProperty(globalThis, TURNSTILE_FIELD_CALLBACK)
    }
  }, [])
  return (
    <Stack gap="md" class="max-w-md" data-e2e="turnstile-demo">
      <DemoNote>
        Without a site key it renders nothing and loads nothing. The button gives both widgets
        Cloudflare's test key, which always passes. The light widget can show a server refusal, and
        a new language draws both again.
      </DemoNote>
      <Cluster>
        <Button
          variant="secondary"
          disabled={siteKey.value !== ""}
          onClick={() => siteKey.value = TURNSTILE_TEST_SITE_KEY}
          data-e2e="turnstile-load"
        >
          Use the test key
        </Button>
        <Button variant="secondary" onClick={() => resets.value++} data-e2e="turnstile-reset">
          Reset
        </Button>
        <Button
          variant="secondary"
          aria-pressed={refused.value}
          onClick={() => refused.value = !refused.value}
          data-e2e="turnstile-refuse"
        >
          Show a server refusal
        </Button>
        <Button
          variant="secondary"
          aria-pressed={spanish.value}
          onClick={() => spanish.value = !spanish.value}
          data-e2e="turnstile-spanish"
        >
          Draw in Spanish
        </Button>
      </Cluster>
      {(["light", "dark"] as const).map((theme) => (
        <Stack gap="sm" key={theme} data-e2e={`turnstile-${theme}`}>
          <Turnstile
            siteKey={siteKey.value}
            theme={theme}
            language={spanish.value ? "es" : "auto"}
            error={refused.value && theme === "light"
              ? "The server refused the bot check. Wait for a new check to finish."
              : undefined}
            action="guide-demo"
            resetKey={resets.value}
            onToken={(token) =>
              tokens.value = { ...tokens.value, [theme]: token !== null }}
          />
          <Count e2e={`turnstile-token-${theme}`}>
            {theme} token: {tokens.value[theme] ? "received" : "none"}
          </Count>
        </Stack>
      ))}
      <DemoNote>
        The server-rendered field loads Cloudflare's own script tag. With the script blocked, its
        box stays empty and, after 5 seconds, shows the load error.
      </DemoNote>
      <Button
        variant="secondary"
        disabled={fieldKey.value !== ""}
        onClick={() => fieldKey.value = TURNSTILE_TEST_SITE_KEY}
        data-e2e="turnstile-field-load"
      >
        Draw the server-rendered field
      </Button>
      <div data-e2e="turnstile-field">
        {turnstileField(fieldKey.value, { callback: TURNSTILE_FIELD_CALLBACK })}
      </div>
      <Count e2e="turnstile-field-token">
        field token: {fieldToken.value ? "received" : "none"}
      </Count>
    </Stack>
  )
}

const turnstileCard = {
  summary:
    "Cloudflare's bot check for a public form that mails a typed address: the widget puts a token in the form, and the server verifies it before sending.",
  props: [
    {
      name: "siteKey",
      type: "string",
      description: "The site key. Missing or empty renders nothing and loads no script.",
    },
    {
      name: "onToken",
      type: "(token: string | null) => void",
      description:
        "Gets the token on success, and `null` on expiry, error, reset or a failed load. `turnstileField` takes `callback`, the name of a global function Cloudflare calls with the token (`data-callback`).",
    },
    {
      name: "resetKey",
      type: "unknown",
      description: "A new value resets the widget, as after a submit the server refused.",
    },
    {
      name: "theme / language",
      type: `"auto" | "light" | "dark" / string`,
      default: `"auto" / "auto"`,
      description: "The widget's palette and language; `auto` follows the visitor.",
    },
    {
      name: "action",
      type: "string",
      description:
        "The form's name, which siteverify returns, so the server can refuse a token solved on another form.",
    },
    {
      name: "error",
      type: "string",
      description:
        "The page's message on the widget's problem line, such as the server's refusal. Wins over the widget's own.",
    },
    {
      name: "label / loadError",
      type: "string",
      description:
        "The group's accessible name, and the alert shown when the script does not load. `turnstileField` takes both too: its `loadError` shows over the empty box after 5 seconds.",
    },
    {
      name: "failedMessage / expiredMessage",
      type: "string",
      description:
        "The problem line after Cloudflare reports an error, or after an expired token is not renewed within 3 seconds. A new token or a reset empties it.",
    },
    { name: "class", type: "string", description: "Classes on the group." },
  ],
  snippet: `<Turnstile
  siteKey={env.TURNSTILE_SITE_KEY}
  action="subscribe"
  theme={theme}
  resetKey={attempt}
  error={serverRefusal}
  onToken={(token) => turnstileToken.value = token}
/>

// A server-rendered page: one per page. The message shows if the script is blocked.
{turnstileField(siteKey, {
  action: "subscribe",
  callback: "onTurnstileToken",
  label: t("Turnstile.label"),
  loadError: t("Turnstile.loadError"),
})}`,
  wide: false,
  render: () => <TurnstileDemo />,
} satisfies DemoFragment[string]

export const enhancedFormDemos = {
  SubscribeForm: {
    summary:
      "An email sign-up for a public page: one field and a Subscribe button that post without a script, and show the result in place once one runs.",
    wide: true,
    props: [
      { name: "id", type: "string", description: "The email input's id." },
      { name: "action", type: "string", description: "Where the form posts without a script." },
      {
        name: "onSubmit",
        type: "(data: FormData) => Promise<SubscribeResult>",
        description:
          "Subscribes once the script runs. A rejection or a throw shows `failed`; a filled honeypot shows `sent` without calling it.",
      },
      {
        name: "status",
        type: `"idle" | "sending" | "sent" | "invalid" | "failed" | "already"`,
        default: `"idle"`,
        description:
          "The result the server rendered after a post. Answer `already` only to a person who proved they own the address, else `sent`.",
      },
      {
        name: "email / error",
        type: "string",
        description:
          "The address the server echoes back, and its field message for `invalid`. Never put the address in a URL.",
      },
      {
        name: "layout",
        type: `"inline" | "stacked"`,
        default: `"inline"`,
        description: "`inline` puts the field and the button on one row from `sm`.",
      },
      {
        name: "privacyHref / consent",
        type: "string / ComponentChildren",
        description: "Adds the privacy link to the consent line, or replaces the whole line.",
      },
      {
        name: "labels",
        type: "Partial<SubscribeFormLabels>",
        description:
          "Every word. The sent and already messages are functions of the address; the catalogs translate them in every language.",
      },
    ],
    snippet: `<SubscribeForm
  id="newsletter-email"
  action="/subscribe"
  status={result?.status}
  email={result?.email}
  error={result?.error}
  privacyHref="/privacy"
  onSubmit={(data) => api.subscribe(data)}
/>`,
    render: () => <SubscribeFormDemo />,
  },
  EnhancedForm: {
    summary:
      "A form that posts like a plain HTML form before its script loads, and afterwards sends through `onSubmit` and stays on the page.",
    wide: true,
    props: [
      {
        name: "action",
        type: "string",
        description: "Where the form posts while no script runs.",
      },
      {
        name: "onSubmit",
        type: "(data: FormData) => Promise<void> | void",
        description:
          "Sends the form once the script runs. A rejection shows `failed`. Back keeps the result or reopens an interrupted draft. If the sending message still had focus, it returns to the submit button so Enter retries.",
      },
      {
        name: "done / failed / sending",
        type: "ComponentChildren",
        description:
          "What shows in each state. `done` and `failed` replace the fields and unmount them; `sending` hides them, so without `failed` a failure brings back what was typed. With `failed`, drive `status` and keep the values in your own state to offer a retry.",
      },
      {
        name: "status",
        type: `"idle" | "sending" | "done" | "failed"`,
        description:
          "Hands the submit cycle to the caller: the form renders from it, and refuses a submit while it reads `sending`.",
      },
      {
        name: "labels",
        type: "{ sending?, done?, failed?, requiredField?, requiredCheckbox?, requiredChoice? }",
        description:
          'What the form announces, and what an empty required field, checkbox or choice says; `""` for a status says nothing, for a required key keeps the browser\'s message.',
      },
      {
        name: "class",
        type: "string",
        description:
          "Utilities merged into the form's own `space-y-4`: `space-y-6` replaces it. The " +
          "failure text carries `enhanced-form-error`, a hook for styling it.",
      },
      {
        name: "method",
        type: `"get" | "post"`,
        default: `"post"`,
        description: "The plain form's method.",
      },
    ],
    snippet: `<EnhancedForm
  action="/api/subscribe"
  onSubmit={async (data) => api.subscribe(data.get("email"))}
  done={<p>Thanks.</p>}
>
  <Stack gap="md">
    <Field id="email" label="Email">
      <Input type="email" name="email" required />
    </Field>
    <Cluster>
      <Button type="submit">Subscribe</Button>
    </Cluster>
  </Stack>
</EnhancedForm>`,
    render: () => <EnhancedFormCard />,
  },
  Turnstile: turnstileCard,
} satisfies DemoFragment
