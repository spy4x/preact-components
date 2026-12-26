import { cn } from "@spy4x/preact-cn"
import type { JSX } from "preact"

/** Props every {@link ToggleSwitch} takes, whichever name its value port goes by. */
interface ToggleSwitchBaseProps {
  value: boolean
  disabled?: boolean
  /** Accessible name, applied as `aria-label`. */
  ariaLabel?: string
  /**
   * Accessible name, applied as `aria-label`; `ariaLabel` wins when both are given.
   *
   * @deprecated Use `ariaLabel`. Removed in the next major.
   */
  label?: string
  /**
   * `id` of the `<button>`. The switch renders the button itself and forwards nothing, so this is
   * the only way a caller can point a label, an `aria-describedby` or a test at the control.
   */
  id?: string
  /**
   * Ids of the elements that name this switch. The button cannot take a `for`, so a visible label
   * outside it names it through this attribute instead — see {@link ToggleField}.
   */
  "aria-labelledby"?: string
  /** Ids of the elements that describe this switch, typically its error and its hint. */
  "aria-describedby"?: string
  /**
   * Marks the switch invalid; `Field` sets it while it carries an error. There is no `required`: a
   * switch is on or off, never empty, so `Field`'s `required` does nothing here.
   */
  "aria-invalid"?: boolean | string
  /**
   * Form field name. When given, a hidden input beside the button posts `name=on` while the switch
   * is on and enabled, and nothing while it is off or disabled, the way a native checkbox posts.
   * Without it nothing is posted.
   */
  name?: string
  class?: string
}

/**
 * The value port of a toggle: `onChange`, or its deprecated alias `onToggle`. One of the two, never
 * both, so a caller cannot wire two handlers by accident.
 */
export type ToggleChangeProps =
  | {
    /** Called with the flipped value; the component never mutates `value` itself. */
    onChange: (value: boolean) => void
    onToggle?: undefined
  }
  | {
    /**
     * Called with the flipped value.
     *
     * @deprecated Use `onChange`, which takes the same boolean. Removed in the next major.
     */
    onToggle: (value: boolean) => void
    onChange?: undefined
  }

/** Props of {@link ToggleSwitch}: the base props plus one value port. */
export type ToggleSwitchProps = ToggleSwitchBaseProps & ToggleChangeProps

const track =
  "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden forced-colors:forced-color-adjust-none forced-colors:focus-visible:outline-[CanvasText] disabled:cursor-not-allowed disabled:opacity-50"

/**
 * An invisible box that takes taps above and below the 24 px track: 44 px tall on a phone, 36 px
 * from `sm`. It is placed against the padding box, 20 px inside the 2 px border, so each side adds
 * 12 px (`-inset-y-3`) and 8 px (`-inset-y-2`).
 */
const hitArea = "before:absolute before:inset-x-0 before:-inset-y-3 sm:before:-inset-y-2"

const knob =
  "pointer-events-none inline-block size-5 transform rounded-full bg-surface shadow-raised ring-0 transition duration-200 ease-in-out motion-reduce:transition-none"

/**
 * The knob's dark fill. On, it takes the label colour of the selected fill: the track is a light
 * accent step there, and a near-white knob blends into it. Off, it stays near-white. A
 * theme without the selection tokens gets the accent label colour, as `text-selected-foreground`
 * does in the preset, so the knob still stands off the `bg-selected` fallback fill.
 */
const knobOnDark = "dark:bg-[var(--color-selected-foreground,var(--color-accent-foreground))]"
const knobOffDark = "dark:bg-foreground"

/**
 * Toggle switch: a controlled on/off button for one setting, with no label of its own; a labelled
 * settings row is {@link ToggleField}.
 *
 * Controlled: it renders `value` and reports the intended new value through `onChange`, which
 * is where persistence belongs.
 *
 * The drawn track is 24 px tall, but an invisible box around it takes taps over 44 px on a phone
 * and 36 px from `sm`, so the row around it does not grow. Keep stacked switches 20 px apart:
 * closer, the boxes overlap and the later switch takes the taps there, and under 10 px it takes
 * taps on the edge of the earlier switch's track.
 *
 * The wiring props above exist because the control is a `<button>`: a wrapper cannot put an `id` on
 * it by cloning, and it cannot attach a working `for`. A labelled row is
 * {@link ToggleField} — import it rather than re-deriving the association.
 *
 * **A disabled switch refuses to report.** The native `disabled` attribute stops a browser from
 * dispatching a click at all, so the guard has no effect on mouse and keyboard use — it is there for
 * every path that does not go through hit testing: a programmatic `click()`, an assistive tool that
 * synthesises an activation, or a wrapper that calls the handler it composed. Without it a disabled
 * control is a *hint* rather than a constraint, and a caller who forwarded `onChange` into a store
 * would flip it. The control owns this because it is the only thing that knows its own `disabled`.
 *
 * **A named switch posts like a checkbox.** A `<button>` posts nothing, so `name` adds a hidden
 * input beside it. That input needs no wait for hydration: before hydration a click does nothing,
 * so the server-rendered state is the one the person sees and the one that posts.
 */
export function ToggleSwitch(
  {
    value,
    onChange,
    onToggle,
    disabled,
    ariaLabel,
    label,
    id,
    "aria-labelledby": ariaLabelledBy,
    "aria-describedby": ariaDescribedBy,
    "aria-invalid": ariaInvalid,
    name,
    class: className,
  }: ToggleSwitchProps,
): JSX.Element {
  const control = (
    <button
      type="button"
      id={id}
      class={cn(
        track,
        hitArea,
        value
          ? "bg-selected forced-colors:border-[Highlight] forced-colors:bg-[Highlight]"
          : "bg-[var(--color-border-strong,oklch(0.64_0.025_264.364))] forced-colors:border-[ButtonText] forced-colors:bg-[ButtonFace]",
        className,
      )}
      role="switch"
      aria-checked={value}
      aria-label={ariaLabel ?? label}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      aria-invalid={ariaInvalid === true || ariaInvalid === "true" ? true : undefined}
      disabled={disabled}
      onClick={() => {
        if (disabled) return
        const report = onChange ?? onToggle
        report?.(!value)
      }}
    >
      <span
        aria-hidden="true"
        class={cn(
          knob,
          value
            ? `${knobOnDark} translate-x-5 [&:dir(rtl)]:-translate-x-5 forced-colors:bg-[HighlightText]`
            : `${knobOffDark} translate-x-0 forced-colors:bg-[ButtonText]`,
        )}
      />
    </button>
  )
  if (name === undefined) return control
  return (
    <>
      {control}
      {value && !disabled && <input type="hidden" name={name} value="on" />}
    </>
  )
}
