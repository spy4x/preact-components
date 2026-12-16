import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  FOCUS_RING,
  LINK_MARKER,
  MARKER,
  markZoomable,
  RING_MARKER,
  unmarkZoomable,
  type ZoomableMarks,
} from "./zoomable-images-internals.ts"

/**
 * The slice of a DOM element `markZoomable` and `unmarkZoomable` touch, with no DOM library. The
 * class list reads and writes the `class` attribute, as a real one does, so a test sees whether
 * the attribute itself is left behind. Selectors: a tag (`img`, `a[href]`) or `[attribute]`, joined
 * by commas.
 */
class FakeElement {
  readonly attributes = new Map<string, string>()
  readonly children: FakeElement[] = []
  parentElement: FakeElement | null = null
  readonly style = {
    cursor: "",
    removeProperty(name: string) {
      if (name === "cursor") this.cursor = ""
    },
  }

  constructor(
    readonly tag: string,
    attributes: Record<string, string> = {},
    readonly text = "",
  ) {
    for (const [name, value] of Object.entries(attributes)) this.attributes.set(name, value)
  }

  /** Append `child` and return this element, so a tree reads as one expression. */
  append(...children: FakeElement[]): this {
    for (const child of children) {
      child.parentElement = this
      this.children.push(child)
    }
    return this
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value)
  }
  hasAttribute(name: string): boolean {
    return this.attributes.has(name)
  }
  removeAttribute(name: string) {
    this.attributes.delete(name)
  }

  get classList() {
    const read = () => (this.getAttribute("class") ?? "").split(" ").filter(Boolean)
    const write = (classes: string[]) => this.setAttribute("class", classes.join(" "))
    return {
      get length() {
        return read().length
      },
      contains: (name: string) => read().includes(name),
      add: (...names: string[]) => write([...new Set([...read(), ...names])]),
      remove: (...names: string[]) => write(read().filter((name) => !names.includes(name))),
    }
  }

  get textContent(): string {
    return this.text + this.children.map((child) => child.textContent).join("")
  }

  matches(selector: string): boolean {
    return selector.split(",").some((part) => {
      const one = part.trim()
      if (one.startsWith("[")) return this.hasAttribute(one.slice(1, -1))
      if (one === "a[href]") return this.tag === "a" && this.hasAttribute("href")
      return this.tag === one
    })
  }

  closest(selector: string): FakeElement | null {
    if (this.matches(selector)) return this
    return this.parentElement?.closest(selector) ?? null
  }

  contains(other: FakeElement): boolean {
    let node: FakeElement | null = other
    while (node && node !== this) node = node.parentElement
    return node === this
  }

  querySelectorAll(selector: string): FakeElement[] {
    return this.children.flatMap((child) => [
      ...(child.matches(selector) ? [child] : []),
      ...child.querySelectorAll(selector),
    ])
  }
}

const MARKS: ZoomableMarks = {
  imageSelector: "img",
  fallbackAlt: "Image",
  zoomLabel: "Zoom",
  zoomCursor: true,
}

/** Run the real functions on a fake tree: the cast is the whole point of the fake. */
function mark(container: FakeElement, marks: ZoomableMarks = MARKS) {
  markZoomable(container as unknown as Element, marks)
}
function unmark(container: FakeElement) {
  unmarkZoomable(container as unknown as Element)
}

describe("markZoomable on a later pass", () => {
  const noFallback = { ...MARKS, fallbackAlt: "" }

  it("marks an image that gained an alt after a pass that refused it", () => {
    const image = new FakeElement("img")
    const container = new FakeElement("div").append(image)
    mark(container, noFallback)
    expect(image.hasAttribute(MARKER)).toBe(false)
    image.setAttribute("alt", "A cat")
    mark(container, noFallback)
    expect(image.getAttribute("tabindex")).toBe("0")
    expect(image.getAttribute("aria-label")).toBe("Zoom: A cat")
  })

  it("renames a marked image whose alt changed", () => {
    const image = new FakeElement("img", { alt: "A cat" })
    const container = new FakeElement("div").append(image)
    mark(container)
    image.setAttribute("alt", "A dog")
    mark(container)
    expect(image.getAttribute("aria-label")).toBe("Zoom: A dog")
  })

  it("renames a marked image after its full file and its description changed", () => {
    const image = new FakeElement("img", { alt: "A crop" })
    const container = new FakeElement("div").append(image)
    mark(container)
    image.setAttribute("data-lightbox-src", "full.png")
    image.setAttribute("data-lightbox-alt", "The whole screen")
    mark(container)
    expect(image.getAttribute("aria-label")).toBe("Zoom: The whole screen")
  })
})

describe("unmarkZoomable", () => {
  it("keeps the image's own classes, even a ring utility, and drops the ring it added", () => {
    const own = ["rounded", FOCUS_RING[0]]
    const image = new FakeElement("img", { alt: "A hero", class: own.join(" ") })
    const container = new FakeElement("div").append(image)

    mark(container)
    expect(image.classList.length).toBe(own.length + FOCUS_RING.length - 1)
    unmark(container)

    expect(image.getAttribute("class")).toBe(own.join(" "))
  })

  it("removes the marker, ring list, role, tab stop and name it wrote on the image", () => {
    const image = new FakeElement("img", { alt: "A hero" })
    const container = new FakeElement("div").append(image)

    mark(container)
    unmark(container)

    for (const name of [MARKER, RING_MARKER, "role", "tabindex", "aria-label"]) {
      expect(image.hasAttribute(name), name).toBe(false)
    }
  })

  it("leaves no class attribute on an image that had none", () => {
    const image = new FakeElement("img", { alt: "A hero" })
    const container = new FakeElement("div").append(image)

    mark(container)
    expect(image.hasAttribute("class")).toBe(true)
    unmark(container)

    expect(image.hasAttribute("class")).toBe(false)
  })

  it("clears the zoom-in cursor", () => {
    const image = new FakeElement("img", { alt: "A hero" })
    const container = new FakeElement("div").append(image)

    mark(container)
    expect(image.style.cursor).toBe("zoom-in")
    unmark(container)

    expect(image.style.cursor).toBe("")
  })

  it("puts a link it took out of the Tab order back in", () => {
    const image = new FakeElement("img", { alt: "A hero" })
    const link = new FakeElement("a", { href: "/hero" }).append(image)
    const container = new FakeElement("div").append(link)

    mark(container)
    expect(link.getAttribute("tabindex")).toBe("-1")
    unmark(container)

    expect(link.hasAttribute("tabindex")).toBe(false)
    expect(link.hasAttribute(LINK_MARKER)).toBe(false)
  })

  it("leaves a link's own tabindex as the page set it", () => {
    const image = new FakeElement("img", { alt: "A hero" })
    const link = new FakeElement("a", { href: "/hero", tabindex: "0" }).append(image)
    const container = new FakeElement("div").append(link)

    mark(container)
    unmark(container)

    expect(link.getAttribute("tabindex")).toBe("0")
  })

  it("leaves an image it never marked untouched", () => {
    const image = new FakeElement("img", { role: "button", tabindex: "0", class: FOCUS_RING[0] })
    const container = new FakeElement("div").append(image)

    mark(container, { ...MARKS, fallbackAlt: "" })
    expect(image.hasAttribute(MARKER)).toBe(false)
    unmark(container)

    expect(image.getAttribute("role")).toBe("button")
    expect(image.getAttribute("tabindex")).toBe("0")
    expect(image.getAttribute("class")).toBe(FOCUS_RING[0])
  })
})
