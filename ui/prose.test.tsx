import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { IconCheck, IconCopy, IconXMark } from "@spy4x/preact-icons"
import { render } from "preact-render-to-string"
import { Prose } from "./prose.tsx"

/** The theme's stylesheet, which holds `.pc-prose`. Read-only. */
const presetCss = await Deno.readTextFile(new URL("../theme/preset.css", import.meta.url))

/** The body of the `pc-prose` utility, up to the next top-level rule. */
const proseCss = /@utility pc-prose \{([\s\S]*?)\n\}/.exec(presetCss)?.[1] ?? ""

describe("Prose with several headings before tables", () => {
  it("names each table's region by the heading right before it, not the first heading", () => {
    const table = "<table><tr><td>A</td></tr></table>"
    const html = render(
      <Prose html={`<h2 id="limits">Limits</h2>${table}<h2 id="prices">Prices</h2>${table}`} />,
    )
    const names = [...html.matchAll(/role="region" tabindex="0" aria-labelledby="([^"]+)"/g)]
      .map(([, id]) => id)
    expect(names).toEqual(["limits", "prices"])
  })
})

describe("Prose", () => {
  it("renders the article HTML it is given inside one wrapper with the prose class", () => {
    const html = render(<Prose html='<h2 id="why">Why</h2><p>Because.</p>' />)
    expect(html).toBe('<div class="pc-prose" data-prose><h2 id="why">Why</h2><p>Because.</p></div>')
  })

  it("renders children when no html is given, in an article when asked", () => {
    const html = render(
      <Prose as="article" class="mx-auto">
        <p>Hello</p>
      </Prose>,
    )
    expect(html).toBe('<article class="pc-prose mx-auto" data-prose><p>Hello</p></article>')
  })

  it("styles every element a Markdown renderer emits, from the theme's tokens", () => {
    expect(proseCss).toContain("max-w-2xl")
    for (
      const selector of [
        ":where(h2)",
        ":where(h3)",
        ":where(h4)",
        ":where(ul)",
        ":where(ol)",
        ":where(a)",
        ":where(a:focus-visible)",
        ":where(:not(pre) > code)",
        ":where(pre)",
        ":where(blockquote)",
        ":where(table)",
        ":where(th, td)",
        ":where(img, video)",
        ":where(hr)",
      ]
    ) expect(proseCss).toContain(`& ${selector} {`)
    expect(proseCss).not.toMatch(/(?:text|bg|border)-(?:gray|slate|zinc|neutral|black|white)\b/)
    // Only the copy button's dark hover override uses `dark:`; every other rule flips via tokens.
    const withoutCopyDark = proseCss.replace(
      /(& \[data-prose-copy\] \{[^}]*)\bdark:hover:bg-hover(?=\s|;)/,
      "$1",
    )
    expect(withoutCopyDark).not.toContain("dark:")
  })

  it("scrolls a long code line inside its block, which is a Tab stop, instead of wrapping it", () => {
    const pre = /& :where\(pre\) \{([^}]*)\}/.exec(proseCss)?.[1] ?? ""
    expect(pre).toContain("overflow-x-auto")
    expect(pre).toContain("whitespace-pre;")
    expect(pre).not.toContain("wrap")
    expect(proseCss).toContain("& :where(pre:focus-visible) {")
    const html = render(<Prose html="<pre><code>deno task check</code></pre>" />)
    expect(html).toContain('<pre dir="ltr" tabindex="0"><code>deno task check</code></pre>')
    // A block that is a Tab stop already, as a highlighter draws it, keeps its own.
    expect(render(<Prose html='<pre class="shiki" tabindex="-1"><code>x</code></pre>' />))
      .toContain('<pre class="shiki" tabindex="-1" dir="ltr"><code>x</code></pre>')
  })

  it("lays a code block out left to right on a right-to-left page, unless it names its own dir", () => {
    const html = render(
      <div dir="rtl">
        <Prose html="<p>نص</p><pre><code>const a = f(b)</code></pre>" />
      </div>,
    )
    expect(html).toContain('<pre dir="ltr" tabindex="0"><code>const a = f(b)</code></pre>')
    expect(render(<Prose html='<pre dir="rtl"><code>x</code></pre>' />))
      .toContain('<pre dir="rtl" tabindex="0"><code>x</code></pre>')
  })

  it("lays inline code out left to right unless it names its own dir, and leaves a block's code to its block", () => {
    const html = render(
      <Prose
        html={`<p>ثبّت <code>@spy4x/billing</code> ثم <code class="x" dir="auto">POST /api/call/&lt;name&gt;</code></p><pre><code>deno task check</code></pre>`}
      />,
    )
    expect(html).toContain('<code dir="ltr">@spy4x/<wbr class="sm:hidden">billing</code>')
    expect(html).toContain('<code class="x" dir="auto">POST')
    expect(html).toContain('<pre dir="ltr" tabindex="0"><code>deno task check</code></pre>')
    expect(render(<Prose html={`<p><codex>x</codex></p>`} />)).toContain(`<codex>x</codex>`)
  })

  it("offers inline code breaks only on phones in tables and anchored headings", () => {
    const html = render(
      <Prose
        anchors
        html={`<h2 id="path"><code title="a > b">jobs/run.test.ts</code></h2>
<table><tr><td><code dir="auto">JOB_KEEP_DAYS</code></td></tr></table>`}
      />,
    )
    const br = '<wbr class="sm:hidden">'
    expect(html).toContain(
      `<code title="a &gt; b" dir="ltr">jobs/${br}run.${br}test.${br}ts</code>`,
    )
    expect(html).toContain(`<code dir="auto">JOB_${br}KEEP_${br}DAYS</code>`)
  })

  it("keeps markup, existing breaks, empty code, entities and block code intact", () => {
    for (const text of ["a_b<em>c.d</em>", "a_<wbr>b_c", "", "&lt;a&amp;b&gt;", "a_ b/ c."]) {
      expect(render(<Prose html={`<code>${text}</code>`} />))
        .toContain(`<code dir="ltr">${text}</code>`)
    }
    expect(render(<Prose html="<pre><code>a_b/c.d</code></pre>" />))
      .toContain("<code>a_b/c.d</code>")
  })

  it("draws no copy button without copyCode", () => {
    const html = render(<Prose html="<pre><code>deno task check</code></pre>" />)
    expect(html).not.toContain("data-prose-copy")
    expect(html).not.toContain("<button")
  })

  it("renders each code block's copy button hidden, named, with its words and a live region", () => {
    const html = render(
      <Prose
        html='<pre><code>a</code></pre><p>x</p><pre class="b"><code>b</code></pre>'
        copyCode
        labels={{ copy: 'Copy "code"', copied: "Done", copyFailed: "No luck" }}
      />,
    )
    const blocks = [...html.matchAll(/<div data-prose-code="">([\s\S]*?)<\/div>/g)]
    expect(blocks.length).toBe(2)
    for (const [, block] of blocks) {
      expect(block).toMatch(/^<pre[^>]* tabindex="0">[\s\S]*<\/pre><button /)
      expect(block).toContain(
        '<button type="button" data-prose-copy="" hidden aria-label="Copy &quot;code&quot;" ' +
          'title="Copy &quot;code&quot;" data-copied="Done" data-failed="No luck">',
      )
      // A clipboard, a checkmark and a cross, in the order the stylesheet picks them by.
      expect(block.match(/<svg /g)?.length).toBe(3)
      expect(block).toMatch(
        /<\/button><span data-prose-copy-status="" role="status" aria-live="polite"><\/span>$/,
      )
    }
    // Without JavaScript the stylesheet keeps the hidden button out, even past a reset.
    expect(proseCss).toContain("& [data-prose-copy][hidden] {")
    expect(proseCss).toMatch(/& \[data-prose-copy-status\] \{\s*@apply sr-only;/)
  })

  it("draws the copy button's three glyphs as preact-render-to-string renders the icons", () => {
    const html = render(<Prose html="<pre><code>a</code></pre>" copyCode />)
    const glyphs = render(
      <>
        <IconCopy class="size-4" />
        <IconCheck class="size-4" />
        <IconXMark class="size-4" />
      </>,
    )
    expect(/<button [^>]*>([\s\S]*?)<\/button>/.exec(html)?.[1]).toBe(glyphs)
  })

  it("gives the copy button a focus ring and the English words by default", () => {
    const html = render(<Prose html="<pre><code>a</code></pre>" copyCode />)
    expect(html).toContain('aria-label="Copy" title="Copy" data-copied="Copied"')
    expect(html).toContain(`data-failed="Couldn't copy"`)
    const focusRule = /& \[data-prose-copy\]:focus-visible \{([^}]*)\}/.exec(proseCss)?.[1] ?? ""
    expect(focusRule).toContain("ring-2 ring-focus")
    expect(focusRule).toContain("ring-inset")
  })

  it("styles the copy button with a phone touch target, theme-aware hover and success colour", () => {
    const copyRule = /\n {2}& \[data-prose-copy\] \{\s*@apply ([^;]*);/.exec(proseCss)?.[1] ?? ""
    const classes = copyRule.split(/\s+/)
    for (
      const utility of [
        "end-1",
        "top-1",
        "size-11",
        "rounded-md",
        "bg-surface",
        "transition-colors",
        "hover:bg-track",
        "dark:hover:bg-hover",
        "sm:end-2",
        "sm:top-2",
        "sm:size-9",
      ]
    ) expect(classes).toContain(utility)
    expect(/& \[data-prose-copy\]\[data-status="copied"\] \{([^}]*)\}/.exec(proseCss)?.[1])
      .toContain("@apply text-success;")
  })

  it("puts each table in a focusable region named by the heading before it", () => {
    const html = render(
      <Prose html='<h2 id="limits">Limits</h2><table><tr><td>A</td></tr></table>' />,
    )
    expect(html).toContain(
      '<div data-prose-table="" role="region" tabindex="0" aria-labelledby="limits"><table><tr><td>A</td></tr></table></div>',
    )
  })

  it("names a table's region with the table label when no heading comes before it", () => {
    const html = render(
      <Prose html="<table><tr><td>A</td></tr></table>" labels={{ table: 'Plans "A"' }} />,
    )
    expect(html).toContain('role="region" tabindex="0" aria-label="Plans &quot;A&quot;"><table>')
  })

  it("adds a link to itself beside each h2 and h3 with an id, outside the heading, when asked", () => {
    const article = '<h2 id="why">Why</h2><p>x</p><h3 id="how">How</h3><h4 id="more">More</h4>'
    const html = render(<Prose html={article} anchors />)
    expect(html).toContain(
      '<div data-prose-heading=""><h2 id="why">Why</h2><a data-prose-anchor="" href="#why" aria-label="Link to this section"><span aria-hidden="true">#</span></a></div>',
    )
    expect(html).toContain('<h3 id="how">How</h3><a data-prose-anchor="" href="#how"')
    expect(html).toContain('<h4 id="more">More</h4>')
    expect(html).not.toContain('href="#more"')
  })

  it("leaves headings alone without anchors, and a heading with no id even with them", () => {
    const article = '<h2 id="why">Why</h2><h2>No id</h2>'
    expect(render(<Prose html={article} />)).not.toContain("data-prose-anchor")
    const html = render(<Prose html={article} anchors />)
    expect(html.match(/data-prose-anchor/g)?.length).toBe(1)
    expect(html).toContain("<h2>No id</h2>")
  })

  it("shows a heading's anchor on hover and on focus, and always where there is no hover", () => {
    expect(proseCss).toContain("& [data-prose-heading]:hover [data-prose-anchor],")
    expect(proseCss).toContain("& [data-prose-anchor]:focus-visible {")
    expect(proseCss).toMatch(
      /@media \(hover: none\) \{\s*& \[data-prose-anchor\] \{\s*@apply opacity-100/,
    )
  })

  it("makes a heading's anchor a 44 px touch target under a coarse pointer, in the line", () => {
    const anchor = /\n {2}& \[data-prose-anchor\] \{\s*@apply ([^;]*);/.exec(proseCss)?.[1] ?? ""
    for (
      const utility of [
        "inline-flex",
        "items-center",
        "justify-center",
        "pointer-coarse:min-h-11",
        "pointer-coarse:min-w-11",
        "pointer-coarse:-my-2",
      ]
    ) expect(anchor.split(/\s+/)).toContain(utility)
  })

  describe("table region names", () => {
    const table = "<table><tr><td>A</td></tr></table>"
    /** The naming attribute of every table region in `article`, in order. */
    const names = (article: string, anchors = false) =>
      [
        ...render(<Prose html={article} anchors={anchors} />).matchAll(
          /<div data-prose-table="" role="region" tabindex="0" (aria-[^>]*)>/g,
        ),
      ].map(([, name]) => name)

    it("takes a heading's id only from its own id attribute, never from data-id", () => {
      expect(names(`<h2 data-id="x" id="real">A</h2>${table}`)).toEqual(['aria-labelledby="real"'])
      const article = `<h2 data-id="x">B</h2>${table}`
      expect(names(article)).toEqual(['aria-label="B"'])
      expect(render(<Prose html={article} anchors />)).not.toContain("data-prose-anchor")
    })

    it("names a table by its caption's cleaned text before any heading", () => {
      const caption = `<caption> Plan <em>"A"</em>\n  &amp; B </caption>`
      expect(names(`<h2 id="limits">Limits</h2><table>${caption}<tr><td>A</td></tr></table>`))
        .toEqual(['aria-label="Plan &quot;A&quot; &amp; B"'])
    })

    it("ignores an empty caption and names the table by its heading", () => {
      expect(names(`<h2 id="limits">Limits</h2><table><caption> <b></b> </caption></table>`))
        .toEqual(['aria-labelledby="limits"'])
    })

    it("names a table inside details by its summary's text when the summary has no heading", () => {
      expect(
        names(
          `<h2 id="limits">Limits</h2><details open><summary> Raw <b>"data"</b> </summary>${table}</details>`,
        ),
      ).toEqual(['aria-label="Raw &quot;data&quot;"'])
    })

    it("names a table by a heading inside its summary, which keeps its anchor", () => {
      const article =
        `<details><summary><h3 id="evidence">Evidence</h3></summary>${table}</details>`
      expect(names(article, true)).toEqual(['aria-labelledby="evidence"'])
      expect(render(<Prose html={article} anchors />)).toContain(
        '<summary><div data-prose-heading=""><h3 id="evidence">Evidence</h3><a data-prose-anchor="" href="#evidence"',
      )
    })

    it("names a table by the nearest heading inside the details body over the summary", () => {
      expect(names(`<details><summary>Evidence</summary><h3>Raw data</h3>${table}</details>`))
        .toEqual(['aria-label="Raw data"'])
    })

    it("names a table by the text of the nearest heading when that heading has no id", () => {
      expect(names(`<h2 id="a">A</h2><h3>Plain <code>"x"</code></h3>${table}`))
        .toEqual(['aria-label="Plain &quot;x&quot;"'])
    })

    it("names a table after a details block by the heading from before the block", () => {
      const article = `<h2 id="limits">Limits</h2><details><summary>Evidence</summary>` +
        `<details><summary>Inner</summary>${table}</details>${table}</details>${table}`
      expect(names(article)).toEqual([
        'aria-label="Inner"',
        'aria-label="Evidence"',
        'aria-labelledby="limits"',
      ])
    })

    it("keeps the outer name for an empty summary and after a stray closing details tag", () => {
      expect(names(`<h2 id="limits">Limits</h2><details><summary> </summary>${table}</details>`))
        .toEqual(['aria-labelledby="limits"'])
      expect(names(`<h2 id="limits">Limits</h2></details>${table}`))
        .toEqual(['aria-labelledby="limits"'])
    })

    it("numbers a repeated region name from the second region on", () => {
      expect(names(`<h2 id="limits">Limits</h2>${table}${table}${table}`)).toEqual([
        'aria-labelledby="limits"',
        'aria-label="Limits 2"',
        'aria-label="Limits 3"',
      ])
      expect(names(`${table}${table}`)).toEqual(['aria-label="Table"', 'aria-label="Table 2"'])
    })
  })

  describe("tag attributes", () => {
    it("escapes a table inside a double-quoted attribute instead of wrapping it", () => {
      const html = render(<Prose html='<p title="<table><tr><td>x</td></tr></table>">ok</p>' />)
      expect(html).toContain(
        '<p title="&lt;table&gt;&lt;tr&gt;&lt;td&gt;x&lt;/td&gt;&lt;/tr&gt;&lt;/table&gt;">ok</p>',
      )
      expect(html).not.toContain("data-prose-table")
    })

    it("escapes inline code and code blocks inside a single-quoted attribute", () => {
      const html = render(
        <Prose
          copyCode
          html="<p title='<code>a_b</code> <pre><code>x</code></pre>'>ok</p>"
        />,
      )
      expect(html).toContain(
        "<p title='&lt;code&gt;a_b&lt;/code&gt; &lt;pre&gt;&lt;code&gt;x&lt;/code&gt;&lt;/pre&gt;'>ok</p>",
      )
      expect(html).not.toContain('dir="ltr"')
      expect(html).not.toContain("<wbr")
      expect(html).not.toContain('tabindex="0"')
      expect(html).not.toContain("data-prose-copy")
    })

    it("escapes heading and details markup inside a quoted attribute before a real table", () => {
      const html = render(
        <Prose
          anchors
          html={`<p title='<h2 id="fake">Fake</h2><details><summary>Fake</summary>'></p><table><tr><td>A</td></tr></table>`}
        />,
      )
      expect(html).toContain(
        `title='&lt;h2 id="fake"&gt;Fake&lt;/h2&gt;&lt;details&gt;&lt;summary&gt;Fake&lt;/summary&gt;'`,
      )
      expect(html).not.toContain("data-prose-anchor")
      expect(html).toContain('role="region" tabindex="0" aria-label="Table"><table>')
    })

    it("leaves the opposite quote untouched while escaping brackets in a quoted attribute", () => {
      const html = render(<Prose html={`<p title="it's <code>x</code>">ok</p>`} />)
      expect(html).toContain(`<p title="it's &lt;code&gt;x&lt;/code&gt;">ok</p>`)
      expect(html).not.toContain('dir="ltr"')
    })

    it("still enhances inline code, code blocks, and tables after quotes in text and unquoted values", () => {
      const html = render(
        <Prose
          copyCode
          html={`<p>1 < 2 and He said "<code>a_b</code>" and '<table><tr><td>1</td></tr></table>' ` +
            `<a href=https://example.com?a="1">ok</a></p><pre><code>x</code></pre>`}
        />,
      )
      expect(html).toContain('<code dir="ltr">a_<wbr class="sm:hidden">b</code>')
      expect(html).toContain("data-prose-table")
      expect(html).toContain('dir="ltr" tabindex="0"')
      expect(html).toContain("data-prose-copy")
      expect(html).toContain("1 < 2")
    })

    it("skips HTML comments containing quotes and tags before enhancing real code", () => {
      const html = render(<Prose html='<!-- <a title="x"> <b c=" --><code>a_b</code>' />)
      expect(html).toContain('<code dir="ltr">a_<wbr class="sm:hidden">b</code>')
    })

    it("handles long unclosed start tags and unclosed quotes cleanly", () => {
      const unclosedTag = "<a".repeat(20_000)
      const unclosedQuote = '<a "'.repeat(20_000)
      expect(render(<Prose html={unclosedTag} />)).toContain(unclosedTag)
      expect(render(<Prose html={unclosedQuote} />)).toContain(unclosedQuote)
    })
  })
})
