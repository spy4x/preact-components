import { useSignal } from "@preact/signals"
import { cn } from "@spy4x/preact-cn"
import type { ComponentChildren, JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { Button } from "./button.tsx"
import { TOUCH_TARGET } from "./touch-target.ts"
import { translate, useLabels, useT } from "./i18n.tsx"

export interface ResendButtonProps {
  /** Called when the person presses the button. The caller sends the mail again. */
  onResend: () => void
  /**
   * The resend is running: the button shows `busyLabel` and keeps focus. Set the new `readyAt` no
   * later than the render that clears this, so the component knows the resend went out. Cleared
   * with `readyAt` still in the past, the press counts as failed, and no later `readyAt` shows
   * `sentText`. Never set, a press counts as sent at the next `readyAt` in the future.
   */
  busy?: boolean
  /**
   * When the button may be pressed again, in milliseconds since the epoch, such as
   * `sentAt + 60_000`. Until then the line is a sentence counting the seconds down. Left out, or in
   * the past, the button shows at once.
   */
  readyAt?: number
  /** The button's text. Defaults to `"Send it again"`. */
  label?: string
  /** The button's text while `busy`. Defaults to `"Sending…"`. */
  busyLabel?: string
  /**
   * The sentence shown while counting down, given the whole seconds left (1 or more). Defaults to
   * "Not there? Check your spam folder. You can send it again in 45 seconds."
   */
  waitingText?: (seconds: number) => ComponentChildren
  /** The sentence before the button once it is ready. Defaults to "Not there? Check your spam folder.". */
  readyText?: ComponentChildren
  /**
   * The line that takes focus after a resend went out. Defaults to "Sent again. Check your inbox."
   */
  sentText?: ComponentChildren
  /** Utilities for the root element. */
  class?: string
}

/** One second: how often the countdown ticks. */
const TICK_MS = 1_000

/** Whole seconds left until `readyAt`, rounded up, and 0 once it has passed. */
function secondsLeft(readyAt: number | undefined): number {
  return readyAt === undefined ? 0 : Math.max(0, Math.ceil((readyAt - Date.now()) / TICK_MS))
}

/** The English words of `ResendButton`, each one a prop of its own. */
const RESEND_BUTTON_LABELS: Required<
  Pick<ResendButtonProps, "label" | "busyLabel" | "readyText" | "sentText">
> = {
  label: "Send it again",
  busyLabel: "Sending…",
  readyText: "Not there? Check your spam folder.",
  sentText: "Sent again. Check your inbox.",
}

/**
 * The "Not there?" line under a "Check your inbox" message: a sentence counting down until the
 * mail may be sent again, then a ghost button that sends it.
 *
 * The cooldown is a sentence, never a disabled button: a disabled control says nothing about when
 * it will work and cannot be reached with Tab. The countdown sits in `aria-live="off"`, so a screen
 * reader is not told the time every second, even when a caller puts this inside a live region.
 * A timer ticks it on each whole-second boundary of `readyAt`, so the first tick comes when the
 * shown number changes, and stops once the time is up or on unmount.
 *
 * After a press, once `readyAt` moves into the future, focus moves to a `role="status"` line with
 * `sentText`, since the button that had focus is gone. That line stays until the next press. A
 * resend that failed leaves `readyAt` as it was: the button stays, the caller shows the error, and
 * a `readyAt` the caller sets later without a press shows no `sentText`.
 */
export function ResendButton(
  {
    onResend,
    busy = false,
    readyAt,
    label: labelProp,
    busyLabel: busyLabelProp,
    waitingText: waitingTextProp,
    readyText: readyTextProp,
    sentText: sentTextProp,
    class: className,
  }: ResendButtonProps,
): JSX.Element {
  const { label, busyLabel, readyText, sentText } = useLabels(
    "ResendButton",
    RESEND_BUTTON_LABELS,
    {
      label: labelProp,
      busyLabel: busyLabelProp,
      readyText: readyTextProp,
      sentText: sentTextProp,
    },
  )
  const translator = useT()
  const waitingText = waitingTextProp ??
    ((seconds: number) =>
      translate(
        translator,
        "ResendButton.waitingText",
        `Not there? Check your spam folder. You can send it again in ${seconds} ${
          seconds === 1 ? "second" : "seconds"
        }.`,
        { count: seconds },
      ))
  const tick = useSignal(0)
  const sent = useSignal(false)
  // "pressed" until the caller sets busy, then "busy" until it clears.
  const press = useRef<"idle" | "pressed" | "busy">("idle")
  const status = useRef<HTMLParagraphElement>(null)

  // Read to re-render on every tick; the time itself comes from the clock.
  void tick.value
  const seconds = secondsLeft(readyAt)

  useEffect(() => {
    if (readyAt === undefined) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      if (secondsLeft(readyAt) === 0) return
      // Fire when the shown whole second changes, not a whole second after mount.
      timer = setTimeout(() => {
        tick.value += 1
        schedule()
      }, (readyAt - Date.now()) % TICK_MS || TICK_MS)
    }
    schedule()
    return () => clearTimeout(timer)
  }, [readyAt])

  // A press is settled once busy clears: sent when readyAt moved into the future, failed when it
  // did not. A caller that never sets busy settles it at the next readyAt in the future.
  useEffect(() => {
    if (press.current === "idle") return
    if (busy) {
      press.current = "busy"
      return
    }
    const went = secondsLeft(readyAt) > 0
    if (!went && press.current === "pressed") return
    press.current = "idle"
    sent.value = went
  }, [readyAt, busy])

  useEffect(() => {
    if (sent.value) status.current?.focus()
  }, [sent.value])

  return (
    <div class={cn("flex flex-col gap-2 text-sm text-muted", className)} data-e2e="resend-button">
      {
        /* Always in the page, empty until a resend went out, so its text is announced when it
           arrives; it takes focus too, which reads it out on its own. */
      }
      <p
        ref={status}
        role="status"
        tabIndex={-1}
        class="text-foreground outline-hidden empty:hidden"
        data-e2e="resend-button-sent"
      >
        {sent.value ? sentText : null}
      </p>
      {seconds > 0
        ? (
          <p aria-live="off" data-e2e="resend-button-waiting">
            {waitingText(seconds)}
          </p>
        )
        : (
          <div>
            <p>{readyText}</p>
            {
              /* On a line of its own, pulled back by the ghost padding, so its text starts where
                 the sentence does. Inline after the sentence, the same pull covered the sentence's
                 last letter on hover, and without it a wrapped button looked indented. */
            }
            <Button
              variant="ghost"
              size="sm"
              class={cn("-ms-2", TOUCH_TARGET)}
              busy={busy}
              busyLabel={busyLabel}
              onClick={() => {
                press.current = "pressed"
                sent.value = false
                onResend()
              }}
              data-e2e="resend-button-send"
            >
              {label}
            </Button>
          </div>
        )}
    </div>
  )
}
