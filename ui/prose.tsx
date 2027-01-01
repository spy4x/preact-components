import { join } from "@spy4x/preact-cn/join"
import { IconCheck, IconCopy, IconXMark } from "@spy4x/preact-icons"
import type { ComponentChildren, JSX } from "preact"
import { elementMarkup } from "./element-markup.ts"
import { useLabels } from "./i18n.tsx"

/** The words {@link Prose} adds to an article. */
export interface ProseLabels {
  /** The name of every heading's anchor link. Default: `"Link to this section"`. */
  anchor: string
  /**
   * The name of a table's scroll region when the table has no caption and no heading or
   * `<details>` summary comes before it. Default: `"Table"`.
   */
  table: string
  /** The name and tooltip of a code block's copy button. Default: `"Copy"`. */
  copy: string
  /** Announced after a copy that worked. Default: `"Copied"`. */
  copied: string
  /** Announced after a copy that failed. Default: `"Couldn't copy"`. */
  copyFailed: string
}

/** The English words {@link Prose} adds when the caller passes none. */
export const PROSE_LABELS: ProseLabels = {
  anchor: "Link to this section",
  table: "Table",
  copy: "Copy",
  copied: "Copied",
  copyFailed: "Couldn't copy",
}

/** Props of {@link Prose}. */
export interface ProseProps {
  /**
   * Rendered article HTML, such as the output of a Markdown renderer. It is set as the element's
   * `innerHTML`, so it must already be safe: rendered from trusted text, with raw HTML stripped and
   * links limited to safe schemes. `Prose` adds styles only and never cleans markup.
   */
  html?: string
  /** The article as elements instead of `html`. Ignored when `html` is given. */
  children?: ComponentChildren
  /** The wrapping element. Defaults to `"div"`; use `"article"` when the body is the whole post. */
  as?: "div" | "article"
  /**
   * Give every `h2` and `h3` of `html` that has an `id` a link to itself, shown on hover and on
   * focus, so a reader can copy the address of a section. Defaults to `false`. Applies to `html`
   * only, not to `children`.
   */
  anchors?: boolean
  /**
   * Draw a copy button beside every `<pre>` of `html`. Defaults to `false`. The button is rendered
   * `hidden`, so a page without JavaScript shows no dead control; `enhanceCodeCopy` or
   * `ProseCodeCopy` (`@spy4x/preact-ui/prose-copy`) reveals and wires it once scripts run.
   * Whenever scripts can run, each block keeps room for the button from the first paint, so a
   * page that sets this needs one of those two, or its blocks show an empty band at the end of
   * their first line, where the button would sit.
   */
  copyCode?: boolean
  /** The words added to the article; see {@link PROSE_LABELS}. */
  labels?: Partial<ProseLabels>
  /** Utilities after the prose classes, such as `mx-auto`. Not merged. */
  class?: string
}

/** A heading `h2` to `h4` with its attributes and content. */
const HEADING = /<h([2-4])\b([^>]*)>([\s\S]*?)<\/h\1>/g
/**
 * In document order: a heading, a whole table, a `<summary>` with its content, or a `<details>`
 * opening or closing tag.
 */
const BLOCKS = new RegExp(
  `${HEADING.source}|<table\\b[\\s\\S]*?<\\/table>|<summary(?:\\s[^>]*)?>([\\s\\S]*?)<\\/summary>|<details(?:\\s[^>]*)?>|<\\/details>`,
  "g",
)
/** The `id` attribute of an opening tag's attributes, never one ending in `id` like `data-id`. */
const ID = /(?:^|\s)id="([^"]+)"/
/** A table's caption content. */
const CAPTION = /<caption(?:\s[^>]*)?>([\s\S]*?)<\/caption>/
/** Any tag. */
const TAG = /<[^>]*>/g

/** A `<pre>` element with its attributes and content. */
const PRE = /<pre\b([^>]*)>([\s\S]*?)<\/pre>/g
/** A `tabindex` attribute among an opening tag's attributes. */
const TABINDEX = /\btabindex=/i
/** A `dir` attribute among an opening tag's attributes. */
const DIR = /\bdir=/i
/** Skip blocks. Consume the closing code tag only when the contents are plain text. */
const INLINE_CODE =
  /<pre\b[\s\S]*?<\/pre>|<code((?:\s(?:[^"'<>]|"[^"]*"|'[^']*')*)?)>(?:([^<]*)<\/code>)?/g

/** Keep direction explicit and offer line breaks without adding characters to copied code. */
function enhanceInlineCode(html: string): string {
  return html.replace(
    INLINE_CODE,
    (match: string, attributes?: string, text?: string) => {
      if (attributes === undefined) return match
      const open = `<code${attributes}${DIR.test(attributes) ? "" : ' dir="ltr"'}>`
      if (text === undefined) return open
      return `${open}${text.replace(/[_/.](?=\S)/g, '$&<wbr class="sm:hidden">')}</code>`
    },
  )
}

/** The copy button's three glyphs, rendered once: at rest, after a copy, after a failure. */
let glyphs: string | undefined

/** Whether `code` is an ASCII letter (`A-Z` or `a-z`). */
function isAsciiLetter(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122)
}

/** Whether `code` is ASCII whitespace recognised by the HTML tokenizer. */
function isAsciiSpace(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 12 || code === 13
}

/**
 * `html` with `<` and `>` escaped inside double- and single-quoted start-tag attribute values,
 * scanned in one linear pass so later enhancers leave quoted values untouched. Comments, closing
 * tags, quotes in normal text, and `<` not followed by an ASCII letter are copied as written.
 */
function escapeTagAttributes(html: string): string {
  const len = html.length
  let parts: string[] | undefined
  let last = 0
  let i = 0
  while (i < len) {
    if (html.charCodeAt(i) !== 60) {
      i++
      continue
    }
    if (html.startsWith("<!--", i)) {
      const end = html.indexOf("-->", i + 4)
      i = end === -1 ? len : end + 3
      continue
    }
    if (i + 1 >= len || !isAsciiLetter(html.charCodeAt(i + 1))) {
      i++
      continue
    }
    i += 2
    // Tag-body states: 0 normal, 1 after "=", 2 unquoted value, 34/39 quoted value.
    let state = 0
    while (i < len) {
      const code = html.charCodeAt(i)
      if (state === 34 || state === 39) {
        if (code === state) {
          state = 0
        } else if (code === 60 || code === 62) {
          parts ??= []
          parts.push(html.slice(last, i), code === 60 ? "&lt;" : "&gt;")
          last = i + 1
        }
      } else if (code === 62) {
        i++
        break
      } else if (state === 1) {
        if (code === 34 || code === 39) {
          state = code
        } else if (!isAsciiSpace(code)) {
          state = 2
        }
      } else if (state === 2) {
        if (isAsciiSpace(code)) state = 0
      } else if (code === 61) {
        state = 1
      }
      i++
    }
  }
  if (parts === undefined) return html
  parts.push(html.slice(last))
  return parts.join("")
}

/** `value` escaped for a double-quoted attribute. */
function attribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")
}

/**
 * The text of an HTML fragment for a double-quoted attribute: tags stripped, whitespace collapsed
 * and trimmed, `"` escaped. Entities stay as written, so none is escaped twice.
 */
function text(fragment: string): string {
  return fragment.replace(TAG, "").replace(/\s+/g, " ").trim().replace(/"/g, "&quot;")
}

/** What names the next table: a heading (with its `id`, if any) or a summary's text. */
interface TableNamer {
  id?: string
  text: string
}

/**
 * `html` with each table in a focusable scroll region and, when `anchors` is set, each `h2` and
 * `h3` with an `id` followed by a link to itself. A region takes the first name that applies: the
 * table's caption, else whichever comes last before it of a heading (by `id` when it has one) and
 * the summary of the `<details>` it sits in, else `words.table`; a `<details>` restores the outer
 * name when it closes. A name an earlier region already took gets a number: "Limits", "Limits 2".
 */
function enhance(html: string, anchors: boolean, words: ProseLabels): string {
  let namer: TableNamer | undefined
  const outer: (TableNamer | undefined)[] = []
  const taken = new Map<string, number>()
  const heading = (block: string, level: string, attributes: string, content: string) => {
    const id = ID.exec(attributes)?.[1]
    namer = { id, text: text(content) }
    if (id === undefined || !anchors || level === "4") return block
    const link = `<a data-prose-anchor="" href="#${id}" aria-label="${
      attribute(words.anchor)
    }"><span aria-hidden="true">#</span></a>`
    return `<div data-prose-heading="">${block}${link}</div>`
  }
  return html.replace(
    BLOCKS,
    (block: string, level?: string, attributes?: string, content?: string, summary?: string) => {
      if (level !== undefined) return heading(block, level, attributes ?? "", content ?? "")
      if (summary !== undefined) {
        let headed = false
        const inner = summary.replace(HEADING, (match, l: string, a: string, c: string) => {
          headed = true
          return heading(match, l, a, c)
        })
        const summaryText = text(summary)
        if (!headed && summaryText) namer = { text: summaryText }
        return `${block.slice(0, block.indexOf(">") + 1)}${inner}</summary>`
      }
      if (block.startsWith("<details")) {
        outer.push(namer)
        return block
      }
      if (block === "</details>") {
        if (outer.length > 0) namer = outer.pop()
        return block
      }
      const caption = text(CAPTION.exec(block)?.[1] ?? "")
      const label = caption || namer?.text || attribute(words.table)
      const count = (taken.get(label) ?? 0) + 1
      taken.set(label, count)
      const name = count > 1
        ? `aria-label="${label} ${count}"`
        : !caption && namer?.id !== undefined
        ? `aria-labelledby="${namer.id}"`
        : `aria-label="${label}"`
      return `<div data-prose-table="" role="region" tabindex="0" ${name}>${block}</div>`
    },
  )
}

/**
 * `html` with every `<pre>` a Tab stop, so a line wider than the block can be scrolled from the
 * keyboard, laid out left to right so code keeps its order on a right-to-left page, and, when
 * `copy` is set, wrapped with a hidden copy button and its live region.
 */
function enhanceCode(html: string, copy: boolean, words: ProseLabels): string {
  return html.replace(PRE, (_block: string, attributes: string, content: string) => {
    const pre = `<pre${attributes}${DIR.test(attributes) ? "" : ' dir="ltr"'}${
      TABINDEX.test(attributes) ? "" : ' tabindex="0"'
    }>${content}</pre>`
    if (!copy) return pre
    glyphs ??= elementMarkup([
      IconCopy({ class: "size-4" }),
      IconCheck({ class: "size-4" }),
      IconXMark({ class: "size-4" }),
    ])
    const button = `<button type="button" data-prose-copy="" hidden aria-label="${
      attribute(words.copy)
    }" title="${attribute(words.copy)}" data-copied="${attribute(words.copied)}" data-failed="${
      attribute(words.copyFailed)
    }">${glyphs}</button>`
    return `<div data-prose-code="">${pre}${button}<span data-prose-copy-status="" role="status" aria-live="polite"></span></div>`
  })
}

/**
 * The typography of an article: rendered Markdown (headings `h2` to `h4`, paragraphs, lists, code,
 * quotes, tables, images, links and rules) set from the design tokens, at most `max-w-2xl` wide
 * (about 88 characters; a `max-w-lg` column around it gives about 65), in light and dark.
 *
 * The styles are `.pc-prose` from the theme's preset, on one wrapper, so a server-rendered page
 * shows them with no JavaScript, and the type follows the tokens into dark mode. The page's `h1`
 * stays outside; the body starts at `h2`. Headings scroll to clear a sticky header when a
 * table-of-contents link targets their `id`.
 *
 * In `html`, each table goes in its own scroll region, focusable, so a wide table scrolls by
 * itself, from the keyboard too, and the page never does. The region is named by the table's
 * caption, else the nearest heading before it or the summary of the `<details>` it sits in,
 * whichever comes later, else `labels.table`; after a `<details>` closes, the name from before it
 * applies again. A name an earlier region already took gets a number, so two tables under
 * "Limits" read "Limits" and "Limits 2". The first column stays in view while the rest scrolls,
 * unless a cell spans rows or columns.
 * With `anchors`, each `h2` and `h3` gets a "Link to this section" link beside it, outside the
 * heading so the heading's name stays its text.
 *
 * A code block keeps its lines: a line wider than the block scrolls inside it, so a copied command
 * stays one line, and each `<pre>` of `html` is a Tab stop so the keyboard can scroll it and reads
 * left to right on a right-to-left page, unless it names its own `dir`. Inline `<code>` reads left
 * to right too, unless it names its own `dir`, so `@scope/name` keeps its order inside an Arabic
 * sentence; code inside a `<pre>` takes the block's direction. With `copyCode`, each block also
 * gets a copy button, rendered `hidden` with its labels, and a polite live region. Nothing shows
 * without JavaScript; one island wires every button on the page:
 *
 * ```tsx
 * // islands/code-copy.tsx
 * export { ProseCodeCopy as default } from "@spy4x/preact-ui/prose-copy"
 *
 * // a route
 * import CodeCopy from "../islands/code-copy.tsx"
 * <Prose as="article" html={guide.html} copyCode />
 * <CodeCopy />
 * ```
 *
 * @param props The article and options, see {@link ProseProps}.
 */
export function Prose(
  { html, children, as = "div", anchors = false, copyCode = false, labels, class: className }:
    ProseProps,
): JSX.Element {
  const Tag = as
  const classes = join("pc-prose", className)
  const words = useLabels("Prose", PROSE_LABELS, labels)
  if (html !== undefined) {
    return (
      <Tag
        class={classes}
        data-prose=""
        dangerouslySetInnerHTML={{
          __html: enhanceCode(
            enhanceInlineCode(enhance(escapeTagAttributes(html), anchors, words)),
            copyCode,
            words,
          ),
        }}
      />
    )
  }
  return <Tag class={classes} data-prose="">{children}</Tag>
}
