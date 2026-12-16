// `preact/debug` patches Preact's global `options` for the whole module graph, so this test lives
// apart from `steps.test.tsx`: Deno runs each test file in its own isolate.
import "preact/debug"
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { Steps } from "./steps.tsx"

describe("Steps under preact/debug", () => {
  it("renders two steps with the same title without a duplicate-key error", () => {
    const errors: unknown[][] = []
    const original = console.error
    console.error = (...args: unknown[]) => errors.push(args)
    let html = ""
    try {
      html = render(<Steps items={[{ title: "Review" }, { title: "Review" }]} />)
    } finally {
      console.error = original
    }
    expect(errors).toEqual([])
    expect(html.match(/<li /g)?.length).toBe(2)
  })
})
