import { join } from "@spy4x/preact-cn/join"
import { type ComponentChildren, h, type JSX } from "preact"

/** Props of {@link MarkdownText}. */
export interface MarkdownTextProps {
  /** The source, untrusted: what a model or a person wrote. Never becomes markup or a link. */
  text: string
  /**
   * Render inline formatting only, in a `span`, with each line break a `<br>`: for a one-line slot
   * such as a title. Defaults to `false`: paragraphs, lists and code blocks in a `div`.
   */
  inline?: boolean
  /**
   * Renders each run of plain text, never code: the hook through which an app turns a pattern it
   * trusts (a pull request address) into a link. Defaults to the text itself.
   */
  renderText?: (text: string) => ComponentChildren
  /** Utilities after the root's own classes. Not merged. */
  class?: string
}

/** One list item: its lines, then the list nested under it, if any. */
interface ListItem {
  lines: string[]
  list?: List
}

/** A bullet or numbered list. `start` is the first item's number. */
interface List {
  kind: "list"
  ordered: boolean
  start: number
  items: ListItem[]
}

/** A paragraph of lines; `strong` marks a heading line. */
interface Paragraph {
  kind: "paragraph"
  lines: string[]
  strong: boolean
}

/** A fenced code block's lines, verbatim. */
interface CodeBlock {
  kind: "code"
  text: string
}

/** One block of the parsed text. */
type Block = Paragraph | List | CodeBlock

/** How deep lists nest; deeper items join the deepest list. */
const MAX_LIST_DEPTH = 3
/** How deep emphasis nests; deeper markers stay as written. */
const MAX_INLINE_DEPTH = 3

/**
 * A fence's opening line: its indentation and its marker. Any info string after it is ignored, but
 * a backtick marker whose info string holds a backtick opens no fence (CommonMark).
 */
const FENCE = /^( *)(`{3,}|~{3,})/
/** A fence's closing line: the marker alone. */
const FENCE_CLOSE = /^ *(`{3,}|~{3,}) *$/
/** A heading line: one to six `#`, a space, the text. */
const HEADING = /^ {0,3}#{1,6} +(.*)$/s
/** A list item: indentation, a bullet or a number with `.` or `)`, a space, the text. */
const ITEM = /^( *)([-*+]|(\d{1,9})[.)]) +(.*)$/s
/** A whitespace character. */
const SPACE = /\s/
/** A letter or a digit, inside which `_` neither opens nor closes. */
const WORD = /[\p{L}\p{N}]/u
/** The characters a backslash shows literally. */
const ESCAPABLE = "\\`*_"
/** Inline code, as `Prose` draws it (`:not(pre) > code` in the theme's `pc-prose`). */
const CODE_CLASS =
  "rounded-sm border border-control bg-surface px-1 py-px font-mono text-sm max-sm:wrap-anywhere"
/** A code block, as `Prose` draws one, with its focus ring. */
const PRE_CLASS =
  "overflow-x-auto rounded-primary border border-control bg-surface p-4 font-mono " +
  "text-sm/6 whitespace-pre focus-visible:outline-hidden focus-visible:ring-2 " +
  "focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus"

/**
 * Split text into blocks: paragraphs, lists, fenced code and heading lines.
 *
 * One pass over the lines. A blank line ends a paragraph; a list stays open across it, so the
 * next item joins it. A list item indented two or more spaces past the open one nests under that
 * one's last item, up to {@link MAX_LIST_DEPTH}; an indented line with no marker joins the last
 * item; an unindented one ends the list. A fence runs to its closing fence or to the end. Every
 * other line, HTML and links included, is paragraph text.
 */
function parseBlocks(text: string): Block[] {
  const lines = text.split(/\r\n?|\n/)
  const blocks: Block[] = []
  let paragraph: Paragraph | undefined
  let levels: { indent: number; list: List }[] = []

  const addItem = (indent: number, ordered: boolean, start: number, line: string) => {
    while (levels.length > 1 && indent < levels[levels.length - 1].indent) levels.pop()
    let top = levels.at(-1)
    if (top && indent >= top.indent + 2 && levels.length < MAX_LIST_DEPTH) {
      const parent = top.list.items[top.list.items.length - 1]
      parent.list ??= { kind: "list", ordered, start, items: [] }
      top = { indent, list: parent.list }
      levels.push(top)
    } else if (
      !top || (levels.length === 1 && indent < top.indent + 2 && top.list.ordered !== ordered)
    ) {
      top = { indent, list: { kind: "list", ordered, start, items: [] } }
      blocks.push(top.list)
      levels = [top]
    }
    top.list.items.push({ lines: [line] })
  }

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    if (line.trim() === "") {
      paragraph = undefined
      continue
    }
    const fence = FENCE.exec(line)
    if (fence && !(fence[2][0] === "`" && line.includes("`", fence[0].length))) {
      const [, indent, marker] = fence
      const body: string[] = []
      for (index++; index < lines.length; index++) {
        const close = FENCE_CLOSE.exec(lines[index])?.[1]
        if (close?.[0] === marker[0] && close.length >= marker.length) break
        const own = lines[index]
        let cut = 0
        while (cut < indent.length && own[cut] === " ") cut++
        body.push(own.slice(cut))
      }
      blocks.push({ kind: "code", text: body.join("\n") })
      paragraph = undefined
      levels = []
      continue
    }
    const heading = HEADING.exec(line)
    if (heading) {
      blocks.push({ kind: "paragraph", lines: [heading[1].trim()], strong: true })
      paragraph = undefined
      levels = []
      continue
    }
    const item = ITEM.exec(line)
    if (item) {
      const [, indent, , number, rest] = item
      addItem(indent.length, number !== undefined, number === undefined ? 1 : Number(number), rest)
      paragraph = undefined
      continue
    }
    const top = levels.at(-1)
    if (top && line[0] === " ") {
      top.list.items[top.list.items.length - 1].lines.push(line.trim())
      continue
    }
    levels = []
    if (!paragraph) {
      paragraph = { kind: "paragraph", lines: [], strong: false }
      blocks.push(paragraph)
    }
    paragraph.lines.push(line.trim())
  }
  return blocks
}

/** One use of an emphasis pair: `strong` for two markers, `em` for one. */
interface Tag {
  strong: boolean
  marker: string
}

/** A run of `*` or `_`: what it may do, and the tags it closes and opens once paired. */
interface Run {
  char: "*" | "_"
  count: number
  canOpen: boolean
  canClose: boolean
  closes: Tag[]
  opens: Tag[]
}

/** A piece of a line: plain text, a code span, or a run of emphasis markers. */
type Token = string | { code: string } | Run

/** `ESCAPABLE` holds `char`. */
function escapable(char: string | undefined): boolean {
  return char !== undefined && ESCAPABLE.includes(char)
}

/**
 * The positions of every backtick run, by run length, each list ascending, read with the same
 * escapes as {@link tokenize}, so a code span finds its closing run without rescanning the rest.
 */
function backtickRuns(source: string): Map<number, { at: number[]; next: number }> {
  const runs = new Map<number, { at: number[]; next: number }>()
  for (let index = 0; index < source.length;) {
    if (source[index] === "\\" && escapable(source[index + 1])) {
      index += 2
    } else if (source[index] === "`") {
      const start = index
      while (source[index] === "`") index++
      const length = index - start
      const entry = runs.get(length) ?? { at: [], next: 0 }
      entry.at.push(start)
      runs.set(length, entry)
    } else {
      index++
    }
  }
  return runs
}

/** The content of a code span: line breaks as spaces, one space trimmed from each padded side. */
function codeText(content: string): string {
  const text = content.replaceAll("\n", " ")
  return text[0] === " " && text[text.length - 1] === " " && text.trim() !== ""
    ? text.slice(1, -1)
    : text
}

/**
 * Split inline text into plain text, code spans and marker runs, in one pass.
 *
 * A backtick run opens a code span closed by the next run of the same length; nothing inside is
 * read. A backslash before a marker shows the marker. A `*` run may open when a non-space follows
 * it and close when a non-space comes before it; `_` additionally never opens or closes inside a
 * word.
 */
function tokenize(source: string): Token[] {
  const runs = backtickRuns(source)
  const tokens: Token[] = []
  let text = ""
  const flush = () => {
    if (text !== "") tokens.push(text)
    text = ""
  }
  for (let index = 0; index < source.length;) {
    const char = source[index]
    if (char === "\\" && escapable(source[index + 1])) {
      text += source[index + 1]
      index += 2
      continue
    }
    if (char === "`" || char === "*" || char === "_") {
      let end = index
      while (source[end] === char) end++
      if (char === "`") {
        const entry = runs.get(end - index)
        while (entry && entry.next < entry.at.length && entry.at[entry.next] <= index) entry.next++
        const close = entry?.at[entry.next]
        if (close === undefined) {
          text += source.slice(index, end)
          index = end
          continue
        }
        flush()
        tokens.push({ code: codeText(source.slice(end, close)) })
        index = close + end - index
        continue
      }
      const before = source[index - 1]
      const after = source[end]
      const inWord = char === "_"
      flush()
      tokens.push({
        char,
        count: end - index,
        canOpen: after !== undefined && !SPACE.test(after) &&
          !(inWord && before !== undefined && WORD.test(before)),
        canClose: before !== undefined && !SPACE.test(before) &&
          !(inWord && after !== undefined && WORD.test(after)),
        closes: [],
        opens: [],
      })
      index = end
      continue
    }
    let end = index + 1
    while (end < source.length && !ESCAPABLE.includes(source[end])) end++
    text += source.slice(index, end)
    index = end
  }
  flush()
  return tokens
}

/**
 * Pair marker runs into emphasis, in one pass with one stack of open runs per marker.
 *
 * A closing run pairs with the latest open run of its own marker, two markers at a time when both
 * have two (`strong`), else one (`em`). Open runs of the other marker between the pair are dropped,
 * so pairs never cross. Unpaired markers stay as written.
 */
function pairRuns(tokens: Token[]) {
  const open: Record<Run["char"], { run: Run; at: number }[]> = { "*": [], "_": [] }
  tokens.forEach((token, at) => {
    if (typeof token === "string" || "code" in token) return
    const own = open[token.char]
    const other = open[token.char === "*" ? "_" : "*"]
    while (token.canClose && token.count > 0 && own.length > 0) {
      const opener = own[own.length - 1]
      while (other.length > 0 && other[other.length - 1].at > opener.at) other.pop()
      const used = token.count >= 2 && opener.run.count >= 2 ? 2 : 1
      const tag = { strong: used === 2, marker: token.char.repeat(used) }
      opener.run.opens.push(tag)
      token.closes.push(tag)
      opener.run.count -= used
      token.count -= used
      if (opener.run.count === 0) own.pop()
    }
    if (token.canOpen && token.count > 0) own.push({ run: token, at })
  })
}

/**
 * Inline text as Preact nodes: `strong`, `em`, `code`, `<br>` for line breaks, and every plain run
 * through `renderText`. Emphasis nests at most {@link MAX_INLINE_DEPTH} deep; deeper markers show
 * as written.
 */
function inlineNodes(
  source: string,
  renderText: (text: string) => ComponentChildren,
): ComponentChildren[] {
  const tokens = tokenize(source)
  pairRuns(tokens)
  const frames: { children: ComponentChildren[]; real: boolean }[] = [{ children: [], real: true }]
  let depth = 0
  let text = ""
  const out = () => frames[frames.length - 1].children
  const flush = () => {
    text.split("\n").forEach((line, index) => {
      if (index > 0) out().push(<br />)
      if (line !== "") out().push(renderText(line))
    })
    text = ""
  }
  for (const token of tokens) {
    if (typeof token === "string") {
      text += token
    } else if ("code" in token) {
      flush()
      out().push(<code dir="ltr" class={CODE_CLASS}>{token.code}</code>)
    } else {
      for (const tag of token.closes) {
        if (!frames[frames.length - 1].real) {
          frames.pop()
          text += tag.marker
          continue
        }
        flush()
        const inner = frames.pop()!
        depth--
        out().push(h(tag.strong ? "strong" : "em", null, inner.children))
      }
      text += token.char.repeat(token.count)
      for (let index = token.opens.length - 1; index >= 0; index--) {
        if (depth < MAX_INLINE_DEPTH) {
          flush()
          frames.push({ children: [], real: true })
          depth++
        } else {
          text += token.opens[index].marker
          frames.push({ children: out(), real: false })
        }
      }
    }
  }
  flush()
  return frames[0].children
}

/** A list and the lists nested in its items, with markers on each item's start side. */
function ListNode(
  { list, nested, renderText }: {
    list: List
    nested: boolean
    renderText: (text: string) => ComponentChildren
  },
): JSX.Element {
  return h(
    list.ordered ? "ol" : "ul",
    {
      start: list.ordered && list.start !== 1 ? list.start : undefined,
      class: join(
        list.ordered ? "list-decimal" : "list-disc",
        "space-y-1 marker:text-muted",
        nested && "mt-1",
      ),
    },
    list.items.map((item, index) => (
      <li key={index} dir="auto" class="ms-6">
        {inlineNodes(item.lines.join("\n"), renderText)}
        {item.list && <ListNode list={item.list} nested renderText={renderText} />}
      </li>
    )),
  )
}

/** The default `renderText`: the text itself. */
function plain(text: string): ComponentChildren {
  return text
}

/**
 * Text written in Markdown, such as a model's answer, rendered from a small, safe subset as Preact
 * nodes.
 *
 * Blocks: paragraphs split by blank lines, with each single line break kept; bullet (`-`, `*`, `+`)
 * and numbered (`1.`, `1)`) lists, nested by indentation up to three levels; fenced code blocks
 * (```` ``` ```` or `~~~`), verbatim, scrolling sideways and left to right; a heading line (`#`
 * to `######`) as a semibold paragraph, never a heading element, since the page owns its outline.
 * Inline: `` `code` ``, `**strong**` and `__strong__`, `*em*` and `_em_`; a backslash shows a
 * marker as written, and an unmatched marker stays as written.
 *
 * The text is untrusted. It is never an HTML string: every piece reaches the page as a text node,
 * so HTML, Markdown links, images and `javascript:` addresses show as the characters written, and
 * nothing becomes a link. Only `renderText` can add one, for a pattern the app trusts. Parsing is
 * linear in the text's length, whatever the text.
 *
 * Each paragraph and list item, and the inline root, takes `dir="auto"`, so a right-to-left answer
 * reads right, with its list markers on its start side. The root wraps a long address anywhere and
 * adds no margin.
 *
 * @param props The text and options, see {@link MarkdownTextProps}.
 */
export function MarkdownText(
  { text, inline = false, renderText = plain, class: className }: MarkdownTextProps,
): JSX.Element {
  if (inline) {
    return (
      <span dir="auto" class={join("wrap-anywhere", className)}>
        {inlineNodes(text, renderText)}
      </span>
    )
  }
  return (
    <div class={join("min-w-0 space-y-3 wrap-anywhere", className)}>
      {parseBlocks(text).map((block, index) => {
        if (block.kind === "code") {
          return (
            <pre key={index} dir="ltr" tabIndex={0} class={PRE_CLASS}>
              <code>{block.text}</code>
            </pre>
          )
        }
        if (block.kind === "list") {
          return <ListNode key={index} list={block} nested={false} renderText={renderText} />
        }
        return (
          <p key={index} dir="auto" class={block.strong ? "font-semibold" : undefined}>
            {inlineNodes(block.lines.join("\n"), renderText)}
          </p>
        )
      })}
    </div>
  )
}
