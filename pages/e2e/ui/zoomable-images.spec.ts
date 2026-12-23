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
]
