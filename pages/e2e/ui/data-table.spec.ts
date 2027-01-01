import type { Page } from "playwright-core"
import { expectNotCovered } from "@spy4x/preact-playwright"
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
        const status = demo.locator('div[role="status"]')
        await status.waitFor()

        const measured = await demo.evaluate((root) => {
          const empty = root.querySelector<HTMLElement>('div[role="status"]')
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
        await page.locator(EMPTY_DEMO).locator('div[role="status"]').waitFor()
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

const UNIFORM = `${HISTORY} td br { display: none }`
const MIXED = `${HISTORY} td[data-row-key$="5"] { height: 97px }`
const NO_ANCHORING = "* { overflow-anchor: none !important }"

/** Show 103 invoices, styled by `css`, and jump to the middle of the list or of the page's table. */
async function jumpToMiddle(page: Page, width: number, css: string, pageScroll = false) {
  await page.setViewportSize({ width, height: 900 })
  const demo = page.locator('[data-e2e="windowed-invoices"]')
  const panel = page.locator(HISTORY)
  for (let i = 0; i < 10; i++) {
    await demo.getByRole("button", { name: "Add 10", exact: true }).click()
  }
  await demo.getByText("103 invoices", { exact: false }).waitFor()
  // An empty list unmounts the table, so it returns with these styles and nothing measured.
  const filter = demo.getByRole("textbox")
  await filter.fill("missing")
  await panel.locator('div[role="status"]').waitFor()
  await page.addStyleTag({
    content: css +
      (pageScroll ? `${HISTORY} { height: auto !important; overflow: visible !important }` : ""),
  })
  await filter.fill("")
  await panel.locator("tr[data-key]").first().waitFor()
  await panel.evaluate(async (panel, pageScroll) => {
    if (pageScroll) {
      const box = panel.getBoundingClientRect()
      scrollBy({ top: box.top + box.height / 2, behavior: "instant" })
    } else {
      panel.scrollIntoView({ block: "center", behavior: "instant" })
      panel.scrollTop = panel.scrollHeight / 2
    }
    for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame)
  }, pageScroll)
  return { demo, panel }
}

/**
 * Scroll up in 40 px steps and fail when, in any painted frame, a row that stays on screen moves by
 * another distance than the scroll.
 */
async function scrollUpSteadily(page: Page, steps: number, pageScroll = false) {
  return await page.locator(HISTORY).evaluate(async (panel, { steps, pageScroll }) => {
    const scroller = pageScroll ? document.scrollingElement! : panel
    const seen = new Set<string>()
    const heights = new Set<number>()
    // A task queued from a frame callback runs once that frame is painted.
    const painted = () =>
      new Promise<void>((done) =>
        requestAnimationFrame(() => {
          const channel = new MessageChannel()
          channel.port1.onmessage = () => done()
          channel.port2.postMessage(0)
        })
      )
    function onScreen() {
      const box = panel.getBoundingClientRect()
      const [top, bottom] = pageScroll ? [0, innerHeight] : [box.top, box.bottom]
      const places = new Map<string, number>()
      for (const row of panel.querySelectorAll<HTMLElement>("tr[data-key]")) {
        const rect = row.getBoundingClientRect()
        seen.add(row.dataset.key!)
        heights.add(Math.round(rect.height))
        if (rect.bottom > top && rect.top < bottom) places.set(row.dataset.key!, rect.top)
      }
      return places
    }

    onScreen()
    const start = seen.size
    for (let step = 1; step <= steps; step++) {
      const before = onScreen()
      scroller.scrollBy({ top: -40, behavior: "instant" })
      for (let frame = 1; frame <= 4; frame++) {
        await painted()
        const after = onScreen()
        let compared = 0
        for (const [key, was] of before) {
          const now = after.get(key)
          if (now === undefined) continue
          compared++
          if (Math.abs(now - was - 40) > 1) {
            throw new Error(
              `Step ${step}, frame ${frame}: row ${key} moved ${(now - was).toFixed(1)} px ` +
                `for a 40 px scroll`,
            )
          }
        }
        if (!compared) throw new Error(`Step ${step}, frame ${frame}: no row stayed on screen`)
      }
    }
    let late = 0
    const count = () => late++
    const target = pageScroll ? globalThis : panel
    target.addEventListener("scroll", count)
    for (let i = 0; i < 10; i++) await painted()
    target.removeEventListener("scroll", count)
    if (late) throw new Error(`${late} scroll events after the last step`)

    // Going back down, past where it started, no row mounts above one on screen.
    const area = pageScroll ? globalThis : panel
    const { scrollBy } = area
    let writes = 0
    area.scrollBy = () => void writes++
    for (let step = 0; step < steps + 10; step++) {
      scroller.scrollTop += 40
      for (let frame = 0; frame < 3; frame++) await painted()
    }
    area.scrollBy = scrollBy
    if (writes) throw new Error(`${writes} scroll writes while scrolling down`)

    const mounted = seen.size - start
    if (mounted < 25 || seen.has("1") || !heights.values().some((height) => height !== 64)) {
      throw new Error(
        `Proves nothing: ${mounted} rows newly mounted, row 1 seen ${seen.has("1")}, ` +
          `heights ${[...heights]}`,
      )
    }
    return `${mounted} rows mounted above without a jerk, heights ${[...heights]}`
  }, { steps, pageScroll })
}

/** Rows on screen stay where the reader left them while rows above are measured (#2360). */
function steadyScrollSpecs(): Spec[] {
  return [
    ...([
      [1440, "uniform rows", UNIFORM + NO_ANCHORING, false],
      [1440, "mixed rows", MIXED + NO_ANCHORING, false],
      [390, "mixed rows", MIXED + NO_ANCHORING, false],
      [1440, "mixed rows the browser anchors", MIXED, false],
      [1440, "mixed rows on a scrolling page", MIXED + NO_ANCHORING, true],
    ] as const).map(([width, rows, css, pageScroll]): Spec => ({
      name: `DataTable at ${width}px holds ${rows} steady while scrolling up`,
      pageId: "ui",
      run: async (page) => {
        await jumpToMiddle(page, width, css, pageScroll)
        return await scrollUpSteadily(page, 50, pageScroll)
      },
    })),
    {
      name: "DataTable keeps focus and reveals the cursor row after holding rows steady",
      pageId: "ui",
      run: async (page) => {
        const { demo, panel } = await jumpToMiddle(page, 1440, MIXED + NO_ANCHORING)
        const id = await panel.evaluate((panel) => {
          const box = panel.getBoundingClientRect()
          const row = Array.from(panel.querySelectorAll<HTMLElement>("tr[data-key]"))
            .find((row) => row.getBoundingClientRect().top >= box.top)!
          row.querySelector("a")!.focus({ preventScroll: true })
          // The focused row stays mounted far above, where it must not be the one held steady.
          panel.scrollTop += 1500
          return row.dataset.key!
        })
        await panel.locator(`td[data-row-key="${Number(id) + 25}"]`).waitFor()
        await scrollUpSteadily(page, 60)
        await panel.locator(`td[data-row-key="${id}"] a:focus`).waitFor()
        await demo.getByRole("checkbox").check()
        for (const [key, row] of [["j", 1], ["j", 2], ["k", 1]] as const) {
          await page.keyboard.press(key)
          await panel.locator(`tr[aria-current] td[data-row-key="${row}"]`).waitFor()
          const place = await panel.evaluate(async (panel) => {
            for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
            const box = panel.getBoundingClientRect()
            const rect = panel.querySelector("tr[aria-current]")!.getBoundingClientRect()
            return { above: box.top - rect.top, below: rect.bottom - box.bottom }
          })
          if (place.above > 1 || place.below > 1) {
            throw new Error(
              `After ${key}, row ${row} is ${place.above} px above and ${place.below} px below ` +
                `the list`,
            )
          }
        }
        return `Row ${id} kept focus, and j and k revealed their rows`
      },
    },
    {
      name: "DataTable settles at the top when rows are measured there",
      pageId: "ui",
      run: async (page) => {
        const { panel } = await jumpToMiddle(page, 1440, MIXED + NO_ANCHORING)
        return await panel.evaluate(async (panel, history) => {
          async function settle() {
            for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
          }
          // The top rows were measured before the jump. Shorter now, each one moves the rows below.
          const style = document.createElement("style")
          style.textContent = `${history} td br { display: none }`
          document.head.append(style)
          // Keep the first row outside the overscan until the ascent starts.
          panel.scrollTop = 2 * panel.clientHeight
          await settle()
          const scrollBy = panel.scrollBy.bind(panel)
          let writes = 0
          panel.scrollBy = (options?: ScrollToOptions | number) => {
            const before = panel.scrollTop
            scrollBy(options as ScrollToOptions)
            if (panel.scrollTop !== before) writes++
          }
          for (let i = 0; i < 40; i++) {
            panel.scrollTop -= 20
            await settle()
          }
          if (!writes) throw new Error("Proves nothing: no row was held on the way to the top")
          let late = 0
          panel.addEventListener("scroll", () => late++)
          for (let i = 0; i < 10; i++) await settle()
          const first = panel.querySelector('tr[aria-rowindex="2"]')!.getBoundingClientRect()
          const head = panel.querySelector("thead")!.getBoundingClientRect()
          if (panel.scrollTop !== 0 || late || Math.abs(first.top - head.bottom) > 2) {
            throw new Error(
              `At the top: scrollTop ${panel.scrollTop}, ${late} late scroll events, row 1 ` +
                `${first.top - head.bottom} px below the header`,
            )
          }
          return `Row 1 sits under the header with ${writes} scroll writes on the way`
        }, HISTORY)
      },
    },
    {
      name: "DataTable does not chase a row when a sort reorders a scrolled list",
      pageId: "ui",
      run: async (page) => {
        const { panel } = await jumpToMiddle(page, 1440, UNIFORM + NO_ANCHORING)
        return await panel.evaluate(async (panel) => {
          async function settle() {
            for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame)
          }
          const first = () => {
            const top = panel.getBoundingClientRect().top
            return Array.from(panel.querySelectorAll<HTMLElement>("tr[data-key]"))
              .find((row) => row.getBoundingClientRect().bottom > top)!.dataset.key!
          }
          const rowHeight = panel.querySelector("tr[data-key]")!.getBoundingClientRect().height
          // Row 50 on top: reversing 103 rows moves it four places, so it stays mounted.
          for (let i = 0; i < 20 && first() !== "50"; i++) {
            panel.scrollTop += (50 - Number(first())) * rowHeight
            await settle()
          }
          if (first() !== "50") throw new Error(`Row ${first()} is on top, not row 50`)
          const scrolled = panel.scrollTop
          const sort = Array.from(panel.querySelectorAll<HTMLElement>("th button"))
            .find((button) => button.textContent!.includes("Invoice"))!
          for (let i = 0; i < 2; i++) {
            sort.click()
            await settle()
          }
          if (Math.abs(panel.scrollTop - scrolled) > 1) {
            throw new Error(`Sorting scrolled the list from ${scrolled} to ${panel.scrollTop} px`)
          }
          if (first() === "50") throw new Error("The sort did not reorder the rows")
          return `The list stayed at ${scrolled} px`
        })
      },
    },
  ]
}

/** Rows stay put when new rows arrive above the viewport (#2984). */
function prependAnchorSpecs(): Spec[] {
  /** Click "Add at top" `times` times and verify every previously visible row stays within 1 px. */
  async function checkPrepends(page: Page, width: number, rounds: number) {
    const { demo, panel } = await jumpToMiddle(page, width, NO_ANCHORING)
    const result = await panel.evaluate(async (panel, { rounds }) => {
      const painted = () =>
        new Promise<void>((done) =>
          requestAnimationFrame(() => {
            const channel = new MessageChannel()
            channel.port1.onmessage = () => done()
            channel.port2.postMessage(0)
          })
        )
      const settle = async () => {
        for (let i = 0; i < 6; i++) await painted()
      }
      const visible = () => {
        const box = panel.getBoundingClientRect()
        const places = new Map<string, number>()
        for (const row of panel.querySelectorAll<HTMLElement>("tr[data-key]")) {
          const rect = row.getBoundingClientRect()
          if (rect.bottom > box.top && rect.top < box.bottom) places.set(row.dataset.key!, rect.top)
        }
        return places
      }
      const addAtTop = Array.from(
        panel.closest('[data-e2e="windowed-invoices"]')!.querySelectorAll("button"),
      ).find((button) => button.textContent?.trim() === "Add at top")!
      if (!addAtTop) throw new Error("Missing Add at top button")

      const shifts: number[] = []
      for (let round = 1; round <= rounds; round++) {
        const before = visible()
        const beforeScroll = panel.scrollTop
        if (!before.size) throw new Error(`Round ${round}: no visible rows before prepend`)
        addAtTop.click()
        let maxShift = 0
        for (let frame = 1; frame <= 4; frame++) {
          await painted()
          const after = visible()
          let compared = 0
          for (const [key, was] of before) {
            const now = after.get(key)
            if (now === undefined) continue
            compared++
            const shift = Math.abs(now - was)
            if (shift > maxShift) maxShift = shift
            if (shift > 1) {
              throw new Error(
                `Round ${round}, frame ${frame}: row ${key} moved ${(now - was).toFixed(1)} px`,
              )
            }
          }
          if (!compared) throw new Error(`Round ${round}, frame ${frame}: no row stayed on screen`)
        }
        await settle()
        if (panel.scrollTop <= beforeScroll) {
          throw new Error(
            `Round ${round}: scrollTop stayed at ${panel.scrollTop} px (before ${beforeScroll})`,
          )
        }
        shifts.push(Number(maxShift.toFixed(2)))
      }
      return { shifts, scrollTop: panel.scrollTop }
    }, { rounds })
    await demo.getByText(`${103 + rounds} invoices`, { exact: false }).waitFor()
    return `max shift per prepend: ${result.shifts.join(", ")} px (scrollTop ${result.scrollTop})`
  }

  return [
    ...([390, 1440] as const).map((width): Spec => ({
      name:
        `DataTable prepend anchor: holds visible rows steady when rows arrive above at ${width}px`,
      pageId: "ui",
      run: (page) => checkPrepends(page, width, 5),
    })),
    {
      name: "DataTable prepend anchor: holds the anchored row on a batch prepend past overscan",
      pageId: "ui",
      run: async (page) => {
        const { demo, panel } = await jumpToMiddle(page, 1440, "/* default */")
        const summary = await panel.evaluate(async (panel) => {
          const painted = () =>
            new Promise<void>((done) =>
              requestAnimationFrame(() => {
                const channel = new MessageChannel()
                channel.port1.onmessage = () => done()
                channel.port2.postMessage(0)
              })
            )
          const box = panel.getBoundingClientRect()
          const anchor = Array.from(panel.querySelectorAll<HTMLElement>("tr[data-key]"))
            .find((row) => {
              const rect = row.getBoundingClientRect()
              return rect.bottom > box.top && rect.top < box.bottom
            })!
          const anchorKey = anchor.dataset.key!
          const anchorTop = anchor.getBoundingClientRect().top
          const beforeScroll = panel.scrollTop
          const addAtTop = Array.from(
            panel.closest('[data-e2e="windowed-invoices"]')!.querySelectorAll("button"),
          ).find((button) => button.textContent?.trim() === "Add at top")!
          // Synchronous clicks coalesce into one Preact commit, pushing the anchor past overscan.
          for (let i = 0; i < 25; i++) addAtTop.click()
          for (let frame = 1; frame <= 6; frame++) {
            await painted()
            const row = panel.querySelector<HTMLElement>(`tr[data-key="${anchorKey}"]`)
            if (!row) {
              throw new Error(`Frame ${frame}: anchored row ${anchorKey} unmounted`)
            }
            const moved = row.getBoundingClientRect().top - anchorTop
            if (Math.abs(moved) > 1) {
              throw new Error(
                `Frame ${frame}: anchored row ${anchorKey} moved ${moved.toFixed(1)} px`,
              )
            }
          }
          if (panel.scrollTop <= beforeScroll + 1000) {
            throw new Error(
              `Batch prepend only moved scrollTop from ${beforeScroll} to ${panel.scrollTop} px`,
            )
          }
          return `Row ${anchorKey} stayed mounted and within 1 px (scrollTop ${beforeScroll} -> ${panel.scrollTop})`
        })
        await demo.getByText("128 invoices", { exact: false }).waitFor()
        return summary
      },
    },
    {
      name: "DataTable prepend anchor: reveals a prepended row at the top without scrolling down",
      pageId: "ui",
      run: async (page) => {
        const { demo, panel } = await loadInvoices(page)
        await panel.evaluate((node) => node.scrollTop = 0)
        await demo.getByRole("button", { name: "Add at top", exact: true }).click()
        await demo.getByText("1001 invoices", { exact: false }).waitFor()
        return await panel.evaluate(async (panel) => {
          for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame)
          if (panel.scrollTop !== 0) {
            throw new Error(`Prepending at the top scrolled to ${panel.scrollTop} px`)
          }
          const first = panel.querySelector<HTMLElement>('tr[data-key="0"]')
          if (!first) throw new Error("Row 0 was not rendered")
          const box = panel.getBoundingClientRect()
          const rect = first.getBoundingClientRect()
          if (rect.top < box.top - 1 || rect.bottom > box.bottom + 1) {
            throw new Error(
              `Row 0 (${rect.top.toFixed(1)}..${rect.bottom.toFixed(1)}) is outside panel (${
                box.top.toFixed(1)
              }..${box.bottom.toFixed(1)})`,
            )
          }
          return "Row 0 appeared at scrollTop 0"
        })
      },
    },
    {
      name: "DataTable prepend anchor: holds row 1 when scrolled slightly into the header",
      pageId: "ui",
      run: async (page) => {
        const { demo, panel } = await loadInvoices(page)
        await page.addStyleTag({ content: NO_ANCHORING })
        const summary = await panel.evaluate(async (panel) => {
          const painted = () =>
            new Promise<void>((done) =>
              requestAnimationFrame(() => {
                const channel = new MessageChannel()
                channel.port1.onmessage = () => done()
                channel.port2.postMessage(0)
              })
            )
          panel.scrollTop = 20
          for (let i = 0; i < 6; i++) await painted()
          const box = panel.getBoundingClientRect()
          const row1 = panel.querySelector<HTMLElement>('tr[data-key="1"]')
          if (!row1) throw new Error("Row 1 was not rendered")
          const before = row1.getBoundingClientRect().top
          if (panel.scrollTop !== 20 || before <= box.top) {
            throw new Error(
              `Expected row 1 below panel top at scrollTop 20, got scrollTop ${panel.scrollTop}, ` +
                `row1 ${before.toFixed(1)}, panel ${box.top.toFixed(1)}`,
            )
          }
          const addAtTop = Array.from(
            panel.closest('[data-e2e="windowed-invoices"]')!.querySelectorAll("button"),
          ).find((button) => button.textContent?.trim() === "Add at top")!
          addAtTop.click()
          for (let frame = 1; frame <= 6; frame++) {
            await painted()
            const current = panel.querySelector<HTMLElement>('tr[data-key="1"]')
            if (!current) throw new Error(`Frame ${frame}: row 1 unmounted`)
            const moved = current.getBoundingClientRect().top - before
            if (Math.abs(moved) > 1) {
              throw new Error(`Frame ${frame}: row 1 moved ${moved.toFixed(1)} px`)
            }
          }
          if (!panel.querySelector('tr[data-key="0"]')) {
            throw new Error("Row 0 was not rendered after Add at top")
          }
          return `Row 1 stayed within 1 px at scrollTop ${panel.scrollTop} (before 20)`
        })
        await demo.getByText("1001 invoices", { exact: false }).waitFor()
        return summary
      },
    },
    {
      name: "DataTable prepend anchor: resets prepended rows when loading 300 varied invoices",
      pageId: "ui",
      run: async (page) => {
        const demo = page.locator('[data-e2e="windowed-invoices"]')
        const panel = page.locator(HISTORY)
        await demo.getByRole("button", { name: "Add at top", exact: true }).click()
        await demo.getByText("4 invoices", { exact: false }).waitFor()
        await demo.getByRole("button", { name: "Load 300 varied invoices", exact: true }).click()
        await demo.getByText("300 invoices", { exact: false }).waitFor()
        const initial = await panel.evaluate((panel) => {
          const first = panel.querySelector<HTMLElement>("tr[data-key]")
          if (!first) throw new Error("No rows rendered after loading 300 varied invoices")
          const details = first.querySelectorAll("td")[1]?.textContent?.trim() ?? ""
          if (first.dataset.key !== "1" || !details) {
            throw new Error(
              `Expected first row key "1" with non-empty Details, got key ${
                JSON.stringify(first.dataset.key)
              } and details ${JSON.stringify(details)}`,
            )
          }
          return details
        })
        await demo.getByRole("button", { name: "Add at top", exact: true }).click()
        await demo.getByText("301 invoices", { exact: false }).waitFor()
        const prepended = await panel.evaluate((panel) => {
          const first = panel.querySelector<HTMLElement>("tr[data-key]")
          if (!first) throw new Error("No rows rendered after Add at top on 300 varied invoices")
          const details = first.querySelectorAll("td")[1]?.textContent?.trim() ?? ""
          if (first.dataset.key !== "0" || !details) {
            throw new Error(
              `Expected first row key "0" with non-empty Details, got key ${
                JSON.stringify(first.dataset.key)
              } and details ${JSON.stringify(details)}`,
            )
          }
          return details
        })
        return `300 invoices (#1: ${initial}), then #0: ${prepended}`
      },
    },
    {
      name: "DataTable prepend anchor: does not scroll when rows are appended at the end",
      pageId: "ui",
      run: async (page) => {
        const { demo, panel } = await jumpToMiddle(page, 1440, "/* default */")
        const before = await panel.evaluate(async (panel) => {
          for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame)
          return panel.scrollTop
        })
        await demo.getByRole("button", { name: "Add 10", exact: true }).click()
        await demo.getByText("113 invoices", { exact: false }).waitFor()
        const after = await panel.evaluate(async (panel) => {
          for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame)
          return panel.scrollTop
        })
        if (after !== before) {
          throw new Error(`Appending scrolled from ${before} to ${after} px`)
        }
        return `scrollTop stayed at ${after} px`
      },
    },
    {
      name: "DataTable prepend anchor: moves focus to focusKey when keys also prepend",
      pageId: "ui",
      run: async (page) => {
        const { demo, panel } = await jumpToMiddle(page, 1440, "/* default */")
        await panel.evaluate((panel) => {
          const root = panel.closest('[data-e2e="windowed-invoices"]')!
          const buttons = Array.from(root.querySelectorAll("button"))
          const addAtTop = buttons.find((b) => b.textContent?.trim() === "Add at top")!
          const addAndFocus = buttons.find((b) => b.textContent?.trim() === "Add 10 and focus")!
          addAtTop.click()
          addAndFocus.click()
        })
        await demo.getByText("114 invoices", { exact: false }).waitFor()
        const target = panel.locator('td[data-row-key="104"] a:focus')
        await target.waitFor()
        const inView = await target.evaluate((link) => {
          const rect = link.getBoundingClientRect()
          const box = link.closest('[role="region"]')!.getBoundingClientRect()
          return rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1
        })
        if (!inView) throw new Error("Row 104 was focused outside the viewport")
        return "focusKey won over prepend anchoring"
      },
    },
  ]
}

/** Look for a band taller than 30% of the panel without text in Chromium's painted frames. */
async function paintedGaps(page: Page) {
  const panel = page.locator(HISTORY)
  await panel.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }))
  const box = (await panel.boundingBox())!
  const { x, y } = box
  await page.mouse.move(x + 10, y + 100)
  const client = await page.context().newCDPSession(page)
  const frames: string[] = []
  const acks: Promise<unknown>[] = []
  const errors: unknown[] = []
  function onFrame({ data, sessionId }: { data: string; sessionId: number }) {
    frames.push(data)
    acks.push(client.send("Page.screencastFrameAck", { sessionId }).catch((e) => errors.push(e)))
  }
  client.on("Page.screencastFrame", onFrame)
  try {
    await client.send("Page.startScreencast", { format: "jpeg" })
    try {
      for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 600)
      await page.waitForFunction(
        (selector) => document.querySelector(selector)!.scrollTop > 11000,
        HISTORY,
      )
    } finally {
      await client.send("Page.stopScreencast")
    }
  } finally {
    client.off("Page.screencastFrame", onFrame)
    await Promise.all(acks)
    await client.detach()
  }
  if (errors.length) throw errors[0]
  if (frames.length < 10) throw new Error(`Only ${frames.length} frames captured`)
  const blank = await page.evaluate(async ({ frames, box: { x, y, width, height } }) => {
    const context = new OffscreenCanvas(width, height).getContext("2d")!
    let blank = 0
    for (const data of frames) {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
      const frame = await createImageBitmap(new Blob([bytes], { type: "image/jpeg" }))
      context.drawImage(frame, -Math.round(x), -Math.round(y))
      frame.close()
      const pixels = context.getImageData(0, 0, width, height)
      let band = 0
      for (let row = 0; row < height; row++) {
        const start = row * pixels.width * 4
        const background = pixels.data[start + 40]
        let ink = false
        for (let col = 16; col < pixels.width - 16; col++) {
          if (Math.abs(pixels.data[start + col * 4] - background) > 60) {
            ink = true
            break
          }
        }
        band = ink ? 0 : band + 1
        if (band > height * 0.3) {
          blank++
          break
        }
      }
    }
    return blank
  }, { frames, box })
  return { blank, frames: frames.length }
}

function announcementSpecs(): Spec[] {
  return [
    {
      name:
        "DataTable live region starts empty and announces page changes in client and server modes",
      pageId: "ui",
      run: async (page) => {
        for (
          const [selector, page2Text, page1Text] of [
            [
              '#demo-DataTable [data-e2e="data-table-client"]',
              "5 rows, page 2 of 2",
              "5 rows, page 1 of 2",
            ],
            [
              '#demo-DataTable [data-e2e="data-table-server"]',
              "8 rows, page 2 of 3",
              "8 rows, page 1 of 3",
            ],
          ] as const
        ) {
          const demo = page.locator(selector)
          const status = demo.locator('[data-e2e="data-table-status"]')
          await status.waitFor({ state: "attached" })
          const initial = await status.textContent()
          if (initial !== "") {
            throw new Error(
              `${selector}: expected empty live region on load, got ${JSON.stringify(initial)}`,
            )
          }
          await demo.getByRole("button", { name: "Page 2" }).click()
          await status.filter({ hasText: page2Text }).waitFor()
          await demo.getByRole("button", { name: "Page 1" }).click()
          await status.filter({ hasText: page1Text }).waitFor()
        }
        const emptyStatus = page.locator(EMPTY_DEMO).locator('[data-e2e="data-table-status"]')
        await emptyStatus.waitFor({ state: "attached" })
        const emptyInitial = await emptyStatus.textContent()
        if (emptyInitial !== "") {
          throw new Error(
            `empty demo: expected empty live region on load, got ${JSON.stringify(emptyInitial)}`,
          )
        }
        return "client, server, and empty live regions behaved as expected"
      },
    },
    {
      name:
        "DataTable live region announces filter empty results and recovery on the same DOM node",
      pageId: "ui",
      run: async (page) => {
        const demo = page.locator('[data-e2e="windowed-invoices"]')
        const status = demo.locator('[data-e2e="data-table-status"]')
        await status.waitFor({ state: "attached" })
        const initial = await status.textContent()
        if (initial !== "") {
          throw new Error(`expected empty live region on load, got ${JSON.stringify(initial)}`)
        }
        await status.evaluate((node) => {
          ;(globalThis as Record<string, unknown>).__pcTableStatusNode = node
        })
        const filter = demo.getByRole("textbox")
        await filter.fill("missing")
        await status.filter({ hasText: /^No results$/ }).waitFor()
        const sameWhileEmpty = await status.evaluate((node) =>
          node === (globalThis as Record<string, unknown>).__pcTableStatusNode
        )
        if (!sameWhileEmpty) {
          throw new Error("the live region DOM node changed when switching to the empty state")
        }
        await filter.fill("")
        await status.filter({ hasText: /^3 rows$/ }).waitFor()
        const sameAfterRecovery = await status.evaluate((node) =>
          node === (globalThis as Record<string, unknown>).__pcTableStatusNode
        )
        if (!sameAfterRecovery) {
          throw new Error("the live region DOM node changed when restoring rows")
        }
        return "same status element announced No results and 3 rows"
      },
    },
    {
      name: "DataTable sorting does not announce a row count change",
      pageId: "ui",
      run: async (page) => {
        const demo = page.locator('#demo-DataTable [data-e2e="data-table-client"]')
        const status = demo.locator('[data-e2e="data-table-status"]')
        await status.waitFor({ state: "attached" })
        await demo.getByRole("button", { name: "Merchant" }).click()
        await demo.locator('th[aria-sort="ascending"]').waitFor()
        await page.evaluate(() =>
          new Promise<void>((done) =>
            requestAnimationFrame(() => requestAnimationFrame(() => done()))
          )
        )
        const text = await status.textContent()
        if (text !== "") {
          throw new Error(`sorting unexpectedly announced ${JSON.stringify(text)}`)
        }
        return "sorting left the live region empty"
      },
    },
  ]
}

export const specs: readonly Spec[] = [
  {
    name: "DataTable window size exposes both actions in a row menu",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const { panel } = await loadInvoices(page)
      await panel.evaluate((node) => {
        const menu = document.querySelector('#demo-MoreMenu [aria-haspopup="menu"]')!
        const row = node.querySelectorAll("tbody tr:has(td)")[1]
        row.lastElementChild!.replaceChildren(menu.parentElement!)
      })
      const trigger = panel.getByRole("button", { name: "Actions for Ada Lovelace" })
      await expectNotCovered(trigger)
      await trigger.click()
      await expectNotCovered(trigger)
      for (const name of ["Make owner", "Remove"]) {
        await expectNotCovered(panel.getByRole("menuitem", { name }))
      }
      await axeCleanIn(page, [`${HISTORY} [role="menu"]`])
      await page.keyboard.press("Escape")
      return await axeCleanIn(page, [HISTORY])
    },
  },
  {
    name: "DataTable window size keeps a wide child out of the next column",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 800 })
      const { panel } = await loadInvoices(page)
      await panel.evaluate((node) => {
        const cell = node.querySelector("td")!
        cell.scrollIntoView({ block: "center", behavior: "instant" })
        const child = document.createElement("div")
        child.style.width = "600px"
        child.textContent = "Delivery and installation"
        cell.replaceChildren(child)
        const { right, top, height } = cell.getBoundingClientRect()
        if (document.elementFromPoint(right + 2, top + height / 2) === child) {
          throw new Error("Wide child covers the next column")
        }
        cell.scrollLeft = cell.scrollWidth
        if (child.getBoundingClientRect().right > right + 1) {
          throw new Error("Cannot scroll to the end of the wide child")
        }
      })
      return "Wide content stays readable inside its column"
    },
  },
  {
    name: "DataTable window size scrolls a wide child beside an open row menu",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 800 })
      const { panel } = await loadInvoices(page)
      await panel.evaluate((node) => {
        const menu = document.querySelector('#demo-MoreMenu [aria-haspopup="menu"]')!
        const cell = node.querySelectorAll("tbody tr:has(td)")[1].firstElementChild!
        cell.scrollIntoView({ block: "center", behavior: "instant" })
        const child = document.createElement("div")
        child.style.width = "600px"
        child.textContent = "Delivery and installation"
        cell.replaceChildren(child, menu.parentElement!)
        const { right } = cell.getBoundingClientRect()
        const { top, height } = child.getBoundingClientRect()
        if (document.elementFromPoint(right + 2, top + height / 2) === child) {
          throw new Error("Wide child covers the next column")
        }
        cell.scrollLeft = cell.scrollWidth
        if (child.getBoundingClientRect().right > right + 1) {
          throw new Error("Cannot scroll to the end of the wide child")
        }
        cell.scrollLeft = 0
      })
      const trigger = panel.getByRole("button", { name: "Actions for Ada Lovelace" })
      await expectNotCovered(trigger)
      await trigger.click()
      await expectNotCovered(trigger)
      const menu = panel.locator('[role="menu"]')
      if (!await menu.evaluate((node) => node.matches(":popover-open"))) {
        throw new Error("Row menu did not open in the top layer")
      }
      for (const name of ["Make owner", "Remove"]) {
        await expectNotCovered(panel.getByRole("menuitem", { name }))
      }
      await axeCleanIn(page, [`${HISTORY} [role="menu"]`])
      await page.keyboard.press("Escape")
      if (!await trigger.evaluate((node) => node === document.activeElement)) {
        throw new Error("Escape did not return focus to the menu trigger")
      }
      return await axeCleanIn(page, [HISTORY])
    },
  },
  {
    name: "DataTable window size wraps a long unbroken label inside its column",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 800 })
      const { panel } = await loadInvoices(page)
      await panel.evaluate((node) => {
        const cell = node.querySelector("td")!
        const label = document.createElement("bdi")
        label.className = "whitespace-nowrap"
        label.textContent = "international-distribution-reference-2026"
        cell.replaceChildren(label)
        if (cell.scrollWidth > cell.clientWidth || label.getClientRects().length < 2) {
          throw new Error(`Label needs ${cell.scrollWidth}px in a ${cell.clientWidth}px cell`)
        }
      })
      return "Long label wraps"
    },
  },
  {
    name: "DataTable windowed cursor follows its row on prepend without scrolling and clears on " +
      "removal (#2985)",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 800 })
      await page.addStyleTag({ content: NO_ANCHORING })
      const { demo, panel } = await loadInvoices(page)
      const readout = demo.locator('[data-e2e="invoice-count"]')
      await demo.getByRole("checkbox", { name: "Use j, k and Enter for this table" }).check()
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

      // Highlight row 2, then scroll far below so row 2 is offscreen above.
      await page.keyboard.press("j")
      await page.keyboard.press("j")
      await panel.locator('tr[aria-current="true"] td[data-row-key="2"]').waitFor()
      await panel.evaluate((node) => {
        node.scrollTop = 1400
      })
      const row20 = panel.locator('td[data-row-key="20"]')
      await row20.waitFor()
      const beforeTop = await row20.evaluate((node) => node.getBoundingClientRect().top)

      // Prepend via DOM click so Playwright does not scroll the page or panel.
      await demo.getByRole("button", { name: "Add at top", exact: true }).evaluate((button) =>
        (button as HTMLButtonElement).click()
      )
      await readout.getByText("1001 invoices · Opened: none", { exact: true }).waitFor()
      await page.evaluate(() =>
        new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done()))
        )
      )
      const afterTop = await panel.evaluate((node) =>
        node.querySelector('td[data-row-key="20"]')?.getBoundingClientRect().top ?? null
      )
      if (afterTop === null || Math.abs(afterTop - beforeTop) > 1) {
        throw new Error(
          `Prepending moved row 20 from ${beforeTop} to ${afterTop} (scrollTop ${await panel
            .evaluate((node) => node.scrollTop)})`,
        )
      }
      await page.keyboard.press("Enter")
      await readout.getByText("1001 invoices · Opened: 2", { exact: true }).waitFor()
      await scrollHistory(page, { top: 0 })
      await panel.locator('tr[aria-current="true"] td[data-row-key="2"]').waitFor()

      // Filtering out the highlighted row clears aria-current and keeps it cleared when restored.
      const filter = demo.getByRole("textbox")
      await filter.fill("99")
      await panel.locator('td[data-row-key="99"]').waitFor()
      if (await panel.locator("tr[aria-current]").count()) {
        throw new Error("Removed row left a highlight behind")
      }
      await filter.blur()
      await page.keyboard.press("Enter")
      await readout.getByText("19 invoices · Opened: 2", { exact: true }).waitFor()
      await filter.fill("")
      await panel.locator('td[data-row-key="2"]').waitFor()
      if (await panel.locator("tr[aria-current]").count()) {
        throw new Error("Restored row was highlighted again")
      }
      return await axeCleanIn(page, [HISTORY])
    },
  },
  {
    name: "DataTable windowed keeps status words, badges and prices on one line at 1440px (#2985)",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const demo = page.locator('[data-e2e="windowed-invoices"]')
      const panel = page.locator(HISTORY)
      await demo.getByRole("button", { name: "Show status and price" }).click()
      await panel.locator('td[data-row-key="3"]').waitFor()
      await page.evaluate(() =>
        new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done()))
        )
      )
      const issues = await panel.evaluate((node) => {
        const lineCount = (el: Element): number => {
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
          let max = 0
          for (let text = walker.nextNode(); text; text = walker.nextNode()) {
            if (!text.textContent?.trim()) continue
            const range = document.createRange()
            range.selectNodeContents(text)
            max = Math.max(max, range.getClientRects().length)
          }
          return max
        }
        const found: string[] = []
        for (const id of ["1", "2", "3"]) {
          const row = node.querySelector(`td[data-row-key="${id}"]`)?.closest("tr")
          if (!row) {
            found.push(`missing row ${id}`)
            continue
          }
          const status = row.children[2]
          const price = row.children[3]
          const statusLines = lineCount(status)
          const priceLines = lineCount(price)
          if (statusLines !== 1) {
            found.push(
              `row ${id} status "${status.textContent}" took ${statusLines} lines ` +
                `(cell ${status.getBoundingClientRect().width.toFixed(1)}px)`,
            )
          }
          if (priceLines !== 1) {
            found.push(
              `row ${id} price "${price.textContent}" took ${priceLines} lines ` +
                `(cell ${price.getBoundingClientRect().width.toFixed(1)}px)`,
            )
          }
        }
        return found
      })
      if (issues.length) throw new Error(issues.join("; "))
      await axeCleanIn(page, [HISTORY])
      await page.setViewportSize({ width: 390, height: 844 })
      await page.evaluate(() =>
        new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done()))
        )
      )
      await page.addStyleTag({ content: '[data-card-part="demo"] { background-image: none; }' })
      return await axeCleanIn(page, ["#demo-DataTable"])
    },
  },
  ...[1440, 390].map((width): Spec => ({
    name: `DataTable window size keeps columns stable at ${width}px through 300 varied invoices`,
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width, height: 900 })
      await page.getByRole("button", { name: "Load 300 varied invoices" }).click()
      await page.getByText("300 invoices").waitFor()
      const panel = page.locator(HISTORY)
      await panel.hover()
      const widths = await panel.evaluate((node) =>
        Array.from(node.querySelectorAll("th"), (cell) => cell.getBoundingClientRect().width)
      )
      for (let i = 0; i < 150; i++) {
        const before = await panel.evaluate((node) => node.scrollTop)
        await page.mouse.wheel(0, 300)
        await page.waitForFunction(
          ({ selector, before }) => document.querySelector(selector)!.scrollTop > before,
          { selector: HISTORY, before },
        )
        if (i === 4) await panel.locator("a").first().dispatchEvent("click")
        const end = await panel.evaluate((node, widths) => {
          for (const [i, cell] of node.querySelectorAll("th").entries()) {
            const actual = cell.getBoundingClientRect().width
            if (actual !== widths[i]) {
              throw new Error(`Column ${i} moved from ${widths[i]} to ${actual}`)
            }
          }
          return node.scrollHeight - node.clientHeight - node.scrollTop <= 1 &&
            !!node.querySelector('[data-key="300"]')
        }, widths)
        if (end) return await axeCleanIn(page, [HISTORY])
      }
      throw new Error("Did not reach invoice 300")
    },
  })),
  ...[1440, 390].map((width): Spec => ({
    name: `DataTable window size limits painted gaps at ${width}px during 600px wheel steps`,
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width, height: 1000 })
      await page.addStyleTag({ content: `${HISTORY} { height: 800px }` })
      await page.getByRole("button", { name: "Load 300 varied invoices" }).click()
      await page.getByText("300 invoices").waitFor()
      const panel = page.locator(HISTORY)
      await panel.hover()
      const windowed = await paintedGaps(page)
      await page.getByText("Render all 300 rows").click()
      await panel.locator("tbody tr").nth(299).waitFor()
      await panel.evaluate((node) => node.scrollTop = 0)
      await panel.hover()
      const plain = await paintedGaps(page)
      const result = JSON.stringify({ windowed, plain })
      if (windowed.blank > plain.blank) throw new Error(result)
      return result
    },
  })),
  {
    name: "DataTable window size bounds mounted rows to three viewports of 1,000 invoices",
    pageId: "ui",
    run: async (page) => {
      await page.addStyleTag({ content: `${HISTORY} { height: 800px }` })
      const { panel } = await loadInvoices(page)
      const counts = []
      for (const fraction of [0, 0.5, 1]) {
        counts.push(
          await panel.evaluate(async (node, fraction) => {
            node.scrollTop = fraction * node.scrollHeight
            for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame)
            const rows = node.querySelectorAll("tr[data-key]")
            const start = rows[0].getBoundingClientRect().top
            const end = rows[rows.length - 1].getBoundingClientRect().bottom
            const height = node.clientHeight
            const top = node.getBoundingClientRect().top
            if (
              end - start > 3 * height + 150 || (fraction && top - start < height * 0.7) ||
              (fraction < 1 && end - top < height * 1.7)
            ) {
              throw new Error(
                `At ${fraction}: ${rows.length} rows span ${start - top} to ${
                  end - top
                } for ${height}px`,
              )
            }
            return rows.length
          }, fraction),
        )
      }
      return `Rows mounted: ${counts}`
    },
  },
  ...emptyStateSpecs(),
  ...scrollFocusSpecs(),
  ...steadyScrollSpecs(),
  ...prependAnchorSpecs(),
  ...announcementSpecs(),
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name: `DataTable keeps numeric and text keys separate, ${colorScheme}`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      await page.setViewportSize({ width: colorScheme === "light" ? 390 : 360, height: 800 })
      if (colorScheme === "dark") await page.evaluate(() => document.documentElement.dir = "rtl")
      const demo = page.locator('[data-e2e="windowed-invoices"]')
      const panel = page.locator(HISTORY)
      await demo.getByRole("button", { name: "Add 10", exact: true }).click()
      await demo.getByRole("button", { name: "Add 10 and focus" }).click()
      if (
        !await panel.locator('td[data-row-key="01"] a:focus').filter({ hasText: "#14" }).count()
      ) {
        throw new Error("The text key did not focus invoice 14")
      }
      await scrollHistory(page, { top: 0 })
      const first = panel.getByRole("link", { name: "#1", exact: true })
      await first.focus()
      await first.evaluate((link) => link.setAttribute("data-test-focus", ""))
      const { kept } = await scrollHistory(page, { top: 10000 })
      if (!kept || !await first.and(panel.locator(":focus")).count()) {
        throw new Error("Invoice 1 lost focus at the end of the list")
      }
      const sort = panel.getByRole("button", { name: /Invoice/ })
      for (let i = 0; i < 2; i++) await sort.evaluate((button) => (button as HTMLElement).click())
      await panel.locator('tr[aria-rowindex="24"]').getByText("#1", { exact: true }).waitFor()
      if (!await panel.locator("[data-test-focus]:focus").count()) {
        throw new Error("Invoice 1 lost focus when the order reversed")
      }
      await page.keyboard.press("Enter")
      await demo.getByText(/Opened: 1$/).waitFor()
      await page.addStyleTag({ content: '[data-card-part="demo"] { background-image: none; }' })
      return await axeCleanIn(page, [HISTORY])
    },
  })),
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
  ...[390, 1280].map((width): Spec => ({
    name:
      `DataTable invoice filter shows the first match before Tab and preserves later scroll at ${width}px`,
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width, height: 800 })
      const { demo, panel } = await loadInvoices(page)
      const filter = demo.getByRole("textbox")
      await scrollHistory(page, { top: 5000 })
      const first = panel.getByRole("link", { name: "#1", exact: true })
      await first.waitFor({ state: "detached" })
      await filter.fill("1")
      await demo.getByText("272 invoices", { exact: false }).waitFor()
      // Tabbing to the header can itself scroll the first match into view.
      const top = await panel.evaluate((node) => node.scrollTop)
      if (top !== 0) throw new Error(`Filtering left invoice history at ${top}px`)
      await first.waitFor()
      const focus = page.locator(":focus")
      await filter.and(focus).waitFor()
      for (const target of [panel, panel.locator("thead button"), first]) {
        await page.keyboard.press("Tab")
        await target.and(focus).waitFor()
      }

      await filter.focus()
      await scrollHistory(page, { top: 5000 })
      await filter.dispatchEvent("input")
      await demo.getByRole("button", { name: "Add 10", exact: true }).click()
      await demo.getByText("282 invoices", { exact: false }).waitFor()
      if (await panel.evaluate((node) => node.scrollTop === 0)) {
        throw new Error("Unchanged filter or append reset invoice history")
      }
      return "Tab reached invoice #1 and later scrolling survived an unchanged filter and append"
    },
  })),
  ...(["Tab", "Shift+Tab"] as const).map((key): Spec => ({
    name: `DataTable Tab order: ${key} skips text rows after a distant scroll`,
    pageId: "ui",
    run: async (page) => {
      const { panel } = await loadInvoices(page)
      const forward = key === "Tab"
      const link = (id: number) => panel.locator(`td[data-row-key="${id}"] a`)
      await link(forward ? 1 : 3).focus()
      await link(2).evaluate((node) => node.replaceWith(node.textContent!))
      await scrollHistory(page, { top: 1e6 })
      await panel.locator('td[data-row-key="1000"]').waitFor()
      await page.keyboard.press(key)
      const expected = forward ? 3 : 1
      if (!await link(expected).and(page.locator(":focus")).count()) {
        throw new Error(`${key} skipped invoice ${expected}`)
      }
      return `${key} reached invoice ${expected}`
    },
  })),
  ...(["Tab", "Shift+Tab"] as const).map((key): Spec => ({
    name: `DataTable Tab order: ${key} reuses rows until it leaves the body`,
    pageId: "ui",
    run: async (page) => {
      const { panel } = await loadInvoices(page)
      const forward = key === "Tab"
      const id = forward ? 1 : 1000
      await page.addStyleTag({
        content: `${HISTORY} td:not([data-row-key="${id}"]) a { display: none }`,
      })
      const { mounted } = await scrollHistory(page, { top: forward ? 0 : 1e6 })
      await panel.locator(`td[data-row-key="${id}"] a`).focus()
      await panel.evaluate((node) => {
        const after = document.createElement("button")
        after.id = "after-invoices"
        node.after(after)
        let added = 0
        node.dataset.added = "0"
        new MutationObserver((records) => {
          for (const record of records) {
            for (const child of record.addedNodes) {
              if (child instanceof Element && child.matches("tr[aria-rowindex]")) added++
            }
          }
          node.dataset.added = String(added)
        }).observe(node.querySelector("tbody")!, { childList: true })
      })
      await page.keyboard.press(key)
      const target = forward ? "#after-invoices" : `${HISTORY} thead button`
      if (!await page.locator(`${target}:focus`).count()) throw new Error(`${key} missed ${target}`)
      const added = Number(await panel.getAttribute("data-added"))
      const remaining = await panel.locator("tr[aria-rowindex]").count()
      // Returning to the header also brings the first window back on screen.
      if (added > mounted * 2 || !remaining || remaining > mounted * 2) {
        throw new Error(
          `${key} added ${added} rows and left ${remaining} mounted, window ${mounted}`,
        )
      }
      return `${key} added ${added} rows and left ${remaining} mounted`
    },
  })),
  {
    name: "DataTable Tab order: a long gap preserves cell state within two windows",
    pageId: "ui",
    run: async (page) => {
      const { panel } = await loadInvoices(page)
      // Tab must find 43 by the link's own state while searching, before the match remounts.
      await page.addStyleTag({
        content:
          `${HISTORY} td a:not([data-mounted-id="1"], [data-mounted-id="43"]) { display: none }`,
      })
      await panel.locator('td[data-row-key="1"] a').focus()
      const { mounted } = await scrollHistory(page, { top: 1e6 })
      await panel.evaluate((node) => {
        const button = document.createElement("button")
        button.disabled = true
        node.querySelector('td[data-row-key="2"]')!.append(button)
        node.addEventListener("focusin", () => {
          node.dataset.mounted = String(node.querySelectorAll("tr[aria-rowindex]").length)
        }, { once: true, capture: true })
      })
      await page.keyboard.press("Tab")
      const focused = panel.locator('td[data-row-key="43"] a[data-mounted-id="43"]:focus')
      if (!await focused.count() || await focused.textContent() !== "#43") {
        throw new Error("Tab skipped invoice 43")
      }
      const count = Number(await panel.getAttribute("data-mounted"))
      if (!count || count > mounted * 2) throw new Error(`${count} rows mounted for Tab`)
      return `Tab reached invoice 43 with ${count} rows mounted`
    },
  },
  {
    name: "DataTable Tab order: keeps Tab destinations mounted within and beyond an offscreen row",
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
      if (!await panel.locator('td[data-row-key="1"] button:focus').count()) {
        throw new Error("Tab skipped Edit")
      }
      await panel.evaluate((node) => node.scrollTop = node.scrollHeight)
      await panel.locator('td[data-row-key="1000"]').waitFor()
      await page.keyboard.press("Tab")
      if (!await panel.locator('td[data-row-key="2"] a:focus').count()) {
        throw new Error("Tab skipped invoice 2")
      }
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
            const key = row.getAttribute("aria-rowindex")!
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
      await demo.locator('[aria-label="Invoice history"]').locator('div[role="status"]').waitFor()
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
      await panel.locator('div[role="status"]').waitFor()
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
