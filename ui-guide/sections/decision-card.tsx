/**
 * `DecisionCard`'s card, spread at the end of the Feedback section: one card that walks a queue of
 * three items, a decision with a recommended option, a question and a to-do, the way an app moves
 * to the next item after each answer while keeping each item's draft via `defaultNote` and `onNote`.
 * A second card starts with a saved draft to show `defaultNote` open on load and pre-hydration
 * edits reported to `onNote`.
 *
 * The card on the page binds no key, because the guide page holds other demos that listen for `1`
 * and `n`. "Answer with the keyboard" opens the same queue in a `Modal`, as an app shows it on a
 * desktop: there the keys work, and the question takes focus as each item opens.
 * `pages/e2e/ui/decision-card.spec.ts` drives the keys, the focus and axe-core.
 */

import {
  Button,
  Card,
  CardBody,
  Checkbox,
  Cluster,
  DecisionCard,
  Modal,
  Stack,
} from "@spy4x/preact-ui"
import type { DecisionCardOption } from "@spy4x/preact-ui"
import { type Signal, useSignal } from "@preact/signals"
import type { DemoFragment } from "../registry.ts"

export interface QueueItem {
  id: string
  kind: string
  title: string
  meta: string
  context: string
  options?: DecisionCardOption[]
  /** The item takes a typed answer. */
  answer?: boolean
  /** The item is a to-do the reader marks done. */
  done?: boolean
}

/** The demo's queue. The recommended option is listed second, so the card's sorting shows. */
export const QUEUE: readonly QueueItem[] = [
  {
    id: "release",
    kind: "Decision",
    title: "Release the billing fix today?",
    meta: "Asked by the release agent, 12 minutes ago",
    context:
      "The fix stops a second charge when a card payment is retried after a timeout. It passed every check, and two customers were charged twice this week. Releasing today means the change goes out at 18:00, after the evening's invoices are sent. Waiting a week bundles it with the tax update, which needs its own review. Dropping it leaves the retry as it is and refunds stay manual. The release notes are drafted; the support team has the reply ready. Nothing else in the queue depends on this answer, so it can wait if the risk feels wrong.",
    options: [
      { id: "wait", label: "Wait a week", description: "Ship it with the tax update." },
      {
        id: "ship",
        label: "Release today",
        description: "Goes out at 18:00.",
        recommended: true,
      },
      { id: "drop", label: "Drop the fix", description: "Refunds stay manual." },
    ],
  },
  {
    id: "region",
    kind: "Question",
    title: "Which region should the new server run in?",
    meta: "Asked by the infrastructure agent, an hour ago",
    context: "Most customers are in Europe; the backups already live in Falkenstein.",
    answer: true,
  },
  {
    id: "domain",
    kind: "To-do",
    title: "Renew the domain before it lapses",
    meta: "Due in 9 days",
    context: "The registrar charges the card on file. Renewing early keeps the same price.",
    done: true,
  },
]

/** The demo's queue state, shared by the card on the page and the dialog. */
interface QueueState {
  index: Signal<number>
  last: Signal<string>
  drafts: Signal<Record<string, string>>
  noteCalls: Signal<number>
  pending: boolean
}

/**
 * The card for the item at `state.index`. Answering it records the answer, clears its draft and
 * moves to the next item, which mounts afresh under its own `key`.
 */
function QueueCard(
  { state, live }: { state: QueueState; live: boolean },
) {
  const item = QUEUE[state.index.value]
  const next = (answer: string) => {
    const { [item.id]: _, ...rest } = state.drafts.peek()
    state.drafts.value = rest
    state.last.value = answer
    state.index.value = (state.index.value + 1) % QUEUE.length
  }
  const withNote = (answer: string, note: string) => note === "" ? answer : `${answer} (${note})`
  return (
    <DecisionCard
      key={item.id}
      kind={item.kind}
      position={`Item ${state.index.value + 1} of ${QUEUE.length}`}
      title={item.title}
      meta={item.meta}
      context={item.context}
      options={item.options}
      defaultNote={state.drafts.peek()[item.id]}
      onNote={(note) => {
        state.drafts.value = { ...state.drafts.peek(), [item.id]: note }
        state.noteCalls.value = state.noteCalls.peek() + 1
      }}
      onChoose={item.options && ((option, note) => next(withNote(option.label, note)))}
      onSend={item.options || item.answer ? (text) => next(`"${text}"`) : undefined}
      onDone={item.done ? (note) => next(withNote("Marked done", note)) : undefined}
      notice={(note) =>
        note === ""
          ? "Answers stay in this demo; nothing is sent."
          : "Your note stays in this demo too."}
      pending={state.pending}
      autoFocus={live}
      hotkeys={live}
    />
  )
}

/** Delay used by the guarded queue demo so Playwright can hold the timer deterministically. */
const TOP_GUARD_MS = 350

/** Single wrapped paragraph long enough to exceed 6 lines at both 390 px and 1440 px. */
const TOP_CONTEXT =
  "The registrar renews the primary domain automatically thirty days before expiry, using the corporate card that ends in 4821. Before confirming the renewal, check that the billing contact address matches the latest invoice, that DNSSEC remains enabled at the registry, and that the transfer lock is still turned on for both the apex domain and its wildcard records. If the card has been replaced since the last billing cycle, update it in the registrar portal before the retry window closes so email routing and certificate renewals keep running without interruption. Once confirmed, record the invoice number in the finance ledger, verify that the updated expiry date propagates across the secondary nameservers, and archive the renewal receipt with the quarterly infrastructure records so nothing is missed during the next audit."

/** Queue shown in the guarded top-actions dialog: a tick-off item followed by a decision. */
const TOP_QUEUE: readonly QueueItem[] = [
  { ...QUEUE[2], context: TOP_CONTEXT },
  QUEUE[0],
]

function DecisionCardDemo() {
  const index = useSignal(0)
  const last = useSignal("")
  const drafts = useSignal<Record<string, string>>({})
  const noteCalls = useSignal(0)
  const pending = useSignal(false)
  const open = useSignal(false)
  const savedDraft = useSignal("Check Falkenstein first")
  const draftCalls = useSignal(0)
  const draftSent = useSignal("")
  const topOpen = useSignal(false)
  const topIndex = useSignal(0)
  const topLast = useSignal("")
  const topItem = TOP_QUEUE[topIndex.value]
  const finishTop = (answer: string) => {
    topLast.value = answer
    topIndex.value = (topIndex.value + 1) % TOP_QUEUE.length
  }
  const withNote = (answer: string, note: string) => note === "" ? answer : `${answer} (${note})`
  const state = { index, last, drafts, noteCalls, pending: pending.value }
  return (
    <Stack gap="md">
      <Card data-e2e="decision-card" data-note-calls={noteCalls.value}>
        <CardBody>
          <QueueCard state={state} live={false} />
        </CardBody>
      </Card>
      <Cluster>
        <Button variant="secondary" data-e2e="decision-card-open" onClick={() => open.value = true}>
          Answer with the keyboard
        </Button>
        <Checkbox
          checked={pending.value}
          onChange={(event) => pending.value = event.currentTarget.checked}
          data-e2e="decision-card-pending"
        >
          Saving
        </Checkbox>
      </Cluster>
      <p role="status" class="text-sm text-muted" data-e2e="decision-card-last">
        {last.value === "" ? "No answer yet." : `Last answer: ${last.value}`}
      </p>
      <Card data-e2e="decision-card-draft" data-note-calls={draftCalls.value}>
        <CardBody>
          <Stack gap="sm">
            <DecisionCard
              kind="Question"
              title="Which backup region should we use?"
              defaultNote="Check Falkenstein first"
              onNote={(note) => {
                draftSent.value = ""
                savedDraft.value = note
                draftCalls.value = draftCalls.peek() + 1
              }}
              onSend={(text) => {
                draftSent.value = text
                savedDraft.value = ""
              }}
              notice={(note) =>
                note === "" ? "Draft cleared." : "This card starts with a saved draft."}
              hotkeys={false}
            />
            <p class="text-sm text-muted" data-e2e="decision-card-draft-saved">
              {draftSent.value !== ""
                ? `Sent: "${draftSent.value}"`
                : savedDraft.value === ""
                ? "No draft saved."
                : `Saved draft: "${savedDraft.value}"`}
            </p>
          </Stack>
        </CardBody>
      </Card>
      <Card data-e2e="decision-card-top">
        <CardBody>
          <DecisionCard
            kind="To-do"
            position="Item 1 of 4"
            title="Renew the domain before it lapses"
            meta="Due in 9 days"
            context={TOP_CONTEXT}
            actionsPlacement="top"
            onDone={(note) => topLast.value = withNote("Marked done", note)}
            notice="Answers stay in this demo; nothing is sent."
            pending={pending.value}
            hotkeys={false}
          />
        </CardBody>
      </Card>
      <Cluster>
        <Button
          variant="secondary"
          data-e2e="decision-card-top-open"
          onClick={() => {
            topIndex.value = 0
            topOpen.value = true
          }}
        >
          Open guarded queue
        </Button>
      </Cluster>
      <p role="status" class="text-sm text-muted" data-e2e="decision-card-top-last">
        {topLast.value === "" ? "No answer yet." : `Last answer: ${topLast.value}`}
      </p>
      {open.value && (
        <Modal
          open
          ariaLabel="Answer the queue"
          onClose={() => {
            open.value = false
          }}
          dataE2E="decision-card-dialog"
        >
          <QueueCard state={state} live />
        </Modal>
      )}
      {topOpen.value && (
        <Modal
          open
          ariaLabel="Guarded queue"
          onClose={() => {
            topOpen.value = false
          }}
          dataE2E="decision-card-top-dialog"
        >
          <DecisionCard
            key={topItem.id}
            kind={topItem.kind}
            position={`Item ${topIndex.value + 1} of ${TOP_QUEUE.length}`}
            title={topItem.title}
            meta={topItem.meta}
            context={topItem.context}
            options={topItem.options}
            actionsPlacement="top"
            guardMs={TOP_GUARD_MS}
            onChoose={topItem.options &&
              ((option, note) => finishTop(withNote(option.label, note)))}
            onDone={topItem.done ? (note) => finishTop(withNote("Marked done", note)) : undefined}
            pending={pending.value}
            autoFocus
            hotkeys
          />
        </Modal>
      )}
    </Stack>
  )
}

export const decisionCardDemos: DemoFragment = {
  DecisionCard: {
    summary:
      "One item of a queue to answer: options numbered 1 to 9 with the recommended one first, an own answer behind `n`, or Mark done on `e`.",
    wide: true,
    props: [
      { name: "title", type: "string", description: "The question, drawn as the heading." },
      {
        name: "kind",
        type: "string",
        description: "A quiet badge above the question, such as Decision.",
      },
      {
        name: "position",
        type: "ComponentChildren",
        description: "Where the item sits in the queue, such as Decision 1 of 36.",
      },
      { name: "meta", type: "ComponentChildren", description: "A muted line under the question." },
      {
        name: "context",
        type: "string",
        description: "Plain text, never HTML; folded past 6 lines behind More.",
      },
      {
        name: "options",
        type: "{ id, label, description?, recommended? }[]",
        description: "One button each, all alike; the recommended one first; none preselected.",
      },
      {
        name: "onChoose",
        type: "(option, note: string) => void",
        description: "Called with the chosen option and the note.",
      },
      {
        name: "onSend",
        type: "(text: string) => void",
        description: "An own answer: open without options, behind the note's disclosure with them.",
      },
      {
        name: "onDone",
        type: "(note: string) => void",
        description:
          "Adds Mark done, pressed with `e` (or `mod+enter` in the open note when `onSend` is absent).",
      },
      {
        name: "defaultNote",
        type: "string",
        description:
          "Initial text for the note (or answer) field, read on mount; non-empty opens the disclosure.",
      },
      {
        name: "onNote",
        type: "(text: string) => void",
        description:
          "Called with the untrimmed text on every edit, clearing included, and when pre-hydration text is picked up.",
      },
      {
        name: "notice",
        type: "ComponentChildren | ((note: string) => ComponentChildren)",
        description:
          "The line below the actions describes each option, Send and Mark done for screen readers. A function receives the trimmed note as you type.",
      },
      { name: "pending", type: "boolean", default: "false", description: "Disables every action." },
      {
        name: "headingLevel",
        type: "1 | 2 | 3 | 4 | 5 | 6",
        default: "2",
        description: "The question's heading level; `1` when the card is the page.",
      },
      {
        name: "autoFocus",
        type: "boolean",
        default: "false",
        description: "Focuses the question on mount; key each item so the next one mounts.",
      },
      {
        name: "hotkeys",
        type: "boolean",
        default: "true",
        description:
          "Hover over a button or focus it to see its shortcut. Set to false to turn off the shortcuts and their hints.",
      },
      {
        name: "actionsPlacement",
        type: '"bottom" | "top"',
        default: '"bottom"',
        description:
          'Set to "top" on a tick-off card to place Add a note and Mark done on the first line so Mark done never moves with text length or note state.',
      },
      {
        name: "guardMs",
        type: "number",
        default: "0",
        description:
          "Milliseconds after mount during which answer clicks and hotkeys are ignored; controls stay enabled, and `n` and More keep working.",
      },
      {
        name: "labels",
        type: "Partial<DecisionCardLabels>",
        description: "Replaces any English word: Recommended, More, Mark done and the rest.",
      },
    ],
    snippet: `<Modal open ariaLabel="Answer the queue" onClose={close}>
  <DecisionCard
    key={item.id}
    autoFocus
    kind="Decision"
    position={\`Decision \${index + 1} of \${items.length}\`}
    title={item.question}
    context={item.context}
    options={item.options} // one may carry recommended: true
    onChoose={(option, note) => answer(item, option, note)} // then show the next item
    onSend={(text) => answer(item, text)}
    defaultNote={drafts[item.id]}
    onNote={(text) => saveDraft(item.id, text)}
    pending={saving.value}
  />
</Modal>`,
    render: () => <DecisionCardDemo />,
  },
}
