import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

const ROW = `[data-e2e="plan-card-row"]`
const TWO_WAYS = `[data-e2e="plan-card-two-ways"]`
const COMPARE = `[data-e2e="plan-card-compare"]`
const STRUCK = "#demo-StruckPrice"

/** Where the two prices of the `secondPrice` demo card sit, at a viewport of `width`. */
async function twoPrices(page: Parameters<Spec["run"]>[0], width: number) {
  await page.setViewportSize({ width, height: 900 })
  const card = page.locator(TWO_WAYS)
  await card.scrollIntoViewIfNeeded()
  return await card.evaluate((root) => {
    const columns = root.querySelector(".pc-card-body .grid")?.children
    if (columns?.length !== 2) throw new Error("the card has no two price columns")
    const [first, second] = [...columns].map((column) => {
      // An empty inline block sits on the first line's baseline, so its bottom is that baseline.
      const probe = document.createElement("span")
      probe.style.display = "inline-block"
      const line = column.querySelector("p > span") ?? column.querySelector("p")
      line?.prepend(probe)
      const baseline = probe.getBoundingClientRect().bottom
      probe.remove()
      const { left, top, bottom, width } = column.getBoundingClientRect()
      return { left, top, bottom, width, baseline }
    })
    const overflow = [root, ...root.querySelectorAll("*")].filter((element) =>
      element.clientWidth > 0 && element.scrollWidth > element.clientWidth
    ).length
    const page = document.documentElement
    return { first, second, overflow: overflow + Number(page.scrollWidth > page.clientWidth) }
  })
}

/**
 * Where each struck amount of the `compare` demo sits against its current one, in direction `dir`,
 * and what overflows.
 */
async function struckAmounts(page: Parameters<Spec["run"]>[0], dir: "ltr" | "rtl") {
  const cards = page.locator(COMPARE)
  await cards.scrollIntoViewIfNeeded()
  return await cards.evaluate((root, dir) => {
    root.setAttribute("dir", dir)
    const amounts = [...root.querySelectorAll("s")].map((struck) => {
      const line = struck.closest("p")
      const current = [...line?.querySelector("bdi")?.getClientRects() ?? []].at(-1)
      const card = struck.closest(".pc-card")?.getBoundingClientRect()
      if (!current || !card) throw new Error("a struck amount has no current one on its line")
      const box = struck.getBoundingClientRect()
      const sameLine = box.top < current.bottom && box.bottom > current.top
      const after = dir === "rtl"
        ? box.right <= current.left + 0.5
        : box.left >= current.right - 0.5
      return {
        text: struck.textContent,
        placed: sameLine ? after : box.top >= current.bottom - 1,
        sameLine,
        struckThrough: getComputedStyle(struck).textDecorationLine.includes("line-through") &&
          box.width > 0 && box.height > 0,
        inside: box.left >= card.left && box.right <= card.right,
      }
    })
    // A screen-reader-only box is 1px wide by design, so its text always overflows it.
    const overflow = [root, ...root.querySelectorAll("*:not(.sr-only)")].filter((element) =>
      element.clientWidth > 0 && element.scrollWidth > element.clientWidth
    ).length
    const html = document.documentElement
    const note = root.querySelectorAll("s")[2]
    const line = note.closest("p")!
    const current = line.querySelector("bdi")!.getBoundingClientRect()
    const old = note.getBoundingClientRect()
    const gap = dir === "rtl" ? current.left - old.right : old.left - current.right
    // Leave room for either amount alone, then try a sum wider than the whole line.
    line.style.width = `${Math.ceil(current.width)}px`
    const wrapped = note.getBoundingClientRect()
    const start = dir === "rtl" ? "right" : "left"
    const indent = wrapped[start] - line.getBoundingClientRect()[start]
    const below = wrapped.top >= current.bottom && note.getClientRects().length === 1
    const sum = note.querySelector("bdi")!
    const original = sum.textContent
    sum.textContent = "$123,456,789,012.00"
    const excess = line.scrollWidth - line.clientWidth
    sum.textContent = original
    line.style.removeProperty("width")
    return {
      amounts,
      gap,
      indent,
      below,
      excess,
      overflow: overflow + Number(html.scrollWidth > html.clientWidth),
    }
  }, dir)
}

/**
 * Wrap each current price that has a struck amount after it, inside `selector` in direction `dir`,
 * and throw unless each of its lines starts at the row's start edge and the struck amount sits whole
 * on a line below, inside the demo. `count` is how many such prices to expect.
 */
async function wrappedPrices(
  page: Parameters<Spec["run"]>[0],
  selector: string,
  dir: "ltr" | "rtl",
  count: number,
) {
  const demo = page.locator(selector)
  await demo.scrollIntoViewIfNeeded()
  const prices = await demo.evaluate((root, dir) => {
    root.setAttribute("dir", dir)
    return [...root.querySelectorAll<HTMLElement>("p:has(s)")].map((row) => {
      const current = row.querySelector("bdi")!
      const struck = row.querySelector("s")!
      const original = current.textContent
      row.style.maxWidth = "16rem"
      current.textContent = "$1,234,567.00 a month for everyone on the team, billed once a year"
      const text = document.createRange()
      text.selectNodeContents(current)
      const lines = [...text.getClientRects()]
      const box = row.getBoundingClientRect()
      const card = (row.closest(".pc-card") ?? root).getBoundingClientRect()
      const old = struck.getBoundingClientRect()
      const measured = {
        price: original,
        offsets: lines.map((line) => dir === "rtl" ? box.right - line.right : line.left - box.left),
        struckBelow: struck.getClientRects().length === 1 &&
          old.top >= Math.max(...lines.map(({ bottom }) => bottom)) - 1,
        struckInside: old.left >= card.left && old.right <= card.right,
      }
      current.textContent = original
      row.style.removeProperty("max-width")
      return measured
    })
  }, dir)
  const found = `${dir} ${JSON.stringify(prices)}`
  if (prices.length !== count) throw new Error(`expected ${count} compared prices: ${found}`)
  if (
    prices.some(({ offsets }) =>
      offsets.length < 2 || offsets.some((offset) => Math.abs(offset) > 0.5)
    )
  ) {
    throw new Error(`expected two or more lines, each at the start edge: ${found}`)
  }
  if (prices.some(({ struckBelow, struckInside }) => !struckBelow || !struckInside)) {
    throw new Error(`expected each struck amount whole, below its price and inside: ${found}`)
  }
  return found
}

const compareSpecs: readonly Spec[] = [1440, 390].flatMap((width) =>
  (["light", "dark"] as const).map((colorScheme): Spec => ({
    name: `PlanCard with compare: at ${width} px in the ${colorScheme} palette, each struck ` +
      "amount follows its current one on the line or wraps below it, left-to-right and " +
      "right-to-left, each line of a long current one starts at the start edge, nothing overflows " +
      "and the cards pass axe",
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      await page.setViewportSize({ width, height: 900 })
      const evidence: string[] = []
      for (const dir of ["ltr", "rtl"] as const) {
        const measured = await struckAmounts(page, dir)
        const found = `${dir} ${JSON.stringify(measured)}`
        if (Math.abs(measured.gap - 8) > 0.5) throw new Error(`expected an 8px gap: ${found}`)
        if (!measured.below || Math.abs(measured.indent) > 0.5 || measured.excess > 0) {
          throw new Error(`expected a whole, flush wrapped price and no overflow: ${found}`)
        }
        if (
          measured.amounts.map(({ text }) => text).join() !== "$149,$4,$40" ||
          measured.amounts.some((amount) =>
            !amount.placed || !amount.struckThrough || !amount.inside
          ) || measured.overflow > 0
        ) {
          throw new Error(`the struck amounts are not drawn as wanted: ${found}`)
        }
        evidence.push(found, await wrappedPrices(page, COMPARE, dir, 3))
        await axeCleanIn(page, COMPARE)
      }
      return evidence.join("; ")
    },
  }))
)

const struckPriceSpecs = [1440, 390].map((width): Spec => ({
  name: `StruckPrice: at ${width} px each line of a long current price starts at the start edge, ` +
    "left-to-right and right-to-left, with the struck amount below it",
  pageId: "ui",
  run: async (page) => {
    await page.setViewportSize({ width, height: 900 })
    const evidence: string[] = []
    for (const dir of ["ltr", "rtl"] as const) {
      evidence.push(await wrappedPrices(page, STRUCK, dir, 1))
      await axeCleanIn(page, STRUCK)
    }
    return evidence.join("; ")
  },
}))

/** Specs for the Manage billing form, title alignment, two prices on one card and struck amounts. */
export const specs: readonly Spec[] = [
  ...compareSpecs,
  ...struckPriceSpecs,
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name: `PlanCard: a failed billing callback keeps focus on Manage billing (${colorScheme})`,
    pageId: "ui",
    colorScheme,
    expectedPageError: "The demo's onSubmit failed on purpose",
    run: async (page) => {
      const demo = page.locator("#demo-PlanCard")
      const form = "#demo-PlanCard [data-status='2']:first-child form"
      const button = page.locator(form).getByRole("button", { name: "Manage billing" })
      await demo.locator("[data-e2e=plan-fail-toggle]").check()
      await button.click()
      const status = `${form} [role=status]`
      const region = page.locator(status)
      await region.waitFor()
      const message = await region.textContent()
      const box = await region.boundingBox()
      if (message !== "Something went wrong. Try again." || !box || box.height <= 1) {
        throw new Error(`Expected a visible generic billing failure, got "${message}"`)
      }
      if (!await button.isEnabled() || !await button.evaluate((el) => el.matches(":focus"))) {
        throw new Error("Manage billing should stay enabled and focused after failure")
      }
      await axeCleanIn(page, status)
      const calls = await demo.locator("[data-e2e=plan-calls]").textContent()
      const errors = await page.pageErrors()
      if (calls !== "1" || errors.length !== 1) {
        throw new Error(`Expected one onSubmit and one error, got ${calls} and ${errors.length}`)
      }
      return message
    },
  })),
  {
    name: "PlanCard with subgrid: at 1440 px the three titles of a row start at the same height, " +
      "though one wraps, and the row passes axe",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const row = page.locator(ROW)
      await row.scrollIntoViewIfNeeded()
      const titles = await row.locator("h4").evaluateAll((headings) =>
        headings.map((heading) => {
          const { top, height } = heading.getBoundingClientRect()
          const card = heading.closest(".pc-card")
          if (card === null) throw new Error("a title is outside a card")
          return { top, height, cardTop: card.getBoundingClientRect().top }
        })
      )
      const evidence = titles.map(({ top, height }) => `top ${top}, height ${height}`).join("; ")
      if (titles.length !== 3) throw new Error(`${titles.length} titles; wanted 3`)
      if (titles.some(({ cardTop }) => Math.abs(cardTop - titles[0].cardTop) > 0.5)) {
        throw new Error(`the three cards are not in one row: ${JSON.stringify(titles)}`)
      }
      const heights = titles.map(({ height }) => height).sort((a, b) => a - b)
      if (heights[2] < heights[1] * 1.5 || heights[1] - heights[0] > 0.5) {
        throw new Error(`exactly one title should wrap: ${evidence}`)
      }
      const tops = titles.map(({ top }) => top)
      if (Math.max(...tops) - Math.min(...tops) > 0.5) {
        throw new Error(`the titles start at different heights: ${evidence}`)
      }
      await axeCleanIn(page, ROW)
      return evidence
    },
  },
  {
    name:
      "PlanCard with secondPrice: the two prices share a baseline in equal columns 24px apart " +
      "on a wide card, stack 16px apart on a narrow one, and nothing overflows at 390 px",
    pageId: "ui",
    run: async (page) => {
      const wide = await twoPrices(page, 1440)
      const evidence = JSON.stringify(wide)
      if (
        wide.second.left <= wide.first.left ||
        Math.abs(wide.first.width - wide.second.width) > 0.5 ||
        Math.abs(wide.second.left - wide.first.left - wide.first.width - 24) > 0.5 ||
        Math.abs(wide.first.baseline - wide.second.baseline) > 0.5
      ) {
        throw new Error(`the wide card's prices are not side by side on a baseline: ${evidence}`)
      }
      await axeCleanIn(page, TWO_WAYS)
      const narrow = await twoPrices(page, 390)
      const stacked = JSON.stringify(narrow)
      if (
        Math.abs(narrow.second.left - narrow.first.left) > 0.5 ||
        Math.abs(narrow.second.top - narrow.first.bottom - 16) > 0.5 || narrow.overflow > 0
      ) {
        throw new Error(`the narrow card's prices do not stack 16px apart: ${stacked}`)
      }
      return `wide ${evidence}; narrow ${stacked}`
    },
  },
]
