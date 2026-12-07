/**
 * The `FilterBar` card: a list of notes searched, filtered and sorted live by one bar. Spread into
 * the page-header demos, right after `PageHeader`, because the bar sits under a list page's header.
 *
 * What only a browser shows — the menus' keys and focus, the sheet on a phone, the rows that scroll
 * sideways at 390 px, the trigger row at 1440 px — is driven by `pages/e2e/ui.spec.ts`.
 */

import { DropdownItem, FilterBar, type SortDirection } from "@spy4x/preact-ui"
import type { DateRange } from "@spy4x/time/date"
import { useSignal } from "@preact/signals"
import { DemoNote } from "./demo-note.tsx"
import type { DemoFragment } from "../registry.ts"

/** One row of the demo's list. */
interface DemoNoteRow {
  title: string
  author: string
  tags: string[]
  updated: number
  created: number
  project: string
  /** The calendar day it was written, as `YYYY-MM-DD`. */
  day: string
}

const NOTES: DemoNoteRow[] = [
  {
    title: "Q4 planning: hiring and budget",
    author: "maya",
    tags: ["design", "plans"],
    updated: 9,
    created: 2,
    project: "atlas",
    day: "2026-03-02",
  },
  {
    title: "Welcome",
    author: "you",
    tags: [],
    updated: 1,
    created: 1,
    project: "harbor",
    day: "2026-03-01",
  },
  {
    title: "Design review notes",
    author: "you",
    tags: ["design"],
    updated: 8,
    created: 6,
    project: "beacon",
    day: "2026-03-06",
  },
  {
    title: "Launch checklist",
    author: "leo",
    tags: ["plans", "launch"],
    updated: 7,
    created: 5,
    project: "beacon",
    day: "2026-03-05",
  },
  {
    title: "Interview questions",
    author: "jose",
    tags: ["hiring"],
    updated: 4,
    created: 3,
    project: "atlas",
    day: "2026-03-03",
  },
]

/** Enough projects that a multiple menu is worth searching. */
const PROJECTS = [
  { value: "atlas", label: "Atlas" },
  { value: "beacon", label: "Beacon" },
  { value: "cafe", label: "Café relaunch" },
  { value: "harbor", label: "Harbor" },
  { value: "orbit", label: "Orbit" },
  { value: "summit", label: "Summit" },
]

const TAGS = [
  { value: "design", label: "Design" },
  { value: "plans", label: "Plans" },
  { value: "launch", label: "Launch" },
  { value: "hiring", label: "Hiring" },
]

/** Enough people that the author menu is worth searching, one name with accents. */
const AUTHORS = [
  { value: "you", label: "You" },
  { value: "amara", label: "Amara Okafor" },
  { value: "jose", label: "José Núñez" },
  { value: "leo", label: "Leo Park" },
  { value: "maya", label: "Maya Chen" },
  { value: "noor", label: "Noor Haddad" },
  { value: "sofia", label: "Sofia Rossi" },
]

/** A notes list filtered by day: the custom fields and two presets. */
const DATE_PRESETS = [
  { preset: "last-7-days", label: "Last 7 days" },
  { preset: "last-30-days", label: "Last 30 days" },
  { preset: "custom", label: "Custom" },
] as const

const DATES = { asc: "Oldest first", desc: "Newest first" }
const SORTS = [
  { value: "updated", label: "Last updated", directions: DATES },
  { value: "created", label: "Date created", directions: DATES },
  { value: "title", label: "Title", directions: { asc: "A–Z", desc: "Z–A" } },
]

/** The direction each order starts in: dates newest first, titles A to Z. */
const defaultDirection = (sort: string): SortDirection => sort === "title" ? "asc" : "desc"

/** Every value of the demo's bar. */
interface DemoFilters {
  query: string
  tags: string[]
  match: string
  author: string | null
  projects: string[]
  range: DateRange | null
  mine: boolean
  sort: string
  direction: SortDirection
}

/** The notes the bar's values let through, in the chosen order. */
function visibleNotes(f: DemoFilters): DemoNoteRow[] {
  const needle = f.query.trim().toLowerCase()
  const shown = NOTES.filter((note) =>
    note.title.toLowerCase().includes(needle) &&
    (f.tags.length === 0 ||
      (f.match === "all"
        ? f.tags.every((tag) => note.tags.includes(tag))
        : f.tags.some((tag) => note.tags.includes(tag)))) &&
    (f.author === null || note.author === f.author) &&
    (f.projects.length === 0 || f.projects.includes(note.project)) &&
    (f.range === null || (f.range.from <= note.day && note.day <= f.range.to)) &&
    (!f.mine || note.author === "you")
  )
  const sign = f.direction === defaultDirection(f.sort) ? 1 : -1
  return shown.sort((a, b) =>
    sign *
    (f.sort === "title"
      ? a.title.localeCompare(b.title)
      : f.sort === "created"
      ? b.created - a.created
      : b.updated - a.updated)
  )
}

/**
 * A notes list under a bar with every part: search, three menus (Author and Project searchable), a
 * date range, a toggle, a sort and a count.
 */
function FilterBarDemo() {
  const query = useSignal("")
  const tags = useSignal<string[]>(["design"])
  const match = useSignal("any")
  const author = useSignal<string | null>(null)
  const projects = useSignal<string[]>([])
  const range = useSignal<DateRange | null>(null)
  const mine = useSignal(false)
  const sort = useSignal("updated")
  const direction = useSignal<SortDirection>("desc")
  const filters: DemoFilters = {
    query: query.value,
    tags: tags.value,
    match: match.value,
    author: author.value,
    projects: projects.value,
    range: range.value,
    mine: mine.value,
    sort: sort.value,
    direction: direction.value,
  }
  const notes = visibleNotes(filters)
  // Counts within the other filters, so a number says what choosing the tag would show.
  const tagCount = (tag: string) => visibleNotes({ ...filters, tags: [tag], match: "any" }).length

  return (
    <div class="flex flex-col gap-4">
      <FilterBar
        search={{
          value: query.value,
          // Trimmed, as an app that keeps the query in the address does.
          onChange: (next) => query.value = next.trim(),
          label: "Search notes",
          hotkeyHint: "/",
          // As a list the server searches would: the readout changes once the typing pauses.
          delay: 300,
        }}
        filters={[
          {
            id: "tags",
            label: "Tags",
            chipLabel: "Tag",
            multiple: true,
            options: TAGS.map((tag) => ({ ...tag, count: tagCount(tag.value) })),
            value: tags.value,
            onChange: (next) => tags.value = next,
            headerLabel: "Show notes with",
            header: (
              <>
                <DropdownItem
                  checked={match.value === "any"}
                  keepOpen
                  onClick={() => match.value = "any"}
                >
                  Any of these tags
                </DropdownItem>
                <DropdownItem
                  checked={match.value === "all"}
                  keepOpen
                  onClick={() => match.value = "all"}
                >
                  All of these tags
                </DropdownItem>
              </>
            ),
          },
          {
            id: "author",
            label: "Author",
            anyLabel: "Anyone",
            options: AUTHORS,
            value: author.value,
            onChange: (next) => author.value = next,
            searchable: true,
            searchLabel: "Search people",
          },
          {
            id: "project",
            label: "Project",
            multiple: true,
            options: PROJECTS,
            value: projects.value,
            onChange: (next) => projects.value = next,
            searchable: true,
          },
        ]}
        dateRange={{
          id: "written",
          label: "Written",
          range: range.value,
          onChange: (next) => range.value = next,
          onClear: () => range.value = null,
          timeZone: "UTC",
          presets: DATE_PRESETS,
        }}
        toggles={[
          {
            id: "mine",
            label: "Created by me",
            pressed: mine.value,
            onChange: (next) => mine.value = next,
          },
        ]}
        sort={{
          options: SORTS,
          value: sort.value,
          // A new order starts in its own direction, so Title after a date is not Z–A.
          onChange: (next) => {
            sort.value = next
            direction.value = defaultDirection(next)
          },
          direction: direction.value,
          onDirectionChange: (next) => direction.value = next,
        }}
        count={`${notes.length} ${notes.length === 1 ? "note" : "notes"}`}
      />
      {notes.length > 0
        ? (
          <ul class="divide-y divide-subtle rounded-md border border-subtle bg-surface">
            {notes.map((note) => (
              <li key={note.title} class="px-4 py-3 text-sm">
                <span class="font-medium text-foreground">{note.title}</span>
                <span class="block text-xs text-muted">
                  {AUTHORS.find((a) => a.value === note.author)?.label}
                  {note.tags.length > 0
                    ? ` · ${
                      note.tags.map((tag) => TAGS.find((t) => t.value === tag)?.label).join(", ")
                    }`
                    : ""}
                </span>
              </li>
            ))}
          </ul>
        )
        : <p class="text-sm text-muted">No notes match these filters.</p>}
      <DemoNote e2e="filter-bar-state">
        q: {query.value || "(empty)"} · tags: {tags.value.join(", ") || "(none)"}{" "}
        ({match.value}) · author: {author.value ?? "(anyone)"} · projects:{" "}
        {projects.value.join(", ") || "(all)"} · written:{" "}
        {range.value ? `${range.value.from}–${range.value.to}` : "(any day)"} · mine:{" "}
        {mine.value ? "on" : "off"} · sort: {sort.value} {direction.value}
      </DemoNote>
    </div>
  )
}

export const filterBarDemos = {
  FilterBar: {
    summary:
      "Search, filter menus, one-tap toggles and a sort over a list, with the active filters as removable chips and a result count.",
    wide: true,
    props: [
      {
        name: "search",
        type: "{ value, onChange, label?, placeholder?, hotkeyHint?, clearLabel?, delay? }",
        description:
          "A search field with a clear button; `hotkeyHint` shows a key the app already binds, such as `/`; `delay` (ms) calls `onChange` once the typing pauses, for a list the server searches, and at once on Enter.",
      },
      {
        name: "filters",
        type: "FilterBarMenu[]",
        description:
          "One menu each: `{ id, label, options, value, onChange }`, with `multiple: true` for boxes that keep the menu open (with a Done item on a phone), `chipLabel`, `anyLabel`, `activeLabel` (an active trigger's accessible name; on screen it shows `label` and a count), and a `header` slot with an optional `headerLabel`. `searchable: true` adds a field at the top that narrows the options by name, ignoring case and accents, with `searchLabel` and `noMatchesLabel` for its words.",
      },
      {
        name: "dateRange",
        type: "FilterBarDateRange",
        description:
          "A `DateRangePicker` after the menus: `{ id, range, onChange, onClear, timeZone, presets }`, with `label` (default Dates) and `chipLabel`. A set range tints its trigger and adds a chip whose remove calls `onClear`.",
      },
      {
        name: "toggles",
        type: "{ id, label, pressed, onChange }[]",
        description: "One-tap filters, drawn as `ToggleChips`.",
      },
      {
        name: "sort",
        type: "{ options, value, onChange, label? }",
        description: "A menu at the end of the row; its label shows from `sm` up.",
      },
      {
        name: "count",
        type: "ComponentChildren",
        description: "The muted result count, announced politely when it changes.",
      },
      {
        name: "onClear",
        type: "() => void",
        description:
          "Clears every filter in one go, such as `clearFilters` of a `useUrlFilters` that holds only the filters; left out, each filter gets its own `onChange`.",
      },
    ],
    snippet: `// Every value lives in the URL; \`useUrlFilters\` is in @spy4x/preact-signals.
const { filters: f } = useUrlFilters({
  q: { signal: useSignal(""), urlParam: "q", initialValue: "" },
  tags: { signal: useSignal(""), urlParam: "tags", initialValue: "" },
  mine: { signal: useSignal(""), urlParam: "mine", initialValue: "" },
  sort: { signal: useSignal("updated"), urlParam: "sort", initialValue: "updated" },
})
const written = useSignal<DateRange | null>(null)

<FilterBar
  search={{ value: f.q.value, onChange: (q) => f.q.value = q, label: "Search notes", hotkeyHint: "/" }}
  filters={[{
    id: "tags",
    label: "Tags",
    chipLabel: "Tag",
    multiple: true,
    options: [{ value: "design", label: "Design", count: 12 }, { value: "plans", label: "Plans", count: 5 }],
    value: f.tags.value === "" ? [] : f.tags.value.split(","),
    onChange: (next) => f.tags.value = next.join(","),
    // A field at the top of the menu narrows a long list by name.
    searchable: true,
  }]}
  dateRange={{
    id: "written",
    label: "Written",
    range: written.value,
    onChange: (range) => written.value = range,
    onClear: () => written.value = null,
    timeZone: "Europe/Paris",
    presets: [{ preset: "last-7-days", label: "Last 7 days" }, { preset: "custom", label: "Custom" }],
  }}
  toggles={[{
    id: "mine",
    label: "Created by me",
    pressed: f.mine.value === "1",
    onChange: (on) => f.mine.value = on ? "1" : "",
  }]}
  sort={{
    options: [{ value: "updated", label: "Last updated" }, { value: "title", label: "Title (A–Z)" }],
    value: f.sort.value,
    onChange: (sort) => f.sort.value = sort,
  }}
  count={\`\${shown.length} notes\`}
/>`,
    render: () => <FilterBarDemo />,
  },
} satisfies DemoFragment
