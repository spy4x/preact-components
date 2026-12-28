import { assertEquals, assertThrows } from "@std/assert"
import { dependants, importGraph } from "./import-graph.ts"

const packages = new Map([["@spy4x/preact-ui", "ui/+index.ts"]])
/** What `app.ts` depends on when it holds this text, beside a package of two components. */
const uses = (text: string) => [
  ...importGraph(
    new Map([
      ["app.ts", text],
      [
        "ui/+index.ts",
        `export { Button, type Size } from "./button.ts"\nexport * from "./tag.ts"\n`,
      ],
      ["ui/button.ts", ""],
      ["ui/tag.ts", ""],
    ]),
    packages,
  ).get("app.ts")!,
]

Deno.test("a named import depends on the module that exports the name, not on the package", () => {
  assertEquals(uses(`import { Button as Press } from "@spy4x/preact-ui"\n`), ["ui/button.ts"])
  assertEquals(uses(`import {\n  // The press.\n  Button,\n} from "@spy4x/preact-ui"\n`), [
    "ui/button.ts",
  ])
  assertEquals(uses(`export { Button } from "./ui/+index.ts"\n`), ["ui/button.ts"])
})

Deno.test("an import of everything, or of a name the package does not list, depends on the whole package", () => {
  for (const clause of ["* as ui from ", "", "{ Tag } from "]) {
    assertEquals(uses(`import ${clause}"@spy4x/preact-ui"\n`), ["ui/+index.ts"], clause)
  }
  assertEquals(uses(`const ui = await import("@spy4x/preact-ui")\n`), ["ui/+index.ts"])
})

Deno.test("an import address made at run time depends on every module", () => {
  assertEquals(uses("await import(`./${name}.ts`)\n").length, 4)
  assertEquals(uses(`await import("./" + name + ".tsx")\n`).length, 4)
})

Deno.test("a type-only import is no dependency", () => {
  assertEquals(uses(`import type { Size } from "@spy4x/preact-ui"\n`), [])
  assertEquals(uses(`import { type Size } from "@spy4x/preact-ui"\n`), [])
})

Deno.test("refuses an import it cannot read or resolve", () => {
  assertThrows(() => uses("import Button from './button.ts'\n"), Error, "app.ts")
  assertThrows(() => uses(`import { x } from "@spy4x/preact-gone"\n`), Error, "preact-gone")
})

Deno.test("dependants are found through other modules, also around a cycle", () => {
  const graph = importGraph(
    new Map([
      ["a.ts", `import "./b.ts"\n`],
      ["b.ts", `import "./c.ts"\n`],
      ["c.ts", `import "./b.ts"\n`],
      ["d.ts", ""],
    ]),
    packages,
  )
  assertEquals(dependants(graph, "c.ts"), new Set(["c.ts", "b.ts", "a.ts"]))
})
