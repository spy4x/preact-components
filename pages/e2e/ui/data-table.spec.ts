import type { Page } from "playwright-core"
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

const HISTORY = '[data-e2e="windowed-invoices"] [aria-label="Invoice history"]'

/** Load the long list and wait for its rows. */
async function loadInvoices(page: Page) {
  const demo = page.locator('[data-e2e="windowed-invoices"]')
  await demo.getByRole("button", { name: "Load 1,000 invoices" }).click()
  await demo.getByText("1000 invoices", { exact: false }).waitFor()
  return { demo, panel: page.locator(HISTORY) }
}

/** Scroll the list, wait until rows fill its middle, and report what is mounted and focused. */
async function scrollHistory(page: Page, to: { top: number } | { by: number }) {
  await page.locator(HISTORY).evaluate((node, to) => {
    node.scrollTop = "top" in to ? to.top : node.scrollTop + to.by
  }, to)
  // The scroll event and the measured heights each draw once more.
  await page.evaluate(() =>
    new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
  )
  await page.waitForFunction((selector) => {
    const panel = document.querySelector(selector)!
    const box = panel.getBoundingClientRect()
    const middle = box.top + box.height / 2
    return Array.from(panel.querySelectorAll("tr[aria-rowindex]")).some((row) => {
      const rect = row.getBoundingClientRect()
      return rect.top <= middle && rect.bottom >= middle
    })
  }, HISTORY)
  return await page.evaluate((selector) => ({
    mounted: document.querySelectorAll(`${selector} tr[aria-rowindex]`).length,
    kept: document.activeElement?.hasAttribute("data-test-focus") ?? false,
    active: document.activeElement?.outerHTML.slice(0, 80),
  }), HISTORY)
}

/** Focus one element of a middle row, then scroll away and back in jumps and single steps. */
function scrollFocusSpecs(): Spec[] {
  return (["link", "half-typed input", "row"] as const).map((target): Spec => ({
    name: `DataTable keeps a focused ${target} while the list scrolls up and down`,
    pageId: "ui",
    run: async (page) => {
      const { panel } = await loadInvoices(page)
      await scrollHistory(page, { top: 500 * 64 })
      const row = panel.locator("tr[aria-rowindex]").nth(4)
      const id = Number(await row.locator("td[data-row-key]").getAttribute("data-row-key"))
      await row.evaluate((row, target) => {
        const link = row.querySelector("a")!
        const input = document.createElement("input")
        input.setAttribute("aria-label", "Note")
        if (target === "half-typed input") link.after(input)
        const element = target === "link" ? link : target === "row" ? row as HTMLElement : input
        element.setAttribute("data-test-focus", "")
        element.focus({ preventScroll: true })
      }, target)
      const focused = panel.locator("[data-test-focus]")
      if (target === "half-typed input") {
        await page.keyboard.type("hello")
        await page.keyboard.press("ArrowLeft")
      }

      const top = await panel.evaluate((node) => node.scrollTop)
      const steps = [
        ...Array.from({ length: 8 }, () => ({ by: -70 })),
        ...Array.from({ length: 16 }, () => ({ by: 70 })),
        ...Array.from({ length: 8 }, () => ({ by: -70 })),
        { top: 0 },
        { by: 70 },
        { top: 1e6 },
        { by: -70 },
        { top: top - 1000 },
        { top: top + 1000 },
        { top },
        { top: 0 },
      ]
      for (const [i, step] of steps.entries()) {
        const { mounted, kept, active } = await scrollHistory(page, step)
        const where = `after scroll ${i + 1} (${JSON.stringify(step)})`
        if (!kept) throw new Error(`Row ${id}'s ${target} lost focus ${where}, to ${active}`)
        if (mounted > 15) throw new Error(`${mounted} rows mounted ${where}`)
      }

      if (target === "half-typed input") {
        const typed = await focused.evaluate((node) => {
          const { value, selectionStart } = node as HTMLInputElement
          return `${value} ${selectionStart}`
        })
        if (typed !== "hello 4") throw new Error(`The input holds "${typed}"`)
      }
      if (target === "link") {
        await page.keyboard.press("Tab")
        await panel.locator(`td[data-row-key="${id + 1}"] a:focus`).waitFor()
      }
      return `row ${id} kept focus through ${steps.length} scrolls`
    },
  }))
}

export const specs: readonly Spec[] = [
  ...emptyStateSpecs(),
  ...scrollFocusSpecs(),
  {
    name: "DataTable moves focus to a new focusKey while another row has focus",
    pageId: "ui",
    run: async (page) => {
      const { demo, panel } = await loadInvoices(page)
      const add = demo.getByRole("button", { name: "Add 10 and focus" })
      // A DOM click leaves focus on the row, as an append by a timer or the server would.
      for (const id of [1001, 1011, 1021]) {
        await add.evaluate((button) => (button as HTMLButtonElement).click())
        await panel.locator(`td[data-row-key="${id}"] a:focus`).waitFor()
      }
      await scrollHistory(page, { top: 0 })
      if (!await panel.locator('td[data-row-key="1021"] a:focus').count()) {
        throw new Error("Row 1021 lost focus after scrolling to the top")
      }
      await add.evaluate((button) => (button as HTMLButtonElement).click())
      await panel.locator('td[data-row-key="1031"] a:focus').waitFor()
      return "Focus followed each request"
    },
  },
  {
    name: "DataTable keeps an offscreen focused row while the window is in the background",
    pageId: "ui",
    run: async (page) => {
      const { panel } = await loadInvoices(page)
      const link = panel.locator('td[data-row-key="1"] a')
      await link.focus()
      await scrollHistory(page, { top: 1e6 })
      // Playwright keeps every page focused. A tab switch sends this event and leaves
      // activeElement alone.
      await link.evaluate((node) =>
        node.dispatchEvent(new FocusEvent("focusout", { bubbles: true }))
      )
      await scrollHistory(page, { by: -70 })
      if (!await link.count()) throw new Error("The focused row left the page")
      if (!await link.evaluate((node) => node === document.activeElement)) {
        throw new Error("The link lost focus")
      }
      return "The focused row stayed"
    },
  },
  {
    name: "DataTable unmounts an offscreen row once it is removed, sorted away or left",
    pageId: "ui",
    run: async (page) => {
      const { demo, panel } = await loadInvoices(page)
      const row = panel.locator('td[data-row-key="1"]')
      const focusAndLeave = async () => {
        await scrollHistory(page, { top: 0 })
        await row.locator("a").focus()
        await scrollHistory(page, { top: 500 * 64 })
        if (!await row.count()) throw new Error("The focused row left the page")
      }
      const expectGone = async (how: string) => {
        const { mounted } = await scrollHistory(page, { by: 70 })
        if (await row.count()) throw new Error(`Row 1 stays mounted after it was ${how}`)
        if (mounted > 12) throw new Error(`${mounted} rows mounted after row 1 was ${how}`)
      }
      /** Change the filter without moving focus. */
      const filter = (value: string) =>
        demo.getByRole("textbox").evaluate((node, value) => {
          ;(node as HTMLInputElement).value = value
          node.dispatchEvent(new Event("input", { bubbles: true }))
        }, value)

      await focusAndLeave()
      await filter("2")
      await demo.getByText("271 invoices", { exact: false }).waitFor()
      await filter("")
      await demo.getByText("1000 invoices", { exact: false }).waitFor()
      await scrollHistory(page, { top: 500 * 64 })
      await expectGone("removed")

      await focusAndLeave()
      const sort = panel.getByRole("button", { name: /Invoice/ })
      for (let i = 0; i < 2; i++) await sort.evaluate((node) => (node as HTMLElement).click())
      await scrollHistory(page, { top: 0 })
      await panel.locator('td[data-row-key="1000"]').waitFor()
      const active = await row.locator("a:focus").count()
      if (await row.count() !== active) throw new Error("Row 1 stays mounted without focus")
      await sort.evaluate((node) => (node as HTMLElement).click())
      await row.waitFor()

      await focusAndLeave()
      await demo.locator('[data-e2e="invoice-count"]').click()
      await expectGone("left")
      return "Only rows near the viewport stay"
    },
  },
  {
    name: "DataTable keeps Tab destinations mounted within and beyond an offscreen row",
    pageId: "ui",
    run: async (page) => {
      const demo = page.locator('[data-e2e="windowed-invoices"]')
      await demo.getByRole("button", { name: "Load 1,000 invoices" }).click()
      const panel = demo.locator('[aria-label="Invoice history"]')
      const first = panel.locator('td[data-row-key="1"] a')
      await first.focus()
      await first.evaluate((link) => {
        const button = document.createElement("button")
        button.textContent = "Edit"
        link.after(button)
        const panel = link.closest('[role="region"]')!
        panel.scrollTop = panel.scrollHeight
      })
      await panel.locator('td[data-row-key="1000"]').waitFor()
      await page.keyboard.press("Tab")
      await panel.locator('td[data-row-key="1"] button:focus').waitFor()
      await panel.evaluate((node) => node.scrollTop = node.scrollHeight)
      await panel.locator('td[data-row-key="1000"]').waitFor()
      await page.keyboard.press("Tab")
      await panel.locator('td[data-row-key="2"] a:focus').waitFor()
      return "Tab stayed in the table"
    },
  },
  ...([
    [1440, "bordered rows", ""],
    [390, "bordered rows", ""],
    [1440, "rows without a border", "tr { border-width: 0 }"],
    // contentRect always leaves out a block's border. For a table row it depends on the browser:
    // Chromium 153 leaves the border out, Chromium 159 counts it.
    [1440, "bordered rows drawn as blocks", "tbody, tr { display: block }"],
  ] as const).map(([width, rows, css]): Spec => ({
    name: `DataTable at ${width}px keeps ${rows} in place while others leave and return`,
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width, height: 800 })
      const demo = page.locator('[data-e2e="windowed-invoices"]')
      const panel = demo.locator('[aria-label="Invoice history"]')
      await page.addStyleTag({ content: `[aria-label="Invoice history"] { ${css} }` })
      const add = demo.getByRole("button", { name: "Add 10", exact: true })
      await add.click()
      await add.click()
      await demo.getByText("23 invoices", { exact: false }).waitFor()
      return await panel.evaluate(async (panel) => {
        const body = panel.querySelector("tbody")!
        const places = new Map<string, number>()
        const heights = new Set<number>()
        let left = 0
        // One frame delivers the scroll and the new heights, the next has them drawn.
        async function settle() {
          for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
        }
        // Every row counts from its first sight: the steps are shorter than a row, so all rows
        // above it are measured by then, and no estimate is left to correct.
        async function check(when: string) {
          await settle()
          const mounted = body.querySelectorAll<HTMLElement>("tr[data-key]")
          left = Math.max(left, places.size - mounted.length)
          for (const row of mounted) {
            const key = row.dataset.key!
            const box = row.getBoundingClientRect()
            const place = box.top - body.getBoundingClientRect().top
            const first = places.get(key) ?? place
            places.set(key, first)
            heights.add(Math.round(box.height))
            if (Math.abs(place - first) > 0.5) {
              throw new Error(`Row ${key} moved from ${first} to ${place} px ${when}`)
            }
          }
        }

        await settle()
        // Row 3 grows after it was measured.
        const style = document.createElement("style")
        style.textContent = '[aria-label="Invoice history"] td[data-row-key="3"] { height: 120px }'
        document.head.append(style)
        await check("before scrolling")
        while (panel.scrollTop + panel.clientHeight < panel.scrollHeight - 1) {
          panel.scrollTop += 45
          await check(`scrolling down at ${panel.scrollTop}`)
        }
        const end = panel.scrollTop
        // A hidden table reports every height as 0.
        panel.style.display = "none"
        await settle()
        panel.style.display = ""
        await settle()
        panel.scrollTop = end
        await check("after the table was hidden")
        while (panel.scrollTop > 0) {
          panel.scrollTop -= 45
          await check(`scrolling up at ${panel.scrollTop}`)
        }
        if (places.size !== 23 || left < 10 || heights.size < 3) {
          throw new Error(`${places.size} rows seen, ${left} left, ${heights.size} heights`)
        }
        return `23 rows kept their place, with up to ${left} of them unmounted`
      })
    },
  })),
  ...["html { overflow-y: scroll }", "body { overflow-x: hidden }"].map((css): Spec => ({
    name: `DataTable follows page scrolling with ${css}`,
    pageId: "ui",
    run: async (page) => {
      const demo = page.locator('[data-e2e="windowed-invoices"]')
      await demo.getByRole("button", { name: "Load 1,000 invoices" }).click()
      const filter = demo.getByRole("textbox")
      await filter.fill("missing")
      await demo.locator('[aria-label="Invoice history"]').getByRole("status").waitFor()
      await page.addStyleTag({ content: css })
      const panel = demo.locator('[aria-label="Invoice history"]')
      await panel.evaluate((node) => {
        node.style.height = "auto"
        node.style.overflow = "visible"
      })
      await filter.fill("")
      const body = panel.locator("tbody")
      for (const fraction of [0, 0.5, 1]) {
        await body.evaluate((node, f) => {
          const box = node.getBoundingClientRect()
          scrollBy({ top: box.top + f * (box.height - innerHeight), behavior: "instant" })
        }, fraction)
        await page.waitForFunction((f) => {
          const rows = document.querySelectorAll('[data-e2e="windowed-invoices"] tr[aria-rowindex]')
          return rows.length <= 30 && Array.from(rows).some((row) => {
            const rect = row.getBoundingClientRect()
            const index = Number(row.getAttribute("aria-rowindex"))
            return rect.top <= innerHeight / 2 && rect.bottom >= innerHeight / 2 &&
              (f === 0 ? index < 30 : f === 1 ? index > 970 : index > 450 && index < 550)
          })
        }, fraction)
      }
      return "Only nearby rows mounted"
    },
  })),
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
      await readout.getByText("3 invoices · Opened: none", { exact: true }).waitFor()
      await demo.getByRole("button", { name: "Load 1,000 invoices" }).click()
      await readout.getByText("1000 invoices · Opened: none", { exact: true }).waitFor()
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
      const other = page.locator('[data-e2e="data-table-cursor-keys"]')
      await other.check()
      await demo.getByRole("checkbox").check()
      if (await other.isChecked()) throw new Error("Both invoice tables have shortcuts")
      await page.evaluate(() =>
        new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done()))
        )
      )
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
      const firstNew = panel.locator('td[data-row-key="1001"] a:focus')
      await firstNew.waitFor()
      const visible = await firstNew.evaluate((link) => {
        const rect = link.getBoundingClientRect()
        const box = link.closest('[role="region"]')!.getBoundingClientRect()
        return rect.top >= Math.max(0, box.top) && rect.bottom <= Math.min(innerHeight, box.bottom)
      })
      if (!visible) throw new Error("The first appended invoice is outside the viewport")
      const append = demo.getByRole("button", { name: "Add 10", exact: true })
      await append.click()
      await readout.getByText(/1020 invoices/).waitFor()
      if (!await append.evaluate((node) => node === document.activeElement)) {
        throw new Error("append took focus")
      }
      const filter = demo.getByRole("textbox")
      await filter.fill("missing")
      await panel.getByRole("status").waitFor()
      await filter.fill("")
      await rows.first().waitFor()
      if (!await filter.evaluate((node) => node === document.activeElement)) {
        throw new Error("Restoring invoices repeated an old focus request")
      }
      await demo.getByRole("button", { name: "Keep first 3" }).click()
      await demo.getByRole("button", { name: "Load 1,000 invoices" }).click()
      await demo.getByRole("button", { name: "Add 10 and focus" }).click()
      await firstNew.waitFor()
      await demo.getByRole("button", { name: "Keep first 3" }).click()
      await panel.getByRole("button", { name: /Invoice/ }).click()
      await panel.getByRole("button", { name: /Invoice/ }).click()
      await rows.first().locator('td[data-row-key="3"]').waitFor()
      await page.addStyleTag({ content: '[data-card-part="demo"] { background-image: none; }' })
      return await axeCleanIn(page, [selector])
    },
  })),
]
