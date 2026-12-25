/**
 * Playwright specs for the runner's first navigation and the site's generated text files.
 * The build joins `llms/<package>.txt` and the package READMEs into `llms.txt` and
 * `llms-full.txt`. Fetch both relative to the page's base and check their bodies because the
 * catalogue's `index.html` also answers a wrong path with a 200 on some hosts.
 */
import type { Page } from "playwright-core"
import type { Spec } from "./runner.ts"
import { beforeAndAfterHydration } from "./ui/shared.ts"

/** What the site answered for one file. */
interface Served {
  status: number
  type: string
  text: string
}

/** Fetches a file next to the page, from inside the page. */
function read(page: Page, name: string): Promise<Served> {
  return page.evaluate(async (file) => {
    const response = await fetch(new URL(file, document.baseURI))
    return {
      status: response.status,
      type: response.headers.get("content-type") ?? "",
      text: await response.text(),
    }
  }, name)
}

/** Throws unless the file was served as plain text; returns what the check prints. */
function plainText(name: string, served: Served): string {
  const found = `${served.status} ${served.type}, ${served.text.length} characters`
  if (served.status !== 200 || !served.type.startsWith("text/plain")) {
    throw new Error(`${name} is not served as plain text: ${found}`)
  }
  return found
}

export const specs: readonly Spec[] = [
  {
    name:
      "the site serves llms.txt at its root, as plain text with one tab-separated line per export",
    pageId: "overview",
    run: async (page) => {
      const llms = await read(page, "llms.txt")
      const found = plainText("llms.txt", llms)
      if (
        !/^# preact-components \d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?: the exports of the @spy4x\/preact-\* packages/
          .test(llms.text)
      ) {
        throw new Error(`llms.txt starts with "${llms.text.slice(0, 80)}"`)
      }
      if (
        !llms.text.includes("NO_COLOR=1 deno doc --minimum-dependency-age=0 --filter <Name>")
      ) {
        throw new Error("llms.txt has no deno doc Signature line")
      }
      if (!llms.text.includes("\nBadge\tcomponent\t@spy4x/preact-ui\t")) {
        throw new Error(`llms.txt has no line "Badge<tab>component<tab>@spy4x/preact-ui<tab>"`)
      }
      return found
    },
  },
  {
    name: "the site serves llms-full.txt at its root, with the package READMEs after the header",
    pageId: "overview",
    run: async (page) => {
      const full = await read(page, "llms-full.txt")
      const found = plainText("llms-full.txt", full)
      if (!full.text.startsWith("# preact-components")) {
        throw new Error(`llms-full.txt starts with "${full.text.slice(0, 80)}"`)
      }
      if (!full.text.includes("## Components")) {
        throw new Error(`llms-full.txt has no "## Components" section of a package README`)
      }
      const llms = await read(page, "llms.txt")
      if (full.text.length <= llms.text.length) {
        throw new Error(`llms-full.txt (${full.text.length}) is not longer than llms.txt`)
      }
      return found
    },
  },
  {
    name: "The runner hides the all-pages shell on its first load, and a reload shows the guide",
    pageId: "overview",
    run: async (page) => {
      // Recreate the served shell without its thousands of descendants.
      const laidOut = await page.locator('[data-guide-page="overview"]').evaluate((guide) => {
        const shell = guide.cloneNode(false) as HTMLElement
        shell.dataset.guidePage = "all"
        guide.before(shell)
        const boxes = shell.getClientRects().length
        shell.remove()
        return boxes > 0
      })
      if (laidOut) throw new Error("The initial all-pages shell still has a layout box")
      const { before, after } = await beforeAndAfterHydration(
        page,
        () => page.locator("[data-guide-page]").isVisible(),
      )
      if (!before || !after) throw new Error("The runner hid the guide on a spec's reload")
    },
  },
]
