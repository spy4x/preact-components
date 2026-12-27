# `@spy4x/preact-charts`

Charts for Preact that render complete on the server and become interactive in the browser, plus
the axis and data helpers behind them.

- **Server-rendered, finished without JavaScript** — `LineChart`, `Bars`, `RankedBars`, `DotPlot`,
  `DonutChart`, `Kpi`, `KpiGrid`, `DependencyGraph`. The markup a server sends is the whole chart: axes, lines, bars, legend, a
  native tooltip on every point.
- **Interactive once hydrated** — `LineChart` adds a crosshair and a tooltip that follow the pointer,
  and steps through its points with the arrow keys, Home and End; `DonutChart` gives every slice a
  tooltip with its label, value and share, by pointer and by keyboard. In both, ArrowDown and
  ArrowRight go to the next item and ArrowUp and ArrowLeft to the previous one. Both tooltips stay
  inside the chart and the viewport, flipping to the other side of the point near an edge.
- **Titles fit the page's outline.** `LineChart`, `Bars`, `RankedBars` and `DonutChart` print `title` as an `<h3>`,
  with data and without; `headingLevel` picks another level.
- **A caller's `class` is added, not merged.** Every chart adds `class` after its own classes with
  `join`, so an island that renders one carries no `tailwind-merge`. To replace one of its own
  classes, mark yours important: `<Kpi class="px-6!">` replaces the card's `px-4`. `Bars` renders a wrapper `<div>` around its heading and table, and `class` goes on
  that wrapper, not on the `<table>`.
- **Every value is readable without the picture.** `LineChart` prints its points in a visually
  hidden table after the plot, one row per X position and one column per series (plus a footer row
  for `referenceValue`, named by `referenceLabel` or the translated `"Reference"`), captioned with
  the chart's accessible name; `xLabel` names the first column and `dataTable={false}` leaves it
  out. `DonutChart` appends non-empty `centerValue` and `centerLabel` text to its ring's
  accessible name, so screen readers still hear what sits inside `role="img"`.
- **No charting library.** Nothing here imports d3 or any other: the axis maths is `scales.ts`, the
  time ticks are `time-ticks.ts`, and the hover layer is plain Preact.

## Rules this package follows

- **Props and ports, never a global store.** No component imports an app's state singleton and no
  module-level signal holds app data. Data and colours arrive as props; loading
  is the app's.
- **Colours are props, with theme tokens as the default.** The defaults are CSS custom properties
  with an inline fallback, so a chart picks up `theme/` when it is loaded and still renders
  standalone. `DonutChart`, `LineChart`, `Bars`, `RankedBars`, `DotPlot` and `KpiGrid` use SVG
  colours, static Tailwind classes and typed CSS `attr()` under `style-src 'self'`. Without
  JavaScript, use a literal CSS colour for `textColor` and a length or percentage for `labelWidth`
  and `minWidth`. For theme-aware text, set `--color-muted-foreground` on the chart. When scripts
  are off, `LineChart`'s height and the positions of its axis labels, gridlines, points and
  reference line, `Bars`' `reference` line position and `labelWidth`, and `KpiGrid`'s `minWidth`
  depend on browser support for typed CSS `attr()`; browsers without it apply those values on
  hydration.
- **KPI cards.** `Kpi` shares the `WidgetCard` radius and title style. Pass a sentence-case label.
  It keeps your casing and shows up to two lines.
- **A series palette for both themes.** Pass `colors` to choose the palette, or override individual
  slots with `--color-chart-1` … `--color-chart-8`. By default the first series uses the app's
  accent tone (`--color-primary-muted`). `DEFAULT_CHART_PALETTE` has eight fallback colours — blue, orange,
  green, violet, magenta, amber, teal, olive — with a light and a dark step each. A chart's root sets
  them as `--chart-1` … `--chart-8`, switching to the dark steps under a `.dark` ancestor. Every
  step reaches 3:1 against its page (white and gray-50 light; gray-800, gray-900 and the ink
  palette's card and page dark), and neighbours stay apart for colour-blind readers. Check both
  properties again with your accent or custom colours. Past the end of the palette the colours
  repeat, so a donut's last slice that would take the first slice's palette colour takes the palette's middle
  step instead, and a
  line chart dashes every series past the palette unless the series sets `dashed`.
- **Server-renderable.** `document`, `window`, `IntersectionObserver` and `ResizeObserver` are touched
  inside effects and event handlers only. What the server prints, the browser prints too: the time
  axis lays its ticks on the wall clock of `UTC` and prints them in `en-GB` unless told otherwise
  (`timeZone`, `locale`), so hydration never has to replace text.
- **What it imports.** `charts/` depends on `preact` (and `preact/hooks`), `arktype`,
  `@spy4x/platform` (`universal/axis`, `universal/format-number`, `universal/i18n`,
  `universal/time-constants`), `@spy4x/preact-cn/join`, `@spy4x/preact-icons`, `@spy4x/preact-ui`
  (`i18n`, `link`) and `@spy4x/time/tz`, and nothing else. It does not import `signals/`.

## Components

| Component         | Subpath            | Interactive in a browser               | Key props / ports                                                                                                                                   |
| ----------------- | ------------------ | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LineChart`       | `line-chart`       | crosshair, tooltip, arrow-key stepping | `series`, `xAxis`, `height`, `valueFormat`, `xFormat`, `yDomain`, `referenceValue`, `ignoreZeroes`, `dataTable`, `xLabel`                           |
| `Bars`            | `bars`             | no                                     | `data` (a value or stacked `segments` per row), `max`, `valueFormat`, `labelWidth`, `colors`, `reference`                                           |
| `RankedBars`      | `ranked-bars`      | no                                     | `data` (`values`, `href` or `onSelect`, `lowSample`, `image`, `note` per row), `columns` (`label`, `value`, 1–3 `extra`), `valueFormat`, `navigate` |
| `DotPlot`         | `dot-plot`         | no                                     | `rows`, `summary`, `domain`, `zero`, `bands`, `valueFormat`, `ariaLabel`, `missingLabel`                                                            |
| `DonutChart`      | `donut-chart`      | slice tooltip, arrow-key stepping      | `data`, `centerValue`, `centerLabel`, `valueFormat`, `showLegend`, `colors`, `axisColor`                                                            |
| `Kpi`             | `kpi`              | no                                     | `label`, `value`, `sub`, `tone`, `change` (`{ text, direction, tone? }`: icon and words, the only toned line)                                       |
| `KpiGrid`         | `kpi`              | no                                     | `children`, `minWidth`                                                                                                                              |
| `DependencyGraph` | `dependency-graph` | chain highlight, CSS only              | `nodes` (`href`, `tone`, `emphasis`, `badge`, `description`), `edges` (`style`, `tone`), `label`, `emptyLabel`, `dependsOnLabel`, `neededByLabel`   |

Every chart prints its values through `valueFormat`. The older names, `format` on `Bars`,
`RankedBars` and `DotPlot` and `yFormat` on `LineChart`, still work the same way and are deprecated;
when both are passed, `valueFormat` wins. They are removed in the next major.

Helpers: `changeText(change, period, locale?)` (`change`) writes a change against the period before
as one neutral line, `+3 vs previous 7 days` or `No change vs yesterday` (also when the difference
rounds to zero in `locale`, and `"–"` when either value or the difference is non-finite), never a
percentage;
`createInViewObserver` (`use-in-view`), `timeSeriesPointSchema` (`payload`), the `TIME_FRAMES` /
`TimeFrame` / `TimeSeriesPoint` vocabulary (`time-series`), and the axis maths in `scales` —
`niceStep`, `ticks`, `niceScale`, `paddedDomain`, `extent`.

`linearScale`, `xLabelStride`, `previousPeriod`, `loadChartPayload`, `chartPayloadSchema`,
`LoadPayloadResult`, `DateRange`, `useInView`, `InViewRef` and `InViewOptions`' `once` were removed
because nothing outside this package used them, and nothing inside it does.

## Usage

```tsx
import { Bars, DonutChart, Kpi, KpiGrid, LineChart } from "@spy4x/preact-charts"
```

Importing from the package root pulls in `./payload` and `arktype` (about 150 KB minified) at import
time. To keep `arktype` out of a browser bundle, import components and helpers from their subpaths
instead; `./payload` is the only subpath that imports `arktype`:

```tsx
import { Bars } from "@spy4x/preact-charts/bars"
import { DonutChart } from "@spy4x/preact-charts/donut-chart"
import { Kpi, KpiGrid } from "@spy4x/preact-charts/kpi"
import { LineChart } from "@spy4x/preact-charts/line-chart"
```

Series over categories:

```tsx
<LineChart
  title="Runs per month"
  series={[{ name: "Runs", points: months.map((m) => ({ x: m.label, y: m.runs })) }]}
  valueFormat={(value) => `${value} km`}
/>
```

A time series against the period before it, with a target line. `x` takes an ISO string, epoch
milliseconds or a `Date`; ticks land on round hours, days or months; a `null` value breaks the line
and a dashed grey segment bridges the gap:

```tsx
const shifted = previous.data.map((p) => ({ x: +new Date(p.timeGroup) + span, y: p.value }))

<LineChart
  xAxis="time"
  title="Power, kW"
  series={[
    { name: "This week", points: current.data.map((p) => ({ x: p.timeGroup, y: p.value })) },
    { name: "Last week", dashed: true, showPoints: false, points: shifted },
  ]}
  referenceValue={42}
  referenceLabel="Contracted"
/>
```

A point marked `hollow: true` keeps its place, line and tooltip but draws as an unfilled ring in
the series colour, to set it apart — a period with too little data, say:

```tsx
points: weeks.map((w) => ({ x: w.label, y: w.average, hollow: w.samples < 5 }))
```

A dashed series gets a 24 px legend swatch, wide enough to show the dash; a solid one gets 12 px.

A comparison is the caller's data: load the earlier window, move its instants forward by the
window's length, and pass it as a dashed series.

### Moving from `D3LineChart` and `CompareChart`

Both were removed in favour of the one `LineChart`, and `MetricPanel` with them.

| Before                                             | Now                                                                                                                 |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `<D3LineChart data timeFrame />`                   | `<LineChart xAxis="time" series={[{ name, points }]} />`, `points` mapped from `{ timeGroup, value }` to `{ x, y }` |
| `ticks`, `tickFormat`                              | `yTicks`, `valueFormat`                                                                                             |
| `tickValues` (labels for a numeric index)          | `valueFormat={(value) => labels[value]}`                                                                            |
| `timeTickFormat`, `tooltipFormat`                  | `xFormat` (axis and tooltip heading), `valueFormat` (tooltip value)                                                 |
| `referenceValue`, `ignoreZeroes`, `isLoading`      | the same names                                                                                                      |
| `missingValuesLabel`, `loadingLabel`, `emptyLabel` | the same names                                                                                                      |
| `colors.line`, `.axis`, `.text`, `.surface`        | a series' `color`, `axisColor`, `textColor`, `surfaceColor`                                                         |
| `colors.reference`                                 | `referenceColor`                                                                                                    |
| `aspectRatio`                                      | `height`, in pixels; the chart takes its parent's width                                                             |
| `LineChart`'s `width` (the `viewBox` width)        | gone: the chart is as wide as its parent                                                                            |
| `<CompareChart range data loadStats />`            | a second, `dashed` series, loaded by the app for the window before `range`                                          |
| `CompareChart`'s `compareLabel` toggle             | the app's own toggle: add or drop the dashed series when it changes                                                 |
| `CompareChart`'s `rangePicker` slot                | the app's own picker, rendered beside the chart                                                                     |
| `CompareChart`'s `onError`                         | the app's own loader error; show it with `ui/`'s `ErrorState` or a toast                                            |
| `<MetricPanel title unit error actions>`           | the app's own heading, `ui/`'s `ErrorState`, and a `LineChart`                                                      |
| `@spy4x/preact-charts/svg`                         | `@spy4x/preact-charts`: no module imports d3 any more                                                               |

`defaultTooltipFormat`, `formatTimeTick`, `yDomainFor`, `assertD3Available`,
`MISSING_D3_LINE_ERROR`, `DEFAULT_D3_LINE_CHART_COLORS`, `useMetricSeries` and `loadMetricSeries`
went with them, and so did the types `CompareChartProps`, `D3LineChartProps`, `D3LineChartColors`,
`MetricPanelProps`, `MetricError`, `MetricSeriesOptions` and `MetricSeriesState`. `LineChartProps`
lost `width`; its series are `LineSeries` (`{ name, points, color?, showPoints?, dashed? }`) of
`LinePoint` (`{ x, y }`, `x` a `LineX`). `d3` is no longer a dependency of anything in this repository.

## Axis behaviour

`scales.ts` is pure logic with no renderer, so it is where a real bug would hurt most and it is tested
hardest. `ticks` and `niceStep` themselves now live once, in `@spy4x/platform/universal/axis`
(spy4x/ts-libs#70, refs spy4x/preact-components#123), and are re-exported from here so `./scales`
keeps both names for its existing importers. `niceScale` takes its tick loop from the same module's
`stepAxis` (spy4x/ts-libs#201), described below. The rules that pair guarantees:

- `ticks(min, max)` expands outward to a nice step (`1, 2, 5, 10 × 10ⁿ`) and returns both ends
  inclusive — about `target + 1` values.
- `min === max` returns that single value instead of dividing by zero; `niceScale` widens a
  single-value or all-zero series into a plottable domain.
- Reversed bounds are swapped; non-finite bounds return an empty axis instead of throwing.
- Sub-nanosecond spans keep distinct tick values. Two source behaviours broke this and both are
  fixed: the step was floored at `Math.max(1e-9, raw)`, so below about `3e-9` the step became
  coarser than requested and below `1e-9` it exceeded the span itself — `ticks(0, 1e-12)` returned
  a single `0`; and ticks were rounded
  with `Number(v.toFixed(8))`, which collapsed every tick of such a span to `0`. Rounding is now
  relative to the step, so a step like `2e-13` survives, and no floor is applied.
- A step far below the float precision cannot hang the axis: `ticks(1e18, 1e18 + 100)` terminates
  (one ulp at `1e18` is 128 while the nice step is 20, so advancing a cursor with `v += step` never
  moves — the source looped forever). A dedicated test runs that call in a worker with a deadline,
  because a non-terminating loop would hang the suite rather than fail it.
- Non-positive, non-finite and subnormal spans never produce a `0`, `NaN` or infinite step.

`niceScale` has no tick loop of its own: it pads the domain (never across zero, so data starting
at `0` gets no negative tick), picks the step with `niceStep`, and takes the rounded bounds and
ticks from `@spy4x/platform/universal/axis`'s `stepAxis` (spy4x/preact-components#306), which
carries the same iteration cap as `ticks`. Moving onto it changed five things. Every tick of a step with more than one significant digit now lands on the
step (`niceScale(-1, 10, { target: 4 })` starts at `-2.5`, not `-2`). A padded domain that
overflows to `±Infinity` has no ticks instead of `[a, Infinity]`. `Infinity` is never a tick, and a
finite domain near the largest double no longer rounds its `max` up to `Infinity`. An absurd target
on a huge value (`niceScale(1e18, 1e18 + 100, { target: 1e300 })`) keeps finite bounds.

The re-exported `ticks` changed with ts-libs 1.4.0 too: every tick now lands on the step
(`ticks(0, 10, 4)` was `[0, 3, 5, 8, 10]` and is `[0, 2.5, 5, 7.5, 10]`), and `Infinity` is never a
tick. `LineChart` calls `ticks` when a caller passes an explicit `yDomain`, so such a chart with a
`yTicks` other than 1, 5 or 10 draws its gridlines in new places. An explicit `yDomain` that does
not hold every value and the `referenceValue` grows to hold them, rounded outward to whole ticks,
so no line or marker is drawn outside the plot; one that holds them is kept exactly and draws only
the ticks inside it (`[0, 72]` labels 0 to 60, not 80), or its two ends when fewer than two fit.

## Helpers

The colour defaults and the maths behind the components. Each is importable from the package root
and from its own subpath, except `CHART_PALETTE_CLASS`, which only `./colors` exports.

### Colours (`./colors`)

- `seriesColor(index, palette)` picks the colour for series `index` from `palette` (by default
  `DEFAULT_CHART_PALETTE`), wrapping past the end and tolerating a negative index; an empty palette
  falls back to the default one. Use it to colour a legend or a table row to match its series. For
  a donut, read the colours from `donutGeometry(data).segments[].color` instead: its last slice can
  skip a step.
- `CHART_PALETTE_CLASS`, from `./colors` only, is the class list a chart puts on its root so
  `DEFAULT_CHART_PALETTE` resolves to its light steps, or its dark steps under a `.dark` ancestor.
  Put it on the root of chart markup of your own that uses the default palette.
- `DEFAULT_AXIS_COLOR`, `DEFAULT_GRID_COLOR`, `DEFAULT_TEXT_COLOR`, `DEFAULT_SURFACE_COLOR` and
  `DEFAULT_TRACK_COLOR` are the defaults of the charts' colour props: the axis and frame lines, the
  dashed grid lines, the axis and legend text, the panel and tooltip background, and the track
  behind a bar or an empty donut. Each is a theme variable with an inline fallback, so it works with
  or without `theme/`'s stylesheet.

### Bars, RankedBars, DotPlot and DonutChart (`./bars`, `./ranked-bars`, `./dot-plot`, `./donut-chart`)

`RankedBars` is a ranked list with several numbers per row, such as visits per source, built on
`Bars`' scale and bars: a header row, then per row an optional 40 px `image` (`{ src, alt }`,
lazy-loaded), the label (a link with `href`, a button with `onSelect`, either covering the row), an
optional muted `note` under it and the bar, then the bar's number and one to three more from the
row's `values`, right-aligned in tabular figures. A missing or non-finite number prints "–". On a
phone the extra numbers join the note's muted line under the label, each after its header, so the
table keeps two columns. `lowSample` mutes a row. It shares `Bars`' empty label. A page that renders
only `Bars` carries none of its markup.

A row with `href` is a real link and works without JavaScript. Pass the app's router as
`navigate` and a plain click on it routes in place, as `Link` does. A row with `onSelect` is a button
whose handler runs only once the page is hydrated, so it needs JavaScript: on a server-rendered page
that must work without it, give the row an `href` instead.

- `barPercent(value, top)` is a bar's width as a percentage of the longest bar, clamped to
  `0…100`; a non-finite or negative value, or a `top` of `0` or less, gives `0`.
- `barTotal(datum)` is a row's total: its `value`, or the sum of a stacked row's finite, positive
  segments.
- `dotPercent(value, domain)` is a `DotPlot` position as a percentage of `[low, high]`, clamped to
  `0…100`; an empty, reversed or non-finite domain gives `0`.
- `donutGeometry(data, { colors, emptyColor })` is `DonutChart`'s slice maths: each slice's share,
  printed percent, colour and start and end, the total, and a ready `conic-gradient(…)` value.
  Negative and non-finite values count as `0`, and data with nothing positive gives one empty ring.
  Use it to draw a donut or a share legend of your own.

### Dependency graph (`./dependency-graph`)

`DependencyGraph` draws boxes joined by curved arrows as one SVG, finished on the server: `from`
is the node that comes first, on the left, and `to` the one that waits on it. Hovering a node, or
focusing one that has `href`, keeps the nodes and edges before and after it and dims the rest to
half opacity, where a label still reads 3:1, with a scoped stylesheet (`:has()`), so the highlight
needs no script; past 50,000 chain memberships it is left out instead of bloating the markup. A
label takes up to two lines and is cut with an ellipsis after them; the box's `title` and the
hidden list give it whole. A focused box's ring stands 4 px off its outline, so it never reads as
an `accent` outline. Nodes with `href` are links, in Tab order column by
column; a visually hidden list after the graph says what each node depends on and what needs it.
The frame scrolls sideways inside its parent and is a Tab stop. An empty `nodes` prints
`emptyLabel`.

- `layoutGraph(nodes, edges)` is its layout, pure and exported: each node's column is the longest
  chain of edges before it, and barycentre passes order each column to cut crossings, ties kept in
  input order. It returns `{ nodes, edges, columns, rows, cycles, unknown }`: an edge that closes a
  cycle is drawn but left out of the columns and listed in `cycles` (a self-loop is listed and not
  drawn), an edge naming an unknown node is dropped and listed in `unknown`, and a repeated edge
  counts once. Linear in nodes and edges apart from a sort per column; 2,000 nodes and 10,000
  edges lay out in tens of milliseconds.

### Data and loading (`./payload`, `./use-in-view`)

- `timeSeriesPointSchema` is the arktype schema of one `TimeSeriesPoint`, `{ timeGroup, value }`,
  as it arrives from an API; `ChartPayload` is the type of a whole response, `{ data, timeFrame }`.
- `createInViewObserver(element, onChange, { rootMargin, threshold })` observes one element and
  calls `onChange(isIntersecting)` on every change, preloading `200px` early by default. It
  returns a handle with `disconnect()`, or `null` where `IntersectionObserver` does not exist, such
  as on the server. Call it in an effect and disconnect the handle in that effect's cleanup.

## Tests

`deno task test` from the repo root. `scales.test.ts` covers `extent`, `paddedDomain` and
`niceScale` — the axis helpers this package still owns — including degenerate,
negative, tiny, huge and boundary-tick cases, and runs `niceScale`'s own non-termination case
(`niceScale(1e6, 2e6, { target: 1e25 })`) and a termination check on the re-exported `ticks`
(`ticks(1e18, 1e18 + 100)`) each in a worker with a deadline — `deno test` has no per-test timeout, so
an in-process call would hang the suite instead of failing it. `ticks`/`niceStep` themselves are
tested once, in `@spy4x/platform`'s own `axis.test.ts`. `time-ticks.test.ts` covers the time-axis
steps and labels, `tooltip.test.ts` the tooltip's placement rules. The chart suites render each
component with `preact-render-to-string` and assert on real markup — path geometry for a known
dataset, gaps and bridges, time positions, tick labels, legend rows, percent widths, gradient stops
and empty states.

The tooltips live in effects and event handlers, which a server render never runs, so they are
proven in a real browser: `pages/checks/charts.ts` hovers the line chart's first and last point and
every donut slice, steps through both with the keyboard, and checks that each tooltip lies inside
its chart and the viewport at 375 and 1440 pixels wide.

## Not in this package

`MetricsList` (domain-coupled to metric catalogs and device ids — the layout idea lives on in
`Bars`), `DateTimeFilter` (a range picker belongs with the app or `ui/`), `Export` (drags in
`xlsx`), and `chooseChartRoute`, which is a proposal rather than implemented code.

## Translations

Every word the charts components show by default comes from this package's catalog,
`@spy4x/preact-charts/i18n/<language>`, in `ar`, `de`, `en`, `es`, `pt-BR` and `ru`. It is read from
the same `I18nContext` as the `ui` components (see "Translations" in `@spy4x/preact-ui`), so an app
adds it beside the `ui` catalog in one `createTranslator`. Each language subpath, `./i18n/de` and
the rest, has one `default` export: that language's catalog. Each key is `<Component>.<field>`, the
prop it fills (`LineChart.emptyLabel`). A word passed as a prop still wins, and without a provider
every component renders the English it always has.

A chart's default name counts its slices or series, so `DonutChart.chartLabel` and
`LineChart.chartLabel` are plural messages. `changeText` is a plain function, not a component: pass
the app's translator as its fourth argument (`changeText(change, period, locale, useT())`) to word it
from `changeText.none` and `changeText.delta`. Numbers and dates on the axes follow `locale`, not the
translator.
