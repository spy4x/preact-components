import type { AuthStep } from "./auth-form.tsx"

/** The previous effect's step, busy status and eligibility for a late error. */
export interface FocusState {
  step: AuthStep
  busy: boolean
  lateHandOff: boolean
}

/** Choose this effect's target. Only returning to submit arms the very next effect. */
export function authFormFocus<T>(
  previous: FocusState | null,
  { step, busy, problem, login, code, message }: {
    step: AuthStep
    busy: boolean
    problem: boolean
    login: T | null
    code: T | null
    message: T | null
  },
  readForm: () => { active: unknown; body: unknown; submit: T | null; field: T | null } | null,
) {
  const changed = (previous?.step ?? "credentials") !== step
  const state = { step, busy, lateHandOff: false }
  if ((previous?.busy && !busy) || (previous?.lateHandOff && problem)) {
    const form = readForm()
    if (
      form && (form.active === null || form.active === form.body || form.active === form.submit)
    ) {
      if (problem) return { target: form.field ?? message, state }
      if (!changed) {
        state.lateHandOff = form.submit !== null
        return { target: form.submit, state }
      }
    }
  }
  const first = step === "one-time-code" ? code : login
  return { target: changed ? first : null, state }
}
