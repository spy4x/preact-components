import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { type LinkChipOption, LinkChips } from "./link-chips.tsx"
import { ToggleChips } from "./toggle-chips.tsx"

/** Each link's opening tag, in the order of the chips. */
function links(html: string): string[] {
  return html.match(/<a [^>]*>/g) ?? []
}

/** The classes of one opening tag. */
function classesOf(tag: string): string[] {
  return tag.match(/\sclass="([^"]*)"/)?.[1]?.split(" ") ?? []
}

/** The classes of the element that holds the chips: the row that scrolls or wraps. */
function rowClasses(html: string): string[] {
  return classesOf(html.match(/<ul [^>]*>/)?.[0] ?? "")
}

const topics: LinkChipOption[] = [
  { href: "/blog", label: "All", count: 24 },
  { href: "/blog/topics/ai-and-mcp", label: "AI and MCP", count: 9, current: true },
  { href: "/blog?topic=Deno&x=1", label: "Deno", count: 1 },
  { href: "/blog/topics/empty", label: "Empty", count: 0 },
  { href: "/blog/topics/uncounted", label: "Uncounted" },
]

const posts = (n: number): string => n === 1 ? " post" : " posts"

describe("LinkChips", () => {
  it("renders a named nav whose chips are links", () => {
    const html = render(<LinkChips ariaLabel="Topics" options={topics} />)

    expect(html).toMatch(/^<nav aria-label="Topics"/)
    expect(links(html).length).toBe(5)
    expect(links(html)[1]).toContain(`href="/blog/topics/ai-and-mcp"`)
  })

  it("marks the current chip with aria-current, the pressed fill and semibold, and every other with aria-current false", () => {
    const html = render(<LinkChips ariaLabel="Topics" options={topics} />)
    const tags = links(html)
    const pressed = classesOf(
      render(
        <ToggleChips options={[{ value: "a", label: "a" }]} value={["a"]} onChange={() => {}} />,
      )
        .match(/<button[^>]*>/)![0],
    )
    const unpressed = classesOf(
      render(<ToggleChips options={[{ value: "a", label: "a" }]} value={[]} onChange={() => {}} />)
        .match(/<button[^>]*>/)![0],
    )

    // ToggleChips' own layout, which lays its check over the chip and narrows it on a phone, is
    // not LinkChips': a link chip keeps the shared chip's `px-3`.
    const own = ["relative", "justify-center", "min-w-11", "px-2", "sm:ps-3", "sm:pe-4"]
    const shared = (classes: string[]) =>
      [...classes.filter((name) => !own.includes(name)), "px-3"].sort()

    expect(tags[1]).toContain(`aria-current="page"`)
    // Semibold replaces the badge's medium weight; every other pressed class stays.
    expect(classesOf(tags[1]).sort()).toEqual(
      shared([...pressed.filter((name) => name !== "font-medium"), "font-semibold"]),
    )
    for (const tag of [tags[0], ...tags.slice(2)]) {
      expect(tag).toContain(`aria-current="false"`)
      expect(classesOf(tag).sort()).toEqual(shared(unpressed))
    }
  })

  it("shows a count after the label, muted in tabular figures, then the hidden unit chosen from the number", () => {
    const html = render(<LinkChips ariaLabel="Topics" options={topics} countUnit={posts} />)

    expect(html).toContain(
      `>AI and MCP <span class="tabular-nums">9</span><span class="sr-only"> posts</span></a>`,
    )
    expect(html).toContain(
      `>All <span class="tabular-nums text-muted">24</span><span class="sr-only"> posts</span></a>`,
    )
    expect(html).toContain(`<span class="sr-only"> post</span>`)
  })

  it("shows a count of 0 and nothing for a chip without a count", () => {
    const html = render(<LinkChips ariaLabel="Topics" options={topics} countUnit={posts} />)

    expect(html).toContain(
      `>Empty <span class="tabular-nums text-muted">0</span><span class="sr-only"> posts</span></a>`,
    )
    expect(html).toMatch(/>Uncounted<\/a>/)
  })

  it("adds no hidden text without countUnit", () => {
    const html = render(<LinkChips ariaLabel="Topics" options={topics} />)

    expect(html).not.toContain("sr-only")
    expect(html).toContain(`>Deno <span class="tabular-nums text-muted">1</span></a>`)
  })

  it("draws each chip 44 px tall below 640 px and at ToggleChips' size from 640 px", () => {
    const tags = links(render(<LinkChips ariaLabel="Topics" options={topics} />))

    for (const tag of tags) {
      expect(classesOf(tag)).toEqual(expect.arrayContaining(["min-h-11", "sm:min-h-8", "px-3"]))
    }
  })

  it("keeps the row on one line below 640 px, scrolling inside itself with a CSS fade on the inline-end edge, and wraps from 640 px", () => {
    const classes = rowClasses(render(<LinkChips ariaLabel="Topics" options={topics} />))

    expect(classes).toEqual(expect.arrayContaining([
      "flex-nowrap",
      "overflow-x-auto",
      "py-1",
      "pe-12",
      "max-sm:ltr:[mask-image:linear-gradient(to_left,transparent,#000_2rem)]",
      "max-sm:rtl:[mask-image:linear-gradient(to_right,transparent,#000_2rem)]",
      "sm:flex-wrap",
    ]))
    expect(classes).not.toContain("flex-wrap")
  })

  it("clips the hidden units inside the row and marks it for progressive enhancement with no inline script", () => {
    const html = render(<LinkChips ariaLabel="Topics" options={topics} />)
    const classes = rowClasses(html)

    // `sr-only` is absolute: without a positioned row it escapes the scroller and widens the page.
    expect(classes).toContain("relative")
    expect(classes).toEqual(expect.arrayContaining(["scroll-ps-1", "scroll-pe-12"]))
    expect(html).toContain("<ul data-link-chips")
    expect(html).not.toContain("<script")
  })

  it("renders hrefs as given, escaped, and labels in the caller's case", () => {
    const html = render(
      <LinkChips
        ariaLabel="Topics"
        options={[...topics, { href: `/x?a="b"`, label: "iOS" }]}
      />,
    )

    expect(html).toContain(`href="/blog?topic=Deno&amp;x=1"`)
    expect(html).toContain(`href="/x?a=&quot;b&quot;"`)
    expect(html).toMatch(/>iOS<\/a>/)
  })
})
