/**
 * `PushSettings` — the block in an app's settings that answers "will this device notify me?" and
 * turns notifications on or off for this device.
 *
 * It takes the state and three callbacks and calls no push or permission API, so it renders from
 * `usePushSubscription` in `@spy4x/preact-signals` or from anything else that knows the same
 * states. It never asks for permission by itself: the caller does, from `onEnable`.
 */

import { cn } from "@spy4x/preact-cn"
import { Button } from "@spy4x/preact-ui/button"
import { useFocusFallback } from "@spy4x/preact-ui/use-focus-after-removal"
import { useSignal } from "@preact/signals"
import type { JSX } from "preact"
import { useEffect, useId, useRef } from "preact/hooks"
import { useLabels } from "@spy4x/preact-ui/i18n"

/**
 * Device notification state shown by {@link PushSettings}: `"checking"`, `"unsupported"`,
 * `"needs-install"`, `"unavailable"`, `"blocked"`, `"off"`, or `"on"`.
 *
 * - `checking`: nothing is known yet; no button.
 * - `unsupported`: this browser has no push notifications.
 * - `needs-install`: an iPhone or iPad, where they work only in the app on the home screen.
 * - `unavailable`: the server cannot send any.
 * - `blocked`: denied in the browser's settings; says how to allow them, with no button.
 * - `off`: a button to turn on.
 * - `on`: a button to turn off and, with `onTest`, one to send a test notification.
 */
export type PushSettingsStatus =
  | "checking"
  | "unsupported"
  | "needs-install"
  | "unavailable"
  | "blocked"
  | "off"
  | "on"

/** Action requested from {@link PushSettings}: `"enable"`, `"disable"`, or `"test"`. */
export type PushSettingsAction = "enable" | "disable" | "test"

/** Every word {@link PushSettings} shows or announces, each with an English default. */
export interface PushSettingsLabels {
  /** The block's title, which is also its accessible name. Defaults to `"Notifications"`. */
  title: string
  /** Shown while the state is `checking`. */
  checking: string
  /** Shown when the browser has no push notifications. */
  unsupported: string
  /** Shown on an iPhone or iPad outside the home-screen app: how to add the app first. */
  needsInstall: string
  /** Shown when the server cannot send notifications. */
  unavailable: string
  /** Shown when the browser blocks notifications for the site: how to allow them. */
  blocked: string
  /** Shown when notifications are off on this device. */
  off: string
  /** Shown when notifications are on for this device. */
  on: string
  /** The button that turns notifications on. */
  enable: string
  /** The button that turns notifications off. */
  disable: string
  /** The button that sends a test notification. */
  test: string
  /** Shown beside the button when turning on failed. */
  enableFailed: string
  /** Shown beside the button when turning off failed. */
  disableFailed: string
  /** Shown beside the button when the test notification could not be sent. */
  testFailed: string
  /** Shown once the test notification was sent. */
  testSent: string
  /** Announced to a screen reader when the state becomes `on`. */
  turnedOn: string
  /** Announced to a screen reader when the state becomes `off`. */
  turnedOff: string
}

/** The English words {@link PushSettings} shows when the caller passes none. */
export const DEFAULT_PUSH_SETTINGS_LABELS: PushSettingsLabels = {
  title: "Notifications",
  checking: "Checking this device…",
  unsupported: "This browser can't show notifications.",
  needsInstall:
    "On an iPhone or iPad, notifications work once the app is on your home screen. Tap Share, then Add to Home Screen, and open the app from there.",
  unavailable: "Notifications aren't set up for this app yet.",
  blocked:
    "Notifications are blocked for this app. To allow them, open your browser's settings for this site (or your device's notification settings), set Notifications to Allow, and come back here.",
  off: "Notifications are off on this device.",
  on: "Notifications are on for this device.",
  enable: "Turn on notifications",
  disable: "Turn off notifications",
  test: "Send a test notification",
  enableFailed: "Couldn't turn on notifications. Try again.",
  disableFailed: "Couldn't turn off notifications. Try again.",
  testFailed: "Couldn't send the test notification. Try again.",
  testSent: "Test notification sent. It should arrive in a moment.",
  turnedOn: "Notifications turned on.",
  turnedOff: "Notifications turned off.",
}

/** The label that describes each state. */
const DESCRIPTIONS: Record<PushSettingsStatus, keyof PushSettingsLabels> = {
  checking: "checking",
  unsupported: "unsupported",
  "needs-install": "needsInstall",
  unavailable: "unavailable",
  blocked: "blocked",
  off: "off",
  on: "on",
}

/** The label shown when each action failed. */
const FAILURES: Record<PushSettingsAction, keyof PushSettingsLabels> = {
  enable: "enableFailed",
  disable: "disableFailed",
  test: "testFailed",
}

/** Props of {@link PushSettings}. `usePushSubscription` in `@spy4x/preact-signals` returns them. */
export interface PushSettingsProps {
  /** Which state to show. See {@link PushSettingsStatus}. */
  status: PushSettingsStatus
  /** The action running now. Its button shows a spinner, and every button ignores presses. */
  busy?: PushSettingsAction | null
  /** The action that failed last. Its message shows beside the buttons and is announced. */
  failed?: PushSettingsAction | null
  /** `true` once a test notification was sent: shows and announces `labels.testSent`. */
  sent?: boolean
  /** Turns notifications on for this device. This is where the caller asks for permission. */
  onEnable: () => void
  /** Turns notifications off for this device. */
  onDisable: () => void
  /** Sends a test notification. The button shows only when this is given and the state is `on`. */
  onTest?: () => void
  /** Words to replace. */
  labels?: Partial<PushSettingsLabels>
  /** Utilities for the block, such as `pc-card p-4`. */
  class?: string
}

/**
 * Say whether this device gets notifications, and turn them on or off.
 *
 * The block is a group named by its title, not a landmark: a settings page has many such blocks.
 * One `role="status"` region is in the block from the first render and stays empty until something
 * changes, so a screen reader hears "turned on", "turned off", a failure or a sent test, and
 * nothing on page load. Turn on and Turn off are the same button, so focus stays on it through the
 * change; a failure message is the description of the button it belongs to; when the button leaves
 * (the browser blocked notifications), focus moves to the sentence that explains why instead of
 * falling to the page body, and the live region stays empty so the sentence is heard once.
 */
export function PushSettings(
  { status, busy, failed, sent, onEnable, onDisable, onTest, labels, class: className }:
    PushSettingsProps,
): JSX.Element {
  const words = useLabels("PushSettings", DEFAULT_PUSH_SETTINGS_LABELS, labels)
  const block = useRef<HTMLDivElement>(null)
  const description = useRef<HTMLParagraphElement>(null)
  const titleId = useId()
  const messageId = useId()
  const announcement = useSignal("")
  const previous = useRef(status)
  /** Set when focus was moved to the explanation, which a screen reader then reads by itself. */
  const movedFocus = useRef(false)

  // A button leaving with focus on it hands focus to the sentence that says why.
  useFocusFallback(block, () => {
    movedFocus.current = true
    return description.current
  })

  const message = failed ? words[FAILURES[failed]] : sent ? words.testSent : ""

  useEffect(() => {
    const before = previous.current
    previous.current = status
    // The first reading of the device is not news; a change after it is.
    if (before === status || before === "checking") return
    const focused = movedFocus.current
    movedFocus.current = false
    // The focused explanation is read out already; announcing it too would say it twice.
    if (focused) return void (announcement.value = "")
    announcement.value = status === "on"
      ? words.turnedOn
      : status === "off"
      ? words.turnedOff
      : words[DESCRIPTIONS[status]]
  }, [status])

  // `movedFocus` speaks only for the commit that moved focus. Effects run in order, so the one above
  // has read it by now; a button that left without a change of status (`onTest` taken away) must
  // not silence the next change.
  useEffect(() => {
    movedFocus.current = false
  })

  useEffect(() => {
    // Emptied when an action starts, so the same failure twice in a row is announced twice.
    if (busy) announcement.value = ""
    else if (message) announcement.value = message
  }, [busy, message])

  const toggling = busy === "enable" || busy === "disable"
  const press = (action: (() => void) | undefined) => () => {
    if (!busy) action?.()
  }

  return (
    <div
      ref={block}
      role="group"
      aria-labelledby={titleId}
      data-push-status={status}
      class={cn("flex flex-col gap-3", className)}
    >
      <div class="flex flex-col gap-1">
        <p id={titleId} class="font-medium">{words.title}</p>
        <p ref={description} tabIndex={-1} class="text-sm text-muted outline-hidden">
          {words[DESCRIPTIONS[status]]}
        </p>
      </div>
      {status === "off" || status === "on"
        ? (
          <div class="flex flex-wrap gap-2">
            <Button
              variant={status === "on" ? "outline" : "primary"}
              busy={toggling}
              data-push-action="toggle"
              aria-describedby={failed && failed !== "test" ? messageId : undefined}
              onClick={press(status === "on" ? onDisable : onEnable)}
            >
              {status === "on" ? words.disable : words.enable}
            </Button>
            {status === "on" && onTest
              ? (
                <Button
                  variant="ghost"
                  busy={busy === "test"}
                  data-push-action="test"
                  aria-describedby={failed === "test" || sent ? messageId : undefined}
                  onClick={press(onTest)}
                >
                  {words.test}
                </Button>
              )
              : null}
          </div>
        )
        : null}
      {message
        ? (
          <p
            id={messageId}
            aria-hidden="true"
            data-push-message={failed ?? "sent"}
            class={cn("text-sm", failed ? "text-danger" : "text-muted")}
          >
            {message}
          </p>
        )
        : null}
      <p role="status" class="sr-only">{announcement.value}</p>
    </div>
  )
}
