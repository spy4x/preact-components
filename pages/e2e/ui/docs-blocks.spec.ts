import type { Page } from "playwright-core"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"
import { scrollRegionSpec } from "../scroll-region.ts"
import { axePasses } from "./shared.ts"

/** The first `Prose` heading row and the `SectionHeading` row, each with its anchor's box. */
function measureHeadings(page: Page) {
  return page.evaluate(() => {
    const rows = [
      document.querySelector("#demo-Prose [data-prose-heading]"),
      document.querySelector("#demo-SectionHeading .group\\/heading"),
    ]
    return rows.map((row) => {
      const anchor = row?.querySelector("a")?.getBoundingClientRect()
      if (!row || !anchor) throw new Error("a heading row or its anchor is not drawn")
      return { row: row.getBoundingClientRect().height, width: anchor.width, height: anchor.height }
    })
  })
}

/** Turns on touch emulation, so the screen matches `(pointer: coarse)` and `(hover: none)`. */
async function emulateTouch(page: Page) {
  const session = await page.context().newCDPSession(page)
  await session.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 })
  if (!(await page.evaluate(() => matchMedia("(pointer: coarse)").matches))) {
    throw new Error("touch emulation did not make the pointer coarse")
  }
}

/**
 * `Prose`'s table regions and heading anchors, `OnThisPage`, `DocsNav`, `PrevNext`, `ChangeList`
 * and `SectionHeading`: the blocks of a docs site, a changelog and a feature page.
 */
function docsBlockSpecs(): Spec[] {
  const cards = [
    "#demo-Prose",
    "#demo-DocsNav",
    "#demo-PrevNext",
    "#demo-ChangeList",
    "#demo-SectionHeading",
  ] as const
  return [
    scrollRegionSpec({
      what: "Prose wide table",
      pageId: "ui",
      selector: `#demo-Prose [data-prose-table][aria-labelledby="guide-prose-runs"]`,
      name: "Runs per month",
      key: "ArrowRight",
      role: "region",
      width: 390,
    }),
    {
      // The page check below is a guard only: the guide's card clips, so no mutation made the
      // page itself scroll.
      name: "Prose at 390 px: a long code path in a table's first column wraps, so the text " +
        "column keeps at least 40% of the table's region",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 800 })
        const region = page.locator(`#demo-Prose [data-prose-table]`)
          .and(page.getByRole("region", { name: "Files", exact: true }))
        await region.waitFor()
        const sizes = await region.evaluate((node) => ({
          region: node.clientWidth,
          text: node.querySelector("tbody td:last-child")?.getBoundingClientRect().width ?? 0,
          page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        }))
        const share = Math.round(sizes.text / sizes.region * 100)
        if (share < 40) {
          throw new Error(`the text column is ${share}% of the ${sizes.region}px region`)
        }
        if (sizes.page > 0) throw new Error(`the page scrolls ${sizes.page}px sideways`)
        return `the text column is ${share}% of the ${sizes.region}px region`
      },
    },
    {
      // An absolute `sr-only` span is clipped only by a positioned scroll region; otherwise it
      // stretches the page to the table's width (spy4x/seed#1338).
      name: "Prose at 390 px: screen-reader-only text in a wide table is positioned inside the " +
        "table's scroll region, so the region clips it",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 800 })
        const region = page.locator(`#demo-Prose [data-prose-table]`)
          .and(page.getByRole("region", { name: "Runs per month", exact: true }))
        await region.waitFor()
        const parent = await region.evaluate((node) => {
          const span = node.querySelector<HTMLElement>(".sr-only")
          if (!span) throw new Error(`the table has no sr-only span`)
          return node.contains(span.offsetParent) ? `` : span.offsetParent?.tagName ?? `none`
        })
        if (parent) throw new Error(`the sr-only span is positioned by ${parent}, not the region`)
        return "the sr-only span is positioned by the table's region"
      },
    },
    {
      name:
        "Prose at 1440 px: a file path in a table cell stays on one line when the table has room",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1440, height: 900 })
        const region = page.locator(`#demo-Prose [data-prose-table]`)
          .and(page.getByRole("region", { name: "Files", exact: true }))
        await region.waitFor()
        const broken = await region.evaluate((node) =>
          [...node.querySelectorAll("td code")]
            .filter((code) => code.getClientRects().length > 1)
            .map((code) => code.textContent)
        )
        if (broken.length) throw new Error(`these paths break across lines: ${broken.join(", ")}`)
        return "every path in the Files table is on one line"
      },
    },
    {
      name: "Prose at 390 px: a short code name in a table cell is not broken between letters",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        const regions = page.locator(`#demo-Prose [data-prose-table]`)
        await regions.first().waitFor()
        const codes = await regions.evaluateAll((nodes) =>
          nodes.flatMap((node) => [...node.querySelectorAll("td code")])
            .filter((code) => (code.textContent ?? "").length <= 12)
            .map((code) => ({ text: code.textContent, lines: code.getClientRects().length }))
        )
        if (!codes.length) throw new Error("no table in the Prose example holds a short code name")
        const broken = codes.filter(({ lines }) => lines > 1).map(({ text }) => text)
        if (broken.length) {
          throw new Error(`these names break between letters: ${broken.join(", ")}`)
        }
        return `kept whole: ${codes.map(({ text }) => text).join(", ")}`
      },
    },
    {
      name: "Prose: a heading's anchor is hidden until the keyboard focuses it, and links to it",
      pageId: "ui",
      run: async (page) => {
        const anchor = page.locator(`#demo-Prose a[data-prose-anchor][href="#guide-prose-why"]`)
          .and(page.getByRole("link", { name: "Link to this section", exact: true }))
        await anchor.waitFor({ state: "attached" })
        const opacity = () => anchor.evaluate((node) => getComputedStyle(node).opacity)
        if (await opacity() !== "0") throw new Error(`unfocused, its opacity is ${await opacity()}`)
        await page.locator("#demo-Prose").getByRole("link", { name: "a worked example" }).focus()
        await page.keyboard.press("Tab")
        await anchor.and(page.locator(":focus")).waitFor()
        if (await opacity() !== "1") throw new Error(`focused, its opacity is ${await opacity()}`)
        await page.keyboard.press("Enter")
        await page.waitForURL(/#guide-prose-why$/)
      },
    },
    {
      name: "DocsNav at 390 px: the folded list's summary shows a chevron that turns when it opens",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        const nav = page.locator(`#demo-DocsNav [data-e2e="docs-nav"]`)
        const summary = nav.locator("summary")
        await summary.waitFor()
        const chevron = summary.locator("svg")
        if (await chevron.count() !== 1) throw new Error("the summary holds no chevron")
        const turn = () => chevron.evaluate((node) => getComputedStyle(node).rotate)
        const closed = await turn()
        await summary.click()
        await nav.locator("details[open]").waitFor()
        await chevron.evaluate((node) => Promise.all(node.getAnimations().map((a) => a.finished)))
        const open = await turn()
        if (closed === open) throw new Error(`the chevron's rotate stays ${closed} when opened`)
        return `rotate ${closed} closed, ${open} open`
      },
    },
    ...([
      ["OnThisPage", `#demo-OnThisPage [data-e2e="on-this-page"]`],
      ["DocsNav", `#demo-DocsNav [data-e2e="docs-nav"]`],
    ] as const).map(([component, selector]): Spec => ({
      name: `${component} at 390 px: the folded list's summary and every link in it are at ` +
        `least 44 px tall, so a thumb hits one`,
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        const details = page.locator(`${selector} details`)
        await details.locator("summary").click()
        await page.locator(`${selector} details[open]`).waitFor()
        const rows = await details.evaluate((node) =>
          [node.querySelector("summary")!, ...node.querySelectorAll("a")].map((row) => ({
            text: row.textContent?.trim(),
            height: row.getBoundingClientRect().height,
          }))
        )
        if (rows.length < 2) throw new Error("the folded list shows no link")
        const short = rows.filter(({ height }) => height < 44)
        if (short.length) {
          throw new Error(
            `under 44 px: ${short.map(({ text, height }) => `"${text}" ${height}px`).join(", ")}`,
          )
        }
        return `${rows.length} rows, the lowest ${Math.min(...rows.map((row) => row.height))}px`
      },
    })),
    {
      name: `PrevNext: the links are named "Previous: <title>" and "Next: <title>"`,
      pageId: "ui",
      run: async (page) => {
        const nav = page.locator(`#demo-PrevNext [data-e2e="prev-next"]`)
        await nav.waitFor()
        for (const name of ["Previous: The three apps", "Next: Guest accounts"]) {
          if (await nav.getByRole("link", { name, exact: true }).count() !== 1) {
            throw new Error(`no link is named "${name}": ${await nav.ariaSnapshot()}`)
          }
        }
      },
    },
    {
      name: "ChangeList: the fixes stay folded until their count is clicked, then show",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-ChangeList")
        const fix = card.getByText("The menu closes on Escape.")
        await card.waitFor()
        if (await fix.isVisible()) throw new Error("a fix shows before its details is opened")
        await card.locator("summary").filter({ hasText: "2 fixes" }).click()
        await fix.waitFor()
      },
    },
    {
      name:
        "SectionHeading: its anchor is hidden until the keyboard focuses it, and links to the " +
        "section",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-SectionHeading")
        const anchor = card.getByRole("link", { name: "Link to this section", exact: true })
        await anchor.waitFor({ state: "attached" })
        if (await anchor.getAttribute("href") !== "#guide-section-heading") {
          throw new Error(`the anchor links to ${await anchor.getAttribute("href")}`)
        }
        const opacity = () => anchor.evaluate((node) => getComputedStyle(node).opacity)
        if (await opacity() !== "0") throw new Error(`unfocused, its opacity is ${await opacity()}`)
        await card.getByRole("link", { name: "Compare plans" }).focus()
        await page.keyboard.press("Shift+Tab")
        await anchor.and(page.locator(":focus")).waitFor()
        if (await opacity() !== "1") throw new Error(`focused, its opacity is ${await opacity()}`)
        await page.keyboard.press("Enter")
        await page.waitForURL(/#guide-section-heading$/)
      },
    },
    {
      name:
        "SectionHeading: following its anchor leaves the heading in view below the sticky header",
      pageId: "ui",
      run: async (page) => {
        const anchor = page.locator("#demo-SectionHeading")
          .getByRole("link", { name: "Link to this section", exact: true })
        await anchor.focus()
        await page.keyboard.press("Enter")
        await page.waitForURL(/#guide-section-heading$/)
        // The scroll may be smooth: wait until it has brought the heading into the viewport.
        await page.waitForFunction(() => {
          const top = document.getElementById("guide-section-heading")?.getBoundingClientRect().top
          return top !== undefined && top >= 0 && top < innerHeight
        })
        const tops = await page.evaluate(() => ({
          heading: document.getElementById("guide-section-heading")!.getBoundingClientRect().top,
          header: document.querySelector("header.sticky")!.getBoundingClientRect().bottom,
        }))
        if (tops.heading < tops.header) {
          throw new Error(
            `the heading's top is at ${tops.heading} px, under the header's ` +
              `bottom at ${tops.header} px`,
          )
        }
        return `heading at ${tops.heading} px, header ends at ${tops.header} px`
      },
    },
    {
      name: "Prose and SectionHeading at 390 px with a touch screen: both heading anchors are " +
        "44 px touch targets of one size, and Prose's heading row is no taller than without touch",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        await page.locator("#demo-Prose [data-prose-anchor]").first().waitFor({ state: "attached" })
        // One short line, so the wider anchor cannot wrap the heading in any font.
        await page.locator("#demo-Prose [data-prose-heading] > :first-child").first()
          .evaluate((heading) => heading.textContent = "Why")
        const [mouse] = await measureHeadings(page)
        await emulateTouch(page)
        const [prose, section] = await measureHeadings(page)
        for (const [name, anchor] of [["Prose", prose], ["SectionHeading", section]] as const) {
          if (anchor.width < 44 || anchor.height < 44) {
            throw new Error(`${name}'s anchor is ${anchor.width} × ${anchor.height} px`)
          }
        }
        if (prose.width !== section.width || prose.height !== section.height) {
          throw new Error(
            `Prose's anchor is ${prose.width} × ${prose.height} px, ` +
              `SectionHeading's ${section.width} × ${section.height} px`,
          )
        }
        if (prose.row > mouse.row) {
          throw new Error(`Prose's heading row grew from ${mouse.row} to ${prose.row} px`)
        }
        return `anchors ${prose.width} × ${prose.height} px; Prose row ${mouse.row} → ` +
          `${prose.row} px; SectionHeading row ${section.row} px`
      },
    },
    {
      name: "Prose, DocsNav, PrevNext, ChangeList, SectionHeading and Breadcrumbs at 390 px: " +
        "axe finds no violation, target size included",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        await page.locator(cards[0]).waitFor()
        // At 390 px Prose's wide tables scroll out of view, where axe cannot judge contrast, so
        // Prose is scanned by its heading rows, which hold its anchors.
        const scanned = cards.map((card) =>
          card === "#demo-Prose" ? "#demo-Prose [data-prose-heading]" : card
        )
        return await axeCleanIn(page, [...scanned, "#demo-Breadcrumbs"], ["target-size"])
      },
    },
    ...(["light", "dark"] as const).map((palette): Spec => ({
      name: `Prose, DocsNav, PrevNext, ChangeList and SectionHeading: axe finds no violation, ` +
        `their text's ` +
        `contrast included, ${palette}`,
      pageId: "ui",
      colorScheme: palette,
      run: async (page) => {
        await page.locator(cards[0]).waitFor()
        await page.addStyleTag({ content: `[data-card-part="demo"] { background-image: none; }` })
        return await axePasses(page, cards)
      },
    })),
  ]
}

export const specs: readonly Spec[] = [
  ...docsBlockSpecs(),
]
