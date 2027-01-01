import { join } from "@spy4x/preact-cn/join"
import { IconAlertTriangle, IconCheck, IconLockClosed } from "@spy4x/preact-icons"
import { formatMoney, type MoneyOptions } from "@spy4x/platform/universal/money-core"
import type { Translator } from "@spy4x/platform/universal/i18n"
import type { ComponentChildren, JSX } from "preact"
import { useEffect, useId, useLayoutEffect, useRef } from "preact/hooks"
import { type ReadonlySignal, useSignal } from "@preact/signals"
import { bidiAmount, isolate } from "./bdi.tsx"
import { Button, type ButtonLinkProps } from "./button.tsx"
import { dataAttributes } from "./data-attributes.ts"
import { EnhancedForm } from "./enhanced-form.tsx"
import { ENGLISH, translate, useLabels, useT } from "./i18n.tsx"
import {
  BADGE_BASE,
  BADGE_FILLED_ACCENT,
  BADGE_OUTLINE_GRAY,
  GRID_COLUMNS_MD,
} from "./plain-classes.ts"
import { TOUCH_HEIGHT } from "./touch-target.ts"

/** How often a plan bills. */
export enum BillingInterval {
  Month = 1,
  Year = 2,
}

/**
 * A billing interval: this package's enum, or the same number from an app's own enum, so an app
 * passes its value without a cast.
 */
export type BillingIntervalValue = BillingInterval | 1 | 2

/**
 * Where a subscription stands. The members and their numbers match `SubscriptionStatus` in
 * `@spy4x/billing` (spy4x/ts-libs), from `Trialing` as 1 to `Paused`, a subscription whose billing
 * is on hold, as 6. This package does not import that one, so the components stay usable with any
 * billing provider.
 */
export enum SubscriptionStatus {
  Trialing = 1,
  Active = 2,
  PastDue = 3,
  Canceled = 4,
  Incomplete = 5,
  Paused = 6,
}

/**
 * A subscription status: this package's enum, or the same number from another package's enum, such
 * as `@spy4x/billing`'s, so an app passes its value without a cast.
 */
export type SubscriptionStatusValue = SubscriptionStatus | 1 | 2 | 3 | 4 | 5 | 6

/** A price: an amount in the currency's smallest unit, and how often it is charged. */
export interface PlanPrice {
  /**
   * In `currency`'s smallest unit: `1299` is €12.99 for `EUR`. A whole amount prints as `€12`.
   *
   * @throws {Error} During render, naming the plan, when the amount is not a safe integer.
   */
  amount: number
  /** ISO 4217 code, such as `"EUR"`. */
  currency: string
  /** How often the price is charged. Left out, the price has no "per month" or "per year". */
  interval?: BillingIntervalValue
}

/** One plan of a {@link PricingTable}. */
export interface PricingPlan extends PlanPrice {
  /** The app's own plan ID, posted in the plan's form and handed to `onChoose`. */
  id: string
  /** The plan's name, shown as its heading and used in its "Choose" button's accessible name. */
  name: string
  /** One short line under the name. */
  description?: string
  /** What the plan includes, one item per line. */
  features?: string[]
  /** Draws this plan raised, with the `highlighted` label under its name. */
  highlighted?: boolean
  /**
   * What one price buys, in the caller's language, such as `"member"` or `"seat"`. Set, the text
   * after the price comes from the `perUnit` label (`"per member / month"`) in place of `per`.
   */
  unit?: string
  /** `data-*` attributes for this plan's "Choose" button, such as an analytics event name. */
  chooseAttributes?: Record<`data-${string}`, string>
}

/** Words {@link PricingTable} shows or announces. Each one has an English default. */
export interface PricingTableLabels {
  /** The interval toggle's group name, for screen readers. Defaults to `"Billing period"`. */
  intervalLegend: string
  /**
   * Each interval's option in the toggle. Defaults to `"Monthly"` and `"Yearly"`. Merged key by key
   * over the defaults, so a caller may pass one interval's word alone.
   */
  intervals: Partial<Record<1 | 2, string>>
  /**
   * Text after a price. Defaults to `"per month"` and `"per year"`, merged key by key. A price
   * whose interval has no word shows none.
   */
  per: Partial<Record<1 | 2, string>>
  /**
   * Text after the price of a plan with a `unit`, from the unit and the plan's interval. Defaults to
   * `"per member / month"`, `"per member / year"`, or `"per member"` with no interval. It replaces
   * `per` for that plan, so a translation that changes `per` changes this too.
   */
  perUnit: (unit: string, interval?: BillingIntervalValue) => string
  /** The label under the highlighted plan's name. Defaults to `"Most popular"`. */
  highlighted: string
  /** The visible text of each plan's button. Defaults to `"Choose"`. */
  choose: string
  /**
   * Each plan's button's accessible name, from the plan's name. Left out, it is `choose`, a space
   * and the name, so overriding `choose` alone also renames the button; pass this when the language
   * puts the words in another order.
   */
  chooseName: (planName: string) => string
  /**
   * Announced to screen readers from the plan whose "Choose" started the work, while `pending`
   * holds. Defaults to `"Setting up your plan…"`.
   */
  pending: string
  /**
   * Shown and announced with the plan and its period, if any, after `onChoose` throws or rejects.
   * Appears under the button or, while that plan is hidden, below the billing switch. The next
   * choice clears it.
   * Defaults to `"Something went wrong. Try again."`.
   */
  failed: string
}

/** The English words {@link PricingTable} uses when a caller passes none. */
export const defaultPricingTableLabels: PricingTableLabels = {
  intervalLegend: "Billing period",
  intervals: intervalWords(ENGLISH, "intervals"),
  per: intervalWords(ENGLISH, "per"),
  perUnit: perUnitWords(ENGLISH),
  highlighted: "Most popular",
  choose: "Choose",
  chooseName: (planName) => `Choose ${planName}`,
  pending: "Setting up your plan…",
  failed: "Something went wrong. Try again.",
}

/** One word per interval, from the catalog keys under `PricingTable.<field>`. */
function intervalWords(
  translator: Translator<string>,
  field: "intervals" | "per",
): Partial<Record<1 | 2, string>> {
  const key = `PricingTable.${field}` as const
  const per = field === "per"
  return {
    [BillingInterval.Month]: translate(translator, `${key}.month`, per ? "per month" : "Monthly"),
    [BillingInterval.Year]: translate(translator, `${key}.year`, per ? "per year" : "Yearly"),
  }
}

/** The text after a price with a unit, per interval: `per seat / month`. */
function perUnitWords(translator: Translator<string>): PricingTableLabels["perUnit"] {
  return (unit, interval) => {
    const period = interval === undefined
      ? ""
      : interval === BillingInterval.Month
      ? "Month"
      : "Year"
    const fallback = period ? `per ${unit} / ${period.toLowerCase()}` : `per ${unit}`
    return translate(translator, `PricingTable.perUnit${period}`, fallback, { unit })
  }
}

/** Heading level of a billing component's own heading. */
export type BillingHeadingLevel = 2 | 3 | 4 | 5 | 6

export interface PricingTableProps {
  /** Any `data-*` attribute, such as an analytics event name, put on the table's root. */
  [dataAttribute: `data-${string}`]: string | undefined
  /**
   * Every plan, each price on its own entry: a plan sold monthly and yearly is two entries with two
   * IDs. A plan with no `interval` shows under both intervals.
   */
  plans: PricingPlan[]
  /**
   * Called with the chosen plan instead of posting its form: the table's submit port. Left out,
   * "Choose" posts the form to `action`, which also happens whenever the page runs no script. While
   * a promise it returns is outstanding, that plan's form refuses another submit. A throw or a
   * rejection goes to the global `reportError` and shows the `failed` label for the last choice. Typed
   * `unknown` rather than `Promise<void> | void` so a callback written for the older `void` type,
   * such as an arrow that returns an assignment, still type-checks.
   */
  onChoose?: (plan: PricingPlan) => unknown
  /**
   * The app is still working on a choice, such as opening checkout. Every plan's form is disabled
   * and refuses a submit, with or without a script, and each "Choose" shows a spinner. Defaults to
   * `false`. When it turns `false`, focus that the wait had parked on the form goes back to its
   * "Choose". A page the browser restores from its back/forward cache keeps the app's `pending`
   * as it was, so a visitor who comes Back from checkout finds the table still waiting; clear it
   * on `pageshow`:
   *
   * ```ts
   * addEventListener("pageshow", (event) => {
   *   if (event.persisted) pending.value = false
   * })
   * ```
   */
  pending?: boolean
  /** Where each plan's form posts. Left out, it posts to the page's own URL. */
  action?: string
  /** Name of the hidden field that carries the plan's ID. Defaults to `"planId"`. */
  fieldName?: string
  /** The interval shown first, when the plans have both. Defaults to monthly. */
  defaultInterval?: BillingIntervalValue
  /**
   * BCP 47 locale the prices are formatted in. Defaults to the language of the nearest
   * `I18nContext`, which is `"en"` without a provider.
   */
  locale?: string
  /** Level of each plan's name heading. Defaults to `3`. */
  headingLevel?: BillingHeadingLevel
  /** Replaces any of the English words; see {@link PricingTableLabels}. */
  labels?: Partial<PricingTableLabels>
  /** Utilities for the outer element, appended to its own and merged with none of them. */
  class?: string
}

/** A whole price prints without cents (`€9`, not `€9.00`); any other keeps them (`€9.99`). */
const PRICE_FORMAT: MoneyOptions = { trailingZeroDisplay: `stripIfInteger` }

/**
 * Formats a plan's price with {@link PRICE_FORMAT}.
 *
 * @param plan The plan, as the error names it.
 * @throws {Error} Naming `plan` and the amount, with `formatMoney`'s error as `cause`, when
 * `formatMoney` throws, such as for an amount that is not a safe integer.
 */
function formatPrice(plan: string, price: PlanPrice, locale: string): string {
  try {
    return bidiAmount(formatMoney(price.amount, price.currency, locale, PRICE_FORMAT))
  } catch (cause) {
    throw new Error(`cannot format the price of plan ${plan}, amount ${price.amount}`, { cause })
  }
}

/** Identifier of an interval in markup: the toggle's values and the CSS that reads them. */
const INTERVAL_KEYS: Record<BillingInterval, "month" | "year"> = {
  [BillingInterval.Month]: "month",
  [BillingInterval.Year]: "year",
}

/**
 * Hides a plan while the toggle shows the other interval. Written out whole, once per interval, so
 * Tailwind's scanner sees each class. The rule is CSS (`:has(:checked)` on the table), so the toggle
 * works on a page that runs no script.
 */
const HIDDEN_UNLESS: Partial<Record<1 | 2, string>> = {
  [BillingInterval.Month]: "group-has-[[data-pricing-interval=year]:checked]/pricing:hidden",
  [BillingInterval.Year]: "group-has-[[data-pricing-interval=month]:checked]/pricing:hidden",
}

/** Props of {@link BillingForm}. */
interface BillingFormProps {
  action?: string
  /** The component's submit port; left out, the form posts natively. */
  onSubmit?: () => unknown
  pending: boolean
  /** Whether this form's submit started the work last; a failure shows only while it holds. */
  current?: boolean
  /** Let the table follow this form's failure while another period hides the form. */
  onStart?: (failed: ReadonlySignal<boolean>) => void
  /** Announced while `pending`; `""` keeps the region silent. */
  pendingLabel: string
  /** Shown and announced after `onSubmit` threw or rejected. */
  failedLabel: string
  children: ComponentChildren
}

/**
 * The form of a billing card: an `EnhancedForm` whose status the card controls entirely.
 *
 * The status is `"sending"` only while the app says `pending`, so a callback that returns at once
 * never disables the form, and focus stays on the button the visitor pressed. `EnhancedForm`'s own
 * busy guard still refuses a second submit while a promise the callback returned is outstanding. A
 * throw or a rejection is handed to the global `reportError`, so it reaches the console and the
 * app's `error` listener, and the form shows `failedLabel` under its button.
 *
 * While `pending`, the disabled fieldset drops focus to `<body>`: the live region is off screen
 * here, so `EnhancedForm` does not focus it, and the busy button's spinner is what a sighted
 * visitor sees. When `pending` ends, focus goes back to the submit button, provided it was inside
 * this form when the visitor submitted, this is still the latest choice and focus is still on
 * `<body>` or the region.
 *
 * The form fills its footer and drops the `space-y-4` gap `EnhancedForm` puts under its fields.
 */
function BillingForm(
  { action, onSubmit, pending, current = true, onStart, pendingLabel, failedLabel, children }:
    BillingFormProps,
): JSX.Element {
  const failed = useSignal(false)
  const boxRef = useRef<HTMLDivElement>(null)
  // Focus was inside this form when the visitor last submitted, and no return has used that yet.
  const inFormAtSubmitRef = useRef(false)

  useEffect(() => {
    if (pending) return
    const box = boxRef.current
    const active = globalThis.document?.activeElement
    const armed = inFormAtSubmitRef.current
    inFormAtSubmitRef.current = false
    if (!box || !active || !armed || !current) return
    const dropped = active === globalThis.document?.body ||
      (active.getAttribute("role") === "status" && box.contains(active))
    if (dropped) box.querySelector<HTMLElement>(`button[type="submit"]`)?.focus()
  }, [pending])

  const shownFailure = failed.value && !pending && current
  return (
    <div
      ref={boxRef}
      class="w-full"
      onSubmitCapture={() => {
        inFormAtSubmitRef.current = !!boxRef.current?.contains(globalThis.document?.activeElement)
      }}
    >
      <EnhancedForm
        action={action}
        status={pending ? "sending" : shownFailure ? "failed" : "idle"}
        onSubmit={onSubmit &&
          (async () => {
            failed.value = false
            onStart?.(failed)
            try {
              await onSubmit()
            } catch (error) {
              // Let the cleared live region render even when a retry throws synchronously.
              await Promise.resolve()
              failed.value = true
              // Safari before 15.4 has no `reportError`.
              if (typeof globalThis.reportError === "function") globalThis.reportError(error)
              else console.error(error)
            }
          })}
        labels={{ sending: pendingLabel, done: "", failed: failedLabel }}
        class={shownFailure ? "space-y-2!" : "space-y-0! [&>[role=status]]:sr-only"}
      >
        {children}
      </EnhancedForm>
    </div>
  )
}

/** A short label drawn as a `Badge`, joined without `cn` to keep `tailwind-merge` out. */
const pillClasses = join(BADGE_BASE, "w-fit")

/**
 * Plans side by side, each with its price, its features and a "Choose" button.
 *
 * Each "Choose" is a real `<form method="post">` holding the plan's ID in a hidden field, so a
 * choice works before any script has run; `onChoose`, when given, takes the submit over. When the
 * plans carry both intervals, a monthly/yearly toggle sits above them. The toggle is a pair of
 * native radio buttons, so the arrow keys move it, and a CSS rule hides the plans of the other
 * interval, so it works with no script either. Each plan's form is an `EnhancedForm`, so `pending`
 * disables every form and refuses a second submit, with or without a script.
 *
 * @param props See {@link PricingTableProps}.
 * @throws {Error} During render, naming the plan's ID and name, when a plan's `amount` is not a
 * safe integer.
 */
export function PricingTable(
  {
    plans,
    onChoose,
    pending = false,
    action,
    fieldName = "planId",
    defaultInterval = BillingInterval.Month,
    locale,
    headingLevel = 3,
    labels,
    class: className,
    ...rest
  }: PricingTableProps,
): JSX.Element {
  const translator = useT()
  const base = useLabels("PricingTable", defaultPricingTableLabels, labels, {
    chooseName: ["planName"],
  })
  const words = {
    ...base,
    intervals: { ...intervalWords(translator, "intervals"), ...labels?.intervals },
    per: { ...intervalWords(translator, "per"), ...labels?.per },
    perUnit: labels?.perUnit ?? perUnitWords(translator),
  }
  // A caller that renamed "Choose" alone renames the button's accessible name with it.
  const chooseName = labels?.chooseName ??
    (labels?.choose === undefined ? base.chooseName : (name: string) => `${words.choose} ${name}`)
  const groupName = useId()
  const interval = useSignal<BillingIntervalValue>(defaultInterval)
  const switchRef = useRef<HTMLFieldSetElement>(null)
  // The plan whose "Choose" started the current work: only its form announces `pending`, so a
  // screen reader hears it once rather than once per plan.
  const choice = useSignal<{ plan: PricingPlan; failed: ReadonlySignal<boolean> }>()
  const chosen = choice.value?.plan
  const intervals = [BillingInterval.Month, BillingInterval.Year].filter((each) =>
    plans.some((plan) => plan.interval === each)
  )
  const toggled = intervals.length > 1
  const period = chosen?.interval
  const hidden = toggled && period !== undefined && period !== interval.value
  const visibleChoice = hidden ? undefined : chosen?.id
  const periodLabel = period === undefined ? undefined : words.intervals[period]
  const failure = chosen && !pending && choice.value?.failed.value && words.failed
    ? `${isolate(chosen.name)}${periodLabel ? ` (${periodLabel})` : ""} — ${words.failed}`
    : ""
  const hiddenFailure = hidden && failure
  // Read a native choice made before hydration before another render restores the default.
  useLayoutEffect(() => {
    const checked = switchRef.current?.querySelector<HTMLInputElement>("input:checked")
    const selected = intervals.find((each) => INTERVAL_KEYS[each] === checked?.value)
    if (selected !== undefined) interval.value = selected
  }, [])
  const Heading = `h${headingLevel}` as "h3"

  return (
    <div {...dataAttributes(rest)} class={join("group/pricing flex flex-col gap-6", className)}>
      {toggled && (
        <fieldset ref={switchRef} class="flex justify-center">
          <legend class="sr-only">{words.intervalLegend}</legend>
          <div class="inline-flex flex-wrap gap-1 rounded-lg border border-control bg-surface p-1">
            {intervals.map((each) => (
              <label
                key={each}
                class={`group/option inline-flex grow cursor-pointer items-center justify-center gap-1 rounded-sm px-3 py-1 text-center text-sm wrap-anywhere font-medium text-foreground has-[:checked]:bg-selected has-[:checked]:font-semibold has-[:checked]:text-selected-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-focus ${TOUCH_HEIGHT}`}
              >
                <input
                  type="radio"
                  class="sr-only"
                  name={groupName}
                  value={INTERVAL_KEYS[each]}
                  data-pricing-interval={INTERVAL_KEYS[each]}
                  checked={interval.value === each}
                  onChange={() => interval.value = each}
                />
                <IconCheck class="hidden size-4 group-has-[:checked]/option:block shrink-0" />
                {words.intervals[each]}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {toggled && (
        <p
          role="status"
          aria-live="polite"
          aria-atomic="true"
          class={hiddenFailure
            ? "max-w-lg self-center text-center text-base text-pretty wrap-anywhere text-danger"
            : "sr-only"}
        >
          {hiddenFailure}
        </p>
      )}
      <ul class={join("grid gap-4", GRID_COLUMNS_MD)}>
        {plans.map((plan) => (
          <li
            key={plan.id}
            data-plan={plan.id}
            class={join(
              "pc-card flex flex-col",
              plan.highlighted && "border-2 border-selected shadow-raised",
              toggled && plan.interval !== undefined && HIDDEN_UNLESS[plan.interval],
            )}
          >
            <div class="pc-card-body flex flex-1 flex-col gap-4">
              <div class="flex flex-col gap-1">
                <Heading class="text-lg font-semibold">{plan.name}</Heading>
                {plan.highlighted && (
                  <span
                    class={join(pillClasses, BADGE_FILLED_ACCENT)}
                  >
                    {words.highlighted}
                  </span>
                )}
                {plan.description && <p class="text-sm text-muted">{plan.description}</p>}
              </div>
              <p class="flex flex-wrap items-baseline gap-1">
                <span class="text-3xl font-semibold">
                  {formatPrice(
                    `"${plan.id}" (${plan.name})`,
                    plan,
                    locale ?? translator.language,
                  )}
                </span>
                {plan.unit
                  ? (
                    <span class="text-sm text-muted">
                      {words.perUnit(plan.unit, plan.interval)}
                    </span>
                  )
                  : plan.interval !== undefined && words.per[plan.interval] && (
                    <span class="text-sm text-muted">{words.per[plan.interval]}</span>
                  )}
              </p>
              {plan.features && plan.features.length > 0 && (
                <ul class="flex flex-col gap-2 text-sm">
                  {plan.features.map((feature, index) => <li key={index}>{feature}</li>)}
                </ul>
              )}
            </div>
            <div class="pc-card-footer wrap-anywhere">
              <BillingForm
                action={action}
                pending={pending}
                current={visibleChoice === plan.id}
                onStart={(failed) => choice.value = { plan, failed }}
                onSubmit={onChoose
                  ? () => onChoose(plan)
                  : undefined}
                pendingLabel={chosen?.id === plan.id ? words.pending : ""}
                failedLabel={failure}
              >
                <input type="hidden" name={fieldName} value={plan.id} />
                <Button
                  {...plan.chooseAttributes}
                  type="submit"
                  variant={plan.highlighted ? "primary" : "outline"}
                  class="w-full"
                  aria-label={chooseName(plan.name)}
                  aria-description={visibleChoice === plan.id && failure || undefined}
                  busy={pending}
                >
                  {words.choose}
                </Button>
              </BillingForm>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Words {@link PlanCard} shows. Each one has an English default. */
export interface PlanCardLabels {
  /** Badge under a highlighted plan's name. Defaults to "Recommended". */
  recommendation?: string
  /**
   * Each status, in words. Defaults to `"Trial"`, `"Active"`, `"Past due"`, `"Cancelled"`,
   * `"Incomplete"` and `"Paused"`, merged key by key, so a caller may pass some alone. A status with
   * no word shows no pill rather than an empty one.
   */
  status: Partial<Record<1 | 2 | 3 | 4 | 5 | 6, string>>
  /** Text after the price. Defaults to `"per month"` and `"per year"`, merged key by key. */
  per: Partial<Record<1 | 2, string>>
  /** The date line of a trial, from the formatted date. Defaults to `Trial ends on <date>`. */
  trialEnds: (date: string) => string
  /** The date line of a plan that renews. Defaults to `Renews on <date>`. */
  renews: (date: string) => string
  /** The date line of a plan set to stop at the end of its period. Defaults to `Ends on <date>`. */
  ends: (date: string) => string
  /** The date line of a canceled plan. Defaults to `Ended on <date>`. */
  ended: (date: string) => string
  /** The warning a past-due plan shows. */
  pastDue: string
  /** The warning a plan whose first payment has not gone through shows. */
  incomplete: string
  /** The button that posts to `manageAction`. Defaults to `"Manage billing"`. */
  manage: string
  /** Announced to screen readers while `pending` holds. Defaults to `"One moment…"`. */
  pending: string
  /**
   * Shown and announced under "Manage billing" when `onSubmit` threw or its promise rejected.
   * Defaults to `"Something went wrong. Try again."`.
   */
  failed: string
}

/** The English words {@link PlanCard} uses when a caller passes none. */
export const defaultPlanCardLabels: PlanCardLabels = {
  recommendation: "Recommended",
  status: statusWords(ENGLISH),
  per: defaultPricingTableLabels.per,
  trialEnds: (date) => `Trial ends on ${date}`,
  renews: (date) => `Renews on ${date}`,
  ends: (date) => `Ends on ${date}`,
  ended: (date) => `Ended on ${date}`,
  pastDue: "Your last payment failed. Update your payment method to keep your plan.",
  incomplete: "Your first payment hasn't gone through yet. Complete it to start your plan.",
  manage: "Manage billing",
  pending: "One moment…",
  failed: "Something went wrong. Try again.",
}

/** The argument names of {@link PlanCardLabels}' date lines. */
const PLAN_CARD_PARAMS = {
  trialEnds: ["date"],
  renews: ["date"],
  ends: ["date"],
  ended: ["date"],
} as const

/** Each status in words, from the catalog keys `PlanCard.status.<name>`. */
function statusWords(translator: Translator<string>): PlanCardLabels["status"] {
  return {
    [SubscriptionStatus.Trialing]: translate(translator, "PlanCard.status.trialing", "Trial"),
    [SubscriptionStatus.Active]: translate(translator, "PlanCard.status.active", "Active"),
    [SubscriptionStatus.PastDue]: translate(translator, "PlanCard.status.pastDue", "Past due"),
    [SubscriptionStatus.Canceled]: translate(translator, "PlanCard.status.canceled", "Cancelled"),
    [SubscriptionStatus.Incomplete]: translate(
      translator,
      "PlanCard.status.incomplete",
      "Incomplete",
    ),
    [SubscriptionStatus.Paused]: translate(translator, "PlanCard.status.paused", "Paused"),
  }
}

/**
 * The amounts {@link PlanCard} strikes out beside its prices, for a real offer. `label` and `note`
 * are required because only the caller knows whether a struck amount was charged before or applies
 * once the offer ends. A later price: `note: "Launch offer. The standard price applies once it
 * ends."`. An earlier one: `note: "Was $149 until 1 March."`.
 */
export interface PlanComparison {
  /** A formatted amount struck out after `price`, such as `"$149"`. */
  price?: string
  /** A formatted amount struck out after `priceNote`, such as `"$40"`. */
  priceNote?: string
  /** Spoken before each struck amount, such as `"standard price"`. */
  label: string
  /** Show the label before each struck amount instead of only reading it aloud. */
  showLabel?: boolean
  /** The visible line under the prices saying what the struck amounts are. */
  note: string
}

/** Props of {@link StruckPrice}. */
export interface StruckPriceProps {
  /** A formatted amount to strike out, such as `"$4"`. */
  amount: string
  /** Spoken before the amount, such as `"regular price"`. */
  label: string
  /** Show the label before the amount instead of only reading it aloud. */
  showLabel?: boolean
  /** Extra classes, usually the text size. */
  class?: string
}

/**
 * The regular amount struck out after a lower current one, as `PlanCard`'s `compare` draws it, for
 * a price outside that card. A screen reader hears `label` before the amount, because a struck
 * line is not spoken. Put it after the current price in a `flex flex-wrap items-baseline gap-x-2`
 * row, so a long sum moves to its own line before it breaks. Put the current price in a `<bdi>`
 * inside a `<span>`: a `<bdi>` that is itself the flex item aligns its wrapped lines by the price's
 * own direction, not the page's.
 *
 * @example
 * ```tsx
 * <p class="flex flex-wrap items-baseline gap-x-2 gap-y-1">
 *   <span class="text-3xl font-semibold"><bdi>$3 a month</bdi></span>
 *   <StruckPrice amount="$4" label="regular price" class="text-xl" />
 * </p>
 * ```
 */
export function StruckPrice(
  { amount, label, showLabel, class: className }: StruckPriceProps,
): JSX.Element {
  return (
    <span class={join("relative font-normal wrap-anywhere text-muted", className)}>
      {showLabel ? `${label} ` : <span class="sr-only">{`, ${label} `}</span>}
      <s>
        <bdi>{bidiAmount(amount)}</bdi>
      </s>
    </span>
  )
}

export interface PlanCardProps {
  /** The plan's name, shown as the card's heading. */
  planName: string
  /**
   * Where the subscription stands: this package's enum, or the same number from another's. Left
   * out, the card is a plan on offer rather than the current one: no status pill, no date line, no
   * warning, and a larger price.
   */
  status?: SubscriptionStatusValue
  /** One short line under the name, such as `"The cloud, run for you"`. */
  description?: string
  /**
   * The plan's price, shown under its name: an amount formatted with `formatMoney`, a whole one
   * with no cents (`€9`), or a string the caller formatted, such as `"Free"` or `"$4 a month"`.
   * It is shown as given, except that a right-to-left amount gets the invisible marks of
   * `bidiAmount`, which keep a symbol such as `US$` whole. Left out, the card shows none.
   */
  price?: PlanPrice | string
  /**
   * A second price line under the price, such as `"or $40 a year, 2 months free"`. A right-to-left
   * amount at the start gets `bidiAmount` and `<bdi>`; for an amount inside a sentence, pass the
   * amount through `bidiAmount` before building the sentence.
   */
  priceNote?: string
  /**
   * A second way to pay for the same plan, such as `{ price: "or $99 once" }`: the price as the
   * caller formatted it, and muted lines under it. A right-to-left amount at the start gets
   * `bidiAmount` and `<bdi>`; for an amount inside a sentence, pass the amount through `bidiAmount`
   * before building the sentence. It needs `price`. It sits beside `price` on a card at least
   * 28rem wide, and below `priceNote` on a narrower one (the query is on the price block, 23.5rem).
   * One `action` serves both.
   */
  secondPrice?: { price: string; notes?: string[] }
  /**
   * Amounts struck out after `price` and `priceNote`, with a line saying what they are. An amount
   * is drawn only when its line is, and the `note` only when an amount is.
   */
  compare?: PlanComparison
  /** What the plan includes, one item per line, each after a check mark, as a list. */
  features?: string[]
  /**
   * A link drawn as a full-width button in the footer, such as "Create an account": `Button`'s link
   * props, so `href`, `navigate`, `data-*` attributes and an icon in `children` pass through. Its
   * text is its accessible name. `variant` defaults to `"primary"` on a `highlighted` card and
   * `"outline"` otherwise.
   */
  action?: ButtonLinkProps
  /**
   * Small muted text under the footer's actions, such as how payment works and links to the terms.
   * Pass one `<p>` per line; the lines stack with a small gap.
   */
  notes?: ComponentChildren
  /** Draws the card with a stronger border, to set it apart from the cards beside it. */
  highlighted?: boolean
  /** Show `labels.recommendation` under the name when the card is highlighted. */
  showRecommendation?: boolean
  /**
   * Joins the rows of the parent grid, so the headers, bodies and footers of the cards in one row
   * line up, their titles and status pills sit at the top of the header and their actions start at
   * the same height. The card takes three rows of the parent (header, body, footer) through CSS
   * subgrid, so the parent must be a grid, such as `Grid`, and every card in the row should set it.
   * Defaults to `false`: the card lays itself out alone.
   */
  subgrid?: boolean
  /** When the current period ends: the renewal, the end of the trial, or the end of access. */
  periodEnd?: Date
  /** The plan stops at `periodEnd` instead of renewing. Defaults to `false`. */
  cancelAtPeriodEnd?: boolean
  /**
   * Where "Manage billing" posts: the app's route that opens the provider's billing portal. Left
   * out, the card has no "Manage billing" form.
   */
  manageAction?: string
  /**
   * Called instead of posting to `manageAction` once the page runs a script: the card's submit
   * port. Left out, "Manage billing" always posts. While a promise it returns is outstanding, the
   * form refuses another submit. A throw or a rejection goes to the global `reportError` and shows
   * the `failed` label. Typed `unknown`, as `PricingTable`'s `onChoose` is, so a callback that
   * returns any value, such as `() => fetch("/billing/portal")`, type-checks.
   */
  onSubmit?: () => unknown
  /**
   * The app is still working on the last submit, such as opening the billing portal. The form is
   * disabled and refuses a submit, with or without a script, and "Manage billing" shows a spinner.
   * Defaults to `false`. When it turns `false`, focus that the wait had parked on the form goes back
   * to "Manage billing". A page the browser restores from its back/forward cache keeps the app's `pending`
   * as it was, so a visitor who comes Back from the portal finds the card still waiting; clear it
   * on `pageshow`:
   *
   * ```ts
   * addEventListener("pageshow", (event) => {
   *   if (event.persisted) pending.value = false
   * })
   * ```
   */
  pending?: boolean
  /**
   * BCP 47 locale for the price and the date. Defaults to the language of the nearest
   * `I18nContext`, which is `"en"` without a provider.
   */
  locale?: string
  /**
   * Time zone the date is shown in. Defaults to `"UTC"`, so the server and the browser print the
   * same day; pass the viewer's zone when the app knows it.
   */
  timeZone?: string
  /** Level of the plan name's heading. Defaults to `2`. */
  headingLevel?: BillingHeadingLevel
  /** Replaces any of the English words; see {@link PlanCardLabels}. */
  labels?: Partial<PlanCardLabels>
  /** Utilities for the card, appended to its own and merged with none of them. */
  class?: string
}

/**
 * The date line of a plan in `status`, or `null` when the status has none to show.
 *
 * @param words The card's labels.
 * @param status Where the subscription stands.
 * @param cancelAtPeriodEnd Whether an active plan stops at the end of its period.
 * @param date The formatted end of the period.
 * @returns The line, or `null` for a past-due or incomplete plan, whose warning says what matters.
 */
function dateLine(
  words: PlanCardLabels,
  status: SubscriptionStatusValue,
  cancelAtPeriodEnd: boolean,
  date: string,
): string | null {
  switch (status) {
    case SubscriptionStatus.Trialing:
      return words.trialEnds(date)
    case SubscriptionStatus.Active:
      return cancelAtPeriodEnd ? words.ends(date) : words.renews(date)
    case SubscriptionStatus.Canceled:
      return words.ended(date)
    default:
      return null
  }
}

/**
 * A plan: the current one, with its status, price and the date it renews or ends, and a "Manage
 * billing" form that posts to the app's billing-portal route; or, with no `status`, a plan on offer,
 * with its price, a second price line, what it includes, a link action and footnotes.
 *
 * A past-due or incomplete plan shows a warning in words beside a warning icon, so the state does
 * not rest on colour. The status is text too, in a pill next to the name.
 *
 * The form is an `EnhancedForm`: it posts natively until a script runs, `onSubmit` takes it over
 * once one does, and `pending` disables it and refuses a second submit either way. The app clears
 * `pending` itself after a back/forward-cache restore; see {@link PlanCardProps.pending}.
 *
 * @param props See {@link PlanCardProps}.
 * @throws {Error} During render, naming `planName`, when `price.amount` is not a safe integer.
 */
export function PlanCard(
  {
    planName,
    status,
    description,
    price,
    priceNote,
    secondPrice,
    compare,
    features,
    action,
    notes,
    highlighted = false,
    showRecommendation,
    subgrid = false,
    periodEnd,
    cancelAtPeriodEnd = false,
    manageAction,
    onSubmit,
    pending = false,
    locale,
    timeZone = "UTC",
    headingLevel = 2,
    labels,
    class: className,
  }: PlanCardProps,
): JSX.Element {
  const translator = useT()
  const formatLocale = locale ?? translator.language
  const words = {
    ...useLabels("PlanCard", defaultPlanCardLabels, labels, PLAN_CARD_PARAMS),
    status: { ...statusWords(translator), ...labels?.status },
    per: { ...intervalWords(translator, "per"), ...labels?.per },
  }
  const Heading = `h${headingLevel}` as "h2"
  // An empty string draws no price, as `undefined` does, rather than an empty large line.
  const hasPrice = price !== undefined && price !== ""
  const statusWord = status !== undefined && words.status[status]
  const date = status !== undefined && periodEnd &&
    dateLine(
      words,
      status,
      cancelAtPeriodEnd,
      new Intl.DateTimeFormat(formatLocale, { dateStyle: "long", timeZone }).format(periodEnd),
    )
  const warning = status === SubscriptionStatus.PastDue
    ? words.pastDue
    : status === SubscriptionStatus.Incomplete
    ? words.incomplete
    : null
  const oldPrice = hasPrice && compare?.price
  const oldPriceNote = priceNote && compare?.priceNote
  /** A current price, kept in its own direction when a struck amount follows it. */
  const isolatedIf = (compared: unknown, text: string) => compared ? <bdi>{text}</bdi> : text
  const mainPrice = (
    <>
      {hasPrice && (
        <p class={join("flex flex-wrap items-baseline", oldPrice ? "gap-x-2 gap-y-1" : "gap-1")}>
          <span class={join("font-semibold", status === undefined ? "text-3xl" : "text-xl")}>
            {isolatedIf(
              oldPrice,
              typeof price === "string"
                ? bidiAmount(price)
                : formatPrice(`"${planName}"`, price, formatLocale),
            )}
          </span>
          {typeof price !== "string" && price.interval !== undefined &&
            words.per[price.interval] && (
            <span class="text-sm text-muted">{words.per[price.interval]}</span>
          )}
          {oldPrice && compare && (
            <StruckPrice
              amount={oldPrice}
              label={compare.label}
              showLabel={compare.showLabel}
              class={status === undefined ? "text-xl" : "text-sm"}
            />
          )}
        </p>
      )}
      {priceNote && (
        <p
          class={join(
            "text-sm",
            oldPriceNote ? "flex flex-wrap items-baseline gap-x-2 text-foreground" : "text-muted",
          )}
        >
          {/* A bare `<bdi>` as the flex item would align its wrapped lines by its own direction. */}
          {oldPriceNote
            ? (
              <span>
                <bdi>{bidiAmount(priceNote)}</bdi>
              </span>
            )
            : <bdi>{bidiAmount(priceNote)}</bdi>}
          {oldPriceNote && compare && (
            <StruckPrice
              amount={oldPriceNote}
              label={compare.label}
              showLabel={compare.showLabel}
              class="text-sm"
            />
          )}
        </p>
      )}
    </>
  )

  return (
    <div
      class={join(
        "pc-card",
        // A subgrid card's own gap overrides the parent's, so the parent's row gap stays between
        // cards and never opens up inside one.
        subgrid ? "row-span-3 grid grid-rows-subgrid gap-0" : "flex flex-col",
        highlighted && "border-2 border-selected shadow-raised",
        className,
      )}
      data-status={status}
    >
      {/* A subgrid row makes a short header taller, so its title stays at the top, not the middle. */}
      <div class={join("pc-card-header gap-2", subgrid && "items-start")}>
        <div class="flex flex-col gap-1">
          <Heading class="text-lg font-semibold">{planName}</Heading>
          {highlighted && showRecommendation && words.recommendation && (
            <span class={join(pillClasses, BADGE_FILLED_ACCENT)}>{words.recommendation}</span>
          )}
          {description && <p class="text-sm text-muted">{description}</p>}
        </div>
        {statusWord && <span class={join(pillClasses, BADGE_OUTLINE_GRAY)}>{statusWord}</span>}
      </div>
      <div class="pc-card-body flex flex-1 flex-col gap-2">
        {secondPrice
          ? (
            // The container is this block, not the card: containment on a subgrid item would cut
            // the card off from its parent's rows.
            <div class="@container">
              <div class="grid gap-4 @min-[23.5rem]:grid-cols-2 @min-[23.5rem]:gap-x-6 @min-[23.5rem]:items-baseline">
                <div class="flex flex-col gap-2">{mainPrice}</div>
                <div class="flex flex-col gap-2">
                  <p class="text-xl font-semibold">
                    <bdi>{bidiAmount(secondPrice.price)}</bdi>
                  </p>
                  {secondPrice.notes?.map((note, index) => (
                    <p key={index} class="text-sm text-muted">{note}</p>
                  ))}
                </div>
              </div>
            </div>
          )
          : mainPrice}
        {(oldPrice || oldPriceNote) && <p class="text-sm text-muted">{compare?.note}</p>}
        {date && <p class="text-sm text-muted">{date}</p>}
        {warning && (
          <p
            data-plan-warning
            class="flex items-start gap-2 rounded-md border border-warning px-3 py-2 text-sm text-foreground"
          >
            <IconAlertTriangle class="size-5 text-warning" />
            <span>{warning}</span>
          </p>
        )}
        {features && features.length > 0 && (
          // `role="list"` keeps the list semantics Safari drops from a list with no bullets.
          <ul
            role="list"
            class={join("flex flex-col gap-2 text-sm", (hasPrice || priceNote) && "pt-4")}
          >
            {features.map((feature, index) => (
              <li key={index} class="flex items-start gap-2">
                <span class="flex h-5 items-center">
                  <IconCheck class="size-4 text-success" />
                </span>
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {/* `content-start` keeps the actions at the top of a footer that a subgrid row made taller. */}
      {(manageAction !== undefined || action || notes) && (
        <div class="pc-card-footer content-start">
          {manageAction !== undefined && (
            <BillingForm
              action={manageAction}
              pending={pending}
              onSubmit={onSubmit}
              pendingLabel={words.pending}
              failedLabel={words.failed}
            >
              <Button type="submit" variant="outline" busy={pending}>{words.manage}</Button>
            </BillingForm>
          )}
          {action && (
            <Button
              {...action}
              variant={action.variant ?? (highlighted ? "primary" : "outline")}
              class={join("w-full", action.class)}
            />
          )}
          {notes && <div class="flex w-full flex-col gap-1 text-sm text-muted">{notes}</div>}
        </div>
      )}
    </div>
  )
}

/** Words {@link UpgradePrompt} shows. Each one has an English default. */
export interface UpgradePromptLabels {
  /** The prompt's heading. Defaults to `"Upgrade to use this feature"`. */
  title: string
  /** The line under the heading. Defaults to `"Your plan doesn't include this feature."`. */
  message: string
  /** The link's text. Defaults to `"See plans"`. */
  action: string
}

/** The English words {@link UpgradePrompt} uses when a caller passes none. */
export const defaultUpgradePromptLabels: UpgradePromptLabels = {
  title: "Upgrade to use this feature",
  message: "Your plan doesn't include this feature.",
  action: "See plans",
}

export interface UpgradePromptProps {
  /** Where the upgrade link goes, such as the pricing page. A real `href`, so it works with no script. */
  href: string
  /** Called with `href` on a plain click instead of the browser following the link: the app's router. */
  navigate?: (href: string) => void
  /** Level of the title's heading. Defaults to `2`. */
  headingLevel?: BillingHeadingLevel
  /** Replaces any of the English words; see {@link UpgradePromptLabels}. */
  labels?: Partial<UpgradePromptLabels>
  /** Utilities for the outer element, appended to its own and merged with none of them. */
  class?: string
}

/**
 * A short message and an upgrade link, shown in place of a feature the current plan does not
 * include.
 *
 * It draws no box of its own — no border, fill or padding — because it usually stands where the
 * feature would, inside a card or a section that already frames it, and a box inside a card reads
 * as clutter. A caller that shows it on a bare page frames it with `class`.
 *
 * @param props See {@link UpgradePromptProps}.
 */
export function UpgradePrompt(
  { href, navigate, headingLevel = 2, labels, class: className }: UpgradePromptProps,
): JSX.Element {
  const words = useLabels("UpgradePrompt", defaultUpgradePromptLabels, labels)
  const Heading = `h${headingLevel}` as "h2"

  return (
    <div
      class={join(
        "flex flex-col items-start gap-4 sm:flex-row sm:items-center",
        className,
      )}
    >
      <IconLockClosed class="size-6 text-muted" />
      <div class="flex flex-1 flex-col gap-1">
        <Heading class="text-base font-semibold">{words.title}</Heading>
        <p class="text-sm text-muted">{words.message}</p>
      </div>
      <Button href={href} navigate={navigate} variant="primary">{words.action}</Button>
    </div>
  )
}
