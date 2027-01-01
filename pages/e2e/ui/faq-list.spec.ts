import { FaqList } from "@spy4x/preact-ui/faq-list"
import { h } from "preact"
import { render } from "preact-render-to-string"
import type { Page } from "playwright-core"
import { poll } from "../../checks/harness.ts"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

const HEADER_HEIGHT = 64

const ITEMS = [
  { question: "First question", answer: "First answer.", id: "first" },
  {
    question: "Linked question, long enough to wrap onto several lines on a phone. ".repeat(4),
    answer: h("p", { id: "inside" }, "Linked answer."),
    id: "linked",
  },
  { question: "Question without an id", answer: "Last answer." },
]

/**
 * Opens a page of its own, 390 px wide by default, at `fragment`. A server-rendered `FaqList` sits
 * below the fold, under a paragraph of the same width, and a sticky header links to the second
 * question and to an element inside its answer. The guide routes by the fragment, so a
 * fresh load of the guide at a question's id lands on another page.
 */
async function onFaqPage(
  page: Page,
  { scripts = false, fragment = "", name, palette = "light", width = 390 }: {
    scripts?: boolean
    fragment?: string
    name?: string
    palette?: "light" | "dark"
    width?: number
  },
  use: (faq: Page) => Promise<void>,
): Promise<void> {
  const sheets = await page.locator(`link[rel="stylesheet"]`).evaluateAll((links) =>
    links.map((link) => `<link rel="stylesheet" href="${(link as HTMLLinkElement).href}">`)
  )
  if (sheets.length === 0) throw new Error("the guide links no stylesheet")
  const html = `<!doctype html><html lang="en" class="${palette}"><head><title>FAQ</title>${
    sheets.join("")
  }</head>
    <body><header style="position: sticky; top: 0; z-index: 1; height: ${HEADER_HEIGHT}px;
    background: Canvas"><a href="#linked">Go to the question</a>
    <a href="#inside">Go inside the answer</a></header><div style="height: 1500px"></div>
    <main style="padding: 0 16px"><p>Text above the list.</p>
    ${
    render(h(FaqList, { items: ITEMS, name }))
  }</main><div style="height: 2000px"></div></body></html>`
  const browser = page.context().browser()
  if (browser === null) throw new Error("the page has no browser")
  const context = await browser.newContext({
    javaScriptEnabled: scripts,
    viewport: { width, height: 800 },
  })
  try {
    await context.route(
      "**/faq-spec",
      (route) => route.fulfill({ contentType: "text/html", body: html }),
    )
    const faq = await context.newPage()
    await faq.goto(new URL(`/faq-spec${fragment}`, page.url()).href, { waitUntil: "load" })
    await use(faq)
  } finally {
    await context.close()
  }
}

/** What a reader sees of each question, one line per question. */
function questions(faq: Page): Promise<string[]> {
  return faq.locator("details").evaluateAll((all) =>
    all.map((details) => {
      const heading = details.querySelector("h3")!.getBoundingClientRect()
      const top = document.elementFromPoint(heading.left + 2, heading.top + 2)
      const [row, answer] = [...details.children].map((part) =>
        getComputedStyle(part).backgroundColor === "rgba(0, 0, 0, 0)" ? "plain" : "highlighted"
      )
      return [
        (details as HTMLDetailsElement).open ? "open" : "closed",
        row === answer ? row : `row ${row} but answer ${answer}`,
        top !== null && details.contains(top)
          ? `in view at ${Math.round(details.getBoundingClientRect().top)}`
          : "not in view",
      ].join(", ")
    })
  )
}

/** Waits for the linked question to be open, highlighted and just below the header. */
async function expectLinkedShown(faq: Page, step: string): Promise<void> {
  const wanted = `open, highlighted, in view at ${HEADER_HEIGHT}`
  let seen: string[] = []
  const shown = await poll(async () => {
    seen = await questions(faq)
    return seen[1] === wanted && seen[0].startsWith("closed, plain") &&
      seen[2].startsWith("closed, plain")
  }, 5000)
  if (!shown) {
    throw new Error(
      `${step}: expected only the second question "${wanted}", got ${seen.join(" | ")}`,
    )
  }
}

/**
 * Waits for the focused question to be painted right: a square 2 px outline just inside its row,
 * and the ground, the page or the highlight, in one piece from 8 px left of the text to 8 px right
 * of it. Reads a screenshot in columns 4, 8 and 9 px outside the text, from the row's top down to
 * the answer's end, as runs such as `outline 2, highlight 52`.
 */
async function expectOutlineInRow(
  faq: Page,
  index: number,
  ground: "page" | "highlight",
  step: string,
): Promise<void> {
  let seen = { got: "", wanted: "" }
  const right = await poll(async () => {
    const png = (await faq.screenshot()).toString("base64")
    seen = await faq.locator("details").nth(index).evaluate(async (details, { png, ground }) => {
      const image = new Image()
      image.src = "data:image/png;base64," + png
      await image.decode()
      const canvas = document.createElement("canvas")
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext("2d", { willReadFrequently: true })!
      context.drawImage(image, 0, 0)
      const pixel = (x: number, y: number) => context.getImageData(x, y, 1, 1).data.join()

      const text = document.querySelector("main > p")!.getBoundingClientRect()
      const [row, answer] = [...details.children].map((part) => part.getBoundingClientRect())
      // A closed question's answer still reports a height, though none of it is drawn.
      const shown = (details as HTMLDetailsElement).open ? answer.height : 0
      const names = new Map([
        [pixel(text.left - 4, row.top + 8), "highlight"],
        [pixel(text.left - 8, row.top), "outline"],
        [pixel(0, row.top), "page"],
      ])
      const column = (x: number) => {
        const runs: [string, number][] = []
        for (let y = row.top; y < row.top + row.height + shown; y++) {
          const name = names.get(pixel(x, y)) ?? "another colour"
          if (runs.at(-1)?.[0] === name) runs.at(-1)![1]++
          else runs.push([name, 1])
        }
        return runs.map((run) => run.join(" ")).join(", ")
      }
      const below = shown > 0 ? `, ${ground} ${shown}` : ""
      const wanted = [
        `outline 2, ${ground} ${row.height - 4}, outline 2${below}`,
        `outline ${row.height}${below}`,
        `page ${row.height + shown}`,
      ]
      const sides = [(d: number) => text.left - d, (d: number) => text.right - 1 + d]
      return {
        got: sides.map((side) => [4, 8, 9].map((d) => column(side(d))).join(" | ")).join(" || "),
        wanted: [wanted, wanted].map((side) => side.join(" | ")).join(" || "),
      }
    }, { png, ground })
    return seen.got === seen.wanted
  }, 5000)
  if (!right) throw new Error(`${step}: expected ${seen.wanted}, got ${seen.got}`)
}

export const specs: readonly Spec[] = [
  ...[false, true].flatMap((scripts): Spec[] => {
    const mode = `scripts ${scripts ? "on" : "off"}`
    return [
      {
        name: `FaqList: a page opened at a question's link shows it open, highlighted and below ` +
          `the header, ${mode}`,
        pageId: "ui",
        run: (page) =>
          onFaqPage(
            page,
            { scripts, fragment: "#linked" },
            (faq) => expectLinkedShown(faq, "opened at the link"),
          ),
      },
      {
        name: `FaqList: a click on a question's link opens it, keeps it open when it already is, ` +
          `and reopens it, ${mode}`,
        pageId: "ui",
        run: (page) =>
          onFaqPage(page, { scripts }, async (faq) => {
            const link = faq.getByRole("link", { name: "Go to the question" })
            const summary = faq.locator("summary").nth(1)
            await link.click()
            await expectLinkedShown(faq, "first click")
            await summary.click()
            await faq.locator("details:not([open])").nth(2).waitFor()
            await link.click()
            await expectLinkedShown(faq, "click after closing by hand")
            await faq.goto(faq.url().split("#")[0])
            await summary.click()
            await faq.locator("details[open]").waitFor()
            await link.click()
            await expectLinkedShown(faq, "click after opening by hand")
          }),
      },
    ]
  }),
  {
    name: "FaqList: a link to a question in a named group closes the one that was open",
    pageId: "ui",
    run: (page) =>
      onFaqPage(page, { name: "faq" }, async (faq) => {
        await faq.locator("summary").first().click()
        await faq.locator("details[open]").waitFor()
        await faq.getByRole("link", { name: "Go to the question" }).click()
        await expectLinkedShown(faq, "click with another question open")
      }),
  },
  {
    name: "FaqList: every question starts closed with no fragment or an unknown one",
    pageId: "ui",
    run: async (page) => {
      for (const fragment of ["", "#unknown"]) {
        await onFaqPage(page, { fragment }, async (faq) => {
          const seen = await questions(faq)
          if (seen.length !== 3 || !seen.every((one) => one.startsWith("closed, plain"))) {
            throw new Error(
              `at "${fragment}": expected all closed and plain, got ${seen.join(" | ")}`,
            )
          }
        })
      }
    },
  },
  {
    name: "FaqList: a link to an element inside an answer opens and highlights its question",
    pageId: "ui",
    run: (page) =>
      onFaqPage(page, {}, async (faq) => {
        await faq.getByRole("link", { name: "Go inside the answer" }).click()
        let seen: string[] = []
        const shown = await poll(async () => {
          seen = await questions(faq)
          return seen[1].startsWith("open, highlighted") && seen[0].startsWith("closed, plain") &&
            seen[2].startsWith("closed, plain")
        }, 5000)
        if (!shown) {
          throw new Error(`expected only the second question highlighted, got ${seen.join(" | ")}`)
        }
      }),
  },
  {
    name: "FaqList: in a list inside another open details, a link highlights only its own question",
    pageId: "ui",
    run: (page) =>
      onFaqPage(page, {}, async (faq) => {
        await faq.locator("main").evaluate((main) => {
          const outer = document.createElement("details")
          outer.open = true
          outer.append(main.lastElementChild!)
          main.append(outer)
        })
        await faq.getByRole("link", { name: "Go to the question" }).click()
        await faq.locator("details details[open]").waitFor()
        const plain = await faq.locator("details details > summary").evaluateAll((rows) =>
          rows.map((row) => getComputedStyle(row).backgroundColor === "rgba(0, 0, 0, 0)")
        )
        if (plain.join() !== "true,false,true") {
          throw new Error(`expected only the second row highlighted, got plain: ${plain.join()}`)
        }
      }),
  },
  ...(["light", "dark"] as const).map((palette): Spec => ({
    name: `FaqList: the focus outline stays inside the row, clear of the answer and the header, ` +
      `and the highlight reaches 8 px past the text, ${palette}`,
    pageId: "ui",
    run: async (page) => {
      for (const width of [390, 1440]) {
        await onFaqPage(page, { palette, width }, async (faq) => {
          await faq.getByRole("link", { name: "Go inside the answer" }).focus()
          await faq.keyboard.press("Tab")
          await expectOutlineInRow(faq, 0, "page", `closed at ${width} px`)
          await faq.keyboard.press("Enter")
          await faq.locator("details[open]").waitFor()
          await expectOutlineInRow(faq, 0, "page", `open at ${width} px`)
          await faq.getByRole("link", { name: "Go to the question" }).click()
          await faq.locator("details[open]").nth(1).waitFor()
          await faq.keyboard.press("Shift+Tab")
          await expectOutlineInRow(faq, 1, "highlight", `linked at ${width} px`)
          const top = await faq.locator("details").nth(1).evaluate((details) =>
            details.getBoundingClientRect().top
          )
          if (top !== HEADER_HEIGHT) {
            throw new Error(
              `linked at ${width} px: the row's top is at ${top}, not below the header`,
            )
          }
        })
      }
    },
  })),
  {
    name: "FaqList: questions, answers and dividers line up with the text around the list, and a " +
      "390 px page does not scroll sideways",
    pageId: "ui",
    run: (page) =>
      onFaqPage(page, { fragment: "#linked" }, async (faq) => {
        const edges = await faq.evaluate(() => {
          const box = (selector: string) =>
            document.querySelector(selector)!.getBoundingClientRect()
          const list = box("details[open]")
          const root = document.documentElement
          return {
            left: [list.left, box("details[open] h3").left, box("#inside").left],
            right: [list.right, box("details[open] svg").right, box("#inside").right],
            text: [box("main > p").left, box("main > p").right],
            overflow: root.scrollWidth - root.clientWidth,
          }
        })
        const [left, right] = edges.text
        if (
          edges.overflow > 0 || edges.left.some((x) => x !== left) ||
          edges.right.some((x) => x !== right)
        ) {
          throw new Error(
            `expected every edge at ${left} or ${right} and no overflow: ${JSON.stringify(edges)}`,
          )
        }
      }),
  },
  ...(["light", "dark", "ink"] as const).map((palette): Spec => ({
    name: `FaqList: axe finds no violation in the question a link opened, ${palette}`,
    pageId: "ui",
    colorScheme: palette === "light" ? "light" : "dark",
    run: async (page) => {
      if (palette === "ink") {
        await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
        await page.locator(`html.dark[data-theme="ink"]`).waitFor({ state: "attached" })
      }
      await page.evaluate(() => location.hash = "faq-export")
      const card = page.locator("#demo-FaqList")
      if (!await poll(async () => await card.locator("details[open]").count() === 1, 5000)) {
        throw new Error("the guide's linked question did not open")
      }
      return await axeCleanIn(page, "#demo-FaqList")
    },
  })),
]
