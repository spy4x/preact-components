/**
 * The parts of a dashboard: one card per widget, with its own loading, error and empty states
 * ({@link WidgetCard}), a big number for a stat widget ({@link WidgetStat}), and the grid that lays
 * stat and full-width widgets out in order ({@link DashboardGrid}).
 *
 * Each card fails, loads and goes empty on its own, so one slow or broken widget never blanks the
 * page around it.
 */

import { cn } from "@spy4x/preact-cn"
import type { ComponentChildren, JSX } from "preact"
import { useEffect, useId, useRef, useState } from "preact/hooks"
import { Button } from "./button.tsx"
import { MoreMenu } from "./page-header.tsx"
import { translate, useLabels, useT } from "./i18n.tsx"

/** Where a widget's data stands. */
export type WidgetStatus = "loading" | "error" | "empty" | "ready"

/** How much room a widget takes: a number that shares its row, or a whole row. */
export type WidgetSize = "stat" | "full"

/** What {@link WidgetCard} takes. */
export interface WidgetCardProps {
  /** The widget's name, printed as the card's heading. */
  title: string
  /** Makes the title a link to where the number comes from, such as the list it counts. */
  href?: string
  /** Follows `href` without a page load: the app's router. */
  navigate?: (href: string) => void
  /** Muted text below the title. Use a newline to put "As of 14:02" on its own line. */
  caption?: ComponentChildren
  /** The card's own menu: `DropdownItem`s, such as "Hide widget". Omitted, the card has no menu. */
  menu?: ComponentChildren
  /** The menu button's name. Defaults to `` `Actions for ${title}` ``. */
  menuLabel?: string
  status: WidgetStatus
  /** The skeleton's shape and the body's height while it loads. Defaults to `"stat"`. */
  size?: WidgetSize
  /** Said to a screen reader while it loads, such as "Loading the note count". */
  loadingLabel: string
  /** The message when `status` is `"error"`. */
  errorMessage?: string
  /** Reads the widget again; shown as a button under the error. */
  onRetry?: () => void
  /** The retry button's text. Defaults to `"Try again"`. */
  retryLabel?: string
  /** The one line when `status` is `"empty"`, such as "No notes in this range". */
  emptyLabel?: string
  /** How long a load runs before its skeleton shows, in milliseconds. Defaults to 300. */
  skeletonDelay?: number
  /** The title's heading level. Defaults to 2. */
  headingLevel?: 2 | 3 | 4
  /** The widget's content, drawn when `status` is `"ready"`. */
  children?: ComponentChildren
  /** Stamps `data-e2e` on the card. */
  dataE2E?: string
  class?: string
}

const bar = "animate-pulse rounded bg-track motion-reduce:animate-none"
const bodyHeight: Record<WidgetSize, string> = { stat: "min-h-16", full: "min-h-60" }

/** The English words of `WidgetCard`, each one a prop of its own. */
const WIDGET_CARD_LABELS: Required<Pick<WidgetCardProps, "retryLabel">> = {
  retryLabel: "Try again",
}

/**
 * One dashboard widget's card: the title (a link when `href` is set), a muted caption, an optional
 * three-dots menu, and a body that shows the widget, a skeleton while it loads, its error with a
 * retry, or one line when it has nothing to show.
 *
 * "Try again" moves focus to the card (`tabindex="-1"`) before the retry button gives way to the
 * skeleton, and focus stays there when the data arrives.
 *
 * The skeleton waits `skeletonDelay` before it appears, so a fast load never flashes; the body keeps
 * the loaded card's height in every state, so nothing jumps when the data arrives. One polite status
 * region, present in every state, tells a screen reader `loadingLabel` while it loads (not the
 * skeleton) and `errorMessage` when it fails; the error is not an alert, so several failing cards
 * never interrupt at once.
 *
 * @param props See {@link WidgetCardProps}.
 */
export function WidgetCard(
  {
    title,
    href,
    navigate,
    caption,
    menu,
    menuLabel,
    status,
    size = "stat",
    loadingLabel,
    errorMessage,
    onRetry,
    retryLabel: retryLabelProp,
    emptyLabel,
    skeletonDelay = 300,
    headingLevel = 2,
    children,
    dataE2E,
    class: className,
  }: WidgetCardProps,
): JSX.Element {
  const translator = useT()
  const { retryLabel } = useLabels(
    "WidgetCard",
    WIDGET_CARD_LABELS,
    { retryLabel: retryLabelProp },
  )
  const headingId = `widget-${useId()}`
  const root = useRef<HTMLDivElement>(null)
  // The retry button unmounts as the load starts; the card takes focus first, so a keyboard user
  // stays on the widget instead of falling to the page, and stays there when the data arrives.
  const retry = () => {
    root.current?.focus()
    onRetry?.()
  }
  const Heading = `h${headingLevel}` as "h2"
  const showSkeleton = useDelayed(status === "loading", skeletonDelay)
  // False on the first render, so the status region is inserted empty and its text, set after
  // mount, is announced even by a card that first appears loading.
  const mounted = useDelayed(true, 0)

  const onTitleClick = (event: MouseEvent) => {
    if (!navigate || !href || event.defaultPrevented || event.button !== 0) return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    navigate(href)
  }

  return (
    <div
      ref={root}
      role="group"
      tabIndex={-1}
      aria-labelledby={headingId}
      aria-busy={status === "loading" ? "true" : undefined}
      data-e2e={dataE2E}
      data-widget-status={status}
      class={cn(
        "pc-card flex min-w-0 flex-col gap-2 p-4 outline-hidden focus-visible:ring-2 focus-visible:ring-focus",
        className,
      )}
    >
      <div class="flex items-start justify-between gap-2">
        <div class="flex min-w-0 flex-col gap-1">
          <Heading id={headingId} class="wrap-anywhere text-sm font-medium text-foreground">
            {href
              ? (
                <a
                  href={href}
                  onClick={onTitleClick}
                  class="rounded-sm underline-offset-2 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus"
                >
                  {title}
                </a>
              )
              : title}
          </Heading>
          {caption
            ? <p class="text-sm text-muted wrap-anywhere whitespace-pre-line">{caption}</p>
            : null}
        </div>
        {menu
          ? (
            <MoreMenu
              label={menuLabel ??
                translate(translator, "WidgetCard.menuLabel", `Actions for ${title}`, { title })}
            >
              {menu}
            </MoreMenu>
          )
          : null}
      </div>
      <div class={cn("flex min-w-0 flex-col", bodyHeight[size])}>
        {/* One polite region in every state, so it exists before its text changes. */}
        <span class="sr-only" role="status">
          {!mounted
            ? null
            : status === "loading"
            ? loadingLabel
            : status === "error"
            ? errorMessage
            : null}
        </span>
        {status === "loading"
          ? showSkeleton ? <WidgetSkeleton size={size} /> : null
          : status === "error"
          ? (
            <div class="flex flex-1 flex-col items-start justify-center gap-2">
              {
                /* Once mounted, the status region above speaks the error; hiding this copy then
                  keeps a screen reader from finding it twice. Before that, this is the one copy. */
              }
              <p class="text-sm text-danger" aria-hidden={mounted ? "true" : undefined}>
                {errorMessage}
              </p>
              {onRetry
                ? <Button variant="secondary" size="sm" onClick={retry}>{retryLabel}</Button>
                : null}
            </div>
          )
          : status === "empty"
          ? <p class="flex flex-1 items-center text-sm text-muted">{emptyLabel}</p>
          : children}
      </div>
    </div>
  )
}

/** The skeleton in the widget's shape: a number and a line, or a chart's plot. */
function WidgetSkeleton({ size }: { size: WidgetSize }): JSX.Element {
  if (size === "stat") {
    return (
      <div class="flex flex-col gap-2" aria-hidden="true" data-widget-skeleton="">
        <div class={cn(bar, "h-8 w-16")} />
        <div class={cn(bar, "h-4 w-32")} />
      </div>
    )
  }
  return (
    <div class="flex flex-1 flex-col gap-2" aria-hidden="true" data-widget-skeleton="">
      <div class={cn(bar, "h-4 w-24")} />
      <div class={cn(bar, "min-h-48 w-full flex-1 rounded-md")} />
    </div>
  )
}

/** `true` once `on` has stayed `true` for `delay` milliseconds; `false` again as soon as it ends. */
function useDelayed(on: boolean, delay: number): boolean {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!on) {
      setShown(false)
      return
    }
    const timer = setTimeout(() => setShown(true), Math.max(0, delay))
    return () => clearTimeout(timer)
  }, [on, delay])
  return on && shown
}

/** What {@link WidgetStat} takes. */
export interface WidgetStatProps {
  /** The number, already formatted. */
  value: string | number
  /**
   * What a screen reader reads in place of the printed value when that one is shortened, such as
   * "1,234,567" for "1.2M". The printed value is then hidden from it.
   */
  valueLabel?: string
  /**
   * The text whose length picks the size, when `value` holds more than the number, such as
   * "₫1,234,567,890" for "about ₫1,234,567,890". The value then draws as large as the number alone
   * would, and its words take a line of their own where the card is too narrow for both. Put an
   * ordinary space between them: a no-break space would make the number itself break.
   */
  sizeBy?: string
  /** Muted lines under the number: what it counts, and its change against the period before. */
  lines?: readonly ComponentChildren[]
}

/**
 * The value's size steps, by its estimated width: the most character units the step takes (a
 * separator such as "," counts half), and the size at each width of the stat's box. A unit is taken
 * as about 0.6 em wide, and a step switches up once the box holds that width at the next size, or a
 * little more (the last step allows 8.5 em): "₫1,234,567,890" (12.5 units) draws at `text-base` in
 * a 10 rem card, `text-3xl` from a 14.75 rem box. Class names stay literal so Tailwind's scan finds
 * them.
 */
const VALUE_SIZES: readonly { units: number; class: string }[] = [
  { units: 4, class: "text-3xl" },
  { units: 7, class: "text-xl @min-[6.5rem]:text-2xl @min-[8rem]:text-3xl" },
  {
    units: 10,
    class: "text-lg @min-[7.5rem]:text-xl @min-[9rem]:text-2xl @min-[11.25rem]:text-3xl",
  },
  {
    units: 12.5,
    class:
      "text-base @min-[8.875rem]:text-lg @min-[9.75rem]:text-xl @min-[11.75rem]:text-2xl @min-[14.75rem]:text-3xl",
  },
  {
    // Allow 8.5 em for a sign or a currency space with wide tabular figures at tighter tracking.
    units: 13.5,
    class:
      "text-sm tracking-[-0.05em] @min-[8.5rem]:text-base @min-[9.625rem]:text-lg @min-[10.625rem]:text-xl @min-[12.75rem]:text-2xl @min-[15.875rem]:text-3xl",
  },
]

/** The classes of the first step of {@link VALUE_SIZES} that `sizeBy` fits, for drawing `value`. */
function valueSize(value: string, sizeBy = value): string {
  // Format characters (the direction marks round an amount) take no room on the screen.
  const units = [...sizeBy.replace(/\p{Cf}/gu, "")]
    .reduce((sum, char) => sum + (/[\s,.'’]/.test(char) ? 0.5 : 1), 0)
  const size = VALUE_SIZES.find((step) => units <= step.units)?.class ?? "text-base"
  // Tracking pulls joined Arabic letters apart; digits do not join, so they stay tight in Arabic,
  // where the preset sets `tracking-tighter` to 0.
  return /(?=\p{L})\p{Script=Arabic}/u.test(value) ? size.replace("tracking-[-0.05em] ", "") : size
}

/**
 * A stat widget's body: one large number in tabular figures, then muted lines in the text colour,
 * never coloured as good or bad.
 *
 * The number never runs out of its card and is never cut or shortened: it steps down from
 * `text-3xl` to `text-sm` by its length, or that of `sizeBy`, and its card's width (a container
 * query). Values beyond the size steps wrap at `text-base`.
 *
 * @param props See {@link WidgetStatProps}.
 */
export function WidgetStat(
  { value, valueLabel, sizeBy, lines = [] }: WidgetStatProps,
): JSX.Element {
  return (
    <div class="@container flex flex-col gap-1">
      <p
        class={`font-semibold tabular-nums text-foreground wrap-anywhere ${
          valueSize(String(value), sizeBy)
        }`}
      >
        {/* ARIA does not name a paragraph, so the full value is text a screen reader reads. */}
        {valueLabel
          ? (
            <>
              <span aria-hidden="true">{value}</span>
              <span class="sr-only">{valueLabel}</span>
            </>
          )
          : value}
      </p>
      {lines.map((line, index) => <p key={index} class="text-sm text-muted">{line}</p>)}
    </div>
  )
}

/** One widget placed by {@link DashboardGrid}. */
export interface DashboardItem {
  id: string
  size: WidgetSize
  /** The widget, usually a {@link WidgetCard}. */
  content: ComponentChildren
}

/** What {@link DashboardGrid} takes. */
export interface DashboardGridProps {
  items: readonly DashboardItem[]
  /** The region's accessible name, such as "Widgets". */
  label: string
  /** The narrowest a stat may get before its row wraps. Defaults to `"10rem"`. */
  minStatWidth?: string
  class?: string
}

/**
 * Lays widgets out in their order: consecutive stats share one row that fills the width (two
 * columns on a phone, as many as fit wider), and a full widget takes a row of its own. With the
 * default `minStatWidth`, the first of an odd number of three or more stats takes both columns
 * while the grid is two columns wide. Reordering the stats inside a row keeps the row and its
 * cards mounted.
 *
 * Uses a typed CSS `attr()` grid template for server renders and CSSOM writes on hydration so
 * `minStatWidth` works under `style-src 'self'`.
 *
 * @param props See {@link DashboardGridProps}.
 */
export function DashboardGrid(
  { items, label, minStatWidth = "10rem", class: className }: DashboardGridProps,
): JSX.Element {
  // A stat row is keyed by its place among the stat rows, not by the ids in it, so reordering the
  // stats inside it keeps the row and its cards mounted. The prefixes keep the two kinds apart.
  let statRows = 0
  return (
    // A size container has no width of its own, so `w-full` keeps a shrink-to-fit parent from
    // collapsing it.
    <div
      role="region"
      aria-label={label}
      class={cn("@container flex w-full flex-col gap-4", className)}
    >
      {dashboardRows(items).map((row) =>
        row.size === "full"
          ? <div key={`full-${row.items[0].id}`} class="min-w-0">{row.items[0].content}</div>
          : (
            <div
              key={`stats-${statRows++}`}
              class="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(attr(data-min-stat-width_type(<length-percentage>),10rem),calc(50%_-_0.5rem)),1fr))]"
              data-min-stat-width={minStatWidth}
              ref={(element) => {
                if (element) {
                  element.style.gridTemplateColumns = ""
                  element.style.gridTemplateColumns =
                    `repeat(auto-fit, minmax(min(${minStatWidth}, calc(50% - 0.5rem)), 1fr))`
                }
              }}
            >
              {row.items.map((item, index) => {
                // 32rem, `@lg`, is exactly where a third 10rem column and its gaps fit.
                const wide = index === 0 && row.items.length > 1 && row.items.length % 2 === 1 &&
                  minStatWidth === "10rem"
                return (
                  <div
                    key={item.id}
                    class={cn("grid min-w-0 grid-cols-1", wide && "@max-lg:col-span-2")}
                    data-wide={wide ? "true" : undefined}
                  >
                    {item.content}
                  </div>
                )
              })}
            </div>
          )
      )}
    </div>
  )
}

/** One row of a dashboard: a run of stats, or one full widget. */
export interface DashboardRow {
  size: WidgetSize
  items: DashboardItem[]
}

/**
 * Groups widgets into rows, in order: each run of consecutive stats is one row, and each full
 * widget is a row of its own.
 */
export function dashboardRows(items: readonly DashboardItem[]): DashboardRow[] {
  const rows: DashboardRow[] = []
  for (const item of items) {
    const last = rows.at(-1)
    if (item.size === "stat" && last?.size === "stat") last.items.push(item)
    else rows.push({ size: item.size, items: [item] })
  }
  return rows
}
