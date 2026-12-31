import { cn } from "@spy4x/preact-cn"
import { IconCheck, IconMinus, IconXMark } from "@spy4x/preact-icons"
import type { ComponentChildren, JSX } from "preact"
import { useId } from "preact/hooks"
import { useLabels, useT } from "./i18n.tsx"

/** How far a product covers one capability. */
export type ComparisonValue = "yes" | "partial" | "no"

/** One capability of a {@link ComparisonTable}: a row, with one value per product. */
export interface ComparisonRow {
  /** The capability's name, the row's header cell. */
  capability: string
  /** One value per product, in the order of `products`. */
  values: readonly ComparisonValue[]
  /** A short qualifier shown under the capability's name. */
  note?: string
  /** Where the row's facts can be checked, linked under the capability's name and its note. */
  source?: ComparisonSource
}

/** The page a {@link ComparisonRow}'s facts come from, such as a product's own pricing page. */
export interface ComparisonSource {
  /**
   * The link's text, the whole of its accessible name: say whose page it is, and when it was read.
   */
  label: string
  /** The page's address. It opens in the same tab. */
  href: string
}

/** Every English word a {@link ComparisonTable} draws, each one replaceable. */
export interface ComparisonTableLabels {
  /** The label of a `"yes"` cell. */
  yes: string
  /** The label of a `"partial"` cell. */
  partial: string
  /** The label of a `"no"` cell. */
  no: string
  /** What `"yes"` means, in the legend. */
  yesMeaning: string
  /** What `"partial"` means, in the legend. */
  partialMeaning: string
  /** What `"no"` means, in the legend. */
  noMeaning: string
  /** The legend list's accessible name. */
  legend: string
  /** The header of the first column, over the capabilities. */
  capability: string
  /** The small word under the first product's name that marks it as the caller's own. */
  ours: string
  /** The term over the method paragraph. */
  method: string
  /** The term over the fit paragraph. */
  fit: string
  /** The sentence that dates the comparison, given the formatted date. */
  checkedOn: (date: string) => string
}

/** The English defaults of {@link ComparisonTableLabels}. */
export const defaultComparisonTableLabels: ComparisonTableLabels = {
  yes: "Yes",
  partial: "Partial",
  no: "No",
  yesMeaning: "built in",
  partialMeaning: "with limits, or through an add-on",
  noMeaning: "not offered",
  legend: "Legend",
  capability: "Capability",
  ours: "Ours",
  method: "Method",
  fit: "Fit",
  checkedOn: (date) => `Checked on ${date}.`,
}

export interface ComparisonTableProps {
  /**
   * The table's title. It is drawn above the scrolling box, so a phone shows all of it, and it is
   * also the table's visually hidden `<caption>`, its accessible name.
   */
  caption: ComponentChildren
  /** The products compared, one column each. The first is the caller's own and is highlighted. */
  products: readonly string[]
  /** The capabilities, one row each; every row has one value per product. */
  rows: readonly ComparisonRow[]
  /** When the comparison was last checked against each product's own pages. */
  checkedOn: Date
  /** How the comparison was made: what was read, and what each value requires. */
  method: ComponentChildren
  /** Who the caller's product is not for. Omitted, no fit paragraph is drawn. */
  fit?: ComponentChildren
  /**
   * BCP 47 locale the date is formatted in. Defaults to the language of the nearest `I18nContext`,
   * which is `"en"` without a provider.
   */
  locale?: string
  /**
   * Time zone the date is formatted in. Defaults to `"UTC"`, so the server and the browser print
   * the same day.
   */
  timeZone?: string
  /** Replaces any of the English words; see {@link ComparisonTableLabels}. */
  labels?: Partial<ComparisonTableLabels>
  class?: string
}

const ICONS = { yes: IconCheck, partial: IconMinus, no: IconXMark } as const
const ICON_TONE = {
  yes: "text-success",
  partial: "text-warning",
  no: "text-muted",
} as const
const VALUES: readonly ComparisonValue[] = ["yes", "partial", "no"]

/** A value's icon and its visible label: the label, not the colour, carries the meaning. */
function ValueMark(
  { value, labels }: { value: ComparisonValue; labels: ComparisonTableLabels },
): JSX.Element {
  const Icon = ICONS[value]
  return (
    <span class="inline-flex items-center gap-2" data-value={value}>
      <Icon class={cn("size-4", ICON_TONE[value])} />
      <span class="text-foreground">{labels[value]}</span>
    </span>
  )
}

/** The highlight of the caller's own column, header and body alike. */
const OURS = "bg-selected-soft"
/**
 * A cell of the first column, held in place while the rest scrolls under it. Its end edge is
 * drawn, so a column partly scrolled under it reads as tucked beneath, not as a gap.
 */
const STICKY = "sticky start-0 z-10 border-e bg-surface text-start"
const CELL = "border-b border-subtle px-2 py-3 sm:px-4"
/**
 * A soft shadow inside the scrolling box's end edge, telling a reader more of the table lies that
 * way. It is a box shadow, not a background image, so a contrast checker still reads every cell's
 * text against a plain ground. A shadow has no logical side, so `:dir(rtl)` moves it to the left edge.
 */
const SCROLL_HINT =
  "shadow-[inset_-1.5rem_0_1rem_-1rem_color-mix(in_oklab,var(--color-foreground)_30%,transparent)] " +
  "[&:dir(rtl)]:shadow-[inset_1.5rem_0_1rem_-1rem_color-mix(in_oklab,var(--color-foreground)_30%,transparent)]"
/**
 * A band of the surface colour at the end of the last column's cells. It scrolls with them, so it
 * covers {@link SCROLL_HINT} once the table reaches its end, and at once when it fits.
 */
const HINT_COVER =
  "shadow-[inset_-1.5rem_0_0_0_var(--color-surface)] [&:dir(rtl)]:shadow-[inset_1.5rem_0_0_0_var(--color-surface)]"
/**
 * {@link HINT_COVER} for the last product's header. In dark the preset paints the header row its
 * own opaque colour, which already hides the shadow there, and a surface-coloured band would cut a
 * darker notch out of it. Match the RTL cover's specificity when removing it.
 */
const HEADER_HINT_COVER = `${HINT_COVER} dark:shadow-none dark:[&:dir(rtl)]:shadow-none`
/**
 * A row's source link: small and muted like the note, always underlined so it reads as a link, on
 * its own line, 44 px tall on a phone and 36 px from `sm` for a finger, with the library's focus
 * ring.
 */
const SOURCE_LINK =
  "flex min-h-11 sm:min-h-9 w-fit items-center rounded-sm text-xs font-normal text-muted hover:text-foreground underline underline-offset-2 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus"

/**
 * A comparison of capabilities across products, for a public page: a legend, a real `<table>`
 * and the method and fit that make it trustworthy.
 *
 * The title is drawn above the scrolling box, where it never scrolls or clips, and repeated as
 * the table's visually hidden caption. The table has a column header per product (`scope="col"`)
 * and a row header per capability (`scope="row"`). Every cell shows an icon and a visible "Yes",
 * "Partial" or "No", so colour is never the only signal, and the caller's own column says "Ours"
 * under its name besides being tinted. A row with a `source` links it under the capability, in the
 * same tab, so every claim names the page it was checked against. It renders on the server and
 * needs no JavaScript. Product names wrap below the `sm` breakpoint, so two products fit beside
 * their capabilities at 390 px. From `sm`, up to three product names stay on one line; with four or
 * more, a name longer than 5rem wraps, so the capability column and its notes keep the room. A
 * table wider than its screen scrolls sideways inside its own
 * focusable container with the capability column held in place and a shadow at the inline end
 * while more lies that way; the page itself never scrolls sideways.
 *
 * @throws When a row's `values` and `products` differ in length: a missing value would shift every
 * later cell under the wrong product.
 * @throws {RangeError} When `checkedOn` is an invalid date (`new Date("x")`), from
 * `Intl.DateTimeFormat`, and when `locale` or `timeZone` is not one `Intl` knows.
 */
export function ComparisonTable(
  {
    caption,
    products,
    rows,
    checkedOn,
    method,
    fit,
    locale,
    timeZone = "UTC",
    labels,
    class: className,
  }: ComparisonTableProps,
): JSX.Element {
  const words = useLabels("ComparisonTable", defaultComparisonTableLabels, labels, {
    checkedOn: ["date"],
  })
  const titleId = useId()
  const language = useT().language
  for (const row of rows) {
    if (row.values.length !== products.length) {
      throw new Error(
        `ComparisonTable: "${row.capability}" has ${row.values.length} values for ` +
          `${products.length} products; give every row one value per product`,
      )
    }
  }
  // The sentence ends in its own full stop, so a date that ends in one drops it:
  // "1 октября 2026 г." → "1 октября 2026 г".
  const date = new Intl.DateTimeFormat(locale ?? language, { dateStyle: "long", timeZone }).format(
    checkedOn,
  ).replace(/\.$/, "")
  // Four or more products: from `sm` a name wraps at 5rem, so the capability column keeps the room.
  const dense = products.length >= 4

  return (
    <div class={cn("flex min-w-0 max-w-full flex-col gap-4", className)}>
      <p
        id={titleId}
        aria-hidden="true"
        class="font-semibold text-foreground"
        data-e2e="comparison-title"
      >
        {caption}
      </p>
      <ul aria-label={words.legend} class="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {VALUES.map((value) => (
          <li key={value} class="inline-flex items-center gap-2">
            <ValueMark value={value} labels={words} />
            <span class="text-muted">{words[`${value}Meaning`]}</span>
          </li>
        ))}
      </ul>
      <div
        role="region"
        aria-labelledby={titleId}
        tabIndex={0}
        data-e2e="comparison-scroller"
        class={cn(
          SCROLL_HINT,
          "max-w-full overflow-x-auto rounded-lg bg-surface ring-1 ring-subtle focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus",
        )}
      >
        <table class="min-w-full border-separate bg-transparent border-spacing-0 text-sm [&_tbody>tr:last-child>*]:border-b-0">
          <caption class="sr-only">{caption}</caption>
          <thead>
            <tr>
              <th scope="col" class={cn(CELL, STICKY, "font-medium text-muted")}>
                {words.capability}
              </th>
              {products.map((product, index) => (
                <th
                  key={index}
                  scope="col"
                  class={cn(
                    CELL,
                    "text-start align-top font-semibold text-foreground max-sm:min-w-24",
                    !dense && "sm:whitespace-nowrap",
                    index === 0 ? OURS : index === products.length - 1 && HEADER_HINT_COVER,
                  )}
                  data-ours={index === 0 ? "" : undefined}
                >
                  {dense ? <span class="block sm:w-max sm:max-w-20">{product}</span> : product}
                  {index === 0 && (
                    <span class="block text-xs font-medium text-foreground">
                      {words.ours}
                    </span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                <th
                  scope="row"
                  class={cn(CELL, STICKY, "min-w-28 font-medium text-foreground sm:min-w-32")}
                >
                  {row.capability}
                  {row.note && <span class="block text-xs font-normal text-muted">{row.note}</span>}
                  {row.source && (
                    <a href={row.source.href} class={SOURCE_LINK}>{row.source.label}</a>
                  )}
                </th>
                {row.values.map((value, index) => (
                  <td
                    key={index}
                    class={cn(
                      CELL,
                      "whitespace-nowrap",
                      index === 0 ? OURS : index === products.length - 1 && HINT_COVER,
                    )}
                  >
                    <ValueMark value={value} labels={words} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl class="flex flex-col gap-3 text-sm">
        <div>
          <dt class="font-semibold text-foreground">{words.method}</dt>
          <dd class="text-muted">
            {words.checkedOn(date)} {method}
          </dd>
        </div>
        {fit !== undefined && fit !== null && fit !== false && (
          <div>
            <dt class="font-semibold text-foreground">{words.fit}</dt>
            <dd class="text-muted">{fit}</dd>
          </div>
        )}
      </dl>
    </div>
  )
}
