import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { VNode } from "preact"
import { render } from "preact-render-to-string"
import { catalogueSections, demoRegistry, pageOfSection } from "../registry.ts"

describe("the Charts page", () => {
  it("says for every card whether it is wide", () => {
    // The page the other lanes copy: a card that leaves `wide` out falls back to the grid's guess.
    const names = catalogueSections
      .filter((section) => pageOfSection(section) === "charts")
      .flatMap((section) => section.names)
    expect(names.length).toBeGreaterThan(0)
    const unsaid = names.filter((name) => typeof demoRegistry[name]?.wide !== "boolean")
    expect(unsaid).toEqual([])
  })

  it("shows all eight chart colours in the DonutChart card", () => {
    const html = render(demoRegistry.DonutChart.render() as VNode)
    const slots = new Set([...html.matchAll(/var\(--chart-(\d)/g)].map(([, slot]) => slot))
    expect([...slots].sort()).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"])
  })
})
