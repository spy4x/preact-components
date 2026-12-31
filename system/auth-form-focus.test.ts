import { expect } from "@std/expect"
import { authFormFocus, type FocusState } from "./auth-form-focus.ts"
import type { AuthStep } from "./auth-form.tsx"

const credentials = { step: "credentials", busy: false } as const
const code = { step: "one-time-code", busy: false } as const
const waiting = { ...credentials, busy: true }
const form = { active: "body", body: "body", submit: "submit", field: null }
const error = { ...credentials, problem: true }

/** Run consecutive effects with distinct stand-ins for the actual focus targets. */
function sequence() {
  let previous: FocusState | null = null
  return (
    next: { step: AuthStep; busy: boolean; problem?: boolean },
    elements:
      | { active: string | null; submit: string | null; body: string; field: string | null }
      | null = form,
  ) => {
    const result = authFormFocus(previous, {
      ...next,
      problem: next.problem ?? false,
      login: "login",
      code: "code",
      message: "message",
    }, () => elements)
    previous = result.state
    return result.target
  }
}

Deno.test("credentials mount leaves focus alone", () => {
  expect(sequence()(credentials)).toBeNull()
})

Deno.test("code mount focuses code", () => {
  expect(sequence()(code)).toBe("code")
})

Deno.test("changing steps focuses the first field in either direction", () => {
  const focus = sequence()
  focus(credentials)
  expect(focus(code)).toBe("code")
  expect(focus(credentials)).toBe("login")
})

Deno.test("an unchanged step leaves focus alone even when an error arrives", () => {
  const focus = sequence()
  focus(credentials)
  expect(focus(error)).toBeNull()
})

Deno.test("starting and staying busy leave focus alone", () => {
  const focus = sequence()
  focus(credentials)
  expect(focus(waiting)).toBeNull()
  expect(focus({ ...waiting, problem: true })).toBeNull()
})

Deno.test("a same-step error moves focus from submit to the named field when busy ends", () => {
  const focus = sequence()
  focus(waiting)
  expect(focus(error, { ...form, active: "submit", field: "password" })).toBe("password")
})

Deno.test("a same-step error without a field moves focus from submit to the message", () => {
  const focus = sequence()
  focus(waiting)
  expect(focus(error, { ...form, active: "submit" })).toBe("message")
})

Deno.test("a field error wins over a simultaneous step change when focus is lost", () => {
  const focus = sequence()
  focus({ ...code, busy: true })
  expect(focus(error, { ...form, active: null, field: "password" })).toBe("password")
})

Deno.test("an absent error field sends focus from submit to the message on a step change", () => {
  const focus = sequence()
  focus(waiting)
  expect(focus({ ...code, problem: true }, { ...form, active: "submit" })).toBe("message")
})

Deno.test("a step change without an error beats submit and leaves no late hand-off", () => {
  const focus = sequence()
  focus(waiting)
  expect(focus(code)).toBe("code")
  expect(focus({ ...code, problem: true })).toBeNull()
})

Deno.test("returning to submit allows one late error to take focus from the body", () => {
  const focus = sequence()
  focus(waiting)
  expect(focus(credentials)).toBe("submit")
  expect(focus(error)).toBe("message")
  expect(focus(error, { ...form, field: "login" })).toBeNull()
})

Deno.test("keeping focus on submit allows one late error to focus the named field", () => {
  const focus = sequence()
  const submitted = { ...form, active: "submit" }
  const invalid = { ...submitted, field: "login" }
  focus(waiting)
  expect(focus(credentials, submitted)).toBe("submit")
  expect(focus(error, invalid)).toBe("login")
  expect(focus(error, invalid)).toBeNull()
})

Deno.test("a missing submit leaves no late hand-off", () => {
  const focus = sequence()
  focus(waiting)
  expect(focus(credentials, { ...form, submit: null })).toBeNull()
  expect(focus(error)).toBeNull()
})

Deno.test("an intervening busy start consumes the pending hand-off without an error", () => {
  const focus = sequence()
  focus(waiting)
  focus(credentials)
  expect(focus(waiting)).toBeNull()
  expect(focus({ ...waiting, problem: true })).toBeNull()
})

for (
  const [name, elements] of [
    ["outside focus", { ...form, active: "other" }],
    ["a missing form", null],
  ] as const
) {
  Deno.test(`${name} allows only a step change to move focus`, () => {
    const focus = sequence()
    focus(waiting)
    expect(focus(error, elements)).toBeNull()
    focus(waiting)
    expect(focus({ ...code, problem: true }, elements)).toBe("code")
  })
}

Deno.test("credentials mount with an existing error leaves focus alone", () => {
  expect(sequence()(error)).toBeNull()
})

Deno.test("a late error leaves focus on another control", () => {
  const focus = sequence()
  focus(waiting)
  expect(focus(credentials)).toBe("submit")
  expect(focus(error, { ...form, active: "other" })).toBeNull()
})

Deno.test("a late error wins over a simultaneous step change when focus is lost", () => {
  const focus = sequence()
  focus(waiting)
  expect(focus(credentials)).toBe("submit")
  expect(focus({ ...code, problem: true }, { ...form, active: null })).toBe("message")
})
