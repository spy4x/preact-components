import type { JSX } from "preact"
import { IconCheck, IconXMark } from "@spy4x/preact-icons"
import { createButton } from "./button-base.tsx"
import { buttonClassesJoined } from "./button-classes.ts"
import type { HotkeyProps } from "./hotkeys.ts"
import { useLabels } from "./i18n.tsx"
import type { CopyPort } from "./copy-text.ts"

export { type CopyPort, copyText, DEFAULT_COPIED_FOR_MS } from "./copy-text.ts"

/** What a {@link CopyButton} shows: nothing yet, a copy that worked, or one that did not. */
export type CopyStatus = "idle" | "copied" | "failed"

/** Props of `CopyButton`. */
export interface CopyButtonProps extends
  Omit<
    JSX.ButtonHTMLAttributes<HTMLButtonElement>,
    "class" | "title" | "children" | "onClick" | "type"
  >,
  HotkeyProps {
  /**
   * What lands on the clipboard: a string, or a function called at click time for a value that is
   * only known then, such as the current contents of an input.
   */
  textToCopy: string | (() => string)
  /**
   * Visible text. Without it the button renders icon-only. While a confirmation is showing, the
   * text is replaced by `copiedLabel` or `failedLabel`.
   */
  text?: string
  /**
   * Visible text, under its old name; `text` wins when both are given. It is not the HTML `title`:
   * the button's `title` is `copyLabel`.
   *
   * @deprecated Use `text`. From the next major, `title` is the HTML `title` attribute.
   */
  title?: string
  /**
   * Look of a button with visible `text`: `"outline"` (the default) or `"primary"`, for a page
   * whose main action is the copy. A button without text stays icon-only.
   */
  variant?: "outline" | "primary"
  /**
   * Injected clipboard port, e.g. the host app's `clipboard.copy`. It reports a failure by
   * throwing, rejecting or returning `false`.
   *
   * Left out, the component uses `navigator.clipboard` and falls back to a hidden textarea plus
   * `execCommand("copy")` — `navigator.clipboard` is unavailable on insecure origins.
   */
  copy?: CopyPort
  /**
   * Tooltip, and the accessible name of an icon-only button. Defaults to `"Copy"`. A caller's own
   * `aria-label` names the button instead.
   */
  copyLabel?: string
  /** Shown and announced after a copy that worked. Defaults to `"Copied"`. */
  copiedLabel?: string
  /** Shown and announced after a copy that failed. Defaults to `"Couldn't copy"`. */
  failedLabel?: string
  /** Milliseconds a confirmation, of either kind, stays visible. Defaults to 1500. */
  copiedForMs?: number
  /** Runs first on every click, before the copy starts — for analytics, say. */
  onClick?: (event: JSX.TargetedMouseEvent<HTMLButtonElement>) => void
  /**
   * Utilities for the button, appended to its own and merged with none of them, so an island that
   * renders a `CopyButton` does not carry `tailwind-merge`. A caller's `px-8` lands beside the
   * button's `px-3` and the stylesheet's order decides: to replace one of the button's utilities,
   * mark the caller's important, as `px-8!`.
   */
  class?: string
}

/** {@link CopyButtonProps} plus the status, which `CopyButton` itself owns. */
export interface CopyButtonBodyProps extends Omit<CopyButtonProps, "copy" | "copiedForMs"> {
  /** What the button shows now. */
  status: CopyStatus
  /** Called on a press, after the caller's `onClick`. */
  onPress: () => void
}

/** The glyph for each status: a clipboard, a checkmark, a cross. */
function StatusIcon({ status, danger }: { status: CopyStatus; danger: string }): JSX.Element {
  if (status === "copied") return <IconCheck class="size-4" />
  if (status === "failed") return <IconXMark class={`size-4 ${danger}`.trim()} />
  return (
    <svg
      class="size-4 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  )
}

/**
 * `Button` with its classes composed by `join`: rendering `Button` itself would bring `cn`, and
 * with it `tailwind-merge`, into every island that renders a `CopyButton` (#1490).
 */
const JoinedButton = createButton(buttonClassesJoined)

/** The English words of `CopyButton`, each one a prop of its own. */
const COPY_BUTTON_LABELS: Required<
  Pick<CopyButtonBodyProps, "copyLabel" | "copiedLabel" | "failedLabel">
> = {
  copyLabel: "Copy",
  copiedLabel: "Copied",
  failedLabel: "Couldn't copy",
}

/**
 * The markup of `CopyButton`, with the status handed in.
 *
 * Kept out of the package's exports on purpose: it exists so a test can call it with each status —
 * `CopyButton` calls hooks, and a component that calls a hook cannot be invoked outside a render.
 *
 * The polite live region is a sibling of the button, not a child, so it never becomes part of the
 * button's accessible name. It is `sr-only`, which positions it absolutely, so it takes no place
 * in a flex or grid parent.
 *
 * @param props Labels, passthrough attributes and the status.
 * @returns The button and its live region.
 */
export function CopyButtonBody(
  {
    textToCopy: _textToCopy,
    text: visibleText,
    title,
    variant = "outline",
    copyLabel: copyLabelProp,
    copiedLabel: copiedLabelProp,
    failedLabel: failedLabelProp,
    onClick,
    class: className,
    status,
    onPress,
    "aria-label": ariaLabel,
    ...rest
  }: CopyButtonBodyProps,
): JSX.Element {
  const { copyLabel, copiedLabel, failedLabel } = useLabels(
    "CopyButton",
    COPY_BUTTON_LABELS,
    { copyLabel: copyLabelProp, copiedLabel: copiedLabelProp, failedLabel: failedLabelProp },
  )
  const message = status === "copied" ? copiedLabel : status === "failed" ? failedLabel : ""
  const text = visibleText ?? title
  // The danger colour has no contrast on the primary fill: there the cross alone marks a failure.
  const danger = text && variant === "primary" ? "" : "text-danger"
  return (
    <>
      <JoinedButton
        {...rest}
        type="button"
        variant={text ? variant : "icon"}
        class={className}
        title={copyLabel}
        aria-label={ariaLabel ?? (text ? undefined : copyLabel)}
        onClick={(event) => {
          onClick?.(event)
          onPress()
        }}
      >
        <StatusIcon status={status} danger={danger} />
        {text === undefined
          ? null
          : status === "failed"
          ? <span class={danger || undefined}>{failedLabel}</span>
          : message || text}
      </JoinedButton>
      <span role="status" aria-live="polite" class="sr-only">{message}</span>
    </>
  )
}
