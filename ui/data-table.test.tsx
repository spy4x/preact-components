import { assertThrows } from "@std/assert"
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { SortRule } from "@spy4x/platform/universal/sort"
import { type ComponentChild, options, render as mountRender, type VNode } from "preact"
import { render } from "preact-render-to-string"
import { act } from "preact/test-utils"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import en from "./i18n/en.ts"
import {
  DataTable,
  dataTableAnnouncement,
  type DataTableColumn,
  type DataTableLabels,
  type DataTableProps,
  rowKeyAttribute,
} from "./data-table.tsx"
import { Table } from "./table.tsx"

interface Invoice {
  id: string
  merchant: string
  amount: number | null
}

const columns: DataTableColumn<Invoice, keyof Invoice & string>[] = [
  { key: "id", header: "Id" },
  { key: "merchant", header: "Merchant", sortable: true },
  { key: "amount", header: "Amount", sortable: true, align: "right" },
]

const rows: Invoice[] = [
  { id: "INV-1", merchant: "Coffee & Co", amount: 450 },
  { id: "INV-2", merchant: "Amazon", amount: 1299 },
  { id: "INV-3", merchant: "Salary", amount: null },
]

/** Seven rows, already in ascending-by-merchant order, for the paging tests below. */
const sevenInvoices: Invoice[] = "ABCDEFG".split("").map((letter) => ({
  id: `INV-${letter}`,
  merchant: letter,
  amount: letter.charCodeAt(0),
}))

function noop(): void {}

Deno.test("windowing builds cells only for the initial ordered slice and preserves paging", () => {
  const data = Array.from({ length: 1000 }, (_, id) => ({ id }))
  const calls: number[] = []
  const table = (rows: typeof data, windowing?: { rowHeight: number }, page?: number) => {
    calls.length = 0
    return render(
      <DataTable
        caption="Invoices"
        rows={rows}
        columns={[{
          key: "id",
          header: "Id",
          render: (row) => {
            calls.push(row.id)
            return row.id
          },
        }]}
        sort={[{ key: "id", direction: "desc" }]}
        onSortChange={noop}
        rowKey={(row) => row.id}
        paging={page ? { page, pageSize: 3, onChange: noop } : undefined}
        windowing={windowing}
      />,
    )
  }
  const windowing = { rowHeight: 64 }
  table(data)
  expect(calls.length).toBe(1000)
  table(data, undefined, 2)
  expect(calls).toEqual([996, 995, 994])
  expect(table([], windowing)).toContain("No rows to show")
  table(data.slice(0, 3), windowing)
  expect(calls).toEqual([2, 1, 0])
  const html = table(data, windowing)
  expect(calls.length).toBe(12)
  expect(calls).toEqual(Array.from({ length: 12 }, (_, i) => 999 - i))
  expect(html).toContain('aria-rowcount="1001"')
  expect(html).toContain('aria-rowindex="13"')
  expect(html).toContain('data-row-key="988"')
  table(data, windowing, 2)
  expect(calls).toEqual([996, 995, 994])
  for (const rowHeight of [0, -1, Infinity, NaN]) {
    assertThrows(() => table(data, { rowHeight }), TypeError, "rowHeight")
  }
})

Deno.test("windowed rows keep numeric, text and gap keys distinct", () => {
  const keys: unknown[] = []
  const previous = options.vnode
  options.vnode = (vnode) => {
    previous?.(vnode)
    const props = vnode.props as Record<string, unknown>
    if (vnode.type === "tr" && ("data-key" in props || "aria-hidden" in props)) keys.push(vnode.key)
  }
  try {
    render(
      <DataTable
        caption="Invoices"
        rows={["end", "gap:end", "0", "1", "s:1", ...Array.from({ length: 95 }, (_, i) => i)]}
        columns={[{ id: "id", header: "Id", render: (row) => row }]}
        sort={[]}
        onSortChange={noop}
        rowKey={(row) => row}
        windowing={{ rowHeight: 64 }}
      />,
    )
  } finally {
    options.vnode = previous
  }
  expect(keys.length).toBe(13)
  expect(new Set(keys).size).toBe(13)
  expect(keys).not.toContain(undefined)
})

/**
 * Every value a vnode carries that might hold more tree: not just `children`, but `DataTable`'s
 * own slot props (`headerSlot`, `bodySlots`, `footerSlot`) that `Table` — itself unevaluated here,
 * see {@link evaluate} — never gets to unpack into `children` on our behalf.
 */
function propValues(props: Record<string, unknown> | null | undefined): unknown[] {
  return props ? Object.values(props) : []
}

/** Depth-first text of a rendered vnode tree, the way a reader sees it — SVGs contribute nothing. */
function deepText(node: unknown): string {
  if (Array.isArray(node)) return node.map(deepText).join("")
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (isVNode(node)) return propValues(node.props).map(deepText).join("")
  return ""
}

function isVNode(node: unknown): node is VNode<Record<string, unknown>> {
  return typeof node === "object" && node !== null && "type" in node && "props" in node
}

/** The first `<button>` in the tree whose rendered text includes `label`. */
function buttonLabelled(node: unknown, label: string): VNode<Record<string, unknown>> {
  const found = findButton(node, label)
  if (!found) throw new Error(`no button labelled ${label}`)
  return found
}

function findButton(node: unknown, label: string): VNode<Record<string, unknown>> | undefined {
  for (const candidate of Array.isArray(node) ? node : [node]) {
    if (!isVNode(candidate)) continue
    if (
      candidate.type === "button" && typeof candidate.props.onClick === "function" &&
      deepText(candidate).includes(label)
    ) {
      return candidate
    }
    for (const value of propValues(candidate.props)) {
      const nested = findButton(value, label)
      if (nested) return nested
    }
  }
  return undefined
}

function pressHeader(tree: ComponentChild, label: string): void {
  const onClick = buttonLabelled(tree, label).props.onClick as () => void
  onClick()
}

/** Capture the component's vnode tree with Preact's hook context active. */
function evaluate<P>(component: (props: P) => ComponentChild, props: P): ComponentChild {
  let tree: ComponentChild
  function Capture() {
    tree = component(props)
    return null
  }
  render(<Capture />)
  return tree
}

describe("DataTable", () => {
  it("renders the caption, visibly by default", () => {
    const html = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        sort={[]}
        onSortChange={noop}
        caption="Invoices"
      />,
    )

    expect(html).toMatch(/<caption id="[^"]+">Invoices<\/caption>/)
  })

  it("hides the caption visually when captionHidden, without removing it", () => {
    const html = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        sort={[]}
        onSortChange={noop}
        caption="Invoices"
        captionHidden
      />,
    )

    expect(html).toMatch(/<caption id="[^"]+" class="sr-only">Invoices<\/caption>/)
  })

  it("marks every header a column header, and only a sortable one a button", () => {
    const html = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        sort={[]}
        onSortChange={noop}
        caption="Invoices"
      />,
    )

    expect(countOccurrences(html, 'scope="col"')).toBe(3)
    expect(countOccurrences(html, "<button")).toBe(2)
    // The non-sortable column's header text is on the page but not inside a button.
    expect(html).toMatch(/<th[^>]*>Id<\/th>/)
  })

  it("carries aria-sort only on the sorted column, ascending or descending", () => {
    const ascending = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        sort={[{ key: "amount", direction: "asc" }]}
        onSortChange={noop}
        caption="Invoices"
      />,
    )
    expect(countOccurrences(ascending, "aria-sort=")).toBe(1)
    expect(headerCell(ascending, "Amount")).toContain('aria-sort="ascending"')
    expect(headerCell(ascending, "Id")).not.toContain("aria-sort")
    expect(headerCell(ascending, "Merchant")).not.toContain("aria-sort")

    const descending = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        sort={[{ key: "amount", direction: "desc" }]}
        onSortChange={noop}
        caption="Invoices"
      />,
    )
    expect(headerCell(descending, "Amount")).toContain('aria-sort="descending"')
  })

  it("renders no aria-sort at all when nothing is sorted", () => {
    const html = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        sort={[]}
        onSortChange={noop}
        caption="Invoices"
      />,
    )

    expect(html).not.toContain("aria-sort")
  })

  it("points the decorative glyph the way the column is sorted — broken by swapping the two paths", () => {
    const ascendingArrow = 'd="m6 15 6-6 6 6"'
    const descendingArrow = 'd="m6 9 6 6 6-6"'

    const unsorted = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        sort={[]}
        onSortChange={noop}
        caption="Invoices"
      />,
    )
    expect(unsorted).not.toContain(ascendingArrow)
    expect(unsorted).not.toContain(descendingArrow)

    const ascending = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        sort={[{ key: "amount", direction: "asc" }]}
        onSortChange={noop}
        caption="Invoices"
      />,
    )
    expect(ascending).toContain(ascendingArrow)
    expect(ascending).not.toContain(descendingArrow)

    const descending = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        sort={[{ key: "amount", direction: "desc" }]}
        onSortChange={noop}
        caption="Invoices"
      />,
    )
    expect(descending).toContain(descendingArrow)
    expect(descending).not.toContain(ascendingArrow)
  })

  it("hides the sort glyph from assistive tech, sorted or not", () => {
    const unsorted = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        sort={[]}
        onSortChange={noop}
        caption="Invoices"
      />,
    )
    const sorted = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        sort={[{ key: "amount", direction: "asc" }]}
        onSortChange={noop}
        caption="Invoices"
      />,
    )

    // Two sortable columns, so two glyphs each render; every one of them must be aria-hidden.
    expect(countOccurrences(unsorted, "<svg")).toBe(2)
    expect(countOccurrences(unsorted, '<svg aria-hidden="true"')).toBe(2)
    expect(countOccurrences(sorted, "<svg")).toBe(2)
    expect(countOccurrences(sorted, '<svg aria-hidden="true"')).toBe(2)
  })

  it("never puts aria-sort on a display column beside a sorted data column", () => {
    const withActions: DataTableColumn<Invoice, keyof Invoice & string>[] = [
      { key: "id", header: "Id", sortable: true },
      { key: "merchant", header: "Merchant" },
      { id: "actions", header: "Actions", render: (row) => `Archive ${row.id}` },
    ]

    const html = render(
      <DataTable
        columns={withActions}
        rows={rows}
        rowKey={(row) => row.id}
        sort={[{ key: "id", direction: "asc" }]}
        onSortChange={noop}
        caption="Invoices"
      />,
    )

    expect(countOccurrences(html, "aria-sort=")).toBe(1)
    expect(headerCell(html, "Id")).toContain('aria-sort="ascending"')
    expect(headerCell(html, "Actions")).not.toContain("aria-sort")
    expect(html).toContain("Archive INV-1")
  })

  it("rejects a display column typed with sortable, or a column carrying both key and id", () => {
    // Type-level proof, not a runtime assertion: these two literals must fail `ts:check`, so a
    // regression that loosens DataTableDisplayColumn/DataTableDataColumn's `never` properties is
    // caught at compile time rather than by a screen reader hearing the wrong column announced.
    // Break this test's claim by deleting one `never` property in ui/data-table.tsx and re-run
    // `deno check ui/data-table.test.tsx` — the line below the deleted property's counterpart
    // stops erroring, and `@ts-expect-error` itself then reports "Unused '@ts-expect-error'
    // directive", which is what makes the loosened type a red `ts:check` rather than a silent gap.

    // @ts-expect-error — a display column has no field to sort by, so `sortable` cannot appear.
    const displayColumnWithSortable: DataTableColumn<Invoice, keyof Invoice & string> = {
      id: "actions",
      header: "Actions",
      sortable: true,
      render: () => null,
    }

    // @ts-expect-error — key and id are mutually exclusive; a column with both is neither shape.
    const columnWithBothKeyAndId: DataTableColumn<Invoice, keyof Invoice & string> = {
      key: "id",
      id: "actions",
      header: "Actions",
      render: () => null,
    }

    // Referenced so neither is an unused-variable lint error; the columns themselves are never
    // rendered — DataTable never sees the invalid shapes this test exists to keep uncompilable.
    expect(typeof displayColumnWithSortable).toBe("object")
    expect(typeof columnWithBothKeyAndId).toBe("object")
  })

  it("presses a sortable header's button through toggleSort", () => {
    let next: SortRule<keyof Invoice & string>[] | undefined
    const tree = evaluate(DataTable<Invoice, keyof Invoice & string>, {
      columns,
      rows,
      rowKey: (row) => row.id,
      sort: [{ key: "merchant", direction: "asc" }],
      onSortChange: (rules) => next = rules,
      caption: "Invoices",
    })

    pressHeader(tree, "Merchant")

    expect(next).toEqual([{ key: "merchant", direction: "desc" }])
  })

  it("appends a second sortable header as the least significant rule", () => {
    let next: SortRule<keyof Invoice & string>[] | undefined
    const tree = evaluate(DataTable<Invoice, keyof Invoice & string>, {
      columns,
      rows,
      rowKey: (row) => row.id,
      sort: [{ key: "merchant", direction: "asc" }],
      onSortChange: (rules) => next = rules,
      caption: "Invoices",
    })

    pressHeader(tree, "Amount")

    expect(next).toEqual([
      { key: "merchant", direction: "asc" },
      { key: "amount", direction: "asc" },
    ])
  })

  it("sorts rows with a null, undefined or empty cell to the end either way", () => {
    const withBlanks: Invoice[] = [
      { id: "a", merchant: "Zeta", amount: 5 },
      { id: "b", merchant: "Blank-null", amount: null },
      { id: "c", merchant: "Alpha", amount: 9 },
    ]

    const ascending = render(
      <DataTable
        columns={columns}
        rows={withBlanks}
        rowKey={(row) => row.id}
        sort={[{ key: "amount", direction: "asc" }]}
        onSortChange={noop}
        caption="Invoices"
      />,
    )
    expect(order(ascending)).toEqual(["a", "c", "b"])

    const descending = render(
      <DataTable
        columns={columns}
        rows={withBlanks}
        rowKey={(row) => row.id}
        sort={[{ key: "amount", direction: "desc" }]}
        onSortChange={noop}
        caption="Invoices"
      />,
    )
    expect(order(descending)).toEqual(["c", "a", "b"])
  })

  it("sorts null, undefined and empty-string cells last, together, keeping their input order", () => {
    interface Ticket {
      id: string
      priority: number | null | undefined | ""
    }
    const ticketColumns: DataTableColumn<Ticket, keyof Ticket & string>[] = [
      { key: "id", header: "Id" },
      { key: "priority", header: "Priority", sortable: true },
    ]
    const tickets: Ticket[] = [
      { id: "has-null", priority: null },
      { id: "has-value-2", priority: 2 },
      { id: "has-undefined", priority: undefined },
      { id: "has-value-1", priority: 1 },
      { id: "has-empty-string", priority: "" },
    ]

    const ascending = render(
      <DataTable
        columns={ticketColumns}
        rows={tickets}
        rowKey={(row) => row.id}
        sort={[{ key: "priority", direction: "asc" }]}
        onSortChange={noop}
        caption="Tickets"
      />,
    )

    // The two real values sort ascending first; the three blank kinds tie and keep the order
    // `tickets` gave them.
    expect(order(ascending)).toEqual([
      "has-value-1",
      "has-value-2",
      "has-null",
      "has-undefined",
      "has-empty-string",
    ])

    const descending = render(
      <DataTable
        columns={ticketColumns}
        rows={tickets}
        rowKey={(row) => row.id}
        sort={[{ key: "priority", direction: "desc" }]}
        onSortChange={noop}
        caption="Tickets"
      />,
    )

    // Descending reverses the two real values, but the blanks still tie and still keep the input
    // order among themselves — "last" does not mean "last, then reversed like everything else".
    expect(order(descending)).toEqual([
      "has-value-2",
      "has-value-1",
      "has-null",
      "has-undefined",
      "has-empty-string",
    ])
  })

  it("stamps the row key on the first cell of every row, and nowhere else", () => {
    const html = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        sort={[]}
        onSortChange={noop}
        caption="Invoices"
      />,
    )

    expect(countOccurrences(html, rowKeyAttribute)).toBe(rows.length)
    for (const row of rows) {
      expect(html).toContain(`${rowKeyAttribute}="${row.id}"`)
    }
  })

  it("keys Table's body rows by rowKey, in the order it renders them", () => {
    const tree = evaluate(DataTable<Invoice, keyof Invoice & string>, {
      columns,
      rows,
      rowKey: (row) => row.id,
      sort: [{ key: "merchant", direction: "asc" }],
      onSortChange: noop,
      caption: "Invoices",
    })

    // Sorted ascending by merchant: Amazon, Coffee & Co, Salary.
    expect(tableProp(tree, "bodyKeys")).toEqual(["INV-2", "INV-1", "INV-3"])
  })

  it("renders no Table when empty, drawing the empty state outside any scroll area (#1799)", () => {
    const tree = evaluate(DataTable<Invoice, keyof Invoice & string>, {
      columns,
      rows: [],
      rowKey: (row) => row.id,
      sort: [],
      onSortChange: noop,
      caption: "Invoices",
    })

    expect(findComponent(tree, Table)).toBeUndefined()
  })

  it("renders each cell with the column's render, or String(value) without one", () => {
    const withRender: DataTableColumn<Invoice, keyof Invoice & string>[] = [
      { key: "id", header: "Id" },
      { key: "merchant", header: "Merchant" },
      {
        key: "amount",
        header: "Amount",
        render: (row) => row.amount === null ? "—" : `$${row.amount / 100}`,
      },
    ]
    const html = render(
      <DataTable
        columns={withRender}
        rows={rows}
        rowKey={(row) => row.id}
        sort={[]}
        onSortChange={noop}
        caption="Invoices"
      />,
    )

    expect(html).toContain("Coffee &amp; Co")
    expect(html).toContain("$4.5")
    expect(html).toContain("—")
  })

  it("shows the default EmptyState outside a scrolling table when there are no rows", () => {
    const html = render(
      <DataTable
        columns={columns}
        rows={[]}
        rowKey={(row) => row.id}
        sort={[]}
        onSortChange={noop}
        caption="Invoices"
      />,
    )

    expect(html).toContain("No rows to show")
    expect(html).toContain('role="status"')
    expect(html).not.toContain(rowKeyAttribute)
    expect(html).not.toContain("<table")
  })

  it("shows a caller's own empty slot outside a scrolling table instead of the default (#1799)", () => {
    const html = render(
      <DataTable
        columns={columns}
        rows={[]}
        rowKey={(row) => row.id}
        sort={[]}
        onSortChange={noop}
        caption="Invoices"
        empty={<p data-e2e="custom-empty">Nothing filed yet</p>}
      />,
    )

    expect(html).toContain("Nothing filed yet")
    expect(html).not.toContain("No rows to show")
    expect(html).not.toContain("<table")
  })

  for (const pageSize of [0, -1, 1.5, NaN, Infinity]) {
    for (const mode of ["client", "server"] as const) {
      it(`rejects pageSize ${pageSize} in ${mode} mode even with no rows`, () => {
        const paging = { page: 1, pageSize, onChange: noop }
        for (const invoices of [rows, []]) {
          const props = {
            columns,
            rows: invoices,
            rowKey: (row: Invoice) => row.id,
            sort: [],
            onSortChange: noop,
            caption: "Invoices",
          }
          const table = mode === "server"
            ? <DataTable {...props} mode="server" paging={{ ...paging, total: invoices.length }} />
            : <DataTable {...props} paging={paging} />
          assertThrows(() => render(table), TypeError, "pageSize")
        }
      })
    }
  }

  it("renders no pager at all when paging is omitted", () => {
    const html = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        sort={[]}
        onSortChange={noop}
        caption="Invoices"
      />,
    )

    expect(html).not.toContain("<nav")
  })

  it("pages the sorted rows and renders a Pagination sized to the full set", () => {
    const many: Invoice[] = Array.from({ length: 5 }, (_, index) => ({
      id: `INV-${index}`,
      merchant: String.fromCharCode(65 + index),
      amount: index,
    }))

    const html = render(
      <DataTable
        columns={columns}
        rows={many}
        rowKey={(row) => row.id}
        sort={[{ key: "merchant", direction: "desc" }]}
        onSortChange={noop}
        caption="Invoices"
        paging={{ page: 1, pageSize: 2, onChange: noop, label: "Invoice pages" }}
      />,
    )

    // Sorted descending by merchant: E, D, C, B, A — page 1 of size 2 is E, D.
    expect(order(html)).toEqual(["INV-4", "INV-3"])
    expect(html).toContain('aria-label="Invoice pages"')
    // ceil(5 / 2) = 3 pages, so page 3 exists and page 4 does not.
    expect(html).toContain('aria-label="Page 3"')
    expect(html).not.toContain('aria-label="Page 4"')
  })

  it("spaces the pager with a Stack gap and renders no margin class", () => {
    const html = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        sort={[]}
        onSortChange={noop}
        caption="Invoices"
        class="max-w-xl"
        paging={{ page: 1, pageSize: 1, onChange: noop, label: "Invoice pages" }}
      />,
    )

    expect(html).toMatch(/^<div class="flex flex-col gap-4 max-w-xl">/)
    expect(html).toContain('aria-label="Invoice pages"')
    const margins = [...html.matchAll(/class="([^"]*)"/g)]
      .flatMap((match) => match[1].split(" "))
      .filter((name) => /^-?m[trblxyse]?-/.test(name.slice(name.lastIndexOf(":") + 1)))
    expect(margins).toEqual([])
  })

  it("renders the middle page of a paged, sorted set — not just page 1", () => {
    // Sorted ascending by merchant, A…G is already that order: page 2 of size 3 is D, E, F.
    const html = render(
      <DataTable
        columns={columns}
        rows={sevenInvoices}
        rowKey={(row) => row.id}
        sort={[{ key: "merchant", direction: "asc" }]}
        onSortChange={noop}
        caption="Invoices"
        paging={{ page: 2, pageSize: 3, onChange: noop }}
      />,
    )

    expect(order(html)).toEqual(["INV-D", "INV-E", "INV-F"])
    expect(html).toContain('aria-current="page"')
  })

  it("clamps a page past the last one into range, for both the rows and the pager", () => {
    // 7 rows, pageSize 3 → 3 pages. Page 9 clamps to page 3: G alone, not an empty body.
    const html = render(
      <DataTable
        columns={columns}
        rows={sevenInvoices}
        rowKey={(row) => row.id}
        sort={[{ key: "merchant", direction: "asc" }]}
        onSortChange={noop}
        caption="Invoices"
        paging={{ page: 9, pageSize: 3, onChange: noop }}
      />,
    )

    expect(order(html)).toEqual(["INV-G"])
    expect(html).not.toContain("No rows to show")
    expect(html).toContain('aria-current="page"')
    expect(html).toContain(">3</button>")
  })

  it("clamps a page of zero or less up to the first page", () => {
    for (const page of [0, -3]) {
      const html = render(
        <DataTable
          columns={columns}
          rows={sevenInvoices}
          rowKey={(row) => row.id}
          sort={[{ key: "merchant", direction: "asc" }]}
          onSortChange={noop}
          caption="Invoices"
          paging={{ page, pageSize: 3, onChange: noop }}
        />,
      )

      expect(order(html)).toEqual(["INV-A", "INV-B", "INV-C"])
    }
  })

  it("renders no pager when there are no rows", () => {
    const html = render(
      <DataTable
        columns={columns}
        rows={[]}
        rowKey={(row) => row.id}
        sort={[]}
        onSortChange={noop}
        caption="Invoices"
        paging={{ page: 1, pageSize: 3, onChange: noop }}
      />,
    )

    expect(html).toContain("No rows to show")
    expect(html).not.toContain("<nav")
  })

  it("renders no pager when every row fits on one page", () => {
    const html = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        sort={[]}
        onSortChange={noop}
        caption="Invoices"
        paging={{ page: 1, pageSize: 3, onChange: noop }}
      />,
    )

    expect(order(html)).toEqual(["INV-1", "INV-2", "INV-3"])
    expect(html).not.toContain("<nav")
  })

  it("renders no pager for a stale page of a one-page set, showing page 1 instead", () => {
    const html = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        sort={[]}
        onSortChange={noop}
        caption="Invoices"
        paging={{ page: 5, pageSize: 3, onChange: noop }}
      />,
    )

    expect(order(html)).toEqual(["INV-1", "INV-2", "INV-3"])
    expect(html).not.toContain("<nav")
  })

  describe("server mode", () => {
    /** Page 2 of a 7-row set, as a server sorted it — deliberately NOT ascending by merchant. */
    const serverPage: Invoice[] = [
      { id: "INV-F", merchant: "F", amount: 70 },
      { id: "INV-D", merchant: "D", amount: 68 },
      { id: "INV-E", merchant: "E", amount: 69 },
    ]

    it("renders rows exactly as given: not re-sorted, not sliced", () => {
      // Client mode would sort these to D, E, F. Server mode shows the server's page in the
      // server's order.
      const html = render(
        <DataTable
          mode="server"
          columns={columns}
          rows={serverPage}
          rowKey={(row) => row.id}
          sort={[{ key: "merchant", direction: "asc" }]}
          onSortChange={noop}
          caption="Invoices"
          paging={{ page: 2, pageSize: 3, total: 7, onChange: noop }}
        />,
      )

      expect(order(html)).toEqual(["INV-F", "INV-D", "INV-E"])
    })

    it("renders every row given, even more than pageSize, rather than slicing a page out", () => {
      const html = render(
        <DataTable
          mode="server"
          columns={columns}
          rows={sevenInvoices}
          rowKey={(row) => row.id}
          sort={[]}
          onSortChange={noop}
          caption="Invoices"
          paging={{ page: 2, pageSize: 3, total: 7, onChange: noop }}
        />,
      )

      expect(order(html)).toEqual(sevenInvoices.map((row) => row.id))
    })

    it("sizes the pager from total and marks the caller's page current", () => {
      const html = render(
        <DataTable
          mode="server"
          columns={columns}
          rows={serverPage}
          rowKey={(row) => row.id}
          sort={[]}
          onSortChange={noop}
          caption="Invoices"
          paging={{ page: 2, pageSize: 3, total: 7, onChange: noop }}
        />,
      )

      // ceil(7 / 3) = 3 pages, from three rows in hand.
      expect(html).toContain('aria-label="Page 3"')
      expect(html).not.toContain('aria-label="Page 4"')
      expect(currentPageText(html)).toBe("2")
    })

    it("clamps a page past the last one for the pager, still rendering the rows given", () => {
      const html = render(
        <DataTable
          mode="server"
          columns={columns}
          rows={serverPage}
          rowKey={(row) => row.id}
          sort={[]}
          onSortChange={noop}
          caption="Invoices"
          paging={{ page: 9, pageSize: 3, total: 7, onChange: noop }}
        />,
      )

      expect(currentPageText(html)).toBe("3")
      expect(order(html)).toEqual(["INV-F", "INV-D", "INV-E"])
    })

    it("renders the rows given with no pager when paging is omitted", () => {
      const html = render(
        <DataTable
          mode="server"
          columns={columns}
          rows={serverPage}
          rowKey={(row) => row.id}
          sort={[{ key: "merchant", direction: "desc" }]}
          onSortChange={noop}
          caption="Invoices"
        />,
      )

      expect(order(html)).toEqual(["INV-F", "INV-D", "INV-E"])
      expect(html).not.toContain("<nav")
    })

    it("still marks aria-sort from the caller's sort, and keys rows by rowKey", () => {
      const props: DataTableProps<Invoice, keyof Invoice & string> = {
        mode: "server",
        columns,
        rows: serverPage,
        rowKey: (row) => row.id,
        sort: [{ key: "merchant", direction: "desc" }],
        onSortChange: noop,
        caption: "Invoices",
      }

      expect(headerCell(render(<DataTable {...props} />), "Merchant"))
        .toContain('aria-sort="descending"')
      expect(tableProp(evaluate(DataTable<Invoice, keyof Invoice & string>, props), "bodyKeys"))
        .toEqual(["INV-F", "INV-D", "INV-E"])
    })

    it("asks the caller for the next sort through toggleSort, the same as client mode", () => {
      let next: SortRule<keyof Invoice & string>[] | undefined
      const tree = evaluate(DataTable<Invoice, keyof Invoice & string>, {
        mode: "server",
        columns,
        rows: serverPage,
        rowKey: (row) => row.id,
        sort: [{ key: "merchant", direction: "asc" }],
        onSortChange: (rules) => next = rules,
        caption: "Invoices",
      })

      pressHeader(tree, "Merchant")

      expect(next).toEqual([{ key: "merchant", direction: "desc" }])
    })

    it("shows the empty state for an empty page", () => {
      const html = render(
        <DataTable
          mode="server"
          columns={columns}
          rows={[]}
          rowKey={(row) => row.id}
          sort={[]}
          onSortChange={noop}
          caption="Invoices"
          paging={{ page: 1, pageSize: 3, total: 0, onChange: noop }}
        />,
      )

      expect(html).toContain("No rows to show")
      expect(html).not.toContain("<nav")
    })

    it("renders no pager when the whole set fits on page 1", () => {
      const html = render(
        <DataTable
          mode="server"
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          sort={[]}
          onSortChange={noop}
          caption="Invoices"
          paging={{ page: 1, pageSize: 3, total: 3, onChange: noop }}
        />,
      )

      expect(order(html)).toEqual(["INV-1", "INV-2", "INV-3"])
      expect(html).not.toContain("<nav")
    })

    it("keeps the pager on page 2 of a set that shrank to one page, as the way back", () => {
      // The server answered page 2 with no rows: the set now fits on page 1.
      const html = render(
        <DataTable
          mode="server"
          columns={columns}
          rows={[]}
          rowKey={(row) => row.id}
          sort={[]}
          onSortChange={noop}
          caption="Invoices"
          paging={{ page: 2, pageSize: 3, total: 3, onChange: noop, label: "Invoice pages" }}
        />,
      )

      expect(html).toContain("No rows to show")
      expect(html).toContain('aria-label="Invoice pages"')
      expect(html).toContain('aria-label="Page 1"')
    })

    it("rejects total in client mode, and server paging without one", () => {
      // Type-level proof, as the column-shape test above: each literal must fail `ts:check`, and a
      // loosened type turns its `@ts-expect-error` into an "unused directive" error instead.
      // Held in a variable, not written inline: an inline literal would also fail on TypeScript's
      // excess-property check, so it would stay red even with `total?: never` removed.
      const pagingWithTotal = { page: 1, pageSize: 3, total: 7, onChange: noop }
      // @ts-expect-error — client mode counts rows itself; a total means server mode was meant.
      const clientPaging: DataTableProps<Invoice, keyof Invoice & string> = {
        columns,
        rows,
        rowKey: (row) => row.id,
        sort: [],
        onSortChange: noop,
        caption: "Invoices",
        paging: pagingWithTotal,
      }
      // @ts-expect-error — server mode cannot size its pager without the whole set's total.
      const serverPaging: DataTableProps<Invoice, keyof Invoice & string> = {
        mode: "server",
        columns,
        rows,
        rowKey: (row) => row.id,
        sort: [],
        onSortChange: noop,
        caption: "Invoices",
        paging: { page: 1, pageSize: 3, onChange: noop },
      }

      expect(typeof clientPaging).toBe("object")
      expect(typeof serverPaging).toBe("object")
    })
  })

  describe("cursor", () => {
    it("draws every row unhighlighted on the server, before any key", () => {
      const html = render(
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          sort={[]}
          onSortChange={noop}
          caption="Invoices"
          cursor={{ onOpen: noop }}
        />,
      )
      expect(html).not.toContain("aria-current")
      expect(html.match(/<tr /g)?.length).toBe(rows.length + 1)
    })
    it("renders the same markup with a cursor as without", () => {
      const props = {
        columns,
        rows,
        rowKey: (row: Invoice) => row.id,
        sort: [],
        onSortChange: noop,
        caption: "Invoices",
      }
      expect(render(<DataTable {...props} cursor={{ onOpen: noop }} />))
        .toBe(render(<DataTable {...props} />))
    })
    it("draws the empty state with a cursor, since there is no row to move over", () => {
      const html = render(
        <DataTable
          columns={columns}
          rows={[]}
          rowKey={(row) => row.id}
          sort={[]}
          onSortChange={noop}
          caption="Invoices"
          cursor={{ onOpen: noop }}
        />,
      )
      expect(html).toContain("No rows to show")
    })
    it("follows the highlighted row when a row is prepended and Enter opens it (#2985)", () => {
      using host = tableHost()
      const opened: string[] = []
      const draw = (list: Invoice[]) => {
        act(() => {
          mountRender(
            <DataTable
              caption="Invoices"
              columns={columns}
              rows={list}
              rowKey={(row) => row.id}
              sort={[]}
              onSortChange={noop}
              cursor={{ onOpen: (row) => opened.push(row.id) }}
            />,
            host as unknown as Element,
          )
        })
      }
      draw(rows)
      pressKey("j")
      pressKey("j")
      expect(highlightedKeys(host)).toEqual(["INV-2"])
      draw([{ id: "INV-0", merchant: "Bakery", amount: 300 }, ...rows])
      expect(highlightedKeys(host)).toEqual(["INV-2"])
      pressKey("Enter")
      expect(opened).toEqual(["INV-2"])
    })
    it("clears the highlight when its row is removed and stays clear if it returns (#2985)", () => {
      using host = tableHost()
      const opened: string[] = []
      const draw = (list: Invoice[]) => {
        act(() => {
          mountRender(
            <DataTable
              caption="Invoices"
              columns={columns}
              rows={list}
              rowKey={(row) => row.id}
              sort={[]}
              onSortChange={noop}
              cursor={{ onOpen: (row) => opened.push(row.id) }}
            />,
            host as unknown as Element,
          )
        })
      }
      draw(rows)
      pressKey("j")
      pressKey("j")
      expect(highlightedKeys(host)).toEqual(["INV-2"])
      draw([rows[0], rows[2]])
      expect(highlightedKeys(host)).toEqual([])
      pressKey("Enter")
      expect(opened).toEqual([])
      draw(rows)
      expect(highlightedKeys(host)).toEqual([])
    })
    it("keeps numeric and string row keys distinct when following the cursor (#2985)", () => {
      using host = tableHost()
      const opened: (string | number)[] = []
      const draw = (list: { id: string | number; label: string }[]) => {
        act(() => {
          mountRender(
            <DataTable
              caption="Keys"
              columns={[{ id: "label", header: "Label", render: (row) => row.label }]}
              rows={list}
              rowKey={(row) => row.id}
              sort={[]}
              onSortChange={noop}
              cursor={{ onOpen: (row) => opened.push(row.id) }}
            />,
            host as unknown as Element,
          )
        })
      }
      draw([{ id: 1, label: "num" }, { id: "1", label: "str" }])
      pressKey("j")
      expect(highlightedTexts(host)).toEqual(["num"])
      draw([{ id: "1", label: "str" }, { id: 1, label: "num" }])
      expect(highlightedTexts(host)).toEqual(["num"])
      pressKey("Enter")
      expect(opened).toEqual([1])
      draw([{ id: "1", label: "str" }])
      expect(highlightedTexts(host)).toEqual([])
    })
  })

  describe("announcements", () => {
    it("renders an empty polite live region on initial render, between content and pager", () => {
      const html = render(
        <DataTable
          columns={columns}
          rows={sevenInvoices}
          rowKey={(row) => row.id}
          sort={[]}
          onSortChange={noop}
          caption="Invoices"
          paging={{ page: 1, pageSize: 3, onChange: noop }}
        />,
      )
      const statusTag =
        '<p class="sr-only" role="status" aria-live="polite" aria-atomic="true" data-e2e="data-table-status"></p>'
      expect(html).toContain(statusTag)
      expect(html.indexOf("</table>")).toBeLessThan(html.indexOf(statusTag))
      expect(html.indexOf(statusTag)).toBeLessThan(html.indexOf("<nav"))

      const emptyHtml = render(
        <DataTable
          columns={columns}
          rows={[]}
          rowKey={(row) => row.id}
          sort={[]}
          onSortChange={noop}
          caption="Invoices"
        />,
      )
      expect(emptyHtml).toContain(statusTag)
      expect(emptyHtml).toContain("No rows to show")
    })

    it("omits the live region when announce is false", () => {
      const html = render(
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          sort={[]}
          onSortChange={noop}
          caption="Invoices"
          announce={false}
        />,
      )
      expect(html).not.toContain('data-e2e="data-table-status"')
    })
  })
})

describe("dataTableAnnouncement", () => {
  const words: Required<DataTableLabels> = {
    noResults: "No results",
    rowCount: (count) => count === 1 ? "1 row" : `${count} rows`,
    pageRowCount: (count, page, pages) =>
      count === 1 ? `1 row, page ${page} of ${pages}` : `${count} rows, page ${page} of ${pages}`,
  }

  it("formats empty, single-page, and multi-page row counts", () => {
    expect(dataTableAnnouncement(0, undefined, undefined, words)).toBe("No results")
    expect(dataTableAnnouncement(0, 1, 0, words)).toBe("No results")
    expect(dataTableAnnouncement(1, undefined, undefined, words)).toBe("1 row")
    expect(dataTableAnnouncement(5, undefined, undefined, words)).toBe("5 rows")
    expect(dataTableAnnouncement(3, 1, 1, words)).toBe("3 rows")
    expect(dataTableAnnouncement(8, 2, 3, words)).toBe("8 rows, page 2 of 3")
    expect(dataTableAnnouncement(1, 1, 2, words)).toBe("1 row, page 1 of 2")
  })

  it("uses custom labels and catalog plural rules", () => {
    const custom: Required<DataTableLabels> = {
      noResults: "Nothing found",
      rowCount: (count) => `${count} items`,
      pageRowCount: (count, page, pages) => `${count} items (${page}/${pages})`,
    }
    expect(dataTableAnnouncement(0, undefined, undefined, custom)).toBe("Nothing found")
    expect(dataTableAnnouncement(2, 1, 1, custom)).toBe("2 items")
    expect(dataTableAnnouncement(9, 2, 3, custom)).toBe("9 items (2/3)")

    const translator = createTranslator({
      language: "en",
      catalogs: [{ source: en }],
    })
    expect(
      dataTableAnnouncement(1, 1, 2, {
        noResults: translator.t("DataTable.noResults"),
        rowCount: (count) => translator.t("DataTable.rowCount", { count }),
        pageRowCount: (count, page, pages) =>
          translator.t("DataTable.pageRowCount", { count, page, pages }),
      }),
    ).toBe("1 row, page 1 of 2")
    expect(
      dataTableAnnouncement(5, 2, 2, {
        noResults: translator.t("DataTable.noResults"),
        rowCount: (count) => translator.t("DataTable.rowCount", { count }),
        pageRowCount: (count, page, pages) =>
          translator.t("DataTable.pageRowCount", { count, page, pages }),
      }),
    ).toBe("5 rows, page 2 of 2")
    expect(translator.t("DataTable.noResults")).toBe("No results")
    expect(translator.t("DataTable.rowCount", { count: 1 })).toBe("1 row")
    expect(translator.t("DataTable.rowCount", { count: 4 })).toBe("4 rows")
  })
})

class StubNode extends EventTarget {
  childNodes: StubNode[] = []
  parentNode: StubNode | null = null
  attrs = new Map<string, string>()
  style: Record<string, string> = {}
  data = ""
  nodeValue = ""
  localName: string
  tagName: string
  constructor(readonly nodeType: number, tag: string) {
    super()
    this.localName = tag.toLowerCase()
    this.tagName = tag.toUpperCase()
  }
  get firstChild(): StubNode | null {
    return this.childNodes[0] ?? null
  }
  get lastChild(): StubNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null
  }
  get nextSibling(): StubNode | null {
    if (!this.parentNode) return null
    const i = this.parentNode.childNodes.indexOf(this)
    return i >= 0 ? this.parentNode.childNodes[i + 1] ?? null : null
  }
  setAttribute(name: string, value: string) {
    this.attrs.set(name, String(value))
  }
  removeAttribute(name: string) {
    this.attrs.delete(name)
  }
  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null
  }
  insertBefore(child: StubNode, before: StubNode | null): StubNode {
    if (child.parentNode) child.parentNode.removeChild(child)
    child.parentNode = this
    const at = before ? this.childNodes.indexOf(before) : -1
    if (at >= 0) this.childNodes.splice(at, 0, child)
    else this.childNodes.push(child)
    return child
  }
  appendChild(child: StubNode): StubNode {
    return this.insertBefore(child, null)
  }
  removeChild(child: StubNode): StubNode {
    const at = this.childNodes.indexOf(child)
    if (at >= 0) this.childNodes.splice(at, 1)
    child.parentNode = null
    return child
  }
  get textContent(): string {
    return this.nodeType === 3 ? this.data : this.childNodes.map((c) => c.textContent).join("")
  }
  set textContent(value: string) {
    this.childNodes = value ? [new StubNode(3, "#text")] : []
    if (this.childNodes[0]) this.childNodes[0].data = value
  }
  scrollIntoView() {}
  rowKeys(): string[] {
    const found: string[] = []
    const key = this.attrs.get(rowKeyAttribute)
    if (key !== undefined) found.push(key)
    for (const child of this.childNodes) found.push(...child.rowKeys())
    return found
  }
  highlighted(): StubNode[] {
    const found: StubNode[] = []
    if (this.attrs.get("aria-current") === "true") found.push(this)
    for (const child of this.childNodes) found.push(...child.highlighted())
    return found
  }
}

function highlightedKeys(host: StubNode): string[] {
  return host.highlighted().flatMap((row) => row.rowKeys())
}

function highlightedTexts(host: StubNode): string[] {
  return host.highlighted().map((row) => row.textContent)
}

function pressKey(key: string) {
  const event = Object.assign(new Event("keydown", { bubbles: true, cancelable: true }), {
    key,
    code: "",
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
  })
  act(() => void (globalThis as unknown as { document: EventTarget }).document.dispatchEvent(event))
}

/** Mount a real Preact tree on the stub document and restore the previous document afterwards. */
function tableHost() {
  const prevDocument = (globalThis as { document?: unknown }).document
  const doc = Object.assign(new EventTarget(), {
    querySelector: () => null,
    createElement: (tag: string) => new StubNode(1, tag),
    createElementNS: (_ns: string, tag: string) => new StubNode(1, tag),
    createTextNode: (text: string) => {
      const node = new StubNode(3, "#text")
      node.data = text
      node.nodeValue = text
      return node
    },
  })
  Object.assign(globalThis, { document: doc })
  const host = new StubNode(1, "div")
  return Object.assign(host, {
    [Symbol.dispose]() {
      act(() => mountRender(null, host as unknown as Element))
      if (prevDocument === undefined) delete (globalThis as { document?: unknown }).document
      else (globalThis as { document?: unknown }).document = prevDocument
    },
  })
}

Deno.test("plain DataTable keeps each checkbox with its numeric or text key on reorder", () => {
  using host = tableHost()
  const boxes = new Map<string | number, HTMLInputElement>()
  const draw = (rows: (string | number)[]) => {
    boxes.clear()
    act(() => {
      mountRender(
        <DataTable
          caption="Invoices"
          rows={rows}
          rowKey={(row) => row}
          columns={[{
            id: "flag",
            header: "Flag",
            render: (row) => (
              <input
                type="checkbox"
                ref={(box) => {
                  if (box) boxes.set(row, box)
                }}
              />
            ),
          }]}
          sort={[]}
          onSortChange={noop}
        />,
        host as unknown as Element,
      )
    })
  }
  draw([1, "1", "s:1"])
  boxes.get(1)!.checked = true
  draw(["1", 1, "s:1"])
  expect(boxes.get(1)!.checked).toBe(true)
  expect(boxes.get("1")!.checked).toBeFalsy()
  boxes.get("1")!.checked = true
  draw(["s:1", "1", 1])
  expect(boxes.get("1")!.checked).toBe(true)
  expect(boxes.get("s:1")!.checked).toBeFalsy()
})

describe("DataTable sort caching (#2524)", () => {
  it("skips sorting when rows reference and sort rules are unchanged across renders", () => {
    using host = tableHost()
    let sortFieldReads = 0
    const data: Invoice[] = Array.from({ length: 20 }, (_, i) => {
      const name = `M${String(19 - i).padStart(2, "0")}`
      return {
        id: `INV-${i}`,
        get merchant() {
          sortFieldReads++
          return name
        },
        amount: i,
      }
    })
    const cols: DataTableColumn<Invoice, keyof Invoice & string>[] = [
      { key: "merchant", header: "Merchant", sortable: true, render: (row) => row.id },
    ]
    const draw = (
      list: Invoice[],
      sort: SortRule<keyof Invoice & string>[],
      page: number,
    ) => {
      act(() => {
        mountRender(
          <DataTable
            caption="Cached"
            columns={cols}
            rows={list}
            rowKey={(r) => r.id}
            sort={sort}
            onSortChange={noop}
            paging={{ page, pageSize: 5, onChange: noop }}
          />,
          host as unknown as Element,
        )
      })
    }
    draw(data, [{ key: "merchant", direction: "asc" }], 1)
    expect(sortFieldReads).toBeGreaterThan(0)
    expect(host.rowKeys()).toEqual(["INV-19", "INV-18", "INV-17", "INV-16", "INV-15"])

    sortFieldReads = 0
    draw(data, [{ key: "merchant", direction: "asc" }], 2)
    expect(sortFieldReads).toBe(0)
    expect(host.rowKeys()).toEqual(["INV-14", "INV-13", "INV-12", "INV-11", "INV-10"])

    sortFieldReads = 0
    draw(data, [{ key: "merchant", direction: "desc" }], 2)
    expect(sortFieldReads).toBeGreaterThan(0)
    expect(host.rowKeys()).toEqual(["INV-5", "INV-6", "INV-7", "INV-8", "INV-9"])

    sortFieldReads = 0
    draw([...data], [{ key: "merchant", direction: "desc" }], 2)
    expect(sortFieldReads).toBeGreaterThan(0)

    sortFieldReads = 0
    draw(data, [], 1)
    expect(sortFieldReads).toBe(0)
    expect(host.rowKeys()).toEqual(["INV-0", "INV-1", "INV-2", "INV-3", "INV-4"])
  })

  it("re-sorts when a caller mutates a sort rule object in place", () => {
    using host = tableHost()
    const rule: SortRule<keyof Invoice & string> = { key: "merchant", direction: "asc" }
    const sort = [rule]
    const draw = () => {
      act(() => {
        mountRender(
          <DataTable
            caption="Mutated"
            columns={columns}
            rows={rows}
            rowKey={(r) => r.id}
            sort={sort}
            onSortChange={noop}
          />,
          host as unknown as Element,
        )
      })
    }
    draw()
    expect(host.rowKeys()).toEqual(["INV-2", "INV-1", "INV-3"])
    rule.direction = "desc"
    draw()
    expect(host.rowKeys()).toEqual(["INV-3", "INV-1", "INV-2"])
  })
})

/** One prop of the `Table` vnode `DataTable` returns, read before `Table` itself runs. */
function tableProp(tree: ComponentChild, name: string): unknown {
  const table = findComponent(tree, Table)
  if (!table) throw new Error("DataTable rendered no Table")
  return table.props[name]
}

function findComponent(node: unknown, type: unknown): VNode<Record<string, unknown>> | undefined {
  for (const candidate of Array.isArray(node) ? node : [node]) {
    if (!isVNode(candidate)) continue
    if (candidate.type === type) return candidate
    for (const value of propValues(candidate.props)) {
      const nested = findComponent(value, type)
      if (nested) return nested
    }
  }
  return undefined
}

/** Text of the page button `Pagination` marks `aria-current="page"`, or `null` for none. */
function currentPageText(html: string): string | null {
  return html.match(/<button[^>]*aria-current="page"[^>]*>([^<]*)<\/button>/)?.[1] ?? null
}

function countOccurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1
}

/** Row order as the markup rendered it, read off the `data-row-key` stamps. */
function order(html: string): string[] {
  return [...html.matchAll(new RegExp(`${rowKeyAttribute}="([^"]+)"`, "g"))].map((match) =>
    match[1]
  )
}

/**
 * The `<th>…</th>` block whose rendered text is exactly `label`, so a test can assert an
 * attribute on *that* header rather than on the markup as a whole.
 *
 * A count of `aria-sort=` occurrences, or a bare `toContain('aria-sort="ascending"')`, cannot
 * tell "the sorted column carries it" from "some column carries it": moving the attribute onto
 * the wrong `<th>` changes neither the count nor the substring, only which element it sits on.
 */
function headerCell(html: string, label: string): string {
  const blocks = html.split("</th>").map((block) => `${block}</th>`)
  const found = blocks.find((block) => block.includes(`>${label}<`))
  if (!found) throw new Error(`no <th> rendered for "${label}"`)
  return found
}
