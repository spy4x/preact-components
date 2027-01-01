import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import {
  collectSequence,
  type ImageElementLike,
  resolveImage,
  zoomableAlt,
  ZoomableImages,
} from "./zoomable-images.tsx"

/** An element stub with the three properties `resolveImage` reads. */
function element(overrides: Partial<ImageElementLike> = {}): ImageElementLike {
  return {
    matches: (selector) => selector === "img",
    src: "https://acme.example/img/hero.png",
    alt: "A hero",
    ...overrides,
  }
}

/** An element stub that also answers `getAttribute` from `attributes`, as a real image would. */
function crop(attributes: Record<string, string>, overrides: Partial<ImageElementLike> = {}) {
  return element({
    src: "https://acme.example/img/crop.png",
    alt: "The crop",
    getAttribute: (name) => attributes[name] ?? null,
    ...overrides,
  })
}

describe("resolveImage", () => {
  it("resolves a clicked image", () => {
    expect(resolveImage(element())).toEqual({
      src: "https://acme.example/img/hero.png",
      alt: "A hero",
    })
  })

  it("ignores a click that did not land on an image", () => {
    expect(resolveImage(element({ matches: () => false }))).toBeNull()
  })

  it("ignores a null target", () => {
    expect(resolveImage(null)).toBeNull()
  })

  it("falls back to the placeholder alt when the image has none", () => {
    expect(resolveImage(element({ alt: "" }))?.alt).toBe("Image")
  })

  it("takes a custom placeholder alt", () => {
    expect(resolveImage(element({ alt: "  " }), "img", "Illustration")?.alt).toBe("Illustration")
  })

  it("resolves to an empty alt when both the image's own and the placeholder are empty", () => {
    // The one way an image reaches this component with a genuinely empty description: a caller who
    // turned the substitution off with `fallbackAlt=""`. `openAt` and `markZoomable` both refuse an
    // image whose resolved `alt` is empty — see `zoomableAlt`, the same decision restated so it can
    // be made before any attribute is written, not only once a click has already landed.
    expect(resolveImage(element({ alt: "" }), "img", "")?.alt).toBe("")
    expect(resolveImage(element({ alt: "  " }), "img", "")?.alt).toBe("")
  })

  it("trims alt text", () => {
    expect(resolveImage(element({ alt: "  A hero  " }))?.alt).toBe("A hero")
  })

  it("honours a custom image selector", () => {
    const target = element({ matches: (selector) => selector === ".zoomable" })

    expect(resolveImage(target, ".zoomable")).not.toBeNull()
    expect(resolveImage(target)).toBeNull()
  })

  it("reads the src attribute when the element has no src property", () => {
    const target = element({
      src: undefined,
      getAttribute: (name) => (name === "src" ? "/img/hero.png" : null),
    })

    expect(resolveImage(target)?.src).toBe("/img/hero.png")
  })

  it("ignores an image with no src at all", () => {
    expect(resolveImage(element({ src: "", getAttribute: () => null }))).toBeNull()
  })

  it("ignores an event whose target is the link around an image", () => {
    // Only the image answers. What keeps such a link from being followed is the component
    // cancelling the event it opens on, which is a browser's business and `pages/checks/system.ts`'s
    // to prove — this function never sees it.
    expect(resolveImage(element({ matches: (selector) => selector === "a" }))).toBeNull()
  })

  it("opens the full file a crop names in data-lightbox-src, with the crop's own alt", () => {
    expect(resolveImage(crop({ "data-lightbox-src": "/img/full.png" }))).toEqual({
      src: "/img/full.png",
      alt: "The crop",
    })
  })

  it("takes the full file's WebP and alt from data-lightbox-webp and data-lightbox-alt", () => {
    const target = crop({
      "data-lightbox-src": " /img/full.png ",
      "data-lightbox-webp": "/img/full.webp",
      "data-lightbox-alt": "  The whole screen  ",
    })

    expect(resolveImage(target)).toEqual({
      src: "/img/full.png",
      alt: "The whole screen",
      webpSrc: "/img/full.webp",
    })
  })

  it("keeps the crop's own alt, or fallbackAlt, when data-lightbox-alt is blank", () => {
    const blank = { "data-lightbox-src": "/img/full.png", "data-lightbox-alt": "  " }

    expect(resolveImage(crop(blank))?.alt).toBe("The crop")
    expect(resolveImage(crop(blank, { alt: "" }))?.alt).toBe("Image")
    expect(resolveImage(crop(blank, { alt: "" }), "img", "")?.alt).toBe("")
  })

  it("opens the image itself when data-lightbox-src is blank", () => {
    expect(resolveImage(crop({ "data-lightbox-src": "  " }))).toEqual({
      src: "https://acme.example/img/crop.png",
      alt: "The crop",
    })
  })

  it("ignores data-lightbox-webp and data-lightbox-alt without data-lightbox-src", () => {
    const target = crop({ "data-lightbox-webp": "/img/full.webp", "data-lightbox-alt": "Whole" })

    expect(resolveImage(target)).toEqual({
      src: "https://acme.example/img/crop.png",
      alt: "The crop",
    })
  })

  it("still refuses a crop that does not match the image selector", () => {
    const target = crop({ "data-lightbox-src": "/img/full.png" }, { matches: () => false })

    expect(resolveImage(target)).toBeNull()
  })
})

describe("zoomableAlt", () => {
  it("substitutes fallbackAlt for a missing or blank alt", () => {
    expect(zoomableAlt(null, "Image")).toBe("Image")
    expect(zoomableAlt(undefined, "Image")).toBe("Image")
    expect(zoomableAlt("   ", "Image")).toBe("Image")
  })

  it("keeps a real alt, trimmed", () => {
    expect(zoomableAlt("  A hero  ", "Image")).toBe("A hero")
  })

  it("is empty only when both the image's own alt and fallbackAlt are", () => {
    // The one case markZoomable and openAt both refuse: fallbackAlt turned off with "" and the
    // image itself carrying no real description.
    expect(zoomableAlt(null, "")).toBe("")
    expect(zoomableAlt("   ", "")).toBe("")
  })

  it("treats a whitespace-only fallbackAlt exactly like an empty one", () => {
    // Measured in review: an earlier version trimmed the image's own alt but not fallbackAlt, so
    // fallbackAlt=" " read as a non-empty (truthy) string and the refusal never triggered — the
    // image was marked and opened, and collectSequence, which does trim, then disagreed with
    // resolveImage about whether the image had a description at all.
    expect(zoomableAlt(null, " ")).toBe("")
    expect(zoomableAlt("   ", "\t")).toBe("")
  })
})

describe("collectSequence", () => {
  const hero = element({ src: "https://acme.example/img/hero.png", alt: "A hero" })
  const team = element({ src: "https://acme.example/img/team.png", alt: "The team" })
  const product = element({ src: "https://acme.example/img/product.png", alt: "A product" })

  it("resolves every matched element into the sequence, in order", () => {
    const result = collectSequence([hero, team, product], team)

    expect(result.images).toEqual([
      { src: "https://acme.example/img/hero.png", alt: "A hero" },
      { src: "https://acme.example/img/team.png", alt: "The team" },
      { src: "https://acme.example/img/product.png", alt: "A product" },
    ])
  })

  it("finds the activated element's position in the sequence", () => {
    expect(collectSequence([hero, team, product], product).index).toBe(2)
    expect(collectSequence([hero, team, product], hero).index).toBe(0)
  })

  it("skips an element with no usable src, without miscounting the activated one after it", () => {
    const broken = element({ src: "", getAttribute: () => null })
    const result = collectSequence([hero, broken, product], product)

    expect(result.images.map((image) => image.src)).toEqual([
      "https://acme.example/img/hero.png",
      "https://acme.example/img/product.png",
    ])
    // product is second in the resolved sequence, even though it is third among the elements.
    expect(result.index).toBe(1)
  })

  it("reports -1 when the activated element itself did not resolve", () => {
    const broken = element({ src: "", getAttribute: () => null })
    expect(collectSequence([hero, broken], broken).index).toBe(-1)
  })

  it("pages through each image's own full file, in DOM order, beside plain images", () => {
    const first = crop({ "data-lightbox-src": "/img/first-full.png" }, { alt: "First" })
    const second = crop({
      "data-lightbox-src": "/img/second-full.png",
      "data-lightbox-webp": "/img/second-full.webp",
      "data-lightbox-alt": "Second, in full",
    })
    const result = collectSequence([first, hero, second], second)

    expect(result.images).toEqual([
      { src: "/img/first-full.png", alt: "First" },
      { src: "https://acme.example/img/hero.png", alt: "A hero" },
      { src: "/img/second-full.png", alt: "Second, in full", webpSrc: "/img/second-full.webp" },
    ])
    expect(result.index).toBe(2)
  })

  it("opens a crop whose own src is missing, because it names a full file", () => {
    const sourceless = crop({ "data-lightbox-src": "/img/full.png" }, { src: "" })
    const result = collectSequence([hero, sourceless], sourceless)

    expect(result.images[result.index]).toEqual({ src: "/img/full.png", alt: "The crop" })
  })

  it("returns an empty sequence for an empty container", () => {
    expect(collectSequence([], null)).toEqual({ images: [], index: -1 })
  })

  describe('with fallbackAlt disabled ("")', () => {
    // The default `fallbackAlt` ("Image") means `resolveImage` never produces an empty `alt`, so
    // these are the one way `describedImages` ever has something to drop here. The regression they
    // guard: an earlier version computed the activated position against the
    // *unfiltered* list, so a described image that came after an undescribed one opened the wrong
    // picture (or, if the undescribed one was the only image, opened an empty dialog).
    const bare = element({ src: "https://acme.example/img/bare.png", alt: "" })
    const alpha = element({ src: "https://acme.example/img/alpha.png", alt: "Alpha" })
    const gamma = element({ src: "https://acme.example/img/gamma.png", alt: "Gamma" })

    it("opens the clicked, described image at its position after filtering, not before", () => {
      const result = collectSequence([bare, alpha, gamma], alpha, "img", "")

      expect(result.images).toEqual([
        { src: "https://acme.example/img/alpha.png", alt: "Alpha" },
        { src: "https://acme.example/img/gamma.png", alt: "Gamma" },
      ])
      // alpha is first in the filtered sequence, not second as it would be counted against the
      // three raw elements — the miscount this guards against.
      expect(result.index).toBe(0)
    })

    it("refuses to open an undescribed image clicked on its own", () => {
      const result = collectSequence([bare, alpha, gamma], bare, "img", "")

      expect(result.index).toBe(-1)
      expect(result.images).toEqual([
        { src: "https://acme.example/img/alpha.png", alt: "Alpha" },
        { src: "https://acme.example/img/gamma.png", alt: "Gamma" },
      ])
    })

    it("treats a whitespace-only fallbackAlt exactly like an empty one", () => {
      // The regression this guards: an earlier version trimmed the image's own alt but
      // not fallbackAlt, so " " read as a real name here, opened the clicked image at index -1 —
      // and Lightbox, clamping a negative index to 0, showed a different image entirely.
      const result = collectSequence([bare, alpha, gamma], bare, "img", " ")

      expect(result.index).toBe(-1)
      expect(result.images).toEqual([
        { src: "https://acme.example/img/alpha.png", alt: "Alpha" },
        { src: "https://acme.example/img/gamma.png", alt: "Gamma" },
      ])
    })

    it("never returns an index for an image resolveImage would also refuse", () => {
      // The invariant `openAt` relies on: what `resolveImage` decides about the clicked element
      // and what `collectSequence` decides about that same element, resolved again inside its own
      // loop, can never disagree — both go through the one `zoomableAlt` rule. Checked directly,
      // across every fallbackAlt this file's other cases use, rather than trusted by reading.
      for (const fallbackAlt of ["", " ", "\t"]) {
        const resolved = resolveImage(bare, "img", fallbackAlt)
        const collected = collectSequence([bare, alpha, gamma], bare, "img", fallbackAlt)
        expect(Boolean(resolved?.alt)).toBe(collected.index >= 0)
      }
    })
  })

  describe("with hidden elements", () => {
    const hidden = () =>
      element({
        src: "https://acme.example/img/hidden.png",
        alt: "Hidden",
        checkVisibility: () => false,
      })

    it("skips hidden elements, passes visibilityProperty without opacityProperty, and adjusts the index", () => {
      const seenOptions: Array<{ visibilityProperty?: boolean } | undefined> = []
      const hiddenEl = element({
        src: "https://acme.example/img/hidden.png",
        alt: "Hidden",
        checkVisibility: (options) => {
          seenOptions.push(options)
          return false
        },
      })
      const visibleEl = element({
        src: "https://acme.example/img/visible.png",
        alt: "Visible",
        checkVisibility: (options) => {
          seenOptions.push(options)
          return true
        },
      })
      const result = collectSequence([hiddenEl, visibleEl, product], product)

      expect(result.images).toEqual([
        { src: "https://acme.example/img/visible.png", alt: "Visible" },
        { src: "https://acme.example/img/product.png", alt: "A product" },
      ])
      expect(result.index).toBe(1)
      expect(seenOptions).toEqual([
        { visibilityProperty: true },
        { visibilityProperty: true },
      ])
    })

    it("returns -1 when the activated target itself is hidden", () => {
      const hiddenTarget = hidden()
      const result = collectSequence([hero, hiddenTarget, product], hiddenTarget)

      expect(result.index).toBe(-1)
      expect(result.images).toEqual([
        { src: "https://acme.example/img/hero.png", alt: "A hero" },
        { src: "https://acme.example/img/product.png", alt: "A product" },
      ])
    })

    it("treats stubs without checkVisibility as visible", () => {
      const result = collectSequence([hidden(), hero, team], team)

      expect(result.images).toEqual([
        { src: "https://acme.example/img/hero.png", alt: "A hero" },
        { src: "https://acme.example/img/team.png", alt: "The team" },
      ])
      expect(result.index).toBe(1)
    })

    it("excludes hidden and undescribed images together before computing index", () => {
      const bare = element({ src: "https://acme.example/img/bare.png", alt: "" })
      const alpha = element({ src: "https://acme.example/img/alpha.png", alt: "Alpha" })
      const gamma = element({ src: "https://acme.example/img/gamma.png", alt: "Gamma" })

      const result = collectSequence([hidden(), bare, alpha, gamma], alpha, "img", "")

      expect(result.images).toEqual([
        { src: "https://acme.example/img/alpha.png", alt: "Alpha" },
        { src: "https://acme.example/img/gamma.png", alt: "Gamma" },
      ])
      expect(result.index).toBe(0)
    })
  })
})

describe("ZoomableImages", () => {
  it("renders an empty dialog, before anything is opened", () => {
    const html = render(<ZoomableImages />)

    expect(html).toContain("<dialog")
    expect(html).toContain('aria-label="Image viewer"')
    expect(html).not.toContain("<img")
  })

  it("adds nothing to the page's markup that needs JavaScript", () => {
    const html = render(<ZoomableImages />)

    expect(html.startsWith("<dialog")).toBe(true)
    expect(html).not.toContain("<script")
  })

  it("takes a custom dialog label", () => {
    const html = render(<ZoomableImages label="Photo" />)

    expect(html).toContain('aria-label="Photo"')
  })

  it("keeps the caller's utilities alongside the dialog defaults", () => {
    const html = render(<ZoomableImages class="bg-white" />)

    expect(html).toContain("bg-white")
    expect(html).not.toContain("bg-black/95")
  })

  it("mounts no listeners during server rendering", () => {
    // Nothing to assert beyond surviving a render with no `document`: a throw here is the failure.
    expect(render(<ZoomableImages containerSelector="#missing" />)).toContain("<dialog")
  })
})
