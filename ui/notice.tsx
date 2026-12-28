import { cn } from "@spy4x/preact-cn"
import {
  IconAlertTriangle,
  IconCheckCircle,
  IconExclamationCircle,
  IconInformationCircle,
  IconXMark,
} from "@spy4x/preact-icons"
import type { ComponentChildren, JSX } from "preact"
import { TOUCH_TARGET } from "./touch-target.ts"
import { useLabels } from "./i18n.tsx"

/**
 * What a {@link Notice} is about: news (`info`), something to act on soon (`warning`), a success,
 * or a failure the reader must act on now (`danger`).
 */
export type NoticeTone = "info" | "warning" | "success" | "danger"

export interface NoticeProps
  extends Omit<JSX.HTMLAttributes<HTMLDivElement>, "title" | "role" | "class" | "icon"> {
  /** Defaults to `"info"`. Sets the border, the tint and the glyph. */
  tone?: NoticeTone
  /** The first line, in a heavier weight. Not a heading, so a banner leaves the outline alone. */
  title?: string
  /** The body under the title: a sentence, or richer markup such as a paragraph with a link. */
  children?: ComponentChildren
  /** A caller-owned control (`Button`, link, form): under the text on a phone, beside it from `sm`. */
  action?: ComponentChildren
  /**
   * Renders `role="alert"` instead of the default `role="status"`. Screen readers announce an alert
   * even when it appears together with its text, so use this for a notice that appears while the
   * reader is on the page and must be heard. A status notice that mounts with its text, such as a
   * server-rendered one, is often not announced at all; the reader finds it while reading the page.
   * For a polite status notice that appears later, pass `keepRegion` so the region is already in
   * the page.
   */
  urgent?: boolean
  /**
   * `false` renders no live region at all: for a notice that is part of the page rather than news,
   * such as standing instructions drawn once data arrives, which a screen reader should find while
   * reading, not hear read out uninvited. Defaults to `true`. `urgent` wins over it.
   */
  live?: boolean
  /**
   * Keeps the live region mounted as an empty `sr-only` `<div>` (with its `role`, `aria-live` and
   * `aria-atomic`) when title, body and action are all empty, so a notice that appears later
   * arrives inside a region that was already in the page and screen readers announce it. Defaults
   * to `false`, which returns `null` when empty. Has no effect when `live` is `false` and `urgent`
   * is `false`, since there is no live region to keep. While empty it renders no glyph, action,
   * close button, tone classes or caller `class`; other attributes such as `id` and `data-*` still
   * land on the root.
   */
  keepRegion?: boolean
  /**
   * Draws a close button in the top corner at the inline end and calls this when it is pressed. The
   * caller hides the notice (and remembers that it did, when it should stay hidden) and moves focus
   * on, for example with `useFocusAfterRemoval`; the component keeps no state of its own. Omitted,
   * no close button is drawn.
   */
  onDismiss?: () => void
  /** The close button's accessible name. Defaults to `"Dismiss"`. */
  dismissLabel?: string
  class?: string
}

/**
 * Each tone draws from its theme tokens: the border from the tone's text colour (`--color-info`,
 * `--color-warning`, `--color-success`, `--color-danger`), the background from its soft tint
 * (`--color-info-soft`, …), so an app that repaints them sees the panel follow, in both palettes.
 * The text stays `text-foreground`, which reads at 4.5:1 or better on every tint; the tone's
 * colour is on the border and the glyph only.
 */
const toneClasses: Record<NoticeTone, string> = {
  info: "border-info bg-info-soft",
  warning: "border-warning bg-warning-soft",
  success: "border-success bg-success-soft",
  danger: "border-danger bg-danger-soft",
}

const glyphClasses: Record<NoticeTone, string> = {
  info: "size-5 text-info",
  warning: "size-5 text-warning",
  success: "size-5 text-success",
  danger: "size-5 text-danger",
}

/**
 * A glyph per tone, so the tone does not rest on colour alone. Hidden from assistive tech: the
 * notice's words say what it is about.
 */
function Glyph({ tone }: { tone: NoticeTone }): JSX.Element {
  const className = glyphClasses[tone]
  if (tone === "warning") return <IconAlertTriangle class={className} />
  if (tone === "success") return <IconCheckCircle class={className} />
  if (tone === "danger") return <IconExclamationCircle class={className} />
  return <IconInformationCircle class={className} />
}

/**
 * Whether children render nothing: `undefined`, `null`, a boolean, `""`, or an array (an empty
 * `.map()`, say) holding only such values.
 */
function isEmpty(children: ComponentChildren): boolean {
  if (Array.isArray(children)) return children.every(isEmpty)
  return children === undefined || children === null || typeof children === "boolean" ||
    children === ""
}

/** The English words of `Notice`, each one a prop of its own. */
const NOTICE_LABELS: Required<Pick<NoticeProps, "dismissLabel">> = {
  dismissLabel: "Dismiss",
}

/**
 * A banner for a page-wide message: a trial that ends soon, a change that was saved, or, with
 * `tone="danger"`, a failure the reader must act on, such as a payment that failed.
 *
 * Which component for a failure: a page-wide failure the reader must act on (a payment failed)
 * is a `Notice` with `tone="danger"`; content that failed to load is an `ErrorState`, shown in
 * its place.
 *
 * Every string is a prop: the component owns layout and tone, never copy. With no title, no body
 * and no action it renders `null` by default, so a caller can pass a possibly-empty notice
 * straight through; pass `keepRegion` to keep the empty live region in the page (unless `live` is
 * `false` and `urgent` is `false`) so a notice that appears later is announced. Any other
 * attribute, such as `id` or `data-*`, lands on the root.
 *
 * @param props Tone, slots and caller attributes, see {@link NoticeProps}.
 * @returns The banner, an empty `sr-only` live region when empty with `keepRegion` and a role, or
 * `null` otherwise.
 */
export function Notice(
  {
    tone = "info",
    title,
    children,
    action,
    urgent = false,
    live = true,
    keepRegion = false,
    onDismiss,
    dismissLabel: dismissLabelProp,
    class: className,
    ...rest
  }: NoticeProps,
): JSX.Element | null {
  const { dismissLabel } = useLabels(
    "Notice",
    NOTICE_LABELS,
    { dismissLabel: dismissLabelProp },
  )
  const hasBody = !isEmpty(children)
  const hasAction = !isEmpty(action)
  const hasText = Boolean(title) || hasBody
  const empty = !hasText && !hasAction
  const role = urgent ? "alert" : live ? "status" : undefined
  if (empty && (!keepRegion || !role)) return null

  return (
    <div
      {...rest}
      role={role}
      aria-live={role === "alert" ? "assertive" : role === "status" ? "polite" : undefined}
      aria-atomic={role ? "true" : undefined}
      class={empty ? "sr-only" : cn(
        "flex flex-col gap-3 rounded-lg border p-4 text-sm text-foreground sm:flex-row sm:items-start",
        toneClasses[tone],
        onDismiss && "relative pe-12",
        className,
      )}
    >
      {empty ? null : (
        <>
          {hasText
            ? (
              <>
                {
                  // With text, the glyph and the text travel together. Below `sm` the root is a
                  // column, so the action sits under them; from `sm` up it is a row with the action
                  // at its end, and the group is centred on it: a one-line body lines up with the
                  // middle of a taller action, while a body taller than the action sets the row's
                  // height, so the action stays at the top.
                }
                <div class="flex min-w-0 flex-1 items-start gap-3 sm:self-center">
                  <Glyph tone={tone} />
                  <div class="min-w-0 flex-1">
                    {title && <p class="font-medium">{title}</p>}
                    {hasBody && <div class={title ? "mt-1" : undefined}>{children}</div>}
                  </div>
                </div>
                {
                  // `ps-8` is the 20 px glyph plus the 12 px gap, so on a phone the action's start
                  // edge meets the text's.
                }
                {hasAction && <div class="shrink-0 ps-8 sm:ps-0">{action}</div>}
              </>
            )
            : (
              // Action-only notice: keep the glyph and action on one centred row with no empty text
              // block and no `ps-8` stacking offset.
              <div class="flex min-w-0 flex-1 items-center gap-3">
                <Glyph tone={tone} />
                <div class="min-w-0">{action}</div>
              </div>
            )}
          {
            // Pinned to the top end corner rather than placed in the row, so it stays on the first
            // line when a phone stacks the action under the text. `TOUCH_TARGET` makes it 44 px on
            // a phone and 36 px from `sm` up; either way the 16 px cross is centred on the row's
            // first 20 px line, and the root's `pe-12` keeps the text clear of it. From `sm` up, a
            // one-line body centred on a taller action sits lower than that line, by half the height
            // difference.
          }
          {onDismiss && (
            <button
              type="button"
              class={`absolute end-1 top-1 inline-flex items-center rounded-md cursor-pointer transition-colors hover:bg-hover focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden sm:end-2 sm:top-2 ${TOUCH_TARGET}`}
              aria-label={dismissLabel}
              data-e2e="notice-dismiss"
              onClick={onDismiss}
            >
              <IconXMark class="size-4" />
            </button>
          )}
        </>
      )}
    </div>
  )
}
