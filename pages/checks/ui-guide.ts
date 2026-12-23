import { guidePages } from "@spy4x/preact-ui-guide/registry"
import {
  centreInView,
  check,
  CONTRAST_HELPERS,
  type Devtools,
  holdMs,
  openGuidePage,
  poll,
  pressKey,
  reloadAndHydrate,
  scaleTimeout,
  settledScroll,
} from "./harness.ts"
import { AUTHOR, PAGE_TITLE, REPOSITORY } from "../src/site.ts"
import { JSR_SCOPE_URL, libraryPackageIds } from "../../ui-guide/overview.tsx"

/** The guide's side navigation at `lg` and up, where it is a column beside the page. */
const ASIDE_NAV = "aside nav"
/** The phone-width menu button, and the dialog it opens. */
const MENU_BUTTON = `[data-e2e="ui-guide-nav-open"]`
const MENU_DIALOG = `[data-e2e="ui-guide-nav-dialog"]`

/**
 * `ui-guide/`'s browser checks: the shell — its pages, its navigation at both widths, a deep link
 * landing on another page — and every card's usage-snippet copy control, clicked for real.
 *
 * @param devtools The connected session, on a hydrated page.
 */
export async function uiGuideChecks(devtools: Devtools): Promise<void> {
  await serverTextChecks(devtools)
  await copyBlockChecks(devtools)
  // Between `lg` and `xl`: the side navigation is a column and still lists the page's cards, which
  // move to the "On this page" column from `xl`.
  await withViewport(devtools, 1152, 800, () => navigationChecks(devtools))
  await withViewport(devtools, 375, 812, () => phoneNavigationChecks(devtools))
  for (const [width, height] of [[375, 812], [390, 844]] as const) {
    await withViewport(devtools, width, height, () => overflowChecks(devtools, width))
  }
  await withViewport(devtools, 375, 812, () => codeBlockCheck(devtools))
  for (const width of [375, 1024]) {
    await withViewport(devtools, width, 812, () => propsSummaryCheck(devtools, width))
  }
  for (const width of [375, 1280]) {
    await withViewport(devtools, width, 812, () => tooltipTriggerCheck(devtools, width))
  }
  await withViewport(devtools, 1280, 800, () => searchChecks(devtools))
  await withViewport(devtools, 1280, 800, () => searchShortcutChecks(devtools))
  for (const width of [375, 1280]) {
    await withViewport(devtools, width, 812, () => themeSwitchCheck(devtools, width))
  }
  await withViewport(devtools, 375, 812, () => drawerContentCheck(devtools))
  await withViewport(devtools, 1440, 900, () => onThisPageCheck(devtools))
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await withViewport(devtools, width, height, () => frontPageLinksCheck(devtools, width))
  }
  for (const [width, height] of [[1440, 900], [1024, 800], [390, 844]] as const) {
    await withViewport(devtools, width, height, () => propNamesCheck(devtools, width))
  }
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await withViewport(devtools, width, height, () => overviewCodeCheck(devtools, width))
  }
  // Before the keyboard checks below, which add rows to the app it reads.
  await miniAppServedTextCheck(devtools)
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await withViewport(devtools, width, height, () => miniAppToastCheck(devtools, width))
    await withViewport(devtools, width, height, () => miniAppDialogCheck(devtools, width))
  }
  await coldDeepLinkCheck(devtools)
  await coldFragmentCheck(devtools)
  await reloadAtTopCheck(devtools)
  await withViewport(devtools, 1440, 900, () => chromeAccentCheck(devtools))
  await withViewport(devtools, 1280, 800, () => colourAtomLabelsCheck(devtools))
}

/** The labels the "Colour atoms" card draws on a fill of their own, by their text. */
const COLOUR_ATOM_LABELS = [
  "bg-primary",
  "bg-danger-fill",
  "bg-warning",
  "bg-success",
  "bg-canvas — page",
  "bg-surface — card",
  "rounded-primary",
].sort()

/** One label of the "Colour atoms" card, as the browser paints it. */
interface PaintedLabel {
  text: string
  ratio: number
}

/**
 * Every label the "Colour atoms" card draws on a fill reads at 4.5:1 or more against that fill, in
 * the light palette and the dark one.
 *
 * A label is an element of the card's demo with text of its own and an opaque background of its
 * own; the set of them must be exactly {@link COLOUR_ATOM_LABELS}, so a swatch that loses its
 * label, or a mark swatch that gains one, fails here rather than going unmeasured. The palette is
 * switched on `<html>`'s class and put back afterwards.
 */
async function colourAtomLabelsCheck(devtools: Devtools): Promise<void> {
  await openGuidePage(devtools, "theme")
  for (const palette of ["light", "dark"] as const) {
    const labels = await devtools.evaluate<PaintedLabel[]>(`(async () => {
      ${CONTRAST_HELPERS}
      const root = document.documentElement
      const wasDark = root.classList.contains("dark")
      root.classList.toggle("dark", ${palette === "dark"})
      try {
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        const canvas = document.createElement("canvas")
        canvas.width = canvas.height = 1
        const probe = canvas.getContext("2d", { willReadFrequently: true })
        // Any CSS colour, oklch included, as sRGB channels and alpha.
        const rgba = (css) => {
          probe.clearRect(0, 0, 1, 1)
          probe.fillStyle = "#000"
          probe.fillStyle = css
          probe.fillRect(0, 0, 1, 1)
          return [...probe.getImageData(0, 0, 1, 1).data]
        }
        const demo = document.querySelector('#demo-class-colour-atoms [data-card-part="demo"]')
        if (!demo) return []
        return [...demo.querySelectorAll("*")].flatMap((element) => {
          const text = [...element.childNodes]
            .filter((node) => node.nodeType === Node.TEXT_NODE)
            .map((node) => node.textContent).join("").trim()
          const style = getComputedStyle(element)
          const fill = rgba(style.backgroundColor)
          if (!text || fill[3] !== 255) return []
          return [{ text, ratio: Math.round(seenRatio(element) * 100) / 100 }]
        })
      } finally {
        root.classList.toggle("dark", wasDark)
      }
    })()`)
    const found = labels.map((label) => label.text).sort()
    const faint = labels.filter((label) => label.ratio < 4.5)
    check(
      `in the ${palette} palette every label the "Colour atoms" card draws on a fill reads at ` +
        "4.5:1 or more against it",
      JSON.stringify(found) === JSON.stringify(COLOUR_ATOM_LABELS) && faint.length === 0,
      labels.map((label) => `${label.text} ${label.ratio}:1`).join(", ") +
        (JSON.stringify(found) === JSON.stringify(COLOUR_ATOM_LABELS)
          ? ""
          : `; expected labels ${COLOUR_ATOM_LABELS.join(", ")}`),
    )
  }
}

/**
 * Run `body` with the page laid out at one viewport size, and put the browser's own size back
 * afterwards, however `body` ends.
 */
async function withViewport(
  devtools: Devtools,
  width: number,
  height: number,
  body: () => Promise<void>,
): Promise<void> {
  await devtools.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  })
  try {
    await body()
  } finally {
    await devtools.send("Emulation.clearDeviceMetricsOverride")
  }
}

/**
 * Press and release the left button on the middle of an element, once it is in view: centred in
 * the page for an element of the page, scrolled into its dialog's own box for one inside a modal
 * dialog, which the page's scroll does not move, and left where it is with `inPlace`.
 */
async function clickElement(
  devtools: Devtools,
  selector: string,
  { inPlace = false }: { inPlace?: boolean } = {},
): Promise<boolean> {
  const aim = `document.querySelector(${JSON.stringify(selector)})`
  const inDialog = await devtools.evaluate<boolean>(`${aim}?.closest("dialog") != null`)
  if (inPlace) {
    // Aimed where it is: a link in the sticky column is on screen at any scroll, and centring it
    // would scroll the page the check is about to read.
  } else if (inDialog) {
    await devtools.evaluate(`${aim}.scrollIntoView({ block: "nearest", behavior: "instant" })`)
  } else if (!await centreInView(devtools, aim)) return false
  const point = await devtools.evaluate<{ x: number; y: number } | null>(`(() => {
    const box = ${aim}?.getBoundingClientRect()
    return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null
  })()`)
  if (!point) return false
  for (const type of ["mousePressed", "mouseReleased"]) {
    await devtools.send("Input.dispatchMouseEvent", {
      type,
      x: point.x,
      y: point.y,
      button: "left",
      clickCount: 1,
    })
  }
  return true
}

/**
 * #30: every usage block's own copy control, clicked, puts that block's text on the clipboard —
 * on every page that has cards, since the guide renders one page at a time.
 *
 * `navigator.clipboard` is stubbed in the page rather than read back, because reading it needs a
 * permission this run does not grant; the stub is what the page's own copy path calls.
 */
async function copyBlockChecks(devtools: Devtools): Promise<void> {
  const totals = {
    cards: 0,
    missing: [] as string[],
    unconverted: [] as string[],
    unlabelled: [] as string[],
  }
  let patched = true
  let feedback = false

  for (const page of guidePages.filter((candidate) => candidate.sections.length > 0)) {
    await openGuidePage(devtools, page.id)
    const result = await devtools.evaluate<{
      patched: boolean
      cards: number
      unlabelled: string[]
      unconverted: string[]
      missing: string[]
      feedback: boolean
    }>(`(async () => {
      const settle = () => new Promise((done) => setTimeout(done, 0))
      const copied = []
      const writeText = (text) => {
        copied.push(text)
        return Promise.resolve()
      }
      try {
        navigator.clipboard.writeText = writeText
      } catch {
        Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true })
      }

      const cards = [...document.querySelectorAll('article[id^="demo-"]')]
      const missing = []
      const unconverted = []
      const unlabelled = []
      let feedback = false

      for (const [index, card] of cards.entries()) {
        const block = card.querySelector('[data-e2e="usage"]')
        const button = block?.querySelector("button")
        if (!block || !button) {
          missing.push(card.id)
          continue
        }
        if (!(button.getAttribute("aria-label") ?? "").startsWith("Copy the ")) {
          unlabelled.push(card.id)
        }

        const before = button.innerHTML
        copied.length = 0
        button.click()
        await settle()
        if (index === 0) feedback = button.innerHTML !== before
        if (copied[0] !== block.querySelector("pre code").textContent) unconverted.push(card.id)
      }

      return {
        patched: navigator.clipboard.writeText === writeText,
        cards: cards.length,
        unlabelled,
        unconverted,
        missing,
        feedback,
      }
    })()`)

    patched &&= result.patched
    feedback ||= result.feedback
    totals.cards += result.cards
    totals.missing.push(...result.missing)
    totals.unconverted.push(...result.unconverted)
    totals.unlabelled.push(...result.unlabelled)
  }

  const expected = guidePages.reduce(
    (total, page) => total + page.sections.reduce((sum, section) => sum + section.names.length, 0),
    0,
  )
  check(
    "every usage block copies its own text, through a labelled control",
    patched && totals.cards === expected && totals.missing.length === 0 &&
      totals.unlabelled.length === 0 && totals.unconverted.length === 0,
    `${totals.cards}/${expected} blocks across the pages, ${totals.missing.length} without a ` +
      `control, ${totals.unconverted.length} copied the wrong text, ` +
      `${totals.unlabelled.length} unlabelled`,
  )
  check(
    "the copy control confirms the copy",
    feedback,
    "the glyph changed after the click",
  )
}

/** One card's text, split into the part compared everywhere and the part an effect draws. */
interface CardText {
  /** The card's text with every {@link DrawnInBrowser.selector} match left out. */
  rest: string
  /** The text of those matches alone; empty for a card with nothing listed. */
  drawn: string
  /** How many elements matched the selector (outermost matches only). */
  parts: number
}

/**
 * The text of every card, keyed by its `demo-<Name>` id, with each run of whitespace collapsed to
 * one space. A page expression taking the root to read and a map of card id to the selector of the
 * part left out of `rest`, so the same reading applies to the served document parsed in the page
 * and to the live one.
 *
 * A `<textarea>` counts by its value rather than its child text: the server writes the value as the
 * element's text, while Preact in the browser sets the `value` property and leaves the element
 * empty, so `textContent` alone reports every filled textarea as a difference.
 *
 * The text of `<style>` and `<script>` is skipped, because a page never shows it, and so is the
 * text of `<noscript>`, because only a reader with scripts off sees it and the live page always
 * runs them. A stylesheet can carry a generated id that differs because the served document
 * renders every page at once (#1307: DependencyGraph's read `P0-135` served and `P0-338` live).
 */
const CARD_TEXTS = `(root, drawnBy) => {
  const unread = new Set(["STYLE", "SCRIPT", "NOSCRIPT"])
  const squash = (text) => text.replace(/\\s+/g, " ").trim()
  const read = (card) => {
    const selector = drawnBy[card.id]
    const rest = []
    const drawn = []
    let parts = 0
    const walk = (node, into) => {
      if (node.nodeType === Node.TEXT_NODE) return void into.push(node.data)
      if (node.nodeType !== Node.ELEMENT_NODE) return
      if (unread.has(node.nodeName)) return
      if (into === rest && selector && node.matches(selector)) {
        into = drawn
        parts++
      }
      if (node.nodeName === "TEXTAREA") return void into.push(" " + node.value + " ")
      for (const child of node.childNodes) walk(child, into)
    }
    walk(card, rest)
    return { rest: squash(rest.join("")), drawn: squash(drawn.join(" ")), parts }
  }
  return Object.fromEntries(
    [...root.querySelectorAll('article[id^="demo-"]')].map((card) => [card.id, read(card)]),
  )
}`

/** A part of a card that an effect draws, so its text exists only in the browser. */
interface DrawnInBrowser {
  /** A selector inside the card for that part; everything else in the card is still compared. */
  selector: string
  /** Why this part cannot match the served document. */
  reason: string
  /**
   * How many elements the selector matches in the card in the browser. A different count fails the
   * run, so a second element that happens to match (another status region, another chart) is not
   * left out silently.
   */
  parts: number
}

/**
 * The cards with a part whose text is expected to differ between the served document and the page
 * after it runs. Only the part the selector names is left out; the rest of the card is compared
 * like any other. A listed part whose text stops differing fails the check, so the list cannot
 * outlive its reason.
 */
const TEXT_DRAWN_IN_BROWSER: Record<string, DrawnInBrowser> = {
  "demo-Avatar": {
    selector: `[data-e2e="avatar-broken"] > :first-child`,
    parts: 1,
    reason: "the broken image's avatar is served as the image and shows the initials only in the " +
      "browser, which finds on mount that the image already failed",
  },
  "demo-CrudEditor": {
    selector: `div[role="status"][aria-atomic="true"]`,
    parts: 3,
    reason: "validation runs in an effect, so the cross-field message in the live region above " +
      "Save exists only in the browser; the other two editors' regions stay empty in both, " +
      "because their demo rows pass that validation. The `div` leaves out the list's result " +
      "region, a `p` that is empty on both sides until a search",
  },
  "demo-CurrencyField": {
    selector: `[role="listbox"]`,
    parts: 1,
    reason: "the demo names every currency with `Intl` where it runs, and the server's and the " +
      "browser's locale data name some differently: Deno's names KGS Kyrgystani Som, Chromium's " +
      "Kyrgyz Som",
  },
  "demo-HoverCard": {
    selector: `[data-hover-card]`,
    parts: 3,
    reason: "HoverCard is served without its card, so the trigger works as a plain link until " +
      "hydration; the browser mounts one closed card per name of the demo table",
  },
  "demo-LineChart": {
    selector: `[data-chart="line"] > [aria-hidden="true"] .inset-x-3`,
    parts: 3,
    reason:
      "LineChart fits its X labels to its axis: the server cannot measure, so it picks them " +
      "for a phone's 200 px axis, and the browser measures the real axis and picks again, so a " +
      "wider card shows more dates; each of the card's three charts has one such label row",
  },
  "demo-LoopVideo": {
    selector: `[class~="group/loop"]`,
    parts: 2,
    reason: "LoopVideo draws its pause button, and the hint that repeats the button's name, only " +
      "after hydration: the served card is the still alone, so both playable loops, the button " +
      "over the clip and the one below it, differ. The card's unplayable loop fails at once in " +
      "the browser and draws no button",
  },
  "demo-LeafletMap": {
    selector: `[data-e2e="map-slot"]`,
    parts: 1,
    reason: "@spy4x/preact-map, and Leaflet with it, loads when the map page opens: the served " +
      "slot holds a placeholder, and the browser's the map, its credit line and its list of places",
  },
  "demo-PushSettings": {
    selector: `[data-e2e^="push-"] [data-push-status]`,
    parts: 3,
    reason: "usePushSubscription reads the browser in an effect: two blocks drawn from it are " +
      "served as Checking this device and show their state and button only in the browser, and " +
      "the third, whose key has not arrived, still says so there; the " +
      "three blocks with a fixed state are compared like any other",
  },
}

/**
 * Wait until the showing page has replaced every placeholder of a lazily loaded module
 * (`ui-guide/lazy.ts`) with what that module draws: the map page loads `@spy4x/preact-map` when it
 * opens, so its card reads its placeholder text until the module arrives. Reading before then
 * would find a listed part the same on both sides and fail for the wrong reason. A page with no
 * placeholder returns at once; one still showing a placeholder after 15s is left for the text check
 * to report.
 *
 * @param devtools The connected session, on the page about to be read.
 */
async function lazyContentShown(devtools: Devtools): Promise<void> {
  await poll(
    () =>
      devtools.evaluate<boolean>(`document.querySelector('[data-e2e="map-placeholder"]') === null`),
    15_000,
  )
}

/**
 * #303: every card shows the same text in the browser as in the served, server-rendered document.
 *
 * Preact replaces text that differs from the server's while it hydrates, and logs nothing, so a card
 * whose output depends on the clock, the time zone, the locale or a browser-only API passes the
 * console check while a reader without JavaScript sees something else. The served `index.html` is
 * fetched from the page's own address and parsed there; it renders every page at once, so it holds
 * every card. Each package page is then opened, and every card's text, read the same way, is
 * compared with the served card of the same id. Text only: attributes and styles are not compared.
 *
 * It reloads the page first, so every card is as the server drew it rather than as an earlier block
 * left it. The `theme` block clicks the OnOffButtons card's ON half and ends on the UI page. In a
 * full run the `icons` block opens its own page next, which unmounts the UI page's cards, so they
 * came back fresh; a run filtered with `--only=theme,ui-guide` skipped that, and the card read
 * "value: true" against the served "value: undefined" (#515).
 */
async function serverTextChecks(devtools: Devtools): Promise<void> {
  const hydrated = await reloadAndHydrate(devtools)
  if (!hydrated) {
    throw new Error(
      `the page did not hydrate within ${Math.round(scaleTimeout(10_000) / 1000)}s of its reload`,
    )
  }
  const drawnBy = JSON.stringify(
    Object.fromEntries(
      Object.entries(TEXT_DRAWN_IN_BROWSER).map(([id, { selector }]) => [id, selector]),
    ),
  )
  const served = await devtools.evaluate<Record<string, CardText>>(`(async () => {
    const response = await fetch(location.href.split("#")[0], { cache: "no-store" })
    const html = await response.text()
    const document = new DOMParser().parseFromString(html, "text/html")
    return (${CARD_TEXTS})(document, ${drawnBy})
  })()`)

  const differing = new Map<string, string>()
  const missing: string[] = []
  const stillSame: string[] = []
  const wrongParts: string[] = []
  const seen = new Set<string>()
  for (const page of guidePages.filter((each) => each.sections.length > 0)) {
    await openGuidePage(devtools, page.id)
    await lazyContentShown(devtools)
    const live = await devtools.evaluate<Record<string, CardText>>(
      `(${CARD_TEXTS})(document, ${drawnBy})`,
    )
    for (const [id, text] of Object.entries(live)) {
      seen.add(id)
      const server = served[id]
      if (server === undefined) {
        missing.push(id)
        continue
      }
      if (server.rest !== text.rest) differing.set(id, whereTextsDiffer(server.rest, text.rest))
      if (id in TEXT_DRAWN_IN_BROWSER && server.drawn === text.drawn) stillSame.push(id)
      const listedParts = TEXT_DRAWN_IN_BROWSER[id]?.parts
      if (listedParts !== undefined && text.parts !== listedParts) {
        wrongParts.push(`#${id} (${text.parts}, listed ${listedParts})`)
      }
    }
  }

  const expected = guidePages.reduce(
    (total, page) => total + page.sections.reduce((sum, section) => sum + section.names.length, 0),
    0,
  )
  const listed = Object.keys(TEXT_DRAWN_IN_BROWSER)
  const unseen = listed.filter((id) => !seen.has(id))
  check(
    "every card shows the same text in the browser as in the served document",
    seen.size === expected && Object.keys(served).length === expected && missing.length === 0 &&
      differing.size === 0 && stillSame.length === 0 && unseen.length === 0 &&
      wrongParts.length === 0,
    [
      `${seen.size}/${expected} cards read in the browser, ${Object.keys(served).length} served, ` +
      `${listed.length} with a part drawn in the browser left out`,
      missing.length > 0 ? `not in the served document: ${missing.join(", ")}` : "",
      differing.size > 0
        ? `text differs: ${[...differing].map(([id, where]) => `#${id} (${where})`).join(", ")}`
        : "",
      stillSame.length > 0
        ? `listed part now the same on both sides, so drop it from the list: ${
          stillSame.join(", ")
        }`
        : "",
      unseen.length > 0 ? `listed but no such card: ${unseen.join(", ")}` : "",
      wrongParts.length > 0
        ? `a listed selector matches a different number of parts: ${wrongParts.join(", ")}`
        : "",
    ].filter(Boolean).join("; "),
  )
}

/**
 * Where two card texts part: a few characters of each from the first one that differs, so a failure
 * says what changed as well as which card.
 */
function whereTextsDiffer(served: string, live: string): string {
  let at = 0
  while (at < served.length && served[at] === live[at]) at++
  const from = Math.max(0, at - 10)
  const excerpt = (text: string) => JSON.stringify(text.slice(from, at + 30))
  return `served ${excerpt(served)}, browser ${excerpt(live)}`
}

/** What one page of the guide shows, read off the live document. */
interface Shown {
  page: string
  current: string[]
  cards: string[]
  title: string
}

/** Read which page shows, which navigation links are current, and which cards are rendered. */
function readShown(devtools: Devtools, nav: string): Promise<Shown> {
  return devtools.evaluate<Shown>(`(() => ({
    page: document.querySelector("[data-guide-page]")?.dataset.guidePage ?? "",
    current: [...document.querySelectorAll(${JSON.stringify(`${nav} a[aria-current="page"]`)})]
      .map((link) => link.textContent.trim()),
    cards: [...document.querySelectorAll('article[id^="demo-"]')].map((card) => card.id),
    title: document.title,
  }))()`)
}

/**
 * At desktop width the navigation is a column beside the page: a real click on another page's link
 * shows that page from its title, marks its link current, renders its cards and no one else's, and
 * titles the document after it.
 */
async function navigationChecks(devtools: Devtools): Promise<void> {
  await openGuidePage(devtools, "overview")
  const crud = guidePages.find((page) => page.id === "crud")
  const crudCards = (crud?.sections ?? []).flatMap((section) => section.names)
    .map((name) => `demo-${name}`)

  // Clicked a screen down the overview, so a page that kept the old scroll, or scrolled to the
  // section that shares its id, lands below its own title.
  await devtools.evaluate(`(scrollTo({ top: innerHeight, behavior: "instant" }), null)`)
  await settledScroll(devtools)
  const scrolledFrom = await devtools.evaluate<number>("Math.round(scrollY)")
  const clicked = await clickElement(devtools, `${ASIDE_NAV} a[data-guide-page-link="crud"]`, {
    inPlace: true,
  })
  await poll(
    () => devtools.evaluate<boolean>(`document.querySelector('[data-guide-page="crud"]') !== null`),
    3_000,
  )
  await settledScroll(devtools)
  const shown = await readShown(devtools, ASIDE_NAV)
  // The heading is in view when the point at its middle is the heading, not the sticky header.
  const titleInView = await devtools.evaluate<boolean>(`(() => {
    const heading = document.querySelector("[data-guide-page] h1")
    const box = heading?.getBoundingClientRect()
    if (!box) return false
    const hit = document.elementFromPoint(box.left + 4, box.top + box.height / 2)
    return hit !== null && heading.contains(hit)
  })()`)

  check(
    "a click in the side navigation shows that page from its title, and only that page's cards",
    clicked && scrolledFrom > 0 && titleInView && shown.page === "crud" &&
      shown.current.join() === "CRUD" &&
      shown.cards.length === crudCards.length &&
      shown.cards.every((card) => crudCards.includes(card)) &&
      shown.title === `CRUD — ${PAGE_TITLE}`,
    `${clicked ? "clicked" : "could not click"} from scrollY ${scrolledFrom} → page ` +
      `"${shown.page}", h1 ${titleInView ? "in view" : "not in view"}, current ` +
      `${JSON.stringify(shown.current)}, ${shown.cards.length}/${crudCards.length} cards, ` +
      `title "${shown.title}"`,
  )

  // The skip link is the guide's first link: a real Enter on it moves focus past the navigation.
  // The column it lands on is focusable only while it holds that focus; one that stayed focusable
  // would take the focus of every click on a non-focusable spot inside it, and a menu there closes.
  const SKIP = `document.querySelector('[data-e2e="ui-guide-skip"]')`
  const COLUMN = `document.getElementById(${SKIP}.getAttribute("href").slice(1))`
  await devtools.evaluate(`${SKIP}.focus()`)
  const padding = await devtools.evaluate<string>(`getComputedStyle(${SKIP}).paddingLeft`)
  await pressKey(devtools, "Enter")
  const onContent = await devtools.evaluate<boolean>(`document.activeElement === ${COLUMN}`)
  await pressKey(devtools, "Tab")
  const released = await devtools.evaluate<boolean>(
    `document.activeElement !== ${COLUMN} && !${COLUMN}.hasAttribute("tabindex")`,
  )
  check(
    "a real Enter on the skip link moves focus to the page, which is unfocusable again after Tab",
    padding === "12px" && onContent && released,
    `skip link padding while focused ${padding}; focus on the page column: ${onContent}; after ` +
      `Tab the column is ${released ? "no longer focusable" : "still focusable or focused"}`,
  )

  // Within the page showing, the navigation lists its cards; a click on one lands on it. A
  // component card, whose link text is its name; an example card's link reads its title.
  const target = (crud?.sections ?? []).filter((section) => section.kind === "component")
    .flatMap((section) => section.names).map((name) => `demo-${name}`).at(-1) ?? ""
  const name = target.replace(/^demo-/, "")
  const link = `${ASIDE_NAV} a[href$="/${
    name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase()
  }"]`
  // The column scrolls on its own once its list outgrows the screen; scroll it, not the page, to
  // bring the link into view, then aim at it where it is.
  await devtools.evaluate(`(() => {
    const link = document.querySelector(${JSON.stringify(link)})
    const column = link?.closest("aside")
    if (!link || !column) return null
    const offset = link.getBoundingClientRect().top - column.getBoundingClientRect().top
    column.scrollTop += offset - column.clientHeight / 2
    return null
  })()`)
  const linkClicked = await clickElement(devtools, link, { inPlace: true })
  const landed = await poll(
    () =>
      devtools.evaluate<boolean>(`(() => {
        const card = document.getElementById(${JSON.stringify(target)})
        if (!card?.hasAttribute("data-deep-link")) return false
        const top = card.getBoundingClientRect().top
        return top >= 0 && top < innerHeight / 2
      })()`),
    3_000,
  )
  const marked = await devtools.evaluate<string>(
    `document.querySelector('${ASIDE_NAV} a[aria-current="true"]')?.textContent ?? ""`,
  )
  check(
    "a card's link in the side navigation lands on its card and marks the link",
    linkClicked && landed && marked === name,
    `${name}: ${linkClicked ? "clicked" : "could not click"}, card ${
      landed ? "marked and in view" : "not marked in view"
    }, current link "${marked}"`,
  )
}

/**
 * At phone width the navigation is a modal dialog behind a menu button: Enter and Space on the
 * button open it with focus inside, Escape closes it and puts focus back on the button, and a link
 * followed from inside it shows its page and closes it.
 */
async function phoneNavigationChecks(devtools: Devtools): Promise<void> {
  await openGuidePage(devtools, "overview")

  const state = () =>
    devtools.evaluate<{ open: boolean; modal: boolean; inside: boolean; onButton: boolean }>(
      `(() => {
        const dialog = document.querySelector(${JSON.stringify(MENU_DIALOG)})
        return {
          open: dialog?.open === true,
          modal: dialog?.matches(":modal") === true,
          inside: dialog?.contains(document.activeElement) === true,
          onButton: document.activeElement === document.querySelector(${
        JSON.stringify(MENU_BUTTON)
      }),
        }
      })()`,
    )

  const visible = await devtools.evaluate<{ button: boolean; aside: boolean }>(`({
    button: document.querySelector(${JSON.stringify(MENU_BUTTON)})?.checkVisibility() === true,
    aside: document.querySelector("aside")?.checkVisibility() === true,
  })`)

  const results: string[] = []
  let ok = visible.button && !visible.aside
  for (const key of ["Enter", "Space"] as const) {
    await devtools.evaluate(`document.querySelector(${JSON.stringify(MENU_BUTTON)}).focus()`)
    await pressKey(devtools, key)
    const opened = await poll(async () => (await state()).open, 2_000)
    const afterOpen = await state()
    await pressKey(devtools, "Escape")
    await poll(async () => !(await state()).open, 2_000)
    const afterClose = await state()
    const passed = opened && afterOpen.modal && afterOpen.inside && !afterClose.open &&
      afterClose.onButton
    ok &&= passed
    results.push(
      `${key}: opened ${afterOpen.open} (modal ${afterOpen.modal}, focus inside ` +
        `${afterOpen.inside}), Escape → open ${afterClose.open}, focus on button ` +
        `${afterClose.onButton}`,
    )
  }
  check(
    "at phone width the navigation opens with Enter and Space and closes with Escape, " +
      "returning focus",
    ok,
    `menu button visible ${visible.button}, side column visible ${visible.aside}; ` +
      results.join("; "),
  )
}

/**
 * The Tooltip card shows every placement with its hint forced visible, so a reader can see where
 * each one opens. That only works while no hint covers a trigger: at the given width, the element
 * the browser finds at the middle of each placement trigger is the trigger itself or inside it —
 * and not the trigger's own hint, which is a child of the trigger too.
 *
 * @param devtools The connected session.
 * @param width The viewport width the caller set, for the check's name.
 */
async function tooltipTriggerCheck(devtools: Devtools, width: number): Promise<void> {
  await openGuidePage(devtools, "ui")
  const cells = `[...document.querySelectorAll('#demo-Tooltip [data-e2e="tooltip-placement"]')]`
  const count = await devtools.evaluate<number>(`${cells}.length`)
  const covered: string[] = []
  for (let index = 0; index < count; index++) {
    const trigger = `${cells}[${index}].querySelector("[aria-describedby]")`
    const inView = await centreInView(devtools, trigger)
    if (!inView) {
      const name = await devtools.evaluate<string>(
        `(() => {
          const el = ${trigger}
          return el?.getAttribute("aria-label") ?? el?.textContent.trim() ?? "cell #${index}"
        })()`,
      ).catch(() => `cell #${index}`)
      covered.push(`${name} (not in view)`)
      continue
    }
    const hit = await devtools.evaluate<{ name: string; own: boolean; by: string }>(`(() => {
      const trigger = ${trigger}
      const box = trigger.getBoundingClientRect()
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      return {
        name: trigger.getAttribute("aria-label") ?? trigger.textContent.trim(),
        own: hit !== null && trigger.contains(hit) && hit.closest("[role=tooltip]") === null,
        by: hit === null
          ? "nothing"
          : hit.closest("[role=tooltip]")
          ? (trigger.contains(hit) ? "its own hint" : "a hint")
          : hit.tagName,
      }
    })()`)
    if (!hit.own) covered.push(`${hit.name} (${hit.by})`)
  }
  await devtools.evaluate(`globalThis.scrollTo({ top: 0, behavior: "instant" })`)
  check(
    `at ${width}px no Tooltip placement trigger is covered by a hint`,
    count === 4 && covered.length === 0,
    count !== 4
      ? `found ${count} placement cells in #demo-Tooltip, expected 4`
      : covered.length === 0
      ? "top, right, bottom and left are each the element at their own centre"
      : `covered: ${covered.join(", ")}`,
  )
}

/**
 * The text the shell itself sets — a card's heading and summary, a page's or a section's heading
 * and blurb — in the page showing. A card's live example is left out: it is the component's own
 * markup, not the shell's.
 */
const SHELL_TEXT = [
  `article[id^="demo-"] > header > *`,
  `[data-guide-page] header > *`,
  `section[id] > div:first-child:not(.sr-only) > *`,
].join(", ")

/**
 * Every card's props summary fits its card without scrolling sideways, on a phone and in a
 * half-width card at 1024px, where a row stacks its sentence under the name and type.
 *
 * The summary scrolls rather than clips when it is too wide, so the page-level overflow check does
 * not see it; this measures each summary's own box on every page.
 */
async function propsSummaryCheck(devtools: Devtools, width: number): Promise<void> {
  const wide: string[] = []
  let measured = 0
  let stacked = 0
  for (const page of guidePages) {
    await openGuidePage(devtools, page.id)
    const found = await devtools.evaluate<{ count: number; stacked: number; wide: string[] }>(
      `(() => {
      const boxes = [...document.querySelectorAll("article table > caption")]
        .map((caption) => caption.closest("table")?.parentElement)
        .filter((box) => box && box.classList.contains("@container"))
      const wide = []
      let stacked = 0
      for (const box of boxes) {
        const card = box.closest("article")?.id ?? "?"
        if (box.scrollWidth > box.clientWidth + 1) {
          wide.push(card + " scrolls by " + (box.scrollWidth - box.clientWidth) + "px")
        }
        const table = box.querySelector("table").getBoundingClientRect().width
        // Below the card's md container width (28rem) a sentence takes the row's whole width
        // instead of a third of it.
        const md = 28 * parseFloat(getComputedStyle(document.documentElement).fontSize)
        if (table < md) {
          stacked++
          for (const cell of box.querySelectorAll("tbody td:last-child")) {
            const share = cell.getBoundingClientRect().width / table
            if (share < 0.9) wide.push(card + " squeezes a sentence to " + Math.round(share * 100) + "%")
          }
          // No page has a long prop name today, so borrow a row, give it one, and require the
          // type beside it to keep a readable share of the row.
          const row = box.querySelector("tbody tr").cloneNode(true)
          row.querySelector("th").textContent = "onSelectionChangeWithModifiersAndAVeryLongNameIndeed"
          row.querySelector("td").textContent = "(event: SelectionChangeEvent<RowModel>) => void"
          box.querySelector("tbody").append(row)
          const typeShare = row.querySelector("td").getBoundingClientRect().width / table
          const scrolls = box.scrollWidth > box.clientWidth + 1
          row.remove()
          if (typeShare < 0.4 || scrolls) {
            wide.push(card + " gives a long name's type " + Math.round(typeShare * 100) + "%")
          }
        }
      }
      return { count: boxes.length, stacked, wide }
    })()`,
    )
    measured += found.count
    stacked += found.stacked
    for (const entry of found.wide) wide.push(`${page.id}: ${entry}`)
  }
  check(
    `every props summary fits its card at ${width}px, a narrow one with each sentence at full width and a long name's type at 40% or more`,
    wide.length === 0 && measured > 0 && stacked > 0,
    wide.length === 0
      ? `${measured} summaries measured across ${guidePages.length} pages, ${stacked} of them narrow`
      : wide.join(", "),
  )
}

/**
 * At 375px wide no card cuts off its code: every card's code block, opened, stays inside its card,
 * and a line longer than the card scrolls inside the block rather than being clipped (#357, #348).
 */
async function codeBlockCheck(devtools: Devtools): Promise<void> {
  const clipped: string[] = []
  let blocks = 0
  for (const page of guidePages.filter((each) => each.sections.length > 0)) {
    await openGuidePage(devtools, page.id)
    const read = await devtools.evaluate<{ blocks: number; clipped: string[] }>(`(() => {
      const cards = [...document.querySelectorAll('article[id^="demo-"]')]
      const clipped = []
      let blocks = 0
      for (const card of cards) {
        const details = card.querySelector('[data-e2e="usage"] details')
        const pre = details?.querySelector("pre")
        if (!details || !pre) continue
        const wasOpen = details.open
        details.open = true
        blocks++
        const box = card.getBoundingClientRect()
        const code = pre.getBoundingClientRect()
        const inside = code.left >= box.left - 0.5 && code.right <= box.right + 0.5
        const scrolls = pre.scrollWidth <= pre.clientWidth + 1 ||
          ["auto", "scroll"].includes(getComputedStyle(pre).overflowX)
        if (!inside || !scrolls) {
          clipped.push(card.id + (inside ? " (no scroll)" : " (" + Math.round(code.right - box.right) + "px out)"))
        }
        details.open = wasOpen
      }
      return { blocks, clipped }
    })()`)
    blocks += read.blocks
    clipped.push(...read.clipped.map((card) => `${page.id}: ${card}`))
  }
  const expected = guidePages.reduce(
    (total, page) => total + page.sections.reduce((sum, section) => sum + section.names.length, 0),
    0,
  )
  check(
    "at 375px every card's code stays inside its card and scrolls rather than being clipped",
    clipped.length === 0 && blocks === expected,
    clipped.length > 0 ? clipped.join(", ") : `${blocks}/${expected} code blocks fit their cards`,
  )
}

/**
 * At 375px wide no page scrolls sideways and none of the shell's own text runs past its box, in
 * the light palette or the dark one.
 *
 * Both halves are needed: the page column clips what overflows it, so a document that does not
 * scroll can still hide the end of a summary a reader never sees. The palette is switched on
 * `<html>`'s class, the switch the page's own toggle flips, and put back afterwards; the toggle
 * itself is not pressed, because it also writes to storage.
 */
async function overflowChecks(devtools: Devtools, viewport: number): Promise<void> {
  const wide: string[] = []
  const clipped = new Map<string, number>()
  let measured = 0
  const wasDark = await devtools.evaluate<boolean>(
    `document.documentElement.classList.contains("dark")`,
  )
  try {
    for (const dark of [false, true]) {
      await devtools.evaluate(`document.documentElement.classList.toggle("dark", ${dark})`)
      for (const page of guidePages) {
        await openGuidePage(devtools, page.id)
        const width = await devtools.evaluate<
          { scroll: number; client: number; texts: number; overflowing: string[] }
        >(`(() => {
          const texts = [...document.querySelectorAll(${JSON.stringify(SHELL_TEXT)})]
          return {
            scroll: document.documentElement.scrollWidth,
            client: document.documentElement.clientWidth,
            texts: texts.length,
            overflowing: texts.filter((text) => text.scrollWidth > text.clientWidth + 1)
              .map((text) => (text.closest("[id]")?.id ?? "page") + " " + text.tagName.toLowerCase()),
          }
        })()`)
        measured += width.texts
        for (const [owner, px] of Object.entries(await clippedContent(devtools))) {
          clipped.set(owner, Math.max(clipped.get(owner) ?? 0, px))
        }
        const palette = dark ? "dark" : "light"
        if (width.scroll > width.client) {
          wide.push(`${page.id} (${palette}) scrolls to ${width.scroll}px`)
        }
        for (const text of width.overflowing) wide.push(`${page.id} (${palette}): ${text}`)
      }
    }
  } finally {
    await devtools.evaluate(`document.documentElement.classList.toggle("dark", ${wasDark})`)
  }
  check(
    `no page of the guide scrolls sideways at ${viewport}px or cuts off its own text, in either palette`,
    wide.length === 0 && measured > 0,
    wide.length === 0
      ? `${guidePages.length} pages × 2 palettes fit ${viewport}px; ${measured} headings, summaries ` +
        `and blurbs wrap inside their boxes`
      : wide.join(", "),
  )

  const unlisted = [...clipped].filter(([owner]) => !(owner in CLIPPED_AT_PHONE_WIDTH))
  const fixed = Object.keys(CLIPPED_AT_PHONE_WIDTH).filter((owner) => !clipped.has(owner))
  check(
    `at ${viewport}px exactly the listed cards run past the page column, and nothing else does`,
    unlisted.length === 0 && fixed.length === 0,
    [
      unlisted.length > 0
        ? `cut off and not listed: ${
          unlisted.map(([owner, px]) => `${owner} by ${px}px`).join(", ")
        }`
        : "",
      fixed.length > 0 ? `listed but now fits, so drop it from the list: ${fixed.join(", ")}` : "",
      `known: ${[...clipped].map(([owner, px]) => `${owner} ${px}px`).join(", ")}`,
    ].filter(Boolean).join("; "),
  )
}

/**
 * The cards whose live example is wider than a 375px page column, which the column clips. Each is
 * the card body's own markup, owned by the card, and waiting for a fix there; a card that starts
 * overflowing, or one of these that stops, fails the check above, so the list cannot drift.
 *
 * Empty: every card fits a 375px column. A card listed here needs the reason it cannot fit yet.
 */
const CLIPPED_AT_PHONE_WIDTH: Record<string, string> = {}

/**
 * How far past the page column the content showing runs, per card (`demo-<Name>`), per part of the
 * overview (`overview hero`, `overview app`, …) or `host extra` for the host's own content, in whole pixels. Content inside something that scrolls or clips on
 * its own is its container's business and is left out, as is the hidden body of a closed
 * `<details>` and anything 1px wide or less (`sr-only`).
 */
function clippedContent(devtools: Devtools): Promise<Record<string, number>> {
  return devtools.evaluate<Record<string, number>>(`(() => {
    const column = document.getElementById(
      document.querySelector('[data-e2e="ui-guide-skip"]').getAttribute("href").slice(1),
    )
    const edge = column.getBoundingClientRect()
    const contained = (element) => {
      let child = element
      for (let node = element.parentElement; node && node !== column; node = node.parentElement) {
        if (getComputedStyle(node).overflowX !== "visible") return true
        // A closed <details> draws only its <summary>; Chrome still lays the rest out, in the
        // summary-sized box, so it would read as running past the column.
        if (node.tagName === "DETAILS" && !node.open && child.tagName !== "SUMMARY") return true
        child = node
      }
      return false
    }
    const past = {}
    for (const element of column.querySelectorAll("*")) {
      const box = element.getBoundingClientRect()
      if (box.width <= 1 || box.height <= 1) continue
      const by = Math.round(Math.max(box.right - edge.right, edge.left - box.left))
      if (by <= 1 || contained(element)) continue
      const part = element.closest("[data-overview-part]")?.dataset.overviewPart
      const owner = element.closest('article[id^="demo-"]')?.id ??
        (part ? "overview " + part : "host extra")
      past[owner] = Math.max(past[owner] ?? 0, by)
    }
    return past
  })()`)
}

/**
 * A deep link opened cold — the address typed or pasted, the page loaded fresh — lands on a card on
 * one package's page: the island hydrates the document of every page the server sent, reads the
 * address, shows the card's page, and marks and scrolls to the card.
 */
async function coldDeepLinkCheck(devtools: Devtools): Promise<void> {
  const HREF = "#/crud/crud-editor"
  await devtools.evaluate(`(history.replaceState(null, "", ${JSON.stringify(HREF)}), null)`)
  const hydrated = await reloadAndHydrate(devtools)
  const landed = await poll(
    () =>
      devtools.evaluate<boolean>(`(() => {
        const card = document.getElementById("demo-CrudEditor")
        if (!card?.hasAttribute("data-deep-link")) return false
        const top = card.getBoundingClientRect().top
        return top >= 0 && top < innerHeight / 2
      })()`),
    5_000,
  )
  await settledScroll(devtools)
  const shown = await devtools.evaluate<{ page: string; title: string }>(`({
    page: document.querySelector("[data-guide-page]")?.dataset.guidePage ?? "",
    title: document.title,
  })`)
  check(
    "a deep link loaded cold opens its card's page and lands on the card",
    hydrated && landed && shown.page === "crud" && shown.title.startsWith("CrudEditor"),
    `${HREF} → page "${shown.page}", card ${
      landed ? "marked and in view" : "not marked in view"
    }, ` +
      `title "${shown.title}"`,
  )
}

/**
 * A bare fragment opened cold, `#icons`, names an element of one page: the guide opens that page
 * and the element is in view, rather than the overview with the element gone.
 */
async function coldFragmentCheck(devtools: Devtools): Promise<void> {
  const HREF = "#icons"
  await devtools.evaluate(`(history.replaceState(null, "", ${JSON.stringify(HREF)}), null)`)
  const hydrated = await reloadAndHydrate(devtools)
  const landed = await poll(
    () =>
      devtools.evaluate<boolean>(`(() => {
        if (document.querySelector("[data-guide-page]")?.dataset.guidePage !== "icons") return false
        const top = document.getElementById("icons")?.getBoundingClientRect().top
        return top !== undefined && top >= 0 && top < innerHeight / 2
      })()`),
    5_000,
  )
  await settledScroll(devtools)
  const page = await devtools.evaluate<string>(
    `document.querySelector("[data-guide-page]")?.dataset.guidePage ?? ""`,
  )
  check(
    "a bare fragment loaded cold opens the page that holds its element, in view",
    hydrated && landed,
    `${HREF} → page "${page}", #icons ${landed ? "in view" : "not in view"}`,
  )

  // A fragment naming a page with no element of that id opens the page at its top, as its route
  // does, rather than keeping the scroll of the page it replaced.
  await devtools.evaluate(`(scrollTo({ top: 1500, behavior: "instant" }), null)`)
  await settledScroll(devtools)
  const from = await devtools.evaluate<number>("Math.round(scrollY)")
  await devtools.evaluate(`(location.hash = "#theme", null)`)
  await poll(
    () =>
      devtools.evaluate<boolean>(`document.querySelector('[data-guide-page="theme"]') !== null`),
    3_000,
  )
  await settledScroll(devtools)
  const theme = await devtools.evaluate<{ page: string; top: number }>(`({
    page: document.querySelector("[data-guide-page]")?.dataset.guidePage ?? "",
    top: Math.round(scrollY),
  })`)
  check(
    "a fragment naming a page opens that page at its top",
    from > 0 && theme.page === "theme" && theme.top === 0,
    `#theme from scrollY ${from} → page "${theme.page}" at scrollY ${theme.top}`,
  )
}

/**
 * A page reloaded far down opens at its top. The server sends the longer document of every page, so
 * a position the browser restored would land somewhere unrelated, and late enough to override a later
 * scroll (#292's third review). Two things hold it, and either alone keeps this check green: the
 * host sets `history.scrollRestoration = "manual"`, and the guide scrolls on its first read.
 */
async function reloadAtTopCheck(devtools: Devtools): Promise<void> {
  await openGuidePage(devtools, "system")
  await devtools.evaluate(`(scrollTo({ top: 8600, behavior: "instant" }), null)`)
  await settledScroll(devtools)
  const before = await devtools.evaluate<number>("scrollY")
  const hydrated = await reloadAndHydrate(devtools)
  // A hold on purpose: the check proves the page STAYS at its top, so it has to give a late
  // restored scroll the time it would take to arrive; there is no condition to poll for a scroll
  // that must never come.
  await devtools.evaluate(`new Promise((done) => setTimeout(done, ${holdMs(1_200)}))`)
  const after = await devtools.evaluate<number>("scrollY")
  check(
    "a page reloaded far down opens at its top, and stays there",
    hydrated && before > 1000 && after === 0,
    `#/system at scrollY ${before} → reloaded, 1.2s after hydration scrollY ${after}`,
  )
}

const SEARCH_BUTTON = `[data-e2e="ui-guide-search-open"]`
const SEARCH_DIALOG = `[data-e2e="ui-guide-search"]`

/**
 * The header's search: a click opens it with focus in the field, typing filters the results, the
 * arrow keys move the highlight, Enter opens the highlighted card's route and closes the dialog,
 * `/` opens it from the page, and Escape closes it with focus back on the button.
 */
async function searchChecks(devtools: Devtools): Promise<void> {
  await openGuidePage(devtools, "overview")
  const state = () =>
    devtools.evaluate<
      { open: boolean; focusInField: boolean; onButton: boolean; results: string[]; active: string }
    >(`(() => {
      const dialog = document.querySelector(${JSON.stringify(SEARCH_DIALOG)})
      const field = dialog?.querySelector('[role="combobox"]')
      const active = field?.getAttribute("aria-activedescendant")
      return {
        open: dialog?.open === true,
        focusInField: document.activeElement === field,
        onButton: document.activeElement === document.querySelector(${
      JSON.stringify(SEARCH_BUTTON)
    }),
        results: [...(dialog?.querySelectorAll('[role="option"]') ?? [])]
          .map((option) => option.querySelector("span span")?.textContent ?? ""),
        active: active ? document.getElementById(active)?.querySelector("span span")?.textContent ?? "" : "",
      }
    })()`)

  const clicked = await clickElement(devtools, SEARCH_BUTTON, { inPlace: true })
  const opened = await poll(async () => (await state()).focusInField, 2_000)
  await devtools.send("Input.insertText", { text: "Line" })
  await poll(async () => (await state()).results[0] === "LineChart", 2_000)
  const filtered = await state()
  await pressKey(devtools, "ArrowDown")
  const moved = await state()
  await pressKey(devtools, "ArrowUp")
  const back = await state()
  check(
    "the header's search opens with focus in its field, filters by name, and moves with the arrows",
    clicked && opened && filtered.results[0] === "LineChart" &&
      filtered.results.length > 1 && moved.active === filtered.results[1] &&
      back.active === "LineChart",
    `clicked ${clicked}, focus in the field ${opened}; results ${
      filtered.results.join(", ")
    }; ArrowDown → "${moved.active}", ArrowUp → "${back.active}"`,
  )

  await pressKey(devtools, "Enter")
  const landed = await poll(
    () =>
      devtools.evaluate<boolean>(
        `location.hash === "#/charts/line-chart" && ` +
          `document.getElementById("demo-LineChart")?.hasAttribute("data-deep-link") === true`,
      ),
    3_000,
  )
  const afterEnter = await state()
  check(
    "Enter on a search result opens its card's route and closes the search",
    landed && !afterEnter.open,
    `hash ${await devtools.evaluate<string>("location.hash")}, card marked ${landed}, ` +
      `dialog open ${afterEnter.open}`,
  )

  // `/` from the page, not from a field: the header's search button has focus after the close.
  await devtools.evaluate(`document.querySelector(${JSON.stringify(SEARCH_BUTTON)}).focus()`)
  await pressKey(devtools, "Slash")
  const slashOpened = await poll(async () => (await state()).focusInField, 2_000)
  const typed = await devtools.evaluate<string>(
    `document.querySelector(${JSON.stringify(SEARCH_DIALOG)} + ' [role="combobox"]')?.value ?? "?"`,
  )
  await pressKey(devtools, "Escape")
  await poll(async () => !(await state()).open, 2_000)
  const closed = await state()
  if (closed.open) {
    await devtools.evaluate(`document.querySelector(${JSON.stringify(SEARCH_DIALOG)}).close()`)
  }
  check(
    "/ opens the search from the page with an empty field, and Escape closes it onto its button",
    slashOpened && typed === "" && !closed.open && closed.onButton,
    `opened with focus in the field ${slashOpened}, field "${typed}", dialog open after Escape ${closed.open}, ` +
      `focus on the button ${closed.onButton}`,
  )
}

/**
 * The header's theme switch is named for what a press does, at a phone's width where it is an icon
 * alone and at a desktop's where it shows its words, and a press switches the palette and the name.
 * The palette and the stored preference are put back afterwards.
 */
async function themeSwitchCheck(devtools: Devtools, width: number): Promise<void> {
  await openGuidePage(devtools, "overview")
  const SWITCH = JSON.stringify(`[data-e2e="theme-toggle"]`)
  const result = await devtools.evaluate<
    {
      visible: boolean
      before: string
      text: string
      after: string
      dark: [boolean, boolean]
    }
  >(`(async () => {
    const root = document.documentElement
    let stored = null
    try { stored = localStorage.getItem("pc-theme") } catch {}
    const wasDark = root.classList.contains("dark")
    const button = document.querySelector(${SWITCH})
    const frame = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)))
    if (wasDark) { button.click(); await frame() }
    const before = button.getAttribute("aria-label")
    const text = button.innerText.trim()
    const visible = button.checkVisibility()
    const lightDark = root.classList.contains("dark")
    button.click()
    await frame()
    const after = button.getAttribute("aria-label")
    const darkDark = root.classList.contains("dark")
    if (root.classList.contains("dark") !== wasDark) { button.click(); await frame() }
    try {
      if (stored === null) localStorage.removeItem("pc-theme")
      else localStorage.setItem("pc-theme", stored)
    } catch {}
    return { visible, before, text, after, dark: [lightDark, darkDark] }
  })()`)
  const wordsExpected = width >= 768 ? "Dark mode" : ""
  check(
    `at ${width}px the theme switch says what a press does, and a press does it`,
    result.visible && result.before === "Switch to dark mode" && result.text === wordsExpected &&
      result.dark[0] === false && result.dark[1] === true &&
      result.after === "Switch to light mode",
    `visible ${result.visible}; in light: name "${result.before}", words "${result.text}"; ` +
      `pressed → dark ${result.dark[1]}, name "${result.after}"`,
  )
}

/**
 * At a phone's width the drawer lists the page showing with its sections and cards, and its close
 * button closes it, putting focus back on the menu button.
 */
async function drawerContentCheck(devtools: Devtools): Promise<void> {
  // The theme page: a page of two sections, so the drawer lists both sections and their cards.
  await openGuidePage(devtools, "theme")
  await clickElement(devtools, `[data-guide-page] h1`)
  await clickElement(devtools, MENU_BUTTON, { inPlace: true })
  const opened = await poll(
    () =>
      devtools.evaluate<boolean>(
        `document.querySelector(${JSON.stringify(MENU_DIALOG)})?.open === true`,
      ),
    2_000,
  )
  const listed = await devtools.evaluate<{ sections: number; cards: number; visible: boolean }>(
    `(() => {
      const dialog = document.querySelector(${JSON.stringify(MENU_DIALOG)})
      const cards = [...dialog.querySelectorAll('a[href^="#/forms/"], a[href^="#/surfaces/"]')]
      return {
        sections: new Set([...dialog.querySelectorAll('a[href="#/forms"], a[href="#/surfaces"]')]
          .map((link) => link.getAttribute("href"))).size,
        cards: cards.length,
        visible: cards.every((link) => link.checkVisibility()),
      }
    })()`,
  )
  await clickElement(devtools, `${MENU_DIALOG} button[aria-label]`)
  const closed = await poll(
    () =>
      devtools.evaluate<boolean>(
        `document.querySelector(${JSON.stringify(MENU_DIALOG)})?.open === false && ` +
          `document.activeElement === document.querySelector(${JSON.stringify(MENU_BUTTON)})`,
      ),
    2_000,
  )
  if (!closed) {
    await devtools.evaluate(`document.querySelector(${JSON.stringify(MENU_DIALOG)}).close()`)
  }
  const expected = guidePages.find((page) => page.id === "theme")?.sections
    .flatMap((section) => section.names).length ?? 0
  check(
    "the phone drawer lists the page's sections and cards, and its close button closes it",
    opened && listed.sections === 2 && listed.cards === expected && listed.visible && closed,
    `opened ${opened}; ${listed.sections} section links, ${listed.cards}/${expected} card ` +
      `links, all visible ${listed.visible}; closed with focus on the menu button ${closed}`,
  )
}

/**
 * At `xl` the "On this page" column marks the card in view, and follows the reader: scrolled so a
 * later card sits under the header, the mark moves to that card.
 */
async function onThisPageCheck(devtools: Devtools): Promise<void> {
  // The UI page, because it is long enough to scroll any of its cards under the header: the charts
  // page lost its example cards (#357), and its last cards now sit too near the end to get there.
  await openGuidePage(devtools, "ui")
  const LIST = JSON.stringify(`[data-e2e="ui-guide-on-this-page"]`)
  const marked = () =>
    devtools.evaluate<string>(
      `document.querySelector(${LIST})?.querySelector('a[aria-current="location"]')?.textContent ?? ""`,
    )
  const visible = await devtools.evaluate<boolean>(
    `document.querySelector(${LIST})?.checkVisibility() === true`,
  )
  const first = guidePages.find((page) => page.id === "ui")?.sections[0].names[0] ?? ""
  const atTop = await poll(async () => (await marked()) === first, 3_000)
  const topMark = await marked()

  const target = "Table"
  const top = await devtools.evaluate<number>(`(() => {
    const card = document.getElementById("demo-${target}")
    const y = Math.round(card.getBoundingClientRect().top + scrollY - 72)
    scrollTo({ top: y, behavior: "instant" })
    return Math.round(scrollY)
  })()`)
  await settledScroll(devtools, { target: top })
  const followed = await poll(async () => (await marked()) === target, 3_000)
  const scrolledMark = await marked()
  await devtools.evaluate(`(scrollTo({ top: 0, behavior: "instant" }), null)`)
  check(
    "at xl the On this page list marks the card in view and follows the scroll",
    visible && atTop && followed,
    `list visible ${visible}; at the top "${topMark}" (expected ${first}), ` +
      `scrolled to ${target} → "${scrolledMark}"`,
  )
}

/**
 * The search's other ways in and out: `/` typed into a text field stays in that field, Ctrl+K opens
 * the search from anywhere, its close button closes it, and so does a click on the backdrop.
 */
async function searchShortcutChecks(devtools: Devtools): Promise<void> {
  const FIELD = `input[name="icon-search"]`
  const isOpen = () =>
    devtools.evaluate<boolean>(
      `document.querySelector(${JSON.stringify(SEARCH_DIALOG)})?.open === true`,
    )
  const closeIfOpen = async () => {
    if (await isOpen()) {
      await devtools.evaluate(`document.querySelector(${JSON.stringify(SEARCH_DIALOG)}).close()`)
    }
  }

  await openGuidePage(devtools, "icons")
  const aimed = await clickElement(devtools, FIELD)
  await pressKey(devtools, "Slash")
  // A wrong open would move focus into the dialog; give it the frame it would take. A fixed wait on
  // purpose: the check proves the search does NOT open, which no poll can wait for.
  await devtools.evaluate(
    `new Promise((done) => requestAnimationFrame(() => setTimeout(done, ${holdMs(50)})))`,
  )
  const inField = await devtools.evaluate<{ value: string; focused: boolean }>(`(() => {
    const field = document.querySelector(${JSON.stringify(FIELD)})
    return { value: field?.value ?? "", focused: document.activeElement === field }
  })()`)
  const openedFromField = await isOpen()
  await closeIfOpen()
  await devtools.evaluate(`(() => {
    const field = document.querySelector(${JSON.stringify(FIELD)})
    field.value = ""
    field.dispatchEvent(new Event("input", { bubbles: true }))
  })()`)
  check(
    "/ typed into a text field stays in the field and does not open the search",
    aimed && inField.value === "/" && inField.focused && !openedFromField,
    `clicked the icon search ${aimed}; its value "${inField.value}", focused ${inField.focused}; ` +
      `search opened ${openedFromField}`,
  )

  await clickElement(devtools, `[data-guide-page] h1`)
  for (const type of ["keyDown", "keyUp"]) {
    await devtools.send("Input.dispatchKeyEvent", {
      type,
      key: "k",
      code: "KeyK",
      windowsVirtualKeyCode: 75,
      nativeVirtualKeyCode: 75,
      modifiers: 2,
    })
  }
  const byShortcut = await poll(
    () =>
      devtools.evaluate<boolean>(
        `document.activeElement === document.querySelector(${
          JSON.stringify(`${SEARCH_DIALOG} [role="combobox"]`)
        })`,
      ),
    2_000,
  )
  const closer = await clickElement(devtools, `[data-e2e="ui-guide-search-close"]`, {
    inPlace: true,
  })
  const closedByButton = await poll(async () => !(await isOpen()), 2_000)
  await closeIfOpen()
  check(
    "Ctrl+K opens the search with focus in its field, and its close button closes it",
    byShortcut && closer && closedByButton,
    `opened by Ctrl+K ${byShortcut}; close button clicked ${closer}, closed ${closedByButton}`,
  )

  // ⌘K, the same shortcut on a Mac: the Meta modifier (4) instead of Control (2).
  await clickElement(devtools, `[data-guide-page] h1`)
  for (const type of ["keyDown", "keyUp"]) {
    await devtools.send("Input.dispatchKeyEvent", {
      type,
      key: "k",
      code: "KeyK",
      windowsVirtualKeyCode: 75,
      nativeVirtualKeyCode: 75,
      modifiers: 4,
    })
  }
  const byMeta = await poll(isOpen, 2_000)
  await closeIfOpen()
  check("⌘K opens the search as well", byMeta, `opened by ⌘K ${byMeta}`)

  await clickElement(devtools, SEARCH_BUTTON, { inPlace: true })
  const reopened = await poll(isOpen, 2_000)
  // Outside the dialog's box: its left margin, near the bottom of the viewport.
  const point = await devtools.evaluate<{ x: number; y: number; outside: boolean }>(`(() => {
    const box = document.querySelector(${JSON.stringify(SEARCH_DIALOG)}).getBoundingClientRect()
    const x = 8, y = innerHeight - 8
    return { x, y, outside: x < box.left || y > box.bottom }
  })()`)
  for (const type of ["mousePressed", "mouseReleased"]) {
    await devtools.send("Input.dispatchMouseEvent", {
      type,
      x: point.x,
      y: point.y,
      button: "left",
      clickCount: 1,
    })
  }
  const closedByBackdrop = await poll(async () => !(await isOpen()), 2_000)
  await closeIfOpen()
  check(
    "a click on the backdrop closes the search",
    reopened && point.outside && closedByBackdrop,
    `opened ${reopened}; clicked (${point.x}, ${point.y}), outside the dialog ${point.outside}; ` +
      `closed ${closedByBackdrop}`,
  )
}

/**
 * #400: the front page's and the footer's links are there and go where they say — the repository
 * ("Star on GitHub") in the hero, the header and the footer, the licence, the packages on JSR, the
 * design credit, the author in the header (from `xl`) and the footer, the usage guide and one README
 * per package. Every expected address comes from the host's own constants, not from the page.
 */
async function frontPageLinksCheck(devtools: Devtools, width: number): Promise<void> {
  await openGuidePage(devtools, "overview")
  const read = await devtools.evaluate<{
    links: Record<string, { href: string | null; visible: boolean }>
    readmes: string[]
    footers: number
  }>(`(() => {
    const at = (selector) => {
      const link = document.querySelector(selector)
      return { href: link?.getAttribute("href") ?? null, visible: link?.checkVisibility() === true }
    }
    return {
      links: {
        star: at('[data-e2e="ui-guide-star"]'),
        header: at('[data-e2e="ui-guide-repository"]'),
        headerAuthor: at('[data-e2e="ui-guide-author"]'),
        repository: at('[data-footer-link="repository"]'),
        jsr: at('[data-footer-link="jsr"]'),
        licence: at('[data-footer-link="licence"]'),
        design: at('[data-footer-link="design"]'),
        author: at('[data-footer-link="author"]'),
      },
      readmes: [...document.querySelectorAll('[data-e2e="ui-guide-readmes"] a')]
        .map((link) => link.getAttribute("href")),
      footers: document.querySelectorAll("footer").length,
    }
  })()`)
  const expected: Record<string, { href: string; visible: boolean }> = {
    star: { href: REPOSITORY, visible: true },
    header: { href: REPOSITORY, visible: true },
    headerAuthor: { href: AUTHOR.href, visible: width >= 1280 },
    repository: { href: REPOSITORY, visible: true },
    jsr: { href: JSR_SCOPE_URL, visible: true },
    licence: { href: `${REPOSITORY}/blob/main/LICENSE`, visible: true },
    design: { href: "https://github.com/Eirene", visible: true },
    author: { href: AUTHOR.href, visible: true },
  }
  const readmes = [
    `${REPOSITORY}/blob/main/docs/usage.md`,
    ...libraryPackageIds.map((id) => `${REPOSITORY}/blob/main/${id}/README.md`),
  ]
  const wrong = Object.entries(expected).flatMap(([name, want]) => {
    const got = read.links[name]
    return got.href === want.href && got.visible === want.visible ? [] : [
      `${name}: ${got.href} (visible ${got.visible}), want ${want.href} (visible ${want.visible})`,
    ]
  })
  if (read.readmes.join() !== readmes.join()) wrong.push(`readmes: ${read.readmes.join(", ")}`)
  if (read.footers !== 1) wrong.push(`${read.footers} footers`)
  check(
    `at ${width}px the front page and the footer link the repository, licence, JSR, design credit, author and every README`,
    wrong.length === 0,
    wrong.length === 0
      ? `${Object.keys(expected).length} links and ${readmes.length} READMEs where they belong`
      : wrong.join("; "),
  )
}

/**
 * #400: no prop name in a card's props table breaks mid-word. A name may wrap only where a reader
 * sees a word end: at a space or a slash between two names (`vertical / horizontal`), or at a
 * camel-case hump (`conflict`/`Removed`/`Message`), where the card puts a `<wbr>`. Before the fix
 * a wide table squeezed `text` into `tex`/`t`. Every page's tables are read, and every line break
 * inside a name is located character by character.
 */
async function propNamesCheck(devtools: Devtools, width: number): Promise<void> {
  let names = 0
  let wrapped = 0
  const broken: string[] = []
  for (const page of guidePages.filter((each) => each.sections.length > 0)) {
    await openGuidePage(devtools, page.id)
    const read = await devtools.evaluate<{ names: number; wrapped: number; broken: string[] }>(
      `(() => {
      // The props table only: a demo may render a table of its own, whose row headers are not names.
      const cells = [...document.querySelectorAll('article[id^="demo-"] table > tbody > tr > th[scope="row"]')]
        .filter((cell) => !cell.closest('[data-card-part="demo"]'))
      const broken = []
      let wrapped = 0
      for (const cell of cells) {
        // Every character with its line, across the name's text nodes.
        const chars = []
        const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          for (let index = 0; index < node.data.length; index++) {
            const range = document.createRange()
            range.setStart(node, index)
            range.setEnd(node, index + 1)
            const rect = [...range.getClientRects()].find((each) => each.width > 0)
            chars.push({ char: node.data[index], top: rect ? Math.round(rect.top) : null })
          }
        }
        const drawn = chars.filter((each) => each.top !== null)
        for (let index = 1; index < drawn.length; index++) {
          if (drawn[index].top === drawn[index - 1].top) continue
          wrapped++
          const before = drawn[index - 1].char
          const after = drawn[index].char
          const atWord = /[\\s/|]/.test(before) || /[\\s/|]/.test(after) ||
            (/[a-z0-9]/.test(before) && /[A-Z]/.test(after))
          if (!atWord) broken.push(cell.closest("article").id + " " + JSON.stringify(cell.textContent) + " at " + before + "|" + after)
        }
      }
      return { names: cells.length, wrapped, broken }
    })()`,
    )
    names += read.names
    wrapped += read.wrapped
    broken.push(...read.broken)
  }
  check(
    `at ${width}px no prop name in a props table breaks mid-word`,
    names > 0 && broken.length === 0,
    broken.length === 0
      ? `${names} prop names, ${wrapped} line breaks, each between two words`
      : `broken: ${broken.slice(0, 12).join(", ")}${broken.length > 12 ? " …" : ""}`,
  )
}

/** The live mini app on the overview, and its parts the checks drive. */
const MINI_APP = `[data-e2e="mini-app"]`
const MINI_TOAST_BUTTON = `[data-e2e="mini-app-toast"]`
const MINI_NEW_BUTTON = `[data-e2e="mini-app-new"]`
const MINI_TOASTS = `[data-e2e="mini-app-toasts"]`
const MINI_DIALOG = `[data-e2e="mini-app-dialog"]`

/** Give the page real focus with a click on the mini app's own brand, then focus `selector`. */
async function focusInMiniApp(devtools: Devtools, selector: string): Promise<boolean> {
  await clickElement(devtools, `${MINI_APP} .font-semibold`)
  return await devtools.evaluate<boolean>(`(() => {
    const target = document.querySelector(${JSON.stringify(selector)})
    target?.focus()
    return target !== null && document.activeElement === target
  })()`)
}

/**
 * #400: the mini app's toast is raised and dismissed from the keyboard alone: Enter on "Run
 * checks" shows it, Tab reaches its dismiss control within two presses (the stack sits right after
 * the buttons in the document), and Enter there takes it away.
 */
async function miniAppToastCheck(devtools: Devtools, width: number): Promise<void> {
  await openGuidePage(devtools, "overview")
  const focused = await focusInMiniApp(devtools, MINI_TOAST_BUTTON)
  await pressKey(devtools, "Enter")
  const count = () =>
    devtools.evaluate<number>(
      `document.querySelectorAll(${JSON.stringify(`${MINI_TOASTS} [role="status"]`)}).length`,
    )
  const shown = await poll(async () => await count() === 1, 3_000)
  let tabs = 0
  let onDismiss = false
  while (tabs < 2 && !onDismiss) {
    await pressKey(devtools, "Tab")
    tabs++
    onDismiss = await devtools.evaluate<boolean>(
      `document.activeElement?.matches(${
        JSON.stringify(`${MINI_TOASTS} button[aria-label="Dismiss"]`)
      }) === true`,
    )
  }
  if (onDismiss) await pressKey(devtools, "Enter")
  const gone = await poll(async () => await count() === 0, 3_000)
  check(
    `at ${width}px the mini app's toast opens with Enter and closes from the keyboard`,
    focused && shown && onDismiss && gone,
    `focused ${focused}; shown ${shown}; dismiss reached in ${tabs} Tab(s) ${onDismiss}; ` +
      `gone ${gone}`,
  )
  // Leave nothing on screen for the next check, whatever happened above.
  await devtools.evaluate(
    `document.querySelectorAll(${
      JSON.stringify(`${MINI_TOASTS} button[aria-label="Dismiss"]`)
    }).forEach((button) => button.click())`,
  )
}

/**
 * #400: the mini app's dialog opens with Enter on "New project", with focus in its name field;
 * Escape closes it and puts focus back on the button; an empty name is refused with a message; a
 * name typed one key at a time and Enter create the project: the dialog closes, focus returns to
 * the button, the table gains the row and a toast says so.
 */
async function miniAppDialogCheck(devtools: Devtools, width: number): Promise<void> {
  await openGuidePage(devtools, "overview")
  const state = () =>
    devtools.evaluate<{ open: boolean; inName: boolean; onButton: boolean; error: string }>(
      `(() => {
      const dialog = document.querySelector(${JSON.stringify(MINI_DIALOG)})
      return {
        open: dialog?.open === true,
        inName: document.activeElement?.matches('[data-e2e="mini-app-name"]') === true,
        onButton: document.activeElement === document.querySelector(${
        JSON.stringify(MINI_NEW_BUTTON)
      }),
        error: dialog?.querySelector('[id$="-error"]')?.textContent ?? "",
      }
    })()`,
    )
  const focused = await focusInMiniApp(devtools, MINI_NEW_BUTTON)
  await pressKey(devtools, "Enter")
  const opened = await poll(async () => {
    const now = await state()
    return now.open && now.inName
  }, 3_000)
  await pressKey(devtools, "Escape")
  const escaped = await poll(async () => {
    const now = await state()
    return !now.open && now.onButton
  }, 3_000)

  await pressKey(devtools, "Enter")
  const reopened = await poll(async () => (await state()).inName, 3_000)
  await pressKey(devtools, "Enter")
  const refused = await poll(async () => {
    const now = await state()
    return now.open && now.error.length > 0
  }, 3_000)
  for (const char of "Zephyr") {
    await devtools.send("Input.insertText", { text: char })
  }
  await pressKey(devtools, "Enter")
  const created = await poll(async () => {
    const now = await state()
    return !now.open && now.onButton && await devtools.evaluate<boolean>(`(() => {
      const app = document.querySelector(${JSON.stringify(MINI_APP)})
      return [...app.querySelectorAll("tbody td")].some((cell) => cell.textContent === "Zephyr") &&
        (app.querySelector(${JSON.stringify(MINI_TOASTS)})?.textContent ?? "").includes("Zephyr")
    })()`)
  }, 3_000)
  check(
    `at ${width}px the mini app's dialog opens and closes by keyboard and gives focus back`,
    focused && opened && escaped && reopened && refused && created,
    `focused ${focused}; Enter opened it with focus in the name ${opened}; Escape closed it ` +
      `onto the button ${escaped}; reopened ${reopened}; empty name refused ${refused}; ` +
      `typed name created the row and a toast, focus on the button ${created}`,
  )
  // A dialog left open would sit above every later check.
  if ((await state()).open) await pressKey(devtools, "Escape")
  await devtools.evaluate(
    `document.querySelectorAll(${
      JSON.stringify(`${MINI_TOASTS} button[aria-label="Dismiss"]`)
    }).forEach((button) => button.click())`,
  )
}

/**
 * #400: the mini app shows the same text in the browser as in the served document, the way
 * `serverTextChecks` holds every card. Preact would replace a difference while hydrating and log
 * nothing.
 */
async function miniAppServedTextCheck(devtools: Devtools): Promise<void> {
  // Nothing before this check presses anything in the app, so it is still as it hydrated.
  await openGuidePage(devtools, "overview")
  const texts = await devtools.evaluate<{ served: string; live: string }>(`(async () => {
    const squash = (node) => (node?.textContent ?? "").replace(/\\s+/g, " ").trim()
    const response = await fetch(location.href.split("#")[0], { cache: "no-store" })
    const served = new DOMParser().parseFromString(await response.text(), "text/html")
    return {
      served: squash(served.querySelector(${JSON.stringify(MINI_APP)})),
      live: squash(document.querySelector(${JSON.stringify(MINI_APP)})),
    }
  })()`)
  check(
    "the mini app shows the same text in the browser as in the served document",
    texts.served.length > 100 && texts.served === texts.live,
    texts.served === texts.live
      ? `${texts.live.length} characters`
      : whereTextsDiffer(texts.served, texts.live),
  )
}

/**
 * #400 review: the overview's code reads whole. No copy control sits on top of the code it copies;
 * no box clips code without letting it scroll; every install command stays on one line and fits
 * its box; and the
 * "Get started" snippet fits its box without scrolling, a phone's included. The live demo's own
 * canvas is left out: it is the app, not the page's code.
 */
async function overviewCodeCheck(devtools: Devtools, width: number): Promise<void> {
  await openGuidePage(devtools, "overview")
  const read = await devtools.evaluate<{
    buttons: number
    blocks: number
    commands: number
    faults: string[]
  }>(`(() => {
    const root = document.querySelector('[data-e2e="ui-guide-overview"]')
    const inDemo = (element) => element.closest('[data-card-part="demo"]') !== null
    // The text's boxes, cut to what its nearest scrolling box shows: text scrolled out of view is
    // not covered by a control drawn beside that box.
    const textRects = (element) => {
      let clip = null
      for (let node = element; node && node !== root; node = node.parentElement) {
        if (getComputedStyle(node).overflowX !== "visible") { clip = node.getBoundingClientRect(); break }
      }
      const cut = (rect) => clip
        ? new DOMRect(
          Math.max(rect.left, clip.left),
          rect.top,
          Math.max(0, Math.min(rect.right, clip.right) - Math.max(rect.left, clip.left)),
          rect.height,
        )
        : rect
      const rects = []
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const range = document.createRange()
        range.selectNodeContents(node)
        rects.push(...[...range.getClientRects()].map(cut).filter((rect) => rect.width > 0))
      }
      return rects
    }
    const overlaps = (a, b) =>
      a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
    const faults = []
    // Each copy control against the code of the box it belongs to.
    const buttons = [...root.querySelectorAll('button[aria-label^="Copy"]')].filter((b) => !inDemo(b))
    for (const button of buttons) {
      let box = button.parentElement
      while (box && box !== root && !box.querySelector("code")) box = box.parentElement
      const code = box && box !== root ? [...box.querySelectorAll("code")] : []
      if (code.length === 0) { faults.push(button.getAttribute("aria-label") + ": no code beside it"); continue }
      const own = button.getBoundingClientRect()
      if (code.some((each) => textRects(each).some((rect) => overlaps(rect, own)))) {
        faults.push(button.getAttribute("aria-label") + " covers its code")
      }
    }
    // A box that cuts code off must let it scroll.
    const blocks = [...root.querySelectorAll("pre, code")].filter((b) => !inDemo(b))
    for (const block of blocks) {
      for (let node = block; node && node !== root; node = node.parentElement) {
        const style = getComputedStyle(node)
        if (node.scrollWidth <= node.clientWidth + 1 || style.display === "inline") continue
        if (!["auto", "scroll"].includes(style.overflowX)) {
          faults.push((block.textContent ?? "").slice(0, 30) + " is clipped by a " + node.tagName.toLowerCase() + " that does not scroll")
        }
        break
      }
    }
    // Commands on one line.
    const commands = [...root.querySelectorAll("code")].filter((c) => /^deno add /.test(c.textContent ?? ""))
    for (const command of commands) {
      const lines = new Set(textRects(command).map((rect) => Math.round(rect.top)))
      if (lines.size !== 1) faults.push(command.textContent + " breaks over " + lines.size + " lines")
      if (command.scrollWidth > command.clientWidth + 1) {
        faults.push(command.textContent + " is wider than its box by " + (command.scrollWidth - command.clientWidth) + "px")
      }
    }
    // The snippet fits.
    const snippet = root.querySelector('[data-e2e="ui-guide-usage"] pre')
    if (!snippet) faults.push("no usage snippet")
    else if (snippet.scrollWidth > snippet.clientWidth + 1) {
      faults.push("the usage snippet scrolls by " + (snippet.scrollWidth - snippet.clientWidth) + "px")
    }
    return { buttons: buttons.length, blocks: blocks.length, commands: commands.length, faults }
  })()`)
  check(
    `at ${width}px the overview's code reads whole: no copy button covers it, nothing clips it, commands stay on one line`,
    read.buttons >= 3 && read.commands >= 2 && read.faults.length === 0,
    read.faults.length === 0
      ? `${read.buttons} copy controls, ${read.blocks} code blocks, ${read.commands} commands`
      : read.faults.join("; "),
  )
}

/**
 * Tailwind's purple steps the guide's chrome drew as fixed classes before #432, which the default
 * accent scale reproduces.
 */
const CHROME_PURPLE: Record<number, string> = {
  100: "oklch(0.946 0.033 307.174)",
  200: "oklch(0.902 0.063 306.703)",
  300: "oklch(0.827 0.119 306.383)",
  400: "oklch(0.714 0.203 305.504)",
  600: "oklch(0.558 0.288 302.321)",
  700: "oklch(0.496 0.265 301.924)",
  800: "oklch(0.438 0.218 303.724)",
  950: "oklch(0.291 0.149 302.717)",
}

/**
 * The guide's own chrome — the overview's eyebrow, its links and their underline, the "Get
 * started" step numbers, a package page's package name, and the outline on the card a demo route
 * names — draws from the accent scale (#432).
 * With no accent set, every colour is the purple step it was drawn with before, in both palettes;
 * with the host's accent switch on Green, every one of them is the same step of the green scale.
 */
async function chromeAccentCheck(devtools: Devtools): Promise<void> {
  // Each part: the page, a selector, the CSS property read, and the step in light and in dark.
  const parts = [
    ["overview", `[data-overview-part="hero"] p.font-mono`, "color", 700, 300],
    ["overview", `[data-overview-part="start"] a.underline`, "color", 800, 300],
    ["overview", `[data-overview-part="start"] a.underline`, "textDecorationColor", 300, 700],
    ["overview", `[data-step="1"]`, "color", 800, 200],
    ["overview", `[data-step="1"]`, "backgroundColor", 100, 950],
    ["theme", `[data-guide-page="theme"] header p.font-mono`, "color", 700, 300],
    ["line-chart", `#demo-LineChart[data-deep-link]`, "outlineColor", 600, 400],
  ] as const
  const readings: {
    part: string
    dark: boolean
    accent: string
    read: string
    expected: string
    ok: boolean
  }[] = []
  for (const page of ["overview", "theme", "line-chart"] as const) {
    if (page !== "line-chart") await openGuidePage(devtools, page)
    else {
      // The card's own route: the shell marks the card and scrolls to it.
      await devtools.evaluate(`(location.replace("#/charts/line-chart"), null)`)
      await poll(
        () =>
          devtools.evaluate<boolean>(
            `document.getElementById("demo-LineChart")?.hasAttribute("data-deep-link") === true`,
          ),
        3_000,
      )
      await settledScroll(devtools, { from: 0 })
    }
    const mine = parts.filter((part) => part[0] === page)
    readings.push(
      ...await devtools.evaluate<typeof readings>(`(async () => {
      const parts = ${JSON.stringify(mine)}
      const purple = ${JSON.stringify(CHROME_PURPLE)}
      const resolve = (value) => {
        const probe = document.createElement("span")
        probe.style.color = value
        document.body.append(probe)
        const color = getComputedStyle(probe).color
        probe.remove()
        return color
      }
      const numbers = (color) => (color.match(/-?[0-9.]+(?:e-?[0-9]+)?/g) || []).map(Number)
      const same = (a, b) => {
        const x = numbers(a)
        const y = numbers(b)
        return a.slice(0, a.indexOf("(")) === b.slice(0, b.indexOf("(")) &&
          x.length === y.length && x.every((value, index) => Math.abs(value - y[index]) < 0.0015)
      }
      const frame = () => new Promise((done) => requestAnimationFrame(() => done()))
      const settle = async () => {
        await frame()
        await frame()
        await Promise.all(document.getAnimations()
          .filter((animation) => animation instanceof CSSTransition)
          .map((animation) => animation.finished.catch(() => {})))
      }
      const root = document.documentElement
      const wasDark = root.classList.contains("dark")
      const select = document.querySelector('[data-e2e="accent-switch"]')
      const choose = async (value) => {
        select.value = value
        select.dispatchEvent(new Event("change", { bubbles: true }))
        await settle()
      }
      const out = []
      try {
        for (const accent of ["purple", "green"]) {
          await choose(accent)
          for (const dark of [false, true]) {
            root.classList.toggle("dark", dark)
            await settle()
            for (const [, selector, property, lightStep, darkStep] of parts) {
              const element = document.querySelector(selector)
              const step = dark ? darkStep : lightStep
              const read = element ? getComputedStyle(element)[property] : "missing"
              const expected = accent === "purple"
                ? resolve(purple[step])
                : resolve("var(--color-accent-" + step + ")")
              // Green must also move off purple, or a chrome that ignored the accent would pass.
              const moved = accent === "purple" || !same(read, resolve(purple[step]))
              out.push({
                part: selector + " " + property + " (" + step + ")",
                dark,
                accent,
                read,
                expected,
                ok: same(read, expected) && moved,
              })
            }
          }
        }
      } finally {
        await choose("purple")
        root.classList.toggle("dark", wasDark)
        await settle()
      }
      return out
    })()`),
    )
  }
  const describe = (list: typeof readings) =>
    list.map((r) =>
      `${r.part} ${r.dark ? "dark" : "light"}: ${r.read}` +
      (r.ok ? "" : ` (expected ${r.expected})`)
    ).join("; ")
  const byAccent = (accent: string) => readings.filter((r) => r.accent === accent)
  const passes = (list: typeof readings) =>
    list.length === parts.length * 2 && list.every((r) => r.ok)
  check(
    "with no accent set, the guide's links, step numbers, package names and deep-link outline keep their purple",
    passes(byAccent("purple")),
    describe(byAccent("purple")),
  )
  check(
    "with the accent switch on Green, the guide's links, step numbers, package names and deep-link outline follow it",
    passes(byAccent("green")),
    describe(byAccent("green")),
  )
}
