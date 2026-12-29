import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render as mountRender } from "preact"
import { render } from "preact-render-to-string"
import { act } from "preact/test-utils"
import {
  counterText,
  describedImages,
  isInVideoScrubBar,
  Lightbox,
  type LightboxImage,
  swipeStep,
  VIDEO_SCRUB_BAR_PX,
  wrapIndex,
} from "./lightbox.tsx"

const IMAGES: LightboxImage[] = [
  { src: "https://acme.example/img/a.png", alt: "A hero" },
  { src: "https://acme.example/img/b.png", alt: "A team" },
  { src: "https://acme.example/img/c.png", alt: "A product" },
]

describe("describedImages", () => {
  it("keeps every image with a non-empty description", () => {
    expect(describedImages(IMAGES)).toEqual(IMAGES)
  })

  it("drops an image whose alt is empty", () => {
    const images = [...IMAGES, { src: "https://acme.example/img/d.png", alt: "" }]
    expect(describedImages(images)).toEqual(IMAGES)
  })

  it("drops an image whose alt is only whitespace", () => {
    const images = [...IMAGES, { src: "https://acme.example/img/d.png", alt: "   " }]
    expect(describedImages(images)).toEqual(IMAGES)
  })

  it("keeps extra fields on the images that survive", () => {
    const withThumb = [{ ...IMAGES[0], thumbSrc: "https://acme.example/thumb/a.png" }]
    expect(describedImages(withThumb)).toEqual(withThumb)
  })
})

describe("wrapIndex", () => {
  it("moves forward one step", () => {
    expect(wrapIndex(0, 3, 1)).toBe(1)
  })

  it("wraps forward past the end", () => {
    expect(wrapIndex(2, 3, 1)).toBe(0)
  })

  it("wraps backward past the start", () => {
    expect(wrapIndex(0, 3, -1)).toBe(2)
  })

  it("stays at 0 for a sequence of one", () => {
    expect(wrapIndex(0, 1, 1)).toBe(0)
    expect(wrapIndex(0, 1, -1)).toBe(0)
  })

  it("stays at 0 for an empty sequence", () => {
    expect(wrapIndex(0, 0, 1)).toBe(0)
  })
})

describe("counterText", () => {
  it("renders the position and total the issue asks for", () => {
    expect(counterText(3, 8)).toBe("3 of 8")
  })
})

describe("swipeStep", () => {
  it("swaps the swipe directions in a right-to-left page, where the next image is on the left", () => {
    expect(swipeStep(80, 10, true)).toBe(1)
    expect(swipeStep(-80, 10, true)).toBe(-1)
    expect(swipeStep(20, 0, true)).toBe(0)
  })

  it("answers the next image for a leftward swipe", () => {
    expect(swipeStep(-80, 10)).toBe(1)
  })

  it("answers the previous image for a rightward swipe", () => {
    expect(swipeStep(80, -10)).toBe(-1)
  })

  it("counts a sideways move of exactly 50px as a swipe", () => {
    expect(swipeStep(-50, 0)).toBe(1)
  })

  it("ignores a sideways move shorter than 50px", () => {
    expect(swipeStep(-49, 0)).toBe(0)
  })

  it("ignores a drag that travels further up or down than sideways", () => {
    expect(swipeStep(-80, 90)).toBe(0)
  })
})

describe("Lightbox naming and captions", () => {
  it("names the dialog after the image it shows when label is a function", () => {
    const html = render(
      <Lightbox
        images={IMAGES}
        index={1}
        open
        onClose={() => {}}
        onIndexChange={() => {}}
        label={(image, position, total) => `${image.alt}, ${position} of ${total}`}
      />,
    )

    expect(html).toMatch(/<dialog [^>]*aria-label="A team, 2 of 3"/)
  })

  it("leaves out the visible caption with caption={false}, in both layouts", () => {
    for (const controls of ["overlay", "below"] as const) {
      const html = render(
        <Lightbox
          images={IMAGES}
          index={1}
          open
          onClose={() => {}}
          onIndexChange={() => {}}
          controls={controls}
          caption={false}
        />,
      )

      expect(html).not.toMatch(/<p [^>]*>A team<\/p>/)
      expect(html).toContain('alt="A team"')
      expect(html).toContain("A team — 2 of 3")
    }
  })

  it("shows the visible caption by default, in both layouts", () => {
    for (const controls of ["overlay", "below"] as const) {
      const html = render(
        <Lightbox
          images={IMAGES}
          index={1}
          open
          onClose={() => {}}
          onIndexChange={() => {}}
          controls={controls}
        />,
      )

      expect(html).toMatch(/<p [^>]*>A team<\/p>/)
    }
  })
})

describe("Lightbox", () => {
  it("renders a closed dialog with an empty, always-present live region", () => {
    const html = render(
      <Lightbox
        images={IMAGES}
        index={0}
        open={false}
        onClose={() => {}}
        onIndexChange={() => {}}
      />,
    )

    expect(html).toContain("<dialog")
    expect(html).toContain('aria-label="Image viewer"')
    expect(html).toContain('role="status"')
    expect(html).toContain('aria-live="polite"')
    expect(html).not.toContain("<img")
  })

  it("renders the current image, its caption and the counter when open", () => {
    const html = render(
      <Lightbox images={IMAGES} index={1} open onClose={() => {}} onIndexChange={() => {}} />,
    )

    expect(html).toContain("https://acme.example/img/b.png")
    expect(html).toContain("A team")
    expect(html).toContain("2 of 3")
  })

  it("renders labelled previous and next controls when there is more than one image", () => {
    const html = render(
      <Lightbox images={IMAGES} index={0} open onClose={() => {}} onIndexChange={() => {}} />,
    )

    expect(html).toContain('aria-label="Previous image"')
    expect(html).toContain('aria-label="Next image"')
  })

  it("renders no previous or next control for a single image", () => {
    const html = render(
      <Lightbox
        images={[IMAGES[0]]}
        index={0}
        open
        onClose={() => {}}
        onIndexChange={() => {}}
      />,
    )

    expect(html).not.toContain('aria-label="Previous image"')
    expect(html).not.toContain('aria-label="Next image"')
  })

  it("takes custom labels for the close, previous and next controls", () => {
    const html = render(
      <Lightbox
        images={IMAGES}
        index={0}
        open
        onClose={() => {}}
        onIndexChange={() => {}}
        closeLabel="Dismiss"
        previousLabel="Earlier"
        nextLabel="Later"
      />,
    )

    expect(html).toContain('aria-label="Dismiss"')
    expect(html).toContain('aria-label="Earlier"')
    expect(html).toContain('aria-label="Later"')
  })

  it("never renders an image with no description, not even as the current one", () => {
    const images = [{ src: "https://acme.example/img/x.png", alt: "" }, IMAGES[0]]
    const html = render(
      <Lightbox images={images} index={0} open onClose={() => {}} onIndexChange={() => {}} />,
    )

    // index 0 over the unfiltered array is what the caller would compute wrong; this component
    // filters first, so index 0 lands on the one image that survives filtering.
    expect(html).toContain("https://acme.example/img/a.png")
    expect(html).not.toContain("https://acme.example/img/x.png")
  })

  it("shows the counter as its own visible chip, not only in the live region", () => {
    const html = render(
      <Lightbox images={IMAGES} index={1} open onClose={() => {}} onIndexChange={() => {}} />,
    )

    // "2 of 3" appears twice: once in the sr-only live region, once in the visible counter.
    expect(html.split("2 of 3").length - 1).toBe(2)
  })

  it("renders no counter for a single image, alongside no previous/next controls", () => {
    const html = render(
      <Lightbox
        images={[IMAGES[0]]}
        index={0}
        open
        onClose={() => {}}
        onIndexChange={() => {}}
      />,
    )

    expect(html).not.toContain("1 of 1")
  })

  it("takes a counterLabel override, used both visibly and in the announcement", () => {
    const html = render(
      <Lightbox
        images={IMAGES}
        index={1}
        open
        onClose={() => {}}
        onIndexChange={() => {}}
        counterLabel={(position, total) => `image ${position}/${total}`}
      />,
    )

    expect(html).not.toContain("2 of 3")
    expect(html.split("image 2/3").length - 1).toBe(2)
  })

  it("opens nothing when every image lacks a description", () => {
    const images = [{ src: "https://acme.example/img/x.png", alt: "" }]
    const html = render(
      <Lightbox images={images} index={0} open onClose={() => {}} onIndexChange={() => {}} />,
    )

    expect(html).not.toContain("<img")
    expect(html).not.toContain("<button")
    expect(html).not.toContain("https://acme.example/img/x.png")
  })

  it("clamps an out-of-range index instead of rendering nothing", () => {
    const html = render(
      <Lightbox images={IMAGES} index={99} open onClose={() => {}} onIndexChange={() => {}} />,
    )

    expect(html).toContain("A product")
  })

  it("keeps the caller's utilities alongside the dialog defaults", () => {
    const html = render(
      <Lightbox
        images={IMAGES}
        index={0}
        open={false}
        onClose={() => {}}
        onIndexChange={() => {}}
        class="backdrop-blur-sm"
      />,
    )

    expect(html).toContain("backdrop-blur-sm")
    expect(html).not.toContain("bg-black/95")
  })

  it("mounts no listeners during server rendering", () => {
    expect(
      render(
        <Lightbox images={IMAGES} index={0} open onClose={() => {}} onIndexChange={() => {}} />,
      ),
    ).toContain("<dialog")
  })

  it("offers webpSrc as an image/webp source inside a picture, with src as the fallback", () => {
    const html = render(
      <Lightbox
        images={[{ ...IMAGES[0], webpSrc: "https://acme.example/img/a.webp" }]}
        index={0}
        open
        onClose={() => {}}
        onIndexChange={() => {}}
      />,
    )

    expect(html).toMatch(
      /<picture class="contents"><source type="image\/webp" srcset="https:\/\/acme\.example\/img\/a\.webp"\/><img src="https:\/\/acme\.example\/img\/a\.png"/,
    )
  })

  it("renders a bare image, with no picture, when the image has no webpSrc", () => {
    const html = render(
      <Lightbox images={IMAGES} index={0} open onClose={() => {}} onIndexChange={() => {}} />,
    )

    expect(html).not.toContain("<picture")
    expect(html).toContain('<img src="https://acme.example/img/a.png"')
  })

  it("puts previous, the counter and next in one row after the caption with controls below", () => {
    const html = render(
      <Lightbox
        images={IMAGES}
        index={1}
        open
        onClose={() => {}}
        onIndexChange={() => {}}
        controls="below"
      />,
    )

    const caption = html.indexOf(">A team</p>")
    const previous = html.indexOf('aria-label="Previous image"')
    const counter = html.indexOf(">2 of 3</p>")
    const next = html.indexOf('aria-label="Next image"')
    expect(caption).toBeGreaterThan(html.indexOf("<img"))
    expect([caption < previous, previous < counter, counter < next]).toEqual([true, true, true])
    // The row's buttons flow in it; none is positioned over the image.
    expect(html).not.toMatch(/class="absolute[^"]*"[^>]*aria-label="(Previous|Next) image"/)
  })

  it("floats previous and next over the image by default", () => {
    const html = render(
      <Lightbox images={IMAGES} index={1} open onClose={() => {}} onIndexChange={() => {}} />,
    )

    expect(html).toMatch(/<button type="button" aria-label="Previous image" class="absolute /)
    expect(html).toMatch(/<button type="button" aria-label="Next image" class="absolute /)
    expect(html.indexOf('aria-label="Next image"')).toBeLessThan(html.indexOf("<img"))
  })

  it("puts the overlaid previous and next at the bottom on a phone and at the sides from sm up", () => {
    const html = render(
      <Lightbox images={IMAGES} index={1} open onClose={() => {}} onIndexChange={() => {}} />,
    )

    const pager = /aria-label="(Previous|Next) image" class="([^"]*)"/g
    const classes = [...html.matchAll(pager)].map((match) => match[2])
    expect(classes).toHaveLength(2)
    for (const list of classes) {
      expect(list).toContain("bottom-[max(--spacing(4),env(safe-area-inset-bottom,0px))]")
      expect(list).toContain("sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2")
    }
  })

  it("ends the image column above the overlaid previous and next on a phone", () => {
    const pager = render(
      <Lightbox images={IMAGES} index={1} open onClose={() => {}} onIndexChange={() => {}} />,
    )
    const single = render(
      <Lightbox images={[IMAGES[0]]} index={0} open onClose={() => {}} onIndexChange={() => {}} />,
    )

    const above = "bottom-[calc(max(--spacing(4),env(safe-area-inset-bottom,0px))+--spacing(16))]"
    expect(pager).toContain(above)
    expect(single).not.toContain(above)
  })

  it("renders no full-size control before the image is measured, as on the server", () => {
    const html = render(
      <Lightbox images={IMAGES} index={0} open onClose={() => {}} onIndexChange={() => {}} />,
    )

    expect(html).not.toContain("Show full size")
    expect(html).not.toContain('role="region"')
  })
})

/** Minimal DOM node for mounted Preact tests of Lightbox lifecycle, touch and keyboard guards. */
class StubNode extends EventTarget {
  nodeType: number
  tagName: string
  localName: string
  childNodes: StubNode[] = []
  parentNode: StubNode | null = null
  attrs = new Map<string, string>()
  style: Record<string, string> = {}
  data = ""
  nodeValue = ""
  open = false
  pauseCalls = 0
  rect = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }
  onclose = null
  onload = null
  onerror = null
  onclick = null
  onkeydown = null
  ontouchstart = null
  ontouchend = null
  ontouchcancel = null

  constructor(private doc: StubDocument, tag: string, nodeType = 1) {
    super()
    this.nodeType = nodeType
    this.localName = tag.toLowerCase()
    this.tagName = tag.toUpperCase()
  }

  get firstChild(): StubNode | null {
    return this.childNodes[0] ?? null
  }
  get lastChild(): StubNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null
  }
  get nextSibling(): StubNode | null {
    if (!this.parentNode) return null
    const idx = this.parentNode.childNodes.indexOf(this)
    return idx >= 0 ? this.parentNode.childNodes[idx + 1] ?? null : null
  }
  get textContent(): string {
    if (this.nodeType === 3) return this.data
    return this.childNodes.map((child) => child.textContent).join("")
  }
  set textContent(value: string) {
    this.childNodes = value ? [new StubNode(this.doc, "#text", 3)] : []
    if (this.childNodes[0]) this.childNodes[0].data = value
  }
  get className(): string {
    return this.attrs.get("class") ?? ""
  }
  set className(value: string) {
    this.attrs.set("class", value)
  }

  setAttribute(name: string, value: string) {
    this.attrs.set(name, String(value))
  }
  removeAttribute(name: string) {
    this.attrs.delete(name)
  }
  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null
  }
  contains(node: StubNode | null): boolean {
    if (node === this) return true
    return this.childNodes.some((child) => child.contains(node))
  }
  insertBefore(child: StubNode, before: StubNode | null): StubNode {
    if (child.parentNode) child.parentNode.removeChild(child)
    child.parentNode = this
    const at = before ? this.childNodes.indexOf(before) : -1
    if (at >= 0) this.childNodes.splice(at, 0, child)
    else this.childNodes.push(child)
    return child
  }
  appendChild(child: StubNode): StubNode {
    return this.insertBefore(child, null)
  }
  removeChild(child: StubNode): StubNode {
    const at = this.childNodes.indexOf(child)
    if (at >= 0) this.childNodes.splice(at, 1)
    child.parentNode = null
    return child
  }
  find(tag: string): StubNode | null {
    const target = tag.toLowerCase()
    for (const child of this.childNodes) {
      if (child.localName === target) return child
      const nested = child.find(target)
      if (nested) return nested
    }
    return null
  }
  findByAttr(name: string, value: string): StubNode | null {
    for (const child of this.childNodes) {
      if (child.getAttribute(name) === value) return child
      const nested = child.findByAttr(name, value)
      if (nested) return nested
    }
    return null
  }
  showModal() {
    this.open = true
  }
  close() {
    if (!this.open) return
    this.open = false
    this.dispatchEvent(new Event("close"))
  }
  pause() {
    this.pauseCalls++
  }
  focus() {
    this.doc.activeElement = this
  }
  getBoundingClientRect() {
    return this.rect
  }
  getRootNode() {
    return this.doc
  }
}

class StubDocument {
  body: StubNode
  activeElement: StubNode | null = null
  constructor() {
    this.body = new StubNode(this, "body")
  }
  createElement(tag: string): StubNode {
    return new StubNode(this, tag)
  }
  createElementNS(_ns: string, tag: string): StubNode {
    return new StubNode(this, tag)
  }
  createTextNode(text: string): StubNode {
    const node = new StubNode(this, "#text", 3)
    node.data = text
    node.nodeValue = text
    return node
  }
}

function withMountedLightbox(
  run: (ctx: {
    doc: StubDocument
    host: StubNode
    draw: (props: {
      images: readonly LightboxImage[]
      index: number
      open: boolean
      onClose?: () => void
      onIndexChange?: (index: number) => void
      renderHeaderActions?: (item: LightboxImage, index: number) => unknown
    }) => void
  }) => void,
) {
  const prevDocument = (globalThis as { document?: unknown }).document
  const prevGetComputedStyle = (globalThis as { getComputedStyle?: unknown }).getComputedStyle
  const doc = new StubDocument()
  const host = doc.createElement("div")
  doc.body.appendChild(host)
  Object.assign(globalThis, {
    document: doc,
    getComputedStyle: () => ({ direction: "ltr" }),
  })
  const draw = (
    props: Parameters<Parameters<typeof withMountedLightbox>[0]>[0]["draw"] extends (
      p: infer P,
    ) => void ? P
      : never,
  ) => {
    act(() => {
      mountRender(
        <Lightbox
          images={props.images}
          index={props.index}
          open={props.open}
          onClose={props.onClose ?? (() => {})}
          onIndexChange={props.onIndexChange ?? (() => {})}
          renderHeaderActions={props.renderHeaderActions as never}
        />,
        host as unknown as Element,
      )
    })
  }
  try {
    run({ doc, host, draw })
  } finally {
    act(() => mountRender(null, host as unknown as Element))
    if (prevDocument === undefined) delete (globalThis as { document?: unknown }).document
    else (globalThis as { document?: unknown }).document = prevDocument
    if (prevGetComputedStyle === undefined) {
      delete (globalThis as { getComputedStyle?: unknown }).getComputedStyle
    } else (globalThis as { getComputedStyle?: unknown }).getComputedStyle = prevGetComputedStyle
  }
}

const VIDEOS: LightboxImage[] = [
  {
    src: "https://acme.example/video/a.mp4",
    alt: "First clip",
    kind: "video",
    poster: "https://acme.example/video/a.jpg",
    mimeType: "video/mp4",
  },
  {
    src: "https://acme.example/video/b.webm",
    alt: "Second clip",
    kind: "video",
  },
  IMAGES[0],
]

describe("isInVideoScrubBar", () => {
  const rect = { top: 100, bottom: 400, left: 50, right: 450 }

  it("returns true inside the bottom 56px of the video rect", () => {
    expect(VIDEO_SCRUB_BAR_PX).toBe(56)
    expect(isInVideoScrubBar(rect, 200, 400 - 56)).toBe(true)
    expect(isInVideoScrubBar(rect, 200, 399)).toBe(true)
    expect(isInVideoScrubBar(rect, 200, 400)).toBe(true)
  })

  it("returns false above the bottom 56px or outside the video rect", () => {
    expect(isInVideoScrubBar(rect, 200, 400 - 57)).toBe(false)
    expect(isInVideoScrubBar(rect, 49, 380)).toBe(false)
    expect(isInVideoScrubBar(rect, 451, 380)).toBe(false)
    expect(isInVideoScrubBar(rect, 200, 401)).toBe(false)
    expect(isInVideoScrubBar({ top: 0, bottom: 0, left: 0, right: 0 }, 0, 0)).toBe(false)
  })
})

describe("Lightbox video items", () => {
  it("renders a video with controls, playsinline, metadata preload, poster, aria-label and source when mimeType is given", () => {
    const html = render(
      <Lightbox images={VIDEOS} index={0} open onClose={() => {}} onIndexChange={() => {}} />,
    )

    expect(html).toContain("<video")
    expect(html).not.toContain("<img")
    expect(html).toMatch(/<video [^>]*controls/)
    expect(html).toMatch(/<video [^>]*playsinline/)
    expect(html).toMatch(/<video [^>]*preload="metadata"/)
    expect(html).toMatch(/<video [^>]*poster="https:\/\/acme\.example\/video\/a\.jpg"/)
    expect(html).toMatch(/<video [^>]*aria-label="First clip"/)
    expect(html).toMatch(/<video [^>]*class="[^"]*max-h-full max-w-full object-contain/)
    expect(html).toMatch(
      /<source src="https:\/\/acme\.example\/video\/a\.mp4" type="video\/mp4"/,
    )
    expect(html).not.toMatch(/<video [^>]*\bsrc=/)
  })

  it("puts src directly on the video element when mimeType is omitted", () => {
    const html = render(
      <Lightbox images={VIDEOS} index={1} open onClose={() => {}} onIndexChange={() => {}} />,
    )

    expect(html).toMatch(/<video [^>]*src="https:\/\/acme\.example\/video\/b\.webm"/)
    expect(html).not.toContain("<source")
  })

  it("shows a fallback message and Open file link when the video fails to load, and resets on src or index change", () => {
    withMountedLightbox(({ host, draw }) => {
      draw({ images: VIDEOS, index: 0, open: true })
      const source = host.find("source")!
      expect(source).not.toBeNull()

      act(() => {
        source.dispatchEvent(new Event("error"))
      })

      expect(host.textContent).toContain("Could not play this video")
      const link = host.find("a")!
      expect(link).not.toBeNull()
      expect(link.getAttribute("href")).toBe("https://acme.example/video/a.mp4")
      expect(link.getAttribute("target")).toBe("_blank")
      expect(link.getAttribute("rel")).toBe("noopener noreferrer")
      expect(link.textContent).toBe("Open file")

      // Changing index clears the error state so the next item renders its video.
      draw({ images: VIDEOS, index: 1, open: true })
      expect(host.textContent).not.toContain("Could not play this video")
      const video2 = host.find("video")!
      expect(video2).not.toBeNull()

      // Failing on <video> directly also triggers the fallback, and changing src resets it.
      act(() => {
        video2.dispatchEvent(new Event("error"))
      })
      expect(host.textContent).toContain("Could not play this video")
      draw({
        images: [VIDEOS[0], { ...VIDEOS[1], src: "https://acme.example/video/b2.webm" }],
        index: 1,
        open: true,
      })
      expect(host.textContent).not.toContain("Could not play this video")
      expect(host.find("video")).not.toBeNull()
    })
  })

  it("tries a failed video again after another slide and after a reopen", () => {
    withMountedLightbox(({ host, draw }) => {
      const fail = () => {
        act(() => {
          host.find("source")!.dispatchEvent(new Event("error"))
        })
        expect(host.textContent).toContain("Could not play this video")
      }
      const expectRetried = () => {
        expect(host.textContent).not.toContain("Could not play this video")
        expect(host.find("video")).not.toBeNull()
      }

      draw({ images: VIDEOS, index: 0, open: true })
      fail()
      draw({ images: VIDEOS, index: 1, open: true })
      draw({ images: VIDEOS, index: 0, open: true })
      expectRetried()

      fail()
      draw({ images: VIDEOS, index: 0, open: false })
      draw({ images: VIDEOS, index: 0, open: true })
      expectRetried()
    })
  })

  it("supports custom videoErrorLabel and openFileLabel", () => {
    withMountedLightbox(({ host }) => {
      act(() => {
        mountRender(
          <Lightbox
            images={[VIDEOS[1]]}
            index={0}
            open
            onClose={() => {}}
            onIndexChange={() => {}}
            videoErrorLabel="Playback failed"
            openFileLabel="Download clip"
          />,
          host as unknown as Element,
        )
      })
      act(() => {
        host.find("video")!.dispatchEvent(new Event("error"))
      })
      expect(host.textContent).toContain("Playback failed")
      expect(host.find("a")!.textContent).toBe("Download clip")
    })
  })

  it("pauses the video when index changes, when open becomes false, and on dialog close", () => {
    withMountedLightbox(({ host, draw }) => {
      draw({ images: VIDEOS, index: 0, open: true })
      const video0 = host.find("video")!
      expect(video0.pauseCalls).toBe(0)

      // Index change pauses the active video.
      draw({ images: VIDEOS, index: 1, open: true })
      expect(video0.pauseCalls).toBeGreaterThanOrEqual(1)

      // open -> false pauses the active video.
      const video1 = host.find("video")!
      draw({ images: VIDEOS, index: 1, open: false })
      expect(video1.pauseCalls).toBeGreaterThanOrEqual(1)

      // Reopen and close via native dialog.close() (Escape / Close button / backdrop click).
      draw({ images: VIDEOS, index: 1, open: true })
      const videoReopened = host.find("video")!
      const dialog = host.find("dialog")!
      act(() => dialog.close())
      expect(videoReopened.pauseCalls).toBeGreaterThanOrEqual(1)
    })
  })

  it("ignores touch swipes starting in the bottom 56px of the video, while swipes above still page", () => {
    withMountedLightbox(({ host, draw }) => {
      const steps: number[] = []
      draw({ images: VIDEOS, index: 0, open: true, onIndexChange: (next) => steps.push(next) })
      const dialog = host.find("dialog")!
      const video = host.find("video")!
      video.rect = { top: 100, bottom: 400, left: 40, right: 440, width: 400, height: 300 }

      const touchEvent = (type: string, x: number, y: number, active: boolean) => {
        const event = new Event(type) as unknown as {
          touches: { clientX: number; clientY: number }[]
          changedTouches: { clientX: number; clientY: number }[]
        }
        event.touches = active ? [{ clientX: x, clientY: y }] : []
        event.changedTouches = [{ clientX: x, clientY: y }]
        dialog.dispatchEvent(event as unknown as Event)
      }

      // Swipe starting in the bottom 56px (y = 370 >= 400 - 56 = 344): ignored.
      touchEvent("touchstart", 300, 370, true)
      touchEvent("touchend", 150, 370, false)
      expect(steps).toEqual([])

      // Swipe starting above the bottom 56px (y = 250 < 344): steps forward.
      touchEvent("touchstart", 300, 250, true)
      touchEvent("touchend", 150, 250, false)
      expect(steps).toEqual([1])
    })
  })

  it("lets ArrowLeft and ArrowRight pass through when focus is on the video, and steps slides when elsewhere", () => {
    withMountedLightbox(({ doc, host, draw }) => {
      const steps: number[] = []
      draw({ images: VIDEOS, index: 0, open: true, onIndexChange: (next) => steps.push(next) })
      const dialog = host.find("dialog")!
      const video = host.find("video")!

      // Focus on <video>: ArrowRight / ArrowLeft pass through for native seeking.
      video.focus()
      const onVideoRight = Object.assign(new Event("keydown", { cancelable: true }), {
        key: "ArrowRight",
      })
      dialog.dispatchEvent(onVideoRight)
      const onVideoLeft = Object.assign(new Event("keydown", { cancelable: true }), {
        key: "ArrowLeft",
      })
      dialog.dispatchEvent(onVideoLeft)
      expect(steps).toEqual([])
      expect(onVideoRight.defaultPrevented).toBe(false)
      expect(onVideoLeft.defaultPrevented).toBe(false)

      // Focus elsewhere in dialog (e.g. Close button): ArrowRight steps slides.
      doc.activeElement = host.findByAttr("aria-label", "Close")
      const onCloseRight = Object.assign(new Event("keydown", { cancelable: true }), {
        key: "ArrowRight",
      })
      dialog.dispatchEvent(onCloseRight)
      expect(steps).toEqual([1])
      expect(onCloseRight.defaultPrevented).toBe(true)
    })
  })
})

it("returns focus to the size button when tapping the focused region's image to fit", () => {
  withMountedLightbox(({ doc, host, draw }) => {
    draw({ images: IMAGES, index: 0, open: true })
    const image = host.find("img")!
    Object.assign(image, { complete: true, naturalWidth: 1280, clientWidth: 343 })
    act(() => void image.dispatchEvent(new Event("load")))
    act(() => void image.dispatchEvent(new Event("click")))
    host.findByAttr("role", "region")!.focus()
    act(() => void image.dispatchEvent(new Event("click")))
    expect(doc.activeElement?.getAttribute("aria-label")).toBe("Show full size")
  })
})

describe("Lightbox renderHeaderActions", () => {
  it("renders header actions in the top-start safe-area bar opposite Close and passes filtered index", () => {
    const seen: Array<{ src: string; index: number }> = []
    const images = [{ src: "https://acme.example/img/x.png", alt: "" }, ...VIDEOS]
    const html = render(
      <Lightbox
        images={images}
        index={0}
        open
        onClose={() => {}}
        onIndexChange={() => {}}
        renderHeaderActions={(item, index) => {
          seen.push({ src: item.src, index })
          return <button type="button" data-e2e="custom-action">Star</button>
        }}
      />,
    )

    expect(seen).toEqual([{ src: "https://acme.example/video/a.mp4", index: 0 }])
    expect(html).toContain('data-e2e="custom-action"')
    expect(html).toMatch(
      /class="pointer-events-auto absolute z-10 flex items-center gap-2 top-\[max\(--spacing\(4\),env\(safe-area-inset-top,0px\)\)\] start-\[max\(--spacing\(4\),env\(safe-area-inset-left,0px\),env\(safe-area-inset-right,0px\)\)\]/,
    )
  })

  it("keeps Escape close and focus restore working when header actions are rendered", () => {
    withMountedLightbox(({ doc, host, draw }) => {
      const trigger = doc.createElement("button")
      doc.body.appendChild(trigger)
      trigger.focus()

      let closed = 0
      draw({
        images: VIDEOS,
        index: 0,
        open: true,
        onClose: () => {
          closed++
        },
        renderHeaderActions: () => <button type="button">Star</button>,
      })

      const dialog = host.find("dialog")!
      expect(dialog.open).toBe(true)
      act(() => dialog.close())
      expect(closed).toBe(1)
      expect(doc.activeElement).toBe(trigger)
    })
  })
})
