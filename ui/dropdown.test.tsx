import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type JSX, options } from "preact"
import { render } from "preact-render-to-string"
import type { LinkClickEvent } from "./link.tsx"
import { onAppPage } from "./testdata/page-at.ts"
import {
  Dropdown,
  DropdownItem,
  dropdownOpensUp,
  dropdownShiftX,
  nextMenuIndex,
} from "./dropdown.tsx"
import { parseScrollPadding, viewportBottom } from "./dropdown-flip.ts"
import { dropdownKeyAction } from "./dropdown-internals.ts"

/** The value of `name` on the first tag in `html` that matches `tag`, unescaped, or `undefined`. */
function attrOf(html: string, tag: RegExp, name: string): string | undefined {
  const opening = html.match(tag)?.[0] ?? ""
  return opening.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]?.replaceAll("&amp;", "&")
}

describe("Dropdown", () => {
  it("server-renders a closed details in the pc-menu group whose summary is the trigger, so it opens without JavaScript", () => {
    const html = render(
      <Dropdown trigger="Menu" triggerNamedByContent>
        <DropdownItem href="/a">First</DropdownItem>
      </Dropdown>,
    )

    expect(html).toMatch(
      /^<details class="[^"]*" name="pc-menu"><summary[^>]*>Menu<\/summary><div class="/,
    )
    expect(html).toContain("First")
    expect(html.endsWith("</div></details>")).toBe(true)
  })

  it("server-renders a dropdown inside another's panel out of the pc-menu group, so opening it leaves its parent open", () => {
    const html = render(
      <Dropdown trigger="Outer" triggerNamedByContent>
        <Dropdown trigger="Inner" triggerNamedByContent>
          <DropdownItem href="/a">First</DropdownItem>
        </Dropdown>
      </Dropdown>,
    )
    const details = html.match(/<details[^>]*>/g) ?? []

    expect(details).toHaveLength(2)
    expect(details[0]).toContain(`name="pc-menu"`)
    expect(details[1]).not.toContain("name=")
  })

  it("leaves the fallback's panel to the details, not to a hidden class", () => {
    const html = render(<Dropdown trigger="Menu" triggerNamedByContent>item</Dropdown>)
    const panelClasses = attrOf(html, /<div[^>]*>/, "class") ?? ""

    expect(panelClasses).toContain("absolute")
    expect(panelClasses.split(" ")).not.toContain("hidden")
  })

  it("hides the fallback summary's disclosure marker", () => {
    const html = render(<Dropdown trigger="Menu" triggerNamedByContent>item</Dropdown>)
    const summaryClasses = (attrOf(html, /<summary[^>]*>/, "class") ?? "").split(" ")

    expect(summaryClasses).toContain("list-none")
    expect(summaryClasses).toContain("[&::-webkit-details-marker]:hidden")
  })

  it("server-renders the fallback panel with no menu role, orientation or name (#537)", () => {
    const html = render(
      <Dropdown trigger="Menu" triggerNamedByContent menuLabel="Row actions">item</Dropdown>,
    )
    const panel = html.match(/<div[^>]*>/)?.[0] ?? ""

    expect(panel).toContain("absolute")
    expect(panel).not.toContain("role=")
    expect(panel).not.toContain("aria-orientation")
    expect(panel).not.toContain("aria-label")
  })

  it("leaves the panel header out of the server-rendered fallback, which opens without it", () => {
    const html = render(
      <Dropdown trigger="Menu" triggerNamedByContent panelHeader={<input type="search" />}>
        item
      </Dropdown>,
    )

    expect(html).not.toContain(`type="search"`)
    expect(html).toContain("item")
  })

  it("renders the trigger content", () => {
    expect(
      render(
        <Dropdown trigger={<span data-e2e="icon">x</span>} triggerLabel="Row actions">
          item
        </Dropdown>,
      ),
    ).toContain('data-e2e="icon"')
  })

  it("names an icon trigger with the label the caller had to supply", () => {
    const html = render(<Dropdown trigger={<svg />} triggerLabel="Row actions">item</Dropdown>)

    expect(html).toContain('aria-label="Row actions"')
  })

  it("leaves a trigger that has its own text unlabelled, so its visible words are its name", () => {
    const html = render(<Dropdown trigger="Bulk actions" triggerNamedByContent>item</Dropdown>)

    expect(html).toContain("Bulk actions")
    expect(html).not.toContain("aria-label")
  })

  it("refuses to compile a trigger with no accessible name", () => {
    const html = render(
      // @ts-expect-error an unnamed trigger is exactly what this component must not accept
      <Dropdown trigger={<svg />}>item</Dropdown>,
    )

    expect(html).toContain("<summary")
  })

  it("opens the panel above the trigger when vertical is up", () => {
    const html = render(
      <Dropdown trigger="Menu" triggerNamedByContent vertical="up">item</Dropdown>,
    )

    expect(html).toContain("bottom-full")
    expect(html).toContain("origin-bottom-right")
  })

  it("anchors the panel to the start of the line when asked, growing from the start corner", () => {
    const html = render(
      <Dropdown trigger="Menu" triggerNamedByContent horizontal="start">item</Dropdown>,
    )

    expect(html).toContain("start-0")
    expect(html).not.toContain("end-0")
    expect(html).toContain("origin-top-left [&amp;:dir(rtl)]:origin-top-right")
  })

  it("treats left and right as the old names of start and end", () => {
    const start = render(
      <Dropdown trigger="M" triggerNamedByContent horizontal="start">i</Dropdown>,
    )
    const end = render(<Dropdown trigger="M" triggerNamedByContent horizontal="end">i</Dropdown>)

    expect(render(<Dropdown trigger="M" triggerNamedByContent horizontal="left">i</Dropdown>))
      .toBe(start)
    expect(render(<Dropdown trigger="M" triggerNamedByContent horizontal="right">i</Dropdown>))
      .toBe(end)
  })

  it("renders an auto menu below the trigger until the browser has measured it", () => {
    const html = render(
      <Dropdown trigger="Menu" triggerNamedByContent vertical="auto">item</Dropdown>,
    )

    expect(html).toContain("top-full")
    expect(html).not.toContain("bottom-full")
  })

  it("defaults the panel below the trigger and lined up with its end", () => {
    const html = render(<Dropdown trigger="Menu" triggerNamedByContent>item</Dropdown>)

    expect(html).toContain("top-full")
    expect(html).toContain("end-0")
    expect(html).not.toContain("start-0")
    expect(html).toContain("origin-top-right [&amp;:dir(rtl)]:origin-top-left")
  })

  it("gives the fallback summary a button's arrow cursor instead of a text cursor", () => {
    const html = render(
      <Dropdown trigger="Menu" triggerNamedByContent triggerClasses="p-0">item</Dropdown>,
    )

    expect((attrOf(html, /<summary[^>]*>/, "class") ?? "").split(" ")).toContain("cursor-default")
  })

  it("lets a cursor in the caller's trigger classes win over the fallback's arrow", () => {
    const html = render(
      <Dropdown trigger="Menu" triggerNamedByContent triggerClasses="cursor-pointer">
        item
      </Dropdown>,
    )
    const summaryClasses = (attrOf(html, /<summary[^>]*>/, "class") ?? "").split(" ")

    expect(summaryClasses).toContain("cursor-pointer")
    expect(summaryClasses).not.toContain("cursor-default")
  })

  it("uses the caller's trigger classes instead of the default button", () => {
    const html = render(
      <Dropdown trigger="Menu" triggerNamedByContent triggerClasses="p-0">item</Dropdown>,
    )

    expect(html).toContain("p-0")
    expect(html).not.toContain("rounded-md font-medium transition-colors")
  })

  it("appends caller classes to the panel", () => {
    const html = render(
      <Dropdown trigger="Menu" triggerNamedByContent panelClasses="w-64">item</Dropdown>,
    )

    expect(html).toContain("w-64")
    expect(html).toContain("whitespace-nowrap")
  })

  it("leaves scrimClasses out of the server-rendered details fallback, where no script can dismiss it", () => {
    const html = render(
      <Dropdown
        trigger="Menu"
        triggerNamedByContent
        scrimClasses="fixed inset-0 z-50 bg-scrim sm:hidden"
      >
        item
      </Dropdown>,
    )

    expect(html).not.toContain("data-dropdown-scrim")
    expect(html).not.toContain("bg-scrim")
  })
})

describe("DropdownItem", () => {
  it("marks a link item as a menu item, out of the tab order", () => {
    const html = render(<DropdownItem href="/edit">Edit</DropdownItem>)

    expect(html).toContain("<a")
    expect(html).toContain('href="/edit"')
    expect(html).toContain('role="menuitem"')
    expect(html).toContain('tabindex="-1"')
  })

  it("marks a button item as a menu item, out of the tab order", () => {
    const html = render(<DropdownItem onClick={() => {}}>Archive</DropdownItem>)

    expect(html).toContain("<button")
    expect(html).toContain('type="button"')
    expect(html).toContain('role="menuitem"')
    expect(html).toContain('tabindex="-1"')
  })

  it("renders plain links and buttons in the tab order inside a server-rendered dropdown, where no arrow key works (#537)", () => {
    const html = render(
      <Dropdown trigger={<svg />} triggerLabel="Row actions">
        <DropdownItem href="/edit">Edit</DropdownItem>
        <DropdownItem onClick={() => {}}>Archive</DropdownItem>
      </Dropdown>,
    )

    expect(html).toMatch(/<a href="\/edit" class="[^"]*">Edit<\/a>/)
    expect(html).toMatch(/<button type="button" class="[^"]*">Archive<\/button>/)
    expect(html).not.toContain("role=")
    expect(html).not.toContain("tabindex")
  })

  it("sets lang on a button item, as on a link item", () => {
    const html = render(<DropdownItem lang="de" onClick={() => {}}>Deutsch</DropdownItem>)

    expect(attrOf(html, /<button[^>]*>/, "lang")).toBe("de")
  })

  it("renders a submit button for type submit, so a form around it posts", () => {
    const html = render(<DropdownItem type="submit">Sign out</DropdownItem>)

    expect(html).toContain('type="submit"')
    expect(html).toContain('role="menuitem"')
    expect(html).toContain('tabindex="-1"')
  })

  it("disables the button form", () => {
    expect(render(<DropdownItem disabled onClick={() => {}}>Archive</DropdownItem>))
      .toContain("disabled")
  })

  it("colours a danger item with the theme's danger token instead of the default grey", () => {
    const html = render(<DropdownItem danger onClick={() => {}}>Archive</DropdownItem>)

    expect(html).toContain("text-danger")
    expect(html).not.toContain("text-red-600")
    expect(html).not.toContain("text-foreground")
  })

  it("dims a disabled item and only a disabled one, as a disabled Button is dimmed", () => {
    // The dimming is `disabled:opacity-50`, which every item carries; what sets it off is the
    // `disabled` attribute, so the test needs both on the same button and neither attribute on an
    // enabled item.
    const dimmedButton =
      /<button\b[^>]*\sdisabled[\s=>][^>]*disabled:opacity-50|<button\b[^>]*disabled:opacity-50[^>]*\sdisabled[\s=>]/
    const disabled = render(<DropdownItem disabled onClick={() => {}}>Archive</DropdownItem>)
    const enabled = render(<DropdownItem onClick={() => {}}>Archive</DropdownItem>)

    expect(disabled).toMatch(dimmedButton)
    expect(enabled).not.toMatch(dimmedButton)
  })

  it("draws a disabled danger item in the default colour, like any disabled item", () => {
    const html = render(<DropdownItem danger disabled onClick={() => {}}>Delete</DropdownItem>)

    expect(html).toBe(render(<DropdownItem disabled onClick={() => {}}>Delete</DropdownItem>))
    expect(html).not.toContain("text-danger")
    expect(html).not.toContain("text-red-")
  })

  it("keeps a danger link red, because disabled disables only the button form", () => {
    const html = render(<DropdownItem href="/delete" danger disabled>Delete</DropdownItem>)

    expect(html).toContain("text-danger")
  })

  it("leaves an item without danger in the default grey", () => {
    const html = render(<DropdownItem onClick={() => {}}>Edit</DropdownItem>)

    expect(html).toContain("text-foreground")
    expect(html).not.toContain("text-danger")
  })

  it("merges the caller's classes over its own", () => {
    const html = render(<DropdownItem class="text-red-600">Delete</DropdownItem>)

    expect(html).toContain("text-red-600")
    expect(html).not.toContain("text-foreground")
    expect(html).toContain("px-4 py-2")
  })

  it("announces its hotkey and shows it at the right edge of a link or button item", () => {
    for (
      const html of [
        render(<DropdownItem href="/edit" hotkey="mod+e">Edit</DropdownItem>),
        render(<DropdownItem onClick={() => {}} hotkey="mod+e">Edit</DropdownItem>),
      ]
    ) {
      expect(attrOf(html, /<(a|button)\b[^>]*>/, "aria-keyshortcuts")).toBe("Control+E")
      expect(html).toMatch(
        /Edit<span aria-hidden="true" data-hotkey-hint class="hidden pointer-fine:inline-flex ms-auto shrink-0 whitespace-nowrap ps-4"><kbd[^>]*><kbd[^>]*>Ctrl<\/kbd>/,
      )
    }
  })

  /** A link item and a button item, each with a two-key hint. */
  const hintedItems = () => [
    render(<DropdownItem href="/export" keyshortcuts={["g e"]}>Export everything</DropdownItem>),
    render(
      <DropdownItem onClick={() => {}} keyshortcuts={["g e"]}>Export everything</DropdownItem>,
    ),
  ]

  it("lets a link or button item's label wrap inside a menu that keeps its text on one line", () => {
    for (const html of hintedItems()) {
      const item = attrOf(html, /<(a|button)\b[^>]*>/, "class")?.split(" ")
      expect(item).toContain("whitespace-normal")
    }
  })

  it("keeps a link or button item's hint on one line at its full width", () => {
    for (const html of hintedItems()) {
      const hint = attrOf(html, /<span aria-hidden="true" data-hotkey-hint[^>]*>/, "class")
      expect(hint?.split(" ")).toEqual(expect.arrayContaining(["shrink-0", "whitespace-nowrap"]))
    }
  })

  it("leaves the hint out when hotkeyHint is false, and takes the hint's words from kbdLabels", () => {
    const hidden = render(<DropdownItem hotkey="mod+e" hotkeyHint={false}>Edit</DropdownItem>)
    expect(hidden).not.toContain("data-hotkey-hint")
    expect(attrOf(hidden, /<button\b[^>]*>/, "aria-keyshortcuts")).toBe("Control+E")

    const html = render(
      <DropdownItem hotkey="mod+e" kbdLabels={{ ctrl: "Strg" }}>Edit</DropdownItem>,
    )
    expect(html).toMatch(/<kbd[^>]*>Strg<\/kbd>/)
  })

  it("renders a checked item as a checked menuitemradio with a check before its text", () => {
    const html = render(<DropdownItem checked onClick={() => {}}>Family</DropdownItem>)

    expect(attrOf(html, /<button[^>]*>/, "role")).toBe("menuitemradio")
    expect(attrOf(html, /<button[^>]*>/, "aria-checked")).toBe("true")
    expect(html).toMatch(
      /<button[^>]*><svg[^>]*aria-hidden="true"[^>]*class="[^"]*size-4[^"]*">.*<\/svg>Family<\/button>/,
    )
  })

  it("renders an unchecked choice as an unchecked menuitemradio with an empty slot as wide as the check", () => {
    const html = render(<DropdownItem checked={false} href="/groups/2">Work</DropdownItem>)

    expect(attrOf(html, /<a[^>]*>/, "role")).toBe("menuitemradio")
    expect(attrOf(html, /<a[^>]*>/, "aria-checked")).toBe("false")
    expect(html).toMatch(
      /<a[^>]*><span class="size-4 shrink-0" aria-hidden="true"><\/span>Work<\/a>/,
    )
    expect(html).not.toContain("<svg")
  })

  it("keeps an item without checked a menuitem, with no aria-checked and no check slot", () => {
    const html = render(<DropdownItem onClick={() => {}}>Archive</DropdownItem>)

    expect(attrOf(html, /<button[^>]*>/, "role")).toBe("menuitem")
    expect(html).not.toContain("aria-checked")
    expect(html).toMatch(/<button[^>]*>Archive<\/button>/)
  })

  it("marks the checked item of a server-rendered dropdown as the current one, with no menu role", () => {
    const html = render(
      <Dropdown trigger="Groups" triggerNamedByContent>
        <DropdownItem checked onClick={() => {}}>Family</DropdownItem>
        <DropdownItem checked={false} onClick={() => {}}>Work</DropdownItem>
      </Dropdown>,
    )

    expect(html).not.toContain("role=")
    expect(html).not.toContain("aria-checked")
    expect(attrOf(html, /<button[^>]*>(?=<svg)/, "aria-current")).toBe("true")
    expect(html.match(/aria-current/g)?.length).toBe(1)
  })

  it("marks the checked link of a server-rendered dropdown as the current page and the others as not current, with hreflang and lang", () => {
    const html = render(
      <Dropdown trigger="Language" triggerNamedByContent>
        <DropdownItem checked href="/en/" hreflang="en" lang="en">English</DropdownItem>
        <DropdownItem checked={false} href="/de/" hreflang="de" lang="de">Deutsch</DropdownItem>
      </Dropdown>,
    )

    expect(attrOf(html, /<a[^>]*href="\/en\/"[^>]*>/, "aria-current")).toBe("page")
    expect(attrOf(html, /<a[^>]*href="\/de\/"[^>]*>/, "hreflang")).toBe("de")
    expect(attrOf(html, /<a[^>]*href="\/de\/"[^>]*>/, "lang")).toBe("de")
    expect(attrOf(html, /<a[^>]*href="\/de\/"[^>]*>/, "aria-current")).toBe("false")
    expect(html.match(/aria-current/g)?.length).toBe(2)
  })

  it("renders a multiple item as a menuitemcheckbox with a box, filled only when checked", () => {
    const on = render(<DropdownItem checked multiple onClick={() => {}}>Design</DropdownItem>)
    const off = render(
      <DropdownItem checked={false} multiple onClick={() => {}}>Plans</DropdownItem>,
    )

    expect(attrOf(on, /<button[^>]*>/, "role")).toBe("menuitemcheckbox")
    expect(attrOf(on, /<button[^>]*>/, "aria-checked")).toBe("true")
    expect(on).toMatch(/<span aria-hidden="true" class="[^"]*\bbg-selected\b[^"]*"><svg/)
    expect(on).not.toContain("border-strong")
    expect(attrOf(off, /<button[^>]*>/, "role")).toBe("menuitemcheckbox")
    expect(attrOf(off, /<button[^>]*>/, "aria-checked")).toBe("false")
    expect(off).toMatch(
      /<span aria-hidden="true" class="[^"]*\bborder-strong\b[^"]*"><\/span>Plans/,
    )
  })

  it("marks multiple and keepOpen items to keep the menu open, and leaves other items unmarked", () => {
    const box = render(<DropdownItem checked multiple>Design</DropdownItem>)
    const mode = render(<DropdownItem checked={false} keepOpen>All of these tags</DropdownItem>)
    const radio = render(<DropdownItem checked>Family</DropdownItem>)
    const plain = render(<DropdownItem multiple>Open</DropdownItem>)

    expect(box).toContain("data-keep-open")
    expect(mode).toContain("data-keep-open")
    expect(attrOf(mode, /<button[^>]*>/, "role")).toBe("menuitemradio")
    expect(radio).not.toContain("data-keep-open")
    // `multiple` without `checked` is no choice at all: a plain item that closes the menu.
    expect(attrOf(plain, /<button[^>]*>/, "role")).toBe("menuitem")
    expect(plain).not.toContain("data-keep-open")
  })

  it("marks a server-rendered multiple item as pressed rather than current", () => {
    const html = render(
      <Dropdown trigger="Tags" triggerNamedByContent>
        <DropdownItem checked multiple onClick={() => {}}>Design</DropdownItem>
        <DropdownItem checked={false} multiple onClick={() => {}}>Plans</DropdownItem>
      </Dropdown>,
    )

    expect(html).not.toContain("role=")
    expect(html).not.toContain("aria-current")
    expect(
      attrOf(
        html,
        /<button[^>]*>(?=<span aria-hidden="true" class="[^"]*bg-selected)/,
        "aria-pressed",
      ),
    )
      .toBe("true")
    expect(html.match(/aria-pressed="false"/g)?.length).toBe(1)
  })

  it("announces keyshortcuts and shows the first as the hint, after its own hotkey", () => {
    const listed = render(<DropdownItem keyshortcuts={["?", "mod+/"]}>Shortcuts</DropdownItem>)
    expect(attrOf(listed, /<button\b[^>]*>/, "aria-keyshortcuts")).toBe("? Control+/")
    expect(listed).toMatch(
      /Shortcuts<span aria-hidden="true" data-hotkey-hint[^>]*><kbd[^>]*>\?<\/kbd>/,
    )

    const both = render(<DropdownItem hotkey="mod+e" keyshortcuts={["e"]}>Edit</DropdownItem>)
    expect(attrOf(both, /<button\b[^>]*>/, "aria-keyshortcuts")).toBe("Control+E E")
    expect(both).toMatch(/data-hotkey-hint[^>]*><kbd[^>]*><kbd[^>]*>Ctrl<\/kbd>/)
  })

  it("shows a key sequence as its hint and announces none of it", () => {
    const html = render(<DropdownItem href="/profile" keyshortcuts={["g p"]}>Profile</DropdownItem>)
    expect(html).not.toContain("aria-keyshortcuts")
    expect(html).toMatch(
      /Profile<span aria-hidden="true" data-hotkey-hint[^>]*><kbd class="text-xs text-muted"><kbd[^>]*>G<\/kbd> then <kbd[^>]*>P<\/kbd><\/kbd><\/span>/,
    )
    const mixed = render(<DropdownItem keyshortcuts={["mod+k", "g s"]}>Search</DropdownItem>)
    expect(attrOf(mixed, /<button\b[^>]*>/, "aria-keyshortcuts")).toBe("Control+K")
  })

  it("has no hint and no aria-keyshortcuts without a hotkey", () => {
    const html = render(<DropdownItem onClick={() => {}}>Edit</DropdownItem>)
    expect(html).not.toContain("aria-keyshortcuts")
    expect(html).not.toContain("data-hotkey-hint")
  })
})

describe("DropdownItem busy", () => {
  /** Attributes of the item's own tag: the first `<a>` or `<button>` in the markup. */
  const itemTag = /<(?:a|button)\b[^>]*>/

  it("marks a busy button item busy, unavailable and menu-keeping, without disabling it, a spinner before its unchanged label", () => {
    const html = render(
      <DropdownItem busy hotkey="shift+s" onClick={() => {}}>Sign out</DropdownItem>,
    )

    expect(attrOf(html, itemTag, "aria-busy")).toBe("true")
    expect(attrOf(html, itemTag, "aria-disabled")).toBe("true")
    expect(attrOf(html, itemTag, "role")).toBe("menuitem")
    expect(html).toMatch(/<button(?![^>]*\sdisabled[\s=>])[^>]*\sdata-keep-open[\s=>]/)
    expect(html).toMatch(/<button[^>]*><svg[^>]*class="[^"]*\banimate-spin\b[^"]*"[^>]*>/)
    expect(html).toMatch(/<\/svg>Sign out<span aria-hidden="true" data-hotkey-hint/)
  })

  it("marks a busy link item the same way and keeps its href", () => {
    const html = render(<DropdownItem busy href="/sign-out">Sign out</DropdownItem>)

    expect(attrOf(html, itemTag, "href")).toBe("/sign-out")
    expect(attrOf(html, itemTag, "aria-busy")).toBe("true")
    expect(attrOf(html, itemTag, "aria-disabled")).toBe("true")
    expect(html).toMatch(/<a[^>]*\sdata-keep-open[\s=>]/)
    expect(html).toMatch(/<a[^>]*><svg[^>]*animate-spin[^>]*>.*<\/svg>Sign out<\/a>/)
  })

  it("keeps a busy submit item a submit button, busy and not disabled", () => {
    const html = render(<DropdownItem busy type="submit">Sign out</DropdownItem>)

    expect(attrOf(html, itemTag, "type")).toBe("submit")
    expect(attrOf(html, itemTag, "aria-busy")).toBe("true")
    expect(attrOf(html, itemTag, "aria-disabled")).toBe("true")
    expect(html).not.toMatch(/\sdisabled[\s=>]/)
  })

  it("puts the spinner in place of a busy choice's check or box, keeping its role and aria-checked", () => {
    const radio = render(<DropdownItem busy checked>Family</DropdownItem>)
    const box = render(<DropdownItem busy checked multiple>Design</DropdownItem>)

    expect(attrOf(radio, itemTag, "role")).toBe("menuitemradio")
    expect(attrOf(radio, itemTag, "aria-checked")).toBe("true")
    expect(radio.match(/<svg/g)?.length).toBe(1)
    expect(radio).toMatch(/<button[^>]*><svg[^>]*animate-spin[^>]*>.*<\/svg>Family<\/button>/)
    expect(attrOf(box, itemTag, "role")).toBe("menuitemcheckbox")
    expect(attrOf(box, itemTag, "aria-checked")).toBe("true")
    expect(box).not.toContain("bg-selected")
    expect(box).toMatch(/<button[^>]*><svg[^>]*animate-spin[^>]*>.*<\/svg>Design<\/button>/)
  })

  it("draws no busy mark on an idle item, which closes the menu as before", () => {
    for (
      const html of [
        render(<DropdownItem busy={false} onClick={() => {}}>Sign out</DropdownItem>),
        render(<DropdownItem href="/sign-out">Sign out</DropdownItem>),
        render(<DropdownItem type="submit">Sign out</DropdownItem>),
        render(<DropdownItem checked>Family</DropdownItem>),
      ]
    ) {
      expect(html).not.toContain("aria-busy")
      expect(html).not.toContain("aria-disabled")
      expect(html).not.toContain("animate-spin")
      expect(html).not.toContain("data-keep-open")
    }
  })
})

describe("nextMenuIndex", () => {
  it("moves down one item and wraps past the last", () => {
    expect(nextMenuIndex("ArrowDown", 0, 3)).toBe(1)
    expect(nextMenuIndex("ArrowDown", 2, 3)).toBe(0)
  })

  it("moves up one item and wraps past the first", () => {
    expect(nextMenuIndex("ArrowUp", 2, 3)).toBe(1)
    expect(nextMenuIndex("ArrowUp", 0, 3)).toBe(2)
  })

  it("jumps to the first and the last item", () => {
    expect(nextMenuIndex("Home", 2, 3)).toBe(0)
    expect(nextMenuIndex("End", 0, 3)).toBe(2)
  })

  it("answers both arrows when nothing in the menu has focus yet", () => {
    expect(nextMenuIndex("ArrowDown", -1, 3)).toBe(0)
    expect(nextMenuIndex("ArrowUp", -1, 3)).toBe(2)
  })

  it("leaves a key the menu does not own to the page", () => {
    expect(nextMenuIndex("Escape", 0, 3)).toBeUndefined()
    expect(nextMenuIndex("Tab", 0, 3)).toBeUndefined()
    expect(nextMenuIndex("a", 0, 3)).toBeUndefined()
  })

  it("has nowhere to move in an empty menu", () => {
    expect(nextMenuIndex("ArrowDown", -1, 0)).toBeUndefined()
    expect(nextMenuIndex("Home", -1, 0)).toBeUndefined()
  })
})

describe("dropdownOpensUp", () => {
  it("opens down when the panel fits below the trigger", () => {
    expect(dropdownOpensUp({ top: 100, bottom: 140 }, 200, 800)).toBe(false)
  })

  it("opens up when the panel does not fit below but fits above", () => {
    expect(dropdownOpensUp({ top: 700, bottom: 740 }, 200, 800)).toBe(true)
  })

  it("counts the gap between trigger and panel as space the panel needs", () => {
    expect(dropdownOpensUp({ top: 548, bottom: 592 }, 200, 800)).toBe(false)
    expect(dropdownOpensUp({ top: 549, bottom: 593 }, 200, 800)).toBe(true)
  })

  it("stays down when the panel fits neither way but below is roomier", () => {
    expect(dropdownOpensUp({ top: 100, bottom: 140 }, 900, 800)).toBe(false)
  })

  it("stays down when the panel fits neither way, though above is roomier, rather than running off the top", () => {
    expect(dropdownOpensUp({ top: 200, bottom: 232 }, 330, 400)).toBe(false)
    expect(dropdownOpensUp({ top: 500, bottom: 540 }, 900, 800)).toBe(false)
  })

  it("flips up only once the panel and its gap fit above", () => {
    expect(dropdownOpensUp({ top: 337, bottom: 369 }, 330, 400)).toBe(false)
    expect(dropdownOpensUp({ top: 338, bottom: 370 }, 330, 400)).toBe(true)
  })

  it("flips up when the unobstructed bottom is reduced by a fixed bottom bar", () => {
    expect(dropdownOpensUp({ top: 636, bottom: 680 }, 140, 844)).toBe(false)
    expect(dropdownOpensUp({ top: 636, bottom: 680 }, 140, 747)).toBe(true)
  })
})

describe("parseScrollPadding", () => {
  it("resolves pixel, percentage, auto, empty, negative, and invalid values", () => {
    expect(parseScrollPadding("auto", 844)).toBe(0)
    expect(parseScrollPadding("", 844)).toBe(0)
    expect(parseScrollPadding("0px", 844)).toBe(0)
    expect(parseScrollPadding("97px", 844)).toBe(97)
    expect(parseScrollPadding("10%", 800)).toBe(80)
    expect(parseScrollPadding("-20px", 844)).toBe(0)
    expect(parseScrollPadding("invalid", 844)).toBe(0)
  })
})

describe("viewportBottom", () => {
  function withComputedScrollPadding(scrollPaddingBottom: string, run: () => void): void {
    const previous = globalThis.getComputedStyle
    globalThis.getComputedStyle = () => ({ scrollPaddingBottom }) as CSSStyleDeclaration
    try {
      run()
    } finally {
      globalThis.getComputedStyle = previous
    }
  }

  it("returns clientHeight when scroll-padding-bottom is unset or auto", () => {
    withComputedScrollPadding("auto", () => {
      const page = { clientHeight: 844 } as HTMLElement
      expect(viewportBottom(page)).toBe(844)
    })
  })

  it("returns clientHeight when getComputedStyle is absent", () => {
    const previous = globalThis.getComputedStyle // Minimal DOM stubs (such as unit tests without a browser) omit getComputedStyle.
    ;(globalThis as { getComputedStyle?: typeof getComputedStyle }).getComputedStyle = undefined
    try {
      const page = { clientHeight: 844 } as HTMLElement
      expect(viewportBottom(page)).toBe(844)
    } finally {
      globalThis.getComputedStyle = previous
    }
  })

  it("subtracts pixel and percentage scroll-padding-bottom and clamps at 0", () => {
    withComputedScrollPadding("97px", () => {
      const page = { clientHeight: 844 } as HTMLElement
      expect(viewportBottom(page)).toBe(747)
    })
    withComputedScrollPadding("10%", () => {
      const page = { clientHeight: 800 } as HTMLElement
      expect(viewportBottom(page)).toBe(720)
    })
    withComputedScrollPadding("1000px", () => {
      const page = { clientHeight: 844 } as HTMLElement
      expect(viewportBottom(page)).toBe(0)
    })
  })
})

describe("dropdownShiftX", () => {
  const rows: {
    case: string
    panel: { left: number; right: number }
    width: number
    dx: number
  }[] = [
    {
      case: "leaves a panel that fits where it is",
      panel: { left: 100, right: 200 },
      width: 320,
      dx: 0,
    },
    {
      case: "leaves a panel touching both edges, as a phone sheet",
      panel: { left: 0, right: 390 },
      width: 390,
      dx: 0,
    },
    {
      case: "leaves a panel touching the right edge",
      panel: { left: 220, right: 320 },
      width: 320,
      dx: 0,
    },
    {
      case: "moves a panel past the right edge left, to 16 px from it",
      panel: { left: 250, right: 400 },
      width: 320,
      dx: -96,
    },
    {
      case: "moves a panel past the left edge right, to 16 px from it",
      panel: { left: -50, right: 100 },
      width: 320,
      dx: 66,
    },
    {
      case: "keeps the left edge 16 px in when a right-overflowing panel is too wide",
      panel: { left: 100, right: 400 },
      width: 320,
      dx: -84,
    },
    {
      case: "keeps the left edge 16 px in when the panel overflows both edges",
      panel: { left: -10, right: 400 },
      width: 320,
      dx: 26,
    },
    {
      case: "keeps the left edge 16 px in on a window narrower than both gutters",
      panel: { left: 0, right: 40 },
      width: 20,
      dx: 16,
    },
  ]
  for (const row of rows) {
    it(row.case, () => {
      expect(dropdownShiftX(row.panel, row.width)).toBe(row.dx)
    })
  }
})

/** Render `item` to a string and return the click handler Preact gave its `<a>`. */
function anchorClick(item: JSX.Element): (event: LinkClickEvent) => void {
  let onClick: ((event: LinkClickEvent) => void) | undefined
  const previous = options.vnode
  options.vnode = (vnode) => {
    if (vnode.type === "a") onClick = (vnode.props as JSX.AnchorHTMLAttributes).onClick as never
    previous?.(vnode)
  }
  try {
    render(item)
  } finally {
    options.vnode = previous
  }
  if (!onClick) throw new Error("the item rendered no <a> with an onClick")
  return onClick
}

/** A plain click, with a `preventDefault` that records itself. */
function plainClick(): LinkClickEvent & { cancelled: boolean } {
  const event = {
    button: 0,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
    cancelled: false,
    preventDefault() {
      event.cancelled = true
      event.defaultPrevented = true
    },
  }
  return event
}

describe("DropdownItem newTab", () => {
  onAppPage()

  it("opens a link in a new tab without handing the opener over, and says so to a screen reader", () => {
    const html = render(<DropdownItem href="https://jsr.io/x" newTab>Docs</DropdownItem>)

    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener"')
    expect(html).toContain('<span class="sr-only"> (opens in a new tab)</span>')
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/)
  })

  it("draws the icon and the hidden words after the text", () => {
    const html = render(<DropdownItem href="/a" newTab>Docs</DropdownItem>)

    expect(html.indexOf("Docs")).toBeLessThan(html.indexOf("<svg"))
    expect(html.indexOf("<svg")).toBeLessThan(html.indexOf("sr-only"))
  })

  it("leaves a link that is not newTab in its own tab", () => {
    const html = render(<DropdownItem href="/a">Docs</DropdownItem>)

    expect(html).not.toContain("target=")
    expect(html).not.toContain("rel=")
    expect(html).not.toContain("sr-only")
    expect(html).not.toContain("<svg")
  })

  it("ignores newTab on a button", () => {
    const html = render(<DropdownItem newTab>Docs</DropdownItem>)

    expect(html).toContain("<button")
    expect(html).not.toContain("target=")
    expect(html).not.toContain("sr-only")
  })

  it("takes the words a screen reader hears from labels.newTab", () => {
    const html = render(
      <DropdownItem href="/a" newTab labels={{ newTab: "(ouvre un nouvel onglet)" }}>
        Docs
      </DropdownItem>,
    )

    expect(html).toContain("(ouvre un nouvel onglet)")
    expect(html).not.toContain("(opens in a new tab)")
  })

  it("never routes a plain click through navigate, and leaves the click to the browser", () => {
    const calls: string[] = []
    const event = plainClick()

    anchorClick(
      <DropdownItem href="/a" newTab navigate={(href) => calls.push(href)}>Docs</DropdownItem>,
    )(event)

    expect(calls).toEqual([])
    expect(event.cancelled).toBe(false)
  })

  it("still routes a plain click on a same-tab link through navigate", () => {
    const calls: string[] = []

    anchorClick(
      <DropdownItem href="/a" navigate={(href) => calls.push(href)}>Docs</DropdownItem>,
    )(plainClick())

    expect(calls).toEqual(["/a"])
  })

  it("cancels a click on a busy newTab link, so no tab opens", () => {
    const event = plainClick()

    anchorClick(<DropdownItem href="/a" newTab busy>Docs</DropdownItem>)(event)

    expect(event.cancelled).toBe(true)
  })
})

describe("dropdownKeyAction", () => {
  it("closes on plain Escape and navigates on plain movement keys", () => {
    expect(dropdownKeyAction({ key: "Escape" }, false)).toBe("close")
    for (const key of ["ArrowDown", "ArrowUp", "Home", "End"]) {
      expect(dropdownKeyAction({ key }, false)).toBe("navigate")
    }
  })

  it("leaves Home and End alone inside a header field", () => {
    expect(dropdownKeyAction({ key: "Home" }, true)).toBeUndefined()
    expect(dropdownKeyAction({ key: "End" }, true)).toBeUndefined()
    expect(dropdownKeyAction({ key: "ArrowDown" }, true)).toBe("navigate")
  })

  it("ignores Escape and navigation keys while an input method is composing", () => {
    for (const key of ["Escape", "ArrowDown", "ArrowUp", "Home", "End"]) {
      expect(dropdownKeyAction({ key, isComposing: true }, false)).toBeUndefined()
      expect(dropdownKeyAction({ key, isComposing: false, keyCode: 229 }, false)).toBeUndefined()
    }
  })
})
