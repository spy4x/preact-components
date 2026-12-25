import type { Locator, Page, Route } from "playwright-core"
import { hold } from "../../checks/harness.ts"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"

/** What the home hero demo can hold, by its chip's label. */
type HeroMedia = "Demo video" | "Loop" | "Screenshot" | "Portrait screenshot"

/** The landscape media, which the demo places below the text. */
const LANDSCAPE = ["Demo video", "Loop", "Screenshot"] as const

/**
 * The `PageHero` card switched to its home hero with the given media. The media sets the
 * placement: the portrait screenshot sits beside the text from `lg`, every landscape one below.
 */
async function homeHero(page: Page, media: HeroMedia) {
  const card = page.locator("#demo-PageHero")
  await card.scrollIntoViewIfNeeded()
  // The radio is visually hidden under its chip, so the chip takes the click.
  for (const name of ["Home", media]) {
    const radio = card.getByRole("radio", { name, exact: true })
    // `has` is searched inside each label, so it must be rooted at the page, not the card.
    const chip = card.locator("label").filter({
      has: page.getByRole("radio", { name, exact: true }),
    })
    await chip.click()
    await radio.and(page.locator(":checked")).waitFor()
  }
  const hero = card.locator(`[data-e2e="page-hero"]`)
  await hero.locator("h1", { hasText: "Every record in one calm place" }).waitFor()
  const parts = {
    card,
    hero,
    h1: hero.locator("h1"),
    note: hero.getByText("Free and open source. No card needed.", { exact: true }),
    text: hero.locator(`[data-e2e="page-hero-text"]`),
    media: hero.locator(`[data-e2e="page-hero-media"]`),
    primary: hero.getByRole("link", { name: "Start free", exact: true }),
    secondary: hero.getByRole("link", { name: "Watch the demo", exact: true }),
    poster: hero.locator(`[data-e2e="page-hero-media"] img`).first(),
  }
  await parts.media.waitFor()
  return parts
}

/** A box's edges in the window, rounded to whole pixels. */
function box(locator: Locator) {
  return locator.evaluate((element) => {
    const { top, bottom, left, right } = element.getBoundingClientRect()
    return {
      top: Math.round(top),
      bottom: Math.round(bottom),
      left: Math.round(left),
      right: Math.round(right),
    }
  })
}

/** The `h1`'s computed font size, such as `"36px"`. */
const fontSize = (h1: Locator) => h1.evaluate((element) => getComputedStyle(element).fontSize)

/** Throws unless the page is no wider than its window, so nothing scrolls sideways. */
async function noSidewaysScroll(page: Page) {
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }))
  if (scroll > client) throw new Error(`the page is ${scroll} px wide in a ${client} px window`)
}

/**
 * Holds back every guide poster image until `release`, so a spec sees the hero before and after its
 * poster arrives.
 */
async function holdPosters(page: Page) {
  let release = () => {}
  const gate = new Promise<void>((resolve) => release = resolve)
  await page.route(/\/video-demo\/[^/]+\.webp$/, async (route: Route) => {
    await gate
    await route.continue()
  })
  return release
}

/**
 * The home hero's four kinds of media, below and beside the text: with the poster held back, the
 * hero is drawn, the layout shifts are counted from then on, the poster is let through, and two
 * seconds after it loaded the sum must still be 0.
 */
function noShiftSpecs(): Spec[] {
  return ([...LANDSCAPE, "Portrait screenshot"] as const).map((media): Spec => ({
    name: `PageHero home: nothing moves while the ${media.toLowerCase()} poster loads`,
    pageId: "ui",
    run: async (page) => {
      const release = await holdPosters(page)
      const { poster } = await homeHero(page, media)
      await poster.waitFor({ state: "attached" })
      if (await poster.evaluate((image) => (image as HTMLImageElement).complete)) {
        throw new Error("the poster loaded before it was held back, so no shift could be seen")
      }
      await page.evaluate(() => {
        const record = globalThis as typeof globalThis & { e2eShifts?: string[]; e2eShift?: number }
        record.e2eShift = 0
        record.e2eShifts = []
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            const shift = entry as PerformanceEntry & {
              value: number
              sources?: { node?: Node }[]
            }
            record.e2eShift = (record.e2eShift ?? 0) + shift.value
            record.e2eShifts?.push(
              `${shift.value.toFixed(4)} ${
                (shift.sources ?? []).map((source) => source.node?.nodeName).join(",")
              }`,
            )
          }
        }).observe({ type: "layout-shift" })
      })
      release()
      await poster.evaluate((image) =>
        new Promise<void>((resolve, reject) => {
          const poster = image as HTMLImageElement
          if (poster.complete && poster.naturalWidth > 0) return resolve()
          poster.addEventListener("load", () => resolve(), { once: true })
          poster.addEventListener("error", () => reject(new Error("the poster did not load")), {
            once: true,
          })
        })
      )
      await hold(2_000)
      const { sum, shifts } = await page.evaluate(() => {
        const record = globalThis as typeof globalThis & { e2eShifts?: string[]; e2eShift?: number }
        return { sum: record.e2eShift ?? -1, shifts: record.e2eShifts ?? [] }
      })
      if (sum !== 0) throw new Error(`layout shifted by ${sum}: ${shifts.join(" | ")}`)
      return "layout shift 0"
    },
  }))
}

/** Sizes and layout at a phone's and a desktop's width, both placements, and right-to-left. */
function layoutSpecs(): Spec[] {
  return [
    {
      name: "PageHero at 390 px: a long unbroken word in the heading or lead wraps inside the " +
        "hero without sideways scroll",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        const card = page.locator("#demo-PageHero")
        await card.scrollIntoViewIfNeeded()
        const longWord = "Donaudampfschifffahrtsgesellschaftskapitaensmuetzenfabrik"
        const measured: string[] = []
        for (const mode of ["Page", "Home"] as const) {
          const radio = card.getByRole("radio", { name: mode, exact: true })
          const chip = card.locator("label").filter({
            has: page.getByRole("radio", { name: mode, exact: true }),
          })
          await chip.click()
          await radio.and(page.locator(":checked")).waitFor()
          const hero = card.locator(`[data-e2e="page-hero"]`)
          await hero.locator("h1").waitFor()
          const report = await hero.evaluate((band, word) => {
            const h1 = band.querySelector("h1")
            const lead = band.querySelector("h1 + p")
            if (!h1 || !lead) throw new Error("PageHero has no heading or lead")
            h1.textContent = word
            lead.textContent = word
            const bandRight = band.getBoundingClientRect().right
            const measure = (element: Element) => {
              const rect = element.getBoundingClientRect()
              const lineHeight = parseFloat(getComputedStyle(element).lineHeight)
              return {
                lines: Math.round(rect.height / lineHeight),
                overflowsBox: element.scrollWidth > element.clientWidth + 1,
                pastBand: Math.round(rect.right - bandRight),
                scrollWidth: element.scrollWidth,
                clientWidth: element.clientWidth,
              }
            }
            return { h1: measure(h1), lead: measure(lead) }
          }, longWord)
          for (const [part, box] of [["h1", report.h1], ["lead", report.lead]] as const) {
            if (box.lines < 2 || box.overflowsBox || box.pastBand > 1) {
              throw new Error(
                `${mode} ${part} did not wrap cleanly: ${JSON.stringify(box)}`,
              )
            }
          }
          await noSidewaysScroll(page)
          measured.push(`${mode}: h1 ${report.h1.lines} lines, lead ${report.lead.lines} lines`)
        }
        return measured.join("; ")
      },
    },
    {
      name: "PageHero home at 390 px: a 36 px h1, a landscape and the portrait media below the " +
        "note, no sideways scroll",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        for (const kind of ["Loop", "Portrait screenshot"] as const) {
          const { h1, note, media } = await homeHero(page, kind)
          const size = await fontSize(h1)
          if (size !== "36px") throw new Error(`${kind}: the h1 is ${size}`)
          const [noteBox, mediaBox] = [await box(note), await box(media)]
          if (mediaBox.top < noteBox.bottom) {
            throw new Error(`${kind}: the media's top ${mediaBox.top} < ${noteBox.bottom}`)
          }
          await noSidewaysScroll(page)
        }
      },
    },
    {
      name: "PageHero home at 1440 px: a 60 px h1, every landscape media under the note, the " +
        "portrait one beside the text, mirrored right-to-left",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1440, height: 900 })
        for (const kind of LANDSCAPE) {
          const below = await homeHero(page, kind)
          const size = await fontSize(below.h1)
          if (size !== "60px") throw new Error(`${kind}: the h1 is ${size}`)
          const [noteBox, belowBox] = [await box(below.note), await box(below.media)]
          if (belowBox.top < noteBox.bottom) {
            throw new Error(
              `${kind}: the media's top ${belowBox.top} < the note's ${noteBox.bottom}`,
            )
          }
        }
        const side = await homeHero(page, "Portrait screenshot")
        const beside = async (dir: "ltr" | "rtl") => {
          const [text, media] = [await box(side.text), await box(side.media)]
          if (media.top >= text.bottom || text.top >= media.bottom) {
            throw new Error(`${dir}: the text and the media do not share a row`)
          }
          const ok = dir === "ltr" ? media.left >= text.right : media.right <= text.left
          if (!ok) {
            throw new Error(
              `${dir}: text ${text.left}–${text.right}, media ${media.left}–${media.right}`,
            )
          }
        }
        await beside("ltr")
        await page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"))
        await page.locator(`html[dir="rtl"]`).waitFor({ state: "attached" })
        await beside("rtl")
        await noSidewaysScroll(page)
      },
    },
  ]
}

/** Tab walks the primary button, the secondary one, then the media's own control. */
function keyboardSpecs(): Spec[] {
  const cases = [
    { media: "Demo video", control: /^Play video: A test pattern$/ },
    { media: "Loop", control: /^(Pause|Play) animation: Test loop$/ },
  ] as const
  return cases.map(({ media, control }): Spec => ({
    name: `PageHero home with a ${media.toLowerCase()}: Tab goes primary, secondary, then the ` +
      "media's control, each with a visible focus",
    pageId: "ui",
    run: async (page) => {
      const hero = await homeHero(page, media)
      const target = hero.media.getByRole(media === "Loop" ? "button" : "link", { name: control })
      await target.waitFor()
      // A click on the title sets where Tab starts, without focusing anything.
      await hero.h1.click()
      for (
        const [name, element] of [
          ["primary", hero.primary],
          ["secondary", hero.secondary],
          ["media control", target],
        ] as const
      ) {
        await page.keyboard.press("Tab")
        await element.and(page.locator(":focus-visible")).waitFor({ timeout: 5_000 }).catch(
          async () => {
            const focused = await page.evaluate(() =>
              document.activeElement?.outerHTML.slice(0, 80)
            )
            throw new Error(`Tab did not reach the ${name}; focus is on ${focused}`)
          },
        )
        if (name !== "media control") {
          const ring = await element.evaluate((node) => getComputedStyle(node).boxShadow)
          if (ring === "none") throw new Error(`the ${name} button draws no focus ring`)
        }
      }
    },
  }))
}

/** No motion the visitor did not ask for, and every poster on the first screen loads eagerly. */
function motionAndPosterSpecs(): Spec[] {
  return [
    {
      name: "PageHero home under reduced motion: the loop stays paused on its poster",
      pageId: "ui",
      run: async (page) => {
        await page.emulateMedia({ reducedMotion: "reduce" })
        await page.reload()
        await page.locator(`html[data-hydrated="true"]`).waitFor()
        const { media } = await homeHero(page, "Loop")
        await media.getByRole("button", { name: "Play animation: Test loop" }).waitFor()
        await hold(1_000)
        const paused = await media.locator("video").evaluate((clip) =>
          (clip as HTMLVideoElement).paused
        )
        if (!paused) throw new Error("the loop started by itself")
      },
    },
    {
      name: "PageHero home: the demo video does not play until it is pressed",
      pageId: "ui",
      run: async (page) => {
        const { media } = await homeHero(page, "Demo video")
        await media.getByRole("link", { name: "Play video: A test pattern" }).waitFor()
        await hold(1_000)
        const videos = await media.locator("video").count()
        if (videos > 0) throw new Error("a video started before the press")
      },
    },
    {
      name: `PageHero home: the demo video's, the loop's and both screenshots' poster load ` +
        `eagerly at high priority`,
      pageId: "ui",
      run: async (page) => {
        for (const media of [...LANDSCAPE, "Portrait screenshot"] as const) {
          const { poster } = await homeHero(page, media)
          const [loading, priority] = await poster.evaluate((image) => [
            image.getAttribute("loading"),
            image.getAttribute("fetchpriority"),
          ])
          if (loading !== "eager" || priority !== "high") {
            throw new Error(`${media}: loading="${loading}" fetchpriority="${priority}"`)
          }
        }
      },
    },
  ]
}

/** axe on the page hero and both home placements, in light and dark. */
function axeSpecs(): Spec[] {
  const layouts = [
    ["page", null],
    ["home below", "Demo video"],
    ["home side", "Portrait screenshot"],
  ] as const
  return (["light", "dark"] as const).flatMap((colorScheme) =>
    layouts.map(([layout, media]): Spec => ({
      name: `PageHero ${layout}: axe finds no violation, ${colorScheme}`,
      pageId: "ui",
      colorScheme,
      run: async (page, operation) => {
        operation("removing the demo background")
        await page.addStyleTag({ content: `[data-card-part="demo"] { background-image: none; }` })
        const card = "#demo-PageHero"
        operation("scrolling to PageHero")
        await page.locator(card).scrollIntoViewIfNeeded()
        if (media) {
          operation(`selecting ${media}`)
          await homeHero(page, media)
        }
        operation("running axe")
        return axeCleanIn(page, [card])
      },
    }))
  )
}

export const specs: readonly Spec[] = [
  ...noShiftSpecs(),
  ...layoutSpecs(),
  ...keyboardSpecs(),
  ...motionAndPosterSpecs(),
  ...axeSpecs(),
]
