import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  CATALOGUED,
  type Docs,
  exportListProblems,
  type PackageSurface,
  readDocs,
  readPackages,
  renderComponents,
} from "./export-lists.ts"

const START = "<!-- generated:components:start -->"
const END = "<!-- generated:components:end -->"

/** A package README with prose around a "Components" block that holds `lines`. */
function readmeOf(...lines: string[]): string {
  const block = lines.length ? [START, "", ...lines, "", END] : [START, "", END]
  return ["# Title", "", "## Components", "", "Each line.", "", ...block, "", "After.", ""]
    .join("\n")
}

const MARKER_PROBLEM = "crud/README.md needs exactly one " +
  `"${START}" line, then one "${END}" line, under "## Components"`

/** Each way a README's marker pair can be wrong, with a README that has the fault. */
function brokenMarkers(): [fault: string, text: string][] {
  const good = readmeOf("- `Widget` (`widget`): `value`")
  return [
    ["missing", good.replace(`${START}\n`, "").replace(`${END}\n`, "")],
    ["missing the end", good.replace(`${END}\n`, "")],
    ["duplicated", good + good],
    ["reversed", good.replace(START, "x").replace(END, START).replace("x", END)],
    ["under another heading", good.replace("Each line.", "## Usage")],
    ["around another heading", good.replace(END, `## Usage\n\n${END}`)],
  ]
}

/** One package per catalogued id plus `cn`, each exporting one component from its own subpath. */
function packages(): Record<string, PackageSurface> {
  const surfaces: Record<string, PackageSurface> = {
    cn: { names: ["cn"], components: [], subpaths: {} },
  }
  for (const id of CATALOGUED) {
    surfaces[id] = {
      names: [`Widget`, `widgetHelper`],
      components: [`Widget`],
      subpaths: { widget: [`Widget`] },
    }
  }
  return surfaces
}

/**
 * Docs that agree with {@link packages}: every row, every install line, every README link, every
 * component.
 */
function docs(): Docs {
  const ids = Object.keys(packages())
  const contents: Record<string, string> = { cn: "`cn()`", map: "`Widget`, `widgetHelper`" }
  const rows = ids.map((id) => `| \`${id}/\` | ${contents[id] ?? "`Widget`"} |`)
  const summary = ["| Directory | Contents |", "| --- | --- |", ...rows].join("\n")
  const packageReadmes: Record<string, string> = {}
  for (const id of CATALOGUED) {
    packageReadmes[id] = readmeOf("- `Widget` (`widget`): `value`")
  }
  return {
    readme: [
      "## Packages",
      "",
      "| Package | What it holds |",
      "| --- | --- |",
      ...ids.map((id) => `| [\`@spy4x/preact-${id}\`](${id}/README.md) | ${id} |`),
    ].join("\n"),
    usage: ["## Install", "", ...ids.map((id) => `deno add jsr:@spy4x/preact-${id}`)].join("\n"),
    maintaining: `## Scope\n\n${summary}\n`,
    packageReadmes,
  }
}

describe("export lists", () => {
  it("finds no drift between the docs and the packages' real exports", async () => {
    const real = await readPackages()
    expect(exportListProblems(await readDocs(Object.keys(real)), real)).toEqual([])
  })

  it("reports nothing when every document agrees with the exports", () => {
    expect(exportListProblems(docs(), packages())).toEqual([])
  })

  it("reports a summary row that names something its package does not export", () => {
    const input = docs()
    input.maintaining = input.maintaining.replace(
      "| `ui/` | `Widget` |",
      "| `ui/` | `Widget`, `Gadget` |",
    )
    expect(exportListProblems(input, packages())).toEqual([
      "docs/maintaining.md lists `Gadget` under ui/, which ui does not export",
    ])
  })

  it("reports an export a complete summary row leaves out", () => {
    const surfaces = packages()
    surfaces.cn.names.push("cx")
    expect(exportListProblems(docs(), surfaces)).toEqual([
      "docs/maintaining.md's cn/ row does not name `cx`, which cn exports",
    ])
  })

  it("reports a summary row for a directory that is not a published package", () => {
    const input = docs()
    input.maintaining = input.maintaining.replace(
      "| `ui/` | `Widget` |",
      "| `ui/` | `Widget` |\n| `auth/` | `Login`, `Nav` |",
    )
    expect(exportListProblems(input, packages())).toEqual([
      "docs/maintaining.md has a row for auth/, which is not a published package",
    ])
  })

  it("accepts the pages/ row, which publishes nothing", () => {
    const input = docs()
    input.maintaining = input.maintaining.replace(
      "| `ui/` | `Widget` |",
      "| `ui/` | `Widget` |\n| `pages/` | demo app, not published |",
    )
    expect(exportListProblems(input, packages())).toEqual([])
  })

  it("accepts a subpath name in a summary row", () => {
    const input = docs()
    input.maintaining = input.maintaining.replace(
      "| `ui/` | `Widget` |",
      "| `ui/` | `Widget`, `widget` |",
    )
    expect(exportListProblems(input, packages())).toEqual([])
  })

  it("reports a published package with no summary row", () => {
    const input = docs()
    input.maintaining = input.maintaining.replace("| `system/` | `Widget` |\n", "")
    expect(exportListProblems(input, packages())).toEqual([
      "docs/maintaining.md has no row for the published package system/",
    ])
  })

  it("reports an install line for no package and a package with no install line", () => {
    const input = docs()
    input.usage = input.usage.replace(
      "deno add jsr:@spy4x/preact-cn",
      "deno add jsr:@spy4x/preact-nav",
    )
    expect(exportListProblems(input, packages())).toEqual([
      "docs/usage.md installs nav, which is not a package",
      "docs/usage.md has no `deno add` line for cn",
    ])
  })

  it("reports a published package the README's Packages table does not link", () => {
    const input = docs()
    input.readme = input.readme.replace("](map/README.md)", "](map/)")
    expect(exportListProblems(input, packages())).toEqual([
      "README.md's Packages table does not link map/README.md",
    ])
  })

  it("does not count a README link outside the Packages table", () => {
    const input = docs()
    input.readme = input.readme.replace(/^.*\(crud\/README\.md\).*\n?/m, "") +
      "\n\n## Development\n\n| [crud](crud/README.md) | |\n"
    expect(exportListProblems(input, packages())).toEqual([
      "README.md's Packages table does not link crud/README.md",
    ])
  })

  it("accepts a component the block does not list, which the release adds", () => {
    const surfaces = packages()
    surfaces.ui.names.push("Gadget")
    surfaces.ui.components.push("Gadget")
    expect(exportListProblems(docs(), surfaces)).toEqual([])
  })

  it("accepts the empty block of a new package", () => {
    const input = docs()
    input.packageReadmes.ui = readmeOf()
    expect(exportListProblems(input, packages())).toEqual([])
  })

  it("reports a listed name the package does not export, inside the block and outside it", () => {
    const input = docs()
    input.packageReadmes.system = readmeOf("- `Nav`: `items`") +
      "\n| Component | Subpath |\n| --- | --- |\n| `Gone` | |\n\n- `Lost`: `items`\n"
    expect(exportListProblems(input, packages()).toSorted()).toEqual([
      "system/README.md lists the component `Gone`, which system does not export",
      "system/README.md lists the component `Lost`, which system does not export",
      "system/README.md lists the component `Nav`, which system does not export",
    ])
  })

  it("checks every component a Components row names, not only the first", () => {
    const input = docs()
    input.packageReadmes.ui = input.packageReadmes.ui.replace(
      "- `Widget` (",
      "- `Widget`, `Gadget` (",
    )
    expect(exportListProblems(input, packages())).toEqual([
      "ui/README.md says `widget` exports `Gadget`, and it does not",
      "ui/README.md lists the component `Gadget`, which ui does not export",
    ])
  })

  it("requires no Components row for an exported enum named like a component", () => {
    const surfaces = packages()
    surfaces.ui.names.push("Interval")
    expect(exportListProblems(docs(), surfaces)).toEqual([])
  })

  it("reports a Components row for an export that is not a component", () => {
    const surfaces = packages()
    surfaces.ui.names.push("Interval")
    const input = docs()
    input.packageReadmes.ui = readmeOf("- `Interval`: `value`")
    expect(exportListProblems(input, surfaces)).toEqual([
      "ui/README.md lists `Interval` as a component, and it is not one: name it among the helpers " +
      "instead",
    ])
  })

  it("reads an exported enum as no component and a function component as one", async () => {
    const { ui } = await readPackages()
    expect(ui.names).toContain("BillingInterval")
    expect(ui.components).not.toContain("BillingInterval")
    expect(ui.components).not.toContain("SubscriptionStatus")
    expect(ui.components).toContain("PricingTable")
  })

  it("reports a row whose subpath does not export its component", () => {
    const input = docs()
    input.packageReadmes.charts = input.packageReadmes.charts.replace("`widget`", "`gadget`")
    expect(exportListProblems(input, packages())).toEqual([
      "charts/README.md says `gadget` exports `Widget`, and it does not",
    ])
  })

  for (const [fault, text] of brokenMarkers()) {
    it(`reports a README whose markers are ${fault}`, () => {
      const input = docs()
      input.packageReadmes.crud = text
      expect(exportListProblems(input, packages())).toEqual([MARKER_PROBLEM])
    })
  }

  it("does not read a parenthesised name after the colon as the subpath", () => {
    const input = docs()
    input.packageReadmes.map = readmeOf("- `Widget`: wraps one of the two (`gadget`): either")
    expect(exportListProblems(input, packages())).toEqual([])
  })
})

describe("renderComponents", () => {
  /** A package that exports each name from a subpath of its own, except `Root`. */
  const surface = (...names: string[]): PackageSurface => ({
    names,
    components: names,
    subpaths: Object.fromEntries(
      names.filter((name) => name !== "Root").map((name) => [name.toLowerCase(), [name]]),
    ),
  })
  const summaries = new Map(
    ["Alpha", "Beta", "Delta", "Omega", "Root"].map((name) => [name, `Draws ${name}.`]),
  )
  const BETA = "- `Beta` (`beta`): `value`"
  const OMEGA = "- `Omega` (`omega`): `value`"

  it("adds a missing component before the first listed name that sorts after it", () => {
    expect(
      renderComponents("ui", readmeOf(BETA, OMEGA), surface("Beta", "Delta", "Omega"), summaries),
    )
      .toBe(readmeOf(BETA, "- `Delta` (`delta`): Draws Delta.", OMEGA))
  })

  it("adds several missing components in sorted order", () => {
    const all = surface("Root", "Omega", "Delta", "Beta", "Alpha")
    expect(renderComponents("ui", readmeOf(BETA), all, summaries)).toBe(readmeOf(
      "- `Alpha` (`alpha`): Draws Alpha.",
      BETA,
      "- `Delta` (`delta`): Draws Delta.",
      "- `Omega` (`omega`): Draws Omega.",
      "- `Root`: Draws Root.",
    ))
  })

  it("leaves out the subpath of a component only the package root exports", () => {
    expect(renderComponents("map", readmeOf(BETA), surface("Beta", "Root"), summaries))
      .toBe(readmeOf(BETA, "- `Root`: Draws Root."))
  })

  it("keeps listed lines in their order, their text and their continuation lines", () => {
    const lines = [OMEGA, `${BETA}\n  and more`]
    expect(
      renderComponents("ui", readmeOf(...lines), surface("Beta", "Omega", "Root"), summaries),
    ).toBe(readmeOf(...lines, "- `Root`: Draws Root."))
  })

  it("fills an empty block", () => {
    expect(renderComponents("ui", readmeOf(), surface("Beta", "Alpha"), summaries)).toBe(
      readmeOf("- `Alpha` (`alpha`): Draws Alpha.", "- `Beta` (`beta`): Draws Beta."),
    )
  })

  it("returns the same text when no component is missing, several in one row included", () => {
    const readme = readmeOf("- `Omega`, `Alpha` (`omega`): `value`", BETA)
    expect(renderComponents("ui", readme, surface("Alpha", "Beta", "Omega"), new Map()))
      .toBe(readme)
  })

  it("adds a component that only a row outside the block names", () => {
    const outside = "\n- `Alpha`: see below\n"
    expect(renderComponents("ui", readmeOf(BETA) + outside, surface("Alpha", "Beta"), summaries))
      .toBe(readmeOf("- `Alpha` (`alpha`): Draws Alpha.", BETA) + outside)
  })

  it("refuses a missing component that has no summary, naming the README", () => {
    expect(() => renderComponents("ui", readmeOf(BETA), surface("Beta", "Delta"), new Map()))
      .toThrow("ui/README.md")
  })

  for (const [fault, text] of brokenMarkers()) {
    it(`refuses a README whose markers are ${fault}`, () => {
      expect(() => renderComponents("crud", text, surface("Beta"), summaries))
        .toThrow(MARKER_PROBLEM)
    })
  }

  it("lists every component of the real READMEs and changes nothing outside the markers", async () => {
    const real = await readPackages()
    const { packageReadmes } = await readDocs(Object.keys(real))
    const outside = (text: string) => [text.split(START)[0], text.split(END)[1]]
    for (const id of CATALOGUED) {
      const { names, subpaths } = real[id]
      const components = [...real[id].components, "Aaa", "Zzz"]
      const stubs = new Map(components.map((name) => [name, "A stub."]))
      const before = packageReadmes[id]
      const after = renderComponents(id, before, { names, components, subpaths }, stubs)
      expect(outside(after)).toEqual(outside(before))
      const block = after.split(START)[1].split(END)[0]
      const unlisted = components.filter((name) => !block.includes(`\`${name}\``))
      expect(unlisted, `${id}/README.md lists every component`).toEqual([])
    }
  })
})
