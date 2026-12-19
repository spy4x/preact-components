/**
 * Reads the English a component writes in its own code for a catalog key, so a test can hold it
 * equal to the package's `i18n/en.ts` (#1097). It reads four forms of call in a source text:
 *
 * - `useLabels("<Name>", DEFAULTS, labels?, params?)` and `labelsFrom(t, "<Name>", DEFAULTS, …)`:
 *   each field of `DEFAULTS` is the key `<Name>.<field>`. A string field is read as it is; a field
 *   that is an arrow returning a template is read only when `params` names its arguments, which
 *   become `{name}` placeholders, as `labelsFrom` builds them.
 * - `translate(t, "<key>", english, values?)`: a string `english`, or a template whose
 *   interpolations are values of the `values` object, which become its keys.
 * - `catalogText(t, "<key>") ?? english`: a string `english`.
 *
 * `DEFAULTS`, `params`, `english` and each field of `DEFAULTS` may be a literal, the name of a
 * `const` in the same file or in a file it imports by a relative path, or `CONST.field`; a field is
 * resolved in the file that declares `DEFAULTS`. Anything else (a computed body, a plural, a
 * ternary, a spread, a call) is skipped: the test that uses this counts what it compared, so a
 * scanner that reads nothing fails there. It matches brackets and quotes on the source text, with
 * no parser, so it reads only the source files of this repository.
 *
 * @module
 */

/** One English text written in code for a catalog key, in the catalog's `{name}` form. */
export interface EnglishDefault {
  /** The catalog key, `"Tour.nextLabel"`. */
  key: string
  /** The English, with each argument as `{name}`: `"Step {step} of {total}"`. */
  english: string
  /** Where the call is: `path:line`. */
  where: string
}

/** A code default whose English differs from the catalog's. */
export interface Drift extends EnglishDefault {
  /** The catalog's English for the same key. */
  catalog: string
}

/** Reads another source file by its path relative to the repository root, or `undefined`. */
export interface SourceReader {
  (path: string): string | undefined
}

/** What {@link compareDefaults} found: how many distinct keys it compared, and the drift. */
export interface Comparison {
  compared: number
  drift: Drift[]
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/
const OPENERS: Record<string, string> = { "(": ")", "{": "}", "[": "]" }
/** A call by its bare name, or spread (`...useLabels(`), never a method; type arguments allowed. */
const CALL = /(?<![\w$])(?<![^.]\.)(useLabels|labelsFrom|translate|catalogText)\s*(?:<[^()]*>)?\(/g

/**
 * The index just past the bracket, string or template that opens at `start`, or -1 when it does
 * not close. Strings, templates and comments inside a bracket are skipped whole.
 */
export function closing(source: string, start: number): number {
  const open = source[start]
  if (open === `"` || open === "'") {
    for (let i = start + 1; i < source.length; i++) {
      if (source[i] === "\\") i++
      else if (source[i] === open) return i + 1
      else if (source[i] === "\n") return -1
    }
    return -1
  }
  if (open === "`") {
    for (let i = start + 1; i < source.length; i++) {
      if (source[i] === "\\") i++
      else if (source[i] === "`") return i + 1
      else if (source[i] === "$" && source[i + 1] === "{") {
        const end = closing(source, i + 1)
        if (end < 0) return -1
        i = end - 1
      }
    }
    return -1
  }
  const close = OPENERS[open]
  if (!close) return -1
  for (let i = start + 1; i < source.length; i++) {
    const char = source[i]
    if (char === close) return i + 1
    if (char === "/" && source[i + 1] === "/") {
      i = source.indexOf("\n", i)
      if (i < 0) return -1
    } else if (char === "/" && source[i + 1] === "*") {
      i = source.indexOf("*/", i)
      if (i < 0) return -1
      i++
    } else if (char in OPENERS || char === `"` || char === "'" || char === "`") {
      const end = closing(source, i)
      if (end < 0) return -1
      i = end - 1
    }
  }
  return -1
}

/** The comma-separated parts between the bracket at `start` and its match, trimmed. */
function parts(source: string, start: number): string[] | undefined {
  const end = closing(source, start)
  if (end < 0) return undefined
  const found: string[] = []
  let from = start + 1
  for (let i = from; i < end - 1; i++) {
    const char = source[i]
    if (char === ",") {
      found.push(source.slice(from, i).trim())
      from = i + 1
    } else if (char in OPENERS || char === `"` || char === "'" || char === "`") {
      const close = closing(source, i)
      if (close < 0) return undefined
      i = close - 1
    }
  }
  const last = source.slice(from, end - 1).trim()
  if (last) found.push(last)
  return found
}

/** The text of a string literal with its escapes resolved. */
function unescape(text: string): string {
  return text.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[\s\S])/g, (_, c) => {
    if (c[0] === "u" || c[0] === "x") {
      return String.fromCodePoint(parseInt(c.replace(/^[ux]\{?|\}$/g, ""), 16))
    }
    return { n: "\n", t: "\t", r: "\r" }[c as string] ?? c
  })
}

/** The value of `text` when it is a whole string literal, or a template with no interpolation. */
function stringValue(text: string): string | undefined {
  if (!/^["'`]/.test(text) || closing(text, 0) !== text.length) return undefined
  if (text[0] === "`" && text.includes("${")) return undefined
  return unescape(text.slice(1, -1))
}

/**
 * The message of a whole template literal, each `${expression}` replaced by `{name}` where `name`
 * is what `nameOf` returns for it; `undefined` when one has no name or the text holds a brace,
 * which a catalog message would read as a placeholder.
 */
function templateMessage(
  text: string,
  nameOf: (expression: string) => string | undefined,
): string | undefined {
  if (text[0] !== "`" || closing(text, 0) !== text.length) return stringValue(text)
  let message = ""
  let from = 1
  for (let i = 1; i < text.length - 1; i++) {
    if (text[i] === "\\") i++
    else if (text[i] === "$" && text[i + 1] === "{") {
      const end = closing(text, i + 1)
      const name = nameOf(text.slice(i + 2, end - 1).trim())
      if (name === undefined) return undefined
      message += unescape(text.slice(from, i)) + `{${name}}`
      from = end
      i = end - 1
    }
  }
  const tail = unescape(text.slice(from, -1))
  if (/[{}]/.test(message.replace(/\{\w+\}/g, "") + tail)) return undefined
  return message + tail
}

/** The entries of an object literal: `key: value`, and `key` alone as `key: key`. */
function entries(text: string): Map<string, string> | undefined {
  if (text[0] !== "{") return undefined
  const found = new Map<string, string>()
  for (const part of parts(text, 0) ?? []) {
    if (IDENTIFIER.test(part)) found.set(part, part)
    const match = /^(?:([A-Za-z_$][\w$]*)|"([^"]*)")\s*:\s*([\s\S]+)$/.exec(part)
    if (match) found.set(match[1] ?? match[2], match[3].trim())
  }
  return found
}

/**
 * The message of a label field that is an arrow function returning a template: a positional
 * argument `i` becomes `{names[i]}`; with `"values"`, the one argument's property `p.item` (or a
 * destructured `{ item }`) becomes `{item}`.
 */
function arrowMessage(text: string, names: readonly string[] | "values"): string | undefined {
  let params: string[]
  let rest: string
  if (text[0] === "(") {
    const end = closing(text, 0)
    params = parts(text, 0) ?? []
    rest = text.slice(end)
  } else {
    const match = /^([A-Za-z_$][\w$]*)([\s\S]*)$/.exec(text)
    if (!match) return undefined
    params = [match[1]]
    rest = match[2]
  }
  const body = /^\s*(?::[^=]*)?=>\s*([\s\S]+)$/.exec(rest)?.[1].trim()
  if (body === undefined) return undefined
  const paramNames = params.map((param) => /^[A-Za-z_$][\w$]*/.exec(param)?.[0])
  if (names !== "values") {
    return templateMessage(body, (expression) => {
      const at = paramNames.indexOf(expression)
      return at < 0 ? undefined : names[at]
    })
  }
  if (params.length !== 1) return undefined
  const [param] = params
  if (param[0] === "{") {
    const destructured = new Map<string, string>()
    for (const [key, value] of entries(param.slice(0, closing(param, 0))) ?? []) {
      destructured.set(value, key)
    }
    return templateMessage(body, (expression) => destructured.get(expression))
  }
  return templateMessage(body, (expression) => {
    const match = /^([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)$/.exec(expression)
    return match && match[1] === paramNames[0] ? match[2] : undefined
  })
}

/** A resolved text and the file it was found in, where the names inside it are resolved. */
interface Resolved {
  text: string
  source: string
  path: string
}

/**
 * What a source text reads for `text`: an identifier becomes the value of its `const` in `source`,
 * or in a file `source` imports it from by a relative path; `NAME.field` becomes that field of
 * `NAME`'s object; any other text is itself. The result carries the file it was declared in, so a
 * name inside it is resolved there, not in the file that used it.
 */
function resolve(
  text: string,
  source: string,
  path: string,
  read: SourceReader,
  depth = 0,
): Resolved {
  const itself = { text, source, path }
  if (depth > 2) return itself
  const member = /^([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)$/.exec(text)
  if (member) {
    const object = resolve(member[1], source, path, read, depth + 1)
    const field = entries(object.text)?.get(member[2])
    return field === undefined
      ? itself
      : resolve(field, object.source, object.path, read, depth + 1)
  }
  if (!IDENTIFIER.test(text)) return itself
  const declared = new RegExp(
    `(?:^|[^\\w$.])const\\s+${text.replaceAll("$", "\\$")}\\s*(?::[^=]*(?:=>[^=]*)*)?=(?!>)\\s*`,
  )
    .exec(source)
  if (declared) {
    const start = declared.index + declared[0].length
    const end = /^[{[("'`]/.test(source[start]) ? closing(source, start) : -1
    if (end > 0) return { text: source.slice(start, end), source, path }
    const word = /^[A-Za-z_$][\w$]*/.exec(source.slice(start))?.[0]
    return word ? resolve(word, source, path, read, depth + 1) : itself
  }
  for (const match of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*"(\.[^"]+)"/g)) {
    for (const item of match[1].split(",")) {
      const [imported, local = imported] = item.trim().split(/\s+as\s+/)
      if (local !== text) continue
      const target = new URL(match[2], `file:///${path}`).pathname.slice(1)
      const other = read(target)
      return other === undefined ? itself : resolve(imported, other, target, read, depth + 1)
    }
  }
  return itself
}

/** Every English text `source` writes for a catalog key, in the calls the module comment lists. */
export function englishDefaults(
  source: string,
  path: string,
  read: SourceReader,
): EnglishDefault[] {
  const found: EnglishDefault[] = []
  for (const call of source.matchAll(CALL)) {
    const lineStart = source.lastIndexOf("\n", call.index) + 1
    if (/^\s*(\*|\/\/|\/\*)/.test(source.slice(lineStart, call.index))) continue
    const open = call.index + call[0].length - 1
    const args = parts(source, open)
    if (!args) continue
    const where = `${path}:${source.slice(0, call.index).split("\n").length}`
    const value = (text: string | undefined) =>
      text === undefined ? undefined : resolve(text, source, path, read).text
    const add = (key: string, english: string | undefined) => {
      if (english !== undefined) found.push({ key, english, where })
    }

    if (call[1] === "useLabels" || call[1] === "labelsFrom") {
      const at = call[1] === "useLabels" ? 0 : 1
      const name = stringValue(args[at] ?? "")
      const object = args[at + 1] === undefined
        ? undefined
        : resolve(args[at + 1], source, path, read)
      const defaults = entries(object?.text ?? "")
      if (name === undefined || !object || !defaults) continue
      const params = entries(value(args[at + 3]) ?? "{}") ?? new Map<string, string>()
      for (const [field, text] of defaults) {
        const given = resolve(text, object.source, object.path, read).text
        const plain = stringValue(given)
        if (plain !== undefined) {
          add(`${name}.${field}`, plain)
          continue
        }
        const named = params.get(field)
        if (named === undefined) continue
        const list = stringValue(named) === "values"
          ? "values" as const
          : (named.startsWith("[") ? parts(named, 0) ?? [] : []).map(stringValue)
        if (list !== "values" && (list.length === 0 || list.includes(undefined))) continue
        add(`${name}.${field}`, arrowMessage(given, list as string[] | "values"))
      }
    } else if (call[1] === "translate") {
      const key = stringValue(args[1] ?? "")
      const english = value(args[2])
      if (key === undefined || english === undefined) continue
      const values = new Map<string, string>()
      for (const [name, text] of entries(value(args[3]) ?? "{}") ?? []) values.set(text, name)
      add(key, templateMessage(english, (expression) => values.get(expression)))
    } else {
      const key = stringValue(args[1] ?? "")
      const after = /^\s*\?\?\s*/.exec(source.slice(closing(source, open)))
      if (key === undefined || !after) continue
      const start = closing(source, open) + after[0].length
      const end = closing(source, start)
      if (end > 0) add(key, stringValue(value(source.slice(start, end)) ?? ""))
    }
  }
  return found
}

/**
 * Holds each default against `catalog`: one whose key the catalog lacks, or holds as a plural, is
 * not compared; every other one is listed as drift when its English differs. `compared` counts
 * distinct keys, so a key two call sites write counts once.
 */
export function compareDefaults(
  defaults: readonly EnglishDefault[],
  catalog: Readonly<Record<string, unknown>>,
): Comparison {
  const compared = new Set<string>()
  const drift: Drift[] = []
  for (const found of defaults) {
    const expected = catalog[found.key]
    if (typeof expected !== "string") continue
    compared.add(found.key)
    if (expected !== found.english) drift.push({ ...found, catalog: expected })
  }
  return { compared: compared.size, drift }
}
