/// <reference lib="deno.unstable" />
// `lint.ts` declares its own slice of Deno's lint types, because a published module may not
// reference the unstable library. This file is not published, so it may, and `deno check` holds
// that slice to Deno's real `Deno.lint.Plugin` through `satisfies` below.
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { assertType, type IsExact } from "@std/testing/types"
import uiText, {
  type DenoLintNode,
  type DenoLintPlugin,
  type DenoLintRuleContext,
  type LintLocation,
  type LintPosition,
  rangeToLoc,
  type UiTextLintNode,
  type UiTextLintPlugin,
  type UiTextRuleContext,
} from "./lint.ts"

const plugin = uiText satisfies Deno.lint.Plugin

/** Each `ui-text/no-literal` finding in `source` (a `.tsx` file), as `message @ flagged text`. */
function flagged(source: string): string[] {
  return Deno.lint.runPlugin(plugin, "screen.tsx", source).map((d) =>
    `${d.message} @ ${source.slice(d.range[0], d.range[1])}`
  )
}

describe("ui-text/no-literal", () => {
  it("is the plugin ui-text, a name deno lint and oxlint accept, with the one rule no-literal", () => {
    expect(plugin.name).toBe("ui-text")
    expect(plugin.name).toMatch(/^[a-z]+(-[a-z]+)*$/)
    expect(uiText.meta).toEqual({ name: "ui-text" })
    expect(Object.keys(plugin.rules)).toEqual(["no-literal"])
  })

  it("exports UiTextLint* as exact aliases of the shared DenoLint* types", () => {
    assertType<IsExact<UiTextLintNode, DenoLintNode>>(true)
    assertType<IsExact<UiTextRuleContext, DenoLintRuleContext>>(true)
    assertType<IsExact<UiTextLintPlugin, DenoLintPlugin>>(true)
    assertType<IsExact<typeof uiText, DenoLintPlugin>>(true)
  })

  it("flags JSX text with a letter in it, in any script", () => {
    expect(flagged(`export const a = <main><h1>Welcome back</h1><i>مرحبا</i></main>`)).toEqual([
      `Text "Welcome back" is not translated @ Welcome back`,
      `Text "مرحبا" is not translated @ مرحبا`,
    ])
  })

  it("flags a string or template literal written as a child", () => {
    expect(flagged(`export const a = (n: number) => <p>{"Saved"}{\`Count \${n}\`}</p>`)).toEqual([
      `Text "Saved" is not translated @ {"Saved"}`,
      `Text "Count" is not translated @ {\`Count \${n}\`}`,
    ])
  })

  it("flags a literal aria-label, title, placeholder, alt and label, on elements and components", () => {
    const source = `export const a = <form>
      <input aria-label="Name" title={"Your name"} placeholder={\`Search\`} />
      <img alt="A cat" />
      <Field label="Email" />
    </form>`
    expect(flagged(source)).toEqual([
      `The aria-label attribute "Name" is not translated @ aria-label="Name"`,
      `The title attribute "Your name" is not translated @ title={"Your name"}`,
      `The placeholder attribute "Search" is not translated @ placeholder={\`Search\`}`,
      `The alt attribute "A cat" is not translated @ alt="A cat"`,
      `The label attribute "Email" is not translated @ label="Email"`,
    ])
  })

  it("leaves other attributes, translated values and text with no letter alone", () => {
    const source = `export const a = (t: (k: string) => string, n: number) => <p
      class="text-sm" data-e2e="total" id="sum" aria-label={t("total")} title={t(\`x\`)} alt="">
      {t("total")} — {n} · 42 % (…) {" "} {"/"} {\`\${n}\`}
    </p>`
    expect(flagged(source)).toEqual([])
  })

  it("accepts a code path and descendant attributes under translate={false}", () => {
    const translate: import("preact").JSX.IntrinsicElements["code"]["translate"] = false
    expect(flagged(`<code translate={${translate}}>src/file.ts</code>`)).toEqual([])
    expect(flagged('<span translate={false}><b title="Key">Enter</b></span>')).toEqual([])
  })

  it("suggests typed JSX and flags true, dynamic and conditional translate values", () => {
    const source = "<><p translate={true}>A</p><p translate={flag}>B</p>" +
      '<p translate={flag ? false : "no"}>C</p></>'
    const findings = Deno.lint.runPlugin(plugin, "screen.tsx", source)
    expect(findings.map((finding) => finding.hint)).toEqual(
      Array(3).fill(expect.stringContaining("translate={false}")),
    )
  })

  for (
    const expression of [
      '"condition" ? "First" : "Second"',
      '"First" + "Second"',
      '"First" ?? "Second"',
      '"First" || "Second"',
      'ok ? t("key") : ("First" + (x ?? ("Second" || "123")))',
    ]
  ) {
    it(`flags visible branches in children and labels for ${expression}`, () => {
      const source = `<p label={${expression}} class={${expression}}>{${expression}}
        {t("key")}{"test" === value}{"guard" && name}</p>`
      expect(flagged(source)).toEqual([
        'The label attribute "First" is not translated @ "First"',
        'The label attribute "Second" is not translated @ "Second"',
        'Text "First" is not translated @ "First"',
        'Text "Second" is not translated @ "Second"',
      ])
    })
  }

  it("leaves text in an element marked translate=no, or inside one, alone", () => {
    const source = `export const a = <p>
      <span translate="no">Seed</span>
      <code translate={"no"}><b>deno task check</b></code>
      <abbr translate="no" title="Hypertext Markup Language">HTML</abbr>
    </p>`
    expect(flagged(source)).toEqual([])
  })

  it("still flags text whose element is marked translate=yes", () => {
    expect(flagged(`export const a = <span translate="yes">Seed</span>`)).toEqual([
      `Text "Seed" is not translated @ Seed`,
    ])
  })

  it("leaves a literal after an ignore comment in JSX braces alone, on its line or the next", () => {
    const source = `export const a = <main>
      {/* deno-lint-ignore ui-text/no-literal */}
      <p>Ignored</p>
      <p>{/* deno-lint-ignore ui-text/no-literal */}Same line</p>
      <hr />
      <p>Two lines down</p>
    </main>`
    expect(flagged(source)).toEqual([`Text "Two lines down" is not translated @ Two lines down`])
  })

  const ignore = "{/* deno-lint-ignore ui-text/no-literal */}"
  const unused = "Unused ui-text/no-literal ignore @ /* deno-lint-ignore ui-text/no-literal */"

  it("ignores only text after an inline comment on its own line", () => {
    expect(flagged(`<p>Before${ignore}After\n<b>Next</b></p>`)).toEqual([
      'Text "Before" is not translated @ Before',
      'Text "Next" is not translated @ Next',
    ])
  })

  it("reports an unused block ignore even before exempt text", () => {
    expect(flagged(`<div>\n${ignore}\n<code translate="no">Key</code></div>`)).toEqual([unused])
  })

  it("reports a duplicate block ignore without suppressing another line", () => {
    expect(flagged(`<p>${ignore}${ignore}One\n<b>Two</b></p>`).sort()).toEqual([
      'Text "Two" is not translated @ Two',
      unused,
    ])
  })

  it("does not take another rule's ignore comment as its own", () => {
    const source = `export const a = <main>
      {/* deno-lint-ignore no-explicit-any */}
      <p>Flagged</p>
    </main>`
    expect(flagged(source)).toEqual([`Text "Flagged" is not translated @ Flagged`])
  })

  it("leaves the code inside style and script elements alone", () => {
    const source = `export const a = <head>
      <style>{\`.a { color: red }\`}</style>
      <script>{"window.ready = true"}</script>
    </head>`
    expect(flagged(source)).toEqual([])
  })

  it("cuts a long text to 40 characters in the message", () => {
    const text = "This sentence is far too long to quote whole in a message"
    expect(flagged(`export const a = <p>${text}</p>`)).toEqual([
      `Text "This sentence is far too long to quote …" is not translated @ ${text}`,
    ])
  })

  it("trims leading and trailing white space from the reported range", () => {
    const source = "export const a = <p>\n  Welcome back  \n</p>"
    const findings = Deno.lint.runPlugin(plugin, "screen.tsx", source)
    const start = source.indexOf("Welcome back")
    expect(findings.map((finding) => finding.range)).toEqual([
      [start, start + "Welcome back".length],
    ])
  })

  it("reports loc matching rangeToLoc for literals, unused ignores and duplicate ignores", () => {
    const ignore = "/* deno-lint-ignore ui-text/no-literal */"
    const source =
      `// 😀\n<p>😀 Hello</p>\n<p>{${ignore}}{${ignore}}Ok</p>\n{${ignore}}\n<code translate="no">x</code>`
    const comments: { type: string; value: string; range: [number, number] }[] = []
    let from = 0
    while ((from = source.indexOf(ignore, from)) !== -1) {
      comments.push({
        type: "Block",
        value: " deno-lint-ignore ui-text/no-literal ",
        range: [from, from + ignore.length],
      })
      from += ignore.length
    }
    const reports: {
      range: [number, number]
      loc?: LintLocation
      message: string
      hint?: string
    }[] = []
    const textNode = (word: string): DenoLintNode => {
      const start = source.indexOf(word)
      return Object.assign(
        { type: "JSXText", range: [start, start + word.length] as [number, number] },
        { value: word },
      )
    }
    const visitor = uiText.rules["no-literal"].create({
      filename: "screen.tsx",
      sourceCode: {
        text: source,
        getAncestors: () => [],
        getAllComments: () => comments,
      },
      report: (finding) => reports.push(finding),
    })
    visitor.JSXText(textNode("Hello"))
    visitor.JSXText(textNode("Ok"))
    visitor["Program:exit"]({ type: "Program", range: [0, source.length] })

    const helloStart = source.indexOf("Hello")
    expect(reports).toHaveLength(3)
    const [duplicate, literal, unusedReport] = reports
    expect(duplicate.message).toBe("Unused ui-text/no-literal ignore")
    expect(duplicate.range).toEqual(comments[1].range)
    expect(duplicate.loc).toEqual(rangeToLoc(source, comments[1].range))
    expect(literal.message).toBe(`Text "Hello" is not translated`)
    expect(literal.range).toEqual([helloStart, helloStart + "Hello".length])
    expect(literal.loc).toEqual({
      start: { line: 2, column: 6 },
      end: { line: 2, column: 11 },
    })
    expect(literal.loc).toEqual(rangeToLoc(source, literal.range))
    expect(unusedReport.message).toBe("Unused ui-text/no-literal ignore")
    expect(unusedReport.range).toEqual(comments[2].range)
    expect(unusedReport.loc).toEqual(rangeToLoc(source, comments[2].range))
  })

  it("reads template literal text from both Deno quasi.cooked and ESTree quasi.value.cooked", () => {
    const checkTemplate = (quasi: Record<string, unknown>) => {
      const source = "<p>{`Count ${n}`}</p>"
      const start = source.indexOf("{")
      const end = source.lastIndexOf("}") + 1
      const reports: { message: string; loc?: LintLocation }[] = []
      const node = {
        type: "JSXExpressionContainer",
        range: [start, end] as [number, number],
        expression: {
          type: "TemplateLiteral",
          range: [start + 1, end - 1] as [number, number],
          quasis: [quasi],
        },
      }
      const visitor = uiText.rules["no-literal"].create({
        filename: "screen.tsx",
        sourceCode: { text: source, getAncestors: () => [], getAllComments: () => [] },
        report: (finding) => reports.push(finding),
      })
      visitor.JSXExpressionContainer(node)
      return reports.map((r) => r.message)
    }

    expect(checkTemplate({ type: "TemplateElement", cooked: "Count " })).toEqual([
      `Text "Count" is not translated`,
    ])
    expect(checkTemplate({ type: "TemplateElement", value: { cooked: "Count " } })).toEqual([
      `Text "Count" is not translated`,
    ])
  })
})

describe("rangeToLoc", () => {
  it("computes 1-based lines and 0-based UTF-16 columns across line endings and emoji", () => {
    const pos = (line: number, column: number): LintPosition => ({ line, column })
    expect(rangeToLoc("hello", [1, 4])).toEqual({ start: pos(1, 1), end: pos(1, 4) })
    expect(rangeToLoc("a\nb\nc", [2, 5])).toEqual({ start: pos(2, 0), end: pos(3, 1) })
    expect(rangeToLoc("a\r\nb\r\nc", [3, 7])).toEqual({ start: pos(2, 0), end: pos(3, 1) })
    expect(rangeToLoc("a\r\nb", [2, 3])).toEqual({ start: pos(1, 2), end: pos(2, 0) })
    expect(rangeToLoc("a\rb\rc", [2, 5])).toEqual({ start: pos(2, 0), end: pos(3, 1) })
    expect(rangeToLoc("a\u2028b\u2029c", [2, 5])).toEqual({ start: pos(2, 0), end: pos(3, 1) })
    expect(rangeToLoc("😀a\n😀b", [2, 7])).toEqual({ start: pos(1, 2), end: pos(2, 3) })
  })

  it("handles empty ranges, EOF offsets and clamps out-of-range or inverted offsets", () => {
    expect(rangeToLoc("ab\ncd", [3, 3])).toEqual({
      start: { line: 2, column: 0 },
      end: { line: 2, column: 0 },
    })
    expect(rangeToLoc("ab\ncd", [5, 5])).toEqual({
      start: { line: 2, column: 2 },
      end: { line: 2, column: 2 },
    })
    expect(rangeToLoc("ab\ncd", [-4, 99])).toEqual({
      start: { line: 1, column: 0 },
      end: { line: 2, column: 2 },
    })
    expect(rangeToLoc("ab\ncd", [4, 2])).toEqual({
      start: { line: 2, column: 1 },
      end: { line: 2, column: 1 },
    })
  })
})
