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
    answer: "Linked answer.",
    id: "linked",
  },
  { question: "Question without an id", answer: "Last answer." },
]

/**
 * Opens a 390 px page of its own at `fragment`, with a server-rendered `FaqList` below the fold and
 * a sticky header holding a link to the second question. The guide routes by the fragment, so a
 * fresh load of the guide at a question's id lands on another page.
 */
async function onFaqPage(
  page: Page,
  { scripts = false, fragment = "", name }: {
    scripts?: boolean
    fragment?: string
    name?: string
  },
  use: (faq: Page) => Promise<void>,
): Promise<void> {
  const sheets = await page.locator(`link[rel="stylesheet"]`).evaluateAll((links) =>
    links.map((link) => `<link rel="stylesheet" href="${(link as HTMLLinkElement).href}">`)
  )
  if (sheets.length === 0) throw new Error("the guide links no stylesheet")
  const html = `<!doctype html><html lang="en"><head><title>FAQ</title>${sheets.join("")}</head>
    <body><header style="position: sticky; top: 0; z-index: 1; height: ${HEADER_HEIGHT}px">
    <a href="#linked">Go to the question</a></header><div style="height: 1500px"></div>
    ${render(h(FaqList, { items: ITEMS, name }))}<div style="height: 2000px"></div></body></html>`
  const browser = page.context().browser()
  if (browser === null) throw new Error("the page has no browser")
  const context = await browser.newContext({
    javaScriptEnabled: scripts,
    viewport: { width: 390, height: 800 },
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
      return [
        (details as HTMLDetailsElement).open ? "open" : "closed",
        getComputedStyle(details).backgroundColor === "rgba(0, 0, 0, 0)" ? "plain" : "highlighted",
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
    name: "FaqList: every question starts closed and plain with no fragment or an unknown one",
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
  ...(["light", "dark", "ink"] as const).map((palette): Spec => ({
    name: `FaqList: axe finds no violation in the open, highlighted question, ${palette}`,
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
