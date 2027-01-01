import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"

/**
 * `ZoomableImages` opens the file an image names in `data-lightbox-src`, and an image without the
 * attribute still opens its own `src`: both pressed with a real click on the guide's card.
 */
const zoomableCropSpec: Spec = {
  name: "ZoomableImages: a crop with data-lightbox-src is named after its full file, and " +
    "pressing it opens that file and its alt, while a plain image still opens itself",
  pageId: "ui",
  run: async (page) => {
    const card = page.locator("#demo-ZoomableImages")
    const dialog = card.locator("dialog").and(page.locator(":modal"))
    const shown = dialog.locator("img")
    const crop = card.locator(`[data-e2e="lightbox-crop"]`)
    const plain = card.locator(`[data-e2e="lightbox-image"]`)
    const full = await crop.getAttribute("data-lightbox-src")
    const own = await plain.getAttribute("src")
    if (!full || !own) throw new Error("the card has no crop with a full file, or no plain image")

    await crop.and(page.getByRole("button", { name: "Zoom: A placeholder screen, in full" }))
      .waitFor()
    await crop.click()
    await shown.and(page.locator(`[alt="A placeholder screen, in full"]`)).waitFor()
    const opened = await shown.getAttribute("src")
    if (opened !== full) {
      throw new Error(`the crop opened ${opened?.slice(0, 60)}, not its full file`)
    }

    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
    await plain.click()
    await shown.and(page.locator(`[alt="A placeholder image"]`)).waitFor()
    const plainOpened = await shown.getAttribute("src")
    if (plainOpened !== own) throw new Error("the plain image did not open its own src")
  },
}

/**
 * An image `ZoomableImages` turns into a Tab stop shows the components' focus ring, not only the
 * browser's thin outline on its edge.
 */
const zoomableFocusSpec: Spec = {
  name:
    "ZoomableImages: an image reached with the keyboard shows the components' focus ring inside its edge",
  pageId: "ui",
  run: async (page) => {
    const card = page.locator("#demo-ZoomableImages")
    const crop = card.locator(`[data-e2e="lightbox-crop"]`)
    await crop.focus()
    await page.keyboard.press("Tab")
    await page.keyboard.press("Shift+Tab")
    await crop.and(page.locator(":focus-visible")).waitFor()
    const ring = await crop.evaluate((element) => {
      const style = getComputedStyle(element)
      // The ring colour resolved the way the browser resolves the outline's, for comparison.
      const probe = document.createElement("span")
      probe.style.color = "var(--color-ring)"
      element.parentElement!.append(probe)
      const ringColour = getComputedStyle(probe).color
      probe.remove()
      return {
        style: style.outlineStyle,
        width: style.outlineWidth,
        offset: style.outlineOffset,
        colour: style.outlineColor,
        ringColour,
      }
    })
    if (ring.style === "none" || ring.width !== "2px") {
      throw new Error(`the focused image shows no focus ring: ${JSON.stringify(ring)}`)
    }
    if (ring.colour !== ring.ringColour) {
      throw new Error(`the focus ring is not the components' colour: ${JSON.stringify(ring)}`)
    }
    // Inside the edge, so a frame that clips the image (WindowFrame) still shows all four sides.
    if (parseFloat(ring.offset) >= 0) {
      throw new Error(
        `the focus ring sits outside the image, where a frame clips it: ${ring.offset}`,
      )
    }
    // A theme without `--color-ring` gets the accent colour, as `ring-focus` does, not the text's.
    const fallback = await crop.evaluate((element) => {
      element.style.setProperty("--color-ring", "initial")
      const probe = document.createElement("span")
      probe.style.color = "var(--color-accent-900)"
      element.parentElement!.append(probe)
      const style = getComputedStyle(element)
      const result = {
        colour: style.outlineColor,
        accent: getComputedStyle(probe).color,
        text: style.color,
      }
      probe.remove()
      element.style.removeProperty("--color-ring")
      return result
    })
    if (fallback.colour !== fallback.accent || fallback.colour === fallback.text) {
      throw new Error(
        `without --color-ring the focus ring is not the accent colour: ${JSON.stringify(fallback)}`,
      )
    }
  },
}

/**
 * An image inside a link is one item, so Tab stops on it once: the image, which opens the
 * lightbox, and not the link around it as well.
 */
const zoomableLinkSpec: Spec = {
  name:
    "ZoomableImages: an image inside a link is one Tab stop, and Enter there opens the lightbox",
  pageId: "ui",
  run: async (page) => {
    const card = page.locator("#demo-ZoomableImages")
    const before = card.locator(`[data-e2e="lightbox-image"]`)
    const linked = card.locator(`[data-e2e="lightbox-linked-image"]`)
    await linked.and(page.locator(`[tabindex="0"]`)).waitFor()
    await before.focus()
    await page.keyboard.press("Tab")
    const focused = await page.evaluate(() => {
      const element = document.activeElement
      return element ? `${element.tagName.toLowerCase()} ${element.getAttribute("data-e2e")}` : ""
    })
    if (focused !== "img lightbox-linked-image") {
      throw new Error(`one Tab after the first image focused "${focused}", not the linked image`)
    }
    await page.keyboard.press("Enter")
    await card.locator("dialog").and(page.locator(":modal"))
      .locator(`img[alt="A placeholder image inside a link"]`).waitFor()
    await page.keyboard.press("Escape")
    return "first image → linked image in one Tab"
  },
}

/**
 * A card link that holds a title beside its image is an item of its own: Tab reaches the link,
 * then the image inside it, which opens the lightbox.
 */
const zoomableCardLinkSpec: Spec = {
  name: "ZoomableImages: a link holding text beside its image stays a Tab stop, then the image " +
    "is the next one",
  pageId: "ui",
  run: async (page) => {
    const card = page.locator("#demo-ZoomableImages")
    const crop = card.locator(`[data-e2e="lightbox-crop"]`)
    const link = card.locator(`[data-e2e="lightbox-card-link"]`)
    await card.locator(`[data-e2e="lightbox-card-image"][tabindex="0"]`).waitFor()
    const tabindex = await link.getAttribute("tabindex")
    if (tabindex !== null) throw new Error(`the card link carries tabindex="${tabindex}"`)
    await crop.focus()
    const stops: string[] = []
    for (const _ of [1, 2]) {
      await page.keyboard.press("Tab")
      stops.push(
        await page.evaluate(() => {
          const element = document.activeElement
          return element
            ? `${element.tagName.toLowerCase()} ${element.getAttribute("data-e2e")}`
            : ""
        }),
      )
    }
    const wanted = "a lightbox-card-link, img lightbox-card-image"
    if (stops.join(", ") !== wanted) {
      throw new Error(`Tab after the crop reached "${stops.join(", ")}", not "${wanted}"`)
    }
    return `crop → ${wanted}`
  },
}

/** A small image source for the fixtures below, so nothing waits on a network. */
const DOT = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='8'/%3E`

/** One kind of link around a zoomable image, and what the component must leave on that link. */
interface LinkRow {
  /** What the link holds, for the spec's name. */
  name: string
  /** The fixture: a link `data-e2e="row-link"` around an image `data-e2e="row-image"`. */
  html: string
  /** The link's `tabindex` once the image is zoomable; `null` means none. */
  tabindex: string | null
  /** Whether the component marked the link as one it took out of the Tab order. */
  marked: boolean
}

const image = `<img data-e2e="row-image" alt="A fixture image" src="${DOT}">`
const link = (inner: string, attributes = "") =>
  `<a href="https://example.com/" data-e2e="row-link" ${attributes}>${inner}</a>`

const linkRows: readonly LinkRow[] = [
  { name: "only the image", html: link(image), tabindex: "-1", marked: true },
  {
    name: "only the image, its tabindex set by the page",
    html: link(image, `tabindex="0"`),
    tabindex: "0",
    marked: false,
  },
  {
    name: "the image and a heading",
    html: link(`${image}<strong>A post title</strong>`),
    tabindex: null,
    marked: false,
  },
  {
    name: "the image and another image, no text",
    html: link(`${image}<img alt="Another fixture image" src="${DOT}">`),
    tabindex: null,
    marked: false,
  },
  {
    name: "only the image and whitespace",
    html: link(`\n  ${image}\n  `),
    tabindex: "-1",
    marked: true,
  },
]

/** What the component left on the fixture's link, read once its image is zoomable. */
function readRowLink(page: Page) {
  return page.locator(`#demo-ZoomableImages [data-e2e="row-link"]`).evaluate((element) => ({
    tabindex: element.getAttribute("tabindex"),
    marked: element.hasAttribute("data-lightbox-link"),
  }))
}

/** Throws when the link's state differs from what the row expects. */
function expectRow(
  row: Pick<LinkRow, "tabindex" | "marked">,
  found: { tabindex: string | null; marked: boolean },
): string {
  if (found.tabindex !== row.tabindex || found.marked !== row.marked) {
    throw new Error(
      `the link has tabindex ${found.tabindex} and marked ${found.marked}, wanted tabindex ` +
        `${row.tabindex} and marked ${row.marked}`,
    )
  }
  return `tabindex ${found.tabindex}, marked ${found.marked}`
}

/** Adds `html` to the card's first container and waits until its image is zoomable. */
async function addFixture(page: Page, html: string): Promise<void> {
  const card = page.locator("#demo-ZoomableImages")
  await card.locator(`[data-e2e="lightbox-card-image"][tabindex="0"]`).waitFor()
  await card.locator("[data-lightbox]").first().evaluate(
    (container, html) => container.insertAdjacentHTML("beforeend", html),
    html,
  )
  await card.locator(`[data-e2e="row-image"][data-lightbox-zoom][tabindex="0"]`).waitFor()
}

const linkRowSpecs: Spec[] = linkRows.map((row) => ({
  name: `ZoomableImages: a link holding ${row.name} is left with ` +
    (row.tabindex === null ? "no tabindex" : `tabindex ${row.tabindex}`) +
    (row.marked ? " and marked as taken out of the Tab order" : " and unmarked"),
  pageId: "ui",
  run: async (page) => {
    await addFixture(page, row.html)
    return expectRow(row, await readRowLink(page))
  },
}))

/** An image with no link around it is zoomable, and nothing around it leaves the Tab order. */
const zoomableNoLinkSpec: Spec = {
  name: "ZoomableImages: an image with no link around it takes nothing out of the Tab order",
  pageId: "ui",
  run: async (page) => {
    await addFixture(page, `<span data-e2e="row-wrapper">${image}</span>`)
    const changed = await page.locator(`#demo-ZoomableImages [data-e2e="row-image"]`).evaluate(
      (element) => {
        const changed: string[] = []
        for (let at = element.parentElement; at && !at.matches("[data-lightbox]");) {
          if (at.hasAttribute("tabindex") || at.hasAttribute("data-lightbox-link")) {
            changed.push(at.tagName)
          }
          at = at.parentElement
        }
        return changed
      },
    )
    if (changed.length > 0) throw new Error(`around the image changed: ${changed.join(", ")}`)
    return "the wrapper around the image is untouched"
  },
}

/**
 * A link around the container is the page's, not the image's: the component does not reach past
 * the container it watches. The second container, emptied so its link holds only the new image,
 * is moved into a link.
 */
const zoomableOutsideLinkSpec: Spec = {
  name: "ZoomableImages: a link outside the container keeps its place in the Tab order",
  pageId: "ui",
  run: async (page) => {
    const card = page.locator("#demo-ZoomableImages")
    const second = card.locator(`[data-e2e="lightbox-second"]`)
    await card.locator(`[data-e2e="lightbox-second-image"][tabindex="0"]`).waitFor()
    await second.evaluate((container, image) => {
      const outer = document.createElement("a")
      outer.href = "https://example.com/"
      outer.setAttribute("data-e2e", "row-link")
      container.replaceChildren()
      container.before(outer)
      outer.append(container)
      container.insertAdjacentHTML("beforeend", image)
    }, image)
    await card.locator(`[data-e2e="row-image"][data-lightbox-zoom][tabindex="0"]`).waitFor()
    return expectRow({ tabindex: null, marked: false }, await readRowLink(page))
  },
}

/** Unmounting gives the page back the link it took out of the Tab order, and leaves the page's. */
const zoomableUnmountLinkSpec: Spec = {
  name: "ZoomableImages: unmounting puts an image-only link back in the Tab order and leaves a " +
    "tabindex the page set",
  pageId: "ui",
  run: async (page) => {
    const card = page.locator("#demo-ZoomableImages")
    await addFixture(
      page,
      link(image) + link(image.replace("row-image", "own-image"), `tabindex="0"`),
    )
    await card.locator(`[data-e2e="row-link"][data-lightbox-link][tabindex="-1"]`).waitFor()
    await page.evaluate(() => {
      const kept = [...document.querySelectorAll(`#demo-ZoomableImages [data-e2e="row-link"]`)]
      ;(globalThis as { __rowLinks?: Element[] }).__rowLinks = kept
    })
    await page.evaluate(() => location.hash = "#/icons")
    await card.waitFor({ state: "detached" })
    const after = await page.evaluate(() =>
      ((globalThis as { __rowLinks?: Element[] }).__rowLinks ?? []).map((element) =>
        `${element.getAttribute("tabindex")} ${element.hasAttribute("data-lightbox-link")}`
      )
    )
    if (after.join(", ") !== "null false, 0 false") {
      throw new Error(
        `after unmount the links read "${after.join(", ")}", not "null false, 0 false"`,
      )
    }
    return "image-only link restored; the page's tabindex kept"
  },
}

/**
 * Under `fallbackAlt=""` an image with no `alt` is no control; once it gains one it becomes a named
 * Tab stop, and its name follows a later change. The described image added beside it shows the
 * second container's instance is wired before the `alt` changes.
 */
const zoomableGainsAltSpec: Spec = {
  name: "ZoomableImages: an image that gains an alt under an empty fallbackAlt becomes a named " +
    "Tab stop, and its name follows a later alt change",
  pageId: "ui",
  run: async (page) => {
    const bare = page.locator(`#demo-ZoomableImages [data-e2e="lightbox-bare"]`)
    await bare.evaluate((container, dot) =>
      container.insertAdjacentHTML(
        "beforeend",
        `<img data-e2e="bare-probe" alt="A probe" src="${dot}">` +
          `<img data-e2e="bare-late" src="${dot}">`,
      ), DOT)
    await bare.locator(`[data-e2e="bare-probe"][tabindex="0"]`).waitFor()
    const late = bare.locator(`[data-e2e="bare-late"]`)
    if (await late.getAttribute("tabindex") !== null) {
      throw new Error("the image with no alt is already a Tab stop")
    }
    await late.evaluate((image) => image.setAttribute("alt", "A described image"))
    await bare.getByRole("button", { name: "Zoom: A described image", exact: true })
      .and(page.locator(`[tabindex="0"]`)).waitFor()
    await late.evaluate((image) => image.setAttribute("alt", "A renamed image"))
    await bare.getByRole("button", { name: "Zoom: A renamed image", exact: true }).waitFor()
    const axe = await axeCleanIn(page, [`#demo-ZoomableImages [data-e2e="lightbox-bare"]`])
    return `marked once described; renamed on the next change; ${axe}`
  },
}

/**
 * Throws when a single-image lightbox exposes paging controls or a multi-image counter.
 */
async function expectSingleImageDialog(
  dialog: ReturnType<Page["locator"]>,
  alt: string,
): Promise<void> {
  await dialog.locator(`img[alt="${alt}"]`).waitFor()
  const nextCount = await dialog.getByRole("button", { name: "Next image" }).count()
  const prevCount = await dialog.getByRole("button", { name: "Previous image" }).count()
  const counterCount = await dialog.getByText(/^\d+ of \d+$/).count()
  if (nextCount !== 0 || prevCount !== 0 || counterCount !== 0) {
    throw new Error(
      `expected single-image dialog for "${alt}", found next=${nextCount} prev=${prevCount} ` +
        `counter=${counterCount}`,
    )
  }
}

/**
 * Sibling images hidden by `display: none`, a `display: none` ancestor, the HTML `hidden`
 * attribute, or `visibility: hidden` are excluded from the lightbox sequence.
 */
const zoomableHiddenSiblingsSpec: Spec = {
  name: "ZoomableImages: display: none (self and ancestor), hidden, and visibility: hidden " +
    "siblings are excluded from the lightbox sequence",
  pageId: "ui",
  run: async (page) => {
    const card = page.locator("#demo-ZoomableImages")
    const second = card.locator(`[data-e2e="lightbox-second"]`)
    const dialog = card.locator("dialog").and(page.locator(":modal"))
    await card.locator(`[data-e2e="lightbox-second-image"][tabindex="0"]`).waitFor()
    await second.evaluate((container, dot) =>
      container.insertAdjacentHTML(
        "beforeend",
        `<img data-e2e="hidden-display" alt="Hidden display" src="${dot}" style="display: none">` +
          `<div style="display: none">` +
          `<img data-e2e="hidden-ancestor" alt="Hidden ancestor" src="${dot}">` +
          `</div>` +
          `<img data-e2e="hidden-attr" alt="Hidden attribute" src="${dot}" hidden>` +
          `<img data-e2e="hidden-visibility" alt="Hidden visibility" src="${dot}" style="visibility: hidden">` +
          `<img data-e2e="visible-after" alt="Visible after" src="${dot}">`,
      ), DOT)
    const after = second.locator(`[data-e2e="visible-after"]`)
    await after.and(page.locator(`[data-lightbox-zoom][tabindex="0"]`)).waitFor()
    await after.click()
    await dialog.locator(`img[alt="Visible after"]`).waitFor()
    await dialog.getByText("2 of 2", { exact: true }).waitFor()
    await dialog.getByRole("button", { name: "Next image" }).click()
    await dialog.locator(`img[alt="A placeholder image in the second container"]`).waitFor()
    await dialog.getByText("1 of 2", { exact: true }).waitFor()
    await dialog.getByRole("button", { name: "Next image" }).click()
    await dialog.locator(`img[alt="Visible after"]`).waitFor()
    await dialog.getByText("2 of 2", { exact: true }).waitFor()
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
    return "4 hidden siblings skipped; sequence cycled 2 of 2 → 1 of 2 → 2 of 2"
  },
}

/**
 * In a responsive `hidden sm:block` / `block sm:hidden` pair, only the shot visible at the current
 * viewport enters the lightbox sequence.
 */
const zoomableResponsivePairSpec: Spec = {
  name: "ZoomableImages: only the visible image of a hidden sm:block / block sm:hidden pair " +
    "enters the lightbox sequence",
  pageId: "ui",
  run: async (page) => {
    const card = page.locator("#demo-ZoomableImages")
    const second = card.locator(`[data-e2e="lightbox-second"]`)
    const dialog = card.locator("dialog").and(page.locator(":modal"))
    await card.locator(`[data-e2e="lightbox-second-image"][tabindex="0"]`).waitFor()
    await second.evaluate((container, dot) => {
      container.innerHTML = `<div data-e2e="responsive-pair">` +
        `<style>` +
        `[data-e2e="responsive-pair"] .hidden { display: none; }` +
        `[data-e2e="responsive-pair"] .block { display: block; }` +
        `@media (min-width: 640px) {` +
        `[data-e2e="responsive-pair"] .sm\\:block { display: block; }` +
        `[data-e2e="responsive-pair"] .sm\\:hidden { display: none; }` +
        `}` +
        `</style>` +
        `<img data-e2e="shot-desktop" class="hidden sm:block" alt="Desktop shot" src="${dot}">` +
        `<img data-e2e="shot-mobile" class="block sm:hidden" alt="Mobile shot" src="${dot}">` +
        `</div>`
    }, DOT)
    const desktop = second.locator(`[data-e2e="shot-desktop"]`)
    const mobile = second.locator(`[data-e2e="shot-mobile"]`)
    await desktop.and(page.locator(`[data-lightbox-zoom][tabindex="0"]`)).waitFor({
      state: "attached",
    })
    await mobile.and(page.locator(`[data-lightbox-zoom][tabindex="0"]`)).waitFor({
      state: "attached",
    })

    await page.setViewportSize({ width: 1280, height: 720 })
    await desktop.click()
    await expectSingleImageDialog(dialog, "Desktop shot")
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })

    await page.setViewportSize({ width: 390, height: 844 })
    await mobile.click()
    await expectSingleImageDialog(dialog, "Mobile shot")
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
    return "desktop opened only Desktop shot; mobile opened only Mobile shot"
  },
}

/**
 * An image initially hidden via CSS `:has()` stays marked by `markZoomable`, so switching a radio
 * chip with no DOM mutation leaves it immediately keyboard-reachable and opening alone.
 */
const zoomableHasRevealSpec: Spec = {
  name: "ZoomableImages: an image hidden via CSS :has() stays marked, is keyboard-reachable when " +
    "revealed without DOM mutation, and opens alone",
  pageId: "ui",
  run: async (page) => {
    const card = page.locator("#demo-ZoomableImages")
    const second = card.locator(`[data-e2e="lightbox-second"]`)
    const dialog = card.locator("dialog").and(page.locator(":modal"))
    await card.locator(`[data-e2e="lightbox-second-image"][tabindex="0"]`).waitFor()
    await second.evaluate((container, dot) => {
      container.innerHTML = `<div data-e2e="has-switcher">` +
        `<style>` +
        `[data-e2e="has-switcher"]:not(:has(input[value="up"]:checked)) img[data-state="up"],` +
        `[data-e2e="has-switcher"]:not(:has(input[value="down"]:checked)) img[data-state="down"] {` +
        ` display: none; }` +
        `</style>` +
        `<label><input type="radio" name="state-pick" value="up" checked> Up</label> ` +
        `<label><input type="radio" name="state-pick" value="down"> Down</label>` +
        `<img data-state="up" alt="Up state" src="${dot}">` +
        `<img data-state="down" alt="Down state" src="${dot}">` +
        `</div>`
    }, DOT)
    const up = second.locator(`img[data-state="up"]`)
    const down = second.locator(`img[data-state="down"]`)
    await up.and(page.locator(`[data-lightbox-zoom][tabindex="0"]`)).waitFor({
      state: "attached",
    })
    await down.and(page.locator(`[data-lightbox-zoom][tabindex="0"]`)).waitFor({
      state: "attached",
    })

    const beforeSwitch = await second.evaluate(() => {
      const switcher = document.querySelector(`[data-e2e="has-switcher"]`)!
      const downImg = switcher.querySelector(`img[data-state="down"]`)!
      const state = { mutations: 0 }
      const observer = new MutationObserver((records) => {
        state.mutations += records.length
      })
      observer.observe(switcher, { childList: true, subtree: true, attributes: true })
      ;(globalThis as { __hasObserver?: MutationObserver; __hasState?: typeof state })
        .__hasObserver = observer
      ;(globalThis as { __hasObserver?: MutationObserver; __hasState?: typeof state })
        .__hasState = state
      return downImg.checkVisibility({ visibilityProperty: true })
    })
    if (beforeSwitch) throw new Error("Down image was visible before selecting Down")

    await second.locator(`input[value="down"]`).click()
    const afterSwitch = await second.evaluate(() => {
      const switcher = document.querySelector(`[data-e2e="has-switcher"]`)!
      const upImg = switcher.querySelector(`img[data-state="up"]`)!
      const downImg = switcher.querySelector(`img[data-state="down"]`) as HTMLElement
      const observer = (globalThis as { __hasObserver?: MutationObserver }).__hasObserver
      const state = (globalThis as { __hasState?: { mutations: number } }).__hasState!
      state.mutations += observer?.takeRecords().length ?? 0
      observer?.disconnect()
      downImg.focus()
      return {
        upVisible: upImg.checkVisibility({ visibilityProperty: true }),
        downVisible: downImg.checkVisibility({ visibilityProperty: true }),
        mutations: state.mutations,
        focused: document.activeElement === downImg,
      }
    })
    if (
      afterSwitch.upVisible || !afterSwitch.downVisible || afterSwitch.mutations !== 0 ||
      !afterSwitch.focused
    ) {
      throw new Error(`unexpected :has() switch state: ${JSON.stringify(afterSwitch)}`)
    }

    await page.keyboard.press("Enter")
    await expectSingleImageDialog(dialog, "Down state")
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
    const axe = await axeCleanIn(page, [`#demo-ZoomableImages [data-e2e="lightbox-second"]`])
    return `revealed with 0 DOM mutations; opened alone via Enter; ${axe}`
  },
}

export const specs: readonly Spec[] = [
  zoomableCropSpec,
  zoomableFocusSpec,
  zoomableLinkSpec,
  zoomableCardLinkSpec,
  zoomableNoLinkSpec,
  ...linkRowSpecs,
  zoomableOutsideLinkSpec,
  zoomableUnmountLinkSpec,
  zoomableGainsAltSpec,
  zoomableHiddenSiblingsSpec,
  zoomableResponsivePairSpec,
  zoomableHasRevealSpec,
]
