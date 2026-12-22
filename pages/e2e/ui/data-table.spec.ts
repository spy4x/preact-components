import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"

const EMPTY_DEMO = `#demo-DataTable [data-e2e="data-table-empty"]`

/**
 * An empty `DataTable` at 390 px: its empty state is drawn outside any scrolling table so the
 * message reads whole inside the viewport (#1799).
 */
function emptyStateSpecs(): Spec[] {
  return [
    {
      name: "DataTable empty state at 390px: sits outside a scrolling table and its message " +
        "reads whole",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 800 })
        const demo = page.locator(EMPTY_DEMO)
        const status = demo.getByRole("status")
        await status.waitFor()

        const measured = await demo.evaluate((root) => {
          const empty = root.querySelector<HTMLElement>('[role="status"]')
          const description = empty?.querySelector("p")
          if (!empty || !description) {
            throw new Error("missing empty status or description in demo")
          }
          const rootRect = root.getBoundingClientRect()
          const emptyRect = empty.getBoundingClientRect()
          const descRect = description.getBoundingClientRect()
          let scrollingAncestor = false
          for (let node = empty.parentElement; node && node !== root; node = node.parentElement) {
            if (node.scrollWidth > node.clientWidth + 1) {
              scrollingAncestor = true
              break
            }
          }
          return {
            insideTable: empty.closest("table") !== null,
            scrollingAncestor,
            rootLeft: rootRect.left,
            rootRight: rootRect.right,
            emptyLeft: emptyRect.left,
            emptyRight: emptyRect.right,
            descRight: descRect.right,
            descOverflow: description.scrollWidth - description.clientWidth,
            viewportWidth: innerWidth,
          }
        })

        if (measured.insideTable) {
          throw new Error(
            "the empty state is rendered inside <table> instead of outside a scrolling table",
          )
        }
        if (measured.scrollingAncestor) {
          throw new Error("the empty state sits inside an overflowing scroll container at 390px")
        }
        if (
          measured.emptyLeft < -0.5 ||
          measured.emptyRight > measured.viewportWidth + 0.5 ||
          measured.emptyRight > measured.rootRight + 0.5
        ) {
          throw new Error(
            `the empty state runs past the 390px container: empty ${
              measured.emptyLeft.toFixed(1)
            }..${measured.emptyRight.toFixed(1)}px, container ${measured.rootLeft.toFixed(1)}..${
              measured.rootRight.toFixed(1)
            }px`,
          )
        }
        if (
          measured.descOverflow > 0 ||
          measured.descRight > measured.viewportWidth + 0.5 ||
          measured.descRight > measured.emptyRight + 0.5
        ) {
          throw new Error(
            `the empty message is clipped at 390px: desc right ${
              measured.descRight.toFixed(1)
            }px, overflow ${measured.descOverflow}px`,
          )
        }
        return `empty state ${measured.emptyLeft.toFixed(0)}..${
          measured.emptyRight.toFixed(0)
        }px inside ${measured.viewportWidth}px`
      },
    },
    ...(["light", "dark"] as const).map((colorScheme): Spec => ({
      name: `DataTable empty state at 390px: axe finds no violation, ${colorScheme}`,
      pageId: "ui",
      colorScheme,
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 800 })
        await page.locator(EMPTY_DEMO).getByRole("status").waitFor()
        await page.addStyleTag({ content: `[data-card-part="demo"] { background-image: none; }` })
        return await axeCleanIn(page, [EMPTY_DEMO])
      },
    })),
  ]
}

export const specs: readonly Spec[] = [
  ...emptyStateSpecs(),
  ...[390, 1280].map((width): Spec => ({
    name:
      `DataTable at ${width}px windows variable heights, reveals the cursor and focuses only on request`,
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width, height: 800 })
      const selector = '[data-e2e="windowed-invoices"]'
      const demo = page.locator(selector)
      const panel = demo.locator('[aria-label="Invoice history"]')
      const rows = panel.locator("tr[aria-rowindex]")
      const readout = demo.locator('[data-e2e="invoice-count"]')
      await panel.scrollIntoViewIfNeeded()
      await panel.focus()
      await page.keyboard.press("j")
      if (await panel.locator("tr[aria-current]").count()) throw new Error("disabled cursor moved")

      for (const fraction of [0, 0.5, 1]) {
        await panel.evaluate((node, f) => node.scrollTop = f * node.scrollHeight, fraction)
        await page.waitForFunction(({ selector, fraction }) => {
          const panel = document.querySelector(selector)!.querySelector(
            '[aria-label="Invoice history"]',
          )!
          const mounted = Array.from(panel.querySelectorAll("tr[aria-rowindex]"))
          const box = panel.getBoundingClientRect()
          const middle = mounted.some((row) => {
            const rect = row.getBoundingClientRect()
            return rect.top <= box.top + box.height / 2 && rect.bottom >= box.top + box.height / 2
          })
          const index = Number(mounted[0]?.getAttribute("aria-rowindex"))
          return middle && mounted.length <= 12 &&
            (fraction === 0
              ? index === 2
              : fraction === 1
              ? mounted.at(-1)?.getAttribute("aria-rowindex") === "1001"
              : index > 450 && index < 550)
        }, { selector, fraction })
      }
      await demo.getByRole("checkbox").check()
      for (const [key, id] of [["j", 1], ["k", 1], ["j", 15], ["k", 2]] as const) {
        const current = Number(
          await panel.locator("tr[aria-current] td[data-row-key]").evaluateAll((nodes) =>
            nodes[0]?.getAttribute("data-row-key") ?? 0
          ),
        )
        for (let i = 0; i < Math.max(1, Math.abs(id - current)); i++) await page.keyboard.press(key)
        await page.waitForFunction(({ selector, id }) => {
          const panel = document.querySelector(selector)!.querySelector(
            '[aria-label="Invoice history"]',
          )!
          const row = panel.querySelector(`tr[aria-current] td[data-row-key="${id}"]`)?.closest(
            "tr",
          )
          const box = panel.getBoundingClientRect()
          const rect = row?.getBoundingClientRect()
          return rect && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1
        }, { selector, id })
        await page.keyboard.press("Enter")
        await readout.getByText(`1000 invoices · Opened: ${id}`, { exact: true }).waitFor()
      }
      await demo.getByRole("button", { name: "Add 10 and focus" }).click()
      await panel.locator('td[data-row-key="1001"] a:focus').waitFor()
      const append = demo.getByRole("button", { name: "Add 10", exact: true })
      await append.click()
      await readout.getByText(/1020 invoices/).waitFor()
      if (!await append.evaluate((node) => node === document.activeElement)) {
        throw new Error("append took focus")
      }
      await demo.getByRole("button", { name: "Keep first 3" }).click()
      await panel.getByRole("button", { name: /Invoice/ }).click()
      await panel.getByRole("button", { name: /Invoice/ }).click()
      await rows.first().locator('td[data-row-key="3"]').waitFor()
      await page.addStyleTag({ content: '[data-card-part="demo"] { background-image: none; }' })
      return await axeCleanIn(page, [selector])
    },
  })),
]
