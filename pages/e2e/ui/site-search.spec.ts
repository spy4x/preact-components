import { AxeBuilder } from "@axe-core/playwright"
import { createIndex } from "@spy4x/search"
import type { ConsoleMessage, Page } from "playwright-core"
import { hold, poll } from "../../checks/harness.ts"
import { FAVICON } from "../../src/site.ts"
import { abortedResource, type Spec } from "../runner.ts"
import { siteSearchDemoEntries } from "../../../ui-guide/sections/site-search-entries.ts"
import { SITE_SEARCH_BUSY_EVENT, SITE_SEARCH_OPEN_EVENT } from "../../../ui/site-search.tsx"

/** The pretend site's index, as `pages/build.ts` writes it. */
const INDEX = "**/site-search-demo/search.json"

function indexFailure(message: ConsoleMessage): boolean {
  return message.args().length === 0 && message.location().url.endsWith(INDEX.slice(2)) &&
    message.text().startsWith("Failed to load resource: the server responded with a status of 500")
}

/**
 * A `SiteSearch` on its card: its trigger, its dialog, and the note that shows what `onSearched`
 * heard.
 *
 * @param page The guide's UI page.
 * @param e2e The instance's `dataE2E`: `"site-search"`, the field with a `fallback`, by default, or
 * `"site-search-icon"`, the icon without one.
 */
function siteSearch(page: Page, e2e = "site-search") {
  const card = page.locator("#demo-SiteSearch")
  const dialog = page.locator(`dialog[data-e2e="${e2e}"]`)
  const note = (name: string) => card.locator(`[data-e2e="site-search-${name}"]`)
  return {
    card,
    dialog,
    field: dialog.getByRole("combobox"),
    trigger: card.locator(`[data-e2e="${e2e}-open"]`),
    options: dialog.getByRole("option"),
    status: dialog.locator(`[data-e2e="${e2e}-status"]`),
    /** Waits until the status line shows `text` where a sighted reader sees it. */
    shows: (text: string) =>
      dialog.locator(`[data-e2e="${e2e}-status"]:not(.sr-only)`).filter({ hasText: text })
        .waitFor(),
    /** Waits until `onSearched` has been called exactly `count` times. */
    sessionsAre: (count: number) =>
      note("sessions").filter({ hasText: new RegExp(`^${count}$`) }).waitFor(),
    /** The last `onSearched` event. */
    last: async () => JSON.parse(await note("last").textContent() ?? "null"),
  }
}

/** The chunk `deno bundle` splits `SiteSearch`'s palette into: it loads on the first interaction. */
const PALETTE_CHUNK = "**/assets/site-search-palette-*.js"

function paletteFailure(message: ConsoleMessage): boolean {
  return abortedResource(message, /\/assets\/site-search-palette-[^/]+\.js$/)
}

/** The guide has no search results page. Serve only the exact destination under test. */
async function serveSearchPage(page: Page, path: string) {
  const destination = new URL(path, page.url()).href
  const matches = (url: URL) => url.href === destination
  const body = `<!doctype html><link rel="icon" href="${FAVICON}"><title>Search</title>`
  await page.route(
    matches,
    (route) => route.fulfill({ status: 200, contentType: "text/html", body }),
  )
  return matches
}

/**
 * Holds every request for the palette's chunk until `release` is called, so a spec acts while the
 * palette has not loaded. `requested` settles when the first request arrives; `release(true)`
 * fails the held requests instead of serving them.
 */
async function holdPalette(page: Page) {
  let release: (fail?: boolean) => void = () => {}
  const released = new Promise<boolean>((resolve) => release = (fail = false) => resolve(fail))
  let arrived = () => {}
  const requested = new Promise<void>((resolve) => arrived = resolve)
  await page.route(PALETTE_CHUNK, async (route) => {
    arrived()
    await (await released ? route.abort() : route.continue())
  })
  return { requested, release }
}

/** The card's own hotkey: the guide's header search owns `/` and Ctrl+K on this page. */
const CARD_HOTKEY = "ControlOrMeta+Shift+F"

/**
 * Records, in the page, whether each keydown that reaches `document` in the bubble phase was taken
 * from the page; `taken` reads the list.
 */
async function watchKeys(page: Page) {
  await page.evaluate(() => {
    const seen: boolean[] = []
    Object.assign(globalThis, { keysTaken: seen })
    document.addEventListener("keydown", (event) => seen.push(event.defaultPrevented))
  })
  return {
    taken: () => page.evaluate(() => (globalThis as unknown as { keysTaken: boolean[] }).keysTaken),
  }
}

/**
 * The ways to open the field trigger's palette, each tried before its chunk has loaded: what to
 * do, and the query the field must hold once it opens (`""` for an opening without typing).
 */
const EARLY_OPENERS: readonly {
  name: string
  open: (page: Page, trigger: ReturnType<typeof siteSearch>["trigger"]) => Promise<void>
  query: string
}[] = [
  { name: "a click", open: (_, trigger) => trigger.click(), query: "" },
  {
    // The keys land on the focused trigger: each is kept once, not by both listeners.
    name: "a click, then typing at once",
    open: async (page, trigger) => {
      await trigger.click()
      await page.keyboard.type("pa")
    },
    query: "pa",
  },
  { name: "its hotkey", open: (page) => page.keyboard.press(CARD_HOTKEY), query: "" },
  {
    // Focus stays on the page after a hotkey, so the keys reach no trigger (#1456).
    name: "its hotkey, then typing at once on the page",
    open: async (page) => {
      await page.keyboard.press(CARD_HOTKEY)
      await page.keyboard.type("stripe docs")
    },
    query: "stripe docs",
  },
  {
    name: "its hotkey, then typing with chords and lone modifiers between the keys",
    open: async (page) => {
      await page.keyboard.press(CARD_HOTKEY)
      await page.keyboard.type("str")
      await page.keyboard.press("Shift")
      await page.keyboard.press("Control+b")
      await page.keyboard.press("Alt+x")
      await page.keyboard.type("ipe")
    },
    query: "stripe",
  },
  {
    name: "Enter on the focused trigger",
    open: async (page, trigger) => {
      await trigger.focus()
      await page.keyboard.press("Enter")
    },
    query: "",
  },
  {
    name: "typing on the focused trigger",
    open: async (page, trigger) => {
      await trigger.focus()
      await page.keyboard.type("pa")
    },
    query: "pa",
  },
]

/**
 * Throws with every violation axe finds inside `selector`, with `label-content-name-mismatch` on:
 * it is off by default as experimental, and a full-page scan with it on reported the trigger and
 * the rows (#2019).
 */
async function scan(page: Page, selector: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .options({ rules: { "label-content-name-mismatch": { enabled: true } } })
    .include(selector).analyze()
  if (violations.length > 0) {
    throw new Error(
      violations.map(({ id, nodes }) =>
        `${id}: ${nodes.map((node) => node.target.join(" ")).join(", ")}`
      ).join(" | "),
    )
  }
}

export const specs: readonly Spec[] = [
  ...EARLY_OPENERS.map(({ name, open, query }): Spec => ({
    name: `SiteSearch: ${name} before the palette has loaded opens it once loaded, with focus ` +
      `in its field${query === "" ? "" : ` holding "${query}"`}, and Escape gives focus back`,
    pageId: "ui",
    run: async (page) => {
      const search = siteSearch(page)
      const held = await holdPalette(page)
      const trigger = page.locator(`button[data-e2e="site-search-open"]`)
      await trigger.scrollIntoViewIfNeeded()
      await open(page, trigger)
      await held.requested
      if (await search.dialog.isVisible()) throw new Error("the palette opened before it loaded")
      held.release()
      await search.field.and(page.locator(":focus")).waitFor()
      const typed = await search.field.inputValue()
      if (typed !== query) throw new Error(`the field holds "${typed}", not "${query}"`)
      await page.keyboard.press("Escape")
      await search.dialog.waitFor({ state: "hidden" })
      await trigger.and(page.locator(":focus")).waitFor()
    },
  })),
  // The palette binds its `open` while it renders, and the effect that opens it with the kept keys
  // runs only after the next frame: a key landing in between lost the keys before it (#1563).
  ...[0, 1, 3].map((before): Spec => ({
    name: `SiteSearch: "stripe" typed after its hotkey keeps every letter when the palette loads ` +
      `after ${before} of them and the next key lands before the palette's opening effect runs`,
    pageId: "ui",
    run: async (page) => {
      const search = siteSearch(page)
      const held = await holdPalette(page)
      await page.locator(`button[data-e2e="site-search-open"]`).scrollIntoViewIfNeeded()
      await page.keyboard.press(CARD_HOTKEY)
      await held.requested
      await page.keyboard.type("stripe".slice(0, before))
      // A paused clock holds back the frame, and with it the effect, once the palette has rendered.
      await page.clock.install()
      await page.clock.pauseAt(Date.now() + 60_000)
      try {
        held.release()
        await search.dialog.waitFor({ state: "attached" })
        await page.keyboard.press("stripe"[before])
      } finally {
        await page.clock.resume()
      }
      await search.field.and(page.locator(":focus")).waitFor()
      await page.keyboard.type("stripe".slice(before + 1))
      const typed = await search.field.inputValue()
      if (typed !== "stripe") throw new Error(`the field holds "${typed}", not "stripe"`)
    },
  })),
  {
    name: "SiteSearch: openSiteSearch before the palette has loaded opens it once loaded, with " +
      "the query in its field and its results listed",
    pageId: "ui",
    run: async (page) => {
      const search = siteSearch(page)
      const held = await holdPalette(page)
      const button = page.locator(`[data-e2e="site-search-pricing"]`)
      await button.scrollIntoViewIfNeeded()
      await button.click()
      await held.requested
      if (await search.dialog.isVisible()) throw new Error("the palette opened before it loaded")
      held.release()
      await search.field.and(page.locator(":focus")).waitFor()
      const typed = await search.field.inputValue()
      if (typed !== "pricing") throw new Error(`the field holds "${typed}", not "pricing"`)
      await search.options.filter({ hasText: "Pricing table" }).waitFor()
    },
  },
  {
    name: "SiteSearch: openSiteSearch with both palettes loaded opens only the first, at once, " +
      "with the query in its field",
    pageId: "ui",
    run: async (page) => {
      const field = siteSearch(page)
      const icon = siteSearch(page, "site-search-icon")
      await field.trigger.scrollIntoViewIfNeeded()
      await field.trigger.hover()
      await icon.trigger.hover()
      await field.dialog.waitFor({ state: "attached" })
      await icon.dialog.waitFor({ state: "attached" })
      await page.locator(`[data-e2e="site-search-pricing"]`).click()
      // Both openings, when both took the event, happen inside the click's own handler.
      const open = (dialog: typeof field.dialog) =>
        dialog.evaluate((element) => (element as HTMLDialogElement).open)
      if (!await open(field.dialog)) throw new Error("the field's palette did not open at once")
      if (await open(icon.dialog)) throw new Error("the icon's palette opened too")
      const typed = await field.field.inputValue()
      if (typed !== "pricing") throw new Error(`the field holds "${typed}", not "pricing"`)
      await field.options.filter({ hasText: "Pricing table" }).waitFor()
    },
  },
  {
    // #2019: focus went to the header trigger, and the reader lost their place in the page.
    name: "SiteSearch: Escape after a button elsewhere on the page opened it with openSiteSearch " +
      "gives focus back to that button, not to the trigger",
    pageId: "ui",
    run: async (page) => {
      const search = siteSearch(page)
      const button = page.locator(`[data-e2e="site-search-pricing"]`)
      await button.scrollIntoViewIfNeeded()
      await search.trigger.waitFor()
      await button.focus()
      await page.keyboard.press("Enter")
      await search.field.and(page.locator(":focus")).waitFor()
      await page.keyboard.press("Escape")
      await search.dialog.waitFor({ state: "hidden" })
      await button.and(page.locator(":focus")).waitFor()
    },
  },
  {
    name: "SiteSearch: openSiteSearch while an opening waits with keys typed replaces them with " +
      "its query",
    pageId: "ui",
    run: async (page) => {
      const search = siteSearch(page)
      const held = await holdPalette(page)
      const button = page.locator(`[data-e2e="site-search-pricing"]`)
      await button.scrollIntoViewIfNeeded()
      await page.keyboard.press(CARD_HOTKEY)
      await held.requested
      await page.keyboard.type("xy")
      await button.click()
      held.release()
      await search.field.and(page.locator(":focus")).waitFor()
      const typed = await search.field.inputValue()
      if (typed !== "pricing") throw new Error(`the field holds "${typed}", not "pricing"`)
    },
  },
  {
    name: "SiteSearch: the open event with an empty query opens an empty field, and once the " +
      "SiteSearch has left the page nothing takes the event",
    pageId: "ui",
    run: async (page) => {
      const search = siteSearch(page)
      await search.trigger.scrollIntoViewIfNeeded()
      const dispatch = () =>
        page.evaluate(
          (type) =>
            !document.dispatchEvent(new CustomEvent(type, { cancelable: true, detail: "" })),
          SITE_SEARCH_OPEN_EVENT,
        )
      if (!await dispatch()) throw new Error("no SiteSearch took the event")
      await search.field.and(page.locator(":focus")).waitFor()
      const typed = await search.field.inputValue()
      if (typed !== "") throw new Error(`the field holds "${typed}", not ""`)
      await page.keyboard.press("Escape")
      await search.dialog.waitFor({ state: "hidden" })
      await page.evaluate(() => location.hash = "#/")
      await search.card.waitFor({ state: "detached" })
      if (await dispatch()) throw new Error("a SiteSearch that left the page took the event")
    },
  },
  {
    // Chromium keeps a failed module fetch for the page's life, so a second `import()` of the
    // chunk fails at once without a request (seen while writing this spec): a trigger that only
    // retried would be dead. The opening goes to the search page instead.
    name:
      "SiteSearch: after its palette failed to load on hover, a key typed on the trigger goes " +
      "to the search page with that key as the query",
    expectedConsoleError: paletteFailure,
    pageId: "ui",
    run: async (page) => {
      await page.route(PALETTE_CHUNK, (route) => route.abort())
      const trigger = page.locator(`button[data-e2e="site-search-open"]`)
      await trigger.scrollIntoViewIfNeeded()
      const failed = page.waitForEvent(
        "requestfailed",
        (request) => request.url().includes("/site-search-palette-"),
      )
      await trigger.hover()
      await failed
      await trigger.focus()
      const destination = await serveSearchPage(page, "/search?q=p")
      await page.keyboard.press("p")
      await page.waitForURL(destination, { waitUntil: "commit" })
    },
  },
  {
    name: "SiteSearch: after its palette failed to load, a click on a trigger given its own " +
      "searchPage goes to that page",
    expectedConsoleError: paletteFailure,
    pageId: "ui",
    run: async (page) => {
      await page.route(PALETTE_CHUNK, (route) => route.abort())
      const trigger = page.locator(`button[data-e2e="site-search-icon-open"]`)
      await trigger.scrollIntoViewIfNeeded()
      const failed = page.waitForEvent(
        "requestfailed",
        (request) => request.url().includes("/site-search-palette-"),
      )
      await trigger.hover()
      await failed
      const destination = await serveSearchPage(page, "/de/search?q=")
      await trigger.click()
      await page.waitForURL(destination, { waitUntil: "commit" })
    },
  },
  {
    name: "SiteSearch: when its palette fails to load after its hotkey, the keys typed on the " +
      "page meanwhile go to the search page as the query",
    expectedConsoleError: paletteFailure,
    pageId: "ui",
    run: async (page) => {
      const held = await holdPalette(page)
      // The hotkey listens once the card has rendered, which a slow machine does after the load.
      await page.locator(`button[data-e2e="site-search-open"]`).scrollIntoViewIfNeeded()
      await page.keyboard.press(CARD_HOTKEY)
      await held.requested
      await page.keyboard.type("pa")
      const destination = await serveSearchPage(page, "/search?q=pa")
      held.release(true)
      await page.waitForURL(destination, { waitUntil: "commit" })
    },
  },
  {
    name: "SiteSearch: while its palette loads without an opening, keys typed on the page stay " +
      "the page's, and the palette opened next holds none of them",
    pageId: "ui",
    run: async (page) => {
      const search = siteSearch(page)
      const held = await holdPalette(page)
      const trigger = page.locator(`button[data-e2e="site-search-open"]`)
      await trigger.scrollIntoViewIfNeeded()
      const keys = await watchKeys(page)
      await trigger.hover()
      await held.requested
      await page.mouse.move(0, 0)
      await page.keyboard.type("xy")
      const taken = await keys.taken()
      if (taken.length !== 2 || taken.some(Boolean)) {
        throw new Error(`the page's keys were taken: ${JSON.stringify(taken)}`)
      }
      held.release()
      await trigger.click()
      await search.field.and(page.locator(":focus")).waitFor()
      const typed = await search.field.inputValue()
      if (typed !== "") throw new Error(`the field holds "${typed}", not ""`)
    },
  },
  {
    name: "SiteSearch: once its palette has opened and closed, keys typed on the page stay the " +
      "page's",
    pageId: "ui",
    run: async (page) => {
      const search = siteSearch(page)
      const trigger = page.locator(`button[data-e2e="site-search-open"]`)
      await trigger.scrollIntoViewIfNeeded()
      await page.keyboard.press(CARD_HOTKEY)
      await search.field.and(page.locator(":focus")).waitFor()
      await page.keyboard.press("Escape")
      await search.dialog.waitFor({ state: "hidden" })
      await page.locator("body").evaluate((body) => {
        ;(document.activeElement as HTMLElement | null)?.blur()
        body.focus()
      })
      const keys = await watchKeys(page)
      await page.keyboard.type("xy")
      const taken = await keys.taken()
      if (taken.length !== 2 || taken.some(Boolean)) {
        throw new Error(`the page's keys were taken: ${JSON.stringify(taken)}`)
      }
      if (await search.dialog.isVisible()) throw new Error("typing on the page opened the palette")
    },
  },
  {
    name: "SiteSearch: a 500 from the index shows the error, and the next keystroke fetches it " +
      "again and lists results",
    expectedConsoleError: indexFailure,
    pageId: "ui",
    run: async (page) => {
      let failing = true
      let requests = 0
      await page.route(INDEX, (route) => {
        requests++
        return failing ? route.fulfill({ status: 500, body: "down" }) : route.continue()
      })
      const search = siteSearch(page)
      await search.trigger.click()
      await search.field.and(page.locator(":focus")).waitFor()
      await page.keyboard.type("p")
      await search.shows("Search couldn't load. Check your connection and type again.")
      // In the danger colour, so it does not look like "Nothing for …".
      const tone = await search.status.getAttribute("class")
      if (!tone?.split(" ").includes("text-danger")) {
        throw new Error(`the error is styled "${tone}", not text-danger`)
      }
      const failed = requests
      failing = false
      await page.keyboard.type("alette")
      await search.options.filter({ hasText: "Command palette" }).waitFor()
      if (requests <= failed) throw new Error(`no fetch after the failure: ${requests} in all`)
      return `${failed} failed fetches, then ${requests - failed} more`
    },
  },
  {
    name:
      "SiteSearch: while the index fails, moving the pointer or focus inside the open palette " +
      "fetches it no more, and the next keystroke does",
    expectedConsoleError: indexFailure,
    pageId: "ui",
    run: async (page) => {
      let requests = 0
      await page.route(INDEX, (route) => {
        requests++
        return route.fulfill({ status: 500, body: "down" })
      })
      const search = siteSearch(page)
      await search.trigger.click()
      await search.field.and(page.locator(":focus")).waitFor()
      await page.keyboard.type("p")
      await search.shows("Search couldn't load. Check your connection and type again.")
      const before = requests
      const box = await search.dialog.boundingBox()
      if (box === null) throw new Error("the dialog has no box")
      for (let step = 1; step <= 8; step++) {
        await page.mouse.move(box.x + box.width * step / 9, box.y + box.height * step / 9)
      }
      await search.dialog.locator(`[data-e2e="site-search-close"]`).focus()
      await search.field.focus()
      // Long enough for a fetch started by those moves to reach the route.
      await hold(300)
      if (requests !== before) {
        throw new Error(`moving inside the palette fetched ${requests - before} more times`)
      }
      await page.keyboard.type("a")
      if (!await poll(() => Promise.resolve(requests !== before), 5_000)) {
        throw new Error("the keystroke after the failure fetched nothing")
      }
      return `${before} fetches before the moves, none during them, ${requests - before} after`
    },
  },
  {
    name: "SiteSearch: a same-page result whose hash is not valid percent-encoding focuses its " +
      "heading, and two entries for one page list as two rows with distinct ids",
    pageId: "ui",
    run: async (page) => {
      const entries = [
        { label: "Percent heading", href: "#100%" },
        { label: "Twin page one", href: "#demo-Tabs" },
        { label: "Twin page two", href: "#demo-Tabs" },
      ]
      await page.route(
        INDEX,
        (route) =>
          route.fulfill({
            contentType: "application/json",
            body: JSON.stringify(createIndex(entries)),
          }),
      )
      const errors: string[] = []
      page.on("pageerror", (error) => errors.push(error.message))
      await page.evaluate(() => {
        const heading = document.createElement("h2")
        heading.id = "100%"
        heading.textContent = "One hundred per cent"
        document.querySelector("#demo-SiteSearch")?.append(heading)
      })
      const search = siteSearch(page)
      await search.trigger.click()
      await search.field.fill("twin")
      await search.options.nth(1).waitFor()
      const ids = await search.options.evaluateAll((rows) => rows.map((row) => row.id))
      if (ids.length !== 2 || ids[0] === ids[1]) {
        throw new Error(`the two rows for one page have ids ${JSON.stringify(ids)}`)
      }
      await search.field.fill("percent")
      await search.options.filter({ hasText: "Percent heading" }).waitFor()
      await page.keyboard.press("Enter")
      await search.dialog.waitFor({ state: "hidden" })
      await page.locator(`[id="100%"]:focus`).waitFor()
      if (errors.length > 0) throw new Error(`the page threw: ${errors.join("; ")}`)
      return `row ids ${JSON.stringify(ids)}`
    },
  },
  {
    name: "SiteSearch never lists an entry whose link is javascript:, and lists a mailto: one",
    pageId: "ui",
    run: async (page) => {
      const search = siteSearch(page)
      await search.trigger.click()
      await search.field.fill("contact")
      await search.options.filter({ hasText: "Email the maintainer" }).waitFor()
      await search.field.fill("tricky")
      await search.options.filter({ hasText: "Browse every component" }).waitFor()
      const listed = await search.options.count()
      if (listed !== 1) throw new Error(`"tricky" lists ${listed} rows, not only the fallback`)
    },
  },
  {
    name: "SiteSearch: a query that finds nothing lists the fallback, choosing it runs it, and " +
      "onSearched reports no results",
    pageId: "ui",
    run: async (page) => {
      const search = siteSearch(page)
      await search.trigger.click()
      await search.field.fill("qqxqq")
      await search.options.filter({ hasText: "Browse every component" }).waitFor()
      // A screen reader hears that nothing matched, not "1 result" for the fallback row.
      await search.dialog.locator(`[data-e2e="site-search-count"]`)
        .filter({ hasText: "Nothing for “qqxqq”" }).waitFor()
      await page.keyboard.press("Enter")
      await search.dialog.waitFor({ state: "hidden" })
      await page.locator(`[data-e2e="site-search-ran"]`).filter({
        hasText: "Browse every component",
      })
        .waitFor()
      await search.sessionsAre(1)
      const heard = await search.last()
      const wanted = { query: "qqxqq", results: 0, chosenPosition: 1, chosenKind: "command" }
      if (JSON.stringify(heard) !== JSON.stringify(wanted)) {
        throw new Error(`onSearched heard ${JSON.stringify(heard)}`)
      }
    },
  },
  {
    name: "SiteSearch: a query that matches a command lists that command, not the fallback",
    pageId: "ui",
    run: async (page) => {
      const search = siteSearch(page)
      await search.trigger.click()
      await search.field.fill("hello")
      await search.options.filter({ hasText: "Say hello" }).waitFor()
      const fallback = await search.options.filter({ hasText: "Browse every component" }).count()
      if (fallback !== 0) throw new Error("the fallback shows beside a matching command")
    },
  },
  {
    name: "SiteSearch without a fallback says only that nothing matched",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1280, height: 800 })
      const search = siteSearch(page, "site-search-icon")
      await search.trigger.scrollIntoViewIfNeeded()
      await search.trigger.click()
      await search.field.fill("qqxqq")
      await search.shows("Nothing for “qqxqq”")
      const listed = await search.options.count()
      if (listed !== 0) throw new Error(`"qqxqq" lists ${listed} rows`)
      const tone = await search.status.getAttribute("class")
      if (!tone?.split(" ").includes("text-muted")) {
        throw new Error(`the empty state is styled "${tone}", not text-muted`)
      }
    },
  },
  {
    name: "SiteSearch: onSearched fires once per session with the chosen position, and a heading " +
      "on the page that a result names takes focus",
    pageId: "ui",
    run: async (page) => {
      const search = siteSearch(page)
      await search.trigger.click()
      await search.field.fill("search")
      await search.options.nth(1).waitFor()
      const rows = await search.options.count()
      const second = (await search.options.nth(1).locator("span span").first().textContent())
        ?.trim()
      const href = siteSearchDemoEntries.find((entry) => entry.label === second)?.href
      if (href === undefined) throw new Error(`the second row, "${second}", is no demo entry`)
      await page.keyboard.press("ArrowDown")
      await page.keyboard.press("Enter")
      await search.dialog.waitFor({ state: "hidden" })
      await page.locator(`${href}:focus`).waitFor()
      await search.sessionsAre(1)
      const chosen = await search.last()
      const wanted = { query: "search", results: rows, chosenPosition: 2, chosenKind: "result" }
      if (JSON.stringify(chosen) !== JSON.stringify(wanted)) {
        throw new Error(`onSearched heard ${JSON.stringify(chosen)}`)
      }
      // A second session closed without a choice: one more call, so the first was not repeated.
      await search.trigger.click()
      await search.field.and(page.locator(":focus")).waitFor()
      await page.keyboard.press("Escape")
      await search.dialog.waitFor({ state: "hidden" })
      await search.sessionsAre(2)
      const closed = await search.last()
      if (JSON.stringify(closed) !== JSON.stringify({ query: "", results: 1 })) {
        throw new Error(`the closed session reported ${JSON.stringify(closed)}`)
      }
      return JSON.stringify(chosen)
    },
  },
  {
    name: "SiteSearch: closed and reopened before the close event arrives, onSearched hears each " +
      "session once",
    pageId: "ui",
    run: async (page) => {
      // https://github.com/spy4x/preact-components/issues/2349
      const search = siteSearch(page)
      await search.trigger.click()
      await search.field.fill("search")
      await search.options.nth(1).waitFor()
      // Closes the dialog and clicks the trigger in one task, then closes it again if asked.
      const reopen = (andClose: boolean) =>
        search.dialog.evaluate((element, andClose) => {
          const dialog = element as HTMLDialogElement
          let closes = 0
          dialog.addEventListener("close", () => closes++, { once: true })
          dialog.close()
          document.querySelector<HTMLButtonElement>(`button[data-e2e="site-search-open"]`)?.click()
          const reopened = dialog.open && closes === 0
          if (andClose) dialog.close()
          return reopened
        }, andClose)
      const sessions = async (count: number) => {
        await search.sessionsAre(count).catch(async () => {
          // Before the first call the note reads "none", which is not JSON.
          const heard = await search.last().then(JSON.stringify).catch(() => "none")
          throw new Error(`onSearched's call count never read ${count}; the last call was ${heard}`)
        })
        // Two frames, in which a late `close` event runs, and no further call may follow.
        await page.evaluate(() =>
          new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        )
        await search.sessionsAre(count)
      }
      if (!await reopen(false)) throw new Error("the palette did not reopen within the task")
      await sessions(1)
      const first = await search.last()
      if (first?.query !== "search") {
        throw new Error(`the first session reported ${JSON.stringify(first)}`)
      }
      await page.keyboard.press("Escape")
      await search.dialog.waitFor({ state: "hidden" })
      await sessions(2)
      await search.trigger.click()
      await search.field.and(page.locator(":focus")).waitFor()
      // Close, reopen and close again in one task: two sessions, two calls.
      if (!await reopen(true)) throw new Error("the palette did not reopen within the task")
      await sessions(4)
    },
  },
  {
    name: "SiteSearch: the > for commands hint shows on the empty query, and a query starting " +
      "with > lists only the commands",
    pageId: "ui",
    run: async (page) => {
      const search = siteSearch(page)
      await search.trigger.click()
      await search.options.filter({ hasText: "Say hello" }).waitFor()
      const hint = await search.field.getAttribute("aria-describedby")
      const words = hint === null ? "" : await page.locator(`[id="${hint}"]`).textContent()
      if (words !== "> for commands") throw new Error(`the field is described by "${words}"`)
      await search.field.fill("> s")
      await page.waitForFunction(() =>
        [...document.querySelectorAll(`dialog[data-e2e="site-search"] [role="option"]`)]
          .map((option) => option.querySelector("span span")?.textContent?.trim()).join("|") ===
          "Say hello"
      )
      await search.field.fill("s")
      await search.options.nth(1).waitFor()
    },
  },
  {
    name: "SiteSearch: Ctrl+Enter opens the highlighted result in a new tab",
    pageId: "ui",
    run: async (page) => {
      const search = siteSearch(page)
      await search.trigger.click()
      await search.field.fill("timeline")
      await search.options.filter({ hasText: "Timeline" }).waitFor()
      const [opened] = await Promise.all([
        page.context().waitForEvent("page"),
        page.keyboard.press("Control+Enter"),
      ])
      try {
        await opened.waitForURL(/#demo-Timeline$/)
      } finally {
        await opened.close()
      }
    },
  },
  {
    name: "SiteSearch: with JavaScript off, the trigger is a link to /search?q=, or to the " +
      "searchPage it is given",
    pageId: "ui",
    run: async (page) => {
      const browser = page.context().browser()
      if (browser === null) throw new Error("the page has no browser")
      const context = await browser.newContext({ javaScriptEnabled: false })
      try {
        const bare = await context.newPage()
        await bare.goto(page.url(), { waitUntil: "load" })
        const link = bare.locator(`#demo-SiteSearch a[data-e2e="site-search-open"]`)
        const href = await link.getAttribute("href")
        if (href !== "/search?q=") throw new Error(`the trigger links to ${href}`)
        await link.getByText("Search the guide…").waitFor()
        const icon = await bare.locator(`#demo-SiteSearch a[data-e2e="site-search-icon-open"]`)
          .getAttribute("href")
        if (icon !== "/de/search?q=") throw new Error(`the icon trigger links to ${icon}`)
      } finally {
        await context.close()
      }
    },
  },
  {
    name: "SiteSearch icon trigger: after hydration, hovering or focusing the magnifier shows a " +
      "tooltip with its name, and a screen reader hears that name once: on the button, not on " +
      "its group or in a description",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1280, height: 800 })
      const card = page.locator("#demo-SiteSearch")
      const trigger = card.locator(`button[data-e2e="site-search-icon-open"]`)
      const tip = card.locator(`[role="group"]:has(> [data-e2e="site-search-icon-open"])`)
        .locator(`[role="tooltip"]`)
      await trigger.scrollIntoViewIfNeeded()
      await trigger.hover()
      await tip.filter({ hasText: "Search…" }).waitFor()
      // The tooltip sits under the magnifier, not centred on a wrapper stretched by the column.
      const [icon, bubble] = await Promise.all([trigger.boundingBox(), tip.boundingBox()])
      if (icon === null || bubble === null) throw new Error("the trigger or tooltip has no box")
      const offset = Math.abs(icon.x + icon.width / 2 - (bubble.x + bubble.width / 2))
      if (offset > 4) throw new Error(`the tooltip is centred ${offset}px away from the icon`)
      await page.mouse.move(0, 0)
      await tip.waitFor({ state: "hidden" })
      await trigger.focus()
      await tip.waitFor()
      // Read from Chromium's own accessibility tree, the one a screen reader gets.
      const cdp = await page.context().newCDPSession(page)
      try {
        const { root } = await cdp.send("DOM.getDocument", { depth: 0 })
        const { nodeId } = await cdp.send("DOM.querySelector", {
          nodeId: root.nodeId,
          selector: `#demo-SiteSearch button[data-e2e="site-search-icon-open"]`,
        })
        const { nodes } = await cdp.send("Accessibility.getPartialAXTree", {
          nodeId,
          fetchRelatives: true,
        })
        const button = nodes.find((node) => node.role?.value === "button")
        const group = nodes.find((node) => node.nodeId === button?.parentId)
        const heard = {
          name: button?.name?.value,
          description: button?.description?.value ?? "",
          group: group?.name?.value ?? "",
        }
        if (heard.name !== "Search…" || heard.description !== "" || heard.group !== "") {
          throw new Error(`a screen reader hears ${JSON.stringify(heard)}`)
        }
        return JSON.stringify(heard)
      } finally {
        await cdp.detach()
      }
    },
  },
  {
    // https://github.com/spy4x/preact-components/issues/2420: picking the same same-page section
    // twice must scroll to it both times, not only the first time when location.hash changes.
    name: "SiteSearch: picking the same same-page section twice scrolls to it both times",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 1280, height: 800 })
      const search = siteSearch(page)
      const waitSettled = () =>
        page.evaluate(async () => {
          let previous = -1
          let stable = 0
          for (let i = 0; i < 60 && stable < 5; i++) {
            await new Promise((done) => requestAnimationFrame(done))
            const now = globalThis.scrollY
            if (now === previous) stable++
            else stable = 0
            previous = now
          }
          const rect = document.getElementById("demo-Timeline")?.getBoundingClientRect()
          return { scrollY: globalThis.scrollY, top: rect?.top ?? null, hash: location.hash }
        })
      await search.trigger.scrollIntoViewIfNeeded()
      await search.trigger.click()
      await search.field.fill("timeline")
      await search.options.filter({ hasText: "Timeline" }).waitFor()
      await page.keyboard.press("Enter")
      await search.dialog.waitFor({ state: "hidden" })
      const first = await waitSettled()
      if (first.scrollY < 200 || first.top === null || Math.abs(first.top) > 200) {
        throw new Error(`first pick did not scroll to #demo-Timeline: ${JSON.stringify(first)}`)
      }
      await page.evaluate(() => globalThis.scrollTo({ top: 0, behavior: "instant" }))
      const reset = await page.evaluate(() => globalThis.scrollY)
      if (reset !== 0) throw new Error(`expected scrollY 0 before second pick, got ${reset}`)
      await page.keyboard.press(CARD_HOTKEY)
      await search.field.and(page.locator(":focus")).waitFor()
      await search.field.fill("timeline")
      await search.options.filter({ hasText: "Timeline" }).waitFor()
      await page.keyboard.press("Enter")
      await search.dialog.waitFor({ state: "hidden" })
      const second = await waitSettled()
      if (second.scrollY < 200 || second.top === null || Math.abs(second.top) > 200) {
        throw new Error(`second pick did not scroll to #demo-Timeline: ${JSON.stringify(second)}`)
      }
    },
  },
  {
    name: "SiteSearch: Enter pressed on a focused page link while the palette loads keeps the " +
      "query and does not navigate",
    pageId: "ui",
    run: async (page) => {
      const search = siteSearch(page)
      const held = await holdPalette(page)
      await search.trigger.scrollIntoViewIfNeeded()
      const link = page.locator(`[data-e2e="site-search-loading-link"]`)
      await page.evaluate(() => {
        const anchor = document.createElement("a")
        anchor.href = "#demo-Tabs"
        anchor.textContent = "Go to Tabs"
        anchor.dataset.e2e = "site-search-loading-link"
        document.querySelector("#demo-SiteSearch")?.append(anchor)
      })
      await link.focus()
      const before = page.url()
      await page.keyboard.press(CARD_HOTKEY)
      await held.requested
      await page.keyboard.type("react")
      await page.keyboard.press("Enter")
      if (page.url() !== before) {
        throw new Error(`Enter navigated before load: ${before} -> ${page.url()}`)
      }
      held.release()
      await search.field.and(page.locator(":focus")).waitFor()
      const typed = await search.field.inputValue()
      if (typed !== "react") throw new Error(`the field holds "${typed}", not "react"`)
      if (page.url() !== before) {
        throw new Error(`Enter navigated to ${page.url()}, expected ${before}`)
      }
    },
  },
  {
    name: "SiteSearch: Backspace while the palette loads drops the last letter and is a no-op " +
      "when the query is empty",
    pageId: "ui",
    run: async (page) => {
      const search = siteSearch(page)
      const held = await holdPalette(page)
      const errors: string[] = []
      page.on("pageerror", (error) => errors.push(error.message))
      await search.trigger.scrollIntoViewIfNeeded()
      await page.keyboard.press(CARD_HOTKEY)
      await held.requested
      await page.keyboard.press("Backspace")
      await page.keyboard.type("reacx")
      await page.keyboard.press("Backspace")
      await page.keyboard.type("t")
      held.release()
      await search.field.and(page.locator(":focus")).waitFor()
      const typed = await search.field.inputValue()
      if (typed !== "react") throw new Error(`the field holds "${typed}", not "react"`)
      if (errors.length > 0) throw new Error(`the page threw: ${errors.join("; ")}`)
    },
  },
  {
    name: "SiteSearch: hover prefetch stays idle, opening sets aria-busy and fires " +
      "SITE_SEARCH_BUSY_EVENT once, and Escape cancels without opening",
    pageId: "ui",
    run: async (page) => {
      const search = siteSearch(page)
      const held = await holdPalette(page)
      await page.evaluate((type) => {
        const events: boolean[] = []
        Object.assign(globalThis, { siteSearchBusyEvents: events })
        document.addEventListener(type, (event) => {
          events.push((event as CustomEvent<boolean>).detail)
        })
      }, SITE_SEARCH_BUSY_EVENT)
      const busyEvents = () =>
        page.evaluate(() =>
          (globalThis as unknown as { siteSearchBusyEvents: boolean[] }).siteSearchBusyEvents
        )
      await search.trigger.scrollIntoViewIfNeeded()
      await search.trigger.hover()
      await held.requested
      if (await search.trigger.getAttribute("aria-busy") !== null) {
        throw new Error("hover prefetch set aria-busy on the trigger")
      }
      const afterHover = await busyEvents()
      if (afterHover.length !== 0) {
        throw new Error(`hover prefetch fired busy events: ${JSON.stringify(afterHover)}`)
      }
      await page.mouse.move(0, 0)
      await page.keyboard.press(CARD_HOTKEY)
      await page.locator(`button[data-e2e="site-search-open"][aria-busy="true"]`).waitFor()
      const afterOpen = await busyEvents()
      if (JSON.stringify(afterOpen) !== "[true]") {
        throw new Error(`opening fired ${JSON.stringify(afterOpen)}, expected [true]`)
      }
      await page.keyboard.type("react")
      const afterTyping = await busyEvents()
      if (JSON.stringify(afterTyping) !== "[true]") {
        throw new Error(`typing fired duplicate busy events: ${JSON.stringify(afterTyping)}`)
      }
      await page.keyboard.press("Escape")
      await page.locator(`button[data-e2e="site-search-open"]:not([aria-busy])`).waitFor()
      const afterEscape = await busyEvents()
      if (JSON.stringify(afterEscape) !== "[true,false]") {
        throw new Error(`Escape fired ${JSON.stringify(afterEscape)}, expected [true,false]`)
      }
      held.release()
      await search.dialog.waitFor({ state: "attached" })
      await page.evaluate(() =>
        new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      )
      const opened = await search.dialog.evaluate((element) => (element as HTMLDialogElement).open)
      if (opened) throw new Error("the palette opened after Escape cancelled it")
      await search.trigger.click()
      await search.field.and(page.locator(":focus")).waitFor()
      const typed = await search.field.inputValue()
      if (typed !== "") throw new Error(`reopening held "${typed}", not ""`)
    },
  },
  ...(["field", "icon"] as const).flatMap((shape) =>
    ([390, 1440] as const).map((width): Spec => ({
      name: `SiteSearch: busy ${shape} trigger keeps its size at ${width}px, shows a spinner, ` +
        "and restores its icon when the palette opens",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width, height: 844 })
        const e2e = shape === "field" ? "site-search" : "site-search-icon"
        const search = siteSearch(page, e2e)
        const held = await holdPalette(page)
        await search.trigger.scrollIntoViewIfNeeded()
        const idleBox = await search.trigger.boundingBox()
        if (idleBox === null) throw new Error("the idle trigger has no box")
        await search.trigger.click()
        await held.requested
        await page.locator(`button[data-e2e="${e2e}-open"][aria-busy="true"]`).waitFor()
        await search.trigger.locator("svg.animate-spin").waitFor()
        if (!await search.trigger.isEnabled()) throw new Error("the busy trigger was disabled")
        const busyBox = await search.trigger.boundingBox()
        if (busyBox === null) throw new Error("the busy trigger has no box")
        if (
          Math.abs(busyBox.width - idleBox.width) > 0.5 ||
          Math.abs(busyBox.height - idleBox.height) > 0.5
        ) {
          throw new Error(
            `the ${shape} trigger shifted from ${idleBox.width}x${idleBox.height} to ` +
              `${busyBox.width}x${busyBox.height}`,
          )
        }
        held.release()
        await search.field.and(page.locator(":focus")).waitFor()
        if (await search.trigger.getAttribute("aria-busy") !== null) {
          throw new Error("aria-busy stayed set after the palette opened")
        }
        if (await search.trigger.locator("svg.animate-spin").count() !== 0) {
          throw new Error("the spinner stayed visible after the palette opened")
        }
      },
    }))
  ),
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name: `SiteSearch in the ${colorScheme} palette: axe finds no violation while triggers ` +
      "are busy",
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      const field = siteSearch(page)
      const icon = siteSearch(page, "site-search-icon")
      const held = await holdPalette(page)
      await field.trigger.scrollIntoViewIfNeeded()
      await field.trigger.click()
      await held.requested
      await page.locator(`button[data-e2e="site-search-open"][aria-busy="true"]`).waitFor()
      await field.trigger.locator("svg.animate-spin").waitFor()
      await icon.trigger.click()
      await page.locator(`button[data-e2e="site-search-icon-open"][aria-busy="true"]`).waitFor()
      await icon.trigger.locator("svg.animate-spin").waitFor()
      await scan(page, "#demo-SiteSearch")
      await page.keyboard.press("Escape")
      held.release()
    },
  })),
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name: `SiteSearch in the ${colorScheme} palette: axe finds no violation on either trigger or ` +
      "in the dialog with results, colour contrast and label-content-name-mismatch included",
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      const search = siteSearch(page)
      await search.trigger.scrollIntoViewIfNeeded()
      await scan(page, "#demo-SiteSearch")
      await search.trigger.click()
      await search.field.fill("keys")
      await search.options.first().waitFor()
      await scan(page, `dialog[data-e2e="site-search"]`)
    },
  })),
]
