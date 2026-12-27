import { join } from "@spy4x/preact-cn/join"
import { IconCheck } from "@spy4x/preact-icons"
import { isHexColor, readableTextColor } from "@spy4x/platform/universal/color-core"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { useSignal } from "@preact/signals"
import type { ComponentChildren, JSX } from "preact"
import { useId, useLayoutEffect, useRef } from "preact/hooks"
import { Field } from "./field.tsx"
import { FieldError } from "./field-error.tsx"
import { Input } from "./input.tsx"
import { translate, type UiKey, useLabels, useT } from "./i18n.tsx"

/** One swatch of a {@link ColorField}: a `#rrggbb` colour and its name. */
export interface ColorPreset {
  /** The colour, `#rrggbb` in lower case. */
  value: string
  /** The swatch's accessible name and tooltip, such as "Red". */
  label: string
}

/** Built-in presets paired directly with their catalog keys, never by array position. */
const DEFAULT_PRESETS: readonly (ColorPreset & { readonly key: UiKey })[] = [
  { value: "#4b5563", label: "Grey", key: "ColorField.preset.gray" },
  { value: "#b91c1c", label: "Red", key: "ColorField.preset.red" },
  { value: "#c2410c", label: "Orange", key: "ColorField.preset.orange" },
  { value: "#b45309", label: "Amber", key: "ColorField.preset.amber" },
  { value: "#facc15", label: "Yellow", key: "ColorField.preset.yellow" },
  { value: "#4d7c0f", label: "Lime", key: "ColorField.preset.lime" },
  { value: "#15803d", label: "Green", key: "ColorField.preset.green" },
  { value: "#047857", label: "Emerald", key: "ColorField.preset.emerald" },
  { value: "#0f766e", label: "Teal", key: "ColorField.preset.teal" },
  { value: "#0e7490", label: "Cyan", key: "ColorField.preset.cyan" },
  { value: "#0369a1", label: "Sky", key: "ColorField.preset.sky" },
  { value: "#1d4ed8", label: "Blue", key: "ColorField.preset.blue" },
  { value: "#4338ca", label: "Indigo", key: "ColorField.preset.indigo" },
  { value: "#6d28d9", label: "Violet", key: "ColorField.preset.violet" },
  { value: "#7e22ce", label: "Purple", key: "ColorField.preset.purple" },
  { value: "#be185d", label: "Pink", key: "ColorField.preset.pink" },
]

/**
 * The 16 swatches {@link ColorField} offers by default: a neutral grey and 15 hues, dark enough to
 * take white text except Yellow, which takes black. Text in `readableTextColor` reaches at least
 * 4.58:1 on any `#rrggbb` (the worst case, a background of relative luminance 0.18, gives √21), so
 * a name drawn on a preset or on a custom colour always passes WCAG AA.
 */
export const COLOR_PRESETS: readonly ColorPreset[] = DEFAULT_PRESETS.map(
  ({ value, label }) => ({ value, label }),
)

/** Built-in preset lookup by lower-case hex colour. */
const PRESET_BY_VALUE = new Map<string, { readonly label: string; readonly key: UiKey }>(
  DEFAULT_PRESETS.map(({ value, label, key }) => [value, { label, key }]),
)

/**
 * Accessible name for a preset swatch: built-in presets translate by colour regardless of order;
 * caller-labelled presets keep their own words, falling back to the hex value when blank.
 */
function presetLabel(translator: Translator<string>, preset: ColorPreset): string {
  const builtIn = PRESET_BY_VALUE.get(preset.value.toLowerCase())
  if (builtIn !== undefined && preset.label === builtIn.label) {
    return translate(translator, builtIn.key, builtIn.label)
  }
  return preset.label.trim() || preset.value
}

/** The words of a {@link ColorField}, each with an English default. */
export interface ColorFieldLabels {
  /** Accessible name of the last swatch, `"Pick a custom colour"`. */
  custom?: string
  /** Accessible name of the native colour input, `"Colour picker"`. */
  picker?: string
  /** Label of the hex text field, `"Hex code"`. */
  hexCode?: string
  /** Placeholder of the hex text field, the format hint `"#rrggbb"`. */
  hexPlaceholder?: string
  /** Shown under the hex text field when it holds no `#rrggbb` value. */
  hexError?: string
}

/** Props of {@link ColorField}. */
export interface ColorFieldProps {
  /** The chosen colour, `#rrggbb`, or `null` for none. Anything else counts as none. */
  value: string | null
  /** Called with a preset's value, a custom `#rrggbb` in lower case, or `null` for "None". */
  onChange: (value: string | null) => void
  /** The swatches before "Custom". Defaults to {@link COLOR_PRESETS}. */
  presets?: readonly ColorPreset[]
  /** Adds a first swatch that clears the colour. */
  allowNone?: boolean
  /** Accessible name of the "None" swatch, `"No colour"`. */
  noneLabel?: string
  /** The group's name, rendered as the `<legend>`, `"Colour"` by default. */
  legend?: ComponentChildren
  /** Helper text under the swatches, tied to the group and to every swatch with `aria-describedby`. */
  hint?: ComponentChildren
  /** A message from the caller (a server refusal, say), under the swatches and tied to the group and to every swatch. */
  error?: string | null
  /**
   * A live sample drawn under the swatches while a colour is chosen, given the colour and the text
   * colour that reads on it: a tag chip, a group mark.
   */
  preview?: (color: string, textColor: "#000000" | "#ffffff") => ComponentChildren
  /**
   * The key a plain form post carries the chosen `#rrggbb` under, in lower case, from a hidden
   * input; empty when none is chosen. The swatch radios keep a generated name of their own.
   */
  name?: string
  labels?: ColorFieldLabels
  /** Utilities on the `<fieldset>`. */
  class?: string
}

/** The English words of `ColorField`; `none` is its `noneLabel`, `legend` its default legend. */
const COLOR_FIELD_LABELS: Required<ColorFieldLabels> & { none: string; legend: string } = {
  legend: "Colour",
  none: "No colour",
  custom: "Pick a custom colour",
  picker: "Colour picker",
  hexCode: "Hex code",
  hexPlaceholder: "#rrggbb",
  hexError: "Enter # and 6 characters, such as #59168b.",
}

/** The radio value of the "None" swatch; never a hex, so it cannot meet a preset. */
const NONE = "none"
/** The radio value of the "Custom" swatch. */
const CUSTOM = "custom"

/** The "Custom" swatch before a custom colour is chosen: the colour wheel people know it by. */
const WHEEL = "[background:conic-gradient(#ef4444,#eab308,#22c55e,#06b6d4,#3b82f6,#a855f7,#ef4444)]"

/** The 44 px touch area around each swatch. */
const touch = "relative inline-flex size-11 items-center justify-center cursor-pointer"

/**
 * The native radio, invisible but laid over the whole touch area and above the Custom swatch's
 * wheel mark, so a click anywhere on it lands on the radio and a test can `check()` it.
 */
const radio = "peer absolute inset-0 z-10 m-0 size-full cursor-pointer appearance-none opacity-0"

/** The colour picker's value while no colour is chosen: an empty colour input's own default. */
const EMPTY_PICKER = "#000000"

/**
 * The 32 px swatch. Checked, it takes a ring in its text colour (the foreground on a filled swatch);
 * with the keyboard on it, the focus ring replaces that colour, so the two states never look alike.
 */
const swatch = join(
  "inline-flex size-8 items-center justify-center rounded-full border border-subtle transition-shadow",
  "peer-checked:ring-2 peer-checked:ring-current peer-checked:ring-offset-2 peer-checked:ring-offset-surface",
  "peer-focus-visible:ring-2 peer-focus-visible:ring-focus peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-focus",
)

/**
 * A colour picker: preset swatches, an optional "None", and a "Custom" swatch that opens a native
 * colour input and a hex text field.
 *
 * Built like `RadioChips`: a `<fieldset>` named by its `<legend>`, with an invisible native
 * radio over each swatch, so the group is one tab stop, the arrow keys move the choice and Space checks
 * it, with no key handler of its own. A checked swatch shows a check in the text colour that reads
 * on it, so the choice does not rest on colour alone.
 *
 * Choosing "Custom" shows the colour input and the "Hex code" field, which Tab reaches after the
 * group. It does not open the system picker by itself, because the arrow keys pass through "Custom"
 * on their way round. While it holds a colour, a small wheel stays on its corner, so it never looks
 * like a preset of the same colour. A picked colour reaches `onChange` at once; a typed one when it
 * is a full `#rrggbb`, in lower case. A typed value that is not shows `labels.hexError` once the
 * field loses focus, and `onChange` is not called. A value that is no preset opens on "Custom",
 * with the swatch filled.
 *
 * The hex field carries native validity: `required`, a `#rrggbb` `pattern`, and `labels.hexError` as
 * its custom validity while the typed text is no colour. So the enclosing form refuses to submit,
 * the browser focuses the field, and the field shows its error.
 */
export function ColorField(
  {
    value,
    onChange,
    presets: givenPresets,
    allowNone = false,
    noneLabel,
    legend,
    hint,
    error,
    preview,
    name,
    labels = {},
    class: className,
  }: ColorFieldProps,
): JSX.Element {
  const translator = useT()
  const text = useLabels("ColorField", COLOR_FIELD_LABELS, { ...labels, none: noneLabel })
  // Built-in presets translate by colour regardless of order; a caller's own labels stay verbatim.
  const presets = (givenPresets ?? COLOR_PRESETS).map((preset) => ({
    ...preset,
    label: presetLabel(translator, preset),
  }))
  const id = useId()
  /**
   * The colour "Custom" was chosen on, or the last one it sent, so it stays checked on a colour a
   * preset has. A `value` the caller changes from outside no longer matches it, so the swatches
   * follow the new value again. `undefined` while Custom was not chosen.
   */
  const customFor = useSignal<string | null | undefined>(undefined)
  /** The hex field's text while it is not a valid colour; `null` shows `value`. */
  const draft = useSignal<string | null>(null)
  const showHexError = useSignal(false)
  const hexInput = useRef<HTMLInputElement>(null)
  const hexError = text.hexError
  // Read here, not only inside Field's render callback, so every keystroke re-renders ColorField and
  // the layout effect gives the input the field's own message before the next event (a submit).
  const draftText = draft.value
  useLayoutEffect(() => {
    hexInput.current?.setCustomValidity(draftText === null ? "" : hexError)
  })

  const color = isHexColor(value) ? value.toLowerCase() : null
  const preset = color === null
    ? undefined
    : presets.find((option) => option.value.toLowerCase() === color)
  const selected = customFor.value !== undefined && customFor.value === color
    ? CUSTOM
    : color === null
    ? (allowNone ? NONE : null)
    : preset === undefined
    ? CUSTOM
    : preset.value
  const customColor = selected === CUSTOM ? color : null

  // Not `name`: the radios carry the sentinels "none" and "custom", which a post must not send.
  const groupName = `${id}-swatch`
  const errorId = error ? `${id}-error` : undefined
  const hintId = hint !== undefined && hint !== null && hint !== false && hint !== ""
    ? `${id}-hint`
    : undefined
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined

  const choose = (next: string) => {
    if (next === CUSTOM) {
      customFor.value = color
      draft.value = null
      showHexError.value = false
      return
    }
    customFor.value = undefined
    draft.value = null
    showHexError.value = false
    onChange(next === NONE ? null : next)
  }

  const typeHex = (text: string) => {
    if (isHexColor(text)) {
      draft.value = null
      showHexError.value = false
      customFor.value = text.toLowerCase()
      onChange(text.toLowerCase())
    } else {
      draft.value = text
    }
  }

  /**
   * One swatch: an invisible radio over it, the round fill (a CSS colour, the wheel class, or the
   * surface when left out), an optional `mark` over its corner, and the name for a screen reader.
   */
  const option = (
    optionValue: string,
    label: string,
    fill: JSX.Element | null,
    background?: string,
    mark?: JSX.Element,
  ) => {
    const isWheel = background === WHEEL
    const hasColor = background !== undefined && !isWheel
    return (
      <label key={optionValue} class={touch} title={label}>
        <input
          type="radio"
          aria-describedby={describedBy}
          class={radio}
          name={groupName}
          value={optionValue}
          checked={selected === optionValue}
          onChange={() => choose(optionValue)}
        />
        <span
          class={join(
            swatch,
            background === undefined
              ? "bg-surface text-muted"
              : isWheel
              ? join("text-foreground", WHEEL)
              : "text-foreground [background-color:attr(data-bg_type(<color>))]",
          )}
          data-bg={hasColor ? background : undefined}
          ref={(el) => {
            if (el) el.style.backgroundColor = hasColor ? background : ""
          }}
          aria-hidden="true"
        >
          {fill}
        </span>
        {mark}
        <span class="sr-only">{label}</span>
      </label>
    )
  }

  /** The check on a checked swatch, in the text colour that reads on `background`. */
  const check = (background: string, checked: boolean) =>
    checked
      ? (
        <span
          class={join(
            "inline-flex",
            readableTextColor(background) === "#000000" ? "[color:#000000]" : "[color:#ffffff]",
          )}
        >
          <IconCheck class="size-4" />
        </span>
      )
      : null

  return (
    <fieldset class={className} aria-describedby={describedBy} data-e2e="color-field">
      <legend class="pc-label mb-2">{legend ?? text.legend}</legend>
      {name !== undefined && <input type="hidden" name={name} value={color ?? ""} />}
      <div class="flex flex-wrap gap-1">
        {allowNone && option(
          NONE,
          text.none,
          selected === NONE
            ? <IconCheck class="size-4 text-foreground" />
            : <span class="block h-0.5 w-6 -rotate-45 rounded-full bg-current" />,
        )}
        {presets.map((swatchOption) =>
          option(
            swatchOption.value,
            swatchOption.label,
            check(swatchOption.value, selected === swatchOption.value),
            swatchOption.value,
          )
        )}
        {option(
          CUSTOM,
          text.custom,
          customColor === null ? null : check(customColor, true),
          customColor ?? WHEEL,
          customColor === null ? undefined : (
            <span
              class={join(
                "absolute end-0.5 bottom-0.5 size-3.5 rounded-full border-2 border-surface",
                WHEEL,
              )}
              aria-hidden="true"
              data-e2e="color-field-custom-mark"
            />
          ),
        )}
      </div>
      {selected === CUSTOM && (
        <Field
          id={`${id}-hex`}
          label={text.hexCode}
          class="mt-3"
          error={showHexError.value ? hexError : null}
        >
          {(wiring) => (
            <div class="flex gap-3">
              <input
                type="color"
                class="h-11 w-14 shrink-0 cursor-pointer rounded-md border border-subtle bg-surface p-1"
                aria-label={text.picker}
                value={color ?? EMPTY_PICKER}
                onInput={(event) => typeHex(event.currentTarget.value)}
              />
              <Input
                ref={hexInput}
                id={wiring.id}
                aria-describedby={wiring["aria-describedby"]}
                aria-invalid={showHexError.value || undefined}
                value={draftText ?? color ?? ""}
                placeholder={text.hexPlaceholder}
                maxLength={7}
                required
                pattern="#[0-9a-fA-F]{6}"
                autocomplete="off"
                spellcheck={false}
                class="w-32 font-mono"
                onInput={(event) => typeHex(event.currentTarget.value)}
                // An empty field is flagged by a refused submit, not by Tab passing through it.
                onBlur={(event) =>
                  showHexError.value = draft.value !== null ||
                    (showHexError.value && event.currentTarget.value === "")}
                onInvalid={() => showHexError.value = true}
              />
            </div>
          )}
        </Field>
      )}
      {preview !== undefined && color !== null && (
        <div class="mt-3" data-e2e="color-field-preview">
          {preview(color, readableTextColor(color))}
        </div>
      )}
      <FieldError id={errorId} message={error} />
      {hintId !== undefined && <p id={hintId} class="mt-2 text-sm text-muted">{hint}</p>}
    </fieldset>
  )
}
