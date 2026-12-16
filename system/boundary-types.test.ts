/// <reference lib="deno.unstable" />
// `boundary.ts` imports its slice of Deno's lint types from `@spy4x/preact-theme/lint`, because a
// published module may not reference the unstable library. This file is not published, so it may,
// and `deno check` holds that slice to Deno's real `Deno.lint.Plugin`.
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { assertType, type IsExact } from "@std/testing/types"
import type { DenoLintNode, DenoLintPlugin, DenoLintRuleContext } from "@spy4x/preact-theme/lint"
import {
  type BoundaryLintNode,
  type BoundaryLintPlugin,
  boundaryPlugin,
  type BoundaryRuleContext,
} from "./boundary.ts"

describe("boundaryPlugin", () => {
  it("builds a plugin Deno.lint.runPlugin accepts as it is", () => {
    const plugin = boundaryPlugin({ appAliases: ["@api/"] }) satisfies Deno.lint.Plugin
    const found = Deno.lint.runPlugin(plugin, "/screen.tsx", `import { a } from "@api/a"`)

    expect(found.map((diagnostic) => diagnostic.id)).toEqual(["ui/boundary"])
  })

  it("aliases the shared DenoLint* types from @spy4x/preact-theme/lint unchanged", () => {
    assertType<IsExact<BoundaryLintNode, DenoLintNode>>(true)
    assertType<IsExact<BoundaryRuleContext, DenoLintRuleContext>>(true)
    assertType<IsExact<BoundaryLintPlugin, DenoLintPlugin>>(true)
    assertType<IsExact<ReturnType<typeof boundaryPlugin>, DenoLintPlugin>>(true)
  })
})
