import {
  acquireScrollLock,
  countedScrollLock,
  pageScrollLocked,
  type ScrollLockPage,
} from "./scroll-lock.ts"
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"

/**
 * A page that records each lock and release. `locked` answers only for a lock the app holds, so a
 * second write by the counter shows up in `events` instead of being hidden by the guard.
 */
function stubPage(lockedByApp = false) {
  const events: string[] = []
  let ours = false
  const page: ScrollLockPage = {
    locked: () => lockedByApp,
    lock: () => {
      events.push("lock")
      ours = true
      return {
        release: () => {
          events.push("release")
          ours = false
        },
      }
    },
  }
  return { page, events, isLocked: () => lockedByApp || ours }
}

describe("countedScrollLock", () => {
  it("locks on the first holder and restores on the last, whatever order they release in", () => {
    // A palette whose onSelect opens a Modal: palette locks, Modal locks, palette releases first.
    const { page, events, isLocked } = stubPage()
    const acquire = countedScrollLock(page)

    const palette = acquire()
    const modal = acquire()
    palette.release()

    expect(isLocked()).toBe(true)
    expect(events).toEqual(["lock"])

    modal.release()

    expect(isLocked()).toBe(false)
    expect(events).toEqual(["lock", "release"])
  })

  it("writes nothing for a second holder, so a nested overlay keeps the first one's padding", () => {
    const { page, events } = stubPage()
    const acquire = countedScrollLock(page)

    acquire()
    acquire()

    expect(events).toEqual(["lock"])
  })

  it("counts a holder released twice only once", () => {
    const { page, isLocked } = stubPage()
    const acquire = countedScrollLock(page)

    const first = acquire()
    acquire()
    first.release()
    first.release()

    expect(isLocked()).toBe(true)
  })

  it("leaves a page something else locked untouched, while held and after release", () => {
    const { page, events } = stubPage(true)
    const acquire = countedScrollLock(page)

    acquire().release()

    expect(events).toEqual([])
  })

  it("locks again for a holder that comes after the last one released", () => {
    const { page, events, isLocked } = stubPage()
    const acquire = countedScrollLock(page)

    acquire().release()
    acquire()

    expect(isLocked()).toBe(true)
    expect(events).toEqual(["lock", "release", "lock"])
  })
})

describe("pageScrollLocked", () => {
  it("reads an unlocked page as unlocked", () => {
    expect(pageScrollLocked({ html: "visible", body: "visible" })).toBe(false)
  })

  it("reads a lock on body as locked while html leaves overflow to the body", () => {
    expect(pageScrollLocked({ html: "visible", body: "hidden" })).toBe(true)
    expect(pageScrollLocked({ html: "visible", body: "clip" })).toBe(true)
  })

  it("reads a lock on html as locked over a body that does not scroll", () => {
    expect(pageScrollLocked({ html: "hidden", body: "visible" })).toBe(true)
    expect(pageScrollLocked({ html: "clip", body: "hidden" })).toBe(true)
  })

  it("reads html { overflow-y: hidden } over a body that scrolls as unlocked", () => {
    expect(pageScrollLocked({ html: "hidden", body: "auto" })).toBe(false)
    expect(pageScrollLocked({ html: "hidden", body: "scroll" })).toBe(false)
  })

  it("reads body { overflow: hidden } under an html that scrolls as unlocked", () => {
    expect(pageScrollLocked({ html: "auto", body: "hidden" })).toBe(false)
    expect(pageScrollLocked({ html: "scroll", body: "hidden" })).toBe(false)
  })
})

interface StubBrowserOptions {
  htmlOverflow?: string
  bodyOverflow?: string
  scrollingElement?: "html" | "body" | null
  initialTop?: number
  initialLeft?: number
  shiftTo?: { top: number; left: number }
  withScrollTo?: boolean
  docWidthGain?: number
  bodyWidthGain?: number
}

/** Run `fn` with a stubbed browser `document` and `getComputedStyle`, always releasing and restoring. */
function withStubBrowser(
  options: StubBrowserOptions,
  fn: (probe: {
    docOverflows: string[]
    bodyOverflows: string[]
    scrollTopWrites: number[]
    scrollLeftWrites: number[]
    scrollToCalls: ScrollToOptions[]
    bodyStyle: { overflow: string; paddingRight: string }
    docStyle: { overflow: string }
  }) => void,
): void {
  const prevDoc = Object.getOwnPropertyDescriptor(globalThis, "document")
  const prevStyle = Object.getOwnPropertyDescriptor(globalThis, "getComputedStyle")
  const docOverflows: string[] = []
  const bodyOverflows: string[] = []
  const scrollTopWrites: number[] = []
  const scrollLeftWrites: number[] = []
  const scrollToCalls: ScrollToOptions[] = []
  const docGain = options.docWidthGain ?? 0
  const bodyGain = options.bodyWidthGain ?? 0
  let docOverflow = ""
  let bodyOverflow = ""
  let paddingRight = ""
  let scrollTop = options.initialTop ?? 0
  let scrollLeft = options.initialLeft ?? 0

  const docStyle = {
    get overflow() {
      return docOverflow
    },
    set overflow(value: string) {
      docOverflow = value
      docOverflows.push(value)
    },
  }
  const bodyStyle = {
    get overflow() {
      return bodyOverflow
    },
    set overflow(value: string) {
      bodyOverflow = value
      bodyOverflows.push(value)
    },
    get paddingRight() {
      return paddingRight
    },
    set paddingRight(value: string) {
      paddingRight = value
      if (options.shiftTo) {
        scrollTop = options.shiftTo.top
        scrollLeft = options.shiftTo.left
      }
    },
  }
  const documentElement = {
    style: docStyle,
    get clientWidth() {
      return docOverflow === "hidden" ? 1000 + docGain : 1000
    },
  }
  const body = {
    style: bodyStyle,
    get clientWidth() {
      return bodyOverflow === "hidden" ? 980 + bodyGain : 980
    },
    get scrollTop() {
      return scrollTop
    },
    set scrollTop(value: number) {
      scrollTop = value
      scrollTopWrites.push(value)
    },
    get scrollLeft() {
      return scrollLeft
    },
    set scrollLeft(value: number) {
      scrollLeft = value
      scrollLeftWrites.push(value)
    },
    ...(options.withScrollTo
      ? {
        scrollTo(to: ScrollToOptions) {
          scrollToCalls.push(to)
          if (typeof to.top === "number") scrollTop = to.top
          if (typeof to.left === "number") scrollLeft = to.left
        },
      }
      : {}),
  }
  const scrollingElement = options.scrollingElement === "body"
    ? body
    : options.scrollingElement === null
    ? null
    : documentElement
  const computed = new Map([
    [documentElement, { overflowY: options.htmlOverflow ?? "visible" }],
    [body, { overflowY: options.bodyOverflow ?? "visible" }],
  ])

  Object.defineProperty(globalThis, "document", {
    value: { documentElement, body, scrollingElement },
    configurable: true,
    writable: true,
  })
  Object.defineProperty(globalThis, "getComputedStyle", {
    value: (element: unknown) =>
      computed.get(element as typeof documentElement) ?? { overflowY: "" },
    configurable: true,
    writable: true,
  })

  let lock: ReturnType<typeof acquireScrollLock> | undefined
  try {
    lock = acquireScrollLock()
    fn({
      docOverflows,
      bodyOverflows,
      scrollTopWrites,
      scrollLeftWrites,
      scrollToCalls,
      bodyStyle,
      docStyle,
    })
  } finally {
    try {
      lock?.release()
    } finally {
      if (prevDoc) Object.defineProperty(globalThis, "document", prevDoc)
      else delete (globalThis as { document?: unknown }).document
      if (prevStyle) Object.defineProperty(globalThis, "getComputedStyle", prevStyle)
      else delete (globalThis as { getComputedStyle?: unknown }).getComputedStyle
    }
  }
}

describe("acquireScrollLock", () => {
  it("restores a shifted body scroll offset with instant scrollTo instead of scrollTop/scrollLeft", () => {
    withStubBrowser(
      {
        htmlOverflow: "visible",
        bodyOverflow: "auto",
        initialTop: 120,
        initialLeft: 30,
        shiftTo: { top: 0, left: 0 },
        withScrollTo: true,
      },
      ({ scrollToCalls, scrollTopWrites, scrollLeftWrites }) => {
        expect(scrollToCalls).toEqual([{ left: 30, top: 120, behavior: "instant" }])
        expect(scrollTopWrites).toEqual([])
        expect(scrollLeftWrites).toEqual([])
      },
    )
  })

  it("falls back to assigning scrollTop and scrollLeft when body.scrollTo is absent", () => {
    withStubBrowser(
      {
        htmlOverflow: "visible",
        bodyOverflow: "auto",
        initialTop: 120,
        initialLeft: 30,
        shiftTo: { top: 0, left: 0 },
        withScrollTo: false,
      },
      ({ scrollTopWrites, scrollLeftWrites }) => {
        expect(scrollTopWrites).toEqual([120])
        expect(scrollLeftWrites).toEqual([30])
      },
    )
  })

  it("does not call body.scrollTo when the body scroll offset does not shift", () => {
    withStubBrowser(
      {
        htmlOverflow: "visible",
        bodyOverflow: "auto",
        initialTop: 120,
        initialLeft: 30,
        withScrollTo: true,
      },
      ({ scrollToCalls, scrollTopWrites, scrollLeftWrites }) => {
        expect(scrollToCalls).toEqual([])
        expect(scrollTopWrites).toEqual([])
        expect(scrollLeftWrites).toEqual([])
      },
    )
  })

  it("clamps body rather than html when measuring quirks-mode scrolling", () => {
    withStubBrowser(
      {
        htmlOverflow: "visible",
        bodyOverflow: "visible",
        scrollingElement: "body",
        docWidthGain: 20,
        bodyWidthGain: 12,
      },
      ({ docOverflows, bodyOverflows, bodyStyle }) => {
        expect(docOverflows).toEqual([])
        expect(bodyOverflows.slice(0, 2)).toEqual(["hidden", ""])
        expect(bodyStyle.overflow).toBe("hidden")
        expect(bodyStyle.paddingRight).toBe("12px")
      },
    )
  })

  it("clamps body rather than html when scrollingElement is null", () => {
    withStubBrowser(
      {
        htmlOverflow: "visible",
        bodyOverflow: "visible",
        scrollingElement: null,
        docWidthGain: 20,
        bodyWidthGain: 12,
      },
      ({ docOverflows, bodyOverflows, bodyStyle }) => {
        expect(docOverflows).toEqual([])
        expect(bodyOverflows.slice(0, 2)).toEqual(["hidden", ""])
        expect(bodyStyle.overflow).toBe("hidden")
        expect(bodyStyle.paddingRight).toBe("12px")
      },
    )
  })
})
