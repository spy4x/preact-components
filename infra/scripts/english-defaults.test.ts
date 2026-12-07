/**
 * Holds the English each component writes in its own code equal to its package's `i18n/en.ts`
 * (#1097). Without a provider a component shows the English in its code; with the library's
 * English catalog it shows `en.ts`. A rewrite of one without the other makes the two disagree, and
 * `ui-guide/i18n-guard.test.tsx` sees that only for words a guide demo renders. This test reads
 * the sources instead, so it also sees a word behind a click or an error state.
 *
 * `englishDefaults` skips what it cannot read, so each package has a floor: the fewest distinct
 * catalog keys (not call sites) its source files must have compared, set a little under the count
 * measured when this test was written. A scanner change that quietly reads less fails it. A change
 * that removes labels can lower a floor; one that adds them may raise it.
 */

import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import chartsEn from "../../charts/i18n/en.ts"
import crudEn from "../../crud/i18n/en.ts"
import mapEn from "../../map/i18n/en.ts"
import signalsEn from "../../signals/i18n/en.ts"
import systemEn from "../../system/i18n/en.ts"
import uiEn from "../../ui/i18n/en.ts"
import { guardFiles } from "../../theme/spacing-runner.ts"
import { compareDefaults, englishDefaults, type SourceReader } from "./english-defaults.ts"
import { ROOT } from "./workspace.ts"

/** Every package with a catalog, and the fewest distinct keys the scanner must compare in it. */
const PACKAGES = [
  { name: "ui", minimum: 415 },
  { name: "system", minimum: 90 },
  { name: "crud", minimum: 25 },
  { name: "charts", minimum: 12 },
  { name: "map", minimum: 5 },
  { name: "signals", minimum: 1 },
] as const

/** One translator holds every catalog, so a component may use another package's key. */
const CATALOG: Record<string, unknown> = {
  ...uiEn,
  ...systemEn,
  ...crudEn,
  ...chartsEn,
  ...mapEn,
  ...signalsEn,
}

/** A reader over a fixed set of files, for the scanner's own tests. */
function filesOf(files: Record<string, string>): SourceReader {
  return (path) => files[path]
}

const NONE: SourceReader = () => undefined

describe("englishDefaults", () => {
  it("reads a string field as the key <Name>.<field>", () => {
    const source = `const LABELS = { next: "Next", back: 'Back' }\n` +
      `useLabels("Tour", LABELS, labels)`
    expect(englishDefaults(source, "ui/tour.tsx", NONE)).toEqual([
      { key: "Tour.next", english: "Next", where: "ui/tour.tsx:2" },
      { key: "Tour.back", english: "Back", where: "ui/tour.tsx:2" },
    ])
  })

  it("reads a template field with named params as {name} placeholders", () => {
    const source = `labelsFrom(t, "Tour", {\n` +
      `  step: (step: number, total: number) => \`Step \${step} of \${total}\`,\n` +
      `  moved: ({ item }: Moved) => \`Moved \${item}\`,\n` +
      `  left: (at) => \`\${at.count} left\`,\n` +
      `}, undefined, { step: ["step", "total"], moved: "values", left: "values" })`
    expect(englishDefaults(source, "a.ts", NONE).map(({ key, english }) => [key, english]))
      .toEqual([
        ["Tour.step", "Step {step} of {total}"],
        ["Tour.moved", "Moved {item}"],
        ["Tour.left", "{count} left"],
      ])
  })

  it("skips a function field the params do not name, and a body it cannot read", () => {
    const source = `const LABELS = {\n` +
      `  plain: (n: number) => \`\${n} rows\`,\n` +
      `  plural: (n: number) => n === 1 ? "1 row" : \`\${n} rows\`,\n` +
      `  outside: (n: number) => \`\${format(n)} rows\`,\n` +
      `  ...OTHER,\n` +
      `}\n` +
      `useLabels("Rows", LABELS, labels, { plural: ["count"], outside: ["count"] })`
    expect(englishDefaults(source, "a.ts", NONE)).toEqual([])
  })

  it("finds defaults in a file the source imports them from", () => {
    const read = filesOf({ "ui/post-list.tsx": `export const POST_LIST_LABELS = { more: "More" }` })
    const source = `import { POST_LIST_LABELS } from "./post-list.tsx"\n` +
      `useLabels("PostList", POST_LIST_LABELS, labels)`
    expect(englishDefaults(source, "ui/story-tile.tsx", read).map(({ key }) => key))
      .toEqual(["PostList.more"])
  })

  it("resolves a field's value in the file that declares the defaults, not the caller", () => {
    const read = filesOf({
      "ui/page.tsx": `export const PAGE = { empty: (query) => \`Nothing for \${query}\` }`,
      "ui/search.tsx": `import { PAGE } from "./page.tsx"\n` +
        `const RETRY = { again: "Try again" }\n` +
        `export const SEARCH = { empty: PAGE.empty, retry: RETRY.again }`,
    })
    const source = `import { SEARCH } from "./search.tsx"\n` +
      `useLabels("Search", SEARCH, labels, { empty: ["query"] })`
    const found = englishDefaults(source, "ui/palette.tsx", read)
    expect(found.map(({ key, english }) => [key, english])).toEqual([
      ["Search.empty", "Nothing for {query}"],
      ["Search.retry", "Try again"],
    ])
  })

  it("finds a const whose name holds a dollar sign", () => {
    const source = `const $LABELS = { next: "Next" }\nuseLabels("Tour", $LABELS, labels)`
    expect(englishDefaults(source, "a.ts", NONE).map(({ key }) => key)).toEqual(["Tour.next"])
  })

  it("reads translate() with a string, a constant, and a template over its values", () => {
    const source = `const LIMIT = "Too large"\n` +
      `translate(t, "Shell.nav", "Main navigation")\n` +
      `translate(t, "Money.tooLarge", LIMIT)\n` +
      `translate(t, "Edit.label", \`Edit \${current}\`, { value: current })\n` +
      `translate(t, "Due.at", \`Due \${day}\`)\n` +
      '// translate(t, "Comment.word", "Ignored")'
    expect(englishDefaults(source, "a.ts", NONE).map(({ key, english }) => [key, english]))
      .toEqual([
        ["Shell.nav", "Main navigation"],
        ["Money.tooLarge", "Too large"],
        ["Edit.label", "Edit {value}"],
      ])
  })

  it("reads catalogText(t, key) ?? english", () => {
    const source = `const word = catalogText(t, "ModelStore.unknownIssue") ?? "unknown issue"`
    expect(englishDefaults(source, "a.ts", NONE).map(({ english }) => english))
      .toEqual(["unknown issue"])
  })
})

describe("compareDefaults", () => {
  const found = [
    { key: "Tour.next", english: "Next", where: "a.ts:1" },
    { key: "Tour.back", english: "Go back", where: "a.ts:1" },
    { key: "Tour.gone", english: "Gone", where: "a.ts:1" },
    { key: "Rows.count", english: "{count} rows", where: "a.ts:2" },
    { key: "Tour.next", english: "Next", where: "b.ts:3" },
  ]
  const catalog = {
    "Tour.next": "Next",
    "Tour.back": "Back",
    "Rows.count": { one: "{count} row", other: "{count} rows" },
  }

  it("lists drift, skips a missing key and a plural, and counts each key once", () => {
    expect(compareDefaults(found, catalog)).toEqual({
      compared: 2,
      drift: [{ key: "Tour.back", english: "Go back", where: "a.ts:1", catalog: "Back" }],
    })
  })
})

for (const pkg of PACKAGES) {
  describe(`the ${pkg.name} package's English defaults`, () => {
    it("say what its i18n/en.ts says", async () => {
      const paths = (await guardFiles({
        root: ROOT,
        directories: [pkg.name],
        extensions: [".ts", ".tsx"],
      })).filter((path) => !path.startsWith(`${pkg.name}/i18n/`))
      const sources = new Map(
        await Promise.all(
          paths.map(async (path) => [path, await Deno.readTextFile(new URL(path, ROOT))] as const),
        ),
      )
      const read: SourceReader = (path) => sources.get(path)
      const found = [...sources].flatMap(([path, source]) => englishDefaults(source, path, read))
      const { compared, drift } = compareDefaults(found, CATALOG)

      expect(
        drift.map(({ where, key, english, catalog }) =>
          `${where} ${key}: code says ${JSON.stringify(english)}, en.ts ${JSON.stringify(catalog)}`
        ),
      ).toEqual([])
      expect(compared).toBeGreaterThanOrEqual(pkg.minimum)
    })
  })
}
