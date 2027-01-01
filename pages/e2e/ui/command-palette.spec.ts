import { axeCleanIn, axeCleanPassesIn } from "../axe-clean.ts"
import type { Locator, Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { hold } from "../../checks/harness.ts"

/**
 * The remote `CommandPalette` on its card, opened, once its answer for the empty query is listed.
 * Its pretend server answers a one-letter query in 900 ms, a longer one in 100 ms, and fails
 * "boom"; the card counts the searches started and answered, and shows what was picked. A button
 * beside it stocks Mango a second after a click, which changes the palette's `searchKey`.
 *
 * @param page The guide's UI page.
 * @param width The window's width.
 */
async function openRemotePalette(page: Page, width = 1280) {
  await page.setViewportSize({ width, height: 800 })
  const card = page.locator("#demo-CommandPalette")
  const dialog = page.locator(`[data-e2e="palette-remote"]`)
  const field = dialog.getByRole("combobox")
  const list = dialog.getByRole("listbox")
  const status = dialog.locator(`[data-e2e="palette-remote-status"]`)
  const counter = (name: string) => card.locator(`[data-e2e="palette-remote-${name}"]`)
  // Attached, not visible: an empty list has no height.
  const idle = list.and(page.locator(":not([aria-busy])"))
  /** Waits until the listed results are exactly these labels, in this order. */
  const resultsAre = (labels: readonly string[]) =>
    page.waitForFunction(
      (wanted) =>
        [...document.querySelectorAll(`[data-e2e="palette-remote"] [role="option"]`)]
          .map((option) => option.querySelector("span span")?.textContent ?? "")
          .join("|") === wanted,
      labels.join("|"),
    )
  /** Waits until the group headings are exactly these, each as "heading:number of rows". */
  const headingsAre = (headings: readonly string[]) =>
    page.waitForFunction(
      (wanted) =>
        [...document.querySelectorAll(`[data-e2e="palette-remote"] [role="group"]`)]
          .map((group) =>
            `${document.getElementById(group.getAttribute("aria-labelledby") ?? "")?.textContent}:${
              group.querySelectorAll(`[role="option"]`).length
            }`
          )
          .join("|") === wanted,
      headings.join("|"),
    )
  await card.locator(`[data-e2e="palette-remote-open"]`).click()
  await field.and(page.locator(":focus")).waitFor()
  await resultsAre(["Apple", "Apricot", "Banana", "Blackberry", "Cherry", "Grape", "Papaya"])
  await idle.waitFor({ state: "attached" })
  return {
    dialog,
    field,
    status,
    idle,
    resultsAre,
    headingsAre,
    /** Waits until the card's counter `name` ("searches", "answered") reads exactly `value`. */
    counterIs: (name: string, value: string) =>
      counter(name).filter({ hasText: new RegExp(`^${value}$`) }).waitFor(),
    /** Reads the card's counter `name`. */
    counter: async (name: string) => await counter(name).textContent() ?? "",
    /** Waits until the status line says `text` where a sighted reader sees it. */
    shows: (text: string) =>
      status.and(page.locator(":not(.sr-only)")).filter({ hasText: text }).waitFor(),
  }
}

/**
 * The forgiving `CommandPalette` on its card: its field trigger, its dialog, and what each of its
 * results says about how it matched.
 */
function forgivingPalette(page: Page) {
  const card = page.locator("#demo-CommandPalette")
  const dialog = page.locator(`dialog[data-e2e="palette-forgiving"]`)
  const field = dialog.getByRole("combobox")
  return {
    card,
    dialog,
    field,
    trigger: card.locator(`[data-e2e="palette-forgiving-open"]`),
    /** Each result's name, its `data-match` and its whole text, in list order. */
    results: () =>
      dialog.getByRole("option").evaluateAll((rows) =>
        rows.map((row) => ({
          name: row.querySelector("span span")?.textContent ?? "",
          match: row.getAttribute("data-match"),
          text: row.textContent ?? "",
        }))
      ),
    /** The field's selection, as `[start, end]`. */
    selection: () =>
      field.evaluate((input: HTMLInputElement) => [input.selectionStart, input.selectionEnd]),
  }
}

/**
 * Throws unless the first result is `name`, matched by `match`, and shows `words` beside it.
 *
 * @param palette The open palette.
 * @param name The result expected first.
 * @param match Its expected `data-match`.
 * @param words The match's words it should show.
 */
async function firstResultIs(
  palette: ReturnType<typeof forgivingPalette>,
  name: string,
  match: string,
  words: string,
): Promise<void> {
  await palette.dialog.getByRole("option").first().filter({ hasText: name }).waitFor()
  const [first] = await palette.results()
  if (first?.match !== match || !first.text.includes(words)) {
    throw new Error(`the first result is ${JSON.stringify(first)}, not ${name} by ${match}`)
  }
}

/** Specs for `CommandPalette`'s field trigger, `defaultQuery` and forgiving default filter. */
function forgivingPaletteSpecs(): Spec[] {
  return [
    {
      name: "CommandPalette field trigger at 390 px: shows its placeholder, opens on Enter with " +
        "the default query and the caret after it, a typo finds Combobox and the other layout finds Toast, " +
        "each saying how it matched, and Enter picks with focus back on the trigger",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 800 })
        const palette = forgivingPalette(page)
        await palette.trigger.getByText("Find a component…", { exact: true }).waitFor()
        await palette.trigger.focus()
        await page.keyboard.press("Enter")
        await palette.dialog.waitFor()
        await palette.field.and(page.locator(":focus")).waitFor()
        const query = await palette.field.inputValue()
        const caret = await palette.selection()
        if (query !== "combobx" || caret.join() !== "7,7") {
          throw new Error(`the field holds "${query}", selection ${caret.join("–")}`)
        }
        await firstResultIs(palette, "Combobox", "typo", "Typo fixed")
        await palette.field.fill("")
        await page.keyboard.type("ещфые")
        await firstResultIs(palette, "Toast", "layout", "Other keyboard layout")
        const names = (await palette.results()).map((result) => result.name)
        if (names.join() !== "Toast") throw new Error(`"ещфые" lists ${names.join(", ")}`)
        await page.keyboard.press("Enter")
        await palette.dialog.waitFor({ state: "hidden" })
        await palette.card.locator(`[data-e2e="palette-forgiving-picked"]`)
          .getByText("Toast", { exact: true }).waitFor()
        await palette.trigger.and(page.locator(":focus")).waitFor()
      },
    },
    {
      name: "CommandPalette field trigger: a letter typed on it opens the palette with that " +
        "letter, the caret after it, and Escape gives focus back",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 800 })
        const palette = forgivingPalette(page)
        await palette.trigger.focus()
        await page.keyboard.press("m")
        await palette.dialog.waitFor()
        await palette.field.and(page.locator(":focus")).waitFor()
        const query = await palette.field.inputValue()
        const caret = await palette.selection()
        if (query !== "m" || caret.join() !== "1,1") {
          throw new Error(`the field holds "${query}", caret ${caret.join("–")}`)
        }
        await firstResultIs(palette, "Modal", "prefix", "Start of the name")
        await page.keyboard.press("Escape")
        await palette.dialog.waitFor({ state: "hidden" })
        await palette.trigger.and(page.locator(":focus")).waitFor()
      },
    },
    ...(["light", "dark"] as const).flatMap((colorScheme) =>
      [390, 1280].map((width): Spec => ({
        name: `CommandPalette forgiving at ${width} px in the ${colorScheme} palette: axe finds ` +
          "no violation on the field trigger or in the dialog with its match words, colour " +
          "contrast included",
        pageId: "ui",
        colorScheme,
        run: async (page) => {
          await page.setViewportSize({ width, height: 800 })
          const palette = forgivingPalette(page)
          await palette.trigger.scrollIntoViewIfNeeded()
          await axeCleanIn(page, `[data-e2e="palette-forgiving-open"]`)
          await palette.trigger.click()
          // The highlighted row and a plain one both carry match words: "c" starts Combobox's name
          // and Date picker's alias "calendar".
          await palette.field.fill("c")
          await palette.dialog.getByRole("option").nth(1).waitFor()
          await axeCleanIn(page, `dialog[data-e2e="palette-forgiving"]`)
        },
      }))
    ),
  ]
}

/**
 * The early-answer `CommandPalette` on its card, opened. Its pretend server lists the commands
 * that match at once through `show`, then answers 1.5 s later with the notes first and the
 * commands after them; a query ending in "!" gets notes only. The card shows what was picked and
 * how many answers came.
 *
 * @param page The guide's UI page.
 */
async function openEarlyPalette(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 })
  const card = page.locator("#demo-CommandPalette")
  const dialog = page.locator(`dialog[data-e2e="palette-early"]`)
  const field = dialog.getByRole("combobox")
  const answered = card.locator(`[data-e2e="palette-early-answered"]`)
  /** Waits until the listed rows are exactly these labels, in this order. */
  const rowsAre = (labels: readonly string[]) =>
    page.waitForFunction(
      (wanted) =>
        [...document.querySelectorAll(`dialog[data-e2e="palette-early"] [role="option"]`)]
          .map((option) => option.querySelector("span span")?.textContent ?? "")
          .join("|") === wanted,
      labels.join("|"),
      { timeout: 5000 },
    )
  /** The label of the highlighted row. */
  const highlighted = () =>
    page.evaluate(() => {
      const box = document.querySelector(`dialog[data-e2e="palette-early"] [role="combobox"]`)
      const id = box?.getAttribute("aria-activedescendant") ?? ""
      return document.getElementById(id)?.querySelector("span span")?.textContent ?? ""
    })
  await card.locator(`[data-e2e="palette-early-open"]`).click()
  await field.and(page.locator(":focus")).waitFor()
  return {
    dialog,
    field,
    rowsAre,
    highlighted,
    /** Throws unless the highlighted row is `label`. */
    highlightIs: async (label: string, when: string) => {
      const now = await highlighted()
      if (now !== label) throw new Error(`${when} the highlight is on "${now}", not "${label}"`)
    },
    /** How many answers the pretend server has given. */
    answered: async () => Number(await answered.textContent()),
    /** Waits until the pretend server has given at least `count` answers. */
    answeredAtLeast: (count: number) =>
      page.waitForFunction(
        (least) =>
          Number(document.querySelector(`[data-e2e="palette-early-answered"]`)?.textContent) >=
            least,
        count,
      ),
    picked: card.locator(`[data-e2e="palette-early-picked"]`),
    /**
     * Stops the page's clock until `page.clock.runFor` moves it, so the palette's 400 ms pause
     * and the notes' 1.5 s wait pass only then: on a loaded host the key presses sent from here
     * can outlast the pause. `page.clock.resume()` lets it run again.
     */
    pauseClock: async () => page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000)),
  }
}

/** The first nonempty list and every list shown while "Searching…" was visible. */
interface EarlyRecording {
  first?: { rows: string; answered: string | null }
  searching: { rows: string; describedBy: string | null }[]
}

/** Where {@link recordEarlySearching} keeps its moments in the page. */
const EARLY_SEARCHING_KEY = "e2eEarlySearching"

/**
 * Records the answer count with the first rows, before a round trip can miss them, and the
 * rows and field description whenever the palette shows "Searching…". The label shows only
 * between the palette's 300 ms slow mark and the notes' answer 1.5 s in, a window the steps of a
 * spec on a loaded host can outlast, so a locator waiting for it could miss it. Call it before
 * opening the palette; read the moments with {@link earlySearchingSeen}.
 */
async function recordEarlySearching(page: Page): Promise<void> {
  await page.evaluate((key) => {
    const seen: EarlyRecording = { searching: [] }
    const observer = new MutationObserver(() => {
      const dialog = document.querySelector(`dialog[data-e2e="palette-early"]`)
      if (!dialog) return
      const searching = dialog.querySelector(`[data-e2e="palette-early-searching"]`)
      const options = [...dialog.querySelectorAll(`[role="option"]`)]
      const rows = options.map((option) => option.querySelector("span span")?.textContent ?? "")
        .join("|")
      if (!seen.first && options.length) {
        const counter = document.querySelector(`[data-e2e="palette-early-answered"]`)
        seen.first = { rows, answered: counter?.textContent ?? null }
      }
      if (!searching?.checkVisibility()) return
      seen.searching.push({
        rows,
        describedBy: dialog.querySelector(`[role="combobox"]`)?.getAttribute("aria-describedby") ??
          null,
      })
    })
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["open", "aria-describedby"],
    })
    Object.assign(globalThis, { [key]: { seen, observer } })
  }, EARLY_SEARCHING_KEY)
}

/** Stops {@link recordEarlySearching} and returns the moments it recorded, in order. */
function earlySearchingSeen(page: Page): Promise<EarlyRecording> {
  return page.evaluate((key) => {
    const record = (globalThis as unknown as Record<
      string,
      { seen: EarlyRecording; observer: MutationObserver }
    >)[key]
    record.observer.disconnect()
    return record.seen
  }, EARLY_SEARCHING_KEY)
}

/** Specs for early answers that the remote `CommandPalette`'s `search` lists through `show`. */
function earlyAnswerSpecs(): Spec[] {
  const commands = ["New note", "Open settings", "Sign out"]
  const notes = ["Grocery list", "Meeting notes", "Novel ideas", "Packing list"]
  return [
    ...["Escape", "dialog.close()"].map((dismiss): Spec => ({
      name: `CommandPalette dismissal: ${dismiss} cancels a waiting Enter before the close event`,
      pageId: "ui",
      run: async (page) => {
        const palette = await openEarlyPalette(page)
        await palette.rowsAre([...notes, ...commands])
        await axeCleanIn(page, 'dialog[data-e2e="palette-early"]')
        // Hold the debounce and the demo server's reply. Enter must precede even the empty
        // early answer, and Escape and the final answer must share a task.
        const timers = await page.evaluateHandle(() => {
          const queue = new Map<number, () => void>()
          const set = globalThis.setTimeout
          globalThis.setTimeout = ((handler: TimerHandler, ms?: number, ...args: unknown[]) => {
            if ((ms !== 400 && ms !== 1500) || typeof handler !== "function") {
              return set(handler, ms, ...args)
            }
            queue.set(ms, () => handler(...args))
            if (ms === 1500) globalThis.setTimeout = set
            return 0
          }) as typeof globalThis.setTimeout
          return queue
        })
        await palette.field.fill("Grocery")
        await palette.field.press("Enter")
        await palette.field.evaluate((field, { queue, dismiss }) => {
          queue.get(400)!()
          const dialog = field.closest("dialog")!
          const closed = new Promise<void>((resolve) =>
            dialog.addEventListener("close", () => resolve(), { once: true })
          )
          if (dismiss === "Escape") {
            const abort = AbortController.prototype.abort
            let aborted = false
            AbortController.prototype.abort = function () {
              aborted = true
              abort.call(this)
            }
            field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
            AbortController.prototype.abort = abort
            if (!aborted) throw new Error("Escape did not abort the search synchronously")
          } else {
            dialog.close()
          }
          queue.get(1500)!()
          return closed
        }, { queue: timers, dismiss })
        if (!await page.locator('[data-e2e="palette-early-open"]:focus').count()) {
          throw new Error(`${dismiss} did not return focus to the trigger`)
        }
        const reopened = await openEarlyPalette(page)
        if (await reopened.field.inputValue() !== "") throw new Error("Reopened with the old query")
        await reopened.rowsAre([...notes, ...commands])
        const picked = await reopened.picked.and(page.locator("span")).textContent()
        if (picked !== "nothing yet") throw new Error(`${dismiss} still picked ${picked}`)
      },
    })),
    {
      name: "CommandPalette early answer: the commands list at once on the empty query, with " +
        "the > for commands hint, before the notes join them; the fruit palette, which lists no " +
        "command, shows no hint",
      pageId: "ui",
      run: async (page) => {
        const before = await page.locator(`[data-e2e="palette-early-answered"]`).textContent()
        await recordEarlySearching(page)
        const palette = await openEarlyPalette(page)
        await palette.rowsAre([...notes, ...commands])
        const { first, searching } = await earlySearchingSeen(page)
        if (first?.rows !== commands.join("|")) {
          throw new Error(`the first rows were ${first?.rows}`)
        }
        if (!first.answered) throw new Error("missing answer count with the first commands")
        if (first.answered !== before) {
          throw new Error(
            `the commands waited for ${Number(first.answered) - Number(before)} answers`,
          )
        }
        // "Searching…" takes the hint's place while the notes load, then the hint comes back.
        if (searching.length === 0) throw new Error(`"Searching…" never showed`)
        if (searching[0].rows !== commands.join("|")) {
          throw new Error(`"Searching…" first showed over the rows ${searching[0].rows}`)
        }
        const hinted = searching.find(({ describedBy }) => describedBy !== null)
        if (hinted) {
          throw new Error(`while searching, the field is described by ${hinted.describedBy}`)
        }
        const hint = await palette.field.getAttribute("aria-describedby")
        const words = hint === null ? "" : await page.locator(`[id="${hint}"]`).textContent()
        if (words !== "> for commands") throw new Error(`the field is described by "${words}"`)
        await page.keyboard.press("Escape")
        await palette.dialog.waitFor({ state: "hidden" })
        const fruit = await openRemotePalette(page)
        const described = await fruit.field.getAttribute("aria-describedby")
        if (described !== null) throw new Error(`the fruit field is described by ${described}`)
      },
    },
    {
      name: "CommandPalette early answer: the notes landing later keep the highlighted command " +
        "highlighted as its row moves",
      pageId: "ui",
      run: async (page) => {
        const palette = await openEarlyPalette(page)
        await palette.rowsAre([...notes, ...commands])
        await page.keyboard.type("o")
        // "Open settings" is the best match; the notes have not answered for "o" yet.
        await palette.rowsAre(["Open settings", "New note", "Sign out"])
        await page.keyboard.press("ArrowDown")
        await page.keyboard.press("ArrowDown")
        await palette.highlightIs("Sign out", "before the notes land")
        await palette.rowsAre([
          "Open settings",
          "Grocery list",
          "Meeting notes",
          "Novel ideas",
          "New note",
          "Sign out",
        ])
        await palette.highlightIs("Sign out", "after the notes land")
      },
    },
    {
      name: "CommandPalette early answer: a new query answered while the reader arrowed through " +
        "the previous query's rows starts on its first row",
      pageId: "ui",
      run: async (page) => {
        const palette = await openEarlyPalette(page)
        await palette.rowsAre([...notes, ...commands])
        await palette.pauseClock()
        // The palette waits 400 ms before it asks; the arrows land on the old rows meanwhile.
        await page.keyboard.type("o")
        for (let step = 0; step < 5; step++) await page.keyboard.press("ArrowDown")
        await palette.highlightIs("New note", "on the old rows")
        await page.clock.runFor(400)
        await palette.rowsAre(["Open settings", "New note", "Sign out"])
        await palette.highlightIs("Open settings", 'once the commands for "o" are listed')
      },
    },
    {
      name: "CommandPalette early answer: when the late answer drops the highlighted command, " +
        "the highlight falls back to the first row",
      pageId: "ui",
      run: async (page) => {
        const palette = await openEarlyPalette(page)
        await palette.rowsAre([...notes, ...commands])
        await page.keyboard.type("o!")
        await palette.rowsAre(commands)
        await page.keyboard.press("ArrowDown")
        await page.keyboard.press("ArrowDown")
        await palette.highlightIs("Sign out", "before the notes land")
        await palette.rowsAre(["Grocery list", "Meeting notes", "Novel ideas"])
        await palette.highlightIs("Grocery list", "after the notes land without the commands")
      },
    },
    {
      name: "CommandPalette early answer: Enter picks the highlighted command at once, without " +
        "waiting for the notes",
      pageId: "ui",
      run: async (page) => {
        const palette = await openEarlyPalette(page)
        await palette.rowsAre([...notes, ...commands])
        // Stopped past the palette's pause: the notes for "s" cannot answer, only the commands.
        await palette.pauseClock()
        await page.keyboard.type("s")
        await page.clock.runFor(400)
        // "Sign out" is the best match.
        await palette.rowsAre(["Sign out", "Open settings"])
        await page.keyboard.press("ArrowDown")
        await page.keyboard.press("Enter")
        await palette.picked.filter({ hasText: /^Open settings$/ }).waitFor({ timeout: 5000 })
        await palette.dialog.waitFor({ state: "hidden" })
      },
    },
    {
      name: "CommandPalette early answer: Enter pressed before it picks the first row it lists, " +
        "the Best match, at once; with no row listed early, Enter waits for the notes",
      pageId: "ui",
      run: async (page) => {
        let palette = await openEarlyPalette(page)
        await palette.rowsAre([...notes, ...commands])
        // Typed and picked within the palette's 400 ms pause, before "s" is asked. The clock then
        // passes the pause only: the notes for "s" cannot answer, only the commands.
        await palette.pauseClock()
        await page.keyboard.type("s")
        await page.keyboard.press("Enter")
        await page.clock.runFor(400)
        await palette.picked.filter({ hasText: /^Sign out$/ }).waitFor({ timeout: 5000 })
        await palette.dialog.waitFor({ state: "hidden" })
        await page.clock.resume()
        palette = await openEarlyPalette(page)
        await palette.rowsAre([...notes, ...commands])
        // No command holds an "l": the early answer is empty, and Enter waits for the notes.
        await palette.pauseClock()
        await page.keyboard.type("l")
        await page.keyboard.press("Enter")
        // The pause, then the notes' 1.5 s.
        await page.clock.runFor(1_900)
        await palette.picked.filter({ hasText: /^Grocery list$/ }).waitFor({ timeout: 5000 })
      },
    },
    {
      name: "CommandPalette early answer: a search that fails after its early answer keeps the " +
        "listed commands and says the error",
      pageId: "ui",
      run: async (page) => {
        const palette = await openEarlyPalette(page)
        await palette.rowsAre([...notes, ...commands])
        await page.keyboard.type("o?")
        await palette.rowsAre(commands)
        // Beside the field for the eye, in the status region for a screen reader.
        await palette.dialog.locator(`[data-e2e="palette-early-failed"]`)
          .filter({ hasText: "Couldn't search. Try again." }).waitFor({ timeout: 4000 })
        await palette.dialog.locator(`[data-e2e="palette-early-status"]`)
          .filter({ hasText: "Couldn't search. Try again." }).waitFor({ state: "attached" })
        await palette.rowsAre(commands)
        await axeCleanIn(page, `dialog[data-e2e="palette-early"]`)
      },
    },
    {
      name: "CommandPalette early answer: show called by a superseded search, or after its " +
        "answer, lists nothing",
      pageId: "ui",
      run: async (page) => {
        const palette = await openEarlyPalette(page)
        await palette.rowsAre([...notes, ...commands])
        // The empty query's call has answered and called show once more.
        await palette.answeredAtLeast(1)
        const before = await palette.answered()
        // Every row ever listed from here on, so a stale row that a later answer replaced counts too.
        const seen = await palette.dialog.evaluateHandle((dialog) => {
          const labels = new Set<string>()
          new MutationObserver(() => {
            for (const option of dialog.querySelectorAll(`[role="option"]`)) {
              labels.add(option.querySelector("span span")?.textContent ?? "")
            }
          }).observe(dialog, { subtree: true, childList: true, characterData: true })
          return labels
        })
        // "n" is superseded by "ne" once it has started, and calls show when its signal aborts.
        await page.keyboard.type("n")
        await palette.rowsAre(["New note", "Open settings", "Sign out"])
        await page.keyboard.type("e")
        await palette.rowsAre(["New note"])
        // Both calls have answered and called show once more.
        await palette.answeredAtLeast(before + 2)
        const stale = await seen.evaluate((labels) => labels.has("Stale answer"))
        if (stale) throw new Error("a late show listed the stale answer")
        await palette.rowsAre(["New note"])
      },
    },
  ]
}

/** Specs for the remote data mode of `CommandPalette`, and its rows on a phone. */
function remotePaletteSpecs(): Spec[] {
  return [
    {
      name: "CommandPalette remote: a newer query aborts the stale search's signal, and the " +
        "stale answer changes nothing when it lands after the fresh one",
      pageId: "ui",
      run: async (page) => {
        const palette = await openRemotePalette(page)
        const started = Number(await palette.counter("searches"))
        await page.keyboard.type("a")
        // "a" must really start before "p" makes it stale; a debounced query never starts.
        await palette.counterIs("searches", String(started + 1))
        await page.keyboard.type("p")
        await palette.resultsAre(["Apple", "Apricot", "Grape", "Papaya"])
        await palette.counterIs("aborted", "“a”")
        // Every search has answered, the slow, stale one for "a" included.
        await palette.counterIs("answered", String(started + 2))
        await palette.resultsAre(["Apple", "Apricot", "Grape", "Papaya"])
        await palette.headingsAre(["Fruit with A:2", "Fruit with G:1", "Fruit with P:1"])
        await palette.idle.waitFor({ state: "attached" })
      },
    },
    {
      name: "CommandPalette remote: while the next search runs the last results stay listed, " +
        "neither moving nor fading, and only after 300 ms does Searching… show beside the field",
      pageId: "ui",
      run: async (page) => {
        const palette = await openRemotePalette(page)
        // Every change to the dialog, timed, from the keystroke to the answer.
        const log = await palette.dialog.evaluateHandle((dialog) => {
          // The keystroke's own time: the palette arms its 300 ms timer from the input that
          // follows it, so no later record can be earlier than that timer's start.
          const typed = { at: Infinity }
          dialog.addEventListener("keydown", () => {
            typed.at = Math.min(typed.at, performance.now())
          }, { capture: true })
          const entries: {
            at: number
            busy: boolean
            searching: boolean
            opacity: number
            rows: number
            status: string
          }[] = []
          new MutationObserver(() => {
            const list = dialog.querySelector(`[role="listbox"]`)
            entries.push({
              at: performance.now(),
              busy: list?.getAttribute("aria-busy") === "true",
              searching: dialog.querySelector(`[data-e2e="palette-remote-searching"]`)
                ?.checkVisibility() ?? false,
              opacity: Math.min(
                ...[...dialog.querySelectorAll(`[role="option"]`)]
                  .map((option) => {
                    let opacity = 1
                    for (let node: Element | null = option; node; node = node.parentElement) {
                      opacity *= Number(getComputedStyle(node).opacity)
                    }
                    return opacity
                  }),
                1,
              ),
              rows: dialog.querySelectorAll(`[role="option"]`).length,
              status: dialog.querySelector(`[role="status"]`)?.textContent ?? "",
            })
          }).observe(dialog, {
            subtree: true,
            childList: true,
            attributes: true,
            characterData: true,
          })
          return { entries, typed }
        })
        await page.keyboard.type("a")
        await palette.status.filter({ hasText: "Searching…" }).waitFor({ state: "attached" })
        await palette.idle.waitFor({ state: "attached" })
        const { entries, typed } = await log.jsonValue()
        const busy = entries.findIndex((entry) => entry.busy)
        const slow = entries.findIndex((entry) => entry.status === "Searching…")
        const answered = entries.findIndex((entry, index) => index > busy && !entry.busy)
        if (busy < 0 || slow < 0 || answered < 0) {
          throw new Error(`busy at ${busy}, Searching… at ${slow}, answered at ${answered}`)
        }
        const first = entries[busy]
        if (first.rows !== 7 || first.status !== "" || first.searching) {
          throw new Error(
            `as the search starts: ${first.rows} rows, status "${first.status}", Searching… ` +
              `shown ${first.searching}`,
          )
        }
        // From the keystroke, not from the busy record: under load that record comes late and
        // would shorten the wait. The timer starts after the keystroke and never fires early; 1 ms
        // is the clock's rounding.
        const waited = entries[slow].at - typed.at
        if (waited < 299) throw new Error(`Searching… came ${Math.round(waited)} ms in`)
        if (entries[slow].rows !== 7 || !entries[slow].searching) {
          throw new Error(
            `with Searching… announced: ${entries[slow].rows} rows, shown beside the field ` +
              `${entries[slow].searching}`,
          )
        }
        const faded = entries.slice(busy, answered).find((entry) => entry.opacity < 1)
        if (faded) throw new Error(`a row faded to opacity ${faded.opacity} while "a" loaded`)
        const blank = entries.slice(busy, answered).find((entry) => entry.rows !== 7)
        if (blank) throw new Error(`the list fell to ${blank.rows} rows while "a" loaded`)
        return `Searching… after ${Math.round(waited)} ms, with the 7 rows kept as they were`
      },
    },
    ...(["light", "dark"] as const).flatMap((colorScheme) =>
      [390, 1280].map((width): Spec => ({
        name: `CommandPalette remote at ${width} px in the ${colorScheme} palette: while a slow ` +
          "search runs over the last results, axe finds no violation in the dialog, colour " +
          "contrast included",
        pageId: "ui",
        colorScheme,
        run: async (page) => {
          const dark = await page.evaluate(() =>
            document.documentElement.classList.contains("dark")
          )
          if (dark !== (colorScheme === "dark")) {
            throw new Error(`the page is drawn ${dark ? "dark" : "light"}, not ${colorScheme}`)
          }
          const palette = await openRemotePalette(page, width)
          // "slow" never answers: the kept rows and Searching… stay for the whole scan, however long.
          await palette.field.fill("slow")
          await palette.dialog.locator(`[data-e2e="palette-remote-searching"]`).waitFor()
          // From `sm` up the seven rows overflow the list's 384 px, so the scan meets a list that
          // scrolls: axe's `scrollable-region-focusable` has a scroll box to judge.
          const scrolls = await palette.dialog.getByRole("listbox").evaluate((list) =>
            list.scrollHeight > list.clientHeight
          )
          if (width >= 640 && !scrolls) throw new Error("the results list does not scroll")
          // Every rule runs, colour contrast included.
          const result = await axeCleanIn(page, `[data-e2e="palette-remote"]`)
          await palette.dialog.locator(`[data-e2e="palette-remote-searching"]`).waitFor()
          return `${result} pass`
        },
      }))
    ),
    {
      name: "CommandPalette remote: Enter while a search runs waits for its answer and picks its " +
        "first result, not the highlighted row of the previous query",
      pageId: "ui",
      run: async (page) => {
        const palette = await openRemotePalette(page)
        const picked = page.locator(`[data-e2e="palette-remote-picked"]`)
        await page.keyboard.type("b")
        await page.keyboard.press("Enter")
        // "b" answers 1.1 s after the keystroke: the palette is still open and nothing is picked.
        const midLoad = await page.evaluate(() => ({
          open: document.querySelector<HTMLDialogElement>(`[data-e2e="palette-remote"]`)?.open,
          picked: document.querySelector(`[data-e2e="palette-remote-picked"]`)?.textContent,
        }))
        if (!midLoad.open || midLoad.picked !== "nothing yet") {
          throw new Error(`right after Enter: open ${midLoad.open}, picked "${midLoad.picked}"`)
        }
        await picked.filter({ hasText: /^Banana$/ }).waitFor()
        await palette.dialog.waitFor({ state: "hidden" })
        await picked.and(page.locator('[data-completed="1"]')).waitFor()
      },
    },
    {
      name: "CommandPalette remote: typing again after an Enter that waits for a search drops " +
        "that Enter, so the new answer is listed, not picked",
      pageId: "ui",
      run: async (page) => {
        const palette = await openRemotePalette(page)
        const picked = page.locator(`[data-e2e="palette-remote-picked"]`)
        await page.keyboard.type("b")
        await page.keyboard.press("Enter")
        await page.keyboard.type("l")
        await palette.resultsAre(["Blackberry"])
        await palette.idle.waitFor({ state: "attached" })
        await palette.field.and(page.locator(":focus")).waitFor()
        const now = await picked.textContent()
        if (now !== "nothing yet") throw new Error(`the answer for "bl" picked "${now}"`)
      },
    },
    {
      name: "CommandPalette remote: closing the palette drops an Enter that waits for a search, " +
        "so opening it again picks nothing",
      pageId: "ui",
      run: async (page) => {
        const palette = await openRemotePalette(page)
        const picked = page.locator(`[data-e2e="palette-remote-picked"]`)
        await page.keyboard.type("b")
        await page.keyboard.press("Enter")
        await page.keyboard.press("Escape")
        await palette.dialog.waitFor({ state: "hidden" })
        await page.locator(`[data-e2e="palette-remote-open"]`).click()
        await palette.resultsAre([
          "Apple",
          "Apricot",
          "Banana",
          "Blackberry",
          "Cherry",
          "Grape",
          "Papaya",
        ])
        await palette.idle.waitFor({ state: "attached" })
        const open = await palette.dialog.isVisible()
        const now = await picked.textContent()
        if (!open || now !== "nothing yet") {
          throw new Error(`after reopening: open ${open}, picked "${now}"`)
        }
      },
    },
    {
      name: "CommandPalette remote: a rejected search shows the error, and a query nothing " +
        "matches says so",
      pageId: "ui",
      run: async (page) => {
        const palette = await openRemotePalette(page)
        await palette.field.fill("boom")
        await palette.shows("Couldn't search. Try again.")
        await palette.resultsAre([])
        await palette.field.fill("zz")
        await palette.shows("Nothing matches.")
        await palette.idle.waitFor({ state: "attached" })
      },
    },
    {
      name: "CommandPalette at 1280 px: End scrolls the listbox itself, the results' scroll box, " +
        "to the last row while focus stays in the field",
      pageId: "ui",
      run: async (page) => {
        const palette = await openRemotePalette(page)
        const list = palette.dialog.getByRole("listbox")
        /** Whether the last row is highlighted and lies inside the list's box, which scrolls. */
        const read = () =>
          list.evaluate((box) => {
            const id = document.querySelector(`[data-e2e="palette-remote"] [role="combobox"]`)
              ?.getAttribute("aria-activedescendant")
            const option = document.getElementById(id ?? "")
            const row = option?.getBoundingClientRect()
            const edge = box.getBoundingClientRect()
            return {
              last: option !== null &&
                option === [...box.querySelectorAll(`[role="option"]`)].at(-1),
              top: box.scrollTop,
              scrolls: box.scrollHeight > box.clientHeight,
              shown: row !== undefined && row.top >= edge.top && row.bottom <= edge.bottom,
            }
          })
        await palette.field.press("End")
        await page.waitForFunction(() => {
          const box = document.querySelector(`[data-e2e="palette-remote"] [role="listbox"]`)
          return box !== null && box.scrollTop > 0
        })
        const end = await read()
        if (!end.last || !end.scrolls || !end.shown) {
          throw new Error(
            `after End: last row highlighted ${end.last}, list scrolls ${end.scrolls}, ` +
              `highlighted row shown ${end.shown}`,
          )
        }
        await palette.field.and(page.locator(":focus")).waitFor()
        return `End scrolled the list to ${Math.round(end.top)} px`
      },
    },
    {
      name: "CommandPalette at 1280 px: Home after End scrolls the listbox to its top, so the " +
        "first group's heading shows above the first row",
      pageId: "ui",
      run: async (page) => {
        const palette = await openRemotePalette(page)
        const list = palette.dialog.getByRole("listbox")
        /** Waits up to 2 s until the list is at its top, or away from it, else throws `what`. */
        const scrolled = (top: boolean, what: string) =>
          page.waitForFunction(
            (atTop) => {
              const box = document.querySelector(`[data-e2e="palette-remote"] [role="listbox"]`)
              return box !== null && (box.scrollTop === 0) === atTop
            },
            top,
            { timeout: 2_000 },
          ).catch(async () => {
            throw new Error(
              `${what}: the list is at ${await list.evaluate((box) => box.scrollTop)}`,
            )
          })
        await palette.field.press("End")
        await scrolled(false, "End did not scroll the list")
        await palette.field.press("Home")
        await scrolled(true, "Home did not scroll the list to its top")
        const heading = await list.evaluate((box) => {
          const group = box.querySelector(`[role="group"]`)
          const label = document.getElementById(group?.getAttribute("aria-labelledby") ?? "")
          const own = label?.getBoundingClientRect()
          const edge = box.getBoundingClientRect()
          return {
            text: label?.textContent,
            shown: own !== undefined && own.top >= edge.top && own.bottom <= edge.bottom,
          }
        })
        if (heading.text !== "Fruit with A" || !heading.shown) {
          throw new Error(`the first heading "${heading.text}" shown ${heading.shown}`)
        }
        await palette.field.and(page.locator(":focus")).waitFor()
        return `Home showed "${heading.text}"`
      },
    },
    {
      name: "CommandPalette remote: arrow keys, End and PageDown do nothing while an Enter waits " +
        "for a search, and its answer's first row is picked with the highlight never moved",
      pageId: "ui",
      run: async (page) => {
        await page.clock.install()
        const palette = await openRemotePalette(page)
        const picked = page.locator(`[data-e2e="palette-remote-picked"]`)
        const highlight = () => palette.field.getAttribute("aria-activedescendant")
        // A paused clock: the answer for "b" (debounce, then 900 ms) comes only when the spec
        // moves the time on, however slowly the keys below land.
        await page.clock.pauseAt(Date.now() + 60_000)
        await page.keyboard.type("b")
        await page.keyboard.press("Enter")
        const before = await highlight()
        await page.keyboard.press("ArrowDown")
        await page.keyboard.press("End")
        await page.keyboard.press("PageDown")
        const after = await highlight()
        const midLoad = await page.evaluate(() => ({
          open: document.querySelector<HTMLDialogElement>(`[data-e2e="palette-remote"]`)?.open,
          picked: document.querySelector(`[data-e2e="palette-remote-picked"]`)?.textContent,
        }))
        if (!midLoad.open || midLoad.picked !== "nothing yet") {
          throw new Error(`after the keys: open ${midLoad.open}, picked "${midLoad.picked}"`)
        }
        if (before === null || after !== before) {
          throw new Error(`while the Enter waited the highlight moved from ${before} to ${after}`)
        }
        await page.clock.runFor(2_000)
        await picked.filter({ hasText: /^Banana$/ }).waitFor()
        await palette.dialog.waitFor({ state: "hidden" })
      },
    },
    {
      name: "CommandPalette at 390 px: Searching… shows on the field's lower edge, so the field " +
        "keeps its width and the rows do not move",
      pageId: "ui",
      run: async (page) => {
        const palette = await openRemotePalette(page, 390)
        const firstRow = palette.dialog.getByRole("option").first()
        const field = await palette.field.boundingBox()
        const row = await firstRow.boundingBox()
        // "slow" never answers: the last rows and Searching… stay.
        await palette.field.fill("slow")
        const label = palette.dialog.locator(`[data-e2e="palette-remote-searching"]`)
        await label.waitFor()
        const during = await palette.field.boundingBox()
        const rowDuring = await firstRow.boundingBox()
        const shown = await label.boundingBox()
        const close = await palette.dialog.locator(`[data-e2e="palette-remote-close"]`)
          .boundingBox()
        if (field === null || during === null || row === null || rowDuring === null) {
          throw new Error("the field or the first row has no box")
        }
        if (Math.abs(during.width - field.width) > 0.5) {
          throw new Error(
            `the field is ${during.width} px wide while searching, ${field.width} before`,
          )
        }
        if (Math.abs(rowDuring.y - row.y) > 0.5) {
          throw new Error(`the first row moved from ${row.y} to ${rowDuring.y}`)
        }
        // Below the typed text, which a 24 px line centres in the 48 px field, and clear of the
        // close button.
        if (
          shown === null || close === null || shown.y < during.y + during.height * 0.75 ||
          shown.x + shown.width > close.x
        ) {
          throw new Error(
            `Searching… at ${JSON.stringify(shown)}, field at ${JSON.stringify(during)}`,
          )
        }
        if (await label.getAttribute("aria-hidden") !== "true") {
          throw new Error("Searching… is not hidden from screen readers")
        }
        await palette.status.filter({ hasText: "Searching…" }).waitFor({ state: "attached" })
        return `field ${during.width} px wide before and while searching`
      },
    },
    {
      name: "CommandPalette at 390 px: the close button is a 44 px square, and the field is a " +
        "text combobox, so the browser draws no clear button of its own beside it",
      pageId: "ui",
      run: async (page) => {
        const palette = await openRemotePalette(page, 390)
        const close = await palette.dialog.locator(`[data-e2e="palette-remote-close"]`)
          .boundingBox()
        if (close === null || Math.round(close.width) !== 44 || Math.round(close.height) !== 44) {
          throw new Error(`the close button is ${close?.width}×${close?.height} px`)
        }
        const field = await palette.field.evaluate((input) => ({
          type: (input as HTMLInputElement).type,
          inputMode: (input as HTMLInputElement).inputMode,
          enterKeyHint: (input as HTMLInputElement).enterKeyHint,
        }))
        if (
          field.type !== "text" || field.inputMode !== "search" || field.enterKeyHint !== "search"
        ) {
          throw new Error(
            `the field is type ${field.type}, inputmode ${field.inputMode}, enterkeyhint ` +
              field.enterKeyHint,
          )
        }
        await palette.dialog.getByRole("combobox", { name: "Search" }).waitFor()
        return `close button ${close.width}×${close.height} px; field type ${field.type}`
      },
    },
    {
      name: "CommandPalette at 390 px: every result row is at least 44 px tall, a long label " +
        "stops at two lines and a long detail at one",
      pageId: "ui",
      run: async (page) => {
        const palette = await openRemotePalette(page, 390)
        // Short names with no detail, and the long one with its long detail.
        await palette.field.fill("e")
        await palette.dialog.getByRole("option").filter({ hasText: "Dragon fruit" }).waitFor()
        await palette.idle.waitFor({ state: "attached" })
        const read = await palette.dialog.evaluate((dialog) => {
          const lines = (element: Element | null) => {
            if (!(element instanceof HTMLElement)) return { lines: 0, clipped: false }
            const height = element.getBoundingClientRect().height
            return {
              lines: Math.round(height / parseFloat(getComputedStyle(element).lineHeight)),
              clipped: element.scrollHeight > element.clientHeight + 1,
            }
          }
          const rows = [...dialog.querySelectorAll(`[role="option"]`)]
          const long = rows.find((row) => row.textContent?.startsWith("Dragon fruit"))
          const texts = long?.querySelectorAll("span span")
          return {
            heights: rows.map((row) => row.getBoundingClientRect().height),
            label: lines(texts?.[0] ?? null),
            detail: lines(texts?.[1] ?? null),
          }
        })
        const short = read.heights.filter((height) => height < 44)
        if (read.heights.length < 2 || short.length > 0) {
          throw new Error(`row heights ${read.heights.join(", ")}`)
        }
        if (read.label.lines !== 2 || !read.label.clipped) {
          throw new Error(`label: ${read.label.lines} lines, clipped ${read.label.clipped}`)
        }
        if (read.detail.lines !== 1 || !read.detail.clipped) {
          throw new Error(`detail: ${read.detail.lines} lines, clipped ${read.detail.clipped}`)
        }
        return `row heights ${read.heights.map(Math.round).join(", ")} px`
      },
    },
    {
      name:
        "CommandPalette: Escape gives focus back to the trigger, or, with the trigger hidden, " +
        "to the element that had focus before it opened, and leaves none in the closed dialog",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 800 })
        const card = page.locator("#demo-CommandPalette")
        const trigger = card.locator(`[data-e2e="palette-local-open"]`)
        const other = card.locator(`[data-e2e="palette-remote-open"]`)
        const dialog = page.locator(`dialog[data-e2e="palette-local"]`)
        const field = dialog.getByRole("combobox")
        const closeWithEscape = async () => {
          await field.and(page.locator(":focus")).waitFor()
          await page.keyboard.press("Escape")
          await dialog.waitFor({ state: "hidden" })
        }

        await trigger.click()
        await closeWithEscape()
        await trigger.and(page.locator(":focus")).waitFor()

        // An app that opens the palette from controls of its own hides the trigger and clicks it,
        // here from a key of its own. Ctrl+F8: Ctrl+K would also open the guide's own search.
        await trigger.evaluate((button) => {
          const hidden = button as HTMLElement
          hidden.style.display = "none"
          document.addEventListener("keydown", (event) => {
            if (event.key !== "F8" || !event.ctrlKey) return
            event.preventDefault()
            hidden.click()
          })
        })
        await other.focus()
        await page.keyboard.press("Control+F8")
        await closeWithEscape()
        await other.and(page.locator(":focus")).waitFor()

        await other.evaluate((button) => (button as HTMLElement).blur())
        await page.keyboard.press("Control+F8")
        await closeWithEscape()
        // The dialog hides before its `close` event runs the handler that blurs the field, so wait
        // for focus to leave rather than read it once.
        const left = await page.waitForFunction(() => document.activeElement === document.body)
          .then(() => true, () => false)
        if (!left) {
          const focused = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80))
          throw new Error(`focus after Escape with nothing before: ${focused ?? "none"}`)
        }
      },
    },
    {
      // Moved from `pages/checks/ui/command-palette.ts` when its words became visually hidden
      // rather than not drawn (#2019).
      name: "CommandPalette at 375 px: the guide's header search is a magnifier named by words " +
        "only a screen reader gets, and its dialog fills the screen and closes by its button",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 375, height: 800 })
        const trigger = page.locator(`[data-e2e="ui-guide-search-open"]`)
        const dialog = page.locator(`dialog[data-e2e="ui-guide-search"]`)
        const field = dialog.getByRole("combobox")
        // The closed dialog's field, by CSS: a role query skips what is hidden.
        const words = await dialog.locator(`[role="combobox"]`).getAttribute("placeholder") ?? ""
        await trigger.and(page.getByRole("button", { name: words, exact: true })).waitFor()
        const drawn = await trigger.evaluate((button) => {
          const box = button.querySelector("span")?.getBoundingClientRect()
          return {
            words: box === undefined ? -1 : box.width * box.height,
            hint: button.querySelector("kbd")?.checkVisibility() ?? false,
          }
        })
        // A visually hidden box is 1 × 1 px.
        if (drawn.words < 0 || drawn.words > 1 || drawn.hint) {
          throw new Error(`the trigger draws ${JSON.stringify(drawn)}`)
        }
        await trigger.click()
        await field.and(page.locator(":focus")).waitFor()
        const sheet = await dialog.evaluate((element) => {
          const box = element.getBoundingClientRect()
          return [box.left, box.top, box.width, box.height].join() ===
            [0, 0, document.documentElement.clientWidth, innerHeight].join()
        })
        if (!sheet) throw new Error("the dialog does not fill the screen")
        await dialog.locator(`[data-e2e="ui-guide-search-close"]`).click()
        await dialog.waitFor({ state: "hidden" })
      },
    },
    {
      name: "CommandPalette remote: a new searchKey while it is open searches once more at once " +
        "and lists the new answer with nothing typed",
      pageId: "ui",
      run: async (page) => {
        const palette = await openRemotePalette(page)
        const started = Number(await palette.counter("searches"))
        await clickMangoBehindPalette(page)
        await palette.resultsAre([...REMOTE_FRUITS, "Mango"])
        await palette.idle.waitFor({ state: "attached" })
        const now = await palette.counter("searches")
        if (now !== String(started + 1)) {
          throw new Error(`searches went from ${started} to ${now}, not one more`)
        }
      },
    },
    {
      name: "CommandPalette remote: the answer a new searchKey asks for keeps the highlighted " +
        "option by its id",
      pageId: "ui",
      run: async (page) => {
        const palette = await openRemotePalette(page)
        await page.keyboard.press("ArrowDown")
        await palette.field.and(page.locator(`[aria-activedescendant$="-result-Apricot"]`))
          .waitFor()
        await clickMangoBehindPalette(page)
        await palette.resultsAre([...REMOTE_FRUITS, "Mango"])
        await palette.idle.waitFor({ state: "attached" })
        const highlight = await palette.field.getAttribute("aria-activedescendant")
        if (!highlight?.endsWith("-result-Apricot")) {
          throw new Error(`after the new answer the highlight is ${highlight}, not Apricot`)
        }
      },
    },
    {
      name: "CommandPalette remote: a new searchKey while it is closed starts no search, and " +
        "opening lists the new answer",
      pageId: "ui",
      run: async (page) => {
        const palette = await openRemotePalette(page)
        await page.keyboard.press("Escape")
        await palette.dialog.waitFor({ state: "hidden" })
        const started = await palette.counter("searches")
        const mango = page.locator(`[data-e2e="palette-remote-mango"]`)
        await mango.click()
        // The label flips as the stock changes; a search the new key started would follow at once.
        await mango.filter({ hasText: "Remove Mango" }).waitFor()
        await hold(300)
        const now = await palette.counter("searches")
        if (now !== started) throw new Error(`searches went from ${started} to ${now} while closed`)
        await page.locator(`[data-e2e="palette-remote-open"]`).click()
        await palette.resultsAre([...REMOTE_FRUITS, "Mango"])
      },
    },
    {
      name: "CommandPalette remote: reopened before its close event has arrived, it lists what " +
        "is typed and keeps the page locked, and closing it aborts, unlocks and focuses the " +
        "trigger",
      pageId: "ui",
      run: async (page) => {
        // https://github.com/spy4x/preact-components/issues/2349
        const palette = await openRemotePalette(page)
        const closes = await palette.dialog.evaluate((dialog) => {
          let closes = 0
          dialog.addEventListener("close", () => closes++)
          ;(dialog as HTMLDialogElement).close()
          document.querySelector<HTMLButtonElement>(`[data-e2e="palette-remote-open"]`)?.click()
          const field = dialog.querySelector("input") as HTMLInputElement
          field.value = "ap"
          field.dispatchEvent(new Event("input", { bubbles: true }))
          return closes
        })
        if (closes !== 0) throw new Error("the close event arrived before the palette reopened")
        await palette.resultsAre(["Apple", "Apricot", "Grape", "Papaya"]).catch(async () => {
          const listed = await palette.dialog.getByRole("option").allTextContents()
          throw new Error(`reopened within a frame, "ap" listed ${JSON.stringify(listed)}`)
        })
        const overflow = await page.evaluate(async () => {
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
          return getComputedStyle(document.scrollingElement!).overflowY
        })
        if (overflow !== "hidden") {
          throw new Error(`the page behind the reopened palette has overflow ${overflow}`)
        }
        // A single close still cleans up. "slow" never answers, so its search is still running.
        const started = Number(await palette.counter("searches"))
        await palette.field.fill("slow")
        await palette.counterIs("searches", String(started + 1))
        await page.keyboard.press("Escape")
        await palette.dialog.waitFor({ state: "hidden" })
        await palette.counterIs("aborted", "“slow”")
        await page.locator(`[data-e2e="palette-remote-open"]:focus`).waitFor()
        await page.waitForFunction(() =>
          getComputedStyle(document.scrollingElement!).overflowY !== "hidden"
        ).catch(() => {
          throw new Error("the page stayed locked after the reopened palette closed")
        })
      },
    },
  ]
}

/** The remote palette's answer for the empty query, in order, before Mango is stocked. */
const REMOTE_FRUITS = ["Apple", "Apricot", "Banana", "Blackberry", "Cherry", "Grape", "Papaya"]

/**
 * Clicks the card's "Add Mango in 1 s" button while the modal palette covers it, as a host's data
 * that changes in the background would, and leaves the open palette to see the stock change.
 */
function clickMangoBehindPalette(page: Page) {
  return page.locator(`[data-e2e="palette-remote-mango"]`).evaluate((button) =>
    (button as HTMLButtonElement).click()
  )
}

/**
 * The commands `CommandPalette` on its card, opened at `width`: its dialog, its rows by label, its
 * status line and what the card says ran.
 *
 * @param page The guide's UI page.
 * @param width The window's width.
 */
async function openCommandsPalette(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 })
  const card = page.locator("#demo-CommandPalette")
  const dialog = page.locator(`dialog[data-e2e="palette-commands"]`)
  const field = dialog.getByRole("combobox")
  await card.locator(`[data-e2e="palette-commands-open"]`).click()
  await field.and(page.locator(":focus")).waitFor()
  const row = (label: string) => dialog.getByRole("option").filter({ hasText: label })
  return {
    dialog,
    field,
    row,
    status: dialog.locator(`[data-e2e="palette-commands-status"]`),
    ran: card.locator(`[data-e2e="palette-commands-ran"]`),
    /** Waits until the highlighted row is the one labelled `label`. */
    activeIs: (label: string) =>
      page.waitForFunction(
        (wanted) => {
          const dialog = document.querySelector(`dialog[data-e2e="palette-commands"]`)
          const id = dialog?.querySelector(`[role="combobox"]`)?.getAttribute(
            "aria-activedescendant",
          )
          return document.getElementById(id ?? "")?.querySelector("span span")?.textContent ===
            wanted
        },
        label,
      ),
  }
}

/** Specs for the icon trigger: its tooltip, its hotkey and where focus goes. */
function iconTriggerSpecs(): Spec[] {
  return (["light", "dark"] as const).map((colorScheme): Spec => ({
    name: `CommandPalette icon trigger in the ${colorScheme} palette: hovering or focusing it ` +
      "shows a tooltip with its name and Ctrl+Shift+K that axe passes, the hotkey opens it, and " +
      "Escape gives focus back to it",
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      await page.setViewportSize({ width: 1280, height: 800 })
      const card = page.locator("#demo-CommandPalette")
      const trigger = card.locator(`button[data-e2e="palette-icon-open"]`)
      const group = `#demo-CommandPalette [role="group"]:has(> [data-e2e="palette-icon-open"])`
      const tip = page.locator(group).locator(`[role="tooltip"]`)
      const dialog = page.locator(`dialog[data-e2e="palette-icon"]`)
      await trigger.scrollIntoViewIfNeeded()
      if (await trigger.getAttribute("aria-label") !== "Jump to…") {
        throw new Error(`the trigger is named "${await trigger.getAttribute("aria-label")}"`)
      }
      await tip.waitFor({ state: "hidden" })
      await trigger.hover()
      await tip.waitFor()
      const words = (await tip.textContent())?.replace(/\s+/g, "")
      if (words !== "Jumpto…Ctrl+Shift+K") throw new Error(`the tooltip says "${words}"`)
      await axeCleanIn(page, group)
      await page.mouse.move(0, 0)
      await tip.waitFor({ state: "hidden" })
      await trigger.focus()
      await tip.waitFor()
      // The tooltip only shows what the button already says, its name and aria-keyshortcuts.
      const described = await trigger.getAttribute("aria-describedby")
      if (described !== null) throw new Error(`the trigger is described by "${described}"`)
      await page.keyboard.press("Control+Shift+K")
      await dialog.getByRole("combobox").and(page.locator(":focus")).waitFor()
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "hidden" })
      await trigger.and(page.locator(":focus")).waitFor()
    },
  }))
}

/** Specs for command rows: icon, state badge, shortcut, `keepOpen` and `disabledReason`. */
function commandPaletteSpecs(): Spec[] {
  return [
    {
      name: "CommandPalette hides both action hints on a disabled row and restores them on ArrowUp",
      pageId: "ui",
      run: async (page) => {
        const palette = await openCommandsPalette(page, 1440)
        const keys = palette.dialog.locator('[data-e2e="palette-commands-keys"]')
        await palette.field.press("ArrowDown")
        await palette.field.press("ArrowDown")
        await palette.activeIs("Sync now")
        await keys.getByText(/move$/).waitFor()
        if (
          await keys.locator("[data-hotkey-hint]").count() !== 2 ||
          /open|alternative/.test(await keys.innerText())
        ) {
          throw new Error(`Expected only the arrow keys on Sync now, saw ${await keys.innerText()}`)
        }
        await axeCleanIn(page, 'dialog[data-e2e="palette-commands"]')
        await palette.field.press("ArrowUp")
        await palette.activeIs("New note")
        for (const hint of ["move", "open", "alternative"]) {
          if (!await keys.getByText(hint).isVisible()) {
            throw new Error(`Missing ${hint} hint on New note`)
          }
        }
        await palette.field.press("Alt+ArrowDown")
        if (
          await palette.field.getAttribute("aria-activedescendant") !== null ||
          await keys.locator("[data-hotkey-hint]").count() !== 2
        ) throw new Error("Expected only movement hints without a highlighted command")
      },
    },
    {
      name: "CommandPalette dismissal: Tab and Enter leave disabled submenus and text prompts shut",
      pageId: "ui",
      run: async (page) => {
        const palette = await openCommandsPalette(page, 1440)
        for (const label of ["Account", "Security"]) {
          await palette.field.fill(label)
          await palette.activeIs(label)
          await palette.field.press("Tab")
          if (await palette.field.inputValue() !== "") throw new Error(`Tab did not enter ${label}`)
        }
        await palette.row("Devices").waitFor()
        await axeCleanIn(page, 'dialog[data-e2e="palette-commands"]')
        for (
          const [label, reason] of [
            ["Devices", "Needs a connection"],
            ["Add recovery email", "Verify your password first"],
          ]
        ) {
          for (const key of ["Tab", "Enter"]) {
            await palette.field.fill(label)
            await palette.activeIs(label)
            await palette.field.press(key)
            if (await palette.field.inputValue() !== label) {
              throw new Error(`${key} entered disabled ${label}`)
            }
            await palette.status.filter({ hasText: reason }).waitFor({ state: "attached" })
            await palette.field.and(page.locator(":focus")).waitFor()
          }
        }
      },
    },
    {
      name: "CommandPalette commands: a row shows its icon, its state badge and its shortcut's " +
        "keys at 1440 px, and at 390 px the keys and the hint beside the badge hide",
      pageId: "ui",
      run: async (page) => {
        const palette = await openCommandsPalette(page, 1440)
        const theme = palette.row("Theme")
        await theme.locator("svg").waitFor()
        await theme.locator(`[id$="-state"]`).filter({ hasText: /^Light$/ }).waitFor()
        await theme.locator("[data-hotkey-hint]").waitFor()
        await theme.getByText("Setting", { exact: true }).waitFor()
        const shortcut = await theme.getAttribute("aria-keyshortcuts")
        if (shortcut !== "Control+Shift+L") throw new Error(`aria-keyshortcuts is ${shortcut}`)
        await page.setViewportSize({ width: 390, height: 800 })
        await theme.locator("[data-hotkey-hint]").waitFor({ state: "hidden" })
        await theme.getByText("Setting", { exact: true }).waitFor({ state: "hidden" })
        await theme.locator(`[id$="-state"]`).filter({ hasText: /^Light$/ }).waitFor()
        await theme.locator("svg").waitFor()
      },
    },
    {
      name: "CommandPalette commands: Enter on a kept-open toggle runs it, changes its badge in " +
        "place with the palette open and the row still highlighted, and announces the new state",
      pageId: "ui",
      run: async (page) => {
        const palette = await openCommandsPalette(page, 1440)
        const badge = palette.row("Theme").locator(`[id$="-state"]`)
        await palette.activeIs("Theme")
        await page.keyboard.press("Enter")
        await badge.filter({ hasText: /^Dark$/ }).waitFor()
        await palette.status.filter({ hasText: /^Theme: Dark$/ }).waitFor({ state: "attached" })
        await palette.field.and(page.locator(":focus")).waitFor()
        await palette.activeIs("Theme")
        await page.keyboard.press("Enter")
        await badge.filter({ hasText: /^Light$/ }).waitFor()
        await palette.status.filter({ hasText: /^Theme: Light$/ }).waitFor({ state: "attached" })
        if (!await palette.dialog.isVisible()) throw new Error("the toggle closed the palette")
        const ran = await palette.ran.textContent()
        if (ran !== "nothing yet") throw new Error(`the toggle also picked: ${ran}`)
      },
    },
    {
      name: "CommandPalette commands: a disabled row shows its reason, the arrow keys stop on " +
        "it, hovering does not light it, and Enter or a click runs nothing, keeps the palette " +
        "open with focus in the field and says the reason; Enter on a plain command runs it " +
        "and closes",
      pageId: "ui",
      run: async (page) => {
        const palette = await openCommandsPalette(page, 1440)
        const sync = palette.row("Sync now")
        await sync.and(page.locator(`[aria-disabled="true"]`)).waitFor()
        await sync.getByText("Needs a connection", { exact: true }).waitFor()
        await page.keyboard.press("ArrowDown")
        await page.keyboard.press("ArrowDown")
        await palette.activeIs("Sync now")
        await page.keyboard.press("Enter")
        await palette.status.filter({ hasText: /^Needs a connection$/ }).waitFor({
          state: "attached",
        })
        await page.keyboard.press("ArrowUp")
        await palette.activeIs("New note")
        await sync.hover()
        const background = await sync.evaluate((row) => getComputedStyle(row).backgroundColor)
        if (background !== "rgba(0, 0, 0, 0)") {
          throw new Error(`the hovered disabled row is lit: ${background}`)
        }
        // Playwright will not click an `aria-disabled` element on its own; a person still can.
        await sync.click({ force: true })
        if (!await palette.dialog.isVisible()) throw new Error("a disabled row closed the palette")
        await palette.field.and(page.locator(":focus")).waitFor()
        const ran = await palette.ran.textContent()
        if (ran !== "nothing yet") throw new Error(`a disabled row ran: ${ran}`)
        await page.keyboard.press("Enter")
        await palette.dialog.waitFor({ state: "hidden" })
        await palette.ran.filter({ hasText: /^New note$/ }).waitFor()
      },
    },
    ...(["light", "dark"] as const).flatMap((colorScheme) =>
      [390, 1440].map((width): Spec => ({
        name: `CommandPalette commands at ${width} px in the ${colorScheme} palette: axe finds ` +
          "no violation in the dialog with icons, a state badge, keys and a disabled row, colour " +
          "contrast included",
        pageId: "ui",
        colorScheme,
        run: async (page) => {
          const palette = await openCommandsPalette(page, width)
          await palette.row("Sign out").waitFor()
          return await axeCleanIn(page, `dialog[data-e2e="palette-commands"]`)
        },
      }))
    ),
    ...(["light", "dark", "ink"] as const).map((scheme): Spec => ({
      name: `CommandPalette highlighted detail in the ${scheme} palette: axe finds no ` +
        "violation, colour contrast included, on a highlighted row with a detail, with the " +
        "default accent and a darker blue one (#1288)",
      pageId: "ui",
      colorScheme: scheme === "light" ? "light" : "dark",
      run: async (page) => {
        // Ink is the near-black dark palette, drawn by `data-theme="ink"` on the dark page.
        if (scheme === "ink") {
          await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
        }
        const palette = await openCommandsPalette(page, 1440)
        await page.keyboard.type("account")
        await palette.activeIs("Account")
        await page.keyboard.press("Tab")
        await palette.row("Billing").waitFor()
        await page.keyboard.press("ArrowDown")
        await palette.activeIs("Billing")
        const ratios: string[] = []
        // The default accent, then Pursekin's, a darker blue, set on the root as its brand
        // stylesheet does; the scale derives from it.
        for (const accent of [undefined, "oklch(0.48 0.19 262)"]) {
          await page.evaluate((value) => {
            const root = document.documentElement.style
            if (value === undefined) root.removeProperty("--color-accent")
            else root.setProperty("--color-accent", value)
          }, accent)
          const passes = await axeCleanPassesIn(page, `dialog[data-e2e="palette-commands"]`)
          const nodes = passes.find(({ id }) => id === "color-contrast")?.nodes
          const measured = ["label", "detail"].map((part) => {
            const matches = nodes?.filter(({ target }) =>
              target.join(" ").endsWith(`result-billing-${part}`)
            )
            if (matches?.length !== 1) {
              throw new Error(`axe measured ${matches?.length ?? 0} Billing ${part} nodes`)
            }
            return `${part} ${matches[0].any[0]?.data?.contrastRatio}`
          })
          ratios.push(`${accent ?? "default"}: ${measured.join(", ")}`)
        }
        return ratios.join("; ")
      },
    })),
  ]
}

/** Specs for the palette's keys: the alternative pick, groups, submenus, text rows and ">". */
function paletteKeySpecs(): Spec[] {
  return [
    {
      name: "CommandPalette keys: Ctrl+Enter, a middle click and a Ctrl+click each pick a row " +
        "the alternative way and close the palette",
      pageId: "ui",
      run: async (page) => {
        let palette = await openCommandsPalette(page, 1440)
        await page.keyboard.type("sign out")
        await palette.activeIs("Sign out")
        await page.keyboard.press("Control+Enter")
        await palette.dialog.waitFor({ state: "hidden" })
        await palette.ran.filter({ hasText: /^Sign out \(alternative\)$/ }).waitFor()
        palette = await openCommandsPalette(page, 1440)
        await palette.row("New note").click({ button: "middle" })
        await palette.dialog.waitFor({ state: "hidden" })
        await palette.ran.filter({ hasText: /^New note \(alternative\)$/ }).waitFor()
        palette = await openCommandsPalette(page, 1440)
        await palette.row("Sign out").click({ modifiers: ["ControlOrMeta"] })
        await palette.dialog.waitFor({ state: "hidden" })
        await palette.ran.filter({ hasText: /^Sign out \(alternative\)$/ }).waitFor()
      },
    },
    {
      name: "CommandPalette keys: PageDown and PageUp move the highlight to the first row of " +
        "the next and the previous group, and stop at the first and the last group",
      pageId: "ui",
      run: async (page) => {
        const palette = await openCommandsPalette(page, 1440)
        await palette.activeIs("Theme")
        await page.keyboard.press("PageUp")
        // Had PageUp wrapped round to the last group, PageDown would stay there.
        await page.keyboard.press("PageDown")
        await palette.activeIs("New note")
        await page.keyboard.press("ArrowDown")
        await palette.activeIs("Sync now")
        await page.keyboard.press("PageDown")
        await palette.activeIs("Add a task")
        await page.keyboard.press("PageDown")
        // Had PageDown wrapped round to the first group, PageUp would stay there.
        await page.keyboard.press("PageUp")
        await palette.activeIs("New note")
        await page.keyboard.press("PageUp")
        await palette.activeIs("Theme")
        await palette.field.and(page.locator(":focus")).waitFor()
      },
    },
    {
      name: "CommandPalette keys: Tab on a text row puts its label before the empty field and " +
        "lists that row alone with the typed text, with a placeholder; Enter with nothing typed " +
        "shows and says to type first, again on each Enter, which typing clears along with the " +
        "row's hint; Backspace in the empty field goes back, and Enter passes the text; axe finds " +
        "no violation in the text mode",
      pageId: "ui",
      run: async (page) => {
        const palette = await openCommandsPalette(page, 1440)
        const path = palette.dialog.locator(`[data-e2e="palette-commands-path"]`)
        await page.keyboard.type("add a")
        await palette.activeIs("Add a task")
        await page.keyboard.press("Tab")
        await path.filter({ hasText: /^Add a task$/ }).waitFor()
        await palette.dialog.getByRole("combobox", { name: "Add a task" }).waitFor()
        await palette.field.and(page.locator(":focus")).waitFor()
        const placeholder = await palette.field.getAttribute("placeholder")
        if (placeholder !== "Type here…") throw new Error(`the placeholder is "${placeholder}"`)
        const hint = palette.row("Add a task").getByText("Type its name", { exact: true })
        await hint.waitFor()
        await page.keyboard.press("Enter")
        await palette.status.filter({ hasText: /^Type the text first\.$/ }).waitFor()
        // The status line is always in the page; "drawn" means more than the 1px of `sr-only`.
        const drawn = async () => ((await palette.status.boundingBox())?.width ?? 0) > 1
        if (!await drawn()) throw new Error("Enter with nothing typed drew no notice")
        await page.keyboard.type("buy milk")
        await palette.row("Add a task: “buy milk”").waitFor()
        await hint.waitFor({ state: "detached" })
        if (await drawn()) throw new Error("typing left the notice line drawn")
        const said = await palette.status.textContent()
        if (said?.includes("Type the text first.")) throw new Error(`typing left "${said}"`)
        const rows = await palette.dialog.getByRole("option").count()
        if (rows !== 1) throw new Error(`the text mode lists ${rows} rows`)
        if (!await palette.dialog.isVisible()) throw new Error("Enter with no text closed it")
        const ran = await palette.ran.textContent()
        if (ran !== "nothing yet") throw new Error(`Enter with no text picked: ${ran}`)
        await axeCleanIn(page, `dialog[data-e2e="palette-commands"]`)
        for (let typed = 0; typed < "buy milk".length; typed++) {
          await page.keyboard.press("Backspace")
        }
        // The field is empty again but still in the text mode: Enter shows the line again, and a
        // second Enter changes the live region again so a screen reader repeats it. The browser
        // tells a screen reader only what it lays out, so a laid-out frame must hold the empty
        // line, still drawn: a resize of the line while it is empty and wider than 1px.
        await page.keyboard.press("Enter")
        await palette.status.filter({ hasText: /^Type the text first\.$/ }).waitFor()
        await palette.status.evaluate((line) => {
          new ResizeObserver(([entry]) => {
            if (line.textContent === "" && entry.contentRect.width > 1) {
              line.dataset.emptyLaidOut = "yes"
            }
          }).observe(line)
        })
        await page.keyboard.press("Enter")
        const emptied = palette.status.and(page.locator(`[data-empty-laid-out="yes"]`))
        await emptied.waitFor({ state: "attached", timeout: 3000 }).catch(() => {
          throw new Error("a second empty Enter laid out no empty line, so it is not said again")
        })
        await palette.status.filter({ hasText: /^Type the text first\.$/ }).waitFor()
        await page.keyboard.press("Backspace")
        await path.waitFor({ state: "detached" })
        const query = await palette.field.inputValue()
        if (query !== "add a") throw new Error(`back at the top the field holds "${query}"`)
        await palette.activeIs("Add a task")
        await page.keyboard.press("Enter")
        await path.waitFor()
        await page.keyboard.type("  buy milk ")
        await page.keyboard.press("Enter")
        await palette.dialog.waitFor({ state: "hidden" })
        await palette.ran.filter({ hasText: /^Add a task: “buy milk”$/ }).waitFor()
      },
    },
    {
      name: "CommandPalette keys: Tab or Enter on a row with children lists them under a path, " +
        "filtered by the query, two levels deep; Backspace in the empty field goes back a " +
        "level with the parent row highlighted; the back button and a click work too; a child " +
        "is picked; a row with children alone is described as having more options; axe finds " +
        "no violation in a submenu",
      pageId: "ui",
      run: async (page) => {
        let palette = await openCommandsPalette(page, 1440)
        const path = palette.dialog.locator(`[data-e2e="palette-commands-path"]`)
        const labels = () =>
          palette.dialog.getByRole("option").evaluateAll((rows) =>
            rows.map((row) => row.querySelector("span span")?.textContent).join("|")
          )
        const account = palette.dialog.getByRole("option", { name: "Account", exact: true })
        /** The text of the element `row` is described by, or null. */
        const description = (row: Locator) =>
          row.evaluate((row) => {
            const id = row.getAttribute("aria-describedby")
            return id === null ? null : document.getElementById(id)?.textContent ?? ""
          })
        const more = await description(account)
        if (more !== "Has more options") throw new Error(`Account is described by "${more}"`)
        // Account is the seventh row, so going back can only highlight it on purpose.
        await page.keyboard.press("PageDown")
        await page.keyboard.press("PageDown")
        await page.keyboard.press("ArrowDown")
        await palette.activeIs("Account")
        await page.keyboard.press("Tab")
        await path.filter({ hasText: /^Account$/ }).waitFor()
        await palette.row("Billing").waitFor()
        const children = await labels()
        if (children !== "Profile|Billing|Security") throw new Error(`children: ${children}`)
        const plain = await description(palette.row("Profile"))
        if (plain !== null) throw new Error(`Profile is described by "${plain}"`)
        await axeCleanIn(page, `dialog[data-e2e="palette-commands"]`)
        await page.keyboard.type("sec")
        await palette.activeIs("Security")
        await page.keyboard.press("Enter")
        await path.filter({ hasText: /^Account › Security$/ }).waitFor()
        await palette.row("Two-step sign-in").waitFor()
        await page.keyboard.press("Backspace")
        await path.filter({ hasText: /^Account$/ }).waitFor()
        const query = await palette.field.inputValue()
        if (query !== "sec") throw new Error(`back in Account the field holds "${query}"`)
        for (let typed = 0; typed < "sec".length; typed++) await page.keyboard.press("Backspace")
        await palette.row("Profile").waitFor()
        await page.keyboard.press("ArrowDown")
        await page.keyboard.press("ArrowDown")
        await palette.activeIs("Security")
        await page.keyboard.press("Enter")
        await path.filter({ hasText: /^Account › Security$/ }).waitFor()
        await page.keyboard.press("Backspace")
        await path.filter({ hasText: /^Account$/ }).waitFor()
        await palette.activeIs("Security")
        await page.keyboard.press("Backspace")
        await path.waitFor({ state: "detached" })
        await palette.activeIs("Account")
        await account.click()
        await path.filter({ hasText: /^Account$/ }).waitFor()
        await palette.dialog.locator(`[data-e2e="palette-commands-back"]`).click()
        await path.waitFor({ state: "detached" })
        await palette.field.and(page.locator(":focus")).waitFor()
        await palette.activeIs("Account")
        await page.keyboard.press("Tab")
        await palette.row("Profile").waitFor()
        await page.keyboard.press("Escape")
        await palette.dialog.waitFor({ state: "hidden" })
        palette = await openCommandsPalette(page, 1440)
        await path.waitFor({ state: "detached" })
        await page.keyboard.type("acc")
        await page.keyboard.press("Enter")
        await page.keyboard.press("Enter")
        await palette.dialog.waitFor({ state: "hidden" })
        await palette.ran.filter({ hasText: /^Profile$/ }).waitFor()
      },
    },
    {
      name: "CommandPalette keys: Tab on a row with neither children nor text leaves the field " +
        "for the next control",
      pageId: "ui",
      run: async (page) => {
        const palette = await openCommandsPalette(page, 1440)
        await palette.activeIs("Theme")
        await page.keyboard.press("Tab")
        await palette.dialog.locator(`[data-e2e="palette-commands-close"]:focus`).waitFor()
      },
    },
    {
      name: 'CommandPalette keys: the empty field hints at ">", which lists only the ' +
        "commands, filtered by the rest of the query",
      pageId: "ui",
      run: async (page) => {
        const palette = await openCommandsPalette(page, 1440)
        const hint = palette.dialog.getByText("> for commands", { exact: true })
        await hint.waitFor()
        const described = await palette.field.getAttribute("aria-describedby")
        if (described !== await hint.getAttribute("id")) {
          throw new Error(`the field is described by ${described}`)
        }
        const account = palette.dialog.getByRole("option", { name: "Account", exact: true })
        await account.waitFor()
        await page.keyboard.type(">")
        await hint.waitFor({ state: "detached" })
        await account.waitFor({ state: "detached" })
        const rows = await palette.dialog.getByRole("option").evaluateAll((rows) =>
          rows.map((row) => row.querySelector("span span")?.textContent).join("|")
        )
        if (rows !== "Theme|New note|Sync now|Sign out|Jump to the log") {
          throw new Error(`">" lists ${rows}`)
        }
        await page.keyboard.type(" sign")
        await palette.row("New note").waitFor({ state: "detached" })
        await palette.activeIs("Sign out")
        const count = await palette.dialog.getByRole("option").count()
        if (count !== 1) throw new Error(`"> sign" lists ${count} rows`)
      },
    },
    {
      name: 'CommandPalette on a right-to-left page: the English "> for commands" hint reads ' +
        'left to right, its ">" laid out left to right before the words; axe finds no violation',
      pageId: "ui",
      run: async (page) => {
        await page.evaluate(() => document.documentElement.dir = "rtl")
        const palette = await openCommandsPalette(page, 1440)
        const hint = palette.dialog.getByText("> for commands", { exact: true })
        await hint.waitFor()
        const layout = await hint.evaluate((hint) => {
          const kbd = hint.querySelector("kbd")
          const words = document.createRange()
          words.selectNodeContents(hint.lastChild ?? hint)
          return {
            direction: kbd === null ? "no kbd" : getComputedStyle(kbd).direction,
            kbdRight: kbd?.getBoundingClientRect().right ?? Infinity,
            wordsLeft: words.getBoundingClientRect().left,
          }
        })
        if (layout.direction !== "ltr") throw new Error(`">" is laid out ${layout.direction}`)
        if (layout.kbdRight > layout.wordsLeft) {
          throw new Error(
            `">" ends at ${layout.kbdRight}, after the words start at ${layout.wordsLeft}`,
          )
        }
        await axeCleanIn(page, `dialog[data-e2e="palette-commands"]`)
      },
    },
    {
      name: "CommandPalette keys: a command that moves focus elsewhere keeps it there once the " +
        "palette has closed, rather than focus going back to the trigger",
      pageId: "ui",
      run: async (page) => {
        const palette = await openCommandsPalette(page, 1440)
        await page.keyboard.type("jump")
        await palette.activeIs("Jump to the log")
        // Marks the dialog once its `close` event, where the palette restores focus, has run.
        await palette.dialog.evaluate((dialog) =>
          dialog.addEventListener(
            "close",
            () => setTimeout(() => dialog.setAttribute("data-close-ran", "")),
            { once: true },
          )
        )
        await page.keyboard.press("Enter")
        await palette.dialog.and(page.locator("[data-close-ran]")).waitFor({ state: "attached" })
        await page.locator(`[data-e2e="palette-commands-ran"]:focus`).waitFor()
      },
    },
  ]
}

/**
 * A `CommandPalette` on its card, opened at `width`: its dialog, its field, its group headings with
 * their rows, and its count region. `which` is the demo's `dataE2E`: `"palette-recent"` keeps its
 * picks under a `storageKey`, `"palette-commands"` keeps none.
 *
 * @param page The guide's UI page.
 * @param which The demo's `dataE2E`.
 * @param width The window's width.
 */
async function openPinnedPalette(page: Page, which: string, width = 1440) {
  await page.setViewportSize({ width, height: 800 })
  const dialog = page.locator(`dialog[data-e2e="${which}"]`)
  const field = dialog.getByRole("combobox")
  await page.locator(`#demo-CommandPalette [data-e2e="${which}-open"]`).click()
  await field.and(page.locator(":focus")).waitFor()
  return {
    dialog,
    field,
    count: dialog.locator(`[data-e2e="${which}-count"]`),
    status: dialog.locator(`[data-e2e="${which}-status"]`),
    keys: dialog.locator(`[data-e2e="${which}-keys"]`),
    /** Waits until the group headings and their rows are exactly `wanted`, "Heading: A, B". */
    groupsAre: (wanted: readonly string[]) =>
      page.waitForFunction(
        ([selector, expected]) =>
          [...document.querySelectorAll(`${selector} [role="group"]`)].map((group) =>
            `${
              document.getElementById(group.getAttribute("aria-labelledby") ?? "")?.textContent
            }: ${
              [...group.querySelectorAll(`[role="option"]`)]
                .map((row) => row.querySelector("span span")?.textContent).join(", ")
            }`
          ).join(" | ") === expected,
        [`dialog[data-e2e="${which}"]`, wanted.join(" | ")] as const,
      ),
    /** Waits until the first group's heading is `heading` with `rows` under it. */
    firstGroupIs: (heading: string, rows: readonly string[]) =>
      page.waitForFunction(
        ([selector, expected]) => {
          const group = document.querySelector(`${selector} [role="group"]`)
          const label = document.getElementById(group?.getAttribute("aria-labelledby") ?? "")
          const names = [...group?.querySelectorAll(`[role="option"]`) ?? []]
            .map((row) => row.querySelector("span span")?.textContent).join(", ")
          return `${label?.textContent}: ${names}` === expected
        },
        [`dialog[data-e2e="${which}"]`, `${heading}: ${rows.join(", ")}`] as const,
      ),
    /** The group headings listed now. */
    headings: () => dialog.locator(`[role="group"] > [role="presentation"]`).allTextContents(),
  }
}

/** Picks the row `query` finds first in the remembering palette, which closes it. */
async function pickRecent(page: Page, query: string) {
  const palette = await openPinnedPalette(page, "palette-recent")
  await page.keyboard.type(query)
  await palette.dialog.getByRole("option").first().waitFor()
  await page.keyboard.press("Enter")
  await palette.dialog.waitFor({ state: "hidden" })
}

/** Reloads the guide and waits for it to hydrate again. */
async function reload(page: Page) {
  await page.reload()
  await page.locator(`html[data-hydrated="true"]`).waitFor()
}

/** Specs for the Recent picks, the Best match row, the result count and the key hints (#1235). */
function pinnedRowSpecs(): Spec[] {
  const key = "ui-guide:command-palette-recent"
  return [
    {
      name: "CommandPalette recent: the empty query and a punctuation-only one list the last " +
        "picks under Recent, newest first and each once, after a reload too, and Forget recent " +
        "picks clears them",
      pageId: "ui",
      run: async (page) => {
        let palette = await openPinnedPalette(page, "palette-recent")
        const before = await palette.headings()
        if (before.includes("Recent")) throw new Error(`Recent before any pick: ${before}`)
        await page.keyboard.press("Escape")
        await pickRecent(page, "sign")
        await pickRecent(page, "new note")
        await pickRecent(page, "sign")
        await reload(page)
        palette = await openPinnedPalette(page, "palette-recent")
        await palette.firstGroupIs("Recent", ["Sign out", "New note"])
        const signOut = await palette.dialog.getByRole("option", { name: "Sign out" }).count()
        if (signOut !== 1) throw new Error(`Sign out is listed ${signOut} times`)
        // Punctuation alone counts as the empty query.
        await page.keyboard.type("?")
        await palette.firstGroupIs("Recent", ["Sign out", "New note"])
        await page.keyboard.press("Backspace")
        // A query lists by relevance, without the Recent group.
        await page.keyboard.type("acc")
        await palette.dialog.getByRole("option", { name: "Account" }).waitFor()
        if ((await palette.headings()).includes("Recent")) throw new Error("Recent on a query")
        await page.keyboard.press("Escape")
        await page.locator(`[data-e2e="palette-recent-forget"]`).click()
        palette = await openPinnedPalette(page, "palette-recent")
        await palette.dialog.getByRole("option", { name: "Theme" }).waitFor()
        const after = await palette.headings()
        if (after.includes("Recent")) throw new Error(`Recent after forgetting: ${after}`)
      },
    },
    {
      name: "CommandPalette recent: a stored id no option has is skipped, and broken JSON, a " +
        "non-array or an oversized value lists no Recent group and is replaced by the next pick",
      pageId: "ui",
      run: async (page) => {
        const store = (value: string) =>
          page.evaluate(([name, raw]) => localStorage.setItem(name, raw), [key, value] as const)
        await store(JSON.stringify(["gone", "sign-out", 7, "gone-too", "theme"]))
        let palette = await openPinnedPalette(page, "palette-recent")
        await palette.firstGroupIs("Recent", ["Sign out", "Theme"])
        await page.keyboard.press("Escape")
        // An oversized value names a real option, so only the length cap keeps it out.
        const oversized = JSON.stringify(["sign-out", "x".repeat(8200)])
        for (const raw of [`["sign-out"`, `{"0":"sign-out"}`, oversized]) {
          await store(raw)
          palette = await openPinnedPalette(page, "palette-recent")
          await palette.dialog.getByRole("option", { name: "Theme" }).waitFor()
          const headings = await palette.headings()
          if (headings.includes("Recent")) {
            throw new Error(`${raw.slice(0, 20)} listed Recent: ${headings}`)
          }
          await page.keyboard.press("Escape")
        }
        await pickRecent(page, "sign")
        const stored = await page.evaluate((name) => localStorage.getItem(name), key)
        if (stored !== `["sign-out"]`) throw new Error(`stored after a pick: ${stored}`)
      },
    },
    {
      name: "CommandPalette recent: with storage blocked the palette opens, picks and lists no " +
        "Recent group, and nothing throws",
      pageId: "ui",
      run: async (page) => {
        const errors: string[] = []
        page.on("pageerror", (error) => errors.push(error.message))
        await page.addInitScript(() => {
          Object.defineProperty(globalThis, "localStorage", {
            configurable: true,
            get: () => {
              throw new DOMException("The operation is insecure.", "SecurityError")
            },
          })
        })
        await reload(page)
        const blocked = await page.evaluate(() => {
          try {
            return globalThis.localStorage === undefined
          } catch (_error) {
            return true
          }
        })
        if (!blocked) throw new Error("storage is not blocked")
        await pickRecent(page, "sign")
        const ran = page.locator(`[data-e2e="palette-commands-ran"]`)
        await ran.filter({ hasText: /^Sign out$/ }).waitFor()
        const palette = await openPinnedPalette(page, "palette-recent")
        await palette.dialog.getByRole("option", { name: "Theme" }).waitFor()
        const headings = await palette.headings()
        if (headings.includes("Recent")) throw new Error(`Recent with storage blocked: ${headings}`)
        await page.keyboard.press("Escape")
        await page.locator(`[data-e2e="palette-recent-forget"]`).click()
        if (errors.length > 0) throw new Error(`errors: ${errors.join(" | ")}`)
      },
    },
    {
      name: 'CommandPalette best match: "dark" pins Theme, by its alias, under Best match on ' +
        'top, highlighted and listed once; "s" skips the disabled Sync now for Sign out; a ' +
        "query no command starts pins nothing",
      pageId: "ui",
      run: async (page) => {
        const palette = await openPinnedPalette(page, "palette-commands")
        await page.keyboard.type("dark")
        await palette.firstGroupIs("Best match", ["Theme"])
        const themes = await palette.dialog.getByRole("option", { name: "Theme" }).count()
        if (themes !== 1) throw new Error(`Theme is listed ${themes} times`)
        const active = await palette.field.getAttribute("aria-activedescendant")
        const theme = await palette.dialog.getByRole("option", { name: "Theme" }).getAttribute("id")
        if (active !== theme) throw new Error(`the highlight is on ${active}, not Theme`)
        await page.keyboard.press("Enter")
        await palette.dialog.getByRole("option", { name: "Theme" }).locator(`[id$="-state"]`)
          .filter({ hasText: /^Dark$/ }).waitFor()
        await palette.field.fill("")
        await page.keyboard.type("s")
        await palette.firstGroupIs("Best match", ["Sign out"])
        await palette.field.fill("")
        await page.keyboard.type("billing")
        await palette.status.filter({ hasText: "Nothing matches." }).waitFor()
        await palette.field.fill("")
        await page.keyboard.type("note")
        await palette.dialog.getByRole("option", { name: "New note" }).waitFor()
        await palette.groupsAre(["Commands: New note"])
      },
    },
    {
      name: "CommandPalette count: the live region says the result count only after a 250 ms " +
        "pause in typing, “1 result” for one, and nothing beside “Nothing matches.”",
      pageId: "ui",
      run: async (page) => {
        const palette = await openPinnedPalette(page, "palette-commands")
        // Each change of the region's text and each keystroke, timed in the page.
        await palette.dialog.evaluate((dialog) => {
          const log: { at: number; text: string }[] = []
          const region = dialog.querySelector(`[data-e2e="palette-commands-count"]`)!
          new MutationObserver(() => log.push({ at: performance.now(), text: region.textContent! }))
            .observe(region, { childList: true, characterData: true, subtree: true })
          dialog.querySelector("input")!.addEventListener("input", () => {
            log.push({ at: performance.now(), text: "<input>" })
          })
          Object.assign(globalThis, { paletteCountLog: log })
        })
        const live = await palette.count.getAttribute("role")
        if (live !== "status") throw new Error(`the count region's role is ${live}`)
        await page.keyboard.type("s", { delay: 60 })
        await page.keyboard.type("ign", { delay: 60 })
        await palette.count.filter({ hasText: /^\d+ results?$/ }).waitFor({ state: "attached" })
        const rows = await palette.dialog.getByRole("option").count()
        const said = await palette.count.textContent()
        if (said !== (rows === 1 ? "1 result" : `${rows} results`)) {
          throw new Error(`the region says ${said} for ${rows} rows`)
        }
        const early = await page.evaluate(() => {
          const log = (globalThis as unknown as { paletteCountLog: { at: number; text: string }[] })
            .paletteCountLog
          let typed = 0
          const found: string[] = []
          for (const entry of log) {
            if (entry.text === "<input>") typed = entry.at
            else if (entry.text !== "" && entry.at - typed < 249) {
              found.push(`${entry.text} ${Math.round(entry.at - typed)} ms after a key`)
            }
          }
          return found
        })
        if (early.length > 0) throw new Error(`said before the pause: ${early.join(", ")}`)
        await palette.field.fill("> sign")
        await palette.count.filter({ hasText: /^1 result$/ }).waitFor({ state: "attached" })
        await palette.field.fill("zzzz")
        await palette.status.filter({ hasText: "Nothing matches." }).waitFor()
        await palette.count.filter({ hasText: /^$/ }).waitFor({ state: "attached" })
        // Past the pause (250 ms) the region must still be empty: 0 rows are never counted.
        await page.waitForFunction(() => {
          const log = (globalThis as unknown as { paletteCountLog: { at: number; text: string }[] })
            .paletteCountLog
          const typed = log.findLast((entry) => entry.text === "<input>")
          return typed !== undefined && performance.now() - typed.at > 300
        })
        const late = await page.evaluate(() => {
          const log = (globalThis as unknown as { paletteCountLog: { at: number; text: string }[] })
            .paletteCountLog
          const typed = log.findLastIndex((entry) => entry.text === "<input>")
          return log.slice(typed + 1).filter((entry) => entry.text !== "").map((entry) =>
            entry.text
          )
        })
        if (late.length > 0) throw new Error(`said after Nothing matches.: ${late.join(", ")}`)
      },
    },
    {
      name: "CommandPalette key hints: the line under the list shows at 1440 px for a fine " +
        "pointer, hides at 390 px and for a touch screen, is hidden from screen readers, and " +
        "leaves when nothing matches",
      pageId: "ui",
      run: async (page) => {
        const palette = await openPinnedPalette(page, "palette-commands", 1440)
        await palette.keys.waitFor()
        const text = await palette.keys.textContent() ?? ""
        for (const word of ["move", "open", "alternative", "Enter"]) {
          if (!text.includes(word)) throw new Error(`the key hints lack ${word}: ${text}`)
        }
        if (await palette.keys.getAttribute("aria-hidden") !== "true") {
          throw new Error("the key hints reach screen readers")
        }
        await page.setViewportSize({ width: 390, height: 800 })
        await palette.keys.waitFor({ state: "hidden" })
        await page.setViewportSize({ width: 1440, height: 800 })
        await palette.keys.waitFor()
        const session = await page.context().newCDPSession(page)
        await session.send("Emulation.setTouchEmulationEnabled", {
          enabled: true,
          maxTouchPoints: 5,
        })
        const coarse = await page.evaluate(() => matchMedia("(pointer: coarse)").matches)
        if (!coarse) throw new Error("touch emulation left the pointer fine")
        await palette.keys.waitFor({ state: "hidden" })
        await session.send("Emulation.setTouchEmulationEnabled", { enabled: false })
        await session.detach()
        // Touch emulation can leave the pointer coarse, so the line is only checked to be there.
        await palette.keys.waitFor({ state: "attached" })
        await palette.field.fill("zzzz")
        await palette.status.filter({ hasText: "Nothing matches." }).waitFor()
        await palette.keys.waitFor({ state: "detached" })
      },
    },
    ...(["light", "dark"] as const).flatMap((colorScheme) =>
      [390, 1440].flatMap((width): Spec[] => [
        {
          name: `CommandPalette pinned rows at ${width} px in the ${colorScheme} palette: axe ` +
            "finds no violation with the Recent group, colour contrast included",
          pageId: "ui",
          colorScheme,
          run: async (page) => {
            await pickRecent(page, "sign")
            const palette = await openPinnedPalette(page, "palette-recent", width)
            await palette.firstGroupIs("Recent", ["Sign out"])
            if (width === 1440) await palette.keys.waitFor()
            return await axeCleanIn(page, `dialog[data-e2e="palette-recent"]`, [
              "aria-allowed-role",
            ])
          },
        },
        {
          name: `CommandPalette pinned rows at ${width} px in the ${colorScheme} palette: axe ` +
            "finds no violation with the Best match row, colour contrast included",
          pageId: "ui",
          colorScheme,
          run: async (page) => {
            const palette = await openPinnedPalette(page, "palette-commands", width)
            await page.keyboard.type("dark")
            await palette.firstGroupIs("Best match", ["Theme"])
            await palette.count.filter({ hasText: /results?$/ }).waitFor({ state: "attached" })
            return await axeCleanIn(page, `dialog[data-e2e="palette-commands"]`)
          },
        },
      ])
    ),
  ]
}

/** Also check visible labels when the selected state has applicable controls. */
async function scanLabels(page: Page, ...selectors: string[]): Promise<void> {
  // Off by default as experimental: a name that leaves out visible text, such as a hotkey hint or a
  // row's detail, is what a full-page scan with it on reports (#2019).
  await axeCleanPassesIn(page, selectors, ["label-content-name-mismatch"])
}

/**
 * The commands `CommandPalette`'s custom trigger on its card, the switch that removes it, and the
 * dialog, at `width`.
 */
async function customTrigger(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 })
  const card = page.locator("#demo-CommandPalette")
  const dialog = page.locator(`dialog[data-e2e="palette-commands"]`)
  const field = dialog.getByRole("combobox")
  const open = card.locator(`[data-e2e="palette-commands-open"]`)
  await open.scrollIntoViewIfNeeded()
  return {
    card,
    dialog,
    field,
    open,
    only: card.locator(`[data-e2e="palette-commands-only"]`),
    toggle: card.locator("#palette-commands-trigger"),
    /** Waits until focus is in the open palette's field. */
    opened: () => field.and(page.locator(":focus")).waitFor(),
    /** Presses Escape and waits for the palette to close. */
    escape: async () => {
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "hidden" })
    },
  }
}

/** Specs for a trigger drawn by the `trigger` function, for none, and for `open(query)` (#1236). */
function customTriggerSpecs(): Spec[] {
  return [
    ...(["command chose the trigger", "opener became disabled"] as const).map((reason): Spec => ({
      name: `CommandPalette selection: Enter reaches the trigger when the ${reason}`,
      pageId: "ui",
      run: async (page) => {
        const palette = await customTrigger(page, 390)
        await palette.only.click()
        await palette.opened()
        if (reason === "command chose the trigger") {
          // Forward the Jump command's focus to the trigger, distinct from Commands only.
          await palette.open.evaluate((trigger) => {
            document.querySelector('[data-e2e="palette-commands-ran"]')!.addEventListener(
              "focus",
              () => (trigger as HTMLElement).focus(),
              { once: true },
            )
          })
          await palette.field.fill("jump")
        } else {
          await palette.only.evaluate((button) => button.setAttribute("disabled", ""))
          await palette.field.fill("new note")
        }
        await palette.dialog.evaluate((dialog) =>
          dialog.addEventListener("close", () => dialog.setAttribute("data-closed", ""), {
            once: true,
          })
        )
        await page.keyboard.press("Enter")
        await palette.dialog.and(page.locator("[data-closed]")).waitFor({ state: "attached" })
        const active = await page.evaluate(() => document.activeElement?.getAttribute("data-e2e"))
        if (active !== "palette-commands-open") throw new Error(`focus after selection: ${active}`)
        await page.keyboard.press("Enter")
        await palette.opened()
        if (await palette.field.inputValue() !== "") throw new Error("opened Commands only")
      },
    })),
    {
      name: "CommandPalette custom trigger: its hotkey opens the palette from the page, and " +
        "Escape gives focus back to the custom trigger through its ref",
      pageId: "ui",
      run: async (page) => {
        const palette = await customTrigger(page, 1280)
        if (await palette.open.getAttribute("aria-keyshortcuts") !== "Control+Shift+P") {
          throw new Error(
            `aria-keyshortcuts ${await palette.open.getAttribute("aria-keyshortcuts")}`,
          )
        }
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
        await page.keyboard.press("Control+Shift+P")
        await palette.opened()
        await palette.escape()
        await palette.open.and(page.locator(":focus")).waitFor()
      },
    },
    {
      name: "CommandPalette with no trigger: with the commands trigger switched off, its hotkey " +
        "still opens the palette, and Escape gives focus back to the element focused before",
      pageId: "ui",
      run: async (page) => {
        const palette = await customTrigger(page, 1280)
        await palette.toggle.click()
        await palette.open.waitFor({ state: "detached" })
        await palette.only.waitFor({ state: "detached" })
        await palette.toggle.and(page.locator(":focus")).waitFor()
        await page.keyboard.press("Control+Shift+P")
        await palette.opened()
        await palette.escape()
        await palette.toggle.and(page.locator(":focus")).waitFor()
      },
    },
    {
      // #2019: focus went to the drawn trigger, and the reader lost their place in the page.
      name: "CommandPalette: its hotkey pressed in a text field elsewhere on the page opens it, " +
        "and Escape gives focus back to that field, not to the palette's drawn trigger",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 800 })
        const trigger = page.locator(`#demo-CommandPalette [data-e2e="palette-local-open"]`)
        const dialog = page.locator(`dialog[data-e2e="palette-local"]`)
        const text = page.locator(`#demo-ShortcutsDialog [data-e2e="shortcuts-field"]`)
        await trigger.waitFor()
        await text.focus()
        await page.keyboard.press("ControlOrMeta+P")
        await dialog.getByRole("combobox").and(page.locator(":focus")).waitFor()
        await page.keyboard.press("Escape")
        await dialog.waitFor({ state: "hidden" })
        await text.and(page.locator(":focus")).waitFor()
      },
    },
    {
      name: "CommandPalette open(query): Commands only opens the palette with “>” typed and the " +
        "caret after it, listing only commands, and focus goes back to that button",
      pageId: "ui",
      run: async (page) => {
        const palette = await customTrigger(page, 1280)
        await palette.only.click()
        await palette.opened()
        const typed = await palette.field.evaluate((
          input: HTMLInputElement,
        ) => [input.value, input.selectionStart, input.selectionEnd])
        if (JSON.stringify(typed) !== JSON.stringify([">", 1, 1])) {
          throw new Error(`field value and selection ${JSON.stringify(typed)}`)
        }
        await palette.dialog.getByRole("option").filter({ hasText: "Theme" }).waitFor()
        const rows = await palette.dialog.getByRole("option").evaluateAll((options) =>
          options.map((option) => option.querySelector("span span")?.textContent ?? "")
        )
        if (rows.includes("Add a task") || rows.includes("Account")) {
          throw new Error(`rows that are not commands are listed: ${rows.join(" | ")}`)
        }
        await palette.escape()
        await palette.only.and(page.locator(":focus")).waitFor()
      },
    },
    {
      name: "CommandPalette hotkeys open the palette while its own trigger is hidden: Ctrl+K " +
        "opens the guide's search with its header button hidden",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 800 })
        const button = page.locator(`[data-e2e="ui-guide-search-open"]`)
        const dialog = page.locator(`dialog[data-e2e="ui-guide-search"]`)
        await button.evaluate((element) => (element as HTMLElement).style.display = "none")
        await button.waitFor({ state: "hidden" })
        await page.keyboard.press("Control+K")
        await dialog.getByRole("combobox").and(page.locator(":focus")).waitFor()
        await page.keyboard.press("Escape")
        await dialog.waitFor({ state: "hidden" })
      },
    },
    ...(["light", "dark"] as const).flatMap((colorScheme) =>
      [390, 1440].map((width): Spec => ({
        name: `CommandPalette commands demo at ${width} px in the ${colorScheme} palette: axe ` +
          "finds no violation, label-content-name-mismatch and colour contrast included, on " +
          "every trigger of the card, its switch or its dialog opened on “>”",
        pageId: "ui",
        colorScheme,
        run: async (page) => {
          const palette = await customTrigger(page, width)
          await scanLabels(
            page,
            `#demo-CommandPalette [data-e2e$="-open"]`,
            `[data-e2e="palette-commands-only"]`,
            `#demo-CommandPalette div:has(> div > #palette-commands-trigger)`,
          )
          await palette.only.click()
          await palette.opened()
          await palette.dialog.getByRole("option").first().waitFor()
          await scanLabels(page, `dialog[data-e2e="palette-commands"]`)
        },
      }))
    ),
  ]
}

/** Specs for the line under a list cut to 50, on the card's long list of 120 invoices. */
function cutLineSpecs(): Spec[] {
  const open = async (page: Page, width: number) => {
    await page.setViewportSize({ width, height: 800 })
    const trigger = page.locator(`#demo-CommandPalette [data-e2e="palette-long-open"]`)
    const dialog = page.locator(`dialog[data-e2e="palette-long"]`)
    await trigger.scrollIntoViewIfNeeded()
    await trigger.click()
    const line = dialog.locator(`[data-e2e="palette-long-cut"]`)
    const says = (total: number) => new RegExp(`^Showing 50 of ${total}\\. Type to narrow\\.$`)
    await line.filter({ hasText: says(120) }).waitFor()
    const rows = await dialog.getByRole("option").count()
    if (rows !== 50) throw new Error(`${rows} rows are listed, not 50`)
    return { dialog, field: dialog.getByRole("combobox"), line, says }
  }
  return [
    ...(["light", "dark"] as const).flatMap((colorScheme) =>
      [390, 1440].map((width): Spec => ({
        name: `CommandPalette cut list at ${width} px in the ${colorScheme} palette: the line ` +
          "under the list says 50 of 120 are shown, stays in the window under the last row " +
          "after End, and axe finds no violation in " +
          (width < 640 ? "the dialog" : "the line"),
        pageId: "ui",
        colorScheme,
        run: async (page) => {
          const { dialog } = await open(page, width)
          // At 1440 px axe cannot decide the contrast of some rows near the list's scroll edge, so
          // the whole dialog is scanned on the phone only.
          await axeCleanIn(
            page,
            width < 640 ? `dialog[data-e2e="palette-long"]` : `[data-e2e="palette-long-cut"]`,
          )
          await page.keyboard.press("End")
          await dialog.getByRole("option", { name: "Invoice 1050" })
            .and(page.locator(`[aria-selected="true"]`)).waitFor()
          await page.waitForFunction(() => {
            const list = document.querySelector(`dialog[data-e2e="palette-long"] [role="listbox"]`)!
            const rows = list.querySelectorAll(`[role="option"]`)
            return rows[rows.length - 1].getBoundingClientRect().bottom <=
              list.getBoundingClientRect().bottom + 0.5
          })
          const at = await dialog.evaluate((element) => {
            const rows = element.querySelectorAll(`[role="option"]`)
            const line = element.querySelector(`[data-e2e="palette-long-cut"]`)!
              .getBoundingClientRect()
            return {
              rowEnds: rows[rows.length - 1].getBoundingClientRect().bottom,
              top: line.top,
              bottom: line.bottom,
              left: line.left,
              right: line.right,
              height: innerHeight,
              width: innerWidth,
            }
          })
          if (at.bottom > at.height || at.left < 0 || at.right > at.width) {
            throw new Error(`the line leaves the window: ${JSON.stringify(at)}`)
          }
          if (at.rowEnds > at.top + 0.5) {
            throw new Error(`the line covers the last row: ${JSON.stringify(at)}`)
          }
        },
      }))
    ),
    {
      name: "CommandPalette cut list: the line goes once a query matches few, a query that " +
        "still cuts is announced in the line's words, and a submenu of 60 has the line too",
      pageId: "ui",
      run: async (page) => {
        const { dialog, field, line, says } = await open(page, 1440)
        await field.fill("112")
        await dialog.getByRole("option", { name: "Invoice 1120" }).waitFor()
        await line.waitFor({ state: "detached" })
        await field.fill("invoice")
        // "50" is in the sentence and in "50 results", and not in the "1 result" said before.
        const count = dialog.locator(`[data-e2e="palette-long-count"]`)
        await count.filter({ hasText: "50" }).waitFor({ state: "attached" })
        const heard = await count.textContent()
        if (!says(120).test(heard ?? "")) throw new Error(`the count region says "${heard}"`)
        await field.fill("")
        await dialog.getByRole("option", { name: "Invoice 1001" }).waitFor()
        await page.keyboard.press("Tab")
        await dialog.getByRole("option", { name: "Line 1", exact: true }).waitFor()
        await line.filter({ hasText: says(60) }).waitFor()
      },
    },
  ]
}

/** Specs for the marked match in a result's name and the correction line above the results. */
function matchHighlightSpecs(): Spec[] {
  /** The texts of the `<mark>`s in the open forgiving palette, in list order. */
  const marks = (palette: ReturnType<typeof forgivingPalette>) =>
    palette.dialog.getByRole("listbox").locator("mark").allTextContents()
  return [
    ...(["light", "dark"] as const).flatMap((colorScheme) =>
      [390, 1440].map((width): Spec => ({
        name: `CommandPalette match highlight at ${width} px in the ${colorScheme} palette: ` +
          `"date pi" marks "Date" and "pi" in a row still named "Date picker", "combobx" shows ` +
          "the correction line above the list, and axe finds no violation with both shown, " +
          "colour contrast included",
        pageId: "ui",
        colorScheme,
        run: async (page) => {
          await page.setViewportSize({ width, height: 800 })
          const palette = forgivingPalette(page)
          await palette.trigger.scrollIntoViewIfNeeded()
          await palette.trigger.click()
          const line = palette.dialog.locator(`[data-e2e="palette-forgiving-corrected"]`)
          await line.filter({ hasText: /^Showing results for “combobox”$/ }).waitFor()
          await palette.field.fill("date pi")
          // A row is named by everything it shows, label first: the marks must not split the label.
          await palette.dialog.getByRole("option", { name: /^Date picker Forms\b/ }).waitFor()
          await line.waitFor({ state: "detached" })
          const marked = await marks(palette)
          if (marked.join("|") !== "Date|pi") throw new Error(`"date pi" marks ${marked.join("|")}`)
          await scanLabels(page, `dialog[data-e2e="palette-forgiving"]`)
          await palette.field.fill("combobx")
          await line.waitFor()
          await scanLabels(page, `dialog[data-e2e="palette-forgiving"]`)
        },
      }))
    ),
    {
      name: "CommandPalette match highlight: a text mode's row draws no mark",
      pageId: "ui",
      run: async (page) => {
        const palette = await openCommandsPalette(page, 1440)
        await page.keyboard.type("add a")
        await palette.activeIs("Add a task")
        const before = await palette.dialog.getByRole("listbox").locator("mark").count()
        if (before === 0) throw new Error(`"add a" marks nothing at the top level`)
        await page.keyboard.press("Tab")
        await page.keyboard.type("add")
        await palette.row("Add a task: “add”").waitFor()
        const after = await palette.dialog.getByRole("listbox").locator("mark").count()
        if (after !== 0) throw new Error(`the text mode's row draws ${after} marks`)
      },
    },
    {
      name: "CommandPalette: repeated Backspace in an empty submenu stays in the submenu (#2457)",
      pageId: "ui",
      run: async (page) => {
        const palette = await openCommandsPalette(page, 1440)
        const path = palette.dialog.locator(`[data-e2e="palette-commands-path"]`)
        await page.keyboard.type("add a")
        await palette.activeIs("Add a task")
        await page.keyboard.press("Tab")
        await path.filter({ hasText: /^Add a task$/ }).waitFor()
        const prevented = await palette.field.evaluate((field) =>
          !field.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "Backspace",
              repeat: true,
              bubbles: true,
              cancelable: true,
            }),
          )
        )
        await hold(300)
        if (prevented) throw new Error("repeated Backspace in submenu was prevented")
        await path.filter({ hasText: /^Add a task$/ }).waitFor()
        await page.keyboard.press("Backspace")
        await path.waitFor({ state: "detached" })
        const query = await palette.field.inputValue()
        if (query !== "add a") throw new Error(`expected restored query "add a", got "${query}"`)
      },
    },
  ]
}

/**
 * https://github.com/spy4x/preact-components/issues/2420: scroll preservation on a full-height
 * body, and hash-jump commands opened from a field at the top of the page.
 */
function scrollLockFullHeightSpecs(): Spec[] {
  return [
    {
      name:
        "CommandPalette on a full-height body: keeps the scroll position and locks the page behind",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 800 })
        await page.evaluate(() => {
          const style = document.createElement("style")
          style.id = "e2e-palette-full-height"
          style.textContent = "html, body { height: 100% }"
          document.head.append(style)
        })
        try {
          const trigger = page.locator(`#demo-CommandPalette [data-e2e="palette-local-open"]`)
          await trigger.evaluate((element) =>
            element.scrollIntoView({ behavior: "instant", block: "center" })
          )
          const scrollBefore = await page.evaluate(async () => {
            for (let i = 0; i < 3; i++) await new Promise((done) => requestAnimationFrame(done))
            return globalThis.scrollY
          })
          if (scrollBefore < 200) {
            throw new Error(`expected scrollY >= 200 before opening palette, got ${scrollBefore}`)
          }
          await trigger.click()
          const dialog = page.locator(`dialog[data-e2e="palette-local"]`)
          await dialog.getByRole("combobox").and(page.locator(":focus")).waitFor()
          const openState = await page.evaluate(async () => {
            for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done))
            return {
              scrollY: globalThis.scrollY,
              overflow: getComputedStyle(document.scrollingElement!).overflowY,
              bodyOverflow: document.body.style.overflow,
            }
          })
          if (openState.scrollY !== scrollBefore) {
            throw new Error(
              `opening CommandPalette moved scrollY from ${scrollBefore} to ${openState.scrollY}`,
            )
          }
          if (openState.overflow !== "hidden") {
            throw new Error(`scrollingElement overflowY while open is "${openState.overflow}"`)
          }
          if (openState.bodyOverflow !== "") {
            throw new Error(
              `expected body.style.overflow untouched, got "${openState.bodyOverflow}"`,
            )
          }
          await page.mouse.move(8, 700)
          await page.mouse.wheel(0, -600)
          const scrollAfterWheel = await page.evaluate(async () => {
            for (let i = 0; i < 4; i++) await new Promise((done) => requestAnimationFrame(done))
            return globalThis.scrollY
          })
          if (scrollAfterWheel !== scrollBefore) {
            throw new Error(
              `wheel while palette open moved scrollY from ${scrollBefore} to ${scrollAfterWheel}`,
            )
          }
          await page.keyboard.press("Escape")
          await dialog.waitFor({ state: "hidden" })
          const scrollAfterClose = await page.evaluate(async () => {
            for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done))
            return globalThis.scrollY
          })
          if (scrollAfterClose !== scrollBefore) {
            throw new Error(
              `closing CommandPalette moved scrollY from ${scrollBefore} to ${scrollAfterClose}`,
            )
          }
        } finally {
          await page.evaluate(() => document.getElementById("e2e-palette-full-height")?.remove())
        }
      },
    },
    {
      name: "CommandPalette: a command calling location.assign(#billing) scrolls there and stays " +
        "after close when opened from a field at the top of the page",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 800 })
        await page.evaluate(() => {
          const style = document.createElement("style")
          style.id = "e2e-top-opener-style"
          style.textContent = "html { scroll-behavior: auto !important }"
          document.head.append(style)
          const input = document.createElement("input")
          input.id = "e2e-top-opener"
          input.setAttribute("aria-label", "Top opener")
          document.body.prepend(input)
          globalThis.scrollTo({ top: 0, behavior: "instant" })
        })
        try {
          const opener = page.locator("#e2e-top-opener")
          await opener.focus()
          await page.keyboard.press("ControlOrMeta+Shift+K")
          const dialog = page.locator(`dialog[data-e2e="palette-icon"]`)
          await dialog.getByRole("combobox").and(page.locator(":focus")).waitFor()
          await dialog.evaluate((el) =>
            el.addEventListener(
              "close",
              () => setTimeout(() => el.setAttribute("data-close-ran", "")),
              { once: true },
            )
          )
          await page.keyboard.type("billing")
          await dialog.getByRole("option", { name: "Jump to Billing" }).waitFor()
          await page.keyboard.press("Enter")
          await dialog.and(page.locator("[data-close-ran]")).waitFor({ state: "attached" })
          await page.evaluate(async () => {
            for (let i = 0; i < 6; i++) await new Promise((done) => requestAnimationFrame(done))
          })
          const result = await page.evaluate(() => {
            const rect = document.getElementById("billing")?.getBoundingClientRect()
            return {
              hash: location.hash,
              scrollY: globalThis.scrollY,
              top: rect?.top ?? null,
              active: document.activeElement?.id ?? null,
            }
          })
          if (result.active !== "e2e-top-opener") {
            throw new Error(`expected opener to regain focus, got ${JSON.stringify(result)}`)
          }
          if (
            result.hash !== "#billing" || result.scrollY < 200 || result.top === null ||
            Math.abs(result.top) > 200
          ) {
            throw new Error(
              `expected to stay at #billing, got ${JSON.stringify(result)}`,
            )
          }
          return JSON.stringify(result)
        } finally {
          await page.evaluate(() => {
            document.getElementById("e2e-top-opener")?.remove()
            document.getElementById("e2e-top-opener-style")?.remove()
          })
        }
      },
    },
  ]
}

/** Specs for `CommandPalette`'s `onOpenChange` calls across close, quick reopen and reopen-on-close. */
function onOpenChangeSpecs(): Spec[] {
  const localOpenSelector = "#demo-CommandPalette [data-e2e='palette-local-open']"
  const nextFrames = (page: Page, count = 2) =>
    page.evaluate(async (frames) => {
      for (let i = 0; i < frames; i++) await new Promise((done) => requestAnimationFrame(done))
    }, count)
  return [
    {
      name:
        "CommandPalette onOpenChange: logs true, false, true, false across a close, quick reopen and close",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 800 })
        const trigger = page.locator(localOpenSelector)
        const dialog = page.locator("dialog[data-e2e='palette-local']")
        const log = page.locator("#demo-CommandPalette [data-e2e='palette-local-open-log']")
        await trigger.click()
        await dialog.getByRole("combobox").and(page.locator(":focus")).waitFor()
        const syncCloses = await dialog.evaluate(async (element, selector) => {
          const dlg = element as HTMLDialogElement
          let count = 0
          const both = new Promise<void>((resolve) => {
            dlg.addEventListener("close", () => {
              count++
              if (count === 2) resolve()
            })
          })
          dlg.close()
          document.querySelector<HTMLElement>(selector)!.click()
          dlg.close()
          const beforeTaskEnd = count
          await both
          for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done))
          return beforeTaskEnd
        }, localOpenSelector)
        if (syncCloses !== 0) {
          throw new Error(`expected 0 synchronous close events, got ${syncCloses}`)
        }
        await dialog.waitFor({ state: "hidden" })
        await nextFrames(page, 2)
        const text = (await log.textContent())?.trim() ?? ""
        if (text !== "true, false, true, false") {
          throw new Error(`expected open log "true, false, true, false", got "${text}"`)
        }
      },
    },
    {
      name:
        "CommandPalette onOpenChange: page unlocks after final close when onOpenChange(false) reopens during a quick reopen",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1280, height: 800 })
        const reopen = page.locator("#palette-local-reopen")
        await reopen.click()
        await reopen.and(page.locator("[aria-checked='true']")).waitFor()
        await axeCleanIn(page, "#demo-CommandPalette div:has(> div > #palette-local-reopen)")
        const trigger = page.locator(localOpenSelector)
        const dialog = page.locator("dialog[data-e2e='palette-local']")
        const log = page.locator("#demo-CommandPalette [data-e2e='palette-local-open-log']")
        await trigger.click()
        await dialog.getByRole("combobox").and(page.locator(":focus")).waitFor()
        const sync = await dialog.evaluate(async (element, selector) => {
          const dlg = element as HTMLDialogElement
          let count = 0
          const firstClose = new Promise<void>((resolve) => {
            dlg.addEventListener("close", () => {
              count++
              resolve()
            }, { once: true })
          })
          dlg.close()
          document.querySelector<HTMLElement>(selector)!.click()
          const syncCloses = count
          await firstClose
          for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done))
          return {
            syncCloses,
            open: dlg.open,
            overflow: getComputedStyle(document.scrollingElement!).overflowY,
          }
        }, localOpenSelector)
        if (sync.syncCloses !== 0) {
          throw new Error(`expected 0 synchronous close events, got ${sync.syncCloses}`)
        }
        if (!sync.open) {
          throw new Error("expected reopened palette dialog to stay open after queued close")
        }
        if (sync.overflow !== "hidden") {
          throw new Error(
            `expected scrollingElement overflowY "hidden" while open, got "${sync.overflow}"`,
          )
        }
        await dialog.evaluate((el) =>
          el.addEventListener("close", () => el.setAttribute("data-close-ran", ""), { once: true })
        )
        await page.keyboard.press("Escape")
        await dialog.and(page.locator("[data-close-ran]")).waitFor({ state: "attached" })
        await dialog.waitFor({ state: "hidden" })
        await nextFrames(page, 2)
        const overflowAfter = await page.evaluate(() =>
          getComputedStyle(document.scrollingElement!).overflowY
        )
        if (overflowAfter === "hidden") {
          throw new Error(
            `expected scrollingElement overflowY unlocked after final close, got "${overflowAfter}"`,
          )
        }
        const text = (await log.textContent())?.trim() ?? ""
        if (text !== "true, false, true, false") {
          throw new Error(`expected open log "true, false, true, false", got "${text}"`)
        }
      },
    },
  ]
}

export const specs: readonly Spec[] = [
  ...remotePaletteSpecs(),
  ...earlyAnswerSpecs(),
  ...forgivingPaletteSpecs(),
  ...matchHighlightSpecs(),
  ...cutLineSpecs(),
  ...commandPaletteSpecs(),
  ...paletteKeySpecs(),
  ...pinnedRowSpecs(),
  ...customTriggerSpecs(),
  ...iconTriggerSpecs(),
  ...scrollLockFullHeightSpecs(),
  ...onOpenChangeSpecs(),
  {
    name:
      "CommandPalette: with forced colours the active row has a solid 2 px CanvasText outline and only the focused search field shows an outline",
    pageId: "ui",
    run: async (page) => {
      await page.emulateMedia({ forcedColors: "active" })
      const palette = await openCommandsPalette(page, 1440)
      const canvasText = await palette.dialog.evaluate((element) => {
        const span = document.createElement("span")
        span.style.color = "CanvasText"
        element.append(span)
        const resolved = getComputedStyle(span).color
        span.remove()
        return resolved
      })
      const readRows = () =>
        palette.dialog.getByRole("option").evaluateAll((rows) =>
          rows.map((row) => {
            const style = getComputedStyle(row)
            return {
              selected: row.getAttribute("aria-selected"),
              outlineStyle: style.outlineStyle,
              outlineWidth: style.outlineWidth,
              outlineColor: style.outlineColor,
            }
          })
        )
      const readInput = () =>
        palette.field.evaluate((element) => {
          const style = getComputedStyle(element)
          return {
            outlineStyle: style.outlineStyle,
            outlineWidth: style.outlineWidth,
            outlineColor: style.outlineColor,
            outlineOffset: style.outlineOffset,
          }
        })
      const initial = await readRows()
      const active = initial.filter((row) => row.selected === "true")
      const inactive = initial.filter((row) => row.selected === "false")
      if (active.length !== 1 || inactive.length === 0) {
        throw new Error(
          `expected 1 active and >=1 inactive row, got ${active.length}/${inactive.length}`,
        )
      }
      if (
        active[0].outlineStyle !== "solid" ||
        active[0].outlineWidth !== "2px" ||
        active[0].outlineColor !== canvasText
      ) {
        throw new Error(
          `active row outline is ${active[0].outlineStyle} ${active[0].outlineWidth} ${
            active[0].outlineColor
          } (expected ${canvasText})`,
        )
      }
      const stray = inactive.find((row) => row.outlineStyle !== "none")
      if (stray) {
        throw new Error(`inactive row outline is ${stray.outlineStyle} ${stray.outlineWidth}`)
      }
      const focusedInput = await readInput()
      if (
        focusedInput.outlineStyle === "none" ||
        parseFloat(focusedInput.outlineWidth) <= 0 ||
        focusedInput.outlineColor === "transparent" ||
        focusedInput.outlineColor === "rgba(0, 0, 0, 0)" ||
        focusedInput.outlineOffset !== "-2px"
      ) {
        throw new Error(
          `focused search field outline is ${focusedInput.outlineStyle} ${focusedInput.outlineWidth} ${focusedInput.outlineColor} offset ${focusedInput.outlineOffset}`,
        )
      }
      const closeButton = palette.dialog.locator(`[data-e2e="palette-commands-close"]`)
      await closeButton.focus()
      await closeButton.and(page.locator(":focus")).waitFor()
      const unfocusedInput = await readInput()
      if (unfocusedInput.outlineStyle !== "none") {
        throw new Error(
          `unfocused search field outline is ${unfocusedInput.outlineStyle} ${unfocusedInput.outlineWidth}`,
        )
      }
      return `active ${active[0].outlineWidth} ${active[0].outlineStyle} ${
        active[0].outlineColor
      }, focused input ${focusedInput.outlineWidth} ${focusedInput.outlineStyle} ${focusedInput.outlineColor}, unfocused input ${unfocusedInput.outlineStyle}`
    },
  },
]
