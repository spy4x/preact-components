import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render as mountRender } from "preact"
import { render } from "preact-render-to-string"
import { act } from "preact/test-utils"
import { leaveGuardInternals, leavesPage } from "./unsaved-guard-internals.ts"
import {
  createLeaveGuard,
  guardedHref,
  type UnsavedClick,
  UnsavedGuard,
  type UnsavedGuardLabels,
  type UnsavedLink,
} from "./unsaved-guard.tsx"

const here = { href: "https://app.example/notes/7?tab=body" }
const plain: UnsavedClick = {
  defaultPrevented: false,
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
}
/** The app's router owns `/notes/…` and `/groups/…`, not `/api/…` or the server's pages. */
const owns = (url: URL) => /^\/(notes|groups)(\/|$)/.test(url.pathname)
const link = (overrides: Partial<UnsavedLink> = {}): UnsavedLink => ({
  href: "https://app.example/groups/3?sort=name#top",
  target: null,
  download: false,
  allowed: false,
  ...overrides,
})

describe("guardedHref", () => {
  it("holds back a plain main-button click on an in-app link, as path, query and hash", () => {
    expect(guardedHref(plain, link(), here, owns)).toBe("/groups/3?sort=name#top")
  })

  it("holds back a link to this same page with no fragment, which would reload the route", () => {
    expect(guardedHref(plain, link({ href: "https://app.example/notes/7?tab=body" }), here, owns))
      .toBe("/notes/7?tab=body")
  })

  it("holds back a link with target _self, in any case", () => {
    for (const target of ["_self", "_SELF", ""]) {
      expect(guardedHref(plain, link({ target }), here, owns)).toBe("/groups/3?sort=name#top")
    }
  })

  it("leaves a click a handler already cancelled", () => {
    expect(guardedHref({ ...plain, defaultPrevented: true }, link(), here, owns)).toBeNull()
  })

  it("leaves a click with any button but the main one", () => {
    for (const button of [1, 2]) {
      expect(guardedHref({ ...plain, button }, link(), here, owns)).toBeNull()
    }
  })

  it("leaves a click with any modifier key", () => {
    for (const key of ["metaKey", "ctrlKey", "shiftKey", "altKey"] as const) {
      expect(guardedHref({ ...plain, [key]: true }, link(), here, owns)).toBeNull()
    }
  })

  it("leaves a link that opens in another tab or frame", () => {
    for (const target of ["_blank", "_parent", "preview"]) {
      expect(guardedHref(plain, link({ target }), here, owns)).toBeNull()
    }
  })

  it("leaves a download link", () => {
    expect(guardedHref(plain, link({ download: true }), here, owns)).toBeNull()
  })

  it("leaves a link marked data-unsaved-ok", () => {
    expect(guardedHref(plain, link({ allowed: true }), here, owns)).toBeNull()
  })

  it("leaves a link to another origin, even on a path the router owns", () => {
    expect(guardedHref(plain, link({ href: "https://other.example/groups/3" }), here, owns))
      .toBeNull()
  })

  it("leaves a same-origin link the router does not own", () => {
    expect(guardedHref(plain, link({ href: "https://app.example/api/export" }), here, owns))
      .toBeNull()
  })

  it("leaves a link that only moves to a fragment of this page", () => {
    expect(
      guardedHref(
        plain,
        link({ href: "https://app.example/notes/7?tab=body#history" }),
        here,
        owns,
      ),
    )
      .toBeNull()
  })

  it('leaves an empty fragment link, href="#", on this page', () => {
    expect(guardedHref(plain, link({ href: "#" }), here, owns)).toBeNull()
    expect(
      guardedHref(plain, link({ href: "https://app.example/notes/7?tab=body#" }), here, owns),
    ).toBeNull()
  })

  it("holds back a fragment link to another query of the same path", () => {
    expect(
      guardedHref(
        plain,
        link({ href: "https://app.example/notes/7?tab=meta#history" }),
        here,
        owns,
      ),
    )
      .toBe("/notes/7?tab=meta#history")
  })

  it("asks owns about the resolved address", () => {
    const seen: string[] = []
    guardedHref(plain, link({ href: "/groups/3" }), here, (url) => {
      seen.push(url.href)
      return true
    })
    expect(seen).toEqual(["https://app.example/groups/3"])
  })
})

describe("createLeaveGuard", () => {
  /**
   * A guard, the private half `UnsavedGuard` drives it with, the navigations that ran, a `go` that
   * records its name, and `leave`, which answers "Leave" the way `UnsavedGuard` does.
   */
  const setup = () => {
    const ran: string[] = []
    const guard = createLeaveGuard()
    const asking = leaveGuardInternals(guard)
    return {
      guard,
      asking,
      ran,
      go: (name: string) => () => ran.push(name),
      leave: () => asking.take()?.(),
    }
  }

  it("navigates at once and asks nothing while nobody holds it", () => {
    const { guard, asking, ran, go } = setup()
    const editor = {}
    guard.navigate(go("lists"))
    expect(ran).toEqual(["lists"])
    expect(asking.asks(editor)).toBe(false)
  })

  it("holds a navigation back and asks while it is held", () => {
    const { guard, asking, ran, go } = setup()
    const editor = {}
    asking.hold(editor)
    guard.navigate(go("lists"))
    expect(ran).toEqual([])
    expect(asking.asks(editor)).toBe(true)
  })

  it("runs the navigation once on leave and stops asking", () => {
    const { guard, asking, ran, go, leave } = setup()
    const editor = {}
    asking.hold(editor)
    guard.navigate(go("lists"))
    leave()
    leave()
    expect(ran).toEqual(["lists"])
    expect(asking.asks(editor)).toBe(false)
  })

  it("drops the navigation on stay, so a later leave runs nothing", () => {
    const { guard, asking, ran, go, leave } = setup()
    const editor = {}
    asking.hold(editor)
    guard.navigate(go("lists"))
    asking.stay()
    expect(asking.asks(editor)).toBe(false)
    leave()
    expect(ran).toEqual([])
  })

  it("keeps one question for two navigations in a row, and leave runs only the newest", () => {
    const { guard, asking, ran, go, leave } = setup()
    const editor = {}
    asking.hold(editor)
    guard.navigate(go("today"))
    guard.navigate(go("lists"))
    expect(asking.asks(editor)).toBe(true)
    leave()
    expect(ran).toEqual(["lists"])
    expect(asking.asks(editor)).toBe(false)
  })

  it("navigates at once again after the holder lets go", () => {
    const { guard, asking, ran, go } = setup()
    const release = asking.hold({})
    release()
    guard.navigate(go("lists"))
    expect(ran).toEqual(["lists"])
  })

  it("drops a waiting navigation when the last holder lets go", () => {
    const { guard, asking, ran, go, leave } = setup()
    const editor = {}
    const release = asking.hold(editor)
    guard.navigate(go("lists"))
    release()
    expect(asking.asks(editor)).toBe(false)
    leave()
    expect(ran).toEqual([])
  })

  it("runs a waiting navigation once when the last holder lets go with its changes saved", () => {
    const { guard, asking, ran, go, leave } = setup()
    const editor = {}
    const release = asking.hold(editor)
    guard.navigate(go("lists"))
    release(true)
    expect(ran).toEqual(["lists"])
    expect(asking.asks(editor)).toBe(false)
    leave()
    expect(ran).toEqual(["lists"])
  })

  it("keeps asking after one holder saved while another still holds", () => {
    const { guard, asking, ran, go } = setup()
    const first = {}
    const second = {}
    const releaseFirst = asking.hold(first)
    asking.hold(second)
    guard.navigate(go("lists"))
    releaseFirst(true)
    expect(ran).toEqual([])
    expect(asking.asks(second)).toBe(true)
  })

  it("is led by the earliest holder, with or without a navigation waiting, then by the next", () => {
    const { asking } = setup()
    const first = {}
    const second = {}
    expect(asking.leads(first)).toBe(false)
    const release = asking.hold(first)
    asking.hold(second)
    expect([asking.leads(first), asking.leads(second)]).toEqual([true, false])
    release()
    expect([asking.leads(first), asking.leads(second)]).toEqual([false, true])
  })

  it("asks through the earliest holder only, then through the next when that one lets go", () => {
    const { guard, asking, ran, go } = setup()
    const first = {}
    const second = {}
    const releaseFirst = asking.hold(first)
    asking.hold(second)
    guard.navigate(go("lists"))
    expect([asking.asks(first), asking.asks(second)]).toEqual([true, false])
    releaseFirst()
    expect([asking.asks(first), asking.asks(second)]).toEqual([false, true])
    expect(ran).toEqual([])
  })

  it("hands the waiting navigation out on leave, so it still runs after the holder lets go", () => {
    const { guard, asking, ran, go } = setup()
    const release = asking.hold({})
    guard.navigate(go("lists"))
    const taken = asking.take()
    release()
    taken?.()
    expect(ran).toEqual(["lists"])
  })

  it("ignores a second call of the same release, so another holder keeps holding", () => {
    const { guard, asking, ran, go } = setup()
    const first = {}
    const releaseFirst = asking.hold(first)
    releaseFirst()
    asking.hold(first)
    releaseFirst()
    guard.navigate(go("lists"))
    expect(ran).toEqual([])
  })

  it("calls every dirty holder's onDiscard in hold order before the navigation, once, even if the first releases both", () => {
    const { guard, asking, ran, go } = setup()
    const first = {}
    const second = {}
    let releaseFirst: (saved?: boolean) => void = () => {}
    let releaseSecond: (saved?: boolean) => void = () => {}
    releaseFirst = asking.hold(first, () => {
      ran.push("discard:first")
      releaseFirst()
      releaseSecond()
    })
    releaseSecond = asking.hold(second, () => {
      ran.push("discard:second")
    })
    guard.navigate(go("lists"))
    asking.take()?.()
    expect(asking.take()).toBeNull()
    expect(ran).toEqual(["discard:first", "discard:second", "lists"])
  })

  it("skips onDiscard for holders that were released clean or saved before leave", () => {
    const { guard, asking, ran, go } = setup()
    const cleaned = {}
    const saved = {}
    const kept = {}
    const releaseCleaned = asking.hold(cleaned, () => ran.push("discard:cleaned"))
    const releaseSaved = asking.hold(saved, () => ran.push("discard:saved"))
    asking.hold(kept, () => ran.push("discard:kept"))
    releaseCleaned()
    guard.navigate(go("lists"))
    releaseSaved(true)
    asking.take()?.()
    expect(ran).toEqual(["discard:kept", "lists"])
  })

  it("calls no onDiscard on stay or when the last dirty holder saves", () => {
    const { guard, asking, ran, go } = setup()
    const editor = {}
    const release = asking.hold(editor, () => ran.push("discard:editor"))
    guard.navigate(go("stay"))
    asking.stay()
    expect(asking.take()).toBeNull()
    expect(ran).toEqual([])
    guard.navigate(go("saved"))
    release(true)
    expect(ran).toEqual(["saved"])
  })
})

describe("leavesPage", () => {
  const editor = "https://app.example/notes/7?tab=body#title"

  it("says a step to another path leaves the page", () => {
    expect(leavesPage(editor, "https://app.example/notes?tab=body#title")).toBe(true)
  })

  it("says a step to another query of the same path leaves the page", () => {
    expect(leavesPage(editor, "https://app.example/notes/7?tab=history#title")).toBe(true)
    expect(leavesPage(editor, "https://app.example/notes/7#title")).toBe(true)
  })

  it("says a step that changes, adds or drops only the fragment stays on the page", () => {
    for (const to of ["#body", "#", ""]) {
      expect(leavesPage(editor, `https://app.example/notes/7?tab=body${to}`)).toBe(false)
    }
    expect(leavesPage(editor, editor)).toBe(false)
  })
})

describe("UnsavedGuard", () => {
  it("renders nothing on the server, dirty or not", () => {
    for (const when of [false, true]) {
      expect(render(<UnsavedGuard when={when} navigate={() => {}} owns={() => true} />)).toBe("")
    }
  })

  it("renders nothing on the server with a leave guard that already holds a navigation", () => {
    const guard = createLeaveGuard()
    leaveGuardInternals(guard).hold({})
    guard.navigate(() => {})
    expect(
      render(<UnsavedGuard when navigate={() => {}} owns={() => true} leaveGuard={guard} />),
    ).toBe("")
  })

  it("throws for a leave guard that createLeaveGuard did not make", () => {
    const foreign = { navigate: (go: () => void) => go() }
    expect(() =>
      render(
        <UnsavedGuard when={false} navigate={() => {}} owns={() => true} leaveGuard={foreign} />,
      )
    ).toThrow("createLeaveGuard()")
  })

  it("shows English default labels in the dialog when labels is omitted", () => {
    withOpenGuardDialog(undefined, (host) => {
      expect(readDialogLabels(host)).toEqual({
        title: "Leave without saving?",
        message: "You have unsaved changes. If you leave now, you'll lose them.",
        leave: "Leave",
        stay: "Stay",
        close: "Close",
      })
    })
  })

  it("passes custom title, message, leave, stay and close labels to the dialog", () => {
    const labels: UnsavedGuardLabels = {
      title: "Discard edits?",
      message: "Your draft has unsaved edits.",
      leave: "Discard",
      stay: "Keep editing",
      close: "Dismiss",
    }
    withOpenGuardDialog(labels, (host) => {
      expect(readDialogLabels(host)).toEqual(labels)
    })
  })

  it("overrides only labels.stay while keeping English defaults for the rest", () => {
    withOpenGuardDialog({ stay: "Keep editing" }, (host) => {
      expect(readDialogLabels(host)).toEqual({
        title: "Leave without saving?",
        message: "You have unsaved changes. If you leave now, you'll lose them.",
        leave: "Leave",
        stay: "Keep editing",
        close: "Close",
      })
    })
  })

  it("overrides only labels.close while keeping English defaults for the rest", () => {
    withOpenGuardDialog({ close: "Dismiss" }, (host) => {
      expect(readDialogLabels(host)).toEqual({
        title: "Leave without saving?",
        message: "You have unsaved changes. If you leave now, you'll lose them.",
        leave: "Leave",
        stay: "Stay",
        close: "Dismiss",
      })
    })
  })
})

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
  tabIndex = 0
  clientWidth = 1000
  open = false
  onclick = null
  onkeydown = null
  onpointerdown = null

  constructor(readonly ownerDocument: StubDocument, tag: string, nodeType = 1) {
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
    this.childNodes = value ? [new StubNode(this.ownerDocument, "#text", 3)] : []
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
  prepend(...nodes: StubNode[]) {
    for (let i = nodes.length - 1; i >= 0; i--) {
      this.insertBefore(nodes[i], this.firstChild)
    }
  }
  append(...nodes: StubNode[]) {
    for (const node of nodes) this.appendChild(node)
  }
  remove() {
    this.parentNode?.removeChild(this)
  }
  matches(_selector: string): boolean {
    return false
  }
  querySelector(_selector: string): StubNode | null {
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
  find(tag: string): StubNode | null {
    const target = tag.toLowerCase()
    for (const child of this.childNodes) {
      if (child.localName === target) return child
      const nested = child.find(tag)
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
}

class StubDocument extends EventTarget {
  documentElement = new StubNode(this, "html")
  body = new StubNode(this, "body")
  scrollingElement = this.documentElement
  activeElement: StubNode | null = null
  getSelection(): null {
    return null
  }
  createElement(tag: string): StubNode {
    return new StubNode(this, tag)
  }
  createElementNS(_ns: string, tag: string): StubNode {
    return this.createElement(tag)
  }
  createTextNode(text: string): StubNode {
    const node = new StubNode(this, "#text", 3)
    node.data = text
    node.nodeValue = text
    return node
  }
}

function withOpenGuardDialog(
  labels: Partial<UnsavedGuardLabels> | undefined,
  run: (host: StubNode) => void,
) {
  const prevDocument = (globalThis as { document?: unknown }).document
  const prevGetComputedStyle = (globalThis as { getComputedStyle?: unknown }).getComputedStyle
  const doc = new StubDocument()
  const host = doc.createElement("div")
  doc.body.appendChild(host)
  Object.assign(globalThis, {
    document: doc,
    getComputedStyle: () => ({ overflowY: "visible" }),
  })
  const guard = createLeaveGuard()
  try {
    act(() => {
      mountRender(
        <UnsavedGuard
          when
          navigate={() => {}}
          owns={() => true}
          labels={labels}
          leaveGuard={guard}
        />,
        host as unknown as Element,
      )
    })
    act(() => {
      guard.navigate(() => {})
    })
    run(host)
  } finally {
    act(() => mountRender(null, host as unknown as Element))
    if (prevDocument === undefined) delete (globalThis as { document?: unknown }).document
    else (globalThis as { document?: unknown }).document = prevDocument
    if (prevGetComputedStyle === undefined) {
      delete (globalThis as { getComputedStyle?: unknown }).getComputedStyle
    } else (globalThis as { getComputedStyle?: unknown }).getComputedStyle = prevGetComputedStyle
  }
}

function readDialogLabels(host: StubNode) {
  const dialog = host.find("dialog")
  if (!dialog) throw new Error("UnsavedGuard dialog not mounted")
  return {
    title: dialog.find("h2")?.textContent ?? null,
    message: dialog.find("p")?.textContent ?? null,
    leave: dialog.findByAttr("data-e2e", "confirm-dialog-confirm")?.textContent ?? null,
    stay: dialog.findByAttr("data-e2e", "confirm-dialog-cancel")?.textContent ?? null,
    close: dialog.find("header")?.find("button")?.getAttribute("aria-label") ?? null,
  }
}
