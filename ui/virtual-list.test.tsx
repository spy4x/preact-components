import { expect } from "@std/expect"
import { render } from "preact-render-to-string"
import { VirtualList, type VirtualListItem } from "./virtual-list.tsx"
import { layoutList } from "./virtual-list-internals.ts"

const items = Array.from({ length: 10000 }, (_, i): VirtualListItem => ({
  key: String(i),
  kind: i % 100 === 0 ? "heading" : "row",
}))
const estimates = { heading: 20, row: 40 }
const layout = layoutList(items, estimates, new Map())

Deno.test("empty and server windows render only the initial slice", () => {
  const seen: string[] = []
  const list = (items: VirtualListItem[]) =>
    render(
      <VirtualList
        items={items}
        estimates={estimates}
        renderItem={({ key }) => {
          seen.push(key)
          return key
        }}
      />,
    )
  list([])
  expect(seen).toEqual([])
  list(items)
  expect(seen[0]).toBe("0")
  expect(seen.length).toBeGreaterThan(1)
  expect(seen.length).toBeLessThan(30)
})

Deno.test("middle and last windows include two overscan rows and the section heading", () => {
  expect(layout.window(1980, 80)).toEqual([0, 48, 49, 50, 51, 52, 53])
  expect(layout.window(layout.height - 40, 40)).toEqual([9900, 9997, 9998, 9999])
})

Deno.test("focus retains the row until blur", () => {
  expect(layout.window(1980, 80, "235")).toContain(235)
  expect(layout.window(1980, 80)).not.toContain(235)
})

Deno.test("native Tab has adjacent rows across a heading in either direction", () => {
  expect(layout.window(1980, 80, "199")).toEqual(expect.arrayContaining([198, 199, 200, 201]))
  expect(layout.window(1980, 80, "201")).toEqual(expect.arrayContaining([199, 200, 201, 202]))
})

Deno.test("keyed jumps resolve the current position and ignore missing keys", () => {
  expect(layout.offset("50")).toBe(1980)
  expect(layout.offset("missing")).toBeUndefined()
})

Deno.test("measurements follow keys after filtering and reordering", () => {
  const next = layoutList([items[2], items[1]], estimates, new Map([["2", 90], ["0", 100]]))
  expect(next.offset("1")).toBe(90)
  expect(next.offset("0")).toBeUndefined()
  expect(next.height).toBe(130)
})
