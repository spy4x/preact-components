import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  buildEntries,
  declarationIndex,
  deprecatedSummary,
  describesParameters,
  type DocEntryPoint,
  type Entry,
  exportLine,
  exportLines,
  firstSentence,
  generate,
  kindOf,
  llmsDifferences,
  readLlmsDirectory,
  readmeSummary,
} from "./llms-txt.ts"
import { HEADER, joinLlms, readLlms } from "./llms-join.ts"

const COMMAND = "deno task llms"

describe("llms/<package>.txt, and the llms.txt and llms-full.txt joined from them", () => {
  it("match what the generator writes, file by file", async () => {
    const { files } = await generate()
    const { stale, missing, extra } = llmsDifferences(files, await readLlmsDirectory())
    const problems = [
      ...stale.map((name) => `llms/${name} is out of date`),
      ...missing.map((name) => `llms/${name} is missing`),
      ...extra.map((name) => `llms/${name} belongs to no published package`),
    ]
    expect(problems, `run \`${COMMAND}\``).toEqual([])
  })

  it("join the committed files into what the generator joins", async () => {
    const generated = await generate()
    const read = await readLlms()
    expect(read.llms === generated.llms, `llms.txt differs: run \`${COMMAND}\``).toBe(true)
    expect(read.full === generated.full, `llms-full.txt differs: run \`${COMMAND}\``).toBe(true)
  })

  it("list an export as four tab-separated fields and keep the READMEs in the full file", async () => {
    const { llms, full } = await generate()
    expect(llms).toMatch(/^Badge\tcomponent\t@spy4x\/preact-ui\t\S.+$/m)
    expect(full).toContain("## Components")
  })

  it("start llms.txt with the header and give every other line exactly three tabs", async () => {
    const { llms } = await generate()
    const lines = llms.split("\n")
    expect(lines.slice(0, HEADER.length)).toEqual(HEADER)
    expect(HEADER.filter((line) => !line.startsWith("# ") || line.includes("\t"))).toEqual([])
    const exports = lines.slice(0, -1).filter((line) => !line.startsWith("#"))
    expect(exports.length).toBeGreaterThan(0)
    expect(exports.filter((line) => line.split("\t").length !== 4)).toEqual([])
  })

  it("leave out the props of a listed component and keep the component", async () => {
    const { llms, dropped } = await generate()
    expect(dropped).toContain("@spy4x/preact-ui: BadgeProps")
    expect(llms).not.toMatch(/^BadgeProps\t/m)
    expect(llms).toMatch(/^Badge\t/m)
  })
})

/** An entry of the entry point `@spy4x/pkg` with no summary. */
const entry = (name: string, kind: Entry["kind"], keyword: string): Entry => ({
  name,
  kind,
  keyword,
  summary: "",
  specifier: "@spy4x/pkg",
})

describe("exportLine", () => {
  it("joins name, kind, specifier and summary with one tab each", () => {
    expect(exportLine({ ...entry("Badge", "component", "function"), summary: "A small label." }))
      .toBe("Badge\tcomponent\t@spy4x/pkg\tA small label.")
  })

  it("turns a tab or a line break inside a summary into one space", () => {
    expect(exportLine({ ...entry("clamp", "helper", "function"), summary: "Keeps\ta \n value." }))
      .toBe("clamp\thelper\t@spy4x/pkg\tKeeps a value.")
  })

  it("keeps an empty fourth field for an export with no summary", () => {
    expect(exportLine(entry("BarDatum", "type", "interface"))).toBe("BarDatum\ttype\t@spy4x/pkg\t")
  })
})

describe("describesParameters", () => {
  it("leaves out a type named after a function, a class or createFoo", () => {
    const dropped = describesParameters([
      entry("Badge", "component", "function"),
      entry("BadgeProps", "type", "interface"),
      entry("BadgeLabels", "type", "typeAlias"),
      entry("niceScale", "helper", "function"),
      entry("NiceScaleOptions", "type", "interface"),
      entry("createStore", "helper", "function"),
      entry("StoreConfig", "type", "interface"),
      entry("Client", "component", "class"),
      entry("ClientDeps", "type", "interface"),
    ])
    expect([...dropped].sort()).toEqual([
      "BadgeProps",
      "ClientDeps",
      "NiceScaleOptions",
      "StoreConfig",
    ])
  })

  it("keeps a labels type, which an app fills in and imports by name", () => {
    const dropped = describesParameters([
      entry("PageHero", "component", "function"),
      entry("PageHeroLabels", "type", "interface"),
    ])
    expect([...dropped]).toEqual([])
  })

  it("leaves out the props of a component declared as a constant", () => {
    const dropped = describesParameters([
      entry("Button", "component", "variable"),
      entry("ButtonProps", "type", "typeAlias"),
    ])
    expect([...dropped]).toEqual(["ButtonProps"])
  })

  it("keeps a type named after an interface, a type, an enum or a lower-case constant", () => {
    const dropped = describesParameters([
      entry("Alarm", "type", "interface"),
      entry("AlarmInput", "type", "interface"),
      entry("Range", "type", "typeAlias"),
      entry("RangeOptions", "type", "interface"),
      entry("Tone", "type", "enum"),
      entry("ToneLabels", "type", "interface"),
      entry("palette", "helper", "variable"),
      entry("PaletteConfig", "type", "interface"),
    ])
    expect([...dropped]).toEqual([])
  })

  it("keeps an enum, a type with another ending and a bare suffix", () => {
    const dropped = describesParameters([
      entry("Badge", "component", "function"),
      entry("BadgeOptions", "type", "enum"),
      entry("BadgeTone", "type", "typeAlias"),
      entry("create", "helper", "function"),
      entry("Props", "type", "interface"),
    ])
    expect([...dropped]).toEqual([])
  })
})

describe("exportLines", () => {
  it("sorts the names of one entry point by code unit and keeps the entry points' order", () => {
    const sub = { ...entry("alpha", "helper", "function"), specifier: "@spy4x/pkg/sub" }
    const { lines } = exportLines([
      entry("zeta", "helper", "function"),
      entry("Badge", "component", "function"),
      sub,
      entry("alpha", "helper", "function"),
    ])
    expect(lines.map((line) => line.split("\t")[0] + " " + line.split("\t")[2])).toEqual([
      "Badge @spy4x/pkg",
      "alpha @spy4x/pkg",
      "zeta @spy4x/pkg",
      "alpha @spy4x/pkg/sub",
    ])
  })

  it("keeps a props type whose component is listed under another entry point", () => {
    const { lines, dropped } = exportLines([
      entry("Badge", "component", "function"),
      { ...entry("BadgeProps", "type", "interface"), specifier: "@spy4x/pkg/sub" },
    ])
    expect(dropped).toEqual([])
    expect(lines.length).toBe(2)
  })

  it("names what it leaves out with its import specifier", () => {
    const { lines, dropped } = exportLines([
      entry("Badge", "component", "function"),
      entry("BadgeProps", "type", "interface"),
    ])
    expect(dropped).toEqual(["@spy4x/pkg: BadgeProps"])
    expect(lines).toEqual(["Badge\tcomponent\t@spy4x/pkg\t"])
  })
})

describe("deprecatedSummary", () => {
  it("puts the first sentence of the tag before the summary", () => {
    expect(
      deprecatedSummary("Shows a toast.", [{ kind: "deprecated", doc: "Use `toast`. Gone in 2." }]),
    )
      .toBe("Deprecated: Use `toast`. Shows a toast.")
  })

  it("adds the full stop a tag's text lacks", () => {
    expect(deprecatedSummary("Shows a toast.", [{ kind: "deprecated", doc: "Use `toast`" }]))
      .toBe("Deprecated: Use `toast`. Shows a toast.")
  })

  it("writes the bare word for a tag with no text", () => {
    expect(deprecatedSummary("", [{ kind: "deprecated" }])).toBe("Deprecated.")
  })

  it("returns the summary unchanged without the tag", () => {
    expect(deprecatedSummary("Shows a toast.", [{ kind: "param", doc: "x" }])).toBe(
      "Shows a toast.",
    )
  })
})

describe("firstSentence", () => {
  it("turns an inline link into the linked name", () => {
    expect(firstSentence("Options for {@link preactThemeCss}. More.")).toBe(
      "Options for `preactThemeCss`.",
    )
  })

  it("joins the lines of the first sentence and drops the rest", () => {
    expect(firstSentence("Adds two numbers\nacross lines. Second one.")).toBe(
      "Adds two numbers across lines.",
    )
  })

  it("reads past e.g. and vs. even before a capital", () => {
    expect(firstSentence("Id of a page, e.g. `Badge` vs. Card. Second one.")).toBe(
      "Id of a page, e.g. `Badge` vs. Card.",
    )
  })

  it("reads past a full stop followed by a lower-case word, as after i.e. or etc.", () => {
    expect(firstSentence("Its size, i.e. width, height etc. and depth. Second one.")).toBe(
      "Its size, i.e. width, height etc. and depth.",
    )
  })

  it("ends at etc. before a capital and at the end of the text", () => {
    expect(firstSentence("Colours, sizes etc. Next one.")).toBe("Colours, sizes etc.")
    expect(firstSentence("Colours, sizes etc.")).toBe("Colours, sizes etc.")
  })
})

describe("readmeSummary", () => {
  const readme = [
    "| Export | What it is |",
    "| --- | --- |",
    "| `Widget` | Draws a widget. Second sentence. |",
    "",
    "| Before | Now |",
    "| --- | --- |",
    "| `oldTicks` | `yTicks`, `yFormat` |",
    "",
    "| Component | Subpath | Ports / key props |",
    "| --- | --- | --- |",
    "| `Calendar` | `calendar` | `value`, `onSelect` |",
  ].join("\n")

  it("reads the cell under a description column", () => {
    expect(readmeSummary(readme, "Widget")).toBe("Draws a widget.")
  })

  it("writes nothing for a migration table", () => {
    expect(readmeSummary(readme, "oldTicks")).toBe("")
  })

  it("writes nothing for a props column", () => {
    expect(readmeSummary(readme, "Calendar")).toBe("")
  })
})

describe("kindOf", () => {
  it("names the six kinds, an enum apart from the types because it is also a value", () => {
    expect(kindOf("Props", "interface", false)).toBe("type")
    expect(kindOf("Alias", "typeAlias", false)).toBe("type")
    expect(kindOf("ThemeValue", "enum", false)).toBe("enum")
    expect(kindOf("useThing", "function", false)).toBe("hook")
    expect(kindOf("Button", "function", true)).toBe("component")
    expect(kindOf("DEFAULT_COLOR", "variable", false)).toBe("constant")
    expect(kindOf("clamp", "function", false)).toBe("helper")
    expect(kindOf("VersionError", "class", false)).toBe("helper")
  })

  it("takes the component rule from isComponent, not from the name", () => {
    // A PascalCase class and a PascalCase object are not components by `isComponent`.
    expect(kindOf("Tracker", "class", false)).toBe("helper")
    expect(kindOf("Presets", "variable", false)).toBe("constant")
  })
})

describe("buildEntries", () => {
  /** A package surface with these value exports, the PascalCase ones as components. */
  const surface = (...names: string[]) => ({
    names,
    components: names.filter((name) => /^[A-Z]/.test(name)),
  })

  const TARGET = "file:///other/input.tsx"

  /** This package: re-exports a type another package declares, and declares two names itself. */
  const fixture = (): DocEntryPoint[] => [
    {
      specifier: "@spy4x/pkg",
      symbols: [
        {
          name: "SelectOption",
          declarations: [{ kind: "reference", def: { target: { filename: TARGET } } }],
        },
        {
          name: "niceStep",
          declarations: [{ kind: "function", jsDoc: { doc: "Rounds a step." } }],
        },
        { name: "Thing", declarations: [{ kind: "function" }] },
        {
          name: "oldStep",
          declarations: [{
            kind: "function",
            jsDoc: {
              doc: "Rounds a step.",
              tags: [{ kind: "deprecated", doc: "Use `niceStep`." }],
            },
          }],
        },
      ],
    },
  ]

  /** The other package's symbols, where the type is declared. */
  const index = () =>
    declarationIndex([[{
      name: "SelectOption",
      declarations: [{
        kind: "interface",
        declarationKind: "export",
        location: { filename: TARGET },
        jsDoc: { doc: "One option. More text." },
      }],
    }]])

  it("lists a re-exported type with the kind and JSDoc of its declaration", () => {
    const entries = buildEntries(fixture(), surface("niceStep", "Thing"), "", "@spy4x/pkg", index())
    expect(entries.find((entry) => entry.name === "SelectOption")).toEqual({
      name: "SelectOption",
      kind: "type",
      summary: "One option.",
      specifier: "@spy4x/pkg",
      keyword: "interface",
    })
  })

  it("lists a type re-exported under another name, found by its declaration's line", () => {
    const alias = (line: number): DocEntryPoint[] => [{
      specifier: "@spy4x/pkg",
      symbols: [{
        name: "ShellUser",
        declarations: [{ kind: "reference", def: { target: { filename: TARGET, line } } }],
      }],
    }]
    const declared = declarationIndex([[{
      name: "AccountMenuUser",
      declarations: [{
        kind: "interface",
        declarationKind: "export",
        location: { filename: TARGET, line: 28 },
        jsDoc: { doc: "The signed-in person." },
      }],
    }]])
    expect(buildEntries(alias(28), surface(), "", "@spy4x/pkg", declared)).toEqual([{
      name: "ShellUser",
      kind: "type",
      summary: "The signed-in person.",
      specifier: "@spy4x/pkg",
      keyword: "interface",
    }])
    expect(buildEntries(alias(29), surface(), "", "@spy4x/pkg", declared)).toEqual([])
  })

  it("starts the summary of an export tagged @deprecated with the tag's text", () => {
    const entries = buildEntries(fixture(), surface(), "", "@spy4x/pkg", index())
    expect(entries.find((entry) => entry.name === "oldStep")?.summary).toBe(
      "Deprecated: Use `niceStep`. Rounds a step.",
    )
  })

  it("leaves the summary empty rather than take a wrong README line", () => {
    const readme = "| Before | Now |\n| --- | --- |\n| `Thing` | `a`, `b` |"
    const entries = buildEntries(fixture(), surface("Thing"), readme, "@spy4x/pkg", index())
    expect(entries.find((entry) => entry.name === "Thing")?.summary).toBe("")
  })

  it("calls a PascalCase function a component only when the surface says it is one", () => {
    const kind = (components: string[]) =>
      buildEntries(fixture(), { names: ["Thing"], components }, "", "@spy4x/pkg", index())
        .find((entry) => entry.name === "Thing")?.kind
    expect(kind(["Thing"])).toBe("component")
    expect(kind([])).toBe("helper")
  })

  it("lists the default export of every entry point, not only the first", () => {
    const catalog = (language: string): DocEntryPoint => ({
      specifier: `@spy4x/pkg/i18n/${language}`,
      symbols: [{ name: "default", declarations: [{ kind: "variable" }] }],
    })
    const points = [...fixture(), catalog("ar"), catalog("de"), catalog("ru")]
    const entries = buildEntries(points, surface("default"), "", "@spy4x/pkg", index())
    expect(entries.filter((entry) => entry.name === "default").map((entry) => entry.specifier))
      .toEqual(["@spy4x/pkg/i18n/ar", "@spy4x/pkg/i18n/de", "@spy4x/pkg/i18n/ru"])
  })

  it("throws for a value export that has no declaration", () => {
    expect(() => buildEntries(fixture(), surface("Missing"), "", "@spy4x/pkg", index())).toThrow(
      /exports `Missing`/,
    )
  })
})

describe("llmsDifferences", () => {
  it("names a file whose text differs, one that is not there and one no package writes", () => {
    const expected = { "a.txt": "A\n", "b.txt": "B\n", "c.txt": "C\n" }
    expect(llmsDifferences(expected, { "a.txt": "A\n", "b.txt": "old\n", "gone.txt": "G\n" }))
      .toEqual({ stale: ["b.txt"], missing: ["c.txt"], extra: ["gone.txt"] })
  })

  it("finds nothing when the directory matches", () => {
    expect(llmsDifferences({ "a.txt": "A\n" }, { "a.txt": "A\n" }))
      .toEqual({ stale: [], missing: [], extra: [] })
  })
})

describe("joinLlms", () => {
  it("puts the header first and the packages' lines and READMEs in the order given", () => {
    const { llms, full } = joinLlms([
      { id: "b", name: "@spy4x/b", exports: "B\thelper\t@spy4x/b\tB.\n", readme: "# B\n" },
      { id: "a", name: "@spy4x/a", exports: "A\thelper\t@spy4x/a\tA.\n", readme: "" },
    ])
    expect(llms).toBe(
      `${HEADER.join("\n")}\nB\thelper\t@spy4x/b\tB.\nA\thelper\t@spy4x/a\tA.\n`,
    )
    expect(full.endsWith(
      "<!-- @spy4x/b — b/README.md -->\n\n# B\n\n---\n\n<!-- @spy4x/a — a/README.md -->\n\n\n",
    )).toBe(true)
  })
})
