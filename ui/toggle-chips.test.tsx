import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { ToggleChips, toggleChipSelection } from "./toggle-chips.tsx"

/** Each chip's opening `<button>` tag, in the order of the chips. */
function chipTags(html: string): string[] {
  return html.match(/<button(?:[^>"]|"[^"]*")*>/g) ?? []
}

/** Each colour dot's opening `<span>` tag, in the order of the chips that have one. */
function dotTags(html: string): string[] {
  return html.match(/<span aria-hidden="true"(?:[^>"]|"[^"]*")*>/g) ?? []
}

/** One attribute's value in an opening tag, wherever it sits, or `undefined` when it is absent. */
function attribute(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]
}

/** An opening tag's classes. */
function classesOf(tag: string): string[] {
  return attribute(tag, `class`)?.split(" ") ?? []
}

/** Each chip's classes, in the order of the chips. */
function chipClasses(html: string): string[][] {
  return chipTags(html).map(classesOf)
}

const options = [
  { value: "work", label: "work" },
  { value: "home", label: "home" },
  { value: "iOS", label: "iOS", disabled: true },
]

describe("toggleChipSelection", () => {
  it("adds a chip that was not pressed, in the order of the options", () => {
    expect(toggleChipSelection(options, ["home"], "work")).toEqual(["work", "home"])
  })

  it("removes a chip that was pressed", () => {
    expect(toggleChipSelection(options, ["work", "home"], "work")).toEqual(["home"])
  })
})

describe("ToggleChips", () => {
  it("renders a named group of buttons with aria-pressed from the value", () => {
    const html = render(<ToggleChips options={options} value={["home"]} onChange={() => {}} />)

    expect(html).toContain(`role="group" aria-label="Filters"`)
    expect(html.match(/<button type="button"/g)?.length).toBe(3)
    expect(html).toMatch(/aria-pressed="false"[^>]*>work</)
    expect(html).toMatch(/aria-pressed="true"[^>]*>(<svg.*?<\/svg>)?home</)
  })

  it("marks the one chip of a single-select group that matches the value", () => {
    const html = render(
      <ToggleChips mode="single" options={options} value="work" onChange={() => {}} />,
    )

    expect(html.match(/aria-pressed="true"/g)?.length).toBe(1)
    expect(html).toMatch(/aria-pressed="true"[^>]*>(<svg.*?<\/svg>)?work</)
  })

  it("draws a pressed chip as a filled badge and an unpressed one in the full text colour on the surface", () => {
    const html = render(
      <ToggleChips options={options} value={["home"]} tone="success" onChange={() => {}} />,
    )
    const [work, home] = chipClasses(html)

    expect(home).toContain("bg-success")
    expect(work).toEqual(
      expect.arrayContaining(["bg-surface", "text-foreground", "border-subtle", "hover:bg-hover"]),
    )
    expect(work).not.toContain("text-muted")
    expect(work).not.toContain("border-control")
    expect(work).not.toContain("bg-success")
  })

  it("lays a hidden check over a pressed chip's top end corner, and none on an unpressed chip", () => {
    const html = render(<ToggleChips options={options} value={["home"]} onChange={() => {}} />)
    const svg = html.match(/aria-pressed="true"[^>]*>home(<svg[^>]*>)/)?.[1] ?? ""

    expect(svg).toContain(`aria-hidden="true"`)
    expect(svg).toMatch(/class="[^"]*\babsolute\b[^"]*\btop-0\.5\b[^"]*\bend-0\.5\b/)
    expect(chipClasses(html)[1]).toContain("relative")
    expect(html).toMatch(/aria-pressed="false"[^>]*>work</)
    expect(html.match(/<svg/g)?.length).toBe(1)
  })

  it("makes every chip at least 44 px square on a phone, 8 px padded, and 32 px tall from sm up", () => {
    const chips = chipClasses(
      render(<ToggleChips options={options} value={["home"]} onChange={() => {}} />),
    )

    expect(chips.length).toBe(3)
    for (const classes of chips) {
      expect(classes).toEqual(
        expect.arrayContaining([
          "min-h-11",
          "min-w-11",
          "sm:min-h-8",
          "px-2",
          "sm:ps-3",
          "sm:pe-4",
        ]),
      )
      expect(classes).not.toContain("px-3")
    }
  })

  it("spaces the chips 4 px apart on a phone and 8 px from sm up", () => {
    const html = render(<ToggleChips options={options} value={[]} onChange={() => {}} />)

    expect(html).toMatch(/role="group"[^>]*class="flex flex-wrap gap-1 sm:gap-2"/)
  })

  it("keeps the caller's case rather than capitalising like Badge", () => {
    const html = render(<ToggleChips options={options} value={[]} onChange={() => {}} />)

    expect(html).toContain("normal-case")
    expect(html).not.toMatch(/class="[^"]*\bcapitalize\b/)
  })

  it("disables a disabled option and takes the caller's group name", () => {
    const html = render(
      <ToggleChips options={options} value={[]} ariaLabel="Tags" onChange={() => {}} />,
    )

    expect(html).toContain(`aria-label="Tags"`)
    expect(html).toMatch(/<button[^>]* disabled[ >][^>]*>iOS</)
    expect(html).not.toMatch(/<button[^>]* disabled[ >][^>]*>work</)
  })

  it("still takes the deprecated label and color, and prefers ariaLabel and tone", () => {
    const legacy = render(
      <ToggleChips
        options={options}
        value={["home"]}
        label="Tags"
        color="green"
        onChange={() => {}}
      />,
    )
    const current = render(
      <ToggleChips
        options={options}
        value={["home"]}
        ariaLabel="Tags"
        tone="success"
        onChange={() => {}}
      />,
    )
    const both = render(
      <ToggleChips
        options={options}
        value={["home"]}
        label="Old"
        ariaLabel="Tags"
        color="red"
        tone="success"
        onChange={() => {}}
      />,
    )

    expect(legacy).toBe(current)
    expect(both).toBe(current)
  })

  it("fills and edges a pressed chip with its own dark colour and shows an unpressed one's as a dot", () => {
    const html = render(
      <ToggleChips
        options={[
          { value: "urgent", label: "Urgent", color: "#dc2626" },
          { value: "ideas", label: "Ideas", color: "#FDE047" },
        ]}
        value={["urgent"]}
        onChange={() => {}}
      />,
    )
    const [urgent, ideas] = chipTags(html)
    const [urgentDot, ideasDot] = dotTags(html)

    expect(html).not.toMatch(/\sstyle=/)
    expect(attribute(urgent, `data-bg`)).toBe(`#dc2626`)
    expect(classesOf(urgent)).toEqual(
      expect.arrayContaining([
        `[background-color:attr(data-bg_type(&lt;color>))]`,
        `[border-color:attr(data-bg_type(&lt;color>))]`,
        `[color:#ffffff]`,
      ]),
    )
    expect(classesOf(urgent)).not.toContain(`bg-selected`)
    expect(classesOf(urgent)).not.toContain(`border-transparent`)
    expect(classesOf(urgent)).not.toContain(`text-selected-foreground`)
    expect(classesOf(urgentDot)).toContain(`bg-current`)
    expect(attribute(urgentDot, `data-bg`)).toBeUndefined()
    expect(attribute(ideas, `data-bg`)).toBeUndefined()
    expect(attribute(ideasDot, `data-bg`)).toBe(`#FDE047`)
    expect(classesOf(ideasDot)).toContain(`[background-color:attr(data-bg_type(&lt;color>))]`)
  })

  it("gives a chip without its own colour no inline style and no dot, pressed or not", () => {
    const html = render(<ToggleChips options={options} value={["home"]} onChange={() => {}} />)

    expect(chipTags(html).map((tag) => attribute(tag, `style`))).toEqual([
      undefined,
      undefined,
      undefined,
    ])
    expect(chipTags(html).map((tag) => attribute(tag, `data-bg`))).toEqual([
      undefined,
      undefined,
      undefined,
    ])
    expect(dotTags(html)).toEqual([])
  })

  it("edges an unpressed chip's dot with the strong border, light or dark, so a light one shows on the surface", () => {
    const html = render(
      <ToggleChips
        options={[
          { value: "ideas", label: "Ideas", color: "#fde047" },
          { value: "urgent", label: "Urgent", color: "#dc2626" },
        ]}
        value={[]}
        onChange={() => {}}
      />,
    )
    const [ideas, urgent] = dotTags(html)

    expect(html).not.toMatch(/\sstyle=/)
    expect(classesOf(ideas)).toEqual(
      expect.arrayContaining([
        `border`,
        `border-strong`,
        `[background-color:attr(data-bg_type(&lt;color>))]`,
      ]),
    )
    expect(attribute(ideas, `data-bg`)).toBe(`#fde047`)
    expect(classesOf(urgent)).toEqual(expect.arrayContaining([`border`, `border-strong`]))
    expect(attribute(urgent, `data-bg`)).toBe(`#dc2626`)
    expect(chipTags(html).map((tag) => attribute(tag, `data-bg`))).toEqual([undefined, undefined])
  })

  it("edges a pressed chip of a light own colour with the strong border, not its fill", () => {
    const html = render(
      <ToggleChips
        options={[{ value: "ideas", label: "Ideas", color: "#fde047" }]}
        value={[`ideas`]}
        onChange={() => {}}
      />,
    )
    const [chip] = chipTags(html)
    const [dot] = dotTags(html)

    expect(html).not.toMatch(/\sstyle=/)
    expect(attribute(chip, `data-bg`)).toBe(`#fde047`)
    expect(classesOf(chip)).toEqual(
      expect.arrayContaining([
        `[background-color:attr(data-bg_type(&lt;color>))]`,
        `[border-color:var(--color-border-strong)]`,
        `[color:#000000]`,
      ]),
    )
    expect(classesOf(dot)).toContain(`bg-current`)
    expect(classesOf(dot)).not.toContain(`border-strong`)
    expect(attribute(dot, `data-bg`)).toBeUndefined()
  })

  it("keeps a pressed coloured chip's dot, in its text colour, so pressing changes no width", () => {
    const html = render(
      <ToggleChips
        options={[{ value: "urgent", label: "Urgent", color: "#dc2626" }]}
        value={["urgent"]}
        onChange={() => {}}
      />,
    )

    expect(html).toMatch(
      /aria-pressed="true"(?:[^>"]|"[^"]*")*><span aria-hidden="true" class="size-2\.5 shrink-0 rounded-full bg-current"><\/span>Urgent<svg/,
    )
  })

  it("writes a light own colour's pressed text in black", () => {
    const html = render(
      <ToggleChips
        options={[{ value: "ideas", label: "Ideas", color: "#fde047" }]}
        value={["ideas"]}
        onChange={() => {}}
      />,
    )

    expect(classesOf(chipTags(html)[0])).toContain("[color:#000000]")
  })

  it("ignores an option colour that is no hex code", () => {
    const html = render(
      <ToggleChips
        options={[{ value: "a", label: "a", color: "red" }, {
          value: "b",
          label: "b",
          color: "red",
        }]}
        value={["a"]}
        onChange={() => {}}
      />,
    )

    expect(html).not.toContain("style=")
    expect(html).not.toContain("data-bg=")
    expect(html).toMatch(/aria-pressed="false"[^>]*>b</)
  })
})
