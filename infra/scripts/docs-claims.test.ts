import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  isUnpublished,
  parseSiblingList,
  playwrightVersionProblems,
  readDocs,
  readPlaywrightPin,
  readSiblingImports,
  readVersions,
  rewriteStaleVersions,
  siblingImports,
  siblingProblems,
  staleVersionProblems,
} from "./docs-claims.ts"
import { ROOT } from "./workspace.ts"

/** A sibling list as `docs/usage.md` writes it, around the given items. */
function usage(items: string[]): string {
  return [
    "## Install",
    "",
    "Which package imports which sibling, read from the files it publishes:",
    "",
    ...items,
    "",
    "JSR resolves a package's own dependencies.",
  ].join("\n")
}

describe("the sibling list in docs/usage.md", () => {
  const actual = new Map([["ui", new Set(["cn", "icons"])], ["cn", new Set<string>()]])
  const cases: { name: string; items: string[]; problems: string[] }[] = [
    {
      name: "passes when every package lists exactly its imports",
      items: ["- `ui` imports `cn` and `icons`.", "- `cn` imports no sibling."],
      problems: [],
    },
    {
      name: "fails when a published package is missing from the list",
      items: ["- `ui` imports `cn` and `icons`."],
      problems: ["`cn` is missing from the list"],
    },
    {
      name: "fails when the list names a sibling the package does not import",
      items: ["- `ui` imports `cn`, `icons` and `signals`.", "- `cn` imports no sibling."],
      problems: ["`ui` is listed as importing `signals`, and does not"],
    },
    {
      name: "fails when the list leaves out a sibling the package imports",
      items: ["- `ui` imports `cn`.", "- `cn` imports no sibling."],
      problems: ["`ui` imports `icons`, unlisted"],
    },
    {
      name: "fails when the list names a package that is not published",
      items: [
        "- `ui` imports `cn` and `icons`.",
        "- `cn` imports no sibling.",
        "- `x` imports `cn`.",
      ],
      problems: ["`x` is listed, and is no published package"],
    },
  ]
  for (const { name, items, problems } of cases) {
    it(name, () => {
      expect(siblingProblems(parseSiblingList(usage(items)), actual)).toEqual(problems)
    })
  }

  const unparseable: { name: string; markdown: string; error: string }[] = [
    { name: "no intro paragraph", markdown: "- `ui` imports `cn`.", error: "no paragraph" },
    { name: "an intro with no list", markdown: usage([]), error: 'no "- " list' },
    {
      name: "a list that does not follow the intro paragraph at once",
      markdown: usage(["Some other paragraph.", "", "- `cn` imports no sibling."]),
      error: 'no "- " list',
    },
    {
      name: "an item in prose form",
      markdown: usage(["- `ui` uses cn and icons."]),
      error: "does not read as",
    },
    {
      name: "a name list without code marks",
      markdown: usage(["- `ui` imports cn and `icons`."]),
      error: "is not a list of names",
    },
    {
      name: "a package listed twice",
      markdown: usage(["- `cn` imports no sibling.", "- `cn` imports no sibling."]),
      error: "listed twice",
    },
  ]
  for (const { name, markdown, error } of unparseable) {
    it(`fails to parse ${name}`, () => {
      expect(() => parseSiblingList(markdown)).toThrow(error)
    })
  }

  it("matches the imports of every package's published files", async () => {
    const markdown = await Deno.readTextFile(new URL("docs/usage.md", ROOT))
    expect(siblingProblems(parseSiblingList(markdown), await readSiblingImports())).toEqual([])
  })
})

describe("reading a package's sibling imports", () => {
  it("counts static, type-only, re-exported, side-effect and dynamic imports", () => {
    const source = [
      `import { cn } from "@spy4x/preact-cn"`,
      `import type { Icon } from "@spy4x/preact-icons/registry"`,
      `export { Button } from "@spy4x/preact-ui/button"`,
      `import "@spy4x/preact-theme/styles"`,
      `const map = await import("@spy4x/preact-map")`,
      `} from "@spy4x/preact-ui-guide"`,
    ].join("\n")
    expect([...siblingImports(source, "system")].sort()).toEqual([
      "cn",
      "icons",
      "map",
      "theme",
      "ui",
      "ui-guide",
    ])
  })

  it("ignores the package's own name and imports inside comments", () => {
    const source = [
      ` * import { X } from "@spy4x/preact-charts"`,
      `// import { Y } from "@spy4x/preact-map"`,
      `/* import("@spy4x/preact-crud") */`,
      `import { Z } from "@spy4x/preact-ui/z"`,
    ].join("\n")
    expect([...siblingImports(source, "ui")]).toEqual([])
  })

  const files: { path: string; patterns: string[]; unpublished: boolean }[] = [
    { path: "button.tsx", patterns: ["examples/"], unpublished: false },
    { path: "button.test.tsx", patterns: [], unpublished: true },
    { path: "nested/date.test.ts", patterns: [], unpublished: true },
    { path: "examples/regions.tsx", patterns: ["examples/"], unpublished: true },
    { path: "testdata/deep/island.tsx", patterns: ["testdata/"], unpublished: true },
    { path: "coverage.ts", patterns: ["coverage.ts"], unpublished: true },
    { path: "sections/coverage.ts", patterns: ["coverage.ts"], unpublished: false },
    { path: "i18n/de.lock", patterns: ["i18n/*.lock"], unpublished: true },
  ]
  for (const { path, patterns, unpublished } of files) {
    it(`treats ${path} under ${JSON.stringify(patterns)} as ${unpublished ? "un" : ""}published`, () => {
      expect(isUnpublished(path, patterns)).toBe(unpublished)
    })
  }
})

describe("versions in the docs", () => {
  const versions = new Map([["theme", "18.1.4"], ["playwright", "18.1.4"]])
  const cases: { name: string; text: string; problems: number }[] = [
    {
      name: "fails on a caret range of an older major",
      text: "jsr:@spy4x/preact-theme@^10.11.0/lint",
      problems: 1,
    },
    {
      name: "fails on an exact older major",
      text: "npm:@jsr/spy4x__preact-playwright@17.0.0",
      problems: 1,
    },
    {
      name: "passes on the same major, an older minor",
      text: "jsr:@spy4x/preact-theme@^18.0.0",
      problems: 0,
    },
    {
      name: "passes on the current version",
      text: "@jsr/spy4x__preact-playwright@18.1.4",
      problems: 0,
    },
    { name: "ignores a package outside the workspace", text: "npm:preact@^10.29.8", problems: 0 },
    {
      name: "ignores an unknown @spy4x/preact- name",
      text: "jsr:@spy4x/preact-old@^1.0.0",
      problems: 0,
    },
  ]
  for (const { name, text, problems } of cases) {
    it(name, () => {
      expect(staleVersionProblems("doc.md", text, versions)).toHaveLength(problems)
    })
  }

  it("rewrites an older major to the current version, keeping its range and older minors", () => {
    const next = new Map([["theme", "19.2.0"], ["playwright", "19.2.0"]])
    const text = [
      `"plugins": ["jsr:@spy4x/preact-theme@^18.1.4/lint"]`,
      `"npm:@jsr/spy4x__preact-playwright@18.1.4"`,
      "jsr:@spy4x/preact-theme@^19.0.0 and npm:preact@^10.29.8",
    ].join("\n")
    const rewritten = rewriteStaleVersions(text, next)
    expect(rewritten).toBe([
      `"plugins": ["jsr:@spy4x/preact-theme@^19.2.0/lint"]`,
      `"npm:@jsr/spy4x__preact-playwright@19.2.0"`,
      "jsr:@spy4x/preact-theme@^19.0.0 and npm:preact@^10.29.8",
    ].join("\n"))
    expect(staleVersionProblems("doc.md", rewritten, next)).toEqual([])
  })

  it("replaces whole wildcard and prerelease versions, preserving paths and punctuation", () => {
    const next = new Map([["theme", "19.2.0"]])
    const text = "jsr:@spy4x/preact-theme@~18.x/lint, npm:@jsr/spy4x__preact-theme@18.0.0-rc.1."
    expect(rewriteStaleVersions(text, next)).toBe(
      "jsr:@spy4x/preact-theme@~19.2.0/lint, npm:@jsr/spy4x__preact-theme@19.2.0.",
    )
  })

  it("leaves current and newer majors, unknown packages, prose and links alone", () => {
    const text = [
      "@spy4x/preact-theme@18.x and @spy4x/preact-theme@19.0.0-rc.1",
      "@spy4x/preact-other@17.x, every later 17.x, https://example.org/v17.0.0-rc.1",
    ].join("\n")
    expect(rewriteStaleVersions(text, versions)).toBe(text)
  })

  it("names no older major of a workspace package in any doc", async () => {
    const versions = await readVersions()
    const problems = [...await readDocs()].flatMap(([file, text]) =>
      staleVersionProblems(file, text, versions)
    )
    expect(problems).toEqual([])
  })
})

describe("Playwright versions in docs/app-checks.md", () => {
  it("passes when every version is the pin", () => {
    const text = "npm i -D @playwright/test@1.64.0\nimage: playwright:v1.64.0-noble"
    expect(playwrightVersionProblems(text, "1.64.0")).toEqual([])
  })

  it("fails on a package or image version other than the pin", () => {
    const text = "npm i -D @playwright/test@1.57.0\nimage: playwright:v1.57.0-noble"
    expect(playwrightVersionProblems(text, "1.64.0")).toHaveLength(2)
  })

  it("fails when the doc names no Playwright version", () => {
    expect(playwrightVersionProblems("no versions here", "1.64.0")).toEqual([
      "names no Playwright version",
    ])
  })

  it("names only the playwright-core version pages/deno.json pins", async () => {
    const text = await Deno.readTextFile(new URL("docs/app-checks.md", ROOT))
    expect(playwrightVersionProblems(text, await readPlaywrightPin())).toEqual([])
  })
})
