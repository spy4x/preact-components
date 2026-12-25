import { cn } from "@spy4x/preact-cn"
import { IconPencilSquare } from "@spy4x/preact-icons"
import { useSignal } from "@preact/signals"
import type { JSX } from "preact"
import { useEffect, useId, useRef } from "preact/hooks"
import { buttonClasses } from "./button.tsx"
import { isImeKeyPress } from "./ime.ts"
import { Input } from "./input.tsx"
import { translate, useLabels, useT } from "./i18n.tsx"

export interface InlineEditProps {
  /** The saved text. The field shows it, and an edit starts from it. */
  value: string
  /**
   * Called with the trimmed new text and the value the field was opened with when an edit is
   * saved. Never called for empty text or for text matching the value the field was opened with
   * once trimmed.
   * Existing one-argument callbacks keep working. Return a promise to keep the field busy until it
   * settles; a rejection keeps the field open with the typed text and its first opening value, and
   * shows {@link errorMessage}.
   */
  onSave: (value: string, opened: string) => void | Promise<void>
  /** Accessible name of the button that starts an edit. Defaults to `` `Edit ${value}` ``. */
  editLabel?: (value: string) => string
  /** Accessible name of the text field. Defaults to `"New name"`. */
  inputLabel?: string
  /** Shown, and announced, while a returned promise runs. Defaults to `"Saving…"`. */
  savingLabel?: string
  /** Words a rejected save. Defaults to `"Couldn't save. Try again."` whatever the error. */
  errorMessage?: (error: unknown) => string
  /**
   * Turns the value's button off. Turning it on while the field is open cancels the edit, as Escape
   * would, unless a save is already running; that save still finishes.
   */
  disabled?: boolean
  /**
   * `id` of the element that shows the value as text. A heading around the component names itself
   * by it — `<h1 aria-labelledby={textId}>` — so the heading reads as the value alone. Without it,
   * a heading takes its name from its content, and that is the edit button's name, "Edit Trip".
   */
  textId?: string
  /** Sets `data-e2e` on the component's outer element, in both its states. */
  dataE2E?: string
  class?: string
}

/**
 * What an edit saves: the trimmed draft, or `null` when there is nothing to save because the draft
 * is empty or matches the opening value once trimmed.
 *
 * @param draft The text in the field.
 * @param value The value the field was opened with.
 * @returns The text to hand to `onSave`, or `null` to close the field without saving.
 */
export function inlineEditCommit(draft: string, value: string): string | null {
  const next = draft.trim()
  return next === "" || next === value.trim() ? null : next
}

/** The English words of `InlineEdit`, each one a prop of its own. */
const INLINE_EDIT_LABELS: Required<Pick<InlineEditProps, "inputLabel" | "savingLabel">> = {
  inputLabel: "New name",
  savingLabel: "Saving…",
}

/**
 * A value shown as text that turns into a text field in place, for renaming a list, a tag or a
 * column where it stands.
 *
 * Pressing the text opens the field with the whole value selected. Enter saves, and so does moving
 * focus away; Escape cancels and puts the old value back. An empty text, or text matching the value
 * the field was opened with once trimmed, closes the field on the live `value` without calling
 * `onSave`.
 * Otherwise `onSave` receives the trimmed new text and that opening value as its second argument,
 * so an app can guard against a concurrent change; existing one-argument callbacks keep working.
 * When the field closes while it holds focus — Enter, Escape, a save that finishes while focus
 * stayed — focus goes back to the text button; after a save that started because focus moved away,
 * focus stays where the user put it.
 *
 * While a promise returned by `onSave` runs, the field is read-only, `aria-busy`, and says
 * {@link InlineEditProps.savingLabel}; Enter, Escape and blur are ignored. A rejected promise leaves
 * the field open with the typed text, its first opening value, and an error under it, so the user
 * can retry or cancel.
 *
 * Inside a heading, pass {@link InlineEditProps.textId} and point the heading's `aria-labelledby` at
 * it: the button's own name, which says what pressing it does, then stays out of the heading's.
 *
 * Removing the component while its field is open saves nothing: the typed text is dropped. Chromium
 * fires `blur` on a focused field that leaves the page, and a row deleted by a shortcut or a list
 * that re-renders must not send a rename nobody confirmed. Enter and Escape pressed while an input
 * method is composing a word are left to the input method.
 *
 * The draft is read from the field itself when saving, not only from state: the field exists only
 * after a press, so text can never be typed before the bundle runs, but a save reading the element
 * cannot disagree with what the user sees.
 */
export function InlineEdit(
  {
    value,
    onSave,
    editLabel: editLabelProp,
    inputLabel: inputLabelProp,
    savingLabel: savingLabelProp,
    errorMessage: errorMessageProp,
    disabled = false,
    textId,
    dataE2E,
    class: className,
  }: InlineEditProps,
): JSX.Element {
  const translator = useT()
  const editLabel = editLabelProp ??
    ((current: string) =>
      translate(translator, "InlineEdit.editLabel", `Edit ${current}`, { value: current }))
  const errorMessage = errorMessageProp ??
    (() => translate(translator, "InlineEdit.errorMessage", "Couldn't save. Try again."))
  const { inputLabel, savingLabel } = useLabels(
    "InlineEdit",
    INLINE_EDIT_LABELS,
    { inputLabel: inputLabelProp, savingLabel: savingLabelProp },
  )
  const editing = useSignal(false)
  const draft = useSignal(value)
  const busy = useSignal(false)
  const error = useSignal<string | null>(null)
  const opened = useRef(value)
  const field = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  // Refs, not state, because a blur can arrive between a state update and the render that shows
  // it: the field being removed must not read as a blur that saves.
  const open = useRef(false)
  const saving = useRef(false)
  const returnFocus = useRef(false)
  const mounted = useRef(true)
  const errorId = useId()

  useEffect(() => () => {
    mounted.current = false
  }, [])

  useEffect(() => {
    if (disabled && open.current && !saving.current) {
      open.current = false
      error.value = null
      editing.value = false
    }
  }, [disabled])

  useEffect(() => {
    if (editing.value) {
      field.current?.focus()
      field.current?.select()
    } else if (returnFocus.current) {
      returnFocus.current = false
      trigger.current?.focus()
    }
  }, [editing.value])

  function start(): void {
    opened.current = value
    open.current = true
    draft.value = value
    error.value = null
    editing.value = true
  }

  function close(): void {
    returnFocus.current = field.current !== null && document.activeElement === field.current
    open.current = false
    error.value = null
    editing.value = false
  }

  async function save(): Promise<void> {
    // `mounted` first: the blur Chromium fires on a focused field being removed arrives after the
    // effect cleanups have run, and it must not save.
    if (!mounted.current || !open.current || saving.current) return
    const opening = opened.current
    const next = inlineEditCommit(field.current?.value ?? draft.value, opening)
    if (next === null) return close()
    saving.current = true
    busy.value = true
    error.value = null
    try {
      await onSave(next, opening)
      if (!mounted.current) return
      saving.current = false
      busy.value = false
      close()
    } catch (reason) {
      if (!mounted.current) return
      saving.current = false
      busy.value = false
      error.value = errorMessage(reason)
    }
  }

  function onKeyDown(event: JSX.TargetedKeyboardEvent<HTMLInputElement>): void {
    // An input method confirms or cancels a word with these keys; the word is not finished yet.
    if (isImeKeyPress(event)) return
    if (event.key === "Enter") {
      // Inside a form, Enter would submit it as well.
      event.preventDefault()
      void save()
    } else if (event.key === "Escape") {
      // Inside a dialog or a menu, Escape would close that as well.
      event.preventDefault()
      event.stopPropagation()
      if (!saving.current) close()
    }
  }

  if (!editing.value) {
    return (
      <span class={cn("inline-flex max-w-full min-w-0", className)} data-e2e={dataE2E}>
        <button
          ref={trigger}
          type="button"
          class={buttonClasses("ghost", "md", "min-w-0 max-w-full justify-start! px-2! py-1!")}
          aria-label={editLabel(value)}
          disabled={disabled}
          onClick={start}
        >
          <span id={textId} class="truncate">{value}</span>
          <span aria-hidden="true" class="text-placeholder">
            <IconPencilSquare class="size-4" />
          </span>
        </button>
      </span>
    )
  }

  return (
    <span class={cn("inline-flex max-w-full min-w-0 flex-col gap-1", className)} data-e2e={dataE2E}>
      <Input
        ref={field}
        type="text"
        value={draft.value}
        aria-label={inputLabel}
        aria-busy={busy.value ? "true" : undefined}
        aria-invalid={error.value === null ? undefined : "true"}
        aria-describedby={error.value === null ? undefined : errorId}
        readOnly={busy.value}
        onInput={(event) =>
          draft.value = event.currentTarget.value}
        onKeyDown={onKeyDown}
        onBlur={() =>
          void save()}
      />
      <span role="status" class={busy.value ? "text-sm text-muted" : "sr-only"}>
        {busy.value ? savingLabel : ""}
      </span>
      {error.value !== null && (
        <span id={errorId} role="alert" class="text-sm text-danger">
          {error.value}
        </span>
      )}
    </span>
  )
}
