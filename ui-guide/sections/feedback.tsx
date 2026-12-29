/**
 * The `ui/` feedback surfaces: empty and error states, the loading placeholders, the transient
 * notification stack, and the two dialogs.
 *
 * `Toastr` is positioned for the whole window, so its card pins it into the demo with a `class`
 * override. `Modal` and `ConfirmDialog` need no pinning: they are native
 * `<dialog>` elements in the browser's top layer and render nothing until a trigger opens them.
 */

import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  Cluster,
  Combobox,
  ConfirmDialog,
  createLeaveGuard,
  DateRangePicker,
  defaultToastActionDuration,
  defaultToastDuration,
  DialogActions,
  type DialogTone,
  EmptyState,
  ErrorBoundary,
  ErrorState,
  ErrorSummary,
  type ErrorSummaryItem,
  Field,
  HelpPopover,
  Input,
  LoadingSkeleton,
  LoadingSpinner,
  Modal,
  Notice,
  type NoticeTone,
  RadioGroup,
  ResendButton,
  selectTextareaLine,
  type SpinnerSize,
  Stack,
  TagInput,
  Textarea,
  type ToastCorner,
  Toastr,
  type ToastVariant,
  ToggleSwitch,
  Tooltip,
  UnsavedGuard,
  useFocusAfterRemoval,
  useFreshError,
} from "@spy4x/preact-ui"
import { createToastStore } from "@spy4x/preact-signals/toast"
import type { DateRange } from "@spy4x/time/date"
import { useSignal } from "@preact/signals"
import { render } from "preact"
import { useEffect, useMemo, useRef, useState } from "preact/hooks"
import {
  IconChevronRight,
  IconFolder,
  IconInformationCircle,
  IconPlus,
  IconTrashBin,
} from "@spy4x/preact-icons"
import { entries } from "../record.ts"
import { decisionCardDemos } from "./decision-card.tsx"
import { dockDemos } from "./dock.tsx"
import { DemoNote } from "./demo-note.tsx"
import { hoverCardDemos } from "./hover-card.tsx"
import { onboardingDemos } from "./onboarding.tsx"
import type { DemoFragment } from "../registry.ts"

const spinnerSizes: Record<SpinnerSize, string> = {
  sm: "Small",
  md: "Medium",
  lg: "Large",
}

/** One button per toast variant — a variant with no button does not compile. */
const toastVariants: Record<ToastVariant, string> = {
  success: "success",
  error: "error",
  info: "info",
  warning: "warning",
}

/** One notice per tone — a tone with no entry does not compile. */
const noticeTones: Record<NoticeTone, {
  title: string
  body: string
  /** The action's label, and its `href` when the action is a link rather than a button. */
  action?: string
  href?: string
}> = {
  info: { title: "Scheduled maintenance", body: "Sync pauses for ten minutes on Sunday at 02:00." },
  warning: {
    title: "Your trial ends in 3 days",
    body: "Add a payment method to keep your data.",
    action: "Add a payment method",
  },
  success: { title: "Export ready", body: "The file is in your downloads." },
  danger: {
    title: "Payment failed",
    body: "Your card was declined, so the plan renews on the free tier.",
    action: "Update card",
    href: "#demo-Notice",
  },
}

/**
 * Every tone a dialog takes — the record is the coverage guard for `DialogTone`, and the two
 * variants are what `confirmVariant` maps a tone onto.
 */
const dialogTones: Record<DialogTone, string> = {
  default: "default dialog",
  danger: "danger dialog",
}

function SpinnerDemo() {
  return (
    <Cluster align="end" gap="xl">
      {entries(spinnerSizes).map(([size, label]) => (
        <LoadingSpinner key={size} size={size} label={label} class="py-0" />
      ))}
    </Cluster>
  )
}

/**
 * How long the one auto-dismissing toast on this card lives, in milliseconds.
 *
 * Short and written down once, because the browser check drives this button: `pages/checks/ui.ts`
 * reads the number back off the button's `data-duration` instead of carrying a copy of it, so the
 * check waits multiples of whatever this card actually pushes and the two cannot drift apart. The
 * shipped default is 5000, which is too long to wait for five times in a verification run.
 */
const autoDismissMs = 1200

/** Body of that toast, and the string the browser check watches for. */
const autoDismissBody = "auto — dismissed by its own timer"

/** Body of the long-lived toast, so a failure message can name which one outstayed its welcome. */
const longBody = "long — outlives the component's own default"

/**
 * The title the card's titled toast is pushed with, and its body. The variant buttons push no title,
 * so their toasts carry the store's default for their kind; this one carries a caller's own, and
 * `pages/checks/ui.ts` reads it back off the button's `data-title` to find it on screen.
 */
const titledTitle = "Could not save the draft"
const titledBody = "titled — the connection dropped; your text is kept"

/**
 * What the extend control raises every toast on screen to, in milliseconds.
 *
 * Longer than {@link autoDismissMs} by enough that the two possible outcomes cannot be confused: a
 * toast given the new budget in full outlives one that carried on with whatever the old budget had
 * left by about two seconds, and that gap is what the browser check measures.
 */
const extendMs = 2500

/**
 * A delay far longer than the component's own five-second default, in milliseconds.
 *
 * The card pushes one of these so the browser check can watch a toast live past the moment the
 * default would have taken it. Twenty seconds is the number #174 was written about, and the check
 * waits six of them rather than all twenty — five is the number that has to be beaten.
 */
const longDurationMs = 20_000

/**
 * How long the card's Undo toast stays, in milliseconds, unless the pointer or focus is on it.
 *
 * A toast with an action and no duration stays {@link defaultToastActionDuration}, ten seconds, and
 * the card says so; it pushes a shorter one so the browser check, which reads this number off the
 * button's `data-duration`, can watch the timer hold and resume without waiting ten seconds twice.
 */
const undoMs = 3000

/** Body of the card's Undo toast, and the label of its action. */
const undoBody = "Draft deleted"
const undoLabel = "Undo"

/**
 * The `data-e2e` the card's Undo toast gives its action button through `action.dataE2E`. The other
 * toasts with an action name none, so their buttons carry no hook.
 */
const undoActionHook = "guide-toast-undo-action"

/**
 * A long action label, so the card shows how a label too long for one line wraps instead of
 * pushing the dismiss control out of a narrow window. The toast stays until it is dismissed, so it
 * can be looked at on a phone.
 */
const undoLongLabel = "Restore the twelve deleted tasks"

/**
 * The label of the card's action that moves focus on purpose, to the name field beside the
 * buttons. The toast closes after its action, and focus stays where the action put it.
 */
const renameLabel = "Rename"

/**
 * Where the card puts its stack: inside the card, or in one of the window's corners. The record is
 * the coverage guard for `ToastCorner` — a corner with no entry does not compile.
 */
const toastPlacements: Record<ToastCorner | "card" | "default" | "custom", string> = {
  card: "In this card",
  default: "Default (bottom on phones, top end on larger screens)",
  "top-left": "Top left",
  "top-right": "Top right",
  "bottom-left": "Bottom left",
  "bottom-right": "Bottom right",
  custom: "Start (automatic width on phones)",
}

/**
 * `Toastr` is positioned for the page corner, so the demo pins it into the card with `static` until
 * a reader picks a corner, which then shows the stack in that corner of the window. And
 * the stack comes out of a real `createToastStore` — the wiring both READMEs show, so the browser
 * checks drive the documented path. Only the deferred Undo skips removal. A duration of zero
 * keeps a toast until dismissal. One button pushes a timed toast, one pushes a toast with a
 * delay far past the component's default, and one raises the duration of everything on screen by
 * pushing each entry back under its own id.
 *
 * `pages/checks/ui.ts` finds every control here by its `data-e2e`, and reads the store's count and
 * the default duration from the two readouts under the buttons. A toast pushed by a kind's button
 * carries its own hook, `guide-toast-<kind>`, which that file finds on the toast itself.
 */
function ToastrDemo() {
  // One store for the life of the card. It owns no timers and no effects, so there is nothing to
  // tear down and nothing a re-render could restart.
  const store = useMemo(() => createToastStore(), [])
  const toasts = store.list.value
  const placement = useSignal<keyof typeof toastPlacements>("card")
  const undone = useSignal(0)
  const deferDismiss = useRef(false)
  const details = useSignal<string>()
  const renameField = useRef<HTMLInputElement>(null)

  const push = (type: ToastVariant, duration: number, body: string, dataE2E?: string) =>
    store.add({ type, duration, body, dataE2E })

  return (
    <Stack>
      <RadioGroup
        legend="Where the stack sits"
        name="guide-toastr-corner"
        options={entries(toastPlacements).map(([value, label]) => ({ value, label }))}
        value={placement.value}
        onChange={(value) => placement.value = value as keyof typeof toastPlacements}
        data-e2e="toast-corner"
      />
      <Cluster>
        {entries(toastVariants).map(([variant, label]) => (
          <Button
            key={variant}
            variant="outline"
            size="sm"
            data-e2e={`toast-${variant}`}
            onClick={() =>
              push(variant, 0, `${variant} — pushed by the demo stack`, `guide-toast-${variant}`)}
          >
            {label}
          </Button>
        ))}
        <Button
          variant="outline"
          size="sm"
          data-e2e="toast-titled"
          data-title={titledTitle}
          onClick={() =>
            store.add({ type: "error", title: titledTitle, body: titledBody, duration: 0 })}
        >
          with its own title
        </Button>
      </Cluster>
      <Cluster>
        <Button
          variant="outline"
          size="sm"
          data-e2e="toast-auto"
          data-duration={autoDismissMs}
          onClick={() => push("info", autoDismissMs, autoDismissBody)}
        >
          auto-dismiss ({autoDismissMs}ms)
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="toast-long"
          data-duration={longDurationMs}
          onClick={() => push("info", longDurationMs, longBody)}
        >
          long ({longDurationMs}ms)
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="toast-extend"
          data-duration={extendMs}
          onClick={() => {
            // Re-adding under the same id replaces that entry in place, which is the store's own
            // rule; the component sees the duration change and refills that toast's budget.
            for (const toast of store.list.value) {
              store.add({ ...toast, duration: extendMs })
            }
          }}
        >
          extend to {extendMs}ms
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="toast-undo"
          data-duration={undoMs}
          data-label={undoLabel}
          data-action-hook={undoActionHook}
          onClick={() =>
            store.info({
              body: undoBody,
              duration: undoMs,
              dataE2E: "guide-toast-undo",
              action: {
                label: undoLabel,
                onAction: () => undone.value++,
                dataE2E: undoActionHook,
              },
            })}
        >
          with an Undo action
        </Button>
        <Button
          variant="outline"
          data-e2e="toast-deferred"
          onClick={() =>
            store.info({
              body: "Draft deleted",
              duration: 0,
              dataE2E: "guide-toast-deferred",
              action: {
                label: undoLabel,
                onAction: () => {
                  undone.value++
                  deferDismiss.current = true
                },
              },
            })}
        >
          keep open after Undo
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="toast-undo-long"
          data-label={undoLongLabel}
          onClick={() =>
            store.info({
              body: "Twelve tasks deleted",
              duration: 0,
              dataE2E: "guide-toast-undo-long",
              action: { label: undoLongLabel, onAction: () => undone.value++ },
            })}
        >
          with a long action
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="toast-rename"
          data-label={renameLabel}
          onClick={() =>
            store.info({
              body: "Draft saved as Untitled",
              duration: 0,
              dataE2E: "guide-toast-rename",
              action: { label: renameLabel, onAction: () => renameField.current?.focus() },
            })}
        >
          with an action that moves focus
        </Button>
        <Input
          ref={renameField}
          aria-label="Draft name"
          placeholder="Draft name"
          data-e2e="toast-rename-field"
        />
        <Button variant="ghost" size="sm" data-e2e="toast-clear" onClick={() => store.clear()}>
          clear {toasts.length ? `(${toasts.length})` : ""}
        </Button>
      </Cluster>
      <DemoNote>
        In the store:{" "}
        <span data-e2e="toast-store-count">{toasts.length}</span>. A toast with no duration of its
        own stays <span data-e2e="toast-default-duration">{defaultToastDuration}</span> ms, or{" "}
        <span data-e2e="toast-action-duration">{defaultToastActionDuration}</span>{" "}
        ms with an action; the Undo toast here asks for {undoMs} ms. Undone:{" "}
        <span data-e2e="toast-undo-count">{undone.value}</span>. The Undo button carries{" "}
        <code>data-e2e="{undoActionHook}"</code>, from its action's{" "}
        <code>dataE2E</code>. Each toast shows the title it was pushed with, or its kind's default.
        Rename puts focus in the name field, and it stays there once the toast closes. Hover the
        stack to pause every timer. On a toast kept open after Undo, Alt+T skips Details and focuses
        Undo first, then Dismiss once Undo has run.
      </DemoNote>
      {toasts.length === 0 ? <DemoNote>Nothing pushed yet.</DemoNote> : null}
      <Toastr
        toasts={toasts.map((toast) =>
          toast.dataE2E === "guide-toast-deferred"
            ? {
              ...toast,
              body: (
                <>
                  {toast.body}{" "}
                  <Button
                    variant="outline"
                    aria-expanded={details.value === toast.id}
                    onClick={() =>
                      details.value = details.value === toast.id ? undefined : toast.id}
                  >
                    Details
                  </Button>
                  {details.value === toast.id && "Moved to trash"}
                </>
              ),
            }
            : toast
        )}
        onDismiss={(id) => {
          if (deferDismiss.current) deferDismiss.current = false
          else store.remove(id)
        }}
        dataE2E="guide-toastr"
        {...(placement.value === "card"
          ? { class: "static! max-h-none! max-w-sm!" }
          : placement.value === "custom"
          ? { class: "start-4! end-auto!" }
          : placement.value === "default"
          ? {}
          : { corner: placement.value })}
      />
    </Stack>
  )
}

/**
 * A full empty state, one with a title alone, one whose title is an `<h4>` under the card's own
 * `<h3>` (an `<h1>` here would give the catalogue page a second one), an inset one taking a card
 * body's place, and one with nothing, which renders nothing.
 */
function EmptyStateDemo() {
  return (
    <Stack>
      <EmptyState
        icon={<IconFolder class="size-5" />}
        title="No invoices yet"
        description="Invoices appear here once a customer is billed."
        action={
          <Button size="sm">
            <IconPlus class="size-4" />New invoice
          </Button>
        }
      />
      <EmptyState title="No filters applied" />
      <EmptyState
        headingLevel={4}
        title="No matches"
        description="This title is an h4, under the card's h3; a whole-page empty state passes 1."
      />
      <Card data-e2e="empty-state-inset-demo">
        <CardHeader title="Devices" />
        <EmptyState
          inset
          headingLevel={4}
          title="No devices yet"
          description="Inset: no dashed box inside the card, and a card body's padding."
          action={
            <Button size="sm">
              <IconPlus class="size-4" />Add device
            </Button>
          }
        />
      </Card>
      <EmptyState />
    </Stack>
  )
}

/**
 * The two dialog tones, each behind its own trigger, plus the step a close port closes over.
 *
 * Mounting is opening: the component renders `null` while closed, and the press mounts it, which is
 * what makes the effect call `showModal()`.
 *
 * `pages/checks/ui.ts` and `pages/checks/system.ts` drive this card: they find the first trigger by
 * its text starting with "default", press the step control inside the dialog, press Escape, and
 * read `data-closed-at` to see that the close port saw the step the parent has now. The last
 * trigger is the uncontrolled dialog, found by `data-e2e="modal-uncontrolled-open"`. The one before
 * it opens a dialog holding a form whose fields open a list or a panel: `pages/e2e/ui.spec.ts`
 * opens each and presses Escape twice, to see the first press close only the field's popup.
 *
 * **Why the step is `useState` and not a signal.** A signal read from any render's closure returns
 * the current value, which is exactly what hides a handler that captured an old one. The step is
 * plain state and `onClose` closes over it by value, so "which render's port ran" becomes a number
 * on screen.
 */
function ModalDemo() {
  const open = useSignal<DialogTone | null>(null)
  const [step, setStep] = useState(1)
  const [closedAtStep, setClosedAtStep] = useState<number | null>(null)
  // How many times the uncontrolled dialog has been asked for, used as its key. An uncontrolled
  // dialog cannot be re-opened from outside — it seeds its flag from `defaultOpen` and settles that
  // flag itself — so asking for another one means mounting another one.
  const [uncontrolled, setUncontrolled] = useState(0)
  const formOpen = useSignal(false)
  const loadingOpen = useSignal(false)
  const listOpen = useSignal(false)

  return (
    <Stack gap="sm">
      <Cluster>
        {entries(dialogTones).map(([tone, label]) => (
          <Button
            key={tone}
            variant="outline"
            size="sm"
            onClick={() => open.value = tone}
          >
            {label}
          </Button>
        ))}
        <Button
          variant="outline"
          size="sm"
          data-e2e="modal-form-open"
          onClick={() => formOpen.value = true}
        >
          dialog with a form
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="modal-uncontrolled-open"
          onClick={() => setUncontrolled(uncontrolled + 1)}
        >
          uncontrolled dialog
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="modal-loading-open"
          onClick={() => loadingOpen.value = true}
        >
          loading dialog
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="modal-list-open"
          onClick={() => listOpen.value = true}
        >
          scrolling list dialog
        </Button>
      </Cluster>

      <p
        class="text-xs text-muted"
        data-e2e="modal-close-step"
        data-step={step}
        data-closed-at={closedAtStep ?? ""}
      >
        Step {step}; onClose last read{" "}
        {closedAtStep === null ? "nothing yet" : `step ${closedAtStep}`}
      </p>

      {open.value !== null && (
        <Modal
          open
          onClose={() => {
            setClosedAtStep(step)
            open.value = null
          }}
          title={`Modal — ${open.value}`}
          tone={open.value}
          cancelLabel="Close"
          dataE2E="guide-modal"
          footer={
            <>
              <Button variant="outline" onClick={() => open.value = null}>Cancel</Button>
              <Button onClick={() => open.value = null}>Save</Button>
            </>
          }
        >
          <Stack gap="sm">
            <p class="text-sm text-muted">
              Escape, the close button and a click outside all close this dialog through its
              `onClose`. Advance the step, then press Escape: the line under the triggers reports
              the step you reached.
            </p>
            <Cluster>
              <Button
                variant="outline"
                size="sm"
                data-e2e="modal-next-step"
                onClick={() => setStep(step + 1)}
              >
                advance to step {step + 1}
              </Button>
            </Cluster>
          </Stack>
        </Modal>
      )}

      {formOpen.value && <ModalFormDialog onClose={() => formOpen.value = false} />}

      {loadingOpen.value && <ModalLoadingDialog onClose={() => loadingOpen.value = false} />}

      {listOpen.value && <ModalListDialog onClose={() => listOpen.value = false} />}

      {uncontrolled > 0 && (
        <Modal
          key={uncontrolled}
          defaultOpen
          title="Uncontrolled dialog"
          cancelLabel="Close"
          dataE2E="guide-modal-uncontrolled"
        >
          <p class="text-sm text-muted">
            No `open` prop and no `onClose`: this dialog opens itself from `defaultOpen` and closes
            itself. Press the trigger again for a fresh one.
          </p>
        </Modal>
      )}
    </Stack>
  )
}

const formCities = ["Lisbon", "Porto", "Madrid"]
const formTags = ["work", "home", "errand"]
const formPresets = [
  { preset: "last-7-days", label: "Last 7 days" },
  { preset: "this-month", label: "This month" },
] as const
const formNow = new Date("2026-02-15T12:00:00Z")

/**
 * A settings page's help, with worked examples: the panel holds a paragraph and a short list.
 * `pages/e2e/ui/help-popover.spec.ts` opens it by its `data-e2e`.
 */
function HelpPopoverDemo() {
  return (
    <Stack gap="sm" class="items-start">
      <HelpPopover
        label="How sorting works"
        title="How sorting works"
        id="guide-help-popover"
        dataE2E="help-popover-demo"
      >
        <p>
          The list is sorted by due date, earliest first. Items with the same date are sorted by
          name.
        </p>
        <ul class="flex list-disc flex-col gap-1 ps-4">
          <li>Due 3 March comes before due 9 March.</li>
          <li>Two items due 3 March: "Invoice" comes before "Report".</li>
          <li>An item with no due date goes last.</li>
        </ul>
      </HelpPopover>
      <DemoNote>Opens, closes and returns focus without JavaScript.</DemoNote>
    </Stack>
  )
}

/**
 * A dialog around a form whose fields each open a popup: a `Combobox` list, a `TagInput` suggestion
 * list, a `DateRangePicker` panel and a `HelpPopover`. Escape with one of them open closes only
 * that popup, so the form's draft survives; the next Escape closes the dialog. The City and Tags
 * fields and an info button carry a `Tooltip`. A hint that focus shows takes one Escape of its own
 * before the dialog's; with a hint that only the pointer shows, that Escape also closes the dialog.
 * Discard asks first in a `ConfirmDialog` nested inside this one: Escape there closes only the
 * question.
 */
function ModalFormDialog({ onClose }: { onClose: () => void }) {
  const city = useSignal<string | null>(null)
  const tags = useSignal<string[]>([])
  const range = useSignal<DateRange | null>(null)
  const discarding = useSignal(false)
  const cityHelp = useSignal(false)

  return (
    <Modal
      open
      onClose={onClose}
      title="Plan a trip"
      cancelLabel="Close"
      dataE2E="guide-modal-form"
      footer={
        <>
          <Button variant="danger-ghost" onClick={() => discarding.value = true}>
            Discard trip
          </Button>
          <Button onClick={onClose}>Save</Button>
        </>
      }
    >
      <Stack gap="sm">
        <div class="flex items-start gap-2">
          <p class="flex-1 text-sm text-muted">
            Open a list, the date panel or the help, then press Escape: only that closes. A hint
            that focus shows on a field or the info button goes the same way. Press Escape again to
            close the dialog. When only the mouse pointer shows a hint, one Escape hides it and
            closes the dialog. If a question opens while you type, dismiss it to keep typing in the
            same field.
          </p>
          <Tooltip
            ariaLabel="About Escape"
            content="Escape hides this hint first, then closes the dialog. If only the mouse shows the hint, one Escape does both."
            placement="start"
            class="min-h-11 min-w-11 shrink-0 items-center justify-center text-muted sm:min-h-9 sm:min-w-9"
            contentClass="max-w-48"
          >
            <IconInformationCircle class="size-5" />
          </Tooltip>
        </div>
        <div class="flex flex-col gap-1">
          <Cluster>
            <label for="guide-modal-form-city" class="text-sm font-medium text-foreground">
              City
            </label>
            <Button variant="outline" onClick={() => cityHelp.value = true}>
              City help
            </Button>
          </Cluster>
          <Tooltip
            ariaLabel="City"
            content="Where the trip starts"
            focusable={false}
            class="flex w-full flex-col"
          >
            <Combobox
              id="guide-modal-form-city"
              items={formCities}
              value={city.value}
              onChange={(next) => city.value = next}
              ariaLabel="City"
            />
          </Tooltip>
        </div>
        <Tooltip
          ariaLabel="Tags"
          content="Pick from the list or type your own"
          focusable={false}
          class="flex w-full flex-col"
        >
          <TagInput
            label="Tags"
            value={tags.value}
            onChange={(next) => tags.value = next}
            suggestions={formTags}
          />
        </Tooltip>
        <DateRangePicker
          range={range.value}
          onChange={(next) => range.value = next}
          timeZone="Europe/Paris"
          now={formNow}
          presets={formPresets}
          dataE2E="guide-modal-form-dates"
        />
        <HelpPopover
          label="How the dates work"
          title="How the dates work"
          id="guide-modal-form-help"
          dataE2E="guide-modal-form-help"
        >
          <p>The trip starts on the first day and ends on the last, both in Paris time.</p>
        </HelpPopover>
      </Stack>
      <Modal
        open={cityHelp.value}
        onClose={() => cityHelp.value = false}
        title="City help"
        dataE2E="guide-modal-city-help"
        footer={<Button onClick={() => cityHelp.value = false}>Back to trip</Button>}
      >
        <p class="text-sm text-muted">Start typing, then choose your departure city.</p>
      </Modal>
      {discarding.value && (
        <ConfirmDialog
          title="Discard changes?"
          message="Your trip plan will be lost."
          confirmLabel="Discard trip"
          cancelLabel="Keep editing"
          tone="danger"
          dataE2E="guide-modal-form-discard"
          onConfirm={onClose}
          onCancel={() => {
            discarding.value = false
          }}
        />
      )}
    </Modal>
  )
}

/**
 * A dialog that opens on a tall loading placeholder with nothing focusable in it, then swaps to
 * short content so Escape can be checked after focus leaves the placeholder.
 */
function ModalLoadingDialog({ onClose }: { onClose: () => void }) {
  const loaded = useSignal(false)

  useEffect(() => {
    const timer = setTimeout(() => {
      loaded.value = true
    }, 250)
    return () => clearTimeout(timer)
  }, [])

  return (
    <Modal
      open
      onClose={onClose}
      title="Loaded content"
      dataE2E="guide-modal-loading"
      footer={loaded.value ? <Button onClick={onClose}>Close</Button> : undefined}
    >
      {loaded.value
        ? <p class="text-sm text-muted">Content loaded. Press Escape to close.</p>
        : (
          <Stack gap="sm">
            <p class="text-sm text-muted">Loading items…</p>
            <LoadingSkeleton rows={12} />
          </Stack>
        )}
    </Modal>
  )
}

const shortcutRows = Array.from({ length: 30 }, (_, index) => ({
  id: index + 1,
  action: `Shortcut action ${index + 1}`,
  keys: `Ctrl+${index + 1}`,
}))

/**
 * A scrolling plain list with its only control in the footer, so the scrolling body must be
 * keyboard-focusable and named for assistive technology.
 */
function ModalListDialog({ onClose }: { onClose: () => void }) {
  const hints = useSignal(true)

  return (
    <Modal
      open
      onClose={onClose}
      title="Keyboard shortcuts"
      dataE2E="guide-modal-list"
      footer={
        <div class="flex items-center justify-between gap-4">
          <span class="text-sm text-foreground">Show hints</span>
          <ToggleSwitch
            value={hints.value}
            onChange={(next) => hints.value = next}
            ariaLabel="Show hints"
          />
        </div>
      }
    >
      <ul class="flex flex-col gap-2 text-sm text-foreground">
        {shortcutRows.map((row) => (
          <li key={row.id} class="flex items-center justify-between gap-4 py-1">
            <span>{row.action}</span>
            <span class="text-muted">{row.keys}</span>
          </li>
        ))}
      </ul>
    </Modal>
  )
}

/**
 * Confirmation panels for both tones, with the ports wired to visible state.
 *
 * `onConfirm` writes the sentence a real handler would produce, and the panel does **not** close
 * itself — the port clears the flag that mounts it, which is the shape that keeps a failed request
 * from discarding the panel. The third trigger's `onCancel` returns `false`, so that dialog stays open.
 * The fourth has three answers: its second action, "Stop now", is the one that turns busy.
 */
function ConfirmDialogDemo() {
  const target = useSignal<string | null>(null)
  const outcome = useSignal("nothing confirmed yet")
  // The delete "request" takes two seconds, so the busy state stays on screen long enough to see.
  const deleting = useSignal(false)
  // "Stop now" is busy for two seconds too, on its own button rather than on confirm.
  const stopping = useSignal(false)

  return (
    <Stack gap="sm">
      <Cluster>
        <Button
          variant="danger"
          size="sm"
          onClick={() => target.value = "danger"}
        >
          <IconTrashBin class="size-4" />Delete invoice
        </Button>
        <Button size="sm" onClick={() => target.value = "default"}>Archive invoice</Button>
        <Button variant="outline" size="sm" onClick={() => target.value = "refusing-cancel"}>
          Leave page
        </Button>
        <Button variant="secondary" size="sm" onClick={() => target.value = "three-way"}>
          Stop sync
        </Button>
      </Cluster>
      <DemoNote e2e="controlled-value">Outcome: {outcome.value}</DemoNote>

      {target.value === "danger" && (
        <ConfirmDialog
          title="Delete invoice INV-0007?"
          message="This cannot be undone: the row and its lines are removed for good."
          confirmLabel="Delete"
          cancelLabel="Keep it"
          tone="danger"
          dataE2E="guide-confirm"
          busy={deleting.value}
          busyLabel="Deleting…"
          onConfirm={() => {
            deleting.value = true
            setTimeout(() => {
              deleting.value = false
              outcome.value = "confirmed: delete INV-0007"
              target.value = null
            }, 2000)
          }}
          onCancel={() => {
            target.value = null
          }}
        />
      )}

      {target.value === "default" && (
        <ConfirmDialog
          title="Archive invoice INV-0007?"
          confirmLabel="Archive"
          cancelLabel="Cancel"
          closeLabel="Close without archiving"
          onConfirm={() => {
            outcome.value = "confirmed: archive INV-0007"
            target.value = null
          }}
          onCancel={() => {
            target.value = null
          }}
        >
          <p class="text-sm text-muted">
            You can find it again under the Archived filter.
          </p>
        </ConfirmDialog>
      )}

      {target.value === "refusing-cancel" && (
        <ConfirmDialog
          title="Unsaved changes"
          message="Stay keeps this dialog open, because its onCancel returns false."
          confirmLabel="Discard"
          cancelLabel="Stay"
          onConfirm={() => {
            target.value = null
          }}
          onCancel={() => {
            outcome.value = "cancel refused, the panel stays open"
            return false
          }}
        />
      )}

      {target.value === "three-way" && (
        <ConfirmDialog
          title="Stop the sync?"
          message="Finish and stop lets the current file finish first. Stop now cuts it off."
          confirmLabel="Finish and stop"
          cancelLabel="Keep syncing"
          busy={stopping.value}
          busyAction="secondary"
          busyLabel="Stopping…"
          secondaryAction={{
            label: "Stop now",
            variant: "danger",
            onClick: () => {
              stopping.value = true
              setTimeout(() => {
                stopping.value = false
                outcome.value = "stopped at once"
                target.value = null
              }, 2000)
            },
          }}
          onConfirm={() => {
            outcome.value = "stopping after the current file"
            target.value = null
          }}
          onCancel={() => {
            target.value = null
          }}
        />
      )}
    </Stack>
  )
}

/**
 * The demo's router owns the addresses under `unsaved-demo/` and this catalogue page itself, so the
 * fragment links below are left alone for being fragments, not for being someone else's page.
 */
const ownsUnsavedDemo = (url: URL) =>
  url.pathname.includes("/unsaved-demo/") || url.pathname === globalThis.location?.pathname

/** How long the demo's "Save in 3 seconds" button takes to save, as a slow server would. */
const UNSAVED_DEMO_SAVE_MS = 3000

/** Where the demo's buttons and key presses go, by the letter pressed with Alt. */
const unsavedDemoPlaces: Record<string, string> = { KeyL: "lists", KeyU: "upcoming" }

/**
 * Links of every kind the guard looks at, and navigation started from code: two buttons and two key
 * presses that go through a `LeaveGuard`. A click the guard leaves alone reaches the wrapper, which
 * cancels it and says where the browser would have gone, so trying a link never leaves the guide.
 */
function UnsavedGuardDemo() {
  const dirty = useSignal(false)
  const outcome = useSignal("nothing yet")
  const calls = useSignal(0)
  const leaveGuard = useMemo(createLeaveGuard, [])
  const link = "pc-link text-sm"
  /** What an app's sidebar button or shortcut does: its own navigation, sent through the guard. */
  const go = (place: string) => {
    calls.value += 1
    leaveGuard.navigate(() => outcome.value = `navigate("unsaved-demo/${place}") from code`)
  }

  return (
    <Stack
      gap="sm"
      onKeyDown={(event: KeyboardEvent) => {
        const place = event.altKey ? unsavedDemoPlaces[event.code] : undefined
        if (!place) return
        event.preventDefault()
        go(place)
      }}
    >
      <Input
        aria-label="Draft"
        placeholder="Type to make a change"
        onInput={() => dirty.value = true}
        data-e2e="unsaved-draft"
      />
      <Checkbox
        checked={dirty.value}
        onChange={(event) => dirty.value = event.currentTarget.checked}
        data-e2e="unsaved-dirty"
      >
        Unsaved changes
      </Checkbox>
      <div
        data-e2e="unsaved-links"
        onClick={(event) => {
          const anchor = (event.target as Element).closest("a")
          if (!anchor || event.defaultPrevented) return
          event.preventDefault()
          outcome.value = `the browser follows ${anchor.getAttribute("href")}`
        }}
      >
        <Cluster>
          <a class={link} href="unsaved-demo/notes/2" data-unsaved="owned">In-app page</a>
          <a class={link} href="unsaved-demo/notes/1" data-unsaved-ok data-unsaved="allowed">
            Load the latest version
          </a>
          <a class={link} href="unsaved-demo/notes/3" target="_blank" data-unsaved="target">
            New tab
          </a>
          <a class={link} href="unsaved-demo/export.csv" download data-unsaved="download">
            Download
          </a>
          <a class={link} href="server-page/" data-unsaved="not-owned">Server page</a>
          <a class={link} href="https://example.com/" data-unsaved="other-origin">
            Another site
          </a>
          <a class={link} href="#demo-UnsavedGuard" data-unsaved="hash">This card</a>
          <a class={link} href="#" data-unsaved="empty-hash">An action link (#)</a>
        </Cluster>
      </div>
      <Cluster>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => go("lists")}
          data-e2e="unsaved-go-lists"
        >
          Go to Lists
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => go("upcoming")}
          data-e2e="unsaved-go-upcoming"
        >
          Go to Upcoming
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setTimeout(() => dirty.value = false, UNSAVED_DEMO_SAVE_MS)}
          data-e2e="unsaved-save-late"
        >
          Save in 3 seconds
        </Button>
      </Cluster>
      <DemoNote>
        The buttons navigate from code, as a sidebar does. With the focus in this card, Alt+L and
        Alt+U do the same, as a keyboard shortcut does.
      </DemoNote>
      <DemoNote>
        A save that finishes while the dialog is open closes it and goes where the person was going:
        type a change, press "Save in 3 seconds", then "Go to Lists", and wait.
      </DemoNote>
      <DemoNote>
        Back and Forward are held too. A card never changes the address, so that is shown at the end
        of this page, under "UnsavedGuard, Back and Forward".
      </DemoNote>
      <DemoNote e2e="unsaved-calls">Navigations from code: {calls.value}</DemoNote>
      <DemoNote e2e="unsaved-outcome">Outcome: {outcome.value}</DemoNote>
      <UnsavedGuard
        when={dirty.value}
        leaveGuard={leaveGuard}
        owns={ownsUnsavedDemo}
        navigate={(href) => outcome.value = `navigate("${href}")`}
        onDiscard={() => dirty.value = false}
      />
    </Stack>
  )
}

/**
 * An `UnsavedGuard` with no `leaveGuard`, as an app that guards only its links uses it. The guard
 * lives in a Preact root of its own so that `onDiscard` can remove it from the page at once, the
 * way an app does when dropping the changes closes the form: "Leave" must still navigate.
 */
function UnsavedGuardAloneDemo() {
  const dirty = useSignal(false)
  const outcome = useSignal("nothing yet")
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = host.current
    if (!root || !dirty.value) return
    render(
      <UnsavedGuard
        when
        owns={ownsUnsavedDemo}
        navigate={(href) => outcome.value = `navigate("${href}")`}
        labels={{ close: "Dismiss" }}
        onDiscard={() => {
          render(null, root)
          dirty.value = false
        }}
      />,
      root,
    )
    return () => render(null, root)
  }, [dirty.value])

  return (
    <Stack gap="sm">
      <DemoNote>
        A form of its own, with no leave guard. Leaving drops the change and removes the guard from
        the page in the same step.
      </DemoNote>
      <Input
        aria-label="Second draft"
        placeholder="Type to make a change"
        onInput={() => dirty.value = true}
        data-e2e="unsaved-alone-draft"
      />
      <div
        onClick={(event) => {
          if (event.defaultPrevented) return
          event.preventDefault()
          outcome.value = "the browser follows the link"
        }}
      >
        <a class="pc-link text-sm" href="unsaved-demo/notes/4" data-e2e="unsaved-alone-link">
          In-app page
        </a>
      </div>
      <DemoNote e2e="unsaved-alone-state">
        Unsaved: {dirty.value ? "yes" : "no"}. Outcome: {outcome.value}
      </DemoNote>
      <div ref={host} />
    </Stack>
  )
}

/** Props of {@link FragileView}. */
interface FragileViewProps {
  broken: boolean
  onBreak: () => void
}

/** A view that throws while it renders once its button has been pressed. */
function FragileView({ broken, onBreak }: FragileViewProps) {
  if (broken) throw new Error("The ErrorBoundary demo view broke on purpose.")
  return (
    <Button onClick={onBreak} data-e2e="error-boundary-break">
      Break this view
    </Button>
  )
}

/**
 * A view that breaks on a click, inside an `ErrorBoundary`.
 *
 * The reload port is the demo's own: it counts the press and mends the view, and the boundary then
 * clears its error and shows the view again, so the card works again and the catalogue is never
 * really reloaded. `pages/checks/ui.ts` and `pages/e2e/ui.spec.ts` drive this card and read the
 * readouts below.
 */
function ErrorBoundaryDemo() {
  const broken = useSignal(false)
  const caught = useSignal(0)
  const last = useSignal("nothing yet")
  const reloads = useSignal(0)

  return (
    <Stack gap="sm">
      <ErrorBoundary
        headingLevel={4}
        dataE2E="error-boundary-screen"
        onError={(error, errorInfo) => {
          caught.value++
          last.value = `${String(error)}, with ${typeof errorInfo} errorInfo`
        }}
        onReload={() => {
          reloads.value++
          broken.value = false
        }}
      >
        <FragileView broken={broken.value} onBreak={() => broken.value = true} />
      </ErrorBoundary>
      <DemoNote>
        Errors reported: <span data-e2e="error-boundary-caught">{caught.value}</span>, the last{" "}
        <span data-e2e="error-boundary-last">{last.value}</span>. Reloads asked for:{" "}
        <span data-e2e="error-boundary-reloads">{reloads.value}</span>. This demo's reload mends the
        view instead of reloading the page.
      </DemoNote>
    </Stack>
  )
}

/** The people the {@link RemovalDemo} list starts with, and comes back to. */
const REMOVAL_PEOPLE: readonly string[] = ["Ada", "Grace", "Linus"]

/** How long the {@link RemovalDemo}'s pretend request takes, in milliseconds. */
const REMOVAL_REQUEST_MS = 200

/** What a {@link RemovalDemo} row can start with, in front of its "Remove" button. */
const removalLeads = {
  none: "Nothing",
  link: "A link, and the hook is told to focus the button",
  field: "A hidden field",
  unseen: "A button that is not shown, in the last row only",
  disabled: "A button that cannot be pressed",
} as const

/** One key of {@link removalLeads}. */
type RemovalLead = keyof typeof removalLeads

/**
 * A `Notice` the reader can close, and a button that brings it back, so the browser check can
 * press the close button and see the caller hide it.
 */
function DismissibleNoticeDemo() {
  const shown = useSignal(true)
  return shown.value
    ? (
      <Notice
        data-e2e="notice-dismissible"
        onDismiss={() => shown.value = false}
        dismissLabel="Hide this message"
        action={<Button size="sm" variant="outline">Keep your account</Button>}
      >
        This account lives only in this browser. Add a sign-in method to keep it.
      </Notice>
    )
    : (
      <Button
        size="sm"
        variant="outline"
        data-e2e="notice-show-again"
        onClick={() => shown.value = true}
      >
        Show the notice again
      </Button>
    )
}

/**
 * A polite `Notice` with `keepRegion`, starting empty so its live region is already in the page
 * before the text arrives.
 */
function LateNoticeDemo() {
  const shown = useSignal(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  return (
    <>
      <Button
        ref={triggerRef}
        size="sm"
        variant="outline"
        class="self-start"
        data-e2e="notice-late-show"
        onClick={() => shown.value = !shown.value}
      >
        {shown.value ? "Hide late notice" : "Show late notice"}
      </Button>
      <Notice
        keepRegion
        tone="success"
        data-e2e="notice-late"
        onDismiss={() => {
          shown.value = false
          triggerRef.current?.focus()
        }}
      >
        {shown.value ? "Changes saved to this device." : null}
      </Notice>
    </>
  )
}

/**
 * A list whose rows are removed behind a confirmation, with a pretend request that "Refuse the next
 * removal" makes fail. It shows `ErrorState` with `focusOnAppear` (the refusal in the dialog takes
 * focus), `useFreshError` (the dialog opens again without it) and `useFocusAfterRemoval` (a removed
 * row hands focus to its neighbour, or to "Bring everyone back", the hook's fallback).
 *
 * The rest sits in a collapsed "Test controls" disclosure, for `pages/e2e/ui/removal.spec.ts`,
 * which drives every one: a removal that takes the row at once and ends by hand, a removal whose
 * dialog closes while the request is held until "End the request" takes the row off the list (the
 * person has moved on to that button meanwhile), a person who leaves with no removal running, and
 * rows that start with something other than their button. The
 * status line there is written from an effect that runs after the hook's, so a check that reads it
 * knows the hook has finished with that state. The disclosure is a `group/code`, the name the
 * card's own Code disclosure uses, so its chevron needs no class outside the theme's class list;
 * the nearest `group/code` to that chevron is this disclosure.
 */
function RemovalDemo() {
  const [people, setPeople] = useState(REMOVAL_PEOPLE)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [refusal, setRefusal] = useState<{ id: string; message: string } | null>(null)
  const [refuse, setRefuse] = useState(false)
  const [skipEarlier, setSkipEarlier] = useState(false)
  const [atOnce, setAtOnce] = useState(false)
  const [held, setHeld] = useState(false)
  const [lead, setLead] = useState<RemovalLead>("none")
  const list = useRef<HTMLUListElement>(null)
  const reset = useRef<HTMLButtonElement>(null)
  useFocusAfterRemoval(list, people, removingId, {
    fallback: () => reset.current,
    earlier: !skipEarlier,
    target: lead === "link" ? (row) => row.querySelector("button") : undefined,
  })
  const state = `on the list: ${people.join(", ") || "nobody"} · removing ${removingId ?? "nobody"}`
  const [settled, setSettled] = useState(state)
  useEffect(() => setSettled(state), [state])
  const leave = (id: string) => setPeople((current) => current.filter((name) => name !== id))
  const remove = (id: string, attempt: number) => {
    setRemovingId(id)
    if (atOnce) return leave(id)
    if (held) return
    setTimeout(() => {
      if (refuse) {
        const message = attempt === 1
          ? `${id} could not be removed.`
          : `${id} still could not be removed.`
        setRefusal({ id, message })
      } else {
        setRefusal(null)
        leave(id)
      }
      setRemovingId(null)
    }, REMOVAL_REQUEST_MS)
  }
  return (
    <Stack data-e2e="removal-demo">
      <Checkbox
        checked={refuse}
        onChange={(event) => setRefuse(event.currentTarget.checked)}
      >
        Refuse the next removal
      </Checkbox>
      <ul ref={list} class="flex flex-col gap-2">
        {people.map((name) => (
          <RemovalRow
            key={name}
            name={name}
            lead={lead === "unseen" && name !== people.at(-1) ? "none" : lead}
            pending={removingId === name}
            closeOnConfirm={held}
            error={refusal?.id === name ? refusal.message : null}
            onRemove={remove}
          />
        ))}
      </ul>
      <Cluster>
        <Button
          ref={reset}
          variant="outline"
          data-e2e="removal-reset"
          onClick={() => setPeople(REMOVAL_PEOPLE)}
        >
          Bring everyone back
        </Button>
      </Cluster>
      <details class="group/code" data-e2e="removal-test-controls">
        <summary class="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md text-sm font-medium text-muted select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-hidden sm:min-h-9 [&::-webkit-details-marker]:hidden">
          <IconChevronRight class="size-4 shrink-0 transition-transform group-open/code:rotate-90 group-open/code:[&:dir(rtl)]:-rotate-90" />
          Test controls
        </summary>
        <Stack class="pt-2">
          <Cluster>
            <Checkbox
              checked={skipEarlier}
              onChange={(event) => setSkipEarlier(event.currentTarget.checked)}
            >
              Skip earlier rows
            </Checkbox>
            <Checkbox
              checked={atOnce}
              onChange={(event) => setAtOnce(event.currentTarget.checked)}
            >
              Take the row at once, and end the request by hand
            </Checkbox>
            <Checkbox
              checked={held}
              onChange={(event) => setHeld(event.currentTarget.checked)}
            >
              Close the dialog and hold the request
            </Checkbox>
          </Cluster>
          <RadioGroup
            legend="Each row starts with"
            name="guide-removal-lead"
            options={entries(removalLeads).map(([value, label]) => ({ value, label }))}
            value={lead}
            onChange={(value) => setLead(value as RemovalLead)}
          />
          <Cluster>
            <Button variant="outline" data-e2e="removal-leave" onClick={() => leave("Grace")}>
              Grace leaves by herself
            </Button>
            <Button
              variant="outline"
              data-e2e="removal-end"
              onClick={() => {
                if (held && removingId) leave(removingId)
                setRemovingId(null)
              }}
            >
              End the request
            </Button>
          </Cluster>
          <DemoNote e2e="removal-settled">{settled}</DemoNote>
        </Stack>
      </details>
    </Stack>
  )
}

/**
 * One row of {@link RemovalDemo}: a name, what the row starts with, its "Remove" button and the
 * dialog that confirms it. It counts the attempts since its dialog opened, so the demo can word a
 * second refusal differently.
 */
function RemovalRow(
  { name, lead, pending, closeOnConfirm, error, onRemove }: {
    name: string
    lead: RemovalLead
    pending: boolean
    closeOnConfirm: boolean
    error: string | null
    onRemove: (id: string, attempt: number) => void
  },
) {
  const [asking, setAsking] = useState(false)
  const attempts = useRef(0)
  const [shown, opened] = useFreshError(error, pending)
  return (
    <li class="flex items-center justify-between gap-3" data-e2e="removal-row">
      <span class="text-sm">{name}</span>
      {lead === "link" && <a href="#demo-ErrorState" class="text-sm underline">About {name}</a>}
      {lead === "field" && <input type="hidden" name="person" value={name} />}
      {lead === "unseen" && <button type="button" hidden>Not shown</button>}
      {lead === "disabled" && (
        <Button variant="outline" size="sm" disabled>
          Archive {name}
        </Button>
      )}
      <Button
        variant="outline"
        size="sm"
        busy={pending}
        onClick={() => {
          opened()
          attempts.current = 0
          setAsking(true)
        }}
      >
        Remove {name}
      </Button>
      {asking && (
        <ConfirmDialog
          title={`Remove ${name}?`}
          confirmLabel="Remove"
          cancelLabel="Keep"
          tone="danger"
          busy={pending}
          busyLabel="Removing…"
          dataE2E="removal-dialog"
          onConfirm={() => {
            onRemove(name, ++attempts.current)
            if (closeOnConfirm) setAsking(false)
          }}
          onCancel={() => setAsking(false)}
        >
          <Stack>
            <p class="text-sm text-muted">{name} loses access right away.</p>
            <ErrorState focusOnAppear message={shown} dataE2E="removal-error" />
          </Stack>
        </ConfirmDialog>
      )}
    </li>
  )
}

/** The cooldown in the `ResendButton` demo: short, so a reader sees the button come back. */
const RESEND_DEMO_COOLDOWN_MS = 5_000
/** How long the demo's pretend resend takes. */
const RESEND_DEMO_SEND_MS = 800

/**
 * A "Check your inbox" card that opens with the button ready. A press is busy for a moment, then
 * starts a 5-second cooldown, as a caller's server round trip would, and the line counts down
 * until the button comes back; the line under the card counts the resends.
 * `pages/e2e/ui/resend-button.spec.ts` drives it.
 *
 * "Make resends fail" shows the failure path: busy clears, `readyAt` stays, the button stays and
 * the card shows the error. "Restart the cooldown" sets a new `readyAt` without a press, as a
 * caller might for another reason, so a reader can see that no "sent" line follows a failure. It
 * sets `readyAt` half a second off a whole second, as if the mail went out half a second before,
 * as a page opened mid-cooldown would, so the countdown starts mid-second like a server-rendered
 * one. "Leave busy unset" sends without ever setting `busy`, as a caller that skips it would.
 *
 * It opens ready, not counting down, so the card never changes height on its own: a card that
 * grew a few seconds after load moved every card below it while the page checks scrolled to them.
 */
function ResendButtonDemo() {
  const readyAt = useSignal<number | undefined>(undefined)
  const busy = useSignal(false)
  const fail = useSignal(false)
  const failed = useSignal(false)
  const resends = useSignal(0)
  const failures = useSignal(0)
  const noBusy = useSignal(false)

  return (
    <Stack gap="sm" class="max-w-sm" data-e2e="resend-button-demo">
      <Card>
        <CardHeader title="Check your inbox" headingLevel={4} />
        <CardBody>
          <Stack gap="sm">
            <p class="text-sm">
              We sent a sign-in link to{" "}
              <strong>ana@example.com</strong>. It works once, for 15 minutes.
            </p>
            <ResendButton
              label="Send a new link"
              waitingText={(seconds) =>
                `Not there? Check your spam folder. You can send a new link in ${seconds} ${
                  seconds === 1 ? "second" : "seconds"
                }.`}
              sentText="A new link is on its way. Earlier links still work until one is used."
              busy={busy.value}
              readyAt={readyAt.value}
              onResend={() => {
                if (!noBusy.value) busy.value = true
                failed.value = false
                setTimeout(() => {
                  if (fail.value) {
                    failed.value = true
                    failures.value += 1
                  } else {
                    readyAt.value = Date.now() + RESEND_DEMO_COOLDOWN_MS
                    resends.value += 1
                  }
                  busy.value = false
                }, RESEND_DEMO_SEND_MS)
              }}
            />
            <p role="alert" class="text-sm text-danger empty:hidden">
              {failed.value ? "We could not send a new link. Try again." : null}
            </p>
          </Stack>
        </CardBody>
      </Card>
      <Checkbox
        checked={fail.value}
        onChange={(event) => fail.value = event.currentTarget.checked}
      >
        Make resends fail
      </Checkbox>
      <Checkbox
        checked={noBusy.value}
        onChange={(event) => noBusy.value = event.currentTarget.checked}
      >
        Leave busy unset
      </Checkbox>
      <Button
        variant="ghost"
        class="-ms-3 self-start"
        onClick={() => readyAt.value = Date.now() + RESEND_DEMO_COOLDOWN_MS - 500}
      >
        Restart the cooldown
      </Button>
      <DemoNote>
        resends: <span data-e2e="resend-button-demo-count">{resends.value}</span>, failed:{" "}
        <span data-e2e="resend-button-demo-failures">{failures.value}</span>
      </DemoNote>
    </Stack>
  )
}

/** The draft the `ErrorSummary` card starts from: two tags the demo's check calls broken. */
const ERROR_SUMMARY_DRAFT = `# Pricing, explained

Every plan starts free.

<CostCalc users={500} />

What you pay grows with use.

<Chart year={2026} />

- <Gauge level={3} />
`

/**
 * The demo's own check: a line holding a tag other than `<Chart>` is a problem. A real editor asks
 * its server.
 */
function draftProblems(draft: string): ErrorSummaryItem[] {
  return draft.split("\n").flatMap((text, index) => {
    const tag = /<([A-Z][A-Za-z]*)/.exec(text)?.[1]
    if (!tag || tag === "Chart") return []
    const line = index + 1
    return [{
      key: `${line}:${tag}`,
      label: `Line ${line}`,
      message: `There's no component called ${tag}.`,
    }]
  })
}

/**
 * A Markdown draft over its problems: a row's button selects its line in the textarea, and fixing
 * the last line empties the list, which the status line says.
 */
function ErrorSummaryDemo() {
  const draft = useSignal(ERROR_SUMMARY_DRAFT)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const items = draftProblems(draft.value)
  return (
    <Stack>
      <Field id="guide-error-summary-draft" label="Post">
        <Textarea
          ref={textarea}
          rows={12}
          class="font-mono"
          data-e2e="error-summary-draft"
          value={draft.value}
          onInput={(event) => draft.value = event.currentTarget.value}
        />
      </Field>
      <ErrorSummary
        data-e2e="error-summary"
        title={items.length === 1
          ? "1 problem in this post"
          : `${items.length} problems in this post`}
        items={items}
        onSelect={(item) => {
          if (textarea.current) selectTextareaLine(textarea.current, Number(item.key.split(":")[0]))
        }}
      >
        Readers won't see these lines. The rest of the post shows as written.
      </ErrorSummary>
    </Stack>
  )
}

export const feedbackDemos = {
  EmptyState: {
    summary: "What a list, a table or a search shows when it has no rows yet.",
    wide: true,
    props: [
      { name: "title", type: "string", description: "What is missing." },
      {
        name: "headingLevel",
        type: "1 | 2 | 3 | 4",
        default: `3`,
        description:
          "The title's heading tag; 1 when the empty state is the whole page. Same size.",
      },
      { name: "description", type: "string", description: "Why, or what to do next." },
      { name: "icon", type: "ComponentChildren", description: "A glyph above the title." },
      { name: "action", type: "ComponentChildren", description: "A button that fills the list." },
      {
        name: "inset",
        type: "boolean",
        default: `false`,
        description: "No box, a card body's padding: for an empty section inside a Card.",
      },
    ],
    snippet: `<EmptyState
  icon={<IconFolder class="size-5" />}
  title="No invoices yet"
  description="Invoices appear here once a customer is billed."
  action={<Button size="sm">New invoice</Button>}
/>

// A 404 page whose whole content is the empty state:
<EmptyState headingLevel={1} title="Page not found" />

// An empty section inside a card, in place of its CardBody:
<Card>
  <CardHeader title="Devices" />
  <EmptyState
    inset
    title="No devices yet"
    action={<Button size="sm">Add device</Button>}
  />
</Card>`,
    render: () => <EmptyStateDemo />,
  },
  ErrorBoundary: {
    summary:
      "Catches a view that throws while it renders and shows a reload screen instead of a blank page.",
    wide: false,
    props: [
      {
        name: "onError",
        type: "(error: unknown, errorInfo: ErrorInfo) => void",
        description:
          "Called once with each caught error and, when Preact has one, its component stack, for your reporter.",
      },
      {
        name: "onReload",
        type: "() => void",
        default: "location.reload()",
        description: "What the button does. Afterwards the boundary shows its children again.",
      },
      {
        name: "title",
        type: "string",
        default: `"Something went wrong."`,
        description: "The headline.",
      },
      {
        name: "description",
        type: "string",
        default: `"Reloading the page usually fixes it."`,
        description: "The line under it.",
      },
      {
        name: "reloadLabel",
        type: "string",
        default: `"Reload the page"`,
        description: "The button's text.",
      },
      {
        name: "headingLevel",
        type: "1 | 2 | 3 | 4",
        default: `3`,
        description: "The title's heading tag; 1 when the boundary guards the whole page.",
      },
    ],
    snippet: `<ErrorBoundary onError={reportError} headingLevel={1}>
  <App />
</ErrorBoundary>`,
    render: () => <ErrorBoundaryDemo />,
  },
  ErrorState: {
    summary:
      "The message for an expected failure, where its result would have been; nothing when there is none.",
    wide: false,
    snippet: `<ErrorState message={error.value} />

// A refusal inside the dialog that asked: it takes focus, and is gone when the dialog opens again.
const [shown, opened] = useFreshError(error, pending)
<ErrorState focusOnAppear message={shown} />

// A removed row hands focus to the row that took its place.
useFocusAfterRemoval(list, ids, removingId, { fallback: () => addButton.current })`,
    render: () => (
      <Stack gap="lg">
        <Stack>
          <ErrorState message="The report could not be generated: no accounts are connected." />
          <ErrorState message="" />
          <DemoNote>The second one has an empty message, so nothing shows.</DemoNote>
        </Stack>
        <RemovalDemo />
      </Stack>
    ),
  },
  ErrorSummary: {
    summary:
      "A titled list of problems in what the reader is editing, each row a button that takes them to it.",
    wide: true,
    props: [
      { name: "title", type: "string", description: "The panel's title; it names the region." },
      { name: "children", type: "ComponentChildren", description: "One line under the title." },
      {
        name: "items",
        type: "readonly ErrorSummaryItem[]",
        description:
          "`{ key, label, message }` per problem: the row's button and what is wrong. With none, only the status line is drawn.",
      },
      {
        name: "onSelect",
        type: "(item: ErrorSummaryItem, index: number) => void",
        description: "Takes the reader to the problem, such as with `selectTextareaLine`.",
      },
      {
        name: "countMessage",
        type: "(count: number) => string",
        default: `"2 problems"`,
        description: "The polite status line's text while there are problems.",
      },
      {
        name: "noneMessage",
        type: "string",
        default: `"No problems left."`,
        description: "The status line's text once the last problem is gone.",
      },
    ],
    snippet: `const textarea = useRef<HTMLTextAreaElement>(null)

<ErrorSummary
  title="2 problems in this post"
  items={problems.map((p) => ({ key: \`\${p.line}\`, label: \`Line \${p.line}\`, message: p.message }))}
  onSelect={(_, index) => selectTextareaLine(textarea.current!, problems[index].line)}
>
  Readers won't see these lines. The rest of the post shows as written.
</ErrorSummary>`,
    render: () => <ErrorSummaryDemo />,
  },
  Notice: {
    summary: "A page-wide banner: a trial that ends soon, a change that saved, a failed payment.",
    wide: true,
    props: [
      {
        name: "tone",
        type: `"info" | "warning" | "success" | "danger"`,
        default: `"info"`,
        description: "The border, the tint and the glyph.",
      },
      { name: "title", type: "string", description: "The first line, in a heavier weight." },
      { name: "children", type: "ComponentChildren", description: "The body under the title." },
      {
        name: "action",
        type: "ComponentChildren",
        description: "A button or link: under the text on a phone, beside it from `sm`.",
      },
      {
        name: "urgent",
        type: "boolean",
        default: `false`,
        description: 'Interrupts the screen reader (`role="alert"`). It wins over `live`.',
      },
      {
        name: "live",
        type: "boolean",
        default: `true`,
        description:
          'A polite status (`role="status"`) that a screen reader reads out when it appears. `false` drops the role, for standing instructions that the reader should find while reading.',
      },
      {
        name: "keepRegion",
        type: "boolean",
        default: `false`,
        description:
          "Keeps an empty `sr-only` live region in the page while title, body and action are all empty, so a notice that appears later is announced. Has no effect when `live` is `false` and `urgent` is `false`.",
      },
      {
        name: "onDismiss",
        type: "() => void",
        description:
          "Draws a close button in the top corner at the inline end and calls this when it is pressed. The caller hides the notice.",
      },
      {
        name: "dismissLabel",
        type: "string",
        default: `"Dismiss"`,
        description: "The close button's accessible name.",
      },
    ],
    snippet: `<Notice
  tone="warning"
  title="Your trial ends in 3 days"
  action={<Button size="sm">Add a payment method</Button>}
>
  Add a payment method to keep your data.
</Notice>

// A failure the reader must act on, heard now:
<Notice
  tone="danger"
  urgent
  title="Payment failed"
  action={<Button size="sm" href="/billing">Update card</Button>}
>
  Your card was declined, so the plan renews on the free tier.
</Notice>

// A one-line body is centred on its action; a longer one keeps its first line at the top:
<Notice action={<Button size="sm" variant="outline">Review</Button>}>
  Two invoices are waiting for your approval.
</Notice>

// Standing instructions that arrive after a fetch, found while reading:
<Notice live={false} title="Public demo">
  Anyone can sign in with this account.
</Notice>

// A polite notice that appears after load, keeping its live region in the page while empty:
<Notice keepRegion tone="success" onDismiss={() => saved.value = false}>
  {saved.value ? "Changes saved to this device." : null}
</Notice>

// One the reader can close; the caller hides it and remembers that:
{shown.value && (
  <Notice
    onDismiss={() => shown.value = false}
    dismissLabel="Hide this message"
    action={<Button size="sm" variant="outline" href="/keep">Keep your account</Button>}
  >
    This account lives only in this browser. Add a sign-in method to keep it.
  </Notice>
)}`,
    render: () => (
      <Stack>
        {entries(noticeTones).map(([tone, { title, body, action, href }]) => (
          <Notice
            key={tone}
            tone={tone}
            title={title}
            data-tone={tone}
            action={action &&
              (href
                ? <Button size="sm" href={href}>{action}</Button>
                : <Button size="sm">{action}</Button>)}
          >
            {body}
          </Notice>
        ))}
        <Notice
          data-e2e="notice-one-line"
          action={<Button size="sm" variant="outline">Review</Button>}
        >
          Two invoices are waiting for your approval.
        </Notice>
        <Notice
          data-e2e="notice-long"
          action={<Button size="sm" variant="outline">Review</Button>}
        >
          The sync of your workspace paused overnight while the server was updated, and the changes
          you made offline were kept in this browser. They are sent the next time you open the app,
          in the order you made them, and anyone who opens the same record meanwhile sees the older
          copy until then, with a note that newer changes wait.
        </Notice>
        <DismissibleNoticeDemo />
        <LateNoticeDemo />
      </Stack>
    ),
  },
  LoadingSpinner: {
    summary:
      "A spinning circle for something that is loading, with an optional caption, which stands still when the system asks for reduced motion.",
    wide: true,
    props: [
      {
        name: "label",
        type: "string",
        description: "A caption under the spinner, which a screen reader also hears.",
      },
      {
        name: "loadingLabel",
        type: "string",
        default: `"Loading"`,
        description: "The hidden word a screen reader hears when there is no `label`.",
      },
      {
        name: "size",
        type: `"sm" | "md" | "lg"`,
        default: `"md"`,
        description: "The spinner's size.",
      },
    ],
    snippet: `<LoadingSpinner size="lg" label="Loading transactions…" />

// An app's first load: the whole screen
<LoadingSpinner size="lg" label="Loading your workspace…" class="min-h-dvh bg-canvas" />`,
    render: () => (
      <Stack>
        <SpinnerDemo />
        <LoadingSpinner
          size="lg"
          label="Loading your workspace…"
          class="h-64 rounded-lg border border-subtle bg-canvas"
        />
        <DemoNote>
          The full-page recipe, held to a fixed height here; in an app, min-h-dvh makes it the whole
          window.
        </DemoNote>
      </Stack>
    ),
  },
  LoadingSkeleton: {
    summary:
      "Grey placeholder cards that hold a page's shape while its content loads, or a form's fields inside a card, and stop pulsing when the system asks for reduced motion.",
    wide: false,
    snippet: `<LoadingSkeleton rows={1} />

// Inside a card, in place of a form's fields: no card of its own.
<LoadingSkeleton fields={2} />`,
    render: () => (
      <Stack gap="lg">
        <LoadingSkeleton rows={1} />
        <div class="pc-card">
          <div class="pc-card-body">
            <LoadingSkeleton fields={2} />
          </div>
        </div>
        <DemoNote>
          With fields, a form's shape and no card of its own, for a card body whose form is on its
          way.
        </DemoNote>
      </Stack>
    ),
  },
  Modal: {
    summary:
      "A native `<dialog>` that keeps focus inside, respects `autofocus` and moves focus from the close button to the first editable field on open (the selected radio button if a named group comes first).",
    wide: true,
    props: [
      {
        name: "open",
        type: "boolean",
        description:
          "Whether it is open; leave it out and use `defaultOpen` to let it keep its own.",
      },
      {
        name: "onClose",
        type: "() => boolean | void",
        description:
          "Called on every close attempt. Return `false` to keep it open. If a nested dialog’s opener disappears and focus is lost when the dialog closes, the first available control in the outer dialog takes focus.",
      },
      { name: "title", type: "ComponentChildren", description: "The heading, and its name." },
      {
        name: "cancelLabel",
        type: "string",
        description: "The close button's name; without it there is no close button.",
      },
      {
        name: "footer",
        type: "ComponentChildren",
        description: "The buttons at the end, laid out as `DialogActions` lays them out.",
      },
      {
        name: "tone",
        type: `"default" | "danger"`,
        default: `"default"`,
        description: "`danger` tints the dialog red.",
      },
      {
        name: "closeOnBackdrop",
        type: "boolean",
        default: "true",
        description: "Whether a click on the backdrop closes it.",
      },
      {
        name: "titleId / ariaDescribedBy",
        type: "string",
        description:
          "The title's id, generated when left out, and the id of the text that describes the dialog.",
      },
    ],
    snippet: `<Modal
  open={open.value}
  onClose={() => open.value = false}
  title="Rename the list"
  cancelLabel="Close"
  footer={<Button onClick={save}>Save</Button>}
>
  <label>List name <input name="name" /></label>
</Modal>`,
    render: () => <ModalDemo />,
  },
  HelpPopover: {
    summary:
      "A help button that opens a short explanation in a panel, on the browser's own `popover`: it opens, closes on Escape or a click outside, and returns focus with no JavaScript; once hydrated, Tab and Shift+Tab wrap inside the open panel, and the Escape that closes it leaves a `Modal` around it open.",
    wide: false,
    props: [
      {
        name: "label",
        type: "string",
        description: "The trigger's visible text, and its name.",
      },
      {
        name: "title",
        type: "ComponentChildren",
        description: "The panel's heading, and its name.",
      },
      { name: "children", type: "ComponentChildren", description: "The explanation." },
      {
        name: "closeLabel",
        type: "string",
        default: `"Close"`,
        description: "The close button's name.",
      },
      {
        name: "id",
        type: "string",
        description: "The panel's id; pass one when the page is rendered in separate pieces.",
      },
    ],
    snippet: `<HelpPopover label="How sorting works" title="How sorting works">
  <p>The list is sorted by due date, earliest first.</p>
</HelpPopover>`,
    render: () => <HelpPopoverDemo />,
  },
  ...hoverCardDemos,
  DialogActions: {
    summary:
      "A dialog's button row: Cancel then the submit, stacked full width on a phone with the submit at the bottom, right-aligned from `sm`.",
    wide: false,
    props: [
      {
        name: "class",
        type: "string",
        description: "Utilities added after the row's own, for anything that is not its layout.",
      },
    ],
    snippet: `<form onSubmit={rename}>
  <Stack>
    <Input aria-label="List name" value={name} />
    <DialogActions>
      <Button variant="outline" onClick={close}>Cancel</Button>
      <Button type="submit">Rename</Button>
    </DialogActions>
  </Stack>
</form>`,
    render: () => (
      <form
        class="rounded-lg border border-subtle bg-surface p-6"
        data-e2e="dialog-actions-demo"
        onSubmit={(event) => event.preventDefault()}
      >
        <Stack>
          <Input aria-label="List name" value="Groceries" />
          <DialogActions data-e2e="dialog-actions-row">
            <Button variant="outline" type="button">Cancel</Button>
            <Button type="submit">Rename</Button>
          </DialogActions>
        </Stack>
      </form>
    ),
  },
  ConfirmDialog: {
    summary:
      "Asks the user to confirm an action before it happens, with two labelled buttons, or three when the decision has a second answer.",
    wide: true,
    props: [
      { name: "title", type: "ComponentChildren", description: "The question." },
      { name: "message", type: "ComponentChildren", description: "What will happen." },
      {
        name: "onConfirm",
        type: "(event) => boolean | void",
        description: "Called on confirm; the dialog stays open until you unmount it.",
      },
      {
        name: "onCancel",
        type: "() => boolean | void",
        description:
          "Cancel calls `onCancel` and leaves the dialog open until you unmount it, while Escape, the close button and enabled backdrop clicks call it and close the dialog unless it returns `false`.",
      },
      {
        name: "confirmLabel",
        type: "string",
        default: `"Confirm"`,
        description: "The confirming button's text.",
      },
      {
        name: "cancelLabel",
        type: "string",
        default: `"Cancel"`,
        description: "The cancelling button's text.",
      },
      {
        name: "closeLabel",
        type: "string",
        default: `"Close"`,
        description:
          "The cross cancels the dialog. It is hidden when its name matches a footer button, ignoring case and surrounding spaces.",
      },
      {
        name: "tone",
        type: `"default" | "danger"`,
        default: `"default"`,
        description: "`danger` confirms in red.",
      },
      {
        name: "busy / busyLabel",
        type: "boolean / string",
        default: "false",
        description:
          "While the confirmed work runs: a spinner and the busy label on confirm, presses ignored, and no way to cancel.",
      },
      {
        name: "secondaryAction",
        type: `{ label, onClick, variant?: "secondary" | "danger", dataE2E? }`,
        description:
          "A third button between cancel and confirm, such as Stop now. Its variant defaults to `secondary` and its `data-e2e` to `confirm-dialog-secondary`; like confirm, it does not close the dialog. A blank label draws no button.",
      },
      {
        name: "busyAction",
        type: `"confirm" | "secondary"`,
        default: `"confirm"`,
        description:
          "Which button shows the spinner while `busy`; the other is disabled. `secondary` without a second action counts as `confirm`.",
      },
      {
        name: "confirmDataE2E / cancelDataE2E",
        type: "string",
        default: `"confirm-dialog-confirm" / "confirm-dialog-cancel"`,
        description: "The buttons' `data-e2e` hooks.",
      },
      {
        name: "closeOnBackdrop",
        type: "boolean",
        default: "false",
        description:
          "Whether a click on the backdrop cancels. Off, so a stray click never decides; use `Modal` for a panel with no stakes.",
      },
      {
        name: "titleId",
        type: "string",
        description: "Replaces the id the dialog generates for its title.",
      },
    ],
    snippet: `// Mounted to open, unmounted to close.
{confirming.value && (
  <ConfirmDialog
    title="Delete invoice INV-0007?"
    message="This cannot be undone."
    confirmLabel="Delete"
    cancelLabel="Keep it"
    tone="danger"
    busy={deleting.value}
    busyLabel="Deleting…"
    onConfirm={() => deleteInvoice().then(() => confirming.value = false)}
    onCancel={() => confirming.value = false}
  />
)}`,
    render: () => <ConfirmDialogDemo />,
  },
  UnsavedGuard: {
    summary:
      "Asks before leaving a page with unsaved changes: the browser's question on close or reload, and a dialog on an in-app link, on a navigation the app starts from code, and on the browser's Back and Forward buttons.",
    wide: true,
    props: [
      {
        name: "when",
        type: "boolean",
        description:
          "Whether there are unsaved changes. When it turns `false` while the dialog is open, because a save finished, the dialog closes and the navigation runs.",
      },
      {
        name: "navigate",
        type: "(href: string) => void",
        description: "The router port, called with the link's path, query and hash on Leave.",
      },
      {
        name: "owns",
        type: "(url: URL) => boolean",
        description: "Which addresses the router handles; any other link is the browser's.",
      },
      {
        name: "onDiscard",
        type: "() => void",
        description: "Called on Leave, before the navigation, to drop the changes.",
      },
      {
        name: "leaveGuard",
        type: "LeaveGuard",
        description:
          "The app's `createLeaveGuard()`. A button or shortcut that calls `leaveGuard.navigate(go)` gets the same dialog: Leave runs `go`, Stay drops it. With nothing unsaved, `go` runs at once.",
      },
      {
        name: "labels",
        type: "Partial<UnsavedGuardLabels>",
        description:
          "Replaces the dialog's English words: `title`, `message`, `leave`, `stay`, and `close` for the cross in its corner.",
      },
    ],
    snippet: `// Once for the app, outside any component.
export const leaveGuard = createLeaveGuard()

<UnsavedGuard
  when={draft.value !== saved.value}
  navigate={(href) => setLocation(href)}
  owns={(url) => url.pathname.startsWith("/notes/")}
  onDiscard={() => draft.value = saved.value}
  leaveGuard={leaveGuard}
/>
<a href="/notes/7?latest" data-unsaved-ok>Load the latest version</a>
<Button onClick={() => leaveGuard.navigate(() => setLocation("/lists"))}>Lists</Button>`,
    render: () => (
      <Stack gap="lg">
        <UnsavedGuardDemo />
        <UnsavedGuardAloneDemo />
      </Stack>
    ),
  },
  Toastr: {
    summary: "Scroll through stacked notifications or press Alt+T to focus the newest one.",
    wide: true,
    props: [
      {
        name: "toasts",
        type: "ToastItem[]",
        description:
          "The stack: each toast's id, type, title (shown above the body), body, duration, an optional `action` button ({ label, onAction }, run once, then the toast is dismissed), and a `dataE2E` test hook on that toast.",
      },
      {
        name: "onDismiss",
        type: "(id: ToastId) => void",
        description:
          "Removes a toast, when its timer ends or it is dismissed; a store's `remove` fits as it is.",
      },
      {
        name: "corner",
        type: `"top-left" | "top-right" | "bottom-left" | "bottom-right"`,
        default: "Bottom below 640 px, top end from 640 px",
        description:
          "Set a corner to keep it at every width. On phones the stack spans the width and slides in from the chosen side.",
      },
      {
        name: "label",
        type: "string",
        default: `"Notifications"`,
        description: "The stack's accessible name.",
      },
      {
        name: "dismissLabel",
        type: "string",
        default: `"Dismiss"`,
        description: "The dismiss button's name.",
      },
    ],
    snippet: `app.toast.info({
  body: "Draft deleted",
  action: { label: "Undo", onAction: () => restore(draft) },
}) // no duration: stays 10 s, paused while hovered or focused; Alt+T focuses its Undo

<Toastr
  toasts={app.toast.list.value}
  onDismiss={app.toast.remove}
/>`,
    render: () => <ToastrDemo />,
  },
  ...onboardingDemos,
  ResendButton: {
    summary:
      'The "Not there?" line under "Check your inbox": a countdown sentence, then a button that sends the mail again.',
    wide: false,
    props: [
      {
        name: "onResend",
        type: "() => void",
        description: "Called on a press. The caller sends the mail again.",
      },
      {
        name: "busy",
        type: "boolean",
        default: `false`,
        description:
          "The resend is running: the button shows `busyLabel` and keeps focus. Set the new `readyAt` no later than the render that clears it.",
      },
      {
        name: "readyAt",
        type: "number",
        description:
          "When the button may be pressed again, in milliseconds since the epoch. Until then a sentence counts down, kept out of live regions. Left out, the button shows at once.",
      },
      {
        name: "label",
        type: "string",
        default: `"Send it again"`,
        description: "The button's text.",
      },
      {
        name: "busyLabel",
        type: "string",
        default: `"Sending…"`,
        description: "The button's text while `busy`.",
      },
      {
        name: "waitingText",
        type: "(seconds: number) => ComponentChildren",
        description:
          'The countdown sentence, given the whole seconds left. Defaults to "Not there? Check your spam folder. You can send it again in 45 seconds."',
      },
      {
        name: "readyText",
        type: "ComponentChildren",
        default: `"Not there? Check your spam folder."`,
        description: "The sentence before the button.",
      },
      {
        name: "sentText",
        type: "ComponentChildren",
        default: `"Sent again. Check your inbox."`,
        description:
          'The `role="status"` line that takes focus once a resend went out, since the button is gone.',
      },
    ],
    snippet: `<ResendButton
  label="Send a new link"
  readyAt={sentAt + 60_000} // a sentence counts down until then
  busy={sending}
  onResend={async () => {
    sending = true
    try {
      await api.sendLink(address)
      sentAt = Date.now() // set it before clearing busy
    } finally {
      sending = false
    }
  }}
/>`,
    render: () => <ResendButtonDemo />,
  },
  // After ResendButton, so the narrow cards above keep their columns.
  ...decisionCardDemos,
  ...dockDemos,
} satisfies DemoFragment
