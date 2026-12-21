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
]
