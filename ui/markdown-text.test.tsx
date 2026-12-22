import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { MarkdownText } from "./markdown-text.tsx"

/** `text` rendered in block mode, as HTML. */
function block(text: string): string {
  return render(<MarkdownText text={text} />)
}

/** `text` rendered in inline mode, as HTML. */
function inline(text: string): string {
  return render(<MarkdownText text={text} inline />)
}

/** How many times `part` occurs in `html`. */
function count(html: string, part: string): number {
  return html.split(part).length - 1
}

/** The deepest nesting of `<ul>` and `<ol>` in `html`. */
function listDepth(html: string): number {
  let depth = 0
  let deepest = 0
  for (const [tag] of html.matchAll(/<\/?[ou]l\b/g)) {
    depth += tag.startsWith("</") ? -1 : 1
    deepest = Math.max(deepest, depth)
  }
  return deepest
}

/** Fails unless rendering `text` in both modes takes less than `limit` milliseconds each. */
function expectFast(text: string, limit = 500) {
  for (const mode of [block, inline]) {
    const started = performance.now()
    mode(text)
    expect(performance.now() - started).toBeLessThan(limit)
  }
}

describe("MarkdownText", () => {
  it("turns double stars into strong text", () => {
    expect(block("**bold**")).toContain("<strong>bold</strong>")
    expect(block("__bold__")).toContain("<strong>bold</strong>")
  })

  it("turns single stars and underscores into emphasis", () => {
    expect(block("*it*")).toContain("<em>it</em>")
    expect(block("_it_")).toContain("<em>it</em>")
  })

  it("nests one level of emphasis inside strong text and the other way round", () => {
    expect(block("**bold *and italic***")).toContain("<strong>bold <em>and italic</em></strong>")
    expect(block("*it **and bold***")).toContain("<em>it <strong>and bold</strong></em>")
  })

  it("renders a code span as escaped code that reads left to right", () => {
    const html = block("`a<b`")
    expect(html).toMatch(/<code dir="ltr" class="[^"]*font-mono[^"]*">a&lt;b<\/code>/)
  })

  it("leaves markers inside a code span unparsed", () => {
    expect(block("`**x**`")).toContain(">**x**</code>")
  })

  it("renders bullet lines as one list with an item each", () => {
    const html = block("- a\n- b")
    expect(count(html, "<ul")).toBe(1)
    expect(count(html, "<li")).toBe(2)
    expect(html).toContain("list-disc")
  })

  it("accepts star and plus as bullet markers", () => {
    expect(count(block("* a\n+ b"), "<li")).toBe(2)
  })

  it("renders numbered lines as an ordered list that keeps its first number", () => {
    const first = block("1. a\n2. b")
    expect(count(first, "<ol")).toBe(1)
    expect(count(first, "<li")).toBe(2)
    expect(first).not.toContain("start=")
    expect(first).toContain("list-decimal")
    expect(block("3) a")).toContain('start="3"')
  })

  it("nests a list under the item before it when indented", () => {
    const html = block("- a\n  - b")
    expect(html).toMatch(/<ul[^>]*><li[^>]*>a<ul[^>]*><li[^>]*>b<\/li><\/ul><\/li><\/ul>/)
  })

  it("nests lists three levels deep at most and joins deeper lines to the third", () => {
    const html = block("- 1\n  - 2\n    - 3\n      - 4\n        - 5")
    expect(listDepth(html)).toBe(3)
    expect(count(html, "<li")).toBe(5)
  })

  it("joins an indented line with no marker to the item above it", () => {
    const html = block("- a\n  more\n- b")
    expect(count(html, "<li")).toBe(2)
    expect(html).toContain("a<br/>more")
  })

  it("keeps a list together across a blank line between its items", () => {
    expect(count(block("1. a\n\n2. b"), "<ol")).toBe(1)
  })

  it("keeps a line break inside a paragraph and splits paragraphs at a blank line", () => {
    expect(block("a\nb")).toContain('<p dir="auto">a<br/>b</p>')
    expect(count(block("a\n\nb"), "<p")).toBe(2)
  })

  it("renders a fenced block verbatim and escaped inside pre and code", () => {
    const html = block("```ts\n**x** <b>\n  y\n```\nafter")
    expect(html).toMatch(/<pre[^>]*dir="ltr"[^>]*><code>\*\*x\*\* &lt;b>\n {2}y<\/code><\/pre>/)
    expect(html).toContain("overflow-x-auto")
    expect(html).not.toContain("<b>")
    expect(html).toContain('<p dir="auto">after</p>')
  })

  it("accepts a tilde fence", () => {
    expect(block("~~~\n*a*\n~~~")).toContain("<code>*a*</code>")
  })

  it("runs an unclosed fence to the end of the text", () => {
    expect(block("```\na\n\nb")).toContain("<code>a\n\nb</code>")
  })

  it("reads a backtick line whose info string holds a backtick as paragraph text", () => {
    const html = block("```inline``` then\n\nnext")
    expect(html).not.toContain("<pre")
    expect(html).toMatch(/<p dir="auto"><code [^>]*>inline<\/code> then<\/p>/)
    expect(html).toContain('<p dir="auto">next</p>')
  })

  it("opens a tilde fence even when its info string holds a backtick", () => {
    expect(block("~~~ a`b\nc\n~~~")).toContain("<code>c</code>")
  })

  it("renders a heading line as a semibold paragraph, never a heading element", () => {
    const html = block("## Title")
    expect(html).toMatch(/<p dir="auto" class="font-semibold">Title<\/p>/)
    expect(html).not.toMatch(/<h[1-6]/)
  })

  it("shows a script tag as text and never as an element", () => {
    const html = block("<script>alert(1)</script>")
    expect(html).toContain("&lt;script>alert(1)&lt;/script>")
    expect(html).not.toContain("<script")
  })

  it("shows an image tag as text and never as an element", () => {
    const html = block("<img src=x onerror=alert(1)>")
    expect(html).toContain("&lt;img src=x onerror=alert(1)>")
    expect(html).not.toContain("<img")
  })

  it("shows a markdown link as text and never as a link", () => {
    const html = block("[x](javascript:alert(1))")
    expect(html).toContain("[x](javascript:alert(1))")
    expect(html).not.toContain("<a")
  })

  it("leaves underscores inside a word and spaced stars as written", () => {
    expect(block("snake_case_name")).toContain(">snake_case_name<")
    expect(block("2 * 3 * 4")).toContain(">2 * 3 * 4<")
  })

  it("leaves an unmatched marker as written", () => {
    expect(block("**unclosed")).toContain(">**unclosed<")
    expect(block("`unclosed")).toContain(">`unclosed<")
  })

  it("shows a backslash-escaped marker as the marker itself", () => {
    expect(block("\\*not\\*")).toContain(">*not*<")
    expect(block("\\`a\\` \\_b\\_ \\\\")).toContain(">`a` _b_ \\<")
  })

  it("passes plain text runs through renderText and never code", () => {
    const seen: string[] = []
    const html = render(
      <MarkdownText
        text="see **this** and `code`"
        renderText={(text) => {
          seen.push(text)
          return <mark>{text}</mark>
        }}
      />,
    )
    expect(seen).toEqual(["see ", "this", " and "])
    expect(html).toContain("<mark>see </mark><strong><mark>this</mark></strong>")
    expect(html).toContain("<code")
    expect(html).toContain(">code</code>")
  })

  it("renders inline mode as one span with breaks and no blocks", () => {
    const html = inline("- **a**\nb\n\n```\nc\n```")
    expect(html).toMatch(/^<span dir="auto"[^>]*>/)
    expect(html).toContain("<strong>a</strong><br/>b")
    expect(html).not.toMatch(/<(p|ul|ol|li|pre)\b/)
  })

  it("adds the caller's class to the root", () => {
    expect(block("a")).toMatch(/^<div class="[^"]*min-w-0[^"]*wrap-anywhere[^"]*">/)
    expect(render(<MarkdownText text="a" class="text-sm" />)).toMatch(
      /^<div class="[^"]* text-sm">/,
    )
  })

  it("renders an empty root for empty text", () => {
    expect(block("")).toMatch(/^<div class="[^"]*"><\/div>$/)
    expect(inline("")).toMatch(/^<span dir="auto" class="[^"]*"><\/span>$/)
  })

  it("caps nested emphasis so a deep pile of markers renders without overflowing", () => {
    const html = block(`${"*a _a ".repeat(20_000)}x${" a_ a*".repeat(20_000)}`)
    expect(count(html, "<em>")).toBeLessThanOrEqual(3)
  })

  it("renders 100,000 stars quickly", () => expectFast("*".repeat(100_000)))

  it("renders 100,000 backticks quickly", () => expectFast("`".repeat(100_000)))

  it("renders 100,000 characters of unclosed double stars quickly", () => {
    expectFast("**a".repeat(33_334))
  })

  it("renders 100,000 characters of alternating backtick runs quickly", () => {
    expectFast(Array.from({ length: 5_000 }, (_, i) => "`".repeat(i % 20 + 1) + "a").join(""))
  })

  it("renders 100,000 characters of nested list lines quickly", () => {
    const lines: string[] = []
    for (let i = 0, size = 0; size < 100_000; i++) {
      const line = `${"  ".repeat(i % 12)}- `
      lines.push(line)
      size += line.length + 1
    }
    expectFast(lines.join("\n"))
  })
})
