import { join } from "@spy4x/preact-cn/join"
import { IconPlus, IconXMark } from "@spy4x/preact-icons"
import type { ComponentChildren, JSX } from "preact"
import { useLayoutEffect, useRef } from "preact/hooks"
import { Button } from "./button.tsx"
import { FieldError } from "./field-error.tsx"
import { listFieldKeyAction } from "./list-field-internals.ts"
import { Input, Textarea } from "./input.tsx"
import { type FocusTarget, focusTarget, type PendingFocus } from "./list-field-focus.ts"
import { TOUCH_HEIGHT, TOUCH_TARGET } from "./touch-target.ts"
import { useLabels } from "./i18n.tsx"

/** The words a {@link ListField} shows. */
export interface ListFieldLabels {
  /** One line's accessible name, by its 1-based position. Default: `"Item 2"`. */
  item: (position: number) => string
  /**
   * The remove button's accessible name, by the line's 1-based position. Default:
   * `"Remove item 2"`.
   */
  remove: (position: number) => string
  /** The add button's text. Default: `"Add item"`. */
  add: string
  /** How many lines there are of the most allowed. Default: `"3 of 5"`. */
  count: (count: number, max: number) => string
}

/** The English words {@link ListField} shows when the caller passes none. */
export const LIST_FIELD_LABELS: ListFieldLabels = {
  item: (position) => `Item ${position}`,
  remove: (position) => `Remove item ${position}`,
  add: "Add item",
  count: (count, max) => `${count} of ${max}`,
}

/** Props of {@link ListField}. */
export interface ListFieldProps {
  /**
   * `id` of the first line's input; the other lines get `{id}-{index}`, the messages `{id}-error`
   * and `{id}-hint`.
   */
  id: string
  /** The group's name, rendered as its `<legend>`. */
  label: ComponentChildren
  /** The lines, in order. */
  value: readonly string[]
  /** Called with the whole new list on every change: a keystroke, an added or a removed line. */
  onChange: (value: string[]) => void
  /** The most lines allowed. At the limit the add button goes away and Enter adds nothing. */
  max?: number
  /** The most characters one line takes, as the inputs' `maxLength`. */
  maxLength?: number
  /** Set as `name` on every input, so a native form posts each line under it. */
  name?: string
  /** Placeholder of an empty line. */
  placeholder?: string
  /** Helper text under the list. */
  hint?: ComponentChildren
  /** Message under the list; marks every line `aria-invalid`. Empty renders nothing. */
  error?: string | null
  /** Disables the whole group. */
  disabled?: boolean
  /**
   * Draws each line as a one-row `<textarea>` that grows with its text, so a long line wraps and
   * shows in full; a pasted newline becomes a space. Default: `false`, a single-line `<input>`.
   */
  multiline?: boolean
  /** The words shown; see {@link LIST_FIELD_LABELS}. */
  labels?: Partial<ListFieldLabels>
  /** Utilities on the group. */
  class?: string
}

/**
 * An ordered list of short lines, such as an article's key points: one input per line, a remove
 * button on each, and an "Add item" button under them, up to `max` lines.
 *
 * From the keyboard, Enter in a line adds an empty line after it and moves there (it does not
 * submit the form), and Backspace in an empty line other than the first removes it and returns to
 * the end of the line before. Removing a line with its button moves focus to the line that took its
 * place, else the one before, else the add button, so focus never falls to the page.
 *
 * With `multiline`, each line is a textarea that wraps a long line and grows with it, at rest as
 * tall as the input, with the same keys: a line never holds a newline.
 *
 * A `<fieldset>` named by its `<legend>`; each input is named by its position, and the error
 * and the hint are tied to the group and to each input with `aria-describedby`. Controlled: it
 * keeps no copy of the lines.
 *
 * @param props The lines and options, see {@link ListFieldProps}.
 */
export function ListField(
  {
    id,
    label,
    value,
    onChange,
    max,
    maxLength,
    name,
    placeholder,
    hint,
    error,
    disabled,
    multiline,
    labels,
    class: className,
  }: ListFieldProps,
): JSX.Element {
  const words = useLabels("ListField", LIST_FIELD_LABELS, labels, {
    item: ["position"],
    remove: ["position"],
    count: ["count", "max"],
  })
  const list = useRef<HTMLOListElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const focusNext = useRef<PendingFocus | null>(null)
  const full = max !== undefined && value.length >= max
  const message = typeof error === "string" && error.length > 0 ? error : undefined
  const errorId = message === undefined ? undefined : `${id}-error`
  const hintId = hint === undefined || hint === null || hint === false || hint === ""
    ? undefined
    : `${id}-hint`
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined

  // A layout effect focuses before the browser paints and takes the next key, so a key typed at
  // once after Enter lands in the new line rather than in the one before.
  useLayoutEffect(() => {
    const target = focusTarget(focusNext.current, value.length)
    focusNext.current = null
    if (target === null) return
    if (target === "add") {
      addButton.current?.focus()
      return
    }
    const input = list.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      "input, textarea",
    )[target.index]
    if (!input) {
      addButton.current?.focus()
      return
    }
    input.focus()
    if (target.atEnd) input.setSelectionRange(input.value.length, input.value.length)
  }, [value])

  /** Asks the parent for `next`, and to focus `target` once it renders that many lines. */
  const change = (next: string[], target: FocusTarget) => {
    focusNext.current = { target, length: next.length }
    onChange(next)
  }

  const insertAfter = (index: number) => {
    if (full) return
    change([...value.slice(0, index + 1), "", ...value.slice(index + 1)], {
      index: index + 1,
      atEnd: false,
    })
  }

  const remove = (index: number, backTo: "next" | "previous") => {
    const rest = value.filter((_, at) => at !== index)
    change(
      rest,
      rest.length === 0
        ? "add"
        : backTo === "previous" || index >= rest.length
        ? { index: Math.max(0, index - 1), atEnd: true }
        : { index, atEnd: false },
    )
  }

  const onKeyDown = (index: number) =>
  (
    event: JSX.TargetedKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const action = listFieldKeyAction(event, index, event.currentTarget.value)
    if (action === "insert") {
      event.preventDefault()
      insertAfter(index)
    } else if (action === "remove") {
      event.preventDefault()
      remove(index, "previous")
    }
  }

  return (
    <fieldset class={join("min-w-0", className)} aria-describedby={describedBy} disabled={disabled}>
      <legend class={join("pc-label", disabled && "opacity-50")}>{label}</legend>
      {value.length > 0 && (
        <ol ref={list} class="mt-2 flex flex-col gap-2" data-e2e="list-field-lines">
          {value.map((line, index) => {
            const field = {
              id: index === 0 ? id : `${id}-${index}`,
              name,
              value: line,
              placeholder,
              maxLength,
              "aria-label": words.item(index + 1),
              "aria-invalid": message !== undefined ? true : undefined,
              "aria-describedby": describedBy,
              onKeyDown: onKeyDown(index),
            }
            const write = (text: string) => {
              const next = [...value]
              next[index] = text
              onChange(next)
            }
            return (
              <li key={index} class="flex items-center gap-2">
                {multiline
                  ? (
                    // At rest as tall as the input (`min-h-12` wins over `.pc-textarea`'s
                    // `min-h-24` by its later place in the stylesheet), growing as the text wraps.
                    <Textarea
                      {...field}
                      rows={1}
                      class="min-w-0 flex-1 min-h-12 px-3 field-sizing-content resize-none"
                      onInput={(event) => write(event.currentTarget.value.replace(/\r?\n/g, " "))}
                    />
                  )
                  : (
                    <Input
                      {...field}
                      class="min-w-0 flex-1"
                      onInput={(event) => write(event.currentTarget.value)}
                    />
                  )}
                <Button
                  type="button"
                  variant="icon"
                  size="sm"
                  class={`shrink-0 ${TOUCH_TARGET}`}
                  aria-label={words.remove(index + 1)}
                  onClick={() =>
                    remove(index, "next")}
                >
                  <IconXMark class="size-5" aria-hidden="true" />
                </Button>
              </li>
            )
          })}
        </ol>
      )}
      <div class="mt-2 flex flex-wrap items-center justify-between gap-2">
        {!full && (
          <Button
            ref={addButton}
            type="button"
            variant="ghost"
            size="sm"
            class={TOUCH_HEIGHT}
            onClick={() => change([...value, ""], { index: value.length, atEnd: false })}
          >
            <IconPlus class="size-4" aria-hidden="true" />
            {words.add}
          </Button>
        )}
        {max !== undefined && (
          <span class="ms-auto text-sm text-muted tabular-nums">
            {words.count(value.length, max)}
          </span>
        )}
      </div>
      <FieldError id={errorId} message={message} />
      {hintId !== undefined && <p id={hintId} class="mt-2 text-sm text-muted">{hint}</p>}
    </fieldset>
  )
}
