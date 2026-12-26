import { cn } from "@spy4x/preact-cn"
import { IconCheck } from "@spy4x/preact-icons"
import type { JSX } from "preact"
import { isHexColor, readableTextColor } from "@spy4x/platform/universal/color-core"
import { badgeClasses, type BadgeColor, type BadgeTone } from "./badge.tsx"
import { translate, useT } from "./i18n.tsx"
import {
  BADGE_BASE as badgeBase,
  CHIP as chip,
  CHIP_UNPRESSED as unpressed,
} from "./plain-classes.ts"

/**
 * A chip's box, the same pressed or not so pressing moves nothing: at least 44 px wide, its text
 * centred, 8 px side padding on a phone so seven weekday chips fit a 358 px row, and from `sm` the
 * shared chip's 12 px, with 16 px at the end, where the pressed check sits.
 */
const layout = "relative justify-center min-w-11 px-2 sm:ps-3 sm:pe-4"

/**
 * The pressed chip's check, laid over the chip's top end corner so it takes no width: above the
 * text on a 44 px phone chip, in the end padding from `sm`. `end` mirrors it in a right-to-left
 * page.
 */
const check = "absolute top-0.5 end-0.5 size-3 sm:size-2.5 stroke-3"

/**
 * A pressed chip's fill in its own colour, in the text colour that reads on it. A light colour
 * (black text) is edged with the strong border so it shows on a light surface; a dark one is edged
 * with itself.
 */
function ownColourClasses(own: string): string {
  return readableTextColor(own) === "#000000"
    ? "[background-color:attr(data-bg_type(<color>))] [border-color:var(--color-border-strong)] [color:#000000]"
    : "[background-color:attr(data-bg_type(<color>))] [border-color:attr(data-bg_type(<color>))] [color:#ffffff]"
}

/** One chip of a {@link ToggleChips} group. */
export interface ToggleChipOption {
  /** What `value` and `onChange` carry for this chip. Unique within the group. */
  value: string
  /** The chip's visible text, and its accessible name. */
  label: string
  disabled?: boolean
  /**
   * This chip's own colour as `#rrggbb`, such as a tag's: pressed, the chip is filled with it in
   * black or white text, whichever reads better, with a dot in that text colour before the text;
   * unpressed, the dot before the text is in this colour, edged with the strong border. A light
   * colour (black text) edges the pressed chip with the strong border too, so it shows on a light
   * surface.
   * It wins over the group's `color`. A value that is no `#rrggbb` is ignored.
   */
  color?: string
}

interface ToggleChipsBase {
  options: ToggleChipOption[]
  /** Accessible name of the group. Defaults to `"Filters"`. */
  ariaLabel?: string
  /**
   * Accessible name of the group; `ariaLabel` wins when both are given.
   *
   * @deprecated Use `ariaLabel`. Removed in the next major.
   */
  label?: string
  /** Tone of a pressed chip, from `Badge`'s. Defaults to `"primary"`, the accent. */
  tone?: BadgeTone
  /**
   * Tone of a pressed chip under `Badge`'s old palette name; `tone` wins when both are given.
   *
   * @deprecated Use `tone`; `BADGE_TONE_OF_COLOR` maps each name. Removed in the next major.
   */
  color?: BadgeColor
  class?: string
}

/** Any number of chips pressed at once: `value` lists them, in the order of `options`. */
export interface ToggleChipsMultipleProps extends ToggleChipsBase {
  /** Defaults to `"multiple"`. */
  mode?: "multiple"
  value: string[]
  onChange: (value: string[]) => void
}

/** At most one chip pressed: pressing another moves it, pressing the pressed one clears it. */
export interface ToggleChipsSingleProps extends ToggleChipsBase {
  mode: "single"
  value: string | null
  onChange: (value: string | null) => void
}

/** Props of {@link ToggleChips}: one shape per `mode`. */
export type ToggleChipsProps = ToggleChipsMultipleProps | ToggleChipsSingleProps

/**
 * The selection after one chip is pressed, in multiple mode: the chip is added or removed, and the
 * result keeps the order of `options` rather than the order of presses.
 *
 * @param options Every chip of the group.
 * @param selected The chips pressed before.
 * @param pressed The chip just pressed.
 * @returns The new selection.
 */
export function toggleChipSelection(
  options: readonly ToggleChipOption[],
  selected: readonly string[],
  pressed: string,
): string[] {
  const next = new Set(selected)
  if (next.has(pressed)) next.delete(pressed)
  else next.add(pressed)
  return options.map((option) => option.value).filter((value) => next.has(value))
}

/**
 * A group of pressable chips for filtering a list — the clickable counterpart of `Badge`, which
 * only shows text.
 *
 * Each chip is a real `button` with `aria-pressed`, so Space and Enter press it and a screen
 * reader says "pressed" or "not pressed". A pressed chip is a filled badge in `tone` with a check
 * in its top end corner, so being pressed does not rest on colour alone; an unpressed one is a
 * plain chip on the surface, in the full text colour. An option with a `color` of its own (a
 * tag's) is filled with it when pressed and shows it as a dot, in its text colour when pressed.
 * The unpressed dot, and a pressed chip of a light colour, get the strong border as an edge, so a
 * light colour still shows on a light surface.
 * The check takes no width, so pressing a chip moves no chip of the row. Every chip is at least
 * 44 px square on a phone, where seven weekday chips fit a 358 px row. The group is a
 * `role="group"` named by `ariaLabel`.
 *
 * Controlled: the chips show `value` and report every press through `onChange`. `mode="single"`
 * holds at most one chip; the default, `"multiple"`, holds any number. A chip's text keeps the
 * caller's case, unlike `Badge`, because a tag's case is part of its name.
 *
 * It has no `name` and posts nothing in a form: read its value from the caller's own state, not
 * from the form's data.
 */
export function ToggleChips(props: ToggleChipsProps): JSX.Element {
  const { options, ariaLabel, label, tone, color, class: className } = props
  const translator = useT()
  const name = ariaLabel ?? label ?? translate(translator, "ToggleChips.label", "Filters")
  const pressedTone = tone ?? color ?? "primary"
  const isPressed = (value: string): boolean =>
    props.mode === "single" ? props.value === value : props.value.includes(value)

  function press(value: string): void {
    if (props.mode === "single") props.onChange(props.value === value ? null : value)
    else props.onChange(toggleChipSelection(options, props.value, value))
  }

  return (
    <div role="group" aria-label={name} class={cn("flex flex-wrap gap-1 sm:gap-2", className)}>
      {options.map((option) => {
        const pressed = isPressed(option.value)
        const own = option.color && isHexColor(option.color) ? option.color : undefined
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={pressed ? "true" : "false"}
            disabled={option.disabled}
            class={pressed && own
              ? cn(badgeBase, chip, layout, ownColourClasses(own))
              : badgeClasses(
                pressed ? pressedTone : "neutral",
                pressed ? "filled" : "outline",
                cn(chip, layout, !pressed && unpressed),
              )}
            data-bg={pressed && own ? own : undefined}
            ref={(el) => {
              if (!el) return
              if (pressed && own) {
                el.style.backgroundColor = own
                el.style.borderColor = readableTextColor(own) === "#000000"
                  ? "var(--color-border-strong)"
                  : own
              } else {
                el.style.backgroundColor = ""
                el.style.borderColor = ""
              }
            }}
            onClick={() => press(option.value)}
          >
            {own
              ? (
                <span
                  aria-hidden="true"
                  class={cn(
                    "size-2.5 shrink-0 rounded-full",
                    pressed
                      ? "bg-current"
                      : "border border-strong [background-color:attr(data-bg_type(<color>))]",
                  )}
                  data-bg={pressed ? undefined : own}
                  ref={(el) => {
                    if (el) el.style.backgroundColor = pressed ? "" : own
                  }}
                />
              )
              : null}
            {option.label}
            {pressed ? <IconCheck class={check} /> : null}
          </button>
        )
      })}
    </div>
  )
}
