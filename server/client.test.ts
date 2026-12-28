import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { hydrateIslands } from "./client.ts"

interface PageElement {
  tag: string
  id?: string
  type?: string
  textContent: string | null
}

/** Matches simple `tag#id[type="value"]` selectors used by `withElements`. */
function matchesSelector(el: PageElement, selector: string): boolean {
  const parts = /^([a-z]+)?(?:#([\w-]+))?(?:\[type="([^"]+)"\])?$/i.exec(selector)
  if (!parts) throw new Error(`Unsupported selector in test stub: ${selector}`)
  const [, tag, id, type] = parts
  if (tag && el.tag.toLowerCase() !== tag.toLowerCase()) return false
  if (id && el.id !== id) return false
  if (type && el.type !== type) return false
  return true
}

/**
 * Runs `body` with a stand-in `document` holding `elements` and `comments` as the page's comment
 * nodes. Hydrating itself needs a real DOM, so these tests stop before it; a site's browser checks
 * prove that part.
 */
async function withElements(
  elements: PageElement[],
  comments: string[],
  body: () => Promise<void>,
): Promise<void> {
  const nodes = comments.map((nodeValue) => ({ nodeValue }))
  const scope = globalThis as Record<string, unknown>
  scope.NodeFilter = { SHOW_COMMENT: 128 }
  scope.document = {
    body: {},
    getElementById: (id: string) => elements.find((el) => el.id === id) ?? null,
    querySelectorAll: (selector: string) => elements.filter((el) => matchesSelector(el, selector)),
    createTreeWalker: () => {
      let at = 0
      return { nextNode: () => nodes[at++] ?? null }
    },
  }
  try {
    await body()
  } finally {
    delete scope.document
    delete scope.NodeFilter
  }
}

/** Runs `body` with a single islands script holding `json` (or none when `null`). */
function withPage(
  json: string | null,
  comments: string[],
  body: () => Promise<void>,
): Promise<void> {
  const elements: PageElement[] = json === null
    ? []
    : [{ tag: "script", id: "__islands", type: "application/json", textContent: json }]
  return withElements(elements, comments, body)
}

describe("hydrateIslands", () => {
  it("does nothing, and loads no module, on a page without islands", async () => {
    let loads = 0
    await withPage(null, [], async () => {
      const done = await hydrateIslands({ "./islands/a.tsx": () => (loads++, Promise.resolve({})) })
      expect(done).toEqual([])
    })
    expect(loads).toBe(0)
  })

  it("reports an island it has no module or no markers for, and loads nothing for it", async () => {
    const errors: unknown[] = []
    const original = console.error
    console.error = (message: unknown) => errors.push(message)
    let loads = 0
    const islands = [
      { file: "./islands/gone.tsx", exportName: "Gone", props: {} },
      { file: "./islands/a.tsx", exportName: "A", props: {} },
    ]
    try {
      // Island 0 has markers but no module; island 1 has a module but no closing marker.
      await withPage(JSON.stringify(islands), ["island:0", "/island:0", "island:1"], async () => {
        await hydrateIslands({ "./islands/a.tsx": () => (loads++, Promise.resolve({})) })
      })
    } finally {
      console.error = original
    }
    expect(errors).toEqual([
      "Island ./islands/gone.tsx#Gone cannot hydrate",
      "Island ./islands/a.tsx#A cannot hydrate",
    ])
    expect(loads).toBe(0)
  })

  it("gives the browser a turn between loading an island and hydrating it (spy4x/seed#623)", async () => {
    const steps: string[] = []
    const scope = globalThis as Record<string, unknown>
    scope.scheduler = { yield: () => (steps.push("yield"), Promise.resolve()) }
    try {
      await hydrateOneIsland(steps)
    } finally {
      delete scope.scheduler
    }
    expect(steps).toEqual(["load", "yield", "render"])
  })

  it("still hydrates an island in a browser without scheduler.yield", async () => {
    expect("scheduler" in globalThis).toBe(false)
    const steps: string[] = []
    let timer: ReturnType<typeof setTimeout> | undefined
    const tooSlow = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("the island never hydrated")), 1000)
    })
    try {
      await Promise.race([hydrateOneIsland(steps), tooSlow])
    } finally {
      clearTimeout(timer)
    }
    expect(steps).toEqual(["load", "render"])
  })

  it("ignores an earlier non-script element with id __islands", async () => {
    const steps: string[] = []
    const real = islandsScript([{ file: "./islands/a.tsx", exportName: "A", props: {} }])
    await hydrateWithElements(
      [{ tag: "div", id: "__islands", textContent: "not json" }, real],
      steps,
    )
    expect(steps).toEqual(["load:a", "render:a"])
  })

  it("returns empty without throwing when only a non-script element has id __islands", async () => {
    let loads = 0
    await withElements([{ tag: "div", id: "__islands", textContent: "not json" }], [], async () => {
      const done = await hydrateIslands({ "./islands/a.tsx": () => (loads++, Promise.resolve({})) })
      expect(done).toEqual([])
    })
    expect(loads).toBe(0)
  })

  it("ignores an earlier script with id __islands that lacks type application/json", async () => {
    const steps: string[] = []
    const real = islandsScript([{ file: "./islands/a.tsx", exportName: "A", props: {} }])
    await hydrateWithElements(
      [{ tag: "script", id: "__islands", textContent: "not json" }, real],
      steps,
    )
    expect(steps).toEqual(["load:a", "render:a"])
  })

  it("uses the last matching islands script when more than one exists", async () => {
    const steps: string[] = []
    const earlier = islandsScript([{ file: "./islands/other.tsx", exportName: "Other", props: {} }])
    const real = islandsScript([{ file: "./islands/a.tsx", exportName: "A", props: {} }])
    await hydrateWithElements([earlier, real], steps)
    expect(steps).toEqual(["load:a", "render:a"])
  })

  it("returns empty and loads nothing when the last matching islands script is empty", async () => {
    const steps: string[] = []
    const earlier = islandsScript([{ file: "./islands/a.tsx", exportName: "A", props: {} }])
    const empty: PageElement = {
      tag: "script",
      id: "__islands",
      type: "application/json",
      textContent: "",
    }
    const done = await hydrateWithElements([earlier, empty], steps)
    expect(done).toEqual([])
    expect(steps).toEqual([])
  })
})

function islandsScript(
  islands: Array<{ file: string; exportName: string; props: Record<string, unknown> }>,
): PageElement {
  return {
    tag: "script",
    id: "__islands",
    type: "application/json",
    textContent: JSON.stringify(islands),
  }
}

/** Hydrates one island from `elements` on a stand-in page, recording `load` and `render`. */
async function hydrateWithElements(elements: PageElement[], steps: string[]): Promise<void[]> {
  const end = { nodeValue: "/island:0" }
  const start = { nodeValue: "island:0", nextSibling: end, parentNode: { namespaceURI: null } }
  let done: void[] = []
  await withElements(elements, [], async () => {
    ;(document as unknown as { createTreeWalker: () => unknown }).createTreeWalker = () => {
      const nodes = [start, end]
      return { nextNode: () => nodes.shift() ?? null }
    }
    const A = () => (steps.push("render:a"), null)
    const Other = () => (steps.push("render:other"), null)
    done = await hydrateIslands({
      "./islands/a.tsx": () => (steps.push("load:a"), Promise.resolve({ A })),
      "./islands/other.tsx": () => (steps.push("load:other"), Promise.resolve({ Other })),
    })
  })
  return done
}

/** Hydrates one island on a stand-in page, recording `load` and `render` in `steps`. */
async function hydrateOneIsland(steps: string[]): Promise<void> {
  const islands = [{ file: "./islands/a.tsx", exportName: "A", props: {} }]
  const end = { nodeValue: "/island:0" }
  const start = { nodeValue: "island:0", nextSibling: end, parentNode: { namespaceURI: null } }
  await withPage(JSON.stringify(islands), [], async () => {
    ;(document as unknown as { createTreeWalker: () => unknown }).createTreeWalker = () => {
      const nodes = [start, end]
      return { nextNode: () => nodes.shift() ?? null }
    }
    const A = () => (steps.push("render"), null)
    await hydrateIslands({
      "./islands/a.tsx": () => (steps.push("load"), Promise.resolve({ A })),
    })
  })
}
