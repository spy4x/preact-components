/**
 * A `deno lint` and `oxlint` plugin for an app that translates its UI. Its one rule,
 * `ui-text/no-literal`, flags text a person reads or hears that is written into the JSX instead of
 * taken from a translation:
 *
 * - JSX text with a letter in it (`<p>Saved</p>`), and a string or template literal written as a
 *   child (`<p>{"Saved"}</p>`);
 * - a literal `aria-label`, `title`, `placeholder`, `alt` or `label` attribute with a letter in it,
 *   on an element or a component (`<Field label="Email" />`).
 *
 * Both positions also check ternary results and both sides of `+`, `??` and `||`. The rule skips
 * `<style>`, `<script>` and elements marked `translate={false}` or `translate="no"`, including
 * descendants. A `deno-lint-ignore ui-text/no-literal` line comment skips the next line. In JSX,
 * a block comment skips the rest of its line or, on a line by itself, the next line.
 *
 * An app lists `jsr:@spy4x/preact-theme@<version>/lint` under `lint.plugins` in its `deno.json`
 * (or loads this module under `jsPlugins` in `.oxlintrc.json` with `"ui-text/no-literal": "error"`),
 * and starts each file it has yet to translate with a `deno-lint-ignore-file ui-text/no-literal`
 * comment (README → "Untranslated text").
 *
 * The types here describe only the slice of Deno's lint API these rules read: Deno declares the
 * rest in its unstable library, which a published module may not reference. `lint.test.ts` holds
 * the plugin to Deno's own `Deno.lint.Plugin`, and `@spy4x/preact-system/boundary` imports the
 * same types from here.
 *
 * @module
 */

/** The attributes whose literal text the rule flags: each is read or heard by a person. */
export const TRANSLATED_ATTRIBUTES: readonly string[] = [
  "aria-label",
  "title",
  "placeholder",
  "alt",
  "label",
]

/**
 * One node of Deno's lint syntax tree, as much of it as these rules read. Every other field is
 * read by name and narrowed where it is used, so each of Deno's own node types fits this shape.
 */
export interface DenoLintNode {
  /** The node's kind, such as `"Identifier"`, `"ImportDeclaration"` or `"JSXText"`. */
  type: string
  /** Start and end character offsets in the source. */
  range: [number, number]
  /** The node that contains this one, or `undefined` on the root `Program` node. */
  parent?: unknown
}

/** One point in a source file: 1-based line and 0-based UTF-16 code unit column. */
export interface LintPosition {
  /** 1-based line number. */
  line: number
  /** 0-based UTF-16 code unit offset from the start of the line. */
  column: number
}

/** Start and end line/column positions of a lint finding. */
export interface LintLocation {
  /** Position of the first character in the finding. */
  start: LintPosition
  /** Position just after the last character in the finding. */
  end: LintPosition
}

/**
 * Convert a `[start, end]` UTF-16 offset range in `source` into 1-based lines and 0-based UTF-16
 * columns. Treats `\r\n` as a single break alongside `\n`, `\r`, `\u2028` and `\u2029`, and clamps
 * out-of-range or inverted offsets to `[0, source.length]`.
 */
export function rangeToLoc(source: string, range: [number, number]): LintLocation {
  const start = Math.max(0, Math.min(source.length, range[0]))
  const end = Math.max(start, Math.min(source.length, range[1]))
  let line = 1
  let column = 0
  let startPos: LintPosition = { line: 1, column: 0 }
  for (let i = 0; i < end; i++) {
    if (i === start) startPos = { line, column }
    const code = source.charCodeAt(i)
    if (code === 13) {
      if (source.charCodeAt(i + 1) === 10) {
        column++
      } else {
        line++
        column = 0
      }
    } else if (code === 10 || code === 0x2028 || code === 0x2029) {
      line++
      column = 0
    } else {
      column++
    }
  }
  const endPos: LintPosition = { line, column }
  return { start: start === end ? endPos : startPos, end: endPos }
}

/** What a rule gets from Deno's linter: the file, its source and comments, and a way to report. */
export interface DenoLintRuleContext {
  /** Absolute path of the module being linted. */
  filename: string
  /** The file being linted. */
  sourceCode: {
    /** The whole source text. */
    text: string
    /** The nodes that contain `node`, outermost first. */
    getAncestors(node: DenoLintNode): DenoLintNode[]
    /** Every comment in the source, with its kind (`"Line"` or `"Block"`) and text. */
    getAllComments(): { type: string; value: string; range: [number, number] }[]
  }
  /** Record one finding over a range (and optional line/column location) of the source. */
  report(finding: {
    range: [number, number]
    loc?: LintLocation
    message: string
    hint?: string
  }): void
}

/** A Deno lint plugin, typed as far as these rules build one. */
export interface DenoLintPlugin {
  /** The plugin name; a rule's id is `<name>/<rule>`. */
  name: string
  /** Plugin metadata read by ESLint-compatible runners such as oxlint. */
  meta?: { name: string }
  /** Each rule builds its node visitors from the context. */
  rules: Record<string, {
    create(context: DenoLintRuleContext): Record<string, (node: DenoLintNode) => void>
  }>
}

/**
 * One node of Deno's lint syntax tree.
 *
 * @deprecated Use {@link DenoLintNode}.
 */
export type UiTextLintNode = DenoLintNode

/**
 * What a rule gets from Deno's linter.
 *
 * @deprecated Use {@link DenoLintRuleContext}.
 */
export type UiTextRuleContext = DenoLintRuleContext

/**
 * A Deno lint plugin.
 *
 * @deprecated Use {@link DenoLintPlugin}.
 */
export type UiTextLintPlugin = DenoLintPlugin

/** Elements whose text is code a browser runs or applies, never shown to a person. */
const CODE_ELEMENTS = ["style", "script"]

const LETTER = /\p{L}/u

/** A field of a node that this module's types do not declare, or `undefined`. */
function field(node: unknown, name: string): unknown {
  return typeof node === "object" && node !== null
    ? (node as Record<string, unknown>)[name]
    : undefined
}

/**
 * The static text of a string or template literal, the one inside `{…}` included, or `undefined`
 * for any other expression. A template literal's text is its fixed parts, joined by a space.
 */
function literalText(node: unknown): string | undefined {
  const type = field(node, "type")
  if (type === "JSXExpressionContainer") return literalText(field(node, "expression"))
  const value = field(node, "value")
  if (type === "Literal" && typeof value === "string") return value
  const quasis = field(node, "quasis")
  if (type === "TemplateLiteral" && Array.isArray(quasis)) {
    return quasis.map((quasi) =>
      String(field(quasi, "cooked") ?? field(field(quasi, "value"), "cooked") ?? "")
    ).join(" ")
  }
  return undefined
}

/** The name of a JSX attribute, or of an element's tag such as `p` or `Field`; `""` otherwise. */
function nameOf(node: unknown): string {
  const name = field(node, "name")
  return field(name, "type") === "JSXIdentifier" ? String(field(name, "name")) : ""
}

/** Only a static translate marker exempts an element. */
function markedUntranslated(element: DenoLintNode): boolean {
  const attributes = field(field(element, "openingElement"), "attributes")
  return Array.isArray(attributes) &&
    attributes.some((attribute) => {
      if (field(attribute, "type") !== "JSXAttribute" || nameOf(attribute) !== "translate") {
        return false
      }
      const value = field(attribute, "value")
      const expression = field(value, "expression")
      return literalText(value) === "no" ||
        (field(expression, "type") === "Literal" && field(expression, "value") === false)
    })
}

/** Skip marked elements and code, including their descendants. */
function exempt(ancestors: readonly DenoLintNode[]): boolean {
  return ancestors.some((node) =>
    node.type === "JSXElement" &&
    (markedUntranslated(node) ||
      CODE_ELEMENTS.includes(nameOf(field(node, "openingElement"))))
  )
}

/** The flagged text, cut to a readable length for the message. */
function quote(text: string): string {
  const trimmed = text.trim().replace(/\s+/g, " ")
  return trimmed.length > 40 ? `${trimmed.slice(0, 39)}…` : trimmed
}

const HINT =
  `Take the text from the app's translations. For text no language changes (a brand, a ` +
  `code, a key name), put translate={false} on the element.`

/** The text of the comment that lets the literal after it stay. */
const IGNORE = "deno-lint-ignore ui-text/no-literal"

/** `ui-text/no-literal`: flags UI text written into JSX instead of taken from a translation. */
function createNoLiteral(
  context: DenoLintRuleContext,
): Record<string, (node: DenoLintNode) => void> {
  const source = context.sourceCode.text
  // Deno handles line comments. Index block ignores by the newline ending their target line.
  const ignored = new Map<number, { range: [number, number]; used: boolean }>()
  for (const { type, value, range } of context.sourceCode.getAllComments()) {
    if (type !== "Block" || value.trim() !== IGNORE) continue
    const end = source.indexOf("\n", range[1])
    const before = source.slice(source.lastIndexOf("\n", range[0]) + 1, range[0]).trim()
    const after = source.slice(range[1], end === -1 ? source.length : end).trim()
    const standalone = (before === "{" && after === "}") || (!before && !after)
    const target = standalone && end !== -1 ? source.indexOf("\n", end + 1) : end
    if (ignored.has(target)) {
      context.report({
        range,
        loc: rangeToLoc(source, range),
        message: "Unused ui-text/no-literal ignore",
      })
    } else ignored.set(target, { range, used: false })
  }

  /** Report `text` at `node` unless it has no letter, is ignored or sits in an exempt element. */
  function check(node: DenoLintNode, text: string | undefined, where: string): void {
    if (text === undefined || !LETTER.test(text)) return
    const raw = source.slice(node.range[0], node.range[1])
    const start = node.range[0] + (raw.length - raw.trimStart().length)
    const end = node.range[1] - (raw.length - raw.trimEnd().length)
    if (exempt(context.sourceCode.getAncestors(node))) return
    const ignore = ignored.size && ignored.get(source.indexOf("\n", start))
    if (ignore && start >= ignore.range[1]) {
      ignore.used = true
      return
    }
    context.report({
      range: [start, end],
      loc: rangeToLoc(source, [start, end]),
      message: `${where} "${quote(text)}" is not translated`,
      hint: HINT,
    })
  }

  /** Follow only expressions that can contribute literal text to the displayed value. */
  function checkValue(node: DenoLintNode, value: unknown, where: string): void {
    const type = field(value, "type")
    const operator = field(value, "operator")
    const conditional = type === "ConditionalExpression"
    const binary = type === "BinaryExpression" || type === "LogicalExpression"
    if (conditional || (binary && (operator === "+" || operator === "??" || operator === "||"))) {
      for (const key of conditional ? ["consequent", "alternate"] : ["left", "right"]) {
        const child = field(value, key) as DenoLintNode
        checkValue(child, child, where)
      }
    } else {
      check(node, literalText(value), where)
    }
  }

  return {
    "Program:exit"() {
      for (const { range, used } of ignored.values()) {
        if (!used) {
          context.report({
            range,
            loc: rangeToLoc(source, range),
            message: "Unused ui-text/no-literal ignore",
          })
        }
      }
    },
    JSXText(node) {
      check(node, String(field(node, "value")), "Text")
    },
    JSXExpressionContainer(node) {
      if (field(node.parent, "type") === "JSXAttribute") return
      checkValue(node, field(node, "expression"), "Text")
    },
    JSXAttribute(node) {
      const name = nameOf(node)
      if (!TRANSLATED_ATTRIBUTES.includes(name)) return
      const value = field(node, "value")
      checkValue(node, field(value, "expression") ?? value, `The ${name} attribute`)
    },
  }
}

/**
 * The `ui-text` plugin for `deno lint` and `oxlint`, with its one rule, `no-literal`. Its name has
 * letters and a hyphen only, because `deno lint` refuses a plugin name with a digit in it.
 */
const plugin: DenoLintPlugin = {
  name: "ui-text",
  meta: { name: "ui-text" },
  rules: { "no-literal": { create: createNoLiteral } },
}

export default plugin
