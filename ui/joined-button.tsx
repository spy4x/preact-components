import { createButton } from "./button-base.tsx"
import { buttonClassesJoined } from "./button-classes.ts"
import type { ButtonOverloads } from "./button.tsx"

/**
 * `Button` with its classes composed by `join` instead of `cn`.
 *
 * Internal to this package: components whose callers do not pass a `class` onto the button render
 * this instead of `Button`, so islands that use them do not carry `tailwind-merge`.
 */
export const JoinedButton: ButtonOverloads = /* @__PURE__ */ createButton(buttonClassesJoined)
