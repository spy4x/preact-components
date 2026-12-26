import { expect } from "@std/expect"
import { afterAll, beforeAll, describe, it } from "@std/testing/bdd"
import { spy } from "@std/testing/mock"
import { signal } from "@preact/signals"
import { CrudList, type CrudListProps } from "@spy4x/preact-crud"
import { RemoteEvent } from "@spy4x/preact-signals/types"
import { render } from "preact-render-to-string"
import { canChange, type Region, RegionEditor, RegionList, regionStore } from "./regions.tsx"

/**
 * The worked example, rendered.
 *
 * This is the acceptance test for the API shape: a region is a schema, a store, and the slots that
 * are about regions. What is asserted here is what the ported files used to get wrong or repeat —
 * the rows the table shows, the count, the actions column, and which chrome the editor shows in
 * each mode.
 *
 * The editor's effects do not run under a server render, so this suite covers the markup and the
 * harness's rules; the load, validate and submit loops are covered against a fake store in
 * `crud-editor.test.tsx`.
 */

const at = new Date("2025-03-04T12:00:00Z")

const row = (id: number, name: string, deletedAt: Date | null = null): Region => ({
  id,
  name,
  createdAt: at,
  updatedAt: at,
  deletedAt,
})

beforeAll(async () => {
  await regionStore.onWs(
    [row(1, "North"), row(2, "South"), row(3, "Old North", at)],
    RemoteEvent.LIST,
  )
})

afterAll(() => {
  canChange.value = true
})

describe("RegionList", () => {
  it("builds only one page of rows and menus for 10,000 regions", async () => {
    const previous = regionStore.list.all.value
    try {
      const regions = Array.from({ length: 10_000 }, (_, i) => row(i + 1, `Region ${i + 1}`))
      await regionStore.onWs(regions, RemoteEvent.LIST)
      const props = RegionList().props as CrudListProps<Region>
      if (!props.actions) throw new Error("Expected region actions")
      const rows = spy(props.row)
      const menus = spy(props.actions)
      const html = render(<CrudList {...props} row={rows} actions={menus} />)
      expect([rows.calls.length, menus.calls.length]).toEqual([25, 25])
      expect(html).toContain(`aria-label="Page 2"`)
    } finally {
      await regionStore.onWs(previous, RemoteEvent.LIST)
    }
  })

  it("finds matches beyond the first page and shows the last match on page two", async () => {
    const previous = regionStore.list.all.value
    try {
      const regions = Array.from(
        { length: 51 },
        (_, i) => row(i + 1, `${i < 25 ? "East" : "West"} ${i + 1}`),
      )
      await regionStore.onWs(regions, RemoteEvent.LIST)
      const props = RegionList().props as CrudListProps<Region>
      const html = render(<CrudList {...props} query={signal("West")} page={signal(2)} />)
      expect(html.match(/aria-label="Actions for [^"]+"/g)).toEqual([
        `aria-label="Actions for West 51"`,
      ])
      expect(html).toContain(`href="/regions/51/edit"`)
    } finally {
      await regionStore.onWs(previous, RemoteEvent.LIST)
    }
  })

  it("shows the active regions and leaves the archived ones out", () => {
    const html = render(<RegionList />)

    expect(html).toContain("North")
    expect(html).toContain("South")
    expect(html).not.toContain("Old North")
  })

  it("counts the active regions in the badge", () => {
    expect(render(<RegionList />)).toContain(`>2</span>`)
  })

  it("links every row to its editor", () => {
    const html = render(<RegionList />)

    expect(html).toContain(`href="/regions/1/edit"`)
    expect(html).toContain(`href="/regions/2/edit"`)
  })

  it("offers the add action to a user who may change regions", () => {
    expect(render(<RegionList />)).toContain(`href="/regions/add"`)
  })

  it("hides the add action from a user who may not", () => {
    canChange.value = false
    expect(render(<RegionList />)).not.toContain(`href="/regions/add"`)
    canChange.value = true
  })
})

describe("RegionEditor", () => {
  it("locks Name only while adding a region before full-page navigation", () => {
    const idle = regionStore.op.create
    try {
      regionStore.op.create = signal({ inProgress: true, result: null, error: null })
      const lockedName = /<fieldset[^>]*disabled[^>]*>.*?name="name"/
      const busy = render(<RegionEditor mode="add" />)
      expect(busy).toMatch(lockedName)
      expect(busy).toContain("Save")
      regionStore.op.create = idle
      expect(render(<RegionEditor mode="add" />)).not.toMatch(lockedName)
    } finally {
      regionStore.op.create = idle
    }
  })

  it("titles the add form for a new region", () => {
    expect(render(<RegionEditor mode="add" />)).toContain("Add region")
  })

  it("titles the edit form for an existing region and links back to the list", () => {
    const html = render(<RegionEditor mode="edit" editId={1} />)

    expect(html).toContain("Edit region")
    expect(html).toContain(`href="/regions"`)
  })

  it("offers the archive toggle only when a row exists", () => {
    expect(render(<RegionEditor mode="edit" editId={1} />)).toContain(`type="checkbox"`)
    expect(render(<RegionEditor mode="add" />)).not.toContain(`type="checkbox"`)
  })

  it("keeps save disabled until the row has been loaded from the store", () => {
    expect(render(<RegionEditor mode="edit" editId={1} />)).toContain("disabled")
  })

  it("renders the single field the region form has", () => {
    const html = render(<RegionEditor mode="add" />)

    expect(html).toContain(">Name</label>")
    expect(html).toContain(`type="text"`)
  })

  it("shows no dependency block when nothing blocks the archive", () => {
    expect(render(<RegionEditor mode="edit" editId={1} />)).not.toContain("Archive these first")
  })

  it("always renders the form-level live region, named by Save's aria-describedby", () => {
    // A rule with no field of its own — a cross-field `.narrow`, a value arktype never turned into
    // an object — has nowhere else to show its message. Effects do not run under a server render, so
    // this cannot drive one onto the page (that transition is proven in the browser, in
    // `pages/checks/crud.ts`); what a server render can prove is that the region and the wiring exist
    // from the very first render, not only once an issue arrives.
    const html = render(<RegionEditor mode="add" />)

    const liveRegion = html.match(
      /id="([^"]+)" role="status" aria-live="polite" aria-atomic="true"/,
    )
    expect(liveRegion).not.toBeNull()
    expect(html).toContain(`aria-describedby="${liveRegion?.[1]}"`)
  })

  it("renders a read-only form for a user who may not change regions", () => {
    canChange.value = false
    const html = render(<RegionEditor mode="edit" editId={1} />)

    expect(html).not.toContain("Save")
    expect(html).not.toContain(`type="checkbox"`)
    canChange.value = true
  })
})
