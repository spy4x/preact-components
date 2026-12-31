import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { stub } from "@std/testing/mock"
import {
  assertSummaries,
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
  missedSearches,
  readmeSummary,
  RECALL_SEARCHES,
  summaryProblem,
} from "./llms-txt.ts"
import {
  commonVersion,
  header,
  joinLlms,
  LLMS_DIRECTORY,
  publishedPackages,
  readLlms,
  SITE,
} from "./llms-join.ts"
import { ROOT } from "./workspace.ts"

describe("llms.txt and llms-full.txt, built in memory from the packages as they are now", () => {
  it("list an export as four tab-separated fields and keep the READMEs in the full file", async () => {
    const { llms, full } = await generate()
    expect(llms).toMatch(/^Badge\tcomponent\t@spy4x\/preact-ui\t\S.+$/m)
    expect(full).toContain("## Components")
  })

  it("start llms.txt with the versioned header and deno doc command, and give every other line exactly three tabs", async () => {
    const version = commonVersion(await publishedPackages())
    const expectedHeader = header(version)
    const { llms } = await generate()
    const lines = llms.split("\n")
    expect(lines[0]).toMatch(
      /^# preact-components \d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?: the exports of the @spy4x\/preact-\* packages on JSR, one per line\.$/,
    )
    expect(lines).toContain(
      `# Signature: NO_COLOR=1 deno doc --minimum-dependency-age=0 --filter <Name> jsr:@spy4x/<pkg>@${version}/<entry>`,
    )
    expect(lines.slice(0, expectedHeader.length)).toEqual(expectedHeader)
    expect(expectedHeader.filter((line) => !line.startsWith("# ") || line.includes("\t"))).toEqual(
      [],
    )
    const exports = lines.slice(0, -1).filter((line) => !line.startsWith("#"))
    expect(exports.length).toBeGreaterThan(0)
    expect(exports.filter((line) => line.split("\t").length !== 4)).toEqual([])
  })

  it("matches representative recall searches against the generated llms.txt", async () => {
    const { llms } = await generate()
    expect(missedSearches(llms, RECALL_SEARCHES)).toEqual([])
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

describe("the committed llms/<package>.txt files", () => {
  it("hold only lines of four tab-separated fields", async () => {
    const directory = new URL(`${LLMS_DIRECTORY}/`, ROOT)
    const problems: string[] = []
    for await (const { name } of Deno.readDir(directory)) {
      const lines = (await Deno.readTextFile(new URL(name, directory))).trimEnd().split("\n")
      lines.forEach((line, index) => {
        if (line.split("\t").length !== 4) problems.push(`llms/${name}:${index + 1}: ${line}`)
      })
    }
    expect(
      problems,
      "only `deno task release:bump` writes llms/: run `git checkout origin/main -- llms/`",
    ).toEqual([])
  })
})

describe("readLlms", () => {
  /** Runs {@linkcode readLlms} on this repository with `llms/cn.txt` failing to read. */
  const readWithout = async (error: Error) => {
    const read = Deno.readTextFile
    using _ = stub(
      Deno,
      "readTextFile",
      (path, options) =>
        String(path).endsWith("/llms/cn.txt") ? Promise.reject(error) : read(path, options),
    )
    return await readLlms()
  }

  it("joins the other packages when one has no file yet, and keeps that package's README", async () => {
    const all = await readLlms()
    const { llms, full } = await readWithout(new Deno.errors.NotFound())
    const withoutCn = all.llms.split("\n").filter((line) =>
      line.split("\t")[2] !== "@spy4x/preact-cn"
    )
    expect(withoutCn.length).toBeLessThan(all.llms.split("\n").length)
    expect(llms.split("\n")).toEqual(withoutCn)
    expect(full).toBe(all.full)
  })

  it("throws when a file is there and cannot be read", async () => {
    await expect(readWithout(new Deno.errors.PermissionDenied("no access"))).rejects.toThrow(
      "no access",
    )
  })
})

describe("header", () => {
  it("carries the version and deno doc command in comment lines without tabs", () => {
    const lines = header("1.2.3")
    expect(lines[0]).toBe(
      "# preact-components 1.2.3: the exports of the @spy4x/preact-* packages on JSR, one per line.",
    )
    expect(lines).toContain(
      "# Signature: NO_COLOR=1 deno doc --minimum-dependency-age=0 --filter <Name> jsr:@spy4x/<pkg>@1.2.3/<entry>",
    )
    expect(lines.filter((line) => !line.startsWith("# ") || line.includes("\t"))).toEqual([])
  })

  it("throws when version is empty or blank", () => {
    expect(() => header("")).toThrow(/version/)
    expect(() => header("   ")).toThrow(/version/)
  })
})

describe("commonVersion", () => {
  it("returns the single version shared by all packages", () => {
    expect(commonVersion([{ id: "a", version: "1.2.3" }, { id: "b", version: "1.2.3" }]))
      .toBe("1.2.3")
  })

  it("throws when empty, missing a version, or packages disagree", () => {
    expect(() => commonVersion([])).toThrow(/no published packages/)
    expect(() => commonVersion([{ id: "a" }])).toThrow(/a\/deno\.json declares no version/)
    expect(() => commonVersion([{ id: "a", version: "  " }])).toThrow(
      /a\/deno\.json declares no version/,
    )
    expect(() => commonVersion([{ id: "a", version: "1.2.3" }, { id: "b", version: "2.0.0" }]))
      .toThrow(/a=1\.2\.3, b=2\.0\.0/)
  })
})

describe("summaryProblem", () => {
  it("rejects empty, whitespace-only, period-only and backtick-only summaries", () => {
    for (const summary of ["", "   ", ".", "``."]) {
      expect(summaryProblem(summary, "Badge")).toBe("empty summary")
    }
  })

  it("rejects summaries that only repeat the name verbatim or split into words", () => {
    expect(summaryProblem("Badge", "Badge")).toBe("summary only repeats the export name")
    expect(summaryProblem("badge.", "Badge")).toBe("summary only repeats the export name")
    expect(summaryProblem("`Badge`.", "Badge")).toBe("summary only repeats the export name")
    expect(summaryProblem("DateRange.", "DateRange")).toBe("summary only repeats the export name")
    expect(summaryProblem("Date range.", "DateRange")).toBe("summary only repeats the export name")
    expect(summaryProblem("HTML element.", "HTMLElement")).toBe(
      "summary only repeats the export name",
    )
  })

  it("rejects summaries ending in e.g. or i.e.", () => {
    for (const summary of ["An icon, e.g.", "Short form, i.e.", "e.g.", "An icon, E.G."]) {
      expect(summaryProblem(summary, "Icon")).toBe(
        "ends in an incomplete abbreviation (e.g. or i.e.)",
      )
    }
  })

  it("accepts valid summaries including mid-sentence e.g. and name-plus-explanation", () => {
    expect(summaryProblem('Identifier of one page, e.g. `"ui"`.', "GuidePageId")).toBe(null)
    expect(summaryProblem("Badge displays a short status label.", "Badge")).toBe(null)
    expect(summaryProblem("Props of `Badge`.", "BadgeProps")).toBe(null)
    expect(summaryProblem("A pie.", "Pie")).toBe(null)
  })
})

describe("assertSummaries", () => {
  it("passes when every entry has a valid summary", () => {
    expect(() =>
      assertSummaries(
        [{ ...entry("Badge", "component", "function"), summary: "Displays a short status label." }],
        "@spy4x/pkg",
      )
    ).not.toThrow()
  })

  it("throws one error listing every offending entry", () => {
    const entries = [
      { ...entry("Empty", "helper", "function"), summary: "" },
      { ...entry("DateRange", "type", "interface"), summary: "Date range." },
      { ...entry("Truncated", "helper", "function"), summary: "Formats a value, e.g." },
      { ...entry("Good", "helper", "function"), summary: "Formats a date." },
    ]
    expect(() => assertSummaries(entries, "@spy4x/pkg")).toThrow(
      new RegExp(
        "@spy4x/pkg: Empty \\(empty summary\\)\\n" +
          "@spy4x/pkg: DateRange \\(summary only repeats the export name\\)\\n" +
          "@spy4x/pkg: Truncated \\(ends in an incomplete abbreviation \\(e\\.g\\. or i\\.e\\.\\)\\)",
      ),
    )
  })
})

describe("missedSearches", () => {
  const sample = [
    "# archive icon on a comment line",
    "DateRangePicker\tcomponent\t@spy4x/ui\tPicks a Date Picker range.",
    "Other\tcomponent\t@spy4x/ui\tHas an empty state message.",
    "IconArchive\tcomponent\t@spy4x/icons\tLucide outline archive glyph.",
  ].join("\n")

  it("matches case-insensitively on the named export line only", () => {
    expect(missedSearches(sample, [["DATE PICKER", "DateRangePicker"]])).toEqual([])
    expect(missedSearches(sample, [["empty state", "EmptyState"]])).toEqual([
      ["empty state", "EmptyState"],
    ])
    expect(missedSearches(sample, [["archive icon", "IconArchive"]])).toEqual([
      ["archive icon", "IconArchive"],
    ])
    expect(missedSearches(sample, [["missing", "DateRangePicker"]])).toEqual([
      ["missing", "DateRangePicker"],
    ])
    expect(missedSearches("", [["date picker", "DateRangePicker"]])).toEqual([
      ["date picker", "DateRangePicker"],
    ])
  })
})

describe("joinLlms", () => {
  it("points llms.txt and llms-full.txt at ui.antonshubin.com", () => {
    expect(SITE).toBe("https://ui.antonshubin.com")
    expect(header("1.2.3")).toContain("# Full READMEs: https://ui.antonshubin.com/llms-full.txt")
    const { full } = joinLlms([], "1.2.3")
    expect(full).toContain(
      "More: live guide https://ui.antonshubin.com/ · the full package READMEs https://ui.antonshubin.com/llms-full.txt",
    )
  })

  it("puts the header first and the packages' lines and READMEs in the order given", () => {
    const { llms, full } = joinLlms([
      { id: "b", name: "@spy4x/b", exports: "B\thelper\t@spy4x/b\tB.\n", readme: "# B\n" },
      { id: "a", name: "@spy4x/a", exports: "A\thelper\t@spy4x/a\tA.\n", readme: "" },
    ], "1.2.3")
    expect(llms).toBe(
      `${header("1.2.3").join("\n")}\nB\thelper\t@spy4x/b\tB.\nA\thelper\t@spy4x/a\tA.\n`,
    )
    expect(full.endsWith(
      "<!-- @spy4x/b — b/README.md -->\n\n# B\n\n---\n\n<!-- @spy4x/a — a/README.md -->\n\n\n",
    )).toBe(true)
  })
})
