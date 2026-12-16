import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { Calendar, type CalendarProps } from "./calendar.tsx"
import { weekdayLabels } from "@spy4x/time/locale"
import { addDays } from "@spy4x/time/tz"

const MONTH = "2026-08-01"
const MIN = "2026-08-03"
const MAX = "2026-09-30"

/**
 * A month where every in-horizon day is selectable.
 *
 * Two days carry deliberate states: `none-left` (0 available) and `gone` (absent from the map, so
 * no availability at all).
 */
const availableByDate: Record<string, number> = {}
for (let date = MIN; date <= MAX; date = addDays(date, 1)) availableByDate[date] = 3
availableByDate["2026-08-12"] = 0
delete availableByDate["2026-08-19"]

const base: CalendarProps = {
  monthAnchor: MONTH,
  minDate: MIN,
  maxDate: MAX,
  availableByDate,
  today: "2026-08-10",
}

/**
 * Dates a reader can pick, in document order.
 *
 * Read off the element rather than off the accessible label, which is localised prose: a selectable
 * day is the one rendered as a link or a button, and a day that cannot be picked is a `<span>`.
 */
function selectableDates(html: string): string[] {
  return [...html.matchAll(/<(?:a|button)[^>]*data-calendar-date="(\d{4}-\d{2}-\d{2})"/g)]
    .map((match) => match[1])
}

/** The `class` of the one cell drawn for `date`, or `undefined` when the grid has none. */
function cellClass(html: string, date: string): string | undefined {
  return new RegExp(`<[a-z]+[^>]*data-calendar-date="${date}"[^>]*class="([^"]*)"`).exec(html)?.[1]
}

/**
 * Each in-month day's marks, keyed by date: `selected` is `aria-selected="true"` on its gridcell,
 * `current` is `aria-current="date"` on the element inside it, and `tag` is that element's name.
 */
function dayMarks(html: string): Map<string, { selected: boolean; current: boolean; tag: string }> {
  const cells = html.matchAll(
    /<div role="gridcell"([^>]*)><(a|button|span)([^>]*data-calendar-date="([\d-]+)"[^>]*)>/g,
  )
  return new Map(
    [...cells].map(([, cell, tag, element, date]) => [date, {
      selected: cell.includes('aria-selected="true"'),
      current: element.includes('aria-current="date"'),
      tag,
    }]),
  )
}

/** The text of every column header, in column order. */
function columnHeaders(html: string): string[] {
  return [...html.matchAll(/role="columnheader"[^>]*>(?:<span[^>]*>)?([^<]+)</g)]
    .map((match) => match[1])
}

/**
 * Where each cell of a neighbouring month starts in the markup, in document order.
 *
 * Matched through the cell's own wrapper rather than on `aria-hidden` alone: the low-availability
 * dot carries that attribute too. Only an empty cell matches, so one that showed a date would not
 * be counted.
 */
function blankCells(html: string): number[] {
  return [...html.matchAll(/<div role="gridcell"[^>]*aria-hidden="true"[^>]*><\/div>/g)]
    .map((match) => match.index ?? 0)
}

/**
 * How many blank cells lead the grid, before the 1st of the month.
 *
 * That number is the whole of the column alignment: it is the weekday the month opens on, counted
 * from the week's own first day, and a six-week grid always holds eleven blank cells for a
 * thirty-one-day month however they are split between the two ends.
 */
function leadingBlankCells(html: string): number {
  const firstOfMonth = html.indexOf("data-calendar-date=")
  return blankCells(html).filter((index) => index < firstOfMonth).length
}

describe("Calendar", () => {
  it("renders a six-week grid with a Monday-first header", () => {
    const html = render(<Calendar {...base} />)

    expect(html.match(/role="gridcell"/g)).toHaveLength(42) // six weeks of cells
    expect(html).toContain("August 2026")
    expect(columnHeaders(html)[0]).toBe("Mon")
    expect(columnHeaders(html)[6]).toBe("Sun")
  })

  it("leaves the cells of the neighbouring months blank and hidden", () => {
    const html = render(<Calendar {...base} />)

    // 2026-08-01 is a Saturday: five cells lead the grid where July would be and six close it
    // where September would be. All eleven are empty and out of the accessibility tree.
    expect(blankCells(html)).toHaveLength(11)
    expect(leadingBlankCells(html)).toBe(5)
    expect(html.match(/>\d\d?</g)).toHaveLength(31)
  })

  it("puts the horizon boundary in the grid as the first selectable day", () => {
    const html = render(<Calendar {...base} />)

    // 08-01/08-02 are before `minDate`, so they are inert; selectable days are links or buttons.
    expect(selectableDates(html)[0]).toBe("2026-08-03")
  })

  it("renders selectable days as anchors without a select handler", () => {
    const html = render(<Calendar {...base} />)

    expect(html).toContain('<a href="?date=2026-08-10"')
    expect(html).not.toContain("<button")
  })

  it("renders selectable days as buttons when a select handler is supplied", () => {
    const html = render(<Calendar {...base} onSelectDate={() => {}} />)

    expect(html).toContain('<button type="button"')
    expect(html).not.toContain('href="?date=')
  })

  it("uses a custom href builder in link mode", () => {
    const html = render(
      <Calendar {...base} dateHref={(date) => `/pick?date=${date}`} />,
    )

    expect(html).toContain('href="/pick?date=2026-08-10"')
  })

  it("greys out days before the horizon and describes them as past", () => {
    const html = render(<Calendar {...base} />)

    expect(html).toContain('aria-label="2 August 2026 — past"')
    expect(html).not.toContain('href="?date=2026-08-02"')
  })

  it("greys out days after the horizon", () => {
    const html = render(<Calendar {...base} minDate="2026-08-03" maxDate="2026-08-15" />)

    expect(html).toContain('aria-label="16 August 2026 — too far ahead"')
    expect(html).not.toContain('href="?date=2026-08-16"')
    expect(html).toContain('href="?date=2026-08-15"')
  })

  it("distinguishes a day with none left from a day with no availability", () => {
    const html = render(<Calendar {...base} />)

    expect(html).toContain('aria-label="12 August 2026 — none left"')
    expect(html).toContain('aria-label="19 August 2026 — not available"')
    expect(cellClass(html, "2026-08-12")).toContain("line-through")
    expect(cellClass(html, "2026-08-19")).not.toContain("line-through")
  })

  it("counts what is still available in the accessible label", () => {
    const html = render(<Calendar {...base} availableByDate={{ "2026-08-05": 1 }} />)

    expect(html).toContain('aria-label="5 August 2026 — 1 available"')
  })

  it("marks the selected day with aria-selected on its cell and the accent", () => {
    const html = render(<Calendar {...base} selectedDate="2026-08-20" />)

    expect(dayMarks(html).get("2026-08-20")?.selected).toBe(true)
    expect(cellClass(html, "2026-08-20")).toContain("bg-selected")
  })

  it("lays out always six weeks, whatever the month's length", () => {
    for (const anchor of ["2026-02-01", "2026-08-01", "2028-02-01"]) {
      const html = render(<Calendar {...base} monthAnchor={anchor} />)
      const inGrid = html.match(/role="gridcell"/g) ?? []
      expect(inGrid.length).toBe(42)
    }
  })

  it("switches the month arrows to buttons with a handler", () => {
    const html = render(<Calendar {...base} onSelectMonth={() => {}} />)

    expect(html).toContain('aria-label="Previous month: July 2026"')
    expect(html).toContain('aria-label="Next month: September 2026"')
  })

  it("renders a dead month arrow in the button role when the arrows are buttons", () => {
    const html = render(<Calendar {...base} onSelectMonth={() => {}} />)

    expect(html).toContain(
      '<span role="button" aria-disabled="true" aria-label="Previous month: July 2026"',
    )
  })

  it("links the month arrows in link mode", () => {
    const html = render(<Calendar {...base} monthAnchor="2026-08-01" minDate="2026-07-01" />)

    expect(html).toContain('href="?month=2026-07-01"')
    expect(html).toContain('href="?month=2026-09-01"')
  })

  it("renders a dead month arrow as an inert span in the link role, not a navigable link", () => {
    const html = render(<Calendar {...base} />)

    // July 2026 is before the horizon and holds no availability, so the arrow is inert — a disabled
    // anchor would still be focusable and still navigable with Enter. The role is what lets the
    // span carry its name and its disabled state.
    expect(html).toContain(
      '<span role="link" aria-disabled="true" aria-label="Previous month: July 2026"',
    )
    expect(html).not.toContain('href="?month=2026-07-01"')
    expect(html).not.toContain('aria-label="Previous month: July 2026" disabled')
  })

  it("keeps an arrow live while its month still holds a stray available day", () => {
    const html = render(
      <Calendar
        {...base}
        monthAnchor="2026-11-01"
        minDate="2026-11-02"
        maxDate="2026-11-30"
        availableByDate={{ "2026-10-30": 2 }}
      />,
    )

    expect(html).toContain('href="?month=2026-10-01"')
  })

  it("hides the forward arrow once the horizon is behind the anchor", () => {
    const html = render(
      <Calendar {...base} monthAnchor="2026-10-01" minDate="2026-08-03" maxDate="2026-09-30" />,
    )
    expect(html).toContain(
      '<span role="link" aria-disabled="true" aria-label="Next month: November 2026"',
    )
    expect(html).not.toContain('href="?month=2026-11-01"')
  })

  it("takes copy overrides", () => {
    const html = render(
      <Calendar
        {...base}
        labels={{
          day: (day) => `${day.date} ${day.disabled ? "no" : "yes"}`,
          previousMonth: "Zurück",
          nextMonth: "Weiter",
        }}
      />,
    )

    expect(html).toContain('aria-label="2026-08-10 yes"')
    expect(html).toContain("Zurück")
    expect(html).toContain("Weiter")
  })

  it("draws a low-availability dot only below the threshold", () => {
    const scarce = render(<Calendar {...base} availableByDate={{ "2026-08-05": 2 }} />)
    const plenty = render(<Calendar {...base} availableByDate={{ "2026-08-05": 9 }} />)

    expect(scarce).toContain("rounded-full")
    expect(plenty).not.toContain("rounded-full")
  })

  it("honours a custom low-availability threshold", () => {
    const html = render(
      <Calendar {...base} availableByDate={{ "2026-08-05": 5 }} lowAvailabilityThreshold={5} />,
    )

    expect(html).toContain("rounded-full")
  })

  it("draws its frame at the card radius and the weekday row on the type scale", () => {
    const html = render(<Calendar {...base} />)
    const frame = html.match(/^<div class="([^"]*)"/)?.[1].split(" ") ?? []
    const headers = [...html.matchAll(/<div[^>]*role="columnheader"[^>]*>/g)].map((m) => m[0])

    expect(frame).toContain("rounded-[var(--radius-card,0.75rem)]")
    expect(headers).toHaveLength(7)
    for (const tag of headers) {
      expect(tag.match(/class="([^"]*)"/)?.[1].split(" ")).toContain("text-xs")
    }
  })

  it("keeps the caller's utilities and lets them win over the frame", () => {
    const html = render(<Calendar {...base} class="rounded-none shadow-none" />)
    const frame = html.match(/^<div class="([^"]*)"/)?.[1].split(" ") ?? []

    expect(frame).toContain("shadow-none")
    // The caller's radius is the frame's only one: the frame's own is gone, not left to CSS order.
    expect(frame.filter((name) => name.startsWith("rounded-"))).toEqual(["rounded-none"])
  })

  it("stays server-renderable without a today prop", () => {
    const html = render(
      <Calendar
        monthAnchor={MONTH}
        minDate={MIN}
        maxDate={MAX}
        availableByDate={availableByDate}
      />,
    )

    expect(html).toContain("August 2026")
    expect(selectableDates(html).length).toBeGreaterThan(0)
  })
})

describe("Calendar, as a screen reader is told about it", () => {
  it("announces the days as a grid of rows and cells", () => {
    const html = render(<Calendar {...base} />)

    expect(html).toContain('role="grid"')
    expect(html.match(/role="row"/g)).toHaveLength(7) // the header row and six weeks
    expect(html.match(/role="columnheader"/g)).toHaveLength(7)
    expect(html.match(/role="gridcell"/g)).toHaveLength(42)
  })

  it("names the grid after the month it is showing", () => {
    const html = render(<Calendar {...base} />)
    const headingId = html.match(/<h3 id="([^"]+)"/)?.[1]

    expect(headingId).toBeTruthy()
    expect(html).toContain(`aria-labelledby="${headingId}"`)
  })

  it("gives every column header the weekday's full name", () => {
    const html = render(<Calendar {...base} />)

    expect(html).toContain('aria-label="Monday"')
    expect(html).toContain('aria-label="Sunday"')
  })

  it("says why a day cannot be picked, somewhere other than a title attribute", () => {
    const html = render(<Calendar {...base} />)

    expect(html).toContain('aria-label="19 August 2026 — not available"')
    expect(html).toContain('aria-disabled="true"')
    expect(html).not.toContain("title=")
  })

  it("names a day that cannot be picked on an element in the link role, in link mode", () => {
    const html = render(<Calendar {...base} />)

    expect(html).toMatch(
      /<span role="link" data-calendar-date="2026-08-19" aria-label="19 August 2026 — not available"[^>]* aria-disabled="true"/,
    )
  })

  it("names a day that cannot be picked on an element in the button role, in button mode", () => {
    const html = render(<Calendar {...base} onSelectDate={() => {}} />)

    expect(html).toMatch(
      /<span role="button" data-calendar-date="2026-08-19" aria-label="19 August 2026 — not available"[^>]* aria-disabled="true"/,
    )
  })

  for (const mode of ["link", "button"] as const) {
    const handlers = mode === "button" ? { onSelectDate: () => {}, onSelectMonth: () => {} } : {}

    it(`leaves no week row without a cell in the tree, in ${mode} mode`, () => {
      // February 2026 opens on a Sunday, so a Monday-first grid holds its 28 days in five weeks and
      // the sixth is blank. Every cell of that week is hidden, so the row is hidden with them: a
      // `row` with no `gridcell` left is a broken grid. August 2026 has a day in every week.
      const rowsOf = (html: string) => html.split('<div role="row"').slice(1)
      const visibleCell = /<div role="(?:gridcell|columnheader)"(?![^>]*aria-hidden)/
      const february = rowsOf(render(<Calendar {...base} {...handlers} monthAnchor="2026-02-01" />))
      const august = rowsOf(render(<Calendar {...base} {...handlers} />))

      for (const rows of [february, august]) {
        expect(rows).toHaveLength(7)
        for (const row of rows.filter((row) => !row.startsWith(' aria-hidden="true"'))) {
          expect(row).toMatch(visibleCell)
        }
      }
      expect(february.filter((row) => row.startsWith(' aria-hidden="true"'))).toHaveLength(1)
      expect(february[6]).toMatch(/^ aria-hidden="true"/)
      expect(august.filter((row) => row.startsWith(' aria-hidden="true"'))).toHaveLength(0)
    })

    it(`names every day with the number it shows, past, out, selected or today, in ${mode} mode`, () => {
      // Each state on a one-digit day, where a padded `09` would be missing from `9 February 2026`.
      const html = render(
        <Calendar
          {...base}
          {...handlers}
          monthAnchor="2026-02-01"
          minDate="2026-02-04"
          maxDate="2026-02-08"
          today="2026-02-05"
          selectedDate="2026-02-06"
          availableByDate={{ "2026-02-04": 3, "2026-02-05": 3, "2026-02-06": 3, "2026-02-07": 0 }}
        />,
      )
      const days = new Map(
        [...html.matchAll(/<(a|button|span)([^>]*data-calendar-date="([\d-]+)"[^>]*)>(.*?)<\/\1>/g)]
          .map(([, , attributes, date, content]) => [date, {
            name: /aria-label="([^"]*)"/.exec(attributes)?.[1] ?? "",
            shown: content.replace(/<[^>]*>/g, ""),
          }]),
      )

      expect(days.size).toBe(28)
      for (const [date, day] of days) {
        expect(day.shown).toBe(String(Number(date.slice(8, 10))))
        expect(day.name).toContain(day.shown)
      }
      expect(days.get("2026-02-03")?.name).toBe("3 February 2026 — past")
      expect(days.get("2026-02-05")?.name).toBe("5 February 2026 — 3 available") // today
      expect(cellClass(html, "2026-02-05")).toContain("bg-selected-soft")
      expect(dayMarks(html).get("2026-02-06")?.selected).toBe(true)
      expect(days.get("2026-02-07")?.name).toBe("7 February 2026 — none left")
      expect(days.get("2026-02-08")?.name).toBe("8 February 2026 — not available")
      expect(days.get("2026-02-09")?.name).toBe("9 February 2026 — too far ahead")
    })
  }
})

describe("Calendar, as the locale shapes it", () => {
  it("writes each day in the digits its name is read with", () => {
    // Egypt's labels use Arabic-Indic digits, so a Western `9` on screen would not be in the name.
    const html = render(<Calendar {...base} locale="ar-EG" />)
    const days = [
      ...html.matchAll(/<(a|button|span)([^>]*data-calendar-date="[\d-]+"[^>]*)>(.*?)<\/\1>/g),
    ]
      .map(([, , attributes, content]) => ({
        name: /aria-label="([^"]*)"/.exec(attributes)?.[1] ?? "",
        shown: content.replace(/<[^>]*>/g, ""),
      }))

    expect(days.length).toBeGreaterThan(27)
    for (const day of days) {
      expect(day.shown).toMatch(/^[\u0660-\u0669]+$/)
      expect(day.name).toContain(day.shown)
    }
  })

  it("starts the week on the day the locale starts it on", () => {
    // Monday in the United Kingdom, Sunday in the United States, Saturday in Egypt — the three
    // first days `Intl` reports, all for the same month.
    expect(columnHeaders(render(<Calendar {...base} locale="en-GB" />))[0]).toBe("Mon")
    expect(columnHeaders(render(<Calendar {...base} locale="en-US" />))[0]).toBe("Sun")
    expect(columnHeaders(render(<Calendar {...base} locale="ar-EG" />))[0])
      .toBe(weekdayLabels("ar-EG")[0].short)
  })

  it("aligns the first of the month under its own weekday, whatever the locale", () => {
    // 2026-08-01 is a Saturday: five leading cells in a Monday-first week, six in a Sunday-first
    // one, none at all in a Saturday-first one.
    const leading = (locale: string) =>
      leadingBlankCells(render(<Calendar {...base} locale={locale} />))
    expect(leading("en-GB")).toBe(5)
    expect(leading("en-US")).toBe(6)
    expect(leading("ar-EG")).toBe(0)
  })

  it("writes out weekday names rather than cutting them to two characters", () => {
    // Every Arabic weekday abbreviation opens with the same two characters, so cutting is how six
    // of seven columns came to read alike.
    const headers = columnHeaders(render(<Calendar {...base} locale="ar-EG" />))

    expect(headers).toHaveLength(7)
    expect(new Set(headers).size).toBe(7)
    expect(headers).toEqual(weekdayLabels("ar-EG").map((weekday) => weekday.short))
  })

  it("gives Arabic headers their language and distinct one-letter names for phones, and English none", () => {
    const narrow = (html: string) =>
      [...html.matchAll(/role="columnheader"[^>]*data-narrow="([^"]*)"/g)].map((match) => match[1])
    const arabic = render(<Calendar {...base} locale="ar-EG" />)
    expect(narrow(arabic)).toEqual(["س", "ح", "ن", "ث", "ر", "خ", "ج"])
    expect(arabic).toContain("max-sm:before:content-[attr(data-narrow)]")
    expect(arabic).toContain('<span class="max-sm:hidden">')
    // In the locale's language, so the Arabic type rule keeps the letters joined on any page.
    expect(arabic).toContain('<div role="row" lang="ar-EG"')
    // T and S repeat in English, so a header keeps its abbreviation at every width.
    const english = render(<Calendar {...base} locale="en-US" />)
    expect(narrow(english)).toEqual([])
    expect(english).not.toContain("max-sm:hidden")
  })

  it("writes the day labels in the locale's language", () => {
    const html = render(<Calendar {...base} locale="fr-FR" availableByDate={{ "2026-08-05": 1 }} />)

    expect(html).toContain("5 août 2026")
  })
})

describe("Calendar, given a first day of the week", () => {
  // 2026-08-01 is a Saturday, so the leading blank cells tell the week's first day apart: five in a
  // Monday-first week, six in a Sunday-first one, none in a Saturday-first one.
  const drawn = (props: Partial<CalendarProps>) => {
    const html = render(<Calendar {...base} {...props} />)
    return { first: columnHeaders(html)[0], leading: leadingBlankCells(html) }
  }

  it("starts a British week on Monday without one", () => {
    expect(drawn({ locale: "en-GB" })).toEqual({ first: "Mon", leading: 5 })
  })

  it("starts a British week on Sunday, header and grid alike, when given Sunday", () => {
    expect(drawn({ locale: "en-GB", firstWeekday: 7 })).toEqual({ first: "Sun", leading: 6 })
  })

  it("starts an American week on Sunday without one", () => {
    expect(drawn({ locale: "en-US" })).toEqual({ first: "Sun", leading: 6 })
  })

  it("starts an American week on Monday, header and grid alike, when given Monday", () => {
    expect(drawn({ locale: "en-US", firstWeekday: 1 })).toEqual({ first: "Mon", leading: 5 })
  })

  it("starts an Egyptian week on Saturday, in Arabic, when given Saturday", () => {
    expect(drawn({ locale: "ar-EG", firstWeekday: 6 }))
      .toEqual({ first: weekdayLabels("ar-EG", 6)[0].short, leading: 0 })
  })

  it("moves the one-letter phone headers with the chosen first day", () => {
    const html = render(<Calendar {...base} locale="ar-EG" firstWeekday={7} />)
    const narrow = [...html.matchAll(/role="columnheader"[^>]*data-narrow="([^"]*)"/g)]
      .map((match) => match[1])
    expect(narrow).toEqual(["ح", "ن", "ث", "ر", "خ", "ج", "س"])
  })

  it("refuses a first day outside Monday to Sunday", () => {
    for (const firstWeekday of [0, 8]) {
      expect(() => render(<Calendar {...base} firstWeekday={firstWeekday} />))
        .toThrow(`firstWeekday must be a whole number from 1 to 7, got ${firstWeekday}`)
    }
  })
})

describe("Calendar, given input it cannot use", () => {
  it("falls back to UTC for a time zone the platform does not know", () => {
    const html = render(<Calendar {...base} today={undefined} timeZone="Mars/Phobos" />)

    expect(html).toContain("August 2026")
    expect(selectableDates(html).length).toBeGreaterThan(0)
  })

  it("refuses a month anchor that is not a date the calendar has", () => {
    expect(() => render(<Calendar {...base} monthAnchor="2026-02-30" />))
      .toThrow("expected a YYYY-MM-DD date, received: 2026-02-30")
  })

  it("refuses a month anchor that is not a date at all", () => {
    expect(() => render(<Calendar {...base} monthAnchor="30/02/2026" />))
      .toThrow("expected a YYYY-MM-DD date")
  })
})

describe("Calendar, before it is hydrated", () => {
  it("leaves every day in the natural tab order", () => {
    // The roving tabindex is applied by an effect, because taking Tab away from the cells is only
    // safe once a key handler is there to give the movement back. The grid element carries one of
    // its own, which is never a tab stop: `-1` is how the focus waits there during a month change.
    const html = render(<Calendar {...base} />)

    expect(html).not.toMatch(/data-calendar-date="[^"]*"[^>]*tabindex/)
    expect(html).not.toMatch(/tabindex[^>]*data-calendar-date/)
    expect(html).toContain('role="grid" tabindex="-1"')
  })
})

describe("Calendar, telling today apart from the selection", () => {
  /** Every date carrying the mark, in document order. */
  const marked = (html: string, mark: "selected" | "current") =>
    [...dayMarks(html)].filter(([, day]) => day[mark]).map(([date]) => date)

  it("marks a selectable today as the current date and selects nothing", () => {
    const html = render(<Calendar {...base} />)

    expect(marked(html, "current")).toEqual(["2026-08-10"])
    expect(html).not.toContain("aria-selected")
  })

  it("marks today both current and selected when it is the selection", () => {
    const html = render(<Calendar {...base} selectedDate="2026-08-10" />)

    expect(marked(html, "current")).toEqual(["2026-08-10"])
    expect(marked(html, "selected")).toEqual(["2026-08-10"])
  })

  it("keeps the current mark on today and the selected mark on the selection", () => {
    const html = render(<Calendar {...base} selectedDate="2026-08-20" />)

    expect(marked(html, "current")).toEqual(["2026-08-10"])
    expect(marked(html, "selected")).toEqual(["2026-08-20"])
    expect(html.match(/aria-current=/g)).toHaveLength(1)
    expect(html.match(/aria-selected=/g)).toHaveLength(1)
  })

  it("marks today current even when it cannot be picked", () => {
    // The 12th has none left, so it is drawn as an inert span.
    const html = render(<Calendar {...base} today="2026-08-12" />)

    expect(dayMarks(html).get("2026-08-12")).toEqual({
      selected: false,
      current: true,
      tag: "span",
    })
    expect(html.match(/aria-current=/g)).toHaveLength(1)
  })

  it("marks no day current when today is in another month", () => {
    const html = render(<Calendar {...base} today="2026-07-15" />)

    expect(html).not.toContain("aria-current")
  })
})

describe("Calendar, given a heading level", () => {
  it("titles the month with a balanced h3 by default", () => {
    const html = render(<Calendar {...base} />)
    const heading = /<(h\d) id="[^"]+" class="([^"]*)"/.exec(html)

    expect(heading?.[1]).toBe("h3")
    expect(heading?.[2].split(" ")).toContain("text-balance")
  })

  it("titles the month at the level asked for, and still names the grid after it", () => {
    const html = render(<Calendar {...base} headingLevel={2} />)
    const headingId = /<h2 id="([^"]+)"/.exec(html)?.[1]

    expect(headingId).toBeTruthy()
    expect(html).toContain(`aria-labelledby="${headingId}"`)
    expect(html).not.toContain("<h3")
  })
})

describe("Calendar, in a locale whose own calendar is not the Gregorian one", () => {
  // February 2026 on the Gregorian grid, with every day available: Persian writes these days in
  // Bahman and Esfand 1404, and the Islamic calendar in Sha'ban and Ramadan 1447.
  const february: CalendarProps = {
    monthAnchor: "2026-02-01",
    minDate: "2026-02-01",
    maxDate: "2026-02-28",
    today: "2026-02-09",
    availableByDate: Object.fromEntries(
      Array.from({ length: 28 }, (_, day) => [addDays("2026-02-01", day), 3]),
    ),
  }
  const cases = [
    { locale: "fa-IR", month: "فوریهٔ ۲۰۲۶", nine: "۹ فوریهٔ ۲۰۲۶" },
    { locale: "ar-SA", month: "فبراير ٢٠٢٦", nine: "٩ فبراير ٢٠٢٦" },
    { locale: "ar-SA-u-ca-islamic-umalqura", month: "فبراير ٢٠٢٦", nine: "٩ فبراير ٢٠٢٦" },
  ]

  for (const { locale, month, nine } of cases) {
    it(`names every day and the month as the Gregorian grid shows them, in ${locale}`, () => {
      const html = render(<Calendar {...february} locale={locale} />)
      const days = [
        ...html.matchAll(/<(a|button|span)([^>]*data-calendar-date="[\d-]+"[^>]*)>(.*?)<\/\1>/g),
      ].map(([, , attributes, content]) => ({
        name: /aria-label="([^"]*)"/.exec(attributes)?.[1] ?? "",
        shown: content.replace(/<[^>]*>/g, ""),
      }))

      expect(days).toHaveLength(28)
      for (const day of days) expect(day.name).toContain(day.shown)
      expect(days[8].name).toContain(nine)
      expect(/<h3[^>]*>([^<]*)</.exec(html)?.[1]).toBe(month)
      expect(html).toContain(`lang="${locale}"`)
    })
  }

  it("names the neighbouring months on the arrows in the Gregorian calendar too", () => {
    const html = render(<Calendar {...february} locale="fa-IR" />)

    expect(html).toContain('aria-label="Previous month: ژانویهٔ ۲۰۲۶"')
    expect(html).toContain('aria-label="Next month: مارس ۲۰۲۶"')
  })
})
