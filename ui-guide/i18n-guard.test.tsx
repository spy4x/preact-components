import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { createTranslator, pseudoLocalize } from "@spy4x/platform/universal/i18n"
import chartsDe from "../charts/i18n/de.ts"
import chartsEn from "../charts/i18n/en.ts"
import crudDe from "../crud/i18n/de.ts"
import crudEn from "../crud/i18n/en.ts"
import mapDe from "../map/i18n/de.ts"
import mapEn from "../map/i18n/en.ts"
import systemDe from "../system/i18n/de.ts"
import systemEn from "../system/i18n/en.ts"
import uiDe from "../ui/i18n/de.ts"
import uiEn from "../ui/i18n/en.ts"
import { I18nContext } from "../ui/i18n.tsx"
import { catalogueSections, demoRegistry } from "./registry.ts"

/**
 * Every guide demo of the `ui`, `system`, `crud`, `charts` and `map` packages rendered three times.
 * It checks only what the demos render: a word no demo shows (an empty `DataTable`'s "No rows to show", for
 * one) is not checked here. `infra/scripts/english-defaults.test.ts` holds such a word's English
 * default equal to `en.ts` from the source instead, when its scanner can read that default; one it
 * cannot read (a key built at run time, a computed text) neither test checks.
 *
 * Under `en-XA`, the pseudo-language that wraps each catalog message in `⟦ ⟧`, a run of text with
 * no brackets that matches a text written in the package's sources is a component word that skipped
 * the catalog, and it is listed. A run the guide's sources write is the caller's and passes, unless
 * it is a word of the demo's own component (its catalog keys `<name>.…`); the few demos that pass
 * their component its own default English are in `CALLER_WORDS`. A subtree marked `translate="no"`
 * (user content, a brand name) is skipped.
 *
 * Under the English catalog, every demo must render exactly what it renders without a provider: the
 * English written in each component's code and the package's `i18n/en.ts` say the same. Under the
 * German catalogs, with an `onMissing` that throws, no demo may ask for a key the catalogs lack. A
 * demo of another package renders `ui` components too, so every translator holds every catalog.
 */

const FULL_ENGLISH = createTranslator({
  language: "en",
  catalogs: [
    { source: uiEn },
    { source: systemEn },
    { source: crudEn },
    { source: chartsEn },
    { source: mapEn },
  ],
})

const PSEUDO = createTranslator({
  language: "en-XA",
  catalogs: [
    { source: uiEn, translation: pseudoLocalize(uiEn) },
    { source: systemEn, translation: pseudoLocalize(systemEn) },
    { source: crudEn, translation: pseudoLocalize(crudEn) },
    { source: chartsEn, translation: pseudoLocalize(chartsEn) },
    { source: mapEn, translation: pseudoLocalize(mapEn) },
  ],
})

/** The attributes a person reads or hears, besides the text itself. */
const READ_ATTRIBUTES = ["aria-label", "title", "placeholder", "alt", "aria-roledescription"]

const VOID = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
])

/** Text runs and read attributes of `html`, outside every `translate="no"` subtree. */
export function readableTexts(html: string): string[] {
  const texts: string[] = []
  const stack: { name: string; skip: boolean }[] = []
  const skipping = () => stack.some((entry) => entry.skip)
  const token =
    /<!--[\s\S]*?-->|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s=>/]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/g
  let inScript = false
  for (const match of html.matchAll(token)) {
    const [whole, closing, opening, attributes, text] = match
    if (closing) {
      const index = stack.findLastIndex((entry) => entry.name === closing)
      if (index !== -1) stack.length = index
      if (closing === "script" || closing === "style") inScript = false
      continue
    }
    if (opening) {
      const attrs = new Map<string, string>()
      for (const attribute of (attributes ?? "").matchAll(/([^\s=>/]+)(?:="([^"]*)")?/g)) {
        attrs.set(attribute[1], decode(attribute[2] ?? ""))
      }
      const skip = attrs.get("translate") === "no"
      if (!skipping() && !skip) {
        for (const name of READ_ATTRIBUTES) {
          const value = attrs.get(name)
          if (value) texts.push(value)
        }
      }
      const selfClosing = VOID.has(opening) || whole.endsWith("/>")
      if (!selfClosing) stack.push({ name: opening, skip })
      if (opening === "script" || opening === "style") inScript = !selfClosing
      continue
    }
    if (text && !inScript && !skipping()) texts.push(decode(text))
  }
  return texts
}

function decode(text: string): string {
  return text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&nbsp;", " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replaceAll("&amp;", "&")
}

/**
 * The runs of a text left once every `⟦…⟧` span is taken out, trimmed, with letters in them. A
 * span may hold another in a slot (`⟦⟦Dóñé~~⟧: 2.4 s~⟧`); the outermost span is taken out whole.
 */
export function untranslatedRuns(text: string): string[] {
  const runs = [``]
  let depth = 0
  for (const char of text) {
    if (char === `⟦`) depth++
    else if (char === `⟧` && depth > 0) {
      if (--depth === 0) runs.push(``)
    } else if (depth === 0) runs[runs.length - 1] += char
  }
  return runs
    .map((run) => run.replace(/\s+/g, " ").trim())
    .filter((run) => /\p{L}/u.test(run))
}

/** Where two renders part, with a little text on both sides. */
function firstDifference(a: string, b: string): string {
  let index = 0
  while (index < a.length && a[index] === b[index]) index++
  return JSON.stringify({
    code: a.slice(index - 40, index + 40),
    catalog: b.slice(index - 40, index + 40),
  })
}

/** Every non-test `.ts`/`.tsx` file of `dir` (not below it), comments taken out. */
async function sourcesOf(dir: URL): Promise<string[]> {
  const texts: string[] = []
  for await (const entry of Deno.readDir(dir)) {
    if (!entry.isFile || !/\.tsx?$/.test(entry.name) || entry.name.includes(".test.")) continue
    const text = await Deno.readTextFile(new URL(entry.name, dir))
    texts.push(text.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " "))
  }
  return texts
}

/**
 * The texts a source file writes out: quoted strings, template strings and JSX text, each as a
 * pattern that matches a whole rendered run. A `${…}` or `{…}` slot matches any text; a pattern
 * with slots needs whitespace and a word with a lowercase letter outside its slots, which keeps
 * one-word placeholder messages (`Remove ${name}`, `${count} unread`, `${used} of ${limit}`) while
 * dropping formats (`UTC${sign}${hh}`) and identifier templates (`data-${name}`, `${id}-error`).
 */
function toPattern(text: string, slot: RegExp): string | null {
  const pieces = text.replace(/\{" "\}/g, " ").replace(/\s+/g, " ").trim().split(slot)
  if (pieces.length > 1) {
    if (!pieces.some((piece) => /\s/.test(piece))) return null
    if (!pieces.some((piece) => /\p{L}\p{Ll}/u.test(piece))) return null
  } else if (!/\p{L}{2}/u.test(pieces[0])) return null
  return pieces.map((piece) => piece.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+")
}

export function literalPatterns(source: string): RegExp[] {
  const found = new Set<string>()
  const add = (text: string, slot: RegExp) => {
    const pattern = toPattern(text, slot)
    if (pattern) found.add(pattern)
  }
  for (const match of source.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)) add(match[1], /(?!)/)
  for (const match of source.matchAll(/`((?:[^`\\]|\\.)*)`/g)) add(match[1], /\$\{[^}]*\}/)
  for (const match of source.matchAll(/(?<!=)>([^<>]*\p{L}[^<>]*)</gu)) add(match[1], /\{[^{}]*\}/)
  return [...found].map((pattern) => new RegExp(`^${pattern}$`, "u"))
}

/** The interpolated template and JSX patterns the guide's sources write, for caller text lookup. */
export function slotPatterns(source: string): RegExp[] {
  const found = new Set<string>()
  const add = (text: string, slot: RegExp) => {
    const pieces = text.replace(/\{" "\}/g, " ").replace(/\s+/g, " ").trim().split(slot)
    if (pieces.length <= 1) return
    const pattern = toPattern(text, slot)
    if (pattern) found.add(pattern)
  }
  for (const match of source.matchAll(/`((?:[^`\\]|\\.)*)`/g)) add(match[1], /\$\{[^}]*\}/)
  for (const match of source.matchAll(/(?<!=)>([^<>]*\p{L}[^<>]*)</gu)) add(match[1], /\{[^{}]*\}/)
  return [...found].map((pattern) => new RegExp(`^${pattern}$`, "u"))
}

/** The texts the guide's sources write as a quoted string or JSX text, for an exact lookup. */
export function writtenTexts(source: string): Set<string> {
  const texts = new Set<string>()
  const add = (text: string) => texts.add(text.replace(/\s+/g, " ").trim())
  for (const match of source.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)) add(match[1])
  for (const match of source.matchAll(/`((?:[^`\\]|\\.)*)`/g)) add(match[1])
  for (const match of source.matchAll(/(?<!=)>([^<>{}]*)[<{]/g)) add(match[1])
  return texts
}

const ALL_ENGLISH = { ...uiEn, ...systemEn, ...crudEn, ...chartsEn, ...mapEn }

/** The English messages of the component `name` (`<name>.…`), split into exact and slot forms. */
function ownWords(name: string): { exact: ReadonlySet<string>; slots: readonly RegExp[] } {
  const exact = new Set<string>()
  const slots = new Set<string>()
  for (const [key, message] of Object.entries(ALL_ENGLISH)) {
    if (!key.startsWith(`${name}.`)) continue
    for (const text of typeof message === "string" ? [message] : Object.values(message)) {
      if (/\{[^{}]*\}/.test(text)) {
        const pattern = toPattern(text, /\{[^{}]*\}/)
        if (pattern) slots.add(pattern)
      } else {
        exact.add(text)
      }
    }
  }
  return { exact, slots: [...slots].map((pattern) => new RegExp(`^${pattern}$`, "u")) }
}

/**
 * Words a demo passes to its own component that are also that component's default English, so the
 * text alone cannot tell them apart: the guide wrote each one, in the place named.
 */
const CALLER_WORDS: Readonly<Record<string, readonly string[]>> = {
  // `<Kbd>Tab</Kbd>` in the Kbd demo: the key's face is the caller's children.
  Kbd: ["Tab"],
  // The TagInput demo's field label, `label="Tags"`.
  TagInput: ["Tags"],
  // The DateRangePicker demo passes a whole `labels` object to show the prop.
  DateRangePicker: ["Date range", "From", "To", "Cancel", "Apply"],
  // The AttachmentList demo's own heading over the list, "Attachments 7 of 10".
  AttachmentList: ["Attachments"],
  // The CrudEditor UUID demo's row buttons, `Edit {row.name}`, match CrudEditor's "Edit {entity}".
  CrudEditor: ["Edit Billing", "Edit Payroll"],
}

/** Untranslated component runs in `html` for demo `name`, excluding caller text from the guide. */
export function findUntranslated(
  name: string,
  html: string,
  sources: {
    packageName: string
    component: readonly RegExp[]
    guideExact: ReadonlySet<string>
    guideSlots: readonly RegExp[]
  },
): string[] {
  const own = ownWords(name)
  const found: string[] = []
  for (const text of readableTexts(html)) {
    for (const run of untranslatedRuns(text)) {
      // A text the guide writes is the caller's, unless it matches a message of the demo's own
      // component.
      if (sources.guideExact.has(run) && !own.exact.has(run)) continue
      if (
        !sources.guideExact.has(run) &&
        sources.guideSlots.some((pattern) => pattern.test(run)) &&
        !own.slots.some((pattern) => pattern.test(run))
      ) continue
      if (CALLER_WORDS[name]?.includes(run)) continue
      const pattern = sources.component.find((candidate) => candidate.test(run))
      if (pattern) {
        found.push(
          `${name}: ${JSON.stringify(run)} (${sources.packageName} source ${pattern.source})`,
        )
      }
    }
  }
  return found
}

/**
 * The packages whose demos this file guards, each with a section count it must exceed, so a list
 * gone empty fails.
 */
const PACKAGES = [
  { name: "ui", minimum: 50 },
  { name: "system", minimum: 10 },
  { name: "crud", minimum: 9 },
  { name: "charts", minimum: 2 },
  { name: "map", minimum: 0 },
] as const

for (const pkg of PACKAGES) {
  const names = catalogueSections
    .filter((section) => section.package === pkg.name)
    .flatMap((section) => section.names)

  describe(`the ${pkg.name} demos under en-XA`, () => {
    it("show no component text that skipped the catalog", async () => {
      const component = (await sourcesOf(new URL(`../${pkg.name}/`, import.meta.url))).flatMap(
        literalPatterns,
      )
      const guideSources = [
        ...await sourcesOf(new URL("./", import.meta.url)),
        ...await sourcesOf(new URL("./sections/", import.meta.url)),
      ]
      const guideExact = new Set(guideSources.flatMap((source) => [...writtenTexts(source)]))
      const guideSlots = guideSources.flatMap(slotPatterns)
      const found: string[] = []
      for (const name of names) {
        const html = render(
          <I18nContext.Provider value={PSEUDO}>{demoRegistry[name].render()}</I18nContext.Provider>,
        )
        found.push(
          ...findUntranslated(name, html, {
            packageName: pkg.name,
            component,
            guideExact,
            guideSlots,
          }),
        )
      }
      expect([...new Set(found)]).toEqual([])
    })

    it("render the same English with the English catalog as without a provider", () => {
      const differ: string[] = []
      for (const name of names) {
        const bare = render(<>{demoRegistry[name].render()}</>)
        const english = render(
          <I18nContext.Provider value={FULL_ENGLISH}>
            {demoRegistry[name].render()}
          </I18nContext.Provider>,
        )
        if (bare !== english) differ.push(`${name}: ${firstDifference(bare, english)}`)
      }
      expect(differ).toEqual([])
    })

    it("render under the full German catalogs without asking for a key they lack", () => {
      const missing: string[] = []
      const german = createTranslator({
        language: "de",
        catalogs: [
          { source: uiEn, translation: uiDe },
          { source: systemEn, translation: systemDe },
          { source: crudEn, translation: crudDe },
          { source: chartsEn, translation: chartsDe },
          { source: mapEn, translation: mapDe },
        ],
        onMissing: (key) => {
          missing.push(key)
          throw new Error(`no message for ${key}`)
        },
      })
      const failed: string[] = []
      for (const name of names) {
        try {
          render(
            <I18nContext.Provider value={german}>
              {demoRegistry[name].render()}
            </I18nContext.Provider>,
          )
        } catch (error) {
          failed.push(`${name}: ${String(error)}`)
        }
      }
      expect({ missing: [...new Set(missing)], failed }).toEqual({ missing: [], failed: [] })
    })

    it(`covers every ${pkg.name} section`, () => {
      expect(names.length).toBeGreaterThan(pkg.minimum)
    })
  })
}

describe("readableTexts", () => {
  it("reads text and the read attributes, and skips a translate=no subtree", () => {
    const html =
      `<div title="Hint"><span translate="no"><b aria-label="Brand">Acme</b></span><i>Text &amp; more</i><img alt="Photo"></div>`
    expect(readableTexts(html)).toEqual(["Hint", "Text & more", "Photo"])
  })
})

describe("untranslatedRuns", () => {
  it("keeps only the runs outside the pseudo brackets that hold letters", () => {
    expect(untranslatedRuns("⟦Ñéxt~~⟧ 3 / 4 Left")).toEqual(["3 / 4 Left"])
    expect(untranslatedRuns("⟦Pááge⟧ 3")).toEqual([])
  })

  it("treats a message nested in another message's slot as inside the outer brackets", () => {
    expect(untranslatedRuns("⟦⟦Dóñé~~⟧: 12% of frames dropped~⟧")).toEqual([])
    expect(untranslatedRuns("Saved ⟦⟦Dóñé~~⟧: 2.4 s~⟧ Left")).toEqual(["Saved", "Left"])
  })
})

describe("literalPatterns", () => {
  it("keeps one-word placeholder messages from template strings and JSX text", () => {
    const cases: readonly [string, string][] = [
      ["const a = `Remove ${name}`", "Remove tickets.png"],
      ["const a = `${count} unread`", "3 unread"],
      ["const a = `${used} of ${limit}`", "3 of 8"],
      ["const a = `Uploading, ${percent}%`", "Uploading, 70%"],
      ["const a = `In ${place}`", "In Porto"],
      ["<span>{count} left</span>", "2 left"],
      ['<span>{a} of{" "}\n{b}</span>', "3 of 8"],
    ]
    for (const [source, sample] of cases) {
      const patterns = literalPatterns(source)
      expect(patterns.some((pattern) => pattern.test(sample))).toBe(true)
    }
  })

  it("drops format and identifier templates with slots", () => {
    const ignored = [
      "const a = `UTC${sign}${hh}`",
      "const a = `UTC ${sign}${hh}`",
      "const a = `data-${name}`",
      "const a = `${id}-error`",
      "const a = `${x}px`",
      "const a = `${a} — ${b}`",
    ]
    for (const source of ignored) {
      expect(literalPatterns(source)).toEqual([])
    }
  })

  it("keeps plain literal words", () => {
    const patterns = literalPatterns('const a = "Cancel"')
    expect(patterns.some((pattern) => pattern.test("Cancel"))).toBe(true)
  })
})

describe("findUntranslated", () => {
  it("flags an untranslated one-word placeholder message of the demo's own component", () => {
    const component = literalPatterns("const label = `Remove ${name}`")
    const guideSlots = slotPatterns("<Button>Remove {name}</Button>")
    const hits = findUntranslated(
      "AttachmentList",
      '<button aria-label="Remove tickets.png">x</button>',
      { packageName: "ui", component, guideExact: new Set(), guideSlots },
    )
    expect(hits).toEqual(['AttachmentList: "Remove tickets.png" (ui source ^Remove .+$)'])
  })

  it("flags an untranslated counter suffix on AppShell even when another demo writes it", () => {
    const component = literalPatterns("const counter = `${count} unread`")
    const guideSlots = slotPatterns("const counter = `${count} unread`")
    const hits = findUntranslated(
      "AppShell",
      '<a aria-label="⟦Ñóótíífíícáátííóóñš~~⟧, 3 unread">3</a>',
      { packageName: "system", component, guideExact: new Set(), guideSlots },
    )
    expect(hits).toEqual(['AppShell: ", 3 unread" (system source ^.+ unread$)'])
  })

  it("allows caller text from the guide when it is not the demo's own message", () => {
    const component = literalPatterns("const label = `Remove ${name}`")
    const guideSlots = slotPatterns("<Button>Remove {name}</Button>")
    const hits = findUntranslated(
      "ErrorState",
      "<button>Remove Ada</button>",
      { packageName: "ui", component, guideExact: new Set(), guideSlots },
    )
    expect(hits).toEqual([])
  })

  it("allows an exact guide literal that only happens to match a slot message", () => {
    const component = literalPatterns("const label = `Change ${setting}`")
    const hits = findUntranslated(
      "CurrencyField",
      "<button>Change default currency</button>",
      {
        packageName: "ui",
        component,
        guideExact: new Set(["Change default currency"]),
        guideSlots: [],
      },
    )
    expect(hits).toEqual([])
  })
})
