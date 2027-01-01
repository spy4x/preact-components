import type { Locator, Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"

/** The stacked demo's body rows: one per transaction in the `Table` card's data. */
const ROWS = 3
/** Its columns, each named by a `<th scope="col">`. */
const COLUMNS = 4
const ROW = `[data-e2e="ui-guide-stacked-row"]`
/** The stacked demo's own table, apart from the card's first demo. */
const TABLE = `#demo-Table table:has(${ROW})`

/** The stacked demo's parts, once the page is at `width` and the demo has hydrated. */
async function stackedDemo(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 })
  const rows = page.locator(`#demo-Table ${ROW}`)
  await rows.first().waitFor()
  // The frame around the table: no Tab stop, role or name once it has measured that it fits.
  const frame = page.locator(`#demo-Table div:has(> table ${ROW})`)
  return { rows, frame, table: page.locator(TABLE) }
}

/** Each body row's box, in page order. */
function boxes(rows: Locator) {
  return rows.evaluateAll((nodes) =>
    nodes.map((node) => {
      const { top, bottom, width } = node.getBoundingClientRect()
      return { top, bottom, width }
    })
  )
}

/**
 * How many nodes of each role Chromium's own accessibility tree, the one a screen reader gets,
 * holds inside the stacked demo's table. Playwright's `getByRole` computes roles from the markup
 * alone, so it would still find rows the browser dropped after a `display` change.
 */
async function axRoleCounts(page: Page, roles: readonly string[]): Promise<Record<string, number>> {
  const cdp = await page.context().newCDPSession(page)
  try {
    const { root } = await cdp.send("DOM.getDocument", { depth: 0 })
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: TABLE })
    const { nodes: [table] } = await cdp.send("Accessibility.getPartialAXTree", {
      nodeId,
      fetchRelatives: false,
    })
    const counts: Record<string, number> = { table: table?.role?.value === "table" ? 1 : 0 }
    for (const role of roles) {
      const { nodes } = await cdp.send("Accessibility.queryAXTree", { nodeId, role })
      counts[role] = nodes.filter((node) => !node.ignored).length
    }
    return counts
  } finally {
    await cdp.detach()
  }
}

/**
 * The `Table` card's stacked demo: at 390 px one card per row and no sideways scroll, with the
 * table still read as a table; at 1440 px an ordinary table.
 */
function stackedTableSpecs(): Spec[] {
  return [
    {
      name: "Table stacked at 390px: one card per row, each under the last and as wide as the " +
        "table, and the frame does not scroll sideways",
      pageId: "ui",
      run: async (page) => {
        const { rows, frame } = await stackedDemo(page, 390)
        await frame.and(page.locator(":not([tabindex]):not([role]):not([aria-labelledby])"))
          .waitFor()
        const count = await rows.count()
        if (count !== ROWS) throw new Error(`${count} stacked rows, expected ${ROWS}`)
        const room = await frame.evaluate((node) => ({
          scroll: node.scrollWidth - node.clientWidth,
          width: node.clientWidth,
        }))
        if (room.scroll > 0) throw new Error(`the frame scrolls sideways by ${room.scroll}px`)
        const drawn = await boxes(rows)
        drawn.forEach((box, index) => {
          if (index > 0 && box.top < drawn[index - 1].bottom) {
            throw new Error(`row ${index + 1} starts at ${box.top}, above row ${index}'s bottom`)
          }
          if (Math.abs(box.width - room.width) > 1) {
            throw new Error(`row ${index + 1} is ${box.width}px wide in a ${room.width}px table`)
          }
        })
        return `${count} cards, ${drawn.map((box) => Math.round(box.top)).join("/")}px tops, ` +
          `${room.width}px wide`
      },
    },
    {
      name: "Table stacked at 390px: the header is hidden, and the browser still reads a table " +
        "with its column headers, rows and cells",
      pageId: "ui",
      run: async (page) => {
        const { table } = await stackedDemo(page, 390)
        const head = await table.locator("thead").evaluate((node) => {
          const { width, height } = node.getBoundingClientRect()
          return { width, height }
        })
        if (head.width > 1 || head.height > 1) {
          throw new Error(`the header is drawn ${head.width}x${head.height}px`)
        }
        const counts = await axRoleCounts(page, ["columnheader", "row", "cell"])
        // The header row, the body rows and the net row; four cells a body row, two in the net.
        const expected = {
          table: 1,
          columnheader: COLUMNS,
          row: ROWS + 2,
          cell: ROWS * COLUMNS + 2,
        }
        for (const [role, want] of Object.entries(expected)) {
          if (counts[role] !== want) {
            throw new Error(`Chromium reads ${counts[role]} ${role}, expected ${want}`)
          }
        }
        return JSON.stringify(counts)
      },
    },
    ...(["light", "dark"] as const).map((colorScheme): Spec => ({
      name: `Table stacked at 390px: axe finds no violation in the Table card, ${colorScheme}`,
      pageId: "ui",
      colorScheme,
      run: async (page) => {
        await stackedDemo(page, 390)
        await page.addStyleTag({ content: `[data-card-part="demo"] { background-image: none; }` })
        return await axeCleanIn(page, ["#demo-Table"])
      },
    })),
    {
      name: "Table stacked at 1440px: an ordinary table, each row's cells side by side, no labels",
      pageId: "ui",
      run: async (page) => {
        const { rows, table } = await stackedDemo(page, 1440)
        const tops = await rows.evaluateAll((nodes) =>
          nodes.map((node) =>
            [...node.children].map((cell) => Math.round(cell.getBoundingClientRect().top))
          )
        )
        tops.forEach((cells, index) => {
          if (new Set(cells).size !== 1) {
            throw new Error(`row ${index + 1}'s cells start at ${cells.join(", ")}px`)
          }
        })
        // `TableCellLabel`'s span, apart from the avatar's.
        const labels = table.locator(`td > span[aria-hidden="true"].sm\\:hidden`)
        const shown = await labels.evaluateAll((nodes) =>
          nodes.filter((node) => node.getBoundingClientRect().width > 0).length
        )
        const total = await labels.count()
        if (total !== ROWS * COLUMNS) throw new Error(`${total} labels, expected ${ROWS * COLUMNS}`)
        if (shown > 0) throw new Error(`${shown} of ${total} cell labels are drawn`)
        return `${tops.length} rows, each on one line; ${total} labels hidden`
      },
    },
  ]
}

/** `stacked="lg"`: a tablet still gets the cards with their labels, a laptop the ordinary table. */
function stackedUpToLgSpec(): Spec {
  return {
    name: 'Table stacked="lg": cards with labels at 768px, an ordinary table at 1024px',
    pageId: "ui",
    run: async (page) => {
      const rows = page.locator('#demo-Table [data-e2e="ui-guide-stacked-lg-row"]')
      const seen: string[] = []
      for (const [width, lines, labels] of [[768, COLUMNS, COLUMNS], [1024, 1, 0]]) {
        await page.setViewportSize({ width, height: 800 })
        await rows.first().waitFor()
        const row = await rows.first().evaluate((node) => ({
          lines: new Set([...node.children].map((cell) => cell.getBoundingClientRect().top)).size,
          labels: [...node.querySelectorAll('td > span[aria-hidden="true"].lg\\:hidden')]
            .filter((label) => label.getBoundingClientRect().width > 0).length,
        }))
        if (row.lines !== lines || row.labels !== labels) {
          throw new Error(
            `at ${width}px: ${row.lines} lines and ${row.labels} labels, ` +
              `expected ${lines} and ${labels}`,
          )
        }
        seen.push(`${width}px: ${row.lines} lines, ${row.labels} labels`)
      }
      return seen.join("; ")
    },
  }
}

/**
 * A short `Table` ends right under its last row, with no fixed minimum height leaving an empty
 * band below the table (#1799).
 */
function shortTableHeightSpec(): Spec {
  return {
    name: "Table with a few rows has no empty band below its rows",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 800 })
      const table = page.locator(`#demo-Table table:has([data-e2e="ui-guide-row"])`)
      const frame = page.locator(`#demo-Table div:has(> table [data-e2e="ui-guide-row"])`)
      await table.waitFor()
      const { tableHeight, frameHeight } = await frame.evaluate((node) => {
        const inner = node.querySelector("table")!
        return {
          tableHeight: inner.getBoundingClientRect().height,
          frameHeight: node.getBoundingClientRect().height,
        }
      })
      if (tableHeight >= 290) {
        throw new Error(
          `the demo table is ${tableHeight.toFixed(1)}px tall, too tall to expose a 300px minimum`,
        )
      }
      const gap = frameHeight - tableHeight
      if (gap > 2) {
        throw new Error(
          `the frame is ${frameHeight.toFixed(1)}px tall for a ${tableHeight.toFixed(1)}px table ` +
            `(${gap.toFixed(1)}px empty band below its rows)`,
        )
      }
      return `frame ${frameHeight.toFixed(1)}px around ${tableHeight.toFixed(1)}px table`
    },
  }
}

export const specs: readonly Spec[] = [
  ...stackedTableSpecs(),
  stackedUpToLgSpec(),
  shortTableHeightSpec(),
]
