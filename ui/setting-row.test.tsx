import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { SettingGroup, SettingList, SettingRow } from "./setting-row.tsx"

describe("SettingList", () => {
  it("draws its rows as one description list, divided by a rule, inside a card", () => {
    const html = render(
      <SettingList>
        <SettingRow label="Name" value="Ada" />
        <SettingRow label="E-mail" value="ada@example.com" />
      </SettingList>,
    )
    expect(html).toMatch(/^<div [^>]*><dl class="divide-y divide-subtle">/)
    expect(html.match(/<dt /g)?.length).toBe(2)
  })
})

describe("SettingRow", () => {
  it("names the setting in a dt and shows its value in a dd under it", () => {
    const html = render(<SettingRow label="Name" value="Ada" dataE2E="row-name" />)
    expect(html).toMatch(/data-e2e="row-name"/)
    expect(html).toMatch(/<dt [^>]*>Name<\/dt><dd [^>]*>Ada<\/dd>/)
  })

  it("puts the action in the second column across both lines, and draws no cell without one", () => {
    const withAction = render(
      <SettingRow label="Name" value="Ada" action={<button type="button">Edit name</button>} />,
    )
    expect(withAction).toMatch(
      /<dd class="col-start-2 row-span-2 row-start-1[^"]*"><button type="button">Edit name/,
    )
    expect(render(<SettingRow label="Name" value="Ada" />).match(/<dd /g)?.length).toBe(1)
  })

  it("reads name, then value, then action, so a screen reader hears the value first", () => {
    const html = render(
      <SettingRow label="Name" value="Ada" action={<button type="button">Edit name</button>} />,
    )
    const order = ["Name", "Ada", "Edit name"].map((text) => html.indexOf(text))
    expect(order.every((at) => at >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it("lets a long value shrink rather than push the action off the row", () => {
    const html = render(<SettingRow label="Name" value="Ada" action={<span>x</span>} />)
    expect(html).toContain("grid-cols-[minmax(0,1fr)_auto]")
    expect(html).toMatch(/<dd class="[^"]*\bmin-w-0\b[^"]*">Ada<\/dd>/)
  })

  it("keeps the action beside the text at every width without stack", () => {
    const action = <button type="button">Edit name</button>
    const expected = `<div class="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 ` +
      `gap-y-1 px-4 py-4 sm:px-6"><dt class="col-start-1 text-sm font-medium text-foreground">` +
      `Name</dt><dd class="col-start-1 min-w-0 text-sm text-muted">Ada</dd>` +
      `<dd class="col-start-2 row-span-2 row-start-1 flex items-center">` +
      `<button type="button">Edit name</button></dd></div>`
    expect(render(<SettingRow label="Name" value="Ada" action={action} />)).toBe(expected)
    expect(render(<SettingRow label="Name" value="Ada" action={action} stack={false} />))
      .toBe(expected)
  })

  it("stacks the action under the text below sm, at the start, and beside it from sm up", () => {
    const html = render(
      <SettingRow label="Name" value="Ada" stack action={<button type="button">Edit</button>} />,
    )
    const row = html.match(/^<div class="([^"]+)"/)?.[1].split(" ") ?? []
    expect(row).toContain("grid-cols-1")
    expect(row).toContain("sm:grid-cols-[minmax(0,1fr)_auto]")
    expect(row).toContain("items-start")
    expect(row).not.toContain("grid-cols-[minmax(0,1fr)_auto]")
    const cell = html.match(/<dd class="([^"]+)"><button/)?.[1].split(" ") ?? []
    expect(cell).toEqual(expect.arrayContaining(["col-start-1", "justify-self-start", "mt-2"]))
    expect(cell).toEqual(
      expect.arrayContaining(["sm:mt-0", "sm:col-start-2", "sm:row-span-2", "sm:row-start-1"]),
    )
    expect(cell).not.toContain("col-start-2")
    expect(cell).not.toContain("row-start-1")
    const order = ["Name", "Ada", "Edit"].map((text) => html.indexOf(text))
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })
})

describe("SettingGroup", () => {
  it("names its section by its own h2, with the description under it", () => {
    const html = render(
      <SettingGroup title="Security" description="How you sign in." dataE2E="security">
        <p>rows</p>
      </SettingGroup>,
    )
    const labelledBy = html.match(/<section [^>]*aria-labelledby="([^"]+)"/)?.[1]
    expect(labelledBy).toBeDefined()
    expect(html).toContain(`<h2 id="${labelledBy}"`)
    expect(html).toMatch(/>Security<\/h2><p [^>]*>How you sign in.<\/p>/)
    expect(html).toContain(`data-e2e="security"`)
  })

  it("gives two groups with the same title different heading ids", () => {
    const html = render(
      <div>
        <SettingGroup title="Account">a</SettingGroup>
        <SettingGroup title="Account">b</SettingGroup>
      </div>,
    )
    const ids = [...html.matchAll(/<h2 id="([^"]+)"/g)].map((match) => match[1])
    expect(ids.length).toBe(2)
    expect(ids[0]).not.toBe(ids[1])
  })
})

describe("SettingGroup heading", () => {
  it("balances the group title's lines, so a wrapped title leaves no word alone", () => {
    const html = render(<SettingGroup title="Security">x</SettingGroup>)
    expect(html).toMatch(/<h2 id="[^"]*" class="[^"]*\btext-balance\b[^"]*">Security<\/h2>/)
  })
})
