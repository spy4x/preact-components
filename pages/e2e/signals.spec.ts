/**
 * Playwright specs for `signals/`: `useUrlFilters`, driven through the search field of the host
 * page's demo (`pages/src/url-filters.tsx`), which sits at the end of the guide's UI page.
 */
import type { Page } from "playwright-core"
import type { Spec } from "./runner.ts"

/** The demo's search field, bound to the `q` parameter. */
const QUERY = `[data-e2e="url-filters-query"]`

/** The word typed, and how long after one key the next one follows. */
const WORD = "hello"
const KEY_DELAY_MS = 25
/** How many times the word is typed in all, and into one mounted field before a fresh page. */
const RUNS = 50
/**
 * Chromium ignores `pushState` and `replaceState` calls past 200 in 10 seconds on one page, and
 * the address then stops following the field. One run costs 12 of them on this page (a push or a
 * replace, then a fragment-restoring replace, for each of five letters and for the clear), so 50
 * runs on one page
 * were stopped by the browser at run 17, on any code. Ten runs stay well under the limit.
 */
const RUNS_PER_PAGE = 10

/** A longer word typed faster, so that a key lands in every part of a frame. */
const FAST_WORD = "abcdefghijklmnopqrstuvwxyz"
const FAST_KEY_DELAY_MS = 5

/** The demo's buttons that set a filter, and the page number the second one moves. */
const SET_CLOSED = `[data-e2e="url-filters-set-closed"]`
const NEXT_PAGE = `[data-e2e="url-filters-next-page"]`
const PAGE_NUMBER = `[data-e2e="url-filters-page"]`

/**
 * The pause after which the hook takes the next letter as a new stretch of typing
 * (`TYPING_PAUSE_MS` in `signals/use-url-filters.ts`).
 */
const TYPING_PAUSE_MS = 1000

/** The attribute {@link watchOverwrites} leaves on the field when the page sets it back. */
const OVERWRITTEN = "data-overwritten"

/**
 * Note, on the field itself, the first time the page changes what the field holds.
 *
 * A key press changes the field's text without going through its `value` property; only the
 * page's own code assigns that property. While a reader types, the hook has nothing to assign but
 * the text already there, so an assignment that changes the text is the hook putting an older
 * value back. It lasts a few milliseconds and loses a letter only when a key lands inside it,
 * which at 25 ms per key is rare; this makes each one count.
 *
 * @param page The page, with the demo mounted.
 */
async function watchOverwrites(page: Page): Promise<void> {
  await page.locator(QUERY).evaluate((field: HTMLInputElement, attribute) => {
    const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")
    if (!native?.get || !native.set) throw new Error("no native value property to watch")
    const { get, set } = native
    Object.defineProperty(field, "value", {
      configurable: true,
      get: () => get.call(field),
      set: (next: string) => {
        const held = get.call(field)
        if (next !== held && !field.hasAttribute(attribute)) {
          field.setAttribute(attribute, `"${held}" to "${next}"`)
        }
        set.call(field, next)
      },
    })
  }, OVERWRITTEN)
}

/**
 * What the search field holds once it and the address agree.
 *
 * The hook writes the address a frame after the key press, and reads it back a frame after the
 * render that follows.
 * The two agreeing is the state every run comes to rest in, whether or not a letter was lost on the
 * way, so waiting for it never waits on the outcome under test.
 *
 * @param page The page, with the demo mounted.
 * @returns The field's value, equal to the address's `q` parameter (nothing, when it has none).
 */
async function settledQuery(page: Page): Promise<string> {
  const handle = await page.waitForFunction((selector) => {
    const field = document.querySelector<HTMLInputElement>(selector)
    const inAddress = new URLSearchParams(location.search).get("q") ?? ""
    return field !== null && field.value === inAddress ? { value: field.value } : false
  }, QUERY)
  return (await handle.jsonValue() as { value: string }).value
}

/**
 * Wait until the search field holds `expected` and the address agrees.
 *
 * @param page The page, with the demo mounted.
 * @param expected The value both must hold; empty for no `q` parameter.
 */
async function queryBecomes(page: Page, expected: string): Promise<void> {
  await page.waitForFunction(({ selector, value }) => {
    const inAddress = new URLSearchParams(location.search).get("q") ?? ""
    return document.querySelector<HTMLInputElement>(selector)?.value === value &&
      inAddress === value
  }, { selector: QUERY, value: expected })
}

/**
 * Stop the clock the hook times typing by, at `ms`.
 *
 * The hook takes a letter as part of the word before it when less than `TYPING_PAUSE_MS` passed
 * between the two on `performance.now()`. A busy machine can take longer than that over one key
 * press, so a check about history entries holds the clock still while it types, and moves it by
 * hand to make a pause.
 *
 * @param page The page, with the demo mounted.
 * @param ms What `performance.now()` answers from here on.
 */
async function stopClockAt(page: Page, ms: number): Promise<void> {
  await page.evaluate((now) => {
    performance.now = () => now
  }, ms)
}

/**
 * Navigate to the current guide page with `search` as its query string, then wait for hydration
 * and the `ui` page's effects.
 *
 * @param page The page, already on the guide's `ui` page.
 * @param search The raw query string, with leading `?`.
 */
async function gotoWithSearch(page: Page, search: string): Promise<void> {
  const url = new URL(page.url())
  url.search = search
  await page.goto(url.href)
  await page.locator(`html[data-hydrated="true"]`).waitFor()
  await page.locator(`html[data-shown-page="ui"]`).waitFor({ state: "attached" })
}

/**
 * Reload the current page and wait for hydration and the `ui` page's effects.
 *
 * @param page The page, already on the guide's `ui` page.
 */
async function reloadGuide(page: Page): Promise<void> {
  await page.reload()
  await page.locator(`html[data-hydrated="true"]`).waitFor()
  await page.locator(`html[data-shown-page="ui"]`).waitFor({ state: "attached" })
}

/**
 * Wait until the search input holds a value other than `previous`, and return what it holds.
 * Waiting for any change rather than the expected string lets a wrong value fail with what the
 * hook actually wrote instead of timing out.
 *
 * @param page The page, with the demo mounted.
 * @param previous The value held before the navigation or reload.
 */
async function waitForQueryValue(page: Page, previous = ""): Promise<string> {
  const handle = await page.waitForFunction(({ selector, not }) => {
    const value = document.querySelector<HTMLInputElement>(selector)?.value
    return value !== undefined && value !== not ? { value } : false
  }, { selector: QUERY, not: previous })
  return (await handle.jsonValue() as { value: string }).value
}

/**
 * The typing check for one page: the word typed `RUNS_PER_PAGE` times into the same mounted field,
 * every letter kept and the field never set back on the way.
 *
 * @param first The number of this page's first run, counted from 1 across all pages.
 * @returns The spec.
 */
function typingSpec(first: number): Spec {
  const last = first + RUNS_PER_PAGE - 1
  return {
    name: `useUrlFilters: "${WORD}" typed at ${KEY_DELAY_MS} ms per key into a mounted field ` +
      `keeps every letter and is never set back, runs ${first} to ${last} of ${RUNS}`,
    pageId: "ui",
    run: async (page) => {
      const field = page.locator(QUERY)
      await watchOverwrites(page)
      for (let run = first; run <= last; run++) {
        await field.pressSequentially(WORD, { delay: KEY_DELAY_MS })
        await queryBecomes(page, WORD)
        await field.fill("")
        await queryBecomes(page, "")
        const overwritten = await field.getAttribute(OVERWRITTEN)
        if (overwritten !== null) {
          throw new Error(`run ${run} of ${RUNS}: the page set the field back from ${overwritten}`)
        }
      }
    },
  }
}

export const specs: readonly Spec[] = [
  ...Array.from(
    { length: RUNS / RUNS_PER_PAGE },
    (_, index) => typingSpec(index * RUNS_PER_PAGE + 1),
  ),
  {
    name: `useUrlFilters: 26 letters typed at ${FAST_KEY_DELAY_MS} ms per key into a mounted ` +
      "field all arrive, twice",
    pageId: "ui",
    run: async (page) => {
      const field = page.locator(QUERY)
      for (let run = 1; run <= 2; run++) {
        await field.pressSequentially(FAST_WORD, { delay: FAST_KEY_DELAY_MS })
        const held = await settledQuery(page)
        if (held !== FAST_WORD) throw new Error(`run ${run} of 2: the field holds "${held}"`)
        await field.fill("")
        await queryBecomes(page, "")
      }
    },
  },
  {
    name: "useUrlFilters: a letter typed in the frame an address change is read in is kept, " +
      "and the other filters follow the address",
    pageId: "ui",
    run: async (page) => {
      // The hook reads an address change in a timer after the next frame. Typing from a frame
      // callback registered with the change puts the letter after the render and before that read.
      await page.locator(QUERY).evaluate((field: HTMLInputElement) => {
        history.pushState(null, "", `?status=open${location.hash}`)
        requestAnimationFrame(() => {
          field.value = "x"
          field.dispatchEvent(new Event("input", { bubbles: true }))
        })
      })
      await queryBecomes(page, "x")
      await page.locator(`[data-e2e="url-filters-status"]`).filter({ hasText: "open" }).waitFor()
      await page.waitForFunction(() => location.search === "?status=open&q=x")
    },
  },
  {
    name: "useUrlFilters: a link clicked in the same task as a key press keeps the link's " +
      "filters and the typed letter",
    pageId: "ui",
    run: async (page) => {
      // The key press wakes the hook's write for the next frame; the link navigates now. The
      // write must not answer the link with the filters as they were before it.
      await page.locator(QUERY).evaluate((field: HTMLInputElement) => {
        field.value = "x"
        field.dispatchEvent(new Event("input", { bubbles: true }))
        document.querySelector<HTMLElement>(`[data-e2e="url-filters-link-open"]`)?.click()
      })
      // The field, the status and the address agree once the hook has settled, whoever won.
      await page.waitForFunction((selector) => {
        const params = new URLSearchParams(location.search)
        const status = document.querySelector(`[data-e2e="url-filters-status"]`)?.textContent
        return document.querySelector<HTMLInputElement>(selector)?.value ===
            (params.get("q") ?? "") &&
          status === (params.get("status") ?? "(any)")
      }, QUERY)
      // Two more frames: a read and a write woken by the last change have both run by then.
      await page.evaluate(() =>
        new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      )
      const after = await page.evaluate(() =>
        `${location.search} ${
          document.querySelector(`[data-e2e="url-filters-status"]`)?.textContent
        }`
      )
      if (after !== "?status=open&q=x open") {
        throw new Error(`a key press and a click on ?status=open left "${after}"`)
      }
    },
  },
  {
    name: "useUrlFilters: a push back to the address the hook last wrote, in the same task as a " +
      "key press, still wins over the write",
    pageId: "ui",
    run: async (page) => {
      const field = page.locator(QUERY)
      await field.fill("ab")
      await queryBecomes(page, "ab")
      await page.locator(`[data-e2e="url-filters-link-open"]`).click()
      await page.locator(`[data-e2e="url-filters-status"]`).filter({ hasText: "open" }).waitFor()
      await queryBecomes(page, "")
      // `?q=ab` is the address the hook wrote first; the link's has been read since.
      await field.evaluate((input: HTMLInputElement) => {
        input.value = "x"
        input.dispatchEvent(new Event("input", { bubbles: true }))
        history.pushState(null, "", `?q=ab${location.hash}`)
      })
      await page.locator(`[data-e2e="url-filters-status"]`).filter({ hasText: "(any)" }).waitFor()
      await queryBecomes(page, "x")
      await page.evaluate(() =>
        new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      )
      const after = await page.evaluate(() => location.search)
      if (after !== "?q=x") throw new Error(`the push and the key press left "${after}"`)
    },
  },
  {
    name: "useUrlFilters: a filter change still writes after other code put back the address " +
      "the hook's last write replaced",
    pageId: "ui",
    run: async (page) => {
      // The next push, the hook's, is undone in the same task, before the router renders. The
      // router then reports the address it reported before, and the hook has nothing to read.
      await page.evaluate(() => {
        const push = history.pushState
        history.pushState = function (...args: Parameters<History["pushState"]>) {
          const before = location.href
          push.apply(this, args)
          history.pushState = push
          history.replaceState(history.state, "", before)
        }
      })
      await page.locator(SET_CLOSED).click()
      await page.locator(`[data-e2e="url-filters-status"]`).filter({ hasText: "closed" }).waitFor()
      await page.evaluate(() =>
        new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      )
      await page.locator(NEXT_PAGE).click()
      await page.waitForFunction(() => location.search === "?status=closed&page=2")
    },
  },
  {
    name: "useUrlFilters: an address that changes again as the last change is read costs no " +
      "history entry of the hook's own",
    pageId: "ui",
    run: async (page) => {
      const entries = await page.evaluate(() => history.length)
      // The second change is made in the same task as the read of the first, which is when the
      // status shows it: after the hook's read, before the frame its write effect runs in.
      await page.locator(`[data-e2e="url-filters-status"]`).evaluate((status) => {
        new MutationObserver((_, observer) => {
          if (!status.textContent?.includes("open")) return
          observer.disconnect()
          history.pushState(null, "", `?status=open&tab=2${location.hash}`)
        }).observe(status, { childList: true, characterData: true, subtree: true })
        history.pushState(null, "", `?status=open${location.hash}`)
      })
      await page.waitForFunction(() => location.search === "?status=open&tab=2")
      // Two frames: the write effect woken by the first read has run by the end of the first.
      await page.evaluate(() =>
        new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      )
      const after = await page.evaluate(() => `${history.length} ${location.search}`)
      if (after !== `${entries + 2} ?status=open&tab=2`) {
        throw new Error(`${entries} entries, then two pushes left "${after}"`)
      }
    },
  },
  {
    name: "useUrlFilters: a typed word adds one history entry, so one press of Back returns to " +
      "the filter before it and Forward brings the word back",
    pageId: "ui",
    run: async (page) => {
      const field = page.locator(QUERY)
      await stopClockAt(page, 0)
      await page.locator(SET_CLOSED).click()
      await page.waitForFunction(() => location.search === "?status=closed")
      const entries = await page.evaluate(() => history.length)

      await field.pressSequentially(WORD, { delay: KEY_DELAY_MS })
      await queryBecomes(page, WORD)
      const typed = await page.evaluate(() => history.length)
      if (typed !== entries + 1) {
        throw new Error(`typing "${WORD}" added ${typed - entries} history entries, expected 1`)
      }

      await page.goBack()
      await queryBecomes(page, "")
      await page.waitForFunction(() => location.search === "?status=closed")
      await page.goForward()
      await queryBecomes(page, WORD)
    },
  },
  {
    name: "useUrlFilters: a letter typed after a pause of a second adds a history entry of its " +
      "own, so Back returns to the word as it was at the pause",
    pageId: "ui",
    run: async (page) => {
      const field = page.locator(QUERY)
      await stopClockAt(page, 0)
      await field.pressSequentially(WORD, { delay: KEY_DELAY_MS })
      await queryBecomes(page, WORD)
      await stopClockAt(page, TYPING_PAUSE_MS)
      await field.pressSequentially("!", { delay: KEY_DELAY_MS })
      await queryBecomes(page, `${WORD}!`)

      await page.goBack()
      await queryBecomes(page, WORD)
      await page.goBack()
      await queryBecomes(page, "")
    },
  },
  {
    name: "useUrlFilters: a filter chosen with a click adds one history entry each time, " +
      "however quickly the clicks follow each other",
    pageId: "ui",
    run: async (page) => {
      await stopClockAt(page, 0)
      const entries = await page.evaluate(() => history.length)
      const number = page.locator(PAGE_NUMBER)
      await page.locator(NEXT_PAGE).click()
      await page.locator(NEXT_PAGE).click()
      await number.filter({ hasText: "3" }).waitFor()
      await page.waitForFunction(() => location.search === "?page=3")
      const clicked = await page.evaluate(() => history.length)
      if (clicked !== entries + 2) {
        throw new Error(`two clicks added ${clicked - entries} history entries, expected 2`)
      }

      await page.goBack()
      await number.filter({ hasText: "2" }).waitFor()
      await page.waitForFunction(() => location.search === "?page=2")
    },
  },
  {
    name: "useUrlFilters: a letter typed straight after Back adds a history entry and leaves " +
      "the one Back returned to as it was",
    pageId: "ui",
    run: async (page) => {
      const field = page.locator(QUERY)
      await stopClockAt(page, 0)
      await page.locator(SET_CLOSED).click()
      await page.waitForFunction(() => location.search === "?status=closed")
      await field.pressSequentially("ab", { delay: KEY_DELAY_MS })
      await queryBecomes(page, "ab")
      await page.goBack()
      await queryBecomes(page, "")

      await field.pressSequentially("c", { delay: KEY_DELAY_MS })
      await queryBecomes(page, "c")
      await page.goBack()
      await queryBecomes(page, "")
      await page.waitForFunction(() => location.search === "?status=closed")
    },
  },
  {
    name:
      `useUrlFilters: percent-encoded space (?q=50%2520off) stays "50%20off" on load and reload`,
    pageId: "ui",
    run: async (page) => {
      await gotoWithSearch(page, "?q=50%2520off")
      const loaded = await waitForQueryValue(page)
      const loadedSearch = await page.evaluate(() => location.search)
      if (loaded !== "50%20off" || loadedSearch !== "?q=50%2520off") {
        throw new Error(`on load: field="${loaded}" search="${loadedSearch}"`)
      }
      await reloadGuide(page)
      const reloaded = await waitForQueryValue(page)
      const reloadedSearch = await page.evaluate(() => location.search)
      if (reloaded !== "50%20off" || reloadedSearch !== "?q=50%2520off") {
        throw new Error(`after reload: field="${reloaded}" search="${reloadedSearch}"`)
      }
    },
  },
  {
    name: "useUrlFilters: percent-encoded ampersand and plus (?q=a%2526b, ?q=a%252Bb) are not " +
      "double-decoded",
    pageId: "ui",
    run: async (page) => {
      await gotoWithSearch(page, "?q=a%2526b")
      const ampValue = await waitForQueryValue(page)
      const ampState = await page.evaluate(() => ({
        search: location.search,
        keys: [...new URLSearchParams(location.search).keys()],
      }))
      if (
        ampValue !== "a%26b" || ampState.search !== "?q=a%2526b" || ampState.keys.join() !== "q"
      ) {
        throw new Error(
          `?q=a%2526b: field="${ampValue}" search="${ampState.search}" keys=${ampState.keys.join()}`,
        )
      }

      const entries = await page.evaluate(() => history.length)
      await page.evaluate(() => history.pushState(null, "", `?q=a%252Bb${location.hash}`))
      const plusValue = await waitForQueryValue(page, ampValue)
      await page.evaluate(() =>
        new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      )
      const plusState = await page.evaluate(() => ({
        search: location.search,
        entries: history.length,
      }))
      if (
        plusValue !== "a%2Bb" || plusState.search !== "?q=a%252Bb" ||
        plusState.entries !== entries + 1
      ) {
        throw new Error(
          `?q=a%252Bb: field="${plusValue}" search="${plusState.search}" ` +
            `entries=${plusState.entries - entries} (expected 1)`,
        )
      }
    },
  },
  {
    name: "useUrlFilters: typing a percent-encoded value (50%20off) adds one history entry and " +
      "survives reload",
    pageId: "ui",
    run: async (page) => {
      const field = page.locator(QUERY)
      await stopClockAt(page, 0)
      const before = await page.evaluate(() => ({ entries: history.length, hash: location.hash }))
      await field.pressSequentially("50%20off", { delay: KEY_DELAY_MS })
      await queryBecomes(page, "50%20off")
      const typed = await page.evaluate(() => ({
        entries: history.length,
        search: location.search,
        hash: location.hash,
      }))
      if (
        typed.entries !== before.entries + 1 || typed.search !== "?q=50%2520off" ||
        typed.hash !== before.hash
      ) {
        throw new Error(
          `after typing: entries=${typed.entries - before.entries} search="${typed.search}" ` +
            `hash="${typed.hash}" (expected "${before.hash}")`,
        )
      }
      await reloadGuide(page)
      const reloaded = await waitForQueryValue(page)
      const reloadedSearch = await page.evaluate(() => location.search)
      if (reloaded !== "50%20off" || reloadedSearch !== "?q=50%2520off") {
        throw new Error(`after reload: field="${reloaded}" search="${reloadedSearch}"`)
      }
    },
  },
  {
    name: "useUrlFilters: a filter write preserves percent-encoded foreign parameters and hash " +
      "fragment",
    pageId: "ui",
    run: async (page) => {
      await gotoWithSearch(page, "?other=a%2526b&next=%2Fnotes%3Fq%3D50%2520off")
      const before = await page.evaluate(() => ({ entries: history.length, hash: location.hash }))
      await page.locator(SET_CLOSED).click()
      await page.locator(`[data-e2e="url-filters-status"]`).filter({ hasText: "closed" }).waitFor()
      await page.waitForFunction(() => location.search.includes("status=closed"))
      const after = await page.evaluate(() => ({
        entries: history.length,
        search: location.search,
        hash: location.hash,
      }))
      const expectedSearch = "?other=a%2526b&next=%2Fnotes%3Fq%3D50%2520off&status=closed"
      if (
        after.search !== expectedSearch || after.hash !== before.hash ||
        after.entries !== before.entries + 1
      ) {
        throw new Error(
          `after write: search="${after.search}" (expected "${expectedSearch}") ` +
            `hash="${after.hash}" (expected "${before.hash}") ` +
            `entries=${after.entries - before.entries} (expected 1)`,
        )
      }
    },
  },
  {
    name: "useUrlFilters: a filter write after a pathname change keeps the new pathname",
    pageId: "ui",
    run: async (page) => {
      const beforeHash = await page.evaluate(() => location.hash)
      await page.evaluate(() => history.pushState(null, "", `/other-path${location.hash}`))
      await page.locator(SET_CLOSED).click()
      await page.locator(`[data-e2e="url-filters-status"]`).filter({ hasText: "closed" }).waitFor()
      await page.waitForFunction(() => location.search === "?status=closed")
      const after = await page.evaluate(() => ({
        pathname: location.pathname,
        search: location.search,
        hash: location.hash,
      }))
      if (after.pathname !== "/other-path" || after.hash !== beforeHash) {
        throw new Error(
          `after write: pathname="${after.pathname}" (expected "/other-path") ` +
            `hash="${after.hash}" (expected "${beforeHash}")`,
        )
      }
    },
  },
]
