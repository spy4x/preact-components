import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { IconAlertTriangle } from "@spy4x/preact-icons"
import { render } from "preact-render-to-string"
import type { ComponentChildren } from "preact"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import { isolate } from "./bdi.tsx"
import {
  BillingInterval,
  PlanCard,
  type PricingPlan,
  PricingTable,
  StruckPrice,
  SubscriptionStatus,
  UpgradePrompt,
} from "./billing.tsx"
import en from "./i18n/en.ts"
import ru from "./i18n/ru.ts"
import { I18nContext } from "./i18n.tsx"
import { buttonClasses } from "./button.tsx"

/** Another package's enums with the same values, the way `@spy4x/billing` would declare its own. */
enum ForeignStatus {
  Trialing = 1,
  Active = 2,
  PastDue = 3,
  Canceled = 4,
  Incomplete = 5,
}
enum ForeignInterval {
  Month = 1,
  Year = 2,
}

const free: PricingPlan = { id: "free", name: "Free", amount: 0, currency: "EUR" }
const proMonth: PricingPlan = {
  id: "pro-month",
  name: "Pro",
  amount: 1200,
  currency: "EUR",
  interval: BillingInterval.Month,
  features: ["Unlimited projects", "Priority support"],
  highlighted: true,
}
const proYear: PricingPlan = {
  id: "pro-year",
  name: "Pro",
  amount: 12000,
  currency: "EUR",
  interval: BillingInterval.Year,
}

/** The markup of one plan's `<li>`, found by its `data-plan` attribute. */
function planItem(html: string, id: string): string {
  const start = html.indexOf(`data-plan="${id}"`)
  if (start === -1) throw new Error(`no plan ${id} in the markup`)
  const open = html.lastIndexOf("<li", start)
  return html.slice(open, html.indexOf("</form>", start))
}

/** The class attribute of the element that carries `data-plan="<id>"`. */
function planClass(html: string, id: string): string {
  const item = planItem(html, id)
  return item.match(/class="([^"]*)"/)?.[1] ?? ""
}

/** The error rendering `node` throws; fails when the render does not throw. */
function renderError(node: ComponentChildren): Error {
  try {
    render(<>{node}</>)
  } catch (error) {
    return error as Error
  }
  throw new Error("the render did not throw")
}

/** Amounts that are not a whole number of the smallest unit. */
const BAD_AMOUNTS = [12.5, NaN, Infinity]

describe("PricingTable", () => {
  it("posts each plan's ID in its own form, so a choice works with no script", () => {
    const html = render(<PricingTable plans={[free, proMonth]} />)

    for (const id of ["free", "pro-month"]) {
      const item = planItem(html, id)
      expect(item).toContain('<form method="post"')
      expect(item).toContain(`<input type="hidden" name="planId" value="${id}"/>`)
      expect(item).toContain('type="submit"')
    }
    expect(html).not.toContain("action=")
  })

  it("posts to the caller's action under the caller's field name", () => {
    const html = render(<PricingTable plans={[proMonth]} action="/checkout" fieldName="plan" />)

    expect(html).toContain('action="/checkout"')
    expect(html).toContain('<input type="hidden" name="plan" value="pro-month"/>')
  })

  it("formats each price from its smallest unit and names its interval", () => {
    const html = render(<PricingTable plans={[free, proMonth, proYear]} />)

    expect(planItem(html, "pro-month")).toContain("€12<")
    expect(planItem(html, "pro-month")).toContain("per month")
    expect(planItem(html, "pro-year")).toContain("€120<")
    expect(planItem(html, "pro-year")).toContain("per year")
    expect(planItem(html, "free")).toContain("€0<")
    expect(planItem(html, "free")).not.toContain("per ")
  })

  it("keeps US$ together in Arabic pricing without changing English", () => {
    const plans = [{ ...proMonth, amount: 400, currency: "USD" }]
    expect(render(<PricingTable plans={plans} locale="ar" />)).toContain(
      ">\u2068\u200f4\u00a0US$\u200e\u2069<",
    )
    expect(render(<PricingTable plans={plans} locale="en" />)).toContain(">$4<")
  })

  it("prints a whole price without cents", () => {
    const html = render(<PricingTable plans={[{ ...proMonth, amount: 900 }]} locale="en" />)

    expect(html).toContain(">€9</span>")
    expect(html).not.toContain("€9.00")
  })

  it("keeps the cents of a fractional price", () => {
    const html = render(<PricingTable plans={[{ ...proMonth, amount: 999 }]} locale="en" />)

    expect(html).toContain(">€9.99</span>")
  })

  it("prints a free plan as €0, without cents", () => {
    const html = render(<PricingTable plans={[free]} locale="en" />)

    expect(html).toContain(">€0</span>")
    expect(html).not.toContain("€0.00")
  })

  it("names each plan's button after the plan", () => {
    const html = render(<PricingTable plans={[free, proMonth]} />)

    expect(planItem(html, "free")).toContain('aria-label="Choose Free"')
    expect(planItem(html, "pro-month")).toContain('aria-label="Choose Pro"')
  })

  it("labels the highlighted plan in words and draws its border in the selected colour", () => {
    const html = render(<PricingTable plans={[free, proMonth]} />)

    expect(planItem(html, "pro-month")).toContain("Most popular")
    expect(planItem(html, "free")).not.toContain("Most popular")
    expect(planClass(html, "pro-month")).toContain("border-selected")
    expect(planClass(html, "free")).not.toContain("border-selected")
  })

  it("puts the highlighted label after the plan's heading, where heading navigation reaches it", () => {
    const item = planItem(render(<PricingTable plans={[proMonth]} />), "pro-month")

    expect(item.indexOf("</h3>")).toBeGreaterThan(-1)
    expect(item.indexOf("Most popular")).toBeGreaterThan(item.indexOf("</h3>"))
  })

  it("marks the checked interval with a check icon and bolder text, not by its fill alone", () => {
    const html = render(<PricingTable plans={[proMonth, proYear]} />)

    expect(html.match(/hidden size-4 group-has-\[:checked\]\/option:block/g)?.length).toBe(2)
    expect(html.match(/has-\[:checked\]:font-semibold/g)?.length).toBe(2)
  })

  it("nests the billing switch's inner option radius inside its padded outer radius (#1800)", () => {
    const html = render(<PricingTable plans={[proMonth, proYear]} />)
    const fieldset = html.match(/<fieldset[\s\S]*?<\/fieldset>/)?.[0] ?? ""

    expect(fieldset).toMatch(/<div class="[^"]*\brounded-lg\b[^"]*\bp-1\b[^"]*">/)
    expect(fieldset.match(/<label class="[^"]*\brounded-sm\b[^"]*">/g)?.length).toBe(2)
  })

  it("draws no interval toggle when the plans have one interval", () => {
    const html = render(<PricingTable plans={[free, proMonth]} />)

    expect(html).not.toContain('type="radio"')
    expect(html).not.toContain("group-has-")
  })

  it("draws a monthly/yearly radio pair with monthly checked when the plans have both", () => {
    const html = render(<PricingTable plans={[free, proMonth, proYear]} />)

    expect(html).toContain('<legend class="sr-only">Billing period</legend>')
    expect(html.match(/type="radio"/g)?.length).toBe(2)
    expect(html).toMatch(/value="month" data-pricing-interval="month" checked/)
    expect(html).not.toMatch(/value="year" data-pricing-interval="year" checked/)
    expect(html).toContain("Monthly")
    expect(html).toContain("Yearly")
  })

  it("checks the caller's default interval", () => {
    const html = render(
      <PricingTable plans={[proMonth, proYear]} defaultInterval={BillingInterval.Year} />,
    )

    expect(html).toMatch(/value="year" data-pricing-interval="year" checked/)
    expect(html).not.toMatch(/value="month" data-pricing-interval="month" checked/)
  })

  it("hides each plan while the other interval is checked, and never a plan with no interval", () => {
    const html = render(<PricingTable plans={[free, proMonth, proYear]} />)

    expect(planClass(html, "pro-month")).toContain(
      "group-has-[[data-pricing-interval=year]:checked]/pricing:hidden",
    )
    expect(planClass(html, "pro-year")).toContain(
      "group-has-[[data-pricing-interval=month]:checked]/pricing:hidden",
    )
    expect(planClass(html, "free")).not.toContain("group-has-")
  })

  it("gives two tables on one page separate radio groups", () => {
    const html = render(
      <div>
        <PricingTable plans={[proMonth, proYear]} />
        <PricingTable plans={[proMonth, proYear]} />
      </div>,
    )
    const names = [...html.matchAll(/type="radio" class="sr-only" name="([^"]+)"/g)].map((m) =>
      m[1]
    )

    expect(names.length).toBe(4)
    expect(new Set(names).size).toBe(2)
  })

  it("replaces any word through labels", () => {
    const html = render(
      <PricingTable
        plans={[proMonth, proYear]}
        locale="de"
        labels={{
          intervals: { [BillingInterval.Month]: "Monatlich", [BillingInterval.Year]: "Jährlich" },
          per: { [BillingInterval.Month]: "pro Monat", [BillingInterval.Year]: "pro Jahr" },
          highlighted: "Beliebt",
          choose: "Wählen",
          chooseName: (name) => `${name} wählen`,
          intervalLegend: "Abrechnung",
        }}
      />,
    )

    for (const word of ["Monatlich", "Jährlich", "pro Monat", "Beliebt", "Wählen", "Abrechnung"]) {
      expect(html).toContain(word)
    }
    expect(html).toContain('aria-label="Pro wählen"')
    expect(html).toContain(">12 €</span>")
    expect(html).not.toContain("Most popular")
  })

  it("merges a partial interval label over the English defaults", () => {
    const html = render(
      <PricingTable plans={[proMonth, proYear]} labels={{ intervals: { 2: "Annual" } }} />,
    )

    expect(html).toContain("Monthly")
    expect(html).toContain("Annual")
    expect(html).not.toContain("Yearly")
  })

  it("names each button from a translated choose when chooseName is left out", () => {
    const html = render(<PricingTable plans={[proMonth]} labels={{ choose: "Wählen" }} />)

    expect(html).toContain('aria-label="Wählen Pro"')
    expect(html).not.toContain("Choose")
  })

  it("accepts a same-valued interval enum from another package without a cast", () => {
    const html = render(
      <PricingTable
        plans={[{ ...proMonth, interval: ForeignInterval.Month }, {
          ...proYear,
          interval: ForeignInterval.Year,
        }]}
        defaultInterval={ForeignInterval.Year}
      />,
    )

    expect(html).toMatch(/value="year" data-pricing-interval="year" checked/)
  })

  it("says what one price buys after it, with its interval", () => {
    const html = render(
      <PricingTable plans={[{ ...proMonth, unit: "member" }, { ...proYear, unit: "member" }]} />,
    )

    expect(planItem(html, "pro-month")).toContain(
      '€12</span><span class="text-sm text-muted">per member / month</span>',
    )
    expect(planItem(html, "pro-year")).toContain(">per member / year</span>")
  })

  it("says what one price buys with no interval when the plan has none", () => {
    const item = planItem(render(<PricingTable plans={[{ ...free, unit: "seat" }]} />), "free")

    expect(item).toContain(">per seat</span>")
  })

  it("renders a plan with no unit exactly as before, beside one with a unit", () => {
    const before = render(<PricingTable plans={[proMonth, proYear]} />)
    const after = render(<PricingTable plans={[{ ...proMonth, unit: "member" }, proYear]} />)

    expect(planItem(after, "pro-year")).toBe(planItem(before, "pro-year"))
    expect(planItem(after, "pro-year")).toContain(">per year</span>")
  })

  it("words the per-unit text with a translated perUnit label", () => {
    const html = render(
      <PricingTable
        plans={[{ ...proMonth, unit: "Mitglied" }]}
        labels={{
          perUnit: (unit, interval) => `pro ${unit} und ${interval === 1 ? "Monat" : "Jahr"}`,
        }}
      />,
    )

    expect(planItem(html, "pro-month")).toContain(">pro Mitglied und Monat</span>")
    expect(html).not.toContain("per Mitglied")
  })

  it("falls back to the English per-unit text when a translation leaves it undefined", () => {
    const html = render(
      <PricingTable plans={[{ ...proMonth, unit: "member" }]} labels={{ perUnit: undefined }} />,
    )

    expect(planItem(html, "pro-month")).toContain(">per member / month</span>")
  })

  it("leaves every plan's form enabled while not pending", () => {
    const html = render(<PricingTable plans={[free, proMonth]} />)

    expect(html).not.toMatch(/<fieldset[^>]*disabled/)
    expect(html).not.toContain("aria-busy")
  })

  it("disables every plan's form while pending, with no script", () => {
    const html = render(<PricingTable plans={[free, proMonth]} pending />)

    expect(html.match(/<fieldset[^>]*disabled/g)?.length).toBe(2)
    expect(html.match(/aria-busy="true"/g)?.length).toBe(2)
  })

  it("levels each plan's name heading as asked", () => {
    expect(render(<PricingTable plans={[free]} />)).toContain("<h3")
    expect(render(<PricingTable plans={[free]} headingLevel={2} />)).toContain("<h2")
  })

  it("passes a data attribute to its root", () => {
    const html = render(<PricingTable plans={[free]} data-umami-event="pricing" />)
    expect(html).toMatch(/^<div [^>]*data-umami-event="pricing"/)
  })

  it("puts a plan's chooseAttributes on that plan's Choose button only", () => {
    const tracked = { ...proMonth, chooseAttributes: { "data-umami-event": "choose-pro" } }
    const html = render(<PricingTable plans={[free, tracked]} />)
    const buttons = [...html.matchAll(/<button [^>]*type="submit"[^>]*>/g)].map((m) => m[0])
    expect(buttons.length).toBe(2)
    expect(buttons[0]).not.toContain("data-umami-event")
    expect(buttons[1]).toContain(`data-umami-event="choose-pro"`)
  })

  it("throws an error naming the plan and its amount when the amount is not a safe integer", () => {
    for (const amount of BAD_AMOUNTS) {
      const error = renderError(<PricingTable plans={[free, { ...proMonth, amount }]} />)

      expect(error.message).toContain(`"pro-month" (Pro)`)
      expect(error.message).toContain(`amount ${amount}`)
      expect(error.cause).toBeInstanceOf(Error)
    }
  })
})

describe("PricingTable under a translator", () => {
  const russian = createTranslator({ language: "ru", catalogs: [{ source: en, translation: ru }] })
  const inRussian = (node: ComponentChildren) =>
    render(<I18nContext.Provider value={russian}>{node}</I18nContext.Provider>)

  it("formats prices in the translator's language when no locale is given", () => {
    const html = inRussian(<PricingTable plans={[proMonth]} />)
    expect(html).toContain("Выбрать")
    expect(html).toContain("12\u00a0€")
    expect(html).not.toContain("€12")
  })

  it("formats prices in the caller's locale over the translator's language", () => {
    expect(inRussian(<PricingTable plans={[proMonth]} locale="en" />)).toContain(">€12</span>")
  })
})

/** 23:30 UTC on 31 October 2026: already 1 November east of UTC. */
const periodEnd = new Date(Date.UTC(2026, 9, 31, 23, 30))

describe("PlanCard", () => {
  const base = { planName: "Pro", manageAction: "/billing/portal", periodEnd }
  const warningIcon = render(<IconAlertTriangle class="size-5 text-warning" />)

  it("posts Manage billing to the caller's action", () => {
    const html = render(<PlanCard {...base} status={SubscriptionStatus.Active} />)

    expect(html).toMatch(/<form action="\/billing\/portal" method="post"/)
    expect(html).toMatch(/type="submit"[^>]*>Manage billing</)
  })

  it("leaves its form enabled and silent while not pending", () => {
    const html = render(<PlanCard {...base} status={SubscriptionStatus.Active} />)

    expect(html).not.toMatch(/<fieldset[^>]*disabled/)
    expect(html).not.toContain("aria-busy")
    expect(html).toMatch(/role="status"[^>]*><\/p>/)
  })

  it("disables its form and announces that it waits while pending, with no script", () => {
    const html = render(<PlanCard {...base} status={SubscriptionStatus.Active} pending />)

    expect(html).toMatch(/<fieldset[^>]*disabled/)
    expect(html).toMatch(/aria-busy="true"[^>]*>.*Manage billing/)
    expect(html).toMatch(/role="status"[^>]*>One moment…<\/p>/)
  })

  it("announces the caller's pending word", () => {
    const html = render(
      <PlanCard
        {...base}
        status={SubscriptionStatus.Active}
        pending
        labels={{ pending: "Bitte warten…" }}
      />,
    )

    expect(html).toMatch(/role="status"[^>]*>Bitte warten…<\/p>/)
  })

  it("shows a paused plan in words, with no payment warning", () => {
    const html = render(<PlanCard {...base} status={SubscriptionStatus.Paused} />)

    expect(html).toMatch(/border-control text-muted">Paused<\/span>/)
    expect(html).not.toContain("data-plan-warning")
  })

  it("shows the renewal date of an active plan, in UTC by default", () => {
    const html = render(<PlanCard {...base} status={SubscriptionStatus.Active} />)

    expect(html).toContain("Active")
    expect(html).toContain("Renews on October 31, 2026")
    expect(html).not.toContain("data-plan-warning")
  })

  it("shows the date in the caller's time zone", () => {
    const html = render(
      <PlanCard {...base} status={SubscriptionStatus.Active} timeZone="Asia/Tokyo" />,
    )

    expect(html).toContain("Renews on November 1, 2026")
  })

  it("says an active plan set to stop ends rather than renews", () => {
    const html = render(<PlanCard {...base} status={SubscriptionStatus.Active} cancelAtPeriodEnd />)

    expect(html).toContain("Ends on October 31, 2026")
    expect(html).not.toContain("Renews")
  })

  it("shows when a trial ends", () => {
    const html = render(<PlanCard {...base} status={SubscriptionStatus.Trialing} />)

    expect(html).toContain("Trial")
    expect(html).toContain("Trial ends on October 31, 2026")
  })

  it("shows a cancelled plan as Cancelled, and when it ended", () => {
    const html = render(<PlanCard {...base} status={SubscriptionStatus.Canceled} />)

    expect(html).toContain(">Cancelled<")
    expect(html).toContain("Ended on October 31, 2026")
  })

  it("warns about a past-due plan in words beside a warning icon", () => {
    const html = render(<PlanCard {...base} status={SubscriptionStatus.PastDue} />)

    expect(html).toContain("Past due")
    expect(html).toContain("data-plan-warning")
    expect(html).toContain("Your last payment failed.")
    expect(html).toContain(warningIcon)
    expect(html).not.toContain("Renews on")
  })

  it("warns about an incomplete plan in words beside a warning icon", () => {
    const html = render(<PlanCard {...base} status={SubscriptionStatus.Incomplete} />)

    expect(html).toContain("Incomplete")
    expect(html).toContain("Your first payment hasn't gone through yet.")
    expect(html).toContain(warningIcon)
  })

  it("shows no payment warning for a trial, active, ending or canceled plan", () => {
    for (
      const status of [
        SubscriptionStatus.Trialing,
        SubscriptionStatus.Active,
        SubscriptionStatus.Canceled,
      ]
    ) {
      for (const cancelAtPeriodEnd of [false, true]) {
        const html = render(
          <PlanCard {...base} status={status} cancelAtPeriodEnd={cancelAtPeriodEnd} />,
        )
        expect(html).not.toContain("data-plan-warning")
        expect(html).not.toContain(warningIcon)
      }
    }
  })

  it("draws the warning's border in the warning colour token", () => {
    const html = render(<PlanCard {...base} status={SubscriptionStatus.PastDue} />)

    expect(html).toMatch(/data-plan-warning[^>]*\bborder-warning\b/)
  })

  it("accepts a same-valued status enum from another package without a cast", () => {
    const html = render(
      <PlanCard
        {...base}
        status={ForeignStatus.PastDue}
        price={{ amount: 1200, currency: "EUR", interval: ForeignInterval.Month }}
      />,
    )

    expect(html).toContain("Past due")
    expect(html).toContain("per month")
  })

  it("merges a partial status label over the English defaults", () => {
    const labels = { status: { [SubscriptionStatus.PastDue]: "Überfällig" } }

    expect(render(<PlanCard {...base} status={SubscriptionStatus.PastDue} labels={labels} />))
      .toContain("Überfällig")
    expect(render(<PlanCard {...base} status={SubscriptionStatus.Active} labels={labels} />))
      .toContain(">Active<")
  })

  it("shows no empty pill for a status it has no word for", () => {
    const html = render(<PlanCard {...base} status={6 as SubscriptionStatus} />)

    expect(html).toContain("Pro")
    expect(html).not.toMatch(/<span[^>]*><\/span>/)
  })

  it("shows the price with its interval when given", () => {
    const html = render(
      <PlanCard
        {...base}
        status={SubscriptionStatus.Active}
        price={{ amount: 12000, currency: "EUR", interval: BillingInterval.Year }}
      />,
    )

    expect(html).toContain(">€120</span>")
    expect(html).toContain("per year")
  })

  it("prints a whole price without cents", () => {
    const html = render(<PlanCard {...base} price={{ amount: 900, currency: "EUR" }} locale="en" />)

    expect(html).toContain(">€9</span>")
    expect(html).not.toContain("€9.00")
  })

  it("keeps the cents of a fractional price", () => {
    const html = render(<PlanCard {...base} price={{ amount: 999, currency: "EUR" }} locale="en" />)

    expect(html).toContain(">€9.99</span>")
  })

  it("shows a string price as given", () => {
    const html = render(<PlanCard {...base} price="Custom" locale="en" />)

    expect(html).toContain(">Custom</span>")
  })

  it("throws an error naming the plan and its amount when the amount is not a safe integer", () => {
    for (const amount of BAD_AMOUNTS) {
      const error = renderError(<PlanCard {...base} price={{ amount, currency: "EUR" }} />)

      expect(error.message).toContain(`"Pro"`)
      expect(error.message).toContain(`amount ${amount}`)
      expect(error.cause).toBeInstanceOf(Error)
    }
  })

  it("shows no date line without a period end", () => {
    const html = render(
      <PlanCard planName="Pro" manageAction="/p" status={SubscriptionStatus.Active} />,
    )

    expect(html).not.toContain("Renews")
  })

  it("replaces any word through labels, and formats the date in the caller's locale", () => {
    const html = render(
      <PlanCard
        {...base}
        status={SubscriptionStatus.PastDue}
        locale="de"
        labels={{
          status: {
            [SubscriptionStatus.Trialing]: "Testphase",
            [SubscriptionStatus.Active]: "Aktiv",
            [SubscriptionStatus.PastDue]: "Überfällig",
            [SubscriptionStatus.Canceled]: "Gekündigt",
            [SubscriptionStatus.Incomplete]: "Unvollständig",
          },
          pastDue: "Zahlung fehlgeschlagen.",
          manage: "Abrechnung verwalten",
        }}
      />,
    )

    expect(html).toContain("Überfällig")
    expect(html).toContain("Zahlung fehlgeschlagen.")
    expect(html).toContain("Abrechnung verwalten")
    expect(render(
      <PlanCard
        {...base}
        status={SubscriptionStatus.Active}
        locale="de"
        labels={{ renews: (date) => `Verlängert am ${date}` }}
      />,
    )).toContain("Verlängert am 31. Oktober 2026")
  })
})

describe("PlanCard on offer", () => {
  const offer = {
    planName: "Household",
    description: "The cloud, run for you",
    price: "$4 a month",
    priceNote: "or $40 a year, 2 months free",
    features: ["Up to 6 people", "No server to look after"],
    action: { href: "/signup", children: "Create an account", "data-umami-event": "signup" },
    notes: (
      <>
        <p>
          Paid by card. <a href="/terms">Terms</a>
        </p>
        <p>Prices in US dollars.</p>
      </>
    ),
  }

  it("shows no status, date line or Manage billing without a status or manageAction", () => {
    const html = render(<PlanCard {...offer} periodEnd={periodEnd} />)

    expect(html).not.toContain("data-status")
    expect(html).not.toContain("Renews")
    expect(html).not.toContain("<form")
    expect(html).not.toContain("Manage billing")
  })

  it("shows the tagline under the name, inside the heading's group", () => {
    const html = render(<PlanCard {...offer} />)

    expect(html).toMatch(
      /<h2[^>]*>Household<\/h2><p class="text-sm text-muted">The cloud, run for you</,
    )
  })

  it("shows a caller-formatted price as given, large, with its second price line under it", () => {
    const html = render(<PlanCard {...offer} />)

    expect(html).toMatch(
      /<span class="font-semibold text-3xl">\$4 a month<\/span><\/p><p class="text-sm text-muted"><bdi>or \$40 a year, 2 months free<\/bdi></,
    )
  })

  it("shows a second way to pay after the price note and before the checklist", () => {
    const secondPrice = { price: "or $99 once", notes: ["Pay once", "Kept for good"] }
    const html = render(<PlanCard {...offer} secondPrice={secondPrice} />)

    expect(html).toMatch(
      /\$4 a month<\/span><\/p><p class="text-sm text-muted"><bdi>or \$40 a year, 2 months free<\/bdi><\/p><\/div><div[^>]*><p class="text-xl font-semibold"><bdi>or \$99 once<\/bdi><\/p><p class="text-sm text-muted">Pay once<\/p><p class="text-sm text-muted">Kept for good<\/p><\/div><\/div><\/div><ul /,
    )
  })

  it("draws the price straight in the card's body without a second way to pay", () => {
    const html = render(<PlanCard {...offer} />)

    expect(html).toMatch(/<div class="pc-card-body[^"]*"><p class="flex flex-wrap/)
    expect(html).toMatch(/2 months free<\/bdi><\/p><ul /)
  })

  it("keeps the current plan's price smaller than a plan on offer's", () => {
    const price = { amount: 1200, currency: "EUR", interval: BillingInterval.Month }
    const current = render(
      <PlanCard planName="Pro" status={SubscriptionStatus.Active} price={price} />,
    )

    expect(current).toMatch(/class="font-semibold text-xl">€12</)
    expect(current).toContain("per month")
  })

  it("lists what the plan includes as a list, each item after a check mark screen readers skip", () => {
    const html = render(<PlanCard {...offer} />)
    const list = html.match(/<ul[^>]*>.*<\/ul>/)?.[0] ?? ""

    expect(list).toMatch(/^<ul role="list"/)
    expect(list.match(/<li /g)?.length).toBe(2)
    expect(list.match(/<svg[^>]*aria-hidden="true"/g)?.length).toBe(2)
    expect(list).toContain("<span>Up to 6 people</span>")
  })

  it("draws the action as a full-width link named by its text, with the caller's attributes", () => {
    const html = render(<PlanCard {...offer} />)
    const link = html.match(/<a [^>]*>Create an account<\/a>/)?.[0] ?? ""

    expect(link).toContain('href="/signup"')
    expect(link).toContain('data-umami-event="signup"')
    expect(link).toMatch(/class="[^"]*\bw-full\b/)
  })

  it("makes the action primary on a highlighted card and outline otherwise, unless the caller picks", () => {
    const primary = buttonClasses("primary")
    const outline = buttonClasses("outline")

    expect(render(<PlanCard {...offer} highlighted />)).toContain(primary)
    expect(render(<PlanCard {...offer} />)).toContain(outline)
    expect(
      render(<PlanCard {...offer} highlighted action={{ ...offer.action, variant: "outline" }} />),
    )
      .toContain(outline)
  })

  it("shows the footnotes muted, after the action, with their links", () => {
    const html = render(<PlanCard {...offer} />)

    expect(html).toMatch(
      /Create an account<\/a><div class="[^"]*text-muted[^"]*"><p>Paid by card\. <a href="\/terms">Terms<\/a><\/p><p>Prices in US dollars\.<\/p><\/div>/,
    )
  })

  it("shows a recommendation beneath the heading only when requested on a highlighted card", () => {
    const html = render(
      <PlanCard {...offer} highlighted showRecommendation description="Monthly" />,
    )

    expect(html).toMatch(/<\/h2><span[^>]*>Recommended<\/span><p[^>]*>Monthly/)
    expect(render(<PlanCard {...offer} highlighted />)).not.toContain("Recommended")
    expect(render(<PlanCard {...offer} showRecommendation />)).not.toContain("Recommended")
  })

  it("keeps a translated recommendation separate from the subscription status", () => {
    const html = render(
      <PlanCard
        {...offer}
        highlighted
        showRecommendation
        labels={{ recommendation: "Empfohlen" }}
        status={SubscriptionStatus.Active}
      />,
    )

    expect(html).toContain(">Empfohlen</span>")
    expect(html).toContain(">Active</span>")
  })

  it("draws a stronger border only when highlighted", () => {
    const rootClass = (html: string) => html.match(/^<div class="([^"]*)"/)?.[1] ?? ""

    expect(rootClass(render(<PlanCard {...offer} highlighted />))).toContain(
      "border-2 border-selected",
    )
    expect(rootClass(render(<PlanCard {...offer} />))).not.toContain("border-2")
  })

  it("joins its parent grid's three rows with subgrid, so a row's actions line up", () => {
    const rootClass = (html: string) => html.match(/^<div class="([^"]*)"/)?.[1] ?? ""
    const joined = rootClass(render(<PlanCard {...offer} subgrid />)).split(" ")
    const alone = rootClass(render(<PlanCard {...offer} />)).split(" ")

    expect(joined).toEqual(expect.arrayContaining(["grid", "grid-rows-subgrid", "row-span-3"]))
    expect(joined).not.toContain("flex")
    expect(render(<PlanCard {...offer} subgrid />)).toContain(
      'class="pc-card-footer content-start"',
    )
    expect(alone).toEqual(expect.arrayContaining(["flex", "flex-col"]))
    expect(alone).not.toContain("grid-rows-subgrid")
  })

  it("starts the header, title and status pill, at the top only with subgrid", () => {
    const status = SubscriptionStatus.Active
    const joined = render(<PlanCard {...offer} status={status} subgrid />)

    expect(joined).toContain('<div class="pc-card-header gap-2 items-start">')
    // The pill is the header's second child, so the header's alignment places it too.
    expect(joined).toMatch(/<div class="pc-card-header [^"]*"><div [^>]*>.*?<\/div><span /)
    expect(render(<PlanCard {...offer} status={status} />)).toContain(
      '<div class="pc-card-header gap-2">',
    )
  })

  it("draws no price for an empty price string", () => {
    const html = render(<PlanCard {...offer} price="" />)

    expect(html).not.toContain("text-3xl")
    expect(html).toMatch(
      /<div class="pc-card-body[^"]*"><p class="text-sm text-muted"><bdi>or \$40/,
    )
  })

  it("spaces the checklist off the price only when a price line sits above it", () => {
    const list = (html: string) => html.match(/<ul[^>]*>/)?.[0] ?? ""

    expect(list(render(<PlanCard {...offer} />))).toContain("pt-4")
    expect(list(render(<PlanCard {...offer} price={undefined} priceNote={undefined} />))).not
      .toContain("pt-4")
  })

  it("draws no footer when it has no action, form or footnote", () => {
    const html = render(<PlanCard planName="Self-host" price="Free" />)

    expect(html).not.toContain("pc-card-footer")
  })
})

describe("UpgradePrompt", () => {
  it("links to the caller's href with an English default message", () => {
    const html = render(<UpgradePrompt href="/pricing" />)

    expect(html).toContain('href="/pricing"')
    expect(html).toContain("Upgrade to use this feature")
    expect(html).toContain("Your plan doesn't include this feature.")
    expect(html).toMatch(/<a [^>]*>See plans<\/a>/)
  })

  it("draws no box of its own, so it sits inside a card without a box in a box", () => {
    const root = render(<UpgradePrompt href="/pricing" />).match(/^<div class="([^"]*)"/)?.[1]

    expect(root).toBeDefined()
    expect(root).not.toMatch(/\b(border|bg|p|px|py|rounded)(-|\b)/)
  })

  it("frames itself with the caller's class", () => {
    const html = render(<UpgradePrompt href="/pricing" class="rounded-md border p-4" />)

    expect(html).toMatch(/^<div class="[^"]*rounded-md border p-4"/)
  })

  it("keeps the real href when a router port is given", () => {
    const html = render(<UpgradePrompt href="/pricing" navigate={() => {}} />)

    expect(html).toContain('href="/pricing"')
  })

  it("replaces any word through labels, and levels its heading as asked", () => {
    const html = render(
      <UpgradePrompt
        href="/preise"
        headingLevel={3}
        labels={{ title: "Upgrade nötig", message: "Exporte gibt es ab Pro.", action: "Pläne" }}
      />,
    )

    expect(html).toContain("<h3")
    expect(html).toContain("Upgrade nötig")
    expect(html).toContain("Exporte gibt es ab Pro.")
    expect(html).toMatch(/<a [^>]*>Pläne<\/a>/)
  })
})

describe("PlanCard under a translator", () => {
  const russian = createTranslator({ language: "ru", catalogs: [{ source: en, translation: ru }] })
  it("takes the recommendation from the translator's catalog", () => {
    const html = render(
      <I18nContext.Provider value={russian}>
        <PlanCard planName="Pro" highlighted showRecommendation />
      </I18nContext.Provider>,
    )

    expect(html).toContain(">Рекомендуем</span>")
  })

  const card = (locale?: string) =>
    render(
      <I18nContext.Provider value={russian}>
        <PlanCard
          planName="Pro"
          status={SubscriptionStatus.Active}
          price={{ amount: 1200, currency: "EUR", interval: BillingInterval.Month }}
          periodEnd={periodEnd}
          manageAction="/billing/portal"
          locale={locale}
        />
      </I18nContext.Provider>,
    )

  it("formats the price and the date in the translator's language when no locale is given", () => {
    const html = card()
    expect(html).toContain("12 €")
    expect(html).toContain("31 октября 2026 г.")
    expect(html).not.toContain("October")
  })

  it("formats the price and the date in the caller's locale over the translator's language", () => {
    const html = card("en")
    expect(html).toContain(">€12</span>")
    expect(html).toContain("October 31, 2026")
  })
})

describe("StruckPrice", () => {
  it("strikes the amount and reads the caller's words before it", () => {
    const html = render(
      <p>
        <bdi>$3</bdi> a month <StruckPrice amount="$4" label="regular price" />
      </p>,
    )

    expect(html).toContain("<s><bdi>$4</bdi></s>")
    expect(html.replace(/<[^>]*>/g, "")).toBe("$3 a month , regular price $4")
  })

  it("takes the caller's text size", () => {
    const html = render(<StruckPrice amount="$4" label="regular price" class="text-xl" />)

    expect(html).toContain("text-xl")
  })
})

describe("PlanCard with compare", () => {
  const compare = {
    price: "$149",
    priceNote: "$40",
    label: "standard price",
    note: "Launch offer. The standard price applies once it ends.",
  }
  const offer = { planName: "Lifetime", price: "$99", priceNote: "or $30 a year" }
  /** The words as read in order, tags removed. */
  const textOf = (html: string) => html.replace(/<[^>]*>/g, "")
  const struck = (html: string) =>
    [...html.matchAll(/<s><bdi>([^<]*)<\/bdi><\/s>/g)].map(([, amount]) => amount)

  it("shows the label once before each struck amount on both price lines when requested", () => {
    const visible = { ...compare, label: "السعر العادي", showLabel: true }
    const html = render(<PlanCard {...offer} compare={visible} locale="ar" />)

    expect(html.match(/السعر العادي/g)).toHaveLength(2)
    for (const amount of ["$149", "$40"]) {
      expect(html).toContain(`>السعر العادي <s><bdi>${amount}</bdi></s></span>`)
    }
  })

  it("strikes each amount and reads it after its current one, with the caller's words", () => {
    const html = render(<PlanCard {...offer} compare={compare} />)

    expect(struck(html)).toEqual(["$149", "$40"])
    expect(textOf(html)).toContain("$99, standard price $149")
    expect(textOf(html)).toContain("or $30 a year, standard price $40")
    expect(textOf(html)).toContain(compare.note)
  })

  it("keeps US$ together in Arabic current and struck prices", () => {
    const old = { ...compare, price: "\u200f8\u00a0US$", priceNote: "\u200f80\u00a0US$" }
    for (const price of [{ amount: 400, currency: "USD" }, "\u200f4\u00a0US$"]) {
      const html = render(<PlanCard {...offer} price={price} compare={old} locale="ar" />)
      expect(html).toContain("<bdi>\u2068\u200f4\u00a0US$\u200e\u2069</bdi>")
      expect(struck(html)).toEqual([
        "\u2068\u200f8\u00a0US$\u200e\u2069",
        "\u2068\u200f80\u00a0US$\u200e\u2069",
      ])
    }
  })

  it("isolates marked prices and Arabic currency names without extra marks, and preserves custom text", () => {
    for (const price of ["\u200f4\u00a0US$\u200e", "\u200f٤\u00a0ج.م.\u200f"]) {
      expect(render(<PlanCard {...offer} price={price} />)).toContain(`>${isolate(price)}<`)
    }
    const custom = "\u200fPay in US$"
    expect(render(<PlanCard {...offer} price={custom} />)).toContain(`>${custom}<`)
  })

  it("wraps priceNote and secondPrice.price in bdi and runs bidiAmount on them", () => {
    const cases = [
      ["\u200f30\u00a0US$", "\u2068\u200f30\u00a0US$\u200e\u2069"],
      ["\u200f٣٠\u00a0ج.م.\u200f", "\u2068\u200f٣٠\u00a0ج.م.\u200f\u2069"],
      ["or $30 a year", "or $30 a year"],
    ] as const
    for (const [input, expected] of cases) {
      const plain = render(
        <PlanCard planName="Pro" price="$9" priceNote={input} secondPrice={{ price: input }} />,
      )
      expect(plain).toContain(`<p class="text-sm text-muted"><bdi>${expected}</bdi></p>`)
      expect(plain).toContain(`<p class="text-xl font-semibold"><bdi>${expected}</bdi></p>`)

      const compared = render(
        <PlanCard planName="Pro" price="$9" priceNote={input} compare={compare} />,
      )
      expect(compared).toContain(`<span><bdi>${expected}</bdi></span>`)
    }
  })

  it("puts the struck amount after the interval words of a PlanPrice", () => {
    const price = { amount: 9900, currency: "EUR", interval: BillingInterval.Month }
    const euros = { ...compare, price: "€149" }
    const html = render(<PlanCard planName="Pro" price={price} compare={euros} locale="en" />)

    expect(textOf(html)).toContain("€99per month, standard price €149")
    expect(struck(html)).toEqual(["€149"])
  })

  it("draws no amount whose line is missing or that is empty, and then no note", () => {
    const cases = [
      [{ planName: "Free" }, { ...compare, showLabel: true }],
      [{ planName: "Free" }, compare],
      [{ planName: "Free", price: "", priceNote: "" }, compare],
      [offer, { ...compare, price: "", priceNote: "" }],
      [offer, { label: compare.label, note: compare.note }],
    ] as const

    for (const [props, comparison] of cases) {
      const html = render(<PlanCard {...props} compare={comparison} />)

      expect(html).toBe(render(<PlanCard {...props} />))
      expect(html).not.toContain("<s>")
    }
  })

  it("draws the note when only one of the two amounts has its line", () => {
    for (const line of [{ price: "$99" }, { priceNote: "or $30 a year" }]) {
      const html = render(<PlanCard planName="Lifetime" {...line} compare={compare} />)

      expect(struck(html)).toEqual(["price" in line ? "$149" : "$40"])
      expect(textOf(html)).toContain(compare.note)
    }
  })

  it("puts the note under both price columns when there is a secondPrice", () => {
    const html = render(
      <PlanCard {...offer} secondPrice={{ price: "or $150 once" }} compare={compare} />,
    )

    // The three closing tags are the second column, the grid and its container.
    expect(html).toMatch(/<bdi>or \$150 once<\/bdi><\/p>(<\/div>){3}<p[^>]*>Launch offer\./)
  })
})
