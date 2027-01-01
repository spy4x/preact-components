import { useSignal } from "@preact/signals"
import { join } from "@spy4x/preact-cn/join"
import { IconChevronDown } from "@spy4x/preact-icons"
import type { ComponentChildren, JSX } from "preact"
import { useEffect, useId, useLayoutEffect, useRef } from "preact/hooks"
import { Badge } from "./badge.tsx"
import { Button, type ButtonProps } from "./button.tsx"
import { Field } from "./field.tsx"
import {
  ariaKeyShortcuts,
  hotkeyActionBinding,
  useApplePlatform,
  useHotkeyClick,
  useHotkeys,
} from "./hotkeys.ts"
import { useLabels } from "./i18n.tsx"
import { Textarea } from "./input.tsx"
import { KeyTooltip } from "./key-tooltip.tsx"

/** One answer a {@link DecisionCard} offers. */
export interface DecisionCardOption {
  /** Stable id, used as the option's key. */
  id: string
  /** The answer, as the button shows it. */
  label: string
  /** A muted line under the label, such as what choosing it leads to. */
  description?: string
  /** Puts the option first and marks it "Recommended" in text. Give it to one option at most. */
  recommended?: boolean
}

/** The words a {@link DecisionCard} shows. Every one has an English default. */
export interface DecisionCardLabels {
  /** Beside the recommended option's label. */
  recommended: string
  /** The toggle that unfolds a long context. */
  more: string
  /** The same toggle once the context is unfolded. */
  less: string
  /** The disclosure for a note, when the card has no `onSend`. */
  addNote: string
  /** The disclosure for a note or an own answer, when the card has options and `onSend`. */
  addNoteOrAnswer: string
  /** The textarea's label behind {@link DecisionCardLabels.addNote}. */
  note: string
  /** The textarea's label behind {@link DecisionCardLabels.addNoteOrAnswer}. */
  noteOrAnswer: string
  /** Sends the textarea's text instead of an option. */
  sendOwnAnswer: string
  /** The open textarea's label on a card without options. */
  answer: string
  /** Sends the open textarea's text on a card without options. */
  sendAnswer: string
  /** Calls `onDone`. */
  markDone: string
}

const DECISION_CARD_LABELS: DecisionCardLabels = {
  recommended: "Recommended",
  more: "More",
  less: "Less",
  addNote: "Add a note",
  addNoteOrAnswer: "Add a note or your own answer",
  note: "Note",
  noteOrAnswer: "Note or your own answer",
  sendOwnAnswer: "Send own answer",
  answer: "Your answer",
  sendAnswer: "Send answer",
  markDone: "Mark done",
}

/** The heading level of a {@link DecisionCard}'s question. */
export type DecisionCardHeadingLevel = 1 | 2 | 3 | 4 | 5 | 6

/** Where a tick-off {@link DecisionCard} places its "Add a note" and "Mark done" actions. */
export type DecisionCardActionsPlacement = "bottom" | "top"

export interface DecisionCardProps {
  /** The question, drawn as the card's heading. */
  title: string
  /** A quiet badge above the question that names the item's kind, such as "Decision". */
  kind?: string
  /** Where the item sits in the caller's queue, such as "Decision 1 of 36". */
  position?: ComponentChildren
  /** A muted line under the question, such as who asked and when. */
  meta?: ComponentChildren
  /** Plain text under the question, never read as HTML. Folded past 6 lines behind "More". */
  context?: string
  /**
   * The answers, one button each, all drawn alike. The recommended one comes first; none is
   * preselected. The first nine are pressed with `1` to `9`. Needs `onChoose`.
   */
  options?: readonly DecisionCardOption[]
  /** Called with the chosen option and the note's trimmed text (empty without one). */
  onChoose?: (option: DecisionCardOption, note: string) => void
  /**
   * Called with the trimmed text a person typed as their own answer. Without options the card shows
   * the answer field open; with options it sits behind "Add a note or your own answer".
   */
  onSend?: (text: string) => void
  /** Adds "Mark done", pressed with `e`, and is called with the note's trimmed text. */
  onDone?: (note: string) => void
  /**
   * Initial text for the note (or answer) field, read on mount. Give each item its own `key` so
   * switching mounts afresh. When non-empty, the note disclosure starts open.
   */
  defaultNote?: string
  /**
   * Called with the untrimmed note (or answer) text on every edit, including clearing to `""`, and
   * when text typed before hydration is picked up.
   */
  onNote?: (text: string) => void
  /**
   * A quiet line at the bottom, such as where an answer goes. A function gets the note's trimmed
   * text (the answer's on a card without options), reruns as the person types, and draws no line
   * when it returns a falsy value. The line is not a live region: typing announces nothing.
   */
  notice?: ComponentChildren | ((note: string) => ComponentChildren)
  /** Disables every action while the caller saves an answer. */
  pending?: boolean
  /** The question's heading level. Defaults to `2`; pass `1` when the card is the page. */
  headingLevel?: DecisionCardHeadingLevel
  /**
   * Moves focus to the question when the card mounts, so the next item is read and answered from
   * the keyboard. Give each item its own `key`, so the next one mounts afresh. Defaults to `false`.
   */
  autoFocus?: boolean
  /**
   * Whether `1` to `9`, `n`, `e` and `mod+enter` work. Defaults to `true`; pass `false` when the
   * reader turned single-key shortcuts off, or for a card that is not the one being answered.
   */
  hotkeys?: boolean
  /**
   * Where a tick-off card (no `options`, no `onSend`, with `onDone`) places "Add a note" and
   * "Mark done". `"top"` puts them on the first line beside `kind`/`position` so "Mark done" never
   * moves with text length or note state, while the opened note stays below the context. Defaults
   * to `"bottom"`.
   */
  actionsPlacement?: DecisionCardActionsPlacement
  /**
   * Milliseconds after mount during which answer callbacks (`onChoose`, `onSend`, `onDone`) ignore
   * clicks, taps and answer hotkeys (`1`–`9`, `e`, `mod+enter`), so a double-press cannot answer
   * an unread item. Controls stay enabled, and `n` and "More"/"Less" keep working. Defaults to `0`.
   */
  guardMs?: number
  /** Replaces any of the English words. */
  labels?: Partial<DecisionCardLabels>
  class?: string
}

/** How many options get a number key: `1` to `9`. */
const NUMBERED = 9

/** How many lines of context show before "More". */
const FOLDED_LINES = 6

/** Every option button's classes, so the recommended one can never look bigger or brighter. */
const OPTION_CLASS = "w-full min-h-11 justify-start! text-start"

/**
 * The quiet toggles' classes: a 44 px target on a phone, and pulled back by their padding so their
 * text lines up with the card's other text.
 */
const TOGGLE_CLASS = "-ms-3 self-start max-sm:min-h-11"

/** The button announces the shortcut itself, so its tooltip needs no second description. */
function DecisionButton(
  { hotkey, keyshortcuts, ...props }: ButtonProps,
): JSX.Element {
  const apple = useApplePlatform()
  const keys = props.disabled === true ? undefined : hotkey ?? keyshortcuts?.[0]
  // Button remounts when its hotkey appears. Bind here so focus cannot cancel a pending click.
  const ref = useHotkeyClick<HTMLButtonElement>(hotkey, { enabled: props.disabled !== true })
  return (
    <KeyTooltip keys={keys} apple={apple}>
      <Button {...props} ref={ref} aria-keyshortcuts={keys && ariaKeyShortcuts(keys, apple)} />
    </KeyTooltip>
  )
}

/** The toggles' chevron, turned over while what it opens is open. */
function Chevron({ open }: { open: boolean }): JSX.Element {
  return (
    <IconChevronDown
      class={join("size-4 motion-safe:transition-transform", open && "rotate-180")}
    />
  )
}

/** Keep the fold state when the card temporarily has no context to show. */
function DecisionContext(
  { context, contextId, words }: {
    context: string | undefined
    contextId: string
    words: DecisionCardLabels
  },
): JSX.Element | null {
  const contextBox = useRef<HTMLParagraphElement>(null)
  const folded = useSignal(true)
  const overflowing = useSignal((context ?? "").split("\n").length > FOLDED_LINES)

  // Hard line breaks are counted during render; a long line that wraps is measured before paint.
  useLayoutEffect(() => {
    const element = contextBox.current
    if (element === null || !folded.value) return
    const measure = () => {
      // An observer callback can still arrive after an unfold, with the whole text drawn.
      if (!folded.peek()) return
      overflowing.value = element.scrollHeight > element.clientHeight + 1
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [context, folded.value])

  if (context === undefined || context === "") return null
  return (
    <div class="flex flex-col gap-2">
      <p
        ref={contextBox}
        id={contextId}
        data-folded={folded.value ? "" : undefined}
        class={join(
          "text-sm whitespace-pre-line text-foreground [overflow-wrap:anywhere]",
          folded.value && "line-clamp-6",
        )}
      >
        {context}
      </p>
      {overflowing.value && (
        <Button
          variant="ghost"
          class={TOGGLE_CLASS}
          aria-expanded={!folded.value}
          aria-controls={contextId}
          onClick={() => folded.value = !folded.value}
        >
          {folded.value ? words.more : words.less}
          <Chevron open={!folded.value} />
        </Button>
      )}
    </div>
  )
}

/**
 * The options in the order a {@link DecisionCard} draws them: the recommended ones first, the rest
 * in the caller's order.
 */
function orderDecisionOptions(
  options: readonly DecisionCardOption[],
): DecisionCardOption[] {
  return [
    ...options.filter((option) => option.recommended === true),
    ...options.filter((option) => option.recommended !== true),
  ]
}

/**
 * One item of a queue a person answers: a decision with options, a question with an open answer,
 * or a to-do to mark done. The question takes focus when the card mounts with `autoFocus`; `1` to
 * `9` choose an option, `n` opens and focuses the note, `e` marks it done and `mod+enter` sends
 * the typed answer (or marks it done while the note is open without `onSend`). The keys match the
 * physical key, so they work on any layout, and do nothing in a field (except `mod+enter`) or with
 * a modifier.
 *
 * Pass `actionsPlacement="top"` on a tick-off card to keep "Add a note" and "Mark done" on the
 * first line, and `guardMs` to ignore accidental double-press answers briefly after mount.
 *
 * The card owns no queue, data or toast: the app wraps it (a `Modal` on a desktop, a page on a
 * phone), saves the answer through the ports and moves to the next item itself. It draws no
 * border, so it sits in a `Modal`, a `Card` or a page alike.
 *
 * @throws {Error} When `options` are given without `onChoose`, or the card has no action at all.
 */
export function DecisionCard(
  {
    title,
    kind,
    position,
    meta,
    context,
    options = [],
    onChoose,
    onSend,
    onDone,
    defaultNote = "",
    onNote,
    notice,
    pending = false,
    headingLevel = 2,
    autoFocus = false,
    hotkeys = true,
    actionsPlacement = "bottom",
    guardMs = 0,
    labels,
    class: className,
  }: DecisionCardProps,
): JSX.Element {
  const choosing = options.length > 0
  if (choosing && onChoose === undefined) {
    throw new Error("DecisionCard: `options` need `onChoose`")
  }
  if (!choosing && onSend === undefined && onDone === undefined) {
    throw new Error("DecisionCard: give it `options`, `onSend` or `onDone`")
  }
  const words = useLabels("DecisionCard", DECISION_CARD_LABELS, labels)
  const id = useId()
  const headingId = `${id}-title`
  const contextId = `${id}-context`
  const noteId = `${id}-note`
  const root = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const noteField = useRef<HTMLTextAreaElement>(null)
  const focusNote = useRef(false)

  // Without options and with `onSend`, the answer field is the card's main action, so it is open.
  const answering = !choosing && onSend !== undefined
  const topActions = actionsPlacement === "top" && !choosing && !answering && onDone !== undefined
  const guarded = useRef(guardMs > 0)
  const noteOpen = useSignal(answering || defaultNote !== "")
  const text = useSignal(defaultNote)
  const trimmed = text.value.trim()
  const noticeLine = typeof notice === "function" ? notice(trimmed) || undefined : notice
  const noticeId = noticeLine || noticeLine === 0 ? `${id}-notice` : undefined

  useEffect(() => {
    if (autoFocus) heading.current?.focus()
  }, [])

  useEffect(() => {
    if (!(guardMs > 0)) {
      guarded.current = false
      return
    }
    guarded.current = true
    const timer = setTimeout(() => {
      guarded.current = false
    }, guardMs)
    return () => clearTimeout(timer)
  }, [guardMs])

  useEffect(() => {
    const field = noteField.current
    if (field === null) return
    // Text typed before hydration is in the field, and no `input` event tells the signal.
    if (field.value !== text.peek()) {
      text.value = field.value
      onNote?.(field.value)
    }
    if (focusNote.current) {
      focusNote.current = false
      field.focus()
    }
  })

  useHotkeys(
    [hotkeyActionBinding("n", () => {
      focusNote.current = true
      if (noteOpen.value) noteField.current?.focus()
      else noteOpen.value = true
    }, () => root.current)],
    { enabled: hotkeys },
  )

  useHotkeys(
    onDone !== undefined && onSend === undefined
      ? [hotkeyActionBinding("mod+enter", () => {
        if (!guarded.current) onDone(text.peek().trim())
      }, () => root.current)]
      : [],
    {
      enabled: hotkeys && !pending && onDone !== undefined && onSend === undefined &&
        noteOpen.value,
    },
  )

  const Heading = `h${headingLevel}` as "h2"
  const noteLabel = answering
    ? words.answer
    : onSend !== undefined
    ? words.noteOrAnswer
    : words.note
  const sendKey = hotkeys ? "mod+enter" : undefined
  const noteToggle = !answering
    ? (
      <DecisionButton
        variant="ghost"
        class={topActions ? "max-sm:min-h-11" : TOGGLE_CLASS}
        aria-expanded={noteOpen.value}
        aria-controls={noteOpen.value ? noteId : undefined}
        keyshortcuts={hotkeys ? ["n"] : undefined}
        onClick={() => {
          focusNote.current = !noteOpen.value
          noteOpen.value = !noteOpen.value
        }}
      >
        {onSend !== undefined && choosing ? words.addNoteOrAnswer : words.addNote}
        <Chevron open={noteOpen.value} />
      </DecisionButton>
    )
    : undefined
  const markDoneButton = onDone !== undefined
    ? (
      <DecisionButton
        variant={choosing || onSend !== undefined ? "secondary" : "primary"}
        class="max-sm:min-h-11"
        disabled={pending}
        hotkey={hotkeys ? "e" : undefined}
        aria-describedby={noticeId}
        onClick={() => {
          if (!guarded.current) onDone(trimmed)
        }}
      >
        {words.markDone}
      </DecisionButton>
    )
    : undefined

  return (
    <section
      ref={root}
      aria-labelledby={headingId}
      class={join("flex flex-col gap-6", className)}
    >
      <header class="flex flex-col gap-2">
        {(kind !== undefined || position !== undefined || topActions) && (
          <div
            class={join(
              "flex flex-wrap items-center gap-2 text-sm text-muted",
              topActions && "justify-between",
            )}
          >
            {(kind !== undefined || position !== undefined) && (
              topActions
                ? (
                  <div class="flex flex-wrap items-center gap-2">
                    {kind !== undefined && <Badge text={kind} tone="neutral" />}
                    {position !== undefined && <span>{position}</span>}
                  </div>
                )
                : (
                  <>
                    {kind !== undefined && <Badge text={kind} tone="neutral" />}
                    {position !== undefined && <span>{position}</span>}
                  </>
                )
            )}
            {topActions && (
              <div class="ms-auto flex flex-wrap items-center gap-2">
                {noteToggle}
                {markDoneButton}
              </div>
            )}
          </div>
        )}
        <Heading
          ref={heading}
          id={headingId}
          tabIndex={-1}
          // A `Modal` that opens with the card moves focus by this attribute; a page, by the effect.
          autoFocus={autoFocus}
          class="rounded-sm text-lg font-medium text-balance text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus"
        >
          {title}
        </Heading>
        {meta !== undefined && <div class="text-sm text-muted">{meta}</div>}
      </header>

      <DecisionContext context={context} contextId={contextId} words={words} />

      {choosing && (
        <div role="group" aria-labelledby={headingId} class="flex flex-col gap-2">
          {orderDecisionOptions(options).map((option, index) => (
            <DecisionButton
              key={option.id}
              aria-describedby={noticeId}
              variant="outline"
              class={OPTION_CLASS}
              disabled={pending}
              hotkey={hotkeys && index < NUMBERED ? String(index + 1) : undefined}
              onClick={() => {
                if (!guarded.current) onChoose?.(option, trimmed)
              }}
            >
              <span class="flex min-w-0 flex-1 flex-col gap-1">
                <span class="flex flex-wrap items-baseline gap-2">
                  <span>{option.label}</span>
                  {option.recommended === true && (
                    <>
                      {" "}
                      <span class="text-xs font-normal text-muted">{words.recommended}</span>
                    </>
                  )}
                </span>
                {option.description !== undefined && (
                  <>
                    {" "}
                    <span class="text-sm font-normal text-muted">{option.description}</span>
                  </>
                )}
              </span>
            </DecisionButton>
          ))}
        </div>
      )}

      {(!topActions || noteOpen.value) && (
        <div class="flex flex-col gap-3">
          {!topActions && noteToggle}
          {noteOpen.value && (
            <Field id={noteId} label={noteLabel}>
              <Textarea
                ref={noteField}
                rows={3}
                // `defaultValue`, not `value`: Preact overwrites a hydrated `<textarea>`'s `value`
                // before effects run, dropping text typed or cleared before hydration.
                defaultValue={text.value}
                onInput={(event) => {
                  const next = event.currentTarget.value
                  text.value = next
                  onNote?.(next)
                }}
              />
            </Field>
          )}
          {(answering || (choosing && onSend !== undefined && noteOpen.value) ||
            (markDoneButton !== undefined && !topActions)) && (
            <div class="flex flex-wrap gap-2">
              {onSend !== undefined && (answering || noteOpen.value) && (
                <DecisionButton
                  variant={answering ? "primary" : "secondary"}
                  class="max-sm:min-h-11"
                  disabled={pending || trimmed === ""}
                  hotkey={sendKey}
                  aria-describedby={noticeId}
                  onClick={() => {
                    if (!guarded.current) onSend(trimmed)
                  }}
                >
                  {answering ? words.sendAnswer : words.sendOwnAnswer}
                </DecisionButton>
              )}
              {!topActions && markDoneButton}
            </div>
          )}
        </div>
      )}

      {noticeId && <p id={noticeId} class="text-xs text-muted">{noticeLine}</p>}
    </section>
  )
}
