import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  AUTO_DARK_ATTRIBUTE,
  AUTO_DARK_SOURCES,
  autoDarkRegion,
  type AutoDarkSource,
  blockDeclarations,
  declarationsOf,
  REGION_END,
  REGION_START,
  withAutoDark,
} from "./auto-dark.ts"

/** A stylesheet's dark block, and the region the generator should write beside it. */
const FIXTURE: AutoDarkSource = {
  file: "fixture.css",
  darkSelector: ".dark",
  autoSelector: "[data-theme-auto]",
  extra: ["color-scheme: dark"],
}

describe("the auto-dark regions", () => {
  for (const source of AUTO_DARK_SOURCES) {
    it(`keep ${source.file} exactly what auto-dark.ts writes from its dark blocks`, async () => {
      const css = await Deno.readTextFile(new URL(source.file, import.meta.url))
      expect(css).toContain(REGION_START)
      expect(css).toContain(REGION_END)
      expect(css).toBe(withAutoDark(css, source))
    })
  }

  it("copy every dark token of tokens.css under the marker, the dark query and the tokens layer", async () => {
    const css = await Deno.readTextFile(new URL("./tokens.css", import.meta.url))
    const region = css.slice(css.indexOf(REGION_START), css.indexOf(REGION_END))
    const darkBody = css.slice(
      css.indexOf("  .dark {"),
      css.indexOf("  }", css.indexOf("  .dark {")),
    )
    expect(region).toContain(
      `@media (prefers-color-scheme: dark) {\n    [${AUTO_DARK_ATTRIBUTE}] {`,
    )
    for (const declaration of declarationsOf(darkBody.slice(darkBody.indexOf("{") + 1))) {
      expect(region).toContain(`${declaration};`)
    }
    expect(region).toContain("color-scheme: dark;")
    // Inside the tokens layer, as `.dark` is: before the layer's closing brace.
    const layerStart = css.indexOf("@layer theme.preact-tokens {")
    expect(layerStart).toBeLessThan(css.indexOf(REGION_START))
    expect(css.indexOf(REGION_END)).toBeLessThan(css.lastIndexOf("}"))
  })

  it("copy ink's one block, unlayered, with no accent token since #752", async () => {
    const css = await Deno.readTextFile(new URL("./ink.css", import.meta.url))
    const region = css.slice(css.indexOf(REGION_START), css.indexOf(REGION_END))
    const selector = `[${AUTO_DARK_ATTRIBUTE}][data-theme="ink"]`
    expect(region.split(`${selector} {`).length).toBe(2)
    expect(region).toContain("--color-canvas: oklch(0.15 0.012 260);")
    expect(region).not.toContain("@layer")
    expect(region).not.toContain("--color-primary")
  })
})

describe("autoDarkRegion", () => {
  it("writes the dark block's declarations under the marker, without its comments", () => {
    const css =
      `.dark {\n  /* why */\n  --a: red; /* tone */\n  --b: color-mix(in oklab,\n    red 30%, transparent);\n}\n` +
      `${REGION_START}\n${REGION_END}\n`
    expect(autoDarkRegion(css, FIXTURE)).toBe(
      "@media (prefers-color-scheme: dark) {\n" +
        "  [data-theme-auto] {\n" +
        "    color-scheme: dark;\n" +
        "    --a: red;\n" +
        "    --b: color-mix(in oklab, red 30%, transparent);\n" +
        "  }\n" +
        "}",
    )
  })

  it("wraps a copy in the layer its dark block sits in when the region sits outside it", () => {
    const css = `@layer one {\n  .dark {\n    --a: red;\n  }\n}\n${REGION_START}\n${REGION_END}\n`
    expect(autoDarkRegion(css, { ...FIXTURE, extra: [] })).toBe(
      "@layer one {\n" +
        "  @media (prefers-color-scheme: dark) {\n" +
        "    [data-theme-auto] {\n" +
        "      --a: red;\n" +
        "    }\n" +
        "  }\n" +
        "}",
    )
  })

  it("does not wrap a copy in the layer the region already sits in", () => {
    const css =
      `@layer one {\n  .dark {\n    --a: red;\n  }\n  ${REGION_START}\n  ${REGION_END}\n}\n`
    expect(autoDarkRegion(css, { ...FIXTURE, extra: [] })).toBe(
      "@media (prefers-color-scheme: dark) {\n  [data-theme-auto] {\n    --a: red;\n  }\n}",
    )
  })

  it("refuses a stylesheet without the region markers or without the dark block", () => {
    expect(() => autoDarkRegion(".dark { --a: red; }", FIXTURE)).toThrow("region markers")
    expect(() => autoDarkRegion(`.light { --a: red; }\n${REGION_START}\n${REGION_END}`, FIXTURE))
      .toThrow("has no .dark block")
  })
})

describe("withAutoDark", () => {
  it("replaces whatever the region held, indented to the marker", () => {
    const css =
      `@layer one {\n  .dark {\n    --a: blue;\n  }\n  ${REGION_START}\n  stale\n  ${REGION_END}\n}\n`
    expect(withAutoDark(css, { ...FIXTURE, extra: [] })).toBe(
      `@layer one {\n  .dark {\n    --a: blue;\n  }\n  ${REGION_START}\n` +
        "  @media (prefers-color-scheme: dark) {\n" +
        "    [data-theme-auto] {\n" +
        "      --a: blue;\n" +
        "    }\n" +
        "  }\n" +
        `  ${REGION_END}\n}\n`,
    )
  })
})

describe("blockDeclarations", () => {
  it("returns the declarations of the one block matching header and exact ancestors", () => {
    const css = [
      "@layer one {",
      "  .dark { /* note */ --a: red; --b: blue; }",
      "  @supports (color: red) { .dark { --c: green; } }",
      "}",
      ".dark { --d: black; }",
    ].join("\n")

    expect(blockDeclarations(css, ".dark", ["@layer one"])).toEqual(["--a: red", "--b: blue"])
    expect(blockDeclarations(css, ".dark", ["@layer one", "@supports (color: red)"])).toEqual([
      "--c: green",
    ])
    expect(blockDeclarations(css, ".dark", [])).toEqual(["--d: black"])
  })

  it("throws when no block matches the header inside those ancestors", () => {
    const missing = "@layer one { :root { --a: red; } }"
    expect(() => blockDeclarations(missing, ".dark", ["@layer one"])).toThrow(
      "expected one .dark block in @layer one, found 0",
    )

    const wrongAncestors = [
      "@layer one { @supports (color: red) { .dark { --a: red; } } }",
      ".dark { --b: blue; }",
    ].join("\n")
    expect(() => blockDeclarations(wrongAncestors, ".dark", ["@layer one"])).toThrow(
      "expected one .dark block in @layer one, found 0",
    )
  })

  it("throws when more than one block matches the header inside those ancestors", () => {
    const duplicate = "@layer one { .dark { --a: red; } .dark { --b: blue; } }"
    expect(() => blockDeclarations(duplicate, ".dark", ["@layer one"])).toThrow(
      "expected one .dark block in @layer one, found 2",
    )

    const nestedDuplicate =
      "@layer one { @supports (color: red) { :root { --a: 1; } :root { --b: 2; } } }"
    expect(() =>
      blockDeclarations(nestedDuplicate, ":root", ["@layer one", "@supports (color: red)"])
    ).toThrow("expected one :root block in @layer one > @supports (color: red), found 2")
  })
})
