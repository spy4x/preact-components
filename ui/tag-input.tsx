import { join } from "@spy4x/preact-cn/join"
import { IconXMark } from "@spy4x/preact-icons"
import { useSignal } from "@preact/signals"
import type { ComponentChildren, JSX } from "preact"
import { useEffect, useId, useLayoutEffect, useRef } from "preact/hooks"
import {
  activeDescendant,
  comboboxKeyAction,
  comboboxListboxId,
  comboboxOptionId,
  type ComboboxState,
  filterItems,
} from "./combobox.tsx"
import { comboboxKey, leavesCombobox } from "./combobox-internals.ts"
import {
  blurDraftAction,
  draftToTags,
  isTagInputMissing,
  leavesTagInput,
} from "./tag-input-internals.ts"
import { fieldErrorClass } from "./field-internals.ts"
import { isComposingInput, useComposedQuery } from "./composed-query.ts"
import { dropdownOpensUp, viewportBottom } from "./dropdown-flip.ts"
import { isImeKeyPress } from "./ime.ts"
import { listboxClass, listboxOptionClass } from "./listbox-parts.tsx"
import { useDismiss } from "./use-dismiss.ts"
import { useLabels } from "./i18n.tsx"

/**
 * The comparison key of a tag: trimmed, composed to NFC and lower-cased, so `" Work"` and `"work"`
 * are one tag, and so are a typed `"é"` and the `"e"` plus combining accent a macOS paste carries.
 */
function tagKey(text: string): string {
  return text.trim().normalize("NFC").toLowerCase()
}

/** What {@link addTags} did with the texts it was given. */
export interface AddTagsResult {
  /** The tags after adding: the input array itself when nothing was added. */
  tags: readonly string[]
  /** Each tag that was added, trimmed, in order. */
  added: string[]
  /** Each text that was left out because the list already held it, trimmed. */
  duplicates: string[]
}

/**
 * Add typed texts to a tag list: each is trimmed, a blank one is skipped, and one the list already
 * holds — compared without regard to case — is left out and reported.
 *
 * Case-insensitive on purpose: `"Work"` and `"work"` are the same tag to a person, and a list
 * holding both reads as a mistake. The spelling that arrived first is kept. Comparison is
 * `normalize("NFC")` then `toLowerCase()` and nothing more: accents are kept, so `"résumé"` and
 * `"resume"` stay two tags, while two encodings of the same `"résumé"` are one.
 *
 * @param tags The current tags.
 * @param texts Texts to add, in order; a later one is compared against the earlier ones too.
 */
export function addTags(tags: readonly string[], texts: readonly string[]): AddTagsResult {
  const keys = new Set(tags.map(tagKey))
  const added: string[] = []
  const duplicates: string[] = []
  for (const text of texts) {
    const tag = text.trim()
    if (tag === "") continue
    const key = tagKey(tag)
    if (keys.has(key)) {
      duplicates.push(tag)
      continue
    }
    keys.add(key)
    added.push(tag)
  }
  return { tags: added.length === 0 ? tags : [...tags, ...added], added, duplicates }
}

/**
 * Split the input's text at commas: every part before the last comma is a finished tag, and the
 * part after it is still being typed.
 *
 * This is what makes a comma add a tag when no key event says so — a paste of `"a, b, c"`, or an
 * Android keyboard, whose key events carry no key name.
 *
 * @param text The input's whole text.
 * @returns The finished parts, trimmed with blanks dropped, and the unfinished rest: as typed when
 *   there was no comma, without its leading spaces after one, so `"a, b"` leaves `"b"`.
 */
export function splitTagText(text: string): { tags: string[]; rest: string } {
  const parts = text.split(",")
  const last = parts.pop() ?? ""
  const rest = parts.length > 0 ? last.trimStart() : last
  return { tags: parts.map((part) => part.trim()).filter((part) => part !== ""), rest }
}

/**
 * The suggestions to offer for a query: matching ones, minus the tags already chosen, each spelling
 * once.
 *
 * Matching is `Combobox`'s ({@link filterItems}): the start of a word in the folded text, in any
 * order, forgiving a typo, so `"sao"` finds `"São Paulo"`, best match first. A suggestion counts as chosen when a tag matches it without regard to case, the
 * same rule {@link addTags} uses, so picking `"work"` hides `"Work"` too.
 *
 * @param suggestions Every suggestion, in the caller's order.
 * @param tags The tags already chosen.
 * @param query The text typed so far.
 */
export function tagSuggestions(
  suggestions: readonly string[],
  tags: readonly string[],
  query: string,
): string[] {
  const seen = new Set(tags.map(tagKey))
  return filterItems(suggestions, query).filter((suggestion) => {
    const key = tagKey(suggestion)
    if (key === "" || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** What the key handler of {@link TagInput} does for one key press. */
export interface TagInputKeyAction {
  /** Next open state and highlight of the suggestion list. */
  state: ComboboxState
  /** Call `preventDefault()`. */
  preventDefault: boolean
  /** Call `stopPropagation()`: `Escape` closing the list, so a dialog around the field stays open. */
  stopPropagation?: boolean
  /** Index of the suggestion to add, `-1` for none. */
  pick: number
  /** Add the typed text as a tag. */
  commit: boolean
  /** Remove the last tag. */
  removeLast: boolean
}

/**
 * The whole key table of {@link TagInput}, decided without a DOM.
 *
 * The suggestion list keeps `Combobox`'s keys exactly ({@link comboboxKeyAction}): the arrows move
 * and wrap, `Home` and `End` jump while the list is open, `Escape` closes. Three keys differ:
 *
 * | Key         | Does                                                                      |
 * | ----------- | ------------------------------------------------------------------------- |
 * | `Enter`     | adds the highlighted suggestion, or the typed text when none is highlighted |
 * | `,`         | adds the typed text; the comma itself is never typed                      |
 * | `Backspace` | in an empty field, removes the last tag; otherwise left to the field      |
 *
 * A `Backspace` the keyboard repeats while the key is held down removes no tag: holding the key
 * clears the text and stops there. The next fresh press removes the last tag.
 *
 * `Enter` is consumed even with nothing to add, as in `Combobox`, so a surrounding form is not
 * submitted by a press that meant to add a tag. A key held with `Ctrl` or `Meta` is never ours:
 * `Ctrl`+`Enter` still reaches the form.
 *
 * @param event The key press, or anything shaped like one.
 * @param state The list's state before the press.
 * @param count How many suggestions are on screen.
 * @param text The input's text before the press.
 * @returns The action, or `undefined` for a key the field leaves to the browser.
 */
export function tagInputKeyAction(
  event: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey"> & {
    shiftKey?: boolean
    repeat?: boolean
    isComposing?: boolean
    keyCode?: number
  },
  state: ComboboxState,
  count: number,
  text: string,
): TagInputKeyAction | undefined {
  // An input method confirms or cancels a word with Enter and Escape; the word is not finished.
  if (isImeKeyPress({ isComposing: event.isComposing === true, keyCode: event.keyCode ?? 0 })) {
    return undefined
  }
  if (event.ctrlKey || event.metaKey) return undefined
  const closed: ComboboxState = { activeIndex: -1, isOpen: false }
  const none = { pick: -1, commit: false, removeLast: false, stopPropagation: false }
  if (event.key === "," && !event.altKey) {
    return { ...none, state: closed, preventDefault: true, commit: true }
  }
  if (event.key === "Backspace" && !event.altKey) {
    if (text !== "" || event.repeat) return undefined
    return { ...none, state, preventDefault: true, removeLast: true }
  }
  const key = comboboxKey(event)
  if (key === undefined) return undefined
  const action = comboboxKeyAction(key, state, count)
  if (key === "Enter") {
    return {
      ...none,
      state: closed,
      preventDefault: true,
      pick: action.select,
      commit: action.select < 0,
    }
  }
  return {
    ...none,
    state: action.state,
    preventDefault: action.preventDefault,
    stopPropagation: action.stopPropagation,
  }
}

export interface TagInputProps {
  /** The chosen tags, in order. */
  value: readonly string[]
  /** Called with the whole new list after a tag is added or removed. */
  onChange: (value: string[]) => void
  /** Tags to offer while typing. Ones already chosen are hidden. */
  suggestions?: readonly string[]
  /**
   * `id` of the text field, and the base of the listbox and option ids. Pass one when a `Field` or
   * your own `<label for>` points at it; without it a `useId()` value is used.
   */
  id?: string
  /**
   * Visible label above the field. Nested inside `Field`, leave it out: `Field` renders the label
   * and points it at `id`.
   *
   * @deprecated Wrap `TagInput` in `Field` and pass `label` to `Field`. Removed in the next major.
   */
  label?: ComponentChildren
  /** Accessible name of the field when there is no visible label at all. */
  ariaLabel?: string
  /** Shown in the empty text field. English default, `"Add a tag…"`. */
  placeholder?: string
  /** Disables typing and every remove button. */
  disabled?: boolean
  /**
   * Message under the field, which also marks it invalid. Nested inside `Field`, pass the error to
   * `Field` instead: it renders the message and marks this field through `aria-invalid`.
   *
   * @deprecated Wrap `TagInput` in `Field` and pass `error` to `Field`. Removed in the next major.
   */
  error?: string | null
  /** Set by `Field`'s wiring; your own ids to describe the field by are kept beside it. */
  "aria-describedby"?: string
  /** Set by `Field` while it carries an error. Either this or `error` marks the field invalid. */
  "aria-invalid"?: boolean | string
  /**
   * At least one tag is needed: with none, the browser refuses the form's submit and shows
   * `requiredMessage`, and a screen reader hears "required". Not the native attribute, which would
   * look at the text field: that is empty whenever the tags are chips. `Field` sets it from its own
   * `required`.
   */
  required?: boolean
  /** What the browser shows on a submit with no tag. English default, `"Add at least one tag"`. */
  requiredMessage?: string
  /** Name of a chip's remove button. English default, `"Remove tag work"`. */
  removeLabel?: (tag: string) => string
  /** Name of the list of chips. English default, `"Tags"`. */
  tagsLabel?: string
  /** Name of the suggestion list. English default, `"Suggestions"`. */
  suggestionsLabel?: string
  /** Announced after a tag is added. English default, `"Added tag work"`. */
  addedMessage?: (tag: string) => string
  /** Announced after a tag is removed. English default, `"Removed tag work"`. */
  removedMessage?: (tag: string) => string
  /** Announced when a typed tag is already in the list. English default, `"work is already added"`. */
  duplicateMessage?: (tag: string) => string
  /** Utilities for the wrapper, appended to its own and merged with none of them. */
  class?: string
}

const fieldClasses =
  "flex min-h-12 w-full flex-wrap items-center gap-1 rounded-primary border bg-surface p-1 focus-within:outline-2 focus-within:-outline-offset-3 focus-within:outline-(--color-ring,var(--color-accent-900))"
const chipClasses =
  "inline-flex min-w-0 max-w-full items-center rounded-full bg-selected-soft ps-3 text-sm text-selected"
const removeClasses =
  "inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-selected-soft-hover focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus disabled:cursor-not-allowed"
const inputClasses =
  "h-11 min-w-32 flex-1 bg-transparent px-2 text-foreground focus:outline-hidden placeholder:text-placeholder disabled:cursor-not-allowed"

/** The English words of `TagInput`, each one a prop of its own. */
const TAG_INPUT_LABELS: Required<
  Pick<
    TagInputProps,
    | "placeholder"
    | "requiredMessage"
    | "removeLabel"
    | "tagsLabel"
    | "suggestionsLabel"
    | "addedMessage"
    | "removedMessage"
    | "duplicateMessage"
  >
> = {
  placeholder: "Add a tag…",
  requiredMessage: "Add at least one tag",
  removeLabel: (tag) => `Remove tag ${tag}`,
  tagsLabel: "Tags",
  suggestionsLabel: "Suggestions",
  addedMessage: (tag) => `Added tag ${tag}`,
  removedMessage: (tag) => `Removed tag ${tag}`,
  duplicateMessage: (tag) => `${tag} is already added`,
}

/**
 * A text field that collects several tags: type one and press Enter or a comma, or pick one of the
 * suggestions; each tag shows as a chip with its own remove button.
 *
 * The suggestion list is `Combobox`'s: `role="combobox"` on the input with `aria-expanded`,
 * `aria-controls` and `aria-activedescendant`, a `role="listbox"` popup, the same option rows and
 * the same arrow keys ({@link tagInputKeyAction}). Typing does not highlight a suggestion, unlike
 * `Combobox`: here Enter adds what was typed unless an arrow key chose a suggestion first, because a
 * new tag is a normal answer rather than a miss.
 *
 * Tags are trimmed and kept once, compared without regard to case ({@link addTags}). Text left in
 * the field is committed as a tag when focus leaves the text field outside the control or the
 * surrounding form submits. Backspace in the empty field removes the last chip. Every remove button is named
 * `"Remove tag <name>"` and is 44 px square, and after a removal focus goes back to the text field,
 * so the keyboard is never left on a button that no longer exists. Each addition and removal is
 * announced through one polite live region rendered with the field.
 *
 * It has no `name` and posts nothing in a form: read its value from the caller's own state, not
 * from the form's data.
 *
 * ```tsx
 * <Field id="tags" label="Tags">
 *   <TagInput value={tags.value} onChange={(next) => tags.value = next} suggestions={used} />
 * </Field>
 * ```
 */
export function TagInput({
  value,
  onChange,
  suggestions = [],
  id: callerId,
  label,
  ariaLabel,
  placeholder: placeholderProp,
  disabled = false,
  error,
  "aria-describedby": callerDescribedBy,
  "aria-invalid": callerInvalid,
  required = false,
  requiredMessage: requiredMessageProp,
  removeLabel: removeLabelProp,
  tagsLabel: tagsLabelProp,
  suggestionsLabel: suggestionsLabelProp,
  addedMessage: addedMessageProp,
  removedMessage: removedMessageProp,
  duplicateMessage: duplicateMessageProp,
  class: className,
}: TagInputProps): JSX.Element {
  const {
    placeholder,
    requiredMessage,
    removeLabel,
    tagsLabel,
    suggestionsLabel,
    addedMessage,
    removedMessage,
    duplicateMessage,
  } = useLabels(
    "TagInput",
    TAG_INPUT_LABELS,
    {
      placeholder: placeholderProp,
      requiredMessage: requiredMessageProp,
      removeLabel: removeLabelProp,
      tagsLabel: tagsLabelProp,
      suggestionsLabel: suggestionsLabelProp,
      addedMessage: addedMessageProp,
      removedMessage: removedMessageProp,
      duplicateMessage: duplicateMessageProp,
    },
    {
      removeLabel: ["tag"],
      addedMessage: ["tag"],
      removedMessage: ["tag"],
      duplicateMessage: ["tag"],
    },
  )
  const generatedId = useId()
  const id = callerId ?? generatedId
  const rootRef = useRef<HTMLDivElement>(null)
  const fieldRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  /** Always points at the latest `commitDraft` for the capture-phase form `submit` listener. */
  const commitDraftRef = useRef<() => void>(() => {})
  /** True while a pointer button is pressed so blur defers committing until after `click`. */
  const pointerDown = useRef(false)
  /** Set when blur deferred a draft commit behind an active pointer press. */
  const pendingBlurCommit = useRef(false)
  /** Macrotask timer scheduled on `mouseup`/`pointercancel` so `click` fires before committing. */
  const blurCommitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const draft = useSignal("")
  const isOpen = useSignal(false)
  const autoOpensUp = useSignal(false)
  const activeIndex = useSignal(-1)
  const announcement = useSignal("")

  const clearPendingBlurCommit = () => {
    pendingBlurCommit.current = false
    clearTimeout(blurCommitTimer.current)
    blurCommitTimer.current = undefined
  }

  // While an input method composes, the suggestions stay those of the text from before it began.
  const query = useComposedQuery(inputRef, draft.value, (text) => onTyped(text))
  const visible = tagSuggestions(suggestions, value, query)
  const shown = isOpen.value && visible.length > 0 && !disabled
  const active = activeIndex.value >= visible.length ? -1 : activeIndex.value
  const listboxId = comboboxListboxId(id)
  const message = typeof error === "string" && error.length > 0 ? error : undefined
  const errorId = message === undefined ? undefined : `${id}-error`
  const describedBy = [callerDescribedBy, errorId].filter(Boolean).join(" ") || undefined
  const invalid = message !== undefined || callerInvalid === true || callerInvalid === "true"
  const missing = isTagInputMissing(required, value.length, draft.value)

  const syncValidity = (tagCount: number, text: string) => {
    inputRef.current?.setCustomValidity(
      isTagInputMissing(required, tagCount, text) ? requiredMessage : "",
    )
  }

  // The browser's own validation carries the rule, as it does for a native `required`: while a
  // required field holds no tag and no non-blank draft, the form does not submit and the browser
  // shows the message.
  useEffect(() => {
    inputRef.current?.setCustomValidity(missing ? requiredMessage : "")
  }, [missing, requiredMessage])

  useEffect(() => {
    // Text typed before the bundle ran is in the field but not in the draft: Preact keeps a field's
    // value while hydrating and fires no `input` event for it.
    const typed = inputRef.current?.value ?? ""
    if (typed !== "" && draft.value === "") {
      draft.value = typed
      syncValidity(value.length, typed)
    }

    // Commit uncommitted draft text in the capture phase so form submit handlers (e.g. via
    // `form.requestSubmit()` or `Ctrl+Enter` while focused) see the committed tag and empty input.
    const form = inputRef.current?.form
    const onFormSubmit = () => commitDraftRef.current()
    form?.addEventListener("submit", onFormSubmit, true)

    // Track active presses in the capture phase via `mousedown`/`mouseup` (not `pointerdown`/
    // `pointerup`, which finish before synthetic `mousedown`/`blur` on touchscreens) so blur caused
    // by pressing or tapping a button outside the control defers committing until after `click`.
    const onPointerDown = () => {
      pointerDown.current = true
    }
    const onPointerEnd = () => {
      pointerDown.current = false
      if (!pendingBlurCommit.current) return
      clearTimeout(blurCommitTimer.current)
      blurCommitTimer.current = setTimeout(() => {
        if (pendingBlurCommit.current) commitDraftRef.current()
      }, 0)
    }
    const pointerEndEvents = ["mouseup", "pointercancel"] as const
    globalThis.addEventListener("mousedown", onPointerDown, true)
    for (const type of pointerEndEvents) globalThis.addEventListener(type, onPointerEnd, true)
    return () => {
      form?.removeEventListener("submit", onFormSubmit, true)
      globalThis.removeEventListener("mousedown", onPointerDown, true)
      for (const type of pointerEndEvents) globalThis.removeEventListener(type, onPointerEnd, true)
      clearPendingBlurCommit()
    }
  }, [])

  useDismiss(rootRef, isOpen.value, () => close())

  // Measured before the browser paints the opened list, so an upward list is never drawn downward
  // first.
  useLayoutEffect(() => {
    if (!shown) {
      autoOpensUp.value = false
      listRef.current?.removeAttribute("data-opens-up")
      return
    }
    const field = fieldRef.current
    const list = listRef.current
    if (!field || !list) {
      autoOpensUp.value = false
      return
    }
    const up = dropdownOpensUp(
      field.getBoundingClientRect(),
      list.offsetHeight,
      viewportBottom(),
    )
    autoOpensUp.value = up
    list.toggleAttribute("data-opens-up", up)
  }, [shown, visible.length])

  // Keep the highlighted suggestion on screen, as `Combobox` does.
  useEffect(() => {
    if (!shown || active < 0) return
    listRef.current?.children[active]?.scrollIntoView({ block: "nearest" })
  }, [shown, active])

  const close = () => {
    isOpen.value = false
    activeIndex.value = -1
  }

  const setDraft = (text: string) => {
    draft.value = text
    // Written to the field as well: when the draft does not change (`""` before a paste of `"a,"`
    // and after it), no render follows to put the field's text back in line with it.
    if (inputRef.current && inputRef.current.value !== text) inputRef.current.value = text
  }

  /** Follow a finished keystroke: add what a comma ended, and open the list, nothing highlighted. */
  const onTyped = (text: string) => {
    const split = splitTagText(text)
    const nextCount = split.tags.length > 0 ? add(split.tags) : value.length
    setDraft(split.rest)
    syncValidity(nextCount, split.rest)
    // The list follows the text, with nothing highlighted: Enter adds what was typed.
    isOpen.value = true
    activeIndex.value = -1
  }

  const add = (texts: readonly string[]): number => {
    const result = addTags(value, texts)
    if (result.added.length > 0) onChange([...result.tags])
    const said = [...result.added.map(addedMessage), ...result.duplicates.map(duplicateMessage)]
    if (said.length > 0) announce(said.join(". "))
    return result.tags.length
  }

  const commitTexts = (texts: readonly string[]) => {
    syncValidity(texts.length > 0 ? add(texts) : value.length, "")
    setDraft("")
  }

  /** Commit any text left in the field as tags (splitting commas for pre-hydrated text). */
  const commitDraft = () => {
    clearPendingBlurCommit()
    if (disabled || draft.value === "") return
    commitTexts(draftToTags(draft.value))
  }
  commitDraftRef.current = commitDraft

  /**
   * Say `text` in the live region. The same words twice in a row would leave the region's DOM as it
   * is, and a screen reader announces nothing; a trailing no-break space, added on every other
   * repeat, makes each one a change without changing what is read.
   */
  const announce = (text: string) => {
    announcement.value = announcement.value === text ? `${text}\u00a0` : text
  }

  const removeAt = (index: number) => {
    const tag = value[index]
    if (tag === undefined) return
    const next = value.filter((_, position) => position !== index)
    onChange(next)
    syncValidity(next.length, draft.value)
    announce(removedMessage(tag))
    if (inputRef.current && document.activeElement !== inputRef.current) {
      inputRef.current.focus()
    }
  }

  const open = () => {
    if (disabled) return
    isOpen.value = true
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    const action = tagInputKeyAction(
      event,
      // What is on screen, not the open flag: typing sets the flag even when nothing matches, and
      // Escape must not drop the typed text while no list is showing.
      { activeIndex: active, isOpen: shown },
      visible.length,
      draft.value,
    )
    if (action === undefined) return
    if (action.preventDefault) event.preventDefault()
    if (action.stopPropagation) event.stopPropagation()
    if (action.pick >= 0) {
      const picked = visible[action.pick]
      commitTexts(picked !== undefined ? [picked] : [])
    } else if (action.commit) {
      commitTexts([draft.value])
    } else if (action.removeLast) {
      removeAt(value.length - 1)
    } else if (!action.state.isOpen && shown) {
      // Closing drops the query with the list, as in `Combobox`.
      setDraft("")
      syncValidity(value.length, "")
    }
    isOpen.value = action.state.isOpen
    activeIndex.value = action.state.activeIndex
  }

  return (
    <div class={join("relative", className)} ref={rootRef}>
      {label !== undefined && label !== null && (
        <label for={id} class={join("pc-label mb-2 block", disabled && "opacity-50")}>
          {label}
        </label>
      )}
      <div class="relative">
        <div
          ref={fieldRef}
          class={join(
            fieldClasses,
            invalid ? "border-danger" : "border-strong",
            disabled && "opacity-50",
          )}
          // A press on the field's empty space or on a chip's text puts the caret in the text field
          // and opens the suggestions, as a click inside a plain input would; a chip's remove button
          // leaves them closed.
          onMouseDown={(event) => {
            const target = event.target as Element
            if (target === inputRef.current || target.closest("button") !== null) return
            event.preventDefault()
            inputRef.current?.focus()
          }}
          onClick={(event) => {
            if ((event.target as Element).closest("button") !== null) return
            open()
          }}
        >
          {value.length > 0 && (
            <ul
              aria-label={tagsLabel}
              // A disabled field is dimmed as a whole; this tells assistive technology, and a
              // contrast scan, that its chips are inactive and not merely faint.
              aria-disabled={disabled ? "true" : undefined}
              class="flex min-w-0 max-w-full flex-wrap gap-1"
            >
              {value.map((tag, index) => (
                <li key={`${index}-${tag}`} class={chipClasses}>
                  <span class="truncate">{tag}</span>
                  <button
                    type="button"
                    class={removeClasses}
                    aria-label={removeLabel(tag)}
                    disabled={disabled}
                    // Focus stays in the text field: the button is about to disappear.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => removeAt(index)}
                  >
                    <IconXMark class="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <input
            ref={inputRef}
            id={id}
            class={inputClasses}
            type="text"
            role="combobox"
            value={draft.value}
            placeholder={placeholder}
            disabled={disabled}
            aria-label={ariaLabel}
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            aria-required={required || undefined}
            aria-expanded={shown}
            aria-controls={listboxId}
            aria-activedescendant={activeDescendant(id, { activeIndex: active, isOpen: shown })}
            aria-autocomplete="list"
            autocomplete="off"
            onInput={(event) => {
              const text = event.currentTarget.value
              // A step of a word an input method is still building is only shown: no comma ends a
              // tag and the list does not move until the composition ends.
              if (isComposingInput(event)) {
                draft.value = text
                syncValidity(value.length, text)
              } else {
                onTyped(text)
              }
            }}
            // Focus alone opens nothing, whatever moved it (matching `Combobox`): Tab, a removal
            // returning focus, or a form's code focusing an invalid field after a refused save. A
            // click, typing, or an arrow key opens the list.
            onFocus={clearPendingBlurCommit}
            onKeyDown={handleKeyDown}
            onBlur={(event) => {
              const related = event.relatedTarget as Node | null
              const leavesControl = leavesTagInput(rootRef.current, related)
              const action = blurDraftAction(
                leavesControl,
                document.activeElement === event.currentTarget,
                pointerDown.current,
              )
              if (leavesControl || leavesCombobox(event.currentTarget, related)) close()
              if (action === "commit") {
                commitDraft()
              } else if (action === "defer") {
                // Blank or comma-only drafts add no chip and cannot shift the layout, so clear them
                // now rather than deferring past a required-form `invalid` refocus that cancels it.
                if (draftToTags(draft.value).length === 0) commitDraft()
                else pendingBlurCommit.current = true
              }
            }}
          />
        </div>
        <ul
          id={listboxId}
          ref={listRef}
          role="listbox"
          aria-label={suggestionsLabel}
          hidden={!shown}
          // Out of the Tab order. Chrome makes a box that scrolls a tab stop, so a list longer than
          // its `max-h-60` took the `Tab` meant for the next control. Focus stays on the input, as the
          // pattern wants.
          tabIndex={-1}
          data-opens-up={autoOpensUp.value || undefined}
          class={listboxClass(autoOpensUp.value)}
        >
          {visible.map((suggestion, index) => {
            const isActive = index === active
            return (
              <li
                key={suggestion}
                id={comboboxOptionId(id, index)}
                role="option"
                aria-selected={isActive}
                data-active={isActive || undefined}
                class={listboxOptionClass({ active: isActive, selected: false, disabled: false })}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  commitTexts([suggestion])
                  close()
                }}
              >
                {suggestion}
              </li>
            )
          })}
        </ul>
      </div>
      {message !== undefined && <p id={errorId} class={fieldErrorClass}>{message}</p>}
      <div role="status" aria-live="polite" aria-atomic="true" class="sr-only">
        {announcement.value}
      </div>
    </div>
  )
}
