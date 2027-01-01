/**
 * The Charts section.
 *
 * Every chart here renders complete on the server and hydrates with the page: `LineChart` and
 * `DonutChart` add their tooltips once the browser runs them, and nothing on this page loads a
 * charting library.
 *
 * No date comes from the machine clock. Every time series here is built from explicit ISO instants
 * in `Z`, and the time axis prints in UTC by default, so a build on any machine in any zone renders
 * the same markup, and the browser prints what the server did.
 */

import { type BarDatum, Bars, type StackedBarDatum } from "@spy4x/preact-charts/bars"
import {
  DependencyGraph,
  type GraphEdge,
  type GraphNode,
} from "@spy4x/preact-charts/dependency-graph"
import { DotPlot, type DotPlotRow } from "@spy4x/preact-charts/dot-plot"
import { DonutChart } from "@spy4x/preact-charts/donut-chart"
import { Kpi, type KpiTone } from "@spy4x/preact-charts/kpi"
import { KpiGrid } from "@spy4x/preact-charts/kpi"
import { LineChart, type LineSeries } from "@spy4x/preact-charts/line-chart"
import { type RankedBarColumns, RankedBars } from "@spy4x/preact-charts/ranked-bars"
import { useSignal } from "@preact/signals"
import { Button } from "@spy4x/preact-ui/button"
import { entries } from "../record.ts"
import type { DemoFragment } from "../registry.ts"

/** A handful of rows in the shape `Bars` takes — no helper, no fetch, no scale to compute. */
const bars: BarDatum[] = [
  { label: "Starter", value: 41 },
  { label: "Team", value: 27 },
  { label: "Business", value: 12 },
  { label: "Enterprise", value: 6 },
]

/** Months, spelled out, so nothing has to parse or localise a date to draw the axis. */
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"] as const

/**
 * Two series over the same X labels — the case `LineChart`'s legend defaults on for.
 *
 * The values are literals. A chart deriving them from `Date.now()` would render different markup
 * every build, which is the one thing a prerendered guide cannot have.
 */
const orders = [
  {
    name: "Orders",
    points: months.map((month, index) => ({ x: month, y: [41, 27, 12, 6, 48, 21][index] })),
  },
  {
    name: "Returns",
    points: months.map((month, index) => ({ x: month, y: [28, 19, 9, 4, 33, 14][index] })),
  },
]

/**
 * Thirty days of sign-ups, one point a day: enough dates that the axis has to leave labels out.
 * Literal day labels and values, so every build renders the same markup.
 */
const signups = [{
  name: "Sign-ups",
  points: Array.from({ length: 30 }, (_, day) => ({
    x: `Oct ${day + 1}`,
    y: [12, 15, 9, 14, 18, 22, 17][day % 7] + day,
  })),
}]

/**
 * The 30 days of sign-ups again, handed over only when the visitor asks, so the chart mounts empty
 * first, the way it does while an app fetches its data.
 */
function LateLineChart() {
  const series = useSignal<LineSeries[]>([])
  return (
    <div data-e2e="chart-loads-late" class="flex flex-col items-start gap-2">
      <Button
        variant="secondary"
        onClick={() => series.value = signups}
        data-e2e="chart-load"
      >
        Load sign-ups
      </Button>
      <LineChart
        class="self-stretch"
        series={series.value}
        title="Sign-ups per day"
        emptyLabel="No sign-ups loaded yet."
        height={160}
        valueFormat={(value) => value.toFixed(0)}
      />
    </div>
  )
}

/** Four slices summing to 100, so the legend percentages read as a whole. */
const traffic: { label: string; value: number; href?: string }[] = [
  { label: "Organic", value: 52 },
  { label: "Referral", value: 24, href: "?source=referral" },
  { label: "Direct", value: 15 },
  { label: "Email", value: 9 },
]

/** Eight slices, one per palette slot, so the guide shows every chart colour. */
const visitors: { label: string; value: number }[] = [
  { label: "United States", value: 31 },
  { label: "Germany", value: 16 },
  { label: "United Kingdom", value: 13 },
  { label: "India", value: 11 },
  { label: "Brazil", value: 9 },
  { label: "France", value: 8 },
  { label: "Japan", value: 7 },
  { label: "Other", value: 5 },
]

/** One label per tone — a tone with no label does not compile. */
const tones: Record<KpiTone, string> = {
  accent: "Accent",
  positive: "Positive",
  warning: "Warning",
  negative: "Negative",
  neutral: "Neutral",
}

/**
 * Every tone at one value, which is the only thing that distinguishes the five cards.
 *
 * The value is identical on purpose: a reader comparing the tones is not also comparing numbers.
 */
function KpiToneMatrix() {
  return (
    <KpiGrid minWidth="8rem">
      {entries(tones).map(([tone, label]) => (
        <Kpi key={tone} label={label} value={42} sub={`tone="${tone}"`} tone={tone} />
      ))}
    </KpiGrid>
  )
}

/** A ranked list's columns: visits draw the bar, order clicks and the rate follow it. */
const sourceColumns: RankedBarColumns = {
  label: "Source",
  value: "Visits",
  extra: [{ label: "Order clicks" }, {
    label: "Order rate",
    format: (value) => `${value.toFixed(1)}%`,
  }],
}

/** Visits per source with their order clicks; a source with too few visits has no rate. */
const sourceRows = [
  { label: "Zalo group A", value: 480, values: [24, 5] },
  { label: "Facebook: Da Nang market, second-hand and handmade", value: 310, values: [14, 4.5] },
  { label: "Instagram", value: 90, values: [2, 2.2] },
  { label: "Friends", value: 8, values: [0, null], lowSample: true },
  { label: "No source", value: 360, values: [12, 3.3] },
]

/** A 40 px square of one colour, standing in for an item's photo. */
function swatch(fill: string): string {
  return `data:image/svg+xml,${
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="${fill}"/></svg>`,
    )
  }`
}

/**
 * `RankedBars` two ways: sources whose rows are buttons that set a filter, and items with a photo
 * and a note whose rows are links plus a plain-label row. The filter line under the first says
 * which source was chosen.
 */
function RankedBarsDemo() {
  const source = useSignal<string | null>(null)
  const opened = useSignal<string | null>(null)
  return (
    <div class="flex flex-col gap-6" data-e2e="bars-ranked">
      <div class="flex flex-col gap-2">
        <RankedBars
          title="Where visits come from"
          columns={sourceColumns}
          data={sourceRows.map((row) => ({
            ...row,
            color: source.value === row.label ? "var(--color-foreground)" : undefined,
            onSelect: () => source.value = row.label,
          }))}
        />
        <p class="text-xs text-muted" data-e2e="bars-ranked-filter">
          Chart shows: {source.value ?? "All sources"}
        </p>
      </div>
      <RankedBars
        title="Most ordered"
        columns={{ label: "Item", value: "Order clicks", extra: [{ label: "Views" }] }}
        data={[
          {
            label: "Linen shirt, sand",
            value: 9,
            values: [210],
            href: "?item=linen-shirt",
            image: { src: swatch("#d6c3a1"), alt: "" },
            note: "mostly Zalo A",
          },
          {
            label: "Áo dài lụa hoa sen",
            value: 6,
            values: [150],
            href: "?item=ao-dai",
            image: { src: swatch("#e7a1b0"), alt: "" },
            note: "mostly Facebook",
          },
          {
            label: "Cotton dress",
            value: 4,
            values: [96],
            href: "?item=cotton-dress",
            image: { src: swatch("#8fb3c9"), alt: "" },
          },
          { label: "Other items", value: 2, values: [40] },
        ]}
        navigate={(href) => opened.value = href}
      />
      <p class="text-xs text-muted" data-e2e="bars-ranked-opened">
        Opened in place: {opened.value ?? "nothing yet"}
      </p>
    </div>
  )
}

/** Three key figures with their change against the period before, as a stats page draws them. */
function KpiChangeDemo() {
  return (
    <div data-e2e="kpi-change">
      <KpiGrid minWidth="9rem">
        <Kpi
          label="Visits"
          value="1,240"
          change={{ text: "+120 vs previous 30 days", direction: "up", tone: "positive" }}
        />
        <Kpi
          label="Order clicks"
          value={52}
          change={{ text: "−3 vs previous 30 days", direction: "down", tone: "negative" }}
        />
        <Kpi
          label="Order rate"
          value="4.2%"
          sub="52 of 1,240 visits"
          change={{ text: "No change vs previous 30 days", direction: "flat" }}
        />
      </KpiGrid>
    </div>
  )
}

/** Hourly revenue on one fixed day, with a reading missing at 14:00. */
const today = [6.1, 5.4, 7.2, 9.8, 11.6, 12.4, 12.9, null, 10.2, 8.8, 7.3, 6.6]

/** The same hours a week earlier, drawn dashed on the same axis for comparison. */
const lastWeek = [5.2, 4.9, 6.1, 8.4, 9.9, 11.1, 11.8, 10.9, 9.6, 8.1, 6.8, 6.0]

/** Two-hourly instants from midnight, in `Z`, so every build and every browser agree. */
const hours = today.map((_, index) => `2026-03-01T${String(index * 2).padStart(2, "0")}:00:00Z`)

/** Today against the week before, on a time axis. The last reading is still open: one hollow dot. */
const revenue: LineSeries[] = [
  {
    name: "Today",
    points: hours.map((x, index) => ({ x, y: today[index], hollow: index === today.length - 1 })),
  },
  {
    name: "A week earlier",
    dashed: true,
    showPoints: false,
    points: hours.map((x, index) => ({ x, y: lastWeek[index] })),
  },
]

/** Monthly spending split into three series, for the stacked `Bars` demo. */
const spending: StackedBarDatum[] = [
  {
    label: "January",
    segments: [{ series: "Rent", value: 900 }, { series: "Food", value: 420 }, {
      series: "Transport",
      value: 130,
    }],
  },
  {
    label: "February",
    segments: [{ series: "Rent", value: 900 }, { series: "Food", value: 380 }, {
      series: "Transport",
      value: 210,
    }],
  },
  {
    label: "March",
    segments: [{ series: "Rent", value: 900 }, { series: "Food", value: 510 }, {
      series: "Transport",
      value: 90,
    }],
  },
]

/** Hours of sleep by age group, with one group too small to trust and one not surveyed. */
const sleep: DotPlotRow[] = [
  { id: "18-24", label: "18 to 24", value: 7.6, detail: "1,204 people" },
  { id: "25-34", label: "25 to 34", value: 6.9, detail: "2,310 people" },
  { id: "35-49", label: "35 to 49", value: 6.4, detail: "1,876 people" },
  { id: "50-64", label: "50 to 64", value: 6.8, detail: "1,102 people" },
  { id: "65+", label: "65 and over", value: 7.9, muted: true, note: "Only 48 people" },
  { id: "under-18", label: "Under 18", value: null, detail: "Not surveyed" },
]

/**
 * The steps of a website launch: what each waits on, one finished, one late, one the launch hangs
 * on, and an optional review drawn dashed, whose label is too long for two lines. Three columns,
 * so the graph fits the card's frame on a wide screen.
 */
const launchSteps: GraphNode[] = [
  // Listed first, drawn last: the graph orders boxes by what comes first, not by this list.
  { id: "launch", label: "Launch", href: "?step=launch", badge: "#3" },
  { id: "domain", label: "Buy the domain", href: "?step=domain", tone: "positive", badge: "Done" },
  { id: "design", label: "Design the pages", href: "?step=design", badge: "2 of 5 pages" },
  { id: "copy", label: "Write the copy", href: "?step=copy", tone: "warning", badge: "Late" },
  {
    id: "build",
    label: "Build the site",
    href: "?step=build",
    tone: "accent",
    emphasis: true,
    badge: "Holds back the launch",
    description: "Everything after it waits on this step",
  },
  {
    id: "review",
    label: "Legal review of the privacy page, the cookie banner and the terms",
    badge: "Optional",
  },
]

const launchLinks: GraphEdge[] = [
  { from: "domain", to: "build" },
  { from: "design", to: "build" },
  { from: "copy", to: "build", tone: "warning" },
  { from: "copy", to: "review", style: "dashed" },
  { from: "build", to: "launch", tone: "accent" },
  { from: "review", to: "launch", style: "dashed" },
]

export const chartsDemos = {
  Bars: {
    summary:
      "A labelled table of proportional bars. It works without JavaScript under style-src 'self'. Reference marks and `labelWidth` need browser support for typed CSS `attr()` before JavaScript runs; other browsers apply them on hydration.",
    wide: false,
    props: [
      {
        name: "data",
        type: "(BarDatum | StackedBarDatum)[]",
        description: "The rows: a label and a value each, or a label and stacked `segments`.",
      },
      {
        name: "max",
        type: "number",
        default: "the largest value",
        description: "The value the longest bar stands for, to compare two lists.",
      },
      {
        name: "valueFormat / format",
        type: "(value: number) => string",
        default: "String",
        description: "How the trailing number is printed. `format` is its deprecated name.",
      },
      { name: "title", type: "string", description: "The heading, and the table's name." },
      {
        name: "headingLevel",
        type: "2 | 3 | 4 | 5 | 6",
        default: "3",
        description: "The level of the title's heading, so it fits the page's outline.",
      },
      {
        name: "colors",
        type: "readonly string[]",
        default: "the shared chart palette",
        description: "The bar colours, by rank.",
      },
      {
        name: "trackColor / textColor",
        type: "string",
        default: "the canvas and muted text tokens",
        description:
          "The track colour and the text colour for linked labels, numbers and the reference line.",
      },
      {
        name: "reference",
        type: "{ value, label }",
        description: "A dashed line at one value across every bar, named in the legend.",
      },
    ],
    snippet: `<Bars data={[{ label: "Starter", value: 41 }]} title="Orders by plan" />
<Bars
  title="Spending by month"
  data={[{ label: "March", segments: [{ series: "Rent", value: 900 }, { series: "Food", value: 510 }] }]}
  reference={{ value: 1500, label: "Budget" }}
/>`,
    render: () => (
      <div class="flex flex-col gap-6">
        <Bars data={bars} title="Orders by plan" />
        <Bars
          data={spending}
          title="Spending by month"
          reference={{ value: 1480, label: "Budget" }}
          labelWidth="6rem"
        />
      </div>
    ),
  },
  DonutChart: {
    summary:
      "A donut drawn with SVG ring circles under style-src 'self' whose slices show their value and share on hover or by the arrow keys, and whose legend rows turn into links when a slice has an `href`.",
    wide: false,
    props: [
      { name: "data", type: "DonutDatum[]", description: "The slices: a label and a value each." },
      {
        name: "valueFormat",
        type: "(value: number) => string",
        default: "String",
        description: "How a slice's value is printed in its tooltip.",
      },
      {
        name: "centerValue",
        type: "string | number",
        description: "The figure in the hole, usually the total.",
      },
      {
        name: "axisColor",
        type: "string",
        default: "the control border token",
        description: "The tooltip's border colour, as LineChart's axisColor.",
      },
      {
        name: "colors",
        type: "readonly string[]",
        default: "the shared chart palette",
        description: "The slice colours, in order.",
      },
      {
        name: "trackColor / surfaceColor / textColor",
        type: "string",
        default: "the canvas, surface and muted text tokens",
        description:
          "The ring with no data, the hole and tooltip behind the figures, and the caption's colour.",
      },
      {
        name: "showLegend",
        type: "boolean",
        default: "true",
        description: "The legend: one row per slice with its share.",
      },
      {
        name: "keyboardHint",
        type: "string",
        default: `"Use the arrow keys to move between slices."`,
        description: "Added to the accessible name once the ring responds to keys.",
      },
      {
        name: "headingLevel",
        type: "2 | 3 | 4 | 5 | 6",
        default: "3",
        description: "The level of the title's heading, so it fits the page's outline.",
      },
    ],
    snippet: `<DonutChart
  data={[{ label: "Organic", value: 52 }, { label: "Referral", value: 24, href: "/referral" }]}
  centerValue="12.4k"
  centerLabel="sessions"
  title="Traffic sources"
/>`,
    render: () => (
      <div class="flex flex-col gap-6">
        <DonutChart
          data={traffic}
          centerValue="12.4k"
          centerLabel="sessions"
          title="Traffic sources"
          valueFormat={(value) => `${value * 124} sessions`}
        />
        <DonutChart
          data={visitors}
          centerValue="8.6k"
          centerLabel="visitors"
          title="Visitors by country"
          valueFormat={(value) => `${value * 86} visitors`}
        />
      </div>
    ),
  },
  DependencyGraph: {
    summary:
      "The server draws boxes joined by curved arrows in the page's reading direction. A shaded edge shows where to scroll for more steps. Hovering or focusing a step highlights its chain and dims the rest with CSS alone.",
    wide: true,
    props: [
      {
        name: "nodes",
        type: "{ id, label, href?, tone?, emphasis?, badge?, description? }[]",
        description:
          "The boxes. A `label` takes up to two lines, then an ellipsis. `href` makes one a link and a Tab stop, `tone` colours its outline as `Kpi`'s tones, `emphasis` thickens it, `badge` is a short second line and `description` is read and shown on hover only.",
      },
      {
        name: "edges",
        type: `{ from, to, style?: "solid" | "dashed", tone? }[]`,
        description:
          "The arrows, `from` the step that comes first. An edge that closes a cycle loops under the boxes; one naming an unknown node is left out.",
      },
      { name: "label", type: "string", description: "The graph's accessible name." },
      {
        name: "emptyLabel",
        type: "string",
        default: `"No data"`,
        description: "What a graph with no nodes says.",
      },
      {
        name: "dependsOnLabel",
        type: "(names: string) => string",
        default: "depends on …",
        description: "The screen-reader line for what a node waits on.",
      },
      {
        name: "neededByLabel",
        type: "(names: string) => string",
        default: "needed by …",
        description: "The screen-reader line for what waits on a node.",
      },
    ],
    snippet: `<DependencyGraph
  label="Website launch"
  nodes={[
    { id: "copy", label: "Write the copy", href: "?step=copy", tone: "warning", badge: "Late" },
    { id: "build", label: "Build the site", tone: "accent", emphasis: true },
    { id: "review", label: "Legal review", badge: "Optional" },
  ]}
  edges={[
    { from: "copy", to: "build", tone: "warning" },
    { from: "copy", to: "review", style: "dashed" },
  ]}
/>`,
    render: () => (
      <div data-e2e="dependency-graph">
        <DependencyGraph label="Website launch" nodes={launchSteps} edges={launchLinks} />
      </div>
    ),
  },
  DotPlot: {
    summary:
      "A dot plot read as a list: one row per item, a dot on a shared scale, shaded bands named in a legend, and a bolder summary row.",
    wide: true,
    props: [
      {
        name: "rows",
        type: "{ id, label, value, detail?, muted?, note? }[]",
        description: "The rows; a `null` value draws no dot and a muted one a hollow dot.",
      },
      { name: "summary", type: "DotPlotRow", description: "A bolder last row under a hairline." },
      { name: "domain", type: "[number, number]", description: "The ends of the scale." },
      {
        name: "bands",
        type: "{ from, to, label, strength }[]",
        description: "Shaded stretches behind the dots, each named in the legend.",
      },
      {
        name: "zero",
        type: "boolean",
        default: "false",
        description: "A rule at zero, when zero is inside the domain.",
      },
      {
        name: "valueFormat / format",
        type: "(value: number) => string",
        default: "String",
        description: "How a value and the scale's ends print. `format` is its deprecated name.",
      },
    ],
    snippet: `<DotPlot
  ariaLabel="Hours of sleep by age"
  domain={[5, 9]}
  rows={[{ id: "18-24", label: "18 to 24", value: 7.6, detail: "1,204 people" }]}
  summary={{ id: "all", label: "Everyone", value: 7 }}
  bands={[{ from: 7, to: 9, label: "Recommended, 7 to 9 hours", strength: 1 }]}
  valueFormat={(value) => \`\${value} h\`}
/>`,
    render: () => (
      <DotPlot
        ariaLabel="Hours of sleep by age"
        domain={[5, 9]}
        rows={sleep}
        summary={{ id: "all", label: "Everyone", value: 7 }}
        bands={[{ from: 7, to: 9, label: "Recommended, 7 to 9 hours", strength: 1 }]}
        valueFormat={(value) => `${value} h`}
      />
    ),
  },
  LineChart: {
    summary:
      "The line chart: drawn complete on the server under style-src 'self', with a crosshair and a tooltip that follow the pointer or the arrow keys, over categories or over time.",
    wide: true,
    props: [
      { name: "series", type: "LineSeries[]", description: "Each line: a name and its points." },
      {
        name: "xAxis",
        type: `"category" | "time"`,
        default: `"category"`,
        description: "Evenly spaced labels, or instants placed by time with round ticks.",
      },
      {
        name: "valueFormat / yFormat",
        type: "(value: number) => string",
        default: "at most two decimals",
        description:
          "How a Y tick and a tooltip value are printed. `yFormat` is its deprecated name.",
      },
      {
        name: "xFormat",
        type: "(x: string | Date) => string",
        description:
          "How an X label and the tooltip's heading are printed; a time axis passes a `Date`.",
      },
      {
        name: "yTicks",
        type: "number",
        default: "5",
        description: "How many Y steps to aim for.",
      },
      {
        name: "xStride",
        type: "number",
        default: "as many labels as fit",
        description:
          "Category axis only: label every n-th X value. A label that would overlap its neighbour is left out either way.",
      },
      {
        name: "timeZone / locale",
        type: "string",
        default: `"UTC" / "en-GB"`,
        description:
          "Time axis only: the zone whose midnights and hours the ticks fall on, and the language of their labels.",
      },
      {
        name: "referenceValue",
        type: "number",
        description: "A dashed target line, always inside the Y axis.",
      },
      {
        name: "referenceColor",
        type: "string",
        default: "textColor",
        description: "The reference line's colour, neutral so no series is mistaken for it.",
      },
      {
        name: "ignoreZeroes",
        type: "boolean",
        default: "false",
        description: "Treat a zero as missing: the line breaks and a dashed bridge spans the gap.",
      },
      {
        name: "colors",
        type: "readonly string[]",
        default: "the shared chart palette",
        description:
          "The series colours, in draw order. The first defaults to the app accent unless you set `--color-chart-1`.",
      },
      {
        name: "axisColor / gridColor / textColor / surfaceColor",
        type: "string",
        default: "the theme's border, text and surface tokens",
        description:
          "The axis line and tooltip border, the tick lines, the labels, and the plot's background.",
      },
      {
        name: "showLegend",
        type: "boolean",
        default: "true with two or more series",
        description: "The legend: one swatch and name per series.",
      },
      {
        name: "isLoading",
        type: "boolean",
        default: "false",
        description:
          "Lays a loading note over the plot and marks it busy, so a chart waiting for data does not say it has none.",
      },
      {
        name: "dataTable",
        type: "boolean",
        default: "true",
        description:
          "Every point again as a visually hidden table after the plot, so a screen reader can read each value.",
      },
      {
        name: "keyboardHint",
        type: "string",
        default: `"Use the arrow keys to move between points."`,
        description: "Added to the accessible name once the chart responds to keys.",
      },
      {
        name: "headingLevel",
        type: "2 | 3 | 4 | 5 | 6",
        default: "3",
        description: "The level of the title's heading, so it fits the page's outline.",
      },
    ],
    snippet: `<LineChart
  title="Revenue, k€"
  xAxis="time"
  series={[
    { name: "Today", points: today.map((p) => ({ x: p.time, y: p.value, hollow: p.partial })) },
    { name: "A week earlier", dashed: true, points: lastWeek.map((p) => ({ x: p.time, y: p.value })) },
  ]}
  referenceValue={12}
  referenceLabel="Target"
/>`,
    render: () => (
      <div class="flex flex-col gap-6">
        <LineChart
          series={revenue}
          xAxis="time"
          title="Revenue, k€"
          referenceValue={12}
          referenceLabel="Target"
          valueFormat={(value) => value.toFixed(1)}
        />
        <LineChart
          series={orders}
          title="Orders per month"
          height={180}
          yDomain={[0, 60]}
          valueFormat={(value) => value.toFixed(0)}
        />
        <div data-e2e="chart-30-days">
          <LineChart
            series={signups}
            title="Sign-ups per day"
            height={160}
            valueFormat={(value) => value.toFixed(0)}
          />
        </div>
        <LateLineChart />
      </div>
    ),
  },
  Kpi: {
    summary:
      "One key figure with its label and caption, in five tones that say what the number is for, or with a change line that alone takes the tone.",
    wide: true,
    props: [
      {
        name: "label",
        type: "string",
        description: "What the number counts, in sentence case. Shows up to two lines.",
      },
      { name: "value", type: "string | number", description: "The number, in tabular figures." },
      {
        name: "tone",
        type: `"accent" | "positive" | "warning" | "negative" | "neutral"`,
        default: `"accent"`,
        description: "The value's colour; with `change` the value stays the foreground colour.",
      },
      {
        name: "change",
        type: `{ text, direction: "up" | "down" | "flat", tone? }`,
        description:
          "A line under the value with a trend icon and the change in words; only it takes `tone`, muted by default.",
      },
    ],
    snippet: `<Kpi label="Uptime" value="99.95%" sub="last 30 days" tone="positive" />
<Kpi
  label="Visits"
  value="1,240"
  change={{ text: "+120 vs previous 30 days", direction: "up", tone: "positive" }}
/>`,
    render: () => (
      <div class="flex flex-col gap-6">
        <KpiToneMatrix />
        <KpiChangeDemo />
      </div>
    ),
  },
  KpiGrid: {
    summary:
      "A responsive grid of `Kpi` cards whose minimum column width is `minWidth`; the two grids below show the default (`10rem`) and `16rem`.",
    wide: true,
    snippet: `<KpiGrid minWidth="12rem">
  <Kpi label="Uptime" value="99.95%" tone="positive" />
  <Kpi label="Errors" value={3} tone="negative" />
</KpiGrid>`,
    render: () => (
      <div class="flex flex-col gap-3">
        <KpiGrid>
          <Kpi label="Uptime" value="99.95%" sub="last 30 days" tone="positive" />
          <Kpi label="Errors" value={3} tone="negative" />
          <Kpi label="Pending" value={18} tone="warning" />
          <Kpi label="Users" value={1204} />
          <Kpi label="Latency" value="84 ms" />
        </KpiGrid>
        <p class="text-xs text-muted">
          the same five cards at minWidth="16rem"
        </p>
        <KpiGrid minWidth="16rem">
          <Kpi label="Uptime" value="99.95%" sub="last 30 days" tone="positive" />
          <Kpi label="Errors" value={3} tone="negative" />
          <Kpi label="Pending" value={18} tone="warning" />
          <Kpi label="Users" value={1204} />
          <Kpi label="Latency" value="84 ms" />
        </KpiGrid>
      </div>
    ),
  },
  RankedBars: {
    summary:
      "A ranked list with several numbers per row, such as visits per source: a bar under each label, one to three more right-aligned columns, and rows that are links or buttons.",
    wide: true,
    props: [
      {
        name: "data",
        type: "{ label, value, values?, href?, onSelect?, lowSample?, image?, note? }[]",
        description:
          "The rows, ranked by the caller; `values` fills the extra columns, `null` printing a dash. `image` (`{ src, alt }`) draws a 40 px thumbnail before the label, `note` a muted line under it. A row with `onSelect` needs JavaScript.",
      },
      {
        name: "columns",
        type: "{ label, value, extra }",
        description:
          "The headers of the label, the bar's number and one to three `extra` columns, each with an optional `format`.",
      },
      {
        name: "valueFormat / format",
        type: "(value: number) => string",
        default: "String",
        description: "How the bar's own number is printed. `format` is its deprecated name.",
      },
      { name: "title", type: "string", description: "The heading, and the table's name." },
      {
        name: "headingLevel",
        type: "2 | 3 | 4 | 5 | 6",
        default: "3",
        description: "The level of the title's heading, so it fits the page's outline.",
      },
      {
        name: "colors",
        type: "readonly string[]",
        default: "the shared chart palette",
        description: "The bar colours, by rank.",
      },
      {
        name: "trackColor / textColor",
        type: "string",
        default: "the canvas and muted text tokens",
        description:
          "The track colour and the text colour for headers, muted rows and phone summaries. Both work under style-src 'self'.",
      },
      {
        name: "navigate",
        type: "(href: string) => void",
        description:
          "The app's router: a plain click on a row's `href` calls it instead of loading the page, as `Link` does. A modified click or another origin stays the browser's.",
      },
    ],
    snippet: `<RankedBars
  title="Where visits come from"
  columns={{ label: "Source", value: "Visits", extra: [{ label: "Order clicks" }] }}
  data={[{ label: "Zalo group A", value: 480, values: [24], onSelect: () => filter("zalo") }]}
/>`,
    render: () => <RankedBarsDemo />,
  },
} satisfies DemoFragment
