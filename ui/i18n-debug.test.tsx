// `preact/debug` patches Preact's global `options` for the whole module graph, so these tests live
// apart from `i18n.test.tsx`: Deno runs each test file in its own isolate.
import "preact/debug"
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { options, type VNode } from "preact"
import { render } from "preact-render-to-string"

// Calls `useT` right after `preact/debug` has closed a component's render, while `preact/hooks`
// still points at that component: the one state in which `preact/debug`'s hook guard, not a missing
// component, decides. Installed before `preact/hooks` loads (the dynamic import below), so the
// hooks' own `diffed` wraps this one and clears its component only after it.
let probe: (() => void) | null = null
const debugDiffed = options.diffed
options.diffed = (vnode: VNode) => {
  debugDiffed?.(vnode)
  probe?.()
}
const { ENGLISH, useT } = await import("./i18n.tsx")

describe("useT under preact/debug", () => {
  it("lets preact/debug's hook-outside-render error through instead of answering English", () => {
    let thrown: unknown
    probe = () => {
      probe = null
      try {
        useT()
      } catch (error) {
        thrown = error
      }
    }
    // Text only: an element child would be diffed first, and Preact leaves its component then.
    function Probed() {
      return "probed"
    }
    render(<Probed />)
    expect(thrown).toBeInstanceOf(Error)
    expect((thrown as Error).message).toBe("Hook can only be invoked from render methods.")
  })

  it("is English when a component is called as a plain function, outside a render", () => {
    // No component at all: Preact fails reading the context before preact/debug's guard runs.
    expect(useT()).toBe(ENGLISH)
  })
})
