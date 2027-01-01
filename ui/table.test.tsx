import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { VNode } from "preact"
import { render } from "preact-render-to-string"
import { Table, TableCellLabel, type TableProps } from "./table.tsx"

const header = (
  <tr>
    <th>Name</th>
  </tr>
)

describe("Table", () => {
  it("renders one body row per slot", () => {
    const html = render(
      <Table
        headerSlot={header}
        bodySlots={[
          <tr key="a">
            <td>Ada</td>
          </tr>,
          <tr key="b">
            <td>Grace</td>
          </tr>,
        ]}
      />,
    )

    expect(html).toContain("Ada")
    expect(html).toContain("Grace")
    expect(countOccurrences(html, "hover:bg-hover")).toBe(2)
  })

  it("omits the footer when no slot is given", () => {
    expect(render(<Table headerSlot={header} bodySlots={[]} />)).not.toContain("<tfoot")
  })

  it("renders the footer inside a tfoot", () => {
    const html = render(
      <Table
        headerSlot={header}
        bodySlots={[]}
        footerSlot={
          <tr>
            <td>Total</td>
          </tr>
        }
      />,
    )

    expect(html).toContain("<tfoot")
    expect(html).toContain("Total")
  })

  it("stamps the e2e attribute on every body row", () => {
    const html = render(
      <Table
        headerSlot={header}
        bodySlots={[
          <tr key="a">
            <td>Ada</td>
          </tr>,
          <tr key="b">
            <td>Grace</td>
          </tr>,
        ]}
        rowDataE2E="invoice-row"
      />,
    )

    expect(countOccurrences(html, 'data-e2e="invoice-row"')).toBe(2)
  })

  it("puts the header cells in the thead", () => {
    const html = render(<Table headerSlot={header} bodySlots={[]} />)

    expect(html).toContain("<thead")
    expect(html).toContain("Name")
  })

  it("gives a focus ring in the body a gap in the body's colour, and leaves the head on the page's", () => {
    const html = render(<Table headerSlot={header} bodySlots={[]} />)

    expect(html).toContain(
      '<tbody class="divide-y divide-subtle bg-surface pc-focus-offset-surface">',
    )
    expect(html).toContain('<thead class="bg-canvas">')
  })

  it("scrolls horizontally instead of overflowing the page", () => {
    expect(render(<Table headerSlot={header} bodySlots={[]} />)).toContain("overflow-x-auto")
  })

  it("sets no minimum height, so a short table ends under its last row", () => {
    const html = render(<Table headerSlot={header} bodySlots={[]} />)

    expect(html).not.toMatch(/class="[^"]*\bmin-h-/)
  })

  it("appends a caller class to the wrapper", () => {
    const html = render(<Table headerSlot={header} bodySlots={[]} class="mt-8" />)

    expect(html).toContain("mt-8")
    expect(html).toContain("overflow-x-auto")
  })

  it("renders no caption at all when none is given", () => {
    expect(render(<Table headerSlot={header} bodySlots={[]} />)).not.toContain("<caption")
  })

  it("renders the caption before the header, with its own class", () => {
    const html = render(
      <Table headerSlot={header} bodySlots={[]} caption="Invoices" captionClass="sr-only" />,
    )

    expect(html).toMatch(/<caption id="[^"]+" class="sr-only">Invoices<\/caption>/)
    expect(html.indexOf("<caption")).toBeLessThan(html.indexOf("<thead"))
  })

  it("renders a falsy but present caption, rather than a stray text node", () => {
    // `caption && <caption>…</caption>` would have rendered a bare "0" here instead of a
    // <caption> element — caller-supplied content, however falsy, is not "no caption".
    const html = render(<Table headerSlot={header} bodySlots={[]} caption={0} />)

    expect(html).toMatch(/<caption id="[^"]+">0<\/caption>/)
    // The bug this guards: `caption && <caption>…</caption>` renders the falsy caption itself —
    // a bare "0" text node right before <thead> — instead of a <caption> element around it.
    expect(html).not.toContain(">0<thead")
  })

  it("renders no caption for null or false, the other two ways a condition says nothing", () => {
    // A caller writing `caption={title && title}` gets false, not "", when title is empty; one
    // writing `caption={title ?? null}` gets null. Neither should leave an empty <caption> behind.
    for (const caption of [null, false] as const) {
      const html = render(<Table headerSlot={header} bodySlots={[]} caption={caption} />)
      expect(html).not.toContain("<caption")
    }
  })

  it("renders its scroll area as a region named by the caption, a Tab stop with a focus ring", () => {
    // The server cannot measure, so the markup is the scrolling form; a mounted table that fits
    // drops it, which only the browser check in `pages/e2e/ui.spec.ts` can show.
    const html = render(<Table headerSlot={header} bodySlots={[]} caption="Invoices" />)
    const frame = html.match(/^<div[^>]*>/)?.[0] ?? ""
    const captionId = html.match(/<caption id="([^"]+)"/)?.[1]

    expect(captionId).toBeTruthy()
    expect(frame).toContain('role="region"')
    expect(frame).toContain(`aria-labelledby="${captionId}"`)
    expect(frame).toContain('tabindex="0"')
    for (const utility of FOCUS_RING) expect(frame).toContain(utility)
  })

  it("makes its scroll area a Tab stop with no role or name when there is no caption", () => {
    const frame = render(<Table headerSlot={header} bodySlots={[]} />).match(/^<div[^>]*>/)?.[0]

    expect(frame).toContain('tabindex="0"')
    expect(frame).not.toContain("role=")
    expect(frame).not.toContain("aria-labelledby")
    for (const utility of FOCUS_RING) expect(frame).toContain(utility)
  })

  it("keys each body row by its bodyKeys entry, not by its position", () => {
    const keys = bodyRowKeys({
      headerSlot: header,
      bodySlots: cells("Grace", "Ada"),
      bodyKeys: ["grace", 7],
    })

    const reordered = bodyRowKeys({
      headerSlot: header,
      bodySlots: cells("Ada", "Grace"),
      bodyKeys: [7, "grace"],
    })

    expect(keys[0]).not.toEqual(keys[1])
    expect(reordered).toEqual([keys[1], keys[0]])
  })

  it("keys body rows by position when no bodyKeys are given, as it always did", () => {
    const keys = bodyRowKeys({
      headerSlot: header,
      bodySlots: cells("Grace", "Ada", "Hedy"),
    })

    expect(keys).toEqual([0, 1, 2])
  })

  it("renders the same markup with bodyKeys as without", () => {
    const bodySlots = cells("Grace", "Ada")

    expect(render(<Table headerSlot={header} bodySlots={bodySlots} bodyKeys={["g", "a"]} />))
      .toBe(render(<Table headerSlot={header} bodySlots={bodySlots} />))
  })

  it("spreads rowProps on each body row and adds its class to the row's own", () => {
    const html = render(
      <Table
        headerSlot={header}
        bodySlots={cells("Grace", "Ada")}
        rowProps={(index) => ({
          "aria-current": index === 1 ? "true" : undefined,
          class: index === 1 ? "bg-selected-soft" : undefined,
          ref: () => {},
        })}
      />,
    )
    expect(html).toContain('<tr class="text-sm *:px-6 *:py-4 hover:bg-hover"><td>Grace</td>')
    expect(html).toContain(
      '<tr aria-current="true" class="text-sm *:px-6 *:py-4 hover:bg-hover bg-selected-soft"><td>Ada',
    )
  })

  it("throws when bodyKeys does not give every body row exactly one key", () => {
    for (const bodyKeys of [["only-one"], ["a", "b", "c"]]) {
      expect(() => Table({ headerSlot: header, bodySlots: cells("Grace", "Ada"), bodyKeys }))
        .toThrow("bodyKeys has")
    }
  })
})

describe("Table stacked", () => {
  const footer = (
    <tr>
      <td>Total</td>
    </tr>
  )

  it("renders the same markup as before when stacked is omitted or false: no roles, no phone classes", () => {
    const plain = render(
      <Table headerSlot={header} bodySlots={cells("Ada")} footerSlot={footer} />,
    )

    expect(plain).toBe(
      '<div tabindex="0" class="bg-surface ring-1 ring-subtle rounded-lg pb-px overflow-x-auto ' +
        "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus " +
        'focus-visible:ring-offset-2 focus-visible:ring-offset-focus"><table class="min-w-full ' +
        'divide-y divide-subtle"><thead class="bg-canvas"><tr class="*:whitespace-nowrap *:px-6 ' +
        '*:py-3 text-sm font-medium text-foreground"><tr><th>Name</th></tr></tr></thead><tbody ' +
        'class="divide-y divide-subtle bg-surface pc-focus-offset-surface"><tr class="text-sm ' +
        '*:px-6 *:py-4 hover:bg-hover"><td>Ada</td></tr></tbody><tfoot class="bg-canvas"><tr>' +
        "<td>Total</td></tr></tfoot></table></div>",
    )
    expect(render(
      <Table headerSlot={header} bodySlots={cells("Ada")} footerSlot={footer} stacked={false} />,
    )).toBe(plain)
  })

  it("gives the table, its row groups and the rows it draws explicit roles", () => {
    const html = render(
      <Table headerSlot={header} bodySlots={cells("Ada", "Grace")} footerSlot={footer} stacked />,
    )

    expect(html).toContain('<table role="table"')
    expect(html).toContain('<thead role="rowgroup"')
    expect(html).toContain('<tbody role="rowgroup"')
    expect(html).toContain('<tfoot role="rowgroup"')
    expect(countOccurrences(html, '<tr role="row"')).toBe(3)
  })

  it("draws each body row as a card below sm, its cells unpadded, and hides the header visually", () => {
    const html = render(<Table headerSlot={header} bodySlots={cells("Ada", "Grace")} stacked />)

    for (
      const utility of [
        "max-sm:flex",
        "max-sm:flex-col",
        "max-sm:gap-3",
        "max-sm:pc-card",
        "max-sm:shadow-raised",
        "max-sm:p-4",
        "max-sm:*:p-0",
      ]
    ) {
      expect(countOccurrences(html, ` ${utility} `) + countOccurrences(html, ` ${utility}"`))
        .toBeGreaterThanOrEqual(2)
    }
    expect(html).toMatch(/<thead role="rowgroup" class="[^"]*max-sm:sr-only/)
    expect(html).toMatch(/<div[^>]* class="[^"]*max-sm:bg-transparent max-sm:ring-0/)
    // Dark mode gives every `<table>` the surface colour; the cards must sit on the page instead.
    expect(html).toMatch(/<table role="table" class="[^"]*max-sm:bg-transparent/)
  })

  it('keeps the cards and their labels up to lg with stacked="lg", and nothing changes at sm', () => {
    const slots = [
      <td key="ada">
        <TableCellLabel>Name</TableCellLabel>Ada
      </td>,
    ]
    const phone = render(
      <Table headerSlot={header} bodySlots={slots} footerSlot={footer} stacked />,
    )
    const tablet = render(
      <Table headerSlot={header} bodySlots={slots} footerSlot={footer} stacked="lg" />,
    )

    expect(phone).toContain("max-sm:pc-card")
    expect(tablet).toBe(
      phone.replaceAll("max-sm:", "max-lg:").replaceAll(" sm:hidden", " lg:hidden"),
    )
    expect(tablet).not.toContain("sm:")
  })

  it("keeps the rows' roles when rowProps is spread on them", () => {
    const html = render(
      <Table
        headerSlot={header}
        bodySlots={cells("Ada")}
        stacked
        rowProps={() => ({ "aria-current": "true", class: undefined, ref: () => {} })}
      />,
    )
    expect(html).toContain('<tr role="row" aria-current="true"')
  })
})

describe("TableCellLabel", () => {
  it("renders a column name hidden from screen readers and from sm up", () => {
    expect(render(<TableCellLabel>Merchant</TableCellLabel>)).toBe(
      '<span aria-hidden="true" class="text-sm text-muted sm:hidden">Merchant</span>',
    )
  })
})

/**
 * One body slot per name, each a single `<td>`. The cell's own key only quiets `jsx-key`: it is
 * the `<tr>` around it whose key these tests read.
 */
function cells(...names: string[]) {
  return names.map((name) => <td key={name}>{name}</td>)
}

/**
 * The Preact key of every `<tr>` inside the `<tbody>` `Table` returns, read off the vnode tree —
 * a key never reaches rendered HTML, so a string render cannot show which one a row got.
 */
function bodyRowKeys(props: TableProps): unknown[] {
  const tbody = findElement(Table(props), "tbody")
  if (!tbody) throw new Error("Table rendered no <tbody>")
  const rows = [tbody.props.children].flat(Infinity) as VNode[]
  return rows.map((row) => row.key)
}

function findElement(node: unknown, type: string): VNode<{ children?: unknown }> | undefined {
  for (const candidate of Array.isArray(node) ? node.flat(Infinity) : [node]) {
    if (typeof candidate !== "object" || candidate === null || !("type" in candidate)) continue
    const vnode = candidate as VNode<{ children?: unknown }>
    if (vnode.type === type) return vnode
    const nested = findElement(vnode.props.children, type)
    if (nested) return nested
  }
  return undefined
}

/** The utilities of the components' focus ring, as `Button` and the tab buttons draw it. */
const FOCUS_RING = [
  "focus-visible:ring-2",
  "focus-visible:ring-focus",
  "focus-visible:ring-offset-2",
  "focus-visible:ring-offset-focus",
]

function countOccurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1
}
