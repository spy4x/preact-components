/**
 * The trigger `CommandPalette` draws for its `"button"`, `"field"` and `"icon"` shapes, on its own
 * so that `SiteSearch` draws the same element before its palette has loaded. Internal: not an
 * export of the package.
 */

import { join } from "@spy4x/preact-cn/join"
import { IconSearch } from "@spy4x/preact-icons"
import type { JSX, RefObject } from "preact"
import { useSignal } from "@preact/signals"
import { useEffect, useRef } from "preact/hooks"
import { HotkeyHint } from "./hotkey-hint.tsx"
import type { KbdLabels } from "./kbd-keys.tsx"
import { TooltipCore } from "./tooltip-core.tsx"

/** The trigger's English name and visible text: `CommandPalette`'s `placeholder` default. */
export const PALETTE_PLACEHOLDER = "Search…"

/** Props of {@link PaletteTrigger}. */
export interface PaletteTriggerProps {
  /** The trigger's shape; see `CommandPalette`'s `trigger`. */
  shape: "button" | "field" | "icon"
  /** The visible text and the accessible name. */
  placeholder: string
  /** The hotkey the hint shows, or `undefined` for none. */
  hotkey: string | undefined
  /** The button's `aria-keyshortcuts`. */
  shortcuts: string | undefined
  /** Whether the hint shows Apple's key faces. */
  apple: boolean
  /** The words the hint shows for a key. */
  kbdLabels?: Partial<KbdLabels>
  /** The palette's `data-e2e`; the trigger gets it with `-open`. */
  dataE2E?: string
  /** Extra classes, appended after the trigger's own. */
  class?: string
  /** Until hydration the trigger is a link to this address; see `CommandPalette`'s `triggerHref`. */
  href?: string
  /** Renders the busy icon while an explicit open waits for the palette; also sets `aria-busy`. */
  busyIcon?: (className: string) => JSX.Element
  /** The button's ref, for the focus that goes back to it. */
  button: RefObject<HTMLButtonElement>
  /** Opens the palette. */
  onClick: () => void
  /** Keys pressed on the focused button. */
  onKeyDown: (event: JSX.TargetedKeyboardEvent<HTMLButtonElement>) => void
}

/**
 * The key a printable keystroke on a focused field-shaped trigger types into the palette, or
 * `undefined` when the keystroke is not one: a chord, a space (it presses the button), a key still
 * composing, or one of `hotkeys` (it opens the palette the hotkey's way).
 */
export function typedKey(
  event: KeyboardEvent,
  hotkeys: readonly string[],
): string | undefined {
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return undefined
  if ([...event.key].length !== 1 || event.key === " " || hotkeys.includes(event.key)) {
    return undefined
  }
  return event.key
}

/** What a key pressed while a palette loads should do to the pending open. */
export type PendingKey =
  | { kind: "ignore" }
  | { kind: "cancel" }
  | { kind: "keep" }
  | { kind: "query"; query: string }

/**
 * Decides how a page-wide keydown updates a pending palette open: IME composition is ignored,
 * Enter (any modifier) is kept without modifying the query, Escape cancels, Backspace drops the
 * last Unicode code point, space and printable keys append, and everything else is ignored.
 */
export function pendingKey(
  query: string | undefined,
  event: KeyboardEvent,
  hotkeys: readonly string[],
): PendingKey {
  if (event.isComposing) return { kind: "ignore" }
  if (event.key === "Enter") return { kind: "keep" }
  const plain = !event.ctrlKey && !event.metaKey && !event.altKey
  if (plain && event.key === "Escape") return { kind: "cancel" }
  const before = query ?? ""
  if (plain && event.key === "Backspace") {
    return { kind: "query", query: [...before].slice(0, -1).join("") }
  }
  const typed = plain && event.key === " " ? " " : typedKey(event, hotkeys)
  return typed === undefined ? { kind: "ignore" } : { kind: "query", query: before + typed }
}

/**
 * A palette's trigger: a link to `href` until hydration, then the button, and for the `"icon"`
 * shape the house tooltip around it.
 *
 * @param props See {@link PaletteTriggerProps}.
 */
export function PaletteTrigger(props: PaletteTriggerProps): JSX.Element {
  const { shape, placeholder, hotkey, apple, kbdLabels, dataE2E } = props
  const field = shape === "field"
  const iconOnly = shape === "icon"
  // The link the trigger is until hydration, under `href`.
  const link = useRef<HTMLAnchorElement>(null)
  const hydrated = useSignal(false)

  useEffect(() => {
    // The link becomes the button; focus on the link moves to the button with it.
    if (link.current === null) return
    const focused = document.activeElement === link.current
    hydrated.value = true
    if (focused) requestAnimationFrame(() => props.button.current?.focus())
  }, [])

  const triggerClass = join(
    field
      // A field-shaped button at every width, as wide as its container.
      ? "flex h-9 w-full items-center gap-2 rounded-lg border border-subtle bg-surface px-3 text-sm text-muted hover:border-control hover:text-foreground max-sm:min-h-11"
      : iconOnly
      // An icon button at every width: 36 px square, 44 px on a phone. Its own cursor, so it does
      // not take the tooltip wrapper's help cursor.
      ? "flex size-9 shrink-0 cursor-default items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-foreground max-sm:min-h-11 max-sm:min-w-11"
      // An icon button on a phone; a field-shaped button with its placeholder and hotkey from `sm`.
      : "flex h-9 items-center gap-2 rounded-lg border border-transparent px-2 text-sm text-muted hover:text-foreground max-sm:min-h-11 max-sm:min-w-11 max-sm:justify-center sm:w-56 sm:border-subtle sm:bg-surface sm:px-3 sm:hover:border-control lg:w-72",
    // The library's focus ring, as on the chips, never the browser's outline; a phone gets a
    // 44 px touch target either way.
    "focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden",
    props.class,
  )
  // The same inside for the button and for the link it is until hydration.
  const iconClass = field ? "size-4 shrink-0" : iconOnly ? "size-5" : "size-5 shrink-0 sm:size-4"
  const triggerBody = (
    <>
      {props.busyIcon ? props.busyIcon(iconClass) : <IconSearch class={iconClass} />}
      {!iconOnly && (
        <span
          class={field
            ? "min-w-0 flex-1 truncate text-start"
            // Read on a phone too, where only the magnifier shows: the words are its name.
            : "flex-1 text-start max-sm:sr-only"}
        >
          {placeholder}
        </span>
      )}
      {hotkey !== undefined && !iconOnly && (
        // The hint is a button hotkey's own, which shows only for a fine pointer; the wrapper
        // also keeps it off the icon-only trigger a narrow screen gets.
        <span class={field ? "contents" : "hidden sm:contents"}>
          <HotkeyHint keys={hotkey} apple={apple} labels={kbdLabels} />
        </span>
      )}
    </>
  )

  // A link to `href` until hydration, then the button. Only the magnifier needs `aria-label`: the
  // others are named by their words, and a label leaving out the hint beside them would not match
  // what a reader sees.
  const label = iconOnly ? placeholder : undefined
  const asLink = props.href !== undefined && !hydrated.value
  const own = asLink
    ? (
      <a
        ref={link}
        href={props.href}
        aria-label={label}
        data-e2e={dataE2E === undefined ? undefined : `${dataE2E}-open`}
        class={triggerClass}
      >
        {triggerBody}
      </a>
    )
    : (
      <button
        ref={props.button}
        type="button"
        onClick={props.onClick}
        onKeyDown={props.onKeyDown}
        aria-haspopup="dialog"
        aria-busy={props.busyIcon ? "true" : undefined}
        aria-label={label}
        aria-keyshortcuts={props.shortcuts}
        data-e2e={dataE2E === undefined ? undefined : `${dataE2E}-open`}
        class={triggerClass}
      >
        {triggerBody}
      </button>
    )
  if (!iconOnly) return own
  return (
    // The magnifier alone gets the house tooltip, its name and hotkey, below it since a header
    // holds it. `join`, not `cn`, keeps tailwind-merge out of the bundle. Seen, not heard: the
    // control already has that name and `aria-keyshortcuts`, so the group gets no `ariaLabel`,
    // which also leaves the control without a description, and a screen reader says the name once.
    <TooltipCore
      merge={join}
      content={
        <span class="inline-flex items-center gap-2 whitespace-nowrap">
          {placeholder}
          {hotkey !== undefined && <HotkeyHint keys={hotkey} apple={apple} labels={kbdLabels} />}
        </span>
      }
      focusable={false}
      placement="bottom"
      class="w-fit shrink-0"
    >
      {own}
    </TooltipCore>
  )
}
