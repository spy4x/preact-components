/**
 * `ComparisonTable`'s card, spread into the Display section right before `Table`.
 *
 * What only a browser shows — at 375 px the page does not scroll sideways while the table does,
 * with its first column held in place, and the highlight and the three value labels read in light
 * and dark — is driven by `pages/checks/ui.ts`. That at 390 px the two-product table fits whole,
 * and the four-product one shows a shadow at its right edge until it is scrolled to the end, is
 * driven by `pages/e2e/ui.spec.ts`. That Tab reaches a row's source link, which shows the focus
 * ring and starts its line on the right in a right-to-left page, is driven there too.
 */

import { type ComparisonRow, ComparisonTable } from "@spy4x/preact-ui"
import type { DemoFragment } from "../registry.ts"

/**
 * Placeholders that cannot be anyone's brand: the guide names no real product. The caption is long
 * on purpose, so the 375 px check proves a long title is never cut off. One product name is long
 * too: with four products it wraps on a desktop, so the capability column keeps the room.
 */
const PRODUCTS = ["Our app", "Product A", "Product B", "Product C, the hosted edition"] as const

const ROWS: ComparisonRow[] = [
  {
    capability: "Works offline",
    values: ["yes", "partial", "no", "yes"],
    source: { label: "Product A help page, read 1 October 2026", href: "https://a.example/help" },
  },
  {
    capability: "Export to CSV",
    note: "every field, not a summary",
    source: { label: "Product B pricing, read 1 October 2026", href: "https://b.example/pricing" },
    values: ["yes", "yes", "partial", "no"],
  },
  { capability: "Shared budgets", values: ["partial", "no", "yes", "yes"] },
  { capability: "Self-hosting", values: ["no", "no", "partial", "no"] },
]

/**
 * Two products, one with a long name, beside long capabilities and a note: the shape of a page that
 * compares one offer with doing it yourself. At 390 px both columns must fit without scrolling; on a
 * desktop the long name stays on one line.
 */
const PAIR = ["Our app", "A spreadsheet you keep on your own"] as const

const PAIR_ROWS: ComparisonRow[] = [
  { capability: "Adds up every account", values: ["yes", "yes"] },
  {
    capability: "Imports bank statements and sorts every line into a category",
    note: "Rules you write once apply to every later import.",
    source: { label: "Spreadsheet import guide", href: "https://sheets.example/import" },
    values: ["yes", "partial"],
  },
  {
    capability: "Reminds you before a bill is due, and again on the day",
    values: ["yes", "no"],
  },
  { capability: "Costs nothing", values: ["no", "yes"] },
]

function ComparisonTableDemo() {
  return (
    <div class="flex flex-col gap-12">
      <ComparisonTable
        caption="How our app compares with three other budgeting apps for families"
        products={PRODUCTS}
        rows={ROWS}
        checkedOn={new Date("2026-10-01T00:00:00Z")}
        method="We read each product's official feature, pricing and help pages. Yes means it is built in on the cheapest paid plan; Partial means a limit, an add-on or a higher plan."
        fit="Our app is not for teams over fifty people, or for anyone who needs payroll."
      />
      <ComparisonTable
        caption="Our app or a spreadsheet"
        products={PAIR}
        rows={PAIR_ROWS}
        checkedOn={new Date("2026-10-01T00:00:00Z")}
        method="We compared our app with a spreadsheet kept by hand."
      />
    </div>
  )
}

export const comparisonTableDemos: DemoFragment = {
  ComparisonTable: {
    summary:
      "A how-we-compare table for a public page: a legend, Yes, Partial or No per product with an icon and a word, and the method and fit that make it honest.",
    wide: true,
    props: [
      {
        name: "products",
        type: "string[]",
        description: "One column each; the first is yours and is highlighted.",
      },
      {
        name: "rows",
        type:
          `{ capability, values: ("yes" | "partial" | "no")[], note?, source?: { label, href } }[]`,
        description:
          "One row per capability, with one value per product; `source` links the page its facts come from.",
      },
      { name: "caption", type: "ComponentChildren", description: "The table's name." },
      {
        name: "checkedOn",
        type: "Date",
        description: "When the comparison was checked; printed in the method line.",
      },
      {
        name: "method",
        type: "ComponentChildren",
        description: "What was read, and what each value requires.",
      },
      { name: "fit", type: "ComponentChildren", description: "Who your product is not for." },
      { name: "locale", type: "string", default: `"en"`, description: "The date's locale." },
      {
        name: "timeZone",
        type: "string",
        default: `"UTC"`,
        description: "The date's time zone, so the server and the browser print the same day.",
      },
      {
        name: "labels",
        type: "Partial<ComparisonTableLabels>",
        description:
          "Replaces any English word: the values, the legend, Method, Fit, the date line.",
      },
    ],
    snippet: `<ComparisonTable
  caption="How our app compares"
  products={["Our app", "Product A", "Product B", "Product C"]}
  rows={[
    { capability: "Works offline", values: ["yes", "partial", "no", "yes"] },
    {
      capability: "Export to CSV",
      note: "every field",
      values: ["yes", "yes", "partial", "no"],
      source: { label: "Product A export docs, read 1 October 2026", href: "https://a.example/export" },
    },
  ]}
  checkedOn={new Date("2026-10-01")}
  method="We read each product's official feature, pricing and help pages."
  fit="Our app is not for teams over fifty people."
/>`,
    render: () => <ComparisonTableDemo />,
  },
}
