/**
 * Checks that `matchOptions` and `rankOptions` keep an explicit `number` annotation on `limit`
 * (#2385).
 *
 * Without `: number`, `limit = LIST_LIMIT` makes JSR fast-check emit `limit?: 50` instead of
 * `limit?: number`, breaking callers that pass a computed count such as `rows.length`.
 *
 * Runs on its own in the root `test:run` task, with `--allow-run=deno`: no other test gets that
 * grant.
 */

import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { fromFileUrl } from "@std/path"

/** The part of a `deno doc --json` type node this check inspects. */
interface DocTsType {
  kind: string
  value?: string
}

/** One parameter entry in `deno doc --json` output (v2). */
interface DocParam {
  kind: string
  name?: string
  tsType?: DocTsType
  left?: { name?: string; tsType?: DocTsType }
}

/** One declaration of a symbol in `deno doc --json` output (v2). */
interface DocDeclaration {
  kind: string
  declarationKind?: string
  def?: { params?: DocParam[] }
}

/** One symbol in `deno doc --json` output (v2). */
interface DocSymbol {
  name: string
  declarations: DocDeclaration[]
}

/** The subset of `deno doc --json` output (v2) this check reads. */
interface DocOutput {
  nodes: Record<string, { symbols: DocSymbol[] }>
}

/** Runs `deno doc --json` on `file` and returns its exported function declarations. */
async function exportedFunctions(file: string): Promise<Map<string, DocDeclaration>> {
  const path = fromFileUrl(new URL(file, import.meta.url))
  const { success, stdout, stderr } = await new Deno.Command("deno", {
    args: ["doc", "--json", path],
    stdout: "piped",
    stderr: "piped",
  }).output()
  if (!success) throw new Error(`deno doc failed: ${new TextDecoder().decode(stderr)}`)
  const parsed: DocOutput = JSON.parse(new TextDecoder().decode(stdout))
  const functions = new Map<string, DocDeclaration>()
  for (const node of Object.values(parsed.nodes)) {
    for (const symbol of node.symbols) {
      for (const declaration of symbol.declarations) {
        if (declaration.kind === "function" && declaration.declarationKind === "export") {
          functions.set(symbol.name, declaration)
        }
      }
    }
  }
  return functions
}

/** Returns the `limit` parameter's declared `tsType` from an exported function declaration. */
function limitParamType(declaration: DocDeclaration): DocTsType | undefined {
  for (const param of declaration.def?.params ?? []) {
    const binding = param.kind === "assign" ? param.left : param
    if (binding?.name === "limit") return binding.tsType
  }
  return undefined
}

describe("command-palette exported limit types", () => {
  for (const name of ["matchOptions", "rankOptions"]) {
    it(`annotates limit as number on ${name}`, async () => {
      const functions = await exportedFunctions("./command-palette.tsx")
      const declaration = functions.get(name)
      expect(declaration, `Expected exported function ${name} in ui/command-palette.tsx`)
        .toBeDefined()
      const tsType = limitParamType(declaration!)
      expect(
        tsType && { kind: tsType.kind, value: tsType.value },
        `${name}'s limit parameter must be explicitly typed as \`number\` (e.g. \`limit: number = LIST_LIMIT\`) in ui/command-palette.tsx so JSR fast-check does not narrow it to a literal.`,
      ).toEqual({ kind: "keyword", value: "number" })
    })
  }
})
