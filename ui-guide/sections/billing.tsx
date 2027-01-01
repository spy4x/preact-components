/**
 * The `ui/` billing components: a pricing table, the current plan's card and an upgrade prompt.
 *
 * Every form here posts to `form-demo/`, the static page `pages/build.ts` copies into the artefact,
 * as the enhanced-forms cards do: with scripts off, or with the pricing card's callback switched
 * off, a "Choose" lands there. Only `pages/serve.ts`, the local server `verify` drives, answers a
 * POST; the published GitHub Pages site answers it with `405 Method Not Allowed`.
 */

import {
  BillingInterval,
  Button,
  Card,
  CardBody,
  Checkbox,
  Cluster,
  Grid,
  PlanCard,
  type PricingPlan,
  PricingTable,
  Stack,
  StruckPrice,
  SubscriptionStatus,
  UpgradePrompt,
} from "@spy4x/preact-ui"
import { useSignal } from "@preact/signals"
import { DemoNote } from "./demo-note.tsx"
import type { DemoFragment } from "../registry.ts"

/** Where every form in this section posts while no callback takes it over. */
const FORM_DEMO_ACTION = "form-demo/"

/**
 * The pricing card's plans: a free plan under both intervals, and two paid plans per interval.
 * Business is priced per seat, so the card shows a per-unit price beside flat ones.
 */
const DEMO_PLANS: PricingPlan[] = [
  {
    id: "free",
    name: "Free",
    description: "For trying it out.",
    amount: 0,
    currency: "EUR",
    features: ["1 project", "Community support"],
  },
  {
    id: "pro-month",
    name: "Pro",
    description: "For a working team.",
    amount: 1200,
    currency: "EUR",
    interval: BillingInterval.Month,
    features: ["Unlimited projects", "Email support"],
    highlighted: true,
  },
  {
    id: "pro-year",
    name: "Pro",
    description: "For a working team.",
    amount: 12000,
    currency: "EUR",
    interval: BillingInterval.Year,
    features: ["Unlimited projects", "Email support", "Two months free"],
    highlighted: true,
  },
  {
    id: "business-month",
    name: "Business",
    description: "For several teams.",
    amount: 4900,
    currency: "EUR",
    interval: BillingInterval.Month,
    unit: "seat",
    features: ["Everything in Pro", "Single sign-on", "Priority support"],
  },
  {
    id: "business-year",
    name: "Business",
    description: "For several teams.",
    amount: 49000,
    currency: "EUR",
    interval: BillingInterval.Year,
    unit: "seat",
    features: ["Everything in Pro", "Single sign-on", "Priority support"],
  },
]

/**
 * The pricing table, with `onChoose` on by default. Switching it off leaves every "Choose" a plain
 * form post, which is also what a visitor with no script gets either way. A choice marks the table
 * `pending`, the way an app does while it opens checkout, until "Clear pending" stands in for that
 * work ending; the count shows a pending table refusing a second choice. Two more switches leave
 * `pending` alone, for a callback that returns at once, and make the callback throw, which shows
 * the `failed` label and hands the error to `reportError`. Another holds the next failure until it
 * is unchecked, so you can switch billing periods before the promise rejects.
 */
function PricingTableDemo() {
  const callbackOn = useSignal(true)
  const chosen = useSignal("nothing yet")
  const calls = useSignal(0)
  const pending = useSignal(false)
  const marksPending = useSignal(true)
  const fails = useSignal(false)
  const delay = useSignal(false)
  const release = useSignal<(() => void) | undefined>()

  return (
    <Stack>
      <Cluster>
        <Checkbox
          checked={callbackOn.value}
          onChange={(event) => callbackOn.value = event.currentTarget.checked}
          data-e2e="pricing-callback-toggle"
        >
          Hand the choice to onChoose
        </Checkbox>
        <Checkbox
          checked={marksPending.value}
          onChange={(event) => marksPending.value = event.currentTarget.checked}
          data-e2e="pricing-pending-toggle"
        >
          Mark the table pending
        </Checkbox>
        <Checkbox
          checked={fails.value}
          onChange={(event) => fails.value = event.currentTarget.checked}
          data-e2e="pricing-fail-toggle"
        >
          Make onChoose fail
        </Checkbox>
        <Checkbox
          checked={delay.value}
          onChange={(event) => {
            delay.value = event.currentTarget.checked
            if (!delay.value) release.value?.()
          }}
          data-e2e="pricing-delay"
        >
          Hold the next failure until unchecked
        </Checkbox>
      </Cluster>
      <PricingTable
        plans={DEMO_PLANS}
        action={FORM_DEMO_ACTION}
        headingLevel={4}
        onChoose={callbackOn.value
          ? (plan) => {
            chosen.value = plan.id
            calls.value += 1
            if (fails.value) {
              const error = new Error("The demo's onChoose failed on purpose")
              if (!delay.value || release.value) throw error
              return new Promise<never>((_, reject) => {
                release.value = () => {
                  release.value = undefined
                  reject(error)
                }
              })
            }
            if (marksPending.value) pending.value = true
          }
          : undefined}
        pending={pending.value}
      />
      <Cluster>
        <DemoNote>
          onChoose received: <span data-e2e="pricing-chosen">{chosen.value}</span>, called{" "}
          <span data-e2e="pricing-calls">{calls.value}</span> times
        </DemoNote>
        <Button
          variant="outline"
          size="sm"
          disabled={!pending.value}
          onClick={() => pending.value = false}
          data-e2e="pricing-clear-pending"
        >
          Clear pending
        </Button>
      </Cluster>
    </Stack>
  )
}

/** 23:30 UTC on 31 October 2026, the end of every demo plan's period. */
const PERIOD_END = new Date(Date.UTC(2026, 9, 31, 23, 30))

/**
 * One card per status, and an active plan set to stop at the end of its period. The first card
 * hands "Manage billing" to `onSubmit`, which marks it `pending` the way an app does while it opens
 * the billing portal, until "Clear pending" stands in for that work ending. Two switches leave
 * `pending` alone, for a callback that returns at once, and make the callback reject, which shows
 * the `failed` label and hands the error to `reportError`.
 */
function PlanCardDemo() {
  const price = { amount: 1200, currency: "EUR", interval: BillingInterval.Month }
  const calls = useSignal(0)
  const pending = useSignal(false)
  const marksPending = useSignal(true)
  const fails = useSignal(false)
  return (
    <Stack>
      <Cluster>
        <Checkbox
          checked={marksPending.value}
          onChange={(event) => marksPending.value = event.currentTarget.checked}
          data-e2e="plan-pending-toggle"
        >
          Mark the card pending
        </Checkbox>
        <Checkbox
          checked={fails.value}
          onChange={(event) => fails.value = event.currentTarget.checked}
          data-e2e="plan-fail-toggle"
        >
          Make onSubmit fail
        </Checkbox>
      </Cluster>
      <Cluster>
        <DemoNote>
          The first card's onSubmit was called <span data-e2e="plan-calls">{calls.value}</span>{" "}
          times
        </DemoNote>
        <Button
          variant="outline"
          size="sm"
          disabled={!pending.value}
          onClick={() => pending.value = false}
          data-e2e="plan-clear-pending"
        >
          Clear pending
        </Button>
      </Cluster>
      <Grid>
        <PlanCard
          planName="Pro"
          status={SubscriptionStatus.Active}
          price={price}
          periodEnd={PERIOD_END}
          manageAction={FORM_DEMO_ACTION}
          onSubmit={() => {
            calls.value += 1
            if (fails.value) {
              return Promise.reject(new Error("The demo's onSubmit failed on purpose"))
            }
            if (marksPending.value) pending.value = true
          }}
          pending={pending.value}
          headingLevel={4}
        />
        <PlanCard
          planName="Pro"
          status={SubscriptionStatus.PastDue}
          price={price}
          periodEnd={PERIOD_END}
          manageAction={FORM_DEMO_ACTION}
          headingLevel={4}
        />
        <PlanCard
          planName="Pro"
          status={SubscriptionStatus.Trialing}
          price={price}
          periodEnd={PERIOD_END}
          manageAction={FORM_DEMO_ACTION}
          headingLevel={4}
        />
        <PlanCard
          planName="Pro"
          status={SubscriptionStatus.Active}
          price={price}
          periodEnd={PERIOD_END}
          cancelAtPeriodEnd
          manageAction={FORM_DEMO_ACTION}
          headingLevel={4}
        />
        <PlanCard
          planName="Pro"
          status={SubscriptionStatus.Incomplete}
          price={price}
          manageAction={FORM_DEMO_ACTION}
          headingLevel={4}
        />
        <PlanCard
          planName="Pro"
          status={SubscriptionStatus.Canceled}
          periodEnd={PERIOD_END}
          manageAction={FORM_DEMO_ACTION}
          headingLevel={4}
        />
        <PlanCard
          planName="Pro"
          status={SubscriptionStatus.Paused}
          price={price}
          manageAction={FORM_DEMO_ACTION}
          headingLevel={4}
        />
      </Grid>
      <PlanOfferDemo />
    </Stack>
  )
}

/**
 * Plans on offer, as a pricing page draws them. The first row has no status, a caller-formatted price
 * with a second price line, a checklist, a link action and footnotes on the highlighted card, and a
 * quieter card with no price beside it. The second row has three cards, one with a title that wraps.
 * All join the grid's rows with `subgrid`, so in each row the titles and the buttons line up.
 */
function PlanOfferDemo() {
  return (
    <Stack>
      <PlanOfferPair />
      <PlanOfferTwoWays />
      <PlanOfferCompare />
      <PlanOfferTrio />
    </Stack>
  )
}

/** A settings line whose current price is lower than the regular one. */
function StruckPriceDemo() {
  return (
    <Stack gap="sm">
      <p class="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span class="text-3xl font-semibold">
          <bdi>$3 a month</bdi>
        </span>
        <StruckPrice amount="$4" label="regular price" showLabel class="text-xl" />
      </p>
      <p class="text-sm text-muted">
        You keep $3 while you stay subscribed. The regular price is $4 a month.
      </p>
    </Stack>
  )
}

/** A launch offer: each current amount with the later, standard one struck out after it. */
function PlanOfferCompare() {
  const note = "Launch offer. The standard price applies once it ends."
  return (
    <Grid data-e2e="plan-card-compare">
      <PlanCard
        planName="Lifetime"
        description="Pay once"
        price="$99"
        compare={{ price: "$149", label: "standard price", note }}
        features={["One payment, no renewal"]}
        action={{ href: "#plan-card-offer", children: "Buy Lifetime" }}
        subgrid
        headingLevel={4}
      />
      <PlanCard
        planName="Subscription"
        description="Pay as you go"
        price="$3 a month"
        priceNote="or $30 a year"
        compare={{ price: "$4", priceNote: "$40", label: "standard price", note }}
        features={["Cancel at any time"]}
        action={{ href: "#plan-card-offer", children: "Subscribe" }}
        subgrid
        headingLevel={4}
      />
    </Grid>
  )
}

/** Three plans in a row, the middle one with a title long enough to wrap. */
function PlanOfferTrio() {
  return (
    <Grid minColumnWidth="sm" data-e2e="plan-card-row">
      <PlanCard
        planName="Starter"
        price="$5 a month"
        features={["One project", "Email support"]}
        action={{ href: "#plan-card-offer", children: "Choose Starter" }}
        subgrid
        headingLevel={4}
      />
      <PlanCard
        planName="Team, with shared projects and roles"
        price="$12 a month"
        features={["Ten projects", "Roles for every member", "Priority support"]}
        action={{ href: "#plan-card-offer", children: "Choose Team" }}
        subgrid
        headingLevel={4}
      />
      <PlanCard
        planName="Company"
        price="$30 a month"
        features={["Unlimited projects", "Audit log"]}
        action={{ href: "#plan-card-offer", children: "Choose Company" }}
        subgrid
        headingLevel={4}
      />
    </Grid>
  )
}

/** One plan paid two ways: the second price beside the first, or below it on a narrow card. */
function PlanOfferTwoWays() {
  return (
    <div class="max-w-md" data-e2e="plan-card-two-ways">
      <PlanCard
        planName="Household"
        description="One plan, paid monthly or once"
        price="$6 a month"
        priceNote="or $60 a year, 2 months free"
        secondPrice={{ price: "or $150 once", notes: ["One payment, no renewal"] }}
        features={["Up to 6 people", "Export everything to a file at any time"]}
        action={{ href: "#plan-card-offer", children: "Create an account" }}
        notes={<p>30-day money-back guarantee.</p>}
        headingLevel={4}
      />
    </div>
  )
}

/** Two plans, one highlighted and one with no price. */
function PlanOfferPair() {
  return (
    <Grid>
      <PlanCard
        planName="Cloud"
        description="Hosted and updated for you"
        price="$4 a month"
        priceNote="or $40 a year, 2 months free"
        compare={{
          price: "$5",
          priceNote: "$50",
          label: "Regular price",
          showLabel: true,
          note: "The regular price applies after the first year.",
        }}
        features={[
          "Up to 6 people, each with their own login",
          "Readable offline on every device",
          "Export everything to a file at any time",
        ]}
        action={{ href: "#plan-card-offer", children: "Create an account" }}
        notes={
          <>
            <p>You pay when you sign up. 30-day money-back guarantee.</p>
            <p>
              <a class="underline" href="#plan-card-offer">Terms</a> ·{" "}
              <a class="underline" href="#plan-card-offer">Privacy</a>
            </p>
          </>
        }
        highlighted
        showRecommendation
        subgrid
        headingLevel={4}
      />
      <PlanCard
        planName="Self-host"
        description="Free, on your own server"
        features={["The same code as the cloud", "No limit on members"]}
        action={{ href: "#plan-card-offer", children: "Read the code" }}
        subgrid
        headingLevel={4}
      />
    </Grid>
  )
}

export const billingDemos = {
  PricingTable: {
    summary:
      "Switch between monthly and yearly billing without JavaScript using labels that wrap and stay at least 44 px tall on phones and 36 px tall from sm up.",
    wide: true,
    props: [
      {
        name: "plans",
        type: "PricingPlan[]",
        description:
          'Each price its own entry, with an amount in the smallest unit; one with no `interval` shows under both, and one with a `unit` reads "per seat / month"; `chooseAttributes` puts `data-*` attributes, such as an analytics event name, on its Choose button.',
      },
      {
        name: "onChoose",
        type: "(plan: PricingPlan) => unknown",
        description:
          "Takes over the form post once the script runs. The form refuses another submit until the promise settles. A throw or rejection goes to `reportError`. Only a failure of the latest choice updates the live region under Choose, or below the switch if the plan is hidden. It names the plan and its billing period, if any. A new choice clears it.",
      },
      {
        name: "pending",
        type: "boolean",
        default: "false",
        description:
          "Disables every plan's form and shows a spinner on each Choose. A second choice is refused, with or without a script. When the wait ends, focus returns to the last Choose button pressed unless you moved it elsewhere. Clear pending on a back/forward-cache restore (`pageshow` with `persisted`).",
      },
      {
        name: "action",
        type: "string",
        description: "Where each plan's form posts; left out, the page's own URL.",
      },
      {
        name: "fieldName",
        type: "string",
        default: `"planId"`,
        description: "The hidden field that carries the plan's ID.",
      },
      {
        name: "defaultInterval",
        type: "BillingIntervalValue",
        default: "BillingInterval.Month",
        description: "The initial interval. Choices made before JavaScript loads are kept.",
      },
      {
        name: "labels",
        type: "Partial<PricingTableLabels>",
        description:
          "Replaces any of the English words; `intervals` and `per` merge key by key, `perUnit` words a plan with a `unit`, `chooseName` follows `choose` unless given, `pending` is announced while the table waits, and `failed` after onChoose throws.",
      },
      {
        name: "data-*",
        type: "string",
        description:
          "Any `data-*` attribute, such as an analytics event name, on the table's root.",
      },
      {
        name: "locale",
        type: "string",
        description:
          "The BCP 47 locale the prices are formatted in. Defaults to the language of the nearest `I18nContext`, `en` without one. Arabic prices keep the letters and symbol in `US$` in that order.",
      },
    ],
    snippet: `<PricingTable
  plans={[
    { id: "free", name: "Free", amount: 0, currency: "EUR" },
    { id: "pro-month", name: "Pro", amount: 1200, currency: "EUR",
      interval: BillingInterval.Month, highlighted: true,
      chooseAttributes: { "data-event": "choose-pro" } },
    { id: "pro-year", name: "Pro", amount: 12000, currency: "EUR",
      interval: BillingInterval.Year, highlighted: true },
    { id: "team-month", name: "Team", amount: 900, currency: "EUR",
      interval: BillingInterval.Month, unit: "member" },
  ]}
  action="/billing/checkout"
  onChoose={(plan) => startCheckout(plan.id)}
  pending={checkout.pending}
  data-section="pricing"
/>`,
    render: () => <PricingTableDemo />,
  },
  PlanCard: {
    summary:
      "A plan: the current one with its status, renewal date, payment warning and a Manage billing form, or, with no status, one on offer with two price lines, a checklist, a link button and footnotes.",
    wide: true,
    props: [
      {
        name: "status",
        type: "SubscriptionStatusValue",
        description:
          "Trialing, active, past due, canceled, incomplete or paused, shown in words; another package's same-valued enum passes too. Left out, the card is a plan on offer: no pill, date line or warning, and a larger price.",
      },
      {
        name: "description",
        type: "string",
        description: "One short line under the name.",
      },
      {
        name: "price",
        type: "PlanPrice | string",
        description:
          'An amount in the smallest unit, formatted with its "per month", or a string the caller formatted, such as "Free", shown as given.',
      },
      {
        name: "priceNote",
        type: "string",
        description:
          'A second price line, such as "or $40 a year". A right-to-left amount at the start gets `bidiAmount` and `<bdi>`; pass an amount inside a sentence through `bidiAmount` first.',
      },
      {
        name: "secondPrice",
        type: "{ price: string; notes?: string[] }",
        description:
          "A second way to pay for the same plan, such as once: beside the price on a wide card, below it on a narrow one. A right-to-left amount at the start of `price` gets `bidiAmount` and `<bdi>`; pass an amount inside a sentence through `bidiAmount` first.",
      },
      {
        name: "compare",
        type: "PlanComparison",
        description:
          "Amounts struck out after `price` and `priceNote`. Set `showLabel` to display the spoken `label` before each. The visible `note` explains the offer. With `secondPrice`, name the payment option in the note because it sits under both options.",
      },
      {
        name: "features",
        type: "string[]",
        description: "What the plan includes, a list with a check mark per line.",
      },
      {
        name: "action",
        type: "ButtonLinkProps",
        description:
          "A full-width link button in the footer, named by its text; primary on a highlighted card, outline otherwise, unless `variant` says.",
      },
      {
        name: "notes",
        type: "ComponentChildren",
        description:
          "Small muted text under the footer's actions, one `<p>` per line; links are allowed.",
      },
      {
        name: "highlighted",
        type: "boolean",
        default: "false",
        description: "A stronger border, to set the card apart from those beside it.",
      },
      {
        name: "showRecommendation",
        type: "boolean",
        default: "false",
        description:
          'Show "Recommended" under the highlighted plan’s name. Translate it with `labels.recommendation`.',
      },
      {
        name: "subgrid",
        type: "boolean",
        default: "false",
        description:
          "Joins the parent grid's rows, header, body and footer, so the titles of every card in a row sit at the top of the header and the actions start at the same height.",
      },
      {
        name: "periodEnd",
        type: "Date",
        description: "When the period ends; the card words it by status.",
      },
      {
        name: "cancelAtPeriodEnd",
        type: "boolean",
        default: "false",
        description: "Says the plan ends rather than renews.",
      },
      {
        name: "manageAction",
        type: "string",
        description:
          "Where Manage billing posts: the app's billing-portal route. Left out, the card has no form.",
      },
      {
        name: "onSubmit",
        type: "() => unknown",
        description:
          "Takes Manage billing over from the form post once the script runs. The form refuses another submit until a returned promise settles; a throw or a rejection goes to `reportError` and shows the `failed` label.",
      },
      {
        name: "pending",
        type: "boolean",
        default: "false",
        description:
          "Disables the form and shows a spinner on Manage billing; a second submit is refused, with or without a script. Focus parked by the wait returns to Manage billing when it ends. Clear it on a back/forward-cache restore (`pageshow` with `persisted`).",
      },
      {
        name: "timeZone",
        type: "string",
        default: `"UTC"`,
        description: "The zone the date is shown in.",
      },
      {
        name: "labels",
        type: "Partial<PlanCardLabels>",
        description:
          "Replaces any of the English words, the date lines as functions; `status` and `per` merge key by key, `pending` is announced while the card waits, and `failed` after onSubmit throws.",
      },
      {
        name: "locale",
        type: "string",
        description:
          "The BCP 47 locale of the price and the date. Defaults to the language of the nearest `I18nContext`, `en` without one.",
      },
    ],
    snippet: `<PlanCard
  planName="Pro"
  status={SubscriptionStatus.PastDue}
  price={{ amount: 1200, currency: "EUR", interval: BillingInterval.Month }}
  periodEnd={subscription.currentPeriodEnd}
  manageAction="/billing/portal"
  onSubmit={openPortal}
  pending={portal.pending}
/>

<PlanCard
  planName="Cloud"
  description="Hosted and updated for you"
  price="$4 a month"
  priceNote="or $40 a year, 2 months free"
  features={["Up to 6 people", "Readable offline"]}
  action={{ href: "/signup", children: "Create an account" }}
  notes={<p>30-day money-back guarantee.</p>}
  highlighted
  subgrid
/>

<PlanCard
  planName="Household"
  price="$6 a month"
  secondPrice={{ price: "or $150 once", notes: ["One payment, no renewal"] }}
  action={{ href: "/signup", children: "Create an account" }}
/>

<PlanCard
  planName="Subscription"
  highlighted
  showRecommendation
  price="$3 a month"
  priceNote="or $30 a year"
  compare={{
    price: "$4",
    priceNote: "$40",
    label: "standard price",
    showLabel: true,
    note: "Launch offer. The standard price applies once it ends.",
  }}
/>`,
    render: () => <PlanCardDemo />,
  },
  StruckPrice: {
    summary:
      "A regular amount struck out after a lower current one, next to a visible line that says what the struck amount is.",
    props: [
      {
        name: "amount",
        type: "string",
        description: 'The amount to strike out, formatted by the caller, such as "$4".',
      },
      {
        name: "label",
        type: "string",
        description:
          'Spoken before the amount, such as "regular price", because a struck line is not spoken.',
      },
      {
        name: "showLabel",
        type: "boolean",
        default: "false",
        description: "Show the label before the struck amount.",
      },
      {
        name: "class",
        type: "string",
        description: "Extra classes, usually the text size.",
      },
    ],
    snippet: `<p class="flex flex-wrap items-baseline gap-x-2 gap-y-1">
  <span class="text-3xl font-semibold"><bdi>$3 a month</bdi></span>
  <StruckPrice amount="$4" label="regular price" showLabel class="text-xl" />
</p>
<p class="text-sm text-muted">
  You keep $3 while you stay subscribed. The regular price is $4 a month.
</p>`,
    wide: false,
    render: () => <StruckPriceDemo />,
  },
  UpgradePrompt: {
    summary:
      "A short message and an upgrade link with no box of its own, in place of a feature the plan does not include.",
    wide: false,
    props: [
      { name: "href", type: "string", description: "Where the upgrade link goes." },
      {
        name: "navigate",
        type: "(href: string) => void",
        description: "The app's router, called on a plain click instead of following the link.",
      },
      {
        name: "labels",
        type: "Partial<UpgradePromptLabels>",
        description: "Replaces the title, the message or the link's text.",
      },
      {
        name: "class",
        type: "string",
        description: "Extra classes, such as a border and padding to frame it on a bare page.",
      },
    ],
    snippet: `<Card>
  <CardBody>
    <UpgradePrompt
      href="/pricing"
      labels={{ message: "Exports come with the Pro plan." }}
    />
  </CardBody>
</Card>`,
    render: () => (
      <Card>
        <CardBody>
          <UpgradePrompt
            href="#billing"
            headingLevel={4}
            labels={{ message: "Exports come with the Pro plan." }}
          />
        </CardBody>
      </Card>
    ),
  },
} satisfies DemoFragment
