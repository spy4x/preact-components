import { IconArrowDown, IconArrowUp } from "@spy4x/preact-icons"
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { DateRange } from "@spy4x/time/date"
import { options, type VNode } from "preact"
import { render } from "preact-render-to-string"
import {
  activeFilterChips,
  FilterBar,
  type FilterBarDateRange,
  type FilterBarMultipleMenu,
  type FilterBarSingleMenu,
  type FilterBarToggle,
  filterTriggerLabel,
  nextToClear,
} from "./filter-bar.tsx"

/** The value of `name` on the first tag in `html` that matches `tag`, unescaped, or `undefined`. */
function attrOf(html: string, tag: RegExp, name: string): string | undefined {
  const opening = html.match(tag)?.[0] ?? ""
  return opening.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]?.replaceAll("&amp;", "&")
}

const OPTIONS = [
  { value: "design", label: "Design", count: 12 },
  { value: "plans", label: "Plans", count: 5 },
  { value: "launch", label: "Launch" },
]

/** A tags menu holding `value`, reporting every change into `calls`. */
function tags(value: string[], calls: string[][] = []): FilterBarMultipleMenu {
  return {
    id: "tags",
    label: "Tags",
    chipLabel: "Tag",
    multiple: true,
    options: OPTIONS,
    value,
    onChange: (next) => calls.push(next),
  }
}

/** An author menu holding `value`, reporting every change into `calls`. */
function author(value: string | null, calls: (string | null)[] = []): FilterBarSingleMenu {
  return {
    id: "author",
    label: "Author",
    anyLabel: "Anyone",
    options: [{ value: "you", label: "You" }, { value: "maya", label: "Maya Chen" }],
    value,
    onChange: (next) => calls.push(next),
  }
}

/** A "Created by me" toggle, reporting every change into `calls`. */
function mine(pressed: boolean, calls: boolean[] = []): FilterBarToggle {
  return { id: "mine", label: "Created by me", pressed, onChange: (next) => calls.push(next) }
}

describe("filterTriggerLabel", () => {
  it("names the menu alone with nothing chosen, the choice with one, and the number with several", () => {
    expect(filterTriggerLabel(tags([]))).toBe("Tags")
    expect(filterTriggerLabel(tags(["plans"]))).toBe("Tags: Plans")
    expect(filterTriggerLabel(tags(["design", "plans", "launch"]))).toBe("Tags: 3")
    expect(filterTriggerLabel(author("maya"))).toBe("Author: Maya Chen")
    expect(filterTriggerLabel(author(null))).toBe("Author")
  })

  it("lets activeLabel name a menu with a choice, and ignores a value no option carries", () => {
    const menu = {
      ...tags(["design", "gone"]),
      activeLabel: (chosen: unknown[]) => `${chosen.length} tag`,
    }

    expect(filterTriggerLabel(menu)).toBe("1 tag")
    expect(filterTriggerLabel(tags(["gone"]))).toBe("Tags")
  })
})

describe("activeFilterChips", () => {
  it("draws one chip per chosen option in option order, then one per pressed toggle", () => {
    const chips = activeFilterChips(
      [tags(["plans", "design"]), author("you")],
      [mine(true), { ...mine(false), id: "starred", label: "Starred" }],
    )

    expect(chips.map((chip) => chip.label)).toEqual([
      "Tag: Design",
      "Tag: Plans",
      "Author: You",
      "Created by me",
    ])
    expect(chips.map((chip) => chip.valueLabel)).toEqual([
      "Design",
      "Plans",
      "You",
      "Created by me",
    ])
  })

  it("removes one value of a multiple menu, clears a single menu and unpresses a toggle", () => {
    const tagCalls: string[][] = []
    const authorCalls: (string | null)[] = []
    const toggleCalls: boolean[] = []
    const chips = activeFilterChips(
      [tags(["design", "plans"], tagCalls), author("maya", authorCalls)],
      [mine(true, toggleCalls)],
    )

    chips[0].remove()
    chips[2].remove()
    chips[3].remove()

    expect(tagCalls).toEqual([["plans"]])
    expect(authorCalls).toEqual([null])
    expect(toggleCalls).toEqual([false])
  })
})

describe("nextToClear", () => {
  it("is done when no filter is on", () => {
    expect(nextToClear([tags([]), author(null)], [mine(false)])).toBeNull()
  })

  it("clears the first active menu before a pressed toggle, emptying a multiple menu", () => {
    const tagCalls: string[][] = []
    const toggleCalls: boolean[] = []
    const next = nextToClear([tags(["design"], tagCalls)], [mine(true, toggleCalls)])

    next?.clear()

    expect(next?.key).toBe("menu:tags")
    expect(tagCalls).toEqual([[]])
    expect(toggleCalls).toEqual([])
  })

  it("clears a single menu with a choice to null", () => {
    const authorCalls: (string | null)[] = []
    const next = nextToClear([tags([]), author("maya", authorCalls)], [mine(false)])

    next?.clear()

    expect(next?.key).toBe("menu:author")
    expect(authorCalls).toEqual([null])
  })

  it("unpresses a pressed toggle when no menu is on", () => {
    const toggleCalls: boolean[] = []
    const next = nextToClear([tags([]), author(null)], [mine(true, toggleCalls)])

    next?.clear()

    expect(next?.key).toBe("toggle:mine")
    expect(toggleCalls).toEqual([false])
  })

  it("stops when the control it cleared last is still on, because the caller refused", () => {
    expect(nextToClear([tags(["design"])], [mine(true)], "menu:tags")).toBeNull()
  })

  it("moves on to the next active control once the last one is cleared", () => {
    expect(nextToClear([tags([])], [mine(true)], "menu:tags")?.key).toBe("toggle:mine")
  })

  it("clears a set date range after the menus and before a pressed toggle", () => {
    const clears: string[] = []
    const range = dates(MAY, clears)

    expect(nextToClear([tags(["design"])], [mine(true)], undefined, range)?.key).toBe("menu:tags")
    const next = nextToClear([tags([])], [mine(true)], "menu:tags", range)
    next?.clear()
    expect(next?.key).toBe("date:dates")
    expect(clears).toEqual(["dates"])
    expect(nextToClear([tags([])], [mine(true)], "date:dates", dates(null))?.key).toBe(
      "toggle:mine",
    )
  })

  it("stops when the caller refused to clear the date range", () => {
    expect(nextToClear([], [mine(true)], "date:dates", dates(MAY))).toBeNull()
  })

  it("counts an empty multiple menu, a null single menu, an unpressed toggle and an unset date range as off", () => {
    const off = [tags([]), author(null)]

    expect(nextToClear(off, [mine(false)])).toBeNull()
    expect(nextToClear(off, [mine(false)], "menu:tags")).toBeNull()
    expect(nextToClear(off, [mine(false)], "toggle:mine")).toBeNull()
    expect(nextToClear(off, [mine(false)], undefined, dates(null))).toBeNull()
  })
})

describe("FilterBar", () => {
  it("is a search landmark named by its label", () => {
    const html = render(<FilterBar filters={[tags([])]} />)

    expect(attrOf(html, /<div[^>]*role="search"[^>]*>/, "aria-label")).toBe("Search and filters")
    expect(render(<FilterBar label="Find notes" />)).toContain(`aria-label="Find notes"`)
  })

  it("labels the search field and shows the hotkey hint only while it is empty", () => {
    const search = { value: "", onChange: () => {}, label: "Search notes", hotkeyHint: "/" }
    const empty = render(<FilterBar search={search} />)
    const typed = render(<FilterBar search={{ ...search, value: "plan" }} />)

    const id = attrOf(empty, /<input[^>]*>/, "id")
    expect(id).toBeTruthy()
    expect(empty).toContain(`<label for="${id}" class="sr-only">Search notes</label>`)
    expect(attrOf(empty, /<input[^>]*>/, "type")).toBe("search")
    expect(attrOf(empty, /<input[^>]*>/, "placeholder")).toBe("Search notes")
    expect(attrOf(empty, /<input[^>]*>/, "aria-keyshortcuts")).toBe("/")
    expect(empty).toContain("data-hotkey-hint")
    expect(empty).not.toContain("Clear search")

    expect(attrOf(typed, /<input[^>]*>/, "value")).toBe("plan")
    expect(typed).not.toContain("data-hotkey-hint")
    expect(attrOf(typed, /<button[^>]*aria-label="Clear search"[^>]*>/, "type")).toBe("button")
  })

  it("caps the search field at maxLength when one is set, and leaves it uncapped otherwise", () => {
    const search = { value: "", onChange: () => {} }
    const capped = render(<FilterBar search={{ ...search, maxLength: 5 }} />)
    const open = render(<FilterBar search={search} />)

    expect(attrOf(capped, /<input[^>]*>/, "maxlength")).toBe("5")
    expect(open).not.toMatch(/<input[^>]*maxlength/i)
  })

  it("keeps an active trigger's label with a count badge, names the choice for a screen reader, and tints it instead of filling it with the accent", () => {
    const html = render(<FilterBar filters={[tags(["design", "plans"]), author(null)]} />)
    const active = attrOf(html, /<summary[^>]*data-e2e="filter-tags"[^>]*>/, "class") ?? ""
    const idle = attrOf(html, /<summary[^>]*data-e2e="filter-author"[^>]*>/, "class") ?? ""

    expect(html).toMatch(
      /<summary[^>]*aria-label="Tags: 2"[^>]*>Tags<span class="[^"]*after:content-\[attr\(data-count\)\][^"]*" data-count="2"><\/span><svg/,
    )
    expect(html).toMatch(/<summary[^>]*aria-label="Author"[^>]*>Author<svg/)
    const classes = active.split(" ")
    expect(classes).toContain("bg-selected-soft")
    expect(classes).toContain("border-selected")
    expect(classes).not.toContain("bg-selected")
    expect(idle).toContain("bg-surface")
    expect(idle).not.toContain("selected")
  })

  it("draws a multiple menu's options as boxes with their counts, and a single menu's as choices with an Anyone item", () => {
    const html = render(<FilterBar filters={[tags(["design"]), author("you")]} />)

    expect(html).toMatch(
      /aria-pressed="true"[^>]*>(<span[^>]*>.*?<\/span>)<span[^>]*>Design<\/span><span[^>]*>12</,
    )
    expect(html).toMatch(
      /aria-pressed="false"[^>]*>(<span[^>]*><\/span>)<span[^>]*>Launch<\/span><\/button>/,
    )
    expect(html).toMatch(/>Anyone<\/button>/)
    expect(html).toMatch(/aria-current="true"[^>]*><svg[^>]*>.*?<\/svg><span[^>]*>You</)
  })

  it("draws a pressed toggle in a named group, and the sort with its label hidden only on a phone", () => {
    const html = render(
      <FilterBar
        toggles={[mine(true)]}
        sort={{
          options: [{ value: "updated", label: "Last updated" }, {
            value: "title",
            label: "Title",
          }],
          value: "updated",
          onChange: () => {},
        }}
      />,
    )

    expect(html).toContain(`role="group" aria-label="Quick filters"`)
    expect(html).toMatch(/aria-pressed="true"[^>]*>(<svg.*?<\/svg>)?Created by me</)
    expect(html).toMatch(
      /data-e2e="filter-sort"[^>]*><span class="text-muted max-sm:sr-only">Sort by<\/span>Last updated<svg/,
    )
  })

  it("uses the custom sort label for the trigger, menu name and phone sheet title", () => {
    // The menu gets its accessible name only after enhancement, so capture it at render time.
    let menuLabel: string | undefined
    const previous = options.vnode
    options.vnode = (vnode) => {
      const props = vnode.props as { triggerDataE2E?: string; menuLabel?: string }
      if (props.triggerDataE2E === "filter-sort") menuLabel = props.menuLabel
      previous?.(vnode)
    }
    let html: string
    try {
      html = render(
        <FilterBar
          sort={{
            label: "Order by",
            options: [{ value: "title", label: "Title" }],
            value: "title",
            onChange: () => {},
          }}
        />,
      )
    } finally {
      options.vnode = previous
    }

    expect(html).toMatch(/data-e2e="filter-sort"[^>]*><span[^>]*>Order by<\/span>/)
    expect(menuLabel).toBe("Order by")
    expect(html).toMatch(/<div[^>]*aria-hidden="true"[^>]*>Order by<\/div>/)
  })

  it("adds an Order group and the direction to the trigger when the order names its directions", () => {
    const html = render(
      <FilterBar
        sort={{
          options: [{
            value: "title",
            label: "Title",
            directions: { asc: "A–Z", desc: "Z–A" },
          }],
          value: "title",
          onChange: () => {},
          direction: "desc",
          onDirectionChange: () => {},
        }}
      />,
    )

    // From `sm` up the words follow the order after a comma; on a phone they stay in the name only.
    // The "Sort by" label stays in the name only, so the trigger keeps to the controls' row.
    expect(html).toMatch(
      new RegExp(
        `<span class="sr-only">Sort by</span><span>Title<span class="max-sm:sr-only">, Z–A</span>` +
          `</span><svg[^>]*sm:hidden`,
      ),
    )
    expect(html).toMatch(/role="group" aria-labelledby="([^"]+)"><div id="\1"[^>]*>Order<\/div>/)
    expect(html).toMatch(/data-keep-open><span[^>]*><\/span>A–Z</)
    expect(html).toMatch(/aria-current="true" data-keep-open><svg.*?<\/svg>Z–A</)
  })

  it("points the trigger's arrow up for asc and down for desc", () => {
    const trigger = (direction: "asc" | "desc") =>
      render(
        <FilterBar
          sort={{
            options: [{ value: "title", label: "Title", directions: { asc: "A–Z", desc: "Z–A" } }],
            value: "title",
            onChange: () => {},
            direction,
            onDirectionChange: () => {},
          }}
        />,
      ).match(/data-e2e="filter-sort".*?<\/button>/)?.[0] ?? ""
    const up = render(<IconArrowUp />).match(/<path[^>]*>/)?.[0] ?? ""
    const down = render(<IconArrowDown />).match(/<path[^>]*>/)?.[0] ?? ""
    expect(up).toContain(" d=")
    expect(down).toContain(" d=")

    expect(trigger("asc")).toContain(up)
    expect(trigger("asc")).not.toContain(down)
    expect(trigger("desc")).toContain(down)
    expect(trigger("desc")).not.toContain(up)
  })

  it("draws no Order group for an order without directions or a caller that does not listen", () => {
    const options = [{ value: "title", label: "Title", directions: { asc: "A–Z", desc: "Z–A" } }]
    const unheard = render(
      <FilterBar sort={{ options, value: "title", onChange: () => {}, direction: "asc" }} />,
    )
    const plain = render(
      <FilterBar
        sort={{
          options: [{ value: "title", label: "Title" }],
          value: "title",
          onChange: () => {},
          direction: "asc",
          onDirectionChange: () => {},
        }}
      />,
    )

    for (const html of [unheard, plain]) {
      expect(html).not.toContain(">Order<")
      expect(html).not.toContain('sr-only">, ')
      expect(html).toContain(`<span class="text-muted max-sm:sr-only">Sort by</span>`)
    }
  })

  it("lists every active filter as a chip with a named remove button, then Clear filters", () => {
    const html = render(
      <FilterBar filters={[tags(["design"]), author("maya")]} toggles={[mine(true)]} />,
    )

    expect(html).toContain(`<ul aria-label="Active filters"`)
    expect(html.match(/data-filter-chip-remove/g)?.length).toBe(3)
    expect(html).toMatch(/Tag: Design<\/span><button[^>]*aria-label="Remove the Design filter"/)
    expect(html).toMatch(
      /Author: Maya Chen<\/span><button[^>]*aria-label="Remove the Maya Chen filter"/,
    )
    expect(html).toContain(`aria-label="Remove the Created by me filter"`)
    expect(html).toMatch(/data-e2e="filter-clear"[^>]*>Clear filters</)
  })

  it("draws no chips row and no Clear filters while no filter is on", () => {
    const html = render(<FilterBar filters={[tags([])]} toggles={[mine(false)]} />)

    expect(html).not.toContain("Active filters")
    expect(html).not.toContain("Clear filters")
  })

  it("shows the count in a polite live region, with or without chips", () => {
    const html = render(<FilterBar filters={[tags([])]} count="42 notes" />)

    expect(html).toMatch(/<p aria-live="polite"[^>]*>42 notes<\/p>/)
  })

  it("takes its words from props", () => {
    const html = render(
      <FilterBar
        filters={[tags(["design"])]}
        toggles={[mine(false)]}
        togglesLabel="Shortcuts"
        chipsLabel="On now"
        clearLabel="Reset"
        removeLabel={(chip) => `Drop ${chip.label}`}
      />,
    )

    expect(html).toContain(`aria-label="Shortcuts"`)
    expect(html).toContain(`aria-label="On now"`)
    expect(html).toContain(`aria-label="Drop Tag: Design"`)
    expect(html).toMatch(/>Reset<\/button>/)
  })

  it("scrolls the controls sideways on a phone with an edge fade, and opens each menu there as a sheet at the bottom", () => {
    const html = render(<FilterBar filters={[tags([])]} />)
    const row = html.match(/<div data-filter-controls[^>]*>/)?.[0] ?? ""
    const panel = html.match(/<div class="[^"]*\babsolute\b[^"]*"/)?.[0] ?? ""

    expect(row).toContain("pc-scrollbar")
    expect(row).toContain("data-[fade=right]:[mask-image:")
    for (const name of ["max-sm:fixed", "max-sm:inset-x-0", "max-sm:bottom-0", "max-sm:top-auto"]) {
      expect(panel).toContain(name)
    }
    expect(panel).not.toContain("100vmax")
    expect(html).toMatch(/<div aria-hidden="true" class="[^"]*sm:hidden[^"]*">Tags<\/div>/)
  })

  it("lays the chips on one line that scrolls and fades on a phone, and wraps them from sm up", () => {
    const html = render(<FilterBar filters={[tags(["design", "plans"])]} />)
    const list = attrOf(html, /<ul[^>]*data-filter-chips[^>]*>/, "class") ?? ""
    const chip = attrOf(html, /<li[^>]*>/, "class") ?? ""

    expect(list.split(" ")).not.toContain("flex-wrap")
    for (const name of ["max-sm:pc-scrollbar", "max-sm:w-full", "sm:flex-wrap"]) {
      expect(list.split(" ")).toContain(name)
    }
    expect(list).toContain("data-[fade=both]:[mask-image:")
    expect(chip.split(" ")).toContain("shrink-0")
  })

  it("puts search and every control in one wrapping row from sm up, search first", () => {
    const html = render(
      <FilterBar search={{ value: "", onChange: () => {} }} filters={[tags([])]} />,
    )
    const row = html.match(/<div data-filter-controls[^>]*>/)?.[0] ?? ""

    // The controls' own box drops out from sm up, so they wrap on the search field's row.
    expect(row).toContain("sm:contents")
    expect(html).toMatch(/<div class="[^"]*sm:flex-wrap[^"]*"><div class="relative[^"]*"><label/)
  })

  it("makes every item of a phone sheet 44 px tall, the header's included", () => {
    const panel = render(<FilterBar filters={[tags([])]} />)
      .match(/<div class="[^"]*\babsolute\b[^"]*"/)?.[0] ?? ""

    expect(panel).toContain("max-sm:[&amp;_button]:min-h-11")
    expect(panel).toContain("max-sm:[&amp;_a]:min-h-11")
  })

  it("names the header with a visible heading when headerLabel is given", () => {
    const menu = { ...tags([]), headerLabel: "Show notes with", header: <i>switch</i> }
    const html = render(<FilterBar filters={[menu]} />)
    const id = html.match(/<div role="group" aria-labelledby="([^"]+)"/)?.[1]

    expect(id).toBeTruthy()
    expect(html).toContain(
      `<div id="${id}" class="px-4 pt-2 pb-1 text-xs font-medium text-muted">Show notes with</div><i>switch</i>`,
    )
  })

  it("ends a multiple menu with a Done item shown only on a phone, and a single menu without one", () => {
    const html = render(<FilterBar filters={[tags([]), author(null)]} />)

    expect(html.match(/>Done<\/button>/g)?.length).toBe(1)
    expect(html).toMatch(/<button[^>]*class="[^"]*\bsm:hidden\b[^"]*"[^>]*>Done<\/button>/)
    expect(render(<FilterBar filters={[tags([])]} doneLabel="Close" />)).toMatch(/>Close<\/button>/)
  })
})

/** A date range filter holding `range`, counting each clear into `clears`. */
function dates(range: DateRange | null, clears: string[] = []): FilterBarDateRange {
  return {
    id: "dates",
    range,
    onChange: () => {},
    onClear: () => clears.push("dates"),
    timeZone: "UTC",
    presets: [{ preset: "today", label: "Today" }, { preset: "custom", label: "Custom" }],
  }
}

const MAY = { from: "2026-05-01", to: "2026-05-07" }

/** The `onClick` of the button whose `data-e2e` is `e2e` in `bar`, caught while it renders. */
function clickOf(bar: VNode, e2e: string): () => void {
  let click: (() => void) | undefined
  const previous = options.vnode
  options.vnode = (vnode) => {
    const props = vnode.props as { "data-e2e"?: string; onClick?: () => void }
    if (vnode.type === "button" && props["data-e2e"] === e2e) click = props.onClick
    previous?.(vnode)
  }
  try {
    render(bar)
  } finally {
    options.vnode = previous
  }
  if (!click) throw new Error(`No button with data-e2e="${e2e}" rendered`)
  return click
}

describe("FilterBar's date range", () => {
  it("draws no date trigger without dateRange", () => {
    expect(render(<FilterBar filters={[tags([])]} />)).not.toContain(`data-e2e="filter-dates"`)
  })

  it("draws an idle Dates trigger after the menus and before the toggles, with no chip, while no range is set", () => {
    const html = render(
      <FilterBar filters={[author(null)]} toggles={[mine(false)]} dateRange={dates(null)} />,
    )
    const trigger = html.match(/<button[^>]*data-e2e="filter-dates"[^>]*>/)?.[0] ?? ""

    expect(trigger).toContain("bg-surface")
    // The trigger's button variant carries an `aria-pressed:` tint, inert without
    // `aria-pressed`; only an unprefixed token tints the trigger.
    expect(trigger).not.toMatch(/(?<![:\w-])(bg|text|border)-selected/)
    expect(trigger).not.toMatch(/\saria-pressed=/)
    expect(html).toMatch(/data-e2e="filter-dates"[^>]*><span>Dates<\/span>/)
    expect(html.indexOf(`data-e2e="filter-author"`)).toBeLessThan(
      html.indexOf(`data-e2e="filter-dates"`),
    )
    expect(html.indexOf(`data-e2e="filter-dates"`)).toBeLessThan(html.indexOf("Created by me"))
    expect(html).not.toContain("Active filters")
    expect(html).not.toContain("Clear filters")
  })

  it("tints the trigger and adds a chip naming the range whose remove calls onClear once while a range is set", () => {
    const clears: string[] = []
    const range = { ...dates(MAY, clears), chipLabel: "Created", formatRange: () => "May 1 – 7" }
    const html = render(<FilterBar filters={[]} dateRange={range} />)
    const trigger = html.match(/<button[^>]*data-e2e="filter-dates"[^>]*>/)?.[0] ?? ""
    const chips = activeFilterChips([tags(["design"])], [mine(true)], range)

    expect(trigger).toContain("bg-selected-soft")
    expect(html).toMatch(
      /Created: ⁨May 1 – 7⁩<\/span><button[^>]*aria-label="Remove the Created: ⁨May 1 – 7⁩ filter"/,
    )
    expect(chips.map((chip) => chip.label)).toEqual([
      "Tag: Design",
      "Created: ⁨May 1 – 7⁩",
      "Created by me",
    ])
    chips[1].remove()
    expect(clears).toEqual(["dates"])
    expect(activeFilterChips([], [], { ...dates(MAY), label: "Period" })[0].label).toBe(
      "Period: ⁨2026-05-01 → 2026-05-07⁩",
    )
  })

  it("keeps the range whole and in its own direction, in an isolate, in the chip and its remove name", () => {
    const [chip] = activeFilterChips([], [], dates(MAY))
    const html = render(<FilterBar filters={[]} dateRange={dates(MAY)} />)

    // A first-strong isolate with no letters inside runs left to right, so in Arabic the range
    // stays "2026-05-01 → 2026-05-07" after the label instead of being reordered by the sentence.
    expect(chip.label).toBe("Dates: ⁨2026-05-01 → 2026-05-07⁩")
    expect(chip.valueLabel).toBe(chip.label)
    expect(attrOf(html, /<button[^>]*data-filter-chip-remove[^>]*>/, "aria-label")).toBe(
      "Remove the Dates: ⁨2026-05-01 → 2026-05-07⁩ filter",
    )
  })

  it("leaves an unset date range alone when Clear filters has no onClear of its own", () => {
    const clears: string[] = []
    const tagCalls: string[][] = []
    const clear = clickOf(
      <FilterBar filters={[tags(["design"], tagCalls)]} dateRange={dates(null, clears)} />,
      "filter-clear",
    )

    clear()

    expect(tagCalls).toEqual([[]])
    expect(clears).toEqual([])
  })

  it("ends the date trigger in the same chevron icon as a menu's trigger", () => {
    const html = render(<FilterBar filters={[author(null)]} dateRange={dates(null)} />)
    const chevron = html.match(/>Author(<svg.*?<\/svg>)<\/summary>/)?.[1]
    const dateTrigger = html.match(/<button[^>]*data-e2e="filter-dates"[^>]*>.*?<\/button>/)?.[0]

    expect(chevron).toBeTruthy()
    expect(dateTrigger).not.toContain("▾")
    expect(dateTrigger?.replace(/ class="[^"]*"/g, "")).toContain(
      chevron!.replace(/ class="[^"]*"/g, ""),
    )
  })

  it("clears a set date range when Clear filters has no onClear of its own", () => {
    const clears: string[] = []
    const clear = clickOf(<FilterBar filters={[]} dateRange={dates(MAY, clears)} />, "filter-clear")

    clear()

    expect(clears).toEqual(["dates"])
  })

  it("calls only the bar's onClear from Clear filters when it has one", () => {
    const clears: string[] = []
    const clear = clickOf(
      <FilterBar filters={[]} dateRange={dates(MAY, clears)} onClear={() => clears.push("bar")} />,
      "filter-clear",
    )

    clear()

    expect(clears).toEqual(["bar"])
  })

  it("opens the date panel as a sheet at the bottom on a phone", () => {
    const html = render(<FilterBar filters={[]} dateRange={dates(null)} />)
    const panel = attrOf(html, /<div id="[^"]*-panel"[^>]*>/, "class") ?? ""

    for (const name of ["max-sm:fixed", "max-sm:inset-x-0", "max-sm:bottom-0", "max-sm:top-auto"]) {
      expect(panel).toContain(name)
    }
  })

  it("makes every field in a sheet 44 px tall on a phone, the date panel's From and To included", () => {
    const html = render(<FilterBar filters={[]} dateRange={dates(null)} />)
    const panel = attrOf(html, /<div id="[^"]*-panel"[^>]*>/, "class") ?? ""

    expect(panel).toContain("max-sm:[&_input]:min-h-11")
  })
})

describe("FilterBar's searchable menu", () => {
  it("draws no search field and every option when searchable is absent or the menu is closed", () => {
    for (const menu of [tags([]), { ...tags([]), searchable: true }]) {
      const html = render(<FilterBar filters={[menu]} />)

      expect(html).not.toContain(`data-e2e="filter-menu-search"`)
      expect(html).not.toContain("No matches")
      for (const option of OPTIONS) expect(html).toContain(`>${option.label}<`)
    }
  })
})
