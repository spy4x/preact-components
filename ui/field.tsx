import { join } from "@spy4x/preact-cn/join"
import {
  cloneElement,
  type ComponentChild,
  type ComponentChildren,
  isValidElement,
  type JSX,
  type VNode,
} from "preact"
import { FieldError } from "./field-error.tsx"
import { fieldHintClass, FieldLabelTarget } from "./field-internals.ts"

/**
 * The DOM attributes of one {@link Field}, handed to the control.
 *
 * `id` goes on the control and on nothing else; the label's `for` and the `aria-describedby` of the
 * error and the hint point back at it. Feeding these straight to a control is what keeps the wiring
 * correct: `ui`'s own primitives forward `id` and `aria-describedby` through `...rest`.
 *
 * The key is spelled `"aria-describedby"`, with the hyphen, on purpose: it is an HTML attribute name,
 * not a camelCase property, so neither Preact nor a control can silently drop it. Read it with a
 * bracket lookup in the function-child form.
 *
 * Deliberately only these two keys: the element-child form clones this object onto a real DOM node,
 * so anything else here would be rendered as a stray attribute. The message ids, which are for
 * `aria-labelledby` or a link to the message, arrive separately in {@link FieldWiring}.
 */
export interface FieldControlWiring {
  /** The control's `id`. */
  id: string
  /** Ready-made `aria-describedby`, or `undefined` when there is nothing to describe. */
  "aria-describedby"?: string
}

/**
 * The full {@link Field} wiring: the control's attributes plus the ids of the messages.
 *
 * A function child receives this, so it can wire a control that cannot be cloned — or point something
 * *else* at the error paragraph, which is what `crud`'s field rows do when an issue links to the row
 * that collides with the value.
 */
export interface FieldWiring extends FieldControlWiring {
  /** `id` of the error paragraph, when `error` has content. */
  errorId?: string
  /** `id` of the hint paragraph, when `hint` is set. */
  hintId?: string
  /** `id` of the character count, while {@link FieldProps.count} shows it. */
  countId?: string
}

/**
 * The character count of a {@link Field} whose text has a limit: "1,850 / 2,000" at the hint row's
 * inline end, shown only near the limit so a short text stays quiet.
 */
export interface FieldCount {
  /** How many characters the text holds now. */
  value: number
  /** The most it may hold. A whole number above 0. */
  max: number
  /** The count shows once `value` reaches this. Default: 90 % of `max`, rounded down. A NaN or
   * negative value counts as 0. */
  from?: number
  /** The count's words. Default: `"1,850 / 2,000"`, with English digit grouping. */
  text?: (value: number, max: number) => string
}

const englishNumber = new Intl.NumberFormat("en")

/** The English words of {@link FieldCount} when the caller passes no `text`. */
const fieldCountText = (value: number, max: number): string =>
  `${englishNumber.format(value)} / ${englishNumber.format(max)}`

/**
 * The control of one {@link Field}: exactly one element, or a function that returns one.
 *
 * Deliberately narrower than `ComponentChildren`. `Field` clones the child to put the wiring on it, so
 * it needs a single vnode to clone: an array or a text child has no element to receive an `id`, and
 * `cloneElement` would answer with `<undefined id="…">` in the markup instead of an error. Narrowing
 * the type is what makes that a compile error at the call site rather than a silent DOM element, and
 * {@link Field} throws for the same case at runtime because a plain-JS caller never sees the type.
 */
export type FieldChild = VNode | ((wiring: FieldWiring) => VNode)

/**
 * What {@link Field}'s own label points at through `for`.
 *
 * The name is only the prop's; the spelling of the DOM attribute is `for`, and the two are the same
 * thing seen from either end.
 */
export type FieldLabelFor = boolean | string

export interface FieldProps {
  /**
   * `id` of the control. Required, and **not generated**: the id is the one piece of a field a
   * caller must be able to see, because it is what a test or a SSR snapshot asserts on. Generate it
   * with `useId()` when there is no natural id.
   */
  id: string
  /** Visible label text. Rendered above the control, or below it when `suffix` is set. */
  label?: ComponentChildren
  /** The one control of this field, or a function receiving the {@link FieldWiring}. */
  children: FieldChild
  /** Put the label *below* the control instead of above it. */
  suffix?: boolean
  /** Message to show under the control. Empty, `null` or `undefined` renders nothing and wires nothing. */
  error?: string | null
  /**
   * Helper text under the control. An empty string, `null`, `true` or `false` renders nothing and
   * wires nothing, so `hint={condition && "text"}` is safe.
   */
  hint?: ComponentChildren
  /**
   * A character count for a text with a limit, at the inline end of the hint row. It shows once
   * `value` reaches `from`, turns danger at `max`, and is tied to the control with
   * `aria-describedby`, so a screen reader hears it on focus rather than on every key. The control
   * still enforces the limit itself, with `maxLength`.
   */
  count?: FieldCount
  /**
   * Hands `required` to the control and draws a `*` after the label; the `*` is hidden from a
   * screen reader, which hears "required" from the control. The control is what enforces it: see
   * "Required" on {@link Field} for which controls do. A control that is `required` by its own prop
   * gets the `*` too, without this. A function child sets `required` on its control itself.
   */
  required?: boolean
  /** Renders the label dimmed. The `disabled` attribute itself belongs on the control. */
  disabled?: boolean
  /**
   * `for` target of the label above. `true` (the default) points it at `id`, the control itself.
   *
   * Pass `false` when the control supplies its own labelling — a {@link Checkbox} and every
   * {@link Radio} render a `<label>` that wraps their `<input>`, and a `RadioGroup` is a
   * `<fieldset>` named by its `<legend>`. Neither a `<label>` nor a `<fieldset>` is a **labelable
   * element**, so `for` cannot resolve against one: pointing it at them yields a dead reference,
   * names the control twice, and leaves `Field` with two labels competing for one control.
   *
   * Pass a string only to aim the label at some *other* element that is labelable — the inner
   * `<input>` of a wrapper, say. `Field` never guesses: the decision is the caller's, and inferred
   * from markup it would be fragile.
   */
  labelFor?: FieldLabelFor
  /** Extra utilities on the wrapper, typically the grid span of the row. */
  class?: string
}

/**
 * Form field row: the label, the control, and its error and hint messages, with the id, `for` and
 * `aria-describedby` wiring every consumer hand-rolls.
 *
 * The layout is the one `theme/preset.css` styles the controls for: `.pc-label` above, the control in
 * a `mt-2` block, then the error and the hint. `suffix` flips the first two, which is the "label
 * under the input" pattern of the source guide.
 *
 * The error line is a polite live region on the page from the first render, empty while there is
 * no error, so a screen reader announces an error when it arrives; a region added together with
 * its text is commonly not announced.
 *
 * A single child element is cloned with the {@link FieldWiring} applied, so the short form works for
 * any control that forwards its props:
 *
 * ```tsx
 * <Field id={id} label="Email" error={error} required>
 *   <Input id={id} value={email} onInput={(event) => email = event.currentTarget.value} />
 * </Field>
 * ```
 *
 * A function child is handed the same wiring explicitly — use it when the control cannot be reached
 * by cloning, for example when it is a component of another package that swallows unknown props:
 *
 * ```tsx
 * <Field id={id} label="Email">
 *   {(wiring) => (
 *     <SomeControl id={wiring.id} aria-describedby={wiring["aria-describedby"]} />
 *   )}
 * </Field>
 * ```
 *
 * A function child returns one element too, so it is `VNode`-typed. To read a prop off it — the
 * caller's own `aria-describedby`, say — destructure it before returning:
 *
 * ```tsx
 * {(wiring) => {
 *   const child = <SomeControl class="mt-2" />
 *   const other = child.props["aria-describedby"]
 *   return <SomeControl id={wiring.id} aria-describedby={other} />
 * }}
 * ```
 *
 * A function child **bypasses** the `aria-invalid` marking on an error: `wireElement` is what adds
 * it, and a function child is handed the wiring instead of being cloned, so the caller sets
 * `aria-invalid` on the control itself when it wants it. The wiring carries `id`,
 * `aria-describedby`, `errorId` and `hintId` — deliberately not `aria-invalid`, which is a control
 * state rather than an id to reference.
 *
 * Precedence, both forms: the caller's own `aria-describedby` is **kept alongside** the messages
 * `Field` adds, never replaced by them. `<Field id="a" error="E"><input aria-describedby="own" /></Field>`
 * renders `aria-describedby="own a-error"`, because dropping a description the caller asked for would
 * silently unhook a control that has extra context `Field` knows nothing about. A caller who needs to
 * *replace* it says so through the function child, which receives the wiring instead of a merge.
 *
 * One `id` appears once in the output: on the control. The label's `for` and the `aria-describedby`
 * of the messages reference it. Duplicate `for` attributes in a consumer were the bug that put this
 * component on the roadmap, so the wiring is asserted in `field.test.tsx`, not assumed.
 *
 * The label's `for` is emitted only against something that can carry it. A `for` resolves against
 * **labelable elements** — `button`, `input` of a type other than `hidden`, `meter`, `output`,
 * `progress`, `select`, `textarea` — and nothing else: a `<fieldset>` is not labelable, and neither
 * is a `<label>`. So a control that labels itself, or that names a group of controls, is passed with
 * `labelFor={false}`:
 *
 * ```tsx
 * <Field id={id} label="Notification method" labelFor={false}>
 *   <RadioGroup legend="Notification method" name={name} options={options} id={id} />
 * </Field>
 * ```
 *
 * The `id` prop is still required and still lands on the control, so `aria-describedby` keeps
 * working; only the label's `for` goes away, because the group's `<legend>` (or the `Checkbox`'s own
 * wrapping `<label>`) is what names it. Without `labelFor={false}` the label emits
 * `for="notification-method"` pointing at a `<fieldset>`, which is a dead reference, and on a
 * `Checkbox` it is a second label for the same `<input>`.
 *
 * An `error` also marks the control `aria-invalid`, which is the only place a screen reader learns a
 * value was rejected — `aria-describedby` announces the message but not the invalid state. That
 * marking is `wireElement`'s, so it applies to the element-child form only: a function child is
 * handed the wiring and sets `aria-invalid` itself. Without an `error` the control's own
 * `aria-invalid` is left as the caller wrote it, so a control that validates itself stays marked.
 *
 * **Required.** `required` is handed to the element child as a prop, and the control decides what
 * it means, because "empty" differs per control:
 *
 * - `Input`, `Textarea`, `Select`, `InputButton`, `Checkbox`, `FileInput`, `MoneyInput` and a plain
 *   `<input>` carry the native `required` attribute, and the browser refuses the submit.
 * - `RadioGroup` puts the native attribute on its radios: one of them must be picked.
 * - `TagInput` (at least one tag) and `Combobox` (an item chosen) refuse the submit through the
 *   browser's own validation with a message of their own, because their text field is empty while
 *   they hold a value, and say `aria-required` to a screen reader. That message is set once the
 *   page's script runs: a server-rendered form posted before then is not refused by these two.
 * - `ToggleSwitch` has no empty state: it is on or off. `required` does nothing on it, so do not
 *   mark such a field required.
 * - A control of your own that ignores a `required` prop is not enforced: the `*` would promise
 *   something nothing checks.
 *
 * The `*` shows when either side says so: `Field`'s own `required`, or a truthy `required` prop on
 * the control (the element child, or the element a function child returns). A function child sets
 * `required` on its control itself. A control that is already `required` stays so whatever the
 * field says.
 */
export function Field(
  {
    id,
    label,
    children,
    suffix,
    error,
    hint,
    count,
    required,
    disabled,
    labelFor,
    class: className,
  }: FieldProps,
): JSX.Element {
  const message = typeof error === "string" && error.length > 0 ? error : undefined
  const errorId = message === undefined ? undefined : `${id}-error`
  // `true` and `false` render as nothing, the same as in any JSX child: `hint={flag && "text"}`.
  const hintId = hint === undefined || hint === null || hint === false || hint === true ||
      hint === ""
    ? undefined
    : `${id}-hint`
  const countShown = count !== undefined && count.value >= countFrom(id, count)
  const countId = countShown ? `${id}-count` : undefined
  const ariaDescribedBy = [errorId, hintId, countId].filter(Boolean).join(" ") || undefined
  const wiring: FieldWiring = {
    id,
    errorId,
    hintId,
    countId,
    "aria-describedby": ariaDescribedBy,
  }
  const control = typeof children === "function"
    ? children(wiring)
    : wireElement(children, id, ariaDescribedBy, message !== undefined, required === true)

  const labelElement = label === undefined || label === null
    ? null
    : (
      <label for={labelTarget(labelFor, id)} class={join("pc-label", disabled && "opacity-50")}>
        {required === true || asksRequired(control)
          ? (
            <span>
              {label}
              <span aria-hidden="true" class="ms-1 text-danger">*</span>
            </span>
          )
          : label}
      </label>
    )

  return (
    <div class={className}>
      {!suffix && labelElement}
      <div class="mt-2">
        <FieldLabelTarget.Provider value={labelElement ? labelTarget(labelFor, id) : undefined}>
          {control}
        </FieldLabelTarget.Provider>
      </div>
      {suffix && labelElement}
      <FieldError id={errorId} message={message} />
      {countShown
        ? (
          <div class="mt-2 flex items-start gap-2 text-sm">
            {hintId !== undefined && (
              <p id={hintId} class="min-w-0 text-muted">{hint as ComponentChild}</p>
            )}
            <p
              id={countId}
              class={join(
                "ms-auto shrink-0 tabular-nums",
                count.value >= count.max ? "text-danger" : "text-muted",
              )}
            >
              {(count.text ?? fieldCountText)(count.value, count.max)}
            </p>
          </div>
        )
        : hintId !== undefined && <p id={hintId} class={fieldHintClass}>{hint as ComponentChild}
        </p>}
    </div>
  )
}

/**
 * The value from which {@link Field} shows its {@link FieldCount}.
 *
 * @param id The field's `id`, for the error message.
 * @param count The caller's count.
 * @returns `count.from`, or 90 % of `count.max` rounded down.
 * @throws When `max` is not a whole number above 0: a count against no limit means nothing.
 */
function countFrom(id: string, count: FieldCount): number {
  if (!Number.isInteger(count.max) || count.max < 1) {
    throw new TypeError(`Field(${id}): count.max must be a whole number above 0, got ${count.max}.`)
  }
  const { from } = count
  if (from === undefined) return Math.floor(count.max * 0.9)
  // A NaN would hide the count forever, since every comparison with it is false.
  return Number.isNaN(from) || from < 0 ? 0 : from
}

/**
 * The `for` value of {@link Field}'s label, given the caller's {@link FieldProps.labelFor}.
 *
 * Resolved here, in one pure place, rather than inline in the component: what a `for` may point at
 * is the whole point of this file, and `field.test.tsx` asserts it both through the rendered markup
 * and directly.
 *
 * `undefined` means the label carries no `for` attribute at all, which is the only correct output
 * when the control or group owns its own labelling. Note that `undefined` is therefore *not* the
 * absent prop: a caller who passes nothing gets `true`'s behaviour, because `true` is the default.
 *
 * @param labelFor The caller's `labelFor`: `true` or `undefined` for the field's own control, a
 * non-empty string for another element, `false` to omit the attribute.
 * @param id The field's `id`, used when `labelFor` is `true` or absent.
 * @returns The `for` value, or `undefined` to omit the attribute.
 * @throws When `labelFor` is neither a boolean nor a non-empty string — a plain-JS caller never
 * sees the type, and `for=""` in the markup is a reference to nothing.
 */
export function labelTarget(labelFor: FieldLabelFor | undefined, id: string): string | undefined {
  if (labelFor === false) return undefined
  if (labelFor === undefined || labelFor === true) return id
  if (typeof labelFor === "string" && labelFor.length > 0) return labelFor
  throw new TypeError(
    `Field(${id}): labelFor must be true, false, undefined or a non-empty id, got ` +
      `${JSON.stringify(labelFor)}.`,
  )
}

/**
 * Clone the control with the field's wiring merged onto it.
 *
 * `Field`'s own `aria-describedby` comes last so it always survives, and the consumer's is kept in
 * front of it — see the precedence note on {@link Field}.
 *
 * @param child The single control element, validated rather than trusted.
 * @param id The control's `id`, and the label's `for`.
 * @param ariaDescribedBy The message ids to append to whatever the control already describes.
 * @param invalid Whether to mark the control `aria-invalid`. `false` leaves the control's own
 * `aria-invalid` alone: the key is added to the clone only when set, because a key that is present
 * with `undefined` would overwrite the control's value.
 * @param required Whether to mark the control `required`. `false` leaves the control's own
 * `required` alone, so it is added to the clone only when set.
 * @throws When `child` is not a single element — an array or a text child has no element to wire, and
 * cloning one would render `<undefined>` into the document instead of failing.
 */
function wireElement(
  child: FieldChild,
  id: string,
  ariaDescribedBy: string | undefined,
  invalid: boolean,
  required: boolean,
): ComponentChild {
  if (!isValidElement(child)) {
    throw new TypeError(
      `Field(${id}): children must be exactly one element, or a function returning one. ` +
        `An array or a text child has no element to receive the id and the labels.`,
    )
  }
  // `isValidElement` widens the props to `{}`; the cast is what lets the control's own
  // `aria-describedby` be read without narrowing the child type itself.
  const own = (child.props as JSX.HTMLAttributes<HTMLElement>)["aria-describedby"]
  const describedBy = [typeof own === "string" ? own : undefined, ariaDescribedBy]
    .filter(Boolean)
    .join(" ") || undefined

  return cloneElement(child, {
    id,
    "aria-describedby": describedBy,
    ...(invalid ? { "aria-invalid": true } : {}),
    ...(required ? { required: true } : {}),
  } as JSX.InputHTMLAttributes<HTMLInputElement>)
}

/**
 * Whether the control asks to be required by its own `required` prop, for the label's `*`.
 *
 * Reads the prop off the element only: a control nested deeper, inside a wrapper a function child
 * returns, is out of sight, and `Field`'s own `required` draws the `*` for it.
 *
 * @param control The wired control, as rendered.
 * @returns `true` for a truthy `required`, read through a signal when the caller passed one.
 */
function asksRequired(control: ComponentChild): boolean {
  if (!isValidElement(control)) return false
  const own = (control.props as { required?: unknown }).required
  const value = typeof own === "object" && own !== null && "value" in own ? own.value : own
  return value !== undefined && value !== null && value !== false
}
